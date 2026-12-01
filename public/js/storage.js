// BAS GAZA — yerel önbellek.
// Sunucuya ulaşılamasa bile sahne son bilinen turnuva durumunu göstermeye devam eder.
(function () {
  const BG = window.BG;
  const KEY = 'bg_state_v1';

  const storage = BG.storage = {
    save(state) {
      try {
        localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), state }));
      } catch {}
    },
    load() {
      try {
        const raw = localStorage.getItem(KEY);
        if (!raw) return null;
        const j = JSON.parse(raw);
        // 24 saatten eski kayıt gösterilmez (yanıltıcı olmasın)
        if (!j || !j.state || Date.now() - j.at > 86400000) return null;
        return j.state;
      } catch { return null; }
    },
    clear() { try { localStorage.removeItem(KEY); } catch {} },
  };
})();
