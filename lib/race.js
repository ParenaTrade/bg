// BAS GAZA — yarış simülasyon motoru (sunucu tarafı, otoriter).
// Tüm arabalar eşit taban hızla başlar; destekler kısa süreli hız ivmesi verir.
// Yarış mesafesi yalnızca burada ilerler; kazanan gerçek bitiş çizgisini geçen ilk arabadır.
const GROUP_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

const DEFAULTS = {
  distance: 1000,          // yarış mesafesi (birim)
  baseSpeed: 6.4,          // her arabanın eşit başlangıç hızı
  maxBoost: 3.4,           // destek ivmesi üst sınırı
  supportBoost: 1.4,       // geçerli her destek için kazanılan ivme
  supportDecay: 2.6,       // ivmenin yarılanma süresi (sn)
  supportScore: 10,        // destek başına puan
  comboWindow: 4,          // kombo penceresi (sn)
  comboMax: 12,            // kombo üst sınırı
  comboBonus: 1.2,         // kombo başına ek ivme
  turboMax: 6.5,           // turbo ivmesi üst sınırı
  raceDuration: 180,       // varsayılan yarış süresi (sn)
  prepSeconds: 15,         // hazırlık süresi
  countdownSeconds: 5,     // 5-4-3-2-1 geri sayım
  finishGrace: 12,         // ilk araba bitince geri kalanlara tanınan süre
  speedScale: 1,           // genel hız çarpanı (admin ayarı)
};

function makeSettings(over) {
  const s = { ...DEFAULTS, ...(over || {}) };
  s.distance = clampNum(s.distance, 100, 100000, DEFAULTS.distance);
  s.baseSpeed = clampNum(s.baseSpeed, 1, 60, DEFAULTS.baseSpeed);
  s.maxBoost = clampNum(s.maxBoost, 0, 30, DEFAULTS.maxBoost);
  s.raceDuration = clampNum(s.raceDuration, 5, 3600, DEFAULTS.raceDuration);
  s.prepSeconds = clampNum(s.prepSeconds, 0, 600, DEFAULTS.prepSeconds);
  s.countdownSeconds = clampNum(s.countdownSeconds, 0, 30, DEFAULTS.countdownSeconds);
  s.speedScale = clampNum(s.speedScale, 0.25, 8, 1);
  return s;
}
function clampNum(v, a, b, d) {
  const n = Number(v);
  if (!Number.isFinite(n)) return d;
  return Math.min(b, Math.max(a, n));
}

let seq = 0;

// racers: [{ plate, name, color, accent }]  |  settings: makeSettings sonucu
function createRace({ key, type, label, racers, settings }) {
  const st = makeSettings(settings);
  const cars = racers.map((c, i) => ({
    plate: String(c.plate),
    name: c.name,
    color: c.color || '#E63946',
    accent: c.accent || '#FFD166',
    lane: i,
    dist: 0,
    speed: 0,
    boost: 0,
    turboT: 0,
    turboAmt: 0,
    score: 0,
    support: 0,
    supporters: new Set(),
    combo: 0,
    comboT: -99,
    lastUser: null,
    finishT: null,
    wob: (i * 2.399963) % (Math.PI * 2),
    rank: 0,
  }));
  return {
    id: 'race-' + (++seq) + '-' + Date.now().toString(36),
    key,
    type,                       // 'group' | 'ko' | 'bronze'
    label,                      // "A GRUBU" / "SON 32 - 1. MAÇ" ...
    status: 'ready',            // ready | prep | countdown | running | finished
    cars,
    settings: st,
    t: 0,                       // yarış saati (çalışma süresi)
    prepT: st.prepSeconds,
    countT: st.countdownSeconds,
    lastCount: null,
    firstFinishT: null,
    results: [],
    winner: null,
    runnerUp: null,
    createdAt: Date.now(),
    startedAt: null,
    finishedAt: null,
    notes: [],
  };
}

function findCar(race, plate) {
  return race.cars.find((c) => c.plate === String(plate)) || null;
}

