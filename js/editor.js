// mind-os — js/editor.js: Markdown editor and reading view.
// Classic script loaded in order by index.html; top-level names are shared with the other app scripts.

// ==================== FULL MARKDOWN EDITOR VIEW (Split & Editor Modes) ====================
const editorPane = document.getElementById('editorPane');
let lastRenderedEditorNodeId = null;

function renderEditorPane() {
  if (PREFS.mode === 'graph') return;
  const node = cur();
  const prevScrollEl = editorPane.querySelector('.ed-scroll');
  const savedScrollTop = (node && node.id === lastRenderedEditorNodeId && prevScrollEl) ? prevScrollEl.scrollTop : 0;
  lastRenderedEditorNodeId = node ? node.id : null;

  if (!node) {
    editorPane.innerHTML = `
        <div class="ed-empty-state">
          <div>
            <h2 style="margin:0 0 8px;font-size:18px;color:var(--ink);">${esc(t('noNoteTitle'))}</h2>
            <p style="margin:0 0 16px;font-size:13px;">${esc(t('noNoteDesc'))}</p>
            <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
              <button class="btn btn-primary" id="edNewBtn">${esc(t('newNoteLong'))}</button>
              <button class="btn" id="edOpenFolderBtn">${esc(t('openFolderMd'))}</button>
            </div>
          </div>
        </div>
      `;
    document.getElementById('edNewBtn').onclick = addAndEditNode;
    document.getElementById('edOpenFolderBtn').onclick = openFolderVault;
    return;
  }

  const outLinks = resolvedLinks(node);
  const inLinks = backlinks(node);
  const missing = unresolvedLinkNames(node);
  const linkable = S.nodes.filter(n => n.id !== node.id && !outLinks.some(l => l.id === n.id)).slice(0, 6);
  const fileLabel = node.filePath || `${sanitizeMdFileName(node.name)}.md`;
  const stats = noteStats(node);
  const statsParts = [];
  if (stats.tasksTotal > 0) statsParts.push(`${stats.tasksDone}/${stats.tasksTotal} ✓`);
  if (stats.words > 0) statsParts.push(`${stats.words} ${t('wordsAbbr')}`);

  editorPane.innerHTML = `
      <div class="ed-header">
        <div class="ed-path">
          <span class="dot ${STATUSES[node.status].dot}"></span>
          <span>${esc(fileLabel)}</span>
          ${S.demo ? `<span style="color:var(--c-work);margin-left:4px;">${esc(t('demoInlineTag'))}</span>` : ''}
          ${statsParts.length ? `<span class="ed-meta-pill" id="edStatsPill">${esc(statsParts.join(' · '))}</span>` : '<span class="ed-meta-pill" id="edStatsPill" hidden></span>'}
        </div>
        <div class="ed-actions">
          <button class="btn ${PREFS.preview ? 'active' : ''}" id="edPreviewBtn" title="${esc(t('toggleReadTitle'))}">
            ${esc(PREFS.preview ? t('edit') : t('read'))} <span class="kbd-chip">⌘E</span>
          </button>
          ${desktop && diskVault?.kind === 'electron' ? `<button class="btn" id="edRevealBtn" title="${esc(t('revealFileTitle'))}">${esc(t('inFolder'))}</button>` : ''}
          <button class="btn" id="edExpMd" title="${esc(t('saveMdCopyTitle'))}">.md</button>
          <button class="btn" id="edDelBtn">${esc(t('del'))}</button>
        </div>
      </div>

      <div class="ed-scroll">
        <div class="ed-inner">
          <input class="ed-title" id="edTitle" value="${esc(node.name)}" placeholder="${esc(t('noteTitlePh'))}">

          <div class="props-box">
            <div class="prop-row">
              <span class="prop-key">${esc(t('status'))}</span>
              <div class="status-seg" id="edStatusSeg">
                ${Object.entries(STATUSES).map(([k, v]) => `
                  <button type="button" class="status-opt ${node.status === k ? 'active' : ''}" data-st="${k}">
                    <span class="dot ${v.dot}"></span>${esc(statusLabel(k))}
                  </button>
                `).join('')}
              </div>
            </div>
            <div class="prop-row">
              <span class="prop-key">${esc(t('nextStepShort'))}</span>
              <div class="next-box ${node.status === 'work' ? 'is-work' : node.status === 'done' ? 'is-done' : ''}">
                <textarea class="next-input" id="edNext" rows="1" placeholder="${esc(t('nextStepPh'))}">${esc(node.next)}</textarea>
              </div>
            </div>
          </div>

          ${PREFS.preview ? `
            <div class="md-preview" id="edPreviewBody">${renderMarkdownHtml(node.notes)}</div>
          ` : `
            <div class="md-toolbar" id="mdToolbar">
              <button type="button" class="fmt-btn" data-fmt="h2" title="${esc(t('fmtHeading'))}">H2</button>
              <button type="button" class="fmt-btn" data-fmt="bold" title="${esc(t('fmtBold'))}"><b>B</b></button>
              <button type="button" class="fmt-btn" data-fmt="italic" title="${esc(t('fmtItalic'))}"><i>I</i></button>
              <span class="fmt-sep" aria-hidden="true"></span>
              <button type="button" class="fmt-btn" data-fmt="task" title="${esc(t('fmtTaskTitle'))}">${esc(t('fmtTask'))}</button>
              <button type="button" class="fmt-btn" data-fmt="quote" title="${esc(t('fmtQuote'))}">❝</button>
              <button type="button" class="fmt-btn" data-fmt="code" title="${esc(t('fmtCode'))}">&lt;/&gt;</button>
              <span class="fmt-sep" aria-hidden="true"></span>
              <button type="button" class="fmt-btn" data-fmt="link" title="${esc(t('fmtLink'))}">[[ ]]</button>
            </div>
            <textarea class="md-editor" id="edBody" placeholder="${esc(t('editorPh')).replace(/\n/g, '&#10;')}">${esc(node.notes)}</textarea>
          `}

          <div class="ed-backlinks" id="edLinksWrap">
            ${renderLinksBlock(outLinks, inLinks, missing, linkable)}
          </div>
        </div>
      </div>
    `;

  // Bind Title with Obsidian auto-rename
  const titleEl = document.getElementById('edTitle');
  bindRenameLogic(titleEl, node, () => {
    renderExplorerList();
    const wrap = document.getElementById('edLinksWrap');
    if (wrap) {
      const out = resolvedLinks(node), inc = backlinks(node), miss = unresolvedLinkNames(node);
      const lkb = S.nodes.filter(n => n.id !== node.id && !out.some(l => l.id === n.id)).slice(0, 6);
      wrap.innerHTML = renderLinksBlock(out, inc, miss, lkb);
    }
  });

  // Bind Next Step
  const nextEl = document.getElementById('edNext');
  const sizeNext = () => { nextEl.style.height = 'auto'; nextEl.style.height = Math.max(30, nextEl.scrollHeight) + 'px'; };
  sizeNext();
  nextEl.addEventListener('input', e => {
    node.next = e.target.value;
    sizeNext();
    save(node);
    renderExplorerList();
  });

  // Bind Status
  document.getElementById('edStatusSeg').addEventListener('click', e => {
    const b = e.target.closest('[data-st]');
    if (!b) return;
    flushPendingRename();
    node.status = b.dataset.st;
    dirty = true;
    save(node, true);
    renderEditorPane();
    renderExplorerList();
  });

  // Preview Toggle
  document.getElementById('edPreviewBtn').onclick = () => {
    togglePreviewView();
  };

  if (document.getElementById('edRevealBtn')) {
    document.getElementById('edRevealBtn').onclick = () => desktop.revealFile(node.filePath);
  }
  document.getElementById('edExpMd').onclick = () => exportSingleMd(node);

  let delArmed = false;
  const delBtn = document.getElementById('edDelBtn');
  delBtn.onclick = async () => {
    if (!delArmed) { delArmed = true; delBtn.textContent = t('delConfirmLong'); delBtn.classList.add('btn-danger'); return; }
    await deleteActiveNode(node);
  };

  if (PREFS.preview) {
    // Interactive checkbox toggle inside Reading View!
    document.getElementById('edPreviewBody').addEventListener('change', e => {
      const cb = e.target.closest('input[data-task-line]');
      if (!cb) return;
      const idx = Number(cb.dataset.taskLine);
      const lines = String(node.notes || '').replace(/\r\n/g, '\n').split('\n');
      if (lines[idx] !== undefined) {
        lines[idx] = cb.checked
          ? lines[idx].replace(/\[ \]/, '[x]')
          : lines[idx].replace(/\[[xX]\]/, '[ ]');
        node.notes = lines.join('\n');
        dirty = true;
        save(node, true);
        renderEditorPane();
      }
    });
  } else {
    const bodyEl = document.getElementById('edBody');
    const sizeBody = () => { bodyEl.style.height = 'auto'; bodyEl.style.height = Math.max(320, bodyEl.scrollHeight + 40) + 'px'; };
    sizeBody();

    bodyEl.addEventListener('input', e => {
      node.notes = e.target.value;
      sizeBody();
      dirty = true;
      save(node);
      const stNow = noteStats(node);
      const sp = document.getElementById('edStatsPill');
      if (sp) {
        const parts = [];
        if (stNow.tasksTotal > 0) parts.push(`${stNow.tasksDone}/${stNow.tasksTotal} ✓`);
        if (stNow.words > 0) parts.push(`${stNow.words} ${t('wordsAbbr')}`);
        sp.textContent = parts.join(' · ');
        sp.hidden = parts.length === 0;
      }
      const wrap = document.getElementById('edLinksWrap');
      if (wrap) {
        const out = resolvedLinks(node), inc = backlinks(node), miss = unresolvedLinkNames(node);
        const lkb = S.nodes.filter(n => n.id !== node.id && !out.some(l => l.id === n.id)).slice(0, 6);
        wrap.innerHTML = renderLinksBlock(out, inc, miss, lkb);
      }
    });

    // Editor keyboard ergonomics (Tab indent, ⌘B bold, ⌘I italic)
    bodyEl.addEventListener('keydown', e => {
      if (e.key === 'Tab') {
        e.preventDefault();
        insertAtCursor(bodyEl, '  ', '');
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        wrapSelection(bodyEl, '**', '**', t('fmtSampleBold'));
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        wrapSelection(bodyEl, '*', '*', t('fmtSampleItalic'));
      }
    });

    // Formatting Toolbar
    document.getElementById('mdToolbar').addEventListener('click', e => {
      const b = e.target.closest('[data-fmt]');
      if (!b) return;
      const fmt = b.dataset.fmt;
      if (fmt === 'h2') insertLinePrefix(bodyEl, '## ');
      else if (fmt === 'bold') wrapSelection(bodyEl, '**', '**', t('fmtSampleText'));
      else if (fmt === 'italic') wrapSelection(bodyEl, '*', '*', t('fmtSampleText'));
      else if (fmt === 'task') insertLinePrefix(bodyEl, '- [ ] ');
      else if (fmt === 'quote') insertLinePrefix(bodyEl, '> ');
      else if (fmt === 'code') wrapSelection(bodyEl, '`', '`', t('fmtSampleCode'));
      else if (fmt === 'link') wrapSelection(bodyEl, '[[', ']]', t('fmtSampleLink'));
    });
  }

  if (savedScrollTop > 0) {
    const nextScrollEl = editorPane.querySelector('.ed-scroll');
    if (nextScrollEl) nextScrollEl.scrollTop = savedScrollTop;
  }
}

