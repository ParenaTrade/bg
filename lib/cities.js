// BAS GAZA — 81 il verisi + sehir eslestirme (plaka / sehir adi).
const fs = require('fs');
const path = require('path');

const GROUP_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const DEFAULT_CAPACITIES = { A: 10, B: 10, C: 10, D: 10, E: 10, F: 10, G: 10, H: 11 };

// Turkce karakterleri sadelestirip kucuk harfe cevir: "İstanbul" -> "istanbul", "Şanlıurfa" -> "sanliurfa"
function normalize(str) {
  return String(str || '')
    .toLocaleLowerCase('tr')
    .replace(/İ/g, 'i').replace(/I/g, 'i')
    .replace(/ı/g, 'i').replace(/İ/g, 'i')
    .replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u')
    .replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ş/g, 's')
    .replace(/ö/g, 'o').replace(/ü/g, 'u')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function loadCities(dir) {
  const file = path.join(dir, 'iller.json');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const list = Array.isArray(raw) ? raw : raw.iller;
  if (!Array.isArray(list)) throw new Error('iller.json icinde "iller" dizisi yok');

  const byPlate = new Map();
  const byName = new Map();
  const cities = [];

  for (const c of list) {
    const plate = String(c.plate || '').padStart(2, '0');
    if (!/^\d{2}$/.test(plate)) throw new Error('Gecersiz plaka: ' + JSON.stringify(c.plate));
    const n = +plate;
    if (n < 1 || n > 81) throw new Error('Plaka 01-81 disi: ' + plate);
    if (byPlate.has(plate)) throw new Error('Yinelenen plaka: ' + plate);
    const name = String(c.name || '').trim();
    if (!name) throw new Error('Sehir adi bos: ' + plate);
    const key = normalize(name);
    if (byName.has(key)) throw new Error('Yinelenen sehir adi: ' + name);

    const city = {
      id: c.id || 'city-' + plate,
      plate,
      name,
      color: c.color || '#E63946',
      accent: c.accent || c.color || '#FFD166',
    };
    byPlate.set(plate, city);
    byName.set(key, city);
    cities.push(city);
  }

  if (cities.length !== 81) throw new Error('Il sayisi 81 olmali, bulundu: ' + cities.length);

  // Plaka sirasi 01..81 eksiksiz mi?
  for (let i = 1; i <= 81; i++) {
    const p = String(i).padStart(2, '0');
    if (!byPlate.has(p)) throw new Error('Eksik plaka: ' + p);
  }

  // Arama indeksi: "34", "istanbul", "istanbul il" gibi
  const lookup = new Map();
  for (const c of cities) {
    lookup.set(c.plate, c);
    lookup.set(String(+c.plate), c);
    lookup.set(normalize(c.name), c);
  }

  return { cities, byPlate, byName, lookup };
}

// Metinden sehir bul. Gecersizse null.
// Eslestirme sirasi: tam eslesme -> ozel ad -> onek (afyon -> Afyonkarahisar)
// -> icerme (maras -> Kahramanmaraş), belirsiz (birden cok eslesme) -> null.
function resolveCity(index, token) {
  const t = normalize(token);
  if (!t) return null;
  if (/^\d{1,2}$/.test(t)) {
    const plate = t.padStart(2, '0');
    if (+plate < 1 || +plate > 81) return null;
    return index.byPlate.get(plate) || null;
  }

  const exact = index.byName.get(t);
  if (exact) return exact;

  // 1) önek eşleşmesi (en az 4 karakter): "afyon" -> Afyonkarahisar
  if (t.length >= 4) {
    let hit = null, count = 0;
    for (const c of index.cities) {
      const n = normalize(c.name);
      if (n.startsWith(t) || (n.length >= 4 && t.startsWith(n))) { hit = c; count++; }
    }
    if (count === 1) return hit;
  }

  // 2) içerme eşleşmesi (en az 4 karakter, tek sonuç): "maras" -> Kahramanmaraş
  if (t.length >= 4) {
    let hit = null, count = 0;
    for (const c of index.cities) {
      if (normalize(c.name).includes(t)) { hit = c; count++; }
    }
    if (count === 1) return hit;
  }

  return null;
}

function loadCapacities(dir) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(dir, 'gruplar.json'), 'utf8'));
    const caps = {};
    let total = 0;
    for (const g of j.gruplar || []) {
      const h = String(g.harfi || g.harf || '').toUpperCase();
      const k = Number(g.kapasite);
      if (!GROUP_LETTERS.includes(h) || !Number.isInteger(k) || k < 1) continue;
      caps[h] = k;
      total += k;
    }
    if (total !== 81 || Object.keys(caps).length !== 8) {
      console.warn('[gruplar] kapasiteler gecersiz, varsayilana donuluyor');
      return { ...DEFAULT_CAPACITIES };
    }
    return caps;
  } catch {
    return { ...DEFAULT_CAPACITIES };
  }
}

module.exports = { normalize, loadCities, resolveCity, loadCapacities, GROUP_LETTERS, DEFAULT_CAPACITIES };
