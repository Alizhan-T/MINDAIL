// mind-os — js/welcome.js: greeting card in the top-left corner on every launch: hello + name, and what to do today.
// Classic script loaded in order by index.html; top-level names are shared with the other app scripts.

const WELCOME_MS = 12000;       // how long the card stays on its own
const WELCOME_RESUME_MS = 5000; // after the pointer leaves it
let welcomeEl = null;
let welcomeTimer = null;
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
    return new Date().toLocaleDateString(PREFS.lang === 'ru' ? 'ru-RU' : 'en-US', { weekday: 'long', day: 'numeric', month: 'long' });
  } catch {
    return new Date().toDateString();
  }
}

// What to do today, from the notes themselves: next steps, stalled projects, missing steps, inbox
function welcomeItems() {
  const now = Date.now();
  const ageDays = n => (Number.isFinite(n.mtime) ? Math.floor((now - n.mtime) / DAY_MS) : null);
  const active = S.nodes.filter(n => n.status === 'work');
  const stalled = active.filter(n => (ageDays(n) ?? 0) >= STALLED_DAYS).sort((a, b) => a.mtime - b.mtime);
  const fresh = active.filter(n => !stalled.includes(n));
  const withStep = fresh.filter(n => n.next.trim()).sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
  const noStep = fresh.filter(n => !n.next.trim());
  const items = [];
  for (const n of withStep.slice(0, 3)) items.push({ kind: 'step', node: n, dot: 'dot-work', label: n.name, text: n.next.trim() });
  for (const n of stalled.slice(0, 2)) items.push({ kind: 'stalled', node: n, dot: 'dot-stall', label: n.name, text: t('graphStalled').replace('{n}', ageDays(n)) });
  for (const n of noStep.slice(0, 2)) items.push({ kind: 'nostep', node: n, dot: 'dot-hollow', label: n.name, text: t('graphNoStep') });
  if (S.inbox.length) items.push({ kind: 'inbox', dot: 'dot-idea', label: t('inbox'), text: t('welcomeInbox').replace('{n}', S.inbox.length) });
  return { items, activeCount: active.length };
}

function welcomeHtml() {
  const { items, activeCount } = welcomeItems();
  const askName = !String(PREFS.userName || '').trim() && !PREFS.nameAsked;
  let body;
  if (!S.nodes.length) body = `<p class="welcome-note">${esc(t('welcomeEmptyVault'))}</p>`;
  else if (!items.length) body = `<p class="welcome-note">${esc(activeCount ? t('welcomeAllClear') : t('welcomeNoActive'))}</p>`;
  else {
    body = `<ul class="welcome-list">${items.map(it => `
      <li><button type="button" class="welcome-row" data-w-kind="${it.kind}"${it.node ? ` data-w-id="${esc(it.node.id)}"` : ''}>
        <span class="dot ${it.dot}"></span>
        <span class="w-main"><span class="w-label">${esc(it.label)}</span><span class="w-text">${esc(it.text)}</span></span>
      </button></li>`).join('')}</ul>`;
  }
  return `
    <div class="welcome-head">
      <div>
        <div class="welcome-title" id="welcomeTitle">${esc(welcomeGreeting())}</div>
        <div class="welcome-date">${esc(welcomeDate())}</div>
      </div>
      <button type="button" class="icon-btn welcome-close" data-w-close title="${esc(t('welcomeClose'))}" aria-label="${esc(t('welcomeClose'))}">
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 4l8 8M12 4l-8 8"/></svg>
      </button>
    </div>
    ${askName ? `
      <form class="welcome-name" id="welcomeNameForm">
        <input class="search-input" id="welcomeNameInput" maxlength="40" autocomplete="given-name" placeholder="${esc(t('welcomeNamePh'))}" aria-label="${esc(t('yourName'))}">
        <button type="submit" class="btn">${esc(t('welcomeNameSave'))}</button>
      </form>
      <button type="button" class="welcome-skip" data-w-skip>${esc(t('welcomeNameSkip'))}</button>` : ''}
    ${body}
    ${activeCount ? `<div class="welcome-foot"><button type="button" data-w-all>${esc(t('welcomeAllSteps'))} · T</button></div>` : ''}
    <div class="welcome-timer"><span id="welcomeTimerBar"></span></div>`;
}

