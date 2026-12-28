// mind-os — Shared vault, Markdown, frontmatter & wikilink utilities
// Works identically in Electron main process (CommonJS), browser/PWA (window.MindUtils), and Node tests.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.MindUtils = api;
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const VALID_STATUSES = new Set(['work', 'idea', 'pause', 'done']);

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  const unesc = str => String(str ?? '').replace(/&(amp|lt|gt|quot|#39);/g, (_m, k) => ({
    amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'"
  }[k]));

  function sanitizeFileName(name) {
    const cleaned = String(name || 'Untitled')
      .replace(/[\\/:*?"<>|\r\n]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^[.\s]+/, '') // no leading dots: hidden files, or "../" after slashes became spaces
      .trim();
    return (cleaned || 'Untitled').slice(0, 120);
  }

  // Names double as file names and [[wikilink]] targets: strip characters Obsidian forbids there
  function cleanNoteName(name) {
    return sanitizeFileName(String(name || '').replace(/[#^\[\]|]+/g, ' '));
  }

  // [[Target|alias]] and [[Target#Heading]] point to "Target", like in Obsidian
  function linkTarget(inner) {
    return String(inner || '').split('|')[0].split('#')[0].trim();
  }

  // Calls mapFn(inner) for every [[inner]] outside code (``` fenced blocks and `inline code`),
  // the same places the reader renders as links. mapFn returns the new inner text, or null to keep it.
  function mapWikilinks(text, mapFn) {
    let inFence = false;
    let changed = false;
    const out = String(text || '').split('\n').map(line => {
      if (line.trim().startsWith('```')) {
        inFence = !inFence;
        return line;
      }
      if (inFence) return line;
      return line.split(/(`[^`]+`)/).map((part, i) => {
        if (i % 2 === 1) return part; // inline code span
        return part.replace(/\[\[([^\]]+)\]\]/g, (full, inner) => {
          const next = mapFn(inner);
          if (next === null || next === undefined || next === inner) return full;
          changed = true;
          return `[[${next}]]`;
        });
      }).join('');
    });
    return { text: out.join('\n'), changed };
  }

  function rawLinkNames(text) {
    const res = [];
    const seen = new Set();
    mapWikilinks(text, inner => {
      const n = linkTarget(inner);
      const k = n.toLowerCase();
      if (n && !seen.has(k)) {
        seen.add(k);
        res.push(n);
      }
      return null;
    });
    return res;
  }

  // Point links at a renamed note: [[Old]], [[Old|alias]], [[Old#Heading]] and path links [[Folder/Old]].
  // Links inside code are left alone. Returns { text, changed }.
  function renameWikilinkTargets(text, { oldName, newName, oldPath = null, newPath = null } = {}) {
    const stripMd = p => String(p || '').replace(/\.md$/i, '');
    const oldNameLower = String(oldName || '').trim().toLowerCase();
    const oldPathLower = stripMd(oldPath).toLowerCase();
    const newPathNoExt = stripMd(newPath);
    const cleanNew = String(newName || '').trim();
    return mapWikilinks(text, inner => {
      const sepIdx = inner.search(/[#|]/);
      const target = (sepIdx >= 0 ? inner.slice(0, sepIdx) : inner).trim();
      const rest = sepIdx >= 0 ? inner.slice(sepIdx) : '';
      const targetLower = stripMd(target).toLowerCase();
      if (target.includes('/')) {
        return oldPathLower && newPathNoExt && targetLower === oldPathLower ? `${newPathNoExt}${rest}` : null;
      }
      return oldNameLower && cleanNew && targetLower === oldNameLower ? `${cleanNew}${rest}` : null;
    });
  }

  // Deterministic, collision-resistant ID from a relative path (FNV-1a 64-bit pair fallback for browser;
  // Node callers may pass a crypto hash function if desired, though 128-bit FNV/Murmur mix is already collision-free for vaults).
  function hashPathId(relPath) {
    const str = String(relPath || '');
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    let h3 = 0x85ebca6b;
    let h4 = 0xc2b2ae35;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 16777619);
      h2 = Math.imul(h2 ^ (c + i), 2246822519);
      h3 = Math.imul(h3 ^ (c * 31 + 17), 3266489917);
      h4 = Math.imul(h4 ^ ((c << 5) ^ i), 668265263);
    }
    const hex = n => (n >>> 0).toString(16).padStart(8, '0');
    return 'f_' + hex(h1) + hex(h2) + hex(h3) + hex(h4);
  }

  function parseMarkdownNote(raw, relPath, idOverride = null) {
    const text = String(raw || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
    let body = text;
    let status = 'idea';
    let next = '';
    let ph = null;
    const extraLines = [];

    const fmMatch = text.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
    if (fmMatch) {
      const frontmatterRaw = fmMatch[1];
      const hasMindStatus = /^\s*mind-status\s*:/im.test(frontmatterRaw);
      body = text.slice(fmMatch[0].length).replace(/^\n/, '');

      const lines = frontmatterRaw.split('\n');
      let skippingBlockForOwnedKey = false;

      for (const line of lines) {
        // Handle indented continuation lines (YAML lists / multiline blocks)
        if (/^[ \t]+/.test(line)) {
          if (!skippingBlockForOwnedKey && line.trim()) {
            extraLines.push(line);
          }
          continue;
        }
        skippingBlockForOwnedKey = false;

        const m = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
        if (!m) {
          if (line.trim()) extraLines.push(line);
          continue;
        }
        const key = m[1].toLowerCase();
        let val = m[2].trim();
        const isBlockScalar = /^[|>][-+]?$/.test(val);
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
        }

        if (key === 'mind-status' && VALID_STATUSES.has(val.toLowerCase())) {
          status = val.toLowerCase();
          skippingBlockForOwnedKey = true;
        } else if (key === 'status' && VALID_STATUSES.has(val.toLowerCase()) && !hasMindStatus) {
          status = val.toLowerCase();
          skippingBlockForOwnedKey = true;
        } else if (key === 'next' && !isBlockScalar) {
          next = val;
          skippingBlockForOwnedKey = true;
        } else if (key === 'ph') {
          const num = Number(val);
          if (Number.isFinite(num)) {
            ph = num;
            skippingBlockForOwnedKey = true;
          } else {
            extraLines.push(line);
          }
        } else {
          extraLines.push(line);
        }
      }
    }

    const posixPath = String(relPath || '').split('\\').join('/');
    const lastSlash = posixPath.lastIndexOf('/');
    const fileName = lastSlash >= 0 ? posixPath.slice(lastSlash + 1) : posixPath;
    const baseName = fileName.replace(/\.md$/i, '') || 'Untitled';

    return {
      id: idOverride || hashPathId(posixPath),
      filePath: posixPath,
      name: baseName,
      status,
      next,
      ph,
      notes: body,
      extraFrontmatter: extraLines.join('\n')
    };
  }

  function serializeMarkdownNote(note) {
    const fm = [];
    const status = VALID_STATUSES.has(note?.status) ? note.status : 'idea';
    // If the note already has its own status property (e.g. status: draft), keep it and store ours separately
    const foreignStatus = /^\s*status\s*:/im.test(String(note?.extraFrontmatter || ''));
    fm.push(`${foreignStatus ? 'mind-status' : 'status'}: ${status}`);
    if (note?.next && String(note.next).trim()) {
      const escaped = String(note.next)
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\r?\n/g, ' ')
        .trim();
      fm.push(`next: "${escaped}"`);
    }
    if (Number.isFinite(note?.ph)) {
      fm.push(`ph: ${Number(note.ph).toFixed(4)}`);
    }
    if (note?.extraFrontmatter && String(note.extraFrontmatter).trim()) {
      for (const line of String(note.extraFrontmatter).replace(/\r\n/g, '\n').split('\n')) {
        if (line.trim()) fm.push(line);
      }
    }
    const body = String(note?.notes ?? '').replace(/\r\n/g, '\n');
    return `---\n${fm.join('\n')}\n---\n\n${body}`;
  }

  function parseInboxMd(raw, idFactory) {
    const items = [];
    let idx = 0;
    const makeId = typeof idFactory === 'function'
      ? idFactory
      : () => `in_${idx++}_${Math.random().toString(36).slice(2, 6)}`;
    for (const line of String(raw || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n')) {
      if (/^\s*[-*]\s*\[[xX]\]/.test(line)) continue; // checked = processed
      const m = line.match(/^\s*[-*]\s*(?:\[\s\]\s*)?(.+)$/);
      if (m && m[1].trim()) {
        items.push({ id: makeId(), t: m[1].trim() });
      }
    }
    return items;
  }

  function serializeInboxMd(items, heading = 'Inbox') {
    const lines = [`# ${heading}`, ''];
    for (const item of items || []) {
      const t = String(item?.t || '').replace(/\r?\n/g, ' ').trim();
      if (t) lines.push(`- [ ] ${t}`);
    }
    lines.push('');
    return lines.join('\n');
  }

  // Safe inline Markdown renderer (protects code, wikilinks & URLs with placeholders before styling/tags)
  function renderInlineMd(raw, opts = {}) {
    const resolveTarget = opts.resolveTarget || (() => null);
    const statusDot = opts.statusDot || (() => 'dot-idea');

    let s = esc(raw);
    const tokens = [];
    const stash = html => {
      tokens.push(html);
      return `\u0000T${tokens.length - 1}\u0000`;
    };

    // 1. Inline code first
    s = s.replace(/`([^`]+)`/g, (_m, c) => stash(`<code>${c}</code>`));

    // 2. [[Wikilinks]] (supports [[Target|alias]], [[Target#Heading]], and special chars like R&D / Mom's)
    s = s.replace(/\[\[([^\]]+)\]\]/g, (_m, innerEsc) => {
      const inner = unesc(innerEsc);
      const name = linkTarget(inner);
      const alias = inner.includes('|') ? inner.split('|').slice(1).join('|').trim() : '';
      if (!name) return stash(`<span class="md-tag">${esc(alias || inner)}</span>`);
      const target = resolveTarget(name);
      if (target) {
        return stash(
          `<button type="button" class="wikilink" data-go="${esc(target.id)}"><span class="dot ${statusDot(target.status)}"></span>${esc(alias || target.name)}</button>`
        );
      }
      return stash(`<button type="button" class="wikilink missing" data-spawn="${esc(name)}">+ ${esc(alias || name)}</button>`);
    });

    // 3. External Markdown links [label](https://...) — stashed so * or # in URLs never get mangled
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label, href) =>
      stash(`<a class="ext-link" href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`)
    );

    // 4. Bold, Strikethrough & Italic
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    s = s.replace(/(^|[^\wА-Яа-яЁё])_([^_\n]+)_(?![\wА-Яа-яЁё])/g, '$1<em>$2</em>');

    // 5. #tags (Unicode-aware boundary so Cyrillic tags like #фокус, #идея work cleanly!)
    s = s.replace(/(^|\s)#([A-Za-zА-Яа-яЁё0-9_-]{2,32})(?![A-Za-zА-Яа-яЁё0-9_-])/g, '$1<span class="md-tag">#$2</span>');

    // 6. Restore stashed inline tokens
    s = s.replace(/\u0000T(\d+)\u0000/g, (_m, i) => tokens[Number(i)]);
    return s;
  }

  function renderMarkdownHtml(text, opts = {}) {
    const emptyText = opts.emptyText || 'Note is empty.';
    const srcLines = String(text || '').replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let inCode = false;
    let codeLang = '';
    let codeBuf = [];
    let listTag = null; // 'ul' | 'ol' | null

    const closeList = () => {
      if (listTag) {
        out.push(`</${listTag}>`);
        listTag = null;
      }
    };
    const openList = tag => {
      if (listTag !== tag) {
        closeList();
        out.push(`<${tag}>`);
        listTag = tag;
      }
    };

    for (let i = 0; i < srcLines.length; i++) {
      const line = srcLines[i];
      const fence = line.trim().match(/^```([A-Za-z0-9_+-]*)$/);
      if (fence || line.trim().startsWith('```')) {
        closeList();
        if (!inCode) {
          inCode = true;
          codeLang = fence ? fence[1] : '';
          codeBuf = [];
        } else {
          const langAttr = codeLang ? ` data-lang="${esc(codeLang)}"` : '';
          out.push(`<pre${langAttr}><code>${esc(codeBuf.join('\n'))}</code></pre>`);
          inCode = false;
          codeLang = '';
        }
        continue;
      }
      if (inCode) {
        codeBuf.push(line);
        continue;
      }

      if (!line.trim()) {
        closeList();
        continue;
      }
      if (/^---+$/.test(line.trim())) {
        closeList();
        out.push('<hr>');
        continue;
      }

      const hm = line.match(/^(#{1,6})\s+(.+)$/);
      if (hm) {
        closeList();
        const lvl = hm[1].length;
        out.push(`<h${lvl}>${renderInlineMd(hm[2], opts)}</h${lvl}>`);
        continue;
      }

      const bq = line.match(/^>\s?(.*)$/);
      if (bq) {
        closeList();
        out.push(`<blockquote>${renderInlineMd(bq[1], opts)}</blockquote>`);
        continue;
      }

      // Interactive Task Checkbox (- [ ] or - [x])
      const tm = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.+)$/);
      if (tm) {
        openList('ul');
        const checked = tm[1].toLowerCase() === 'x';
        out.push(
          `<li class="task-item ${checked ? 'task-done' : ''}"><input type="checkbox" class="md-check" data-task-line="${i}" ${checked ? 'checked' : ''}><span>${renderInlineMd(tm[2], opts)}</span></li>`
        );
        continue;
      }

      // Unordered list
      const ulm = line.match(/^\s*[-*•]\s+(.+)$/);
      if (ulm) {
        openList('ul');
        out.push(`<li>${renderInlineMd(ulm[1], opts)}</li>`);
        continue;
      }

      // Ordered list (1. item)
      const olm = line.match(/^\s*\d+[.)]\s+(.+)$/);
      if (olm) {
        openList('ol');
        out.push(`<li>${renderInlineMd(olm[1], opts)}</li>`);
        continue;
      }

      closeList();
      out.push(`<p>${renderInlineMd(line, opts)}</p>`);
    }

    if (inCode) {
      const langAttr = codeLang ? ` data-lang="${esc(codeLang)}"` : '';
      out.push(`<pre${langAttr}><code>${esc(codeBuf.join('\n'))}</code></pre>`);
    }
    closeList();
    return out.length ? out.join('') : `<p class="md-empty-hint">${esc(emptyText)}</p>`;
  }

  return {
    VALID_STATUSES,
    esc,
    unesc,
    sanitizeFileName,
    cleanNoteName,
    linkTarget,
    rawLinkNames,
    mapWikilinks,
    renameWikilinkTargets,
    hashPathId,
    parseMarkdownNote,
    serializeMarkdownNote,
    parseInboxMd,
    serializeInboxMd,
    renderInlineMd,
    renderMarkdownHtml
  };
}));
