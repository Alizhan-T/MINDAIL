// mind-os — js/welcome.js: frameless silk-cursor greeting in the top-left corner on every launch.
// Classic script loaded in order by index.html; top-level names are shared with the other app scripts.

const WELCOME_MS = 9000;        // how long the greeting stays after typing finishes
const WELCOME_RESUME_MS = 4500; // after the pointer leaves it
let welcomeEl = null;
let welcomeTimer = null;
let welcomeTypeTimer = null;
let welcomeLeftMs = WELCOME_MS;
let welcomeStartedAt = 0;

function welcomeGreeting() {
  const h = new Date().getHours();
  const key = h >= 5 && h < 12 ? 'greetMorning' : h >= 12 && h < 18 ? 'greetAfternoon' : h >= 18 && h < 23 ? 'greetEvening' : 'greetNight';
  const name = String(PREFS.userName || '').trim();
  return name ? `${t(key)}, ${name}` : t(key);
}

function welcomeDate() {
  try {
    const d = new Date();
    const loc = PREFS.lang === 'ru' ? 'ru-RU' : 'en-US';
    const dm = d.toLocaleDateString(loc, { day: 'numeric', month: 'short' }).replace(/\.$/, '');
    const wd = d.toLocaleDateString(loc, { weekday: 'long' });
    return `${dm} · ${wd}`;
  } catch {
    return new Date().toDateString();
  }
}

// Single highest-signal item for today — keeps the greeting light and quiet
function welcomePrimaryItem() {
  const now = Date.now();
  const ageDays = n => (Number.isFinite(n.mtime) ? Math.floor((now - n.mtime) / DAY_MS) : null);
  const active = S.nodes.filter(n => n.status === 'work');
  const stalled = active.filter(n => (ageDays(n) ?? 0) >= STALLED_DAYS).sort((a, b) => a.mtime - b.mtime);
  const fresh = active.filter(n => !stalled.includes(n));
  const withStep = fresh.filter(n => n.next.trim()).sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
  const noStep = fresh.filter(n => !n.next.trim());

  if (withStep.length) {
    const n = withStep[0];
    return { kind: 'step', node: n, dot: 'dot-work', label: n.name, text: n.next.trim() };
  }
  if (stalled.length) {
    const n = stalled[0];
    return { kind: 'stalled', node: n, dot: 'dot-stall', label: n.name, text: t('graphStalled').replace('{n}', ageDays(n)) };
  }
  if (noStep.length) {
    const n = noStep[0];
    return { kind: 'nostep', node: n, dot: 'dot-hollow', label: n.name, text: t('graphNoStep') };
  }
  if (S.inbox.length) {
    return { kind: 'inbox', dot: 'dot-idea', label: t('inbox'), text: t('welcomeInbox').replace('{n}', S.inbox.length) };
  }
  return null;
}

// First launch opens the demo: say what the map is before asking for a name
function demoIntroHtml() {
  const row = (dot, key) => `<li><span class="dot ${dot}"></span>${esc(t(key))}</li>`;
  return `
    <div class="welcome-top">
      <span class="welcome-date">MINDAIL</span>
      <button type="button" class="icon-btn welcome-close" data-w-close title="${esc(t('welcomeClose'))}" aria-label="${esc(t('welcomeClose'))}">
        <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 4l8 8M12 4l-8 8"/></svg>
      </button>
    </div>
    <div class="welcome-title-row">
      <div class="welcome-title"><span id="welcomeTitle"></span><span class="welcome-caret" id="welcomeCaret"></span></div>
    </div>
    <div class="welcome-sub">
      <p class="welcome-note">${esc(t('demoIntroText'))}</p>
      <ul class="welcome-legend">${row('dot-work', 'demoLegWork')}${row('dot-stall', 'demoLegStall')}${row('dot-hollow', 'demoLegHollow')}</ul>
      <p class="welcome-note">${esc(t('demoIntroHint'))}</p>
    </div>`;
}

