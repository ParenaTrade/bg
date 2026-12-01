// BAS GAZA — 1080x1920 sahnenin Canvas çizimi.
// Ekranlar: intro (kura başlat) · draw (çekiliş) · groups · race · bracket · champion
(function () {
  const BG = window.BG;
  const G = () => BG.G;

  const R = BG.render = {
    t: 0,
    bgPhase: 0,
    _stars: null,
    _road: null,
  };

  // ---------- DİKEY PİST GEOMETRİSİ ----------
  // Arabalar tepeden (başlangıç) aşağıya (bitiş) doğru koşar.
  // Şeritler sıralamaya göre ayrılır: 1. sıra en solda, 10. sıra en sağda.
  const TPAD = 18; // pist kartı ile yol yüzeyi arası pay

  R.trackGeo = (race) => {
    const t = G().TRACK;
    const n = Math.max(1, (race && race.cars && race.cars.length) || 1);
    const roadX = t.x + TPAD;
    const roadW = t.w - TPAD * 2;
    const laneW = roadW / n;
    const scale = BG.clamp(laneW / 76, 0.5, 1.05);
    return {
      t, n, roadX, roadW, laneW, scale,
      carW: 62 * scale,
      carH: 104 * scale,
      runTop: t.top + 112,          // arabaların başlangıçtaki merkez konumu
      runBottom: t.bottom - 140,    // bitiş çizgisini geçen merkez konumu
      startBand: { y: t.top + 48, h: 44 },
      finishBand: { y: t.bottom - 124, h: 44 },
    };
  };

  R.carPos = (m, race) => {
    const geo = R.trackGeo(race);
    // Sıra kaynağı: sunucu sırası (0 = henüz sıralanmadı, yok sayılır) →
    // istemci sırası → ızgara (başlangıç) sırası
    const rank = BG.clamp(Math.round(
      (m.rank != null && m.rank > 0) ? m.rank
        : m.pos != null ? m.pos
          : (m.lane != null ? m.lane + 1 : 1)
    ), 1, geo.n);
    const now = R.t;

    if (m.laneX == null) {
      // ilk görülüş: sıralama şeridine anında yerleş (yan yana ızgara)
      m.laneX = geo.roadX + geo.laneW * (rank - 0.5);
      m.laneRank = rank;
      m.rankCand = rank;
      m.rankCandT = now;
      m.laneT = now;
    } else {
      // Histererezis: sıra değişimi kısa bir süre korununca şerit değişir (titreşimi önler)
      if (m.rankCand !== rank) { m.rankCand = rank; m.rankCandT = now; }
      if (m.laneRank !== rank && now - (m.rankCandT || 0) >= 0.24) {
        m.swapDir = rank < m.laneRank ? 1 : -1; // sırası yükselen sollarken öne (aşağı) kayar
        m.swapFrom = m.laneX;
        m.laneRank = rank;
      }
      const tx = geo.roadX + geo.laneW * (m.laneRank - 0.5);
      const dt = BG.clamp(now - (m.laneT || now), 0, 0.1);
      m.laneT = now;
      m.laneX += (tx - m.laneX) * Math.min(1, dt * 4.5); // ~0.22 sn'lik yumuşak geçiş
      if (Math.abs(tx - m.laneX) < 0.7) m.laneX = tx;
    }

    const pct = BG.clamp((m.dist || 0) / ((race && race.distance) || 1000), 0, 1);
    const y = geo.runTop + (geo.runBottom - geo.runTop) * pct;

    // Sollama geçişinde araçları boyca ayır: geçen öne, geçen geride —
    // böylece şerit değiştirirken üst üste binmezler.
    let yOff = 0;
    if (m.swapDir && m.swapFrom != null) {
      const tx = geo.roadX + geo.laneW * (m.laneRank - 0.5);
      const span = Math.abs(tx - m.swapFrom);
      const rest = Math.abs(tx - m.laneX);
      if (span < 1 || rest < 0.7) { m.swapDir = 0; m.swapFrom = null; }
      else {
        const p = BG.clamp(1 - rest / span, 0, 1);
        yOff = m.swapDir * Math.sin(Math.PI * p) * geo.carH * 0.58;
      }
    }

    return {
      x: m.laneX, y: y + yOff, laneW: geo.laneW, pct,
      scale: geo.scale, carW: geo.carW, carH: geo.carH,
      roadX: geo.roadX, roadW: geo.roadW, rank,
    };
  };

  // ---------- ana çizim ----------
  R.draw = (dt) => {
    R.t += dt;
    const cv = document.getElementById('cv');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const g = G();

    drawBackground(ctx);

    const screen = BG.tournament.screen;
    if (screen === 'intro') drawIntro(ctx);
    else if (screen === 'draw') drawDraw(ctx);
    else if (screen === 'groups') drawGroups(ctx);
    else if (screen === 'bracket') drawBracket(ctx);
    else if (screen === 'champion') drawChampion(ctx);
    else drawRace(ctx);

    // efekt katmanları (yarış üstü)
    BG.effects.drawTrails(ctx);
    BG.effects.drawParts(ctx);
    BG.effects.drawFloats(ctx);
    BG.effects.drawConf(ctx);
    BG.effects.drawFlashes(ctx);

    // alt destek şeridi
    drawFooter(ctx);

    // toast
    if (BG.game.toastT > 0 && BG.game.toast) drawToast(ctx, BG.game.toast, BG.game.toastT);

    // kuyruk ekranı köşesi
    drawCorners(ctx);
  };

  // ---------- arka plan ----------
  function drawBackground(ctx) {
    const g = G();
    const W = g.W, H = g.H;
    const grd = ctx.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, '#0a0d16');
    grd.addColorStop(0.45, '#0b0e17');
    grd.addColorStop(1, '#07080c');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, W, H);

    // neon ızgara (uzak ufuk)
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = '#22d3ff';
    ctx.lineWidth = 2;
    const horizon = 300;
    for (let i = 0; i < 22; i++) {
      const y = horizon + Math.pow(i / 21, 1.7) * (H - horizon);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    for (let i = -10; i <= 10; i++) {
      ctx.beginPath();
      ctx.moveTo(W / 2 + i * 40, horizon);
      ctx.lineTo(W / 2 + i * 220, H);
      ctx.stroke();
    }
    ctx.restore();

    // kayan ışık huzmeleri
    ctx.save();
    const t = R.t * 0.25;
    for (let i = 0; i < 3; i++) {
      const x = ((i * 420 + t * 260) % (W + 600)) - 300;
      const gg = ctx.createLinearGradient(x, 0, x + 260, H);
      gg.addColorStop(0, 'rgba(255,45,85,0)');
      gg.addColorStop(0.5, i === 1 ? 'rgba(34,211,255,.05)' : 'rgba(255,138,31,.05)');
      gg.addColorStop(1, 'rgba(255,45,85,0)');
      ctx.fillStyle = gg;
      ctx.fillRect(x - 130, 0, 520, H);
    }
    ctx.restore();
  }

  // ---------- başlık bandı ----------
  function drawHeader(ctx, subtitle, opt = {}) {
    const g = G();
    const W = g.W;
    ctx.save();

    // zemin şerit
    const grd = ctx.createLinearGradient(0, 0, 0, g.HEAD_H);
    grd.addColorStop(0, 'rgba(7,8,12,.96)');
    grd.addColorStop(1, 'rgba(7,8,12,0)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, W, g.HEAD_H);

    // logo
    ctx.save();
    ctx.translate(W / 2, 92);
    const pulse = 1 + Math.sin(R.t * 2.2) * 0.02;
    ctx.scale(pulse, pulse);
    BG.text(ctx, 'BAS', -150, 0, {
      size: 96, weight: 400, font: 'Bebas Neue', color: '#ffffff', align: 'left', letterSpacing: 6,
      stroke: '#000', strokeW: 8, shadow: '#ff2d55', shadowBlur: 26,
    });
    BG.text(ctx, 'GAZA', 40, 0, {
      size: 96, weight: 400, font: 'Bebas Neue', color: '#FF8A1F', align: 'left', letterSpacing: 6,
      stroke: '#000', strokeW: 8, shadow: '#ff8a1f', shadowBlur: 30,
    });
    ctx.restore();

    // alt açıklama rozeti
    const label = subtitle || BG.tournament.phaseLabel();
    ctx.font = `900 34px "Nunito", sans-serif`;
    const tw = ctx.measureText(label).width + 70;
    BG.card(ctx, W / 2 - tw / 2, 150, tw, 62, {
      fill: 'rgba(255,138,31,.16)', stroke: '#FF8A1F', r: 31, glow: '#FF8A1F', glowBlur: 20,
    });
    BG.text(ctx, label, W / 2, 181, {
      size: 34, weight: 900, color: '#FFD9A8', align: 'center', baseline: 'middle', letterSpacing: 3,
    });

    // dekoratif çizgi
    const lg = ctx.createLinearGradient(60, 0, W - 60, 0);
    lg.addColorStop(0, 'rgba(255,45,85,0)');
    lg.addColorStop(0.5, 'rgba(255,45,85,.9)');
    lg.addColorStop(1, 'rgba(255,45,85,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(60, 232, W - 120, 4);
    ctx.restore();
  }

  // ---------- 1) AÇILIŞ: KURA EKRANI ----------
  function drawIntro(ctx) {
    const g = G();
    const W = g.W, H = g.H;
    drawHeader(ctx, '81 İL · TÜRKİYE ŞAMPİYONASI');

    // dev plaka ızgarası arka plan
    ctx.save();
    ctx.globalAlpha = 0.20;
    const cols = 9, cw = 96, ch = 74;
    const gx = (W - cols * cw) / 2;
    for (let i = 0; i < 81; i++) {
      const c = BG.cities.list[i];
      if (!c) continue;
      const x = gx + (i % cols) * cw;
      const y = 340 + Math.floor(i / cols) * (ch + 12);
      const wob = Math.sin(R.t * 1.4 + i * 0.5) * 4;
      BG.card(ctx, x, y + wob, cw - 10, ch, { fill: 'rgba(22,26,37,.9)', stroke: c.color, r: 10 });
      BG.text(ctx, c.plate, x + (cw - 10) / 2, y + wob + ch / 2, {
        size: 30, weight: 900, color: c.color, align: 'center', baseline: 'middle',
      });
    }
    ctx.restore();

    // merkez kart
    const cardW = 860, cardH = 560;
    const cx = (W - cardW) / 2, cy = 1010;
    BG.card(ctx, cx, cy, cardW, cardH, {
      fill: 'rgba(10,12,18,.94)', stroke: '#FF8A1F', r: 30, glow: '#ff8a1f', glowBlur: 46,
    });

    BG.text(ctx, 'GRUP ÇEKİLİŞİ', W / 2, cy + 96, {
      size: 76, weight: 400, font: 'Bebas Neue', color: '#fff', align: 'center', letterSpacing: 8,
      stroke: '#000', strokeW: 6, shadow: '#ff2d55', shadowBlur: 24,
    });
    BG.text(ctx, '81 il · 8 grup · tek şampiyon', W / 2, cy + 156, {
      size: 34, weight: 800, color: '#8E97AD', align: 'center',
    });

    // grup kapasiteleri
    const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    const bw = 88, bh = 92, gap = 12;
    const totalW = letters.length * bw + (letters.length - 1) * gap;
    let bx = (W - totalW) / 2;
    letters.forEach((h) => {
      const cap = h === 'H' ? 11 : 10;
      BG.card(ctx, bx, cy + 200, bw, bh, { fill: 'rgba(22,26,37,.95)', stroke: '#2b3348', r: 14 });
      BG.text(ctx, h, bx + bw / 2, cy + 244, {
        size: 46, weight: 900, color: '#FFD11A', align: 'center', baseline: 'middle',
      });
      BG.text(ctx, cap + ' il', bx + bw / 2, cy + 278, {
        size: 22, weight: 800, color: '#8E97AD', align: 'center', baseline: 'middle',
      });
      bx += bw + gap;
    });

    // KURAYI BAŞLAT butonu (Canvas — paneldeki butonla aynı işi yapar)
    const btnW = 640, btnH = 120;
    const btnX = (W - btnW) / 2, btnY = cy + 340;
    R.introButton = { x: btnX, y: btnY, w: btnW, h: btnH, act: 'draw-start' };
    const pulse = 0.5 + Math.sin(R.t * 3.4) * 0.5;
    ctx.save();
    ctx.shadowColor = '#FF8A1F';
    ctx.shadowBlur = 30 + pulse * 34;
    const bg2 = ctx.createLinearGradient(0, btnY, 0, btnY + btnH);
    bg2.addColorStop(0, '#ffb04d');
    bg2.addColorStop(1, '#f56a00');
    BG.rr(ctx, btnX, btnY, btnW, btnH, 26);
    ctx.fillStyle = bg2;
    ctx.fill();
    ctx.restore();
    BG.rr(ctx, btnX, btnY, btnW, btnH, 26);
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#ffd9a0';
    ctx.stroke();
    BG.text(ctx, '🎲  KURAYI BAŞLAT', W / 2, btnY + btnH / 2, {
      size: 56, weight: 900, color: '#201200', align: 'center', baseline: 'middle', letterSpacing: 2,
    });

    BG.text(ctx, 'Yarışlar kura onayından sonra başlar', W / 2, cy + cardH - 34, {
      size: 28, weight: 700, color: '#8E97AD', align: 'center',
    });

    // kayıt ipucu
    if (BG.game.lastState && BG.game.lastState.tournamentId) {
      BG.text(ctx, 'Turnuva: ' + BG.game.lastState.tournamentId, W / 2, H - 130, {
        size: 24, weight: 700, color: '#4d556b', align: 'center',
      });
    }
  }

  // ---------- 2) ÇEKİLİŞ ----------
  function drawDraw(ctx) {
    const g = G();
    const W = g.W, H = g.H;
    const D = BG.draw;
    drawHeader(ctx, 'GRUP ÇEKİLİŞİ · KURA');

    // sol: kura makinesi
    const drumX = 90, drumY = 360, drumW = 520, drumH = 520;
    BG.card(ctx, drumX, drumY, drumW, drumH, {
      fill: 'rgba(10,12,18,.92)', stroke: '#22d3ff', r: 30, glow: '#22d3ff', glowBlur: 30,
    });

    ctx.save();
    ctx.translate(drumX + drumW / 2, drumY + drumH / 2 + 40);
    // dönen top yuvaları
    const balls = 14;
    for (let i = 0; i < balls; i++) {
      const a = D.drum + (i / balls) * Math.PI * 2;
      const rr = 175;
      const x = Math.cos(a) * rr;
      const y = Math.sin(a) * rr * 0.62;
      const cities = BG.cities.list;
      const c = cities[(i * 7 + Math.floor(D.drum * 3)) % Math.max(1, cities.length)];
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(x, y, 30, 0, Math.PI * 2);
      ctx.fillStyle = c ? c.color : '#333';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(255,255,255,.7)';
      ctx.stroke();
      if (c) BG.text(ctx, c.plate, x, y + 2, {
        size: 24, weight: 900, color: '#08090d', align: 'center', baseline: 'middle',
      });
    }
    ctx.globalAlpha = 1;
    // merkez rozet
    ctx.beginPath();
    ctx.arc(0, 0, 92, 0, Math.PI * 2);
    ctx.fillStyle = '#0b0e17';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#FFD11A';
    ctx.stroke();
    BG.text(ctx, D.status === 'running' ? 'ÇEKİLİYOR' : D.status === 'done' ? 'BİTTİ' : 'DURDU', 0, -12, {
      size: 30, weight: 900, color: '#FFD11A', align: 'center', baseline: 'middle', letterSpacing: 2,
    });
    BG.text(ctx, D.index + '/' + D.total, 0, 34, {
      size: 44, weight: 900, color: '#fff', align: 'center', baseline: 'middle',
    });
    ctx.restore();

    // sağ: son çıkan şehir
    const revX = 650, revY = 360, revW = 340, revH = 300;
    BG.card(ctx, revX, revY, revW, revH, {
      fill: 'rgba(10,12,18,.94)', stroke: '#FFD11A', r: 24, glow: '#FFD11A', glowBlur: 30 + D.shake * 30,
    });
    if (D.last) {
      const c = BG.cities.get(D.last.plate);
      const col = c ? c.color : '#FFD11A';
      const scale = BG.smooth(D.reveal);
      ctx.save();
      ctx.translate(revX + revW / 2, revY + 120);
      ctx.scale(0.7 + scale * 0.3, 0.7 + scale * 0.3);
      ctx.globalAlpha = scale;
      BG.text(ctx, D.last.plate, 0, 0, {
        size: 110, weight: 900, color: col, align: 'center', baseline: 'middle',
        stroke: '#000', strokeW: 8, shadow: col, shadowBlur: 34,
      });
      ctx.restore();
      BG.text(ctx, D.last.name || '', revX + revW / 2, revY + 210, {
        size: 46, weight: 900, color: '#fff', align: 'center',
      });
      // grubu
      const gcol = groupColor(D.last.group);
      BG.card(ctx, revX + revW / 2 - 74, revY + 234, 148, 50, { fill: gcol + '2e', stroke: gcol, r: 25 });
      BG.text(ctx, D.last.group + ' GRUBU', revX + revW / 2, revY + 259, {
        size: 28, weight: 900, color: gcol, align: 'center', baseline: 'middle',
      });
    } else {
      BG.text(ctx, 'Hazır', revX + revW / 2, revY + 150, {
        size: 40, weight: 800, color: '#8E97AD', align: 'center',
      });
    }

    // ilerleme çubuğu
    const pbY = 700, pbX = 650, pbW = 340;
    const pct = D.progress && D.progress.pct ? D.progress.pct : (D.total ? (D.index / D.total) * 100 : 0);
    ctx.fillStyle = 'rgba(255,255,255,.08)';
    BG.rr(ctx, pbX, pbY, pbW, 26, 13); ctx.fill();
    const pgr = ctx.createLinearGradient(pbX, 0, pbX + pbW, 0);
    pgr.addColorStop(0, '#ff2d55'); pgr.addColorStop(1, '#FFD11A');
    ctx.fillStyle = pgr;
    BG.rr(ctx, pbX, pbY, Math.max(14, pbW * pct / 100), 26, 13); ctx.fill();
    BG.text(ctx, '%' + Math.round(pct), pbX + pbW / 2, pbY + 56, {
      size: 30, weight: 900, color: '#fff', align: 'center',
    });

    // son seçimler şeridi
    if (D.history && D.history.length) {
      let hx = 90;
      const hy = 920;
      BG.text(ctx, 'SON ÇIKANLAR', hx, hy - 16, { size: 26, weight: 900, color: '#8E97AD', letterSpacing: 3 });
      for (const h of D.history) {
        const c = BG.cities.get(h.plate);
        BG.card(ctx, hx, hy, 150, 96, { fill: 'rgba(22,26,37,.95)', stroke: c ? c.color : '#333', r: 14 });
        BG.text(ctx, h.plate, hx + 75, hy + 40, {
          size: 40, weight: 900, color: c ? c.color : '#fff', align: 'center', baseline: 'middle',
        });
        BG.text(ctx, h.group, hx + 75, hy + 76, {
          size: 26, weight: 900, color: '#FFD11A', align: 'center', baseline: 'middle',
        });
        hx += 166;
      }
    }

    // grup ızgarası (dolu olanlar renklenir)
    drawGroupGrid(ctx, 90, 1080, W - 180, true);

    // durum/uyarı
    if (D.status === 'done') {
      const flash = 0.6 + Math.sin(R.t * 4) * 0.4;
      ctx.save();
      ctx.globalAlpha = flash;
      BG.text(ctx, '✅ KURA TAMAMLANDI — ONAYLAYIN', W / 2, H - 250, {
        size: 46, weight: 900, color: '#35e08a', align: 'center', stroke: '#000', strokeW: 6,
      });
      ctx.restore();
    }
  }

  // ---------- 3) GRUPLAR ----------
  function drawGroups(ctx) {
    const g = G();
    const W = g.W;
    const st = BG.tournament.state;
    drawHeader(ctx, st && st.phase === 'draw' ? 'GRUP ÇEKİLİŞİ · SONUÇ' : 'GRUP YARIŞLARI');

    const confirmed = st && st.drawConfirmed;
    BG.text(ctx, confirmed ? '✅ Gruplar onaylandı — yarışlar hazır' : '⚠ Kura tamamlandı — sonuçları onaylayın', W / 2, 300, {
      size: 34, weight: 900, color: confirmed ? '#35e08a' : '#FFD11A', align: 'center',
    });

    drawGroupGrid(ctx, 60, 350, W - 120, false);
  }

  function groupColor(h) {
    const map = { A: '#ff2d55', B: '#22d3ff', C: '#FFD11A', D: '#35e08a', E: '#ff8a1f', F: '#a78bfa', G: '#f472b6', H: '#60a5fa' };
    return map[h] || '#8E97AD';
  }

  // 8 grup kartı ızgarası (2 sütun × 4 satır)
  function drawGroupGrid(ctx, x, y, w, compact) {
    const st = BG.tournament.state;
    const groups = (st && (st.phase === 'draw' ? (BG.draw.groups || st.groups) : st.groups)) || {};
    const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    const cols = 2;
    const gapX = 24, gapY = 20;
    const cardW = (w - gapX * (cols - 1)) / cols;
    const cardH = compact ? 168 : 320;
    const startY = y;

    letters.forEach((h, i) => {
      const cx = x + (i % cols) * (cardW + gapX);
      const cy = startY + Math.floor(i / cols) * (cardH + gapY);
      const list = groups[h] || [];
      const col = groupColor(h);
      const cap = h === 'H' ? 11 : 10;
      const full = list.length === cap;

      BG.card(ctx, cx, cy, cardW, cardH, {
        fill: full ? 'rgba(16,19,27,.95)' : 'rgba(13,15,22,.9)',
        stroke: full ? col : '#2b3348', r: 18, glow: full ? col : null, glowBlur: full ? 14 : 0,
      });

      // başlık
      BG.card(ctx, cx + 12, cy + 12, 84, 56, { fill: col + '30', stroke: col, r: 12 });
      BG.text(ctx, h, cx + 54, cy + 41, {
        size: 44, weight: 900, color: col, align: 'center', baseline: 'middle',
      });
      BG.text(ctx, list.length + '/' + cap, cx + 112, cy + 41, {
        size: 30, weight: 900, color: full ? '#fff' : '#8E97AD', baseline: 'middle',
      });

      // yarış durumu
      const res = st && st.results && st.results['group-' + h];
      if (res && res.confirmed) {
        const win = res.results && res.results[0];
        BG.card(ctx, cx + cardW - 150, cy + 12, 138, 56, { fill: 'rgba(53,224,138,.16)', stroke: '#35e08a', r: 12 });
        BG.text(ctx, '🏁 ' + (win ? win.plate : ''), cx + cardW - 81, cy + 41, {
          size: 30, weight: 900, color: '#35e08a', align: 'center', baseline: 'middle',
        });
      }

      // plaka listesi
      const perRow = compact ? 10 : 5;
      const cellW = (cardW - 32) / perRow;
      const cellH = compact ? 44 : 46;
      list.forEach((plate, j) => {
        const c = BG.cities.get(plate);
        const px = cx + 16 + (j % perRow) * cellW;
        const py = cy + 84 + Math.floor(j / perRow) * (cellH + 8);
        const qualified = res && res.confirmed && res.results &&
          res.results.slice(0, 4).some((r) => r.plate === plate);
        BG.card(ctx, px, py, cellW - 8, cellH, {
          fill: qualified ? 'rgba(53,224,138,.18)' : 'rgba(255,255,255,.05)',
          stroke: qualified ? '#35e08a' : (c ? c.color : '#333'), r: 9,
        });
        BG.text(ctx, plate, px + (cellW - 8) / 2, py + cellH / 2, {
          size: compact ? 24 : 26, weight: 900,
          color: qualified ? '#a7f3cd' : (c ? c.color : '#fff'),
          align: 'center', baseline: 'middle',
        });
      });

      // yükselen 4
      if (res && res.confirmed) {
        BG.text(ctx, 'Yükselen: ' + ((st.qualified && st.qualified[h]) || []).join(' · '), cx + 16, cy + cardH - 16, {
          size: 24, weight: 800, color: '#35e08a',
        });
      }
    });
  }

  // ---------- 4) YARIŞ ----------
  function drawRace(ctx) {
    const g = G();
    const W = g.W;
    const race = BG.race.snap;
    const T = BG.tournament;
    drawHeader(ctx, T.currentLabel() || 'YARIŞ');

    if (!race) {
      // yarış henüz hazırlanıyor
      BG.card(ctx, 90, 500, W - 180, 560, { fill: 'rgba(10,12,18,.92)', stroke: '#2b3348', r: 26 });
      BG.text(ctx, 'SIRADAKİ YARIŞ', W / 2, 640, {
        size: 44, weight: 900, color: '#8E97AD', align: 'center', letterSpacing: 4,
      });
      BG.text(ctx, T.currentLabel() || '—', W / 2, 740, {
        size: 72, weight: 400, font: 'Bebas Neue', color: '#FFD11A', align: 'center', letterSpacing: 4,
      });
      const teams = BG.race.teamsOfKey(T.state && T.state.currentRaceKey);
      if (teams.length) {
        BG.text(ctx, teams.join('  ·  '), W / 2, 840, {
          size: 40, weight: 900, color: '#fff', align: 'center', maxWidth: W - 240,
        });
      }
      BG.text(ctx, 'Yarışı başlatmak için paneldeki 🏁 düğmesine basın', W / 2, 960, {
        size: 32, weight: 700, color: '#8E97AD', align: 'center',
      });
      return;
    }

    drawTrack(ctx, race);

    // hazırlık / geri sayım katmanı
    if (race.status === 'prep') drawPrep(ctx, race);
    else if (race.status === 'countdown') drawCountdown(ctx, race);
    else if (race.status === 'paused') drawPaused(ctx);
    else if (race.status === 'finished') drawFinishOverlay(ctx, race);

    // sağ liderlik tablosu
    if (BG.tournament.state && BG.tournament.state.settings &&
        BG.tournament.state.settings.showLeaderboard !== false) {
      BG.leaderboard.draw(ctx);
    }
  }

  function drawTrack(ctx, race) {
    const geo = R.trackGeo(race);
    const t = geo.t;
    const { roadX, roadW, laneW, n, runTop, runBottom, startBand, finishBand } = geo;

    // pist kartı
    BG.card(ctx, t.x, t.top, t.w, t.bottom - t.top, {
      fill: 'rgba(18,21,30,.96)', stroke: '#2b3348', r: 22,
    });

    // ---------- yol yüzeyi (dikey asfalt) ----------
    ctx.save();
    BG.rr(ctx, roadX, t.top + 4, roadW, t.bottom - t.top - 8, 16);
    ctx.clip();

    const ag = ctx.createLinearGradient(roadX, 0, roadX + roadW, 0);
    ag.addColorStop(0, '#20232c');
    ag.addColorStop(0.5, '#2a2e39');
    ag.addColorStop(1, '#20232c');
    ctx.fillStyle = ag;
    ctx.fillRect(roadX, t.top, roadW, t.bottom - t.top);

    // asfalt dikişleri — yatay referans, ilerleme algısını güçlendirir
    ctx.strokeStyle = 'rgba(8,9,13,.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let y = t.top + 18; y < t.bottom; y += 64) {
      ctx.moveTo(roadX, y); ctx.lineTo(roadX + roadW, y);
    }
    ctx.stroke();

    // yol kenar çizgileri: SOL ve SAĞ — dışta kalın beyaz
    ctx.strokeStyle = 'rgba(255,255,255,.95)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(roadX + 4, t.top); ctx.lineTo(roadX + 4, t.bottom);
    ctx.moveTo(roadX + roadW - 4, t.top); ctx.lineTo(roadX + roadW - 4, t.bottom);
    ctx.stroke();
    if (laneW >= 90) {
      // geniş şeritlerde içte ikinci ince çizgi (gerçek yol görünümü)
      ctx.strokeStyle = 'rgba(255,255,255,.35)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(roadX + 14, t.top); ctx.lineTo(roadX + 14, t.bottom);
      ctx.moveTo(roadX + roadW - 14, t.top); ctx.lineTo(roadX + roadW - 14, t.bottom);
      ctx.stroke();
    }

    // şerit ayırıcılar (kesikli beyaz)
    if (n > 1) {
      ctx.strokeStyle = 'rgba(255,255,255,.5)';
      ctx.lineWidth = 4;
      ctx.setLineDash([30, 26]);
      ctx.beginPath();
      for (let i = 1; i < n; i++) {
        const x = roadX + laneW * i;
        ctx.moveTo(x, t.top); ctx.lineTo(x, t.bottom);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // kenar reflektörleri — dikey hareket referansı
    ctx.strokeStyle = 'rgba(255,255,255,.28)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let y = t.top + 30; y < t.bottom; y += 64) {
      ctx.moveTo(roadX + 8, y); ctx.lineTo(roadX + 30, y);
      ctx.moveTo(roadX + roadW - 8, y); ctx.lineTo(roadX + roadW - 30, y);
    }
    ctx.stroke();

    // çeyrek mesafe işaretleri
    const dist = (race && race.distance) || 1000;
    for (const p of [0.25, 0.5, 0.75]) {
      const y = runTop + (runBottom - runTop) * p;
      ctx.save();
      ctx.setLineDash([10, 14]);
      ctx.strokeStyle = 'rgba(255,255,255,.35)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(roadX + 6, y); ctx.lineTo(roadX + roadW - 6, y); ctx.stroke();
      ctx.restore();
      BG.text(ctx, BG.fmt(Math.round(dist * p)), roadX + roadW - 14, y - 10, {
        size: 22, weight: 900, color: 'rgba(255,255,255,.55)', align: 'right',
        stroke: '#000', strokeW: 4,
      });
    }

    // başlangıç ve bitiş bayrakları (yatay damalı bantlar)
    checkerBand(ctx, roadX, startBand.y, roadW, startBand.h, 22);
    checkerBand(ctx, roadX, finishBand.y, roadW, finishBand.h, 22);

    ctx.restore(); // yol kırpması

    // bant etiketleri
    BG.text(ctx, '🏁 BAŞLANGIÇ', roadX + roadW / 2, t.top + 36, {
      size: 26, weight: 900, color: '#8E97AD', align: 'center', letterSpacing: 3,
      stroke: '#000', strokeW: 5,
    });
    BG.text(ctx, '🏁 BİTİŞ', roadX + roadW / 2, t.bottom - 38, {
      size: 34, weight: 900, color: '#FFD11A', align: 'center', letterSpacing: 4,
      stroke: '#000', strokeW: 6, shadow: '#FFD11A', shadowBlur: 18,
    });

    // ---------- arabalar ----------
    const cars = BG.race.order();
    for (const m of cars) {
      const pos = R.carPos(m, race);
      const isLead = cars.length && cars[0] === m && m.finishT == null;
      const turbo = m.turbo > 0 ? Math.min(1.5, 0.7 + m.turbo / 4) : 0;
      const lean = BG.clamp((m.speed || 0) * 0.012, -0.1, 0.14);

      // hız izleri (arka — yukarı doğru)
      if (m.finishT == null) drawStreaks(ctx, pos, m, turbo);

      // araba aşağı bakar (angle = π)
      BG.drawCar(ctx, pos.x, pos.y, pos.scale, { p: m.plate }, {
        angle: Math.PI + lean,
        turbo,
        lead: isLead,
        alpha: m.finishT != null ? 0.75 : 1,
      });

      // şehir etiketi (şeritte dikey, sıralamayı bozmaz)
      const label = m.name || m.plate || '';
      const fs = BG.clamp(pos.laneW * 0.44, 16, 30);
      const wEst = measure(ctx, label, fs);
      const aboveY = pos.y - pos.carH * 0.5 - 12;
      const belowY = pos.y + pos.carH * 0.5 + 12;
      const roomA = aboveY - (t.top + 60);
      const roomB = (t.bottom - 136) - belowY;
      const nameAbove = roomA >= wEst || roomA >= roomB;
      drawCarLabel(ctx, pos, label, fs, { nameAbove, aboveY, belowY, roomA, roomB, isLead });

      // kombo / bitiş rozeti — şehir etiketinin olduğu tarafın tersi
      const badgeY = nameAbove ? pos.y + pos.carH * 0.5 + 30 : pos.y - pos.carH * 0.5 - 30;
      if (m.combo >= 3 && m.finishT == null) {
        BG.text(ctx, 'x' + m.combo, pos.x, badgeY, {
          size: BG.clamp(pos.laneW * 0.34, 16, 30), weight: 900, color: '#FF8A1F',
          align: 'center', baseline: 'middle', stroke: '#000', strokeW: 5,
        });
      } else if (m.finishT != null) {
        BG.text(ctx, (m.pos || 1) + '.', pos.x, badgeY, {
          size: BG.clamp(pos.laneW * 0.4, 18, 34), weight: 900, color: '#35e08a',
          align: 'center', baseline: 'middle', stroke: '#000', strokeW: 6,
        });
      }
    }

    // lider vurgusu (arabanın etrafında altın çerçeve)
    if (BG.effects.leadT > 0) {
      const lead = cars[0];
      if (lead) {
        const pos = R.carPos(lead, race);
        ctx.save();
        ctx.globalAlpha = BG.effects.leadT * 0.55;
        ctx.strokeStyle = '#FFD11A';
        ctx.lineWidth = 6;
        BG.rr(ctx, pos.x - pos.carW / 2 - 12, pos.y - pos.carH / 2 - 12,
          pos.carW + 24, pos.carH + 24, 26);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // Metin genişliği ölçümü
  function measure(ctx, str, size) {
    ctx.save();
    ctx.font = `900 ${size}px "Nunito", sans-serif`;
    const w = ctx.measureText(str).width;
    ctx.restore();
    return w;
  }

  // Şehir adı: şeridin içinde dikey (aşağıdan yukarı okunur), çarpışmaz
  function drawCarLabel(ctx, pos, label, fs, S) {
    if (!label) return;
    const room = Math.max(40, S.nameAbove ? S.roomA : S.roomB);
    ctx.save();
    ctx.translate(pos.x, S.nameAbove ? S.aboveY : S.belowY);
    ctx.rotate(Math.PI / 2); // yazı yukarıdan aşağı okunur
    BG.text(ctx, label, 0, 0, {
      size: fs, weight: 900,
      align: S.nameAbove ? 'right' : 'left', baseline: 'middle',
      color: S.isLead ? '#FFD11A' : '#fff',
      stroke: '#000', strokeW: Math.max(4, fs * 0.16),
      maxWidth: room,
    });
    ctx.restore();
  }

  // Arabanın hız izleri — destek/turbo ile uzar, "ilerliyor" hissi verir
  function drawStreaks(ctx, pos, m, turbo) {
    const sp = m.speed || 0;
    if (sp <= 0) return;
    const len = BG.clamp(sp * 15, 16, 230) * (1 + Math.min(1.2, turbo * 0.7));
    const color = m.color || '#FFD11A';
    const top = pos.y - pos.carH * 0.55;
    const offs = [-pos.carW * 0.3, 0, pos.carW * 0.3];
    ctx.save();
    for (let i = 0; i < offs.length; i++) {
      const l = len * (i === 1 ? 1 : 0.62);
      const g = ctx.createLinearGradient(0, top, 0, top - l);
      g.addColorStop(0, BG.hexA(color, 0.55));
      g.addColorStop(0.5, BG.hexA(color, 0.22));
      g.addColorStop(1, BG.hexA(color, 0));
      ctx.fillStyle = g;
      const w = Math.max(4, pos.carW * 0.12);
      BG.rr(ctx, pos.x + offs[i] - w / 2, top - l, w, l, w / 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Yatay damalı bant (başlangıç / bitiş çizgisi)
  function checkerBand(ctx, x, y, w, h, cell) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.fillStyle = '#f5f7ff';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#12141c';
    const cols = Math.ceil(w / cell);
    const rows = Math.ceil(h / cell);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if ((r + c) % 2) ctx.fillRect(x + c * cell, y + r * cell, cell, cell);
      }
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,.65)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
  }

  function drawPrep(ctx, race) {
    const W = G().W;
    ctx.save();
    ctx.fillStyle = 'rgba(4,5,8,.55)';
    ctx.fillRect(0, G().HEAD_H, W, G().H - G().HEAD_H);
    ctx.restore();

    const t = Math.max(0, race.prepT);
    BG.text(ctx, 'HAZIRLIK', W / 2, 800, {
      size: 90, weight: 400, font: 'Bebas Neue', color: '#22d3ff', align: 'center', letterSpacing: 10,
      stroke: '#000', strokeW: 8, shadow: '#22d3ff', shadowBlur: 30,
    });
    BG.text(ctx, Math.ceil(t) + ' sn', W / 2, 930, {
      size: 120, weight: 900, color: '#fff', align: 'center', stroke: '#000', strokeW: 8,
    });
    BG.text(ctx, 'Desteklerinizi yazın:  Destek 34 · Destek Ankara', W / 2, 1050, {
      size: 38, weight: 800, color: '#FFD11A', align: 'center',
    });
  }

  function drawCountdown(ctx, race) {
    const W = G().W, H = G().H;
    const n = Math.max(1, Math.ceil(race.countT));
    const frac = race.countT - Math.floor(race.countT);
    ctx.save();
    ctx.fillStyle = 'rgba(4,5,8,.45)';
    ctx.fillRect(0, G().HEAD_H, W, H - G().HEAD_H);

    const scale = 1 + (1 - frac) * 0.5;
    ctx.translate(W / 2, H / 2 - 60);
    ctx.scale(scale, scale);
    const col = n <= 2 ? '#ff2d55' : '#FFD11A';
    BG.text(ctx, String(n), 0, 0, {
      size: 340, weight: 400, font: 'Bebas Neue', color: col, align: 'center', baseline: 'middle',
      stroke: '#000', strokeW: 16, shadow: col, shadowBlur: 60,
    });
    ctx.restore();

    BG.text(ctx, 'HAZIR MI?', W / 2, H / 2 + 240, {
      size: 64, weight: 400, font: 'Bebas Neue', color: '#fff', align: 'center', letterSpacing: 8,
      stroke: '#000', strokeW: 6,
    });
  }

  function drawPaused(ctx) {
    const W = G().W, H = G().H;
    ctx.save();
    ctx.fillStyle = 'rgba(4,5,8,.6)';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    BG.text(ctx, '⏸ DURAKLATILDI', W / 2, H / 2, {
      size: 110, weight: 400, font: 'Bebas Neue', color: '#FFD11A', align: 'center', baseline: 'middle',
      letterSpacing: 8, stroke: '#000', strokeW: 8, shadow: '#FFD11A', shadowBlur: 40,
    });
  }

  function drawFinishOverlay(ctx, race) {
    const W = G().W, H = G().H;
    const res = race.results || [];
    const win = res[0];
    if (!win) return;

    // yarı saydam panel
    BG.card(ctx, 80, 470, W - 160, 940, {
      fill: 'rgba(7,8,12,.94)', stroke: '#FFD11A', r: 30, glow: '#FFD11A', glowBlur: 50,
    });

    BG.text(ctx, '🏁 YARIŞ BİTTİ', W / 2, 570, {
      size: 66, weight: 400, font: 'Bebas Neue', color: '#FFD11A', align: 'center', letterSpacing: 8,
      shadow: '#FFD11A', shadowBlur: 30,
    });

    // kazanan
    const wc = BG.cities.get(win.plate);
    ctx.save();
    ctx.shadowColor = wc ? wc.color : '#FFD11A';
    ctx.shadowBlur = 40;
    BG.text(ctx, win.plate, W / 2, 720, {
      size: 150, weight: 900, color: wc ? wc.color : '#fff', align: 'center', baseline: 'middle',
      stroke: '#000', strokeW: 10,
    });
    ctx.restore();
    BG.text(ctx, win.name, W / 2, 830, {
      size: 72, weight: 900, color: '#fff', align: 'center',
    });
    BG.text(ctx, '1. SIRA', W / 2, 890, {
      size: 34, weight: 900, color: '#35e08a', align: 'center', letterSpacing: 6,
    });

    // ilk 4
    let y = 960;
    res.slice(1, 4).forEach((r, i) => {
      const c = BG.cities.get(r.plate);
      BG.card(ctx, 160, y, W - 320, 84, { fill: 'rgba(22,26,37,.95)', stroke: '#2b3348', r: 14 });
      BG.text(ctx, (i + 2) + '.', 210, y + 43, {
        size: 40, weight: 900, color: '#8E97AD', align: 'center', baseline: 'middle',
      });
      ctx.fillStyle = c ? c.color : '#888';
      ctx.beginPath(); ctx.arc(270, y + 43, 16, 0, Math.PI * 2); ctx.fill();
      BG.text(ctx, r.name, 310, y + 43, { size: 40, weight: 900, color: '#fff', baseline: 'middle' });
      BG.text(ctx, BG.fmt(r.score) + ' p', W - 210, y + 43, {
        size: 32, weight: 800, color: '#FFD11A', align: 'right', baseline: 'middle',
      });
      y += 100;
    });

    // onay bekliyor uyarısı
    const blink = 0.55 + Math.sin(R.t * 4.5) * 0.45;
    ctx.save();
    ctx.globalAlpha = blink;
    BG.text(ctx, 'Sonucu onaylayın →', W / 2, 1330, {
      size: 42, weight: 900, color: '#22d3ff', align: 'center',
    });
    ctx.restore();
  }

  // ---------- 5) BRACKET ----------
  function drawBracket(ctx) {
    const g = G();
    const W = g.W, H = g.H;
    const st = BG.tournament.state;
    drawHeader(ctx, (st && st.phaseLabel) || 'EŞLEŞMELER');

    const rounds = (st && st.bracket) || [];
    const order = BG.tournament.order.filter((k) => rounds.some((r) => r.key === k));
    if (!order.length) {
      BG.text(ctx, 'Eleme turu henüz başlamadı', W / 2, H / 2, {
        size: 44, weight: 800, color: '#8E97AD', align: 'center',
      });
      return;
    }

    const colW = (W - 80) / order.length;
    const top = 340;

    order.forEach((key, ci) => {
      const round = rounds.find((r) => r.key === key);
      const x = 40 + ci * colW;

      BG.text(ctx, round.label, x + colW / 2, top - 20, {
        size: 30, weight: 900, color: round.done ? '#35e08a' : '#FFD11A',
        align: 'center', letterSpacing: 2,
      });

      const n = round.matches.length;
      const areaH = H - top - 220;
      const slotH = areaH / n;

      round.matches.forEach((m, mi) => {
        const cy = top + slotH * mi + slotH / 2;
        const cardH = Math.min(96, slotH - 8);
        const cardW = colW - 24;
        const cx = x + 12;

        const isCurrent = st && st.currentRaceKey === m.key;
        BG.card(ctx, cx, cy - cardH / 2, cardW, cardH, {
          fill: isCurrent ? 'rgba(255,138,31,.16)' : 'rgba(16,19,27,.95)',
          stroke: isCurrent ? '#FF8A1F' : m.confirmed ? '#35e08a' : '#2b3348',
          r: 12, glow: isCurrent ? '#FF8A1F' : null, glowBlur: isCurrent ? 24 : 0,
        });

        m.teams.forEach((plate, ti) => {
          const ty = cy - cardH / 4 + ti * (cardH / 2);
          const c = BG.cities.get(plate);
          const isWin = m.confirmed && m.winner === plate;
          const isLose = m.confirmed && m.winner && m.winner !== plate;

          ctx.fillStyle = c ? c.color : '#888';
          ctx.beginPath();
          ctx.arc(cx + 24, ty, 11, 0, Math.PI * 2);
          ctx.fill();

          BG.text(ctx, (c ? c.name : plate), cx + 46, ty + 1, {
            size: Math.min(30, cardH * 0.32), weight: 900,
            color: isWin ? '#35e08a' : isLose ? '#5d6478' : '#fff',
            baseline: 'middle', maxWidth: cardW - 110,
          });
          if (isWin) BG.text(ctx, '✔', cx + cardW - 22, ty + 1, {
            size: 28, weight: 900, color: '#35e08a', align: 'right', baseline: 'middle',
          });
        });
      });
    });

    // şampiyon rozeti
    if (st && st.champion) {
      const c = BG.cities.get(st.champion);
      BG.card(ctx, 80, H - 200, W - 160, 140, {
        fill: 'rgba(255,209,26,.16)', stroke: '#FFD11A', r: 24, glow: '#FFD11A', glowBlur: 40,
      });
      BG.text(ctx, '🏆 ŞAMPİYON: ' + (c ? c.name : st.champion) + ' (' + st.champion + ')', W / 2, H - 130, {
        size: 52, weight: 900, color: '#FFD11A', align: 'center', stroke: '#000', strokeW: 5,
      });
    }
  }

  // ---------- 6) ŞAMPİYON ----------
  function drawChampion(ctx) {
    const g = G();
    const W = g.W, H = g.H;
    const st = BG.tournament.state;
    const plate = st && st.champion;
    const city = plate ? BG.cities.get(plate) : null;

    drawHeader(ctx, 'ŞAMPİYON');

    // konfeti sürekli
    if (R.t % 0.35 < 0.02) BG.effects.burst(14, { y0: -300, y1: 0 });

    // kupa
    ctx.save();
    ctx.translate(W / 2, 700);
    const bob = Math.sin(R.t * 2) * 14;
    ctx.shadowColor = '#FFD11A';
    ctx.shadowBlur = 70;
    BG.text(ctx, '🏆', 0, bob, { size: 300, align: 'center', baseline: 'middle' });
    ctx.restore();

    if (city) {
      ctx.save();
      ctx.shadowColor = city.color;
      ctx.shadowBlur = 60;
      BG.text(ctx, plate, W / 2, 1000, {
        size: 220, weight: 900, color: city.color, align: 'center', baseline: 'middle',
        stroke: '#000', strokeW: 14,
      });
      ctx.restore();
      BG.text(ctx, city.name, W / 2, 1170, {
        size: 110, weight: 400, font: 'Bebas Neue', color: '#fff', align: 'center', letterSpacing: 8,
        stroke: '#000', strokeW: 8, shadow: '#ff2d55', shadowBlur: 30,
      });
      BG.text(ctx, 'TÜRKİYE ŞAMPİYONU', W / 2, 1270, {
        size: 54, weight: 900, color: '#FFD11A', align: 'center', letterSpacing: 10,
        stroke: '#000', strokeW: 5,
      });
    } else {
      BG.text(ctx, 'Şampiyon belirleniyor…', W / 2, 1050, {
        size: 60, weight: 800, color: '#8E97AD', align: 'center',
      });
    }

    // finalistler
    if (st) {
      const rows = [
        ['🥈 İkinci', st.runnerUp],
        ['🥉 Üçüncü', st.third],
      ].filter((r) => r[1]);
      let y = 1400;
      for (const [label, p] of rows) {
        const c = BG.cities.get(p);
        BG.card(ctx, 240, y, W - 480, 110, { fill: 'rgba(16,19,27,.95)', stroke: '#2b3348', r: 18 });
        BG.text(ctx, label, 300, y + 56, { size: 36, weight: 900, color: '#8E97AD', baseline: 'middle' });
        BG.text(ctx, (c ? c.name : p) + ' (' + p + ')', W - 300, y + 56, {
          size: 42, weight: 900, color: c ? c.color : '#fff', align: 'right', baseline: 'middle',
        });
        y += 130;
      }
    }
  }

  // ---------- alt şerit ----------
  function drawFooter(ctx) {
    const g = G();
    const W = g.W;
    const y = g.FOOT_Y;
    const screen = BG.tournament.screen;
    if (screen === 'champion') return;

    // zemin
    const grd = ctx.createLinearGradient(0, y - 40, 0, g.H);
    grd.addColorStop(0, 'rgba(7,8,12,0)');
    grd.addColorStop(0.35, 'rgba(7,8,12,.92)');
    grd.addColorStop(1, 'rgba(7,8,12,.99)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, y - 40, W, g.H - y + 40);

    // destek çağrısı
    const flash = BG.game.supportFlash;
    const pulse = 1 + Math.sin(R.t * 3) * 0.03 + flash * 0.12;
    ctx.save();
    ctx.translate(W / 2, y + 90);
    ctx.scale(pulse, pulse);
    BG.text(ctx, 'YORUMA YAZ · ŞEHRİN GAZ ALSIN', 0, -30, {
      size: 52, weight: 400, font: 'Bebas Neue', color: '#fff', align: 'center', letterSpacing: 6,
      stroke: '#000', strokeW: 7, shadow: '#ff2d55', shadowBlur: 24,
    });
    ctx.restore();

    // örnek komutlar
    const cmds = ['Destek 34', 'Destek Ankara', 'Destek 06', 'Destek İzmir'];
    const cw = 240, gap = 16;
    const total = cmds.length * cw + (cmds.length - 1) * gap;
    let cx = (W - total) / 2;
    for (const cmd of cmds) {
      const hot = flash > 0.02;
      BG.card(ctx, cx, y + 130, cw, 74, {
        fill: hot ? 'rgba(255,209,26,.22)' : 'rgba(22,26,37,.95)',
        stroke: hot ? '#FFD11A' : '#2b3348', r: 37, glow: hot ? '#FFD11A' : null, glowBlur: hot ? 22 : 0,
      });
      BG.text(ctx, '⚡ ' + cmd, cx + cw / 2, y + 167, {
        size: 32, weight: 900, color: hot ? '#FFD11A' : '#c6cee2', align: 'center', baseline: 'middle',
      });
      cx += cw + gap;
    }

    // son destek / hediye rozeti
    const ls = BG.game.lastSupport;
    if (ls && Date.now() - ls.at < 6000) {
      const name = ls.name || ls.plate;
      BG.text(ctx, `${ls.user || 'İzleyici'} → ${name} destekledi!`, W / 2, y + 260, {
        size: 34, weight: 900, color: '#22d3ff', align: 'center', stroke: '#000', strokeW: 5,
      });
    }
  }

  // ---------- toast ----------
  function drawToast(ctx, text, t) {
    const W = G().W;
    const a = BG.clamp(Math.min(t, 1) * 2, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `900 40px "Nunito", sans-serif`;
    const tw = Math.min(W - 120, ctx.measureText(text).width + 90);
    BG.card(ctx, (W - tw) / 2, 300, tw, 96, {
      fill: 'rgba(7,8,12,.95)', stroke: '#22d3ff', r: 48, glow: '#22d3ff', glowBlur: 30,
    });
    BG.text(ctx, text, W / 2, 349, {
      size: 40, weight: 900, color: '#fff', align: 'center', baseline: 'middle', maxWidth: tw - 60,
    });
    ctx.restore();
  }

  // ---------- köşe bilgileri ----------
  function drawCorners(ctx) {
    const g = G();
    const st = BG.tournament.state;
    if (!st) return;

    // sol üst: aşama + turnuva
    BG.text(ctx, st.phaseLabel || '', 40, g.HEAD_H + 44, {
      size: 30, weight: 900, color: '#8E97AD', letterSpacing: 3, stroke: '#000', strokeW: 5,
    });

    // sağ üst: TikTok / izleyici
    const tk = st.tiktok;
    const live = tk && tk.state === 'live';
    const color = live ? '#35e08a' : tk && tk.state === 'error' ? '#ff2d55' : '#FFD11A';
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(g.W - 44, g.HEAD_H + 34, 12, 0, Math.PI * 2);
    ctx.fill();
    BG.text(ctx, live ? 'CANLI' : tk && tk.message ? String(tk.message).slice(0, 30) : 'DEMO', g.W - 70, g.HEAD_H + 44, {
      size: 28, weight: 900, color, align: 'right', stroke: '#000', strokeW: 5,
    });
    if (st.viewers > 0) {
      BG.text(ctx, '👁 ' + BG.fmt(st.viewers), g.W - 40, g.HEAD_H + 84, {
        size: 26, weight: 800, color: '#8E97AD', align: 'right', stroke: '#000', strokeW: 5,
      });
    }
  }
})();
