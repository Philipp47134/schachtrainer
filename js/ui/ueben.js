"use strict";
// Üben: Aufgaben, Lektionen, Konvertieren, Idee zeigen.
// Normales Skript (kein Modul): alle Dateien unter js/ui/ und app.js teilen sich die globalen Namen.
// Ladereihenfolge steht in js/main.js (UI_FILES).
// ---------- Ueben ----------
async function openPuzzle(query) {
  trainMode = "tasks"; localStorage.setItem("trainMode", "tasks");
  const skip = puzzle ? puzzle.id : "";
  if (motif && (query || trainTheme !== motif.theme)) motif = null;
  setView("train");
  if (motif && Date.now() >= motif.end) return motifEnd(false);
  let z;
  try {
    z = await api("puzzle?" + (query || `theme=${trainTheme}&skip=${encodeURIComponent(skip || "")}`));
    if (!z.none) z.pos = await api("position", { moves: z.moves });
  } catch { $("#panel").innerHTML = `<p>${OFFLINE}</p>`; return; }
  if (view !== "train") return;
  if (z.none) {
    if (motif) return motifEnd(true);
    puzzle = null;
    $("#panel").innerHTML = `<h2>Gerade keine Aufgabe</h2><p>Hier hast du alles gelöst, was fällig ist. Neue Aufgaben entstehen aus deinen nächsten Partien.</p>${lichessLink(trainTheme) ? `<p>${lichessLink(trainTheme)}</p>` : ""}${trainTheme ? '<button type="button" id="all">Alle Themen üben</button>' : ""}`;
    if ($("#all")) $("#all").onclick = () => { trainTheme = ""; openPuzzle(); };
   
    return;
  }
  puzzle = { ...z, state: "ask", wrong: 0, single: !!query, t0: Date.now(), first: null, shown: false };
  board.flip = z.color === "b";
  trainPanel();
}
function trainPanel(msg = "") {
  look = null;
  const z = puzzle, done = z.state === "done", ask = z.state === "ask";
  const own = done && z.after, miss = z.state === "wrong" && z.miss;  // geloest bzw. falsch: Stellung danach zeigen
  Object.assign(board, { fen: own ? z.after.fen : miss ? z.miss.fen : z.pos.fen, last: own ? z.mine : miss ? z.miss.reply : z.moves.at(-1) || null,
    check: own ? (z.after.check ? (z.color === "w" ? "b" : "w") : null) : miss ? (z.miss.check ? z.color : null) : z.pos.check ? z.color : null, sel: null, mark: null,
    arrow: miss ? z.miss.reply : done && !own ? z.best : null, side: ask ? z.color : null, legal: ask ? z.pos.legal : [] });
  names(); draw();
  $("#panel").innerHTML = `${motifLine()}<h2>${done ? "Lösung" : `${z.color === "w" ? "Weiß" : "Schwarz"} am Zug: ${z.avoid ? "Finde einen Zug ohne Blunder" : z.step > 1 ? `Finde den ${z.step}. Zug` : "Finde einen guten Zug"}`}</h2>
    <p class="dim">Aus deiner Partie gegen ${esc(z.opponent)}, Zug ${Math.ceil(z.ply / 2)}. ${done ? "" : trainTheme === "collapse" ? `Du stehst auf Gewinn (${Math.round(z.chance * 100)} %). Hier hast du den Sieg verspielt. Bring ihn sicher nach Hause.` : "Hier ging es schief."}</p><div role="status">${msg}</div>
    ${done ? `<p>Du hast damals ${z.played} gespielt. ${esc(z.text)}</p><p>Beste Fortsetzung: ${z.line}</p>${z.themes.length ? `<p class="dim">Thema: ${z.themes.join(", ")}</p>` : ""}${z.rule ? `<p class="rule-text">Dein Merksatz dazu: „${esc(z.rule)}“</p>` : ""}` : z.hinted ? `<p>${z.hint}</p>` : ""}
    <div class="actions">${done ? '<button type="button" class="primary" id="next">Nächste Aufgabe</button><button type="button" id="game">Partie ansehen</button>' + (z.after && z.pv && z.pv.length ? '<button type="button" id="idea">Idee nochmal zeigen</button>' : "")
      : `${miss ? '<button type="button" class="primary" id="again">Nochmal versuchen</button>' : ""}<button type="button" id="hint"${z.hinted ? " disabled" : ""}>Tipp</button><button type="button" id="show">Lösung zeigen</button>`}</div>`;
 
  if (done) { $("#next").onclick = () => openPuzzle(); $("#game").onclick = () => openGame(z.game, z.ply); ideaButton(); }
  else { if (miss) $("#again").onclick = () => { z.state = "ask"; z.miss = null; trainPanel(); };
    $("#hint").onclick = () => { z.hinted = true; trainPanel(msg); }; $("#show").onclick = () => { z.after = null; z.shown = true; endPuzzle(false, ""); }; }
}
// ---------- Lektionen: kurze Erklärung, dann Übung auf dem Brett ----------
let lesson = null, lessonCat = "open";
const lessonsDone = () => { try { return JSON.parse(localStorage.getItem("lessonsDone") || "[]"); } catch { return []; } };
// Deine größten Lücken (gleiche Regel wie beim Elo-Ziel, berechnet in backend.profile mit regeln.gaps)
function weakTop() { return profile && profile.weak ? profile.weak : []; }
async function lessonsPanel() {
  lesson = null; look = null;
  $("#controls").style.visibility = "hidden";
  $("main").classList.add("noboard");
  if (!profile) api("profile").then(p => { profile = p; if (view === "learn" && !lesson) lessonsPanel(); }).catch(() => {});
  const done = lessonsDone(), top = weakTop(), all = window.LESSONS || [];
  const card = L => `<button type="button" class="row lesson" data-lesson="${L.id}"><i class="${done.includes(L.id) ? "win" : "open"}"></i>
    <span>${esc(L.title)}<small>${L.steps.length} ${L.steps.length === 1 ? "Übung" : "Übungen"}${L.weak.some(w => top.includes(w)) ? ' · <b class="tip">passt zu deinen Schwächen</b>' : ""}</small></span>
    <span class="acc">${done.includes(L.id) ? "erledigt" : ""}</span></button>`;
  const rec = all.filter(L => !done.includes(L.id) && L.weak.some(w => top.includes(w))).slice(0, 3);
  const list = all.filter(L => L.cat === lessonCat);
  $("#panel").innerHTML = `<h2>Lektionen</h2>
    <p class="dim">Kurze Erklärung, dann probierst du es auf dem Brett. ${done.length} von ${all.length} erledigt.</p>
    ${rec.length ? `<h3 class="sub">Für dich empfohlen</h3>${rec.map(card).join("")}` : ""}
    <div class="colors cats">${window.LESSON_CATS.map(([k, t]) => `<button type="button" data-cat="${k}" class="${k === lessonCat ? "on" : ""}">${t}</button>`).join("")}</div>
    ${list.map(card).join("")}`;
  document.querySelectorAll("[data-cat]").forEach(b => b.onclick = () => { lessonCat = b.dataset.cat; lessonsPanel(); });
  document.querySelectorAll("[data-lesson]").forEach(b => b.onclick = () => openLesson(b.dataset.lesson));
  if (lessonCat === "open") myLessonsList();
}
// Lektionen zu deinen eigenen Eröffnungen (I6/I8): gebaut aus deinen Partien, Buchzüge mit Stockfish geprüft (backend.openingLesson)
const myLessonsDone = () => { try { return JSON.parse(localStorage.getItem("myLessonsDone") || "{}"); } catch { return {}; } };
async function myLessonsList() {
  let d;
  try { d = await api("openings?tc="); } catch { return; }
  if (view !== "learn" || lesson || lessonCat !== "open" || !d || d.loading || $("#my-lessons")) return;
  const fams = d.families.filter(f => f.enough && f.name !== "Unbekannt").slice(0, 6);
  if (!fams.length) return;
  const done = myLessonsDone();
  const el = document.createElement("div");
  el.id = "my-lessons";
  el.innerHTML = `<h3 class="sub">Zu deinen Eröffnungen</h3><p class="dim">Deine häufigste Linie und die Stellungen, in denen du das Buch verlassen oder Fehler gemacht hast. Beim ersten Öffnen prüft Stockfish die Buchzüge (einige Sekunden).</p>` +
    fams.map(f => { const id = "my|" + f.color + "|" + f.name;
      return `<button type="button" class="row lesson" data-mylesson="${f.color}|${esc(f.name)}"><i class="${done[id] ? "win" : "open"}"></i>
      <span>${esc(f.name)} <span class="dim">mit ${f.color === "w" ? "Weiß" : "Schwarz"}</span><small>${f.n} Partien · ${Math.round(f.score * 100)} % der Punkte</small></span>
      <span class="acc">${done[id] ? "erledigt" : ""}</span></button>`; }).join("");
  $("#panel").append(el);
  el.querySelectorAll("[data-mylesson]").forEach(b => b.onclick = () => { const [c, ...n] = b.dataset.mylesson.split("|"); openMyLesson(c, n.join("|")); });
}
async function openMyLesson(color, family) {
  if (view !== "learn") setView("learn");
  const tok = lesson = { L: null, state: "load" };   // Platzhalter, damit die Liste nicht dazwischenfunkt
  $("main").classList.add("noboard");
  $("#panel").innerHTML = `<h2>Deine Eröffnung: ${esc(family)}</h2><p>Stockfish prüft die Buchzüge in deinen Stellungen. Das dauert beim ersten Mal einige Sekunden.</p>`;
  let L;
  try { L = await api("opening_lesson?color=" + color + "&family=" + encodeURIComponent(family)); } catch { $("#panel").innerHTML = `<p>${OFFLINE}</p>`; return; }
  if (view !== "learn" || lesson !== tok) return;
  if (!L || L.none || L.loading) { $("#panel").innerHTML = `<button type="button" class="quiet" id="l-back">← Alle Lektionen</button><p>${L && L.loading ? "Die Eröffnungsliste wird noch geladen. Versuch es gleich nochmal." : "Zu dieser Eröffnung gibt es noch zu wenige Partien für eine Lektion."}</p>`; $("#l-back").onclick = () => lessonsPanel(); lesson = null; return; }
  lessonCat = "open";
  lesson = { L, i: -1, fen: null, state: "intro", wrong: 0, msg: "", hinted: false, errs: [], hints: [] };
  lessonStep(0);
}
function openLesson(id) {
  const L = window.LESSONS.find(x => x.id === id);
  if (!L) return lessonsPanel();
  lessonCat = L.cat;
  lesson = { L, i: -1, fen: null, state: "intro", wrong: 0, msg: "", hinted: false, errs: [], hints: [] };
  lessonStep(0);
}
function lessonStep(i) {
  const z = lesson, s = z.L.steps[i];
  z.i = i; z.state = "ask"; z.wrong = 0; z.hinted = false; z.msg = ""; z.last = null;
  if (s.fen) z.fen = s.fen;
  z.pos = window.lessonPos(z.fen);
  // Stellungen zum Zurückblättern: eigene Eröffnung ab dem ersten Zug, sonst ab der Stellung der Übung
  if (s.moves) { z.hist = lookItems(s.moves); z.fromStart = true; }
  else if (s.fen || !z.hist) { z.hist = [lessonItem(z.pos, null)]; z.fromStart = false; }
  z.color = z.pos.turn;
  board.flip = z.color === "b";
  lessonPanel();
}
const lessonItem = (pos, last) => ({ fen: pos.placement, last, check: pos.check });
function lessonBoard(pos, last, mine) {
  look = null;
  Object.assign(board, { fen: pos.placement, last: last || null, check: pos.check, sel: null, mark: null, arrow: null, bad: null,
    side: mine ? lesson.color : null, legal: mine ? pos.legal : [] });
  draw();
}
function lessonPanel() {
  lookHome();
  const z = lesson, L = z.L, s = L.steps[z.i], end = z.state === "end", ask = z.state === "ask";
  $("main").classList.remove("noboard");
  $("#controls").style.visibility = "visible";
  if (!end) lessonBoard(z.pos, z.last, ask);
  if (z.showArrow) { board.arrow = s.ok[0]; draw(); }
  const cat = (window.LESSON_CATS.find(c => c[0] === L.cat) || [])[1] || "";
  const prac = L.practice === "conv" ? "Konvertieren üben" : L.practice ? "Passende Aufgaben aus deinen Partien" : "";
  $("#panel").innerHTML = `<button type="button" class="quiet" id="l-back">← Alle Lektionen</button>
    <h2 style="margin-top:12px">${esc(L.title)}</h2>
    <p class="dim">${cat} · Übung ${Math.min(z.i + 1, L.steps.length)} von ${L.steps.length}</p>
    <p class="lesson-text">${esc(L.text)}</p>
    ${end ? `<h3 class="good-text">Lektion geschafft!</h3>` : `<h3>${z.color === "w" ? "Weiß" : "Schwarz"} am Zug</h3><p>${esc(s.ask)}</p>`}
    <div role="status">${z.msg}</div>
    ${z.hinted && ask ? `<p class="dim">Tipp: ${esc(s.hint)}</p>` : ""}
    <div class="actions">${end ? `${prac ? `<button type="button" class="primary" id="l-prac">${prac}</button>` : ""}<button type="button"${prac ? "" : ' class="primary"'} id="l-next">Nächste Lektion</button><button type="button" id="l-again">Nochmal</button>`
      : z.state === "ok" ? `<button type="button" class="primary" id="l-go">${z.i + 1 < L.steps.length ? "Weiter" : "Fertig"}</button>`
      : z.state === "ask" ? `<button type="button" id="l-hint"${z.hinted ? " disabled" : ""}>Tipp</button>${z.wrong ? '<button type="button" id="l-show">Lösung zeigen</button>' : ""}` : ""}</div>`;
  $("#l-back").onclick = () => lessonsPanel();
  if ($("#l-hint")) $("#l-hint").onclick = () => { z.hinted = true; if (!z.hints.includes(z.i)) z.hints.push(z.i); lessonPanel(); };
  if ($("#l-show")) $("#l-show").onclick = () => { z.showArrow = true; z.msg = `<p>Die Lösung ist der grüne Pfeil. Spiel ihn auf dem Brett.</p>`; lessonPanel(); };
  if ($("#l-go")) $("#l-go").onclick = () => z.i + 1 < L.steps.length ? lessonStep(z.i + 1) : lessonEnd();
  if ($("#l-again")) $("#l-again").onclick = () => L.my ? openMyLesson(L.color, L.family) : openLesson(L.id);
  if ($("#l-next")) $("#l-next").onclick = () => {
    if (L.my) return lessonsPanel();
    const all = window.LESSONS, done = lessonsDone(), k = all.indexOf(L);
    const nx = all.slice(k + 1).concat(all.slice(0, k)).find(x => !done.includes(x.id)) || all[(k + 1) % all.length];
    openLesson(nx.id);
  };
  if ($("#l-prac")) $("#l-prac").onclick = () => { if (L.practice === "conv") openConv(); else { trainTheme = L.practice; openPuzzle(); } };
}
function lessonEnd() {
  if (lesson.L.my) {   // eigene Eröffnung: nur lokal merken (nicht in der Zahl der festen Lektionen)
    const d = myLessonsDone(); d[lesson.L.id] = Date.now(); localStorage.setItem("myLessonsDone", JSON.stringify(d));
    lesson.state = "end"; lesson.msg = ""; playSound("end"); return lessonPanel();
  }
  const done = lessonsDone();
  if (!done.includes(lesson.L.id)) { done.push(lesson.L.id); localStorage.setItem("lessonsDone", JSON.stringify(done)); }
  api("lesson_done", { id: lesson.L.id, steps: lesson.L.steps.map((_, i) => lesson.errs[i] || 0), hints: lesson.hints }).catch(() => {});   // mit Datum fuers Lernkonto
  lesson.state = "end"; lesson.msg = "";
  playSound("end");
  lessonPanel();
}
const nap = ms => new Promise(r => setTimeout(r, ms));
async function lessonMove(u) {
  const z = lesson;
  if (!z || z.state !== "ask") return;
  const s = z.L.steps[z.i], also = s.also || {}, bad = s.bad || {};
  const after = window.lessonPos(z.fen, u);
  const snd = () => playSound(after.check ? "check" : after.capture ? "capture" : "move"), from = z.fen;
  if (s.ok.includes(u) || also[u]) {
    z.fen = after.fen; z.pos = after; z.last = u; z.hist.push(lessonItem(after, u)); z.showArrow = false;
    z.state = s.reply ? "wait" : "ok";
    z.msg = `<p class="good-text">${esc(also[u] || s.good)}</p>`;
    if (also[u] && s.ok.length) z.msg += `<p class="dim">Am besten passt hier: ${s.ok.map(m => esc(window.lessonPos(from, m).san)).join(", ")}</p>`;
    snd(); lessonPanel();
    if (s.reply) {
      await nap(700);
      if (lesson !== z) return;
      const r = window.lessonPos(z.fen, s.reply);
      z.fen = r.fen; z.pos = r; z.last = s.reply; z.hist.push(lessonItem(r, s.reply)); z.state = "ok";
      playSound(r.check ? "check" : r.capture ? "capture" : "move"); lessonPanel();
    }
    return;
  }
  // falscher Zug: kurz zeigen, dann zurück
  z.wrong++; z.state = "wrong"; z.errs[z.i] = (z.errs[z.i] || 0) + 1;   // D5: Fehler je Schritt
  z.msg = `<p class="bad-text">${esc(bad[u] || (after.stalemate ? "Patt! Der Gegner hat keinen Zug und steht nicht im Schach. Das ist Remis." : "Nicht ganz. Versuch es nochmal."))}</p>`;
  if (!bad[u] && z.wrong >= 1) z.hinted = true;
  lessonBoard(after, u, false); snd();
  $("#panel [role=status]").innerHTML = z.msg;
  await nap(1200);
  if (lesson !== z) return;
  z.state = "ask"; lessonPanel();
}
// ---------- Konvertieren: Gewinnstellung gegen Stockfish in voller Staerke ----------
let trainMode = localStorage.getItem("trainMode") || "tasks", cv = null;
const CONV_LEVELS = [[1000, "Leicht", "ca. 1000"], [1200, "Mittel", "ca. 1200"], [1500, "Schwer", "ca. 1500"], [1800, "Sehr schwer", "ca. 1800"], [3500, "Maximum", "Stockfish voll"]];
let convLevel = +localStorage.getItem("convLevel") || 1200;   // Gegnerstaerke, Standard: wehrhaft, aber schlagbar
async function openConv(id) {
  trainMode = "conv"; localStorage.setItem("trainMode", "conv");
  const skip = cv ? cv.id : "";
  setView("train");
  let z;
  try {
    z = await api("conv?" + (id ? "id=" + encodeURIComponent(id) : "skip=" + encodeURIComponent(skip)));
    if (!z.none) Object.assign(z, await api("position", { moves: z.moves }));
  } catch { $("#panel").innerHTML = `<p>${OFFLINE}</p>`; return; }
  if (view !== "train" || trainMode !== "conv") return;
  if (z.none) {
    cv = null;
    board.fen = START; board.legal = []; board.side = null; names(); draw();
    $("#panel").innerHTML = `<h2>Stellungen werden gebaut ...</h2><p>Stockfish sucht gerade Stellungen, in denen du klar besser stehst. Das dauert beim ersten Mal etwa eine Minute.</p>`;
   
    setTimeout(() => { if (view === "train" && trainMode === "conv" && !cv) openConv(); }, 4000);
    return;
  }
  Object.assign(z, { start: z.moves.length, busy: false, over: null, saved: null, level: convLevel });
  cv = z;
  board.flip = z.color === "b";
  convPanel();
}
function convResult(z) {
  const o = z.over;
  return !o ? null : o.result === "1/2-1/2" ? "draw" : (o.result === "1-0") === (z.color === "w") ? "win" : "loss";
}
function convPanel(msg = "") {
  const z = cv, o = z.over, res = convResult(z), st = z.stats, relook = lookKeep(z);
  const err = o && z.review && z.pick != null ? z.review[z.pick] : null;
  Object.assign(board, { fen: z.fen, last: z.moves.at(-1) || null, check: z.check ? z.turn : null, sel: null, mark: null, arrow: null, bad: null,
    side: o || z.busy ? null : z.color, legal: o || z.busy ? [] : z.legal });
  if (err && err.pos) Object.assign(board, { fen: err.pos.fen, last: z.moves[err.ply - 1] || null, check: err.pos.check ? err.pos.turn : null,
    arrow: err.best, bad: err.uci, mark: { sq: err.uci.slice(2, 4), cls: err.cls } });
  const lvl = CONV_LEVELS.find(l => l[0] === z.level) || CONV_LEVELS[1];
  const bot = ["Bot " + lvl[1], lvl[2]], me = ["Du", ""];
  (z.color === "b") === board.flip ? names(bot, me) : names(me, bot);
  draw();
  const who = z.color === "w" ? "Weiß" : "Schwarz";
  const head = o ? { win: "Gewonnen! Stellung konvertiert.", draw: "Remis. Der Vorteil ist verpufft.", loss: "Verloren." }[res]
    : z.busy ? "Stockfish überlegt ..." : `Du spielst ${who}. Gewinne diese Stellung.`;
  const dots = st.last10.slice().reverse().map(r => `<i class="${r}" title="${{ win: "Gewonnen", draw: "Remis", loss: "Verloren" }[r]}"></i>`).join("");
  $("#panel").innerHTML = `<h2>${head}</h2>
    ${o ? `<div class="dim">${esc(o.reason)}</div>` : ""}
    <p class="dim">${z.mat < -1 ? `Du hast Material geopfert (${z.mat}), dafür starken Angriff` : `Material etwa gleich${z.mat ? ` (${z.mat > 0 ? "+" : ""}${z.mat})` : ""}, aber du hast viel Druck`}: Gewinnchance ${Math.round(z.chance * 100)} %. Nur ein Sieg zählt.</p>
    <h2>Gegner</h2><div class="colors">${CONV_LEVELS.map(([id, t, e]) => `<button type="button" data-cl="${id}" class="${id === z.level ? "on" : ""}" title="${e}">${t}</button>`).join("")}</div>
    ${z.moves.length > z.start && !o ? '<p class="dim">Eine neue Stufe gilt ab der nächsten Stellung.</p>' : ""}
    <div role="status">${msg}</div>
    ${o ? (res === "win" || (sol && sol.z === z) ? "" : convHelp(z))
      : '<p class="dim">So bringst du es nach Hause: Vor jedem Zug prüfen, was bei dir hängt und was er droht. Druck halten statt sofort abtauschen: schwächste gegnerische Figur oder Feld finden, Figuren dorthin bringen, nach jedem Gegenzug neu prüfen.</p>'}
    <div class="actions">${o ? `<button type="button" class="primary" id="cv-next">Nächste Stellung</button>${res === "win" ? "" : '<button type="button" id="cv-sol">Ganze Lösung zeigen</button>'}<button type="button" id="cv-again">Nochmal</button><button type="button" id="cv-ana">Partie analysieren</button>`
      : `<button type="button" id="cv-resign"${z.busy ? " disabled" : ""}>Aufgeben</button><button type="button" id="cv-skip"${z.busy ? " disabled" : ""}>Andere Stellung</button>`}</div>
    <p class="dim">Bisher ${st.won} von ${st.played} Stellungen gewonnen${st.drawn ? `, ${st.drawn} remis` : ""}.${st.busy ? " Neue Stellungen werden gebaut ..." : ""}</p>
    ${dots ? `<div class="convdots">${dots}</div>` : ""}
    ${moveList(z.sans, null)}`;
  markMove(err ? err.ply + 1 : z.moves.length);
  if (!sol) bindMoves(n => lookAt(n));
  relook();
  if (o && z.review) markErrors(z);
 
  document.querySelectorAll("[data-cl]").forEach(b => b.onclick = () => {
    convLevel = +b.dataset.cl; localStorage.setItem("convLevel", convLevel);
    if (z.moves.length === z.start || z.over) z.level = convLevel;
    convPanel();
  });
  if (o) {
    $("#cv-next").onclick = () => openConv();
    $("#cv-again").onclick = () => { stopSolution(false); const id = z.id; z.dead = true; cv = null; openConv(id); };
    if ($("#cv-sol")) $("#cv-sol").onclick = () => showSolution(z);
    if ($("#cv-idea")) $("#cv-idea").onclick = () => showSolution(z, CONV_IDEA);
    document.querySelectorAll("[data-err]").forEach(e => e.onclick = () => pickError(z, +e.dataset.err));
    if ($("#err-back")) $("#err-back").onclick = () => { look = null; z.pick = null; convPanel(); };
    $("#cv-ana").onclick = async () => {
      try {
        if (!z.saved) z.saved = (await api("save", { moves: z.moves, color: z.color, level: z.level, result: o.result })).id;
        openGame(z.saved, z.start);
      } catch { convPanel(`<p>${OFFLINE}</p>`); }
    };
  } else {
    $("#cv-resign").onclick = async () => { z.over = { result: z.color === "w" ? "0-1" : "1-0", reason: "Aufgegeben" }; await convEnd(z); };
    $("#cv-skip").onclick = () => openConv();
  }
}
async function convEnd(z) {
  try { z.stats = await api("conv_result", { id: z.id, result: convResult(z), plies: z.moves.length - z.start }); } catch { /* Ergebnis geht verloren */ }
  if (cv === z && view === "train" && trainMode === "conv") convPanel();
  if (convResult(z) !== "win") convReview(z);
}

