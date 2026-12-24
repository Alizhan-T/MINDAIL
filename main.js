// mind-os — Desktop Electron main process & Obsidian-compatible .md vault bridge
const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { pathToFileURL } = require('url');
const fsp = fs.promises;
const {
  sanitizeFileName,
  parseMarkdownNote,
  serializeMarkdownNote,
  parseInboxMd,
  serializeInboxMd
} = require('./vault-utils.js');

const CONFIG_FILE = () => path.join(app.getPath('userData'), 'mind-os-config.json');
const INBOX_FILE = '_inbox.md';
const IGNORED_DIRS = new Set(['.obsidian', '.git', '.trash', 'node_modules', '.DS_Store']);
const MAX_VAULT_FILES = 1500;

let mainWindow = null;
let currentVaultDir = null;
let currentLang = 'en';

// ---------------- Config Persistence ----------------
function loadConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE(), 'utf8'));
  } catch {
    return {};
  }
}

function saveConfig(patch) {
  try {
    const next = { ...loadConfig(), ...patch };
    fs.mkdirSync(path.dirname(CONFIG_FILE()), { recursive: true });
    fs.writeFileSync(CONFIG_FILE(), JSON.stringify(next, null, 2), 'utf8');
  } catch {}
}

// ---------------- Path Safety ----------------
function resolveRealOrNearest(targetPath) {
  let cur = path.resolve(targetPath);
  const trailing = [];
  while (!fs.existsSync(cur)) {
    const parent = path.dirname(cur);
    if (parent === cur) break;
    trailing.unshift(path.basename(cur));
    cur = parent;
  }
  try {
    const baseReal = fs.existsSync(cur) ? fs.realpathSync(cur) : cur;
    return trailing.length ? path.join(baseReal, ...trailing) : baseReal;
  } catch {
    return path.resolve(targetPath);
  }
}

function isInsideVault(vaultDir, targetPath) {
  if (!vaultDir || !targetPath) return false;
  let root;
  try {
    root = fs.existsSync(vaultDir) ? fs.realpathSync(vaultDir) : path.resolve(vaultDir);
  } catch {
    root = path.resolve(vaultDir);
  }
  const full = resolveRealOrNearest(targetPath);
  const rel = path.relative(root, full);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function makeNodeId(relPath) {
  return 'f_' + crypto.createHash('sha256').update(String(relPath || ''), 'utf8').digest('base64url').slice(0, 20);
}

function toPosixRel(vaultDir, absPath) {
  return path.relative(vaultDir, absPath).split(path.sep).join('/');
}

function fromPosixRel(vaultDir, relPath) {
  const parts = String(relPath || '').split('/').filter(Boolean);
  return path.join(vaultDir, ...parts);
}

// ---------------- Vault Directory Scanning ----------------
async function collectMarkdownFiles(rootDir, currentDir = rootDir, depth = 0) {
  if (depth > 6) return [];
  const entries = await fsp.readdir(currentDir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.') || IGNORED_DIRS.has(entry.name)) continue;
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      const nested = await collectMarkdownFiles(rootDir, full, depth + 1);
      results.push(...nested);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      const rel = toPosixRel(rootDir, full);
      if (rel.toLowerCase() === INBOX_FILE.toLowerCase()) continue;
      results.push({ abs: full, rel });
    }
  }
  return results;
}

async function readVault(vaultDir) {
  if (!vaultDir || !fs.existsSync(vaultDir)) return null;
  const files = await collectMarkdownFiles(vaultDir);
  const totalFiles = files.length;
  const truncated = totalFiles > MAX_VAULT_FILES;
  const nodes = [];
  for (const f of files.slice(0, MAX_VAULT_FILES)) {
    try {
      const raw = await fsp.readFile(f.abs, 'utf8');
      nodes.push(parseMarkdownNote(raw, f.rel, makeNodeId(f.rel)));
    } catch {}
  }

  let inbox = [];
  const inboxPath = path.join(vaultDir, INBOX_FILE);
  if (fs.existsSync(inboxPath)) {
    try {
      inbox = parseInboxMd(await fsp.readFile(inboxPath, 'utf8'));
    } catch {}
  }

  return {
    vaultPath: vaultDir,
    vaultName: path.basename(vaultDir),
    nodes,
    inbox,
    totalFiles,
    truncated
  };
}

