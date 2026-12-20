"use strict";
// Üben → Koordinaten: Ein Feld wird markiert, du sagst (Spracherkennung), tippst oder klickst seinen Namen.
// Das Brett zeigt mal Weiß-, mal Schwarz-Sicht. Zeit je Feld wird gemessen, schwache Felder kommen öfter dran.
// Verlauf in localStorage "coordLog" (Liste kurzer Texte, Abgleich wie lessonsDone: Listen werden vereinigt).
// Eintrag: "zeit|art|e4w1234,c7b2210x,..." (Feld, Sicht w/b, Millisekunden, x = falsch). Art s/t/k = sprechen/tippen/klicken.
// Normales Skript (kein Modul), Ladereihenfolge in js/main.js (UI_FILES).

const CO_FILES = "abcdefgh", CO_MAX_LOG = 400;
const CO_SIDES = [["mix", "Zufällig wechselnd"], ["w", "Nur Weiß-Sicht"], ["b", "Nur Schwarz-Sicht"]];
const CO_MODES = [["say", "Sprechen"], ["type", "Tippen"], ["click", "Feld anklicken"]];
const CO_LENS = [["10", "10 Felder"], ["20", "20 Felder"], ["30", "30 Felder"], ["t60", "1 Minute"]];
const coSet = (k, d) => localStorage.getItem(k) || d;
let co = null;            // laufende Runde
let coStatSide = "w";     // Farbkarte: welche Sicht
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

// nach Zeit sortiert (beim Abgleich werden Listen anderer Geräte nur angehängt)
function coordLog() {
  try { const v = JSON.parse(localStorage.getItem("coordLog") || "[]"); return Array.isArray(v) ? v.filter(x => typeof x === "string").sort((a, b) => +a.split("|")[0] - +b.split("|")[0]) : []; } catch { return []; }
}
function coordSave(entry) {
  const log = coordLog();
  log.push(entry);
  localStorage.setItem("coordLog", JSON.stringify(log.slice(-CO_MAX_LOG)));
}
// Alle Versuche aus dem Verlauf: [{sq, side, ms, ok, ts}]
function coordTries(log = coordLog()) {
  const out = [];
  for (const e of log) {
    const [ts, , list] = e.split("|");
    for (const t of (list || "").split(",")) {
      const m = /^([a-h][1-8])([wb])(\d+)(x?)$/.exec(t);
      if (m) out.push({ sq: m[1], side: m[2], ms: +m[3], ok: !m[4], ts: +ts });
    }
  }
  return out;
}
// Je Feld und Sicht: Anzahl, Fehler, Durchschnittszeit (richtige Antworten), Schwäche-Wert (Zeit, Fehler zählen doppelt)
function coordStats(tries) {
  const s = {};
  for (const t of tries.slice(-3000)) {
    const k = t.sq + t.side, x = s[k] || (s[k] = { sq: t.sq, side: t.side, n: 0, bad: 0, ms: 0, okN: 0 });
    x.n++; if (t.ok) { x.ms += t.ms; x.okN++; } else x.bad++;
  }
  for (const x of Object.values(s)) {
    x.avg = x.okN ? x.ms / x.okN : 4000;
    x.score = x.avg * (1 + 2 * x.bad / x.n);
  }
  return s;
}
const coSec = ms => (ms / 1000).toFixed(1).replace(".", ",") + " s";
const coSideName = s => s === "w" ? "Weiß-Sicht" : "Schwarz-Sicht";

