"use strict";
// Zustand, Reiter-Umschaltung, Partienliste, Partieanalyse, bester Zug.
// Normales Skript (kein Modul): alle Dateien unter js/ui/ und app.js teilen sich die globalen Namen.
// Ladereihenfolge steht in js/main.js (UI_FILES).
// ---------- Zustand ----------
let view = "games", games = [], levels = [], review = null, ply = 0, showBest = false;
let filter = { tc: "", res: "", src: "" }, shown = 60;
let play = null, setup = { level: 800, color: "w", time: "", trainer: true };
// Versteckte Fehler: etwa jede n-te Partie baut der Bot einmal einen Fehler mit Taktik-Haken ein (0 = aus)
const HIDDEN = [[0, "Aus"], [8, "Selten"], [6, "Ab und zu"], [4, "Öfter"]];
setup.hidden = +(localStorage.getItem("hiddenRate") ?? 6);
setup.premove = localStorage.getItem("premove") !== "0";
setup.botPremove = localStorage.getItem("botPremove") !== "0";
let puzzle = null, trainTheme = "", profile = null, collapseData = null, weakSub = "", whyStats = null, konto = null, kontoTheme = "";
const TIMES = [["", "Ohne"], ["60+0", "1 Min"], ["180+0", "3 Min"], ["180+2", "3 + 2"], ["300+0", "5 Min"], ["600+0", "10 Min"], ["900+10", "15 + 10"], ["1800+0", "30 Min"]];
const THEME = { king: "Angriff auf deinen König", diag: "Weite Diagonale", fork: "Gabel", hang: "Angegriffene Figur",
  threat: "Drohung des Bots", pin: "Fesselung oder Spieß", free: "Freies Material (deine Chance)", myfork: "Eigene Gabel (deine Chance)",
  mypin: "Eigene Fesselung oder Spieß (deine Chance)", mymate: "Eigenes Matt (deine Chance)" };
const OFFLINE = "Der Trainer reagiert nicht. Lade die Seite neu.";
const onMove = u => view === "learn" ? lessonMove(u) : view === "train" ? (trainMode === "conv" ? convMove(u) : solve(u)) : board.pre ? setPremove(u) : playMove(u);
const num = (v, d = 1) => v.toFixed(d).replace(".", ",");
let lastStatus = {};

function names(top, bottom) {
  const h = p => p ? `<b>${esc(p[0])}</b>${p[1] ? `<span>${p[1]}</span>` : ""}${p[2] ? `<span class="clock" data-clock="${p[2]}"></span>` : ""}` : "";
  $("#p-top").innerHTML = h(top);
  $("#p-bottom").innerHTML = h(bottom);
  showMaterial();
}
function evalBar(p) {
  const bar = $("#evalbar");
  bar.classList.toggle("off", !p);
  if (!p) return;
  bar.classList.toggle("flip", board.flip);
  const w = winPct(p.cp), up = p.cp >= 0, n = $("#evalnum");
  bar.style.setProperty("--w", w + "%");
  n.textContent = p.mate != null ? "M" + Math.abs(p.mate) : Math.abs(p.cp) >= 9999 ? "#" : (Math.abs(p.cp) / 100).toFixed(1).replace(".", ",");
  n.classList.toggle("top", up === board.flip);
  n.classList.toggle("onDark", !up);
}
const winPct = cp => 100 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, cp))));
const outcomeOf = g => g.result === "1/2-1/2" ? "draw" : (g.result === "1-0") === !!g.me_white ? "win" : "loss";

