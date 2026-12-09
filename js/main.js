// Startet den Trainer im Browser: Speicher, Stockfish, Abgleich, danach die Oberflaeche (app.js).
import { Backend, userName } from "./backend.js";
import { Sync } from "./sync.js";

const SETTING_KEYS = new Set(["sound", "soundVol", "pieceSet", "boardTheme", "hiddenRate", "premove", "botPremove", "trainMode", "convLevel", "chesscomUser"]);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

async function start() {
  Sync.takeLink();
  if (localStorage.getItem("pieceSet") === "neo") localStorage.setItem("pieceSet", "cardinal");
  const backend = await new Backend().init(new URL("../", import.meta.url).href);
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
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  const s = document.createElement("script");
  s.src = "app.js";
  document.body.append(s);
}

function syncPanel(el, sync, backend) {
  const c = sync.config(), sess = sync.session();
  let h = `<h2>chess.com</h2><div class="syncform"><label>Benutzername<input id="cc-user" value="${esc(userName())}" autocomplete="off"></label>
    <button type="button" id="cc-save">Speichern</button></div>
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
      <button type="button" id="sb-reset" class="quiet">Andere Supabase-Daten</button></div>`;
  } else {
    h += `<p>Angemeldet als <b>${esc(sess.email)}</b>.</p><p id="sb-state" class="dim">${esc(sync.text || "Bereit")}</p>
      <div class="actions"><button type="button" id="sb-now" class="primary">Jetzt abgleichen</button>
      <button type="button" id="sb-link">Link für anderes Gerät</button><button type="button" id="sb-out" class="quiet">Abmelden</button></div>
      <p class="dim">Abgeglichen werden Analysen, Bot-Partien, Übungen, Konvertieren und Einstellungen. Die chess.com-Partien lädt jedes Gerät selbst.</p>`;
  }
  h += `<p id="sb-msg" class="dim" aria-live="polite"></p>`;
  el.innerHTML = h;
  const $ = s => el.querySelector(s), msg = t => { $("#sb-msg").textContent = t; };
  const again = () => syncPanel(el, sync, backend);
  $("#cc-save").onclick = () => { localStorage.setItem("chesscomUser", $("#cc-user").value.trim() || "MrPi314159265358"); msg("Gespeichert. Tippe auf Aktualisieren."); };
  if ($("#sb-save")) $("#sb-save").onclick = () => { try { sync.setConfig($("#sb-url").value, $("#sb-key").value); again(); } catch (e) { msg(e.message); } };
  if ($("#sb-reset")) $("#sb-reset").onclick = () => { localStorage.removeItem("syncConfig"); again(); };
  const login = create => async () => {
    msg("Einen Moment ...");
    try { await sync.login($("#sb-mail").value.trim(), $("#sb-pw").value, create); again(); }
    catch (e) { msg(e.message === "Invalid login credentials" ? "E-Mail oder Passwort falsch." : e.message); }
  };
  if ($("#sb-login")) { $("#sb-login").onclick = login(false); $("#sb-new").onclick = login(true); }
  if ($("#sb-now")) {
    $("#sb-now").onclick = async () => { $("#sb-state").textContent = "Gleiche ab ..."; await sync.run(); $("#sb-state").textContent = sync.text; };
    $("#sb-out").onclick = () => { sync.logout(); again(); };
    $("#sb-link").onclick = async () => {
      const link = sync.shareLink();
      try {
        if (navigator.share) await navigator.share({ title: "Schachtrainer", url: link });
        else { await navigator.clipboard.writeText(link); msg("Link kopiert. Öffne ihn auf dem anderen Gerät und melde dich dort an."); }
      } catch { msg("Link: " + link); }
    };
    const tick = setInterval(() => { if (!el.isConnected) return clearInterval(tick); if ($("#sb-state")) $("#sb-state").textContent = sync.text || "Bereit"; }, 1000);
  }
}

if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
start().catch(e => {
  console.error(e);
  document.getElementById("status").textContent = "Start fehlgeschlagen: " + e.message;
});
