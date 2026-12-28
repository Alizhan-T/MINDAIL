// mind-os — js/next-steps.js: Next steps panel: every active project and its next step.
// Classic script loaded in order by index.html; top-level names are shared with the other app scripts.

// ==================== NEXT STEPS PANEL ====================
// Every active project with its next step, to open in the morning and see what to do.
function firstOpenTask(node) {
  let inFence = false;
  for (const line of String(node.notes || '').split('\n')) {
    if (line.trim().startsWith('```')) { inFence = !inFence; continue; }
    if (inFence) continue;
    const m = line.match(/^\s*[-*]\s+\[ \]\s+(.+)$/);
    if (m && m[1].trim()) return m[1].trim();
  }
  return '';
}

// Checklist text without [[ ]] and simple formatting, so it reads well as a next step
const plainTaskText = s => String(s || '')
  .replace(/\[\[([^\]]+)\]\]/g, (_m, inner) => (inner.includes('|') ? inner.split('|').slice(1).join('|') : linkTarget(inner)).trim())
  .replace(/\*\*|__|~~|`/g, '')
  .trim();

// Clears the step; if the note has the same open checklist item, ticks it too
function completeNextStep(node) {
  const step = String(node.next || '').trim();
  if (!step) return;
  const key = step.toLowerCase();
  const lines = String(node.notes || '').split('\n');
  let inFence = false;
  let ticked = false;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim().startsWith('```')) { inFence = !inFence; continue; }
    if (inFence) continue;
    const m = lines[i].match(/^(\s*[-*]\s+)\[ \](\s+)(.+)$/);
    if (m && plainTaskText(m[3]).toLowerCase() === key) {
      lines[i] = `${m[1]}[x]${m[2]}${m[3]}`;
      ticked = true;
      break;
    }
  }
  if (ticked) node.notes = lines.join('\n');
  node.next = '';
  dirty = true;
  save(node, true);
  renderAllViews();
  const inp = document.getElementById(`nx_${node.id}`);
  if (inp) inp.focus({ preventScroll: false });
  showToast(t('toastStepDone').replace('{s}', step) + (ticked ? t('nextTickedSuffix') : ''));
}

function setNextStep(node, text) {
  node.next = String(text || '').replace(/\r?\n/g, ' ');
  dirty = true;
  save(node);
}

function handleNextActionClick(e) {
  if (drawerTab !== 'next') return false;
  const open = e.target.closest('[data-next-open]');
  if (open) {
    selectNode(open.dataset.nextOpen, PREFS.mode === 'graph');
    return true;
  }
  const done = e.target.closest('[data-next-done]');
  if (done) {
    const node = S.nodes.find(n => n.id === done.dataset.nextDone);
    if (node) completeNextStep(node);
    return true;
  }
  const use = e.target.closest('[data-next-use]');
  if (use) {
    const node = S.nodes.find(n => n.id === use.dataset.nextUse);
    if (node) {
      setNextStep(node, plainTaskText(firstOpenTask(node)));
      save(node, true);
      renderAllViews();
    }
    return true;
  }
  return false;
}

