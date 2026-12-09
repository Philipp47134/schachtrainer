// Speicher im Browser (IndexedDB). Alles liegt zusaetzlich im Arbeitsspeicher (Maps) fuer schnellen Zugriff.
// Aenderungen an abgleichbaren Tabellen landen im "outbox" fuer den Abgleich.
export const TABLES = ["games", "analysis", "puzzles", "puzzle_log", "conv", "conv_log", "meta", "outbox"];
export const SYNCED = new Set(["analysis", "puzzles", "puzzle_log", "conv", "conv_log", "botgames", "settings"]);

function req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

export class Store {
  static async open(name = "schachtrainer") {
    const s = new Store();
    s.db = await new Promise((res, rej) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => { for (const t of TABLES) if (!r.result.objectStoreNames.contains(t)) r.result.createObjectStore(t); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    s.m = {};
    for (const t of TABLES) {
      const tx = s.db.transaction(t), os = tx.objectStore(t);
      const [keys, vals] = await Promise.all([req(os.getAllKeys()), req(os.getAll())]);
      s.m[t] = new Map(keys.map((k, i) => [k, vals[i]]));
    }
    s.listeners = [];
    return s;
  }
  get(t, k) { return this.m[t].get(k); }
  has(t, k) { return this.m[t].has(k); }
  all(t) { return [...this.m[t].values()]; }
  count(t) { return this.m[t].size; }
  // sync: Tabellenname fuer den Abgleich (oder null). fromRemote: kam vom Server, nicht zurueckschicken.
  put(t, k, v, { sync = SYNCED.has(t) ? t : null, fromRemote = false } = {}) {
    this.m[t].set(k, v);
    const stores = [t];
    const ob = sync && !fromRemote ? `${sync}|${k}` : null;
    if (ob) { stores.push("outbox"); this.m.outbox.set(ob, 1); }
    const tx = this.db.transaction(stores, "readwrite");
    tx.objectStore(t).put(v, k);
    if (ob) tx.objectStore("outbox").put(1, ob);
    if (ob) this.listeners.forEach(f => f());
    return new Promise(res => { tx.oncomplete = res; tx.onerror = res; });
  }
  putMany(t, rows) {   // [[k, v]] ohne Abgleich (z. B. chess.com-Partien)
    const tx = this.db.transaction(t, "readwrite"), os = tx.objectStore(t);
    for (const [k, v] of rows) { this.m[t].set(k, v); os.put(v, k); }
    return new Promise(res => { tx.oncomplete = res; tx.onerror = res; });
  }
  del(t, k) {
    this.m[t].delete(k);
    const tx = this.db.transaction(t, "readwrite");
    tx.objectStore(t).delete(k);
    return new Promise(res => { tx.oncomplete = res; tx.onerror = res; });
  }
  meta(k, d = null) { return this.m.meta.has(k) ? this.m.meta.get(k) : d; }
  setMeta(k, v) { return this.put("meta", k, v, { sync: null }); }
}
