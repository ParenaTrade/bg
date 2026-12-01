// BAS GAZA — açılış: ?clean ile yayın modu, ses kilidi, ana akış.
(function () {
  const BG = window.BG;

  function applyUrlMode() {
    const q = new URLSearchParams(location.search);
    if (q.has('clean') || q.has('broadcast')) {
      document.body.classList.add('clean');
      if (BG.ui) BG.ui._manualClean = true;
    }
    const g = q.get('group');
    if (g && /^[A-H]$/.test(g.toUpperCase()) && BG.tournament) BG.tournament.groupTab = g.toUpperCase();
    const s = q.get('screen');
    if (s && BG.tournament && ['intro', 'draw', 'groups', 'race', 'bracket', 'champion'].includes(s)) {
      BG.tournament.screen = s;
    }
  }

  // Sahne üzerindeki Canvas düğmelerine tıklama (örn. KURAYI BAŞLAT)
  function bindStageClicks() {
    const cv = document.getElementById('cv');
    if (!cv || cv.dataset.clicks === '1') return;
    cv.dataset.clicks = '1';
    cv.style.cursor = 'pointer';
    cv.addEventListener('click', (e) => {
      const rect = cv.getBoundingClientRect();
      const x = (e.clientX - rect.left) * (1080 / rect.width);
      const y = (e.clientY - rect.top) * (1920 / rect.height);
      if (BG.ui && BG.ui.handleStageClick) BG.ui.handleStageClick(x, y);
    });
  }

  // sahne pencereye sığdır (1080x1920 → kullanılabilir alan)
  function fitStage() {
    const stage = document.getElementById('stage');
    if (!stage) return;
    const clean = document.body.classList.contains('clean');
    const wrap = document.getElementById('stageWrap');
    if (!wrap) return;
    const aw = wrap.clientWidth - (clean ? 0 : 28);
    const ah = wrap.clientHeight - (clean ? 0 : 28);
    if (aw <= 0 || ah <= 0) return;
    const scale = Math.min(aw / 1080, ah / 1920);
    // #stage position:absolute; left:0; top:0; transform-origin:0 0 → merkezleme translate ile
    const x = (aw - 1080 * scale) / 2 + (clean ? 0 : 14);
    const y = (ah - 1920 * scale) / 2 + (clean ? 0 : 14);
    stage.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
  }

  async function boot() {
    applyUrlMode();
    window.addEventListener('resize', fitStage);
    fitStage();

    // ses kullanıcı etkileşiminin ardından açılır
    const unlock = () => {
      BG.audio.init();
      if (BG.audio.ctx && BG.audio.ctx.state === 'suspended') BG.audio.ctx.resume().catch(() => {});
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
    };
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);

    // paneli kur
    if (BG.ui) BG.ui.init();
    bindStageClicks();

    // oyun akışı
    await BG.game.start();

    fitStage();
    setInterval(fitStage, 1500);

    console.log('%c🏁 BAS GAZA — 81 İL TÜRKİYE ŞAMPİYONASI', 'color:#ff8a1f;font-size:16px;font-weight:bold');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
