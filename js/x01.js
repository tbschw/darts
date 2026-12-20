// X01-Spiellogik: Der Spielstand wird immer aus der Liste der Aufnahmen (turns) neu berechnet.
// Ein Dart ist {m, f}: m = Multiplikator (1/2/3), f = Feld (0 = daneben, 1-20, 25 = Bull).

export const dartScore = d => d.m * d.f;
export const isDouble = d => d.m === 2 && (d.f >= 1 && d.f <= 20 || d.f === 25);
export const isTriple = d => d.m === 3 && d.f >= 1 && d.f <= 20;
export const dartLabel = d => d.f === 0 ? '–' : d.f === 25 ? (d.m === 2 ? 'Bull' : '25') : (d.m === 3 ? 'T' : d.m === 2 ? 'D' : '') + d.f;

export function validDart(d) {
  if (!d || ![1, 2, 3].includes(d.m)) return false;
  if (d.f === 0) return d.m === 1;
  if (d.f === 25) return d.m === 1 || d.m === 2;
  return Number.isInteger(d.f) && d.f >= 1 && d.f <= 20;
}

const openFor = (mode, d) => mode === 'single' || (mode === 'double' ? isDouble(d) : (isDouble(d) || isTriple(d)));
const closes = (mode, d) => mode === 'single' || (mode === 'double' ? isDouble(d) : (isDouble(d) || isTriple(d)));
const minLeft = mode => mode === 'single' ? 1 : mode === 'double' ? 2 : 2; // Rest 1 ist bei Double/Master-Out nicht checkbar

export function newX01(players, settings) {
  return {
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random(),
    mode: 'x01',
    created: Date.now(),
    finished: null,
    source: 'app',
    settings: { start: 501, inMode: 'single', outMode: 'double', legs: 3, sets: 1, ...settings },
    players: players.map(p => ({ id: p.id, name: p.name })),
    turns: [],
    winner: null,
  };
}

// Spielt alle Aufnahmen nach und liefert den aktuellen Stand.
export function replay(game) {
  const { start, inMode, outMode, legs: legsToWin, sets: setsToWin } = game.settings;
  const n = game.players.length;
  const st = {
    set: 0, leg: 0, legInSet: 0,
    legsWon: Array(n).fill(0), setsWon: Array(n).fill(0),
    totalLegsWon: Array(n).fill(0),
    remaining: Array(n).fill(start), opened: Array(n).fill(inMode === 'single'),
    current: 0, legStarter: 0, setStarter: 0,
    openTurn: null, finished: false, winner: null,
  };
  const startLeg = () => {
    st.remaining = Array(n).fill(start);
    st.opened = Array(n).fill(inMode === 'single');
    st.legStarter = (st.setStarter + st.legInSet) % n;
    st.current = st.legStarter;
  };
  startLeg();
  for (const t of game.turns) {
    const r = scoreTurn(st.remaining[t.p], st.opened[t.p], t.darts, inMode, outMode);
    t.set = st.set; t.leg = st.leg; t.before = st.remaining[t.p];
    t.bust = r.bust; t.checkout = r.checkout; t.points = r.points;
    const complete = r.bust || r.checkout || t.darts.length >= 3;
    if (!complete) { st.openTurn = t; st.current = t.p; break; }
    if (!r.bust) { st.remaining[t.p] = r.left; st.opened[t.p] = r.opened; }
    if (r.checkout) {
      st.legsWon[t.p]++; st.totalLegsWon[t.p]++;
      st.leg++; st.legInSet++;
      if (st.legsWon[t.p] >= legsToWin) {
        st.setsWon[t.p]++;
        if (st.setsWon[t.p] >= setsToWin) { st.finished = true; st.winner = t.p; break; }
        st.set++; st.legInSet = 0; st.legsWon = Array(n).fill(0);
        st.setStarter = st.set % n;
      }
      startLeg();
    } else {
      st.current = (t.p + 1) % n;
    }
  }
  if (st.openTurn) {
    const t = st.openTurn;
    const r = scoreTurn(st.remaining[t.p], st.opened[t.p], t.darts, inMode, outMode);
    st.liveRemaining = r.left;
  }
  return st;
}

// Wertet eine (evtl. unvollständige) Aufnahme aus.
export function scoreTurn(remaining, opened, darts, inMode, outMode) {
  let left = remaining, isOpen = opened, points = 0;
  for (let i = 0; i < darts.length; i++) {
    const d = darts[i];
    if (!isOpen) {
      if (openFor(inMode, d)) isOpen = true; else continue;
    }
    const s = dartScore(d);
    const after = left - s;
    if (after === 0 && closes(outMode, d)) return { bust: false, checkout: true, left: 0, points: points + s, opened: true, dartsUsed: i + 1 };
    if (after < minLeft(outMode) ) return { bust: true, checkout: false, left: remaining, points: 0, opened, dartsUsed: i + 1 };
    left = after; points += s;
  }
  return { bust: false, checkout: false, left, points, opened: isOpen, dartsUsed: darts.length };
}

// Fügt einen Dart hinzu. Gibt false zurück, wenn das Spiel vorbei ist.
export function addDart(game, d) {
  if (!validDart(d)) throw new Error('Ungültiger Dart');
  const st = replay(game);
  if (st.finished) return false;
  if (st.openTurn) st.openTurn.darts.push({ m: d.m, f: d.f });
  else game.turns.push({ p: st.current, darts: [{ m: d.m, f: d.f }], t: Date.now() });
  const after = replay(game);
  if (after.finished) { game.finished = Date.now(); game.winner = game.players[after.winner].id; }
  return true;
}

export function undo(game) {
  const last = game.turns[game.turns.length - 1];
  if (!last) return false;
  last.darts.pop();
  if (!last.darts.length) game.turns.pop();
  game.finished = null; game.winner = null;
  return true;
}

// ---------- Checkout-Vorschläge ----------
const ORDER = [];
for (const f of [20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]) ORDER.push({ m: 3, f });
ORDER.push({ m: 1, f: 25 });
for (const f of [20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]) ORDER.push({ m: 1, f });
const DOUBLES = [16, 20, 8, 12, 10, 18, 4, 6, 14, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1].map(f => ({ m: 2, f })).concat([{ m: 2, f: 25 }]);
const SETUP = ORDER.concat(DOUBLES.filter(d => d.f !== 25), [{ m: 2, f: 25 }]);
const cache = new Map();

export function checkout(rest, darts = 3, outMode = 'double') {
  const key = rest + '|' + darts + '|' + outMode;
  if (cache.has(key)) return cache.get(key);
  const finishers = outMode === 'single' ? SETUP : outMode === 'master' ? DOUBLES.concat(ORDER.filter(isTriple)) : DOUBLES;
  let res = null;
  for (let k = 1; k <= darts && !res; k++) res = search(rest, k, finishers);
  cache.set(key, res);
  return res;
}
function search(rest, k, finishers) {
  if (k === 1) { const d = finishers.find(d => dartScore(d) === rest); return d ? [d] : null; }
  for (const d of SETUP) {
    const r = rest - dartScore(d);
    if (r < 2) continue;
    const tail = search(r, k - 1, finishers);
    if (tail) return [d, ...tail];
  }
  return null;
}
