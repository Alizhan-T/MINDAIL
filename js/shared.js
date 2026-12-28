// mind-os — js/shared.js: Theme tokens and sprites, UI state, link index, Markdown rendering helpers.
// Classic script loaded in order by index.html; top-level names are shared with the other app scripts.

// Tokens & Cached Sprites
let TOK = {};
let SPR = {};

function makeGlowSprite(px, rgb, coreRgb, hard, softAlpha = 0.22) {
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d');
  const h = px / 2;
  const gr = g.createRadialGradient(h, h, 0, h, h, h);
  gr.addColorStop(0, `rgba(${coreRgb},1)`);
  gr.addColorStop(hard, `rgba(${rgb},0.82)`);
  gr.addColorStop(Math.min(0.65, hard * 2.5), `rgba(${rgb},${softAlpha})`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr;
  g.fillRect(0, 0, px, px);
  return c;
}

function rebuildTokensAndSprites() {
  const dark = PREFS.theme === 'dark';
  const mono = PREFS.accent === 'mono';
  TOK = {
    dark, mono,
    bg: dark ? '#030304' : '#F2F1EE',
    bgCenter: dark ? '#0E0E13' : '#FDFDFC',
    rgb: dark ? '255,255,255' : '12,12,16',
    ink: dark ? '#F5F5F7' : '#0B0B0E',
    ink2: dark ? '#A2A2AE' : '#52525C',
    ink3: dark ? '#686875' : '#848490',
    workRgb: mono ? (dark ? '255,255,255' : '12,12,16') : (dark ? '255,98,36' : '217,72,15'),
    doneRgb: mono ? (dark ? '195,195,205' : '70,70,78') : (dark ? '46,196,146' : '14,138,98'),
    pauseRgb: dark ? '138,138,150' : '120,120,132',
    // "stalled" marker: active project untouched for a week (amber, distinct from the ember of Active)
    stallRgb: mono ? (dark ? '255,255,255' : '12,12,16') : (dark ? '242,184,75' : '168,108,8')
  };
  document.getElementById('metaTheme').setAttribute('content', TOK.bg);

  if (dark) {
    SPR = {
      sun:   makeGlowSprite(256, '255,255,255', '255,255,255', 0.08, 0.16),
      star:  makeGlowSprite(64,  '255,255,255', '255,255,255', 0.10, 0.20),
      work:  makeGlowSprite(64,  TOK.workRgb,   '255,255,255', 0.13, 0.28),
      done:  makeGlowSprite(64,  TOK.doneRgb,   '255,255,255', 0.12, 0.24),
      pause: makeGlowSprite(64,  TOK.pauseRgb,  '230,230,238', 0.10, 0.18)
    };
  } else {
    SPR = {
      sun:   makeGlowSprite(256, '14,14,18',    '10,10,14',    0.055, 0.045),
      star:  makeGlowSprite(64,  '14,14,18',    '10,10,14',    0.12, 0.12),
      work:  makeGlowSprite(64,  TOK.workRgb,   TOK.workRgb,   0.14, 0.18),
      done:  makeGlowSprite(64,  TOK.doneRgb,   TOK.doneRgb,   0.13, 0.16),
      pause: makeGlowSprite(64,  TOK.pauseRgb,  TOK.pauseRgb,  0.11, 0.11)
    };
  }
}

// UI State
let drawerOpen = false;
let drawerTab = 'node';
let listFilter = 'all';
let listQuery = '';
let focusMode = false;
let hoveredId = null;
let dirty = true;
let reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

// Parsing Helpers
const cur = () => S.nodes.find(n => n.id === S.sel) || null;
// ---- Link index ----
// Links, backlinks and name lookups come from one index, rebuilt only when a note's text,
// name or path changes (or notes are added/removed). Before, every backlinks() call re-parsed
// every note, which froze the "All" list for minutes on large vaults.
const parsedLinks = new Map(); // node id -> { notes, names }
function linkNamesOf(node) {
  const c = parsedLinks.get(node.id);
  if (c && c.notes === node.notes) return c.names;
  const names = rawLinkNames(node.notes);
  parsedLinks.set(node.id, { notes: node.notes, names });
  return names;
}

let linkIndexMemo = null;
function linkIndexIsCurrent(memo) {
  if (!memo || memo.nodes !== S.nodes || memo.snap.length !== S.nodes.length) return false;
  for (let i = 0; i < S.nodes.length; i++) {
    const n = S.nodes[i], m = memo.snap[i];
    if (m.node !== n || m.notes !== n.notes || m.name !== n.name || m.filePath !== n.filePath) return false;
  }
  return true;
}

function getLinkIndex() {
  if (linkIndexIsCurrent(linkIndexMemo)) return linkIndexMemo;
  const byNameKey = new Map(), byPathKey = new Map(), nameCount = new Map();
  for (const n of S.nodes) {
    const k = n.name.trim().toLowerCase();
    if (!byNameKey.has(k)) byNameKey.set(k, n); // first match wins, as before
    nameCount.set(k, (nameCount.get(k) || 0) + 1);
    if (n.filePath) {
      const pk = n.filePath.replace(/\.md$/i, '').toLowerCase();
      if (!byPathKey.has(pk)) byPathKey.set(pk, n);
    }
  }
  const resolve = name => {
    const clean = String(name || '').trim().toLowerCase();
    if (!clean) return null;
    if (clean.includes('/')) {
      const hit = byPathKey.get(clean.replace(/\.md$/i, ''));
      if (hit) return hit;
    }
    return byNameKey.get(clean) || null;
  };
  const out = new Map(), inn = new Map(), missing = new Map();
  for (const n of S.nodes) { out.set(n.id, []); inn.set(n.id, []); }
  for (const n of S.nodes) {
    const targets = out.get(n.id), miss = [], seen = new Set();
    for (const name of linkNamesOf(n)) {
      const tgt = resolve(name);
      if (!tgt) { miss.push(name); continue; }
      if (tgt.id === n.id || seen.has(tgt.id)) continue;
      seen.add(tgt.id);
      targets.push(tgt);
      inn.get(tgt.id)?.push(n); // sources stay in vault order
    }
    missing.set(n.id, miss);
  }
  for (const m of [out, inn, missing]) for (const arr of m.values()) Object.freeze(arr); // shared: read-only
  for (const id of parsedLinks.keys()) if (!out.has(id)) parsedLinks.delete(id);
  linkIndexMemo = {
    nodes: S.nodes,
    snap: S.nodes.map(n => ({ node: n, notes: n.notes, name: n.name, filePath: n.filePath })),
    resolve, out, inn, missing, nameCount
  };
  return linkIndexMemo;
}

const byName = name => getLinkIndex().resolve(name);
const folderOf = node => {
  if (!node?.filePath || !node.filePath.includes('/')) return '';
  return node.filePath.slice(0, node.filePath.lastIndexOf('/'));
};
const isDuplicateName = node => (getLinkIndex().nameCount.get(node.name.trim().toLowerCase()) || 0) > 1;
const noteLines = node => (node.notes || '')
  .split('\n')
  .map(l => l.replace(/^\s*(?:[-*•#]+|\d+[.)])\s*(?:\[[ xX]\]\s*)?/, '').trim())
  .filter(l => l && l !== '---' && !l.startsWith('```'));

function resolvedLinks(node) { return getLinkIndex().out.get(node.id) || []; }
function unresolvedLinkNames(node) { return getLinkIndex().missing.get(node.id) || []; }
function backlinks(node) { return getLinkIndex().inn.get(node.id) || []; }

function noteStats(node) {
  const text = String(node?.notes || '');
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const tasksTotal = (text.match(/^\s*[-*]\s+\[[ xX]\]\s+/gm) || []).length;
  const tasksDone = (text.match(/^\s*[-*]\s+\[[xX]\]\s+/gm) || []).length;
  return { words, tasksTotal, tasksDone };
}

// ==================== SAFE MARKDOWN RENDERER (Obsidian Reading View) ====================
function renderMarkdownHtml(text) {
  return U.renderMarkdownHtml(text, {
    emptyText: t('emptyPreview'),
    resolveTarget: byName,
    statusDot: st => (STATUSES[st] || STATUSES.idea).dot
  });
}
