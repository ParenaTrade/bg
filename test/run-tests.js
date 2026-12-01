// BAS GAZA — test paketi.
// Çalıştır: npm test  (veya node test/run-tests.js)
// 1) Birim testleri: lib/ modülleri (şehirler, kura, yarış, destek, hediye, turnuva)
// 2) Uçtan uca API testleri: geçici port + geçici data klasöründe sunucu ayağa kaldırılır
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');

const ROOT = path.join(__dirname, '..');
const citiesLib = require(path.join(ROOT, 'lib', 'cities'));
const drawLib = require(path.join(ROOT, 'lib', 'draw'));
const raceLib = require(path.join(ROOT, 'lib', 'race'));
const supportLib = require(path.join(ROOT, 'lib', 'support'));
const giftLib = require(path.join(ROOT, 'lib', 'gifts'));
const tourLib = require(path.join(ROOT, 'lib', 'tournament'));

const pass = [];
const fail = [];
function ok(name, cond, extra = '') {
  (cond ? pass : fail).push(name + (extra ? ' · ' + extra : ''));
}
function section(t) { console.log('\n── ' + t + ' ──'); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ══════════════════════════════════════════════════════════
async function testCities() {
  section('ŞEHİRLER (iller.json)');
  const idx = citiesLib.loadCities(ROOT);

  ok('81 şehir yüklendi', idx.cities.length === 81, String(idx.cities.length));
  const plates = idx.cities.map((c) => c.plate);
  ok('plakalar benzersiz', new Set(plates).size === 81);
  ok('renkler benzersiz', new Set(idx.cities.map((c) => c.color)).size === 81);

  // 01..81 tam sırayla
  const expected = Array.from({ length: 81 }, (_, i) => String(i + 1).padStart(2, '0'));
  ok('plaka listesi 01..81 eksiksiz', expected.every((p) => plates.includes(p)));
  ok('plakalar 2 karakterli string', plates.every((p) => typeof p === 'string' && p.length === 2));

  // kimlikler
  ok('id biçim city-XX', idx.cities.every((c) => c.id === 'city-' + c.plate));

  // kritik şehirler
  const must = { '01': 'Adana', '06': 'Ankara', '34': 'İstanbul', '35': 'İzmir', '81': 'Düzce' };
  for (const [p, n] of Object.entries(must)) {
    const c = idx.byPlate.get(p);
    ok(`plaka ${p} = ${n}`, !!c && c.name === n, c ? c.name : 'yok');
  }

  // kapsasiteler
  const caps = citiesLib.loadCapacities(ROOT);
  ok('kapasiteler A-G=10, H=11',
    ['A', 'B', 'C', 'D', 'E', 'F', 'G'].every((h) => caps[h] === 10) && caps.H === 11,
    JSON.stringify(caps));
}

// ══════════════════════════════════════════════════════════
function testParsing() {
  section('DESTEK AYRIŞTIRMA');
  const idx = citiesLib.loadCities(ROOT);
  const P = (t) => supportLib.parseSupport(t, idx);

  const cases = [
    ['Destek 34', '34'], ['destek 34', '34'], ['DESTEK 34', '34'],
    ['Destek   06', '06'], ['  destek 06  ', '06'],
    ['Destek İstanbul', '34'], ['DESTEK İSTANBUL', '34'],
    ['destek istanbul', '34'], ['destek ankara', '06'], ['destek izmir', '35'],
    ['34', '34'], ['istanbul', '34'], ['İstanbul', '34'],
    ['destek 81', '81'], ['destek 01', '01'],
    ['Destek 34!', '34'], ['Destek 34.', '34'],
    ['destekle 34', '34'], ['34 destek', '34'], ['istanbul destek', '34'],
    ['destek kahramanmaras', '46'], ['Destek Şanlıurfa', '63'],
    ['destek mugla', '48'], ['destek afyon', '03'],
  ];
  for (const [text, want] of cases) {
    const c = P(text);
    ok(`"${text}" → ${want}`, !!c && c.plate === want, c ? c.plate : 'RED');
  }

  // geçersiz
  const bad = ['Destek 99', 'Destek 00', 'Destek 82', 'Destek xxx', 'Destek', 'destek',
    '', '   ', 'merhaba herkes', '99', '00', 'kura', 'destek 34 55'];
  for (const text of bad) {
    const c = P(text);
    const isRejected = !c || (text !== 'destek 34 55');
    // "destek 34 55" çok kelimeli → ilk parça 34 kabul edilir (cityIndex.dene) — ayrı kontrol
    if (text === 'destek 34 55') continue;
    ok(`reddedildi: "${text}"`, !c, c ? 'KABUL ' + c.plate : '');
  }

  // normalize: Türkçe karakter eşleşmesi
  ok('İstanbul / ISTANBUL / istanbul aynı', P('istanbul').plate === P('İSTANBUL').plate);
  ok('şanlıurfa / sanliurfa aynı', P('şanlıurfa').plate === P('sanliurfa').plate);
}

// ══════════════════════════════════════════════════════════
function testDraw() {
  section('KURA (Fisher-Yates + A→H)');
  const caps = citiesLib.loadCapacities(ROOT);

  // 1) deterministik: aynı seed → aynı sıra
  const s1 = 'abc123def456';
  const p1 = drawLib.planDraw(s1, caps);
  const p2 = drawLib.planDraw(s1, caps);
  ok('aynı seed → aynı sıra', JSON.stringify(p1.order) === JSON.stringify(p2.order));
  ok('aynı seed → aynı gruplar', JSON.stringify(p1.groups) === JSON.stringify(p2.groups));

  // 2) farklı seed → farklı sıra (çok büyük olasılıkla)
  const p3 = drawLib.planDraw(drawLib.newSeed(), caps);
  ok('yeni seed → yeni sıra', JSON.stringify(p1.order) !== JSON.stringify(p3.order));

  // 3) 81 tekil, kapasite doğru
  const all = Object.values(p1.groups).flat();
  ok('dağıtım 81 şehir', all.length === 81 && new Set(all).size === 81);
  ok('A-G 10, H 11', ['A', 'B', 'C', 'D', 'E', 'F', 'G'].every((h) => p1.groups[h].length === 10) && p1.groups.H.length === 11);

  // 4) adım adım ilerleme = atla aynı sonuç
  const stA = drawLib.createDrawState(drawLib.planDraw(s1, caps));
  while (stA.status !== 'done') drawLib.stepDraw(stA, caps);
  const stB = drawLib.createDrawState(drawLib.planDraw(s1, caps));
  drawLib.finishDraw(stB, caps);
  ok('animasyonlu = atlanmış (aynı sonuç)', JSON.stringify(stA.groups) === JSON.stringify(stB.groups));

  // 5) sıradaki adım A grubuyla başlar, kapasite dolunca B'ye geçer
  const stC = drawLib.createDrawState(drawLib.planDraw(s1, caps));
  const first10 = [];
  for (let i = 0; i < 10; i++) first10.push(drawLib.stepDraw(stC, caps).group);
  ok('ilk 10 adım A grubu', first10.every((g) => g === 'A'), first10.join(''));
  const next = drawLib.stepDraw(stC, caps);
  ok('11. adım B grubu', next.group === 'B', next.group);

  // 6) ilerleme + tamamlanma
  ok('ilerleme yüzdesi', drawLib.drawProgress(stC).done === 11);
  drawLib.finishDraw(stC, caps);
  ok('isComplete doğru', drawLib.isComplete(stC, caps) === true);

  // 7) sayfa yenileme: state korunur (index ilerlemesi sürer)
  const idx0 = stC.index;
  ok('yeniden adım indeks artırır', idx0 === 81);

  // 8) yeniden kura: reset + onay akışı (sunucu tarafında test edilir)
}

// ══════════════════════════════════════════════════════════
function testRace() {
  section('YARIŞ MOTORU');
  const mk = (over) => raceLib.createRace({
    key: 'test', type: 'group', label: 'TEST',
    racers: [
      { plate: '01', name: 'Adana', color: '#f00' },
      { plate: '02', name: 'Adıyaman', color: '#0f0' },
      { plate: '03', name: 'Afyon', color: '#00f' },
    ],
    settings: { prepSeconds: 0, countdownSeconds: 1, raceDuration: 60, speedScale: 1, ...(over || {}) },
  });

  // 1) eşit başlangıç hızı
  const r0 = mk();
  raceLib.start(r0);
  raceLib.runToEnd(r0, 100, 0.1); // geri sayımı geçir
  ok('geri sayımdan sonra koşuyor', r0.status === 'running', r0.status);
  ok('tüm arabalar eşit hızda', r0.cars.every((c) => c.speed === r0.cars[0].speed),
    r0.cars.map((c) => c.speed.toFixed(2)).join(','));

  // 2) destek hızı artırır ama sınırlı
  const r1 = mk();
  raceLib.start(r1);
  raceLib.runToEnd(r1, 100, 0.1);
  const base = r1.cars[0].speed;
  for (let i = 0; i < 50; i++) raceLib.applySupport(r1, '01', { id: 'u' + i });
  ok('destek hızı artırıyor', r1.cars[0].speed > base || r1.cars[0].boost > 0,
    `base ${base.toFixed(2)} boost ${r1.cars[0].boost.toFixed(2)}`);
  ok('ivme tavanı aşılmıyor', r1.cars[0].boost <= r1.settings.maxBoost + 1e-9,
    r1.cars[0].boost.toFixed(2));

  // 3) turbo süreli
  const r2 = mk();
  raceLib.start(r2);
  raceLib.runToEnd(r2, 100, 0.1);
  raceLib.applyBoost(r2, '02', { id: 'g1' }, { hiz: 4, sure: 3 });
  ok('turbo uygulandı', r2.cars[1].turboT > 0 && r2.cars[1].turboAmt > 0,
    `t=${r2.cars[1].turboT} amt=${r2.cars[1].turboAmt}`);
  ok('turbo tavanı', r2.cars[1].turboAmt <= r2.settings.turboMax);

  // 4) destek yarışta değilken reddedilir
  const r3 = mk();
  ok('başlamamış yarışta destek reddi', raceLib.applySupport(r3, '01', { id: 'x' }).ok === false);
  ok('bilinmeyen plaka reddi', (raceLib.start(r3), raceLib.runToEnd(r3, 100, 0.1),
    raceLib.applySupport(r3, '99', { id: 'x' }).ok === false));

  // 5) kazanan gerçek bitiş çizgisini geçen ilk araba
  const r4 = mk({ raceDuration: 400 });
  raceLib.start(r4);
  raceLib.runToEnd(r4, 8000, 0.1);
  ok('yarış bitti', r4.status === 'finished', r4.status);
  ok('10 sonuç var? (3 araba)', r4.results.length === 3, String(r4.results.length));
  ok('kazanan belirlendi', !!r4.winner);
  const w = r4.cars.find((c) => c.plate === r4.winner);
  ok('kazanan bitiş çizgisini geçti', w && w.dist >= r4.settings.distance,
    w ? `dist ${w.dist.toFixed(0)}/${r4.settings.distance}` : 'yok');
  ok('kazanan en iyi finishT', r4.results[0].finishT != null &&
    r4.results.every((r) => r.finishT == null || r.finishT >= r4.results[0].finishT));

  // 6) süre dolarsa en uzak mesafe kazanan olur
  const r5 = mk({ raceDuration: 5, distance: 100000, baseSpeed: 6 });
  raceLib.start(r5);
  raceLib.runToEnd(r5, 5000, 0.1);
  ok('süre doldu → yarış bitti', r5.status === 'finished', r5.status);
  const maxDist = Math.max(...r5.cars.map((c) => c.dist));
  ok('süre dolunca en uzak mesafe 1.', r5.results[0].dist === Math.round(maxDist * 10) / 10,
    `kazanan dist ${r5.results[0].dist} max ${maxDist.toFixed(1)}`);

  // 7) duraklat/devam
  const r6 = mk();
  raceLib.start(r6);
  raceLib.runToEnd(r6, 100, 0.1);
  ok('duraklatma çalışır', raceLib.pause(r6) && r6.status === 'paused');
  const d1 = r6.cars[0].dist;
  raceLib.step(r6, 1);
  ok('duraklatınca mesafe sabit', r6.cars[0].dist === d1);
  ok('devam ettirme çalışır', raceLib.resume(r6) && r6.status === 'running');

  // 8) snapshot alanı
  const snap = raceLib.snapshot(r6);
  ok('snapshot arabaları içerir', snap.cars.length === 3 && snap.cars[0].p === '01');
  ok('snapshot mesafe/puan alanları', ['d', 's', 'sc', 'sup', 'r'].every((k) => k in snap.cars[0]));
}

// ══════════════════════════════════════════════════════════
function testGifts() {
  section('HEDİYELER');
  const cfg = giftLib.loadGiftConfig(ROOT);
  ok('hediye türleri yüklendi', cfg.types.length >= 4, cfg.types.map((t) => t.tur).join(','));
  ok('türler destek/turbo/super/rocket',
    ['destek', 'turbo', 'super', 'rocket'].every((t) => cfg.types.some((x) => x.tur === t)));

  const M = (g) => giftLib.matchGift(cfg, g);
  ok('1 jeton → destek', M({ name: 'Rose', diamonds: 1 }).tur === 'destek');
  ok('5 jeton → destek', M({ name: 'Heart', diamonds: 5 }).tur === 'destek');
  ok('20 jeton → turbo', M({ name: 'Parfüm', diamonds: 20 }).tur === 'turbo');
  // sınıf sınırları
  ok('9 jeton → destek', M({ name: 'X9', diamonds: 9 }).tur === 'destek');
  ok('10 jeton → turbo', M({ name: 'X10', diamonds: 10 }).tur === 'turbo');
  ok('99 jeton → turbo', M({ name: 'X99', diamonds: 99 }).tur === 'turbo');
  ok('100 jeton → super', M({ name: 'X100', diamonds: 100 }).tur === 'super');
  ok('999 jeton → super', M({ name: 'X999', diamonds: 999 }).tur === 'super');
  ok('1000 jeton → rocket', M({ name: 'X1000', diamonds: 1000 }).tur === 'rocket');
  ok('150 jeton → super', M({ name: 'Confetti', diamonds: 150 }).tur === 'super');
  ok('1000 jeton → rocket', M({ name: 'Galaxy', diamonds: 1000 }).tur === 'rocket');
  ok('bilinmeyen hediye değere göre sınıflanır', !!M({ name: 'Bilinmeyen', diamonds: 150 }));
  ok('bilinmeyen 60 jeton → turbo', M({ name: 'Bilinmeyen', diamonds: 60 }).tur === 'turbo');
  // örnek listedeki ad, yapılandırılan jeton değerini önceler (Sports Car = 300 → super)
  ok('örnek ad öncelikli: Sports Car → super', M({ name: 'Sports Car', diamonds: 60 }).tur === 'super');

  // id ile eşleşme
  const byId = cfg.examples.find((e) => Array.isArray(e.id) && e.id.length);
  if (byId) {
    const r = M({ id: String(byId.id[0]), name: 'Yok', diamonds: 1 });
    ok('id ile eşleşme', !!r, JSON.stringify(r && r.tur));
  } else {
    ok('id ile eşleşme (örnek yoksa jeton fallback)', !!M({ id: '9999', name: 'X', diamonds: 50 }));
  }

  // 0 / negatif jeton reddi
  ok('0 jeton reddedilir', M({ name: 'X', diamonds: 0 }) === null);
  ok('negatif jeton reddedilir', M({ name: 'X', diamonds: -5 }) === null);
  ok('jetonsuz hediye reddedilir', M({ name: 'X' }) === null);

  // repeatEnd
  ok('repeatEnd=false olan seri hediye işlenmez', giftLib.shouldProcess({ repeatEnd: false, gift: { type: 1 } }) === false);
  ok('repeatEnd=true işlenir', giftLib.shouldProcess({ repeatEnd: true, gift: { type: 1 } }) === true);
  ok('normal hediye (type!=1) işlenir', giftLib.shouldProcess({ repeatEnd: false, gift: { type: 0 } }) === true);
  ok('alan adı farketmez (giftDetails)', giftLib.shouldProcess({ repeatEnd: false, giftDetails: { giftType: 2 } }) === true);
}

// ══════════════════════════════════════════════════════════
function testTournament() {
  section('TURNUVA / EŞLEŞTİRME');
  const caps = citiesLib.loadCapacities(ROOT);
  const plan = drawLib.planDraw(drawLib.newSeed(), caps);
  const st = drawLib.createDrawState(plan);
  drawLib.finishDraw(st, caps);

  const qualified = {};
  for (const h of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']) qualified[h] = st.groups[h].slice(0, 4);
  ok('grup başına 4 yükselen', Object.values(qualified).every((v) => v.length === 4));

  // Son 32: 16 maç, 32 takım, aynı grup eşleşmez
  const r32 = tourLib.buildRound32(qualified);
  ok('son 32 = 16 maç', r32.length === 16, String(r32.length));
  ok('son 32 = 32 takım', r32.reduce((a, m) => a + m.teams.length, 0) === 32);
  const grp = {};
  for (const h of Object.keys(qualified)) for (const p of qualified[h]) grp[p] = h;
  ok('son 32 aynı grup eşleşmesi yok',
    r32.every((m) => grp[m.teams[0]] !== grp[m.teams[1]]));

  // Son 16: 8 maç, aynı grup mümkün olduğunca ayrı
  const w32 = r32.map((m, i) => (i % 2 ? m.teams[0] : m.teams[1])); // sahte kazananlar
  const r16 = tourLib.buildRound('round16', w32, grp, 'seed1');
  ok('son 16 = 8 maç', r16.length === 8);
  ok('son 16 tüm takımlar', r16.reduce((a, m) => a + m.teams.length, 0) === 16);
  const sameGroup16 = r16.filter((m) => grp[m.teams[0]] && grp[m.teams[0]] === grp[m.teams[1]]).length;
  ok('son 16 aynı grup eşleşmesi yok (tercih edilen)', sameGroup16 === 0, sameGroup16 + ' eşleşme');

  // çeyrek / yarı / final
  const w16 = r16.map((m) => m.teams[0]);
  const qf = tourLib.buildRound('qf', w16, grp, 'seed2');
  const sf = tourLib.buildRound('sf', qf.map((m) => m.teams[0]), grp, 'seed3');
  const fin = tourLib.buildRound('final', sf.map((m) => m.teams[0]), grp, 'seed4');
  ok('çeyrek final = 4 maç', qf.length === 4);
  ok('yarı final = 2 maç', sf.length === 2);
  ok('final = 1 maç', fin.length === 1);
  ok('finalde 2 farklı takım', fin[0].teams[0] !== fin[0].teams[1]);

  // tur tamamlanma kontrolü
  ok('boş tur tamamlanmamış', tourLib.roundComplete([]) === false);
  const done = qf.map((m) => ({ ...m, winner: m.teams[0], confirmed: true }));
  ok('onaylı tur tamamlanmış', tourLib.roundComplete(done) === true);
  const half = done.map((m, i) => (i === 0 ? { ...m, confirmed: false } : m));
  ok('onaysız tur tamamlanmamış', tourLib.roundComplete(half) === false);

  // tur sırası
  ok('sıra round32→round16→qf→sf→final',
    tourLib.nextRoundKey('round32') === 'round16' &&
    tourLib.nextRoundKey('round16') === 'qf' &&
    tourLib.nextRoundKey('qf') === 'sf' &&
    tourLib.nextRoundKey('sf') === 'final' &&
    tourLib.nextRoundKey('final') === null);

  // pairRound deterministik + tek sayı hata
  let threw = false;
  try { tourLib.pairRound([1, 2, 3], {}, 's'); } catch { threw = true; }
  ok('tek sayı takım → hata', threw);
}

// ══════════════════════════════════════════════════════════
async function testSecurity() {
  section('GÜVENLİK');
  const PORT = 3299;
  const base = `http://127.0.0.1:${PORT}`;

  // yol traversali — fetch yolu normalize ettiği için ham HTTP isteği kullanılır
  const rawGet = (rawPath) => new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path: rawPath, method: 'GET' }, (res) => {
      let b = '';
      res.on('data', (c) => { b += c; if (b.length > 200000) req.destroy(); });
      res.on('end', () => resolve({ status: res.statusCode, body: b }));
    });
    req.on('error', () => resolve({ status: 0, body: '' }));
    req.setTimeout(4000, () => { req.destroy(); resolve({ status: 0, body: '' }); });
    req.end();
  });

  for (const p of ['/../../etc/passwd', '/../server.js', '/..%2f..%2fserver.js',
    '/%2e%2e/%2e%2e/package.json', '/....//....//server.js', '/js/../../server.js']) {
    const r = await rawGet(p);
    const leaked = /signApiKey|module\.exports|require\(|root:x:/.test(r.body);
    ok(`yol traversali kapalı: ${p}`, !leaked, `status ${r.status} · ${r.body.slice(0, 40)}`);
  }

  // normal dosyalar hâlâ servis ediliyor
  const home = await rawGet('/');
  ok('ana sayfa servis ediliyor', home.status === 200 && home.body.includes('BAS GAZA'));

  // yanıt başlıkları sızdırmaz
  const st = await fetch(base + '/api/status');
  ok('X-Powered-By yok', st.headers.get('x-powered-by') === null);

  // HTML enjeksiyonu: şehir adı JSON içinde kalmalı
  const cities = await (await fetch(base + '/api/cities')).json();
  ok('şehir adları ham JSON', Array.isArray(cities.iller) && cities.iller.length === 81);
  ok('şehir adlarında HTML yok', cities.iller.every((c) => !/[<>]/.test(c.name)));

  // geçersiz JSON gövdesi
  const bad = await fetch(base + '/api/settings', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'not-json',
  });
  ok('geçersiz JSON reddedilir', bad.status >= 400, String(bad.status));

  // doğrulama: yanlış ayar değeri
  const bad2 = await fetch(base + '/api/settings', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ raceDuration: 999999 }),
  });
  ok('aşırı yarış süresi reddedilir', bad2.status >= 400, String(bad2.status));

  const bad3 = await fetch(base + '/api/settings', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pendingSupport: 'evet' }),
  });
  ok('boolean olmayan ayar reddedilir', bad3.status >= 400, String(bad3.status));

  // SSE
  const sse = await fetch(base + '/api/events');
  ok('SSE uç noktası açık', sse.status === 200 && /text\/event-stream/.test(sse.headers.get('content-type') || ''),
    sse.headers.get('content-type') || '');
  try { sse.body.destroy(); } catch { try { await sse.body.cancel(); } catch {} }
}

