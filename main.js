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
const { syncVault, isGitRepo, hasRemote } = require('./git-sync.js');

// The app is shown as MINDAIL, but its data stays in the folder it used as mind-os
// (settings, notes kept in browser storage), so renaming loses nothing.
app.setPath('userData', path.join(app.getPath('appData'), 'mind-os'));

const CONFIG_FILE = () => path.join(app.getPath('userData'), 'mind-os-config.json');
const INBOX_FILE = '_inbox.md';
const IGNORED_DIRS = new Set(['.obsidian', '.git', '.trash', 'node_modules', '.DS_Store']);
const MAX_VAULT_FILES = 1500;
// Folder nesting mind-os reads. Deep enough for real vaults; deeper folders are reported, never skipped silently.
const MAX_FOLDER_DEPTH = 24;
const RESCAN_MS = Number(process.env.MINDOS_RESCAN_MS) || 5000;

let mainWindow = null;
let currentVaultDir = null;
let currentLang = 'en';

// ---------------- External Change Tracking ----------------
// relPath -> sha256 of the content mind-os last read from or wrote to disk.
// If a file on disk no longer matches it, something else (an editor, git, sync) changed it.
const knownHashes = new Map();
// relPath -> "size:mtime" seen together with that hash, so re-checks can skip unchanged files without reading them
const knownStats = new Map();
let vaultWatcher = null;
let rescanInterval = null;
let watchTimer = null;
const watchQueue = new Set();
let watchFullRescan = false;

const statSig = absPath => {
  try {
    const st = fs.statSync(absPath);
    return st.isFile() ? `${st.size}:${st.mtimeMs}` : null;
  } catch {
    return null;
  }
};

function rememberFile(rel, absPath, hash) {
  knownHashes.set(rel, hash);
  const sig = statSig(absPath);
  if (sig) knownStats.set(rel, sig);
  else knownStats.delete(rel);
}

function forgetFile(rel) {
  knownHashes.delete(rel);
  knownStats.delete(rel);
}

const hashText = s => crypto.createHash('sha256').update(String(s ?? ''), 'utf8').digest('hex');

function readTextIfExists(absPath) {
  try {
    const st = fs.statSync(absPath);
    if (!st.isFile()) return null;
    return fs.readFileSync(absPath, 'utf8');
  } catch {
    return null;
  }
}

// Write via a temp file + rename so other apps (and our watcher) never see half-written notes
function writeFileAtomicSync(absPath, content) {
  const tmp = path.join(path.dirname(absPath), `.${path.basename(absPath)}.mindos-tmp`);
  try {
    fs.writeFileSync(tmp, content, 'utf8');
    fs.renameSync(tmp, absPath);
  } catch {
    try { fs.unlinkSync(tmp); } catch {}
    fs.writeFileSync(absPath, content, 'utf8');
  }
}

