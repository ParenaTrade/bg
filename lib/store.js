// BAS GAZA — guvenli JSON depolama.
// Yazarken once .tmp dosyasina yazar, sonra atomik olarak asil dosyaya rename eder:
// yarim kalan kayit (elektrik kesintisi vb.) veri kaybina yol acmaz.
const fs = require('fs');
const path = require('path');

const pending = new Map(); // dosya -> timer

function writeAtomic(file, data) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  try {
    fs.renameSync(tmp, file);
  } catch (e) {
    // Windows'ta hedef acik olabilir: kopyala + tekrar dene
    try {
      fs.copyFileSync(tmp, file);
      fs.unlinkSync(tmp);
    } catch (e2) {
      try { fs.unlinkSync(tmp); } catch {}
      throw e2;
    }
  }
}

function readJson(file, fallback) {
  try {
    const raw = fs.readFileSync(file, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

// Anlik yaz (kritik isler: kura onayi, yariss sonucu, turnuva durumu)
function saveNow(file, data) {
  pending.delete(file);
  try {
    writeAtomic(file, data);
    return true;
  } catch (e) {
    console.error('[kayit] yazilamadi:', path.basename(file), e.message);
    return false;
  }
}

// Gecikmeli yaz (sik guncellenen durum): ard arda gelen yazimlari birlestirir
function saveSoon(file, data, delay = 400) {
  pending.set(file, data);
  if (pending.has(file + ':t')) return;
  const t = setTimeout(() => {
    const d = pending.get(file);
    pending.delete(file);
    pending.delete(file + ':t');
    if (d !== undefined) saveNow(file, d);
  }, delay);
  if (t.unref) t.unref();
  pending.set(file + ':t', t);
}

function flush() {
  for (const [k, v] of [...pending]) {
    if (k.endsWith(':t')) continue;
    clearTimeout(pending.get(k + ':t'));
    pending.delete(k + ':t');
    pending.delete(k);
    saveNow(k, v);
  }
}

module.exports = { writeAtomic, readJson, saveNow, saveSoon, flush };
