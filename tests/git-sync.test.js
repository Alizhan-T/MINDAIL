// Git sync with a real git: a bare "GitHub" repo, the vault on the Mac, and a second clone that plays
// the part of another device (or Claude) pushing notes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { syncVault, isGitRepo } = require('../git-sync.js');

const hasGit = (() => { try { execFileSync('git', ['--version']); return true; } catch { return false; } })();
const run = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }).trim();

function setup({ seed = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mindos-git-'));
  const remote = path.join(root, 'remote.git');
  run(root, 'init', '-q', '--bare', '-b', 'main', remote);
  const clone = name => {
    const dir = path.join(root, name);
    run(root, 'clone', '-q', remote, dir);
    run(dir, 'config', 'user.name', name);
    run(dir, 'config', 'user.email', `${name}@example.com`);
    run(dir, 'checkout', '-q', '-B', 'main');
    return dir;
  };
  const vault = clone('mac');
  const other = clone('claude');
  if (seed) {
    fs.writeFileSync(path.join(other, 'Plan.md'), '---\nstatus: work\n---\n\nv1\n');
    run(other, 'add', '-A');
    run(other, 'commit', '-q', '-m', 'seed');
    run(other, 'push', '-q', '-u', 'origin', 'main');
    run(vault, 'pull', '-q', 'origin', 'main');
    run(vault, 'branch', '-q', '--set-upstream-to=origin/main', 'main');
  }
  const pushFromOther = (file, text, msg = 'claude: change') => {
    run(other, 'pull', '-q', '--no-rebase', 'origin', 'main');
    fs.writeFileSync(path.join(other, file), text);
    run(other, 'add', '-A');
    run(other, 'commit', '-q', '-m', msg);
    run(other, 'push', '-q', 'origin', 'main');
  };
  const cleanup = () => fs.rmSync(root, { recursive: true, force: true });
  return { root, remote, vault, other, pushFromOther, cleanup };
}

test('a note pushed from elsewhere appears in the vault after a sync', { skip: !hasGit }, async () => {
  const s = setup();
  try {
    s.pushFromOther('Idea from Claude.md', '---\nstatus: idea\nsource: claude\n---\n\nnew idea\n', 'Claude: add idea');
    const r = await syncVault(s.vault);
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.pulled, true);
    assert.match(fs.readFileSync(path.join(s.vault, 'Idea from Claude.md'), 'utf8'), /new idea/);
  } finally {
    s.cleanup();
  }
});

test('edits made in mind-os are committed and pushed', { skip: !hasGit }, async () => {
  const s = setup();
  try {
    fs.writeFileSync(path.join(s.vault, 'Plan.md'), '---\nstatus: work\n---\n\nv2 from the Mac\n');
    fs.writeFileSync(path.join(s.vault, 'New.md'), 'hello\n');
    const r = await syncVault(s.vault, { commitMessage: 'mind-os: update notes' });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.committed, true);
    assert.equal(r.pushed, true);
    run(s.other, 'pull', '-q', '--no-rebase', 'origin', 'main');
    assert.match(fs.readFileSync(path.join(s.other, 'Plan.md'), 'utf8'), /v2 from the Mac/);
    assert.ok(fs.existsSync(path.join(s.other, 'New.md')));
    assert.equal(run(s.vault, 'log', '-1', '--format=%s'), 'mind-os: update notes');
    // nothing to do the second time
    const again = await syncVault(s.vault);
    assert.deepEqual([again.committed, again.pulled, again.pushed], [false, false, false]);
  } finally {
    s.cleanup();
  }
});

test('both sides changed the same note: local stays, the other version is kept as a copy, both are pushed', { skip: !hasGit }, async () => {
  const s = setup();
  try {
    s.pushFromOther('Plan.md', '---\nstatus: work\n---\n\nchanged on the phone\n');
    fs.writeFileSync(path.join(s.vault, 'Plan.md'), '---\nstatus: work\n---\n\nchanged on the Mac\n');
    const r = await syncVault(s.vault, { conflictWord: 'конфликт' });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.conflicts.length, 1);
    assert.match(r.conflicts[0], /^Plan \(конфликт \d{4}-\d\d-\d\d \d\d-\d\d\)\.md$/);
    assert.match(fs.readFileSync(path.join(s.vault, 'Plan.md'), 'utf8'), /changed on the Mac/);
    assert.match(fs.readFileSync(path.join(s.vault, r.conflicts[0]), 'utf8'), /changed on the phone/);
    assert.doesNotMatch(fs.readFileSync(path.join(s.vault, 'Plan.md'), 'utf8'), /<<<<<<<|>>>>>>>/);
    assert.equal(r.pushed, true);
    run(s.other, 'pull', '-q', '--no-rebase', 'origin', 'main');
    assert.ok(fs.existsSync(path.join(s.other, r.conflicts[0])), 'the copy reached the other side too');
    assert.equal(run(s.vault, 'status', '--porcelain'), '', 'nothing left half-merged');
  } finally {
    s.cleanup();
  }
});