// Reiter: 6 Knöpfe oben, darunter Unterknöpfe für Partien, Üben und Mein Stand
// Brillante Züge stehen bei Partien und bei Mein Stand: TAB_OF.brilliant ist der Reiter, von dem man zuletzt kam
const TAB_OF = { review: "games", brilliant: "games", import: "games", learn: "train", koord: "train", rules: "train", goal: "stand", weak: "stand", open: "stand", prog: "stand" };
const SUBNAV = {
  games: [["games", "Alle Partien"], ["brilliant", "Brillante Züge"]],
  train: [["tasks", "Aufgaben"], ["conv", "Konvertieren"], ["learn", "Lektionen"], ["rules", "Merksätze"], ["koord", "Koordinaten"]],
  stand: [["goal", "Ziel"], ["weak", "Schwächen"], ["open", "Eröffnungen"], ["prog", "Fortschritt"], ["brilliant", "Brillante Züge"]],
};
let lastPractice = localStorage.getItem("lastPractice") || "train", lastStand = localStorage.getItem("lastStand") || "goal";
function openTrain() {
  trainTheme = "";
  if (trainMode !== "conv") return openPuzzle();
  if (cv && !cv.over) { setView("train"); convPanel(); } else openConv();
}
function subnav() {
  const tab = TAB_OF[view] || view, el = $("#subnav"), items = view === "review" || view === "import" ? null : SUBNAV[tab];
  el.hidden = !items;
  if (!items) { el.innerHTML = ""; return; }
  const cur = tab === "train" ? (["learn", "koord", "rules"].includes(view) ? view : trainMode) : view;
  el.innerHTML = items.map(([k, t]) => `<button type="button" data-sub="${k}" class="${k === cur ? "on" : ""}">${t}</button>`).join("");
  el.querySelectorAll("[data-sub]").forEach(b => b.onclick = () => {
    const k = b.dataset.sub;
    if (k === "learn") return setView("learn");
    if (k === "koord" && view === "koord") return;   // laufende Runde nicht abbrechen
    if (k === "tasks" || k === "conv") {
      if (view === "train" && k === trainMode) return;
      trainTheme = "";
      if (k === "conv") { trainMode = "conv"; return openTrain(); }
      return openPuzzle();
    }
    if (k === "weak") weakSub = "";
    if (k === "brilliant") TAB_OF.brilliant = tab;
    setView(k);
  });
}
// Brett in Grundstellung, ohne Namen und Bewertung (für Ansichten ohne Partie)
function blankBoard() { board.fen = START; board.flip = false; names(); evalBar(null); draw(); }
function setView(v) {
  if (typeof stopAnim === "function") { animPending = null; stopAnim(false); }
  if (view === "koord") koordLeave();
  view = v; idea = null; look = null; ruleQuiz = null;
  if (v !== "train") motif = null;
  const tab = TAB_OF[v] || v;
  for (const t of ["today", "games", "play", "train", "stand", "set"]) $("#tab-" + t).classList.toggle("on", t === tab);
  if (v === "learn" || v === "train" || v === "koord" || v === "rules") localStorage.setItem("lastPractice", lastPractice = v);
  if (tab === "stand") localStorage.setItem("lastStand", lastStand = v);
  subnav();
  Object.assign(board, { arrow: null, bad: null, mark: null, last: null, check: null, legal: [], dots: null, side: null, sel: null, noCoord: false, paint: null, big: null });
  if (v === "games") { blankBoard(); listPanel(); }
  if (v === "import") { blankBoard(); importPanel(); }
  if (v !== "brilliant" && v !== "review") briPos = null;
  if (v === "brilliant") { blankBoard(); if (briData) briPanel(); loadBrilliants(); }
  if (v === "play") showPlay();
  if (v === "rules") { blankBoard(); if (rulesData) rulesPanel(); else $("#panel").innerHTML = "<h2>Deine Merksätze</h2><p>Wird geladen ...</p>"; loadRules(); }
  if (v === "weak") { blankBoard(); loadProfile(); }
  if (v === "open") { blankBoard(); openFam = null; loadOpenings(); }
  if (v === "train") { names(); evalBar(null); draw(); }
  $("main").classList.toggle("wide", v === "prog" || v === "goal" || v === "today" || v === "open");
  $("main").classList.toggle("noboard", v === "games" || v === "brilliant" || v === "import" || v === "weak" || v === "open" || v === "set" || v === "goal" || v === "today" || v === "rules");
  if (v === "prog") loadProgress();
  if (v === "today") { blankBoard(); loadToday(); }
  if (v === "goal") { blankBoard(); loadGoal(); }
  if (v === "learn") { blankBoard(); lessonsPanel(); }
  $("main").classList.toggle("koord", v === "koord");
  if (v === "koord") koordPanel();
  if (v === "brilliant") briRestore();
  if (v === "set") { blankBoard(); settingsPanel(); }
  $("#controls").classList.toggle("play", !["review", "play", "train", "learn"].includes(v));
  $("#controls").style.visibility = v === "learn" || v === "koord" || v === "rules" || v === "games" || v === "brilliant" || v === "import" || v === "weak" || v === "open" || v === "prog" || v === "set" || v === "goal" || v === "today" ? "hidden" : "visible";
}

// ---------- Partienliste ----------
const SRC_NAME = { lichess: "Lichess", pgn: "PGN" };
// Quelle: importierte Partien liegen nach Datum zwischen den chess.com-Partien und waren sonst kaum zu finden
const SRC_FILTER = { "chess.com": g => g.source === "chess.com", imp: g => g.source === "lichess" || g.source === "pgn", bot: g => g.source === "bot" };
async function loadGames() { games = await api("games"); if (view === "games") listPanel(); }
function listPanel() {
  const kiGames = new Set(Object.keys(typeof KI_TEXTE === "object" ? KI_TEXTE : {}).map(k => k.split(":")[0]));
  const f = games.filter(g => (filter.src !== "ki" || kiGames.has(g.id)) && (!filter.tc || (filter.tc === "nobullet" ? g.time_class !== "bullet" : g.time_class === filter.tc)) && (!filter.res || outcomeOf(g) === filter.res) && (!SRC_FILTER[filter.src] || SRC_FILTER[filter.src](g)));
  const nImp = games.filter(SRC_FILTER.imp).length;
  const opt = (v, t, cur) => `<option value="${v}"${v === cur ? " selected" : ""}>${t}</option>`;
  const top = $("#panel").scrollTop;
  $("#panel").innerHTML = `<div class="listhead"><h2>${f.length} Partien</h2><button type="button" id="imp-open" class="quiet">Importieren / PGN</button></div>
    <div class="filters"><select id="f-tc" aria-label="Spielart">${opt("", "Alle Spielarten", filter.tc)}${opt("nobullet", "Ohne Bullet", filter.tc)}${Object.entries(TC).map(([k, t]) => opt(k, t, filter.tc)).join("")}</select>
    <select id="f-res" aria-label="Ergebnis">${opt("", "Alle Ergebnisse", filter.res)}${opt("win", "Gewonnen", filter.res)}${opt("loss", "Verloren", filter.res)}${opt("draw", "Remis", filter.res)}</select>
    <select id="f-src" aria-label="Quelle">${opt("", "Alle Quellen", filter.src)}${opt("chess.com", "chess.com", filter.src)}${opt("imp", `Lichess / PGN (${nImp})`, filter.src)}${opt("bot", "Gegen den Bot", filter.src)}${opt("ki", "Mit KI-Erklärungen (Test)", filter.src)}</select></div>
    ${f.slice(0, shown).map(g => {
      const [opp, elo, acc] = g.me_white ? [g.black, g.black_elo, g.aw] : [g.white, g.white_elo, g.ab];
      const o = outcomeOf(g), d = new Date(g.end_time * 1000);
      return `<button type="button" class="row" data-id="${esc(g.id)}"><i class="${o}" title="${{ win: "Gewonnen", loss: "Verloren", draw: "Remis" }[o]}"></i>
        <span>${esc(opp)} ${elo ? `<span class="dim">${elo}</span>` : ""}<small>${SRC_NAME[g.source] ? SRC_NAME[g.source] + ", " : ""}${TC[g.time_class] || esc(g.time_class)}, ${d.toLocaleDateString("de-AT", { day: "numeric", month: "short" })}${g.opening ? ", " + esc(g.opening) : ""}${kiGames.has(g.id) ? ', <b class="tip">KI-Test</b>' : ""}</small></span>
        <span class="acc">${acc != null ? acc.toFixed(1).replace(".", ",") + " %" : '<span class="dim">offen</span>'}</span></button>`;
    }).join("")}
    ${f.length > shown ? '<div class="actions"><button type="button" id="more">Mehr anzeigen</button></div>' : ""}
    ${!games.length ? '<p class="dim">Deine Partien werden gerade geladen.</p>' : !f.length ? '<p class="dim">Keine Partie passt zu diesem Filter.</p>' : ""}`;
  $("#panel").scrollTop = top;
  $("#f-tc").onchange = e => { filter.tc = e.target.value; shown = 60; listPanel(); };
  $("#f-res").onchange = e => { filter.res = e.target.value; shown = 60; listPanel(); };
  $("#f-src").onchange = e => { filter.src = e.target.value; shown = 60; listPanel(); };
  $("#imp-open").onclick = () => setView("import");
  if ($("#more")) $("#more").onclick = () => { shown += 100; listPanel(); };
  document.querySelectorAll(".row").forEach(b => b.onclick = () => openGame(b.dataset.id));
}

