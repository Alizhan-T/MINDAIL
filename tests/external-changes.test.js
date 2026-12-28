// Runs main.js against a stubbed Electron to check that edits made by other apps are never overwritten
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

process.env.MINDOS_RESCAN_MS = '400';

function loadMainWithFakeElectron() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mindos-ext-'));
  const vault = path.join(tmp, 'vault');
  fs.mkdirSync(vault);
  const handlers = new Map();
  const syncHandlers = new Map();
  const sent = [];
  let readyCb = null;

  class FakeWindow {
    constructor() {
      this.webContents = {
        send: (ch, payload) => sent.push({ ch, payload }),
        setWindowOpenHandler() {},
        on() {}
      };
    }
    loadFile() {}
    on() {}
    isDestroyed() { return false; }
    static getAllWindows() { return [1]; }
  }

  const fake = {
    app: {
      getPath: () => path.join(tmp, 'userData'),
      requestSingleInstanceLock: () => true,
      on() {},
      whenReady: () => ({ then: cb => { readyCb = cb; } }),
      quit() {}
    },
    BrowserWindow: FakeWindow,
    dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [vault] }) },
    ipcMain: {
      handle: (ch, fn) => handlers.set(ch, fn),
      on: (ch, fn) => syncHandlers.set(ch, fn)
    },
    Menu: { buildFromTemplate: () => ({}), setApplicationMenu() {} },
    shell: { trashItem: async p => fs.unlinkSync(p), showItemInFolder() {}, openPath: async () => '', openExternal() {} }
  };

  const origLoad = Module._load;
  Module._load = function (request, ...rest) {
    if (request === 'electron') return fake;
    return origLoad.call(this, request, ...rest);
  };
  const mainPath = require.resolve('../main.js');
  delete require.cache[mainPath];
  try {
    require(mainPath);
  } finally {
    Module._load = origLoad;
  }
  readyCb();

  const invoke = (ch, arg) => handlers.get(ch)({}, arg);
  const invokeSync = (ch, arg) => { const ev = {}; syncHandlers.get(ch)(ev, arg); return ev.returnValue; };
  const cleanup = async () => {
    await invoke('vault:close');
    fs.rmSync(tmp, { recursive: true, force: true });
  };
  return { vault, invoke, invokeSync, sent, cleanup };
}

const wait = ms => new Promise(r => setTimeout(r, ms));
const noteOf = (filePath, notes) => ({ filePath, name: path.basename(filePath, '.md'), status: 'work', next: '', notes, extraFrontmatter: '' });

test('writing a note that was edited outside mind-os keeps the other version as a conflict copy', async () => {
  const h = loadMainWithFakeElectron();
  try {
    fs.writeFileSync(path.join(h.vault, 'Plan.md'), '---\nstatus: idea\n---\n\noriginal\n');
    const loaded = await h.invoke('vault:pick');
    assert.equal(loaded.nodes.length, 1);

    // Another app edits the file, then mind-os saves its own edit of the same note
    fs.writeFileSync(path.join(h.vault, 'Plan.md'), '---\nstatus: idea\n---\n\nedited in VS Code\n');
    const res = await h.invoke('vault:write-note', noteOf('Plan.md', 'edited in mind-os'));

    assert.ok(res.conflictCopy, 'conflict copy should be reported');
    assert.match(res.conflictCopy.filePath, /^Plan \(conflict \d{4}-\d\d-\d\d \d\d-\d\d\)\.md$/);
    assert.match(fs.readFileSync(path.join(h.vault, 'Plan.md'), 'utf8'), /edited in mind-os/);
    assert.match(fs.readFileSync(path.join(h.vault, res.conflictCopy.filePath), 'utf8'), /edited in VS Code/);

    // A normal follow-up save makes no new copies
    const res2 = await h.invoke('vault:write-note', noteOf('Plan.md', 'edited in mind-os again'));
    assert.equal(res2.conflictCopy, null);
    assert.equal(fs.readdirSync(h.vault).filter(f => f.endsWith('.md')).length, 2);
  } finally {
    await h.cleanup();
  }
});

test('the synchronous save on window close is conflict-checked too', async () => {
  const h = loadMainWithFakeElectron();
  try {
    fs.writeFileSync(path.join(h.vault, 'Log.md'), 'v1\n');
    await h.invoke('vault:pick');
    fs.writeFileSync(path.join(h.vault, 'Log.md'), 'v2 from git pull\n');
    assert.equal(h.invokeSync('vault:write-note-sync', noteOf('Log.md', 'local')), true);
    const copies = fs.readdirSync(h.vault).filter(f => f.startsWith('Log (conflict'));
    assert.equal(copies.length, 1);
    assert.equal(fs.readFileSync(path.join(h.vault, copies[0]), 'utf8'), 'v2 from git pull\n');
  } finally {
    await h.cleanup();
  }
});