function pickUniqueFilePathSync(vaultDir, folderRel, desiredName, ignoreAbs = null) {
  const safeBase = sanitizeFileName(desiredName);
  const dirAbs = folderRel ? fromPosixRel(vaultDir, folderRel) : vaultDir;
  let candidate = path.join(dirAbs, `${safeBase}.md`);
  let n = 2;
  while (fs.existsSync(candidate) && (!ignoreAbs || path.resolve(candidate).toLowerCase() !== path.resolve(ignoreAbs).toLowerCase())) {
    candidate = path.join(dirAbs, `${safeBase} ${n}.md`);
    n++;
  }
  return candidate;
}

async function pickUniqueFilePath(vaultDir, folderRel, desiredName, ignoreAbs = null) {
  return pickUniqueFilePathSync(vaultDir, folderRel, desiredName, ignoreAbs);
}

// ---------------- IPC Handlers ----------------
function registerIpc() {
  ipcMain.handle('vault:info', async () => {
    const cfg = loadConfig();
    if (cfg.vaultDir && fs.existsSync(cfg.vaultDir)) {
      currentVaultDir = cfg.vaultDir;
      return { vaultPath: currentVaultDir, vaultName: path.basename(currentVaultDir) };
    }
    return null;
  });

  ipcMain.handle('vault:pick', async () => {
    const ru = currentLang === 'ru';
    const res = await dialog.showOpenDialog(mainWindow, {
      title: ru ? 'Выбери папку хранилища mind-os (.md)' : 'Choose mind-os Markdown vault folder',
      buttonLabel: ru ? 'Открыть хранилище' : 'Open Vault',
      properties: ['openDirectory', 'createDirectory']
    });
    if (res.canceled || !res.filePaths[0]) return null;
    currentVaultDir = res.filePaths[0];
    saveConfig({ vaultDir: currentVaultDir });
    return readVault(currentVaultDir);
  });

  ipcMain.handle('vault:read', async () => {
    if (!currentVaultDir || !fs.existsSync(currentVaultDir)) return null;
    return readVault(currentVaultDir);
  });

  ipcMain.handle('vault:close', async () => {
    currentVaultDir = null;
    saveConfig({ vaultDir: null });
    return true;
  });

  // Synchronous save used when the window is closing, so the last keystrokes are never lost
  ipcMain.on('vault:write-note-sync', (ev, note) => {
    try {
      if (!currentVaultDir || !note) throw new Error('skip');
      const absPath = note.filePath
        ? fromPosixRel(currentVaultDir, note.filePath)
        : pickUniqueFilePathSync(currentVaultDir, '', note.name || 'Untitled');
      if (!isInsideVault(currentVaultDir, absPath) || !absPath.toLowerCase().endsWith('.md')) throw new Error('bad path');
      fs.mkdirSync(path.dirname(absPath), { recursive: true });
      fs.writeFileSync(absPath, serializeMarkdownNote(note), 'utf8');
      ev.returnValue = true;
    } catch {
      ev.returnValue = false;
    }
  });

  ipcMain.on('vault:rename-note-sync', (ev, payload) => {
    try {
      const { oldFilePath, newName, note } = payload || {};
      if (!currentVaultDir || !newName) throw new Error('skip');
      const oldAbs = oldFilePath ? fromPosixRel(currentVaultDir, oldFilePath) : null;
      if (oldAbs && (!isInsideVault(currentVaultDir, oldAbs) || !oldAbs.toLowerCase().endsWith('.md'))) {
        throw new Error('bad src');
      }
      const folderRel = oldFilePath ? path.posix.dirname(oldFilePath) : '';
      const cleanFolder = folderRel === '.' ? '' : folderRel;
      const targetAbs = pickUniqueFilePathSync(currentVaultDir, cleanFolder, newName, oldAbs);
      if (!isInsideVault(currentVaultDir, targetAbs)) throw new Error('bad target');
      fs.mkdirSync(path.dirname(targetAbs), { recursive: true });
      if (oldAbs && fs.existsSync(oldAbs) && path.resolve(oldAbs) !== path.resolve(targetAbs)) {
        fs.renameSync(oldAbs, targetAbs);
      }
      if (note) {
        fs.writeFileSync(targetAbs, serializeMarkdownNote(note), 'utf8');
      }
      ev.returnValue = {
        filePath: toPosixRel(currentVaultDir, targetAbs),
        name: path.basename(targetAbs, '.md')
      };
    } catch {
      ev.returnValue = null;
    }
  });

  ipcMain.handle('vault:write-note', async (_ev, note) => {
    if (!currentVaultDir) throw new Error('No vault open');
    let absPath;
    if (note.filePath) {
      absPath = fromPosixRel(currentVaultDir, note.filePath);
      if (!isInsideVault(currentVaultDir, absPath) || !absPath.toLowerCase().endsWith('.md')) {
        throw new Error('Invalid note path');
      }
    } else {
      absPath = await pickUniqueFilePath(currentVaultDir, '', note.name || 'Untitled');
    }
    await fsp.mkdir(path.dirname(absPath), { recursive: true });
    await fsp.writeFile(absPath, serializeMarkdownNote(note), 'utf8');
    return {
      filePath: toPosixRel(currentVaultDir, absPath),
      name: path.basename(absPath, '.md')
    };
  });

  ipcMain.handle('vault:rename-note', async (_ev, { oldFilePath, newName, note }) => {
    if (!currentVaultDir) throw new Error('No vault open');
    const oldAbs = oldFilePath ? fromPosixRel(currentVaultDir, oldFilePath) : null;
    if (oldAbs && (!isInsideVault(currentVaultDir, oldAbs) || !oldAbs.toLowerCase().endsWith('.md'))) {
      throw new Error('Invalid source path');
    }
    const folderRel = oldFilePath ? path.posix.dirname(oldFilePath) : '';
    const cleanFolder = folderRel === '.' ? '' : folderRel;
    const targetAbs = await pickUniqueFilePath(currentVaultDir, cleanFolder, newName, oldAbs);
    if (!isInsideVault(currentVaultDir, targetAbs)) throw new Error('Invalid target path');

    await fsp.mkdir(path.dirname(targetAbs), { recursive: true });
    if (oldAbs && fs.existsSync(oldAbs) && path.resolve(oldAbs) !== path.resolve(targetAbs)) {
      await fsp.rename(oldAbs, targetAbs);
    }
    if (note) {
      await fsp.writeFile(targetAbs, serializeMarkdownNote(note), 'utf8');
    }
    return {
      filePath: toPosixRel(currentVaultDir, targetAbs),
      name: path.basename(targetAbs, '.md')
    };
  });

  ipcMain.handle('vault:delete-note', async (_ev, relPath) => {
    if (!currentVaultDir || !relPath) return false;
    const absPath = fromPosixRel(currentVaultDir, relPath);
    if (!isInsideVault(currentVaultDir, absPath) || !absPath.toLowerCase().endsWith('.md')) {
      throw new Error('Invalid delete path');
    }
    if (!fs.existsSync(absPath)) return true;
    try {
      await shell.trashItem(absPath);
    } catch {
      await fsp.unlink(absPath);
    }
    return true;
  });

  ipcMain.handle('vault:write-inbox', async (_ev, inboxItems) => {
    if (!currentVaultDir) return false;
    const inboxPath = path.join(currentVaultDir, INBOX_FILE);
    const heading = currentLang === 'ru' ? 'Входящие' : 'Inbox';
    if (!inboxItems || inboxItems.length === 0) {
      if (fs.existsSync(inboxPath)) {
        await fsp.writeFile(inboxPath, serializeInboxMd([], heading), 'utf8');
      }
      return true;
    }
    await fsp.writeFile(inboxPath, serializeInboxMd(inboxItems, heading), 'utf8');
    return true;
  });

  ipcMain.handle('vault:reveal', async (_ev, relPath) => {
    if (!currentVaultDir) return false;
    if (relPath) {
      const absPath = fromPosixRel(currentVaultDir, relPath);
      if (isInsideVault(currentVaultDir, absPath) && fs.existsSync(absPath)) {
        shell.showItemInFolder(absPath);
        return true;
      }
    }
    await shell.openPath(currentVaultDir);
    return true;
  });

  ipcMain.handle('app:set-lang', async (_ev, lang) => {
    currentLang = lang === 'ru' ? 'ru' : 'en';
    saveConfig({ lang: currentLang });
    buildMenu();
    return true;
  });
}

