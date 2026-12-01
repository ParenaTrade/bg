// BAS GAZA — Web Audio ile sentezlenmiş sesler.
// Ses dosyası zorunlu değildir: her şey kodla üretilir; hata olursa sessizce geçilir.
(function () {
  const BG = window.BG;

  const A = BG.audio = {
    ctx: null,
    enabled: false,
    master: null,
    _last: {},
  };

  A.init = () => {
    if (A.ctx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      A.ctx = new AC();
      A.master = A.ctx.createGain();
      A.master.gain.value = 0.5;
      A.master.connect(A.ctx.destination);
    } catch { /* sessiz */ }
  };

  A.enable = () => {
    A.init();
    if (!A.ctx) return false;
    if (A.ctx.state === 'suspended') A.ctx.resume().catch(() => {});
    A.enabled = true;
    A.fanfare();
    return true;
  };
  A.disable = () => { A.enabled = false; };
  A.toggle = () => (A.enabled ? (A.disable(), false) : A.enable());

  // en az `gap` ms aralıkla (spam koruması)
  function gate(name, gap = 60) {
    const now = performance.now();
    if (A._last[name] && now - A._last[name] < gap) return false;
    A._last[name] = now;
    return true;
  }

  function tone(freq, dur, opt = {}) {
    if (!A.enabled || !A.ctx) return;
    try {
      const c = A.ctx;
      const t0 = c.currentTime + (opt.delay || 0);
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = opt.type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      if (opt.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opt.to), t0 + dur);
      const vol = opt.vol == null ? 0.3 : opt.vol;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g); g.connect(A.master);
      osc.start(t0); osc.stop(t0 + dur + 0.05);
    } catch { /* sessiz */ }
  }

  function noise(dur, opt = {}) {
    if (!A.enabled || !A.ctx) return;
    try {
      const c = A.ctx;
      const t0 = c.currentTime + (opt.delay || 0);
      const len = Math.max(1, Math.floor(c.sampleRate * dur));
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = c.createBufferSource();
      src.buffer = buf;
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = opt.freq || 1200;
      f.Q.value = opt.q || 1;
      const g = c.createGain();
      g.gain.value = opt.vol == null ? 0.25 : opt.vol;
      src.connect(f); f.connect(g); g.connect(A.master);
      src.start(t0);
    } catch { /* sessiz */ }
  }

  // ---- oyun sesleri ----
  A.support = (combo = 1) => {
    if (!gate('support', 70)) return;
    const base = 520 + Math.min(combo, 10) * 45;
    tone(base, 0.14, { type: 'triangle', to: base * 1.6, vol: 0.22 });
    if (combo >= 3) tone(base * 1.5, 0.16, { type: 'square', to: base * 2.2, vol: 0.12, delay: 0.05 });
  };
  A.gift = (effect) => {
    if (!gate('gift', 160)) return;
    const seq = effect === 'rocket' ? [392, 523, 659, 784, 1047]
      : effect === 'super' ? [523, 659, 784, 1047]
        : effect === 'turbo' ? [440, 587, 740] : [660, 880];
    seq.forEach((f, i) => tone(f, 0.2, { type: 'triangle', to: f * 1.2, vol: 0.26, delay: i * 0.07 }));
    if (effect === 'rocket' || effect === 'super') noise(0.5, { freq: 900, vol: 0.18 });
  };
  A.count = (n) => {
    if (!gate('count', 250)) return;
    tone(n === 1 ? 880 : 520, 0.22, { type: 'square', vol: 0.26 });
  };
  A.go = () => {
    if (!gate('go', 500)) return;
    tone(660, 0.5, { type: 'sawtooth', to: 1320, vol: 0.3 });
    noise(0.35, { freq: 2000, vol: 0.2 });
  };
  A.finish = () => {
    if (!gate('finish', 900)) return;
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.34, { type: 'triangle', vol: 0.3, delay: i * 0.11 }));
  };
  A.lead = () => { if (!gate('lead', 1400)) return; tone(1047, 0.2, { type: 'square', vol: 0.2 }); };
  A.fanfare = () => {
    if (!gate('fanfare', 1200)) return;
    [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) =>
      tone(f, 0.3, { type: 'triangle', vol: 0.3, delay: i * 0.12 }));
  };
  A.drawTick = () => { if (!gate('tick', 90)) return; tone(760, 0.07, { type: 'square', vol: 0.14 }); };
  A.drawDone = () => {
    if (!gate('drawDone', 800)) return;
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.26, { type: 'triangle', vol: 0.28, delay: i * 0.09 }));
  };
  A.reject = () => { if (!gate('reject', 400)) return; tone(220, 0.2, { type: 'sawtooth', to: 130, vol: 0.2 }); };
  A.tick = () => { if (!gate('tick2', 300)) return; tone(340, 0.09, { type: 'square', vol: 0.14 }); };
})();
