// BAS GAZA — oyun akışı: SSE olaylarını modüllere dağıtır, ekran durumunu yönetir.
(function () {
  const BG = window.BG;

  const G = BG.game = {
    connected: false,
    lastState: null,
    notices: [],
    feed: [],
    giftLog: [],
    supportFlash: 0,     // alt şeritte "DESTek" animasyonu
    lastSupport: null,   // { plate, name, user, combo, at }
    lastGift: null,
    toast: null,
    toastT: 0,
    drawMsg: '',
    ready: false,
  };

  // ---------- SSE ----------
  G.connect = () => {
    const es = new EventSource('/api/events');
    es.onopen = () => {
      G.connected = true;
      BG.ui && BG.ui.status(true);
    };
    es.onerror = () => {
      G.connected = false;
      BG.ui && BG.ui.status(false);
    };
    es.onmessage = (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      G.onEvent(msg);
    };
    G.es = es;
  };

  G.onEvent = (msg) => {
    if (!msg || !msg.type) return;
    switch (msg.type) {
      case 'state':
        G.lastState = msg.state;
        BG.tournament.apply(msg.state);
        BG.scoring.apply(msg.state.stats);
        BG.storage.save(msg.state);
        if (msg.state.draw) BG.draw.syncState(msg.state);
        BG.ui.sync();
        break;
      case 'race':
        BG.race.apply(msg.race);
        BG.tournament.syncScreen();
        break;
      case 'draw':
        BG.draw.apply(msg.draw);
        if (msg.draw && msg.draw.status === 'done') BG.audio && BG.audio.drawDone();
        break;
      case 'support':
        onSupport(msg);
        break;
      case 'giftHit':
        onGiftHit(msg);
        break;
      case 'stats':
        BG.scoring.apply(msg.stats);
        break;
      case 'notice':
        onNotice(msg);
        break;
      case 'feed':
        if (msg.item) pushFeed(msg.item);
        break;
      case 'raceFinished':
        onRaceFinished(msg);
        break;
      case 'status':
        BG.ui.tiktok(msg.status);
        break;
      case 'viewers':
        BG.ui.viewers(msg.count);
        break;
    }
  };

  function onSupport(msg) {
    G.lastSupport = { ...msg, at: Date.now() };
    G.supportFlash = 1;
    const color = msg.color || BG.cities.colorOf(msg.plate) || '#FFD11A';
    const lane = lanePos(msg.plate);
    if (lane && !msg.pending) {
      BG.effects.spark(lane.x, lane.y, 16, color);
      BG.effects.float(lane.x, lane.y - 60, msg.combo >= 3 ? `KOMBO x${msg.combo}!` : '+DESTEK', {
        color: msg.combo >= 3 ? '#FF8A1F' : color, size: msg.combo >= 3 ? 52 : 42,
      });
    }
    BG.audio && BG.audio.support(msg.combo || 1);
    BG.ui.support(msg);
    G.toast = `${msg.user || 'İzleyici'} → ${msg.name || msg.plate} destekledi!`;
    G.toastT = 2.4;
  }

  function onGiftHit(msg) {
    G.lastGift = { ...msg, at: Date.now() };
    const lane = lanePos(msg.plate);
    const col = msg.color || BG.cities.colorOf(msg.plate) || '#FFD11A';
    if (lane) {
      const n = msg.effect === 'rocket' ? 90 : msg.effect === 'super' ? 60 : 34;
      BG.effects.spark(lane.x, lane.y, n, col, { v1: 320, size: 12 });
      BG.effects.float(lane.x, lane.y - 80, `${msg.icon || '🎁'} ${msg.etiket || 'HEDİYE'}`, {
        color: '#22D3FF', size: 46,
      });
      if (msg.effect === 'rocket' || msg.effect === 'super') {
        BG.effects.flash('rgba(34,211,255,.25)', 0.4);
        BG.effects.speedLines(14);
      }
    }
    BG.audio && BG.audio.gift(msg.effect);
    BG.ui.giftHit(msg);
    G.toast = `${msg.user || 'İzleyici'} → ${msg.name} · ${msg.gift && msg.gift.name}`;
    G.toastT = 3;
  }

  function onNotice(msg) {
    G.notices.push({ ...msg, at: Date.now() });
    if (G.notices.length > 40) G.notices.shift();
    BG.ui.notice(msg);

    if (msg.kind === 'drawDone') {
      BG.audio && BG.audio.drawDone();
      BG.effects.burst(220);
      G.toast = 'Kura tamamlandı! Sonuçları onaylayın.';
      G.toastT = 5;
    } else if (msg.kind === 'drawConfirmed') {
      BG.audio && BG.audio.fanfare();
      G.toast = 'Gruplar onaylandı — ilk yarışa hazırsınız!';
      G.toastT = 5;
    } else if (msg.kind === 'firstFinish') {
      BG.audio && BG.audio.lead();
      G.toast = `${msg.name} bitiş çizgisini geçti!`;
      G.toastT = 3;
    } else if (msg.kind === 'reject') {
      BG.audio && BG.audio.reject();
    } else if (msg.kind === 'needCity') {
      G.toast = `${msg.user} şehir seçmedi — "Destek 34" yazmalı!`;
      G.toastT = 4;
      BG.audio && BG.audio.reject();
    } else if (msg.kind === 'cooldown') {
      BG.audio && BG.audio.tick();
    }
  }

  function onRaceFinished(msg) {
    BG.audio && BG.audio.finish();
    BG.effects.burst(240, { y0: -400, y1: 200 });
    BG.effects.flash('rgba(255,209,26,.35)', 0.6);
    const win = msg.results && msg.results[0];
    G.toast = win ? `🏁 ${win.name} kazandı!` : 'Yarış bitti';
    G.toastT = 6;
    G.raceFinishedAt = Date.now();
  }

  function pushFeed(item) {
    G.feed.push(item);
    if (G.feed.length > 60) G.feed.shift();
    BG.ui.feed(item);
  }

  // Arabanın sahnedeki konumu (efekt hedefi için)
  function lanePos(plate) {
    const m = BG.race.cars.get(String(plate));
    const race = BG.race.snap;
    if (!m || !race) return null;
    const geo = BG.render && BG.render.carPos ? BG.render.carPos(m, race) : null;
    return geo || { x: 360, y: 900 };
  }

  // ---------- kare döngüsü ----------
  let last = performance.now();
  G.frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    BG.race.update(dt);
    BG.draw.update(dt);
    BG.effects.update(dt);
    if (G.toastT > 0) G.toastT = Math.max(0, G.toastT - dt);
    if (G.supportFlash > 0) G.supportFlash = Math.max(0, G.supportFlash - dt * 1.4);
    if (BG.render) BG.render.draw(dt);
    requestAnimationFrame(G.frame);
  };

  G.start = async () => {
    await BG.cities.load();
    await BG.gifts.load();
    const cached = BG.storage.load();
    if (cached) {
      BG.tournament.apply(cached);
      BG.scoring.apply(cached.stats || []);
    }
    G.connect();
    G.ready = true;
    requestAnimationFrame(G.frame);
  };
})();
