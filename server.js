// BAS GAZA — 81 İL TÜRKİYE ARABA YARIŞI · yerel sunucu
//  • public/ klasörünü servis eder (sahne + kontrol paneli)
//  • tiktok-live-connector ile TikTok LIVE yayınına bağlanır, olayları oyun formatına çevirir
//  • Kura, yarış simülasyonu ve turnuva ilerlemesi SUNUCUDA çalışır; SSE ile tüm ekranlara yayılır
//  • turnuva verileri atomik JSON kaydı ile kalıcıdır (data/)
//
// Kullanıcı adı: arayüzden girilir (ayarlar.json) veya `node server.js kullaniciadi`
// İsteğe bağlı Euler Stream anahtarı: ayarlar.json → "signApiKey" ya da EULER_API_KEY
const http = require('http');
const fs = require('fs');
const path = require('path');

const store = require('./lib/store');
const citiesLib = require('./lib/cities');
const drawLib = require('./lib/draw');
const raceLib = require('./lib/race');
const tourLib = require('./lib/tournament');
const supportLib = require('./lib/support');
const giftLib = require('./lib/gifts');

const PORT = Number(process.env.PORT) || 3200;
const HOST = process.env.HOST || '127.0.0.1'; // yönetim API'si yalnızca yerel makinede
const ROOT = path.join(__dirname, 'public');
const DATA_DIR = process.env.BAS_GAZA_DATA || path.join(__dirname, 'data');
const STATE_FILE = path.join(DATA_DIR, 'tournament-state.json');
const HISTORY_FILE = path.join(DATA_DIR, 'race-history.json');
const STATS_FILE = path.join(DATA_DIR, 'statistics.json');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.oga': 'audio/ogg',
  '.opus': 'audio/ogg', '.wav': 'audio/wav', '.webm': 'audio/webm', '.flac': 'audio/flac',
  '.webp': 'image/webp', '.gif': 'image/gif',
};

// ---------- veri yüklemeleri ----------
const cityIndex = citiesLib.loadCities(__dirname);
const CAPS = citiesLib.loadCapacities(__dirname);
const giftCfg = giftLib.loadGiftConfig(__dirname);

// ---------- ayarlar ----------
const DEFAULT_SETTINGS = {
  raceDuration: 180,        // yarış süresi (sn)
  prepSeconds: 15,          // hazırlık
  countdownSeconds: 5,      // 5-4-3-2-1
  supportCooldown: 2,       // kullanıcı başına bekleme (sn)
  pendingSupport: false,    // yarışta olmayan şehirler için bekleyen destek
  drawSpeed: 'normal',      // normal | fast
  thirdPlace: true,         // üçüncülük yarışı
  autoAdvance: false,       // bitince otomatik onay + sonraki
  sound: true,
  animSpeed: 1,
  showLeaderboard: true,
  broadcastMode: false,
  speedScale: 1,            // genel hız çarpanı
  distance: 1000,           // yarış mesafesi (birim)
  baseSpeed: 6.4,           // eşit başlangıç hızı
  turboEnabled: true,
  demo: true,
};

let settings = { ...DEFAULT_SETTINGS };
try { Object.assign(settings, JSON.parse(fs.readFileSync(path.join(__dirname, 'turnuva.json'), 'utf8')).ayarlar || {}); } catch {}
try {
  const tv = JSON.parse(fs.readFileSync(path.join(__dirname, 'turnuva.json'), 'utf8'));
  if (typeof tv.ucunculukYarisiAcik === 'boolean') settings.thirdPlace = tv.ucunculukYarisiAcik;
} catch {}

const gate = supportLib.createGate({ get cooldown() { return settings.supportCooldown; } });

// ---------- turnuva durumu ----------
function freshState() {
  return {
    version: 1,
    tournamentId: 'bt-' + Date.now().toString(36),
    createdAt: new Date().toISOString(),
    phase: 'draw',                 // draw | group | round32 | round16 | qf | sf | bronze | final | champion
    draw: drawLib.createDrawState(drawLib.planDraw(drawLib.newSeed(), CAPS)),
    drawConfirmed: false,
    groups: drawLib.emptyGroups(),
    qualified: {},
    bracket: { rounds: {} },
    results: {},                   // raceKey -> { label, type, teams, winner, runnerUp, results, confirmed, finishedAt }
    queue: [],
    currentRaceKey: null,
    pending: {},                   // bekleyen destekler: plate -> { support, hiz, sure, users:[] }
    champion: null,
    runnerUp: null,
    third: null,
    history: [],
    stats: {},                     // plate -> { support, supporters:[], gifts, score, races, wins }
    lastCity: {},                  // kullanıcı -> son desteklediği şehir (hediye hedefi)
    tiktok: null,
    viewers: 0,
    likes: 0,
    diamonds: 0,
  };
}

let S = freshState();
const races = new Map(); // raceKey -> canlı yarış nesnesi

// ---------- kalıcı kayıt ----------
function persist(now = false) {
  const light = {
    version: S.version, tournamentId: S.tournamentId, createdAt: S.createdAt,
    phase: S.phase, draw: S.draw, drawConfirmed: S.drawConfirmed, groups: S.groups,
    qualified: S.qualified, bracket: S.bracket, results: S.results, queue: S.queue,
    currentRaceKey: S.currentRaceKey, pending: S.pending,
    champion: S.champion, runnerUp: S.runnerUp, third: S.third,
    settings,
  };
  if (now) store.saveNow(STATE_FILE, light);
  else store.saveSoon(STATE_FILE, light);
}
function persistStats() { store.saveSoon(STATS_FILE, { stats: S.stats, history: S.history }); }
function pushHistory(entry) {
  S.history.push(entry);
  if (S.history.length > 300) S.history = S.history.slice(-300);
  store.saveNow(HISTORY_FILE, { history: S.history });
}

function loadState() {
  const saved = store.readJson(STATE_FILE, null);
  if (!saved || !saved.phase) return;
  const base = freshState();
  S = { ...base, ...saved, tiktok: null, viewers: 0, likes: 0, diamonds: 0, lastCity: {}, pending: saved.pending || {}, stats: base.stats };
  const st = store.readJson(STATS_FILE, null);
  if (st && st.stats) S.stats = st.stats;
  const hi = store.readJson(HISTORY_FILE, null);
  if (hi && Array.isArray(hi.history)) S.history = hi.history;
  settings = { ...DEFAULT_SETTINGS, ...(saved.settings || {}) };
  gate.reset();

  // Yarım kalan yarışlar: canlı nesneler diske yazılmaz → yeniden hazır duruma alınır
  races.clear();
  S.results = S.results || {};
  S.queue = (S.queue || []).filter((k) => !S.results[k] || !S.results[k].confirmed);
  S.currentRaceKey = nextPendingKey();
  console.log(`[turnuva] geri yüklendi: ${S.tournamentId} · aşama ${S.phase} · kura ${S.drawConfirmed ? 'onaylı' : 'onaysız'}`);
}

