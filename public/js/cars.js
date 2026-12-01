// BAS GAZA — 2D arcade yarış arabası çizimi.
// Gerçek otomobil markaları/logo kullanılmaz; tasarımlar tamamen koddan üretilir.
(function () {
  const BG = window.BG;

  // Her şehir için arabayı deterministik kişiselleştirir (plaka → aynı tasarım)
  BG.carStyle = function (plate) {
    const seed = BG.hash('car-' + plate);
    const r = BG.rng(seed);
    const body = BG.cities.colorOf(plate);
    const accent = (BG.cities.get(plate) || {}).accent || '#FFD11A';
    return {
      plate: String(plate).padStart(2, '0'),
      body,
      accent,
      stripe: r() < 0.75,            // orta şerit
      wing: r() < 0.55,              // arka kanat
      roofNo: r() < 0.5,             // tavan numarası
      style: Math.floor(r() * 3),    // 0 sedan · 1 spor · 2 pikap hattı
      glow: r() < 0.4,
    };
  };

  // Arabayı yukarı bakacak şekilde çizer. (x, y) merkez; s = ölçek; angle = rotasyon
  BG.drawCar = function (ctx, x, y, s, car, opt = {}) {
    const st = car.__st || (car.__st = BG.carStyle(car.p));
    const { angle = 0, alpha = 1, turbo = 0, lead = false, selected = false, dim = false } = opt;
    const W = 62 * s, H = 104 * s;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalAlpha = alpha;
    if (dim) ctx.globalAlpha *= 0.5;

    // turbo alevi
    if (turbo > 0) {
      const len = (34 + Math.random() * 34) * s * Math.min(1.4, turbo);
      const g = ctx.createLinearGradient(0, H / 2, 0, H / 2 + len);
      g.addColorStop(0, 'rgba(255,240,160,.95)');
      g.addColorStop(0.4, 'rgba(255,140,30,.85)');
      g.addColorStop(1, 'rgba(255,40,80,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-W * 0.26, H / 2 - 2);
      ctx.lineTo(W * 0.26, H / 2 - 2);
      ctx.lineTo(0, H / 2 + len);
      ctx.closePath();
      ctx.fill();
    }

    // gölge
    ctx.fillStyle = 'rgba(0,0,0,.42)';
    BG.rr(ctx, -W / 2 + 3 * s, -H / 2 + 7 * s, W, H, 16 * s);
    ctx.fill();

    // tekerler
    ctx.fillStyle = '#0b0d12';
    const tw = 11 * s, th = 26 * s;
    BG.rr(ctx, -W / 2 - tw * 0.55, -H * 0.3, tw, th, 5 * s); ctx.fill();
    BG.rr(ctx, W / 2 - tw * 0.45, -H * 0.3, tw, th, 5 * s); ctx.fill();
    BG.rr(ctx, -W / 2 - tw * 0.55, H * 0.08, tw, th, 5 * s); ctx.fill();
    BG.rr(ctx, W / 2 - tw * 0.45, H * 0.08, tw, th, 5 * s); ctx.fill();

    // gövde
    const bodyGrad = ctx.createLinearGradient(-W / 2, 0, W / 2, 0);
    bodyGrad.addColorStop(0, shade(st.body, -28));
    bodyGrad.addColorStop(0.34, st.body);
    bodyGrad.addColorStop(0.62, shade(st.body, 26));
    bodyGrad.addColorStop(1, shade(st.body, -34));
    BG.rr(ctx, -W / 2, -H / 2, W, H, 17 * s);
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    if (st.glow || lead) {
      ctx.lineWidth = 4 * s;
      ctx.strokeStyle = lead ? 'rgba(255,209,26,.95)' : hexA(st.accent, 0.75);
      ctx.shadowColor = lead ? '#FFD11A' : st.accent;
      ctx.shadowBlur = 16 * s;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // cam
    const glass = ctx.createLinearGradient(0, -H * 0.34, 0, H * 0.12);
    glass.addColorStop(0, '#bfe9ff');
    glass.addColorStop(1, '#2b4b63');
    ctx.fillStyle = glass;
    BG.rr(ctx, -W * 0.36, -H * 0.3, W * 0.72, H * 0.4, 9 * s);
    ctx.fill();
    // arka cam
    ctx.fillStyle = 'rgba(20,32,44,.9)';
    BG.rr(ctx, -W * 0.34, H * 0.16, W * 0.68, H * 0.14, 7 * s);
    ctx.fill();

    // orta şerit
    if (st.stripe) {
      ctx.fillStyle = hexA(st.accent, 0.92);
      ctx.fillRect(-W * 0.07, -H / 2 + 4 * s, W * 0.14, H * 0.16);
      ctx.fillRect(-W * 0.07, H * 0.32, W * 0.14, H * 0.14);
    }

    // spoyler
    if (st.wing) {
      ctx.fillStyle = '#12151d';
      BG.rr(ctx, -W * 0.46, H * 0.4, W * 0.92, 9 * s, 4 * s);
      ctx.fill();
    }

    // farlar / stop
    ctx.fillStyle = '#fff7c2';
    ctx.shadowColor = '#ffe98a'; ctx.shadowBlur = 10 * s;
    BG.rr(ctx, -W * 0.4, -H / 2 + 3 * s, W * 0.2, 9 * s, 4 * s); ctx.fill();
    BG.rr(ctx, W * 0.2, -H / 2 + 3 * s, W * 0.2, 9 * s, 4 * s); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ff3b52';
    BG.rr(ctx, -W * 0.4, H / 2 - 11 * s, W * 0.2, 8 * s, 4 * s); ctx.fill();
    BG.rr(ctx, W * 0.2, H / 2 - 11 * s, W * 0.2, 8 * s, 4 * s); ctx.fill();

    ctx.restore();

    // plaka rozeti (rotasyondan bağımsız, daima yatay okunur)
    // araba aşağı bakıyorsa (angle≈ π) rozet bagaj üstünde kalır
    ctx.save();
    ctx.globalAlpha = alpha;
    const pw = 58 * s, ph = 30 * s;
    const flip = Math.cos(angle) < 0 ? -1 : 1;
    const py = y + flip * H * 0.30;
    BG.rr(ctx, x - pw / 2, py - ph / 2, pw, ph, 6 * s);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 3 * s;
    ctx.strokeStyle = '#0b2c86';
    ctx.stroke();
    BG.text(ctx, st.plate, x, py + 1 * s, {
      size: 20 * s, weight: 900, color: '#0b2c86', align: 'center', baseline: 'middle', font: 'Nunito',
    });
    ctx.restore();
  };

  function hexA(hex, a) {
    const h = String(hex).replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  function shade(hex, amt) {
    const h = String(hex).replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
    const r = BG.clamp(((n >> 16) & 255) + amt, 0, 255);
    const g = BG.clamp(((n >> 8) & 255) + amt, 0, 255);
    const b = BG.clamp((n & 255) + amt, 0, 255);
    return `rgb(${r | 0},${g | 0},${b | 0})`;
  }
  BG.hexA = hexA;
  BG.shade = shade;
})();
