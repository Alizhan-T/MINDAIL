// mind-os — js/graph-build.js: Builds the map: orbits by status, freshness, link channels.
// Classic script loaded in order by index.html; top-level names are shared with the other app scripts.

// ==================== GRAPH ENGINE (3D + 2D + DIRECTIONAL SIGNAL FLOW) ====================
let G = { hubs: [], stars: [], comets: [], localEdges: [], linkEdges: [], flowEdges: [], Rmax: 300 };
let knownLinkKeys = null;
let deliveryBursts = [];

function triggerLinkDelivery(fromId, toId) {
  if (reduceMotion || !fromId || !toId || fromId === toId) return;
  deliveryBursts.push({ fromId, toId, startTs: performance.now(), dur: 960 });
  if (deliveryBursts.length > 16) deliveryBursts.shift();
  wake(6, true);
}

function updateHoverReadout() {
  const box = document.getElementById('hoverReadout');
  if (!box) return;
  const nd = hoveredId ? S.nodes.find(n => n.id === hoveredId) : null;
  if (!nd || PREFS.mode === 'editor') {
    box.classList.remove('visible');
    return;
  }
  document.getElementById('hrDot').className = `dot ${STATUSES[nd.status].dot}`;
  document.getElementById('hrName').textContent = nd.name;
  const hub = G?.hubs?.find(h => h.node === nd);
  const stalledNote = hub?.stalled ? ` · ${t('graphStalled').replace('{n}', Math.floor(hub.days))}` : '';
  document.getElementById('hrNext').textContent = (nd.next ? `· ${nd.next}` : `· ${statusLabel(nd.status)}`) + stalledNote;
  box.classList.add('visible');
}

const DAY_MS = 86400000;
const STALLED_DAYS = 7; // an active project untouched this long gets the amber "stalled" ring
const ORBIT_BELTS = { work: [92, 168], idea: [200, 268], pause: [290, 332], done: [354, 388] };
const BELT_LABEL_KEYS = { work: 'beltWork', idea: 'beltIdea', pause: 'beltPause', done: 'beltDone' };

// An edit shows on the map at once: the star is fresh again, and a written next step fills it
function refreshHub(node) {
  const hub = G.hubs.find(h => h.node.id === node.id);
  if (!hub) return;
  hub.days = 0;
  hub.fresh = node.status === 'done' ? 0.55 : 1;
  hub.stalled = false;
  hub.noStep = node.status === 'work' && !String(node.next || '').trim();
}