function togglePreviewView() {
  const rn = flushPendingRename();
  PREFS.preview = !PREFS.preview;
  savePrefs();
  renderEditorPane();
  if (rn && typeof rn.then === 'function') {
    rn.then(() => { if (PREFS.mode !== 'graph') renderEditorPane(); });
  }
}

function insertAtCursor(ta, before, after) {
  const start = ta.selectionStart, end = ta.selectionEnd;
  const val = ta.value;
  ta.value = val.slice(0, start) + before + val.slice(start, end) + after + val.slice(end);
  ta.focus();
  ta.setSelectionRange(start + before.length, end + before.length);
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}

function wrapSelection(ta, before, after, placeholder) {
  const start = ta.selectionStart, end = ta.selectionEnd;
  const sel = ta.value.slice(start, end) || placeholder;
  ta.value = ta.value.slice(0, start) + before + sel + after + ta.value.slice(end);
  ta.focus();
  ta.setSelectionRange(start + before.length, start + before.length + sel.length);
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}

function insertLinePrefix(ta, prefix) {
  const start = ta.selectionStart;
  const lineStart = ta.value.lastIndexOf('\n', start - 1) + 1;
  ta.value = ta.value.slice(0, lineStart) + prefix + ta.value.slice(lineStart);
  ta.focus();
  ta.setSelectionRange(start + prefix.length, start + prefix.length);
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}