// ---------- Startseite: Einstellungen, Rekorde, schwache Felder, Farbkarte ----------
function coordPanel() {
  co = null;
  coordStopMic();
  const tries = coordTries(), stats = coordStats(tries), log = coordLog();
  const opt = (list, cur) => list.map(([v, t]) => `<option value="${v}"${v === cur ? " selected" : ""}>${t}</option>`).join("");
  const mode = coSet("coordMode", SR ? "say" : "type");
  // letzte Runden
  const runs = log.slice(-8).reverse().map(e => {
    const [ts, art, list] = e.split("|"), t = coordTries([e]), ok = t.filter(x => x.ok);
    const avg = ok.length ? ok.reduce((a, x) => a + x.ms, 0) / ok.length : 0;
    return `<tr><td>${new Date(+ts).toLocaleDateString("de-AT", { day: "numeric", month: "short" })}</td><td>${{ s: "Sprechen", t: "Tippen", k: "Klicken" }[art] || ""}</td>
      <td>${ok.length}/${t.length}</td><td>${ok.length ? coSec(avg) : "–"}</td></tr>`;
  }).join("");
  const weak = Object.values(stats).filter(x => x.n >= 2).sort((a, b) => b.score - a.score).slice(0, 8);
  const bySide = side => { const t = tries.filter(x => x.side === side && x.ok); return t.length ? coSec(t.reduce((a, x) => a + x.ms, 0) / t.length) : "–"; };
  const hits = tries.length ? Math.round(tries.filter(x => x.ok).length / tries.length * 100) : null;
  $("#panel").innerHTML = `<h2>Koordinaten</h2>
    <p class="dim">Ein Feld leuchtet auf, du nennst seinen Namen. Die Beschriftung am Brett ist aus. ${SR ? "Sprich einfach „e vier“, „zeh drei“, „ha acht“." : "Dein Browser kann keine Spracherkennung (geht in Chrome und Edge), du kannst tippen oder klicken."}</p>
    <div class="co-opts">
      <label>Sicht <select id="co-side">${opt(CO_SIDES, coSet("coordSide", "mix"))}</select></label>
      <label>Eingabe <select id="co-mode">${opt(CO_MODES, mode)}</select></label>
      <label>Länge <select id="co-len">${opt(CO_LENS, coSet("coordLen", "20"))}</select></label>
      <label class="co-chk"><input type="checkbox" id="co-pcs"${coSet("coordPieces", "1") === "1" ? " checked" : ""}> Figuren zeigen</label>
    </div>
    <div class="actions"><button type="button" class="primary" id="co-start">Start</button></div>
    ${tries.length ? `<h3 class="sub">Dein Stand</h3>
      <p>${tries.length} Felder geübt, ${hits} % richtig. Durchschnitt Weiß-Sicht ${bySide("w")}, Schwarz-Sicht ${bySide("b")}.</p>
      ${weak.length ? `<p class="dim">Langsamste bzw. oft falsche Felder (kommen öfter dran):</p>
        <div class="co-weak">${weak.map(x => `<span title="${x.n} Versuche">${x.sq} <small>${coSideName(x.side)}, ${coSec(x.avg)}${x.bad ? `, ${x.bad}× falsch` : ""}</small></span>`).join("")}</div>` : ""}
      <p class="dim">Farbkarte am Brett: grün = schnell, rot = langsam oder falsch.</p>
      <div class="colors"><button type="button" data-cs="w" class="${coStatSide === "w" ? "on" : ""}">Weiß-Sicht</button><button type="button" data-cs="b" class="${coStatSide === "b" ? "on" : ""}">Schwarz-Sicht</button></div>
      <h3 class="sub">Letzte Runden</h3><table class="co-runs"><tr><th>Tag</th><th>Eingabe</th><th>Richtig</th><th>Ø Zeit</th></tr>${runs}</table>` : ""}`;
  $("#co-side").onchange = e => localStorage.setItem("coordSide", e.target.value);
  $("#co-mode").onchange = e => localStorage.setItem("coordMode", e.target.value);
  $("#co-len").onchange = e => localStorage.setItem("coordLen", e.target.value);
  $("#co-pcs").onchange = e => { localStorage.setItem("coordPieces", e.target.checked ? "1" : "0"); coordHeat(stats); };
  $("#co-start").onclick = coordStart;
  document.querySelectorAll("#panel [data-cs]").forEach(b => b.onclick = () => { coStatSide = b.dataset.cs; coordPanel(); });
  coordHeat(stats);
}
// Farbkarte: Durchschnittszeit je Feld aus der gewählten Sicht
function coordHeat(stats) {
  Object.assign(board, { fen: coSet("coordPieces", "1") === "1" ? START : "8/8/8/8/8/8/8/8", flip: coStatSide === "b", noCoord: false, target: null, paint: {} });
  for (const x of Object.values(stats)) {
    if (x.side !== coStatSide) continue;
    const v = Math.max(0, Math.min(1, (x.score - 1200) / 2800));   // 1,2 s grün ... 4 s rot
    board.paint[x.sq] = `hsla(${Math.round(120 - 120 * v)}, 70%, 48%, .55)`;
  }
  coordNames();
  evalBar(null); draw();
}
function coordNames() { names(board.flip ? ["Weiß"] : ["Schwarz"], board.flip ? ["Schwarz"] : ["Weiß"]); }

