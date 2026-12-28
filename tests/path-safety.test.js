// mind-os must never read, write, rename or delete anything outside the vault folder.
// These tests call the real IPC handlers in main.js (with a stubbed Electron).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadMainWithFakeElectron } = require('./helpers/fake-electron.js');

const note = (filePath, notes = 'hacked') => ({ filePath, name: 'x', status: 'idea', next: '', notes, extraFrontmatter: '' });

// Sets up: vault/, outside/secret.md, vault/escape.md -> outside/secret.md, vault/linked -> outside/
async function setup(t) {
  const h = loadMainWithFakeElectron();
  const outsideDir = path.join(path.dirname(h.vault), 'outside');
  fs.mkdirSync(outsideDir);
  const secret = path.join(outsideDir, 'secret.md');
  fs.writeFileSync(secret, 'secret\n');
  fs.writeFileSync(path.join(h.vault, 'Normal.md'), 'normal\n');
  try {
    fs.symlinkSync(secret, path.join(h.vault, 'escape.md'));
    fs.symlinkSync(outsideDir, path.join(h.vault, 'linked'), 'dir');
  } catch {
    await h.cleanup();
    t.skip('this system does not allow creating symlinks');
    return null;
  }
  const loaded = await h.invoke('vault:pick');
  return { h, outsideDir, secret, loaded };
}

test('opening a vault does not follow symlinks to files or folders outside it', async (t) => {
  const s = await setup(t);
  if (!s) return;
  try {
    assert.deepEqual(s.loaded.nodes.map(n => n.filePath), ['Normal.md']);
  } finally {
    await s.h.cleanup();
  }
});

test('writing through a symlinked file or folder, or via ../, is refused', async (t) => {
  const s = await setup(t);
  if (!s) return;
  const { h, outsideDir, secret } = s;
  try {
    await assert.rejects(h.invoke('vault:write-note', note('escape.md')), /Invalid note path/);
    await assert.rejects(h.invoke('vault:write-note', note('linked/new.md')), /Invalid note path/);
    await assert.rejects(h.invoke('vault:write-note', note('../outside/secret.md')), /Invalid note path/);
    await assert.rejects(h.invoke('vault:write-note', note('Normal.txt')), /Invalid note path/);
    assert.equal(h.invokeSync('vault:write-note-sync', note('escape.md')), false);
    assert.equal(h.invokeSync('vault:write-note-sync', note('linked/new.md')), false);

    assert.equal(fs.readFileSync(secret, 'utf8'), 'secret\n', 'outside file untouched');
    assert.deepEqual(fs.readdirSync(outsideDir), ['secret.md'], 'nothing created outside');
  } finally {
    await h.cleanup();
  }
});

test('absolute paths are treated as paths inside the vault', async (t) => {
  const s = await setup(t);
  if (!s) return;
  const { h, outsideDir } = s;
  try {
    const abs = path.join(outsideDir, 'abs.md').split(path.sep).join('/');
    const res = await h.invoke('vault:write-note', note(abs, 'inside'));
    assert.ok(!fs.existsSync(path.join(outsideDir, 'abs.md')), 'not written to the absolute location');
    assert.ok(fs.existsSync(path.join(h.vault, ...res.filePath.split('/'))), 'written inside the vault instead');
  } finally {
    await h.cleanup();
  }
});

test('renaming cannot move a note out of the vault or rename a symlinked file', async (t) => {
  const s = await setup(t);
  if (!s) return;
  const { h, outsideDir, secret } = s;
  try {
    await assert.rejects(h.invoke('vault:rename-note', { oldFilePath: 'escape.md', newName: 'Moved', note: note('escape.md') }), /Invalid source path/);
    await assert.rejects(h.invoke('vault:rename-note', { oldFilePath: 'linked/secret.md', newName: 'Moved', note: note('linked/secret.md') }), /Invalid source path/);
    assert.equal(h.invokeSync('vault:rename-note-sync', { oldFilePath: 'escape.md', newName: 'Moved', note: note('escape.md') }), null);

    // A new name with path pieces stays a plain file name inside the note's folder
    const res = await h.invoke('vault:rename-note', { oldFilePath: 'Normal.md', newName: '../../outside/evil', note: note('Normal.md', 'normal') });
    assert.ok(!res.filePath.includes('/'), `stays in the vault root: ${res.filePath}`);
    assert.ok(fs.existsSync(path.join(h.vault, res.filePath)));
    assert.deepEqual(fs.readdirSync(outsideDir), ['secret.md']);
    assert.equal(fs.readFileSync(secret, 'utf8'), 'secret\n');
  } finally {
    await h.cleanup();
  }
});

test('deleting through a symlink or outside the vault is refused', async (t) => {
  const s = await setup(t);
  if (!s) return;
  const { h, secret } = s;
  try {
    await assert.rejects(h.invoke('vault:delete-note', 'escape.md'), /Invalid delete path/);
    await assert.rejects(h.invoke('vault:delete-note', 'linked/secret.md'), /Invalid delete path/);
    await assert.rejects(h.invoke('vault:delete-note', '../outside/secret.md'), /Invalid delete path/);
    assert.ok(fs.existsSync(secret), 'outside file still there');
    assert.ok(fs.existsSync(path.join(h.vault, 'escape.md')), 'the symlink itself was not removed either');
  } finally {
    await h.cleanup();
  }
});
