import test from 'node:test';
import assert from 'node:assert/strict';
import { newX01, addDart, replay, undo, checkout, dartLabel } from '../js/x01.js';
import { parseSpeech } from '../js/speech.js';
import { x01Stats } from '../js/stats.js';

const P = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
const T = f => ({ m: 3, f }), D = f => ({ m: 2, f }), S = f => ({ m: 1, f });
const throwAll = (g, ds) => ds.forEach(d => addDart(g, d));

test('Aufnahme wechselt nach 3 Darts', () => {
  const g = newX01(P, { legs: 1 });
  throwAll(g, [T(20), T(20), T(20)]);
  const st = replay(g);
  assert.equal(st.remaining[0], 321); assert.equal(st.current, 1);
});

test('Bust bei Rest 1 und Überwerfen', () => {
  const g = newX01(P, { start: 41, legs: 1 });
  throwAll(g, [S(20), S(20)]); // Rest 1 -> Bust
  let st = replay(g);
  assert.equal(st.remaining[0], 41); assert.equal(st.current, 1);
  throwAll(g, [S(20), S(20), S(20)]); // B: Bust durch Überwerfen beim 3. Dart
  st = replay(g); assert.equal(st.remaining[1], 41);
});

test('Checkout nur mit Double, Leg und Spiel gewonnen', () => {
  const g = newX01(P, { start: 40, legs: 2 });
  throwAll(g, [S(20), S(20)]); // Bust (0 ohne Double) 
  assert.equal(replay(g).remaining[0], 40);
  throwAll(g, [D(20)]); // B checkt
  let st = replay(g);
  assert.equal(st.legsWon[1], 1); assert.equal(st.current, 1, 'Leg 2 beginnt Spieler B');
  throwAll(g, [S(1), S(1), S(1)]);
  throwAll(g, [D(20)]); // A gleicht aus 1:1
  st = replay(g); assert.equal(st.finished, false); assert.equal(st.current, 0, 'Leg 3 beginnt A');
  throwAll(g, [D(20)]);
  st = replay(g); assert.equal(st.finished, true); assert.equal(g.winner, 'a');
  assert.equal(addDart(g, S(1)), false);
  undo(g); assert.equal(replay(g).finished, false); assert.equal(g.winner, null);
});

test('Double-In', () => {
  const g = newX01(P, { start: 301, inMode: 'double', legs: 1 });
  throwAll(g, [T(20), D(10), S(5)]);
  assert.equal(replay(g).remaining[0], 276);
});

test('Checkout-Vorschläge', () => {
  assert.deepEqual(checkout(170).map(dartLabel), ['T20', 'T20', 'Bull']);
  assert.equal(checkout(169), null);
  assert.deepEqual(checkout(40).map(dartLabel), ['D20']);
  assert.equal(checkout(100, 1), null);
  assert.equal(checkout(2, 3).length, 1);
});

test('Sprache: deutsche Ansagen', () => {
  const p = s => parseSpeech(s).map(a => a.type === 'undo' ? 'undo' : dartLabel(a));
  assert.deepEqual(p('Triple 20 Triple zwanzig Doppel 16'), ['T20', 'T20', 'D16']);
  assert.deepEqual(p('T20, D16, daneben'), ['T20', 'D16', '–']);
  assert.deepEqual(p('Bull'), ['Bull']);
  assert.deepEqual(p('single bull 25'), ['25', '25']);
  assert.deepEqual(p('fünf eins zurück'), ['5', '1', 'undo']);
  assert.deepEqual(p('Tripel neunzehn Doppelt acht'), ['T19', 'D8']);
  assert.deepEqual(p('sechsundzwanzig'), ['1', '5', '20']);
});

test('Statistik', () => {
  const g = newX01(P, { legs: 1 });
  throwAll(g, [T(20), T(20), T(20), S(1), S(1), S(1)]);
  const s = x01Stats([g], 'a');
  assert.equal(s.s180, 1); assert.equal(Math.round(s.avg), 180);
});
