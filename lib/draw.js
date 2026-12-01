// BAS GAZA — otomatik grup cekilisi (kura).
// Fisher-Yates shuffle + A->H kapasite sirasiyla yerlestirme.
// Sira bir kez uretilir; animasyon sadece sirayi oynatir. Animasyon hizi veya
// "atla" islemi algoritmayi DEGISTIRMEZ, ayni sonucu daha hizli verir.
const crypto = require('crypto');
const { GROUP_LETTERS } = require('./cities');

function newSeed() {
  return crypto.randomBytes(8).toString('hex');
}

// mulberry32: hizli, tekrarlanabilir, adil dagilimli PRNG
function rngFromSeed(seedHex) {
  let a = parseInt(String(seedHex).slice(0, 8), 16) >>> 0;
  if (!Number.isFinite(a)) a = 0x9e3779b9;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fisher-Yates: 01..81 plakasini karistir
function shuffledPlates(seed, count = 81) {
  const rnd = rngFromSeed(seed);
  const arr = [];
  for (let i = 1; i <= count; i++) arr.push(String(i).padStart(2, '0'));
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
  return arr;
}

// Karistirilmis sirayi kapasitelere gore gruplara yerlestir.
// Donus: { order: [plaka...], groups: {A:[plaka...], ...}, steps: [{plate, group, index}] }
function planDraw(seed, capacities) {
  const order = shuffledPlates(seed, 81);
  const groups = {};
  for (const h of GROUP_LETTERS) groups[h] = [];
  const caps = capacities || {};
  const steps = [];

  let gi = 0;
  for (const plate of order) {
    while (gi < GROUP_LETTERS.length && groups[GROUP_LETTERS[gi]].length >= (caps[GROUP_LETTERS[gi]] || 0)) gi++;
    const harf = GROUP_LETTERS[Math.min(gi, GROUP_LETTERS.length - 1)];
    groups[harf].push(plate);
    steps.push({ plate, group: harf, index: groups[harf].length - 1 });
  }

  // Dogrulama: toplam 81, yinelenen yok, kapasiteler saglanmis
  const seen = new Set();
  let total = 0;
  for (const h of GROUP_LETTERS) {
    for (const p of groups[h]) {
      if (seen.has(p)) throw new Error('Kura yinelemesi: ' + p);
      seen.add(p);
      total++;
      if (groups[h].length > (caps[h] || 0)) throw new Error(h + ' grubu kapasite asimi');
    }
  }
  if (total !== 81) throw new Error('Kura toplami 81 olmali: ' + total);

  return { seed, order, groups, steps };
}

// Kura durumu: adim adim ilerler. Ayni seed + ayni index -> ayni sonuc (sayfa yenilense de korunur).
function createDrawState(plan) {
  return {
    seed: plan.seed,
    order: plan.order,
    steps: plan.steps,
    index: 0,                 // kac sehir dagitildi
    status: 'idle',           // idle | running | paused | done
    assignments: [],          // { plate, group, index }
    groups: emptyGroups(),
  };
}

function emptyGroups() {
  const g = {};
  for (const h of GROUP_LETTERS) g[h] = [];
  return g;
}

// Sradaki adimi uygula; bitti mi bak.
function stepDraw(state, capacities) {
  if (state.index >= state.steps.length) {
    state.status = 'done';
    return null;
  }
  const s = state.steps[state.index++];
  const caps = capacities || {};
  if ((state.groups[s.group] || []).length >= (caps[s.group] || 0)) {
    throw new Error('Kapasite asimi: ' + s.group);
  }
  state.groups[s.group].push(s.plate);
  state.assignments.push(s);
  if (state.index >= state.steps.length) state.status = 'done';
  return s;
}

// Kalanlari hemen dagit (animasyonu atla) — ayni sira, ayni sonuc.
function finishDraw(state, capacities) {
  let last = null;
  while (state.status !== 'done') last = stepDraw(state, capacities);
  return last;
}

// Kalanlari geri al (yeniden kura) — onaylanmis kura sifirlanamaz, onay gereklidir.
function resetDraw(state) {
  state.index = 0;
  state.status = 'idle';
  state.assignments = [];
  state.groups = emptyGroups();
}

function drawProgress(state) {
  const total = state.steps.length || 81;
  return { done: state.index, total, pct: Math.round((state.index / total) * 100) };
}

// 81 sehir tam dagitildi mi?
function isComplete(state, capacities) {
  const caps = capacities || {};
  let total = 0;
  for (const h of GROUP_LETTERS) {
    const n = (state.groups[h] || []).length;
    if (n !== (caps[h] || 0)) return false;
    total += n;
  }
  return total === 81;
}

module.exports = { newSeed, rngFromSeed, shuffledPlates, planDraw, createDrawState, stepDraw, finishDraw, resetDraw, drawProgress, isComplete, emptyGroups };