function renderLinksBlock(outLinks, inLinks, missing, linkable = []) {
  let html = '';
  if (outLinks.length) {
    html += `<div><div class="field-label" style="margin-top:0;"><span>${esc(t('linksOut'))} (${outLinks.length})</span></div><div class="chip-row">${
        outLinks.map(q => `<button type="button" class="chip" data-go="${esc(q.id)}"><span class="dot ${STATUSES[q.status].dot}"></span>${esc(q.name)}</button>`).join('')
      }</div></div>`;
  }
  if (inLinks.length) {
    html += `<div><div class="field-label" style="margin-top:0;"><span>${esc(t('linksIn'))} (${inLinks.length})</span></div><div class="chip-row">${
        inLinks.map(q => `<button type="button" class="chip" data-go="${esc(q.id)}"><span class="dot ${STATUSES[q.status].dot}"></span>${esc(q.name)}</button>`).join('')
      }</div></div>`;
  }
  if (missing.length) {
    html += `<div><div class="field-label" style="margin-top:0;"><span>${esc(t('linksCreate'))}</span></div><div class="chip-row">${
        missing.map(name => `<button type="button" class="chip chip-ghost" data-spawn="${esc(name)}">+ [[${esc(name)}]]</button>`).join('')
      }</div></div>`;
  }
  if (linkable.length) {
    html += `<div><div class="field-label" style="margin-top:0;"><span>${esc(t('linksQuick'))}</span></div><div class="chip-row">${
        linkable.map(o => `<button type="button" class="chip chip-ghost" data-insert="${esc(o.name)}">+ ${esc(o.name)}</button>`).join('')
      }</div></div>`;
  }
  return html;
}