function nextPendingKey() {
  for (const k of S.queue) if (!S.results[k] || !S.results[k].confirmed) return k;
  return null;
}

loadState();

// ---------- SSE ----------
const clients = new Set();
function broadcast(obj) {
  const s = `data: ${JSON.stringify(obj)}\n\n`;
  for (const res of clients) { try { res.write(s); } catch {} }
}
setInterval(() => { for (const res of clients) { try { res.write(': ping\n\n'); } catch {} } }, 20000);

const PHASE_LABELS = {
  draw: 'GRUP ÇEKİLİŞİ', group: 'GRUP YARIŞLARI', round32: 'SON 32', round16: 'SON 16',
  qf: 'ÇEYREK FİNAL', sf: 'YARI FİNAL', bronze: 'ÜÇÜNCÜLÜK YARIŞI', final: 'BÜYÜK FİNAL', champion: 'ŞAMPİYON',
};

function publicState() {
  return {
    tournamentId: S.tournamentId,
    createdAt: S.createdAt,
    phase: S.phase,
    phaseLabel: PHASE_LABELS[S.phase] || S.phase,
    draw: {
      seed: S.draw.seed,
      status: S.draw.status,
      index: S.draw.index,
      total: S.draw.steps.length,
      progress: drawLib.drawProgress(S.draw),
      groups: S.draw.groups,
      assignments: S.draw.assignments,
      last: S.draw.assignments[S.draw.assignments.length - 1] || null,
    },
    drawConfirmed: S.drawConfirmed,
    groups: S.groups,
    qualified: S.qualified,
    bracket: tourLib.describe(S.bracket),
    results: S.results,
    queue: S.queue,
    currentRaceKey: S.currentRaceKey,
    currentRace: races.get(S.currentRaceKey) ? raceLib.snapshot(races.get(S.currentRaceKey)) : null,
    pending: S.pending,
    champion: S.champion,
    runnerUp: S.runnerUp,
    third: S.third,
    settings,
    stats: statsSummary(),
    history: S.history.slice(-40).reverse(),
    tiktok: status,
    viewers: S.viewers,
    likes: S.likes,
    diamonds: S.diamonds,
  };
}

function statsSummary() {
  const out = [];
  for (const plate of Object.keys(S.stats)) {
    const s = S.stats[plate];
    out.push({ plate, support: s.support || 0, supporters: (s.supporters || []).length, gifts: s.gifts || 0, score: s.score || 0, races: s.races || 0, wins: s.wins || 0 });
  }
  out.sort((a, b) => b.score - a.score);
  return out;
}

function broadcastState() { broadcast({ type: 'state', state: publicState() }); }

// ---------- istatistik ----------
function statOf(plate) {
  const k = String(plate);
  if (!S.stats[k]) S.stats[k] = { support: 0, supporters: [], gifts: 0, score: 0, races: 0, wins: 0 };
  return S.stats[k];
}
function addSupporter(plate, userId) {
  const s = statOf(plate);
  if (userId && !s.supporters.includes(String(userId))) s.supporters.push(String(userId));
}

// ---------- yarış yönetimi ----------
const GROUP_KEYS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

function raceSettings() {
  return {
    raceDuration: settings.raceDuration,
    prepSeconds: settings.prepSeconds,
    countdownSeconds: settings.countdownSeconds,
    speedScale: settings.speedScale,
    distance: settings.distance,
    baseSpeed: settings.baseSpeed,
  };
}

function raceTitle(key) {
  if (key.startsWith('group-')) return `GRUP ${key.slice(6)} YARIŞI`;
  const p = tourLib.parseRaceKey(key);
  if (p) return `${tourLib.ROUND_LABELS[p.roundKey]} · ${p.index + 1}. MAÇ`;
  return key;
}

function raceTypeOf(key) {
  if (key.startsWith('group-')) return 'group';
  const p = tourLib.parseRaceKey(key);
  if (p && p.roundKey === 'bronze') return 'bronze';
  return 'ko';
}

function teamsOfKey(key) {
  if (key.startsWith('group-')) return [...(S.groups[key.slice(6)] || [])];
  const p = tourLib.parseRaceKey(key);
  if (!p) return [];
  const arr = (S.bracket.rounds && S.bracket.rounds[p.roundKey]) || [];
  const mt = arr.find((x) => x.key === key);
  return mt ? [...mt.teams] : [];
}

function ensureRace(key) {
  if (!key) return null;
  if (races.has(key)) return races.get(key);
  const teams = teamsOfKey(key);
  if (!teams.length) return null;
  const racers = teams.map((p) => {
    const c = cityIndex.byPlate.get(String(p));
    if (!c) throw new Error('Bilinmeyen şehir: ' + p);
    return { plate: c.plate, name: c.name, color: c.color, accent: c.accent };
  });
  const race = raceLib.createRace({
    key, type: raceTypeOf(key), label: raceTitle(key), racers, settings: raceSettings(),
  });
  races.set(key, race);
  return race;
}

// Yarışa girecek şehirler için biriktirilmiş destekler uygulanır
function flushPending(race) {
  for (const car of race.cars) {
    const p = S.pending[car.plate];
    if (!p) continue;
    const n = Math.min(500, p.support || 0);
    for (let i = 0; i < n; i++) {
      car.support += 1;
      car.score += race.settings.supportScore;
    }
    for (const u of p.users || []) car.supporters.add(String(u));
    if (p.hiz > 0 && settings.turboEnabled) {
      // hazırlık/geri sayım adımında hız sönmez: biriktirilen güç yarış başında tam olarak devreye girer
      car.turboAmt = Math.max(car.turboAmt, Math.min(race.settings.turboMax, p.hiz));
      car.turboT = Math.max(car.turboT, Math.max(0.5, p.sure || 5));
      car.boost = Math.min(race.settings.maxBoost, car.boost + p.hiz * 0.35);
    }
    delete S.pending[car.plate];
    broadcast({ type: 'notice', kind: 'pending', plate: car.plate, name: car.name, count: n });
  }
  persist();
}

// ---------- aşama yönetimi ----------
function startGroupPhase() {
  S.phase = 'group';
  S.queue = GROUP_KEYS.map((h) => 'group-' + h);
  S.currentRaceKey = nextPendingKey();
  races.clear();
  persist(true);
  broadcastState();
}

