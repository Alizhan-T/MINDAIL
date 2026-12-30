// Loads main.js with a stubbed Electron so tests can call its real IPC handlers.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

function loadMainWithFakeElectron({ messageBoxResponse = 1 } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mindos-ext-'));
  const vault = path.join(tmp, 'vault');
  fs.mkdirSync(vault);
  const handlers = new Map();
  const syncHandlers = new Map();
  const sent = [];
  const asked = [];
  const menus = [];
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
      setPath() {},
      requestSingleInstanceLock: () => true,
      on() {},
      whenReady: () => ({ then: cb => { readyCb = cb; } }),
      quit() {}
    },
    BrowserWindow: FakeWindow,
    dialog: {
      showOpenDialog: async () => ({ canceled: false, filePaths: [vault] }),
      showMessageBox: async () => { asked.push('git-sync'); return { response: messageBoxResponse }; }
    },
    ipcMain: {
      handle: (ch, fn) => handlers.set(ch, fn),
      on: (ch, fn) => syncHandlers.set(ch, fn)
    },
    Menu: { buildFromTemplate: t => { menus.push(t); return {}; }, setApplicationMenu() {} },
    shell: { trashItem: async p => fs.unlinkSync(p), showItemInFolder() {}, openPath: async () => '', openExternal() {} }
  };

  const origLoad = Module._load;
  Module._load = function (request, ...rest) {
    if (request === 'electron') return fake;
    return origLoad.call(this, request, ...rest);
  };
  const mainPath = require.resolve('../../main.js');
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
  const menuItem = label => {
    const t = menus[menus.length - 1] || [];
    for (const top of t) for (const it of (top.submenu || [])) if (it.label === label) return it;
    return null;
  };
  return { vault, invoke, invokeSync, sent, asked, menus, menuItem, cleanup };
}

module.exports = { loadMainWithFakeElectron };
