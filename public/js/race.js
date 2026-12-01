// BAS GAZA — istemci tarafı yarış aynası.
// Sunucu 10 Hz anlık görüntü yollar; burada yumuşak enterpolasyonla kare hızında gösterilir.
(function () {
  const BG = window.BG;

  const R = BG.race = {
    snap: null,
    cars: new Map(),   // plate -> { dist, target, speed, boost, turbo, ... }
    updatedAt: 0,
    countdownN: null,  // 5..1
    lastPhase: null,
  };

  R.apply = (s) => {
    if (!s) return;
    const first = !R.snap || R.snap.id !== s.id;
    if (first) {
      R.cars.clear();
      R.countdownN = null;
      R.lastPhase = null;
    }
    R.prevSnap = R.snap;
    R.snap = s;
    R.updatedAt = performance.now();

    for (const c of s.cars) {
      let m = R.cars.get(c.p);
      if (!m) {
        m = { plate: c.p, dist: c.d, target: c.d, speed: 0, wob: (BG.hash(c.p) % 1000) / 1000 * 6.28 };
        R.cars.set(c.p, m);
      }
      m.raw = c;
      m.target = c.d;
      m.speed = c.s;
      m.boost = c.b;
      m.turbo = c.tt;
      m.score = c.sc;
      m.support = c.sup;
      m.supporters = c.pc;
      m.combo = c.combo;
      m.finishT = c.ft;
      m.rank = c.r;
      m.name = c.n;
      m.color = c.c;
      m.accent = c.a;
      m.lane = c.lane;
    }
    // silinen arabalar
    const seen = new Set(s.cars.map((c) => c.p));
    for (const k of [...R.cars.keys()]) if (!seen.has(k)) R.cars.delete(k);

    // geri sayım rakamı
    if (s.status === 'countdown') {
      const n = Math.max(1, Math.ceil(s.countT));
      if (R.countdownN !== n) { R.countdownN = n; BG.audio && BG.audio.count(n); }
    } else if (R.countdownN != null && s.status === 'running') {
      R.countdownN = null;
      BG.audio && BG.audio.go();
    }
    if (s.status === 'finished' && R.lastPhase !== 'finished') {
      BG.audio && BG.audio.finish();
      BG.effects.burst(200, { y0: -300, y1: 100 });
      BG.effects.flash('rgba(255,209,26,.30)', 0.5);
    }
    R.lastPhase = s.status;
  };

  R.update = (dt) => {
    if (!R.snap) return;
    const k = Math.min(1, dt * 11);
    for (const m of R.cars.values()) {
      if (m.finishT != null) m.dist = m.target;
      else m.dist += (m.target - m.dist) * k;
    }
  };

  // Yarış bitmediyse anlık sıralama (interpolasyonlu mesafeye göre)
  R.order = () => {
    const arr = [...R.cars.values()];
    arr.sort((a, b) => {
      if (a.finishT != null && b.finishT != null) return a.finishT - b.finishT;
      if (a.finishT != null) return -1;
      if (b.finishT != null) return 1;
      if (b.dist !== a.dist) return b.dist - a.dist;
      return (a.lane || 0) - (b.lane || 0);
    });
    arr.forEach((m, i) => { m.pos = i + 1; });
    return arr;
  };

  R.leader = () => R.order()[0] || null;

  R.reset = () => { R.snap = null; R.cars.clear(); R.countdownN = null; R.lastPhase = null; };

  // Yarışta olmayan ama sıradaki takım listesi (ızgara/braket ekranları için)
  R.teamsOf = (key) => {
    const st = BG.tournament.state;
    if (!st || !key) return [];
    if (key.startsWith('group-')) return (st.groups && st.groups[key.slice(6)]) || [];
    const m = /^(r32|round32|r16|round16|qf|sf|final|bronze)-(\d+)$/.exec(key);
    if (!m) return [];
    const round = {
      r32: 'round32', round32: 'round32', r16: 'round16', round16: 'round16',
      qf: 'qf', sf: 'sf', final: 'final', bronze: 'bronze',
    }[m[1]];
    const arr = (st.bracket || []).find((b) => b.key === round);
    const mt = arr && arr.matches.find((x) => x.key === key);
    return mt ? mt.teams : [];
  };
  // uyum adı
  R.teamsOfKey = R.teamsOf;
})();
