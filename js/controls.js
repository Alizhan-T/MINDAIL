// mind-os — js/controls.js: Buttons, View popover, export, command palette, split divider, keyboard, desktop menu.
// Classic script loaded in order by index.html; top-level names are shared with the other app scripts.

// ==================== WIRE UP CONTROLS ====================
document.getElementById('modeSeg').addEventListener('click', e => {
  const b = e.target.closest('[data-mode-val]');
  if (b) setMode(b.dataset.modeVal);
});

document.getElementById('toggleSidebarBtn').onclick = () => {
  document.body.classList.toggle('sidebar-collapsed');
};

document.getElementById('vaultBtn').onclick = openFolderVault;
document.getElementById('demoOpenFolderBtn').onclick = openFolderVault;
document.getElementById('emptyOpenFolderBtn').onclick = openFolderVault;
document.getElementById('popOpenFolder').onclick = () => { closeCust(); openFolderVault(); };
document.getElementById('popReloadFolder').onclick = () => { closeCust(); reloadFolderVault(); };
document.getElementById('popRevealFolder').onclick = () => { closeCust(); desktop?.revealFile(null); };
document.getElementById('popCloseFolder').onclick = () => { closeCust(); closeFolderVault(); };

document.getElementById('openListPill').onclick = () => {
  if (drawerOpen && drawerTab === 'list') { closeDrawer(); resetCamera(true); }
  else openDrawer('list');
};
function toggleNextSteps() {
  if (drawerOpen && drawerTab === 'next') { closeDrawer(); resetCamera(true); }
  else openDrawer('next');
}
document.getElementById('nextToggleBtn').onclick = toggleNextSteps;
document.getElementById('inboxToggleBtn').onclick = () => {
  if (drawerOpen && drawerTab === 'inbox') { closeDrawer(); resetCamera(true); }
  else openDrawer('inbox');
};
document.getElementById('addBtn').onclick = addAndEditNode;
document.getElementById('emptyAddBtn').onclick = addAndEditNode;
document.getElementById('emptyDemoBtn').onclick = enterDemo;
document.getElementById('exitDemoBtn').onclick = () => exitDemo(false);
document.getElementById('closeDrawerBtn').onclick = () => { closeDrawer(); resetCamera(true); };

document.querySelectorAll('.drawer-tab').forEach(b => {
  b.addEventListener('click', () => {
    flushPendingRename();
    drawerTab = b.dataset.tab;
    syncDrawerTabs();
    renderDrawer();
  });
});

document.getElementById('resetViewBtn').onclick = () => {
  focusMode = false;
  document.getElementById('focusBtn').classList.remove('active');
  resetCamera(false);
};
document.getElementById('focusBtn').onclick = () => {
  focusMode = !focusMode;
  document.getElementById('focusBtn').classList.toggle('active', focusMode);
  if (focusMode) {
    const tgt = cur() || S.nodes.find(n => n.status === 'work') || S.nodes[0];
    if (tgt) { S.sel = tgt.id; frameSelected(1.85); if (drawerOpen) renderDrawer(); }
    showToast(t('toastFocusMode'));
  } else resetCamera(true);
};
document.getElementById('motionBtn').onclick = () => { PREFS.paused = !PREFS.paused; applyPrefs(); };

// Customize Popover
const custBtn = document.getElementById('customizeBtn');
const custPop = document.getElementById('customizePop');
const closeCust = () => { custPop.classList.remove('open'); custBtn.setAttribute('aria-expanded', 'false'); custBtn.classList.remove('active'); };

custBtn.addEventListener('click', e => {
  e.stopPropagation();
  const open = custPop.classList.toggle('open');
  custBtn.setAttribute('aria-expanded', String(open));
  custBtn.classList.toggle('active', open);
});
document.addEventListener('click', e => { if (!custPop.contains(e.target) && e.target !== custBtn) closeCust(); });