// ---------- Konvertieren: nach Niederlage/Remis Idee zeigen und eigene Fehler erklaeren ----------
const CONV_IDEA = 6;   // Halbzuege der Idee-Animation
const convLive = z => cv === z && !z.dead && view === "train" && trainMode === "conv" && z.over;
async function convReview(z) {
  try {
    const r = await api("conv_line", { moves: z.moves.slice(0, z.start) });
    z.line = r.pv; z.plan = r.plan;
  } catch { z.line = null; }
  if (convLive(z) && !sol) z.line && z.line.length && !look ? showSolution(z, CONV_IDEA) : convPanel();
  try { z.review = (await api("conv_review", { moves: z.moves, start: z.start, id: z.id })).mistakes; }
  catch { z.review = []; z.reviewFail = true; }
  if (convLive(z) && !sol) convPanel();
  else if (convLive(z) && sol && sol.done && !look) { sol = null; convPanel(); }
}
function convHelp(z) {
  const idea = z.plan ? `<h2>Die Idee</h2><p>${esc(z.plan)}</p>` : z.line === undefined ? '<p class="dim">Stockfish sucht die Idee ...</p>' : "";
  let errs;
  if (!z.review) errs = '<p class="dim">Stockfish sucht deine Fehler ...</p>';
  else if (z.reviewFail) errs = `<p>${OFFLINE}</p>`;
  else if (!z.review.length) errs = "<p>Keine klaren Fehler gefunden. Der Gewinn ging in kleinen Schritten verloren: Spiel aktiver, bring mehr Figuren zum König.</p>";
  else errs = `<p class="dim">Rot dein Zug, grün der bessere. Klick auf einen Fehler zeigt die Stellung.</p><ol class="cv-errs">${z.review.map((e, i) =>
    `<li data-err="${i}" class="${e.cls}${i === z.pick ? " on" : ""}${e.turn ? " turn" : ""}" tabindex="0">
      <div class="head">${badge(e.cls)}<span class="bad-text">${Math.floor(e.ply / 2) + 1}${e.ply % 2 ? "..." : "."} ${esc(e.san)}</span>
      <span class="dim">statt</span> <span class="good-text">${esc(e.best_san)}</span>${e.turn ? '<span class="turnpt">Hier ging der Sieg verloren</span>' : ""}</div>
      <div><b>${esc(e.tag)}.</b> ${fmtExplain(e.text)}</div>${e.tip ? `<div class="tip"><b>Lerntipp:</b> ${esc(e.tip)}</div>` : ""}
      <div class="dim">Besser: ${esc(e.idea)}. Gewinnchance ${e.before} % → ${e.after} %.</div></li>`).join("")}</ol>
      ${z.pick != null ? '<div class="actions"><button type="button" id="err-back">Zurück zum Partieende</button></div>' : ""}`;
  return `${idea}${z.line && z.line.length ? '<div class="actions"><button type="button" id="cv-idea">Idee zeigen</button></div>' : ""}
    <h2>Deine Fehler</h2>${errs}`;
}
async function pickError(z, i) {
  const e = z.review[i];
  stopSolution(false); look = null;
  if (!e.pos) try { e.pos = await api("position", { moves: z.moves.slice(0, e.ply) }); } catch { return; }
  if (!convLive(z)) return;
  z.pick = z.pick === i ? null : i;
  convPanel();
}
function markErrors(z) {
  z.review.forEach((e, i) => {
    const b = document.querySelector(`.moves button[data-ply="${e.ply + 1}"]`);
    if (!b) return;
    b.classList.add("err", e.cls);
    b.insertAdjacentHTML("afterbegin", badge(e.cls));
    b.onclick = () => pickError(z, i);
  });
}
async function convMove(u) {
  const z = cv;
  if (!z || z.busy || z.over) return;
  z.busy = true;
  board.legal = []; board.last = u; board.sel = null; draw();
  try {
    Object.assign(z, await api("position", { moves: [...z.moves, u] }));
    if (cv === z && view === "train") convPanel();
    if (!z.over) {
      const t0 = performance.now(), r = await api("bot", { moves: z.moves, level: z.level });
      const wait = 400 - (performance.now() - t0);
      if (wait > 0) await new Promise(res => setTimeout(res, wait));   // Zug nicht schlagartig zeigen
      Object.assign(z, r);
    }
  } catch { z.busy = false; if (cv === z && view === "train") convPanel(`<p>${OFFLINE}</p>`); return; }
  z.busy = false;
  if (z.over) return convEnd(z);
  if (cv === z && view === "train" && trainMode === "conv") convPanel();
}