// ---------- Runde ----------
function coordStart() {
  const len = coSet("coordLen", "20");
  co = { mode: coSet("coordMode", SR ? "say" : "type"), side: coSet("coordSide", "mix"), n: len.startsWith("t") ? 0 : +len,
    secs: len.startsWith("t") ? +len.slice(1) : 0, t0: Date.now(), tries: [], recent: [], stats: coordStats(coordTries()), msg: "", heard: "", wait: false };
  if (co.mode === "say" && !SR) co.mode = "type";
  if (co.secs) co.timer = setInterval(coordTick, 200);
  coordNext();
  if (co.mode === "say") coordMic();
}
// Nächstes Feld: meist zufällig, 40 % aus deinen 10 schwächsten Feldern dieser Sicht; nicht eins der letzten 4
function coordNext() {
  const side = co.side === "mix" ? (Math.random() < .5 ? "w" : "b") : co.side;
  const all = []; for (const f of CO_FILES) for (let r = 1; r <= 8; r++) all.push(f + r);
  const free = all.filter(s => !co.recent.includes(s));
  const weak = Object.values(co.stats).filter(x => x.side === side && !co.recent.includes(x.sq)).sort((a, b) => b.score - a.score).slice(0, 10).map(x => x.sq);
  const pool = weak.length >= 5 && Math.random() < .4 ? weak : free;
  co.sq = pool[Math.floor(Math.random() * pool.length)];
  co.recent = [co.sq, ...co.recent].slice(0, 4);
  co.flip = side === "b"; co.cur = side; co.shown = performance.now(); co.wait = false; co.typed = "";
  Object.assign(board, { fen: coSet("coordPieces", "1") === "1" ? START : "8/8/8/8/8/8/8/8", flip: co.flip, noCoord: true, paint: null,
    target: co.mode === "click" ? null : { sq: co.sq } });
  coordNames(); evalBar(null); draw();
  coordRun();
}
function coordTick() {
  if (!co || view !== "coord") return;
  const left = Math.max(0, co.secs - (Date.now() - co.t0) / 1000), el = $("#co-time");
  if (el) el.textContent = Math.ceil(left) + " s";
  if (left <= 0 && !co.wait) coordEnd();
}
function coordRun() {
  const done = co.tries.length, right = co.tries.filter(t => t.ok).length;
  const head = co.mode === "click" ? `Klicke auf <b class="co-big">${co.sq}</b>` : "Welches Feld ist markiert?";
  $("#panel").innerHTML = `<h2>${head}</h2>
    <p class="co-count">${co.n ? `Feld ${Math.min(done + 1, co.n)} von ${co.n}` : `<span id="co-time">${co.secs} s</span> · ${done} Felder`} · ${right} richtig · ${coSideName(co.cur)}</p>
    <div id="co-msg" role="status" class="co-msg">${co.msg}</div>
    ${co.mode === "say" ? `<p class="co-mic" id="co-mic">${co.micText || "🎤 Mikrofon startet ..."}</p><p class="dim" id="co-heard">${co.heard ? "Gehört: " + esc(co.heard) : ""}</p>` : ""}
    ${co.mode !== "click" ? `<div class="co-input"><input id="co-in" maxlength="2" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="z. B. e4" aria-label="Feldname">
      <button type="button" id="co-ok">OK</button></div>
      <div class="co-pad">${[...CO_FILES].map(f => `<button type="button" data-pad="${f}">${f}</button>`).join("")}${[1, 2, 3, 4, 5, 6, 7, 8].map(n => `<button type="button" data-pad="${n}">${n}</button>`).join("")}</div>` : ""}
    <div class="actions"><button type="button" id="co-stop" class="quiet">Beenden</button></div>`;
  $("#co-stop").onclick = () => coordEnd();
  if (co.mode !== "click") {
    const inp = $("#co-in");
    inp.oninput = () => { const v = inp.value.toLowerCase().replace(/[^a-h1-8]/g, ""); inp.value = v; if (/^[a-h][1-8]$/.test(v)) coordAnswer(v, "t"); };
    inp.onkeydown = e => { if (e.key === "Enter") coordAnswer(inp.value.toLowerCase(), "t"); };
    $("#co-ok").onclick = () => coordAnswer(inp.value.toLowerCase(), "t");
    // Tasten-Feld (Handy ohne Tastatur): erst Linie, dann Reihe
    document.querySelectorAll("#panel [data-pad]").forEach(b => b.onclick = () => {
      const k = b.dataset.pad;
      co.typed = /[a-h]/.test(k) ? k : co.typed ? co.typed + k : "";
      inp.value = co.typed;
      if (/^[a-h][1-8]$/.test(co.typed)) coordAnswer(co.typed, "t");
    });
    // am PC gleich lostippen; am Handy nicht (sonst schiebt die Bildschirmtastatur alles weg)
    if (matchMedia("(pointer: fine)").matches) inp.focus();
  }
  if (co.secs) coordTick();
}
// Antwort prüfen. how: "s" gesprochen, "t" getippt, "k" geklickt
function coordAnswer(sq, how) {
  if (!co || co.wait || !/^[a-h][1-8]$/.test(sq)) return;
  const ms = Math.round(performance.now() - co.shown), ok = sq === co.sq;
  co.tries.push({ sq: co.sq, side: co.cur, ms, ok });
  co.how = co.how || how;
  co.wait = true;
  board.target = { sq: co.sq, cls: ok ? "ok" : "bad" };
  if (!ok && co.mode === "click") board.paint = { [sq]: "rgba(214, 60, 50, .55)" };
  board.noCoord = ok;   // bei Fehler Beschriftung kurz zeigen
  draw();
  if (typeof playSound === "function") playSound(ok ? "move" : "check");
  co.msg = ok ? `<span class="co-ok">✓ ${co.sq}</span> ${coSec(ms)}` : `<span class="co-bad">✗ ${sq}</span>, richtig ist <b>${co.sq}</b>`;
  const m = $("#co-msg"); if (m) m.innerHTML = co.msg;
  const over = co.n ? co.tries.length >= co.n : co.secs && Date.now() - co.t0 >= co.secs * 1000;
  setTimeout(() => {
    if (!co || view !== "coord") return;
    if (over) coordEnd(); else coordNext();
  }, ok ? 350 : 1400);
}
// Klick aufs Brett (Art „Feld anklicken“)
$("#board").addEventListener("pointerdown", e => {
  if (typeof view === "undefined" || view !== "coord" || !co || co.mode !== "click" || co.wait) return;
  const sq = squareAt(e);
  if (sq) { e.preventDefault(); coordAnswer(sq, "k"); }
});
function coordEnd() {
  if (!co) return;
  const c = co;
  clearInterval(c.timer);
  coordStopMic();
  co = null;
  if (!c.tries.length) return coordPanel();
  const art = c.mode === "click" ? "k" : c.how === "s" ? "s" : c.mode === "say" ? "s" : "t";
  coordSave(`${Date.now()}|${art}|${c.tries.map(t => t.sq + t.side + t.ms + (t.ok ? "" : "x")).join(",")}`);
  const ok = c.tries.filter(t => t.ok), avg = ok.length ? ok.reduce((a, t) => a + t.ms, 0) / ok.length : 0;
  const slow = [...c.tries].sort((a, b) => (b.ok ? b.ms : 1e9) - (a.ok ? a.ms : 1e9)).slice(0, 5);
  const side = s => { const t = ok.filter(x => x.side === s); return t.length ? coSec(t.reduce((a, x) => a + x.ms, 0) / t.length) : null; };
  coordPanel();
  const box = document.createElement("div");
  box.className = "co-result";
  box.innerHTML = `<h3 class="sub">Runde fertig</h3><p><b>${ok.length} von ${c.tries.length}</b> richtig, Durchschnitt <b>${ok.length ? coSec(avg) : "–"}</b> je Feld.
    ${[["w", side("w")], ["b", side("b")]].filter(x => x[1]).map(([s, v]) => `${coSideName(s)} ${v}`).join(", ")}.</p>
    <p class="dim">Am längsten gebraucht: ${slow.map(t => `${t.sq} (${t.ok ? coSec(t.ms) : "falsch"}, ${t.side === "w" ? "Weiß" : "Schwarz"})`).join(", ")}</p>`;
  $("#panel").querySelector("h2").after(box);
}
// Ansicht verlassen: Runde abbrechen, Mikrofon aus
function coordLeave(v) { if (v !== "coord" && (co || coRec)) { if (co) clearInterval(co.timer); co = null; coordStopMic(); } }

