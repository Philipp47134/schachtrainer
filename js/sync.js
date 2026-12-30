// Abgleich zwischen Geraeten ueber Supabase (REST, ohne Bibliothek).
// Projekt-URL und Publishable Key sind fest eingebaut (beides ist oeffentlich, der Schutz kommt von Anmeldung + RLS).
// Eigene Werte in den Einstellungen (localStorage "syncConfig") haben Vorrang.
import { pack, unpack, KIND as ANALYSIS2 } from "./kompakt.js";
import { DEEP_VERSION } from "./analysis.js";
const LS = localStorage;
// Merker fuer das Abholen: Zeitstempel + Art + id der zuletzt verarbeiteten Zeile (syncSinceN = alte Variante mit offset)
const SINCE_KEYS = ["syncSince", "syncSinceK", "syncSinceI", "syncSinceN"];
// Einmalige Umstellung: vorhandene Analysen kompakt neu hochladen und die alten, vollen Zeilen am Server loeschen
const MIGRATE_FLAG = "kompaktAnalyse1";
// Einstellungen, die mit den anderen Geraeten abgeglichen werden (main.js nutzt dieselbe Liste)
export const SETTING_KEYS = ["sound", "soundVol", "pieceSet", "boardTheme", "hiddenRate", "premove", "botPremove", "trainMode", "convLevel", "chesscomUser", "lichessUser", "eloGoal", "eloGoalTc", "eloGoalStart", "eloGoalSince", "lessonsDone", "koordStand", "checkOn"];
// Listen, die nicht ueberschrieben, sondern vereinigt werden (sonst geht auf einem Geraet Erledigtes verloren)
const UNION_KEYS = ["lessonsDone"];
const parseList = s => { try { const v = JSON.parse(s || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
export function unionList(a, b) { const out = parseList(a); for (const x of parseList(b)) if (!out.includes(x)) out.push(x); return out; }

// Koordinaten-Training: { sq: { "we4": { n, e, t, u } }, best: { sag_w: Punkte }, rs } von zwei Geraeten vereinigen.
// Je Feld gewinnt der Stand mit mehr Antworten (gleich viele: der neuere), beim Rekord der hoehere.
// rs = Zeitpunkt des letzten Zuruecksetzens: Felder von davor fallen weg.
export function mergeKoord(a, b) {
  const [x, y] = [a, b].map(s => { try { return JSON.parse(s || "{}") || {}; } catch { return {}; } }), rs = Math.max(x.rs || 0, y.rs || 0), sq = {}, best = {};
  for (const k of [...new Set([...Object.keys(x.sq || {}), ...Object.keys(y.sq || {})])].sort()) {
    const c = [x, y].map(o => (o.sq || {})[k]).filter(s => s && (s.u || 0) > rs).sort((p, q) => q.n - p.n || q.u - p.u);
    if (c.length) sq[k] = c[0];
  }
  for (const k of [...new Set([...Object.keys(x.best || {}), ...Object.keys(y.best || {})])].sort()) best[k] = Math.max((x.best || {})[k] || 0, (y.best || {})[k] || 0);
  return { sq, best, rs };
}

// Eintraege im meta-Speicher, die nur einmal geschrieben werden (Lernkonto: Lektion erledigt mit Datum, Konvertieren-Fehler)
const LOG_KINDS = ["lesson", "convrev", "lessonrun"];
// Eintraege im meta-Speicher, die sich aendern duerfen (Neueres gewinnt): Gruende und Merksaetze
const NEWER_KINDS = ["why", "rule"];
// Fest eingebautes Supabase-Projekt "Schachtrainer" (nur Publishable Key, nie service_role!)
export const DEFAULT_CONFIG = { url: "https://semaenxhrwepixpetixq.supabase.co", key: "sb_publishable_sCG1yC6VybpvA-OV2RVQpQ_boBJmMR1" };
// Merker je Konto: alle lokalen Daten wurden einmal komplett hochgeladen
const FULL_KEY = user => "syncFull|" + user;
// Merker je Konto: die chess.com-Partien dieses Geraets wurden einmal hochgeladen (seit 21.12., vorher lud jedes Geraet sie selbst)
const CC_KEY = user => "syncCC|" + user;
// Stand der bekannten Zeilen-Arten. Aeltere App-Versionen ueberspringen unbekannte Arten (z. B. ccgames vor PR #84), ruecken
// den Merker aber trotzdem weiter -> diese Zeilen kaemen nie an. Steigt die Zahl, holt das Geraet einmal alles neu (idempotent).
const PULL_VERSION = "3", PULL_KEY = "syncPullV";

// Wert fuer PostgREST-Filter in Anfuehrungszeichen (id kann Doppelpunkte o. ae. enthalten)
const q = v => `"${String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

export class Sync {
  constructor(backend) {
    this.b = backend; this.store = backend.store;
    this.state = "off"; this.text = ""; this.busy = false; this.timer = null;
    this.more = false; this.beat = Date.now();   // siehe loading()
    this.store.listeners.push(() => this.soon());
    addEventListener("online", () => this.soon(1000));
    // Sichtbar: gleich holen. Verdeckt (App geschlossen, Handy gesperrt): Erledigtes sofort senden, nicht erst in 3 s
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") this.soon(500);
      else if (this.store.m.outbox.size) this.soon(0);
    });
    setInterval(() => this.soon(0), 5 * 60 * 1000);
    if (this.configured() && this.session()) this.soon(500);
  }
  config() { try { return JSON.parse(LS.getItem("syncConfig")) || DEFAULT_CONFIG; } catch { return DEFAULT_CONFIG; } }
  custom() { return !!LS.getItem("syncConfig"); }
  setConfig(url, key) {
    url = url.trim().replace(/\/+$/, "");
    if (!/^https:\/\/[a-z0-9.-]+$/i.test(url)) throw new Error("Die URL muss so aussehen: https://xxxx.supabase.co");
    if (key.trim().length < 20) throw new Error("Der Schlüssel ist zu kurz.");
    LS.setItem("syncConfig", JSON.stringify({ url, key: key.trim() }));
  }
  configured() { return !!this.config(); }
  session() { try { return JSON.parse(LS.getItem("syncSession")) || null; } catch { return null; } }
  shareLink() {
    const c = this.custom() && this.config();
    return c ? location.origin + location.pathname + "#abgleich=" + btoa(JSON.stringify(c)) : "";
  }
  static takeLink() {   // Verbindungsdaten aus dem Link uebernehmen
    const m = location.hash.match(/abgleich=([^&]+)/);
    if (!m) return false;
    try { const c = JSON.parse(atob(decodeURIComponent(m[1]))); if (c.url && c.key) LS.setItem("syncConfig", JSON.stringify(c)); } catch { /* kaputter Link */ }
    history.replaceState(null, "", location.pathname);
    return true;
  }

  async auth(path, body) {
    const c = this.config();
    const r = await fetch(`${c.url}/auth/v1/${path}`, { method: "POST", headers: { apikey: c.key, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(d.msg || d.error_description || d.message || "Anmeldung fehlgeschlagen"); e.status = r.status; throw e; }
    return d;
  }
  keep(d) {
    if (!d.access_token) throw new Error("Bitte bestätige zuerst die E-Mail (oder schalte „Confirm email“ in Supabase aus).");
    LS.setItem("syncSession", JSON.stringify({ access: d.access_token, refresh: d.refresh_token, exp: Date.now() / 1000 + (d.expires_in || 3600) - 60, user: d.user.id, email: d.user.email }));
  }
  async login(email, password, create = false) {
    if (create) {
      const d = await this.auth("signup", { email, password });
      if (d.access_token) { this.keep(d); } else await this.login(email, password);
    } else this.keep(await this.auth("token?grant_type=password", { email, password }));
    for (const k of SINCE_KEYS) LS.removeItem(k);
    this.seen = null;
    this.soon(0);
  }
  logout() { LS.removeItem("syncSession"); for (const k of SINCE_KEYS) LS.removeItem(k); this.state = "off"; this.text = ""; dispatchEvent(new Event("syncchange")); }
  async token() {
    let s = this.session();
    if (!s) return null;
    if (Date.now() / 1000 > s.exp) {
      try { this.keep(await this.auth("token?grant_type=refresh_token", { refresh_token: s.refresh })); s = this.session(); }
      catch (e) {
        // Nur abmelden, wenn der Server die Anmeldung wirklich ablehnt. Netzfehler (Handy wacht auf, kein Empfang) sind
        // kein Grund: sonst ist der Abgleich danach still aus und Erledigtes vom anderen Geraet kommt nie an.
        const now = this.session();
        if (now && now.refresh !== s.refresh) return now;   // anderer Tab hat die Anmeldung gerade erneuert
        if (e.status >= 400 && e.status < 500) { this.logout(); this.text = "Abgemeldet: bitte in den Einstellungen neu anmelden"; }
        throw e;
      }
    }
    return s;
  }
  async rest(method, query, body) {
    const c = this.config(), s = await this.token();
    const r = await fetch(`${c.url}/rest/v1/items${query}`, { method, headers: { apikey: c.key, Authorization: `Bearer ${s.access}`,
      "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" }, body: body && JSON.stringify(body) });
    if (!r.ok) {
      const t = (await r.text()).slice(0, 200);
      if (r.status === 401) { this.logout(); this.text = "Abgemeldet: bitte in den Einstellungen neu anmelden"; }
      throw new Error(r.status === 403 ? `Supabase verweigert den Zugriff (403). Die Tabelle braucht Rechte für angemeldete Nutzer (supabase-setup.sql). ${t}` : `Server ${r.status}: ${t}`);
    }
    return method === "GET" ? r.json() : null;
  }

  // Holt dieses Geraet gerade noch Daten anderer Geraete? Solange rechnet die Automatik nichts selbst (backend.autoLoading).
  // more: ein groesserer Abruf ist noch nicht fertig (bleibt bei Abbruch stehen), beat: letzter Fortschritt dabei.
  loading() { return !!this.session() && (!this.ranOnce || this.more); }

  soon(ms = 3000) {
    if (!this.configured() || !this.session()) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.run(), ms);
  }
  async run() {
    if (this.busy) return this.soon(2000);
    if (!navigator.onLine) { this.ranOnce = true; this.state = "offline"; this.text = "Offline, gleiche später ab"; dispatchEvent(new Event("syncchange")); return; }
    this.busy = true; this.state = "running"; this.text = "Gleiche ab ..."; dispatchEvent(new Event("syncchange"));
    try {
      // Erster Abgleich mit diesem Konto: erst holen (Neueres vom Server gewinnt), dann ALLE lokalen Daten hochladen.
      // Es wird nichts geloescht: der Server bekommt nur Zeilen dazu bzw. aktualisiert.
      if (LS.getItem(PULL_KEY) !== PULL_VERSION) { for (const k of SINCE_KEYS) LS.removeItem(k); LS.setItem(PULL_KEY, PULL_VERSION); }
      // Leeres Geraet: alles kommt schon kompakt vom Server, nichts umzustellen (sonst laedt es jede Analyse noch einmal hoch
      // und alle anderen Geraete holen sie danach erneut)
      if (!this.store.m.analysis.size && !LS.getItem(MIGRATE_FLAG)) LS.setItem(MIGRATE_FLAG, Date.now());
      const user = this.session().user, first = !LS.getItem(FULL_KEY(user));
      let got = 0;
      const ccFirst = !LS.getItem(CC_KEY(user));
      if (first || ccFirst) {
        // seen muss ALLE Zeilen des Servers kennen, sonst wird Vorhandenes noch einmal hochgeladen. Nach einem Netzfehler
        // bleibt es stehen und es geht weiter; nach einem Neustart der App mitten im Laden wird von vorn geholt
        // (schnell, weil schon Vorhandenes uebersprungen wird).
        if (!this.seen) { for (const k of SINCE_KEYS) LS.removeItem(k); this.seen = new Set(); }
        got += await this.pull();
        if (first) this.queueAll(this.seen); else await this.store.queue(this.ccKeys(this.seen));
        this.seen = null;
      }
      const sent = await this.push();
      got += await this.pull();
      if (first) LS.setItem(FULL_KEY(user), Date.now());
      if (ccFirst) LS.setItem(CC_KEY(user), Date.now());
      if (this.migrate()) this.soon(500);
      this.state = "ok"; this.lastGot = got;
      this.text = `Abgeglichen ${new Date().toLocaleTimeString("de-AT", { hour: "2-digit", minute: "2-digit" })}` + (got || sent ? ` (${got} geholt, ${sent} gesendet)` : "");
      LS.setItem("syncLast", Date.now());
      if (this.reload) { this.reload = false; setTimeout(() => location.reload(), 300); }
    } catch (e) {
      console.error(e); this.state = "error"; this.text = "Abgleich fehlgeschlagen: " + e.message;
      if (this.more) this.soon(15000);   // mitten im Laden abgebrochen: bald weitermachen, der Merker steht auf der letzten fertigen Seite
    } finally {
      this.busy = false; this.ranOnce = true;   // ab jetzt darf die automatische Analyse starten (backend.autoState)
      if (this.onChange) try { this.onChange(); } catch (e) { console.error(e); }
      dispatchEvent(new Event("syncchange"));
    }
  }
  settingsRow() {
    const v = {}; for (const k of SETTING_KEYS) if (LS.getItem(k) !== null) v[k] = LS.getItem(k);
    return { ts: +(LS.getItem("settingsTs") || 0), v };
  }
  rowFor(kind, id) {
    if (LOG_KINDS.includes(kind)) return this.store.meta(kind + "|" + id);
    if (kind === "settings") return this.settingsRow();
    if (NEWER_KINDS.includes(kind)) return this.store.meta(kind + "|" + id);
    if (kind === "pieces") return { ts: Date.now(), v: this.store.meta("customPieces") };
    if (kind === "botgames" || kind === "ccgames") { const g = this.store.get("games", id); if (!g) return null; const { themes, eroe, colf, tacf, ...rest } = g; return rest; } // Schwaechen und Eroeffnung rechnet jedes Geraet selbst
    return this.store.get(kind, id) ?? null;
  }
  async push() {
    const s = await this.token(), keys = [...this.store.m.outbox.keys()];
    let n = 0;
    for (let i = 0; i < keys.length; i += 200) {
      const part = keys.slice(i, i + 200), rows = [], packed = [];
      for (const k of part) {
        const [kind, ...rest] = k.split("|");
        if (rest.length > 1 && rest[0] === kind && kind !== "analysis") rest.shift();   // alte Warteschlange: "lesson|lesson|id"
        const id = rest.join("|"), data = this.rowFor(kind, id);
        if (data === null) continue;
        // Analysen kompakt senden (eigene Art); passt eine nicht verlustfrei, geht sie im alten, vollen Format
        const c = kind === "analysis" ? pack(data) : null;
        if (c) { rows.push({ user_id: s.user, kind: ANALYSIS2, id, data: c }); packed.push(id); }
        else rows.push({ user_id: s.user, kind, id, data });
      }
      if (rows.length) await this.rest("POST", "?on_conflict=user_id,kind,id", rows);
      // Erst nach erfolgreichem Hochladen: die alte, volle Zeile derselben Analyse am Server loeschen (sonst doppelt)
      for (let j = 0; j < packed.length; j += 50)
        await this.rest("DELETE", `?kind=eq.analysis&id=in.(${packed.slice(j, j + 50).map(q).join(",")})`);
      for (const k of part) await this.store.del("outbox", k);
      n += rows.length;
    }
    return n;
  }
  // Abholen nach updated_at. Der Server setzt updated_at = now() je Transaktion, d. h. viele Zeilen koennen denselben
  // Zeitstempel haben. Darum wird nach (updated_at, kind, id) weitergeblaettert: nur Zeilen nach der zuletzt verarbeiteten.
  // (Frueher per offset; das verrutscht, wenn ein anderes Geraet waehrenddessen Zeilen loescht.)
  async pull() {
    let since = LS.getItem("syncSince"), k = LS.getItem("syncSinceK"), i = LS.getItem("syncSinceI"), n = 0;
    for (;;) {
      let where = "";
      if (since && k !== null && i !== null) {
        const t = q(since);
        where = `&or=${encodeURIComponent(`(updated_at.gt.${t},and(updated_at.eq.${t},kind.gt.${q(k)}),and(updated_at.eq.${t},kind.eq.${q(k)},id.gt.${q(i)}))`)}`;
      } else if (since) where = `&updated_at=gte.${encodeURIComponent(since)}`;   // alte Merker: Zeilen mit genau diesem Zeitstempel noch einmal (schadet nicht)
      const rows = await this.rest("GET", `?select=kind,id,data,updated_at${where}&order=updated_at.asc,kind.asc,id.asc&limit=500`);
      this.beat = Date.now();
      if (rows.length > 20) this.more = true;
      for (const r of rows) {
        this.beat = Date.now();
        if (await this.merge(r.kind, r.id, r.data)) n++;
        if (this.seen) this.seen.add((r.kind === ANALYSIS2 ? "analysis" : r.kind) + "|" + r.id);
        since = r.updated_at; k = r.kind; i = r.id;
      }
      if (rows.length) { LS.setItem("syncSince", since); LS.setItem("syncSinceK", k); LS.setItem("syncSinceI", i); LS.removeItem("syncSinceN"); }
      if (rows.length < 500) break;
    }
    const big = this.more; this.more = false;
    if (n && big) this.b.fillOpenings();
    if (n) this.b.bump();
    if (n && big) this.b.warmUp();
    return n;
  }
  // Analyse vom Server uebernehmen: neu, oder mit Nachanalyse, die hier noch fehlt (sonst rechnet jedes Geraet sie selbst neu)
  async mergeAnalysis(id, a) {
    const st = this.store, o = st.get("analysis", id);
    if (!a || !Array.isArray(a.moves)) return false;
    if (o && !(a.dv === DEEP_VERSION && o.dv !== DEEP_VERSION)) return false;
    const g = st.get("games", id);
    if (g) {
      // Texte gleich hier neu berechnen; beim grossen Abruf (more) erst danach im Hintergrund (warmUp) bzw. beim Oeffnen,
      // sonst dauert das Laden von 1000 Analysen am Handy Minuten statt Sekunden. Die Fehler-Tags sind schon in der Zeile.
      if (!this.more) try { this.b.fresh(g, a); } catch (e) { console.error("Erklärung", id, e); }
      if (o && (g.themes || g.tacf)) { delete g.themes; delete g.tacf; await st.putMany("games", [[id, g]]); }   // Schwaechen mit der neuen Analyse neu bestimmen
    }
    await st.put("analysis", id, a, { fromRemote: true });
    return true;
  }
  // Alle abgleichbaren lokalen Daten in die Warteschlange (fuer den ersten Abgleich eines Kontos). Gibt die Anzahl zurueck.
  // seen: Zeilen, die der Server schon hat. Unveraenderliche Arten (Analysen, Protokolle, Bot-Partien) davon nicht noch
  // einmal senden; Arten mit "Neueres gewinnt" (Aufgaben, Konvertieren, Gruende, Einstellungen) immer, falls lokal neuer.
  queueAll(seen = new Set()) {
    const st = this.store, keys = [];
    for (const t of ["analysis", "puzzles", "puzzle_log", "conv_log"]) for (const id of st.m[t].keys()) keys.push(t + "|" + id);
    for (const [id, c] of st.m.conv) if (c && (c.tries || c.last)) keys.push("conv|" + id);   // unberuehrte Startstellungen legt jedes Geraet selbst an
    for (const [id, g] of st.m.games) if (g && g.source !== "chess.com") keys.push("botgames|" + id);
    keys.push(...this.ccKeys(seen));
    for (const k of st.m.meta.keys()) {
      const kind = String(k).split("|")[0];
      if ((LOG_KINDS.includes(kind) || NEWER_KINDS.includes(kind)) && String(k).includes("|")) keys.push(k);
    }
    if (st.meta("customPieces")) keys.push("pieces|customPieces");
    keys.push("settings|settings-dirty");
    if (!LS.getItem("settingsTs")) LS.setItem("settingsTs", Date.now());
    let n = 0;
    const once = new Set(["analysis", "puzzle_log", "conv_log", "botgames", "ccgames", ...LOG_KINDS]);
    for (const k of keys) if (!st.m.outbox.has(k) && !(once.has(k.split("|")[0]) && seen.has(k))) { st.put("outbox", k, 1, { sync: null }); n++; }
    return n;
  }
  // chess.com-Partien dieses Geraets, die der Server noch nicht hat
  ccKeys(seen = new Set()) {
    const keys = [];
    for (const [id, g] of this.store.m.games) if (g && g.source === "chess.com" && !seen.has("ccgames|" + id)) keys.push("ccgames|" + id);
    return keys;
  }
  // Einmalig: alle Analysen, die kompakt passen, neu hochladen (push loescht dabei die alten, vollen Zeilen). true = etwas zu tun
  migrate() {
    if (LS.getItem(MIGRATE_FLAG)) return false;
    let n = 0;
    for (const [id, a] of this.store.m.analysis) if (pack(a)) { this.store.put("outbox", "analysis|" + id, 1, { sync: null }); n++; }
    LS.setItem(MIGRATE_FLAG, Date.now());
    return n > 0;
  }
  async merge(kind, id, d) {
    const st = this.store, opt = { fromRemote: true };
    if (!d) return false;
    if (LOG_KINDS.includes(kind)) { if (st.meta(kind + "|" + id)) return false; await st.put("meta", kind + "|" + id, d, { sync: null }); return true; }
    switch (kind) {
      case "analysis": return this.mergeAnalysis(id, d);
      case ANALYSIS2: {
        let a; const o = st.get("analysis", id);
        if (o && !(d.dv === DEEP_VERSION && o.dv !== DEEP_VERSION)) return false;   // schon da: nicht erst auspacken (~40 ms je Partie)
        try { a = unpack(d); } catch (e) { console.error("Analyse nicht lesbar", id, e); return false; }
        return this.mergeAnalysis(id, a);
      }
      case "puzzle_log": case "conv_log": if (st.has(kind, id)) return false; await st.put(kind, id, d, opt); return true;
      case "puzzles": { const o = st.get("puzzles", id); if (o && (o.ts || 0) >= (d.ts || 0)) return false; await st.put("puzzles", id, d, opt); return true; }
      case "conv": { const o = st.get("conv", id); if (o && (o.last || 0) >= (d.last || 0) && o.tries >= d.tries) return false; await st.put("conv", id, d, opt); return true; }
      case "botgames": case "ccgames": if (st.has("games", id)) return false; await st.put("games", id, d, { sync: null }); return true;
      case "pieces": {
        if ((d.ts || 0) <= +(LS.getItem("piecesTs") || 0)) return false;
        await st.put("meta", "customPieces", d.v || null, { sync: null });
        LS.setItem("piecesTs", d.ts);
        window.CUSTOM_PIECES = d.v || null;
        this.reload = true;
        if (!d.v && LS.getItem("pieceSet") === "custom") LS.setItem("pieceSet", "cardinal");
        if (d.v && !LS.getItem("piecesSeen")) { LS.setItem("piecesSeen", 1); LS.setItem("pieceSet", "custom"); }
        return true;
      }
      case "why": case "rule": { const k = kind + "|" + id, o = st.meta(k); if (o && (o.ts || 0) >= (d.ts || 0)) return false; await st.put("meta", k, d, { sync: null }); return true; }
      case "settings": {
        const v = d.v || {}, mine = {};
        for (const k of UNION_KEYS) mine[k] = LS.getItem(k);
        const koord = LS.getItem("koordStand");
        const newer = (d.ts || 0) > +(LS.getItem("settingsTs") || 0);
        if (newer) { for (const [k, x] of Object.entries(v)) LS.setItem(k, x); LS.setItem("settingsTs", d.ts); }
        // Listen immer vereinigen; hatte dieses Geraet etwas, das am Server fehlt, wieder hochschicken
        let more = false;
        for (const k of UNION_KEYS) {
          if (mine[k] === null && v[k] === undefined) continue;
          const u = unionList(mine[k], v[k]), s = JSON.stringify(u);
          if (s !== LS.getItem(k)) LS.setItem(k, s);
          if (u.length > parseList(v[k]).length) more = true;
        }
        if (koord !== null || v.koordStand !== undefined) {
          const s = JSON.stringify(mergeKoord(koord, v.koordStand));
          if (s !== LS.getItem("koordStand")) LS.setItem("koordStand", s);
          if (s !== JSON.stringify(mergeKoord(v.koordStand, null))) more = true;
        }
        if (more) this.settingsChanged();
        return newer;
      }
    }
    return false;
  }
  // Einstellungen geaendert -> beim naechsten Abgleich mitschicken
  settingsChanged() {
    LS.setItem("settingsTs", Date.now());
    this.store.put("meta", "settings-dirty", 1, { sync: "settings" });
  }
}
