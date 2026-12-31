// mind-os — js/graph-render.js: Draws the map on the canvas: camera, stars, labels, input.
// Classic script loaded in order by index.html; top-level names are shared with the other app scripts.

// Canvas & Camera
const graphPane = document.getElementById('graphPane');
const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1, bgStars = [];
let Rv = V3_DEFAULT();
let zoom = 1, targetZoom = 1;
let pan = [0, 0], targetPan = [0, 0];
let foc = [0, 0, 0];
let simTime = 0, lastTs = 0, lastInput = -1e9;
let pickList = [], cometPick = [];

// Precomputed 72-segment unit circle for 3D orbital rings (avoids thousands of cos/sin per frame)
const RING_CS = Array.from({ length: 73 }, (_, i) => {
  const a = (i / 72) * Math.PI * 2;
  return [Math.cos(a), Math.sin(a)];
});

// Power-saving render loop state (0% CPU in Editor / Pause / hidden tab; ~30 FPS calm drift; full FPS on input)
let rafId = 0, lastDrawTs = 0, settleFrames = 0, lastActivity = 0, focErr = 0, snapCamera = false;

function wake(frames = 3, boostFps = true) {
  if (PREFS.mode === 'editor' || document.hidden) return;
  if (boostFps) lastActivity = performance.now();
  settleFrames = Math.max(settleFrames, frames);
  if (!rafId) {
    lastTs = 0; // no time jump after a long sleep
    rafId = requestAnimationFrame(frame);
  }
}

function resize() {
  const rect = graphPane.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = rect.width;
  H = rect.height;
  cv.width = Math.max(1, Math.round(W * DPR));
  cv.height = Math.max(1, Math.round(H * DPR));
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

  const r = rng('ambient-dust');
  const count = Math.min(180, Math.round((W * H) / 6800));
  bgStars = Array.from({ length: count }, () => [r() * W, r() * H, r() * 0.8 + 0.35, 0.08 + r() * 0.22]);
  wake(2, false);
}
new ResizeObserver(resize).observe(graphPane);

// Back to the whole map without turning it: closing a panel must not spin the view
function recenter() {
  targetZoom = 1;
  targetPan = [PREFS.mode === 'graph' && drawerOpen && W > 820 ? -185 : 0, 0];
  wake(3, true);
}

function resetCamera(silent = false) {
  Rv = PREFS.dim === '3d' ? V3_DEFAULT() : I3();
  targetZoom = 1;
  targetPan = [PREFS.mode === 'graph' && drawerOpen && W > 820 ? -185 : 0, 0];
  focErr = 1;
  wake(3, true);
  if (!silent) showToast(t('toastViewReset'));
}

function frameSelected(zoomGoal = 1.55) {
  targetZoom = Math.max(targetZoom, zoomGoal);
  targetPan = [PREFS.mode === 'graph' && drawerOpen && W > 820 ? -190 : 0, PREFS.mode === 'graph' && drawerOpen && W <= 720 ? -H * 0.16 : 0];
  focErr = 1;
  wake(3, true);
}

function setMode(mode) {
  flushPendingRename();
  PREFS.mode = mode;
  document.body.setAttribute('data-mode', mode);
  document.querySelectorAll('#modeSeg .mode-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.modeVal === mode)
  );
  document.getElementById('toggleSidebarBtn').style.display = mode === 'editor' ? 'grid' : 'none';
  if (mode !== 'graph' && drawerOpen && drawerTab !== 'inbox') {
    closeDrawer(true);
  }
  syncDrawerTabs();
  if ((mode === 'split' || mode === 'editor') && !cur() && S.nodes.length > 0) {
    S.sel = S.nodes[0].id;
  }
  savePrefs();
  renderAllViews();
  setTimeout(() => { resize(); resetCamera(true); }, 0);
}

function applyI18n() {
  document.documentElement.lang = PREFS.lang;
  document.querySelectorAll('[data-i18n]').forEach(el => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => {
    el.setAttribute('placeholder', t(el.dataset.i18nPh));
  });
  document.querySelectorAll('[data-i18n-title]').forEach(el => {
    el.setAttribute('title', t(el.dataset.i18nTitle));
  });
  const emptyDesc = document.getElementById('emptyDesc');
  if (emptyDesc) emptyDesc.innerHTML = t('emptyVaultDescHtml');
  document.querySelectorAll('#langSeg .seg-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.langVal === PREFS.lang)
  );
  if (desktop && typeof desktop.setLanguage === 'function') {
    desktop.setLanguage(PREFS.lang).catch(() => {});
  }
}