document.getElementById('langSeg').addEventListener('click', e => {
  const b = e.target.closest('[data-lang-val]');
  if (!b || b.dataset.langVal === PREFS.lang) return;
  PREFS.lang = b.dataset.langVal;
  if (S.demo) {
    const prevSel = S.sel;
    S = createDemoState(PREFS.lang);
    if (prevSel && S.nodes.some(n => n.id === prevSel)) S.sel = prevSel;
    demoDirtyHintShown = false;
    knownLinkKeys = null;
    deliveryBursts = [];
    dirty = true;
  }
  applyPrefs();
  renderAllViews();
});

document.getElementById('dimSeg').addEventListener('click', e => {
  const b = e.target.closest('[data-dim-val]');
  if (!b) return;
  PREFS.dim = b.dataset.dimVal;
  applyPrefs();
  resetCamera(true);
  showToast(PREFS.dim === '3d' ? t('toastDim3d') : t('toastDim2d'));
});
document.getElementById('themeSeg').addEventListener('click', e => {
  const b = e.target.closest('[data-theme-val]');
  if (!b) return;
  PREFS.theme = b.dataset.themeVal;
  applyPrefs();
});
document.getElementById('accentSeg').addEventListener('click', e => {
  const b = e.target.closest('[data-accent-val]');
  if (!b) return;
  PREFS.accent = b.dataset.accentVal;
  applyPrefs();
  renderAllViews();
});
document.getElementById('webSlider').addEventListener('input', e => {
  PREFS.web = Number(e.target.value);
  document.getElementById('webVal').textContent = `${PREFS.web}%`;
  savePrefs();
  wake(2, true);
});
document.getElementById('glowSlider').addEventListener('input', e => {
  PREFS.glow = Number(e.target.value);
  document.getElementById('glowVal').textContent = `${PREFS.glow}%`;
  savePrefs();
  wake(2, true);
});
document.getElementById('toggleDemoAction').onclick = () => { closeCust(); S.demo ? exitDemo(false) : enterDemo(); };

// Export / Import / Clear
function downloadFile(filename, content, type = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function exportSingleMd(node) {
  const safe = sanitizeMdFileName(node.name);
  downloadFile(`${safe}.md`, serializeMdNote(node), 'text/markdown;charset=utf-8');
  showToast(PREFS.lang === 'ru' ? `Сохранён ${safe}.md` : `Saved ${safe}.md`);
}

document.getElementById('expJson').onclick = () => {
  closeCust();
  downloadFile('mind-os-backup.json', JSON.stringify({ nodes: S.nodes, inbox: S.inbox }, null, 2), 'application/json');
  showToast(t('toastExportJson'));
};
document.getElementById('impJson').onclick = () => { closeCust(); document.getElementById('impFile').click(); };
document.getElementById('impFile').addEventListener('change', e => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const v = vaultFrom(JSON.parse(String(reader.result)));
      if (!v) throw new Error();
      diskVault = null;
      webDirHandle = null;
      S = v;
      demoDirtyHintShown = false;
      knownLinkKeys = null;
      deliveryBursts = [];
      dirty = true;
      save();
      renderAllViews();
      resetCamera(true);
      showToast(PREFS.lang === 'ru'
        ? `Импортировано: ${plUnit(S.nodes.length, 'note')}`
        : `Imported ${plUnit(S.nodes.length, 'note')}`);
    } catch {
      showToast(t('toastJsonErr'));
    }
  };
  reader.readAsText(file);
  e.target.value = '';
});

document.getElementById('expMdAll').onclick = () => {
  closeCust();
  const lines = ['# mind-os\n'];
  for (const n of S.nodes) {
    lines.push(`## ${n.name} (${statusLabel(n.status)})`);
    if (n.next) lines.push(`- **${t('summaryNextStep')}:** ${n.next}`);
    if (n.notes) lines.push('', n.notes);
    lines.push('');
  }
  if (S.inbox.length) lines.push(`## ${t('summaryInbox')}`, ...S.inbox.map(i => `- [ ] ${i.t}`), '');
  downloadFile('mind-os.md', lines.join('\n'), 'text/markdown;charset=utf-8');
  showToast(t('toastExportMd'));
};

