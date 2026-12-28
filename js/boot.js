// mind-os — js/boot.js: Starts the app.
// Classic script loaded in order by index.html; top-level names are shared with the other app scripts.

// Boot (auto-reopen last desktop .md vault + native Comet Ignition launch reveal)
async function boot() {
  applyPrefs();
  setMode(PREFS.mode);
  if (desktop) {
    try {
      const info = await desktop.getVaultInfo();
      if (info) {
        const loaded = await desktop.readVault();
        if (loaded) applyLoadedDiskVault('electron', loaded.vaultName, loaded.vaultPath, loaded.nodes, loaded.inbox, loaded);
      }
    } catch {}
  }
  resize();
  renderAllViews();

  if (reduceMotion || PREFS.mode === 'editor') {
    skipIntro();
  } else {
    introStart = performance.now();
    window.addEventListener('pointerdown', skipIntro, { once: true });
    window.addEventListener('keydown', skipIntro, { once: true });
    setTimeout(() => {
      window.removeEventListener('pointerdown', skipIntro);
      window.removeEventListener('keydown', skipIntro);
      document.body.classList.remove('intro-chrome');
    }, 1200);
  }
  wake(4, true);
  // Greeting card on every launch, once the opening animation has settled
  setTimeout(showWelcome, reduceMotion || PREFS.mode === 'editor' ? 250 : 950);
}
boot();