function welcomeHtml() {
  if (S.demo) return demoIntroHtml();
  const item = welcomePrimaryItem();
  const askName = !String(PREFS.userName || '').trim() && !PREFS.nameAsked;
  let sub = '';

  if (askName) {
    sub = `
      <form class="welcome-name" id="welcomeNameForm">
        <input class="welcome-name-input" id="welcomeNameInput" maxlength="40" autocomplete="given-name" placeholder="${esc(t('welcomeNamePh'))}" aria-label="${esc(t('yourName'))}">
        <button type="submit" class="welcome-name-btn">${esc(t('welcomeNameSave'))}</button>
        <button type="button" class="welcome-skip" data-w-skip>${esc(t('welcomeNameSkip'))}</button>
      </form>`;
  } else if (item) {
    sub = `
      <button type="button" class="welcome-row" data-w-kind="${item.kind}"${item.node ? ` data-w-id="${esc(item.node.id)}"` : ''}>
        <span class="dot ${item.dot}"></span>
        <span class="w-inline">
          <span class="w-label">${esc(item.label)}</span>
          <span class="w-sep">·</span>
          <span class="w-text">${esc(item.text)}</span>
        </span>
        <span class="w-arrow">→</span>
      </button>`;
  } else if (!S.nodes.length) {
    sub = `<p class="welcome-note">${esc(t('welcomeEmptyVault'))}</p>`;
  }

  return `
    <div class="welcome-top">
      <span class="welcome-date">${esc(welcomeDate())}</span>
      <button type="button" class="icon-btn welcome-close" data-w-close title="${esc(t('welcomeClose'))}" aria-label="${esc(t('welcomeClose'))}">
        <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 4l8 8M12 4l-8 8"/></svg>
      </button>
    </div>
    <div class="welcome-title-row">
      <div class="welcome-title"><span id="welcomeTitle"></span><span class="welcome-caret" id="welcomeCaret"></span></div>
    </div>
    ${sub ? `<div class="welcome-sub">${sub}</div>` : ''}`;
}

function placeWelcome() {
  if (!welcomeEl) return;
  let top = 62, left = 20;
  const demoBar = document.getElementById('demoBar');
  if (demoBar && demoBar.offsetParent !== null) {
    const r = demoBar.getBoundingClientRect();
    if (r.left < 380) top = Math.max(top, r.bottom + 14);
  }
  const explorer = document.querySelector('.explorer');
  if (explorer && explorer.offsetParent !== null && window.innerWidth > 760) {
    left = explorer.getBoundingClientRect().right + 20;
  }
  welcomeEl.style.top = `${top}px`;
  welcomeEl.style.left = `${left}px`;
}

function runWelcomeTimer(ms) {
  clearTimeout(welcomeTimer);
  if (S.demo) return; // the legend stays until a note is opened or it is closed
  welcomeLeftMs = ms;
  welcomeStartedAt = performance.now();
  welcomeTimer = setTimeout(hideWelcome, ms);
}

function pauseWelcomeTimer() {
  if (!welcomeTimer) return;
  clearTimeout(welcomeTimer);
  welcomeTimer = null;
  welcomeLeftMs = Math.max(0, welcomeLeftMs - (performance.now() - welcomeStartedAt));
}

function startWelcomeTyping() {
  clearTimeout(welcomeTypeTimer);
  const full = S.demo ? t('demoIntroTitle') : welcomeGreeting();
  const titleEl = document.getElementById('welcomeTitle');
  const caretEl = document.getElementById('welcomeCaret');
  if (!titleEl || !caretEl || !welcomeEl) return;

  if (reduceMotion) {
    titleEl.textContent = full;
    welcomeEl.classList.add('typed');
    runWelcomeTimer(WELCOME_MS);
    return;
  }

  titleEl.textContent = '';
  caretEl.className = 'welcome-caret blink';
  welcomeTypeTimer = setTimeout(() => {
    if (!welcomeVisible()) return;
    caretEl.className = 'welcome-caret solid';
    let idx = 0;
    const step = () => {
      if (!welcomeVisible()) return;
      const ch = full[idx];
      const span = document.createElement('span');
      span.className = 'w-ch';
      span.textContent = ch;
      titleEl.appendChild(span);
      idx++;
      if (idx < full.length) {
        const delay = ch === ',' ? 88 : ch === ' ' ? 22 : (21 + (idx % 3) * 3);
        welcomeTypeTimer = setTimeout(step, delay);
      } else {
        caretEl.className = 'welcome-caret fade';
        welcomeEl.classList.add('typed');
        if (!welcomeEl.contains(document.activeElement) && !welcomeEl.matches(':hover')) {
          runWelcomeTimer(WELCOME_MS);
        }
      }
    };
    step();
  }, 110);
}

