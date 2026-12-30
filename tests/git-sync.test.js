// Git sync with a real git: a bare "GitHub" repo, the vault on the Mac, and a second clone that plays
// the part of another device pushing notes.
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
  const other = clone('other');
  if (seed) {
    fs.writeFileSync(path.join(other, 'Plan.md'), '---\nstatus: work\n---\n\nv1\n');
    run(other, 'add', '-A');
    run(other, 'commit', '-q', '-m', 'seed');
    run(other, 'push', '-q', '-u', 'origin', 'main');
    run(vault, 'pull', '-q', 'origin', 'main');
    run(vault, 'branch', '-q', '--set-upstream-to=origin/main', 'main');
  }
  const pushFromOther = (file, text, msg = 'other: change') => {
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
    s.pushFromOther('Idea from other device.md', '---\nstatus: idea\nsource: remote\n---\n\nnew idea\n', 'other: add idea');
    const r = await syncVault(s.vault);
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.pulled, true);
    assert.match(fs.readFileSync(path.join(s.vault, 'Idea from other device.md'), 'utf8'), /new idea/);
  } finally {
    s.cleanup();
  }
});

test('edits made in mind-os are committed and pushed', { skip: !hasGit }, async () => {
  const s = setup();
  try {
    fs.writeFileSync(path.join(s.vault, 'Plan.md'), '---\nstatus: work\n---\n\nv2 from the Mac\n');
    fs.writeFileSync(path.join(s.vault, 'New.md'), 'hello\n');
    const r = await syncVault(s.vault, { commitMessage: 'MINDAIL: update notes' });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.committed, true);
    assert.equal(r.pushed, true);
    run(s.other, 'pull', '-q', '--no-rebase', 'origin', 'main');
    assert.match(fs.readFileSync(path.join(s.other, 'Plan.md'), 'utf8'), /v2 from the Mac/);
    assert.ok(fs.existsSync(path.join(s.other, 'New.md')));
    assert.equal(run(s.vault, 'log', '-1', '--format=%s'), 'MINDAIL: update notes');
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

test('an empty remote gets the first push; a folder without a remote is left alone', { skip: !hasGit }, async () => {
  const s = setup({ seed: false });
  try {
    fs.writeFileSync(path.join(s.vault, 'First.md'), 'first\n');
    const r = await syncVault(s.vault);
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.pushed, true);
    assert.match(run(s.root, `--git-dir=${s.remote}`, 'log', '--format=%s', 'main'), /MINDAIL: update notes/);

    const solo = path.join(s.root, 'solo');
    fs.mkdirSync(solo);
    run(solo, 'init', '-q', '-b', 'main');
    fs.writeFileSync(path.join(solo, 'A.md'), 'a\n');
    const r2 = await syncVault(solo);
    assert.equal(r2.skipped, 'no-remote');
    assert.equal(r2.committed, false, 'nothing is committed when there is nowhere to sync');
    assert.equal(run(solo, 'status', '--porcelain'), '?? A.md');
  } finally {
    s.cleanup();
  }
});

test('a binary file changed on both sides is kept byte for byte as the conflict copy', { skip: !hasGit }, async () => {
  const s = setup();
  try {
    const bytes = n => Buffer.from(Array.from({ length: 256 }, (_, i) => (i * n) & 255));
    fs.mkdirSync(path.join(s.other, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(s.other, 'assets', 'map.png'), bytes(1));
    run(s.other, 'add', '-A'); run(s.other, 'commit', '-q', '-m', 'add image'); run(s.other, 'push', '-q', 'origin', 'main');
    await syncVault(s.vault);
    // both sides replace the image before the next sync
    fs.writeFileSync(path.join(s.other, 'assets', 'map.png'), bytes(3));
    run(s.other, 'add', '-A'); run(s.other, 'commit', '-q', '-m', 'phone image'); run(s.other, 'push', '-q', 'origin', 'main');
    fs.writeFileSync(path.join(s.vault, 'assets', 'map.png'), bytes(7));
    const r = await syncVault(s.vault);
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.conflicts.length, 1);
    assert.match(r.conflicts[0], /^assets\/map \(conflict .+\)\.png$/);
    assert.ok(fs.readFileSync(path.join(s.vault, 'assets', 'map.png')).equals(bytes(7)), 'local image untouched');
    assert.ok(fs.readFileSync(path.join(s.vault, r.conflicts[0])).equals(bytes(3)), 'other version kept exactly');
  } finally {
    s.cleanup();
  }
});

test('only notes and already-tracked files are sent: a stray .env stays local', { skip: !hasGit }, async () => {
  const s = setup();
  try {
    fs.writeFileSync(path.join(s.vault, '.env'), 'TOKEN=secret\n');
    fs.writeFileSync(path.join(s.vault, 'download.zip'), 'zip');
    fs.mkdirSync(path.join(s.vault, 'Projects'));
    fs.writeFileSync(path.join(s.vault, 'Projects', 'Deep.md'), 'deep note\n');
    const r = await syncVault(s.vault);
    assert.equal(r.ok, true, JSON.stringify(r));
    const pushed = run(s.root, `--git-dir=${s.remote}`, 'ls-tree', '-r', '--name-only', 'main').split('\n');
    assert.ok(pushed.includes('Projects/Deep.md'), 'notes in subfolders are sent');
    assert.ok(!pushed.includes('.env') && !pushed.includes('download.zip'), `nothing else is sent: ${pushed}`);
  } finally {
    s.cleanup();
  }
});

test('a failing git add is reported as an error with git\'s message', { skip: !hasGit }, async () => {
  const s = setup();
  try {
    fs.writeFileSync(path.join(s.vault, 'Plan.md'), 'changed\n');
    fs.writeFileSync(path.join(s.vault, '.git', 'index.lock'), ''); // another git process "holds" the index
    const r = await syncVault(s.vault);
    assert.equal(r.ok, false);
    assert.equal(r.error, 'add');
    assert.match(r.detail, /index\.lock/);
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

    // Another device pushes an idea; a sync brings it in and the watcher reports it to the window
    s.pushFromOther('Idea.md', '---\nstatus: idea\nsource: remote\n---\n\nfrom remote\n');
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

test('main.js: "Sync with GitHub" is only available for a repository with a remote', { skip: !hasGit }, async () => {
  process.env.MINDOS_GIT_SYNC_MS = '3600000';
  const { loadMainWithFakeElectron } = require('./helpers/fake-electron.js');
  const h = loadMainWithFakeElectron({ messageBoxResponse: 0 });
  try {
    run(h.vault, 'init', '-q', '-b', 'main'); // local repo, no remote
    fs.writeFileSync(path.join(h.vault, 'A.md'), 'a\n');
    await h.invoke('vault:pick');
    await new Promise(r => setTimeout(r, 300));
    assert.equal(h.asked.length, 0, 'no question without a remote');
    assert.equal(h.menuItem('Sync with GitHub').enabled, false);
    assert.equal(h.menuItem('Sync Now').enabled, false);
    assert.equal(run(h.vault, 'status', '--porcelain'), '?? A.md', 'nothing committed');

    const bare = path.join(path.dirname(h.vault), 'remote.git');
    run(path.dirname(h.vault), 'init', '-q', '--bare', '-b', 'main', bare);
    run(h.vault, 'remote', 'add', 'origin', bare);
    await h.invoke('vault:pick');
    await new Promise(r => setTimeout(r, 300));
    assert.equal(h.asked.length, 1, 'asked once now that there is a remote');
    assert.equal(h.menuItem('Sync with GitHub').enabled, true);
    assert.equal(h.menuItem('Sync with GitHub').checked, true);
  } finally {
    await h.cleanup();
  }
});

test('resolving a conflict does not pick up stray files either', { skip: !hasGit }, async () => {
  const s = setup();
  try {
    s.pushFromOther('Plan.md', '---\nstatus: work\n---\n\nphone\n');
    fs.writeFileSync(path.join(s.vault, 'Plan.md'), '---\nstatus: work\n---\n\nmac\n');
    fs.writeFileSync(path.join(s.vault, '.env'), 'TOKEN=secret\n');
    fs.writeFileSync(path.join(s.vault, 'scratch.txt'), 'draft\n');
    const r = await syncVault(s.vault);
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.conflicts.length, 1);
    const pushed = run(s.root, `--git-dir=${s.remote}`, 'ls-tree', '-r', '--name-only', 'main').split('\n');
    assert.ok(pushed.includes(r.conflicts[0]), 'the conflict copy is pushed');
    assert.ok(!pushed.includes('.env') && !pushed.includes('scratch.txt'), `stray files stay local: ${pushed}`);
    assert.match(run(s.vault, 'status', '--porcelain'), /\?\? \.env/);
  } finally {
    s.cleanup();
  }
});