// ---------- Konvertieren: nach Niederlage/Remis die beste Fortsetzung langsam vorspielen ----------
const SOL_STEP = 2000;
let sol = null;
async function showSolution(z, n = 0) {
  stopSolution(false);
  z.pick = null; look = null;
  const me = sol = { z }, base = z.moves.slice(0, z.start);
  const live = () => sol === me && cv === z && !z.dead && view === "train" && trainMode === "conv" && z.over;
  if (!z.line) convPanel('<p>Stockfish rechnet die beste Fortsetzung ... (einige Sekunden)</p>');
  let steps, start;
  try {
    if (!z.line) { const r = await api("conv_line", { moves: base }); z.line = r.pv; z.plan = r.plan; }
    const line = n ? z.line.slice(0, n) : z.line;
    [start, ...steps] = await Promise.all([base, ...line.map((_, i) => [...base, ...line.slice(0, i + 1)])].map(m => api("position", { moves: m })));
  } catch { if (sol === me) { sol = null; convPanel(`<p>${OFFLINE}</p>`); } return; }
  if (!live()) return;
  const sans = steps.length ? steps.at(-1).sans.slice(z.start) : [];
  const num = i => (z.start + i) % 2 === 0 ? `${(z.start + i) / 2 + 1}. ` : i === 0 ? `${(z.start + 1) / 2}... ` : "";
  convPanel(`<p><b>${n ? "Die Idee" : "So hättest du gewinnen können"}</b> (Stockfish spielt beide Seiten):</p>
    ${n && z.plan ? `<p>${esc(z.plan)}</p>` : ""}
    <p class="sol-line">${sans.map((t, i) => `<span data-si="${i}">${num(i)}${esc(t)}</span>`).join(" ")}</p>
    <div class="actions"><button type="button" id="sol-stop">Stopp</button></div>`);
  $("#sol-stop").onclick = () => stopSolution();
  Object.assign(board, { fen: start.fen, last: null, check: start.check ? start.turn : null, arrow: null, sel: null, legal: [], side: null });
  draw();
  me.i = -1; me.line = z.line.slice(0, steps.length);   // Stand fürs Zurückblättern (blaettern.js)
  let before = start.fen;
  for (let i = 0; i < steps.length; i++) {
    await sleep(i ? SOL_STEP : 1200);
    if (!live() || !$("#sol-stop")) return;
    const p = steps[i];
    Object.assign(board, { fen: p.fen, last: z.line[i], check: p.check ? p.turn : null, arrow: null, sel: null });
    draw(); moveSound(before, p); before = p.fen; me.i = i;
    document.querySelectorAll("[data-si]").forEach(e => e.classList.toggle("now", +e.dataset.si === i));
  }
  if (!live()) return;
  if (n) {   // Idee: kurz stehen lassen, dann zurueck zu Idee + Fehlerliste
    await sleep(2500);
    if (live()) { sol = null; convPanel(); }
    return;
  }
  const b = $("#sol-stop");
  if (b) { b.textContent = "Nochmal zeigen"; b.onclick = () => showSolution(z, n); }
  const back = document.createElement("button");
  back.type = "button"; back.textContent = "Zurück"; back.onclick = () => stopSolution();
  if (b) b.after(back);
  sol = { ...me, done: true };
}
function stopSolution(redraw = true) {
  if (!sol) return;
  const z = sol.z;
  sol = null; look = null;
  if (redraw && cv === z && view === "train" && trainMode === "conv") convPanel();   // zurueck zum Partieende
}