function buildKnockout(roundKey) {
  const rounds = (S.bracket.rounds = S.bracket.rounds || {});
  const groupsByPlate = {};
  for (const h of GROUP_KEYS) for (const p of S.groups[h] || []) groupsByPlate[p] = h;
  const seed = tourLib.newSeed();

  if (roundKey === 'round32') {
    rounds.round32 = tourLib.buildRound32(S.qualified);
  } else {
    const prev = { round16: 'round32', qf: 'round16', sf: 'qf', final: 'sf' }[roundKey];
    const winners = tourLib.roundWinners(rounds[prev] || []);
    if (winners.length !== (roundKey === 'round32' ? 32 : { round16: 16, qf: 8, sf: 4, final: 2 }[roundKey])) {
      throw new Error(`${roundKey} için takım sayısı hatalı: ${winners.length}`);
    }
    rounds[roundKey] = tourLib.buildRound(roundKey, winners, groupsByPlate, seed);
  }

  const keys = rounds[roundKey].map((m) => m.key);
  S.queue = keys;
  S.currentRaceKey = nextPendingKey();
  S.phase = roundKey;
  persist(true);
  broadcastState();
}

function afterRoundConfirmed(roundKey) {
  const rounds = S.bracket.rounds || {};
  const arr = rounds[roundKey] || [];
  if (!tourLib.roundComplete(arr)) return;

  if (roundKey === 'sf') {
    if (settings.thirdPlace) {
      const losers = arr.map((m) => m.teams.find((t) => t !== m.winner)).filter(Boolean);
      rounds.bronze = [{ key: 'bronze-0', label: tourLib.ROUND_LABELS.bronze, teams: losers, winner: null, results: null, confirmed: false }];
      S.queue = ['bronze-0'];
      S.phase = 'bronze';
      S.currentRaceKey = nextPendingKey();
      persist(true);
      broadcastState();
      return;
    }
    buildKnockout('final');
    return;
  }
  if (roundKey === 'bronze') {
    const b = rounds.bronze[0];
    S.third = b.winner;
    buildKnockout('final');
    return;
  }
  if (roundKey === 'final') {
    const f = rounds.final[0];
    S.champion = f.winner;
    S.runnerUp = f.teams.find((t) => t !== f.winner) || null;
    if (!S.third && settings.thirdPlace) {
      const sf = rounds.sf || [];
      if (sf.length) S.third = sf[0].teams.find((t) => t !== sf[0].winner) || null;
    }
    S.phase = 'champion';
    S.queue = [];
    S.currentRaceKey = null;
    races.clear();
    persist(true);
    broadcastState();
    return;
  }
  const nxt = tourLib.nextRoundKey(roundKey);
  if (nxt) buildKnockout(nxt);
}

function confirmRace(key) {
  const r = S.results[key];
  if (!r) throw apiError(409, 'Yarış sonucu yok');
  if (r.confirmed) return r;
  r.confirmed = true;

  if (key.startsWith('group-')) {
    const h = key.slice(6);
    const top = (r.results || []).slice(0, 4).map((x) => x.plate);
    if (top.length !== 4) throw apiError(409, 'Grup sonucunda 4 takım yok');
    S.qualified[h] = top;
    for (const p of top) statOf(p).races = (statOf(p).races || 0) + 1;
  } else {
    const m = findMatch(key);
    if (m) { m.winner = r.winner; m.results = r.results; m.confirmed = true; }
    statOf(r.winner).wins = (statOf(r.winner).wins || 0) + 1;
  }

  persist(true);
  broadcastState();

  // Tur tamamlandıysa bir üst tura geç
  if (key.startsWith('group-')) {
    if (GROUP_KEYS.every((h) => S.results['group-' + h] && S.results['group-' + h].confirmed)) {
      buildKnockout('round32');
      return;
    }
  } else {
    const roundKey = roundKeyOf(key);
    if (roundKey) afterRoundConfirmed(roundKey);
  }
  S.currentRaceKey = nextPendingKey();
  persist();
  broadcastState();
}

function roundKeyOf(key) {
  const p = tourLib.parseRaceKey(key);
  return p ? p.roundKey : null;
}

function findMatch(key) {
  const rk = roundKeyOf(key);
  if (!rk) return null;
  const arr = (S.bracket.rounds || {})[rk] || [];
  return arr.find((m) => m.key === key) || null;
}

// ---------- destek / hediye ----------
// Sadece gerçekten koşan yarış destek kabul eder (hazırlık/geri sayımda destek alınmaz)
function activeRace() {
  const r = races.get(S.currentRaceKey);
  return r && r.status === 'running' ? r : null;
}
function currentRaceOrNull() {
  return races.get(S.currentRaceKey) || null;
}

function upcomingPlates() {
  const set = new Set();
  for (const key of S.queue) {
    if (S.results[key] && S.results[key].confirmed) continue;
    for (const p of teamsOfKey(key)) set.add(String(p));
  }
  return set;
}

function rememberCity(userId, plate) {
  if (userId) S.lastCity[String(userId)] = String(plate);
}

function handleChat(user, textRaw) {
  const text = String(textRaw || '').slice(0, 200);
  broadcast({ type: 'feed', item: { kind: 'chat', user, text, at: Date.now() } });
  if (!user || !user.id) return { ok: false, reason: 'Kullanıcı yok' };

  const city = supportLib.parseSupport(text, cityIndex);
  if (!city) {
    if (/^\s*(destek|destekle|support|bayrak)/i.test(text)) {
      broadcast({ type: 'notice', kind: 'reject', reason: 'Geçersiz şehir veya plaka', user: user.nick, text });
      return { ok: false, reason: 'Geçersiz şehir veya plaka' };
    }
    return { ok: false, reason: 'Destek yorumu değil' };
  }

  // Aynı olay iki kez gelmesin
  if (!gate.once({ type: 'chat', user, text })) return { ok: false, reason: 'Tekrar' };

  const race = activeRace();
  const inRace = race && race.cars.some((c) => c.plate === city.plate);

  if (!inRace) {
    if (settings.pendingSupport && upcomingPlates().has(city.plate)) {
      const p = (S.pending[city.plate] = S.pending[city.plate] || { support: 0, users: [], hiz: 0, sure: 0 });
      p.support += 1;
      if (user.id && !p.users.includes(String(user.id))) p.users.push(String(user.id));
      rememberCity(user.id, city.plate);
      persist();
      broadcast({ type: 'notice', kind: 'pending', plate: city.plate, name: city.name, count: p.support, user: user.nick });
      broadcast({ type: 'support', plate: city.plate, name: city.name, user: user.nick, combo: 0, pending: true });
      return { ok: true, plate: city.plate, pending: true };
    }
    const cur = currentRaceOrNull();
    const reason = cur && cur.status !== 'running' && cur.cars.some((c) => c.plate === city.plate)
      ? 'Yarış henüz başlamadı'
      : 'Şu an yarışta olmayan şehir';
    broadcast({ type: 'notice', kind: 'reject', reason, user: user.nick, plate: city.plate, name: city.name });
    return { ok: false, reason, plate: city.plate };
  }

  if (!gate.allow(user.id)) {
    const wait = Math.ceil(gate.retryIn(user.id) / 1000);
    broadcast({ type: 'notice', kind: 'cooldown', user: user.nick, wait });
    return { ok: false, reason: 'Bekle', wait };
  }

  const res = raceLib.applySupport(race, city.plate, user);
  if (!res.ok) { broadcast({ type: 'notice', kind: 'reject', reason: res.reason, user: user.nick }); return { ok: false, reason: res.reason }; }

  rememberCity(user.id, city.plate);
  const st = statOf(city.plate);
  st.support = (st.support || 0) + 1;
  st.score = (st.score || 0) + race.settings.supportScore;
  addSupporter(city.plate, user.id);
  S.likes += 1;
  persistStats();

  broadcast({ type: 'support', plate: city.plate, name: city.name, color: city.color, user: user.nick, combo: res.combo, gained: Math.round(res.gained * 100) / 100 });
  broadcast({ type: 'stats', stats: statsSummary() });
  return { ok: true, plate: city.plate, combo: res.combo, gained: res.gained };
}

