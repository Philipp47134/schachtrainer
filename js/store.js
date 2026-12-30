// Speicher im Browser (IndexedDB). Alles liegt zusaetzlich im Arbeitsspeicher (Maps) fuer schnellen Zugriff.
// Aenderungen an abgleichbaren Tabellen landen im "outbox" fuer den Abgleich.
export const TABLES = ["games", "analysis", "puzzles", "puzzle_log", "conv", "conv_log", "meta", "outbox"];
export const SYNCED = new Set(["analysis", "puzzles", "puzzle_log", "conv", "conv_log", "botgames", "settings"]);

// Schreibfehler (z. B. Speicher voll) nicht verschlucken: in der Konsole melden und an Store.onError weitergeben
// (main.js zeigt sie im roten Fehlerkasten). Die Rueckgabe bleibt ein Promise, das immer erfuellt wird (true = gespeichert).
function done(tx, what) {
  return new Promise(res => {
    tx.oncomplete = () => res(true);
    const fail = () => { if (!fail.seen) { fail.seen = true; Store.report(tx.error || tx._err, what); } res(false); };
    tx.onerror = fail; tx.onabort = fail;
  });
}
function req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

export class Store {
  static onError = null;
  static report(e, what) {
    const msg = `Speichern fehlgeschlagen (${what}): ${e && (e.name === "QuotaExceededError" ? "Speicher voll" : e.message || e.name) || "unbekannt"}`;
    console.error(msg, e);
    if (Store.onError) try { Store.onError(msg); } catch { /* Anzeige darf nicht stoeren */ }
  }
  // Transaktion anlegen; schlaegt schon das fehl (z. B. Datenbank geschlossen), wird das gemeldet statt geworfen
  _tx(stores, what) {
    try { return this.db.transaction(stores, "readwrite"); } catch (e) { Store.report(e, what); return null; }
  }
  static async open(name = "schachtrainer") {
    const s = new Store();
    s.db = await new Promise((res, rej) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => { for (const t of TABLES) if (!r.result.objectStoreNames.contains(t)) r.result.createObjectStore(t); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    s.m = {};
    for (const t of TABLES) {
      // In Haeppchen lesen: 1000 Auswertungen (~30 MB) am Stueck halten die Oberflaeche am Handy ueber eine Sekunde an
      const m = s.m[t] = new Map(), N = t === "analysis" ? 100 : 500, os = s.db.transaction(t).objectStore(t);
      for (let last; ;) {
        const r = last === undefined ? null : IDBKeyRange.lowerBound(last, true);
        const [keys, vals] = await Promise.all([req(os.getAllKeys(r, N)), req(os.getAll(r, N))]);
        keys.forEach((k, i) => m.set(k, vals[i]));
        if (keys.length < N) break;
        last = keys[N - 1];
      }
    }
    s.listeners = [];
    return s;
  }
  get(t, k) { return this.m[t].get(k); }
  has(t, k) { return this.m[t].has(k); }
  all(t) { return [...this.m[t].values()]; }
  count(t) { return this.m[t].size; }
  // sync: Tabellenname fuer den Abgleich (oder null). fromRemote: kam vom Server, nicht zurueckschicken.
  put(t, k, v, { sync = SYNCED.has(t) ? t : null, fromRemote = false, quiet = false } = {}) {
    this.m[t].set(k, v);
    const stores = [t];
    // meta-Schluessel tragen die Art schon vorn ("lesson|id"): nicht doppelt ("lesson|lesson|id"), sonst findet push() die Zeile nicht
    const ob = sync && !fromRemote ? (t === "meta" && k.startsWith(sync + "|") ? k : `${sync}|${k}`) : null;
    if (ob) { stores.push("outbox"); this.m.outbox.set(ob, 1); }
    const tx = this._tx(stores, t);
    if (!tx) return Promise.resolve(false);
    const p = done(tx, t);
    try {
      tx.objectStore(t).put(v, k);
      if (ob) tx.objectStore("outbox").put(1, ob);
    } catch (e) { tx._err = e; try { tx.abort(); } catch { /* schon beendet */ } }
    if (ob && !quiet) this.notify();   // quiet: nur vormerken, der Aufrufer meldet spaeter gesammelt (Automatik)
    return p;
  }
  notify() { this.listeners.forEach(f => f()); }
  putMany(t, rows) {   // [[k, v]] ohne Abgleich (z. B. chess.com-Partien)
    for (const [k, v] of rows) this.m[t].set(k, v);
    const tx = this._tx(t, t);
    if (!tx) return Promise.resolve(false);
    const p = done(tx, t);
    try { const os = tx.objectStore(t); for (const [k, v] of rows) os.put(v, k); }
    catch (e) { tx._err = e; try { tx.abort(); } catch { /* schon beendet */ } }
    return p;
  }
  // Schluessel ("art|id") fuer den Abgleich vormerken, in einer Transaktion (viele chess.com-Partien auf einmal)
  queue(keys) {
    keys = keys.filter(k => !this.m.outbox.has(k));
    if (!keys.length) return Promise.resolve(true);
    for (const k of keys) this.m.outbox.set(k, 1);
    const tx = this._tx("outbox", "outbox");
    if (!tx) return Promise.resolve(false);
    const p = done(tx, "outbox");
    try { const os = tx.objectStore("outbox"); for (const k of keys) os.put(1, k); }
    catch (e) { tx._err = e; try { tx.abort(); } catch { /* schon beendet */ } }
    this.notify();
    return p;
  }
  del(t, k) {
    this.m[t].delete(k);
    const tx = this._tx(t, t);
    if (!tx) return Promise.resolve(false);
    const p = done(tx, t);
    try { tx.objectStore(t).delete(k); } catch (e) { tx._err = e; try { tx.abort(); } catch { /* schon beendet */ } }
    return p;
  }
  meta(k, d = null) { return this.m.meta.has(k) ? this.m.meta.get(k) : d; }
  setMeta(k, v) { return this.put("meta", k, v, { sync: null }); }
}
