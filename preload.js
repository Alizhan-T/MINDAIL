// mind-os — Secure Electron preload bridge
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mindDesktop', {
  isDesktop: true,
  platform: process.platform,
  getVaultInfo: () => ipcRenderer.invoke('vault:info'),
  pickVaultFolder: () => ipcRenderer.invoke('vault:pick'),
  readVault: () => ipcRenderer.invoke('vault:read'),
  closeVault: () => ipcRenderer.invoke('vault:close'),
  writeNote: note => ipcRenderer.invoke('vault:write-note', note),
  writeNoteSync: note => ipcRenderer.sendSync('vault:write-note-sync', note),
  renameNote: payload => ipcRenderer.invoke('vault:rename-note', payload),
  renameNoteSync: payload => ipcRenderer.sendSync('vault:rename-note-sync', payload),
  deleteNote: relPath => ipcRenderer.invoke('vault:delete-note', relPath),
  writeInbox: inbox => ipcRenderer.invoke('vault:write-inbox', inbox),
  revealFile: relPath => ipcRenderer.invoke('vault:reveal', relPath),
  setLanguage: lang => ipcRenderer.invoke('app:set-lang', lang),
  syncGit: () => ipcRenderer.invoke('vault:git-sync'),
  onGitStatus: cb => {
    const handler = (_ev, status) => cb(status);
    ipcRenderer.on('vault:git-status', handler);
    return () => ipcRenderer.removeListener('vault:git-status', handler);
  },
  ackExternal: (rel, token) => ipcRenderer.invoke('vault:ack-external', { rel, token }),
  onExternalChange: cb => {
    const handler = (_ev, batch) => cb(batch);
    ipcRenderer.on('vault:external-change', handler);
    return () => ipcRenderer.removeListener('vault:external-change', handler);
  },
  onMenuAction: cb => {
    const handler = (_ev, action) => cb(action);
    ipcRenderer.on('menu:action', handler);
    return () => ipcRenderer.removeListener('menu:action', handler);
  }
});