function handleGift(user, gift) {
  const g = gift || {};
  broadcast({ type: 'feed', item: { kind: 'gift', user, text: `${g.icon || '🎁'} ${g.name || 'Hediye'}${g.count > 1 ? ' ×' + g.count : ''}`, diamonds: g.diamonds, at: Date.now() } });
  if (!user || !user.id) return { ok: false, reason: 'Kullanıcı yok' };
  if (!giftLib.shouldProcess({ repeatEnd: true, gift: g })) return { ok: false, reason: 'Tekrar' }; // demo/ doğrudan çağrılar için
  if (!gate.once({ type: 'gift', user, gift: g })) return { ok: false, reason: 'Tekrar' };

  const matched = giftLib.matchGift(giftCfg, g);
  if (!matched) {
    broadcast({ type: 'notice', kind: 'invalidGift', user: user.nick, name: g.name });
    return { ok: false, reason: 'Eşleşmeyen hediye' };
  }
  if (!settings.turboEnabled && matched.tur !== 'destek') {
    broadcast({ type: 'notice', kind: 'turboOff', user: user.nick });
    return { ok: false, reason: 'Turbo kapalı' };
  }

  const targetPlate = S.lastCity[String(user.id)];
  if (!targetPlate) {
    // Şehir seçilmemişse hediye rastgele bölünmez: kullanıcıdan seçim istenir.
    broadcast({ type: 'notice', kind: 'needCity', user: user.nick, name: g.name, icon: g.icon });
    return { ok: false, reason: 'Şehir seçilmedi' };
  }
  const city = cityIndex.byPlate.get(String(targetPlate));
  if (!city) return { ok: false, reason: 'Geçersiz şehir' };

  const race = activeRace();
  const inRace = race && race.cars.some((c) => c.plate === city.plate);

  if (!inRace) {
    if (settings.pendingSupport && upcomingPlates().has(city.plate)) {
      const p = (S.pending[city.plate] = S.pending[city.plate] || { support: 0, users: [], hiz: 0, sure: 0 });
      p.support += 1;
      p.hiz = Math.max(p.hiz || 0, matched.hiz);
      p.sure = Math.max(p.sure || 0, matched.sure);
      if (!p.users.includes(String(user.id))) p.users.push(String(user.id));
      persist();
      broadcast({ type: 'notice', kind: 'pending', plate: city.plate, name: city.name, count: p.support, user: user.nick });
      return { ok: true, plate: city.plate, pending: true, effect: matched.tur };
    }
    broadcast({ type: 'notice', kind: 'reject', reason: 'Şu an yarışta olmayan şehir', user: user.nick, plate: city.plate, name: city.name });
    return { ok: false, reason: 'Şu an yarışta olmayan şehir', plate: city.plate };
  }

  const res = raceLib.applyBoost(race, city.plate, user, matched);
  if (!res.ok) { broadcast({ type: 'notice', kind: 'reject', reason: res.reason, user: user.nick }); return { ok: false, reason: res.reason }; }

  const dia = Math.max(1, Number(g.diamonds) || 1), cnt = Math.max(1, Number(g.count) || 1);
  const st = statOf(city.plate);
  st.gifts = (st.gifts || 0) + cnt;
  st.score = (st.score || 0) + Math.round(dia * cnt * 0.5);
  addSupporter(city.plate, user.id);
  S.diamonds += dia * cnt;
  persistStats();

  broadcast({
    type: 'giftHit', user: user.nick, plate: city.plate, name: city.name, color: city.color,
    gift: { name: g.name, icon: g.icon, diamonds: dia, count: cnt, image: g.image || '' },
    effect: matched.tur, etiket: matched.etiket, ikon: matched.ikon,
    hiz: matched.hiz, sure: matched.sure,
  });
  broadcast({ type: 'stats', stats: statsSummary() });
  return { ok: true, plate: city.plate, effect: matched.tur, hiz: matched.hiz, sure: matched.sure };
}

// ---------- yarış döngüsü ----------
let lastTick = Date.now();
let snapAcc = 0;
const TICK_MS = 50;

setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.25, (now - lastTick) / 1000);
  lastTick = now;

  const key = S.currentRaceKey;
  const race = key ? races.get(key) : null;
  if (!race || race.status === 'finished' || race.status === 'ready' || race.status === 'paused') return;

  const evs = raceLib.step(race, dt);
  snapAcc += dt;

  if (snapAcc >= 0.1) { snapAcc = 0; broadcast({ type: 'race', race: raceLib.snapshot(race) }); }

  for (const ev of evs) {
    if (ev.kind === 'finished') {
      const rec = {
        key, label: race.label, type: race.type, at: Date.now(),
        teams: race.cars.map((c) => c.plate),
        winner: race.winner, runnerUp: race.runnerUp,
        results: race.results, confirmed: false,
      };
      S.results[key] = rec;
      pushHistory({ key, label: race.label, at: rec.at, winner: race.winner, results: race.results });
      broadcast({ type: 'race', race: raceLib.snapshot(race) }); // son kare her zaman gider
      broadcast({ type: 'raceFinished', key, results: race.results, winner: race.winner });
      broadcastState();
      persist(true);

      if (settings.autoAdvance) {
        setTimeout(() => {
          if (S.results[key] && !S.results[key].confirmed && S.currentRaceKey === key) {
            try { confirmRace(key); } catch (e) { console.warn('[turnuva]', e.message); }
          }
        }, 6000);
      }
    } else if (ev.kind === 'firstFinish') {
      broadcast({ type: 'notice', kind: 'firstFinish', plate: ev.plate, name: ev.name });
    }
  }
}, TICK_MS);

