import * as db from './db.js';
import { newX01, replay, addDart, undo, checkout, dartLabel, scoreTurn } from './x01.js';
import { x01Stats } from './stats.js';
import { Voice } from './voice.js';
import { sync, initSync, signIn, signOut, syncNow } from './sync.js';

const $ = s => document.querySelector(s);
const view = $('#view');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const fmt = (n, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const dateStr = t => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

const MODES = { x01: 'X01', cricket: 'Cricket', atc: 'Around the Clock', highscore: 'Highscore', shanghai: 'Shanghai', scoring: 'Scoring-Training' };
let players = [];
let setup = load('setup', { selected: [], start: 501, inMode: 'single', outMode: 'double', legs: 3, sets: 1 });
let game = null;
let mult = 1;
const voice = new Voice();

function load(k, def) { try { return { ...def, ...JSON.parse(localStorage.getItem(k) || '{}') }; } catch { return def; } }
function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 1800); }

async function refreshPlayers() { players = (await db.getAll('players')).filter(p => !p.hidden).sort((a, b) => a.name.localeCompare(b.name, 'de')); }

// ---------------- Router ----------------
const routes = { home: renderHome, game: renderGame, history: renderHistory, stats: renderStats, players: renderPlayers };
async function route() {
  const name = (location.hash || '#home').slice(1).split('/')[0];
  const r = routes[name] || renderHome;
  document.body.classList.toggle('ingame', name === 'game');
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.v === name));
  if (name !== 'game') voice.stop();
  await r();
}
addEventListener('hashchange', route);

