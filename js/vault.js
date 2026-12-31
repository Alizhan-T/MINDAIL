// mind-os — js/vault.js: Vault on disk (desktop, Chrome/Edge folders) and in browser storage: reading, saving, renaming, outside changes.
// Classic script loaded in order by index.html; top-level names are shared with the other app scripts.

// Browser File System Access API helpers (for Chrome/Edge real .md folders on Web!)
let webDirHandle = null;
let diskVault = null; // { kind: 'electron' | 'web-fs', name, path? }
const WEB_IGNORED_DIRS = new Set(['.obsidian', '.git', '.trash', 'node_modules', '.DS_Store']);
const MAX_WEB_VAULT_FILES = 1500;
const MAX_FOLDER_DEPTH = 24; // same as the desktop app; deeper folders are reported, not skipped silently

async function getWebSubdirHandle(rootHandle, folderRel, create = false) {
  let dir = rootHandle;
  const parts = String(folderRel || '').split('/').filter(Boolean);
  for (const part of parts) {
    dir = await dir.getDirectoryHandle(part, { create });
  }
  return dir;
}

function splitRelPath(relPath) {
  const clean = String(relPath || '').replace(/^\/+/, '');
  const idx = clean.lastIndexOf('/');
  return idx >= 0
    ? { folder: clean.slice(0, idx), file: clean.slice(idx + 1) }
    : { folder: '', file: clean };
}

async function uniqueWebFilePath(folderRel, base, keepRel = null) {
  const dir = await getWebSubdirHandle(webDirHandle, folderRel, true);
  const safe = sanitizeMdFileName(base);
  const keepFile = keepRel ? splitRelPath(keepRel).file : null;
  for (let n = 1; n < 500; n++) {
    const name = n === 1 ? `${safe}.md` : `${safe} ${n}.md`;
    if (keepFile && name.toLowerCase() === keepFile.toLowerCase()) {
      return folderRel ? `${folderRel}/${name}` : name;
    }
    try { await dir.getFileHandle(name); } catch { return folderRel ? `${folderRel}/${name}` : name; }
  }
  const fallback = `${safe} ${uid()}.md`;
  return folderRel ? `${folderRel}/${fallback}` : fallback;
}

// relPath -> { text, lastModified } as mind-os last read or wrote it (web File System Access vaults)
const knownWeb = new Map();

async function walkWebMd(handle, onFile, stats = null) {
  async function walk(dirHandle, prefix, depth) {
    if (depth > MAX_FOLDER_DEPTH) {
      if (stats) stats.deepFolders++;
      return;
    }
    for await (const [name, entry] of dirHandle.entries()) {
      if (name.startsWith('.') || WEB_IGNORED_DIRS.has(name)) continue;
      const rel = prefix ? `${prefix}/${name}` : name;
      if (entry.kind === 'directory') {
        await walk(entry, rel, depth + 1);
      } else if (entry.kind === 'file' && name.toLowerCase().endsWith('.md')) {
        try { await onFile(rel, entry); } catch {}
      }
    }
  }
  await walk(handle, '', 0);
}

async function readWebDirectory(handle) {
  const nodes = [];
  let inbox = [];
  let totalFiles = 0;
  const scanStats = { deepFolders: 0 };
  knownWeb.clear();

  await walkWebMd(handle, async (rel, entry) => {
    const isInbox = rel.toLowerCase() === '_inbox.md';
    if (!isInbox) {
      totalFiles++;
      if (nodes.length >= MAX_WEB_VAULT_FILES) return;
    }
    const file = await entry.getFile();
    const text = await file.text();
    knownWeb.set(rel, { text, lastModified: file.lastModified });
    if (isInbox) inbox = U.parseInboxMd(text, uid);
    else nodes.push({ ...U.parseMarkdownNote(text, rel), mtime: file.lastModified });
  }, scanStats);

  return {
    nodes: cleanNodes(nodes),
    inbox: cleanInbox(inbox),
    totalFiles,
    truncated: totalFiles > MAX_WEB_VAULT_FILES,
    deepFolders: scanStats.deepFolders,
    maxDepth: MAX_FOLDER_DEPTH
  };
}