// ---------- Analyse ----------
let reviewBack = "games";   // wohin „←“ in der Partieanalyse führt: "games" oder "brilliant"
async function openGame(id, at = 0, tab = null, back = "games") {
  review = await api("game?id=" + encodeURIComponent(id));
  reviewBack = back;
  setView("review");
  if (tab) reviewTab = { id, tab };
  goMain = tab === "why" ? id : null;
  board.flip = !review.me_white;
  ply = 0; showBest = false; review.bestAt = {};
  reviewPanel();
  go(at || ply);
  poll();
}
// Partieanalyse oben in drei Knoepfe aufgeteilt (immer nur ein Bereich offen):
// "Partie" (Graph, Eroeffnungsbuch, PGN) | "Bewertung" (Genauigkeit, Game Rating, Zugarten) | "Warum verloren?"
// (Niederlage) bzw. "Warum Patzer?"/"Warum Fehler?" (Sieg oder Remis mit eigenem Patzer/Fehler).
// Zugliste, Erklaerung und Fehler-Spruenge bleiben immer sichtbar.
let goMain = null;   // Partie, die gleich beim Hauptfehler stehen soll (er steht evtl. erst nach der Nachanalyse fest)
let reviewTab = null; // { id, tab }: nur nach Klick gemerkt, sonst Standard (bei Niederlage "Warum verloren?")
function reviewPanel() {
  const g = review, a = g.analysis;
  if (goMain === g.id && g.main) { if (!ply) ply = g.main.ply; goMain = null; }
  const word = { win: "Gewonnen", loss: "Verloren", draw: "Remis" }[outcomeOf(g)];
  const who = g.me_white ? ["Du", g.black] : [g.white, "Du"];
  const tabs = [["more", "Partie"], ["rate", "Bewertung"], g.why ? ["why", g.why.title] : null].filter(Boolean);
  let tab = reviewTab && reviewTab.id === g.id ? reviewTab.tab : null;
  if (!tabs.some(t => t[0] === tab)) tab = g.why && outcomeOf(g) === "loss" ? "why" : "rate"; // Standard: bei Niederlage "Warum verloren?", sonst "Bewertung"
  const sec = (k, body) => `<div class="rtab" data-rsec="${k}"${k === tab ? "" : " hidden"}>${body}</div>`;
  let h = `<div class="rhead"><button type="button" class="quiet" id="back">← ${reviewBack === "brilliant" ? "Brillante Züge" : "Alle Partien"}</button>
    <div class="seg rtabs" role="tablist">${tabs.map(([k, n]) => `<button type="button" role="tab" data-rtab="${k}" class="${k === tab ? "on" : ""}" aria-selected="${k === tab}">${n}</button>`).join("")}</div></div>
    <h2 style="margin-top:12px">${word} gegen ${esc(g.me_white ? g.black : g.white)}</h2>
    <div class="dim">${g.eroeffnung && g.eroeffnung.eco ? esc(g.eroeffnung.eco) + " " : ""}${esc(g.opening)} ${g.url ? `<a style="color:inherit" href="${esc(g.url)}" target="_blank" rel="noopener">Auf ${g.source === "lichess" ? "Lichess" : g.source === "chess.com" ? "chess.com" : "der Quelle"} ansehen</a>` : ""}</div>`;
  h += sec("why", ruleBox(g) + whyBox(g, true));
  let rate = "";
  if (a) {
    const pct = v => v == null ? "–" : v.toFixed(1).replace(".", ",") + " %";
    const gr = s => { const r = gameRating(s ? a.acc_white : a.acc_black, a.moves, s); return r == null ? "" : `<small class="grate" title="Geschätzt aus Genauigkeit und groben Fehlern dieser Partie, noch nicht mit chess.com abgeglichen">Game Rating ≈ <b>${r}</b>${a.moves.length < 30 ? " (kurze Partie, unsicher)" : ""}</small>`; };
    const n = (c, s) => a.moves.filter((m, i) => shownCls(g, i) === c && i % 2 === s).length;
    const cnt = (c, s) => { const k = n(c, s); return k ? `<button type="button" class="cnt" data-cls="${c}" data-side="${s}" title="Zu diesen Zügen springen">${k}</button>` : "0"; };
    rate = `<div class="accs"><div>${esc(who[0])} (Weiß)<strong>${pct(a.acc_white)}</strong>${gr(true)}</div><div>${esc(who[1])} (Schwarz)<strong>${pct(a.acc_black)}</strong>${gr(false)}</div></div>`
      + `<table><tr><th>Züge</th><th>${esc(who[0])}</th><th>${esc(who[1])}</th></tr>${Object.keys(CLS).map(c => `<tr><td>${badge(c)}${CLS[c][1]}</td><td>${cnt(c, 0)}</td><td>${cnt(c, 1)}</td></tr>`).join("")}</table>`
      + `<p class="dim" id="cnt-info">Tipp: Auf eine Zahl tippen springt zu diesen Zügen, nochmal tippen zum nächsten.</p>`;
  } else rate = `<p>Stockfish analysiert die Partie. Du kannst sie währenddessen schon durchklicken.</p><progress id="prog" max="1" value="0"></progress>`;
  h += sec("rate", rate);
  h += sec("more", `${a ? graph(a.pos) : ""}${bookLine(g)}<div class="actions"><button type="button" id="pgn-save" class="quiet">Als PGN speichern</button></div>`);
  h += `<div id="explain" aria-live="polite"></div>`;
  h += `<div class="jump">${a ? '<button type="button" id="err-prev">Voriger Fehler</button>' : ""}<button type="button" id="best" aria-pressed="false" title="Taste B">Bester Zug</button>${a ? '<button type="button" id="err-next" class="primary">Mein nächster Fehler</button>' : ""}</div>`;
  h += moveList(g.sans, a && a.moves, g.eroeffnung ? g.eroeffnung.book : 0);
  $("#panel").innerHTML = h;
  $("#panel").scrollTop = 0;
  $("#back").onclick = () => setView(reviewBack);
  document.querySelectorAll("[data-rtab]").forEach(b => b.onclick = () => {
    reviewTab = { id: g.id, tab: b.dataset.rtab };
    document.querySelectorAll("[data-rtab]").forEach(x => { const on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-selected", on); });
    document.querySelectorAll("[data-rsec]").forEach(x => x.hidden = x.dataset.rsec !== reviewTab.tab);
  });
  $("#pgn-save").onclick = () => exportOne(g);
  $("#best").onclick = toggleBest;
  bindWhy(g, () => go(g.why.turn.ply));
  bindRule(g, () => go(g.main.ply));
  if ($("#dev-go")) $("#dev-go").onclick = () => go(g.eroeffnung.dev.ply);
  bindMoves(go);
  if (a) {
    $("#err-prev").onclick = () => jumpError(-1);
    $("#err-next").onclick = () => jumpError(1);
    document.querySelectorAll("button.cnt").forEach(b => b.onclick = () => jumpClass(b.dataset.cls, +b.dataset.side, b));
    $("#graph").onclick = e => { const r = $("#graph").getBoundingClientRect(); go(Math.round((e.clientX - r.left) / r.width * g.moves.length)); };
  }
}
// "Warum verloren?" (Regeln in js/whylost.js) + optionale eigene Gruende fuer den Wendepunkt
// Listen wie in js/whylost.js (REASONS, DETAILS, PIECES); hier doppelt, damit die Oberflaeche die Regeln nicht laden muss
const WHY_REASONS = [["seen", "Übersehen"], ["time", "Zeitnot"], ["plan", "Plan fehlte"], ["logic", "Nicht logisch für mich"], ["calc", "Rechenfehler"]];
const WHY_DETAILS = [["cap", "Gegner kann schlagen"], ["threat", "Drohung des Gegners"], ["fork", "Gabel / Doppelangriff"], ["mate", "Matt"], ["own", "Eigene Chance"]];
const WHY_PIECES = [["p", "Bauer"], ["n", "Springer"], ["b", "Läufer"], ["r", "Turm"], ["q", "Dame"], ["k", "König"]];
const PNAME = Object.fromEntries(WHY_PIECES);
const sameDet = (a, b) => !!a && !!b && a.k === b.k && (a.by || null) === (b.by || null) && (a.of || null) === (b.of || null);
function whyDetail(g) {
  if (g.why_reason !== "seen") return "";
  const d = g.why_detail, cap = g.why && g.why.turn && g.why.turn.cap;
  const chip = (attr, label, on) => `<button type="button" class="chip" ${attr} aria-pressed="${!!on}">${label}</button>`;
  let h = `<div class="whyr whyd"><span class="dim">Was genau hast du übersehen?</span>`;
  if (cap) h += chip(`data-whyd="cap" data-by="${cap.by}" data-of="${cap.of}"`, `${esc(cap.san)}: ${PNAME[cap.by]} schlägt ${PNAME[cap.of]}`, sameDet(d, { k: "cap", by: cap.by, of: cap.of }));
  h += WHY_DETAILS.map(([k, n]) => chip(`data-whyd="${k}"`, n, d && d.k === k && !(cap && sameDet(d, { k: "cap", by: cap.by, of: cap.of })))).join("") + `</div>`;
  if (d && d.k === "cap") {
    h += `<div class="whyr whyd"><span class="dim">Welche Figur des Gegners schlägt?</span>${WHY_PIECES.map(([k, n]) => chip(`data-whyby="${k}"`, n, d.by === k)).join("")}</div>`;
    h += `<div class="whyr whyd"><span class="dim">Welche deiner Figuren?</span>${WHY_PIECES.filter(([k]) => k !== "k").map(([k, n]) => chip(`data-whyof="${k}"`, n, d.of === k)).join("")}</div>`;
  }
  return h;
}
// Schneller Knopf direkt bei den Gruenden: "Lxh3 übersehen: Läufer schlägt Turm" (= Übersehen + genauer Grund in einem Klick)
const whySug = g => { const c = g.why && g.why.turn && g.why.turn.cap; return c ? { k: "cap", by: c.by, of: c.of } : null; };
function whyQuick(g) {
  const c = g.why && g.why.turn && g.why.turn.cap;
  if (!c) return "";
  const on = g.why_reason === "seen" && sameDet(g.why_detail, whySug(g));
  return `<button type="button" class="chip quick" data-whyq="1" aria-pressed="${on}">${esc(c.san)} übersehen: ${PNAME[c.by]} schlägt ${PNAME[c.of]}</button>`;
}
function whyBox(g, jump) {
  const w = g && g.why;
  if (!w) return "";
  return `<div class="why" id="why"><h3>${esc(w.title)}</h3><ul>${w.points.map(p => `<li>${p}</li>`).join("")}</ul>${w.tip ? `<p class="dim">Tipp: ${esc(w.tip)}</p>` : ""}
    ${w.turn ? `<div class="whyr"><span class="dim">Dein Grund für ${esc(w.turn.san)} (freiwillig):</span>${whyQuick(g)}${WHY_REASONS.map(([k, n]) => `<button type="button" class="chip" data-why="${k}" aria-pressed="${g.why_reason === k}">${n}${k === "seen" ? " …" : ""}</button>`).join("")}</div>
    <div id="why-detail">${whyDetail(g)}</div>
    ${jump ? `<div class="actions" style="margin:8px 0 0"><button type="button" id="why-go">${esc(w.go)}</button></div>` : ""}` : ""}</div>`;
}
function bindWhy(g, jump) {
  const save = async () => { try { await api("why_reason", { id: g.id, r: g.why_reason, d: g.why_reason === "seen" ? g.why_detail : null }); } catch { /* bleibt lokal sichtbar */ } };
  const redraw = () => {
    const box = $("#why-detail");
    if (box) box.innerHTML = whyDetail(g);
    const q = document.querySelector("[data-whyq]");
    if (q) q.setAttribute("aria-pressed", g.why_reason === "seen" && sameDet(g.why_detail, whySug(g)));
    bindDetail();
  };
  const bindDetail = () => {
    document.querySelectorAll("[data-whyd]").forEach(b => b.onclick = () => {
      const n = { k: b.dataset.whyd, ...(b.dataset.by ? { by: b.dataset.by, of: b.dataset.of } : {}) };
      const on = b.getAttribute("aria-pressed") === "true";
      g.why_detail = on ? null : n;
      redraw(); save();
    });
    document.querySelectorAll("[data-whyby],[data-whyof]").forEach(b => b.onclick = () => {
      const d = { ...(g.why_detail || { k: "cap" }) }, key = b.dataset.whyby ? "by" : "of", v = b.dataset.whyby || b.dataset.whyof;
      if (d[key] === v) delete d[key]; else d[key] = v;
      g.why_detail = d;
      redraw(); save();
    });
  };
  const marks = () => {
    document.querySelectorAll("[data-why]").forEach(x => x.setAttribute("aria-pressed", x.dataset.why === g.why_reason));
    const q = document.querySelector("[data-whyq]");
    if (q) q.setAttribute("aria-pressed", g.why_reason === "seen" && sameDet(g.why_detail, whySug(g)));
  };
  document.querySelectorAll("[data-why]").forEach(b => b.onclick = async () => {
    const r = g.why_reason === b.dataset.why ? null : b.dataset.why;
    g.why_reason = r;
    if (r !== "seen") g.why_detail = null;
    marks(); redraw();
    await save();
  });
  const q = document.querySelector("[data-whyq]");
  if (q) q.onclick = async () => {
    const on = q.getAttribute("aria-pressed") === "true";
    g.why_reason = on ? null : "seen";
    g.why_detail = on ? null : whySug(g);
    marks(); redraw();
    await save();
  };
  bindDetail();
  if ($("#why-go") && jump) $("#why-go").onclick = jump;
}
// Game Rating (Schaetzung): Spielstaerke in dieser einen Partie, aus Genauigkeit + groben Fehlern.
// 13.12. abends: aus 14 Werten von 7 chess.com-Partien gegen Menschen (Paare in gamerating/paare.json, per chess.com-Archiv den
// Partien zugeordnet). Gerade Rating ~ 27,8 x Genauigkeit - 1110, im Datenbereich 90 % Gerade + 10 % alte Kurve, ueber 98 % mehr alte Kurve.
// Elo der Spieler verbessert die Schaetzung nicht (Kreuztest 122 statt 107), Partien gegen chess.com-Bots/Coaches folgen einer anderen
// Kurve und sind nicht drin. Abweichung bei Menschen-Partien 95 statt 143; Gegenprobe (halbe Daten anpassen, andere Haelfte pruefen) besser.
const GR_POINTS = [[45, 150], [50, 275], [60, 550], [70, 850], [80, 1125], [85, 1300], [90, 1450], [95, 1625], [98, 1725], [100, 2075]];
const GR_BLUNDER = 20; // Abzug je grobem Patzer ueber 1 pro 40 eigene Zuege (Regression: ca. -19)
function gameRating(acc, moves, white) {
  if (acc == null || !moves) return null;
  const mine = moves.filter((m, i) => (i % 2 === 0) === white);
  if (mine.length < 5) return null;
  let r = GR_POINTS[0][1];
  for (let i = 1; i < GR_POINTS.length; i++) {
    const [a0, r0] = GR_POINTS[i - 1], [a1, r1] = GR_POINTS[i];
    if (acc >= a0) r = acc >= a1 ? r1 : r0 + (acc - a0) / (a1 - a0) * (r1 - r0);
  }
  const big = mine.filter(m => m.cls === "blunder" || m.cls === "miss").length;
  r -= GR_BLUNDER * Math.max(0, big - mine.length / 40);
  return Math.round(Math.max(100, Math.min(3000, r)) / 25) * 25;
}
// Eroeffnung: wie lange im Buch, wer ist wann womit abgewichen
function bookLine(g) {
  const e = g.eroeffnung;
  if (!e) return "";
  const moves = Math.ceil(e.book / 2), d = e.dev;
  let t = e.book ? `Im Eröffnungsbuch bis Zug ${moves}.` : "Gleich der erste Zug ist nicht im Eröffnungsbuch.";
  if (d) t += ` Abweichung in Zug ${Math.floor((d.ply - 1) / 2) + 1}: ${d.mine ? "du" : "dein Gegner"} mit <b>${esc(d.san)}</b>${d.book.length ? `, im Buch steht ${d.book.map(esc).join(", ")}${d.more ? ` und ${d.more} weitere` : ""}` : ""}.`;
  return `<p class="dim book-line">${t}${d ? ` <button type="button" class="quiet" id="dev-go">Zur Abweichung</button>` : ""}</p>`;
}
// book: so viele Halbzuege vom Anfang sind Buchzuege (Eroeffnungsliste). Sie zeigen das Buch-Zeichen statt der Zugklasse,
// ausser die Analyse nennt den Zug einen Fehler. Zugklasse und Genauigkeit bleiben unveraendert.
// shownCls: Zugklasse wie angezeigt (Zugliste, Brett, Erklaerung, Zaehlung, Graph): Buchzug statt Klasse, ausser Fehler.
function shownCls(g, i) {
  const c = g.analysis && g.analysis.moves[i] ? g.analysis.moves[i].cls : null;
  return i < (g.eroeffnung ? g.eroeffnung.book : 0) && !BAD.includes(c) ? "book" : c;
}
function moveList(sans, info, book = 0) {
  let h = '<div class="moves">';
  sans.forEach((s, i) => {
    if (i % 2 === 0) h += `<span>${i / 2 + 1}.</span>`;
    const bk = i < book && !(info && BAD.includes(info[i].cls));
    h += `<button type="button" data-ply="${i + 1}">${bk ? badge("book") : info ? badge(info[i].cls) : ""}${s}</button>`;
  });
  return h + "</div>";
}
function bindMoves(fn) { document.querySelectorAll(".moves button").forEach(b => b.onclick = () => fn(+b.dataset.ply)); }
function markMove(n) {
  document.querySelectorAll(".moves button").forEach(b => b.classList.toggle("on", +b.dataset.ply === n));
  const on = $(".moves .on"), box = $(".moves");
  if (on) box.scrollTop = on.offsetTop - box.clientHeight / 2;
  else if (box) box.scrollTop = 0;
}
function graph(pos) {
  const n = pos.length - 1, x = i => i / n * 500, y = p => 100 - winPct(p.cp);
  const pts = pos.map((p, i) => `${x(i).toFixed(1)},${y(p).toFixed(1)}`).join(" ");
  const col = { miss: "#d9584c", mistake: "#cf7426", blunder: "#e04a44", great: "#6ea0d4", brilliant: "#22b8b1" };
  const dots = review.analysis.moves.map((m, i) => col[shownCls(review, i)] && (i % 2 === 0) === !!review.me_white
    ? `<line x1="${x(i + 1)}" x2="${x(i + 1)}" y1="${y(pos[i + 1])}" y2="${y(pos[i + 1])}" stroke="${col[shownCls(review, i)]}" stroke-width="8" stroke-linecap="round" vector-effect="non-scaling-stroke"/>` : "").join("");
  return `<svg id="graph" viewBox="0 0 500 100" preserveAspectRatio="none" role="img" aria-label="Bewertungsverlauf, oben ist Weiß besser"><polygon points="0,100 ${pts} 500,100" fill="#e6e2d6"/><line x1="0" x2="500" y1="50" y2="50" stroke="#8a969e" vector-effect="non-scaling-stroke"/>${dots}<line id="cursor" y1="0" y2="100" stroke="#e0a94a" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}
// Bewertung: Klick auf eine Zahl der Zugarten-Tabelle springt reihum durch genau diese Zuege (Spalte = Weiss/Schwarz)
function jumpClass(cls, side, btn) {
  const m = review.analysis.moves, idx = m.map((x, i) => i).filter(i => i % 2 === side && shownCls(review, i) === cls);
  if (!idx.length) return;
  const next = idx.find(i => i + 1 > ply) ?? idx[0];
  go(next + 1);
  document.querySelectorAll("button.cnt").forEach(x => x.classList.toggle("on", x === btn));
  const who = side === (review.me_white ? 0 : 1) ? "von dir" : "vom Gegner";
  const info = $("#cnt-info");
  if (info) info.textContent = `${CLS[cls][1]} ${who}: Zug ${idx.indexOf(next) + 1} von ${idx.length} (Zug ${Math.floor(next / 2) + 1}${side ? "…" : "."} ${review.sans[next]}).${idx.length > 1 ? " Nochmal tippen für den nächsten." : ""}`;
}
function jumpError(dir) {
  const mine = review.me_white ? 0 : 1, m = review.analysis.moves;
  for (let i = ply - 1 + dir; i >= 0 && i < m.length; i += dir)
    if (i % 2 === mine && BAD.includes(m[i].cls)) return go(i + 1);
  $("#explain").innerHTML = `<p>${dir > 0 ? "Keine weiteren Fehler von dir bis zum Ende der Partie." : "Davor gibt es keinen Fehler von dir."}</p>`;
}
// Erklaerung gegliedert: Warum / Widerlegung (bzw. Variante, Antwort) / Besser war
function fmtExplain(t) {
  return esc(t).replace(/ (Außerdem|Widerlegung|Variante|Antwort|Engine-Antwort): /g, '<br><span class="lbl">$1:</span> ').replace(/ Besser war /, '<br><span class="lbl">Besser war</span> ');
}
function go(n) {
  stopAnim(false);
  const g = review, a = g.analysis;
  ply = Math.max(0, Math.min(g.moves.length, n));
  const m = ply && a ? a.moves[ply - 1] : null;
  board.fen = g.fens[ply];
  board.last = ply ? g.moves[ply - 1] : null;
  const sc = m ? shownCls(g, ply - 1) : null;
  board.mark = m ? { sq: m.uci.slice(2, 4), cls: sc } : null;
  board.hot = null; board.check = null;
  board.arrow = showBest ? null : m && m.best && m.loss >= .02 ? m.best : null;
  draw();
  const W = [g.white, g.white_elo], B = [g.black, g.black_elo];
  board.flip ? names(W, B) : names(B, W);
  evalBar(a && a.pos[ply]);
  markMove(ply);
  if ($("#cursor")) { const x = ply / g.moves.length * 500; $("#cursor").setAttribute("x1", x); $("#cursor").setAttribute("x2", x); }
  let h = "";
  if (m) {
    const own = (ply % 2 === 1) === !!g.me_white;
    h = `<div class="head">${badge(sc)}${m.san}: ${CLS[sc][1]}${sc === "book" && g.eroeffnung.name ? ` <span class="dim">(${esc(g.eroeffnung.name)})</span>` : ""}${own ? "" : ' <span class="dim">(Gegner)</span>'}</div>`;
    if (m.text) {
      h += `<div id="ruletext"><p><b>${esc(m.tag)}.</b> ${fmtExplain(m.text)}</p>${m.tip && own ? `<p class="tip"><b>Lerntipp:</b> ${esc(m.tip)}</p>` : ""}</div>`;
      // Phase B8: persoenlicher Hinweis, wenn dieser Fehlertyp bei dir oefter vorkommt (ab 3-mal)
      const n = own && BAD.includes(m.cls) && g.tagCount && m.tag !== "Gewinn bleibt" ? g.tagCount[m.tag] || 0 : 0;
      if (n >= 3) h += `<p class="tip dim">Das passiert dir öfter: „${esc(m.tag)}“ steht ${n}-mal in deinen ${g.tagGames} analysierten Partien. Achte bei den nächsten Partien besonders darauf.</p>`;
    }
    // KI-Erklärung (Claude Haiku 5.5, js/ki.js) bei eigenen Fehlern; Testtexte vom 15.12. (js/ki-texte.js) nur, solange keine echte da ist
    const ki = typeof KI_TEXTE === "object" && KI_TEXTE[g.id + ":" + (ply - 1)];
    if (own && BAD.includes(m.cls) && m.best) h += `<div class="kibox" id="kibox" data-test="${ki ? ki.nr : ""}"></div>`;
    else if (ki) h += kiHtml(ki.t, `KI-Erklärung (Test, Fall ${ki.nr})`);
    else if (sc === "book") h += "<p>Dieser Zug steht im Eröffnungsbuch, er ist bekannte Theorie.</p>";
    else if (m.good) h += `<p>${fmtExplain(m.good)}</p>`;   // Phase B6: Begruendung guter Zuege
    else if (sc === "brilliant") h += "<p>Ein Opfer, das funktioniert.</p>";
    else if (sc === "great") h += "<p>Der einzige gute Zug in dieser Stellung.</p>";
    else if (m.best && m.loss >= .02) h += `<p>Noch besser: ${m.line}</p>`;
  } else if (a && !showBest) h = "<p>Geh mit den Pfeiltasten durch die Partie oder spring direkt zu deinem nächsten Fehler. Der gelbe Pfeil zeigt, was besser gewesen wäre. Bei deinen Fehlern spielt „Animation ansehen“ die Widerlegung Zug für Zug ab. „Bester Zug“ zeigt den besten Zug in der aktuellen Stellung.</p>";
  const own = (ply % 2 === 1) === !!g.me_white;
  if (m && own && m.best && BAD.includes(m.cls)) h += animButtons(g, ply) + `<div class="actions" style="margin-bottom:0"><button type="button" id="retry">Besseren Zug selbst finden</button></div>`;
  if (showBest) h += '<div id="bestbox" class="bestbox"><p class="dim">Suche den besten Zug ...</p></div>';
  $("#explain").innerHTML = h;
  $("#explain").hidden = !h;
  if ($("#kibox")) loadKi(g, ply);
  if ($("#retry")) $("#retry").onclick = () => openPuzzle("id=" + encodeURIComponent(g.id + ":" + ply));
  if ($("#anim-q") || $("#anim-p")) bindAnimButtons(g, ply);
  if ($("#best")) { $("#best").classList.toggle("on", showBest); $("#best").setAttribute("aria-pressed", showBest); }
  if (showBest) loadBest(ply);
}
// ---------- KI-Erklärung je Fehler (Claude Haiku 5.5) ----------
const kiCent = c => (c * 100).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: c * 100 < 0.1 ? 3 : 2 }) + " US-Cent";
function kiHtml(t, head) {
  return `<div class="kihead">${esc(head)}</div><p>${esc(t).replace(/\s*Merke:\s*/, '</p><p class="tip"><b>Merke:</b> ')}</p>`;
}
async function loadKi(g, at, make = null, retry = false) {
  const box = () => review === g && ply === at ? $("#kibox") : null;
  const i = at - 1, test = box() && box().dataset.test ? KI_TEXTE[g.id + ":" + i] : null;
  let info = await api(`ki_game?id=${encodeURIComponent(g.id)}`).catch(() => null);
  let r = retry ? null : await api(`ki?id=${encodeURIComponent(g.id)}&i=${i}&make=0`).catch(() => null);
  if (!box() || !info) return;
  if (!r && info.key && (make ?? info.auto)) {
    box().innerHTML = '<div class="kihead">KI-Erklärung</div><p class="dim">Claude Haiku schreibt und prüft die Erklärung …</p>';
    try { r = await api(`ki?id=${encodeURIComponent(g.id)}&i=${i}${retry ? "&retry=1" : ""}`); }
    catch (e) { r = { err: e.message || String(e) }; }
    info = await api(`ki_game?id=${encodeURIComponent(g.id)}`).catch(() => info);
    if (!box()) return;
  }
  let h = "";
  if (r && r.ok) {
    h = kiHtml(r.t, "KI-Erklärung");
    if ($("#ruletext")) { $("#ruletext").hidden = true; h += '<p><button type="button" class="quiet" id="ki-rule">Regel-Erklärung zeigen</button></p>'; }
  } else if (r && r.err) h = `<div class="kihead">KI-Erklärung</div><p class="dim">Nicht möglich: ${esc(r.err)}. Es gilt die Regel-Erklärung oben.</p><p><button type="button" class="quiet" id="ki-retry">Nochmal versuchen</button></p>`;
  else if (r && r.ok === false) h = `<div class="kihead">KI-Erklärung</div><p class="dim">Der Text hat die Prüfung am Brett zweimal nicht bestanden (${esc((r.bad || []).slice(0, 2).join("; "))}). Es gilt die Regel-Erklärung oben.</p><p><button type="button" class="quiet" id="ki-retry">Nochmal versuchen</button></p>`;
  else if (test) h = kiHtml(test.t, `KI-Erklärung (Test, Fall ${test.nr})`);
  else if (!info.key) h = '<p class="dim">KI-Erklärungen: Trag in den Einstellungen unter „KI-Erklärungen“ deinen API-Schlüssel ein.</p>';
  else h = '<p><button type="button" id="ki-make">KI-Erklärung schreiben</button></p>';
  if (info.key && info.n) h += `<p class="dim ki-cost">KI-Kosten dieser Partie: ${kiCent(info.cost)} (${info.done} von ${info.n} Fehlern erklärt)${info.tried < info.n ? ' <button type="button" class="quiet" id="ki-all">Alle Fehler erklären</button>' : ""}</p>`;
  box().innerHTML = h;
  if ($("#ki-rule")) $("#ki-rule").onclick = () => { $("#ruletext").hidden = false; $("#ki-rule").remove(); };
  if ($("#ki-make")) $("#ki-make").onclick = () => loadKi(g, at, true);
  if ($("#ki-retry")) $("#ki-retry").onclick = () => loadKi(g, at, true, true);
  if ($("#ki-all")) $("#ki-all").onclick = async () => {
    $("#ki-all").disabled = true; $("#ki-all").textContent = "Läuft …";
    try { await api("ki_all", { id: g.id }); } catch (e) { /* Fehler zeigt der einzelne Zug */ }
    if (box()) loadKi(g, at);
  };
}
// ---------- Bester Zug in der aktuellen Stellung ----------
function toggleBest() {
  if (view !== "review" || !review) return;
  showBest = !showBest;
  go(ply);
}
const evalText = (cp, mate) => mate != null ? (mate > 0 ? "Weiß setzt matt in " : "Schwarz setzt matt in ") + Math.abs(mate)
  : Math.abs(cp) >= 9999 ? "Matt" : (cp > 0 ? "+" : cp < 0 ? "−" : "") + (Math.abs(cp) / 100).toFixed(1).replace(".", ",");
async function loadBest(at) {
  const g = review;
  let r = g.bestAt[at];
  if (!r) {
    try { r = await api(`best?id=${encodeURIComponent(g.id)}&ply=${at}`); }
    catch (e) { r = { none: true, text: "Bester Zug konnte nicht berechnet werden." }; }
    g.bestAt[at] = r;
  }
  if (review !== g || ply !== at || !showBest || !$("#bestbox")) return;
  if (r.none) { $("#bestbox").innerHTML = `<p class="dim">${esc(r.text)}</p>`; return; }
  board.arrow = r.uci;
  draw();
  const side = r.white ? "Weiß" : "Schwarz";
  $("#bestbox").innerHTML = `<div class="head">${badge("best")}Bester Zug für ${side}: ${esc(r.san)}</div>
    <p>${r.motive ? `Der Zug ${esc(r.motive)}. ` : ""}Bewertung: ${evalText(r.cp, r.mate)}${r.mate != null ? "" : Math.abs(r.cp) < 50 ? " (ausgeglichen)" : r.cp > 0 ? " (Weiß steht besser)" : " (Schwarz steht besser)"}.</p>
    <p class="dim">Idee: ${esc(r.line)}</p>`;
}

