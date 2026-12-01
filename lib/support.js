// BAS GAZA — destek komutu ayrıştırma, spam koruması ve olay tekrar engelleme.
const { normalize, resolveCity } = require('./cities');

// "Destek 34", "DESTEK 06", "destek   istanbul", "34", "İstanbul" → şehir
// Geçersizse null (hatalı komut reddedilir).
function parseSupport(text, cityIndex) {
  let t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  // sondaki noktalama/emoji temizliği
  t = t.replace(/[.!?,;:]+$/g, '').trim();
  if (!t) return null;

  const low = normalize(t);
  if (!low) return null;

  let token = null;
  let m = /^(destek|destekle|desteklerim|support|bayrak|arka)\s+(.+)$/.exec(low);
  if (m) token = m[2];
  else {
    // "34 istanbul", "istanbul destek" gibi sıralamalar
    m = /^(.+?)\s+(destek|destekle|support)$/.exec(low);
    if (m) token = m[1];
    else if (/^(destek|destekle|support)$/.test(low)) token = null; // "destek" tek başına → reddet
    else token = low; // sadece plaka / şehir adı yazılmışsa da kabul et
  }
  if (!token) return null;

  // birden fazla kelimeyse ilk anlamlı parçayı dene
  const candidates = [token, ...token.split(' ')];
  for (const c of candidates) {
    const city = resolveCity(cityIndex, c);
    if (city) return city;
  }
  return null;
}

// Kullanıcı başına bekleme süresi + aynı olayın tekrar işlenmesini engelleme.
function createGate(opts = {}) {
  const cooldown = () => Number(opts.cooldown) >= 0 ? Number(opts.cooldown) : 2;
  // TikTok aynı olayı milisaniyeler içinde tekrar tekrar yollar; pencere kısa tutulur ki
  // kullanıcının aynı komutu tekrar yazması (oyunun doğası) engellenmesin.
  const dedupeWindow = () => Number(opts.dedupeWindow) >= 0 ? Number(opts.dedupeWindow) : 1500;
  const lastByUser = new Map();   // userId -> ms
  const seenEvents = new Map();   // olay parmak izi -> ms
  const SEEN_TTL = 30000;

  function prune(now) {
    for (const [k, t] of seenEvents) if (now - t > SEEN_TTL) seenEvents.delete(k);
    if (seenEvents.size > 5000) seenEvents.clear();
    for (const [k, t] of lastByUser) if (now - t > 3600000) lastByUser.delete(k);
  }

  // Aynı TikTok olayının (id + tip + metin) tekrar gelmesini engeller
  function once(ev) {
    const now = Date.now();
    if (seenEvents.size > 0 && now % 7 === 0) prune(now);
    const id = String((ev && ev.user && ev.user.id) || 'anon');
    const fp = id + '|' + String(ev.type || '') + '|' + String(ev.text || ev.gift && ev.gift.id || '') + '|' + String(ev.gift && ev.gift.count || '');
    const prev = seenEvents.get(fp);
    if (prev != null && now - prev < dedupeWindow()) return false;
    seenEvents.set(fp, now);
    return true;
  }

  // true = geçti, false = bekleme süresi dolmadı
  function allow(userId, now = Date.now()) {
    const cd = cooldown();
    if (cd <= 0) return true;
    const key = String(userId || '');
    const last = lastByUser.get(key);
    if (last != null && now - last < cd * 1000) return false;
    lastByUser.set(key, now);
    return true;
  }

  function retryIn(userId, now = Date.now()) {
    const cd = cooldown();
    const last = lastByUser.get(String(userId || ''));
    if (last == null || cd <= 0) return 0;
    return Math.max(0, cd * 1000 - (now - last));
  }

  function reset() { lastByUser.clear(); seenEvents.clear(); }

  return { once, allow, retryIn, reset };
}

module.exports = { parseSupport, createGate };