function renderDrawerNext() {
  const sortByName = (a, b) => a.name.localeCompare(b.name, PREFS.lang === 'ru' ? 'ru' : 'en');
  const active = S.nodes.filter(n => n.status === 'work');
  const withStep = active.filter(n => n.next.trim()).sort(sortByName);
  const noStep = active.filter(n => !n.next.trim()).sort(sortByName);
  const count = st => S.nodes.filter(n => n.status === st).length;
  const footer = `${statusLabel('idea')}: ${count('idea')} · ${statusLabel('pause')}: ${count('pause')} · ${statusLabel('done')}: ${count('done')}`;

  const card = n => {
    const stats = noteStats(n);
    const hasStep = !!n.next.trim();
    const suggestion = hasStep ? '' : plainTaskText(firstOpenTask(n));
    return `
        <li class="next-card ${hasStep ? '' : 'no-step'}" data-next-id="${esc(n.id)}">
          <div class="next-card-head">
            <span class="dot dot-work"></span>
            <button type="button" class="next-card-name" data-next-open="${esc(n.id)}" title="${esc(t('nextOpenTitle'))}">${esc(n.name)}</button>
            ${stats.tasksTotal ? `<span class="next-card-meta">${stats.tasksDone}/${stats.tasksTotal} ✓</span>` : ''}
          </div>
          <div class="next-card-row">
            <textarea class="next-input" id="nx_${esc(n.id)}" data-next-edit="${esc(n.id)}" rows="1" placeholder="${esc(t('nextNonePh'))}">${esc(n.next)}</textarea>
            ${hasStep ? `<button type="button" class="icon-btn" data-next-done="${esc(n.id)}" title="${esc(t('nextDoneTitle'))}" aria-label="${esc(t('nextDoneTitle'))}">✓</button>` : ''}
          </div>
          ${suggestion ? `<div class="next-suggest">${esc(t('nextFromChecklist'))} <button type="button" data-next-use="${esc(n.id)}">${esc(suggestion)}</button></div>` : ''}
        </li>`;
  };

  drawerBody.innerHTML = active.length ? `
      <div class="field-label" style="margin-top:0;"><span>${esc(t('nextActiveLabel'))}</span><span>${withStep.length}/${active.length}</span></div>
      ${withStep.length ? `<ul class="next-list">${withStep.map(card).join('')}</ul>` : ''}
      ${noStep.length ? `
        <div class="field-label"${withStep.length ? '' : ' style="margin-top:0;"'}><span>${esc(t('nextMissingLabel'))}</span><span>${noStep.length}</span></div>
        <ul class="next-list">${noStep.map(card).join('')}</ul>` : ''}
      <p class="next-footer">${esc(footer)}</p>
    ` : `<p class="empty-note">${esc(t('nextEmpty'))}</p><p class="next-footer">${esc(footer)}</p>`;

  drawerBody.querySelectorAll('.next-card').forEach(cardEl => {
    const id = cardEl.dataset.nextId;
    cardEl.addEventListener('mouseenter', () => { hoveredId = id; wake(2, false); });
    cardEl.addEventListener('mouseleave', () => { if (hoveredId === id) { hoveredId = null; wake(2, false); } });
  });
  drawerBody.querySelectorAll('[data-next-edit]').forEach(ta => {
    const node = S.nodes.find(n => n.id === ta.dataset.nextEdit);
    const size = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
    size();
    ta.addEventListener('input', () => { if (node) { setNextStep(node, ta.value); size(); } });
    ta.addEventListener('keydown', ev => {
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); ta.blur(); }
    });
    // Leaving the field: save now, and if a step was added or cleared, move the card to the right group
    ta.addEventListener('blur', () => {
      if (!node) return;
      save(node, true);
      const cardEl = ta.closest('.next-card');
      const wasEmpty = cardEl?.classList.contains('no-step');
      if (wasEmpty === !!node.next.trim()) {
        setTimeout(() => { if (drawerOpen && drawerTab === 'next') renderAllViewsKeepingFocus(); }, 0);
      }
    });
  });
}

