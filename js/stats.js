// Statistiken aus gespeicherten X01-Spielen, pro Spieler-ID.
import { replay, dartScore } from './x01.js';

const oneDartFinish = (rest, outMode) => outMode === 'single' ? (rest >= 1 && rest <= 20) || rest === 25 || rest === 50
  : (rest >= 2 && rest <= 40 && rest % 2 === 0) || rest === 50;

export function x01Stats(games, playerId) {
  const s = {
    games: 0, wins: 0, legs: 0, legsWon: 0, darts: 0, points: 0,
    first9Points: 0, first9Darts: 0, s180: 0, s140: 0, s100: 0, s60: 0,
    highest: 0, highestCheckout: 0, bestLeg: null, checkoutAttempts: 0, checkoutHits: 0,
    busts: 0, fields: {}, doubles: {}, avgHistory: [],
  };
  for (const g of games) {
    if (g.mode !== 'x01') continue;
    const idx = g.players.findIndex(p => p.id === playerId);
    if (idx < 0) continue;
    replay(g);
    s.games++;
    if (g.winner === playerId) s.wins++;
    const out = g.settings.outMode;
    let gPts = 0, gDarts = 0;
    const legTurns = new Map();
    const legKeys = new Set();
    for (const t of g.turns) {
      legKeys.add(t.set + ':' + t.leg);
      if (t.p !== idx) continue;
      const k = t.set + ':' + t.leg;
      const n = (legTurns.get(k) || 0) + 1; legTurns.set(k, n);
      const pts = t.bust ? 0 : t.points;
      s.darts += t.darts.length; s.points += pts; gPts += pts; gDarts += t.darts.length;
      if (n <= 3) { s.first9Points += pts; s.first9Darts += t.darts.length; }
      if (t.darts.length === 3 || t.checkout) {
        if (pts === 180) s.s180++; else if (pts >= 140) s.s140++; else if (pts >= 100) s.s100++; else if (pts >= 60) s.s60++;
      }
      if (pts > s.highest) s.highest = pts;
      if (t.bust) s.busts++;
      let rest = t.before;
      for (const d of t.darts) {
        const key = d.f === 0 ? 'Miss' : (d.m === 3 ? 'T' : d.m === 2 ? 'D' : 'S') + d.f;
        s.fields[key] = (s.fields[key] || 0) + 1;
        if (oneDartFinish(rest, out)) {
          s.checkoutAttempts++;
          const dk = rest === 50 ? 'Bull' : 'D' + rest / 2;
          s.doubles[dk] = s.doubles[dk] || { tries: 0, hits: 0 }; s.doubles[dk].tries++;
          if (rest - dartScore(d) === 0) { s.checkoutHits++; s.doubles[dk].hits++; }
        }
        rest -= dartScore(d);
      }
      if (t.checkout) {
        s.legsWon++;
        if (t.before > s.highestCheckout) s.highestCheckout = t.before;
        let legDarts = 0;
        for (const u of g.turns) if (u.p === idx && u.set === t.set && u.leg === t.leg) legDarts += u.darts.length;
        if (g.settings.start === 501 && (s.bestLeg === null || legDarts < s.bestLeg)) s.bestLeg = legDarts;
      }
    }
    s.legs += legKeys.size;
    if (gDarts) s.avgHistory.push({ t: g.created, avg: gPts / gDarts * 3 });
  }
  s.avg = s.darts ? s.points / s.darts * 3 : 0;
  s.first9 = s.first9Darts ? s.first9Points / s.first9Darts * 3 : 0;
  s.checkoutRate = s.checkoutAttempts ? s.checkoutHits / s.checkoutAttempts : 0;
  s.avgHistory.sort((a, b) => a.t - b.t);
  return s;
}