function conflictStamp() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}`;
}

// Before overwriting absPath: if the file was changed outside mind-os since we last saw it,
// keep that version as a separate "conflict" note so nothing is ever lost.
function preserveExternalVersion(absPath, nextContent) {
  if (!currentVaultDir) return null;
  const onDisk = readTextIfExists(absPath);
  if (onDisk === null) return null;
  const rel = toPosixRel(currentVaultDir, absPath);
  const known = knownHashes.get(rel);
  const diskHash = hashText(onDisk);
  if (diskHash === known || onDisk === nextContent) return null;

  const base = path.basename(absPath, path.extname(absPath));
  const word = currentLang === 'ru' ? 'конфликт' : 'conflict';
  const folderRel = path.posix.dirname(rel) === '.' ? '' : path.posix.dirname(rel);
  const copyAbs = pickUniqueFilePathSync(currentVaultDir, folderRel, `${base} (${word} ${conflictStamp()})`);
  if (!isInsideVault(currentVaultDir, copyAbs)) return null;
  const copyRel = toPosixRel(currentVaultDir, copyAbs);
  knownHashes.set(copyRel, diskHash);
  writeFileAtomicSync(copyAbs, onDisk);
  rememberFile(copyRel, copyAbs, diskHash);
  return parseMarkdownNote(onDisk, copyRel, makeNodeId(copyRel));
}

function writeNoteFileSync(absPath, content) {
  const conflictCopy = preserveExternalVersion(absPath, content);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  const rel = toPosixRel(currentVaultDir, absPath);
  const h = hashText(content);
  knownHashes.set(rel, h); // set before writing so the watcher never mistakes our write for an outside edit
  writeFileAtomicSync(absPath, content);
  rememberFile(rel, absPath, h);
  scheduleGitSync();
  return conflictCopy;
}

function isWatchablePath(rel) {
  const parts = rel.split('/').filter(Boolean);
  if (!parts.length || parts.length > MAX_FOLDER_DEPTH + 1) return false;
  return !parts.some(p => p.startsWith('.') || IGNORED_DIRS.has(p));
}

function processWatchQueue() {
  watchTimer = null;
  const vaultDir = currentVaultDir;
  if (!vaultDir || !mainWindow || mainWindow.isDestroyed()) {
    watchQueue.clear();
    watchFullRescan = false;
    return;
  }

  const rels = new Set(watchQueue);
  watchQueue.clear();

  // A folder was renamed/moved/deleted, or the OS gave no file name: compare everything we know
  if (watchFullRescan) {
    watchFullRescan = false;
    for (const rel of knownHashes.keys()) rels.add(rel);
    (async () => {
      try {
        for (const f of await collectMarkdownFiles(vaultDir)) rels.add(f.rel);
      } catch {}
      if (currentVaultDir === vaultDir) emitExternalChanges(vaultDir, rels);
    })();
    return;
  }
  emitExternalChanges(vaultDir, rels);
}

function emitExternalChanges(vaultDir, rels) {
  const changed = [];
  const removed = [];
  let inbox = null;
  for (const rel of rels) {
    if (!rel.toLowerCase().endsWith('.md')) continue;
    const abs = fromPosixRel(vaultDir, rel);
    const sig = statSig(abs);
    if (sig === null) {
      if (knownHashes.has(rel)) removed.push(rel);
      continue;
    }
    if (knownHashes.has(rel) && knownStats.get(rel) === sig) continue; // untouched since we last saw it
    const text = readTextIfExists(abs);
    if (text === null) continue;
    const h = hashText(text);
    if (h === knownHashes.get(rel)) { // our own write, or an mtime-only touch
      knownStats.set(rel, sig);
      continue;
    }
    if (rel.toLowerCase() === INBOX_FILE.toLowerCase()) {
      inbox = { rel, token: h, items: parseInboxMd(text) };
    } else {
      const note = parseMarkdownNote(text, rel, makeNodeId(rel));
      try { note.mtime = fs.statSync(abs).mtimeMs; } catch {}
      changed.push({ rel, token: h, note });
    }
  }
  if (changed.length || removed.length || inbox) {
    mainWindow.webContents.send('vault:external-change', { changed, removed, inbox });
  }
}

function scheduleFullRescan(delay = 60) {
  if (!currentVaultDir) return;
  watchFullRescan = true;
  clearTimeout(watchTimer);
  watchTimer = setTimeout(processWatchQueue, delay);
}

function stopWatcher() {
  if (vaultWatcher) {
    try { vaultWatcher.close(); } catch {}
  }
  vaultWatcher = null;
  clearInterval(rescanInterval);
  rescanInterval = null;
  clearTimeout(watchTimer);
  watchTimer = null;
  watchQueue.clear();
  watchFullRescan = false;
}

function startWatcher(vaultDir) {
  stopWatcher();
  try {
    vaultWatcher = fs.watch(vaultDir, { recursive: true }, (_event, filename) => {
      if (currentVaultDir !== vaultDir) return;
      if (!filename) {
        watchFullRescan = true;
      } else {
        const rel = String(filename).split(path.sep).join('/');
        if (isWatchablePath(rel)) {
          if (rel.toLowerCase().endsWith('.md')) watchQueue.add(rel);
          else watchFullRescan = true; // probably a folder event
        }
      }
      clearTimeout(watchTimer);
      watchTimer = setTimeout(processWatchQueue, 300);
    });
    vaultWatcher.on('error', () => stopWatcher());
  } catch {
    vaultWatcher = null; // no recursive watch here: the periodic re-check below covers it
  }
  // Linux recursive fs.watch loses files that other apps replace via rename (VS Code, git do this),
  // so there we also re-check the vault every few seconds. It only reads files whose size/mtime changed.
  if (process.platform === 'linux' || !vaultWatcher) {
    rescanInterval = setInterval(() => {
      if (currentVaultDir === vaultDir && !watchTimer) scheduleFullRescan(0);
    }, RESCAN_MS);
  }
}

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

// ---------------- Git sync (optional) ----------------
// A vault folder that is a Git repository with a remote can be kept in sync with it (for example a
// private GitHub repo that Claude or another device also writes to). Off until the user says yes.
const GIT_SYNC_EVERY_MS = Number(process.env.MINDOS_GIT_SYNC_MS) || 60000;
let gitSyncTimer = null;
let gitSyncSoonTimer = null;
let gitSyncRunning = null;
let gitSyncAgain = false;
let gitLastSyncAt = 0;
let gitLastErrorReason = null;
let gitQuitSynced = false;
let gitRemoteKnown = { dir: null, has: false }; // whether the open vault has a remote to sync with

function gitSyncEnabledFor(dir) {
  const cfg = loadConfig();
  return !!(dir && cfg.gitSync && cfg.gitSync[dir] === true);
}

function gitSyncDecided(dir) {
  const cfg = loadConfig();
  return !!(cfg.gitSync && Object.prototype.hasOwnProperty.call(cfg.gitSync, dir));
}

function setGitSync(dir, on) {
  const cfg = loadConfig();
  saveConfig({ gitSync: { ...(cfg.gitSync || {}), [dir]: !!on } });
}

function sendGitStatus(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('vault:git-status', payload);
}

async function runGitSync({ manual = false } = {}) {
  const dir = currentVaultDir;
  if (!dir || !gitSyncEnabledFor(dir)) return null;
  if (gitSyncRunning) {
    gitSyncAgain = true;
    return gitSyncRunning;
  }
  gitSyncRunning = (async () => {
    let res;
    try {
      res = await syncVault(dir, {
        commitMessage: 'MINDAIL: update notes',
        conflictWord: currentLang === 'ru' ? 'конфликт' : 'conflict'
      });
    } catch {
      res = { ok: false, error: 'exception', reason: 'other', conflicts: [] };
    }
    gitLastSyncAt = Date.now();
    if (currentVaultDir === dir) {
      const reason = res.ok ? null : (res.reason || 'other');
      // Tell the window about conflicts and about a new kind of problem, not about every quiet minute
      if (manual || res.conflicts?.length || reason !== gitLastErrorReason) {
        sendGitStatus({ ok: res.ok, reason, conflicts: res.conflicts || [], recovered: !reason && !!gitLastErrorReason, manual });
      }
      gitLastErrorReason = reason;
      if (res.pulled || res.conflicts?.length) scheduleFullRescan(50); // show what came in right away
    }
    return res;
  })();
  try {
    return await gitSyncRunning;
  } finally {
    gitSyncRunning = null;
    if (gitSyncAgain) {
      gitSyncAgain = false;
      scheduleGitSync(1000);
    }
  }
}

function scheduleGitSync(delay = 4000) {
  if (!currentVaultDir || !gitSyncEnabledFor(currentVaultDir)) return;
  clearTimeout(gitSyncSoonTimer);
  gitSyncSoonTimer = setTimeout(() => { runGitSync(); }, delay);
}

function stopGitSync() {
  clearInterval(gitSyncTimer);
  clearTimeout(gitSyncSoonTimer);
  gitSyncTimer = null;
  gitSyncSoonTimer = null;
  gitLastErrorReason = null;
}

function startGitSync(dir) {
  stopGitSync();
  if (!gitSyncEnabledFor(dir)) return;
  gitSyncTimer = setInterval(() => { if (currentVaultDir === dir) runGitSync(); }, GIT_SYNC_EVERY_MS);
  scheduleGitSync(300);
}

// First time a Git-backed vault is opened: ask once whether to sync it, and remember the answer
async function offerGitSync(dir) {
  try {
    const has = isGitRepo(dir) && (await hasRemote(dir));
    gitRemoteKnown = { dir, has };
    if (!has) {
      stopGitSync();
      buildMenu();
      return;
    }
    if (!gitSyncDecided(dir) && mainWindow && !mainWindow.isDestroyed() && dialog.showMessageBox) {
      const ru = currentLang === 'ru';
      const { response } = await dialog.showMessageBox(mainWindow, {
        type: 'question',
        buttons: ru ? ['Синхронизировать', 'Не сейчас'] : ['Sync', 'Not now'],
        defaultId: 0,
        cancelId: 1,
        message: ru ? 'Эта папка — Git-репозиторий. Синхронизировать её с GitHub автоматически?' : 'This folder is a Git repository. Keep it in sync with GitHub automatically?',
        detail: ru
          ? 'MINDAIL будет раз в минуту забирать новые заметки и отправлять твои правки (git commit и push). Отправляются только заметки (.md) и файлы, которые уже есть в репозитории; другие новые файлы в папке сами не уходят. Если заметку изменили в двух местах, ничего не перезапишется: вторая версия сохранится рядом. Выключить можно в меню Файл.'
          : 'MINDAIL will fetch new notes every minute and send your edits (git commit and push). Only notes (.md) and files already in the repository are sent; other new files in the folder are never added on their own. If a note changed in two places, nothing is overwritten: the other version is kept next to it. You can turn this off in the File menu.'
      });
      if (currentVaultDir !== dir) return;
      setGitSync(dir, response === 0);
    }
    buildMenu();
    if (currentVaultDir === dir) startGitSync(dir);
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
  // "..foo.md" is a normal file name; only ".." itself or "../…" leaves the vault
  return rel !== '' && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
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
async function collectMarkdownFiles(rootDir, currentDir = rootDir, depth = 0, stats = null) {
  if (depth > MAX_FOLDER_DEPTH) {
    if (stats) stats.deepFolders++;
    return [];
  }
  const entries = await fsp.readdir(currentDir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.') || IGNORED_DIRS.has(entry.name)) continue;
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      const nested = await collectMarkdownFiles(rootDir, full, depth + 1, stats);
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
  const scanStats = { deepFolders: 0 };
  const files = await collectMarkdownFiles(vaultDir, vaultDir, 0, scanStats);
  const totalFiles = files.length;
  const truncated = totalFiles > MAX_VAULT_FILES;
  const nodes = [];
  knownHashes.clear();
  knownStats.clear();
  for (const f of files.slice(0, MAX_VAULT_FILES)) {
    try {
      const raw = await fsp.readFile(f.abs, 'utf8');
      rememberFile(f.rel, f.abs, hashText(raw));
      const note = parseMarkdownNote(raw, f.rel, makeNodeId(f.rel));
      try { note.mtime = (await fsp.stat(f.abs)).mtimeMs; } catch {}
      nodes.push(note);
    } catch {}
  }

  let inbox = [];
  const inboxPath = path.join(vaultDir, INBOX_FILE);
  if (fs.existsSync(inboxPath)) {
    try {
      const rawInbox = await fsp.readFile(inboxPath, 'utf8');
      rememberFile(INBOX_FILE, inboxPath, hashText(rawInbox));
      inbox = parseInboxMd(rawInbox);
    } catch {}
  }

  if (vaultDir === currentVaultDir) {
    startWatcher(vaultDir);
    offerGitSync(vaultDir);
  }

  return {
    vaultPath: vaultDir,
    vaultName: path.basename(vaultDir),
    nodes,
    inbox,
    totalFiles,
    truncated,
    deepFolders: scanStats.deepFolders,
    maxDepth: MAX_FOLDER_DEPTH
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
      title: ru ? 'Выбери папку хранилища MINDAIL (.md)' : 'Choose MINDAIL Markdown vault folder',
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
    stopWatcher();
    stopGitSync();
    gitRemoteKnown = { dir: null, has: false };
    knownHashes.clear();
    knownStats.clear();
    currentVaultDir = null;
    saveConfig({ vaultDir: null });
    return true;
  });

  // The renderer accepted an external change (token = content hash) or a removal (token = null)
  ipcMain.handle('vault:ack-external', async (_ev, payload) => {
    const { rel, token } = payload || {};
    if (!currentVaultDir || typeof rel !== 'string' || !rel) return false;
    if (typeof token === 'string' && token) {
      knownHashes.set(rel, token);
      knownStats.delete(rel); // re-read once on the next check, then cached again
    } else {
      forgetFile(rel);
    }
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
      writeNoteFileSync(absPath, serializeMarkdownNote(note));
      ev.returnValue = true;
    } catch {
      ev.returnValue = false;
    }
  });

  function renameNoteImpl({ oldFilePath, newName, note } = {}) {
    if (!currentVaultDir || !newName) throw new Error('No vault open');
    const oldAbs = oldFilePath ? fromPosixRel(currentVaultDir, oldFilePath) : null;
    if (oldAbs && (!isInsideVault(currentVaultDir, oldAbs) || !oldAbs.toLowerCase().endsWith('.md'))) {
      throw new Error('Invalid source path');
    }
    const folderRel = oldFilePath ? path.posix.dirname(oldFilePath) : '';
    const cleanFolder = folderRel === '.' ? '' : folderRel;
    const targetAbs = pickUniqueFilePathSync(currentVaultDir, cleanFolder, newName, oldAbs);
    if (!isInsideVault(currentVaultDir, targetAbs)) throw new Error('Invalid target path');

    const content = note ? serializeMarkdownNote(note) : null;
    let conflictCopy = null;
    fs.mkdirSync(path.dirname(targetAbs), { recursive: true });
    if (oldAbs && fs.existsSync(oldAbs)) {
      if (content !== null) conflictCopy = preserveExternalVersion(oldAbs, content);
      if (path.resolve(oldAbs) !== path.resolve(targetAbs)) {
        const oldRel = toPosixRel(currentVaultDir, oldAbs);
        const targetRel = toPosixRel(currentVaultDir, targetAbs);
        if (knownHashes.has(oldRel)) knownHashes.set(targetRel, knownHashes.get(oldRel));
        forgetFile(oldRel);
        fs.renameSync(oldAbs, targetAbs);
      }
    }
    if (content !== null) {
      const targetRel = toPosixRel(currentVaultDir, targetAbs);
      const h = hashText(content);
      knownHashes.set(targetRel, h);
      writeFileAtomicSync(targetAbs, content);
      rememberFile(targetRel, targetAbs, h);
    }
    scheduleGitSync();
    return {
      filePath: toPosixRel(currentVaultDir, targetAbs),
      name: path.basename(targetAbs, '.md'),
      conflictCopy
    };
  }

  ipcMain.on('vault:rename-note-sync', (ev, payload) => {
    try {
      ev.returnValue = renameNoteImpl(payload);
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
    const conflictCopy = writeNoteFileSync(absPath, serializeMarkdownNote(note));
    return {
      filePath: toPosixRel(currentVaultDir, absPath),
      name: path.basename(absPath, '.md'),
      conflictCopy
    };
  });

  ipcMain.handle('vault:rename-note', async (_ev, payload) => renameNoteImpl(payload));

  ipcMain.handle('vault:delete-note', async (_ev, relPath) => {
    if (!currentVaultDir || !relPath) return false;
    const absPath = fromPosixRel(currentVaultDir, relPath);
    if (!isInsideVault(currentVaultDir, absPath) || !absPath.toLowerCase().endsWith('.md')) {
      throw new Error('Invalid delete path');
    }
    forgetFile(toPosixRel(currentVaultDir, absPath));
    if (!fs.existsSync(absPath)) return true;
    try {
      await shell.trashItem(absPath);
    } catch {
      await fsp.unlink(absPath);
    }
    scheduleGitSync();
    return true;
  });

  ipcMain.handle('vault:write-inbox', async (_ev, inboxItems) => {
    if (!currentVaultDir) return false;
    const inboxPath = path.join(currentVaultDir, INBOX_FILE);
    const heading = currentLang === 'ru' ? 'Входящие' : 'Inbox';
    if ((!inboxItems || inboxItems.length === 0) && !fs.existsSync(inboxPath)) return true;
    const content = serializeInboxMd(inboxItems || [], heading);
    const h = hashText(content);
    knownHashes.set(INBOX_FILE, h);
    writeFileAtomicSync(inboxPath, content);
    rememberFile(INBOX_FILE, inboxPath, h);
    scheduleGitSync();
    return true;
  });

  ipcMain.handle('vault:git-sync', async () => runGitSync({ manual: true }));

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
      label: 'MINDAIL',
      submenu: [
        { role: 'about', label: L('About MINDAIL', 'О MINDAIL') },
        { type: 'separator' },
        { role: 'hide', label: L('Hide MINDAIL', 'Скрыть MINDAIL') },
        { role: 'hideOthers', label: L('Hide Others', 'Скрыть остальные') },
        { role: 'unhide', label: L('Show All', 'Показать все') },
        { type: 'separator' },
        { role: 'quit', label: L('Quit MINDAIL', 'Выйти из MINDAIL') }
      ]
    }] : []),
    {
      label: L('File', 'Файл'),
      submenu: [
        { label: L('New Note', 'Новая заметка'), accelerator: 'CmdOrCtrl+N', click: () => sendMenu('new-note') },
        { label: L('Open Vault Folder…', 'Открыть папку хранилища…'), accelerator: 'CmdOrCtrl+O', click: () => sendMenu('open-vault') },
        { label: L('Reload Vault', 'Обновить из папки'), accelerator: 'CmdOrCtrl+Shift+R', click: () => sendMenu('reload-vault') },
        { type: 'separator' },
        {
          label: L('Sync with GitHub', 'Синхронизация с GitHub'),
          type: 'checkbox',
          checked: gitSyncEnabledFor(currentVaultDir),
          enabled: !!currentVaultDir && gitRemoteKnown.dir === currentVaultDir && gitRemoteKnown.has,
          click: item => {
            if (!currentVaultDir) return;
            setGitSync(currentVaultDir, item.checked);
            if (item.checked) startGitSync(currentVaultDir); else stopGitSync();
            buildMenu();
          }
        },
        {
          label: L('Sync Now', 'Синхронизировать сейчас'),
          accelerator: 'CmdOrCtrl+Shift+S',
          enabled: gitSyncEnabledFor(currentVaultDir) && gitRemoteKnown.dir === currentVaultDir && gitRemoteKnown.has,
          click: () => runGitSync({ manual: true })
        },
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
        { label: L('Next Steps', 'Следующие шаги'), click: () => sendMenu('next-steps') },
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
    title: 'MINDAIL',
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
  // Coming back to the window after editing files elsewhere: re-check the vault right away
  mainWindow.on('focus', () => {
    scheduleFullRescan();
    if (Date.now() - gitLastSyncAt > 15000) scheduleGitSync(200); // pick up notes added elsewhere
  });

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

  // Send the last edits before quitting (after the windows have saved them), at most 10 s
  app.on('will-quit', e => {
    if (gitQuitSynced || !currentVaultDir || !gitSyncEnabledFor(currentVaultDir)) return;
    e.preventDefault();
    gitQuitSynced = true;
    stopGitSync();
    Promise.race([runGitSync(), new Promise(r => setTimeout(r, 10000))]).finally(() => app.quit());
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