test('renaming a note that was edited outside mind-os keeps the other version', async () => {
  const h = loadMainWithFakeElectron();
  try {
    fs.writeFileSync(path.join(h.vault, 'Old.md'), 'v1\n');
    await h.invoke('vault:pick');
    fs.writeFileSync(path.join(h.vault, 'Old.md'), 'external\n');
    const res = await h.invoke('vault:rename-note', { oldFilePath: 'Old.md', newName: 'New', note: noteOf('Old.md', 'local') });
    assert.equal(res.filePath, 'New.md');
    assert.ok(res.conflictCopy);
    assert.equal(fs.readFileSync(path.join(h.vault, res.conflictCopy.filePath), 'utf8'), 'external\n');
    assert.match(fs.readFileSync(path.join(h.vault, 'New.md'), 'utf8'), /local/);
    assert.ok(!fs.existsSync(path.join(h.vault, 'Old.md')));
  } finally {
    await h.cleanup();
  }
});

test('the folder watcher reports outside edits, new and deleted files, but not mind-os own writes', async (t) => {
  const h = loadMainWithFakeElectron();
  try {
    fs.mkdirSync(path.join(h.vault, 'Sub'));
    fs.writeFileSync(path.join(h.vault, 'A.md'), 'a1\n');
    fs.writeFileSync(path.join(h.vault, 'Sub', 'B.md'), 'b1\n');
    await h.invoke('vault:pick');
    await wait(150);

    // Our own save must not come back as an "external" change
    await h.invoke('vault:write-note', noteOf('A.md', 'own write'));
    await wait(700);
    const own = h.sent.filter(m => m.ch === 'vault:external-change');
    if (own.length === 0 && !watcherWorks()) {
      t.skip('recursive fs.watch is not available here');
      return;
    }
    assert.equal(own.length, 0, 'own writes are ignored');

    fs.writeFileSync(path.join(h.vault, 'Sub', 'B.md'), 'b2 edited elsewhere\n');
    fs.writeFileSync(path.join(h.vault, 'C.md'), 'new file\n');
    fs.unlinkSync(path.join(h.vault, 'A.md'));
    await wait(900);

    const batches = h.sent.filter(m => m.ch === 'vault:external-change').map(m => m.payload);
    const changed = batches.flatMap(b => b.changed.map(c => c.rel));
    const removed = batches.flatMap(b => b.removed);
    assert.ok(changed.includes('Sub/B.md'), 'edit in a subfolder is reported');
    assert.ok(changed.includes('C.md'), 'new file is reported');
    assert.ok(removed.includes('A.md'), 'deleted file is reported');
    const b = batches.flatMap(x => x.changed).find(c => c.rel === 'Sub/B.md');
    assert.match(b.note.notes, /b2 edited elsewhere/);

    // Other apps often save by writing a temp file and renaming it over the note (VS Code, git)
    await h.invoke('vault:ack-external', { rel: 'C.md', token: batches.flatMap(x => x.changed).find(c => c.rel === 'C.md').token });
    h.sent.length = 0;
    fs.writeFileSync(path.join(h.vault, '.C.md.swp'), 'replaced atomically\n');
    fs.renameSync(path.join(h.vault, '.C.md.swp'), path.join(h.vault, 'C.md'));
    await wait(1200);
    fs.unlinkSync(path.join(h.vault, 'C.md'));
    await wait(1200);
    const later = h.sent.filter(m => m.ch === 'vault:external-change').map(m => m.payload);
    const replaced = later.flatMap(x => x.changed).find(c => c.rel === 'C.md');
    assert.ok(replaced && /replaced atomically/.test(replaced.note.notes), 'atomic replace is reported');
    assert.ok(later.flatMap(x => x.removed).includes('C.md'), 'deleting a replaced file is reported');

    // After the app accepts the changes, the same state is not reported again
    await h.invoke('vault:ack-external', { rel: 'C.md', token: null });
    await h.invoke('vault:ack-external', { rel: 'A.md', token: null });
    await h.invoke('vault:ack-external', { rel: 'Sub/B.md', token: b.token });
    h.sent.length = 0;
    fs.utimesSync(path.join(h.vault, 'Sub', 'B.md'), new Date(), new Date()); // touch only
    await wait(700);
    assert.equal(h.sent.filter(m => m.ch === 'vault:external-change').length, 0);
  } finally {
    await h.cleanup();
  }
});

function watcherWorks() {
  try {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mindos-w-'));
    const w = fs.watch(dir, { recursive: true }, () => {});
    w.close();
    fs.rmSync(dir, { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}