// Geçerli destek: puan + kısa süreli ivme + kombo
function applySupport(race, plate, user, opts = {}) {
  if (race.status !== 'running') return { ok: false, reason: 'yarış çalışmıyor' };
  const car = findCar(race, plate);
  if (!car) return { ok: false, reason: 'bu yarışta yok' };
  const st = race.settings;
  const uid = String((user && user.id) || opts.userId || '');

  car.support += 1;
  if (uid) car.supporters.add(uid);
  car.score += st.supportScore;

  // kombo: farklı kullanıcılardan art arda gelen destekler
  const sinceCombo = race.t - car.comboT;
  if (uid && uid === car.lastUser) car.combo = Math.min(st.comboMax, car.combo + 1);
  else if (sinceCombo <= st.comboWindow) car.combo = Math.min(st.comboMax, car.combo + 1);
  else car.combo = 1;
  car.comboT = race.t;
  car.lastUser = uid || car.lastUser;

  const comboExtra = Math.min(st.comboBonus, (car.combo - 1) * 0.12);
  const gained = st.supportBoost + comboExtra;
  car.boost = Math.min(st.maxBoost, car.boost + gained);

  return { ok: true, car, gained, combo: car.combo };
}

// Hediye tur turbo / süper turbo / roket
function applyBoost(race, plate, user, boost) {
  if (race.status !== 'running' && race.status !== 'countdown' && race.status !== 'prep') {
    return { ok: false, reason: 'yarışta değil' };
  }
  const car = findCar(race, plate);
  if (!car) return { ok: false, reason: 'bu yarışta yok' };
  const st = race.settings;
  const amt = Math.min(st.turboMax, Number(boost.hiz) || 0);
  if (amt <= 0) return { ok: false, reason: 'geçersiz güç' };
  const sure = Math.max(0.5, Number(boost.sure) || 4);
  car.turboAmt = Math.max(car.turboAmt, amt);
  car.turboT = Math.max(car.turboT, sure);
  car.boost = Math.min(st.maxBoost, car.boost + amt * 0.35);
  if (user && user.id) car.supporters.add(String(user.id));
  car.score += Math.round(amt * 8);
  return { ok: true, car, amt, sure };
}

function rankOf(race) {
  const order = [...race.cars].sort((a, b) => {
    if (a.finishT != null && b.finishT != null) return a.finishT - b.finishT;
    if (a.finishT != null) return -1;
    if (b.finishT != null) return 1;
    if (b.dist !== a.dist) return b.dist - a.dist;
    return a.lane - b.lane;
  });
  order.forEach((c, i) => { c.rank = i + 1; });
  return order;
}

// Simülasyon adımı. Dönüş: olay listesi (SSE için).
function step(race, dt) {
  const ev = [];
  if (!race || dt <= 0) return ev;
  const st = race.settings;
  const dtn = Math.min(dt, 0.25); // sekme sonrası sıçramayı sınırla

  if (race.status === 'prep') {
    race.prepT -= dtn;
    if (race.prepT <= 0) {
      race.status = 'countdown';
      race.countT = st.countdownSeconds;
      ev.push({ kind: 'phase', phase: 'countdown' });
    }
    return ev;
  }

  if (race.status === 'countdown') {
    const before = Math.ceil(race.countT);
    race.countT -= dtn;
    const after = Math.ceil(race.countT);
    if (after !== before && after > 0) ev.push({ kind: 'count', n: after });
    if (race.countT <= 0) {
      race.status = 'running';
      race.startedAt = Date.now();
      race.t = 0;
      for (const c of race.cars) c.speed = st.baseSpeed * st.speedScale;
      ev.push({ kind: 'phase', phase: 'go' });
      ev.push({ kind: 'count', n: 0 });
    }
    return ev;
  }

  if (race.status !== 'running') return ev;

  const prevT = race.t;
  race.t += dtn;
  const t = race.t;
  const D = st.distance;

  for (const c of race.cars) {
    // ivme sönümü
    if (c.boost > 0) c.boost *= Math.exp(-dtn / st.supportDecay);
    if (c.boost < 0.001) c.boost = 0;
    if (c.turboT > 0) {
      c.turboT -= dtn;
      if (c.turboT <= 0) { c.turboT = 0; c.turboAmt = 0; }
    }
    const target = (st.baseSpeed + c.boost + (c.turboT > 0 ? c.turboAmt : 0)) * st.speedScale;
    c.speed += (target - c.speed) * Math.min(1, dtn * 3.5);

    const prevDist = c.dist;
    // çok hafif dalgalanma: araçlar birbirine tam kilitlenmez (taban hız eşit kalır)
    const wob = Math.sin(t * 1.7 + c.wob) * 0.12 * st.speedScale;
    c.dist = prevDist + (c.speed + wob) * dtn;

    if (c.finishT == null && prevDist < D && c.dist >= D) {
      const frac = (D - prevDist) / Math.max(1e-6, c.dist - prevDist);
      c.finishT = prevT + frac * dtn;
      if (race.firstFinishT == null) {
        race.firstFinishT = c.finishT;
        ev.push({ kind: 'firstFinish', plate: c.plate, name: c.name, t: c.finishT });
      }
      ev.push({ kind: 'carFinish', plate: c.plate, name: c.name, rank: 0, t: c.finishT });
    }
  }

  const allDone = race.cars.every((c) => c.finishT != null);
  const graceOver = race.firstFinishT != null && t >= race.firstFinishT + st.finishGrace;
  const timeUp = t >= st.raceDuration;

  if (allDone || graceOver || timeUp) {
    finishRace(race, timeUp && race.firstFinishT == null ? 'süre doldu' : 'bitiş');
    ev.push({ kind: 'finished', results: race.results });
  } else {
    rankOf(race);
  }
  return ev;
}