function placeWelcome() {
  if (!welcomeEl) return;
  // Stay clear of the demo banner and, in Editor view, of the file list
  let top = 56, left = 12;
  const demoBar = document.getElementById('demoBar');
  if (demoBar && demoBar.offsetParent !== null) {
    const r = demoBar.getBoundingClientRect();
    if (r.left < 340) top = Math.max(top, r.bottom + 10);
  }
  const explorer = document.querySelector('.explorer');
  if (explorer && explorer.offsetParent !== null && window.innerWidth > 760) left = explorer.getBoundingClientRect().right + 12;
  welcomeEl.style.top = `${top}px`;
  welcomeEl.style.left = `${left}px`;
}

function runWelcomeTimer(ms) {
  clearTimeout(welcomeTimer);
  welcomeLeftMs = ms;
  welcomeStartedAt = performance.now();
  const bar = document.getElementById('welcomeTimerBar');
  if (bar) {
    const frac = Math.max(0, Math.min(1, ms / WELCOME_MS));
    bar.style.transition = 'none';
    bar.style.transform = `scaleX(${frac})`;
    void bar.offsetWidth;
    bar.style.transition = `transform ${ms}ms linear`;
    bar.style.transform = 'scaleX(0)';
  }
  welcomeTimer = setTimeout(hideWelcome, ms);
}

function pauseWelcomeTimer() {
  clearTimeout(welcomeTimer);
  welcomeTimer = null;
  welcomeLeftMs = Math.max(0, welcomeLeftMs - (performance.now() - welcomeStartedAt));
  const bar = document.getElementById('welcomeTimerBar');
  if (bar) {
    const frac = Math.max(0, Math.min(1, welcomeLeftMs / WELCOME_MS));
    bar.style.transition = 'none';
    bar.style.transform = `scaleX(${frac})`;
  }
}

function showWelcome() {
  if (!welcomeEl) {
    welcomeEl = document.createElement('aside');
    welcomeEl.className = 'welcome';
    welcomeEl.setAttribute('aria-label', t('welcomeAria'));
    document.body.appendChild(welcomeEl);
    welcomeEl.addEventListener('click', onWelcomeClick);
    welcomeEl.addEventListener('submit', onWelcomeSubmit);
    welcomeEl.addEventListener('pointerenter', pauseWelcomeTimer);
    welcomeEl.addEventListener('pointerleave', () => {
      if (welcomeEl.classList.contains('show') && !welcomeEl.contains(document.activeElement)) runWelcomeTimer(Math.max(welcomeLeftMs, WELCOME_RESUME_MS));
    });
    welcomeEl.addEventListener('focusin', pauseWelcomeTimer);
    welcomeEl.addEventListener('focusout', () => {
      setTimeout(() => {
        if (welcomeEl.classList.contains('show') && !welcomeEl.contains(document.activeElement) && !welcomeEl.matches(':hover')) {
          runWelcomeTimer(Math.max(welcomeLeftMs, WELCOME_RESUME_MS));
        }
      }, 0);
    });
  }
  welcomeEl.innerHTML = welcomeHtml();
  placeWelcome();
  requestAnimationFrame(() => welcomeEl.classList.add('show'));
  runWelcomeTimer(WELCOME_MS);
}

function hideWelcome() {
  clearTimeout(welcomeTimer);
  welcomeTimer = null;
  if (welcomeEl) welcomeEl.classList.remove('show');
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
  welcomeEl.innerHTML = welcomeHtml();
  runWelcomeTimer(WELCOME_RESUME_MS + 2000);
}

function onWelcomeClick(e) {
  if (e.target.closest('[data-w-close]')) { hideWelcome(); return; }
  if (e.target.closest('[data-w-skip]')) {
    PREFS.nameAsked = true;
    savePrefs();
    welcomeEl.innerHTML = welcomeHtml();
    runWelcomeTimer(Math.max(welcomeLeftMs, WELCOME_RESUME_MS));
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
    // Straight to writing the missing step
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