// ---------- kura döngüsü ----------
let drawTimer = null;
function drawInterval() { return settings.drawSpeed === 'fast' ? 110 : 420; }

function drawTick() {
  if (S.draw.status !== 'running') { stopDrawTimer(); return; }
  const step = drawLib.stepDraw(S.draw, CAPS);
  if (step) {
    const city = cityIndex.byPlate.get(step.plate);
    broadcast({
      type: 'draw',
      draw: {
        index: S.draw.index, total: S.draw.steps.length, status: S.draw.status,
        progress: drawLib.drawProgress(S.draw),
        groups: S.draw.groups,
        last: { plate: step.plate, name: city ? city.name : step.plate, group: step.group, index: step.index },
      },
    });
    persist();
  }
  if (S.draw.status !== 'running') {
    stopDrawTimer();
    finishDrawFlow();
  }
}
function startDrawTimer() {
  stopDrawTimer();
  drawTimer = setInterval(drawTick, drawInterval());
}
function stopDrawTimer() {
  if (drawTimer) { clearInterval(drawTimer); drawTimer = null; }
}

function finishDrawFlow() {
  if (!drawLib.isComplete(S.draw, CAPS)) {
    console.warn('[kura] tamamlanmadı ama döngü durdu, kalanlar dağıtılıyor');
    drawLib.finishDraw(S.draw, CAPS);
  }
  S.groups = S.draw.groups;
  broadcast({ type: 'draw', draw: { index: S.draw.index, total: S.draw.steps.length, status: S.draw.status, progress: drawLib.drawProgress(S.draw), groups: S.draw.groups, last: null } });
  broadcast({ type: 'notice', kind: 'drawDone' });
  persist(true);
  broadcastState();
}

function startDraw() {
  if (S.drawConfirmed) throw apiError(409, 'Kura onaylanmış. Yeni kura için önce onayı sıfırlayın.');
  if (S.draw.status === 'done') throw apiError(409, 'Kura zaten tamamlandı');
  if (S.draw.status === 'running') throw apiError(409, 'Kura zaten çalışıyor');
  S.phase = 'draw';
  S.draw.status = 'running';
  startDrawTimer();
  persist(true);
  broadcastState();
}

function pauseDraw() {
  if (S.draw.status !== 'running') throw apiError(409, 'Kura çalışmıyor');
  S.draw.status = 'paused';
  stopDrawTimer();
  persist(true);
  broadcastState();
}

function resumeDraw() {
  if (S.draw.status !== 'paused') throw apiError(409, 'Kura duraklatılmamış');
  S.draw.status = 'running';
  startDrawTimer();
  persist(true);
  broadcastState();
}

function skipDraw() {
  if (S.draw.status === 'done') throw apiError(409, 'Kura zaten tamamlandı');
  stopDrawTimer();
  drawLib.finishDraw(S.draw, CAPS);
  finishDrawFlow();
}

function confirmDraw() {
  if (S.drawConfirmed) throw apiError(409, 'Kura zaten onaylı');
  if (S.draw.status !== 'done') throw apiError(409, 'Önce kura tamamlanmalı');
  if (!drawLib.isComplete(S.draw, CAPS)) throw apiError(409, '81 şehir dağıtılı değil');
  S.groups = { ...S.draw.groups };
  S.drawConfirmed = true;
  startGroupPhase();
  broadcast({ type: 'notice', kind: 'drawConfirmed' });
}

function resetDraw(confirmed) {
  if (S.drawConfirmed && !confirmed) throw apiError(409, 'Kura onaylı. Yeniden kura için { "confirm": true } gönderin.');
  stopDrawTimer();
  const keep = { ...settings };
  const fresh = freshState();
  fresh.settings = keep;
  S = fresh;
  races.clear();
  gate.reset();
  persist(true);
  broadcastState();
}

// ---------- TikTok ----------
const live = { conn: null, username: '', gen: 0, timer: null, ended: false, connectedAt: 0 };
let status = { state: 'idle', username: '', message: 'Bağlı değil' };
function setStatus(state, message) {
  status = { state, username: live.username, message };
  S.tiktok = status;
  broadcast({ type: 'status', status });
  console.log(`[TikTok] ${state.padEnd(10)} ${message}`);
}

let lib = null;
const loadLib = async () => {
  if (lib) return lib;
  lib = await import('tiktok-live-connector');
  if (lib.IsLiveRouteConfig) lib.IsLiveRouteConfig.skipFetchRoomIdFromEulerRoute = true;
  return lib;
};

function userOf(d) {
  const u = (d && d.user) || {};
  const handle = u.uniqueId || u.displayId || '';
  const id = String(handle || u.userId || u.id || '');
  if (!id) return null;
  return { id: 'tt_' + id, nick: String(u.nickname || handle || id).slice(0, 24) };
}
function imageOf(img) {
  if (!img) return '';
  const list = img.urlList || img.url_list || img.mUrls || img.url || [];
  return Array.isArray(list) ? list[0] || '' : String(list);
}
const GIFT_ICONS = { rose: '🌹', gül: '🌹', heart: '💗', kalp: '💗', 'finger heart': '🫰', perfume: '🧴', parfüm: '🧴', doughnut: '🍩', donut: '🍩', 'hand hearts': '🫶', confetti: '🎊', konfeti: '🎊', galaxy: '🌌', galaksi: '🌌', lion: '🦁', aslan: '🦁', universe: '🪐', 'ice cream cone': '🍦', gg: '🎮', tiktok: '🎵', cap: '🧢', hat: '🎩', sunglasses: '🕶️', corgi: '🐶', 'money gun': '💸', rocket: '🚀', airplane: '✈️', 'sports car': '🏎️', crown: '👑' };

function sendFeed(type, d, extra) {
  const user = userOf(d);
  if (user) broadcast({ type: 'feed', item: { kind: type, user, ...(extra || {}), at: Date.now() } });
}