// ---------------- Start / Spiel einrichten ----------------
async function renderHome() {
  await refreshPlayers();
  const running = (await db.getAll('games')).filter(g => g.mode === 'x01' && !g.finished && g.turns.length).sort((a, b) => b.created - a.created)[0];
  setup.selected = setup.selected.filter(id => players.some(p => p.id === id));
  const seg = (key, opts) => `<div class="seg" data-key="${key}">${opts.map(([v, l]) => `<button type="button" data-val="${v}" class="${String(setup[key]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  view.innerHTML = `
    <h1>Neues Spiel</h1>
    ${running ? `<div class="card row" style="justify-content:space-between"><div><b>Laufendes Spiel</b><div class="muted">${esc(running.players.map(p => p.name).join(' vs. '))}</div></div><button id="resume">Fortsetzen</button></div>` : ''}
    <div class="card">
      <label class="f">Spieler (Reihenfolge = Antippen)</label>
      <div class="row" id="pick">${players.map(p => { const i = setup.selected.indexOf(p.id); return `<button type="button" class="chip ${i >= 0 ? 'on' : ''}" data-id="${esc(p.id)}">${i >= 0 ? `<span class="ord">${i + 1}</span> ` : ''}${esc(p.name)}</button>`; }).join('')}
        <button type="button" class="chip" id="addp">+ Spieler</button></div>
      <label class="f">Modus</label>${seg('start', [[301, '301'], [501, '501'], [701, '701']])}
      <label class="f">Check-out</label>${seg('outMode', [['double', 'Double'], ['single', 'Single'], ['master', 'Master']])}
      <label class="f">Check-in</label>${seg('inMode', [['single', 'Straight'], ['double', 'Double'], ['master', 'Master']])}
      <div class="grid2">
        <div><label class="f" for="legs">Legs (first to)</label><select id="legs">${[1, 2, 3, 4, 5, 6, 7].map(n => `<option ${setup.legs == n ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        <div><label class="f" for="sets">Sets (first to)</label><select id="sets">${[1, 2, 3, 4, 5].map(n => `<option ${setup.sets == n ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      </div>
    </div>
    <button class="primary" id="go">Spiel starten</button>`;
  view.querySelectorAll('.seg').forEach(s => s.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const v = b.dataset.val; setup[s.dataset.key] = isNaN(+v) ? v : +v; save('setup', setup); renderHome();
  }));
  $('#pick').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'addp') { await addPlayerDialog(); return renderHome(); }
    const id = b.dataset.id, i = setup.selected.indexOf(id);
    if (i >= 0) setup.selected.splice(i, 1); else setup.selected.push(id);
    save('setup', setup); renderHome();
  });
  $('#legs').onchange = e => { setup.legs = +e.target.value; save('setup', setup); };
  $('#sets').onchange = e => { setup.sets = +e.target.value; save('setup', setup); };
  if (running) $('#resume').onclick = () => { game = running; location.hash = '#game'; };
  $('#go').onclick = async () => {
    if (!setup.selected.length) return toast('Bitte mindestens einen Spieler wählen');
    const ps = setup.selected.map(id => players.find(p => p.id === id));
    if (running) await db.del('games', running.id); // nur ein laufendes Spiel
    game = newX01(ps, { start: setup.start, inMode: setup.inMode, outMode: setup.outMode, legs: setup.legs, sets: setup.sets });
    await db.put('games', game);
    location.hash = '#game';
  };
}

function addPlayerDialog(existing) {
  return new Promise(resolve => {
    const o = document.createElement('div');
    o.className = 'overlay';
    o.innerHTML = `<form class="card"><h2 style="margin-top:0">${existing ? 'Spieler umbenennen' : 'Neuer Spieler'}</h2>
      <input id="pname" maxlength="24" autocomplete="off" value="${esc(existing?.name || '')}" placeholder="Name">
      <div class="grid2" style="margin-top:12px"><button type="button" id="pc">Abbrechen</button><button class="primary" style="min-height:48px;font-size:16px">Speichern</button></div></form>`;
    document.body.appendChild(o);
    const inp = o.querySelector('#pname'); inp.focus();
    o.querySelector('#pc').onclick = () => { o.remove(); resolve(null); };
    o.querySelector('form').onsubmit = async e => {
      e.preventDefault();
      const name = inp.value.trim(); if (!name) return;
      const p = existing ? { ...existing, name } : { id: uid(), name, created: Date.now() };
      await db.put('players', p); o.remove(); resolve(p);
    };
  });
}

// ---------------- Spiel ----------------
async function renderGame() {
  if (!game) {
    game = (await db.getAll('games')).filter(g => g.mode === 'x01' && !g.finished).sort((a, b) => b.created - a.created)[0];
    if (!game) { location.hash = '#home'; return; }
  }
  drawGame();
}

function drawGame() {
  const st = replay(game);
  const S = game.settings;
  const n = game.players.length;
  const openDarts = st.openTurn ? st.openTurn.darts : [];
  const cur = st.current;
  const curRest = st.openTurn ? st.liveRemaining : st.remaining[cur];
  // Live-Average im Spiel
  const avg = game.players.map((_, i) => { let p = 0, d = 0; for (const t of game.turns) if (t.p === i && t.darts.length) { p += t.bust ? 0 : t.points; d += t.darts.length; } return d ? p / d * 3 : 0; });
  const lastTurn = game.players.map((_, i) => { for (let k = game.turns.length - 1; k >= 0; k--) { const t = game.turns[k]; if (t.p === i && t !== st.openTurn) return t; } return null; });
  const legDarts = game.players.map((_, i) => game.turns.filter(t => t.p === i && t.set === st.set && t.leg === st.leg).reduce((a, t) => a + t.darts.length, 0));
  const turnSum = st.openTurn ? scoreTurn(st.openTurn.before, true, openDarts, 'single', S.outMode).points : 0;
  const info = `${S.start} · ${S.outMode === 'double' ? 'Double' : S.outMode === 'master' ? 'Master' : 'Single'}-Out · ${S.sets > 1 ? `Set ${st.set + 1} · ` : ''}Leg ${st.legInSet + 1}`;
  view.innerHTML = `<div class="game">
    <div class="topbar"><button id="quit">‹ Menü</button><div class="info">${esc(info)}</div><button id="undo">↶ Zurück</button></div>
    <div class="board">${game.players.map((p, i) => {
      const rest = i === cur && st.openTurn ? st.liveRemaining : st.remaining[i];
      const dartsLeft = i === cur ? 3 - openDarts.length : 3;
      const co = !st.finished && rest <= 170 ? checkout(rest, dartsLeft, S.outMode) : null;
      return `<div class="pl ${i === cur && !st.finished ? 'cur' : ''}">
        <div class="nm"><span>${esc(p.name)}</span><span>${S.sets > 1 ? `S ${st.setsWon[i]} · ` : ''}L ${st.legsWon[i]}</span></div>
        <div class="rest">${rest}</div>
        <div class="co">${co ? co.map(dartLabel).join(' ') : ''}</div>
        <div class="last">${lastTurn[i] ? `Zuletzt: ${lastTurn[i].bust ? 'Bust' : lastTurn[i].points}${lastTurn[i].checkout ? ' ✓' : ''} <small>(${lastTurn[i].darts.map(dartLabel).join(' ')})</small>` : '&nbsp;'}</div>
        <div class="sub"><span>Ø ${fmt(avg[i])}</span><span>${legDarts[i]} ${legDarts[i] === 1 ? 'Dart' : 'Darts'}</span></div></div>`;
    }).join('')}</div>
    <div class="turn">${[0, 1, 2].map(k => `<div class="d ${openDarts[k] ? '' : 'empty'}">${openDarts[k] ? dartLabel(openDarts[k]) : '·'}</div>`).join('')}<div class="sum">${turnSum}</div></div>
    <div class="heard" id="heard"></div>
    <div class="pad">
      <div class="mods">${[[1, 'Single'], [2, 'Double'], [3, 'Triple']].map(([m, l]) => `<button data-m="${m}" class="${mult === m ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="nums">${Array.from({ length: 20 }, (_, i) => `<button data-f="${i + 1}">${i + 1}</button>`).join('')}</div>
      <div class="extra"><button data-f="25">25</button><button data-26="1" aria-label="26: 1, 5 und 20">26</button><button data-bull="1">Bull</button><button data-f="0">Daneben</button><button class="mic ${voice.active ? 'live' : ''}" id="mic" aria-label="Spracheingabe">${voice.active ? '⏹' : '🎤'}</button></div>
    </div></div>`;
  $('#quit').onclick = () => { location.hash = '#home'; };
  $('#undo').onclick = () => doUndo();
  view.querySelector('.mods').onclick = e => { const b = e.target.closest('button'); if (!b) return; const m = +b.dataset.m; mult = mult === m && m !== 1 ? 1 : m; drawGame(); };
  view.querySelector('.nums').onclick = e => { const b = e.target.closest('button'); if (b) throwDart({ m: mult, f: +b.dataset.f }); };
  view.querySelector('.extra').onclick = e => {
    const b = e.target.closest('button'); if (!b || b.id === 'mic') return;
    if (b.dataset['26']) throw26();
    else if (b.dataset.bull) throwDart({ m: 2, f: 25 });
    else { const f = +b.dataset.f; throwDart({ m: f === 25 ? 1 : f === 0 ? 1 : mult, f }); }
  };
  $('#mic').onclick = toggleVoice;
  if (!voice.supported) $('#mic').disabled = true;
  if (st.finished) showWinner(st);
}

async function throwDart(d) {
  if (d.f === 25 && d.m === 3) d.m = 2; // Triple-Bull gibt es nicht
  if (!addDart(game, d)) return;
  mult = 1;
  await db.put('games', game);
  if (navigator.vibrate) navigator.vibrate(15);
  drawGame();
}
// Der Klassiker: 1, 5 und 20 in einer Aufnahme
async function throw26() {
  const st = replay(game);
  if (st.openTurn) return toast('„26“ geht nur am Anfang einer Aufnahme');
  for (const f of [1, 5, 20]) {
    if (!addDart(game, { m: 1, f })) break;
    if (!replay(game).openTurn && f !== 20) break; // Aufnahme durch Bust/Checkout beendet
  }
  mult = 1;
  await db.put('games', game);
  drawGame();
}
async function doUndo() { if (undo(game)) { await db.put('games', game); drawGame(); } }

function showWinner(st) {
  voice.stop();
  const w = game.players[st.winner];
  const o = document.createElement('div');
  o.className = 'overlay';
  const s = x01Stats([game], w.id);
  o.innerHTML = `<div class="card"><h1>🎯 ${esc(w.name)} gewinnt!</h1>
    <div class="tiles"><div class="tile"><b>${fmt(s.avg)}</b><span>Average</span></div><div class="tile"><b>${s.highestCheckout || '–'}</b><span>Höchstes Finish</span></div></div>
    <div class="grid2" style="margin-top:14px"><button id="wundo">↶ Letzten Dart zurück</button><button class="primary" style="min-height:48px;font-size:16px" id="wnew">Fertig</button></div></div>`;
  document.body.appendChild(o);
  o.querySelector('#wundo').onclick = async () => { o.remove(); await doUndo(); };
  o.querySelector('#wnew').onclick = () => { o.remove(); game = null; location.hash = '#history'; };
}

// ---------------- Spracheingabe ----------------
voice.onActions = (actions, text) => {
  const h = $('#heard'); if (h) h.textContent = '„' + text + '“';
  (async () => {
    for (const a of actions) {
      if (a.type === 'undo') { undo(game); continue; }
      if (!addDart(game, { m: a.m, f: a.f })) break;
    }
    await db.put('games', game);
    drawGame();
    const h2 = $('#heard'); if (h2) h2.textContent = '„' + text + '“' + (actions.length ? '' : ' – nicht erkannt');
  })();
};
voice.onState = () => { const b = $('#mic'); if (b) { b.classList.toggle('live', voice.active); b.textContent = voice.active ? '⏹' : '🎤'; } };
voice.onError = msg => toast(msg);
function toggleVoice() { voice.active ? voice.stop() : voice.start(); }

// ---------------- Verlauf ----------------
async function renderHistory() {
  const games = (await db.getAll('games')).filter(g => g.finished).sort((a, b) => b.created - a.created);
  view.innerHTML = `<h1>Verlauf</h1><p class="muted">${games.length} Spiele</p>
    <div class="card list">${games.slice(0, 300).map(g => {
      let title, mode;
      if (g.mode === 'x01') {
        const st = replay(g);
        title = g.players.map((p, i) => `${p.name} ${g.settings.sets > 1 ? st.setsWon[i] : st.totalLegsWon[i]}`).join(' : ');
        mode = g.settings.start;
      } else { title = g.players.map(p => p.name).join(' · '); mode = MODES[g.mode] || g.mode; }
      return `<div class="item"><div><b>${esc(title)}</b>
        <div class="muted">${dateStr(g.created)} · ${esc(mode)}${g.source === 'prodarts' ? ' · Pro Darts' : ''}</div></div>
        <button class="danger" data-del="${esc(g.id)}" aria-label="Löschen">✕</button></div>`;
    }).join('') || '<p class="muted">Noch keine Spiele.</p>'}</div>`;
  view.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (b.dataset.confirm) { await db.del('games', b.dataset.del); renderHistory(); }
    else { b.dataset.confirm = 1; b.textContent = 'Löschen?'; }
  });
}

// ---------------- Statistik ----------------
async function renderStats() {
  await refreshPlayers();
  const games = (await db.getAll('games')).filter(g => g.finished);
  const sel = load('statsPlayer', { id: players[0]?.id }).id;
  const pid = players.some(p => p.id === sel) ? sel : players[0]?.id;
  if (!pid) { view.innerHTML = '<h1>Statistik</h1><p class="muted">Lege zuerst Spieler an.</p>'; return; }
  const s = x01Stats(games, pid);
  const tile = (v, l) => `<div class="tile"><b>${v}</b><span>${l}</span></div>`;
  const dbl = Object.entries(s.doubles).sort((a, b) => b[1].tries - a[1].tries).slice(0, 10);
  const maxTry = Math.max(1, ...dbl.map(d => d[1].tries));
  view.innerHTML = `<h1>Statistik</h1>
    <select id="sp">${players.map(p => `<option value="${esc(p.id)}" ${p.id === pid ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
    <h2>X01</h2>
    <div class="tiles">
      ${tile(fmt(s.avg, 2), '3-Dart-Average')}${tile(fmt(s.first9, 2), 'First-9-Average')}
      ${tile(s.checkoutAttempts ? fmt(s.checkoutRate * 100) + ' %' : '–', `Checkout-Quote (${s.checkoutHits}/${s.checkoutAttempts})`)}
      ${tile(s.games ? `${s.wins}/${s.games}` : '–', 'Siege / Spiele')}
      ${tile(s.s180, '180er')}${tile(s.s140, '140+')}${tile(s.s100, '100+')}${tile(s.s60, '60+')}
      ${tile(s.highest || '–', 'Höchste Aufnahme')}${tile(s.highestCheckout || '–', 'Höchstes Finish')}
      ${tile(s.bestLeg || '–', 'Bestes Leg (Darts, 501)')}${tile(s.darts.toLocaleString('de-DE'), 'Geworfene Darts')}
    </div>
    <h2>Average-Verlauf</h2><div class="card"><svg class="chart" id="chart"></svg></div>
    <h2>Doppelquote je Feld</h2><div class="card bars">${dbl.map(([k, v]) => `<div class="b"><span>${k}</span><i style="width:${v.tries / maxTry * 100}%;opacity:${0.35 + 0.65 * (v.hits / v.tries)}"></i><em>${v.hits}/${v.tries}</em></div>`).join('') || '<p class="muted">Noch keine Daten.</p>'}</div>`;
  $('#sp').onchange = e => { save('statsPlayer', { id: e.target.value }); renderStats(); };
  drawChart($('#chart'), s.avgHistory);
}

function drawChart(svg, pts) {
  const draw = () => {
    const w = svg.clientWidth, h = svg.clientHeight;
    if (pts.length < 2) { svg.innerHTML = '<text x="8" y="24" fill="#a39d90" font-size="14">Ab 2 Spielen gibt es hier einen Verlauf.</text>'; return; }
    if (!w) return;
    // gleitender Durchschnitt über 10 Spiele
    const ma = pts.map((p, i) => { const s = pts.slice(Math.max(0, i - 9), i + 1); return s.reduce((a, b) => a + b.avg, 0) / s.length; });
    const lo = Math.floor(Math.min(...pts.map(p => p.avg)) / 10) * 10, hi = Math.ceil(Math.max(...pts.map(p => p.avg)) / 10) * 10 || 10;
    const x = i => 30 + i / (pts.length - 1) * (w - 38), y = v => h - 18 - (v - lo) / (hi - lo || 1) * (h - 28);
    const grid = [lo, (lo + hi) / 2, hi].map(v => `<line x1="30" x2="${w}" y1="${y(v)}" y2="${y(v)}" stroke="#333"/><text x="0" y="${y(v) + 4}" fill="#a39d90" font-size="11">${Math.round(v)}</text>`).join('');
    const dots = pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.avg)}" r="2" fill="#555"/>`).join('');
    const line = ma.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    svg.innerHTML = grid + dots + `<path d="${line}" fill="none" stroke="#ffcf3f" stroke-width="2.5"/>` +
      `<text x="30" y="${h - 2}" fill="#a39d90" font-size="11">${dateStr(pts[0].t)}</text><text x="${w}" y="${h - 2}" fill="#a39d90" font-size="11" text-anchor="end">${dateStr(pts[pts.length - 1].t)}</text>`;
  };
  const ro = new ResizeObserver(draw); ro.observe(svg);
}

// ---------------- Spieler ----------------
async function renderPlayers() {
  await refreshPlayers();
  view.innerHTML = `<h1>Spieler</h1><div class="card list">${players.map(p => `<div class="item"><b>${esc(p.name)}</b><div class="row"><button data-ren="${esc(p.id)}">Umbenennen</button></div></div>`).join('') || '<p class="muted">Noch keine Spieler.</p>'}</div>
    <button class="primary" id="addp">+ Spieler hinzufügen</button>
    <h2>Konto &amp; Sync</h2>
    <div class="card" id="acct"></div>
    <h2>Daten</h2>
    <div class="card">
      <p class="muted" style="margin-top:0">Importiere eine Datei aus Pro Darts oder eine Sicherung dieser App. Doppelte Spiele werden erkannt und nicht zweimal angelegt.</p>
      <label class="f" for="imp">Datei importieren (.json)</label>
      <input type="file" id="imp" accept=".json,application/json">
      <div class="grid2" style="margin-top:12px"><button id="exp">Sicherung speichern</button><span class="muted" id="impinfo" style="align-self:center"></span></div>
    </div>`;
  $('#addp').onclick = async () => { await addPlayerDialog(); renderPlayers(); };
  $('#imp').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (data.format !== 'darts-app-import' || !Array.isArray(data.games) || !Array.isArray(data.players)) throw new Error('Unbekanntes Dateiformat');
      const known = new Set((await db.getAll('games')).map(g => g.id));
      const fresh = data.games.filter(g => g && g.id && !known.has(g.id) && Array.isArray(g.turns) && Array.isArray(g.players));
      const oldPlayers = new Set((await db.getAll('players')).map(p => p.id));
      await db.putMany('players', data.players.filter(p => p && p.id && p.name && !oldPlayers.has(p.id)).map(p => ({ id: String(p.id), name: String(p.name).slice(0, 40), created: p.created || Date.now(), source: p.source })));
      await db.putMany('games', fresh);
      toast(`${fresh.length} Spiele importiert`);
      renderPlayers();
    } catch (err) { toast('Import fehlgeschlagen: ' + err.message); }
  };
  $('#exp').onclick = async () => {
    const data = { format: 'darts-app-import', version: 1, exported: Date.now(), players: await db.getAll('players'), games: await db.getAll('games') };
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `darts-sicherung-${new Date().toLocaleDateString('sv')}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const cnt = (await db.getAll('games')).length; $('#impinfo').textContent = `${cnt} Spiele gespeichert`;
  renderAccount();
  view.querySelectorAll('[data-ren]').forEach(b => b.onclick = async () => { await addPlayerDialog(players.find(p => p.id === b.dataset.ren)); renderPlayers(); });
}

// ---------------- Konto ----------------
function renderAccount() {
  const el = $('#acct'); if (!el) return;
  if (!sync.enabled) { el.innerHTML = '<p class="muted" style="margin:0">Cloud-Sync ist noch nicht eingerichtet. Daten bleiben auf diesem Gerät.</p>'; return; }
  if (!sync.user) {
    el.innerHTML = `<form id="login"><p class="muted" style="margin-top:0">Melde dich an, damit Spiele und Spieler auf allen Geräten gleich sind.</p>
      <label class="f" for="em">E-Mail</label><input id="em" type="email" autocomplete="username" required>
      <label class="f" for="pw">Passwort</label><input id="pw" type="password" autocomplete="current-password" required>
      <button class="primary" style="margin-top:12px">Anmelden</button></form>`;
    $('#login').onsubmit = async e => {
      e.preventDefault();
      const b = e.target.querySelector('button'); b.disabled = true; b.textContent = 'Melde an …';
      try { await signIn($('#em').value.trim(), $('#pw').value); toast('Angemeldet'); }
      catch (err) { toast(err.message); b.disabled = false; b.textContent = 'Anmelden'; }
    };
    return;
  }
  const pending = Object.values(db.getDirty()).reduce((a, o) => a + Object.keys(o).length, 0);
  const status = sync.busy ? 'Synchronisiere …' : sync.error ? 'Fehler: ' + sync.error : sync.lastOk ? 'Zuletzt synchronisiert ' + new Date(sync.lastOk).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '';
  el.innerHTML = `<div><b>${esc(sync.user.email)}</b></div><div class="muted">${esc(status)}${pending ? ` · ${pending} Änderungen offen` : ''}</div>
    <div class="grid2" style="margin-top:12px"><button id="snow">Jetzt synchronisieren</button><button id="sout">Abmelden</button></div>`;
  $('#snow').onclick = () => syncNow();
  $('#sout').onclick = async () => { await signOut(); };
}
sync.onChange = renderAccount;
sync.onRemote = () => { const name = (location.hash || '#home').slice(1); if (name !== 'game') route(); };

// ---------------- Start ----------------
initSync();
db.persist();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
route();
