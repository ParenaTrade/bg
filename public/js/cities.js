// BAS GAZA — 81 il verisi (sunucudan /api/cities ile gelir; bağlantı yoksa gömülü yedek)
(function () {
  const BG = window.BG;

  // Yedek: sunucuya ulaşılamazsa sahne yine çalışsın (aynı liste, iller.json ile eşleşir)
  const FALLBACK = [
    ['01', 'Adana'], ['02', 'Adıyaman'], ['03', 'Afyonkarahisar'], ['04', 'Ağrı'], ['05', 'Amasya'],
    ['06', 'Ankara'], ['07', 'Antalya'], ['08', 'Artvin'], ['09', 'Aydın'], ['10', 'Balıkesir'],
    ['11', 'Bilecik'], ['12', 'Bingöl'], ['13', 'Bitlis'], ['14', 'Bolu'], ['15', 'Burdur'],
    ['16', 'Bursa'], ['17', 'Çanakkale'], ['18', 'Çankırı'], ['19', 'Çorum'], ['20', 'Denizli'],
    ['21', 'Diyarbakır'], ['22', 'Edirne'], ['23', 'Elazığ'], ['24', 'Erzincan'], ['25', 'Erzurum'],
    ['26', 'Eskişehir'], ['27', 'Gaziantep'], ['28', 'Giresun'], ['29', 'Gümüşhane'], ['30', 'Hakkari'],
    ['31', 'Hatay'], ['32', 'Isparta'], ['33', 'Mersin'], ['34', 'İstanbul'], ['35', 'İzmir'],
    ['36', 'Kars'], ['37', 'Kastamonu'], ['38', 'Kayseri'], ['39', 'Kırklareli'], ['40', 'Kırşehir'],
    ['41', 'Kocaeli'], ['42', 'Konya'], ['43', 'Kütahya'], ['44', 'Malatya'], ['45', 'Manisa'],
    ['46', 'Kahramanmaraş'], ['47', 'Mardin'], ['48', 'Muğla'], ['49', 'Muş'], ['50', 'Nevşehir'],
    ['51', 'Niğde'], ['52', 'Ordu'], ['53', 'Rize'], ['54', 'Sakarya'], ['55', 'Samsun'],
    ['56', 'Siirt'], ['57', 'Sinop'], ['58', 'Sivas'], ['59', 'Tekirdağ'], ['60', 'Tokat'],
    ['61', 'Trabzon'], ['62', 'Tunceli'], ['63', 'Şanlıurfa'], ['64', 'Uşak'], ['65', 'Van'],
    ['66', 'Yozgat'], ['67', 'Zonguldak'], ['68', 'Aksaray'], ['69', 'Bayburt'], ['70', 'Karaman'],
    ['71', 'Kırıkkale'], ['72', 'Batman'], ['73', 'Şırnak'], ['74', 'Bartın'], ['75', 'Ardahan'],
    ['76', 'Iğdır'], ['77', 'Yalova'], ['78', 'Karabük'], ['79', 'Kilis'], ['80', 'Osmaniye'],
    ['81', 'Düzce'],
  ];

  const norm = (s) => String(s || '').toLocaleLowerCase('tr')
    .replace(/İ/g, 'i').replace(/I/g, 'i').replace(/ı/g, 'i')
    .replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ş/g, 's')
    .replace(/ö/g, 'o').replace(/ü/g, 'u')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');

  const C = BG.cities = {
    list: [],
    byPlate: new Map(),
    byName: new Map(),
    ready: false,
    _ls: [],
  };

  C.onReady = (fn) => { if (C.ready) fn(); else C._ls.push(fn); };

  function index(list) {
    C.list = list;
    C.byPlate = new Map();
    C.byName = new Map();
    for (const c of list) {
      const plate = String(c.plate).padStart(2, '0');
      C.byPlate.set(plate, c);
      C.byName.set(norm(c.name), c);
    }
    C.ready = list.length === 81;
    C._ls.forEach((f) => { try { f(); } catch {} });
    C._ls = [];
  }

  C.get = (plate) => C.byPlate.get(String(plate).padStart(2, '0')) || null;
  C.nameOf = (plate) => { const c = C.get(plate); return c ? c.name : plate; };
  C.colorOf = (plate) => { const c = C.get(plate); return c ? c.color : '#8892a8'; };

  // Açılışta bir kez çekilir; sunucu yoksa yedek kullanılır.
  C.load = async () => {
    try {
      const r = await fetch('/api/cities', { cache: 'no-store' });
      const j = await r.json();
      if (j.ok && Array.isArray(j.iller) && j.iller.length === 81) { index(j.iller); return true; }
    } catch {}
    index(FALLBACK.map(([plate, name]) => ({
      plate, name,
      id: 'city-' + plate,
      color: BG.hslHex((BG.hash(plate) % 360), 65, 52),
      accent: BG.hslHex((BG.hash(plate + 'a') % 360), 70, 60),
    })));
    return false;
  };

  BG.hslHex = (h, s, l) => {
    h = ((h % 360) + 360) % 360;
    const c = (1 - Math.abs((2 * l) / 100 - 1)) * (s / 100);
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l / 100 - c / 2;
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
      : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    const t = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
    return '#' + t(r) + t(g) + t(b);
  };
})();