function attach(conn, gen) {
  const { WebcastEvent, ControlEvent } = lib;
  const mine = () => gen === live.gen && conn === live.conn;

  conn.on(ControlEvent.ERROR, (e) => { if (mine()) console.warn('[TikTok] hata:', (e && (e.info || e.message)) || e); });
  conn.on(ControlEvent.DISCONNECTED, () => {
    if (!mine() || live.ended) return;
    setStatus('waiting', 'Bağlantı koptu, 10 sn sonra tekrar denenecek…');
    retry(gen, 10000);
  });
  conn.on(WebcastEvent.STREAM_END, ({ action } = {}) => {
    if (!mine()) return;
    live.ended = true;
    setStatus('waiting', `@${live.username} yayını bitti. Yeni yayın açılınca otomatik bağlanacak.`);
    const quick = Date.now() - (live.connectedAt || 0) < 30000;
    retry(gen, quick ? 90000 : 30000);
  });

  const on = (ev, fn) => conn.on(ev, (d) => { if (mine()) fn(d); });
  on(WebcastEvent.CHAT, (d) => handleChat(userOf(d), d.comment || d.content || ''));
  on(WebcastEvent.MEMBER, (d) => sendFeed('member', d, { text: 'yayına katıldı 🏁' }));
  on(WebcastEvent.LIKE, (d) => {
    const n = Number(d.likeCount ?? d.count ?? 1) || 1;
    S.likes += n;
    sendFeed('like', d, { text: `${n} beğeni gönderdi ❤️`, count: n });
  });
  on(WebcastEvent.FOLLOW, (d) => sendFeed('follow', d, { text: 'takip etti ➕' }));
  on(WebcastEvent.SHARE, (d) => sendFeed('share', d, { text: 'yayını paylaştı 🔗' }));
  on(WebcastEvent.ROOM_USER, (d) => {
    const n = Number(d.viewerCount ?? d.total ?? d.totalUser);
    if (Number.isFinite(n) && n >= 0) { S.viewers = n; broadcast({ type: 'viewers', count: n }); }
  });
  on(WebcastEvent.GIFT, (d) => {
    if (!giftLib.shouldProcess(d)) return; // seri hediyeler: sadece son olay
    const g = d.gift || {}, gd = d.giftDetails || {}, ex = d.extendedGiftInfo || {};
    const name = String(gd.giftName || g.name || ex.name || 'Hediye');
    const diamonds = Number(gd.diamondCount ?? g.diamondCount ?? ex.diamond_count ?? ex.diamondCount ?? 1) || 1;
    const count = Math.max(1, Number(d.repeatCount) || 1);
    const icon = GIFT_ICONS[name.toLocaleLowerCase('tr')] || '🎁';
    const image = imageOf(g.image) || imageOf(ex.image) || imageOf(gd.giftImage);
    const id = String(d.giftId || g.id || gd.id || '');
    const u = userOf(d);
    console.log(`[Hediye] ${u ? u.nick : '?'} → ${name} (id ${id || '-'}) ${diamonds} jeton ×${count}`);
    handleGift(u, { name, id, diamonds, count, icon, image });
  });
}

function retry(gen, ms) {
  clearTimeout(live.timer);
  live.timer = setTimeout(() => tryConnect(gen), ms);
}

function newConn(gen) {
  const c = new lib.TikTokLiveConnection(live.username, {
    enableExtendedGiftInfo: false,
    processInitialData: false,
    ...(config.signApiKey ? { signApiKey: config.signApiKey } : {}),
  });
  attach(c, gen);
  return c;
}

async function tryConnect(gen) {
  if (gen !== live.gen) return;
  const old = live.conn;
  if (old) { live.conn = null; old.disconnect().catch(() => {}); }
  const conn = live.conn = newConn(gen);
  live.ended = false;
  let isLive = null;
  try { isLive = await conn.fetchIsLive(); } catch { isLive = null; }
  if (gen !== live.gen || conn !== live.conn) return;
  if (isLive === false) {
    setStatus('waiting', `@${live.username} şu an yayında değil. Yayın açılınca otomatik bağlanacak (30 sn'de bir kontrol).`);
    retry(gen, 30000);
    return;
  }
  setStatus('connecting', `@${live.username} yayınına bağlanılıyor…`);
  try {
    await conn.connect();
    if (gen !== live.gen || conn !== live.conn) { conn.disconnect().catch(() => {}); return; }
    live.connectedAt = Date.now();
    setStatus('live', `@${live.username} canlı yayınına bağlandı`);
  } catch (err) {
    if (gen !== live.gen || conn !== live.conn) return;
    const msg = String((err && err.message) || err);
    const offline = (lib.UserOfflineError && err instanceof lib.UserOfflineError) || /offline|not live|isn't online|not online/i.test(msg);
    if (/rate.?limit|too many/i.test(msg)) {
      setStatus('error', 'TikTok bağlantı servisinin (Euler) saatlik bağlantı sınırı doldu. 10 dk sonra tekrar denenecek.');
      retry(gen, 10 * 60000);
      return;
    }
    if (offline) setStatus('waiting', `@${live.username} şu an yayında değil. Yayın açılınca otomatik bağlanacak (30 sn'de bir kontrol).`);
    else setStatus('error', `Bağlanamadı: ${msg.slice(0, 160)} — 45 sn sonra tekrar denenecek.`);
    retry(gen, offline ? 30000 : 45000);
  }
}

async function disconnectTikTok() {
  live.gen++;
  clearTimeout(live.timer);
  const c = live.conn;
  live.conn = null;
  if (c) { try { await c.disconnect(); } catch {} }
}

async function connectTikTok(username) {
  username = String(username || '').trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?tiktok\.com\/@?/, '').replace(/\/.*$/, '');
  await disconnectTikTok();
  if (!username) { setStatus('idle', 'Bağlı değil'); return; }
  await loadLib();
  const gen = live.gen;
  live.username = username;
  config.username = username; saveConfig();
  tryConnect(gen);
}

// ---------- ayarlar dosyası ----------
const CONFIG_FILE = path.join(__dirname, 'ayarlar.json');
const config = { username: '', signApiKey: '' };
try { Object.assign(config, JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'))); } catch {}
if (process.env.EULER_API_KEY) config.signApiKey = process.env.EULER_API_KEY;
if (process.argv[2]) config.username = process.argv[2].replace(/^@/, '');
const saveConfig = () => { try { fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2)); } catch {} };

// ---------- HTTP ----------
function readJson(req) {
  return new Promise((resolve) => {
    let b = '';
    req.on('data', (c) => { b += c; if (b.length > 1e5) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(b || '{}')); } catch { resolve(null); } });
  });
}
const json = (res, obj, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); };
function apiError(code, message) { const e = new Error(message); e.code = code; return e; }

function serveFile(req, res, file) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('404'); }
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    if (m) {
      const a = m[1] ? +m[1] : 0, b = m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
      if (a > b) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
      res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${a}-${b}/${st.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1, 'Cache-Control': 'no-cache' });
      return fs.createReadStream(file, { start: a, end: b }).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
}