// ---------------- Native Application Menu ----------------
function sendMenu(action) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('menu:action', action);
  }
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const ru = currentLang === 'ru';
  const L = (en, r) => (ru ? r : en);
  const template = [
    ...(isMac ? [{
      label: 'mind-os',
      submenu: [
        { role: 'about', label: L('About mind-os', 'О mind-os') },
        { type: 'separator' },
        { role: 'hide', label: L('Hide mind-os', 'Скрыть mind-os') },
        { role: 'hideOthers', label: L('Hide Others', 'Скрыть остальные') },
        { role: 'unhide', label: L('Show All', 'Показать все') },
        { type: 'separator' },
        { role: 'quit', label: L('Quit mind-os', 'Выйти из mind-os') }
      ]
    }] : []),
    {
      label: L('File', 'Файл'),
      submenu: [
        { label: L('New Note', 'Новая заметка'), accelerator: 'CmdOrCtrl+N', click: () => sendMenu('new-note') },
        { label: L('Open Vault Folder…', 'Открыть папку хранилища…'), accelerator: 'CmdOrCtrl+O', click: () => sendMenu('open-vault') },
        { label: L('Reload Vault', 'Обновить из папки'), accelerator: 'CmdOrCtrl+Shift+R', click: () => sendMenu('reload-vault') },
        { type: 'separator' },
        isMac ? { role: 'close', label: L('Close Window', 'Закрыть окно') } : { role: 'quit', label: L('Quit', 'Выход') }
      ]
    },
    {
      label: L('Edit', 'Правка'),
      submenu: [
        { role: 'undo', label: L('Undo', 'Отменить') },
        { role: 'redo', label: L('Redo', 'Повторить') },
        { type: 'separator' },
        { role: 'cut', label: L('Cut', 'Вырезать') },
        { role: 'copy', label: L('Copy', 'Копировать') },
        { role: 'paste', label: L('Paste', 'Вставить') },
        { role: 'selectAll', label: L('Select All', 'Выделить всё') }
      ]
    },
    {
      label: L('View', 'Вид'),
      submenu: [
        { label: L('Graph', 'Граф'), accelerator: 'CmdOrCtrl+1', click: () => sendMenu('mode-graph') },
        { label: L('Split View', 'Разделённый экран'), accelerator: 'CmdOrCtrl+2', click: () => sendMenu('mode-split') },
        { label: L('Editor', 'Редактор'), accelerator: 'CmdOrCtrl+3', click: () => sendMenu('mode-editor') },
        { type: 'separator' },
        { label: L('Toggle Reading / Edit View', 'Режим чтения / правки'), accelerator: 'CmdOrCtrl+E', click: () => sendMenu('toggle-preview') },
        { label: L('Toggle Theme', 'Переключить тему'), accelerator: 'CmdOrCtrl+Shift+L', click: () => sendMenu('toggle-theme') },
        { type: 'separator' },
        { role: 'togglefullscreen', label: L('Toggle Full Screen', 'Полноэкранный режим') },
        { role: 'toggleDevTools', label: L('Developer Tools', 'Инструменты разработчика') }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------------- Window Creation ----------------
function createWindow() {
  const isMac = process.platform === 'darwin';
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 520,
    minHeight: 540,
    title: 'mind-os',
    backgroundColor: '#030304',
    icon: path.join(__dirname, 'build', isMac ? 'icon.icns' : 'icon.png'),
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: isMac ? { x: 14, y: 15 } : undefined,
    autoHideMenuBar: !isMac,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  const appIndexPath = path.join(__dirname, 'index.html');
  const appIndexUrl = pathToFileURL(appIndexPath).href;
  mainWindow.loadFile(appIndexPath);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (url !== appIndexUrl) {
      e.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    const cfg = loadConfig();
    currentLang = cfg.lang === 'ru' ? 'ru' : 'en';
    registerIpc();
    buildMenu();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