function buildGraph() {
  dirty = false;
  const hubs = [], stars = [], localEdges = [], linkEdges = [], flowEdges = [];
  const now = Date.now();
  const statusCount = {};
  for (const nd of S.nodes) statusCount[nd.status] = (statusCount[nd.status] || 0) + 1;
  const statusRank = {};

  S.nodes.forEach((node, i) => {
    const r = rng(node.id);
    const st = STATUSES[node.status] || STATUSES.idea;
    // The orbit says the status: Active inside, then Ideas, Paused, and Done at the edge
    const [lo, hi] = ORBIT_BELTS[node.status] || ORBIT_BELTS.idea;
    const rank = statusRank[node.status] = (statusRank[node.status] ?? -1) + 1;
    const R = lo + (hi - lo) * ((rank + 0.5) / Math.max(1, statusCount[node.status] || 1));
    const tilt = ((i % 2 === 0 ? 1 : -1) * (0.22 + r() * 0.62));
    const M3 = mul3(Ry(i * 2.39996 + r() * 0.35), Rx(tilt));
    // Brightness says how recently the note was edited
    const days = Number.isFinite(node.mtime) ? Math.max(0, (now - node.mtime) / DAY_MS) : null;
    let fresh = days === null ? 1 : 1 - 0.55 * clamp01((days - 1) / 29);
    if (node.status === 'done') fresh *= 0.55;
    hubs.push({
      node, R, M3,
      ph: typeof node.ph === 'number' ? node.ph : r() * Math.PI * 2,
      sp: st.spd, br: st.br,
      days, fresh,
      stalled: node.status === 'work' && days !== null && days >= STALLED_DAYS,
      noStep: node.status === 'work' && !String(node.next || '').trim(),
      w: [0, 0, 0], s: [0, 0, 1], lineCount: 0, linkCount: 0
    });
  });

  const byId = new Map(hubs.map(H => [H.node.id, H]));
  const nameIdx = new Map();
  const pathIdx = new Map();
  for (const nd of S.nodes) {
    const k = nd.name.trim().toLowerCase();
    if (!nameIdx.has(k)) nameIdx.set(k, nd);
    if (nd.filePath) pathIdx.set(nd.filePath.replace(/\.md$/i, '').toLowerCase(), nd);
  }
  const lookupName = name => {
    const clean = String(name || '').trim().toLowerCase();
    if (clean.includes('/')) {
      const hit = pathIdx.get(clean.replace(/\.md$/i, ''));
      if (hit) return hit;
    }
    return nameIdx.get(clean) || null;
  };
  const outIds = new Map(), inCount = new Map();
  for (const nd of S.nodes) {
    const ids = new Set(rawLinkNames(nd.notes).map(lookupName).filter(t => t && t.id !== nd.id).map(t => t.id));
    outIds.set(nd.id, ids);
    for (const id of ids) inCount.set(id, (inCount.get(id) || 0) + 1);
  }

  hubs.forEach(H => {
    const allLines = noteLines(H.node);
    const ls = allLines.slice(0, 36);
    H.lineCount = allLines.length;
    for (const lineText of allLines.slice(36)) {
      for (const targetName of rawLinkNames(lineText)) {
        const t = lookupName(targetName);
        const th = t && t.id !== H.node.id ? byId.get(t.id) : null;
        if (th) linkEdges.push({ from: H, fromHub: H, toHub: th });
      }
    }

    const r = rng(H.node.id + ':stars');
    const spread = 24 + Math.sqrt(Math.max(ls.length, 2)) * 12;
    const clusterStars = [];
    const count = Math.max(2, ls.length);
    for (let j = 0; j < count; j++) {
      const lineText = ls[j] || '';
      const u = r() * 2 - 1;
      const th = j * 2.39996 + r() * 1.4;
      const q = Math.sqrt(Math.max(0, 1 - u * u));
      const d = spread * (0.42 + 0.58 * Math.cbrt(r()));
      const star = {
        H, real: j < ls.length,
        off3: [q * Math.cos(th) * d, u * d * 0.78, q * Math.sin(th) * d],
        off2: [Math.cos(th) * d, Math.sin(th) * d, 0],
        w: [0, 0, 0], s: [0, 0, 1]
      };
      stars.push(star);
      clusterStars.push(star);
      localEdges.push([star, H, 1]);
      if (j > 0 && r() < 0.72) localEdges.push([star, clusterStars[j - 1], 0.65]);
      if (j > 2 && r() < 0.35) localEdges.push([star, clusterStars[j - 2], 0.45]);
      if (lineText) {
        for (const targetName of rawLinkNames(lineText)) {
          const tn = lookupName(targetName);
          const thub = tn && tn.id !== H.node.id ? byId.get(tn.id) : null;
          if (thub) linkEdges.push({ from: star, fromHub: H, toHub: thub });
        }
      }
    }
    if (clusterStars.length >= 3) localEdges.push([clusterStars[0], clusterStars[clusterStars.length - 1], 0.55]);
    H.linkCount = outIds.get(H.node.id).size + (inCount.get(H.node.id) || 0);
  });

  // Build directed hub-to-hub signal channels (supports one-way -> and bidirectional <-> flow!)
  const nextLinkKeys = new Set();
  for (const [fromId, targets] of outIds.entries()) {
    const fromHub = byId.get(fromId);
    if (!fromHub) continue;
    for (const toId of targets) {
      const toHub = byId.get(toId);
      if (!toHub) continue;
      const key = `${fromId}->${toId}`;
      nextLinkKeys.add(key);
      const bi = Boolean(outIds.get(toId)?.has(fromId));
      const r = rng('flow:' + key);
      flowEdges.push({
        key,
        fromHub,
        toHub,
        bi,
        phase: r(),
        speed: 0.00034 + r() * 0.00010
      });
      if (knownLinkKeys !== null && !knownLinkKeys.has(key)) {
        triggerLinkDelivery(fromId, toId);
      }
    }
  }
  knownLinkKeys = nextLinkKeys;

  const Rmax = hubs.length ? Math.max(...hubs.map(H => H.R)) + 52 : 310;
  const comets = S.inbox.slice(0, 14).map((item, idx) => {
    const r = rng(item.id);
    const R = Rmax + 26 + (idx % 3) * 18;
    const M3 = mul3(Ry(r() * Math.PI * 2), Rx((r() - 0.5) * 0.75));
    return {
      item, R, M3,
      ph: idx * (Math.PI * 2 / Math.max(S.inbox.length, 4)) + r() * 0.6,
      sp: 0.000075 + (idx % 3) * 0.000018,
      w: [0, 0, 0], s: [0, 0, 1]
    };
  });

  G = { hubs, stars, comets, localEdges, linkEdges, flowEdges, Rmax };
  syncOverlaysAndTelemetry();
}

