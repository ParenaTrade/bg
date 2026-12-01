// BAS GAZA — turnuva durumu (istemci aynası) ve ekran yönetimi.
(function () {
  const BG = window.BG;

  const T = BG.tournament = {
    state: null,
    screen: 'intro',        // intro | draw | groups | race | bracket | champion
    groupTab: 'A',
    bracketTab: null,
    raceMessage: '',
    changedAt: 0,
  };

  const ORDER = ['round32', 'round16', 'qf', 'sf', 'final', 'bronze'];

  T.apply = (st) => {
    if (!st) return;
    const prev = T.state;
    T.state = st;
    T.changedAt = performance.now();
    if (st.phase === 'champion') T.screen = 'champion';
    else T.syncScreen();
    if (!prev || prev.tournamentId !== st.tournamentId) {
      BG.race.reset();
      BG.effects.reset();
    }
  };

  // Aşama + yarış durumundan doğru ekranı seç
  T.syncScreen = () => {
    const st = T.state;
    if (!st) return;
    const race = BG.race.snap;
    const raceActive = race && ['prep', 'countdown', 'running', 'finished', 'paused'].includes(race.status)
      && race.key === st.currentRaceKey;

    if (st.phase === 'champion') { T.screen = 'champion'; return; }
    if (raceActive) { T.screen = 'race'; return; }

    if (st.phase === 'draw') {
      if (st.draw.status === 'idle') T.screen = 'intro';
      else T.screen = st.draw.status === 'done' ? 'groups' : 'draw';
      return;
    }
    T.screen = st.phase === 'group' ? 'groups' : 'bracket';
  };

  T.phaseLabel = () => (T.state && T.state.phaseLabel) || 'HAZIRLANIYOR';

  T.round = (key) => {
    const st = T.state;
    if (!st || !st.bracket) return null;
    return st.bracket.find((b) => b.key === key) || null;
  };

  // Sıradaki yarışın etiketi
  T.currentLabel = () => {
    const st = T.state;
    if (!st) return '';
    const key = st.currentRaceKey;
    if (!key) return st.phaseLabel;
    if (key.startsWith('group-')) return 'GRUP ' + key.slice(6) + ' YARIŞI';
    const r = T.round(T.roundKeyOf(key));
    if (r) return r.label;
    return key;
  };

  T.roundKeyOf = (key) => {
    const m = /^(r32|round32|r16|round16|qf|sf|final|bronze)-\d+$/.exec(key || '');
    if (!m) return null;
    return {
      r32: 'round32', round32: 'round32',
      r16: 'round16', round16: 'round16',
      qf: 'qf', sf: 'sf', final: 'final', bronze: 'bronze',
    }[m[1]] || null;
  };

  T.isDrawScreen = () => T.state && T.state.phase === 'draw';
  T.order = ORDER;
})();
