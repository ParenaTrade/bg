// BAS GAZA — hızlı uçtan uca akış testi (sunucu ayakta iken çalıştırılır)
const B = 'http://127.0.0.1:3200';
const post = async (p, b) => {
  const r = await fetch(B + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) });
  return { code: r.status, j: await r.json() };
};
const get = async (p) => { const r = await fetch(B + p); return { code: r.status, j: await r.json() }; };
const ok = [];
const bad = [];
const t = (name, cond, extra = '') => (cond ? ok : bad).push(name + (extra ? ' · ' + extra : ''));

(async () => {
  // 0) Temiz durum (sunucu daha önce kullanıldıysa kura onaylı olabilir)
  await post('/api/draw/reset', { confirm: true }).catch(() => {});

  // 1) Kura
  let r = await post('/api/draw/start'); t('kura basliyor', r.j.ok, JSON.stringify(r.j));
  await new Promise((s) => setTimeout(s, 500));
  r = await post('/api/draw/skip'); t('kura atlandi', r.j.ok && r.j.draw === 'done');
  const groups = r.j.groups;
  const sizes = Object.entries(groups).map(([k, v]) => v.length);
  t('grup boyutlari A-G=10,H=11', JSON.stringify(sizes) === JSON.stringify([10, 10, 10, 10, 10, 10, 10, 11]), sizes.join(','));
  const all = Object.values(groups).flat();
  t('81 sehir tekil', new Set(all).size === 81 && all.length === 81);

  r = await post('/api/draw/confirm');
  t('kura onayi -> grup asamasi', r.j.ok && r.j.phase === 'group', JSON.stringify(r.j));

  // onaydan sonra yeniden kura engeli
  r = await post('/api/draw/start');
  t('onayli kuraya yeniden baslamak reddedilir', r.code === 409);

  // 2) Yarış süresini kısalt (test için)
  r = await post('/api/settings', { raceDuration: 8, prepSeconds: 0, countdownSeconds: 1, supportCooldown: 0, speedScale: 2, pendingSupport: false });
  t('ayarlar guncellendi', r.j.ok);

  // 3) Destek akışı (yarış başlamadan → reddedilmeli)
  r = await post('/api/demo/comment', { user: { id: 'u0', nick: 'Erken' }, text: 'Destek 34' });
  t('yarışsız destek reddedilir', r.j.ok === false && !!r.j.reason, JSON.stringify(r.j));

  // 4) A grubu yarışı
  r = await post('/api/race/start');
  t('A grubu yarisi basliyor', r.j.ok && r.j.key === 'group-A', JSON.stringify(r.j));
  await new Promise((s) => setTimeout(s, 1800)); // hazırlık yok + 1 sn geri sayım

  r = await get('/api/leaderboard');
  const cars = r.j.race && r.j.race.cars;
  t('A grubunda 10 araba', cars && cars.length === 10, cars ? String(cars.length) : 'yok');
  t('yarış çalışıyor', r.j.race && r.j.race.status === 'running', r.j.race && r.j.race.status);

  // destek ver — yarıştaki rastgele bir şehri seç (gruplar rastgele)
  const target = cars[0];
  const before = target;
  await post('/api/demo/comment', { user: { id: 'u1', nick: 'Ali' }, text: 'Destek ' + target.p });
  await post('/api/demo/comment', { user: { id: 'u2', nick: 'Veli' }, text: 'DESTEK ' + target.p });
  await new Promise((s) => setTimeout(s, 1200));
  r = await get('/api/leaderboard');
  const after = r.j.race.cars.find((c) => c.p === target.p);
  t('destek hizi artiriyor', !!after && after.s > before.s, `şehir ${target.p} · önce ${before.s} sonra ${after && after.s}`);
  t('destek puanı artiyor', !!after && after.sc >= 20, 'puan ' + (after && after.sc));

  // aynı olay tekrar gelirse sayılmaz (dedupe)
  const dupBefore = after.sc;
  await post('/api/demo/comment', { user: { id: 'u1', nick: 'Ali' }, text: 'Destek ' + target.p });
  await new Promise((s) => setTimeout(s, 300));
  r = await get('/api/leaderboard');
  const dupAfter = r.j.race.cars.find((c) => c.p === target.p);
  t('aynı yorum tekrar sayılmıyor', dupAfter.sc === dupBefore, `${dupBefore} -> ${dupAfter.sc}`);

  // hatalı komut
  r = await post('/api/demo/comment', { user: { id: 'u3', nick: 'Hata' }, text: 'Destek 99' });
  t('hatalı plaka reddedildi', r.j.ok === false && /Geçersiz/.test(r.j.reason || ''), JSON.stringify(r.j));

  // yarışın bitmesini bekle
  let fin = null;
  for (let i = 0; i < 40; i++) {
    await new Promise((s) => setTimeout(s, 500));
    r = await get('/api/game/state');
    const res = r.j.state.results['group-A'];
    if (res) { fin = res; break; }
  }
  t('A grubu yarisi bitti', !!fin, fin ? 'kazanan ' + fin.winner : 'zaman asimi');
  t('sonuçta 10 takim var', fin && fin.results && fin.results.length === 10);

  r = await post('/api/race/confirm', { key: 'group-A' });
  t('sonuc onaylandi', r.j.ok, JSON.stringify(r.j));

  r = await get('/api/groups');
  t('A grubu yukselenleri 4', r.j.groups.A.yukselen.length === 4, r.j.groups.A.yukselen.join(','));

  console.log('\n=== BAŞARILI (' + ok.length + ') ===');
  ok.forEach((x) => console.log('  ✓ ' + x));
  if (bad.length) {
    console.log('\n=== BAŞARISIZ (' + bad.length + ') ===');
    bad.forEach((x) => console.log('  ✗ ' + x));
    process.exitCode = 1;
  }
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