let clearArmed = false;
document.getElementById('clearAllBtn').onclick = e => {
  const btn = e.currentTarget;
  if (diskVault) { closeCust(); showToast(t('toastDiskProtected')); return; }
  if (!clearArmed) {
    clearArmed = true;
    btn.querySelector('span').textContent = t('confirmClearLocal');
    setTimeout(() => { clearArmed = false; btn.querySelector('span').textContent = t('clearLocal'); }, 3000);
    return;
  }
  clearArmed = false;
  btn.querySelector('span').textContent = t('clearLocal');
  closeCust();
  S = { demo: false, sel: null, nodes: [], inbox: [] };
  realBackup = S;
  knownLinkKeys = null;
  deliveryBursts = [];
  dirty = true;
  save();
  closeDrawer(true);
  renderAllViews();
  resetCamera(true);
  showToast(t('toastLocalCleared'));
};

// Command Palette with full ArrowUp / ArrowDown / Enter keyboard navigation
const cmdBackdrop = document.getElementById('cmdBackdrop');
const cmdInput = document.getElementById('cmdInput');
const cmdResults = document.getElementById('cmdResults');
let cmdIndex = 0;

function openCmd() {
  closeCust();
  cmdBackdrop.classList.add('open');
  cmdInput.value = '';
  cmdIndex = 0;
  renderCmd();
  cmdInput.focus();
}
function closeCmd() { cmdBackdrop.classList.remove('open'); }

function syncCmdSelection() {
  const items = [...cmdResults.querySelectorAll('.cmd-item')];
  if (!items.length) { cmdIndex = 0; return; }
  cmdIndex = ((cmdIndex % items.length) + items.length) % items.length;
  items.forEach((el, idx) => el.classList.toggle('selected', idx === cmdIndex));
  items[cmdIndex]?.scrollIntoView({ block: 'nearest' });
}

function renderCmd() {
  const q = cmdInput.value.trim(), ql = q.toLowerCase();
  const matches = S.nodes.filter(n => !ql || n.name.toLowerCase().includes(ql) || (n.notes || '').toLowerCase().includes(ql)).slice(0, 8);
  let html = matches.map((n, idx) => {
    const fld = isDuplicateName(n) ? folderOf(n) : '';
    return `
      <button class="cmd-item ${idx === 0 ? 'selected' : ''}" data-cmd-idx="${idx}" data-cmd-open="${esc(n.id)}">
        <span class="dot ${STATUSES[n.status].dot}"></span>
        <span>${esc(n.name)}${fld ? ` <span class="node-row-folder">${esc(fld)}</span>` : ''}</span>
        <span class="sub">${esc(statusLabel(n.status))}</span>
      </button>
    `;
  }).join('');
  if (q && !byName(q)) {
    const createLabel = PREFS.lang === 'ru' ? `Создать заметку «${esc(q)}»` : `Create note "${esc(q)}"`;
    const cIdx = matches.length;
    html += `<button class="cmd-item ${cIdx === 0 ? 'selected' : ''}" data-cmd-idx="${cIdx}" data-cmd-create="${esc(q)}"><span class="mono">+</span><span>${createLabel}</span><span class="sub">${esc(t('cmdCreateNew'))}</span></button>`;
  }
  cmdResults.innerHTML = html || `<div class="empty-note" style="padding:12px;">${esc(t('cmdNothing'))}</div>`;
  cmdIndex = 0;
}