function validateSettings(patch) {
  const out = {};
  // Aralık dışı değer REDDEDİLİR (sessizce kırpılmaz)
  const num = (v, a, b) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < a || n > b) return null;
    return n;
  };
  const req = (v, a, b, name) => { const r = num(v, a, b); if (r == null) throw apiError(400, `${name} ${a}-${b} arası olmalı`); return r; };
  if ('raceDuration' in patch) out.raceDuration = req(patch.raceDuration, 5, 3600, 'raceDuration');
  if ('prepSeconds' in patch) out.prepSeconds = req(patch.prepSeconds, 0, 600, 'prepSeconds');
  if ('countdownSeconds' in patch) out.countdownSeconds = req(patch.countdownSeconds, 0, 30, 'countdownSeconds');
  if ('supportCooldown' in patch) out.supportCooldown = req(patch.supportCooldown, 0, 60, 'supportCooldown');
  if ('speedScale' in patch) out.speedScale = req(patch.speedScale, 0.25, 8, 'speedScale');
  if ('animSpeed' in patch) out.animSpeed = req(patch.animSpeed, 0.25, 4, 'animSpeed');
  if ('distance' in patch) out.distance = req(patch.distance, 100, 100000, 'distance');
  if ('baseSpeed' in patch) out.baseSpeed = req(patch.baseSpeed, 1, 60, 'baseSpeed');
  if ('drawSpeed' in patch) { if (!['normal', 'fast'].includes(patch.drawSpeed)) throw apiError(400, 'drawSpeed normal|fast'); out.drawSpeed = patch.drawSpeed; }
  for (const k of ['pendingSupport', 'thirdPlace', 'autoAdvance', 'sound', 'showLeaderboard', 'broadcastMode', 'turboEnabled', 'demo']) {
    if (k in patch) { if (typeof patch[k] !== 'boolean') throw apiError(400, k + ' boolean olmalı'); out[k] = patch[k]; }
  }
  return out;
}

function requireDrawConfirmed() {
  if (!S.drawConfirmed) throw apiError(409, 'Kura onaylanmadan yarış başlatılamaz');
}
function requireCurrentRace() {
  requireDrawConfirmed();
  if (!S.currentRaceKey) throw apiError(409, 'Sıradaki yarış yok (aşama tamamlanmış olabilir)');
  return S.currentRaceKey;
}

