"use strict";
// Üben → Koordinaten (aus dem Artefakt „Koordinaten-Trainer“): 30-Sekunden-Runden mit zwei Arten.
//   sag  = „Feld nennen“: ein Feld leuchtet, du sagst seine Koordinate (Spracherkennung des Browsers, in Opera die eigene aus koord-sprache.js, sonst eintippen)
//   tipp = „Feld finden“: eine Koordinate erscheint, du tippst das Feld auf dem Brett an
// Die Uhr steht, solange eine Antwort gezeigt wird. Schwere Felder (langsam oder falsch) kommen öfter dran.
// Speicher: localStorage "koordTrainer" = alles auf diesem Gerät (nach jeder Antwort),
//           "koordStand" = Lernstand und Rekorde für den Abgleich (nach jeder Runde, vereinigt in js/sync.js mergeKoord).
// Normales Skript (kein Modul): alle Dateien unter js/ui/ und app.js teilen sich die globalen Namen.
const KO_KEY = "koordTrainer", KO_FILES = "abcdefgh", KO_MS = 30000, KO_EMPTY = "8/8/8/8/8/8/8/8";
const KO_SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const KO_ALL = [...KO_FILES].flatMap(f => [1, 2, 3, 4, 5, 6, 7, 8].map(r => f + r));
// sq: { "we4": { n Antworten, e Fehleranteil, t Zeit in ms, u geändert } } mit w/b = Sicht; best: { sag_w: Punkte }; rs = zuletzt zurückgesetzt
let koSt = { mode: "sag", o: "w", lbl: false, foc: true, heat: false, best: {}, sq: {}, rs: 0, log: [], rid: 0, last: null };
try { Object.assign(koSt, JSON.parse(localStorage.getItem(KO_KEY) || "{}")); } catch { /* Standardwerte */ }
// Runde: { phase: "wait" (Mikrofon startet) | "run", target, prev, lock, end, paused, shown, partial, r, f, guess, guessAt, timer }
let ko = null, koRes = { r: 0, f: 0 }, koMic = null;
// Eigene Erkennung statt der eingebauten: Opera hat zwar webkitSpeechRecognition, aber keinen Dienst dahinter
const KO_CAN_OFF = !!(window.WebAssembly && window.AudioContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
let koOff = KO_CAN_OFF && (!KO_SR || /\bOP(R|T|X)\//.test(navigator.userAgent));
const koCanMic = () => koOff || !!KO_SR;
let koNoMic = !koCanMic();
const KO_NO_SR = "Dieser Browser kann kein Mikrofon nutzen. Tipp die Koordinate ein.";
let koNote = "";

const koSave = () => localStorage.setItem(KO_KEY, JSON.stringify(koSt));
// Lernstand und Rekorde für die anderen Geräte
function koShare() { localStorage.setItem("koordStand", JSON.stringify({ sq: koSt.sq, best: koSt.best, rs: koSt.rs })); }
function koLoad() {
  Object.assign(koSt, window.mergeKoord(JSON.stringify({ sq: koSt.sq, best: koSt.best, rs: koSt.rs }), localStorage.getItem("koordStand")));
}
const koSide = () => board.flip ? "b" : "w";
const koBestKey = () => koSt.mode + "_" + koSt.o;
const koSec = ms => ms ? num(ms / 1000) + " s" : "–";

// ---------- Lernstand ----------
// Wie schwer ist ein Feld aus dieser Sicht: 0,3 (sitzt) bis 6 (langsam oder oft falsch), null = keine Daten
function koDiff(key) {
  const s = koSt.sq[key];
  return s && s.n ? Math.min(6, Math.max(.3, .4 + s.e * 5 + Math.max(0, (s.t - 1000) / 1000) * 1.5)) : null;
}
// Erst jedes Feld 3-mal, danach nach Schwierigkeit gewichtet; nie zweimal dasselbe hintereinander
function koPick(not) {
  const all = KO_ALL.filter(s => s !== not), any = l => l[Math.floor(Math.random() * l.length)], side = koSide();
  if (!koSt.foc) return any(all);
  const need = all.filter(s => ((koSt.sq[side + s] || {}).n || 0) < 3);
  if (need.length) return any(need);
  const w = all.map(s => koDiff(side + s));
  let x = Math.random() * w.reduce((a, b) => a + b, 0);
  return all.find((s, i) => (x -= w[i]) <= 0) || all.at(-1);
}
function koInfo() {
  const keys = Object.keys(koSt.sq), n = keys.reduce((a, k) => a + koSt.sq[k].n, 0);
  const full = p => keys.filter(k => k[0] === p && koSt.sq[k].n >= 3).length;
  const hard = p => keys.filter(k => k[0] === p && koSt.sq[k].n).sort((a, b) => koDiff(b) - koDiff(a)).slice(0, 5)
    .map(k => `${k.slice(1)} (${koSec(koSt.sq[k].t)}${koSt.sq[k].e > .25 ? ", oft falsch" : ""})`).join(", ") || "noch keine Daten";
  $("#ko-info").innerHTML = `<p>Schwierigste Felder<br>Weiß unten: ${hard("w")}<br>Schwarz unten: ${hard("b")}</p>
    <p class="dim">${n ? `Gelernt aus ${n} Antworten.` : "Noch keine Daten."} Felder mit genug Daten (3+): Weiß unten ${full("w")}/64, Schwarz unten ${full("b")}/64. Schwere Felder kommen erst bei 64/64 öfter.</p>`;
}
// Daten aus dem Artefakt „Koordinaten-Trainer“ (JSON aus dessen Kopier-Knopf) mit dem Stand hier vereinigen: je Feld gewinnt
// der Stand mit mehr Antworten, je Rekord der höhere. Mehrmals einfügen schadet nicht. Gibt die Meldung zurück, null = keine gültigen Daten.
function koImport(text) {
  let d;
  try { d = JSON.parse(text); } catch { return null; }
  if (!d || typeof d.sq !== "object" || !d.sq) return null;
  const sq = {}, best = {}, now = Date.now(), fin = Number.isFinite;
  for (const [k, s] of Object.entries(d.sq)) if (/^[wb][a-h][1-8]$/.test(k) && s && fin(s.n) && s.n > 0 && fin(s.e) && fin(s.t)) sq[k] = { n: s.n, e: s.e, t: Math.round(s.t), u: now };
  // Rekorde "sag"/"tipp" ohne Ansicht stammen aus der ersten Fassung des Artefakts, dort war Weiß unten die Vorgabe
  for (const [k, v] of Object.entries(d.best || {})) {
    const key = /^(sag|tipp)$/.test(k) ? k + "_w" : k;
    if (/^(sag|tipp)_[wbx]$/.test(key) && fin(v)) best[key] = Math.max(best[key] || 0, v);
  }
  Object.assign(koSt, window.mergeKoord(JSON.stringify({ sq: koSt.sq, best: koSt.best, rs: koSt.rs }), JSON.stringify({ sq, best })));
  if (!koSt.log.some(x => x.rid === -1)) {   // Protokoll hinten anhängen; rid -1 = gehört zu keiner Runde hier
    const isSq = x => /^[a-h][1-8]$/.test(x);
    koSt.log = [...koSt.log, ...(Array.isArray(d.log) ? d.log : []).filter(x => x && isSq(x.z)).map(x => ({ t: String(x.t), n: isSq(x.n) ? x.n : "", z: x.z,
      ok: typeof x.ok === "boolean" ? x.ok : null, k: String(x.k || ""), rid: -1, v: x.v === "E" ? "E" : "Z", ms: fin(x.ms) ? x.ms : 0 }))].slice(0, 30);
  }
  koSave(); koShare();
  return `Übernommen: ${Object.values(sq).reduce((a, s) => a + s.n, 0)} Antworten zu ${Object.keys(sq).length} Feldern, ${Object.values(best).filter(Boolean).length} Rekorde.`;
}

// ---------- Anzeige ----------
function koordPanel() {
  koLoad();
  const seg = (id, list, cur) => `<div class="colors ko-seg" id="${id}">${list.map(([v, t]) => `<button type="button" data-v="${v}" class="${v === cur ? "on" : ""}" aria-pressed="${v === cur}">${t}</button>`).join("")}</div>`;
  const check = (k, t) => `<label class="check"><input type="checkbox" data-ko="${k}"${koSt[k] ? " checked" : ""}><span>${t}</span></label>`;
  $("#panel").innerHTML = `<h2>Koordinaten</h2>
    ${seg("ko-modes", [["sag", "Feld nennen"], ["tipp", "Feld finden"]], koSt.mode)}
    <p class="dim ko-hint">${koSt.mode === "sag" ? `Ein Feld leuchtet auf, du ${koNoMic ? "tippst seine Koordinate ein" : "sagst es laut, zum Beispiel „e vier“"}.` : "Eine Koordinate erscheint, du tippst das Feld auf dem Brett an."}</p>
    ${koSt.mode === "sag" && koOff && !koNoMic && !koModellDa() ? `<p class="dim" id="ko-modell">Dein Browser hat keine eigene Spracherkennung. Beim ersten Start lädt die App deshalb einmalig ein Sprachmodell (${KO_MODELL_MB} MB, am besten im WLAN). Danach geht es auch offline, und deine Stimme bleibt auf dem Gerät.</p>` : ""}
    ${koSt.mode === "sag" && koOff && !koNoMic ? `<p class="dim">Wird ein Buchstabe falsch verstanden, sag „Berta vier“ statt „b vier“ (Anton, Berta, Cäsar, Dora, Emil, Friedrich, Gustav, Heinrich).</p>` : ""}
    <div class="actions"><button type="button" class="primary" id="ko-go">Runde starten (30 s)</button>
      <button type="button" id="ko-mic" hidden></button><button type="button" id="ko-cancel" hidden>Abbrechen</button></div>
    <form class="ko-type" id="ko-type" hidden><input id="ko-in" placeholder="z. B. e4" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Koordinate eintippen"><button type="submit">OK</button></form>
    <p id="ko-msg" role="status"></p>
    <div class="tiles ko-tiles"><div class="tile"><b id="ko-time">30 s</b><span>Zeit</span></div><div class="tile"><b id="ko-r"></b><span>richtig</span></div>
      <div class="tile"><b id="ko-f"></b><span>falsch</span></div><div class="tile"><b id="ko-best"></b><span>Rekord</span></div></div>
    <h3 class="sub">Brettansicht</h3>
    ${seg("ko-orient", [["w", "Weiß"], ["b", "Schwarz"], ["x", "Wechselnd"]], koSt.o)}
    ${check("lbl", "Koordinaten am Rand")}${check("foc", "Schwere Felder öfter")}${check("heat", "Schwere Felder zeigen")}
    <details><summary>Lernstand</summary><div id="ko-info"></div><button type="button" id="ko-reset">Lernstand zurücksetzen</button>
      <form class="ko-type ko-imp" id="ko-imp"><input id="ko-data" placeholder="Daten aus dem Artefakt einfügen" autocomplete="off" spellcheck="false" aria-label="Daten aus dem Artefakt einfügen"><button type="submit">Übernehmen</button></form>
      <p id="ko-impmsg" class="dim" role="status"></p></details>
    <details${koCanMic() ? "" : " hidden"}><summary>Erkennungs-Protokoll</summary><ol id="ko-log"></ol></details>`;
  const choose = (id, k) => $(id).onclick = e => { const b = e.target.closest("button"); if (!b || ko) return; koSt[k] = b.dataset.v; koRes = { r: 0, f: 0 }; koSave(); koordPanel(); };
  choose("#ko-modes", "mode"); choose("#ko-orient", "o");
  document.querySelectorAll("#panel [data-ko]").forEach(c => c.onchange = () => { koSt[c.dataset.ko] = c.checked; koSave(); koDraw(); });
  $("#ko-go").onclick = koStart;
  $("#ko-cancel").onclick = () => { koHalt(); koShare(); koRes = { r: 0, f: 0 }; koNote = "Runde abgebrochen (zählt nicht)."; koUi(); };
  $("#ko-mic").onclick = () => { if (koMic) koMicStop(); else koMicStart(); koUi(); };
  $("#ko-type").onsubmit = e => { e.preventDefault(); const n = koFields($("#ko-in").value).at(-1); $("#ko-in").value = ""; if (n) koAnswer(n.sq.replace("?", "d")); };
  $("#ko-log").onclick = e => { const b = e.target.closest("[data-i]"); if (b) koToggle(+b.dataset.i); };
  $("#ko-imp").onsubmit = e => {
    e.preventDefault();
    if (ko) { $("#ko-impmsg").textContent = "Bitte erst die Runde beenden."; return; }
    const m = koImport($("#ko-data").value);
    if (m) { $("#ko-data").value = ""; koInfo(); koLogList(); koUi(); koDraw(); }
    $("#ko-impmsg").textContent = m || "Das sind keine Trainer-Daten. Drück im Artefakt „Daten für die App kopieren“ und füg alles hier ein.";
  };
  let sure = 0;
  $("#ko-reset").onclick = e => {
    const b = e.target;
    if (ko) return;
    clearTimeout(sure);
    if (!sure) { b.textContent = "Wirklich löschen?"; sure = setTimeout(() => { sure = 0; b.textContent = "Lernstand zurücksetzen"; }, 3000); return; }
    sure = 0; koSt.sq = {}; koSt.rs = Date.now(); koSave(); koShare(); b.textContent = "Lernstand zurücksetzen"; koInfo(); koDraw();
  };
  board.flip = koSt.o === "b";
  koInfo(); koLogList(); koUi(); koDraw();
}
// Knöpfe, Zähler und Meldung an den Zustand anpassen
function koUi() {
  if (view !== "koord") return;
  const say = koSt.mode === "sag";
  $("main").classList.toggle("korun", !!ko);   // Handy: während der Runde nur Uhr und Zähler unter dem Brett
  $("#ko-go").disabled = !!ko;
  $("#ko-go").textContent = !ko ? (koSt.last && koRes.r + koRes.f ? "Neue Runde (30 s)" : "Runde starten (30 s)") : ko.phase === "wait" ? (koOff ? "Startet …" : "Mikrofon startet …") : "Läuft …";
  $("#ko-cancel").hidden = !ko;
  $("#ko-mic").hidden = !ko || ko.phase !== "run" || !say || koNoMic;
  $("#ko-mic").textContent = koMic ? "Mikrofon aus" : "Mikrofon an";
  $("#ko-type").hidden = !ko || ko.phase !== "run" || !say || !!koMic;
  document.querySelectorAll(".ko-seg button, #ko-reset").forEach(b => { b.disabled = !!ko; });
  $("#ko-msg").textContent = koNote;
  $("#ko-r").textContent = koRes.r; $("#ko-f").textContent = koRes.f; $("#ko-best").textContent = koSt.best[koBestKey()] || 0;
  if (!ko) $("#ko-time").textContent = "30 s";
}
// Brett: leer, mit leuchtendem Feld, Antwort oder Farbkarte. paint = { Feld: { cls, bg, text, title } }
function koDraw(paint = {}, big = null) {
  if (!ko && koSt.heat) for (const s of KO_ALL) {
    const d = koDiff(koSide() + s), x = koSt.sq[koSide() + s];
    if (d == null) { paint[s] = { bg: "#a39d96", title: "noch keine Daten" }; continue; }
    const a = Math.min(1, Math.max(0, (d - .3) / 4)), mix = (p, q) => Math.round(p + (q - p) * a);
    paint[s] = { cls: "heat", bg: `rgb(${mix(247, 179)}, ${mix(240, 38)}, ${mix(232, 30)})`, title: `${s}: ${koSec(x.t)}, ${x.n} ${x.n === 1 ? "Antwort" : "Antworten"}` };
  }
  Object.assign(board, { fen: KO_EMPTY, noCoord: !koSt.lbl, paint, big });
  names([board.flip ? "Weiß" : "Schwarz"], [board.flip ? "Schwarz" : "Weiß"]);
  $("main").classList.toggle("koblack", board.flip);
  evalBar(null); draw();
}

// ---------- Runde ----------
function koStart() {
  if (ko) return;
  koNoMic = !koCanMic();   // nach einem Mikrofon-Fehler in jeder Runde neu versuchen
  koNote = koSt.mode === "sag" && koNoMic ? KO_NO_SR : "";
  koRes = { r: 0, f: 0 };
  ko = { phase: "wait", target: null };
  if (koSt.mode === "sag" && !koNoMic) koMicStart(); else koBegin();   // sonst liefe die Uhr schon während der Mikrofon-Frage des Browsers
  koUi();
}
function koBegin() {
  if (!ko || ko.phase !== "wait") return;
  koSt.rid++;
  ko = { phase: "run", target: null, end: Date.now() + KO_MS, paused: 0, partial: 0, pb: koSt.best[koBestKey()] || 0 };
  ko.timer = setInterval(koTick, 100);
  koDraw(); koNext(); koUi();
  if (!$("#ko-type").hidden) $("#ko-in").focus({ preventScroll: true });
  $("#boardrow").scrollIntoView({ block: "nearest" });   // Handy: Startknopf liegt unter dem Brett
}
function koNext() {
  if (koSt.o === "x") board.flip = Math.random() < .5;
  ko.prev = ko.target; ko.target = koPick(ko.target);
  if (ko.paused) { ko.end += Date.now() - ko.paused; ko.paused = 0; }
  Object.assign(ko, { lock: false, partial: 0, guess: null, shown: Date.now() });
  if (koSt.mode === "sag") koDraw({ [ko.target]: { cls: "target" } });
  else { koNote = "Tipp an: " + ko.target; $("#ko-msg").textContent = koNote; koDraw({}, ko.target); }
}
function koTick() {
  const left = Math.max(0, ko.end - (ko.paused || Date.now()));
  $("#ko-time").textContent = Math.ceil(left / 1000) + " s";
  if (left || ko.paused) return;
  if (koSt.mode === "sag" && ko.partial && Date.now() - ko.partial < 3000) return;   // Erkennung arbeitet noch an der letzten Antwort
  koStop();
}
// tap: aufs Brett getippt; heard: gehörter Text (nur Sprache), final = Endergebnis der Erkennung
function koAnswer(sq, { tap = false, heard = null, final = false } = {}) {
  if (!ko || ko.phase !== "run" || ko.lock) return;
  const now = Date.now(), ok = sq === ko.target, key = koSide() + ko.target, round = ko;
  ko.lock = true;
  // die Zeit, die die Erkennung nach dem Sprechen noch gerechnet hat, zählt nicht
  ko.paused = now - (heard != null && ko.partial ? Math.min(3000, now - ko.partial) : 0);
  const s = koSt.sq[key] || (koSt.sq[key] = { n: 0, e: 0, t: 0 }), dt = Math.max(0, ko.paused - ko.shown);
  s.n++; s.u = now;
  s.e = s.n === 1 ? +!ok : s.e * .7 + (ok ? 0 : .3);
  if (ok) s.t = Math.round(s.t ? s.t * .7 + dt * .3 : dt);
  koRes[ok ? "r" : "f"]++;
  if (heard != null) koLogAdd(heard, sq, ok, key, final);
  koSave(); koInfo(); koUi();
  koDraw({ [ko.target]: ok ? { cls: "ok" } : { cls: "bad", text: ko.target }, ...(tap && !ok ? { [sq]: { cls: "bad" } } : {}) });
  setTimeout(() => { if (ko === round) koNext(); }, ok ? 350 : 1100);
}
function koHalt() {
  if (ko) clearInterval(ko.timer);
  ko = null;
  koMicStop();
  if (view === "koord") koDraw();
}
function koStop() {
  const pb = ko.pb, { r, f } = koRes, pts = r - f, k = koBestKey();
  koHalt();
  koSt.last = { rid: koSt.rid, mode: k, prevBest: pb, r, f };
  const rec = pts > pb;
  if (rec) koSt.best[k] = pts;
  koSave(); koShare();
  koNote = `Runde vorbei: ${pts} ${Math.abs(pts) === 1 ? "Punkt" : "Punkte"} (${r} richtig, ${f} falsch).${rec ? " Neuer Rekord!" : ""}`;
  koUi(); koInfo();
}
// Ansicht verlassen: Runde abbrechen, Mikrofon aus
function koordLeave() { const was = ko; koHalt(); koModellWeg(); if (was) koShare(); koRes = { r: 0, f: 0 }; koNote = ""; }
$("#board").addEventListener("pointerdown", e => {
  if (view !== "koord" || koSt.mode !== "tipp" || !ko || e.button) return;
  const sq = squareAt(e);
  if (sq) { e.preventDefault(); koAnswer(sq, { tap: true }); }
});

// ---------- Protokoll ----------
function koLogAdd(t, n, ok, k, final) {
  koSt.log = [{ t: t.trim(), n, z: ko.target, ok, k, rid: koSt.rid, v: final ? "E" : "Z", ms: Date.now() - ko.shown }, ...koSt.log].slice(0, 30);
  koLogList();
}
function koLogList() {
  $("#ko-log").innerHTML = koSt.log.map((x, i) => `<li>„${esc(x.t)}“ → ${x.n || "nicht erkannt"} (gesucht: ${x.z})${x.ms ? ` · nach ${koSec(x.ms)}${x.v === "E" ? " (Endergebnis)" : " (sofort)"}` : ""} – ${x.ok == null ? "nicht gewertet"
    : `${x.ok ? "richtig" : "falsch"} gewertet <button type="button" data-i="${i}">${x.ok ? "Doch falsch" : "Doch richtig"}</button>`}</li>`).join("") || "<li>Noch keine Antworten.</li>";
}
// Falsch verstandene Antwort von Hand umwerten: Lernstand, Zähler und Rekord der Runde ziehen mit
function koToggle(i) {
  const x = koSt.log[i], s = koSt.sq[x.k], d = x.ok ? -1 : 1, L = koSt.last;
  x.ok = !x.ok;
  if (s) { s.e = Math.min(1, Math.max(0, s.e - d * .3)); s.u = Date.now(); }
  if (ko && x.rid === koSt.rid) { koRes.r += d; koRes.f -= d; }
  else if (L && x.rid === L.rid) {
    L.r += d; L.f -= d;
    koSt.best[L.mode] = Math.max(L.prevBest, L.r - L.f);
    if (!ko && L.mode === koBestKey()) { koRes = { r: L.r, f: L.f }; koNote = ""; }
  }
  koSave(); if (!ko) koShare();
  koLogList(); koInfo(); koUi();
  if (!ko) koDraw();
}

// ---------- Sprache: deutsche Wörter in Koordinaten umwandeln ----------
const KO_NUM = { eins: 1, ein: 1, eine: 1, zwei: 2, zwo: 2, drei: 3, vier: 4, "für": 4, fier: 4, "fünf": 5, fuenf: 5, "fünfe": 5, sechs: 6, sex: 6, sieben: 7, acht: 8 };
// "die" kann c, d oder e sein ("?"): gilt als richtig, wenn das gesuchte Feld dazu passt
const KO_LET = { "die": "?" };
for (const [f, words] of Object.entries({ a: "anton ah a", b: "berta bertha beh bee be pe b p", c: "cäsar caesar zäsar zeh tse cee see ce ze c", d: "dora dee deh de tee te d t",
  e: "emil eh ee e i ih", f: "friedrich eff ef f", g: "gustav geh gee ge g", h: "heinrich hah ha h" })) for (const w of words.split(" ")) KO_LET[w] = f;
const koAlt = o => Object.keys(o).sort((a, b) => b.length - a.length).join("|");
const KO_RX = new RegExp(`(?<![a-zäöüß])(${koAlt(KO_LET)})[\\s.,:\\-]*(?:die[\\s.,:\\-]+)?(${koAlt(KO_NUM)}|[1-8])(?![a-zäöüß0-9])`, "g");
const KO_TAIL = new RegExp(`^[\\s.,;:\\-]+(${koAlt(KO_NUM)}|[1-8])[\\s.,!?]*$`);
// Alle Felder im Text: [{ sq, end }]. Eine zweite Zahl am Schluss verbessert die erste ("e drei, vier" = e4).
function koFields(text) {
  const t = String(text).toLowerCase().normalize("NFC"), out = [...t.matchAll(KO_RX)].map(m => ({ sq: KO_LET[m[1]] + (KO_NUM[m[2]] || m[2]), end: m.index + m[0].length }));
  const last = out.at(-1), tail = last && t.slice(last.end).match(KO_TAIL);
  if (tail) { last.sq = last.sq[0] + (KO_NUM[tail[1]] || tail[1]); last.end = t.length; }
  return out;
}
function koHeard(text, final) {
  if (!ko || ko.phase !== "run" || ko.lock || koSt.mode !== "sag") return;
  const now = Date.now();
  if (!final) ko.partial = now;
  let n = (koFields(text).at(-1) || {}).sq;
  if (!n) { if (final) { koLogAdd(text, "", null, null, true); koSave(); } return; }
  if (n[0] === "?") n = "cde".includes(ko.target[0]) && n[1] === ko.target[1] ? ko.target : "d" + n[1];
  // Die eigene Erkennung hört ein gesprochenes B oft als G: gilt als B, wenn das gesucht ist
  if (koOff && n[0] === "g" && ko.target === "b" + n[1] && !/gustav/i.test(text)) n = ko.target;
  if (n === ko.prev && now - ko.shown < 3000) return;   // Nachzügler der vorigen Antwort
  if (n === ko.target || final) return koAnswer(n, { heard: text, final });
  // falsches Zwischenergebnis zählt erst, wenn es 0,7 s stehen bleibt
  if (n !== ko.guess) { ko.guess = n; ko.guessAt = now; } else if (now - ko.guessAt > 700) koAnswer(n, { heard: text });
}
// Android-Chrome: ein Satz je Erkennung (continuous = false), danach neu starten. Sonst durchgehend.
function koMicStart() {
  koMicStop();
  const off = koOff, rec = koMic = off ? new KoOffline() : new KO_SR(), used = {};   // used: Satz -> Anzahl der Felder, die schon gewertet sind
  rec.lang = "de-DE"; rec.interimResults = true; rec.continuous = !/Android/i.test(navigator.userAgent);
  const fail = msg => { koMic = null; koNoMic = true; koNote = msg + " Tipp die Koordinate ein."; koBegin(); koUi(); };
  // Eingebaute Erkennung ohne Dienst dahinter: auf die eigene umsteigen und die Runde neu beginnen
  const change = () => {
    koMicStop(); koOff = true; clearInterval(ko && ko.timer);
    if (!ko) return;
    ko = { phase: "wait", target: null }; koRes = { r: 0, f: 0 };
    koordPanel(); koMicStart(); koUi();
  };
  rec.onload = t => { if (koMic === rec) { koNote = t; koUi(); } };
  const feed = (i, text, final) => {
    const skip = used[i] || 0, all = koFields(text), rest = skip && all[skip - 1] ? text.slice(all[skip - 1].end) : skip ? "" : text;
    if (rest.trim() && !ko.lock) koHeard(rest, final);
    if (ko && ko.lock) used[i] = Math.max(skip, all.length);   // auch was während der Lösung gesagt wird, zählt nicht fürs nächste Feld
  };
  rec.onstart = () => { if (koMic !== rec) return; if (off) { koNote = ""; const h = $("#ko-modell"); if (h) h.remove(); } koBegin(); koUi(); };
  rec.onresult = e => {
    if (koMic !== rec || !ko) return;
    let open = "", first = -1;
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i], t = r[0].transcript;
      if (r.isFinal) feed(i, t, true); else { if (first < 0) first = i; open += t; }
    }
    if (first >= 0) feed(first, open, false);
  };
  rec.onerror = e => {
    if (koMic !== rec) return;
    if (!off && KO_CAN_OFF && /^(service-not-allowed|network|language-not-supported)$/.test(e.error)) change();
    else if (e.error === "modell") fail(`Das Sprachmodell lädt nicht (${e.message}).`);
    else if (e.error === "not-allowed" || e.error === "service-not-allowed") fail("Mikrofon nicht erlaubt.");
    else if (e.error === "audio-capture") fail("Kein Mikrofon gefunden.");
    else if (e.error === "network") fail("Die Spracherkennung ist nicht erreichbar.");
    else if (e.error === "language-not-supported") fail("Die Spracherkennung kann hier kein Deutsch.");
  };
  rec.onend = () => { if (koMic === rec) setTimeout(() => { if (koMic === rec && ko) koMicStart(); }, 150); };   // weiter zuhören
  try { rec.start(); } catch (err) { fail("Mikrofon startet nicht (" + err.message + ")."); }
}
function koMicStop() {
  const rec = koMic;
  koMic = null;
  if (rec) try { rec.abort(); } catch { /* schon aus */ }
}