cmdInput.addEventListener('input', renderCmd);
cmdInput.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') { e.preventDefault(); cmdIndex++; syncCmdSelection(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); cmdIndex--; syncCmdSelection(); }
  else if (e.key === 'Enter') {
    e.preventDefault();
    const items = cmdResults.querySelectorAll('.cmd-item');
    (items[cmdIndex] || items[0])?.click();
  }
});
cmdResults.addEventListener('mousemove', e => {
  const item = e.target.closest('.cmd-item');
  if (!item) return;
  const idx = Number(item.dataset.cmdIdx);
  if (Number.isFinite(idx) && idx !== cmdIndex) {
    cmdIndex = idx;
    syncCmdSelection();
  }
});
cmdResults.addEventListener('click', e => {
  const open = e.target.closest('[data-cmd-open]');
  if (open) { closeCmd(); selectNode(open.dataset.cmdOpen, PREFS.mode === 'graph'); return; }
  const create = e.target.closest('[data-cmd-create]');
  if (create) {
    closeCmd();
    if (S.demo) exitDemo(true);
    const created = createNode(create.dataset.cmdCreate, 'idea');
    dirty = true;
    save(created, true);
    selectNode(created.id, PREFS.mode === 'graph');
    showToast(PREFS.lang === 'ru' ? `Создана заметка «${created.name}»` : `Created note "${created.name}"`);
  }
});
cmdBackdrop.addEventListener('click', e => { if (e.target === cmdBackdrop) closeCmd(); });
document.getElementById('searchTrigger').onclick = openCmd;

// Interactive Resizable Split Divider (Split mode)
const splitResizer = document.getElementById('splitResizer');
function applySplitWidth() {
  document.documentElement.style.setProperty('--split-w', `${PREFS.splitWidth}%`);
}
applySplitWidth();
splitResizer.addEventListener('pointerdown', e => {
  if (PREFS.mode !== 'split') return;
  e.preventDefault();
  splitResizer.setPointerCapture(e.pointerId);
  document.body.classList.add('resizing-split');
  const ws = document.querySelector('.workspace');
  const onMove = ev => {
    const rect = ws.getBoundingClientRect();
    if (!rect.width) return;
    const rightPx = rect.right - ev.clientX;
    const pct = Math.max(28, Math.min(72, (rightPx / rect.width) * 100));
    PREFS.splitWidth = Math.round(pct * 10) / 10;
    applySplitWidth();
    resize();
  };
  const onUp = () => {
    document.body.classList.remove('resizing-split');
    splitResizer.removeEventListener('pointermove', onMove);
    splitResizer.removeEventListener('pointerup', onUp);
    splitResizer.removeEventListener('pointercancel', onUp);
    savePrefs();
    resize();
  };
  splitResizer.addEventListener('pointermove', onMove);
  splitResizer.addEventListener('pointerup', onUp);
  splitResizer.addEventListener('pointercancel', onUp);
});
splitResizer.addEventListener('dblclick', () => {
  PREFS.splitWidth = 50;
  applySplitWidth();
  savePrefs();
  resize();
});

// Global Keyboard Shortcuts
document.addEventListener('keydown', e => {
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); cmdBackdrop.classList.contains('open') ? closeCmd() : openCmd(); return; }
  if (mod && e.key === '1') { e.preventDefault(); setMode('graph'); return; }
  if (mod && e.key === '2') { e.preventDefault(); setMode('split'); return; }
  if (mod && e.key === '3') { e.preventDefault(); setMode('editor'); return; }
  if (mod && e.key.toLowerCase() === 'e') { e.preventDefault(); togglePreviewView(); return; }
  if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); openFolderVault(); return; }
  if (mod && e.key.toLowerCase() === 's') {
    e.preventDefault();
    flushPendingRename();
    if (cur()) save(cur(), true);
    showToast(diskVault ? t('toastSavedDisk') : t('toastSaved'));
    return;
  }

  if (e.key === 'Escape') {
    if (cmdBackdrop.classList.contains('open')) { closeCmd(); return; }
    if (welcomeVisible()) { hideWelcome(); return; }
    closeCust();
    if (focusMode) { focusMode = false; document.getElementById('focusBtn').classList.remove('active'); resetCamera(true); return; }
    if (drawerOpen) { closeDrawer(); resetCamera(true); }
    return;
  }

  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;

  if (e.key === '/') { e.preventDefault(); openCmd(); }
  else if (e.code === 'Space' && PREFS.mode !== 'editor') { e.preventDefault(); document.getElementById('motionBtn').click(); }
  else if (e.key === 'f' || e.key === 'F' || e.key === 'а' || e.key === 'А') { if (PREFS.mode !== 'editor') document.getElementById('focusBtn').click(); }
  else if (e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К') { if (PREFS.mode !== 'editor') document.getElementById('resetViewBtn').click(); }
  else if (e.key === 'n' || e.key === 'N' || e.key === 'т' || e.key === 'Т') { e.preventDefault(); addAndEditNode(); }
  else if (e.code === 'KeyT' && !mod && !e.altKey) { e.preventDefault(); toggleNextSteps(); }
  else if (e.code === 'KeyH' && !mod && !e.altKey) { e.preventDefault(); toggleWelcome(); }
});

