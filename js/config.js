// mind-os — js/config.js: Storage keys, desktop bridge and note statuses.
// Classic script loaded in order by index.html; top-level names are shared with the other app scripts.

const desktop = window.mindDesktop || null;
if (desktop && desktop.platform === 'darwin') {
  document.body.classList.add('is-mac-desktop');
}

const STORE_KEY = 'mind-os.v2';
const LEGACY_KEY = 'mind-os.v1';
const PREFS_KEY = 'mind-os.prefs';

const STATUSES = {
  work:  { en: 'Active', ru: 'В работе', dot: 'dot-work',  spd: 0.000095, br: 1.00 },
  idea:  { en: 'Idea',   ru: 'Идея',     dot: 'dot-idea',  spd: 0.000055, br: 0.78 },
  pause: { en: 'Paused', ru: 'Пауза',    dot: 'dot-pause', spd: 0.000020, br: 0.50 },
  done:  { en: 'Done',   ru: 'Готово',   dot: 'dot-done',  spd: 0.000014, br: 0.62 }
};
