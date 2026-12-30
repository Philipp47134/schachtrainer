"use strict";
// Bedienung, Reiter Einstellungen, Statusabfrage und Start. Wird als letzte Datei geladen (siehe UI_FILES in js/main.js).
// Reste des ersten Koordinaten-Trainings (PR #71, ersetzt durch js/ui/koordinaten.js mit eigenen Schlüsseln) aus dem Speicher löschen
for (const k of ["coordLog", "coordSide", "coordMode", "coordLen", "coordPieces"]) localStorage.removeItem(k);
if (localStorage.getItem("lastPractice") === "coord") localStorage.setItem("lastPractice", "train");
// ---------- Bedienung ----------
function nav(k) {
  if (view === "play" && play && play.moves.length) {
    const n = play.at ?? play.moves.length, to = Math.max(0, Math.min(play.moves.length, { first: 0, prev: n - 1, next: n + 1, last: play.moves.length }[k]));
    play.at = to >= play.moves.length ? null : to;
    return showPlay();
  }
  if (view === "train" || view === "learn") return lookNav(k);
  if (view !== "review") return;
  if (anim && anim.info) return animCtl(k === "next" ? "next" : k === "prev" ? "prev" : k === "first" ? "first" : "last");
  go({ first: 0, prev: ply - 1, next: ply + 1, last: review.moves.length }[k]);
}
document.querySelectorAll("[data-nav]").forEach(b => b.onclick = () => nav(b.dataset.nav));
addEventListener("keydown", e => {
  const k = { ArrowLeft: "prev", ArrowRight: "next", Home: "first", End: "last" }[e.key];
  if (k && ["review", "play", "train", "learn"].includes(view) && !["SELECT", "INPUT", "TEXTAREA"].includes(e.target.tagName)) { e.preventDefault(); nav(k); }
  if (e.key === "Escape" && anim) { stopAnim(true); return; }
  if ((e.key === "b" || e.key === "B") && view === "review" && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && !e.ctrlKey && !e.metaKey && !e.altKey) toggleBest();
});
$("#flip").onclick = () => {
  if (view === "review") { board.flip = !board.flip; if (anim && anim.info) animShow(anim.i); else go(ply); }
  else if (view === "train" || view === "learn") { board.flip = !board.flip; draw(); }
  else if (play) { play.flip = !play.flip; showPlay(); }
};
$("#tab-today").onclick = () => setView("today");
$("#tab-games").onclick = () => setView("games");
$("#tab-play").onclick = () => setView("play");
$("#tab-train").onclick = () => ["learn", "koord", "rules"].includes(lastPractice) ? setView(lastPractice) : openTrain();
$("#tab-stand").onclick = () => { weakSub = ""; if (lastStand === "brilliant") TAB_OF.brilliant = "stand"; setView(lastStand); };
$("#tab-set").onclick = () => setView("set");
// ---------- Reiter Einstellungen (EINSTELLUNGEN-PATCH) ----------
const LANE_MB = 75;   // Arbeitsspeicher je Rechner, gemessen in Chromium am 29.12. (71–73 MB je Stockfish-Worker, 32 MB Hash)
function lanesButtons() {
  const L = window.BACKEND.lanesInfo();
  return [[0, `Auto (${L.best})`], ...Array.from({ length: L.max }, (_, k) => [k + 1, String(k + 1)])].map(([n, t]) =>
    `<button type="button" data-lanes="${n}" class="${n === L.want ? "on" : ""}"${n > L.cores ? ` disabled title="Dein Gerät hat nur ${L.cores} Kerne"` : ""}>${t}</button>`).join("");
}
function lanesText() {
  const L = window.BACKEND.lanesInfo();
  return `<b>Empfohlen für dein Gerät: ${L.best}</b> (${L.cores} ${L.cores === 1 ? "Kern" : "Kerne"}${L.best === L.cores - 1 ? ", einer bleibt frei" : ""}). Jetzt ${L.n} Rechner, zusammen etwa ${L.n * LANE_MB} MB Arbeitsspeicher (rund ${LANE_MB} MB je Rechner). Mehr Rechner sind schneller, belasten aber Prozessor und Akku stärker. Jede Stellung wird immer gleich gründlich gerechnet. Gilt nur für dieses Gerät.`;
}
function settingsPanel() {
  const bt = localStorage.getItem("boardTheme") || "blue";
  $("#panel").innerHTML = `<p class="dim">Alle Einstellungen an einer Stelle. Sie werden gespeichert und mit deinen anderen Geräten abgeglichen.</p>
    <h2>Spielen</h2>
    <label class="check"><input type="checkbox" id="s-pre"${setup.premove ? " checked" : ""}><span>Premoves (Zug vormerken, während der Bot überlegt)</span></label>
    <label class="check"><input type="checkbox" id="s-botpre"${setup.botPremove ? " checked" : ""}><span>Bot darf vormerken (nur mit Uhr)</span></label>
    <label class="check"><input type="checkbox" id="s-check"${setup.check ? " checked" : ""}><span>Checkliste vor dem Zug (Spielen gegen den Bot)</span></label>
    <p class="dim" style="margin:8px 0 4px">Versteckte Fehler des Bots</p><div class="times">${HIDDEN.map(([v, t]) => `<button type="button" data-sh="${v}" class="${v === setup.hidden ? "on" : ""}">${t}</button>`).join("")}</div>
    <h2>Analyse</h2>
    <label class="check"><input type="checkbox" id="s-auto"${localStorage.getItem("autoAna") !== "0" ? " checked" : ""}><span>Alle Partien automatisch auswerten (neueste zuerst, ohne Bullet)</span></label>
    <p class="dim" style="margin:-8px 0 4px" id="s-autoinfo"></p>
    <label class="check"><input type="checkbox" id="s-autobg"${window.BACKEND.autoBg() ? " checked" : ""}><span>Auch im Hintergrund rechnen (Fenster minimiert oder anderer Tab)</span></label>
    <p class="dim">Die App muss offen bleiben. Geschlossener Tab, zugeklappter Laptop oder Standby halten an, danach geht es von selbst weiter. Opera kann inaktive Tabs zum Speichersparen schlafen legen (englisch „Snooze inactive tabs“): dann hält die Analyse an. Am sichersten ist ein eigenes Fenster nur für die App. Am Handy hält das System verdeckte Apps meist an. Pause bei Akku unter 30 % ohne Ladekabel (iPhone und Firefox verraten den Akkustand nicht). Beide Schalter gelten nur für dieses Gerät.</p>
    <p class="dim" style="margin:12px 0 4px">Rechner gleichzeitig</p><div class="times" id="s-lanes">${lanesButtons()}</div>
    <p class="dim" id="s-lanesinfo">${lanesText()}</p>
    <h2>Konvertieren</h2><p class="dim" style="margin:0 0 4px">Stärke des Gegners</p>
    <div class="colors">${CONV_LEVELS.map(([id, t, e]) => `<button type="button" data-scl="${id}" class="${id === convLevel ? "on" : ""}" title="${e}">${t}</button>`).join("")}</div>
    <h2>Töne</h2>
    <label class="check"><input type="checkbox" id="s-on"${sound.level !== "off" ? " checked" : ""}><span>Töne an</span></label>
    <div class="volrow"><span>Lautstärke</span><input type="range" id="s-vol" min="5" max="100" step="5" value="${sound.vol}"${sound.level === "off" ? " disabled" : ""}><span id="s-pct">${sound.vol} %</span><button type="button" id="s-test"${sound.level === "off" ? " disabled" : ""}>Testen</button></div>
    <h2>Figuren</h2><div class="setgrid">${PIECE_SETS.map(([id, t]) => {
      const u = c => setUrl(id, c);
      return `<button type="button" data-ps="${id}" class="${id === pieceSet ? "on" : ""}"><span class="pcs">${["wK", "wN", "bQ", "bB"].map(c => `<i style="background-image:url(&quot;${u(c)}&quot;)"></i>`).join("")}</span><span>${t}</span></button>`;
    }).join("")}</div>
    <h2>Brett</h2><div class="setgrid">${BOARDS.map(([id, t, l, d]) =>
      `<button type="button" data-bt="${id}" class="${id === bt ? "on" : ""}"><span class="sw" style="background:conic-gradient(${d} 25%, ${l} 0 50%, ${d} 0 75%, ${l} 0) 0 0 / 50% 100%"></span><span>${t}</span></button>`).join("")}</div>
    <p class="dim">Gilt überall: Spielen, Üben, Konvertieren und Analyse. Wird gespeichert.</p>
    <h2 id="ki-set">KI-Erklärungen</h2>
    <p class="dim" style="margin:0 0 6px">Claude Haiku schreibt zu deinen Fehlern eine Erklärung aus den Stockfish-Daten, die App prüft sie am Brett. Dafür brauchst du einen eigenen API-Schlüssel von platform.claude.com (Guthaben nötig). Der Schlüssel bleibt nur auf diesem Gerät und wird nicht abgeglichen.</p>
    <div class="kirow"><input type="password" id="s-kikey" autocomplete="off" spellcheck="false" placeholder="sk-ant-…" value="${esc(localStorage.getItem("kiKey") || "")}" aria-label="API-Schlüssel"><button type="button" id="s-kisave">Speichern und prüfen</button>${localStorage.getItem("kiKey") ? '<button type="button" class="quiet" id="s-kidel">Löschen</button>' : ""}</div>
    <p class="dim" id="s-kimsg" style="margin:4px 0"></p>
    <label class="check"><input type="checkbox" id="s-kiauto"${localStorage.getItem("kiAuto") !== "0" ? " checked" : ""}><span>Automatisch schreiben, wenn ich einen Fehler öffne</span></label>
    <p class="dim" id="s-kicost"></p><div id="syncbox"></div>`;
  window.syncPanel && window.syncPanel($("#syncbox"));
  // App-Stand = Zeitpunkt der letzten Veröffentlichung (Last-Modified vom Server), keine Versionsnummer mehr
  fetch("index.html", { method: "HEAD", cache: "no-store" }).then(r => {
    const d = new Date(r.headers.get("last-modified") || "");
    if (!isNaN(d) && $("#syncbox")) $("#syncbox").insertAdjacentHTML("afterend", `<p class="dim">App-Stand: ${d.toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" })}</p>`);
  }).catch(() => {});
  // KI-Erklärungen: Schlüssel nur lokal (kiKey steht nicht in sync.SETTING_KEYS)
  api("ki_cost").then(c => { if ($("#s-kicost") && c.n) $("#s-kicost").textContent = `Bisher ${c.n} KI-Texte auf diesem Gerät, zusammen ${(c.cost * 100).toLocaleString("de-DE", { maximumFractionDigits: 3 })} US-Cent.`; }).catch(() => {});
  $("#s-kisave").onclick = async () => {
    const k = $("#s-kikey").value.trim(), msg = $("#s-kimsg");
    if (!k) { msg.textContent = "Bitte zuerst den Schlüssel einfügen."; return; }
    msg.textContent = "Prüfe den Schlüssel …";
    try { await api("ki_test", { key: k }); localStorage.setItem("kiKey", k); msg.textContent = "Schlüssel funktioniert und ist gespeichert."; setTimeout(() => { if (view === "set") settingsPanel(); }, 1500); }
    catch (e) { msg.textContent = "Schlüssel nicht gespeichert: " + (e.message || e); }
  };
  if ($("#s-kidel")) $("#s-kidel").onclick = () => { localStorage.removeItem("kiKey"); settingsPanel(); };
  $("#s-kiauto").onchange = e => localStorage.setItem("kiAuto", e.target.checked ? "1" : "0");
  document.querySelectorAll("#s-lanes [data-lanes]").forEach(b => b.onclick = async () => { await api("lanes", { n: +b.dataset.lanes }); settingsPanel(); });
  $("#s-autobg").onchange = e => autoBgSwitch(e.target.checked);
  $("#s-auto").onchange = e => autoSwitch(e.target.checked);
  if (lastStatus.auto) updateMore();
  $("#s-pre").onchange = e => { setup.premove = e.target.checked; localStorage.setItem("premove", e.target.checked ? "1" : "0"); };
  $("#s-check").onchange = e => setCheck(e.target.checked);
  $("#s-botpre").onchange = e => { setup.botPremove = e.target.checked; localStorage.setItem("botPremove", e.target.checked ? "1" : "0"); };
  document.querySelectorAll("[data-sh]").forEach(b => b.onclick = () => { setup.hidden = +b.dataset.sh; localStorage.setItem("hiddenRate", setup.hidden); settingsPanel(); });
  document.querySelectorAll("[data-scl]").forEach(b => b.onclick = () => { convLevel = +b.dataset.scl; localStorage.setItem("convLevel", convLevel); settingsPanel(); });
  $("#s-on").onchange = e => { setSound(e.target.checked ? "on" : "off"); settingsPanel(); };
  $("#s-vol").oninput = e => { sound.vol = +e.target.value; localStorage.setItem("soundVol", sound.vol); $("#s-pct").textContent = sound.vol + " %"; };
  $("#s-vol").onchange = () => playSound("move");
  $("#s-test").onclick = () => { playSound("move"); setTimeout(() => playSound("capture"), 350); setTimeout(() => playSound("check"), 700); };
  document.querySelectorAll("[data-ps]").forEach(b => b.onclick = () => { pieceSet = b.dataset.ps; localStorage.setItem("pieceSet", pieceSet); draw(); settingsPanel(); });
  document.querySelectorAll("[data-bt]").forEach(b => b.onclick = () => { localStorage.setItem("boardTheme", b.dataset.bt); applyBoard(); settingsPanel(); });
}