function finishRace(race, reason) {
  if (race.status === 'finished') return race.results;
  race.status = 'finished';
  race.finishedAt = Date.now();

  const order = rankOf(race);
  race.results = order.map((c, i) => ({
    pos: i + 1,
    plate: c.plate,
    name: c.name,
    color: c.color,
    finishT: c.finishT,
    dist: Math.round(c.dist * 10) / 10,
    score: c.score,
    support: c.support,
    supporters: c.supporters.size,
    finished: c.finishT != null,
  }));
  race.winner = race.results[0] ? race.results[0].plate : null;
  race.runnerUp = race.results[1] ? race.results[1].plate : null;
  race.reason = reason;
  return race.results;
}

// Hızlı ilerletme (test / "yarışı hızlandır"): bitene kadar adımla
function runToEnd(race, maxSteps = 200000, dt = 0.1) {
  let n = 0;
  while (race.status !== 'finished' && n++ < maxSteps) step(race, dt);
  return race.results;
}

function start(race) {
  if (race.status !== 'ready') return false;
  race.status = race.settings.prepSeconds > 0 ? 'prep' : 'countdown';
  race.prepT = race.settings.prepSeconds;
  race.countT = race.settings.countdownSeconds;
  return true;
}

function pause(race) {
  if (race.status === 'running' || race.status === 'countdown' || race.status === 'prep') {
    race.prevStatus = race.status;
    race.status = 'paused';
    return true;
  }
  return false;
}
function resume(race) {
  if (race.status === 'paused') {
    race.status = race.prevStatus || 'running';
    return true;
  }
  return false;
}

// SSE için kısa anlık görüntü
function snapshot(race) {
  return {
    id: race.id,
    key: race.key,
    type: race.type,
    label: race.label,
    status: race.status,
    t: Math.round(race.t * 10) / 10,
    prepT: Math.round(race.prepT * 10) / 10,
    countT: Math.round(race.countT * 10) / 10,
    distance: race.settings.distance,
    duration: race.settings.raceDuration,
    winner: race.winner,
    results: race.results,
    cars: race.cars.map((c) => ({
      p: c.plate,
      n: c.name,
      c: c.color,
      a: c.accent,
      lane: c.lane,
      d: Math.round(c.dist * 10) / 10,
      s: Math.round(c.speed * 100) / 100,
      b: Math.round(c.boost * 100) / 100,
      tt: Math.round(c.turboT * 10) / 10,
      sc: c.score,
      sup: c.support,
      pc: c.supporters.size,
      combo: c.combo,
      ft: c.finishT == null ? null : Math.round(c.finishT * 100) / 100,
      r: c.rank,
    })),
  };
}

function groupCapacitiesOk(groups) {
  const need = { A: 10, B: 10, C: 10, D: 10, E: 10, F: 10, G: 10, H: 11 };
  for (const h of GROUP_LETTERS) if (!groups[h] || groups[h].length !== need[h]) return false;
  return true;
}

module.exports = {
  DEFAULTS, makeSettings, createRace, findCar, applySupport, applyBoost,
  step, finishRace, runToEnd, start, pause, resume, snapshot, rankOf, groupCapacitiesOk,
};
