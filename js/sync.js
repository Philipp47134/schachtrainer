// Abgleich zwischen Geraeten ueber Supabase (REST, ohne Bibliothek).
// URL und Schluessel stehen nur im Browser (localStorage), nie im Code.
const LS = localStorage;
// Einstellungen, die mit den anderen Geraeten abgeglichen werden (main.js nutzt dieselbe Liste)
export const SETTING_KEYS = ["sound", "soundVol", "pieceSet", "boardTheme", "hiddenRate", "premove", "botPremove", "trainMode", "convLevel", "chesscomUser", "eloGoal", "eloGoalTc", "eloGoalStart", "eloGoalSince", "lessonsDone"];
// Listen, die nicht ueberschrieben, sondern vereinigt werden (sonst geht auf einem Geraet Erledigtes verloren)
const UNION_KEYS = ["lessonsDone"];
const parseList = s => { try { const v = JSON.parse(s || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
export function unionList(a, b) { const out = parseList(a); for (const x of parseList(b)) if (!out.includes(x)) out.push(x); return out; }

// Eintraege im meta-Speicher, die nur einmal geschrieben werden (Lernkonto: Lektion erledigt mit Datum, Konvertieren-Fehler)
const LOG_KINDS = ["lesson", "convrev"];

export class Sync {
  constructor(backend) {
    this.b = backend; this.store = backend.store;
    this.state = "off"; this.text = ""; this.busy = false; this.timer = null;
    this.store.listeners.push(() => this.soon());
    addEventListener("online", () => this.soon(1000));
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") this.soon(500); });
    setInterval(() => this.soon(0), 5 * 60 * 1000);
    if (this.configured() && this.session()) this.soon(500);
  }
  config() { try { return JSON.parse(LS.getItem("syncConfig")) || null; } catch { return null; } }
  setConfig(url, key) {
    url = url.trim().replace(/\/+$/, "");
    if (!/^https:\/\/[a-z0-9.-]+$/i.test(url)) throw new Error("Die URL muss so aussehen: https://xxxx.supabase.co");
    if (key.trim().length < 20) throw new Error("Der Schlüssel ist zu kurz.");
    LS.setItem("syncConfig", JSON.stringify({ url, key: key.trim() }));
  }
  configured() { return !!this.config(); }
  session() { try { return JSON.parse(LS.getItem("syncSession")) || null; } catch { return null; } }
  shareLink() {
    const c = this.config();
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
    if (!r.ok) throw new Error(d.msg || d.error_description || d.message || "Anmeldung fehlgeschlagen");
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
    LS.removeItem("syncSince"); LS.removeItem("syncSinceN");
    this.soon(0);
  }
  logout() { LS.removeItem("syncSession"); LS.removeItem("syncSince"); LS.removeItem("syncSinceN"); this.state = "off"; this.text = ""; }
  async token() {
    let s = this.session();
    if (!s) return null;
    if (Date.now() / 1000 > s.exp) {
      try { this.keep(await this.auth("token?grant_type=refresh_token", { refresh_token: s.refresh })); s = this.session(); }
      catch (e) { if (navigator.onLine) this.logout(); throw e; }
    }
    return s;
  }
  async rest(method, query, body) {
    const c = this.config(), s = await this.token();
    const r = await fetch(`${c.url}/rest/v1/items${query}`, { method, headers: { apikey: c.key, Authorization: `Bearer ${s.access}`,
      "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" }, body: body && JSON.stringify(body) });
    if (!r.ok) throw new Error(`Server ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return method === "GET" ? r.json() : null;
  }

  soon(ms = 3000) {
    if (!this.configured() || !this.session()) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.run(), ms);
  }
  async run() {
    if (this.busy) return this.soon(2000);
    if (!navigator.onLine) { this.state = "offline"; this.text = "Offline, gleiche später ab"; return; }
    this.busy = true; this.state = "running"; this.text = "Gleiche ab ...";
    try {
      const sent = await this.push();
      const got = await this.pull();
      this.state = "ok";
      this.text = `Abgeglichen ${new Date().toLocaleTimeString("de-AT", { hour: "2-digit", minute: "2-digit" })}` + (got || sent ? ` (${got} geholt, ${sent} gesendet)` : "");
      LS.setItem("syncLast", Date.now());
      if (this.reload) { this.reload = false; setTimeout(() => location.reload(), 300); }
    } catch (e) {
      console.error(e); this.state = "error"; this.text = "Abgleich fehlgeschlagen: " + e.message;
    } finally { this.busy = false; }
  }
  settingsRow() {
    const v = {}; for (const k of SETTING_KEYS) if (LS.getItem(k) !== null) v[k] = LS.getItem(k);
    return { ts: +(LS.getItem("settingsTs") || 0), v };
  }
  rowFor(kind, id) {
    if (LOG_KINDS.includes(kind)) return this.store.meta(kind + "|" + id);
    if (kind === "settings") return this.settingsRow();
    if (kind === "why") return this.store.meta("why|" + id);
    if (kind === "pieces") return { ts: Date.now(), v: this.store.meta("customPieces") };
    if (kind === "botgames") { const g = this.store.get("games", id); if (!g) return null; const { themes, ...rest } = g; return rest; }
    return this.store.get(kind, id) ?? null;
  }
  async push() {
    const s = await this.token(), keys = [...this.store.m.outbox.keys()];
    let n = 0;
    for (let i = 0; i < keys.length; i += 200) {
      const part = keys.slice(i, i + 200), rows = [];
      for (const k of part) {
        const [kind, ...rest] = k.split("|"), id = rest.join("|"), data = this.rowFor(kind, id);
        if (data !== null) rows.push({ user_id: s.user, kind, id, data });
      }
      if (rows.length) await this.rest("POST", "?on_conflict=user_id,kind,id", rows);
      for (const k of part) await this.store.del("outbox", k);
      n += rows.length;
    }
    return n;
  }
  // Abholen nach updated_at. Der Server setzt updated_at = now() je Transaktion, d. h. viele Zeilen koennen denselben
  // Zeitstempel haben. Darum "gte" und die Zeilen mit genau diesem Zeitstempel, die schon verarbeitet sind, per offset ueberspringen
  // (sonst gehen Zeilen an der 500er-Grenze verloren).
  async pull() {
    let since = LS.getItem("syncSince") || "1970-01-01T00:00:00Z", skip = +(LS.getItem("syncSinceN") || 0), n = 0;
    for (;;) {
      const rows = await this.rest("GET", `?select=kind,id,data,updated_at&updated_at=gte.${encodeURIComponent(since)}&order=updated_at.asc,kind.asc,id.asc&limit=500&offset=${skip}`);
      for (const r of rows) {
        if (await this.merge(r.kind, r.id, r.data)) n++;
        if (r.updated_at === since) skip++; else { since = r.updated_at; skip = 1; }
      }
      LS.setItem("syncSince", since); LS.setItem("syncSinceN", skip);
      if (rows.length < 500) break;
    }
    if (n) this.b.bump();
    return n;
  }
  async merge(kind, id, d) {
    const st = this.store, opt = { fromRemote: true };
    if (!d) return false;
    if (LOG_KINDS.includes(kind)) { if (st.meta(kind + "|" + id)) return false; await st.put("meta", kind + "|" + id, d, { sync: null }); return true; }
    switch (kind) {
      case "analysis": if (st.has("analysis", id)) return false; await st.put("analysis", id, d, opt); return true;
      case "puzzle_log": case "conv_log": if (st.has(kind, id)) return false; await st.put(kind, id, d, opt); return true;
      case "puzzles": { const o = st.get("puzzles", id); if (o && (o.ts || 0) >= (d.ts || 0)) return false; await st.put("puzzles", id, d, opt); return true; }
      case "conv": { const o = st.get("conv", id); if (o && (o.last || 0) >= (d.last || 0) && o.tries >= d.tries) return false; await st.put("conv", id, d, opt); return true; }
      case "botgames": if (st.has("games", id)) return false; await st.put("games", id, d, { sync: null }); return true;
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
      case "why": { const o = st.meta("why|" + id); if (o && (o.ts || 0) >= (d.ts || 0)) return false; await st.put("meta", "why|" + id, d, { sync: null }); return true; }
      case "settings": {
        const v = d.v || {}, mine = {};
        for (const k of UNION_KEYS) mine[k] = LS.getItem(k);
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
