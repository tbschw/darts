// Cloud-Sync mit Supabase: lokale Änderungen hochladen, fremde Änderungen herunterladen.
// Konflikte: der zuletzt gespeicherte Stand gewinnt (pro Spieler bzw. Spiel).
import * as db from './db.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const STORES = ['players', 'games'];
const LAST_KEY = 'sync-last';
const PAGE = 500;

export const sync = {
  enabled: !!(SUPABASE_URL && SUPABASE_KEY && window.supabase),
  user: null, busy: false, lastOk: null, error: null,
  onChange: () => {},   // Status geändert
  onRemote: () => {},   // neue Daten von anderen Geräten
};
let client = null;

export async function initSync() {
  if (!sync.enabled) return;
  client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  const { data } = await client.auth.getSession();
  sync.user = data.session?.user || null;
  client.auth.onAuthStateChange((_e, session) => { sync.user = session?.user || null; sync.onChange(); });
  sync.onChange();
  if (sync.user) syncNow();
  addEventListener('db-change', () => { clearTimeout(initSync.t); initSync.t = setTimeout(syncNow, 1500); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
  addEventListener('online', syncNow);
  setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, 30000);
}

export async function signIn(email, password) {
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'E-Mail oder Passwort falsch' : error.message);
  await db.markAllDirty(); // was bisher nur auf diesem Gerät lag, einmal hochladen
  await syncNow();
}
export async function signOut() { await client.auth.signOut(); sync.user = null; sync.onChange(); }

function lastPull() { try { return JSON.parse(localStorage.getItem(LAST_KEY) || '{}'); } catch { return {}; } }
function setLastPull(v) { try { localStorage.setItem(LAST_KEY, JSON.stringify(v)); } catch {} }

let again = false;
export async function syncNow() {
  if (!client || !sync.user || !navigator.onLine) return;
  if (sync.busy) { again = true; return; }
  sync.busy = true; sync.error = null; sync.onChange();
  let changed = false;
  try {
    // 1) hochladen
    const dirty = db.getDirty();
    for (const store of STORES) {
      const ids = Object.keys(dirty[store]);
      for (let i = 0; i < ids.length; i += 200) {
        const chunk = ids.slice(i, i + 200);
        const rows = [];
        for (const id of chunk) {
          if (dirty[store][id] < 0) rows.push({ id, data: {}, deleted: true });
          else { const obj = await db.get(store, id); if (obj) rows.push({ id, data: obj, deleted: false }); }
        }
        if (rows.length) { const { error } = await client.from(store).upsert(rows); if (error) throw error; }
        const d = db.getDirty();
        // nur entfernen, was seitdem nicht erneut geändert wurde
        chunk.forEach(id => { if (d[store][id] === dirty[store][id]) delete d[store][id]; });
        db.setDirty(d);
      }
    }
    // 2) herunterladen
    const last = lastPull();
    for (const store of STORES) {
      let since = last[store] || '1970-01-01T00:00:00Z';
      for (;;) {
        const { data, error } = await client.from(store).select('id,data,deleted,updated_at').gt('updated_at', since).order('updated_at').limit(PAGE);
        if (error) throw error;
        if (!data.length) break;
        const pending = db.getDirty()[store];
        const puts = [], dels = [];
        for (const r of data) {
          if (pending[r.id]) continue; // lokale, noch nicht hochgeladene Änderung hat Vorrang
          if (r.deleted) dels.push(r.id); else puts.push(r.data);
        }
        if (puts.length) await db.putMany(store, puts, { remote: true });
        for (const id of dels) await db.del(store, id, { remote: true });
        if (puts.length || dels.length) changed = true;
        since = data[data.length - 1].updated_at;
        last[store] = since; setLastPull(last);
        if (data.length < PAGE) break;
      }
    }
    sync.lastOk = Date.now();
  } catch (e) {
    sync.error = e.message || String(e);
  } finally {
    sync.busy = false; sync.onChange();
    if (changed) sync.onRemote();
    if (again) { again = false; setTimeout(syncNow, 200); }
  }
}
