// BAS GAZA — puanlama ve istatistik aynası (istemci).
// Gerçek para/bahis yok: puanlar yalnızca sıralama ve gösteri amaçlıdır.
(function () {
  const BG = window.BG;

  const S = BG.scoring = {
    stats: new Map(), // plate -> { support, supporters, gifts, score, races, wins }
    leaderboard: [],
  };

  S.apply = (list) => {
    if (!Array.isArray(list)) return;
    S.stats.clear();
    for (const row of list) {
      S.stats.set(String(row.plate), row);
    }
    S.leaderboard = list.slice(0, 81);
  };

  S.get = (plate) => S.stats.get(String(plate)) || { support: 0, supporters: 0, gifts: 0, score: 0, races: 0, wins: 0 };

  S.top = (n = 10) => S.leaderboard.slice(0, n);

  // Yarış içi anlık sıralama puanı: mesafe + destek + hediye
  S.raceScore = (car) => {
    if (!car) return 0;
    return Math.round((car.d || 0) + (car.sc || 0));
  };
})();
