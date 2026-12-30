// Startet den Trainer im Browser: Speicher, Stockfish, Abgleich, danach die Oberflaeche (app.js).
import { Backend, userName } from "./backend.js";
import { Sync, SETTING_KEYS as SYNC_KEYS, mergeKoord } from "./sync.js";
import { Store } from "./store.js";
import { Board, Move } from "./pc.js";
import { LESSONS, CATS } from "./lessons.js";

// Stellungen nach jedem Halbzug (für Vor-/Zurückspulen während der Partie): [{fen, check, turn}]
window.positionsOf = moves => {
  const b = new Board(), out = [{ fen: b.board_fen(), check: false, turn: "w" }];
  for (const u of moves) { b.push_uci(u); out.push({ fen: b.board_fen(), check: b.is_check(), turn: b.turn ? "w" : "b" }); }
  return out;
};
// Legale Züge von color in dieser Stellung, so als ob color am Zug wäre (für die Punkte beim Vormerken)
window.legalAsIf = (placement, color) => {
  try {
    const at = (sq, p) => { let f = 0, r = 8; for (const c of placement) { if (c === "/") { r--; f = 0; } else if (+c) f += +c; else { if ("abcdefgh"[f] + r === sq) return c === p; f++; } } return false; };
    let cr = "";
    if (color === "w" && at("e1", "K")) cr += (at("h1", "R") ? "K" : "") + (at("a1", "R") ? "Q" : "");
    if (color === "b" && at("e8", "k")) cr += (at("h8", "r") ? "k" : "") + (at("a8", "r") ? "q" : "");
    const b = new Board(`${placement} ${color} ${cr || "-"} - 0 1`);
    return b.legal_moves().map(m => m.uci());
  } catch { return null; }
};

// Lektionen: Stellung nach einem Zug ab beliebiger FEN (fen, Schach, Seite am Zug, legale Züge, Matt/Patt)
window.mergeKoord = mergeKoord;   // Koordinaten-Training: Lernstand mehrerer Geräte
window.LESSONS = LESSONS;
window.LESSON_CATS = CATS;
window.lessonPos = (fen, uci) => {
  const b = new Board(fen), n = fen.split(" ")[0].replace(/[^a-z]/gi, "").length;
  let san = null;
  if (uci) { san = b.san(Move.from_uci(uci)); b.push_uci(uci); }
  const turn = b.turn ? "w" : "b";
  return { fen: b.fen(), placement: b.board_fen(), turn, check: b.is_check() ? turn : null,
    san, capture: b.board_fen().replace(/[^a-z]/gi, "").length < n,
    legal: b.legal_moves().map(m => m.uci()), mate: b.is_checkmate(), stalemate: b.is_stalemate() };
};

const SETTING_KEYS = new Set(SYNC_KEYS);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// Fehler sichtbar machen (roter Kasten unten), damit man sie per Screenshot melden kann
function showError(msg, where) {
  let el = document.querySelector("#errbox");
  if (!el) { el = document.createElement("div"); el.id = "errbox"; el.title = "Klicken zum Schließen"; el.onclick = () => el.remove(); document.body.append(el); }
  el.textContent = "Fehler: " + msg + (where ? " (" + where + ")" : "");
}
addEventListener("error", e => showError(e.message || String(e.error), e.filename ? e.filename.split("/").pop() + ":" + e.lineno : ""));
addEventListener("unhandledrejection", e => showError(e.reason && e.reason.message || String(e.reason), ""));

