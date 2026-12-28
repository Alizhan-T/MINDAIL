// mind-os — git-sync.js: keeps a vault folder that is a Git repository in sync with its remote.
// Used by main.js (desktop app only). Everything goes through the `git` command line, so it uses
// the same credentials as `git push` in the Terminal (macOS Keychain, SSH keys, Git Credential Manager).
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

const EXTRA_PATHS = ['/usr/bin', '/usr/local/bin', '/opt/homebrew/bin', 'C:\\Program Files\\Git\\cmd'];

// Never wait for a password prompt: the app has no terminal to show it in
function gitEnv() {
  return {
    ...process.env,
    PATH: [process.env.PATH, ...EXTRA_PATHS].filter(Boolean).join(path.delimiter),
    GIT_TERMINAL_PROMPT: '0',
    GIT_MERGE_AUTOEDIT: 'no',
    GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND || 'ssh -o BatchMode=yes',
    LC_ALL: 'C'
  };
}

function git(cwd, args, { timeout = 60000, input = null } = {}) {
  return new Promise(resolve => {
    const child = execFile('git', args, { cwd, env: gitEnv(), timeout, maxBuffer: 32 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({
        code: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
        missing: !!(err && err.code === 'ENOENT'),
        stdout: String(stdout || ''),
        stderr: String(stderr || '')
      });
    });
    if (input !== null && child.stdin) child.stdin.end(input);
  });
}

function isGitRepo(dir) {
  try {
    return !!dir && fs.existsSync(path.join(dir, '.git'));
  } catch {
    return false;
  }
}

async function hasRemote(dir, remote = 'origin') {
  const r = await git(dir, ['remote']);
  return r.code === 0 && r.stdout.split('\n').map(s => s.trim()).includes(remote);
}

