// BAS GAZA — hediye kuralları (istemci). Asıl kaynak sunucudaki hediyeler.json'dur.
(function () {
  const BG = window.BG;

  const G = BG.gifts = {
    types: [],
    examples: [],
    ready: false,
  };

  G.load = async () => {
    try {
      const r = await fetch('/api/rules', { cache: 'no-store' });
      const j = await r.json();
      if (Array.isArray(j.hediyeTurleri) && j.hediyeTurleri.length) {
        G.types = j.hediyeTurleri;
        G.examples = j.ornekHediyeler || [];
        G.ready = true;
      }
    } catch {}
    if (!G.ready) {
      G.types = [
        { tur: 'destek', etiket: 'Küçük hız desteği', ikon: '🌹', elmasMin: 1, elmasMax: 9, hiz: 1.1, sure: 3 },
        { tur: 'turbo', etiket: 'Turbo', ikon: '🚀', elmasMin: 10, elmasMax: 99, hiz: 2.6, sure: 6 },
        { tur: 'super', etiket: 'Super turbo', ikon: '⚡', elmasMin: 100, elmasMax: 999, hiz: 4.2, sure: 9 },
        { tur: 'rocket', etiket: 'Roket', ikon: '💥', elmasMin: 1000, elmasMax: Infinity, hiz: 6.5, sure: 12 },
      ];
      G.ready = true;
    }
    return G.types;
  };

  // Demo hediyeleri (panel butonları)
  G.DEMO = [
    { key: 'rose', name: 'Rose', id: '5655', diamonds: 1, count: 1, icon: '🌹' },
    { key: 'heart', name: 'Heart', diamonds: 5, count: 1, icon: '💗' },
    { key: 'parfum', name: 'Parfüm', diamonds: 20, count: 1, icon: '🧴' },
    { key: 'turbo', name: 'Sports Car', diamonds: 60, count: 1, icon: '🏎️' },
    { key: 'super', name: 'Confetti', diamonds: 150, count: 1, icon: '🎊' },
    { key: 'rocket', name: 'Galaxy', diamonds: 1000, count: 1, icon: '🌌' },
  ];

  G.match = (gift) => {
    const dia = Number(gift && gift.diamonds) || 0;
    let best = null;
    for (const t of G.types) if (dia >= t.elmasMin && dia <= (t.elmasMax == null ? Infinity : t.elmasMax)) {
      if (!best || t.elmasMin > best.elmasMin) best = t;
    }
    return best;
  };
})();