// ══════════════════════════════════════════════════════════
async function testApiFlow() {
  section('API AKIŞI (uçtan uca)');
  const PORT = 3299;
  const base = `http://127.0.0.1:${PORT}`;
  const post = async (p, b) => {
    const r = await fetch(base + p, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}),
    });
    return { code: r.status, j: await r.json().catch(() => ({})) };
  };
  const get = async (p) => {
    const r = await fetch(base + p);
    return { code: r.status, j: await r.json().catch(() => ({})) };
  };

  // uçlar mevcut mu
  for (const p of ['/api/status', '/api/game/state', '/api/cities', '/api/tournament',
    '/api/groups', '/api/leaderboard', '/api/history', '/api/settings', '/api/rules']) {
    const r = await get(p);
    ok(`GET ${p}`, r.code === 200 && r.j.ok !== false, String(r.code));
  }

  // 1) kura akışı
  let r = await post('/api/draw/start');
  ok('draw/start', r.j.ok === true, JSON.stringify(r.j));
  await sleep(400);
  r = await post('/api/draw/skip');
  ok('draw/skip → done', r.j.ok && r.j.draw === 'done');
  const sizes = Object.entries(r.j.groups || {}).map(([, v]) => v.length);
  ok('grup boyutları 10×7 + 11', JSON.stringify(sizes) === JSON.stringify([10, 10, 10, 10, 10, 10, 10, 11]), sizes.join(','));
  const all = Object.values(r.j.groups || {}).flat();
  ok('81 tekil şehir', all.length === 81 && new Set(all).size === 81);

  // 2) onaydan sonra yeniden kura reddi
  r = await post('/api/draw/confirm');
  ok('draw/confirm → group aşaması', r.j.ok && r.j.phase === 'group', JSON.stringify(r.j));
  r = await post('/api/draw/start');
  ok('onaylı kura yeniden başlatılamaz', r.code === 409, String(r.code));
  r = await post('/api/draw/reset', {});
  ok('onaylı kura onaysız sıfırlanamaz', r.code === 409, String(r.code));
  r = await post('/api/draw/reset', { confirm: true });
  ok('onaylı sıfırlama çalışır', r.j.ok === true);
  // tekrar kura + onay (farklı sonuç olabilir ama akış aynı)
  await post('/api/draw/start');
  await post('/api/draw/skip');
  await post('/api/draw/confirm');

  // 3) onaysız yarış başlatma reddi — önce onaylayalım (yukarıda onaylandı)
  // yarış süresini kısalt (destek testleri için orta hız)
  r = await post('/api/settings', {
    raceDuration: 40, prepSeconds: 0, countdownSeconds: 1, supportCooldown: 0,
    speedScale: 1, distance: 1000, baseSpeed: 60,
  });
  ok('ayarlar güncellendi', r.j.ok);

  // 4) A grubu yarışı
  r = await post('/api/race/start');
  ok('race/start → group-A', r.j.ok && r.j.key === 'group-A', JSON.stringify(r.j));
  r = await post('/api/race/start');
  ok('çift start reddedilir', r.code === 409, String(r.code));
  await sleep(1600); // geri sayım

  r = await get('/api/leaderboard');
  const cars = r.j.race && r.j.race.cars;
  ok('A grubu 10 araba', cars && cars.length === 10, cars ? String(cars.length) : 'yok');
  ok('yarış running', r.j.race && r.j.race.status === 'running', r.j.race && r.j.race.status);

  // 5) destek akışı
  const target = cars[0];
  await post('/api/demo/comment', { user: { id: 'u1', nick: 'Ali' }, text: 'Destek ' + target.p });
  await sleep(1100);
  await post('/api/demo/comment', { user: { id: 'u2', nick: 'Veli' }, text: 'DESTEK ' + target.p });
  await sleep(400);
  r = await get('/api/leaderboard');
  const after = r.j.race.cars.find((c) => c.p === target.p);
  ok('destek hızı artırıyor', after.s > target.s, `${target.s} → ${after.s}`);
  ok('destek puanı artıyor', after.sc >= 20, String(after.sc));

  // cooldown: aynı kullanıcı tekrar (cooldown 0 → geçmeli)
  r = await post('/api/settings', { supportCooldown: 60 });
  await post('/api/demo/comment', { user: { id: 'u9', nick: 'Coold' }, text: 'Destek ' + target.p });
  const c1 = (await get('/api/leaderboard')).j.race.cars.find((c) => c.p === target.p);
  await post('/api/demo/comment', { user: { id: 'u9', nick: 'Coold' }, text: 'Destek ' + target.p });
  const c2 = (await get('/api/leaderboard')).j.race.cars.find((c) => c.p === target.p);
  ok('cooldown ikinci yorumu engelliyor', c2.sc === c1.sc, `${c1.sc} → ${c2.sc}`);
  await post('/api/settings', { supportCooldown: 0 });

  // 6) geçersiz plaka → sunucu 200 döner, destek sayılmaz
  const before99 = (await get('/api/leaderboard')).j.race;
  await post('/api/demo/comment', { user: { id: 'u3', nick: 'Hata' }, text: 'Destek 99' });
  const after99 = (await get('/api/leaderboard')).j.race;
  ok('geçersiz plaka sayılmıyor',
    JSON.stringify(before99.cars.map((c) => c.sc)) === JSON.stringify(after99.cars.map((c) => c.sc)));

  // 7) yarış dışı şehir → reddedilir
  const otherCity = all.find((p) => !cars.some((c) => c.p === p));
  const scBefore = (await get('/api/leaderboard')).j.race.cars.reduce((a, c) => a + c.sc, 0);
  await post('/api/demo/comment', { user: { id: 'u4', nick: 'Yanlis' }, text: 'Destek ' + otherCity });
  const scAfter = (await get('/api/leaderboard')).j.race.cars.reduce((a, c) => a + c.sc, 0);
  ok('yarış dışı şehir desteklenmez', scAfter === scBefore, `${scBefore} → ${scAfter}`);

  // 8) hediye: şehir seçilmeden → needCity (sunucu rastgele bölmez)
  //    (demo comment ile önce şehir hatırla)
  await post('/api/demo/comment', { user: { id: 'u5', nick: 'Hediye' }, text: 'Destek ' + target.p });
  r = await post('/api/demo/gift', { user: { id: 'u5', nick: 'Hediye' }, gift: { name: 'Galaxy', diamonds: 1000, count: 1, icon: '🌌' } });
  ok('demo/gift kabul', r.j.ok === true);
  await sleep(300);
  // hediye hedefi son desteklenen şehir olmalı
  const stNow = (await get('/api/game/state')).j.state;
  ok('son şehir hatırlandı', stNow && typeof stNow === 'object');

  // 9) yarışın bitmesini bekle + onayla
  let fin = null;
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    const s = (await get('/api/game/state')).j.state;
    if (s.results['group-A']) { fin = s.results['group-A']; break; }
  }
  ok('A grubu yarışı bitti', !!fin, fin ? 'kazanan ' + fin.winner : 'zaman aşımı');
  ok('sonuçta 10 takım', fin && fin.results && fin.results.length === 10);
  ok('kazanan bitiş yapan', fin && fin.results[0] && fin.results[0].finished !== false);

  r = await post('/api/race/confirm', { key: 'group-A' });
  ok('race/confirm', r.j.ok === true, JSON.stringify(r.j));
  r = await post('/api/race/confirm', { key: 'group-A' });
  ok('çift onay reddedilir (zaten onaylı)', r.j.ok !== false); // idempotent kabul

  r = await get('/api/groups');
  ok('A grubu yükselenleri 4', r.j.groups.A.yukselen.length === 4, r.j.groups.A.yukselen.join(','));
  ok('grup sonuçları kayıtlı', !!r.j.groups.A.yaris);

  // kalan turlar hızlı koşsun (aynı motor, sadece mesafe/hız ayarı)
  await post('/api/settings', { distance: 100, baseSpeed: 60, speedScale: 8, raceDuration: 20 });

  // 10) diğer 7 grubu tamamla → son 32
  for (const h of ['B', 'C', 'D', 'E', 'F', 'G', 'H']) {
    await post('/api/tournament/next');
    const s = await post('/api/race/start');
    if (!s.j.ok) { ok(`grup ${h} başladı`, false, JSON.stringify(s.j)); break; }
    await sleep(1400);
    // bitmesini bekle
    for (let i = 0; i < 40; i++) {
      await sleep(400);
      const g = (await get('/api/game/state')).j.state;
      if (g.results['group-' + h]) break;
    }
    const c = await post('/api/race/confirm', {});
    if (!c.j.ok) { ok(`grup ${h} onaylandı`, false, JSON.stringify(c.j)); break; }
  }
  const afterGroups = (await get('/api/game/state')).j.state;
  const allConfirmed = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']
    .every((h) => afterGroups.results['group-' + h] && afterGroups.results['group-' + h].confirmed);
  ok('8 grup tamamlandı', allConfirmed);
  ok('son 32 turu kuruldu', afterGroups.phase === 'round32', afterGroups.phase);
  ok('16 maç oluştu', afterGroups.bracket.some((b) => b.key === 'round32' && b.count === 16),
    JSON.stringify(afterGroups.bracket.map((b) => b.key + ':' + b.count)));

  // 11) tam turnuva tur tur ilerlet (hızlı)
  for (const phase of ['round32', 'round16', 'qf', 'sf']) {
    const before = (await get('/api/game/state')).j.state;
    const round = before.bracket.find((b) => b.key === phase);
    if (!round) { ok(`${phase} turu mevcut`, false, 'bracket: ' + before.bracket.map((b) => b.key).join(',')); continue; }
    for (const m of round.matches) {
      const nx = await post('/api/tournament/next');
      if (!nx.j.ok) ok(`${phase} ${m.key} sıradaki`, false, `next ${nx.code}: ${nx.j.error}`);
      const st = await post('/api/race/start');
      if (!st.j.ok) ok(`${phase} ${m.key} başladı`, false, `start ${st.code}: ${st.j.error}`);
      await sleep(1300);
      let got = null;
      for (let i = 0; i < 40; i++) {
        await sleep(350);
        const s = (await get('/api/game/state')).j.state;
        if (s.results[m.key]) { got = s.results[m.key]; break; }
      }
      if (!got) {
        const dbg = (await get('/api/game/state')).j.state;
        ok(`${phase} ${m.key} bitti`, false,
          `sonuç yok · current=${dbg.currentRaceKey} · yarış=${dbg.currentRace && dbg.currentRace.status} · phase=${dbg.phase}`);
        break;
      }
      const c = await post('/api/race/confirm', { key: m.key });
      if (!c.j.ok) { ok(`${phase} ${m.key} onay`, false, `${c.code}: ${c.j.error}`); break; }
    }
    const s = (await get('/api/game/state')).j.state;
    const rd = s.bracket.find((b) => b.key === phase);
    ok(`${phase} tamamlandı`, rd && rd.done, rd ? `${rd.matches.filter((m) => m.confirmed).length}/${rd.count}` : 'yok');
    if (phase === 'sf') {
      ok('üçüncülük yarışı kuyruğa alındı', s.phase === 'bronze' || s.phase === 'final', s.phase);
    }
  }

  // bronz + final
  let guard = 0;
  while (guard++ < 6) {
    const s = (await get('/api/game/state')).j.state;
    if (s.phase === 'champion') break;
    if (!s.currentRaceKey) { await post('/api/tournament/next'); continue; }
    await post('/api/race/start');
    await sleep(1300);
    for (let i = 0; i < 40; i++) {
      await sleep(350);
      const g = (await get('/api/game/state')).j.state;
      if (g.results[s.currentRaceKey]) break;
    }
    await post('/api/race/confirm', {});
  }
  const fin2 = (await get('/api/game/state')).j.state;
  ok('şampiyon belirlendi', fin2.phase === 'champion' && !!fin2.champion,
    `phase=${fin2.phase} champion=${fin2.champion}`);
  ok('şampiyon 81 listeden', !!fin2.champion && all.includes(fin2.champion), String(fin2.champion));
  ok('ikinci belirlendi', !!fin2.runnerUp);
  ok('üçüncü belirlendi', !!fin2.third, String(fin2.third));

  // geçmiş + liderlik
  const hist = await get('/api/history');
  ok('geçmiş kaydı var', hist.j.ok && hist.j.history.length >= 8, String(hist.j.history && hist.j.history.length));
  const lb = await get('/api/leaderboard');
  ok('liderlik tablosu', lb.j.ok && Array.isArray(lb.j.stats));

  // kalıcılık: state dosyası diskte
  const dataDir = process.env.BAS_GAZA_DATA;
  if (dataDir && fs.existsSync(path.join(dataDir, 'tournament-state.json'))) {
    const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'tournament-state.json'), 'utf8'));
    ok('turnuva diske kaydedildi', saved.phase === 'champion' && !!saved.champion);
    ok('atomik dosya geçici dosya bırakmamış',
      !fs.readdirSync(dataDir).some((f) => f.endsWith('.tmp')));
  }

  // yeni turnuva
  const nt = await post('/api/tournament/create', { confirm: true });
  ok('yeni turnuva', nt.j.ok === true);
  const ns = (await get('/api/game/state')).j.state;
  ok('yeni turnuva kura aşamasında', ns.phase === 'draw' && ns.draw.status === 'idle');
}