function renderDrawerNode(node) {
  const outLinks = resolvedLinks(node), inLinks = backlinks(node), missing = unresolvedLinkNames(node);
  const linkable = S.nodes.filter(n => n.id !== node.id && !outLinks.some(l => l.id === n.id)).slice(0, 5);

  drawerBody.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:12px;">
        <button class="btn" id="openInEditorBtn" style="height:26px;font-size:11.5px;">${esc(t('openInEditor'))}</button>
        <div style="display:flex;gap:5px;">
          <button class="btn" id="drFocusBtn" style="height:26px;padding:0 8px;font-size:11.5px;" title="${esc(t('zoomInTitle'))}">⊕</button>
          <button class="btn" id="drExpMd" style="height:26px;padding:0 8px;font-size:11.5px;">.md</button>
          <button class="btn" id="drDelBtn" style="height:26px;padding:0 8px;font-size:11.5px;">${esc(t('del'))}</button>
        </div>
      </div>

      <input class="ed-title" id="fName" value="${esc(node.name)}" placeholder="${esc(t('noteTitlePh'))}" style="font-size:20px;padding-bottom:6px;margin-bottom:10px;border-bottom:1px solid var(--border);">

      <div class="field-label" style="margin-top:4px;"><span>${esc(t('status'))}</span></div>
      <div class="status-seg" id="statusSeg">
        ${Object.entries(STATUSES).map(([k, v]) => `<button type="button" class="status-opt ${node.status === k ? 'active' : ''}" data-st="${k}"><span class="dot ${v.dot}"></span>${esc(statusLabel(k))}</button>`).join('')}
      </div>

      <label class="field-label" for="fNext"><span>${esc(t('nextStepLong'))}</span></label>
      <div class="next-box ${node.status === 'work' ? 'is-work' : node.status === 'done' ? 'is-done' : ''}">
        <textarea class="next-input" id="fNext" rows="1" placeholder="${esc(t('nextStepPh'))}">${esc(node.next)}</textarea>
      </div>

      <label class="field-label" for="fNotes"><span>${esc(t('notesMdLabel'))}</span><span style="opacity:.7">${esc(t('linkHint'))}</span></label>
      <textarea class="notes-area" id="fNotes" placeholder="${esc(t('drawerNotesPh'))}">${esc(node.notes)}</textarea>

      <div class="ed-backlinks" id="linksSection" style="margin-top:14px;padding-top:12px;">
        ${renderLinksBlock(outLinks, inLinks, missing, linkable)}
      </div>
    `;

  const fName = document.getElementById('fName');
  const fNext = document.getElementById('fNext');
  const fNotes = document.getElementById('fNotes');
  const autoSize = () => { fNext.style.height = 'auto'; fNext.style.height = Math.max(30, fNext.scrollHeight) + 'px'; };
  autoSize();

  bindRenameLogic(fName, node, () => {
    const el = document.getElementById('linksSection');
    if (el) {
      const out = resolvedLinks(node), inc = backlinks(node), miss = unresolvedLinkNames(node);
      const lkb = S.nodes.filter(n => n.id !== node.id && !out.some(l => l.id === n.id)).slice(0, 5);
      el.innerHTML = renderLinksBlock(out, inc, miss, lkb);
    }
  });
  fNext.addEventListener('input', e => { node.next = e.target.value; autoSize(); save(node); });
  fNotes.addEventListener('input', e => {
    node.notes = e.target.value;
    dirty = true;
    save(node);
    const out = resolvedLinks(node), inc = backlinks(node), miss = unresolvedLinkNames(node);
    const lkb = S.nodes.filter(n => n.id !== node.id && !out.some(l => l.id === n.id)).slice(0, 5);
    document.getElementById('linksSection').innerHTML = renderLinksBlock(out, inc, miss, lkb);
  });

  document.getElementById('statusSeg').addEventListener('click', e => {
    const b = e.target.closest('[data-st]');
    if (!b) return;
    node.status = b.dataset.st;
    dirty = true;
    save(node, true);
    renderDrawerNode(node);
  });
  document.getElementById('openInEditorBtn').onclick = () => setMode('split');
  document.getElementById('drFocusBtn').onclick = () => {
    focusMode = true;
    document.getElementById('focusBtn').classList.add('active');
    frameSelected(1.9);
  };
  document.getElementById('drExpMd').onclick = () => exportSingleMd(node);

  let armed = false;
  const delBtn = document.getElementById('drDelBtn');
  delBtn.onclick = async () => {
    if (!armed) { armed = true; delBtn.textContent = t('delConfirm'); delBtn.classList.add('btn-danger'); return; }
    await deleteActiveNode(node);
  };
}

function renderDrawerInbox() {
  drawerBody.innerHTML = `
      <form class="inbox-form" id="inboxForm">
        <input class="inbox-input" id="inboxInput" placeholder="${esc(t('inboxInputPh'))}" autocomplete="off">
        <button class="btn" type="submit" style="height:32px;padding:0 11px;">+</button>
      </form>
      <div class="field-label" style="margin-top:0;"><span>${esc(t('onOuterOrbit'))}</span><span>${S.inbox.length}</span></div>
      ${S.inbox.length ? `<ul class="inbox-list" id="inboxList">${S.inbox.map(item => `
        <li class="inbox-item">
          <span class="inbox-text">${esc(item.t)}</span>
          <button class="icon-btn" data-promote="${esc(item.id)}" title="${esc(t('promoteNoteTitle'))}">↗</button>
          <button class="icon-btn" data-rm="${esc(item.id)}" title="${esc(t('del'))}">×</button>
        </li>`).join('')}</ul>` : `<p class="empty-note">${esc(t('emptyInbox'))}</p>`}
    `;
  document.getElementById('inboxForm').addEventListener('submit', e => {
    e.preventDefault();
    const inp = document.getElementById('inboxInput');
    const v = inp.value.trim();
    if (!v) return;
    addInboxItem(v);
    document.getElementById('inboxInput')?.focus();
  });
}

drawerBody.addEventListener('click', e => {
  if (handleNextActionClick(e)) return;
  if (handleInboxActionClick(e)) return;
  const go = e.target.closest('[data-go]');
  if (go && drawerTab === 'node') { selectNode(go.dataset.go, true); return; }
  const sp = e.target.closest('[data-spawn]');
  if (sp) {
    const created = createNode(sp.dataset.spawn, 'idea');
    if (created.name !== sp.dataset.spawn) renameWikilinks(sp.dataset.spawn, created.name);
    dirty = true;
    save(created, true);
    selectNode(created.id, true);
    showToast(PREFS.lang === 'ru' ? `Создана заметка «${created.name}»` : `Created note "${created.name}"`);
    return;
  }
  const ins = e.target.closest('[data-insert]');
  if (ins && cur()) {
    const node = cur();
    const sep = node.notes && !node.notes.endsWith('\n') ? '\n' : '';
    node.notes = (node.notes || '') + `${sep}- ${t('linkedWithPrefix')} [[${ins.dataset.insert}]]`;
    dirty = true;
    save(node, true);
    renderDrawerNode(node);
  }
});

function addInboxItem(text) {
  if (S.demo) exitDemo(true);
  S.inbox.unshift({ id: uid(), t: text });
  dirty = true;
  save();
  persistInboxToDisk();
  renderAllViews();
}

function handleInboxActionClick(e) {
  const b = e.target.closest('button[data-rm], button[data-promote]');
  if (!b) return false;
  if (b.dataset.rm) {
    S.inbox = S.inbox.filter(i => i.id !== b.dataset.rm);
    dirty = true;
    save();
    persistInboxToDisk();
    renderAllViews();
    return true;
  }
  if (b.dataset.promote) {
    const item = S.inbox.find(i => i.id === b.dataset.promote);
    if (!item) return true;
    const text = item.t;
    if (S.demo) exitDemo(true);
    else S.inbox = S.inbox.filter(i => i.id !== item.id);
    const created = createNode(text, 'idea');
    dirty = true;
    save(created, true);
    persistInboxToDisk();
    selectNode(created.id, PREFS.mode === 'graph');
    showToast(PREFS.lang === 'ru' ? `«${created.name}» переведена в заметку` : `Promoted "${created.name}" to note`);
    return true;
  }
  return false;
}