function stamp() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}`;
}

function uniqueSibling(absPath, suffix) {
  const dir = path.dirname(absPath);
  const ext = path.extname(absPath);
  const base = path.basename(absPath, ext);
  let candidate = path.join(dir, `${base} (${suffix})${ext}`);
  for (let n = 2; fs.existsSync(candidate); n++) candidate = path.join(dir, `${base} (${suffix} ${n})${ext}`);
  return candidate;
}

// Short reason for the user, from git's own message
function explain(stderr) {
  const s = String(stderr || '');
  if (/could not read Username|Authentication failed|Permission denied|terminal prompts disabled|denied to|403/i.test(s)) return 'auth';
  if (/Could not resolve host|unable to access|Connection (timed out|refused)|Network is unreachable|Operation timed out/i.test(s)) return 'offline';
  if (/not a git repository/i.test(s)) return 'not-repo';
  return 'other';
}

/**
 * One sync round: commit local changes, fetch, merge the remote, push.
 * On a conflict the local version stays in the file and the remote version is saved next to it
 * as "<name> (<conflictWord> <date>).md", so nothing is lost; then the merge is committed and pushed.
 * Returns { ok, skipped?, error?, reason?, committed, pulled, pushed, conflicts: [relPaths of copies] }.
 */
async function syncVault(dir, { commitMessage = 'mind-os: update notes', conflictWord = 'conflict', author = null } = {}) {
  const result = { ok: true, committed: false, pulled: false, pushed: false, conflicts: [] };
  if (!isGitRepo(dir)) return { ...result, ok: false, skipped: 'not-repo' };

  const version = await git(dir, ['--version'], { timeout: 10000 });
  if (version.missing || version.code !== 0) return { ...result, ok: false, error: 'git-missing', reason: 'git-missing' };

  // Commit what changed locally. Use the repo's own identity; fall back to a neutral one if none is set.
  const who = await git(dir, ['config', 'user.name']);
  const idArgs = who.stdout.trim() ? [] : ['-c', `user.name=${author?.name || 'mind-os'}`, '-c', `user.email=${author?.email || 'mind-os@localhost'}`];
  const status = await git(dir, ['status', '--porcelain']);
  if (status.code !== 0) return { ...result, ok: false, error: 'status', reason: explain(status.stderr) };
  if (status.stdout.trim()) {
    await git(dir, ['add', '-A']);
    const c = await git(dir, [...idArgs, 'commit', '-q', '-m', commitMessage]);
    if (c.code !== 0 && !/nothing to commit/i.test(c.stdout + c.stderr)) return { ...result, ok: false, error: 'commit', reason: explain(c.stderr) };
    result.committed = c.code === 0;
  }

  const branchR = await git(dir, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const branch = branchR.stdout.trim();
  if (branchR.code !== 0 || !branch || branch === 'HEAD') return { ...result, ok: false, error: 'no-branch', reason: 'other' };
  if (!(await hasRemote(dir))) return { ...result, skipped: 'no-remote' };

  const fetched = await git(dir, ['fetch', '--quiet', 'origin']);
  if (fetched.code !== 0) return { ...result, ok: false, error: 'fetch', reason: explain(fetched.stderr) };

  const remoteRef = `origin/${branch}`;
  const hasRemoteBranch = (await git(dir, ['rev-parse', '--verify', '--quiet', remoteRef])).code === 0;
  if (!hasRemoteBranch) {
    const p = await git(dir, ['push', '--quiet', '-u', 'origin', branch]);
    if (p.code !== 0) return { ...result, ok: false, error: 'push', reason: explain(p.stderr) };
    return { ...result, pushed: true };
  }

  const counts = async () => {
    const r = await git(dir, ['rev-list', '--left-right', '--count', `HEAD...${remoteRef}`]);
    const [ahead, behind] = r.stdout.trim().split(/\s+/).map(Number);
    return { ahead: ahead || 0, behind: behind || 0 };
  };

  let { ahead, behind } = await counts();
  if (behind > 0) {
    const merged = await git(dir, [...idArgs, 'merge', '--no-edit', remoteRef]);
    if (merged.code !== 0) {
      const unmerged = (await git(dir, ['diff', '--name-only', '--diff-filter=U', '-z'])).stdout.split('\0').filter(Boolean);
      if (!unmerged.length) {
        // Not a content conflict (for example a file was being written): undo and try next round
        if (fs.existsSync(path.join(dir, '.git', 'MERGE_HEAD'))) await git(dir, ['merge', '--abort']);
        return { ...result, ok: false, error: 'merge', reason: 'other' };
      }
      for (const rel of unmerged) {
        const abs = path.join(dir, ...rel.split('/'));
        const theirs = await git(dir, ['show', `${remoteRef}:${rel}`]);
        const ours = await git(dir, ['show', `HEAD:${rel}`]);
        if (theirs.code === 0 && ours.code === 0) {
          // Both changed it: keep ours in place, theirs as a copy
          const copyAbs = uniqueSibling(abs, `${conflictWord} ${stamp()}`);
          fs.writeFileSync(copyAbs, theirs.stdout, 'utf8');
          await git(dir, ['checkout', '--ours', '--', rel]);
          result.conflicts.push(path.relative(dir, copyAbs).split(path.sep).join('/'));
        } else if (theirs.code === 0) {
          await git(dir, ['checkout', '--theirs', '--', rel]); // deleted here, changed there: keep it
        } else {
          await git(dir, ['checkout', '--ours', '--', rel]); // deleted there, changed here: keep it
        }
      }
      await git(dir, ['add', '-A']);
      const done = await git(dir, [...idArgs, 'commit', '-q', '--no-edit']);
      if (done.code !== 0) return { ...result, ok: false, error: 'merge-commit', reason: explain(done.stderr) };
    }
    result.pulled = true;
    ({ ahead, behind } = await counts());
  }

  if (ahead > 0) {
    const p = await git(dir, ['push', '--quiet', 'origin', branch]);
    if (p.code !== 0) return { ...result, ok: false, error: 'push', reason: explain(p.stderr) };
    result.pushed = true;
  }
  return result;
}

module.exports = { git, isGitRepo, hasRemote, syncVault, explain };
