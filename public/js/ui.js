// BAS GAZA — kontrol paneli arayüzü: düğmeler, ayarlar, akış listeleri.
(function () {
  const BG = window.BG;

  const UI = BG.ui = {
    lastPhase: null,
    lastKey: null,
  };

  const $ = (id) => document.getElementById(id);
  const post = async (path, body) => {
    try {
      const r = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {}),
      });
      const j = await r.json().catch(() => ({ ok: false, error: 'JSON hatası' }));
      if (!j.ok && j.error) toastErr(j.error);
      return j;
    } catch (e) { toastErr('Sunucuya ulaşılamadı'); return { ok: false }; }
  };

  function toastErr(msg) {
    const el = document.createElement('div');
    el.textContent = msg;
    el.style.cssText = 'position:fixed;left:50%;top:70px;transform:translateX(-50%);background:#2a1220;' +
      'border:1px solid #52203a;color:#ff8fa8;padding:10px 18px;border-radius:10px;z-index:99;font-weight:800;' +
      'font-size:13px;box-shadow:0 10px 30px rgba(0,0,0,.5)';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  // ---------- başlat ----------
  UI.init = () => {
    // tüm data-act düğmeleri
    document.querySelectorAll('[data-act]').forEach((btn) => {
      btn.addEventListener('click', () => onAction(btn.dataset.act));
    });
    // demo düğmeleri
    document.querySelectorAll('[data-demo]').forEach((btn) => {
      btn.addEventListener('click', () => BG.demo.action(btn.dataset.demo));
    });

    // sohbet formu
    const chat = $('chatForm');
    if (chat) chat.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = ($('chatText') || {}).value || '';
      if (!text.trim()) return;
      const nick = (($('chatName') || {}).value || 'Misafir').trim().slice(0, 16);
      await post('/api/demo/comment', { user: { id: 'ui_' + nick, nick }, text });
      if ($('chatText')) $('chatText').value = '';
    });

    // ses
    const bs = $('btnSound');
    if (bs) bs.addEventListener('click', () => {
      const on = BG.audio.toggle();
      bs.textContent = on ? '🔊 Sesi kapat' : '🔇 Sesi aç';
      bs.classList.toggle('gold', !on);
      const s = $('setSound');
      if (s) s.checked = on;
    });

    // yayın modu
    const bc = $('btnClean');
    if (bc) bc.addEventListener('click', () => UI.toggleClean());
    const bf = $('btnFull');
    if (bf) bf.addEventListener('click', () => UI.toggleFull());

    // otomatik demo
    const ad = $('autoDemo');
    if (ad) ad.addEventListener('change', () => {
      BG.demo.auto = ad.checked;
      if (ad.checked) BG.demo.startAuto(); else BG.demo.stopAuto();
    });

    // klavye kısayolları
    document.addEventListener('keydown', (e) => {
      if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.key === 'h' || e.key === 'H') UI.toggleClean();
      if (e.key === 'f' || e.key === 'F') UI.toggleFull();
    });

    // ayarları sunucudan doldur
    fetch('/api/settings').then((r) => r.json()).then((j) => { if (j.ok) UI.fillSettings(j.settings); }).catch(() => {});
    fetch('/api/status').then((r) => r.json()).then((j) => {
      if (j.status) UI.tiktok(j.status);
      if (j.savedUsername && $('liveUser') && !$('liveUser').value) $('liveUser').value = j.savedUsername;
    }).catch(() => {});

    // grup sekmeleri
    UI.buildTabs();

    BG.live.init();
    BG.demo.startAuto();
  };

  // ---------- eylemler ----------
  UI.act = onAction;

  async function onAction(act) {
    const confirmActs = {
      'draw-reset': ['Kura sıfırlanacak ve yeniden çekilecek. Emin misiniz?', { confirm: true }],
      'tournament-new': ['Yeni turnuva başlatılacak. Tüm ilerleme sıfırlanır. Emin misiniz?', { confirm: true }],
      'race-restart': ['Yarış yeniden başlayacak. Emin misiniz?', {}],
    };

    switch (act) {
      case 'draw-start':
        // KURAYI BAŞLAT — açılış ekranındaki büyük düğme de bunu çağırır
        await post('/api/draw/start');
        break;
      case 'draw-pause': await post('/api/draw/pause'); break;
      case 'draw-resume': await post('/api/draw/resume'); break;
      case 'draw-skip': await post('/api/draw/skip'); break;
      case 'draw-confirm': await post('/api/draw/confirm'); break;
      case 'draw-speed': {
        const st = BG.tournament.state;
        const cur = st && st.settings && st.settings.drawSpeed;
        const next = cur === 'fast' ? 'normal' : 'fast';
        await post('/api/settings', { drawSpeed: next });
        if (next === 'fast' && st && st.draw && st.draw.status === 'paused') await post('/api/draw/resume');
        toastOk(next === 'fast' ? 'Hızlı çekiliş açık' : 'Normal çekiliş hızı');
        break;
      }
      case 'draw-reset':
        if (confirm(confirmActs['draw-reset'][0])) await post('/api/draw/reset', confirmActs['draw-reset'][1]);
        break;
      case 'tournament-new':
        if (confirm(confirmActs['tournament-new'][0])) await post('/api/tournament/create', confirmActs['tournament-new'][1]);
        break;
      case 'race-start': await post('/api/race/start'); break;
      case 'race-pause': await post('/api/race/pause'); break;
      case 'race-resume': await post('/api/race/resume'); break;
      case 'race-restart':
        if (confirm(confirmActs['race-restart'][0])) await post('/api/race/restart', {});
        break;
      case 'race-confirm': await post('/api/race/confirm', {}); break;
      case 'next': await post('/api/tournament/next'); break;
      case 'bracket': {
        BG.tournament.screen = BG.tournament.screen === 'bracket' ? 'groups' : 'bracket';
        break;
      }
      case 'groups-screen':
        BG.tournament.screen = BG.tournament.screen === 'groups' ? 'bracket' : 'groups';
        break;
      case 'settings-save': await saveSettings(); break;
    }
  }

  // Sahne (Canvas) üzerindeki düğmelere tıklama — örn. açılış ekranındaki KURAYI BAŞLAT
  UI.handleStageClick = (canvasX, canvasY) => {
    const b = BG.render && BG.render.introButton;
    if (BG.tournament.screen === 'intro' && b &&
        canvasX >= b.x && canvasX <= b.x + b.w && canvasY >= b.y && canvasY <= b.y + b.h) {
      BG.audio && BG.audio.init();
      onAction(b.act);
      return true;
    }
    return false;
  };

  function toastOk(msg) {
    const el = document.createElement('div');
    el.textContent = '✅ ' + msg;
    el.style.cssText = 'position:fixed;left:50%;top:70px;transform:translateX(-50%);background:#0d2318;' +
      'border:1px solid #1c5c3c;color:#7bf0b4;padding:10px 18px;border-radius:10px;z-index:99;font-weight:800;font-size:13px';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2400);
  }

  // ---------- ayarlar ----------
  UI.fillSettings = (s) => {
    if (!s) return;
    const set = (id, v) => { const el = $(id); if (el != null) el.value = v; };
    const chk = (id, v) => { const el = $(id); if (el) el.checked = !!v; };
    set('setDuration', s.raceDuration);
    set('setPrep', s.prepSeconds);
    set('setCount', s.countdownSeconds);
    set('setCooldown', s.supportCooldown);
    set('setSpeed', s.speedScale);
    set('setDrawSpeed', s.drawSpeed);
    chk('setPending', s.pendingSupport);
    chk('setThird', s.thirdPlace);
    chk('setAuto', s.autoAdvance);
    chk('setTurbo', s.turboEnabled);
    chk('setBoard', s.showLeaderboard);
    chk('setBroadcast', s.broadcastMode);
  };

  async function saveSettings() {
    const num = (id) => Number(($(id) || {}).value);
    const chk = (id) => !!(($(id) || {}).checked);
    await post('/api/settings', {
      raceDuration: num('setDuration'),
      prepSeconds: num('setPrep'),
      countdownSeconds: num('setCount'),
      supportCooldown: num('setCooldown'),
      speedScale: num('setSpeed'),
      drawSpeed: ($('setDrawSpeed') || {}).value || 'normal',
      pendingSupport: chk('setPending'),
      thirdPlace: chk('setThird'),
      autoAdvance: chk('setAuto'),
      turboEnabled: chk('setTurbo'),
      showLeaderboard: chk('setBoard'),
      broadcastMode: chk('setBroadcast'),
    });
    toastOk('Ayarlar kaydedildi');
  }

  // ---------- grup sekmeleri ----------
  UI.buildTabs = () => {
    const box = $('groupTabs');
    if (!box) return;
    box.innerHTML = '';
    for (const h of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']) {
      const b = document.createElement('button');
      b.textContent = h;
      b.dataset.g = h;
      b.addEventListener('click', () => { BG.tournament.groupTab = h; UI.sync(); });
      box.appendChild(b);
    }
  };

  UI.syncGroupInfo = () => {
    const st = BG.tournament.state;
    const box = $('groupInfo');
    if (!box || !st) return;
    const h = BG.tournament.groupTab;
    const teams = (st.groups && st.groups[h]) || [];
    const res = st.results && st.results['group-' + h];
    const qual = (st.qualified && st.qualified[h]) || [];

    let html = '';
    if (!teams.length) {
      html = 'Kura onaylandıktan sonra gruplar burada görünür.';
    } else {
      html = '<div style="display:flex;flex-wrap:wrap;gap:5px">';
      teams.forEach((p) => {
        const c = BG.cities.get(p);
        const up = qual.includes(p);
        html += `<span style="padding:4px 9px;border-radius:7px;font-size:12px;font-weight:900;` +
          `border:1px solid ${up ? '#35e08a' : (c ? c.color : '#444')};` +
          `background:${up ? 'rgba(53,224,138,.16)' : 'rgba(255,255,255,.05)'};` +
          `color:${up ? '#a7f3cd' : (c ? c.color : '#fff')}">${BG.esc(p)} ${BG.esc(c ? c.name : '')}</span>`;
      });
      html += '</div>';
      if (res && res.confirmed) {
        const win = res.results && res.results[0];
        html += `<p class="sub live">🏁 Yarış bitti · Kazanan: ${BG.esc(win ? win.name : '-')} · Yükselen: ${qual.map(BG.esc).join(', ')}</p>`;
      } else if (res) {
        html += `<p class="sub">Yarış sonuçlandı — onay bekleniyor.</p>`;
      } else {
        html += `<p class="sub">Yarış henüz oynanmadı.</p>`;
      }
    }
    box.innerHTML = html;

    // sekmeleri işaretle
    document.querySelectorAll('#groupTabs button').forEach((b) => {
      b.classList.toggle('on', b.dataset.g === h);
    });
  };

  // ---------- durum senkronu ----------
  UI.sync = () => {
    const st = BG.tournament.state;
    if (!st) return;

    const pb = $('phaseBadge');
    if (pb) pb.textContent = st.phaseLabel || '—';
    const sp = $('stPhase');
    if (sp) sp.textContent = st.phaseLabel || '—';

    // düğme görünürlüğü
    const drawPhase = st.phase === 'draw';
    const canStartDraw = drawPhase && st.draw && st.draw.status === 'idle';
    const drawRunning = drawPhase && st.draw && st.draw.status === 'running';
    const drawPaused = drawPhase && st.draw && st.draw.status === 'paused';
    const drawDone = drawPhase && st.draw && st.draw.status === 'done' && !st.drawConfirmed;

    setEnabled('draw-start', canStartDraw);
    setEnabled('draw-pause', drawRunning);
    setEnabled('draw-resume', drawPaused);
    setEnabled('draw-skip', drawRunning || drawPaused);
    setEnabled('draw-speed', drawPhase && !st.drawConfirmed);
    setEnabled('draw-confirm', drawDone);
    setEnabled('draw-reset', true);
    setEnabled('tournament-new', true);

    const hasRace = !!st.currentRaceKey;
    const race = BG.race.snap;
    const rs = race && race.key === st.currentRaceKey ? race.status : 'ready';
    setEnabled('race-start', hasRace && rs === 'ready');
    setEnabled('race-pause', ['prep', 'countdown', 'running'].includes(rs));
    setEnabled('race-resume', rs === 'paused');
    setEnabled('race-restart', hasRace && rs !== 'ready');
    setEnabled('race-confirm', !!(st.results && st.currentRaceKey && st.results[st.currentRaceKey]));
    setEnabled('next', hasRace && (!race || rs === 'finished' || rs === 'ready'));

    UI.syncGroupInfo();

    // üst istatistikler
    const sup = (st.stats || []).reduce((a, s) => a + (s.support || 0), 0);
    const el = $('stSupport'); if (el) el.textContent = BG.fmt(sup);
    const dz = $('stDiamonds'); if (el) dz && (dz.textContent = BG.fmt(st.diamonds || 0));
    UI.viewers(st.viewers || 0);

    // yayın modu ayarı
    if (st.settings && st.settings.broadcastMode) document.body.classList.add('clean');
    else if (st.settings && st.settings.broadcastMode === false && !UI._manualClean) document.body.classList.remove('clean');
  };

  function setEnabled(id, on) {
    const el = document.querySelector(`[data-act="${id}"]`);
    if (el) el.disabled = !on;
  }

  UI.viewers = (n) => { const el = $('stViewers'); if (el) el.textContent = BG.fmt(n); };

  // ---------- TikTok ----------
  UI.tiktok = (st) => {
    if (BG.live.set) BG.live.set(st);
    const pill = $('statusPill');
    const txt = $('statusText');
    if (!pill || !txt) return;
    pill.className = 'pill';
    if (st.state === 'live') { pill.classList.add('live'); txt.textContent = 'CANLI @' + (st.username || ''); }
    else if (st.state === 'connecting') { pill.classList.add('wait'); txt.textContent = 'BAĞLANIYOR'; }
    else if (st.state === 'waiting') { pill.classList.add('wait'); txt.textContent = 'BEKLİYOR'; }
    else if (st.state === 'error') { pill.classList.add('err'); txt.textContent = 'HATA'; }
    else { txt.textContent = 'DEMO'; }
    const msg = $('liveMsg');
    if (msg) {
      msg.textContent = st.message || 'Bağlı değil.';
      msg.className = 'sub' + (st.state === 'live' ? ' live' : st.state === 'error' ? ' err' : '');
    }
  };

  UI.status = (ok) => {
    const pill = $('statusPill');
    if (ok) return; // gerçek durum status olayıyla gelir
    if (pill) { pill.className = 'pill err'; const t = $('statusText'); if (t) t.textContent = 'BAĞLANTI YOK'; }
  };

  // ---------- listeler ----------
  const AV_COLORS = ['#ff2d55', '#22d3ff', '#FFD11A', '#35e08a', '#ff8a1f', '#a78bfa', '#f472b6'];
  UI.feed = (item) => {
    const ul = $('feed');
    if (!ul) return;
    const empty = ul.querySelector('.empty');
    if (empty) empty.remove();
    const li = document.createElement('li');
    const col = AV_COLORS[BG.hash(item.user && item.user.id || 'x') % AV_COLORS.length];
    const nick = BG.esc((item.user && item.user.nick) || 'İzleyici');
    const text = BG.esc(item.text || '');
    li.className = item.kind === 'gift' ? 'gift' : item.kind === 'support' ? 'support' : '';
    li.innerHTML = `<span class="av" style="background:${col}">${nick.slice(0, 1).toUpperCase()}</span>` +
      `<span class="tx"><b>${nick}</b> ${text}</span>`;
    ul.appendChild(li);
    while (ul.children.length > 50) ul.removeChild(ul.firstChild);
    ul.scrollTop = ul.scrollHeight;
  };

  UI.support = (msg) => {
    const ul = $('feed');
    if (!ul) return;
    const empty = ul.querySelector('.empty');
    if (empty) empty.remove();
    const li = document.createElement('li');
    li.className = 'support';
    const col = msg.color || BG.cities.colorOf(msg.plate) || '#22d3ff';
    li.innerHTML = `<span class="av" style="background:${col}">⚡</span>` +
      `<span class="tx"><b>${BG.esc(msg.user || 'İzleyici')}</b> → ` +
      `<b style="color:${col}">${BG.esc(msg.name || msg.plate)}</b> destekledi` +
      `${msg.combo >= 3 ? ` <b style="color:#ff8a1f">x${msg.combo} kombo</b>` : ''}</span>`;
    ul.appendChild(li);
    while (ul.children.length > 50) ul.removeChild(ul.firstChild);
    ul.scrollTop = ul.scrollHeight;
  };

  UI.giftHit = (msg) => {
    const ul = $('feed');
    if (ul) {
      const empty = ul.querySelector('.empty');
      if (empty) empty.remove();
      const li = document.createElement('li');
      li.className = 'gift';
      const col = msg.color || BG.cities.colorOf(msg.plate) || '#FFD11A';
      li.innerHTML = `<span class="av" style="background:#FFD11A">${BG.esc(msg.icon || '🎁')}</span>` +
        `<span class="tx"><b>${BG.esc(msg.user || 'İzleyici')}</b> → ` +
        `<b style="color:${col}">${BG.esc(msg.name)}</b> · ${BG.esc(msg.gift ? msg.gift.name : 'Hediye')}` +
        ` <b style="color:#22d3ff">${BG.esc(msg.etiket || '')}</b></span>`;
      ul.appendChild(li);
      while (ul.children.length > 50) ul.removeChild(ul.firstChild);
      ul.scrollTop = ul.scrollHeight;
    }

    // hediye kaydı
    const gl = $('giftLog');
    if (gl) {
      const empty = gl.querySelector('.empty');
      if (empty) empty.remove();
      const li = document.createElement('li');
      const g = msg.gift || {};
      li.innerHTML = `<b>${BG.esc(msg.icon || '🎁')} ${BG.esc(g.name || '')}</b> · ${BG.esc(msg.user || '')} → ` +
        `${BG.esc(msg.name)} (${BG.esc(msg.plate)})` +
        `<small>${BG.fmt(g.diamonds || 1)} jeton ×${BG.fmt(g.count || 1)} → ${BG.esc(msg.effect || '')} · ${BG.esc(msg.etiket || '')}</small>`;
      gl.appendChild(li);
      while (gl.children.length > 30) gl.removeChild(gl.firstChild);
    }
  };

  UI.notice = (msg) => {
    const ul = $('notices');
    if (!ul) return;
    const empty = ul.querySelector('.empty');
    if (empty) empty.remove();
    const li = document.createElement('li');
    const k = msg.kind || '';
    if (k === 'reject') li.className = 'reject';
    else if (k === 'cooldown') li.className = 'cooldown';
    else if (k === 'giftHit' || k === 'needCity') li.className = 'giftHit';

    let text = '';
    if (k === 'reject') text = `⛔ ${msg.reason || 'Reddedildi'}${msg.user ? ' · ' + msg.user : ''}`;
    else if (k === 'cooldown') text = `⏳ ${msg.user} bekleme süresi: ${msg.wait || 1} sn`;
    else if (k === 'pending') text = `🕓 Bekleyen destek: ${msg.name || msg.plate} ×${msg.count || 1}`;
    else if (k === 'drawDone') text = '🎲 Kura tamamlandı — onaylayın!';
    else if (k === 'drawConfirmed') text = '✅ Gruplar onaylandı — ilk yarış hazır!';
    else if (k === 'firstFinish') text = `🏁 ${msg.name} bitiş çizgisini geçti!`;
    else if (k === 'needCity') text = `🎁 ${msg.user} şehir seçmedi — "Destek 34" yazmalı`;
    else if (k === 'invalidGift') text = `❓ Tanınmayan hediye: ${msg.name || '-'}`;
    else if (k === 'turboOff') text = `🚫 Turbo kapalı · ${msg.user}`;
    else if (k === 'pendingFlush') text = `📦 Bekleyen destekler uygulandı`;
    else text = `${k}: ${JSON.stringify(msg).slice(0, 90)}`;

    li.textContent = text;
    ul.appendChild(li);
    while (ul.children.length > 30) ul.removeChild(ul.firstChild);
  };

  // ---------- modlar ----------
  UI.toggleClean = () => {
    UI._manualClean = !document.body.classList.contains('clean');
    document.body.classList.toggle('clean');
    if (UI._manualClean) {
      const b = $('btnClean');
      if (b) b.textContent = '🎬 Paneli göster';
    } else {
      const b = $('btnClean');
      if (b) b.textContent = '🎬 Yayın modu';
    }
  };
  UI.toggleFull = () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
    else document.exitFullscreen().catch(() => {});
  };
})();