// Electron Native Menu Bridge
if (desktop && typeof desktop.onMenuAction === 'function') {
  desktop.onMenuAction(action => {
    if (action === 'new-note') addAndEditNode();
    else if (action === 'open-vault') openFolderVault();
    else if (action === 'reload-vault') reloadFolderVault();
    else if (action === 'next-steps') toggleNextSteps();
    else if (action === 'mode-graph') setMode('graph');
    else if (action === 'mode-split') setMode('split');
    else if (action === 'mode-editor') setMode('editor');
    else if (action === 'toggle-preview') togglePreviewView();
    else if (action === 'toggle-theme') { PREFS.theme = PREFS.theme === 'dark' ? 'light' : 'dark'; applyPrefs(); }
  });
}

// Git sync status from the desktop app: conflicts and problems, never a toast for every quiet minute
if (desktop && typeof desktop.onGitStatus === 'function') {
  desktop.onGitStatus(st => {
    if (!st || diskVault?.kind !== 'electron') return;
    if (st.conflicts && st.conflicts.length) {
      const name = st.conflicts[0].split('/').pop().replace(/\.md$/i, '');
      showToast(t('gitConflict').replace('{name}', name));
      return;
    }
    if (!st.ok) {
      const key = { auth: 'gitAuth', offline: 'gitOffline', 'git-missing': 'gitMissing' }[st.reason] || 'gitOther';
      showToast(t(key));
      return;
    }
    if (st.recovered) showToast(t('gitRecovered'));
    else if (st.manual) showToast(t('gitSynced'));
  });
}

// Pick up edits made to vault files by other apps
if (desktop && typeof desktop.onExternalChange === 'function') {
  desktop.onExternalChange(batch => {
    if (diskVault?.kind !== 'electron') return;
    applyExternalChanges(batch, (rel, token) => desktop.ackExternal(rel, token).catch(() => {}));
  });
}
// Browsers cannot watch folders: re-check on focus and every few seconds while visible
window.addEventListener('focus', () => { scanWebChanges(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') scanWebChanges();
});
setInterval(() => {
  if (document.visibilityState === 'visible') scanWebChanges();
}, 6000);

// PWA Service Worker & Install Prompt (web only)
if (!desktop && 'serviceWorker' in navigator && /^https:|^http:\/\/(localhost|127\.0\.0\.1)/.test(location.href)) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
let deferredInstall = null;
const installBtn = document.getElementById('installBtn');
window.addEventListener('beforeinstallprompt', e => {
  if (desktop) return;
  e.preventDefault();
  deferredInstall = e;
  installBtn.hidden = false;
});
installBtn.onclick = async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  await deferredInstall.userChoice.catch(() => {});
  deferredInstall = null;
  installBtn.hidden = true;
};
window.addEventListener('appinstalled', () => { installBtn.hidden = true; showToast(t('toastInstalled')); });