function showWelcome() {
  clearTimeout(welcomeTimer);
  clearTimeout(welcomeTypeTimer);
  welcomeTimer = null;
  welcomeTypeTimer = null;
  if (!welcomeEl) {
    welcomeEl = document.createElement('aside');
    welcomeEl.className = 'welcome';
    welcomeEl.setAttribute('aria-label', t('welcomeAria'));
    document.body.appendChild(welcomeEl);
    welcomeEl.addEventListener('click', onWelcomeClick);
    welcomeEl.addEventListener('submit', onWelcomeSubmit);
    welcomeEl.addEventListener('pointerenter', pauseWelcomeTimer);
    welcomeEl.addEventListener('pointerleave', () => {
      if (welcomeEl.classList.contains('show') && welcomeEl.classList.contains('typed') && !welcomeEl.contains(document.activeElement)) {
        runWelcomeTimer(Math.max(welcomeLeftMs, WELCOME_RESUME_MS));
      }
    });
    welcomeEl.addEventListener('focusin', pauseWelcomeTimer);
    welcomeEl.addEventListener('focusout', () => {
      setTimeout(() => {
        if (welcomeEl.classList.contains('show') && welcomeEl.classList.contains('typed') && !welcomeEl.contains(document.activeElement) && !welcomeEl.matches(':hover')) {
          runWelcomeTimer(Math.max(welcomeLeftMs, WELCOME_RESUME_MS));
        }
      }, 0);
    });
  }
  welcomeEl.classList.remove('show', 'typed');
  welcomeEl.innerHTML = welcomeHtml();
  placeWelcome();
  requestAnimationFrame(() => {
    if (!welcomeEl) return;
    welcomeEl.classList.add('show');
    startWelcomeTyping();
  });
}

function hideWelcome() {
  clearTimeout(welcomeTimer);
  clearTimeout(welcomeTypeTimer);
  welcomeTimer = null;
  welcomeTypeTimer = null;
  if (welcomeEl) welcomeEl.classList.remove('show', 'typed');
}

const welcomeVisible = () => !!welcomeEl && welcomeEl.classList.contains('show');
function toggleWelcome() { welcomeVisible() ? hideWelcome() : showWelcome(); }

function saveUserName(name) {
  PREFS.userName = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  PREFS.nameAsked = true;
  savePrefs();
  const field = document.getElementById('nameInput');
  if (field && document.activeElement !== field) field.value = PREFS.userName;
}

function onWelcomeSubmit(e) {
  if (e.target.id !== 'welcomeNameForm') return;
  e.preventDefault();
  const v = document.getElementById('welcomeNameInput')?.value || '';
  if (!v.trim()) return;
  saveUserName(v);
  showWelcome();
}

function onWelcomeClick(e) {
  if (e.target.closest('[data-w-close]')) { hideWelcome(); return; }
  if (e.target.closest('[data-w-skip]')) {
    PREFS.nameAsked = true;
    savePrefs();
    showWelcome();
    return;
  }
  if (e.target.closest('[data-w-all]')) { hideWelcome(); openDrawer('next'); return; }
  const row = e.target.closest('.welcome-row');
  if (!row) return;
  hideWelcome();
  const kind = row.dataset.wKind;
  if (kind === 'inbox') { openDrawer('inbox'); return; }
  const id = row.dataset.wId;
  if (!S.nodes.some(n => n.id === id)) return;
  if (kind === 'nostep') {
    openDrawer('next');
    setTimeout(() => document.getElementById(`nx_${id}`)?.focus(), 30);
    return;
  }
  selectNode(id, PREFS.mode === 'graph');
}

window.addEventListener('resize', () => { if (welcomeVisible()) placeWelcome(); });

// Name field in the View popover
const nameField = document.getElementById('nameInput');
if (nameField) {
  nameField.value = PREFS.userName || '';
  nameField.addEventListener('input', () => {
    saveUserName(nameField.value);
    const title = document.getElementById('welcomeTitle');
    if (title) title.textContent = welcomeGreeting();
  });
}