const server = http.createServer(async (req, res) => {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { p = '/'; }

  try {
    // ---- SSE ----
    if (p === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify({ type: 'status', status })}\n\n`);
      res.write(`data: ${JSON.stringify({ type: 'state', state: publicState() })}\n\n`);
      if (races.get(S.currentRaceKey)) res.write(`data: ${JSON.stringify({ type: 'race', race: raceLib.snapshot(races.get(S.currentRaceKey)) })}\n\n`);
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }

    if (p === '/api/status') return json(res, { status, savedUsername: config.username, phase: S.phase });
    if (p === '/api/connect' && req.method === 'POST') {
      const body = await readJson(req);
      connectTikTok(body && body.username).catch((e) => setStatus('error', 'Bağlanamadı: ' + e.message));
      return json(res, { ok: true });
    }
    if (p === '/api/disconnect' && req.method === 'POST') {
      await disconnectTikTok();
      config.username = ''; saveConfig();
      setStatus('idle', 'Bağlantı kesildi');
      return json(res, { ok: true });
    }

    // ---- veri ----
    if (p === '/api/game/state') return json(res, { ok: true, state: publicState() });
    if (p === '/api/cities') return json(res, { ok: true, iller: cityIndex.cities });
    if (p === '/api/tournament') {
      return json(res, {
        ok: true, tournamentId: S.tournamentId, createdAt: S.createdAt, phase: S.phase,
        phaseLabel: PHASE_LABELS[S.phase], drawConfirmed: S.drawConfirmed,
        groups: S.groups, qualified: S.qualified, bracket: tourLib.describe(S.bracket),
        champion: S.champion, runnerUp: S.runnerUp, third: S.third, results: S.results, settings,
      });
    }
    if (p === '/api/groups') {
      const out = {};
      for (const h of GROUP_KEYS) {
        const key = 'group-' + h;
        out[h] = {
          harf: h, kapasite: CAPS[h],
          takimlar: (S.groups[h] || []).map((pl) => { const c = cityIndex.byPlate.get(pl); return { plate: pl, name: c ? c.name : pl, color: c ? c.color : '#888' }; }),
          yaris: S.results[key] ? { winner: S.results[key].winner, confirmed: S.results[key].confirmed, results: S.results[key].results } : null,
          yukselen: S.qualified[h] || [],
        };
      }
      return json(res, { ok: true, groups: out });
    }
    if (p === '/api/leaderboard') {
      const race = races.get(S.currentRaceKey);
      return json(res, {
        ok: true,
        race: race ? raceLib.snapshot(race) : null,
        stats: statsSummary(),
      });
    }
    if (p === '/api/history') return json(res, { ok: true, history: S.history.slice(-100).reverse() });

    if (p === '/api/rules') {
      try {
        const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'hediyeler.json'), 'utf8'));
        return json(res, data);
      } catch (e) { return json(res, { hediyeTurleri: giftCfg.types, hata: e.message }); }
    }

    // ---- turnuva ----
    if (p === '/api/tournament/create' && req.method === 'POST') {
      const b = (await readJson(req)) || {};
      if (!b.confirm) return json(res, { ok: false, error: 'Yeni turnuva için { "confirm": true } gönderin' }, 409);
      resetDraw(true);
      return json(res, { ok: true, state: publicState() });
    }
    if (p === '/api/draw/start' && req.method === 'POST') { startDraw(); return json(res, { ok: true, draw: S.draw.status }); }
    if (p === '/api/draw/pause' && req.method === 'POST') { pauseDraw(); return json(res, { ok: true, draw: S.draw.status }); }
    if (p === '/api/draw/resume' && req.method === 'POST') { resumeDraw(); return json(res, { ok: true, draw: S.draw.status }); }
    if (p === '/api/draw/skip' && req.method === 'POST') { skipDraw(); return json(res, { ok: true, draw: S.draw.status, groups: S.draw.groups }); }
    if (p === '/api/draw/confirm' && req.method === 'POST') { confirmDraw(); return json(res, { ok: true, phase: S.phase }); }
    if (p === '/api/draw/reset' && req.method === 'POST') {
      const b = (await readJson(req)) || {};
      resetDraw(!!b.confirm);
      return json(res, { ok: true, state: publicState() });
    }

    // ---- yarış ----
    if (p === '/api/race/start' && req.method === 'POST') {
      const key = requireCurrentRace();
      const race = ensureRace(key);
      if (!race) throw apiError(409, 'Yarış oluşturulamadı');
      if (race.status !== 'ready') throw apiError(409, 'Yarış zaten başladı: ' + race.status);
      flushPending(race);
      raceLib.start(race);
      broadcast({ type: 'race', race: raceLib.snapshot(race) });
      broadcastState();
      return json(res, { ok: true, key, status: race.status });
    }
    if (p === '/api/race/pause' && req.method === 'POST') {
      const race = races.get(S.currentRaceKey);
      if (!race) throw apiError(409, 'Aktif yarış yok');
      if (!raceLib.pause(race)) throw apiError(409, 'Yarış duraklatılamaz: ' + race.status);
      broadcast({ type: 'race', race: raceLib.snapshot(race) });
      return json(res, { ok: true, status: race.status });
    }
    if (p === '/api/race/resume' && req.method === 'POST') {
      const race = races.get(S.currentRaceKey);
      if (!race) throw apiError(409, 'Aktif yarış yok');
      if (!raceLib.resume(race)) throw apiError(409, 'Yarış devam edemiyor: ' + race.status);
      broadcast({ type: 'race', race: raceLib.snapshot(race) });
      return json(res, { ok: true, status: race.status });
    }
    if (p === '/api/race/restart' && req.method === 'POST') {
      const key = requireCurrentRace();
      races.delete(key);
      delete S.results[key];
      const race = ensureRace(key);
      flushPending(race);
      raceLib.start(race);
      broadcast({ type: 'race', race: raceLib.snapshot(race) });
      broadcastState();
      return json(res, { ok: true, key, status: race.status });
    }
    if (p === '/api/race/confirm' && req.method === 'POST') {
      const b = (await readJson(req)) || {};
      const key = b.key || S.currentRaceKey;
      if (!key) throw apiError(409, 'Onaylanacak yarış yok');
      if (!S.results[key]) throw apiError(409, 'Yarış henüz bitmedi');
      confirmRace(key);
      return json(res, { ok: true, key, phase: S.phase, currentRaceKey: S.currentRaceKey });
    }
    if (p === '/api/tournament/next' && req.method === 'POST') {
      // Sonraki yarışı hazır duruma getir (sıradaki grubu/maçı seç)
      if (!S.drawConfirmed) throw apiError(409, 'Kura onaylanmadı');
      const key = nextPendingKey();
      if (!key) throw apiError(409, 'Sıradaki yarış yok');
      S.currentRaceKey = key;
      const race = ensureRace(key);
      persist(true);
      broadcastState();
      return json(res, { ok: true, key, status: race ? race.status : 'ready' });
    }

    // ---- demo ----
    if (p === '/api/demo/comment' && req.method === 'POST') {
      const b = (await readJson(req)) || {};
      const user = { id: String((b.user && b.user.id) || 'demo_' + String(b.user && b.user.nick || 'misafir')).slice(0, 40), nick: String((b.user && b.user.nick) || 'Misafir').slice(0, 24) };
      const out = handleChat(user, b.text) || { ok: false, reason: 'İşlenemedi' };
      return json(res, out);
    }
    if (p === '/api/demo/gift' && req.method === 'POST') {
      const b = (await readJson(req)) || {};
      const user = { id: String((b.user && b.user.id) || 'demo_' + String(b.user && b.user.nick || 'misafir')).slice(0, 40), nick: String((b.user && b.user.nick) || 'Misafir').slice(0, 24) };
      const g = b.gift || {};
      const out = handleGift(user, {
        name: String(g.name || 'Hediye').slice(0, 40),
        id: String(g.id || '').slice(0, 20),
        diamonds: Math.max(1, Number(g.diamonds) || 1),
        count: Math.max(1, Math.min(999, Number(g.count) || 1)),
        icon: String(g.icon || '🎁').slice(0, 8),
        image: /^https:\/\//.test(g.image || '') ? String(g.image).slice(0, 300) : '',
      }) || { ok: false, reason: 'İşlenemedi' };
      return json(res, out);
    }

    // ---- ayarlar ----
    if (p === '/api/settings') {
      if (req.method === 'POST') {
        const b = (await readJson(req));
        if (!b || typeof b !== 'object') throw apiError(400, 'Geçersiz gövde');
        const patch = validateSettings(b);
        Object.assign(settings, patch);
        // çekiliş hızı değiştiyse çalışan zamanlayıcıyı anında yenile
        if ('drawSpeed' in patch && S.draw.status === 'running') startDrawTimer();
        // çalışan yarışa anında uygula (süre/scale)
        const race = races.get(S.currentRaceKey);
        if (race && race.status !== 'finished') {
          race.settings.raceDuration = settings.raceDuration;
          race.settings.speedScale = settings.speedScale;
          race.settings.prepSeconds = settings.prepSeconds;
          race.settings.countdownSeconds = settings.countdownSeconds;
          race.settings.baseSpeed = settings.baseSpeed;
        }
        persist(true);
        broadcastState();
        return json(res, { ok: true, settings });
      }
      return json(res, { ok: true, settings });
    }

    // ---- statik ----
    if (p === '/') p = '/index.html';
    const file = path.normalize(path.join(ROOT, p));
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
    return serveFile(req, res, file);
  } catch (e) {
    const code = e.code && Number.isInteger(e.code) ? e.code : 500;
    if (code === 500) console.error('[api]', p, e);
    return json(res, { ok: false, error: e.message || 'Sunucu hatası' }, code);
  }
});

// ---------- başlat ----------
function start(port = PORT, host = HOST) {
  return new Promise((resolve, reject) => {
    // sunucu yeniden başlatıldıysa yarım kalan çekiliş kaldığı yerden sürsün
    if (S.draw && S.draw.status === 'running') startDrawTimer();
    server.once('error', (e) => {
      if (e.code === 'EADDRINUSE') {
        console.log(`\n  ✅ Sunucu zaten açık: http://localhost:${port}\n`);
        resolve(server);
        return;
      }
      reject(e);
    });
    server.listen(port, host, () => {
      console.log('');
      console.log('  🏁 BAS GAZA — 81 İL TÜRKİYE ŞAMPİYONASI');
      console.log(`  🎛️  Kontrol paneli:   http://localhost:${port}/`);
      console.log(`  🎬  Yayın sahnesi:    http://localhost:${port}/?clean`);
      console.log(`  🌐  Yerel arayüz:     http://${host}:${port}/  (dış ağ kapalı)\n`);
      resolve(server);
    });
  });
}

if (require.main === module) {
  start().then(() => {
    if (config.username) connectTikTok(config.username).catch(() => {});
  }).catch((e) => { console.error(e); process.exit(1); });
  const bye = () => { stopDrawTimer(); store.flush(); process.exit(0); };
  process.on('SIGINT', bye);
  process.on('SIGTERM', bye);
  process.on('exit', () => store.flush());
}

module.exports = { start, server, publicState, getState: () => S, getSettings: () => settings };
