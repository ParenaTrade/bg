// BAS GAZA — hediye eşleştirme ve tür doğrulama.
// Gerçek para ödülü / bahis yok: hediyeler yalnızca oyun içi hız ve görsel efekt üretir.
const fs = require('fs');
const path = require('path');
const { normalize } = require('./cities');

const DEFAULT_TYPES = [
  { tur: 'destek', etiket: 'Küçük hız desteği', ikon: '🌹', elmasMin: 1, elmasMax: 9, hiz: 1.1, sure: 3 },
  { tur: 'turbo', etiket: 'Turbo', ikon: '🚀', elmasMin: 10, elmasMax: 99, hiz: 2.6, sure: 6 },
  { tur: 'super', etiket: 'Super turbo', ikon: '⚡', elmasMin: 100, elmasMax: 999, hiz: 4.2, sure: 9 },
  { tur: 'rocket', etiket: 'Roket', ikon: '💥', elmasMin: 1000, elmasMax: Infinity, hiz: 6.5, sure: 12 },
];

function loadGiftConfig(dir) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(dir, 'hediyeler.json'), 'utf8'));
    const types = (j.hediyeTurleri || []).filter((t) =>
      t && ['destek', 'turbo', 'super', 'rocket'].includes(String(t.tur)) &&
      Number.isFinite(Number(t.hiz)) && Number(t.hiz) > 0 &&
      Number.isFinite(Number(t.sure)) && Number(t.sure) > 0
    ).map((t) => ({
      tur: t.tur,
      etiket: String(t.etiket || t.tur),
      ikon: String(t.ikon || '🎁'),
      elmasMin: Number(t.elmasMin) || 0,
      elmasMax: t.elmasMax == null ? Infinity : Number(t.elmasMax),
      hiz: Number(t.hiz),
      sure: Number(t.sure),
      ornekler: j.ornekHediyeler || [],
    }));
    if (!types.length) throw new Error('geçerli hediye türü yok');
    return { types, examples: j.ornekHediyeler || [] };
  } catch (e) {
    console.warn('[hediye] hediyeler.json okunamadı, varsayılan kullanılıyor:', e.message);
    return { types: DEFAULT_TYPES.map((t) => ({ ...t })), examples: [] };
  }
}

// Eşleşme sırası: id → ad → elmas eşiği (küçükten büyüğe, en yüksek eşik kazanır)
// Dönüş: { tur, etiket, ikon, hiz, sure, by } | null (geçersiz hediye reddedilir)
function matchGift(cfg, gift) {
  if (!gift) return null;
  const id = String(gift.id || '').trim();
  const name = normalize(gift.name);
  const dia = Number(gift.diamonds);
  if (!Number.isFinite(dia) || dia <= 0) return null;
  if (!name && !id && !(cfg.examples || []).length) {
    // ad/id/jeton üçü de yoksa doğrulanamaz → işleme
  }

  // 1) örnek listede id/ad ile birebir eşleşen özel hediye varsa elmas aralığına bakılır
  for (const ex of cfg.examples || []) {
    const ids = (ex.id || []).map(String);
    const ads = (ex.ad || []).map((a) => normalize(a));
    const hitId = id && ids.includes(id);
    const hitAd = name && ads.includes(name);
    if (!hitId && !hitAd) continue;
    const d = Number(ex.elmas) || dia;
    const t = cfg.types.find((x) => d >= x.elmasMin && d <= x.elmasMax);
    if (t) return { ...t, by: hitId ? 'id' : 'ad' };
  }

  // 2) doğrudan tür aralığı (id/ad bilinmeyen hediyeler de değerine göre sınıflanır)
  let best = null;
  for (const t of cfg.types) {
    if (dia >= t.elmasMin && dia <= t.elmasMax) {
      if (!best || t.elmasMin > best.elmasMin) best = t;
    }
  }
  return best ? { ...best, by: 'jeton' } : null;
}

// Seri hediyelerde repeatEnd kontrolü (tiktok-live-connector aynı olayı defalarca yollar)
function shouldProcess(raw) {
  const giftType = (raw && raw.giftDetails && raw.giftDetails.giftType) ?? (raw && raw.gift && raw.gift.type);
  if (giftType === 1 && !raw.repeatEnd) return false;
  return true;
}

module.exports = { loadGiftConfig, matchGift, shouldProcess, DEFAULT_TYPES };
