// mind-os — js/actions.js: Create, delete and select notes; demo mode.
// Classic script loaded in order by index.html; top-level names are shared with the other app scripts.

// ==================== CORE NODE & DEMO ACTIONS ====================
function createNode(name, status = 'idea') {
  const node = {
    id: uid(),
    filePath: null,
    extraFrontmatter: '',
    name: uniqueNoteName(cleanNoteName(name || t('newNoteName'))),
    status,
    ph: Math.random() * Math.PI * 2,
    next: '',
    notes: ''
  };
  S.nodes.push(node);
  return node;
}

async function deleteActiveNode(node) {
  pendingRenameState = null;
  await deleteNoteOnDisk(node);
  S.nodes = S.nodes.filter(n => n.id !== node.id);
  S.sel = S.nodes[0]?.id || null;
  dirty = true;
  save();
  if (drawerOpen && drawerTab === 'node') drawerTab = 'list';
  renderAllViews();
  showToast(diskVault ? t('toastTrash') : t('toastDeleted'));
}

function selectNode(id, openGraphDrawer = true) {
  flushPendingRename();
  S.sel = id;
  focErr = 1;
  if (S.demo && welcomeVisible()) hideWelcome(); // the legend has done its job
  if (PREFS.mode === 'graph' && openGraphDrawer) {
    openDrawer('node');
    frameSelected(focusMode ? 1.85 : Math.max(targetZoom, 1.22));
  } else {
    renderEditorPane();
    renderExplorerList();
    if (drawerOpen) renderDrawer();
    wake(3, false);
  }
  syncOverlaysAndTelemetry();
}

function uniqueNoteName(base) {
  const clean = (base || t('newNoteName')).trim();
  if (!byName(clean)) return clean;
  for (let n = 2; n < 500; n++) {
    const candidate = `${clean} ${n}`;
    if (!byName(candidate)) return candidate;
  }
  return `${clean} ${uid()}`;
}

function addAndEditNode() {
  if (S.demo) exitDemo(true);
  const node = createNode(t('newNoteName'), 'idea');
  dirty = true;
  save(node, true);
  PREFS.preview = false;
  selectNode(node.id, PREFS.mode === 'graph');
  const inp = document.getElementById(PREFS.mode === 'graph' ? 'fName' : 'edTitle');
  if (inp) { inp.focus(); inp.select(); }
}

function enterDemo() {
  if (S.demo) return;
  flushPendingRename();
  realBackup = S;
  S = createDemoState(PREFS.lang);
  demoDirtyHintShown = false;
  knownLinkKeys = null;
  deliveryBursts = [];
  document.getElementById('demoText').textContent = t('demoSpace');
  closeDrawer(true);
  dirty = true;
  renderAllViews();
  resetCamera(true);
  showToast(t('demoEnteredToast'));
  if (PREFS.mode !== 'editor') showWelcome();
}

function exitDemo(silent = false) {
  if (!S.demo) return;
  pendingRenameState = null;
  S = realBackup ? realBackup : { demo: false, sel: null, nodes: [], inbox: [] };
  demoDirtyHintShown = false;
  knownLinkKeys = null;
  deliveryBursts = [];
  document.getElementById('demoText').textContent = t('demoSpace');
  if (!diskVault) save();
  closeDrawer(true);
  dirty = true;
  renderAllViews();
  resetCamera(true);
  hideWelcome();
  if (!silent) {
    showToast(S.nodes.length ? t('demoBackVaultToast') : t('demoCleanSpaceToast'));
    showWelcome();
  }
}

function renderAllViews() {
  buildGraph();
  renderExplorerFilters();
  renderExplorerList();
  renderExplorerInbox();
  renderEditorPane();
  if (drawerOpen) renderDrawer();
  wake(2, false);
}