// ---------- Spracherkennung (Web Speech API, Deutsch) ----------
// Android-Chrome: ein Satz je Erkennung (continuous=false), danach neu starten. PC: durchgehend.
// Zwischenergebnisse werden sofort genommen, wenn sie das richtige Feld enthalten; ein falsches Feld zählt erst im Endergebnis.
let coRec = null, coRecRun = 0;
function coordMic() {
  coordStopMic();
  const rec = new SR(), run = ++coRecRun;
  rec.lang = "de-DE"; rec.interimResults = true; rec.maxAlternatives = 5;
  rec.continuous = !/Android/i.test(navigator.userAgent);
  coRec = rec;
  let used = -1;   // Index des Ergebnisses, das schon eine Antwort war (sonst zählt sein Endergebnis fürs nächste Feld)
  const micText = t => { if (co) co.micText = t; const el = $("#co-mic"); if (el) el.textContent = t; };
  rec.onstart = () => micText("🎤 Hört zu – sag den Feldnamen");
  rec.onresult = e => {
    if (!co || coRec !== rec || co.mode !== "say") return;
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (i <= used) continue;
      const r = e.results[i], alts = [...r].map(a => a.transcript);
      co.heard = alts[0]; const h = $("#co-heard"); if (h) h.textContent = "Gehört: " + alts[0];
      if (co.wait) continue;
      const found = alts.map(t => window.lastSquare(t)).filter(Boolean);
      if (!found.length) { if (r.isFinal) { const m = $("#co-msg"); if (m) m.innerHTML = '<span class="dim">Nicht verstanden, nochmal</span>'; } continue; }
      if (found.includes(co.sq)) { used = i; coordAnswer(co.sq, "s"); }
      else if (r.isFinal) { used = i; coordAnswer(found[0], "s"); }
    }
  };
  rec.onerror = e => {
    if (coRec !== rec) return;
    if (e.error === "not-allowed" || e.error === "service-not-allowed") { micText("Mikrofon nicht erlaubt. Erlaube es in den Browser-Einstellungen oder tippe die Felder."); coRec = null; }
    else if (e.error === "network") micText("Spracherkennung braucht Internet. Tippe die Felder oder versuch es nochmal.");
    else if (e.error === "audio-capture") { micText("Kein Mikrofon gefunden. Tippe die Felder."); coRec = null; }
  };
  rec.onend = () => {
    if (coRec !== rec || run !== coRecRun || !co || co.mode !== "say" || view !== "coord") return;
    setTimeout(() => { if (coRec === rec && co) coordMic(); }, 150);   // weiter zuhören
  };
  try { rec.start(); } catch (err) { micText("Mikrofon startet nicht: " + err.message); }
}
function coordStopMic() {
  const rec = coRec;
  coRec = null; coRecRun++;
  if (rec) try { rec.abort(); } catch { /* schon aus */ }
}
