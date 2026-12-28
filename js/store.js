// mind-os — js/store.js: Preferences and cleaning of loaded notes.
// Classic script loaded in order by index.html; top-level names are shared with the other app scripts.

// Preferences (English by default, switchable to Russian)
let PREFS = (() => {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    return {
      lang: p.lang === 'ru' ? 'ru' : 'en',
      mode: ['graph', 'split', 'editor'].includes(p.mode) ? p.mode : (desktop ? 'split' : 'graph'),
      dim: p.dim === '2d' ? '2d' : '3d',
      theme: p.theme === 'light' ? 'light' : 'dark',
      accent: p.accent === 'mono' ? 'mono' : 'smart',
      web: typeof p.web === 'number' ? p.web : 68,
      glow: typeof p.glow === 'number' ? p.glow : 85,
      paused: Boolean(p.paused),
      preview: Boolean(p.preview),
      splitWidth: typeof p.splitWidth === 'number' && p.splitWidth >= 28 && p.splitWidth <= 72 ? p.splitWidth : 50,
      userName: typeof p.userName === 'string' ? p.userName.slice(0, 40) : '', // only for the greeting, kept on this device
      nameAsked: Boolean(p.nameAsked)
    };
  } catch {
    return { lang: 'en', mode: desktop ? 'split' : 'graph', dim: '3d', theme: 'dark', accent: 'smart', web: 68, glow: 85, paused: false, preview: false, splitWidth: 50, userName: '', nameAsked: false };
  }
})();

function savePrefs() {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(PREFS)); } catch {}
}

// Data hygiene
const SAFE_ID = /^[A-Za-z0-9_-]{1,40}$/;
function cleanNodes(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).filter(n => n && typeof n === 'object').map(n => {
    const id = typeof n.id === 'string' && SAFE_ID.test(n.id) && !seen.has(n.id) ? n.id : uid();
    seen.add(id);
    return {
      id,
      filePath: typeof n.filePath === 'string' ? n.filePath : null,
      extraFrontmatter: typeof n.extraFrontmatter === 'string' ? n.extraFrontmatter : '',
      name: String(n.name ?? '').trim() || t('untitled'),
      status: Object.prototype.hasOwnProperty.call(STATUSES, n.status) ? n.status : 'idea',
      ph: Number.isFinite(n.ph) ? n.ph : Math.random() * Math.PI * 2,
      next: String(n.next ?? ''),
      notes: String(n.notes ?? ''),
      mtime: Number.isFinite(n.mtime) ? n.mtime : null // last edit, for fading old notes on the map
    };
  });
}

function cleanInbox(list) {
  return (Array.isArray(list) ? list : []).filter(i => i && String(i.t ?? '').trim()).map(i => ({
    id: typeof i.id === 'string' && SAFE_ID.test(i.id) ? i.id : uid(),
    t: String(i.t).trim()
  }));
}

function vaultFrom(data) {
  if (!data || typeof data !== 'object') return null;
  const nodes = Array.isArray(data.nodes) ? data.nodes : (Array.isArray(data.projects) ? data.projects : null);
  if (!nodes) return null;
  return { demo: false, sel: null, nodes: cleanNodes(nodes), inbox: cleanInbox(data.inbox) };
}