export const UI_FILES = ["js/ki-texte.js", "js/ui/brett.js", "js/ui/partien.js", "js/ui/brillant.js", "js/ui/animation.js", "js/ui/spielen.js", "js/ui/schwaechen.js", "js/ui/merksaetze.js", "js/ui/ueben.js", "js/ui/blaettern.js", "js/ui/stand.js", "js/ui/eroeffnungen.js", "js/ui/mehr.js", "js/ui/importieren.js", "js/ui/koord-sprache.js", "js/ui/koordinaten.js", "app.js"];
async function start() {
  Sync.takeLink();
  const backend = await new Backend().init(new URL("../", import.meta.url).href);
  window.CUSTOM_PIECES = backend.store.meta("customPieces");
  if (localStorage.getItem("pieceSet") === "neo") localStorage.setItem("pieceSet", window.CUSTOM_PIECES ? "custom" : "cardinal");
  Store.onError = msg => showError(msg, "");
  backend.engine.onTrouble = msg => showError(msg, "");
  const sync = new Sync(backend);
  window.BACKEND = backend;
  window.SYNC = sync;

  // geaenderte Einstellungen mit den anderen Geraeten abgleichen
  const orig = Storage.prototype.setItem;
  let merging = false;
  Storage.prototype.setItem = function (k, v) {
    const old = this.getItem(k);
    orig.call(this, k, v);
    if (this === localStorage && SETTING_KEYS.has(k) && old !== String(v) && !merging) sync.settingsChanged();
  };
  const merge = sync.merge.bind(sync);
  sync.merge = async (...a) => { merging = true; try { return await merge(...a); } finally { merging = false; } };

  window.syncPanel = el => syncPanel(el, sync, backend);
  addEventListener("syncchange", () => cloudBadge(sync));
  setInterval(() => cloudBadge(sync), 30000);
  setTimeout(() => cloudBadge(sync), 0);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  // (index.html lädt alle Dateien schon vorab: <link rel="preload">, tests/dateien-unit.mjs prüft die Liste)
  // Oberfläche: normale Skripte in fester Reihenfolge (async = false), app.js zuletzt
  for (const src of UI_FILES) { const s = document.createElement("script"); s.src = src; s.async = false; document.body.append(s); }
}

// kleine ZIP-Leser: gespeicherte und komprimierte (deflate) Eintraege
async function unzip(file) {
  const buf = new Uint8Array(await file.arrayBuffer()), dv = new DataView(buf.buffer), out = [];
  let e = buf.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("keine ZIP-Datei");
  let p = dv.getUint32(e + 16, true);
  const n = dv.getUint16(e + 10, true);
  for (let i = 0; i < n; i++) {
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nl)), off = dv.getUint32(p + 42, true);
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), raw = buf.subarray(start, start + size);
    if (method === 0) out.push([name, raw]);
    else if (method === 8) out.push([name, new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer())]);
    p += 46 + nl + xl + cl;
  }
  return out;
}

// Zeitpunkt des letzten erfolgreichen Abgleichs, kurz (heute nur Uhrzeit)
function lastSync() {
  const last = +localStorage.getItem("syncLast") || 0;
  if (!last) return "noch nie";
  const at = new Date(last);
  return at.toDateString() === new Date().toDateString() ? at.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })
    : at.toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" });
}
function syncLine(sync) {
  const wait = sync.store.m.outbox.size;
  if (sync.state === "running") return "Gleiche ab ...";
  return (sync.state === "error" ? sync.text + " · " : "") + `Zuletzt abgeglichen: ${lastSync()}` + (wait ? ` · ${wait} ${wait === 1 ? "Änderung wartet" : "Änderungen warten"} auf Upload` : " · alles gesichert");
}
// Kleine Anzeige oben: Cloud-Status (Klick zeigt nur die Infos dazu, wechselt nicht die Ansicht)
function cloudInfo(sync) {
  const sess = sync.session();
  if (!sess) return ["Nicht angemeldet.", "Deine Daten bleiben nur auf diesem Gerät und werden nicht in Supabase gesichert.", "Anmelden kannst du unter ⚙ → Abgleich zwischen Geräten."];
  const wait = sync.store.m.outbox.size;
  const lines = ["Angemeldet als " + sess.email];
  if (sync.state === "error") lines.push("Fehler: " + sync.text);
  lines.push(sync.state === "running" ? "Gleiche gerade ab ..." : "Zuletzt abgeglichen: " + lastSync());
  lines.push(wait ? `${wait} ${wait === 1 ? "Änderung wartet" : "Änderungen warten"} auf Upload` : "Alles gesichert");
  return lines;
}
function cloudPop(sync, b) {
  let p = document.getElementById("cloud-pop");
  if (!p) {
    p = document.createElement("div"); p.id = "cloud-pop"; p.setAttribute("role", "status"); p.hidden = true;
    document.body.append(p);
    document.addEventListener("click", e => { if (!p.hidden && !p.contains(e.target) && e.target !== b) p.hidden = true; });
    document.addEventListener("keydown", e => { if (e.key === "Escape") p.hidden = true; });
  }
  p.replaceChildren(...cloudInfo(sync).map(t => { const d = document.createElement("div"); d.textContent = t; return d; }));
  const r = b.getBoundingClientRect();
  p.style.top = (r.bottom + window.scrollY + 6) + "px";
  p.style.right = Math.max(8, document.documentElement.clientWidth - r.right) + "px";
  return p;
}
function cloudBadge(sync) {
  let b = document.getElementById("cloud");
  if (!b) {
    const ref = document.getElementById("sync");
    if (!ref) return;
    b = document.createElement("button"); b.id = "cloud"; b.type = "button"; b.className = "quiet";
    b.setAttribute("aria-expanded", "false");
    b.onclick = () => { const p = cloudPop(sync, b); p.hidden = !p.hidden; b.setAttribute("aria-expanded", String(!p.hidden)); };
    ref.before(b);
  }
  let t, cls = "";
  if (!sync.session()) { t = "☁ Nicht angemeldet"; cls = "bad-text"; }
  else if (sync.state === "error") { t = "☁ Fehler"; cls = "bad-text"; }
  else if (sync.state === "running") t = "☁ …";
  else t = "☁ " + lastSync();
  b.textContent = t; b.className = "quiet " + cls;
  b.title = sync.session() ? syncLine(sync) : "Nicht angemeldet: deine Daten werden nicht in Supabase gesichert.";
  const p = document.getElementById("cloud-pop");
  if (p && !p.hidden) cloudPop(sync, b);
}

