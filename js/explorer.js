// mind-os — js/explorer.js: File list on the left (Editor view).
// Classic script loaded in order by index.html; top-level names are shared with the other app scripts.

// ==================== LEFT FILE EXPLORER (Editor Mode) ====================
function renderExplorerFilters() {
  const el = document.getElementById('expFilters');
  el.innerHTML = `
      <button class="btn" data-ef="all" style="height:22px;padding:0 7px;font-size:11px;${listFilter === 'all' ? 'color:var(--ink);border-color:var(--border-strong);background:var(--surface-hover)' : ''}">${esc(t('allFilter'))}</button>
      ${Object.entries(STATUSES).map(([k, v]) => `
        <button class="btn" data-ef="${k}" title="${esc(statusLabel(k))}" style="height:22px;padding:0 7px;font-size:11px;${listFilter === k ? 'color:var(--ink);border-color:var(--border-strong);background:var(--surface-hover)' : ''}">
          <span class="dot ${v.dot}"></span>
        </button>
      `).join('')}
    `;
}

function renderExplorerList() {
  const wrap = document.getElementById('expListWrap');
  if (!wrap) return;
  const q = listQuery.trim().toLowerCase();
  const items = S.nodes.filter(n => {
    if (listFilter !== 'all' && n.status !== listFilter) return false;
    if (!q) return true;
    return n.name.toLowerCase().includes(q) || (n.next || '').toLowerCase().includes(q) || (n.notes || '').toLowerCase().includes(q);
  });
  const ord = { work: 0, idea: 1, pause: 2, done: 3 };
  items.sort((a, b) => ord[a.status] - ord[b.status]);

  wrap.innerHTML = items.length ? `<ul class="node-list">${items.map(n => {
      const fld = isDuplicateName(n) ? folderOf(n) : '';
      return `
      <li class="node-row ${n.id === S.sel ? 'active' : ''}" data-st="${esc(n.status)}" data-exp-go="${esc(n.id)}">
        <span class="dot ${STATUSES[n.status].dot}"></span>
        <div class="node-row-main">
          <div class="node-row-name">${esc(n.name)}${fld ? ` <span class="node-row-folder">${esc(fld)}</span>` : ''}</div>
          ${n.next ? `<div class="node-row-next">${esc(n.next)}</div>` : ''}
        </div>
      </li>
    `;
    }).join('')}</ul>` : `<p class="empty-note" style="padding:8px;">${esc(t('noNotes'))}</p>`;
}

function renderExplorerInbox() {
  const wrap = document.getElementById('expInboxWrap');
  if (!wrap) return;
  wrap.innerHTML = `
      <div class="field-label" style="margin:0 0 6px;"><span>${esc(t('inbox'))}</span><span>${S.inbox.length}</span></div>
      <form class="inbox-form" id="expInboxForm">
        <input class="inbox-input" id="expInboxIn" placeholder="${esc(t('quickThoughtPh'))}" autocomplete="off">
        <button class="btn" type="submit" style="height:32px;padding:0 9px;">+</button>
      </form>
      <ul class="inbox-list">
        ${S.inbox.slice(0, 8).map(item => `
          <li class="inbox-item">
            <span class="inbox-text">${esc(item.t)}</span>
            <button class="icon-btn" data-promote="${esc(item.id)}" title="${esc(t('promoteNoteTitle'))}" style="width:22px;height:22px;">↗</button>
            <button class="icon-btn" data-rm="${esc(item.id)}" title="${esc(t('del'))}" style="width:22px;height:22px;">×</button>
          </li>
        `).join('') || `<li class="empty-note">${esc(t('emptyShort'))}</li>`}
      </ul>
    `;
  document.getElementById('expInboxForm').addEventListener('submit', e => {
    e.preventDefault();
    const inp = document.getElementById('expInboxIn');
    const v = inp.value.trim();
    if (!v) return;
    addInboxItem(v);
    document.getElementById('expInboxIn')?.focus();
  });
}

document.getElementById('expSearch').addEventListener('input', e => { listQuery = e.target.value; renderExplorerList(); });
document.getElementById('expFilters').addEventListener('click', e => {
  const b = e.target.closest('[data-ef]');
  if (!b) return;
  listFilter = b.dataset.ef;
  renderExplorerFilters();
  renderExplorerList();
});
document.getElementById('expListWrap').addEventListener('click', e => {
  const r = e.target.closest('[data-exp-go]');
  if (r) selectNode(r.dataset.expGo, false);
});
document.getElementById('expInboxWrap').addEventListener('click', e => handleInboxActionClick(e));
document.getElementById('expOpenFolderBtn').onclick = openFolderVault;
document.getElementById('expReloadBtn').onclick = reloadFolderVault;
