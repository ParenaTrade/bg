// BAS GAZA — sağ panel: anlık yarış sıralaması + genel destek tablosu.
(function () {
  const BG = window.BG;

  const L = BG.leaderboard = {
    mode: 'race', // race | overall
  };

  L.toggle = () => { L.mode = L.mode === 'race' ? 'overall' : 'race'; };

  // Canvas üzerinde sağ paneli çizer (G.BOYUT alanı)
  L.draw = (ctx) => {
    const G = BG.G;
    const b = G.BOARD;
    const race = BG.race.snap;
    const showRace = L.mode === 'race' && race && race.cars.length;

    BG.card(ctx, b.x, b.top, b.w, b.bottom - b.top, { fill: 'rgba(10,12,18,.82)', stroke: '#2b3348', r: 20 });

    const title = showRace ? 'SIRALAMA' : 'EN ÇOK DESTEK';
    BG.text(ctx, title, b.x + b.w / 2, b.top + 46, {
      size: 34, weight: 900, color: '#FFD11A', align: 'center', letterSpacing: 3,
    });
    ctx.strokeStyle = 'rgba(255,209,26,.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(b.x + 24, b.top + 66);
    ctx.lineTo(b.x + b.w - 24, b.top + 66);
    ctx.stroke();

    if (showRace) drawRaceBoard(ctx, b, race);
    else drawOverallBoard(ctx, b);
  };

  function drawRaceBoard(ctx, b, race) {
    const cars = BG.race.order();
    const rowH = Math.min(112, (b.bottom - b.top - 120) / Math.max(1, cars.length));
    let y = b.top + 96;

    for (let i = 0; i < cars.length; i++) {
      const m = cars[i];
      const isLead = i === 0 && m.finishT == null;
      const done = m.finishT != null;

      if (isLead) {
        BG.card(ctx, b.x + 10, y - 6, b.w - 20, rowH - 6, {
          fill: 'rgba(255,209,26,.14)', stroke: '#FFD11A', r: 12, glow: '#FFD11A', glowBlur: 16,
        });
      } else if (done) {
        BG.card(ctx, b.x + 10, y - 6, b.w - 20, rowH - 6, { fill: 'rgba(53,224,138,.08)', stroke: '#1c5c3c', r: 12 });
      } else {
        BG.card(ctx, b.x + 10, y - 6, b.w - 20, rowH - 6, { fill: 'rgba(22,26,37,.9)', stroke: '#242a3a', r: 12 });
      }

      // sıra rozeti
      const posColor = i === 0 ? '#FFD11A' : i < 4 ? '#22D3FF' : '#8E97AD';
      BG.text(ctx, String(i + 1), b.x + 42, y + rowH / 2 - 6, {
        size: 34, weight: 900, color: posColor, align: 'center', baseline: 'middle',
      });

      // şehir rengi noktası
      ctx.fillStyle = m.color || '#8892a8';
      ctx.beginPath();
      ctx.arc(b.x + 74, y + rowH / 2 - 6, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.35)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // şehir adı
      BG.text(ctx, m.name || m.plate, b.x + 98, y + rowH / 2 - 16, {
        size: 30, weight: 900, color: done ? '#9fe8b8' : '#fff', maxWidth: b.w - 210,
      });

      // plaka + puan
      BG.text(ctx, m.plate + ' · ' + BG.fmt(m.score), b.x + 98, y + rowH / 2 + 22, {
        size: 22, weight: 800, color: '#8E97AD',
      });

      // turbo rozeti
      if (m.turbo > 0) {
        BG.text(ctx, '🚀', b.x + b.w - 44, y + rowH / 2 - 6, { size: 30, align: 'center', baseline: 'middle' });
      } else if (m.combo >= 3) {
        BG.text(ctx, 'x' + m.combo, b.x + b.w - 40, y + rowH / 2 - 6, {
          size: 26, weight: 900, color: '#FF8A1F', align: 'center', baseline: 'middle',
        });
      }

      // ilerleme şeridi
      const pct = BG.clamp((m.dist || 0) / (race.distance || 1000), 0, 1);
      ctx.fillStyle = 'rgba(255,255,255,.08)';
      BG.rr(ctx, b.x + 98, y + rowH - 24, b.w - 140, 8, 4);
      ctx.fill();
      ctx.fillStyle = isLead ? '#FFD11A' : m.color || '#22D3FF';
      BG.rr(ctx, b.x + 98, y + rowH - 24, Math.max(8, (b.w - 140) * pct), 8, 4);
      ctx.fill();

      y += rowH;
    }
  }

  function drawOverallBoard(ctx, b) {
    const rows = BG.scoring.top(12);
    if (!rows.length) {
      BG.text(ctx, 'Henüz destek yok', b.x + b.w / 2, (b.top + b.bottom) / 2, {
        size: 28, weight: 700, color: '#8E97AD', align: 'center',
      });
      return;
    }
    const rowH = Math.min(96, (b.bottom - b.top - 120) / rows.length);
    let y = b.top + 96;
    rows.forEach((r, i) => {
      const city = BG.cities.get(r.plate);
      BG.card(ctx, b.x + 10, y - 4, b.w - 20, rowH - 6, {
        fill: i < 3 ? 'rgba(255,209,26,.10)' : 'rgba(22,26,37,.9)',
        stroke: i < 3 ? '#6b5a17' : '#242a3a', r: 12,
      });
      BG.text(ctx, String(i + 1), b.x + 40, y + rowH / 2 - 8, {
        size: 30, weight: 900, color: i === 0 ? '#FFD11A' : '#8E97AD', align: 'center', baseline: 'middle',
      });
      ctx.fillStyle = city ? city.color : '#8892a8';
      ctx.beginPath(); ctx.arc(b.x + 72, y + rowH / 2 - 8, 12, 0, Math.PI * 2); ctx.fill();
      BG.text(ctx, city ? city.name : r.plate, b.x + 96, y + rowH / 2 - 16, {
        size: 28, weight: 900, color: '#fff', maxWidth: b.w - 190,
      });
      BG.text(ctx, BG.fmt(r.score) + ' puan · ' + BG.fmt(r.support) + ' destek', b.x + 96, y + rowH / 2 + 18, {
        size: 21, weight: 800, color: '#8E97AD',
      });
      y += rowH;
    });
  }
})();