async function solve(u) {
  const z = puzzle;
  z.tried = u;
  if (!z.first) z.first = u;   // D3: erster gezogener Zug wird mit dem Ergebnis gespeichert
  z.state = "wait";
  board.legal = []; board.last = u; board.sel = null; draw();
  let ok, after, res;
  try {
    after = await api("position", { moves: [...z.moves, u] });
    if (puzzle === z && view === "train") { board.fen = after.fen; board.last = u; draw(); }  // Figur sichtbar ziehen
    res = await api("try", { moves: z.moves, uci: u, best: z.best, limit: z.limit, played_uci: z.played_uci, avoid: !!z.avoid, step: z.step || 1 });
    ok = res.ok;
  } catch { z.state = "ask"; if (view === "train") trainPanel(`<p>${OFFLINE}</p>`); return; }
  if (puzzle !== z || view !== "train") return;
  if (!ok) await new Promise(r => setTimeout(r, 900));  // falschen Zug kurz stehen lassen
  if (puzzle !== z || view !== "train") return;
  // F7: mehrzuegige Aufgabe. Gegner antwortet, dann ist der naechste eigene Zug dran.
  if (ok && res.next) {
    const nx = res.next;
    let pos;
    try { pos = await api("position", { moves: [...z.moves, u, nx.reply] }); } catch { pos = null; }
    if (pos && puzzle === z && view === "train") {
      const other = u !== z.best ? " Auch dieser Zug ist gut." : "";
      Object.assign(z, { moves: [...z.moves, u, nx.reply], pos, best: nx.best, best_san: nx.best_san, played_uci: null, step: nx.step, state: "ask", hinted: false });
      return trainPanel(`<p class="good-text"><b>Richtig!</b>${other} Der Gegner antwortet <b>${esc(nx.reply_san)}</b>. Finde den nächsten Zug.</p>`);
    }
  }
  if (ok) { z.after = after; z.mine = u; z.pv = res.pv || []; }
  if (ok) return endPuzzle(!z.wrong, `<p class="good-text"><b>Richtig!</b>${u === z.best ? "" : z.avoid ? ` Kein Blunder. Bester Zug wäre ${z.best_san} gewesen.` : " Auch dieser Zug ist gut."}</p>`);
  z.wrong++;
  const own = u === z.played_uci ? " Das ist dein Zug aus der Partie." : "";
  if (!res.reply) { z.state = "ask"; return trainPanel(`<p class="bad-text"><b>Noch nicht.</b>${own}</p>`); }
  z.state = "wrong"; z.miss = res;  // beste Gegnerantwort auf dem Brett zeigen
  trainPanel(`<p class="bad-text"><b>Noch nicht.</b>${own} Der Gegner antwortet <b>${res.reply_san}</b>${res.mate ? ` und setzt in ${res.mate} ${res.mate === 1 ? "Zug" : "Zügen"} matt` : ""}.</p>
    <p>Weiter: ${res.line}</p>${res.mate ? "" : `<p class="dim">Dein Zug kostet etwa ${res.drop} % Gewinnchance.</p>`}`);
}
async function endPuzzle(ok, msg) {
  const z = puzzle;
  z.state = "done";
  if (motif) { motif.n++; if (ok) motif.ok++; }
  const r = await api("rate", { id: z.id, ok, uci: z.first, sec: (Date.now() - z.t0) / 1000, hint: !!z.hinted, shown: !!z.shown }).catch(() => null);
  if (puzzle !== z || view !== "train") return;
  z.msg = msg + (r ? `<p class="dim">${ok ? `Kommt in ${r.days} ${r.days === 1 ? "Tag" : "Tagen"} wieder.` : "Kommt bald noch einmal dran."}</p>` : "");
  trainPanel(z.msg);
  if (z.after && z.pv && z.pv.length) showIdea(z);
}
// ---------- Idee zeigen: nach richtiger Loesung die naechsten Zuege langsam vorspielen ----------
const IDEA_STEP = 1500;
let idea = null;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function showIdea(z) {
  stopIdea();
  const me = idea = { z }, base = [...z.moves, z.mine];
  let steps;
  try { steps = await Promise.all(z.pv.map((_, i) => api("position", { moves: [...base, ...z.pv.slice(0, i + 1)] }))); }
  catch { idea = null; return; }
  const live = () => idea === me && puzzle === z && view === "train" && z.state === "done";
  if (!live()) return;
  ideaButton();
  let before = board.fen;
  for (let i = 0; i < steps.length; i++) {
    await sleep(i ? IDEA_STEP : 900);
    if (!live()) return;
    const p = steps[i];
    Object.assign(board, { fen: p.fen, last: z.pv[i], check: p.check ? p.turn : null, arrow: null, sel: null });
    draw(); moveSound(before, p); before = p.fen; me.i = i;
  }
  await sleep(IDEA_STEP + 500);
  if (live()) stopIdea();
}
function stopIdea() {
  if (!idea) return;
  const z = idea.z;
  idea = null;
  if (puzzle === z && view === "train" && z.state === "done") trainPanel(z.msg);   // zurueck zur Stellung nach deinem Zug
}
function ideaButton() {
  const b = $("#idea");
  if (!b) return;
  b.textContent = idea ? "Stopp" : "Idee nochmal zeigen";
  b.onclick = () => idea ? stopIdea() : showIdea(puzzle);
}
$("#board").addEventListener("pointerdown", e => { if (view === "play" && play && play.at != null && !e.button) { play.at = null; showPlay(); } }, true);   // Klick beim Zurückspulen: zurück zur Partie
$("#board").addEventListener("pointerdown", e => { if (look && !e.button && !e.target.closest("#promo")) return lookHome(); if (idea) stopIdea(); if (sol && !sol.done) stopSolution(); }, true);   // Klick aufs Brett bricht ab