// Delegated clicks + bidirectional hover highlight between Editor links and the 3D constellation
editorPane.addEventListener('pointerover', e => {
  const go = e.target.closest('[data-go]');
  const nextId = go ? go.dataset.go : null;
  if (nextId !== hoveredId) {
    hoveredId = nextId;
    updateHoverReadout();
    wake(3, false);
  }
});
editorPane.addEventListener('pointerleave', () => {
  if (hoveredId) { hoveredId = null; updateHoverReadout(); wake(2, false); }
});
editorPane.addEventListener('click', e => {
  const go = e.target.closest('[data-go]');
  if (go) { selectNode(go.dataset.go, false); return; }
  const sp = e.target.closest('[data-spawn]');
  if (sp) {
    const created = createNode(sp.dataset.spawn, 'idea');
    if (created.name !== sp.dataset.spawn) renameWikilinks(sp.dataset.spawn, created.name);
    dirty = true;
    save(created, true);
    selectNode(created.id, false);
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
    renderEditorPane();
  }
});

// Shared Obsidian-style rename commitment logic (works in both Editor and Drawer!)
function bindRenameLogic(inputEl, node, onUpdated) {
  let committedName = node.name.trim();
  let renaming = false;
  const commitRename = async () => {
    if (renaming) return;
    renaming = true;
    try {
      let fresh = node.name.trim();
      if (fresh && cleanNoteName(fresh) !== fresh) {
        fresh = cleanNoteName(fresh);
        node.name = fresh;
        if (document.body.contains(inputEl)) inputEl.value = fresh;
        showToast(PREFS.lang === 'ru'
          ? 'Символы \\ / : * ? " < > | # ^ [ ] в названии заменены'
          : 'Characters \\ / : * ? " < > | # ^ [ ] were removed from the name');
      }
      if (!fresh) {
        node.name = committedName || t('untitled');
        if (document.body.contains(inputEl)) inputEl.value = node.name;
        dirty = true;
        return;
      }
      const clash = S.nodes.find(o => o !== node && o.name.trim().toLowerCase() === fresh.toLowerCase());
      if (clash) {
        node.name = committedName || t('untitled');
        if (document.body.contains(inputEl)) inputEl.value = node.name;
        dirty = true;
        save();
        renderExplorerList();
        showToast(PREFS.lang === 'ru'
          ? `Заметка «${clash.name}» уже есть — выбери другое имя`
          : `Note "${clash.name}" already exists — choose another name`);
        return;
      }
      if (committedName && fresh !== committedName) {
        const old = committedName;
        const oldPath = node.filePath;
        await renameNoteOnDisk(node, fresh);
        committedName = node.name.trim();
        if (document.body.contains(inputEl)) inputEl.value = committedName;
        const updated = renameWikilinks(old, committedName, oldPath, node.filePath);
        dirty = true;
        save(node, true);
        if (onUpdated) onUpdated();
        if (updated > 0) showToast(PREFS.lang === 'ru'
          ? `Обновлены ссылки в ${plUnit(updated, 'noteLoc')}`
          : `Updated links in ${plUnit(updated, 'noteLoc')}`);
      } else {
        committedName = fresh;
      }
      if (pendingRenameState && pendingRenameState.node === node) {
        pendingRenameState.committedName = committedName;
      }
    } finally {
      renaming = false;
    }
  };
  pendingRenameState = { node, committedName, commit: commitRename };
  inputEl.addEventListener('input', e => {
    node.name = e.target.value;
    dirty = true;
    save();
    renderExplorerList();
  });
  inputEl.addEventListener('change', commitRename);
  inputEl.addEventListener('blur', commitRename);
}
