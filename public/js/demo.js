// BAS GAZA — demo izleyici sistemi: gerçek TikTok olaylarını taklit eder.
(function () {
  const BG = window.BG;

  const D = BG.demo = {
    timer: null,
    auto: true,
    names: ['Mert', 'Zeynep', 'Emir', 'Elif', 'Can', 'Deniz', 'Ece', 'Arda', 'Buse', 'Kaan',
      'Selin', 'Ozan', 'İrem', 'Burak', 'Melis', 'Tolga', 'Ceren', 'Yusuf', 'Aslı', 'Barış',
      'Çağla', 'Oğuz', 'Pelin', 'Kerem', 'Duru', 'Alp', 'Naz', 'Ege', 'Yağmur', 'Baran'],
    texts: ['Destek {c}', 'destek {c}', 'DESTEK {c}', '{c} destek', 'destekle {c}',
      'Hadi {c}!', 'Koş {c} koş!', 'Destek {c} 💪', '{c} birinci olacak', 'destek   {c}'],
    users: [],
  };

  function post(path, body) {
    return fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
    }).catch(() => {});
  }

  function randomUser() {
    if (!D.users.length) {
      for (let i = 0; i < 40; i++) {
        D.users.push({ id: 'demo_u' + i, nick: D.names[i % D.names.length] + (i >= D.names.length ? i : '') });
      }
    }
    return BG.pick(D.users);
  }

  // yarıştaki rastgele bir şehir
  function randomRacer() {
    const race = BG.race.snap;
    if (race && race.cars && race.cars.length) return BG.pick(race.cars).p;
    const st = BG.tournament.state;
    if (st && st.currentRaceKey) {
      const teams = BG.race.teamsOfKey(st.currentRaceKey);
      if (teams.length) return BG.pick(teams);
    }
    if (BG.cities.list.length) return BG.pick(BG.cities.list).plate;
    return '34';
  }

  const CITY_KEYS = { istanbul: '34', ankara: '06', izmir: '35' };

  D.action = async (key) => {
    const user = randomUser();
    if (CITY_KEYS[key]) {
      await post('/api/demo/comment', { user, text: 'Destek ' + CITY_KEYS[key] });
      return;
    }
    if (key === 'random') {
      await post('/api/demo/comment', { user, text: BG.pick(D.texts).replace('{c}', randomRacer()) });
      return;
    }
    if (key === 'plus10') {
      const plate = randomRacer();
      for (let i = 0; i < 10; i++) {
        await post('/api/demo/comment', {
          user: { id: 'demo_p' + i + '_' + plate, nick: D.names[i % D.names.length] },
          text: 'Destek ' + plate,
        });
      }
      return;
    }
    if (key === 'turbo' || key === 'super' || key === 'rocket') {
      const plate = randomRacer();
      // önce şehri hatırla, sonra hediyeyi gönder
      await post('/api/demo/comment', { user, text: 'Destek ' + plate });
      await new Promise((r) => setTimeout(r, 60));
      const gift = key === 'turbo' ? { name: 'Sports Car', diamonds: 60, icon: '🏎️' }
        : key === 'super' ? { name: 'Confetti', diamonds: 150, icon: '🎊' }
          : { name: 'Galaxy', diamonds: 1000, icon: '🌌' };
      await post('/api/demo/gift', { user, gift });
      return;
    }
    if (key === 'start') { await post('/api/race/start'); return; }
    if (key === 'stop') { await post('/api/race/pause'); return; }
    if (key === 'reset') { await post('/api/race/restart'); return; }
  };

  D.startAuto = () => {
    D.stopAuto();
    D.timer = setInterval(async () => {
      if (!D.auto) return;
      const st = BG.tournament.state;
      // kura ekranındaysa izleyici yorumu yarışı etkilemez
      const race = BG.race.snap;
      const running = race && race.status === 'running';
      const roll = Math.random();
      if (roll < 0.72) {
        await D.action('random');
      } else if (roll < 0.86 && running) {
        await D.action(BG.pick(['turbo', 'super']));
      } else if (roll < 0.92 && running) {
        await D.action('plus10');
      } else {
        await D.action('random');
      }
    }, 1500);
  };
  D.stopAuto = () => { if (D.timer) { clearInterval(D.timer); D.timer = null; } };
})();
