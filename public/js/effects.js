// BAS GAZA — görsel efektler: parçacıklar, yüzen yazılar, konfeti, ekran flaşı.
(function () {
  const BG = window.BG;

  const E = BG.effects = {
    parts: [],     // genel parçacık
    floats: [],    // yüzen yazı (+DESTEK, KOMBO x3, TURBO)
    conf: [],      // konfeti
    flashes: [],   // ekran flaşı
    trail: [],     // hız çizgileri
    leadT: 0,      // lider değişimi vurgusu
    _lastLead: null,
  };

  E.reset = () => { E.parts.length = 0; E.floats.length = 0; E.conf.length = 0; E.flashes.length = 0; E.trail.length = 0; };

  E.spark = (x, y, n, color, opt = {}) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = BG.rand(opt.v0 || 40, opt.v1 || 190);
      E.parts.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: BG.rand(0.4, opt.life || 0.9), t: 0,
        size: BG.rand(3, opt.size || 9), color, grav: opt.grav == null ? 60 : opt.grav,
      });
    }
    if (E.parts.length > 700) E.parts.splice(0, E.parts.length - 700);
  };

  E.float = (x, y, text, opt = {}) => {
    E.floats.push({
      x, y, text, t: 0, life: opt.life || 1.4,
      size: opt.size || 44, color: opt.color || '#FFD11A',
      vy: opt.vy == null ? -70 : opt.vy, stroke: opt.stroke || '#000',
    });
    if (E.floats.length > 60) E.floats.shift();
  };

  E.burst = (n, opt = {}) => {
    const cols = opt.cols || ['#FFD11A', '#FF2D55', '#22D3FF', '#FF8A1F', '#ffffff', '#35E08A'];
    for (let i = 0; i < n; i++) {
      E.conf.push({
        x: BG.rand(opt.x0 == null ? 0 : opt.x0, opt.x1 == null ? BG.G.W : opt.x1),
        y: BG.rand(opt.y0 == null ? -400 : opt.y0, opt.y1 == null ? -20 : opt.y1),
        vx: BG.rand(-70, 70), vy: BG.rand(80, 300),
        rot: BG.rand(0, 6), vr: BG.rand(-7, 7),
        w: BG.rand(9, 19), h: BG.rand(5, 11),
        col: BG.pick(cols), life: BG.rand(4, 8), t: 0,
      });
    }
    if (E.conf.length > 500) E.conf.splice(0, E.conf.length - 500);
  };

  E.flash = (color = 'rgba(255,255,255,.35)', life = 0.35) => E.flashes.push({ color, life, t: 0 });

  E.speedLines = (n) => {
    for (let i = 0; i < n; i++) {
      E.trail.push({ x: BG.rand(40, BG.G.W - 40), y: BG.rand(300, 1560), len: BG.rand(60, 240), life: BG.rand(0.2, 0.5), t: 0 });
    }
    if (E.trail.length > 90) E.trail.splice(0, E.trail.length - 90);
  };

  E.leadChange = () => { E.leadT = 1.1; };

  E.update = (dt) => {
    for (let i = E.parts.length - 1; i >= 0; i--) {
      const p = E.parts[i];
      p.t += dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.94; p.vy = p.vy * 0.94 + p.grav * dt;
      if (p.t >= p.life) E.parts.splice(i, 1);
    }
    for (let i = E.floats.length - 1; i >= 0; i--) {
      const f = E.floats[i];
      f.t += dt; f.y += f.vy * dt; f.vy *= 0.96;
      if (f.t >= f.life) E.floats.splice(i, 1);
    }
    for (let i = E.conf.length - 1; i >= 0; i--) {
      const c = E.conf[i];
      c.t += dt;
      c.vy += dt * 130; c.vx *= 0.99;
      c.x += c.vx * dt; c.y += c.vy * dt; c.rot += c.vr * dt;
      if (c.t >= c.life || c.y > BG.G.H + 40) E.conf.splice(i, 1);
    }
    for (let i = E.flashes.length - 1; i >= 0; i--) {
      const f = E.flashes[i]; f.t += dt; if (f.t >= f.life) E.flashes.splice(i, 1);
    }
    for (let i = E.trail.length - 1; i >= 0; i--) {
      const t = E.trail[i]; t.t += dt; t.y -= dt * 1600; if (t.t >= t.life) E.trail.splice(i, 1);
    }
    if (E.leadT > 0) E.leadT = Math.max(0, E.leadT - dt);
  };

  // ---- çizim katmanları ----
  E.drawTrails = (ctx) => {
    if (!E.trail.length) return;
    ctx.save();
    for (const t of E.trail) {
      const a = 1 - t.t / t.life;
      ctx.globalAlpha = a * 0.5;
      ctx.strokeStyle = '#9fe9ff';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.lineTo(t.x, t.y + t.len); ctx.stroke();
    }
    ctx.restore();
  };

  E.drawParts = (ctx) => {
    if (!E.parts.length) return;
    ctx.save();
    for (const p of E.parts) {
      const a = 1 - p.t / p.life;
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + a * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  E.drawFloats = (ctx) => {
    if (!E.floats.length) return;
    ctx.save();
    for (const f of E.floats) {
      const k = f.t / f.life;
      const a = k < 0.15 ? k / 0.15 : 1 - Math.max(0, (k - 0.6) / 0.4);
      ctx.globalAlpha = BG.clamp(a, 0, 1);
      BG.text(ctx, f.text, f.x, f.y, {
        size: f.size, weight: 900, color: f.color, align: 'center', baseline: 'middle',
        stroke: f.stroke, strokeW: f.size * 0.18, shadow: f.color, shadowBlur: 18,
      });
    }
    ctx.restore();
  };

  E.drawConf = (ctx) => {
    if (!E.conf.length) return;
    ctx.save();
    for (const c of E.conf) {
      ctx.globalAlpha = BG.clamp(1 - c.t / c.life, 0, 1);
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = c.col;
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.restore();
    }
    ctx.restore();
  };

  E.drawFlashes = (ctx) => {
    if (!E.flashes.length) return;
    ctx.save();
    for (const f of E.flashes) {
      ctx.globalAlpha = 1 - f.t / f.life;
      ctx.fillStyle = f.color;
      ctx.fillRect(0, 0, BG.G.W, BG.G.H);
    }
    ctx.restore();
  };
})();