$("#sync").onclick = async () => { await api("sync", {}).catch(() => {}); poll(); };

let timer;
async function poll() {
  clearTimeout(timer);
  try {
    const s = await api("status"), old = lastStatus;
    lastStatus = s;
    const left = s.queue + (s.current ? 1 : 0);
    $("#status").textContent = s.text + (left ? `, noch ${left} ${left === 1 ? "Analyse" : "Analysen"}` : "");
    updateMore();
    $("#status").classList.toggle("long", $("#status").textContent.length > 45);
    $("#sync").disabled = s.sync === "running";
    if (old.sync !== s.sync || old.current !== s.current || old.rev !== s.rev || (s.sync === "running" && old.text !== s.text)) { await loadGames(); if (view === "weak") loadProfile(); if (view === "open") loadOpenings(); if (view === "prog") loadProgress(); if (view === "goal" && !goalOpt.edit) loadGoal(); if (view === "today") loadToday(); if (view === "rules" && !ruleQuiz) loadRules(); if (view === "brilliant") loadBrilliants(); }
    if (play && play.whyWait && play.saved && games.some(g => g.id === play.saved && g.done)) {
      const p = play;
      p.whyWait = false;
      try { const d = await api("game?id=" + encodeURIComponent(p.saved)); if (d.why) p.review = d; } catch { /* dann eben nur in der Partieanalyse */ }
      if (play === p) refresh();
    }
    // Nachanalyse einer geoeffneten Partie fertig: Erklaerungen neu laden, Stellung bleibt
    if (view === "review" && review.analysis && s.deep_done === review.id && (old.deep_done !== s.deep_done || old.deep_rev !== s.deep_rev)) {
      const id = review.id, d = await api("game?id=" + encodeURIComponent(id));
      if (view === "review" && review.id === id) {
        if (anim) animPending = d;   // laufende Animation nicht abbrechen, neue Erklärungen kommen danach
        else { review = d; reviewPanel(); go(ply); }
      }
    }
    if (view === "review" && !review.analysis) {
      if ($("#prog")) $("#prog").value = s.current === review.id ? s.progress : 0;
      if (games.some(g => g.id === review.id && g.done)) {
        const id = review.id, d = await api("game?id=" + encodeURIComponent(id));
        if (view === "review" && review.id === id) { review = d; reviewPanel(); go(ply); }
      }
    }
    const busy = left || s.sync === "running" || (view === "review" && !review.analysis) || (play && play.whyWait);
    timer = setTimeout(poll, busy ? 800 : 5000);
  } catch {
    $("#status").textContent = "Fehler im Trainer. Seite neu laden.";
    timer = setTimeout(poll, 4000);
  }
}
// chess.com automatisch abrufen: beim Öffnen, danach stündlich solange die App offen ist,
// und beim Zurückkehren zur App, wenn der letzte Abruf über eine Stunde her ist
const AUTO_SYNC_MS = 60 * 60 * 1000, RETRY_SYNC_MS = 10 * 60 * 1000;   // nach einem Fehler (chess.com weist ab) schon nach 10 Min
let lastAutoSync = Date.now();
function autoSync() {
  const wait = lastStatus.sync === "error" ? RETRY_SYNC_MS : AUTO_SYNC_MS;
  if ((document.hidden && !(window.BACKEND.autoOn() && window.BACKEND.autoBg())) || Date.now() - lastAutoSync < wait || lastStatus.sync === "running") return;
  lastAutoSync = Date.now();
  api("sync", {}).then(poll).catch(() => {});
}
setInterval(autoSync, 5 * 60 * 1000);
document.addEventListener("visibilitychange", autoSync);
(async () => {
  setView("today");
  try { levels = await api("levels"); await api("sync", {}); await loadGames(); } catch { /* poll zeigt den Fehler */ }
  poll();
})();
