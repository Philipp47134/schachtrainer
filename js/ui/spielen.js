"use strict";
// Spielen gegen den Trainer-Bot (Uhr, Vormerken, Partieende).
// Normales Skript (kein Modul): alle Dateien unter js/ui/ und app.js teilen sich die globalen Namen.
// Ladereihenfolge steht in js/main.js (UI_FILES).
// ---------- Spielen ----------
function showPlay() {
  evalBar(null);
  if (!play) {
    board.fen = START; board.flip = setup.color === "b"; names(); draw();
    $("#panel").innerHTML = `<h2>Gegner wählen</h2><div class="levels">${levels.map(l => `<button type="button" data-l="${l.id}" class="${l.id === setup.level ? "on" : ""}"><span>${l.name}</span><span class="dim">${l.id === 3500 ? "Maximum" : "ca. " + l.id}</span></button>`).join("")}</div>
      <h2>Deine Farbe</h2><div class="colors">${[["w", "Weiß"], ["r", "Zufall"], ["b", "Schwarz"]].map(([c, t]) => `<button type="button" data-c="${c}" class="${c === setup.color ? "on" : ""}">${t}</button>`).join("")}</div>
      <h2>Bedenkzeit</h2><div class="times">${TIMES.map(([v, t]) => `<button type="button" data-t="${v}" class="${v === setup.time ? "on" : ""}">${t}</button>`).join("")}</div>
      <label class="check"><input type="checkbox" id="trainer"${setup.trainer ? " checked" : ""}><span>Meine Schwächen testen<br><span class="dim">Der Bot baut Drohungen ein, die du oft übersiehst, und lässt dir ab und zu eine Taktik-Chance. Er spielt dadurch etwas stärker.</span></span></label>
      <label class="check"><input type="checkbox" id="checkon"${setup.check ? " checked" : ""}><span>Checkliste vor dem Zug<br><span class="dim">Drei Fragen und dein wichtigster Merksatz stehen neben dem Brett, damit sie zur Gewohnheit werden.</span></span></label>
      ${setup.trainer && setup.focus ? `<p class="dim" id="focus">Schwerpunkt aus deinem Lernkonto: <b>${esc(setup.focusName || setup.focus)}</b> <button type="button" class="quiet" id="nofocus">ohne Schwerpunkt</button></p>` : ""}
      <h2>Versteckte Fehler des Bots</h2><div class="times">${HIDDEN.map(([v, t]) => `<button type="button" data-h="${v}" class="${v === setup.hidden ? "on" : ""}">${t}</button>`).join("")}</div>
      <div class="dim">Ab und zu spielt der Bot einen Zug, der gut aussieht, aber an einer Taktik scheitert. Finde die Widerlegung.</div>
      <h2>Töne</h2><div class="times">${SOUNDS.map(([v, t]) => `<button type="button" data-s="${v}" class="${v === sound.level ? "on" : ""}">${t}</button>`).join("")}</div>
      <label class="check"><input type="checkbox" id="premove"${setup.premove ? " checked" : ""}><span>Premoves<br><span class="dim">Zug vormerken, während der Bot überlegt. Ist er dann legal, wird er sofort gespielt. Rechtsklick oder Klick auf ein leeres Feld löscht ihn.</span></span></label>
      <label class="check"><input type="checkbox" id="botpre"${setup.botPremove ? " checked" : ""}><span>Bot darf vormerken<br><span class="dim">Nur mit Uhr: In Zeitnot (und bei klaren Zurückschlägen im Blitz) merkt der Bot seinen Zug vor und zieht sofort.</span></span></label>
      <button type="button" class="primary" id="start">Partie starten</button>`;
    document.querySelectorAll("[data-s]").forEach(b => b.onclick = () => { setSound(b.dataset.s); showPlay(); });
    $("#checkon").onchange = e => setCheck(e.target.checked);
    $("#premove").onchange = e => { setup.premove = e.target.checked; localStorage.setItem("premove", e.target.checked ? "1" : "0"); };
    $("#botpre").onchange = e => { setup.botPremove = e.target.checked; localStorage.setItem("botPremove", e.target.checked ? "1" : "0"); };
    document.querySelectorAll("[data-t]").forEach(b => b.onclick = () => { setup.time = b.dataset.t; showPlay(); });
    $("#trainer").onchange = e => { setup.trainer = e.target.checked; if (!setup.trainer) setup.focus = ""; showPlay(); };
    if ($("#nofocus")) $("#nofocus").onclick = () => { setup.focus = ""; showPlay(); };
    document.querySelectorAll("[data-h]").forEach(b => b.onclick = () => { setup.hidden = +b.dataset.h; localStorage.setItem("hiddenRate", setup.hidden); showPlay(); });
    document.querySelectorAll("[data-l]").forEach(b => b.onclick = () => { setup.level = +b.dataset.l; showPlay(); });
    document.querySelectorAll("[data-c]").forEach(b => b.onclick = () => { setup.color = b.dataset.c; showPlay(); });
    $("#start").onclick = startGame;
    return;
  }
  const lv = levels.find(l => l.id === play.level), o = play.over;
  board.flip = play.flip;
  const bot = ["Bot " + lv.name, lv.id === 3500 ? "" : lv.id, play.clock && "bot"], me = ["Du", "", play.clock && "me"];
  (play.color === "b") === board.flip ? names(bot, me) : names(me, bot);
  const pre = !o && play.busy && setup.premove && play.turn !== play.color && !play.error;
  if (!pre) play.premove = null;
  if (play.at != null && play.at >= play.moves.length) play.at = null;
  const past = play.at != null;
  Object.assign(board, { fen: play.fen, last: play.moves.at(-1), check: play.check ? play.turn : null, sel: null,
    side: o || (play.busy && !pre) ? null : play.color, legal: o ? [] : pre ? pseudoMoves(play.fen, play.color) : play.busy ? [] : play.legal,
    dots: pre ? window.legalAsIf(play.fen, play.color) : null, pre, premove: play.premove || null });
  if (past) {   // alte Stellung ansehen: nur schauen, nicht ziehen
    const P = window.positionsOf(play.moves.slice(0, play.at)).at(-1);
    Object.assign(board, { fen: P.fen, last: play.moves[play.at - 1] || null, check: P.check ? P.turn : null, side: null, legal: [], dots: null, premove: null });
  }
  draw();
  showClock();
  const text = o ? (o.result === "1/2-1/2" ? "Remis" : (o.result === "1-0") === (play.color === "w") ? "Gewonnen!" : "Verloren") : play.busy ? (pre ? "Der Bot überlegt ... (du kannst vormerken)" : "Der Bot überlegt ...") : "Du bist am Zug";
  const back = past && !o ? `<p class="dim">Du siehst gerade ${plyName(play.at)}. <button type="button" class="quiet" id="live">Zur aktuellen Stellung</button></p>` : "";
  $("#panel").innerHTML = `<p class="result" role="status">${text}</p>${back}${o ? `<div class="dim">${o.reason}</div>${testReport()}${play.review ? ruleBox(play.review) + whyBox(play.review, false) : play.whyWait ? '<p class="dim" id="why-wait">Stockfish analysiert die Partie, gleich steht hier, warum du verloren hast ...</p>' : ""}` : checkBox(play)}${play.error ? `<p>${play.error}</p>` : ""}
    <div class="actions">${o ? `${play.saved ? '<button type="button" class="primary" id="ana">Partie analysieren</button>' : ""}<button type="button" id="new">Neue Partie</button>`
      : `<button type="button" id="snd" title="Töne">Töne: ${SOUNDS.find(x => x[0] === sound.level)[1]}</button><button type="button" id="undo"${play.busy || play.clock || play.moves.length < 2 ? " disabled" : ""}>Zug zurücknehmen</button><button type="button" id="resign"${play.busy ? " disabled" : ""}>${play.moves.length < 2 ? "Abbrechen" : "Aufgeben"}</button>`}</div>${moveList(play.sans, null)}`;
  markMove(past ? play.at : play.moves.length);
  bindMoves(n => { play.at = n >= play.moves.length ? null : n; showPlay(); });
  if ($("#live")) $("#live").onclick = () => { play.at = null; showPlay(); };
  if ($("#ana")) $("#ana").onclick = () => openGame(play.saved, play.review && play.review.why && play.review.why.turn ? play.review.why.turn.ply : 0);
  if (play.review) { bindWhy(play.review); bindRule(play.review); }
  if ($("#new")) $("#new").onclick = () => { play = null; setView("play"); };
  if ($("#undo")) $("#undo").onclick = undo;
  if ($("#snd")) $("#snd").onclick = () => { const i = SOUNDS.findIndex(x => x[0] === sound.level); setSound(SOUNDS[(i + 1) % SOUNDS.length][0]); showPlay(); };
  if ($("#resign")) $("#resign").onclick = () => {
    if (play.moves.length < 2) { play = null; return setView("play"); }
    if (confirm("Wirklich aufgeben?")) finish({ result: play.color === "w" ? "0-1" : "1-0", reason: "Aufgegeben" });
  };
}
const refresh = () => { if (view === "play") showPlay(); };
async function startGame() {
  const color = setup.color === "r" ? "wb"[Math.random() * 2 | 0] : setup.color;
  const [base, inc] = setup.time.split("+").map(Number);
  play = { level: setup.level, color, flip: color === "b", busy: true, moves: [], sans: [], fen: START, turn: "w", legal: [],
    trainer: setup.trainer, focus: setup.trainer ? setup.focus || "" : "", tests: [], hidden: setup.hidden && Math.random() < 1 / setup.hidden ? 14 + (Math.random() * 30 | 0) : 0, clock: setup.time ? { me: base, bot: base, base, inc } : null };
  refresh();
  if (setup.check) loadPlayRule(play);
  try {
    Object.assign(play, await api("position", { moves: [] }));
    if (color === "b") await botMove();
  } catch { if (play) play.error = OFFLINE; }
  if (play) play.busy = false;
  afterBot(play);
}
async function botMove() {
  const p = play, t0 = performance.now(), n = p.moves.length;
  const open = p.tests.find(t => !("verdict" in t));
  const botPre = p.botPre;
  p.botPre = null;
  const d = await api("bot", { moves: p.moves, level: p.level, trainer: p.trainer, focus: p.focus || null, test: open || null,
    hidden: p.hidden && n < 80 ? p.hidden : 0, clock: p.clock && { left: p.clock.bot, inc: p.clock.inc, base: p.clock.base },
    premove: setup.botPremove && p.clock ? botPre : null, ponder: setup.botPremove && !!p.clock });
  const { think, test, verdict, hidden, premove, premoved, ...pos } = d;
  p.botPre = premove || null;
  if (hidden) p.hidden = 0;
  await new Promise(r => setTimeout(r, Math.max(0, (think || 0) * 1000 - (performance.now() - t0))));
  if (p.over) return;
  if (open) open.verdict = verdict;
  if (test) p.tests.push({ ...test, ply: n + 1 });
  if (p.clock && n) p.clock.bot += p.clock.inc;
  const fen = p.fen;
  Object.assign(p, pos);
  moveSound(fen, p);
}
// Uhr: laeuft ab dem ersten Zug
const fmt = s => s < 10 ? num(Math.max(0, s)) : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
function showClock() {
  if (!play || !play.clock || view !== "play") return;
  const run = play.over || !play.moves.length ? "" : play.turn === play.color ? "me" : "bot";
  document.querySelectorAll("[data-clock]").forEach(e => {
    const k = e.dataset.clock, s = play.clock[k];
    e.textContent = fmt(s);
    e.classList.toggle("run", k === run);
    e.classList.toggle("low", k === run && s < Math.min(20, play.clock.base / 10));
  });
}
let tick = performance.now();
setInterval(() => {
  const now = performance.now(), dt = (now - tick) / 1000, p = play;
  tick = now;
  if (!p || !p.clock || p.over || !p.moves.length) return;
  const k = p.turn === p.color ? "me" : "bot";
  p.clock[k] -= dt;
  if (p.clock[k] <= 0) {
    p.clock[k] = 0;
    const winner = k === "me" ? (p.color === "w" ? "b" : "w") : p.color;
    const bare = Object.values(parseFen(p.fen)).filter(x => x[0] === winner).length === 1;
    finish({ result: bare ? "1/2-1/2" : winner === "w" ? "1-0" : "0-1", reason: bare ? "Zeit abgelaufen, aber kein Mattmaterial" : k === "me" ? "Deine Zeit ist abgelaufen" : "Die Zeit des Bots ist abgelaufen" });
  }
  showClock();
}, 100);
function testReport() {
  const t = play.tests.filter(x => x.verdict === "pass" || x.verdict === "fail");
  if (!play.trainer) return "";
  if (!t.length) return "<p>In dieser Partie kam keine passende Drohung zu deinen Schwächen vor.</p>";
  return `<p>Der Bot hat dich ${t.length}-mal getestet:</p><table>${t.map(x => `<tr><td>Zug ${Math.ceil(x.ply / 2)}: ${THEME[x.theme]}</td><td class="${x.verdict === "pass" ? "good-text" : "bad-text"}">${x.verdict === "pass" ? "Gesehen" : "Übersehen"}</td></tr>`).join("")}</table>`;
}
async function playMove(u) {
  const p = play, before = { ...p };
  p.busy = true; p.error = "";
  board.legal = [];
  try {
    const d = await api("position", { moves: [...p.moves, u] });
    if (p.over) return;
    if (p.clock && p.moves.length) p.clock.me += p.clock.inc;
    const fen = p.fen;
    Object.assign(p, d);
    moveSound(fen, p);
    if (p.over) p.tests.filter(t => !("verdict" in t)).forEach(t => { t.verdict = p.over.result === "1/2-1/2" || t.kind === "chance" ? null : "pass"; });
    refresh();
    if (!p.over) await botMove();
  } catch {
    Object.assign(p, before, { over: p.over, error: OFFLINE });
  }
  p.busy = false;
  if (p.over) return finish(p.over);
  afterBot(p);
}
// Vorgemerkten Zug ausfuehren, wenn er jetzt legal ist, sonst verwerfen
function afterBot(p) {
  const u = p && p.premove;
  if (p) p.premove = null;
  refresh();
  if (u && p === play && !p.over && !p.busy && p.turn === p.color && p.legal.includes(u)) playMove(u);
}
function setPremove(u) {
  if (!play || !board.pre) return;
  play.premove = board.premove = u;
  board.sel = null;
  draw();
}
function clearPremove() {
  if (play) play.premove = null;
  board.premove = null;
  draw();
}
// Moegliche Vormerk-Zuege: alle Zuege nach Gangart der Figur, ohne Ruecksicht auf andere Figuren
// (die Stellung aendert sich ja noch). Umwandlung immer in eine Dame.
function pseudoMoves(fen, color) {
  const pcs = parseFen(fen), out = [], F = "abcdefgh";
  const sq = (f, r) => f >= 0 && f < 8 && r >= 1 && r <= 8 ? F[f] + r : null;
  for (const s in pcs) {
    if (pcs[s][0] !== color) continue;
    const t = pcs[s][1], f = F.indexOf(s[0]), r = +s[1], dir = color === "w" ? 1 : -1, last = color === "w" ? 8 : 1;
    const add = to => { if (to && to !== s) out.push(s + to + (t === "P" && +to[1] === last ? "q" : "")); };
    const ray = ds => ds.forEach(([a, b]) => { for (let k = 1; k < 8; k++) add(sq(f + a * k, r + b * k)); });
    if (t === "N") [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]].forEach(([a, b]) => add(sq(f + a, r + b)));
    if (t === "B" || t === "Q") ray([[1, 1], [1, -1], [-1, 1], [-1, -1]]);
    if (t === "R" || t === "Q") ray([[1, 0], [-1, 0], [0, 1], [0, -1]]);
    if (t === "K") {
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (a || b) add(sq(f + a, r + b));
      const home = color === "w" ? 1 : 8;
      if (s === "e" + home) {
        if (pcs["h" + home] === color + "R") add("g" + home);
        if (pcs["a" + home] === color + "R") add("c" + home);
      }
    }
    if (t === "P") {
      add(sq(f, r + dir));
      if (r === (color === "w" ? 2 : 7)) add(sq(f, r + 2 * dir));
      add(sq(f - 1, r + dir)); add(sq(f + 1, r + dir));
    }
  }
  return [...new Set(out)];
}
async function undo() {
  play.busy = true;
  try {
    Object.assign(play, await api("position", { moves: play.moves.slice(0, -2) }));
    play.tests = play.tests.filter(t => t.ply <= play.moves.length);
    const t = play.tests.at(-1);
    if (t && t.ply === play.moves.length) delete t.verdict;
  } catch { play.error = "Das hat nicht geklappt."; }
  play.busy = false;
  refresh();
}
async function finish(over) {
  const p = play;
  if (p.done) return;
  p.done = true;
  p.over = over;
  p.premove = null;
  playSound("end");
  refresh();
  if (over.result !== "1/2-1/2" && (over.result === "1-0") !== (p.color === "w") && p.moves.length >= 4) p.whyWait = true;
  try { p.saved = (await api("save", { moves: p.moves, color: p.color, level: p.level, result: over.result, reason: over.reason, tests: p.tests.map(({ theme, verdict, ply }) => ({ theme, verdict: verdict ?? null, ply })) })).id; loadGames(); poll(); }
  catch { p.error = "Die Partie konnte nicht gespeichert werden."; }
  refresh();
}