function applyPrefs() {
  document.documentElement.setAttribute('data-theme', PREFS.theme);
  document.documentElement.setAttribute('data-accent', PREFS.accent);
  rebuildTokensAndSprites();
  applyI18n();

  document.querySelectorAll('#dimSeg .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.dimVal === PREFS.dim));
  document.querySelectorAll('#themeSeg .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.themeVal === PREFS.theme));
  document.querySelectorAll('#accentSeg .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.accentVal === PREFS.accent));
  document.getElementById('webSlider').value = PREFS.web;
  document.getElementById('webVal').textContent = `${PREFS.web}%`;
  document.getElementById('glowSlider').value = PREFS.glow;
  document.getElementById('glowVal').textContent = `${PREFS.glow}%`;
  document.getElementById('hintText').textContent = PREFS.dim === '3d' ? t('hint3d') : t('hint2d');

  const paused = PREFS.paused || reduceMotion;
  document.getElementById('motionIcon').textContent = paused ? '▶' : '❚❚';
  document.getElementById('motionLabel').textContent = paused ? t('resume') : t('pause');
  savePrefs();
  wake(2, false);
}

// Comet Ignition Launch State (runs natively on the live 3D/2D canvas)
let introStart = null;
const clamp01 = x => Math.max(0, Math.min(1, x));
const easeOutCubic = x => 1 - Math.pow(1 - clamp01(x), 3);
const easeOutExpo = x => x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
const easeInOutCubic = x => {
  const u = clamp01(x);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
};

function skipIntro() {
  introStart = null;
  document.body.classList.remove('intro-chrome');
  wake(2, false);
}

function draw() {
  if (!W || !H || PREFS.mode === 'editor') return;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;

  zoom += (targetZoom - zoom) * 0.12;
  pan[0] += (targetPan[0] - pan[0]) * 0.12;
  pan[1] += (targetPan[1] - pan[1]) * 0.12;

  // Comet Ignition launch progression (~1.05s total, zero overhead after completion)
  let introT = -1;
  let introSpread = 1, introScale = 1, introRingA = 1, introWebA = 1;
  let introStarA = 1, introLabelA = 1, introSunA = 1, introSunBoost = 1;
  if (introStart !== null) {
    introT = performance.now() - introStart;
    if (introT >= 1120) {
      introStart = null;
      document.body.classList.remove('intro-chrome');
      introT = -1;
    } else {
      if (introT >= 480) document.body.classList.remove('intro-chrome');
      const igniteP = easeOutExpo((introT - 310) / 650);
      introSpread = 0.42 + 0.58 * igniteP;
      introScale = 0.88 + 0.12 * igniteP;
      introRingA = easeOutCubic((introT - 370) / 490);
      introWebA = easeOutCubic((introT - 430) / 480);
      introStarA = easeOutCubic((introT - 330) / 390);
      introLabelA = easeOutCubic((introT - 550) / 370);
      introSunA = igniteP;
      introSunBoost = 0.30 + 0.70 * igniteP + Math.sin(clamp01((introT - 290) / 390) * Math.PI) * 0.65;
    }
  }

  const is3D = PREFS.dim === '3d';
  const webAlpha = (PREFS.web / 100) * introWebA;
  const glowScale = PREFS.glow / 100;
  const cx = W / 2 + pan[0];
  // On a phone the demo legend takes the top half: the map waits lower until it is closed
  const legendTarget = W < 560 && S.demo && welcomeVisible() ? H * 0.16 : 0;
  legendShift = PREFS.paused || reduceMotion ? legendTarget : legendShift + (legendTarget - legendShift) * 0.1;
  const cy = H / 2 + pan[1] + legendShift;
  // The tilted 3D map is wider than tall: let it use the width of the window, not only its height
  const fit = is3D ? Math.max(Math.min(W, H), Math.min(W * 0.95, H * 1.6)) : Math.min(W, H);
  const baseScale = (fit / (2 * G.Rmax)) * 0.85 * zoom * introScale;
  const perspD = G.Rmax * 2.55;
  const zs = Math.sqrt(zoom);

  for (const H of G.hubs) {
    const a = H.ph + simTime * H.sp;
    const rNow = H.R * introSpread;
    H.w = is3D ? ap3(H.M3, [Math.cos(a) * rNow, 0, Math.sin(a) * rNow]) : [Math.cos(a) * rNow, Math.sin(a) * rNow, 0];
  }
  for (const st of G.stars) {
    const hw = st.H.w, o = is3D ? st.off3 : st.off2;
    st.w = [hw[0] + o[0] * introSpread, hw[1] + o[1] * introSpread, hw[2] + o[2] * introSpread];
  }
  for (const C of G.comets) {
    const a = C.ph + simTime * C.sp;
    C.ang = a;
    const rNow = C.R * introSpread;
    C.w = is3D ? ap3(C.M3, [Math.cos(a) * rNow, 0, Math.sin(a) * rNow]) : [Math.cos(a) * rNow, Math.sin(a) * rNow, 0];
  }

  const activeTargetHub = (focusMode || (PREFS.mode === 'graph' && drawerOpen)) && S.sel
    ? G.hubs.find(H => H.node.id === S.sel) || null : null;
  const tgt = activeTargetHub ? activeTargetHub.w : [0, 0, 0];
  for (let i = 0; i < 3; i++) foc[i] += (tgt[i] - foc[i]) * 0.085;
  if (snapCamera) { foc = [tgt[0], tgt[1], tgt[2]]; snapCamera = false; }
  focErr = Math.max(Math.abs(tgt[0] - foc[0]), Math.abs(tgt[1] - foc[1]), Math.abs(tgt[2] - foc[2]));

  const project = w => {
    const dx = w[0] - foc[0], dy = w[1] - foc[1], dz = w[2] - foc[2];
    if (!is3D) return [cx + dx * baseScale, cy + dy * baseScale, 1];
    const v = ap3(Rv, [dx, dy, dz]);
    const k = perspD / Math.max(perspD * 0.26, perspD + v[2]);
    return [cx + v[0] * k * baseScale, cy + v[1] * k * baseScale, k];
  };
  const depthAlpha = k => is3D ? Math.max(0.54, Math.min(1, 0.56 + (k - 0.72) * 0.95)) : 1;

  const sunS = project([0, 0, 0]);
  const bgGrad = ctx.createRadialGradient(sunS[0], sunS[1], 0, sunS[0], sunS[1], Math.max(W, H) * 0.72);
  bgGrad.addColorStop(0, TOK.bgCenter);
  bgGrad.addColorStop(1, TOK.bg);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = TOK.ink;
  const dustFade = (introT >= 0 ? (0.35 + 0.65 * introSunA) : 1) * 0.85;
  for (const s of bgStars) { ctx.globalAlpha = s[3] * dustFade; ctx.fillRect(s[0], s[1], s[2], s[2]); }
  ctx.globalAlpha = 1;

  const focusId = hoveredId || S.sel;
  const focusHub = focusId ? G.hubs.find(H => H.node.id === focusId) || null : null;
  const focusSet = new Set();
  if (focusHub) {
    focusSet.add(focusHub.node.id);
    for (const e of G.linkEdges) {
      if (e.fromHub === focusHub) focusSet.add(e.toHub.node.id);
      if (e.toHub === focusHub) focusSet.add(e.fromHub.node.id);
    }
  }
  const subDim = hubId => !focusHub ? 1 : focusSet.has(hubId) ? 1 : (focusMode ? 0.16 : 0.58);

  for (const H of G.hubs) H.s = project(H.w);
  for (const st of G.stars) st.s = project(st.w);
  for (const C of G.comets) C.s = project(C.w);

  ctx.save();
  if (TOK.dark) ctx.globalCompositeOperation = 'lighter';

  // Rings (crisp architectural hairlines — less clutter so project stars pop)
  if (introRingA > 0.01) {
    ctx.lineWidth = 0.75;
    for (const H of G.hubs) {
      const dm = subDim(H.node.id);
      const a = (focusHub && H === focusHub ? 0.22 : (0.032 + 0.038 * H.br) * H.fresh) * dm * introRingA;
      ctx.strokeStyle = `rgba(${TOK.rgb},${a.toFixed(3)})`;
      ctx.beginPath();
      if (is3D) {
        const rRing = H.R * introSpread;
        for (let i = 0; i <= 72; i++) {
          const [cs, sn] = RING_CS[i];
          const pt = project(ap3(H.M3, [cs * rRing, 0, sn * rRing]));
          i ? ctx.lineTo(pt[0], pt[1]) : ctx.moveTo(pt[0], pt[1]);
        }
      } else {
        ctx.arc(sunS[0], sunS[1], H.R * introSpread * baseScale, 0, Math.PI * 2);
      }
      ctx.stroke();
    }
  }

  // 2D map: name each orbit belt once, so position reads as status
  if (!is3D && introRingA > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.font = '500 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = TOK.ink;
    for (const [st, [lo, hi]] of Object.entries(ORBIT_BELTS)) {
      if (!G.hubs.some(hb => hb.node.status === st)) continue;
      const y = sunS[1] - ((lo + hi) / 2) * introSpread * baseScale;
      if (y < 56 || y > H - 40) continue;
      ctx.globalAlpha = 0.34 * introRingA * (focusHub ? 0.6 : 1);
      ctx.fillText(t(BELT_LABEL_KEYS[st]).toUpperCase(), sunS[0], y);
    }
    ctx.restore();
  }

  // Core spokes
  if (webAlpha > 0.005) {
    ctx.lineWidth = 0.55;
    for (const H of G.hubs) {
      const a = (H.node.status === 'work' ? 0.085 : 0.038) * H.fresh * webAlpha * subDim(H.node.id);
      ctx.strokeStyle = `rgba(${TOK.rgb},${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(sunS[0], sunS[1]);
      ctx.lineTo(H.s[0], H.s[1]);
      ctx.stroke();
    }
  }

  // Local cluster edges
  if (webAlpha > 0.005) {
    ctx.lineWidth = 0.5;
    for (const [A, B, weight] of G.localEdges) {
      const hubId = A.H ? A.H.node.id : A.node.id;
      const a = 0.095 * weight * webAlpha * subDim(hubId) * depthAlpha((A.s[2] + B.s[2]) * 0.5);
      if (a < 0.01) continue;
      ctx.strokeStyle = `rgba(${TOK.rgb},${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(A.s[0], A.s[1]);
      ctx.lineTo(B.s[0], B.s[1]);
      ctx.stroke();
    }
  }

  // Proximity web (quiet astronomical filaments)
  if (webAlpha > 0.005) {
    const proxMax = Math.max(48, Math.min(96, 68 * zs));
    const proxMaxSq = proxMax * proxMax;
    ctx.lineWidth = 0.45;
    const starStep = Math.max(1, Math.ceil(G.stars.length / 260));
    for (let i = 0; i < G.stars.length; i += starStep) {
      const A = G.stars[i];
      let c = 0;
      for (let j = i + starStep; j < G.stars.length && c < 2; j += starStep) {
        const B = G.stars[j];
        if (A.H === B.H) continue;
        const dx = A.s[0] - B.s[0], dy = A.s[1] - B.s[1], dSq = dx * dx + dy * dy;
        if (dSq < proxMaxSq) {
          c++;
          const a = 0.062 * (1 - Math.sqrt(dSq) / proxMax) * webAlpha * Math.min(subDim(A.H.node.id), subDim(B.H.node.id));
          if (a > 0.008) {
            ctx.strokeStyle = `rgba(${TOK.rgb},${a.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(A.s[0], A.s[1]);
            ctx.lineTo(B.s[0], B.s[1]);
            ctx.stroke();
          }
        }
      }
    }
  }

  // Wikilink beams (restrained monochrome + whisper of ember on active work; zero rainbow noise)
  if (introWebA > 0.01) {
    for (const edge of G.linkEdges) {
      const A = edge.from.s, B = edge.toHub.s;
      const isDirect = focusHub && (edge.fromHub === focusHub || edge.toHub === focusHub);
      const involvesWork = edge.fromHub.node.status === 'work' || edge.toHub.node.status === 'work';
      if (isDirect) {
        const beamRgb = (!TOK.mono && involvesWork) ? TOK.workRgb : TOK.rgb;
        const nearA = edge.fromHub === focusHub;
        const [x0, y0, x1, y1] = nearA ? [A[0], A[1], B[0], B[1]] : [B[0], B[1], A[0], A[1]];
        const grad = ctx.createLinearGradient(x0, y0, x1, y1);
        grad.addColorStop(0, `rgba(${beamRgb},${((TOK.dark ? 0.52 : 0.60) * introWebA).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${beamRgb},${((TOK.dark ? 0.14 : 0.18) * introWebA).toFixed(3)})`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.0;
      } else {
        ctx.strokeStyle = `rgba(${TOK.rgb},${((focusHub ? (focusMode ? 0.03 : 0.075) : 0.17 * (PREFS.web / 100)) * introWebA).toFixed(3)})`;
        ctx.lineWidth = 0.6;
      }
      ctx.beginPath();
      ctx.moveTo(A[0], A[1]);
      ctx.lineTo(B[0], B[1]);
      ctx.stroke();
    }

    // Calm, pure-starlight directional light pulses (ONLY on focused links — zero clutter!)
    const drawFlowPacket = (ax, ay, bx, by, p, tailFrac, rgb, alpha, lineW, spr, headSz) => {
      const pTail = Math.max(0, p - tailFrac);
      const hx = ax + (bx - ax) * p, hy = ay + (by - ay) * p;
      const tx = ax + (bx - ax) * pTail, ty = ay + (by - ay) * pTail;
      const edgeFade = Math.sin(Math.min(1, p) * Math.PI);
      const a = alpha * (0.20 + 0.80 * edgeFade);
      if (a < 0.02) return;
      const g = ctx.createLinearGradient(tx, ty, hx, hy);
      g.addColorStop(0, `rgba(${rgb},0)`);
      g.addColorStop(0.7, `rgba(${rgb},${(a * 0.55).toFixed(3)})`);
      g.addColorStop(1, TOK.dark ? `rgba(255,255,255,${Math.min(1, a).toFixed(3)})` : `rgba(${rgb},${Math.min(1, a).toFixed(3)})`);
      ctx.strokeStyle = g;
      ctx.lineWidth = lineW;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(hx, hy);
      ctx.stroke();

      ctx.globalAlpha = Math.min(1, a * 0.85);
      ctx.drawImage(spr, hx - headSz / 2, hy - headSz / 2, headSz, headSz);
      ctx.globalAlpha = 1;
    };

    // Single meditative pulse per focused directed link (outgoing = brighter white/ember, incoming = quieter pure starlight)
    if (focusHub && !reduceMotion) {
      const flowEdges = G.flowEdges || [];
      for (const fe of flowEdges) {
        if (fe.fromHub !== focusHub && fe.toHub !== focusHub) continue;
        const A = fe.fromHub.s, B = fe.toHub.s;
        if (Math.hypot(B[0] - A[0], B[1] - A[1]) < 26) continue;
        const isOutgoing = fe.fromHub === focusHub;
        const useEmber = isOutgoing && !TOK.mono && focusHub.node.status === 'work';
        const pktRgb = useEmber ? TOK.workRgb : TOK.rgb;
        const pktSpr = useEmber ? SPR.work : SPR.star;
        // Stagger opposite direction by 0.5 cycle so A->B and B->A pass cleanly without colliding
        const offset = isOutgoing ? fe.phase : (fe.phase + 0.5) % 1;
        const p = (simTime * (fe.speed * 0.65) + offset) % 1;
        const alpha = (isOutgoing ? 0.82 : 0.48) * introWebA;
        drawFlowPacket(A[0], A[1], B[0], B[1], p, 0.14, pktRgb, alpha, isOutgoing ? 1.45 : 1.05, pktSpr, (isOutgoing ? 11 : 8) * zs);
      }
    }

    // Dedicated Delivery Burst + Arrival Optical Ring ONLY when a brand-new link is created!
    if (deliveryBursts.length) {
      const now = performance.now();
      const hubById = new Map(G.hubs.map(h => [h.node.id, h]));
      deliveryBursts = deliveryBursts.filter(b => now - b.startTs < b.dur);
      for (const b of deliveryBursts) {
        const fH = hubById.get(b.fromId);
        const tH = hubById.get(b.toId);
        if (!fH || !tH) continue;
        const u = clamp01((now - b.startTs) / b.dur);
        const useEmber = !TOK.mono && fH.node.status === 'work';
        const bRgb = useEmber ? TOK.workRgb : TOK.rgb;
        const bSpr = useEmber ? SPR.work : SPR.star;

        if (u < 0.76) {
          const tp = easeOutCubic(clamp01(u / 0.68));
          const fade = u < 0.58 ? 1 : 1 - (u - 0.58) / 0.18;
          drawFlowPacket(fH.s[0], fH.s[1], tH.s[0], tH.s[1], tp, 0.26, bRgb, fade * 0.95, 2.0, bSpr, 20 * zs);
        }
        if (u > 0.56) {
          const ru = clamp01((u - 0.56) / 0.44);
          const easeR = easeOutCubic(ru);
          ctx.strokeStyle = `rgba(${bRgb},${((1 - ru) * 0.78).toFixed(3)})`;
          ctx.lineWidth = 1.15 * (1 - ru * 0.45);
          ctx.beginPath();
          ctx.arc(tH.s[0], tH.s[1], 6 + easeR * 28, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }
  }

  // Comets
  cometPick = [];
  if (introStarA > 0.01) {
    for (const C of G.comets) {
      const tailLen = 0.48, segs = 12;
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs, t1 = (s + 1) / segs;
        const a0 = C.ang - tailLen * (1 - t0), a1 = C.ang - tailLen * (1 - t1);
        const rNow = C.R * introSpread;
        const p0 = project(is3D ? ap3(C.M3, [Math.cos(a0) * rNow, 0, Math.sin(a0) * rNow]) : [Math.cos(a0) * rNow, Math.sin(a0) * rNow, 0]);
        const p1 = project(is3D ? ap3(C.M3, [Math.cos(a1) * rNow, 0, Math.sin(a1) * rNow]) : [Math.cos(a1) * rNow, Math.sin(a1) * rNow, 0]);
        ctx.strokeStyle = `rgba(${TOK.rgb},${(t1 * t1 * 0.38 * depthAlpha(p1[2]) * introStarA).toFixed(3)})`;
        ctx.lineWidth = 0.55 + t1 * 1.05;
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.stroke();
      }
      const k = C.s[2], sz = 14 * k * zs * glowScale;
      ctx.globalAlpha = depthAlpha(k) * 0.85 * introStarA;
      ctx.drawImage(SPR.star, C.s[0] - sz / 2, C.s[1] - sz / 2, sz, sz);
      cometPick.push({ item: C.item, x: C.s[0], y: C.s[1] });
    }
  }

  // Singularity
  if (introSunA > 0.005) {
    const sunSize = Math.min(W, H) * (TOK.dark ? 0.25 : 0.16) * sunS[2] * zs * glowScale * introSunBoost;
    ctx.globalAlpha = (TOK.dark ? 0.94 : 0.68) * introSunA;
    ctx.drawImage(SPR.sun, sunS[0] - sunSize / 2, sunS[1] - sunSize / 2, sunSize, sunSize);
    const coreDot = (TOK.dark ? 22 : 14) * sunS[2] * zs * (0.65 + 0.35 * introSunBoost);
    ctx.globalAlpha = introSunA;
    ctx.drawImage(SPR.star, sunS[0] - coreDot / 2, sunS[1] - coreDot / 2, coreDot, coreDot);
    if (!TOK.dark) {
      ctx.globalAlpha = 0.22 * introSunA;
      ctx.strokeStyle = TOK.ink;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.arc(sunS[0], sunS[1], Math.max(7, 10 * sunS[2] * zs), 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Note stars
  if (introStarA > 0.01) {
    for (const st of G.stars) {
      const k = st.s[2], sz = (st.real ? 10 : 7) * k * zs * (0.65 + 0.35 * glowScale);
      ctx.globalAlpha = depthAlpha(k) * (st.real ? 0.78 : 0.40) * st.H.fresh * subDim(st.H.node.id) * introStarA;
      ctx.drawImage(SPR.star, st.s[0] - sz / 2, st.s[1] - sz / 2, sz, sz);
    }

    // Hub stars — clean luminous starlight + crisp pinpoint core (optical cross ONLY on selected/hovered)
    for (const H of G.hubs) {
      const k = H.s[2], st = H.node.status;
      const isSel = H.node.id === S.sel;
      const isHov = H.node.id === hoveredId;
      const spr = st === 'work' ? SPR.work : st === 'done' ? SPR.done : st === 'pause' ? SPR.pause : SPR.star;
      const sz = (st === 'work' ? 38 : st === 'done' ? 30 : st === 'idea' ? 27 : 22) * (isSel || isHov ? 1.18 : 1) * k * zs * (0.65 + 0.35 * glowScale);
      const vis = Math.max(0.50, depthAlpha(k) * (0.58 + 0.42 * H.br) * subDim(H.node.id)) * (isSel || isHov ? 1 : H.fresh);
      ctx.globalAlpha = vis * introStarA;
      ctx.drawImage(spr, H.s[0] - sz / 2, H.s[1] - sz / 2, sz, sz);

      if (isSel || isHov) {
        const spikeLen = 10 * Math.min(1.25, k) * Math.min(1.2, zs);
        const spikeRgb = st === 'work' && !TOK.mono ? TOK.workRgb : TOK.rgb;
        ctx.strokeStyle = `rgba(${spikeRgb},${(0.75 * introStarA).toFixed(3)})`;
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.moveTo(H.s[0] - spikeLen, H.s[1]); ctx.lineTo(H.s[0] + spikeLen, H.s[1]);
        ctx.moveTo(H.s[0], H.s[1] - spikeLen); ctx.lineTo(H.s[0], H.s[1] + spikeLen);
        ctx.stroke();
      }

      ctx.fillStyle = TOK.dark ? '#FFFFFF' : TOK.ink;
      ctx.globalAlpha = Math.min(1, vis * 1.05) * introStarA;
      ctx.beginPath();
      if (H.noStep) {
        // Active but no next step: hollow core, "something is missing here"
        ctx.strokeStyle = ctx.fillStyle;
        ctx.lineWidth = 1.1;
        ctx.arc(H.s[0], H.s[1], 3.1 * Math.min(1.2, k), 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.arc(H.s[0], H.s[1], (st === 'work' || isSel ? 2.1 : 1.6) * Math.min(1.2, k), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Hero Launch Comet (sweeps a tilted elliptical arc & ignites the singularity!)
  if (introT >= 0 && introT < 880) {
    const cometFade = introT < 560 ? 1 : 1 - easeOutCubic((introT - 560) / 320);
    const sweep = easeInOutCubic(clamp01(introT / 700));
    const rx = Math.min(W * 0.40, Math.max(190, H * 0.42), 360);
    const ry = rx * 0.42;
    const tilt = -0.20, ct = Math.cos(tilt), st = Math.sin(tilt);
    const ptAt = a => {
      const ex = Math.cos(a) * rx, ey = Math.sin(a) * ry;
      return [sunS[0] + ex * ct - ey * st, sunS[1] + ex * st + ey * ct];
    };
    const aHead = -Math.PI * 0.94 + sweep * Math.PI * 1.44;
    const tailSpan = 0.80, segs = 26;
    ctx.lineCap = 'round';
    for (let s = 0; s < segs; s++) {
      const f0 = s / segs, f1 = (s + 1) / segs;
      const [x0, y0] = ptAt(aHead - tailSpan * (1 - f0));
      const [x1, y1] = ptAt(aHead - tailSpan * (1 - f1));
      ctx.strokeStyle = `rgba(${TOK.rgb},${(f1 * f1 * 0.78 * cometFade).toFixed(3)})`;
      ctx.lineWidth = 0.6 + f1 * 2.1;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    const [hx, hy] = ptAt(aHead);
    const headSz = 34 * (0.7 + 0.3 * glowScale);
    ctx.globalAlpha = cometFade;
    ctx.drawImage(SPR.star, hx - headSz / 2, hy - headSz / 2, headSz, headSz);
    const coreSz = 12;
    ctx.drawImage(SPR.star, hx - coreSz / 2, hy - coreSz / 2, coreSz, coreSz);
  }

  ctx.restore();

  // Screen-space labels with collision avoidance & pill capsule backing
  const tracePill = (x, y, w, h, r) => {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  };

  if (introLabelA > 0.02) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const canvasH = H;
    const sortedHubs = [...G.hubs].sort((a, b) => {
      // Selected/hovered first, then active projects (their next step matters most), then the rest
      const aP = (a.node.id === S.sel || a.node.id === hoveredId) ? 10 : a.s[2] + (a.node.status === 'work' ? 2 : 0);
      const bP = (b.node.id === S.sel || b.node.id === hoveredId) ? 10 : b.s[2] + (b.node.status === 'work' ? 2 : 0);
      return bP - aP;
    });
    const placedLabels = [{ x: sunS[0], y: sunS[1], w: 40, h: 40 }];

    for (const hub of sortedHubs) {
      const [sx, sy, k] = hub.s;
      const isSel = hub.node.id === S.sel;
      const isHov = hub.node.id === hoveredId;
      const dm = subDim(hub.node.id);
      const da = depthAlpha(k);

      if (isSel || isHov) {
        const rad = Math.max(11, 11.5 * k * zs + 3.5);
        const ringColor = !TOK.mono && hub.node.status === 'work' ? `rgb(${TOK.workRgb})`
                        : !TOK.mono && hub.node.status === 'done' ? `rgb(${TOK.doneRgb})` : TOK.ink;
        ctx.globalAlpha = (isSel ? 0.88 : 0.48) * introLabelA;
        ctx.strokeStyle = isSel ? ringColor : TOK.ink;
        ctx.lineWidth = isSel ? 1.2 : 0.85;
        ctx.beginPath();
        ctx.arc(sx, sy, rad, 0, Math.PI * 2);
        ctx.stroke();

        if (isSel) {
          const outerR = rad + 5.5;
          ctx.globalAlpha = 0.25 * introLabelA;
          ctx.strokeStyle = TOK.ink;
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.arc(sx, sy, outerR, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      if (!TOK.dark || hub.node.status === 'pause') {
        ctx.globalAlpha = Math.max(0.65, da * dm) * introLabelA;
        if (hub.node.status === 'pause') {
          ctx.strokeStyle = `rgba(${TOK.pauseRgb},0.9)`;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.arc(sx, sy, 3.6 * k, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          const dotColor = hub.node.status === 'work' && !TOK.mono ? `rgb(${TOK.workRgb})`
                         : hub.node.status === 'done' && !TOK.mono ? `rgb(${TOK.doneRgb})` : TOK.ink;
          ctx.globalAlpha *= isSel || isHov ? 1 : hub.fresh;
          ctx.beginPath();
          if (hub.noStep) { // keep the "no next step" core hollow in the light theme too
            ctx.strokeStyle = dotColor;
            ctx.lineWidth = 1.3;
            ctx.arc(sx, sy, 3.6 * Math.min(1.4, k), 0, Math.PI * 2);
            ctx.stroke();
          } else {
            ctx.fillStyle = dotColor;
            ctx.arc(sx, sy, (hub.node.status === 'work' ? 3.5 : 2.6) * Math.min(1.4, k), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Stalled: an active project nobody touched for a week gets a dashed amber ring
      if (hub.stalled) {
        const rad = Math.max(9, 9.5 * k * zs + 3);
        ctx.globalAlpha = (isSel || isHov ? 0.95 : 0.8) * Math.max(0.6, da) * introLabelA;
        ctx.strokeStyle = `rgb(${TOK.stallRgb})`;
        ctx.lineWidth = 1.15;
        ctx.setLineDash([2.4, 2.6]);
        ctx.beginPath();
        ctx.arc(sx, sy, isSel || isHov ? rad + 9 : rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      const isWork = hub.node.status === 'work';
      // Finished notes stay quiet: their names appear on hover, selection or when zoomed in
      if (hub.node.status === 'done' && !isSel && !isHov && zoom < 1.25) continue;

      const label = hub.node.name.length > 22 ? hub.node.name.slice(0, 21) + '…' : hub.node.name;
      const fontSize = Math.round((isSel || isHov ? 13 : isWork ? 13 : 11.4) + Math.min(1.2, Math.max(0, (k - 0.9) * 1.8)));
      // Under an active project: its next step (or that it has none). Others: status and age on hover.
      let sub = '';
      if (isWork) {
        const nx = String(hub.node.next || '').trim();
        sub = nx ? (nx.length > 34 ? nx.slice(0, 33) + '…' : nx) : t('graphNoStep');
      } else if (isSel || isHov) {
        sub = statusLabel(hub.node.status).toLowerCase() +
          (hub.days !== null ? ` · ${t('graphDaysAgo').replace('{n}', Math.floor(hub.days))}` : '');
      }
      ctx.font = '400 10.5px "JetBrains Mono", monospace';
      const subW = sub ? ctx.measureText(sub).width : 0;
      ctx.font = `${isSel || isHov || isWork ? 600 : 500} ${fontSize}px "Inter", system-ui, sans-serif`;
      const tw = ctx.measureText(label).width;
      const wantSub = !!sub && (isSel || isHov || (zoom >= 0.6 && k > 0.6));
      const offsetBelow = Math.max(16, 12 * k * zs + 8);
      const halfW = Math.max(tw, wantSub ? subW : 0) / 2;
      const clampX = x => Math.max(halfW + 14, Math.min(W - halfW - 14, x));
      const clampY = y => Math.max(58, Math.min(canvasH - 52, y));

      const fullW = Math.max(tw + 16, wantSub ? subW + 12 : 56);
      const fullH = wantSub ? 32 : 19;
      const collidesBox = (x, cy, bw, bh) => placedLabels.some(b =>
        Math.abs(x - b.x) < (bw + b.w) * 0.50 && Math.abs(cy - b.y) < (bh + b.h) * 0.50
      );
      const candidates = [
        [clampX(sx), clampY(sy + offsetBelow)],
        [clampX(sx), clampY(sy - offsetBelow - (wantSub ? 11 : 3))],
        [clampX(sx + tw / 2 + 18), clampY(sy)],
        [clampX(sx - tw / 2 - 18), clampY(sy)],
        [clampX(sx + fullW / 2 + 14), clampY(sy)],
        [clampX(sx - fullW / 2 - 14), clampY(sy)],
        [clampX(sx), clampY(sy + offsetBelow + 24)],
        [clampX(sx), clampY(sy - offsetBelow - 34)],
        [clampX(sx + fullW / 2 + 14), clampY(sy + 26)],
        [clampX(sx - fullW / 2 - 14), clampY(sy + 26)],
        [clampX(sx + fullW / 2 + 14), clampY(sy - 26)],
        [clampX(sx - fullW / 2 - 14), clampY(sy - 26)]
      ];
      // The place used in the last frame goes first, so labels don't jump while the map turns
      const last = labelSlots.get(hub.node.id);
      const order = candidates.map((_, i) => i);
      if (last > 0 && last < 6) { order.splice(last, 1); order.unshift(last); }
      const free = (dy, bw, bh) => order.find(i => !collidesBox(candidates[i][0], candidates[i][1] + dy, bw, bh));
      let showSub = wantSub;
      let slot = free(wantSub ? 6 : 0, fullW, fullH);
      if (slot === undefined && wantSub) {
        showSub = false;
        slot = free(0, tw + 14, 19);
      }
      if (slot === undefined) {
        // No room: the name waits until the map turns or the star is pointed at, instead of covering another one
        if (!isSel && !isHov) { labelSlots.delete(hub.node.id); continue; }
        slot = 0;
        showSub = wantSub;
      }
      labelSlots.set(hub.node.id, slot);
      const [lx, ly] = candidates[slot];
      placedLabels.push({ x: lx, y: ly + (showSub ? 6 : 0), w: showSub ? fullW : tw + 14, h: showSub ? fullH : 19 });

      const minFloor = focusMode ? 0.22 : (isWork ? 0.8 : 0.62);
      const ageFade = isWork ? Math.max(0.75, hub.fresh) : Math.max(0.55, hub.fresh);
      const baseAlpha = (isSel || isHov ? 1 : Math.max(minFloor, Math.min(1, da * (0.64 + 0.36 * hub.br)) * dm) * ageFade) * introLabelA;

      // Thin leader tick ONLY when a label had to move far from its star
      if (Math.hypot(lx - sx, ly - sy) > offsetBelow + 14) {
        ctx.globalAlpha = baseAlpha * 0.24;
        ctx.strokeStyle = TOK.ink;
        ctx.lineWidth = 0.65;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(lx, ly + (ly > sy ? -9 : 9));
        ctx.stroke();
      }

      ctx.globalAlpha = baseAlpha;
      const padX = isSel || isHov ? 6.5 : 5;
      const pillH = isSel || isHov ? 17.5 : 16;
      tracePill(lx - tw / 2 - padX, ly - pillH / 2, tw + padX * 2, pillH, 4);
      ctx.fillStyle = TOK.dark
        ? (isSel || isHov ? 'rgba(8,8,11,0.92)' : 'rgba(3,3,4,0.78)')
        : (isSel || isHov ? 'rgba(255,255,255,0.95)' : 'rgba(243,243,241,0.86)');
      ctx.fill();
      if (isSel || isHov) {
        ctx.strokeStyle = TOK.dark ? 'rgba(255,255,255,0.18)' : 'rgba(10,10,14,0.18)';
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }
      ctx.fillStyle = isSel || isHov ? TOK.ink : (TOK.dark ? '#E8E8EE' : '#121216');
      ctx.fillText(label, lx, ly + 0.25);

      if (showSub) {
        const missing = isWork && hub.noStep;
        // Its own backing, so stars and lines don't run through the words
        tracePill(lx - subW / 2 - 5, ly + 7.5, subW + 10, 14, 4);
        ctx.globalAlpha = baseAlpha * 0.9;
        ctx.fillStyle = TOK.dark ? 'rgba(3,3,4,0.78)' : 'rgba(243,243,241,0.86)';
        ctx.fill();
        ctx.globalAlpha = baseAlpha * (missing ? 0.95 : 0.88);
        ctx.font = `${missing ? 'italic ' : ''}400 10.5px "JetBrains Mono", monospace`;
        ctx.fillStyle = missing ? `rgb(${TOK.stallRgb})` : (TOK.dark ? '#9A9AA7' : '#55555F');
        ctx.fillText(sub, lx, ly + 14);
      }
    }
    ctx.restore();
  }

  pickList = [
    ...G.hubs.map(H => ({ x: H.s[0], y: H.s[1], node: H.node, r: 18 })),
    ...G.stars.map(st => ({ x: st.s[0], y: st.s[1], node: st.H.node, r: 10 }))
  ];
}

let legendShift = 0;
const labelSlots = new Map(); // note id -> place of its name around the star in the last frame

function cameraSettled() {
  return Math.abs(targetZoom - zoom) < 0.00005 * Math.max(zoom, 0.1)
    && Math.abs(targetPan[0] - pan[0]) < 0.01
    && Math.abs(targetPan[1] - pan[1]) < 0.01
    && focErr < 0.002;
}

function frame(ts) {
  rafId = 0;
  const graphVisible = PREFS.mode !== 'editor' && !document.hidden;
  if (!graphVisible) return;

  const drifting = !PREFS.paused && !reduceMotion;
  const busy = dragInfo || pts.size > 0 || introStart !== null || deliveryBursts.length > 0 || !cameraSettled()
    || ts - lastActivity < 900 || ts - lastInput < 900;

  // Calm space drift: draw every ~33 ms (~30 FPS) when idle; full 60-120 FPS while interacting
  if (drifting && !busy && !dirty && settleFrames === 0 && lastDrawTs && ts - lastDrawTs < 31) {
    rafId = requestAnimationFrame(frame);
    return;
  }

  const dt = Math.min(50, lastTs ? ts - lastTs : 16);
  lastTs = ts;
  if (drifting) {
    simTime += dt;
    if (PREFS.dim === '3d' && !dragInfo && pts.size === 0 && ts - lastInput > 2400) {
      Rv = ortho3(mul3(Ry(dt * 0.000055), Rv));
    }
  }
  if (dirty) buildGraph();
  if (!TOK.bg) { rafId = requestAnimationFrame(frame); return; } // colours are not read yet
  // Easing has settled: snap exactly to resting coordinates so idle frames are pixel-clean
  if (settleFrames === 0 && cameraSettled()) {
    zoom = targetZoom;
    pan[0] = targetPan[0];
    pan[1] = targetPan[1];
    snapCamera = true;
  }
  draw();
  lastDrawTs = ts;
  if (settleFrames > 0) settleFrames--;

  if (drifting || busy || deliveryBursts.length > 0 || settleFrames > 0 || dirty || !cameraSettled()) {
    rafId = requestAnimationFrame(frame);
  }
}

// Wake at full FPS on direct graph interaction; wake cleanly without 120 FPS revving elsewhere
for (const evt of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'touchstart']) {
  cv.addEventListener(evt, () => wake(3, true), { passive: true });
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(2, false); });
window.addEventListener('focus', () => wake(2, false));

// Canvas Pointer & Touch Interactions (coordinates relative to canvas!)
const pts = new Map();
let dragInfo = null, totalMoved = 0;

function canvasXY(e) {
  const r = cv.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}

function findHit(sx, sy) {
  let best = null, bd = Infinity;
  for (const p of pickList) {
    const d = Math.hypot(p.x - sx, p.y - sy);
    if (d < p.r && d < bd) { bd = d; best = p.node; }
  }
  return best;
}

function findCometHit(sx, sy) {
  return cometPick.find(c => Math.hypot(c.x - sx, c.y - sy) < 16) || null;
}

cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId);
  pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (pts.size === 1) {
    dragInfo = { panMode: PREFS.dim === '2d' || e.button === 2 || e.shiftKey };
    totalMoved = 0;
  }
  cv.classList.add('dragging');
  lastInput = performance.now();
});

cv.addEventListener('pointermove', e => {
  if (pts.has(e.pointerId)) {
    const prev = pts.get(e.pointerId);
    const dx = e.clientX - prev[0], dy = e.clientY - prev[1];
    if (pts.size === 2) {
      const other = [...pts.entries()].find(([id]) => id !== e.pointerId)[1];
      const d0 = Math.hypot(prev[0] - other[0], prev[1] - other[1]);
      const d1 = Math.hypot(e.clientX - other[0], e.clientY - other[1]);
      if (d0 > 0) targetZoom = Math.min(4.5, Math.max(0.35, targetZoom * (d1 / d0)));
      targetPan[0] += dx * 0.6;
      targetPan[1] += dy * 0.6;
      totalMoved += 99;
    } else if (dragInfo) {
      totalMoved += Math.abs(dx) + Math.abs(dy);
      if (dragInfo.panMode) { targetPan[0] += dx; targetPan[1] += dy; }
      else Rv = mul3(mul3(Ry(-dx * 0.0055), Rx(dy * 0.0055)), Rv);
    }
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    lastInput = performance.now();
    return;
  }
  const [sx, sy] = canvasXY(e);
  const hit = findHit(sx, sy);
  const nextHover = hit ? hit.id : null;
  if (nextHover !== hoveredId) {
    hoveredId = nextHover;
    updateHoverReadout();
  }
  cv.style.cursor = hit || findCometHit(sx, sy) ? 'pointer' : 'grab';
});
cv.addEventListener('pointerleave', () => {
  if (hoveredId) { hoveredId = null; updateHoverReadout(); wake(2, false); }
});

const endPointer = e => {
  pts.delete(e.pointerId);
  if (pts.size > 0) return;
  cv.classList.remove('dragging');
  if (dragInfo && totalMoved < 6) {
    const [sx, sy] = canvasXY(e);
    const hit = findHit(sx, sy);
    if (hit) {
      selectNode(hit.id, PREFS.mode === 'graph');
    } else if (findCometHit(sx, sy)) {
      openDrawer('inbox');
    } else if (PREFS.mode === 'graph' && (S.sel || drawerOpen)) {
      S.sel = null;
      closeDrawer();
      resetCamera(true);
    }
  }
  dragInfo = null;
};
cv.addEventListener('pointerup', endPointer);
cv.addEventListener('pointercancel', endPointer);
cv.addEventListener('dblclick', e => {
  const [sx, sy] = canvasXY(e);
  const hit = findHit(sx, sy);
  if (hit) {
    S.sel = hit.id;
    setMode('split');
  }
});
cv.addEventListener('wheel', e => {
  e.preventDefault();
  targetZoom = Math.min(4.5, Math.max(0.35, targetZoom * Math.exp(-e.deltaY * 0.0011)));
  lastInput = performance.now();
}, { passive: false });