function syncVaultUI() {
  const dot = document.getElementById('vaultDot');
  const lbl = document.getElementById('vaultLabel');
  const expTitle = document.getElementById('expVaultTitle');
  const reloadPop = document.getElementById('popReloadFolder');
  const revealPop = document.getElementById('popRevealFolder');
  const closePop = document.getElementById('popCloseFolder');
  const expReload = document.getElementById('expReloadBtn');

  dot.className = 'vault-status-dot' + (diskVault ? ' is-disk' : S.demo ? ' is-demo' : '');
  if (diskVault) {
    lbl.textContent = diskVault.name;
    expTitle.textContent = `📁 ${diskVault.name}`;
    reloadPop.hidden = false;
    closePop.hidden = false;
    revealPop.hidden = !(desktop && diskVault.kind === 'electron');
    expReload.hidden = false;
  } else if (S.demo) {
    lbl.textContent = t('vaultDemoBadge');
    expTitle.textContent = t('vaultDemoTitle');
    reloadPop.hidden = true;
    revealPop.hidden = true;
    closePop.hidden = true;
    expReload.hidden = true;
  } else {
    lbl.textContent = t('vaultLocalBadge');
    expTitle.textContent = t('vaultLocalTitle');
    reloadPop.hidden = true;
    revealPop.hidden = true;
    closePop.hidden = true;
    expReload.hidden = true;
  }
}

function syncOverlaysAndTelemetry() {
  const uniquePairs = new Set(G.linkEdges.map(e => [e.fromHub.node.id, e.toHub.node.id].sort().join(':')));
  const totalNotes = G.hubs.reduce((acc, H) => acc + H.lineCount, 0);
  document.getElementById('telemetry').textContent = S.nodes.length
    ? `${plUnit(S.nodes.length, 'note')} · ${plUnit(totalNotes, 'line')} · ${plUnit(uniquePairs.size, 'link')} · ${S.inbox.length} ${t('inboxAbbr')}`
    : `${t('emptyTelemetryPrefix')} · ${S.inbox.length} ${t('inboxAbbr')}`;

  document.getElementById('inboxBadge').textContent = S.inbox.length;
  document.getElementById('nextBadge').textContent = S.nodes.filter(n => n.status === 'work').length;

  const demoBar = document.getElementById('demoBar');
  const exitDemoBtn = document.getElementById('exitDemoBtn');
  const toggleDemoLabel = document.getElementById('toggleDemoLabel');
  if (S.demo) {
    demoBar.hidden = false;
    document.getElementById('demoText').textContent = demoDirtyHintShown ? t('demoUnsaved') : t('demoSpace');
    exitDemoBtn.textContent = realBackup && realBackup.nodes.length > 0 ? t('demoReturnOwn') : t('demoStartOwn');
    toggleDemoLabel.textContent = realBackup && realBackup.nodes.length > 0 ? t('demoReturnOwn') : t('demoExit');
  } else {
    demoBar.hidden = true;
    toggleDemoLabel.textContent = t('demoShow');
  }

  document.getElementById('emptyOverlay').hidden = S.demo || S.nodes.length > 0 || drawerOpen;
  syncVaultUI();
}
