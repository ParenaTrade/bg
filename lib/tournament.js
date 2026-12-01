// BAS GAZA — eleme turnuvası: eşleştirme kuralları ve tur ilerlemesi.
// Amaç: aynı gruptan gelen takımlar mümkün olduğunca erken karşılaşmasın.
const crypto = require('crypto');

const ROUND_LABELS = {
  round32: 'SON 32',
  round16: 'SON 16',
  qf: 'ÇEYREK FİNAL',
  sf: 'YARI FİNAL',
  final: 'BÜYÜK FİNAL',
  bronze: 'ÜÇÜNCÜLÜK YARIŞI',
};

const ROUND_ORDER = ['round32', 'round16', 'qf', 'sf', 'final'];

// Anahtar biçimi: <öneki>-<sıra>  →  r32-0, r16-3, qf-1, sf-0, final-0, bronze-0
const KEY_PREFIX = {
  r32: 'round32', round32: 'round32',
  r16: 'round16', round16: 'round16',
  qf: 'qf', sf: 'sf', final: 'final', bronze: 'bronze',
};
const PREFIX_OF = {
  round32: 'r32', round16: 'r16', qf: 'qf', sf: 'sf', final: 'final', bronze: 'bronze',
};
const KEY_RE = /^(r32|round32|r16|round16|qf|sf|final|bronze)-(\d+)$/;

// "r16-3" / "round16-3" → { roundKey: 'round16', index: 3, prefix: 'r16' }
// Geçersizse null. (Sunucu ve istemci aynı ayrıştırıcıyı kullanır.)
function parseRaceKey(key) {
  const m = KEY_RE.exec(String(key || ''));
  if (!m) return null;
  const roundKey = KEY_PREFIX[m[1]];
  if (!roundKey) return null;
  return { roundKey, index: Number(m[2]), prefix: PREFIX_OF[roundKey] };
}

function raceKey(roundKey, index) {
  const p = PREFIX_OF[roundKey];
  if (!p) throw new Error('Bilinmeyen tur: ' + roundKey);
  return p + '-' + index;
}

function rngFrom(seedHex) {
  let a = parseInt(String(seedHex || '').slice(0, 8), 16) >>> 0;
  if (!Number.isFinite(a)) a = 0x1234567;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rnd) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

function newSeed() {
  return crypto.randomBytes(8).toString('hex');
}

// Son 32 eşleşmeleri:
//  - Grup 1.'leri A..H  ↔  Grup 4.'leri H..A (ters sıra)  → aynı grup asla eşleşmez
//  - Grup 2.'leri A..H  ↔  Grup 3.'leri H..A (ters sıra)  → aynı grup asla eşleşmez
function buildRound32(qualified) {
  const G = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const w = G.map((h) => (qualified[h] || [])[0]);
  const r = G.map((h) => (qualified[h] || [])[1]);
  const t = G.map((h) => (qualified[h] || [])[2]);
  const f = G.map((h) => (qualified[h] || [])[3]);
  const rev = (a) => [...a].reverse();

  const matches = [];
  const push = (a, b) => {
    if (!a || !b) throw new Error('Son 32 için eksik takım: ' + a + ' vs ' + b);
    matches.push({
      key: raceKey('round32', matches.length),
      label: `${ROUND_LABELS.round32} · ${matches.length + 1}. MAÇ`,
      teams: [a, b],
      winner: null,
      results: null,
      confirmed: false,
    });
  };
  for (let i = 0; i < 8; i++) push(w[i], rev(f)[i]);   // 1. vs 4.
  for (let i = 0; i < 8; i++) push(r[i], rev(t)[i]);   // 2. vs 3.

  // Aynı grup eşleşmedi mi? (garanti) — kontrol edip gerekirse düzelt
  const grp = {};
  for (const h of G) for (const p of qualified[h] || []) grp[p] = h;
  for (const m of matches) {
    if (grp[m.teams[0]] === grp[m.teams[1]]) throw new Error('Son 32 aynı grup eşleşmesi: ' + m.teams.join('-'));
  }
  return matches;
}

