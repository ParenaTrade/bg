// BAS GAZA — kura animasyonu (istemci).
// Sunucu Fisher-Yates sırasını adım adım yollar; burada dönen kura makinesi + kart animasyonu çizilir.
(function () {
  const BG = window.BG;

  const D = BG.draw = {
    last: null,          // { plate, name, group, index }
    index: 0, total: 81,
    status: 'idle',
    groups: {},
    progress: { done: 0, total: 81, pct: 0 },
    reveal: 0,           // son seçimin açılış animasyonu (0..1)
    drum: 0,             // kura makinesi dönüşü
    shake: 0,
    history: [],         // son birkaç seçim (alt şerit)
    startedAt: 0,
  };

  D.apply = (msg) => {
    if (!msg) return;
    D.index = msg.index != null ? msg.index : D.index;
    D.total = msg.total || 81;
    D.status = msg.status || D.status;
    D.groups = msg.groups || D.groups;
    D.progress = msg.progress || D.progress;
    if (msg.last) {
      D.last = msg.last;
      D.reveal = 0;
      D.shake = 1;
      D.history.unshift(msg.last);
      if (D.history.length > 6) D.history.pop();
      BG.audio && BG.audio.drawTick();
      BG.effects.spark(BG.G.W * 0.36, 700, 14, BG.cities.colorOf(msg.last.plate) || '#FFD11A');
    }
  };

  D.syncState = (st) => {
    if (!st || !st.draw) return;
    D.index = st.draw.index;
    D.total = st.draw.total;
    D.status = st.draw.status;
    D.groups = st.draw.groups || {};
    D.progress = st.draw.progress || D.progress;
    if (st.draw.assignments && st.draw.assignments.length) {
      // sayfa yenilendiğinde daha önce çekilmiş şehirler tekrar dağıtılmasın
      const last = st.draw.assignments[st.draw.assignments.length - 1];
      if (!D.last || D.index > (D.appliedIndex || 0)) {
        const c = BG.cities.get(last.plate);
        D.last = { plate: last.plate, name: c ? c.name : last.plate, group: last.group, index: last.index };
        D.appliedIndex = D.index;
        D.history = st.draw.assignments.slice(-6).reverse().map((a) => {
          const cc = BG.cities.get(a.plate);
          return { plate: a.plate, name: cc ? cc.name : a.plate, group: a.group, index: a.index };
        });
      }
    }
    if (D.status === 'running' && !D.startedAt) D.startedAt = performance.now();
  };

  D.update = (dt) => {
    D.drum += dt * (D.status === 'running' ? 4.2 : 0.9);
    if (D.reveal < 1) D.reveal = Math.min(1, D.reveal + dt * 2.6);
    if (D.shake > 0) D.shake = Math.max(0, D.shake - dt * 2.2);
    if (D.status === 'running') {
      D._acc = (D._acc || 0) + dt;
      if (D._acc > 0.06) { D._acc = 0; BG.effects.speedLines(1); }
    }
  };

  D.capacity = (h) => (h === 'H' ? 11 : 10);
})();
