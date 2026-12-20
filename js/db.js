// Speicher im Browser (IndexedDB). Stores: players, games.
// Lokale Änderungen werden als "dirty" vermerkt, damit der Cloud-Sync sie hochladen kann.
const DB_NAME = 'darts-app';
const VERSION = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('players')) db.createObjectStore('players', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('games')) {
        const s = db.createObjectStore('games', { keyPath: 'id' });
        s.createIndex('created', 'created');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    const r = fn(s);
    t.oncomplete = () => resolve(r && 'result' in r ? r.result : r);
    t.onerror = () => reject(t.error);
  });
}

// ---- Merkliste für den Sync: {players: {id: zeitstempel}, games: {...}}, negativ = gelöscht ----
const DIRTY_KEY = 'sync-dirty';
export function getDirty() {
  try { return { players: {}, games: {}, ...JSON.parse(localStorage.getItem(DIRTY_KEY) || '{}') }; } catch { return { players: {}, games: {} }; }
}
export function setDirty(d) { try { localStorage.setItem(DIRTY_KEY, JSON.stringify(d)); } catch {} }
function mark(store, ids, del = false) {
  const val = (del ? -1 : 1) * Date.now() * 1000 + Math.floor(Math.random() * 1000); // eindeutiger Zeitstempel, negativ = gelöscht
  const d = getDirty();
  ids.forEach(id => { d[store][id] = val; });
  setDirty(d);
  dispatchEvent(new CustomEvent('db-change'));
}

export const getAll = store => tx(store, 'readonly', s => s.getAll());
export const get = (store, id) => tx(store, 'readonly', s => s.get(id));
export async function put(store, obj, { remote = false } = {}) {
  await tx(store, 'readwrite', s => s.put(obj));
  if (!remote) mark(store, [obj.id]);
}
export async function putMany(store, list, { remote = false } = {}) {
  if (!list.length) return;
  await tx(store, 'readwrite', s => { list.forEach(o => s.put(o)); });
  if (!remote) mark(store, list.map(o => o.id));
}
export async function del(store, id, { remote = false } = {}) {
  await tx(store, 'readwrite', s => s.delete(id));
  if (!remote) mark(store, [id], true);
}
export async function markAllDirty() {
  for (const store of ['players', 'games']) {
    const ids = (await getAll(store)).map(o => o.id);
    const d = getDirty(); ids.forEach(id => { if (!d[store][id]) d[store][id] = 1; }); setDirty(d);
  }
}

// Browser bitten, die Daten nicht automatisch zu löschen.
export async function persist() {
  try { return await navigator.storage?.persist?.(); } catch { return false; }
}
