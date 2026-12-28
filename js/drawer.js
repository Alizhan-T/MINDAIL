// mind-os — js/drawer.js: Side panel: note, all notes, inbox.
// Classic script loaded in order by index.html; top-level names are shared with the other app scripts.

// ==================== GRAPH MODE QUICK DRAWER ====================
const drawerBody = document.getElementById('drawerBody');

function openDrawer(tab) {
  flushPendingRename();
  drawerOpen = true;
  if (tab) drawerTab = tab;
  if (PREFS.mode !== 'graph' && drawerTab === 'node') drawerTab = 'list';
  document.body.classList.add('drawer-open');
  document.getElementById('emptyOverlay').hidden = true;
  syncDrawerTabs();
  renderDrawer();
  if (PREFS.mode === 'graph' && W > 820) {
    targetPan[0] = -185;
    wake(3, true);
  }
}

function closeDrawer(silent = false) {
  flushPendingRename();
  drawerOpen = false;
  document.body.classList.remove('drawer-open');
  if (focusMode && !silent) {
    focusMode = false;
    document.body.classList.remove('focus-mode');
    document.getElementById('focusBtn').classList.remove('active');
  }
  syncOverlaysAndTelemetry();
}

function syncDrawerTabs() {
  const showNoteTab = PREFS.mode === 'graph';
  document.querySelectorAll('.drawer-tab').forEach(b => {
    if (b.dataset.tab === 'node') b.hidden = !showNoteTab;
    b.classList.toggle('active', b.dataset.tab === drawerTab);
  });
}

function renderDrawer() {
  if (!drawerOpen) return;
  if (PREFS.mode !== 'graph' && drawerTab === 'node') {
    drawerTab = 'list';
    syncDrawerTabs();
  }
  if (drawerTab === 'inbox') renderDrawerInbox();
  else if (drawerTab === 'next') renderDrawerNext();
  else if (drawerTab === 'list' || !cur()) {
    if (drawerTab === 'node' && !cur()) { drawerTab = 'list'; syncDrawerTabs(); }
    renderDrawerList();
  } else renderDrawerNode(cur());
}

function renderDrawerList() {
  drawerBody.innerHTML = `
      <input class="search-input" id="listSearch" placeholder="${esc(t('filterNotes'))}" value="${esc(listQuery)}" style="margin-bottom:10px;">
      <div class="filter-strip" id="listFilters" style="margin-bottom:10px;">
        <button class="btn" data-lf="all" style="height:24px;padding:0 8px;font-size:11px;${listFilter === 'all' ? 'color:var(--ink);border-color:var(--border-strong);background:var(--surface-hover)' : ''}">${esc(t('allFilter'))}</button>
        ${Object.entries(STATUSES).map(([k, v]) => `
          <button class="btn" data-lf="${k}" style="height:24px;padding:0 8px;font-size:11px;${listFilter === k ? 'color:var(--ink);border-color:var(--border-strong);background:var(--surface-hover)' : ''}">
            <span class="dot ${v.dot}"></span>${esc(statusLabel(k))}
          </button>
        `).join('')}
      </div>
      <div id="listWrap"></div>
    `;
  const drawList = () => {
    const q = listQuery.trim().toLowerCase();
    const items = S.nodes.filter(n => (listFilter === 'all' || n.status === listFilter) && (!q || n.name.toLowerCase().includes(q) || (n.next || '').toLowerCase().includes(q) || (n.notes || '').toLowerCase().includes(q)));
    const ord = { work: 0, idea: 1, pause: 2, done: 3 };
    items.sort((a, b) => ord[a.status] - ord[b.status]);
    const wrap = document.getElementById('listWrap');
    wrap.innerHTML = items.length ? `<ul class="node-list">${items.map(n => {
        const lc = resolvedLinks(n).length + backlinks(n).length;
        const fld = isDuplicateName(n) ? folderOf(n) : '';
        return `<li class="node-row ${n.id === S.sel ? 'active' : ''}" data-st="${esc(n.status)}" data-go="${esc(n.id)}"><span class="dot ${STATUSES[n.status].dot}"></span><div class="node-row-main"><div class="node-row-name">${esc(n.name)}${fld ? ` <span class="node-row-folder">${esc(fld)}</span>` : ''}</div>${n.next ? `<div class="node-row-next">${esc(n.next)}</div>` : ''}</div><span class="node-row-meta">${lc ? '↔' + lc : ''}</span></li>`;
      }).join('')}</ul>` : `<p class="empty-note">${esc(t('noNotesFound'))}</p>`;
    wrap.querySelectorAll('.node-row').forEach(row => {
      const id = row.dataset.go;
      row.addEventListener('mouseenter', () => { hoveredId = id; wake(2, false); });
      row.addEventListener('mouseleave', () => { if (hoveredId === id) { hoveredId = null; wake(2, false); } });
      row.addEventListener('click', () => { hoveredId = null; selectNode(id, PREFS.mode === 'graph'); });
    });
  };
  drawList();
  document.getElementById('listSearch').addEventListener('input', e => { listQuery = e.target.value; drawList(); });
  document.getElementById('listFilters').addEventListener('click', e => {
    const b = e.target.closest('[data-lf]');
    if (!b) return;
    listFilter = b.dataset.lf;
    renderDrawerList();
  });
}