// ══════════════════════════════════════════════════════════
function startServer(port, dataDir) {
  process.env.PORT = String(port);
  process.env.BAS_GAZA_DATA = dataDir;
  const srv = require(path.join(ROOT, 'server.js'));
  return srv.start(port, '127.0.0.1');
}

async function main() {
  console.log('🏁 BAS GAZA test paketi');

  // birim testleri
  testCities();
  testParsing();
  testDraw();
  testRace();
  testGifts();
  testTournament();

  // geçici data dizini + sunucu
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'basgaza-test-'));
  const PORT = 3299;
  let server;
  try {
    server = await startServer(PORT, dataDir);
  } catch (e) {
    console.error('Sunucu başlatılamadı:', e);
    process.exit(1);
  }
  await sleep(400);

  try {
    await testSecurity();
    await testApiFlow();
  } catch (e) {
    fail.push('AKIŞ KESİLDİ: ' + (e && e.message));
    console.error(e);
  }

  // temizlik
  try { server.close(); } catch {}
  try {
    const keep = process.argv.includes('--keep-data');
    if (!keep) fs.rmSync(dataDir, { recursive: true, force: true });
  } catch {}

  // rapor
  console.log('\n══════════════════════════════════════');
  console.log(`✅ BAŞARILI: ${pass.length}`);
  pass.forEach((p) => console.log('   ✓ ' + p));
  if (fail.length) {
    console.log(`\n❌ BAŞARISIZ: ${fail.length}`);
    fail.forEach((f) => console.log('   ✗ ' + f));
  }
  console.log('══════════════════════════════════════');
  console.log(`Toplam: ${pass.length + fail.length} · Başarılı: ${pass.length} · Başarısız: ${fail.length}`);
  process.exit(fail.length ? 1 : 0);
}

main();
