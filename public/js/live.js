// BAS GAZA — TikTok bağlantı arayüzü (panel).
(function () {
  const BG = window.BG;

  const L = BG.live = { current: null };

  L.init = () => {
    const form = document.getElementById('liveForm');
    const input = document.getElementById('liveUser');
    const btn = document.getElementById('liveBtn');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const u = input.value.trim();
      if (!u) return;
      // bağlıysa önce kes, değilse bağlan
      const st = L.current;
      if (st && (st.state === 'live' || st.state === 'connecting' || st.state === 'waiting')) {
        try { await fetch('/api/disconnect', { method: 'POST' }); } catch {}
        L.set({ state: 'idle', message: 'Bağlantı kesildi' });
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Bağlanıyor…';
      try {
        await fetch('/api/connect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: u }),
        });
      } catch {}
      setTimeout(() => { btn.disabled = false; L.renderBtn(); }, 1200);
    });

    fetch('/api/status').then((r) => r.json()).then((j) => {
      if (j.savedUsername && input && !input.value) input.value = j.savedUsername;
      if (j.status) L.set(j.status);
    }).catch(() => {});
  };

  L.renderBtn = () => {
    const btn = document.getElementById('liveBtn');
    if (!btn) return;
    const st = L.current;
    if (st && (st.state === 'live' || st.state === 'connecting' || st.state === 'waiting')) {
      btn.textContent = 'Kes';
      btn.classList.add('stop');
    } else {
      btn.textContent = 'Bağlan';
      btn.classList.remove('stop');
    }
  };

  L.set = (st) => {
    L.current = st;
    L.renderBtn();
    const msg = document.getElementById('liveMsg');
    if (msg && st) {
      msg.textContent = st.message ? st.message : 'Bağlı değil.';
      msg.className = 'sub' + (st.state === 'live' ? ' live' : st.state === 'error' ? ' err' : '');
    }
  };
})();