test('a note deleted on one side but edited on the other is kept', { skip: !hasGit }, async () => {
  const s = setup();
  try {
    run(s.other, 'rm', '-q', 'Plan.md');
    run(s.other, 'commit', '-q', '-m', 'delete');
    run(s.other, 'push', '-q', 'origin', 'main');
    fs.writeFileSync(path.join(s.vault, 'Plan.md'), '---\nstatus: work\n---\n\nstill working on it\n');
    const r = await syncVault(s.vault);
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.match(fs.readFileSync(path.join(s.vault, 'Plan.md'), 'utf8'), /still working on it/);
  } finally {
    s.cleanup();
  }
});

test('an empty remote gets the first push; a folder without a remote just commits', { skip: !hasGit }, async () => {
  const s = setup({ seed: false });
  try {
    fs.writeFileSync(path.join(s.vault, 'First.md'), 'first\n');
    const r = await syncVault(s.vault);
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.pushed, true);
    assert.match(run(s.root, `--git-dir=${s.remote}`, 'log', '--format=%s', 'main'), /mind-os: update notes/);

    const solo = path.join(s.root, 'solo');
    fs.mkdirSync(solo);
    run(solo, 'init', '-q', '-b', 'main');
    fs.writeFileSync(path.join(solo, 'A.md'), 'a\n');
    const r2 = await syncVault(solo);
    assert.equal(r2.skipped, 'no-remote');
    assert.equal(r2.committed, true, 'committed with a fallback identity');
  } finally {
    s.cleanup();
  }
});

test('an unreachable remote is reported, not thrown; a non-repo folder is skipped', { skip: !hasGit }, async () => {
  const s = setup();
  try {
    run(s.vault, 'remote', 'set-url', 'origin', path.join(s.root, 'missing.git'));
    const r = await syncVault(s.vault);
    assert.equal(r.ok, false);
    assert.equal(r.error, 'fetch');
    const plain = path.join(s.root, 'plain');
    fs.mkdirSync(plain);
    assert.equal(isGitRepo(plain), false);
    assert.equal((await syncVault(plain)).skipped, 'not-repo');
  } finally {
    s.cleanup();
  }
});

test('main.js: a Git vault asks once, then pulls notes pushed elsewhere and pushes local edits', { skip: !hasGit }, async () => {
  process.env.MINDOS_GIT_SYNC_MS = '3600000'; // no background timer during the test
  process.env.MINDOS_RESCAN_MS = '400';
  const { loadMainWithFakeElectron } = require('./helpers/fake-electron.js');
  const s = setup();
  const h = loadMainWithFakeElectron({ messageBoxResponse: 0 }); // "Sync"
  try {
    // Point the app's vault at the Git clone
    fs.rmSync(h.vault, { recursive: true, force: true });
    fs.cpSync(s.vault, h.vault, { recursive: true });
    const loaded = await h.invoke('vault:pick');
    assert.deepEqual(loaded.nodes.map(n => n.filePath), ['Plan.md']);
    await new Promise(r => setTimeout(r, 300));
    assert.deepEqual(h.asked, ['git-sync'], 'asked once whether to sync');

    // Claude pushes an idea; a sync brings it in and the watcher reports it to the window
    s.pushFromOther('Idea.md', '---\nstatus: idea\nsource: claude\n---\n\nfrom chat\n');
    const r = await h.invoke('vault:git-sync');
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.ok(fs.existsSync(path.join(h.vault, 'Idea.md')));
    await new Promise(r => setTimeout(r, 1200));
    const changed = h.sent.filter(m => m.ch === 'vault:external-change').flatMap(m => m.payload.changed.map(c => c.rel));
    assert.ok(changed.includes('Idea.md'), 'the new note reached the window');
    assert.ok(h.sent.some(m => m.ch === 'vault:git-status' && m.payload.manual && m.payload.ok), 'status sent for a manual sync');

    // An edit saved by the app goes back to GitHub
    await h.invoke('vault:write-note', { filePath: 'Plan.md', name: 'Plan', status: 'work', next: 'ship', notes: 'edited in the app', extraFrontmatter: '' });
    const r2 = await h.invoke('vault:git-sync');
    assert.equal(r2.pushed, true, JSON.stringify(r2));
    run(s.other, 'pull', '-q', '--no-rebase', 'origin', 'main');
    assert.match(fs.readFileSync(path.join(s.other, 'Plan.md'), 'utf8'), /edited in the app/);

    // Reopening the same vault does not ask again
    await h.invoke('vault:pick');
    await new Promise(r => setTimeout(r, 300));
    assert.equal(h.asked.length, 1);
  } finally {
    await h.cleanup();
    s.cleanup();
  }
});