function conflictStamp() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}`;
}

async function rawWebWrite(relPath, content) {
  const { folder, file } = splitRelPath(relPath);
  const dir = await getWebSubdirHandle(webDirHandle, folder, true);
  const fh = await dir.getFileHandle(file, { create: true });
  const w = await fh.createWritable();
  await w.write(content);
  await w.close();
  let lastModified = null;
  try { lastModified = (await fh.getFile()).lastModified; } catch {}
  knownWeb.set(relPath, { text: content, lastModified });
}

// If relPath changed outside mind-os since we last saw it, keep that version as a separate note
async function preserveWebExternalVersion(relPath, nextContent) {
  if (!relPath) return null;
  let text;
  try {
    const { folder, file } = splitRelPath(relPath);
    const dir = await getWebSubdirHandle(webDirHandle, folder, false);
    text = await (await (await dir.getFileHandle(file)).getFile()).text();
  } catch {
    return null; // file is not on disk
  }
  const known = knownWeb.get(relPath);
  if (text === nextContent || (known && known.text === text)) return null;
  const { folder, file } = splitRelPath(relPath);
  const base = file.replace(/\.md$/i, '');
  const copyRel = await uniqueWebFilePath(folder, `${base} (${t('conflictWord')} ${conflictStamp()})`);
  await rawWebWrite(copyRel, text);
  return U.parseMarkdownNote(text, copyRel);
}

async function writeWebNoteFile(relPath, content) {
  const conflictCopy = await preserveWebExternalVersion(relPath, content);
  await rawWebWrite(relPath, content);
  return conflictCopy;
}

// ---- Changes made by other apps (editors, git, sync clients) ----
const isNodeBusy = node =>
  pendingWrites.has(node.id) || writeTimers.has(node.id) || nodeQueues.has(node.id) ||
  // the open note always has a rename hook; it only counts once the title was actually edited
  (pendingRenameState?.node === node && node.name.trim() !== String(pendingRenameState.committedName || '').trim());

function findNodeByPath(rel) {
  const k = String(rel || '').toLowerCase();
  return S.nodes.find(n => n.filePath && n.filePath.toLowerCase() === k) || null;
}

function renderAllViewsKeepingFocus() {
  const a = document.activeElement;
  const focusId = a && a !== document.body && a.id ? a.id : null;
  const range = focusId && typeof a.selectionStart === 'number' ? [a.selectionStart, a.selectionEnd] : null;
  renderAllViews();
  if (!focusId) return;
  const el = document.getElementById(focusId);
  if (!el || el === document.activeElement) return;
  try {
    el.focus({ preventScroll: true });
    if (range && typeof el.setSelectionRange === 'function') {
      const max = el.value.length;
      el.setSelectionRange(Math.min(range[0], max), Math.min(range[1], max));
    }
  } catch {}
}

function addConflictCopy(copy) {
  if (!copy || !diskVault || S.demo) return;
  if (!findNodeByPath(copy.filePath)) {
    const fresh = cleanNodes([copy])[0];
    if (S.nodes.some(n => n.id === fresh.id)) fresh.id = uid();
    S.nodes.push(fresh);
  }
  realBackup = S;
  dirty = true;
  renderAllViewsKeepingFocus();
  showToast(t('toastConflict').replace('{name}', copy.name));
}

// batch: { changed: [{ rel, token, note }], removed: [rel], inbox: { rel, token, items } | null }
// ack(rel, token|null) tells the storage layer the change was taken in.
// Notes with unsaved local edits are skipped on purpose: their next write keeps both versions.
function applyExternalChanges(batch, ack) {
  if (!diskVault || S.demo || !batch) return;
  let touched = 0;
  let inboxChanged = false;

  for (const c of batch.changed || []) {
    const node = findNodeByPath(c.rel);
    if (node) {
      if (isNodeBusy(node)) continue;
      const fresh = cleanNodes([{ ...c.note, id: node.id }])[0];
      node.notes = fresh.notes;
      node.status = fresh.status;
      node.next = fresh.next;
      node.extraFrontmatter = fresh.extraFrontmatter;
      if (Number.isFinite(c.note.ph)) node.ph = c.note.ph;
      node.mtime = Number.isFinite(c.note.mtime) ? c.note.mtime : Date.now();
      enqueueNodeOp(node.id, () => ack(c.rel, c.token));
      touched++;
    } else {
      if (S.nodes.length >= MAX_WEB_VAULT_FILES) continue;
      const fresh = cleanNodes([c.note])[0];
      if (S.nodes.some(n => n.id === fresh.id)) fresh.id = uid();
      S.nodes.push(fresh);
      enqueueNodeOp(fresh.id, () => ack(c.rel, c.token));
      touched++;
    }
  }

  for (const rel of batch.removed || []) {
    const node = findNodeByPath(rel);
    if (!node) { ack(rel, null); continue; }
    if (isNodeBusy(node)) continue;
    S.nodes = S.nodes.filter(n => n !== node);
    if (S.sel === node.id) S.sel = S.nodes[0]?.id || null;
    enqueueNodeOp(node.id, () => ack(rel, null));
    touched++;
  }

  if (batch.inbox) {
    S.inbox = cleanInbox(batch.inbox.items);
    ack(batch.inbox.rel, batch.inbox.token);
    inboxChanged = true;
  }

  if (!touched && !inboxChanged) return;
  realBackup = S;
  dirty = true;
  renderAllViewsKeepingFocus();
  if (touched) showToast(t('toastExternalUpdated').replace('{n}', plUnit(touched, 'note')));
}

let webScanBusy = false;
async function scanWebChanges() {
  if (webScanBusy || !webDirHandle || diskVault?.kind !== 'web-fs' || S.demo) return;
  webScanBusy = true;
  const handle = webDirHandle;
  try {
    const changed = [];
    const seen = new Set();
    let inbox = null;
    await walkWebMd(handle, async (rel, entry) => {
      seen.add(rel);
      const known = knownWeb.get(rel);
      if (!known && S.nodes.length >= MAX_WEB_VAULT_FILES) return;
      const file = await entry.getFile();
      if (known && known.lastModified === file.lastModified) return;
      const text = await file.text();
      if (known && known.text === text) { known.lastModified = file.lastModified; return; }
      const token = { text, lastModified: file.lastModified };
      if (rel.toLowerCase() === '_inbox.md') inbox = { rel, token, items: U.parseInboxMd(text, uid) };
      else changed.push({ rel, token, note: { ...U.parseMarkdownNote(text, rel), mtime: file.lastModified } });
    });
    if (handle !== webDirHandle) return;
    const removed = [...knownWeb.keys()].filter(rel => !seen.has(rel));
    applyExternalChanges({ changed, removed, inbox }, (rel, token) => {
      if (token) knownWeb.set(rel, token);
      else knownWeb.delete(rel);
    });
  } catch {
  } finally {
    webScanBusy = false;
  }
}

async function openFolderVault() {
  await flushDiskWrites();
  if (desktop) {
    try {
      const loaded = await desktop.pickVaultFolder();
      if (!loaded) return;
      applyLoadedDiskVault('electron', loaded.vaultName, loaded.vaultPath, loaded.nodes, loaded.inbox, loaded);
    } catch {
      showToast(t('toastOpenFolderErr'));
    }
    return;
  }

  if (typeof window.showDirectoryPicker === 'function') {
    try {
      const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
      webDirHandle = handle;
      const loaded = await readWebDirectory(handle);
      applyLoadedDiskVault('web-fs', handle.name, handle.name, loaded.nodes, loaded.inbox, loaded);
    } catch (err) {
      if (err?.name !== 'AbortError') showToast(t('toastOpenFolderErr'));
    }
    return;
  }

  showToast(t('toastFolderApiHint'));
}

function applyLoadedDiskVault(kind, name, pathStr, nodes, inbox, meta = {}) {
  pendingRenameState = null;
  for (const timer of writeTimers.values()) clearTimeout(timer);
  writeTimers.clear();
  pendingWrites.clear();
  nodeQueues.clear();
  diskVault = { kind, name, path: pathStr };
  const clean = cleanNodes(nodes);
  S = { demo: false, sel: clean[0]?.id || null, nodes: clean, inbox: cleanInbox(inbox) };
  realBackup = S;
  demoDirtyHintShown = false;
  knownLinkKeys = null;
  deliveryBursts = [];
  dirty = true;
  syncVaultUI();
  renderAllViews();
  resetCamera(true);
  if (meta && meta.deepFolders > 0) {
    showToast(PREFS.lang === 'ru'
      ? `Открыто ${plUnit(clean.length, 'note')}. Папки глубже ${meta.maxDepth} уровней не прочитаны (${meta.deepFolders})`
      : `Loaded ${plUnit(clean.length, 'note')}. Folders nested deeper than ${meta.maxDepth} levels were not read (${meta.deepFolders})`);
  } else if (meta && meta.truncated) {
    showToast(PREFS.lang === 'ru'
      ? `Открыто ${clean.length} из ${meta.totalFiles} заметок (лимит отображения)`
      : `Loaded ${clean.length} of ${meta.totalFiles} notes (display limit)`);
  } else {
    showToast(PREFS.lang === 'ru'
      ? `Открыта папка «${name}» (${plUnit(clean.length, 'note')})`
      : `Opened "${name}" (${plUnit(clean.length, 'note')})`);
  }
}

async function reloadFolderVault() {
  if (!diskVault) return;
  await flushDiskWrites();
  if (diskVault.kind === 'electron' && desktop) {
    const loaded = await desktop.readVault();
    if (loaded) applyLoadedDiskVault('electron', loaded.vaultName, loaded.vaultPath, loaded.nodes, loaded.inbox, loaded);
  } else if (diskVault.kind === 'web-fs' && webDirHandle) {
    const loaded = await readWebDirectory(webDirHandle);
    applyLoadedDiskVault('web-fs', webDirHandle.name, webDirHandle.name, loaded.nodes, loaded.inbox, loaded);
  }
}

async function closeFolderVault() {
  await flushDiskWrites();
  for (const timer of writeTimers.values()) clearTimeout(timer);
  writeTimers.clear();
  pendingWrites.clear();
  nodeQueues.clear();
  if (desktop && diskVault?.kind === 'electron') await desktop.closeVault();
  webDirHandle = null;
  knownWeb.clear();
  diskVault = null;
  const local = loadLocalVault();
  S = local ? local : createDemoState(PREFS.lang);
  realBackup = local;
  knownLinkKeys = null;
  deliveryBursts = [];
  dirty = true;
  syncVaultUI();
  renderAllViews();
  resetCamera(true);
  showToast(t('toastFolderClosed'));
}

// Debounced disk persistence with per-node serialized queue (prevents filePath=null duplicate races!)
const writeTimers = new Map();
const pendingWrites = new Map();
const inflightWrites = new Set();
const nodeQueues = new Map();

function track(promise) {
  const p = Promise.resolve(promise);
  inflightWrites.add(p);
  p.finally(() => inflightWrites.delete(p));
  return p;
}

function enqueueNodeOp(nodeId, fn) {
  const prev = nodeQueues.get(nodeId) || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  const tracked = track(next);
  nodeQueues.set(nodeId, tracked);
  tracked.finally(() => {
    if (nodeQueues.get(nodeId) === tracked) nodeQueues.delete(nodeId);
  });
  return tracked;
}

async function flushDiskWrites() {
  const rn = flushPendingRename();
  if (rn) track(rn);
  for (const node of [...pendingWrites.values()]) persistNoteToDisk(node, true);
  // a rename or write may queue another write, so wait until everything has settled
  for (let i = 0; i < 6 && inflightWrites.size; i++) {
    await Promise.allSettled([...inflightWrites]);
  }
}

function persistNoteToDisk(node, immediate = false) {
  if (S.demo || !diskVault || !node) return;
  const run = () => enqueueNodeOp(node.id, async () => {
    try {
      if (diskVault.kind === 'electron' && desktop) {
        const res = await desktop.writeNote({
          filePath: node.filePath,
          name: node.name,
          status: node.status,
          next: node.next,
          ph: node.ph,
          notes: node.notes,
          extraFrontmatter: node.extraFrontmatter
        });
        if (res?.filePath) node.filePath = res.filePath;
        if (res?.conflictCopy) addConflictCopy(res.conflictCopy);
      } else if (diskVault.kind === 'web-fs' && webDirHandle) {
        const relPath = node.filePath || await uniqueWebFilePath('', node.name);
        node.filePath = relPath; // claim the name before the next write
        const copy = await writeWebNoteFile(relPath, serializeMdNote(node));
        if (copy) addConflictCopy(copy);
      }
    } catch (e) {
      console.error(e);
    }
  });
  clearTimeout(writeTimers.get(node.id));
  pendingWrites.set(node.id, node);
  const go = () => { writeTimers.delete(node.id); pendingWrites.delete(node.id); return run(); };
  if (immediate) go();
  else writeTimers.set(node.id, setTimeout(go, 320));
}

// Closing the window kills timers: commit any pending rename & pending writes synchronously
window.addEventListener('beforeunload', () => {
  if (!diskVault || diskVault.kind !== 'electron' || !desktop?.writeNoteSync) return;
  if (pendingRenameState && desktop.renameNoteSync) {
    const { node, committedName } = pendingRenameState;
    const fresh = cleanNoteName(node.name.trim());
    const clash = S.nodes.find(o => o !== node && o.name.trim().toLowerCase() === fresh.toLowerCase());
    if (fresh && !clash && committedName && fresh !== committedName) {
      try {
        const oldPath = node.filePath;
        const res = desktop.renameNoteSync({
          oldFilePath: node.filePath,
          newName: fresh,
          note: {
            filePath: node.filePath,
            name: fresh,
            status: node.status,
            next: node.next,
            ph: node.ph,
            notes: node.notes,
            extraFrontmatter: node.extraFrontmatter
          }
        });
        if (res?.filePath) {
          node.filePath = res.filePath;
          node.name = res.name;
          pendingWrites.delete(node.id);
          for (const other of S.nodes) {
            if (!other.notes) continue;
            const ren = U.renameWikilinkTargets(other.notes, {
              oldName: committedName, newName: res.name, oldPath, newPath: res.filePath
            });
            if (ren.changed) {
              other.notes = ren.text;
              pendingWrites.set(other.id, other);
            }
          }
        }
      } catch {}
    }
    pendingRenameState = null;
  }
  for (const node of pendingWrites.values()) {
    clearTimeout(writeTimers.get(node.id));
    try {
      desktop.writeNoteSync({
        filePath: node.filePath,
        name: node.name,
        status: node.status,
        next: node.next,
        ph: node.ph,
        notes: node.notes,
        extraFrontmatter: node.extraFrontmatter
      });
    } catch {}
  }
  pendingWrites.clear();
});

function renameNoteOnDisk(node, newName) {
  if (S.demo || !diskVault || !node) return Promise.resolve();
  clearTimeout(writeTimers.get(node.id));
  writeTimers.delete(node.id);
  pendingWrites.delete(node.id);
  return enqueueNodeOp(node.id, () => renameNoteOnDiskRaw(node, newName));
}
async function renameNoteOnDiskRaw(node, newName) {
  if (S.demo || !diskVault || !node) return;
  try {
    if (diskVault.kind === 'electron' && desktop) {
      const res = await desktop.renameNote({
        oldFilePath: node.filePath,
        newName,
        note: {
          filePath: node.filePath,
          name: newName,
          status: node.status,
          next: node.next,
          ph: node.ph,
          notes: node.notes,
          extraFrontmatter: node.extraFrontmatter
        }
      });
      if (res?.filePath) {
        node.filePath = res.filePath;
        node.name = res.name;
      }
      if (res?.conflictCopy) addConflictCopy(res.conflictCopy);
    } else if (diskVault.kind === 'web-fs' && webDirHandle) {
      const oldRel = node.filePath;
      const { folder, file: oldFile } = splitRelPath(oldRel || '');
      const targetRel = await uniqueWebFilePath(folder, newName, oldRel);
      const { file: targetFile } = splitRelPath(targetRel);
      const content = serializeMdNote({ ...node, name: targetFile.replace(/\.md$/i, '') });
      const copy = oldRel ? await preserveWebExternalVersion(oldRel, content) : null;
      await rawWebWrite(targetRel, content);
      if (oldRel && oldRel !== targetRel && oldFile) {
        knownWeb.delete(oldRel);
        try {
          const oldDir = await getWebSubdirHandle(webDirHandle, folder, false);
          await oldDir.removeEntry(oldFile);
        } catch {}
      }
      if (copy) addConflictCopy(copy);
      node.filePath = targetRel;
      node.name = targetFile.replace(/\.md$/i, '');
    }
  } catch (e) {
    console.error(e);
  }
}

function deleteNoteOnDisk(node) {
  if (S.demo || !diskVault || !node) return Promise.resolve();
  clearTimeout(writeTimers.get(node.id));
  writeTimers.delete(node.id);
  pendingWrites.delete(node.id);
  return enqueueNodeOp(node.id, async () => {
    if (!node.filePath) return;
    try {
      if (diskVault.kind === 'electron' && desktop) {
        await desktop.deleteNote(node.filePath);
      } else if (diskVault.kind === 'web-fs' && webDirHandle) {
        const { folder, file } = splitRelPath(node.filePath);
        knownWeb.delete(node.filePath);
        const dir = await getWebSubdirHandle(webDirHandle, folder, false);
        await dir.removeEntry(file);
      }
    } catch {}
  });
}

async function persistInboxToDisk() {
  if (S.demo || !diskVault) return;
  try {
    if (diskVault.kind === 'electron' && desktop) {
      await desktop.writeInbox(S.inbox);
    } else if (diskVault.kind === 'web-fs' && webDirHandle) {
      await rawWebWrite('_inbox.md', U.serializeInboxMd(S.inbox, t('summaryInbox')));
    }
  } catch {}
}

// Local browser vault fallback
function loadLocalVault() {
  for (const key of [STORE_KEY, LEGACY_KEY, 'orbita.v1']) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const v = vaultFrom(JSON.parse(raw));
      if (v && (key === STORE_KEY || v.nodes.length > 0)) return v;
    } catch {}
  }
  return null;
}

let realBackup = loadLocalVault();
let S = realBackup ? realBackup : createDemoState(PREFS.lang);
let demoDirtyHintShown = false;
let pendingRenameState = null;

function flushPendingRename() {
  if (pendingRenameState && typeof pendingRenameState.commit === 'function') {
    const fn = pendingRenameState.commit;
    pendingRenameState = null;
    return fn();
  }
  return null;
}

function save(changedNode = null, immediateDisk = false) {
  wake(2, false);
  if (changedNode) {
    changedNode.mtime = Date.now();
    refreshHub(changedNode);
  }
  if (S.demo) {
    const dt = document.getElementById('demoText');
    if (dt) dt.textContent = t('demoUnsaved');
    if (!demoDirtyHintShown) {
      demoDirtyHintShown = true;
      showToast(t('demoUnsavedToast'));
    }
    return;
  }
  realBackup = S;
  if (diskVault) {
    if (changedNode) persistNoteToDisk(changedNode, immediateDisk);
    return;
  }
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ nodes: S.nodes, inbox: S.inbox }));
  } catch {}
}

// Obsidian-style [[wikilink]] propagation across all notes (and disk files!)
// oldPath/newPath (vault-relative) also update path links like [[Folder/Old]]
function renameWikilinks(oldName, newName, oldPath = null, newPath = null) {
  const trimmedOld = (oldName || '').trim();
  const trimmedNew = (newName || '').trim();
  if (!trimmedOld || !trimmedNew || (trimmedOld === trimmedNew && oldPath === newPath)) return 0;
  let updatedNodes = 0;
  for (const node of S.nodes) {
    if (!node.notes) continue;
    const res = U.renameWikilinkTargets(node.notes, { oldName: trimmedOld, newName: trimmedNew, oldPath, newPath });
    if (res.changed) {
      node.notes = res.text;
      updatedNodes++;
      if (diskVault && !S.demo) persistNoteToDisk(node, true);
    }
  }
  return updatedNodes;
}
