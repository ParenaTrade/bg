// BAS GAZA — ortak yardımcılar ve sahne geometrisi
window.BG = window.BG || {};
(function () {
  const BG = window.BG;

  // Sahne 1080x1920 (9:16, TikTok dikey)
  BG.G = {
    W: 1080, H: 1920,
    // üst: logo + aşama
    HEAD_H: 250,
    // yarış pisti
    TRACK: { x: 34, w: 676, top: 300, bottom: 1560 },
    // sağ: liderlik tablosu
    BOARD: { x: 730, w: 320, top: 300, bottom: 1560 },
    // alt: destek şeridi
    FOOT_Y: 1580,
    K: 1, // metin/efekt katsayısı
  };

  BG.rand = (a, b) => a + Math.random() * (b - a);
  BG.randi = (a, b) => Math.floor(BG.rand(a, b + 1));
  BG.pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  BG.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  BG.lerp = (a, b, t) => a + (b - a) * t;
  BG.smooth = (t) => { t = BG.clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  BG.fmt = (n) => Math.round(Number(n) || 0).toLocaleString('tr-TR');
  BG.pad2 = (n) => String(n).padStart(2, '0');
  BG.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  BG.hash = (str) => {
    let h = 2166136261;
    const s = String(str);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  };
  BG.rng = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  BG.time = (s) => {
    s = Math.max(0, Math.floor(Number(s) || 0));
    return BG.pad2(Math.floor(s / 60)) + ':' + BG.pad2(s % 60);
  };

  // Yuvarlatılmış dikdörtgen (kartlar)
  BG.rr = (ctx, x, y, w, h, r) => {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  BG.text = (ctx, str, x, y, opt = {}) => {
    const {
      size = 40, weight = 800, font = 'Nunito', color = '#fff', align = 'left', baseline = 'alphabetic',
      stroke = null, strokeW = 0, shadow = null, shadowBlur = 0, maxWidth = 0, letterSpacing = 0,
    } = opt;
    ctx.save();
    ctx.font = `${weight} ${size}px "${font}", sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    if (letterSpacing && 'letterSpacing' in ctx) ctx.letterSpacing = letterSpacing + 'px';
    if (shadow) { ctx.shadowColor = shadow; ctx.shadowBlur = shadowBlur; }
    if (stroke) { ctx.lineWidth = strokeW; ctx.lineJoin = 'round'; ctx.strokeStyle = stroke; ctx.strokeText(str, x, y, maxWidth || undefined); }
    ctx.fillStyle = color;
    ctx.fillText(str, x, y, maxWidth || undefined);
    ctx.restore();
  };

  // Neon kutu
  BG.card = (ctx, x, y, w, h, opt = {}) => {
    const { fill = 'rgba(14,17,26,.86)', stroke = '#2b3348', r = 18, glow = null, glowBlur = 0 } = opt;
    ctx.save();
    if (glow) { ctx.shadowColor = glow; ctx.shadowBlur = glowBlur; }
    BG.rr(ctx, x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.shadowBlur = 0;
    if (stroke) { ctx.lineWidth = 2; ctx.strokeStyle = stroke; ctx.stroke(); }
    ctx.restore();
  };

  BG.roundRectPath = BG.rr;
})();