function syncPanel(el, sync, backend) {
  const c = sync.config(), sess = sync.session();
  let h = `<h2>Eigener Figurensatz</h2>
    <p class="dim">Wähle die ZIP-Datei oder 12 Bilddateien (SVG oder PNG) mit den Namen wK, wQ, wR, wB, wN, wP, bK, bQ, bR, bB, bN, bP, z. B. aus C:\\Schach\\static\\pieces\\neo.
    Sie werden nur in deinem Browser und in deinem Supabase gespeichert, nicht auf GitHub.</p>
    <div class="actions"><label class="filebtn"><input type="file" id="pc-files" accept=".zip,.svg,.png,application/zip,image/svg+xml,image/png" multiple hidden><span>Dateien wählen</span></label>
    ${window.CUSTOM_PIECES ? '<button type="button" id="pc-del" class="quiet">Eigenen Satz entfernen</button>' : ""}</div>
    <h2>chess.com</h2><div class="syncform"><label>Benutzername<input id="cc-user" value="${esc(userName())}" autocomplete="off"></label>
    <button type="button" id="cc-save">Speichern</button><p id="cc-msg" class="good-text" aria-live="polite"></p></div>
    <h2>Abgleich zwischen Geräten</h2>`;
  if (!c) {
    h += `<p class="dim">Damit Handy, PC und Laptop dieselben Analysen, Aufgaben und Fortschritte haben. Trag die Daten aus Supabase ein
      (Project Settings → API: Project URL und anon/publishable key). Sie bleiben nur auf diesem Gerät.</p>
      <div class="syncform"><label>Project URL<input id="sb-url" placeholder="https://xxxx.supabase.co" autocomplete="off"></label>
      <label>Schlüssel (anon)<input id="sb-key" autocomplete="off"></label><button type="button" id="sb-save" class="primary">Weiter</button></div>`;
  } else if (!sess) {
    h += `<p class="dim">Melde dich an. Auf jedem Gerät dieselbe E-Mail und dasselbe Passwort verwenden.</p>
      <div class="syncform"><label>E-Mail<input id="sb-mail" type="email" autocomplete="username"></label>
      <label>Passwort<input id="sb-pw" type="password" autocomplete="current-password"></label>
      <button type="button" id="sb-login" class="primary">Anmelden</button><button type="button" id="sb-new">Neues Konto anlegen</button>
      ${sync.custom() ? '<button type="button" id="sb-reset" class="quiet">Standard-Supabase verwenden</button>' : ""}</div>
      <p class="bad-text">Solange du nicht angemeldet bist, bleiben deine Daten nur auf diesem Gerät und werden nicht gesichert.</p>`;
  } else {
    h += `<p>Angemeldet als <b>${esc(sess.email)}</b>.</p><p id="sb-state" class="dim">${esc(syncLine(sync))}</p>
      <div class="actions"><button type="button" id="sb-now" class="primary">Jetzt abgleichen</button>
      ${sync.custom() ? '<button type="button" id="sb-link">Link für anderes Gerät</button>' : ""}<button type="button" id="sb-out" class="quiet">Abmelden</button></div>
      <p class="dim">Abgeglichen werden Analysen, Bot-Partien, Übungen, Konvertieren und Einstellungen. Die chess.com-Partien werden ebenfalls gesichert, ein neues Gerät hat sie also sofort.</p>`;
  }
  h += `<p id="sb-msg" class="dim" aria-live="polite"></p>`;
  el.innerHTML = h;
  const $ = s => el.querySelector(s), msg = t => { const m = $("#sb-msg"); m.textContent = t; if (t) m.scrollIntoView({ block: "nearest", behavior: "smooth" }); };
  const again = () => syncPanel(el, sync, backend);
  $("#pc-files").onchange = async e => {
    const out = {};
    const add = (name, blob) => {
      const x = name.split("/").pop().match(/^([wb][KQRBNP])\.(svg|png)$/i);
      if (!x) return null;
      const code = x[1][0].toLowerCase() + x[1][1].toUpperCase();
      const typed = new Blob([blob], { type: x[2].toLowerCase() === "svg" ? "image/svg+xml" : "image/png" });
      return new Promise(r => { const fr = new FileReader(); fr.onload = () => { out[code] = fr.result; r(); }; fr.readAsDataURL(typed); });
    };
    try {
      for (const f of e.target.files) {
        if (/\.zip$/i.test(f.name)) for (const [n, b] of await unzip(f)) await add(n, b);
        else await add(f.name, f);
      }
    } catch (err) { return msg("Die Datei konnte nicht gelesen werden: " + err.message); }
    const miss = ["wK", "wQ", "wR", "wB", "wN", "wP", "bK", "bQ", "bR", "bB", "bN", "bP"].filter(c => !out[c]);
    if (miss.length) return msg("Es fehlen: " + miss.join(", ") + ". Wähle alle 12 Dateien auf einmal.");
    await backend.store.put("meta", "customPieces", out, { sync: "pieces" });
    localStorage.setItem("pieceSet", "custom");
    location.reload();
  };
  if ($("#pc-del")) $("#pc-del").onclick = async () => {
    await backend.store.put("meta", "customPieces", null, { sync: "pieces" });
    localStorage.setItem("pieceSet", "cardinal");
    location.reload();
  };
  // Rückmeldung direkt unter dem Button (vorher ganz unten auf der Seite, dort nicht sichtbar), danach gleich Partien laden
  const ccSave = () => {
    const name = $("#cc-user").value.trim() || "MrPi314159265358";
    localStorage.setItem("chesscomUser", name);
    $("#cc-user").value = name;
    $("#cc-save").textContent = "Gespeichert ✓";
    $("#cc-msg").textContent = `Gespeichert: ${name}. Deine Partien werden jetzt geladen.`;
    setTimeout(() => { if ($("#cc-save")) $("#cc-save").textContent = "Speichern"; }, 2500);
    backend.call("sync", {}).catch(() => {});
  };
  $("#cc-save").onclick = ccSave;
  $("#cc-user").onkeydown = e => { if (e.key === "Enter") ccSave(); };
  if ($("#sb-save")) $("#sb-save").onclick = () => { try { sync.setConfig($("#sb-url").value, $("#sb-key").value); again(); } catch (e) { msg(e.message); } };
  if ($("#sb-reset")) $("#sb-reset").onclick = () => { localStorage.removeItem("syncConfig"); again(); };
  const login = create => async () => {
    msg("Einen Moment ...");
    try { await sync.login($("#sb-mail").value.trim(), $("#sb-pw").value, create); again(); }
    catch (e) { msg(e.message === "Invalid login credentials" ? "E-Mail oder Passwort falsch." : e.message); }
  };
  if ($("#sb-login")) { $("#sb-login").onclick = login(false); $("#sb-new").onclick = login(true); }
  if ($("#sb-now")) {
    $("#sb-now").onclick = async () => { $("#sb-state").textContent = "Gleiche ab ..."; await sync.run(); $("#sb-state").textContent = syncLine(sync); };
    $("#sb-out").onclick = () => { sync.logout(); again(); };
    if ($("#sb-link")) $("#sb-link").onclick = async () => {
      const link = sync.shareLink();
      try {
        if (navigator.share) await navigator.share({ title: "Schachtrainer", url: link });
        else { await navigator.clipboard.writeText(link); msg("Link kopiert. Öffne ihn auf dem anderen Gerät und melde dich dort an."); }
      } catch { msg("Link: " + link); }
    };
    const tick = setInterval(() => { if (!el.isConnected) return clearInterval(tick); if ($("#sb-state")) $("#sb-state").textContent = syncLine(sync); }, 1000);
  }
}

if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
start().catch(e => {
  console.error(e);
  document.getElementById("status").textContent = "Start fehlgeschlagen: " + e.message;
});