// Sonraki turlar: aynı gruptan takımları mümkün olduğunca ayrı düşürecek eşleştirme.
// Geri izleme (backtracking) ile önce "farklı grup" ortaklıkları denenir; çözüm varsa
// garanti bulunur, yoksa en az aynı-grup eşleşmesiyle (optimal) dönülür.
function pairRound(winners, groupsByPlate, seed) {
  if (winners.length % 2 !== 0) throw new Error('Tek sayıda takım: ' + winners.length);
  const rnd = rngFrom(seed || newSeed());
  const grp = groupsByPlate || {};
  const pool = shuffle(winners, rnd);
  const N = pool.length;
  if (N === 0) return [];
  if (N === 2) return [[pool[0], pool[1]]];

  const used = new Array(N).fill(false);
  const cur = [];
  let best = null;
  let nodes = 0;
  const NODE_LIMIT = 300000;

  // adayları sırala: farklı grup önce (kararlı sonuç için rnd ile başlayan sıralama)
  function candidates(i) {
    const js = [];
    for (let j = 0; j < N; j++) if (j !== i && !used[j]) js.push(j);
    const g = grp[pool[i]];
    js.sort((a, b) => {
      const sa = g != null && grp[pool[a]] === g ? 1 : 0;
      const sb = g != null && grp[pool[b]] === g ? 1 : 0;
      if (sa !== sb) return sa - sb;
      return a - b;
    });
    return js;
  }

  function rec(sameCount) {
    if (best && best.same === 0) return;
    if (++nodes > NODE_LIMIT) return;
    let i = 0;
    while (i < N && used[i]) i++;
    if (i >= N) {
      if (!best || sameCount < best.same) best = { pairs: cur.map((p) => [p[0], p[1]]), same: sameCount };
      return;
    }
    used[i] = true;
    for (const j of candidates(i)) {
      const g = grp[pool[i]];
      const same = g != null && g === grp[pool[j]];
      if (same && best && best.same === 0) break;
      used[j] = true;
      cur.push([pool[i], pool[j]]);
      rec(sameCount + (same ? 1 : 0));
      cur.pop();
      used[j] = false;
      if (best && best.same === 0) break;
    }
    used[i] = false;
  }

  rec(0);

  if (best) return best.pairs;
  // güvenlik ağı: node sınırına takıldıysa basit sıralı eşleşme
  const rest = [...pool];
  const fallback = [];
  while (rest.length) {
    const a = rest.shift();
    if (rest.length) fallback.push([a, rest.shift()]);
  }
  return fallback;
}

function makeMatches(roundKey, pairs) {
  if (!Array.isArray(pairs)) throw new Error(roundKey + ' eşleşmeleri üretilemedi');
  return pairs.map((p, i) => ({
    key: raceKey(roundKey, i),
    label: `${ROUND_LABELS[roundKey]} · ${i + 1}. MAÇ`,
    teams: [p[0], p[1]],
    winner: null,
    results: null,
    confirmed: false,
  }));
}

// Tur tamamlandı mı? (tüm maçlar onaylanmış)
function roundComplete(round) {
  return Array.isArray(round) && round.length > 0 && round.every((m) => m.confirmed && m.winner);
}

// Turdaki kazananlar (maç sırasıyla)
function roundWinners(round) {
  return round.map((m) => m.winner).filter(Boolean);
}

function nextRoundKey(cur) {
  const i = ROUND_ORDER.indexOf(cur);
  return i >= 0 && i < ROUND_ORDER.length - 1 ? ROUND_ORDER[i + 1] : null;
}

function buildRound(roundKey, teams, groupsByPlate, seed) {
  if (roundKey === 'round32') return buildRound32(teams); // teams: qualified map
  const pairs = pairRound(teams, groupsByPlate, seed);
  return makeMatches(roundKey, pairs);
}

// Turnuva tablosu özeti (panel + sahne için)
function describe(bracket) {
  const out = [];
  for (const k of ROUND_ORDER) {
    const r = bracket.rounds[k];
    if (!r) continue;
    out.push({
      key: k,
      label: ROUND_LABELS[k],
      count: r.length,
      done: roundComplete(r),
      matches: r.map((m) => ({ key: m.key, label: m.label, teams: m.teams, winner: m.winner, confirmed: m.confirmed })),
    });
  }
  return out;
}

module.exports = {
  ROUND_LABELS, ROUND_ORDER, KEY_PREFIX, PREFIX_OF, parseRaceKey, raceKey,
  newSeed, shuffle, rngFrom,
  buildRound32, pairRound, makeMatches, buildRound,
  roundComplete, roundWinners, nextRoundKey, describe,
};
