"use strict";
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";
const STAR = '<svg viewBox="0 0 24 24"><path d="M12 1l3.2 7.3 7.8.8-5.900 5.200 1.700 7.700L12 18l-6.800 4 1.700-7.700L1 9.100l7.800-.8z"/></svg>';
const THUMB = '<svg viewBox="0 0 24 24"><path d="M1 10h5v12H1zM8 10l5-9c2 0 3 1.500 2.600 3.500L14.800 9H21c1.500 0 2.300 1.200 2 2.500l-2 8.500c-.3 1.200-1.200 2-2.500 2H8z"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24"><path d="M9 21L1 13l3.200-3.200L9 14.600 19.800 3.800 23 7z"/></svg>';
const CROSS = '<svg viewBox="0 0 24 24"><path d="M5 2l7 7 7-7 3 3-7 7 7 7-3 3-7-7-7 7-3-3 7-7-7-7z"/></svg>';
const CLS = {
  brilliant: ["!!", "Brillant"], great: ["!", "Großartig"], best: [STAR, "Bester Zug"],
  excellent: [THUMB, "Exzellent"], good: [CHECK, "Gut"], inaccuracy: ["?!", "Ungenauigkeit"],
  mistake: ["?", "Fehler"], miss: [CROSS, "Verpasst"], blunder: ["??", "Patzer"],
};
const BAD = ["mistake", "miss", "blunder"];
const TC = { bullet: "Bullet", blitz: "Blitz", rapid: "Rapid", daily: "Täglich", bot: "Bot" };
const badge = c => `<span class="badge ${c}" title="${CLS[c][1]}">${CLS[c][0]}</span>`;

async function api(path, body) {
  const d = await window.BACKEND.call(path, body === undefined ? undefined : JSON.parse(JSON.stringify(body)));
  return d === undefined ? d : JSON.parse(JSON.stringify(d));
}

// ---------- Brett ----------
let held = null;   // gehaltene Figur, siehe keepHeld()
const board = { fen: START, flip: false, last: null, check: null, arrow: null, bad: null, mark: null, legal: [], side: null, sel: null };
const xy = sq => {
  const f = sq.charCodeAt(0) - 97, r = +sq[1] - 1;
  return board.flip ? [7 - f, r] : [f, 7 - r];
};
const put = (el, sq) => { const [x, y] = xy(sq); el.style.left = x * 12.5 + "%"; el.style.top = y * 12.5 + "%"; return el; };
function parseFen(fen) {
  const out = {};
  fen.split("/").forEach((row, i) => {
    let f = 0;
    for (const c of row) {
      if (+c) f += +c;
      else { out["abcdefgh"[f] + (8 - i)] = (c < "a" ? "w" : "b") + c.toUpperCase(); f++; }
    }
  });
  return out;
}
function draw() {
  const el = $("#board"), pcs = parseFen(board.fen);
  el.innerHTML = "";
  el.classList.toggle("live", !!board.side);
  if (held && board.side && (pcs[held.sq] || "")[0] === board.side) board.sel = held.sq;   // gehaltene Figur bleibt ausgewählt
  const add = (cls, sq) => { const d = document.createElement("div"); d.className = cls; el.append(put(d, sq)); return d; };
  for (let i = 0; i < 8; i++) {
    add("coord", (board.flip ? "h" : "a") + (i + 1)).textContent = i + 1;
    add("coord file", "abcdefgh"[i] + (board.flip ? 8 : 1)).textContent = "abcdefgh"[i];
  }
  if (board.last) { add("hl", board.last.slice(0, 2)); add("hl", board.last.slice(2, 4)); }
  if (board.premove) { add("pre", board.premove.slice(0, 2)); add("pre", board.premove.slice(2, 4)); }
  if (board.sel) {
    add("hl", board.sel);
    new Set((board.dots || board.legal).filter(m => m.startsWith(board.sel)).map(m => m.slice(2, 4)))
      .forEach(t => add("dot" + (pcs[t] ? " cap" : ""), t));
  }
  if (board.check) for (const s in pcs) if (pcs[s] === board.check + "K") add("chk", s);
  userSquares(el);
  for (const s in pcs) {
    const d = add("pc" + (pcs[s][0] === board.side ? " mine" : ""), s);
    d.dataset.sq = s;
    d.style.backgroundImage = `url("${pieceUrl(pcs[s])}")`;
  }
  // gruen = bester Zug, rot (board.bad) = eigener Fehlerzug
  for (const [u, col, id] of [[board.bad, "#d1322b", "ahb"], [board.arrow, "#5c8f2e", "ah"]]) {
    if (!u) continue;
    const [a, b] = [xy(u.slice(0, 2)), xy(u.slice(2, 4))].map(p => p.map(v => v + .5));
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), k = (len - .38) / len;
    el.insertAdjacentHTML("beforeend", `<svg class="arrows" viewBox="0 0 8 8"><defs><marker id="${id}" markerWidth="3" markerHeight="3" refX="1" refY="1.5" orient="auto"><path d="M0 0L3 1.5L0 3z" fill="${col}"/></marker></defs><line x1="${a[0]}" y1="${a[1]}" x2="${a[0] + (b[0] - a[0]) * k}" y2="${a[1] + (b[1] - a[1]) * k}" stroke="${col}" stroke-width=".16" opacity=".88" marker-end="url(#${id})"/></svg>`);
  }
  userArrows(el);
  keepHeld(el, pcs);
  if (board.mark) {
    const [x, y] = xy(board.mark.sq), d = document.createElement("div");
    d.className = "mark badge " + board.mark.cls;
    d.innerHTML = CLS[board.mark.cls][0];
    d.style.left = Math.min(x + .72, 7.56) * 12.5 + "%";
    d.style.top = Math.max(y - .14, .02) * 12.5 + "%";
    el.append(d);
  }
  showMaterial();
}
// ---------- Materialanzeige: geschlagene Figuren und Vorteil (+3) ----------
const MAT_V = { P: 1, N: 3, B: 3, R: 5, Q: 9 }, MAT_N = { P: 8, N: 2, B: 2, R: 2, Q: 1 };
function showMaterial() {
  const pcs = Object.values(parseFen(board.fen)), cnt = { w: {}, b: {} }, sum = { w: 0, b: 0 };
  for (const p of pcs) if (MAT_V[p[1]]) { cnt[p[0]][p[1]] = (cnt[p[0]][p[1]] || 0) + 1; sum[p[0]] += MAT_V[p[1]]; }
  // c = Seite, die geschlagen hat: zeigt die fehlenden Figuren des Gegners
  const html = c => {
    const o = c === "w" ? "b" : "w", d = sum[c] - sum[o];
    let h = "";
    for (const t of ["P", "N", "B", "R", "Q"]) {
      const n = Math.max(0, MAT_N[t] - (cnt[o][t] || 0));
      if (n) h += `<span class="grp">${`<i style="background-image:url(&quot;${pieceUrl(o + t)}&quot;)"></i>`.repeat(n)}</span>`;
    }
    return h + (d > 0 ? `<em>+${d}</em>` : "");
  };
  const top = board.flip ? "w" : "b";
  for (const [id, c] of [["#p-top", top], ["#p-bottom", top === "w" ? "b" : "w"]]) {
    const el = $(id);
    if (!el) continue;
    let m = el.querySelector(".mat");
    if (!m) { m = document.createElement("span"); m.className = "mat"; el.insertBefore(m, el.querySelector(".clock")); }
    m.innerHTML = html(c);
    m.title = "Geschlagene Figuren";
  }
}
// ---------- Eigene Pfeile und Felder (Rechtsklick wie auf chess.com) ----------
// Rechtsklick ziehen + loslassen = Pfeil, Rechtsklick auf ein Feld = Feld einfärben, nochmal dasselbe = weg.
// Farbe wie auf chess.com: normal Pfeil orange / Feld rot, Shift = grün, Alt = blau, Strg = Pfeil rot / Feld orange.
// Linksklick aufs Brett löscht alles.
// Felder: Farbschicht mit 80 % Deckkraft, daher wirkt dieselbe Farbe auf hellen und dunklen Feldern leicht anders.
const PEN = { o: "255,170,0", r: "235,97,80", g: "172,206,89", b: "82,176,220" };
const PEN_ARROW = { o: "255,170,0", r: "248,85,63", g: "159,207,63", b: "72,193,249" };
let drawn = [], drawing = null, drawnFen = null;
const penColor = (e, square) => e.shiftKey ? "g" : e.altKey ? "b" : e.ctrlKey || e.metaKey ? (square ? "o" : "r") : (square ? "r" : "o");
function userSquares(el) {
  if (board.fen !== drawnFen) { drawn = []; drawnFen = board.fen; }   // neue Stellung: Zeichnungen weg
  for (const d of drawn) if (d.from === d.to) {
    const s = document.createElement("div");
    s.className = "uhl";
    s.style.background = `rgba(${PEN[d.color]},.8)`;
    el.append(put(s, d.from));
  }
}
// Pfeil als Linienzug: Springerzüge mit rechtem Winkel (erst die lange Seite, dann die kurze).
function arrowShape(from, to) {
  const [a, b] = [xy(from), xy(to)].map(p => p.map(v => v + .5));
  const dx = b[0] - a[0], dy = b[1] - a[1], pts = [a];
  if (Math.abs(dx) * Math.abs(dy) === 2) pts.push(Math.abs(dx) > Math.abs(dy) ? [b[0], a[1]] : [a[0], b[1]]);
  pts.push(b);
  // Anfang etwas vom Mittelpunkt weg Richtung Ziel, Spitze genau in der Mitte des Zielfelds
  const W = .22, HW = .5, HL = .38, START = .36;
  const dir = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; };
  const u0 = dir(pts[0], pts[1]);
  pts[0] = [pts[0][0] + u0[0] * START, pts[0][1] + u0[1] * START];
  const n = pts.length, u = dir(pts[n - 2], pts[n - 1]), tip = pts[n - 1];
  const base = [tip[0] - u[0] * HL, tip[1] - u[1] * HL];
  const line = [...pts.slice(0, -1), [base[0] + u[0] * .02, base[1] + u[1] * .02]];
  const head = [[base[0] - u[1] * HW / 2, base[1] + u[0] * HW / 2], tip, [base[0] + u[1] * HW / 2, base[1] - u[0] * HW / 2]];
  const f = p => p.map(v => +v.toFixed(3)).join(",");
  return { line: line.map(f).join(" "), head: head.map(f).join(" "), W };
}
function userArrows(el) {
  const arrows = drawn.filter(d => d.from !== d.to);
  if (!arrows.length) return;
  let svg = '<svg class="arrows user" viewBox="0 0 8 8">';
  for (const d of arrows) {
    const s = arrowShape(d.from, d.to), c = `rgb(${PEN_ARROW[d.color]})`;
    // Gruppen-Deckkraft: Schaft und Spitze überlappen ohne dunkle Stelle
    svg += `<g opacity=".72"><polyline points="${s.line}" fill="none" stroke="${c}" stroke-width="${s.W}" stroke-linejoin="miter" stroke-linecap="butt"/><polygon points="${s.head}" fill="${c}"/></g>`;
  }
  el.insertAdjacentHTML("beforeend", svg + "</svg>");
}
$("#board").addEventListener("contextmenu", e => e.preventDefault());
$("#board").addEventListener("pointerdown", e => {
  if (e.target.closest("#promo")) return;
  if (e.button === 0) { if (drawn.length) { drawn = []; if (!board.side || !board.legal.length) draw(); } return; }
  if (e.button !== 2) return;
  e.preventDefault();
  if (board.premove) clearPremove();
  const from = squareAt(e);
  if (!from) return;
  drawing = { from };
  // Der Pfeil erscheint erst beim Loslassen der Maustaste.
  const end = ev => {
    removeEventListener("pointerup", end);
    removeEventListener("pointercancel", end);
    const st = drawing;
    drawing = null;
    if (ev.type !== "pointerup" || !st) return;
    const to = squareAt(ev);
    if (!to) return;
    const d = { from: st.from, to, color: penColor(ev, st.from === to) };
    const i = drawn.findIndex(x => x.from === d.from && x.to === d.to);
    if (i < 0) drawn.push(d);
    else if (drawn[i].color === d.color) drawn.splice(i, 1);
    else drawn[i] = d;
    draw();
  };
  addEventListener("pointerup", end);
  addEventListener("pointercancel", end);
});
function squareAt(e) {
  const r = $("#board").getBoundingClientRect();
  let x = Math.floor((e.clientX - r.left) / r.width * 8), y = Math.floor((e.clientY - r.top) / r.height * 8);
  if (x < 0 || y < 0 || x > 7 || y > 7) return null;
  if (board.flip) { x = 7 - x; y = 7 - y; }
  return "abcdefgh"[x] + (8 - y);
}
async function tryMove(from, to) {
  const c = board.legal.filter(m => m.startsWith(from + to));
  if (!c.length) return false;
  board.sel = null;
  if (c.length === 1) { onMove(c[0]); return true; }
  draw();
  const p = document.createElement("div");
  p.id = "promo";
  for (const [k, n] of [["q", "Dame"], ["r", "Turm"], ["b", "Läufer"], ["n", "Springer"]]) {
    const b = document.createElement("button");
    b.type = "button"; b.ariaLabel = n;
    b.style.backgroundImage = `url("${pieceUrl(board.side + k.toUpperCase())}")`;
    b.onclick = () => onMove(from + to + k);
    p.append(b);
  }
  $("#board").append(p);
  return true;
}
// Gehaltene Figur (linke Maustaste gedrückt). Bleibt gehalten, auch wenn der Bot inzwischen zieht
// und das Brett neu gezeichnet wird: draw() setzt sie wieder an die Mausposition.
function keepHeld(el, pcs) {
  if (!held) return;
  if (!board.side || (pcs[held.sq] || "")[0] !== board.side) { held.lost = true; return; }   // Figur geschlagen o. Ä.
  held.lost = false;
  if (!held.moved) return;
  const pc = el.querySelector(`.pc[data-sq="${held.sq}"]`);
  if (pc) { pc.classList.add("drag"); pc.style.left = held.x + "px"; pc.style.top = held.y + "px"; }
}
$("#board").addEventListener("pointerdown", e => {
  if (e.target.closest("#promo") || !board.side || !board.legal.length || e.button) return;
  e.preventDefault();
  const sq = squareAt(e), mine = (parseFen(board.fen)[sq] || "")[0] === board.side;
  if (board.sel && board.sel !== sq && !(board.pre && mine) && board.legal.some(m => m.startsWith(board.sel + sq))) return tryMove(board.sel, sq);
  if (!mine) { board.sel = null; if (board.premove) clearPremove(); return draw(); }
  const again = board.sel === sq;
  board.sel = sq;
  held = { sq, moved: false, x: 0, y: 0, t0: performance.now() };
  draw();
  const move = ev => {
    if (!held) return;
    if (!held.moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 5) return;
    held.moved = true;
    const r = $("#board").getBoundingClientRect(), s = r.width / 8;
    held.x = ev.clientX - r.left - s / 2;
    held.y = ev.clientY - r.top - s / 2;
    const pc = $(`#board .pc[data-sq="${sq}"]`);
    if (!pc || held.lost) return;
    pc.classList.add("drag");
    pc.style.left = held.x + "px";
    pc.style.top = held.y + "px";
  };
  const end = ev => {
    removeEventListener("pointermove", move);
    removeEventListener("pointerup", end);
    removeEventListener("pointercancel", end);
    const h = held;
    held = null;
    if (!h || h.lost || !board.side || (parseFen(board.fen)[sq] || "")[0] !== board.side) return draw();
    // kurzer Klick: Figur bleibt ausgewählt (Punkte sichtbar); gedrückt gehalten und losgelassen: Punkte weg
    if (!h.moved) { if (again || performance.now() - h.t0 >= 350) { board.sel = null; draw(); } return; }
    const to = ev.type === "pointerup" && squareAt(ev);
    if (!to || !board.legal.some(m => m.startsWith(sq + to))) { board.sel = null; return draw(); }
    tryMove(sq, to);
  };
  addEventListener("pointermove", move);
  addEventListener("pointerup", end);
  addEventListener("pointercancel", end);
});

// ---------- Töne (kurz und leise, ohne Dateien) ----------
const SOUNDS = [["off", "Aus"], ["quiet", "Leise"], ["normal", "Normal"]];
const sound = { level: localStorage.getItem("sound") || "quiet", ctx: null };
sound.vol = +(localStorage.getItem("soundVol") || (sound.level === "normal" ? 80 : 35));
function setSound(v) {
  if (v === "on") v = sound.vol >= 60 ? "normal" : "quiet";
  else if (v !== "off") { sound.vol = v === "normal" ? 80 : 35; localStorage.setItem("soundVol", sound.vol); }
  sound.level = v; localStorage.setItem("sound", v); if (v !== "off") playSound("move");
}
function playSound(kind) {
  const vol = sound.level === "off" ? 0 : .31 * sound.vol / 100;
  if (!vol) return;
  try {
    const ctx = sound.ctx ||= new AudioContext();
    if (ctx.state === "suspended") ctx.resume();
    const now = ctx.currentTime;
    const knock = (at, freq, len, v) => {          // Holzklack: gefiltertes Rauschen
      const n = ctx.createBufferSource(), buf = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 4;
      n.buffer = buf;
      const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = freq; f.Q.value = 1.2;
      const g = ctx.createGain(); g.gain.value = v * 3;
      n.connect(f).connect(g).connect(ctx.destination);
      n.start(now + at);
    };
    const tone = (at, freq, len, v) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.value = freq;
      g.gain.setValueAtTime(0, now + at);
      g.gain.linearRampToValueAtTime(v, now + at + .01);
      g.gain.exponentialRampToValueAtTime(.0001, now + at + len);
      o.connect(g).connect(ctx.destination);
      o.start(now + at); o.stop(now + at + len + .02);
    };
    if (kind === "move") knock(0, 1500, .06, vol);
    else if (kind === "capture") { knock(0, 900, .09, vol * 1.3); knock(.045, 1300, .06, vol * .8); }
    else if (kind === "check") { knock(0, 1500, .06, vol); tone(.02, 880, .12, vol * .5); }
    else if (kind === "end") [523, 659, 784].forEach((f, i) => tone(i * .11, f, .35, vol * .45));
  } catch { /* ohne Ton weiter */ }
}
function moveSound(fenBefore, pos) {
  if (pos.over) return;                            // das Partieende hat einen eigenen Ton
  const n = f => Object.keys(parseFen(f)).length;
  playSound(pos.check ? "check" : n(pos.fen) < n(fenBefore) ? "capture" : "move");
}


// ---------- Einstellungen: Figuren, Brett (EINSTELLUNGEN-PATCH) ----------
const PIECE_SETS = [["standard", "Lichess Standard"], ["cardinal", "Cardinal"], ["maestro", "Maestro"],
  ["merida", "Merida"], ["alpha", "Alpha"], ["california", "California"], ["staunty", "Staunty"], ["leipzig", "Leipzig"], ["gioco", "Gioco"]];
const BOARDS = [["blue", "Blaugrau", "#e6e2d6", "#7593a1", "#3d515c"], ["brown", "Lichess Braun", "#f0d9b5", "#b58863", "#6e4f33"],
  ["lblue", "Lichess Blau", "#dee3e6", "#8ca2ad", "#465a64"], ["green", "Grün", "#ebecd0", "#739552", "#4b6334"],
  ["wood", "Holz", "#e3c597", "#a26d3d", "#5e3b1d"], ["grey", "Grau", "#dcdcdc", "#a0a0a0", "#555"], ["purple", "Lila", "#efefef", "#8877b7", "#4e4475"]];
let pieceSet = localStorage.getItem("pieceSet") || "standard";
if (window.CUSTOM_PIECES) PIECE_SETS.unshift(["custom", "Eigener Satz"]);
if (!PIECE_SETS.some(p => p[0] === pieceSet)) pieceSet = "standard";
const setUrl = (id, code) => id === "custom" && window.CUSTOM_PIECES ? window.CUSTOM_PIECES[code] : `pieces/${id}/${code}.svg`;
const pieceUrl = code => setUrl(pieceSet, code);
function applyBoard() {
  const b = BOARDS.find(x => x[0] === localStorage.getItem("boardTheme")) || BOARDS[0], st = document.documentElement.style;
  st.setProperty("--light", b[2]); st.setProperty("--dark", b[3]); st.setProperty("--coord", b[4]);
}
applyBoard();

// ---------- Zustand ----------
let view = "games", games = [], levels = [], review = null, ply = 0, showBest = false;
let filter = { tc: "", res: "" }, shown = 60;
let play = null, setup = { level: 800, color: "w", time: "", trainer: true };
// Versteckte Fehler: etwa jede n-te Partie baut der Bot einmal einen Fehler mit Taktik-Haken ein (0 = aus)
const HIDDEN = [[0, "Aus"], [8, "Selten"], [6, "Ab und zu"], [4, "Öfter"]];
setup.hidden = +(localStorage.getItem("hiddenRate") ?? 6);
setup.premove = localStorage.getItem("premove") !== "0";
setup.botPremove = localStorage.getItem("botPremove") !== "0";
let puzzle = null, trainTheme = "", profile = null, collapseData = null, weakSub = "", whyStats = null, konto = null, kontoTheme = "";
const TIMES = [["", "Ohne"], ["60+0", "1 Min"], ["180+0", "3 Min"], ["180+2", "3 + 2"], ["300+0", "5 Min"], ["600+0", "10 Min"], ["900+10", "15 + 10"], ["1800+0", "30 Min"]];
const THEME = { king: "Angriff auf deinen König", diag: "Weite Diagonale", fork: "Gabel", hang: "Angegriffene Figur" };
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

// Reiter: 6 Knöpfe oben, darunter Unterknöpfe für Üben und Mein Stand
const TAB_OF = { review: "games", learn: "train", goal: "stand", weak: "stand", prog: "stand" };
const SUBNAV = {
  train: [["tasks", "Aufgaben"], ["conv", "Konvertieren"], ["learn", "Lektionen"]],
  stand: [["goal", "Ziel"], ["weak", "Schwächen"], ["prog", "Fortschritt"]],
};
let lastPractice = localStorage.getItem("lastPractice") || "train", lastStand = localStorage.getItem("lastStand") || "goal";
function openTrain() {
  trainTheme = "";
  if (trainMode !== "conv") return openPuzzle();
  if (cv && !cv.over) { setView("train"); convPanel(); } else openConv();
}
function subnav() {
  const tab = TAB_OF[view] || view, el = $("#subnav"), items = SUBNAV[tab];
  el.hidden = !items;
  if (!items) { el.innerHTML = ""; return; }
  const cur = tab === "train" ? (view === "learn" ? "learn" : trainMode) : view;
  el.innerHTML = items.map(([k, t]) => `<button type="button" data-sub="${k}" class="${k === cur ? "on" : ""}">${t}</button>`).join("");
  el.querySelectorAll("[data-sub]").forEach(b => b.onclick = () => {
    const k = b.dataset.sub;
    if (k === "learn") return setView("learn");
    if (k === "tasks" || k === "conv") {
      if (view === "train" && k === trainMode) return;
      trainTheme = "";
      if (k === "conv") { trainMode = "conv"; return openTrain(); }
      return openPuzzle();
    }
    if (k === "weak") weakSub = "";
    setView(k);
  });
}
// Brett in Grundstellung, ohne Namen und Bewertung (für Ansichten ohne Partie)
function blankBoard() { board.fen = START; board.flip = false; names(); evalBar(null); draw(); }
function setView(v) {
  view = v; idea = null;
  const tab = TAB_OF[v] || v;
  for (const t of ["today", "games", "play", "train", "stand", "set"]) $("#tab-" + t).classList.toggle("on", t === tab);
  if (v === "learn" || v === "train") localStorage.setItem("lastPractice", lastPractice = v);
  if (tab === "stand") localStorage.setItem("lastStand", lastStand = v);
  subnav();
  Object.assign(board, { arrow: null, mark: null, last: null, check: null, legal: [], dots: null, side: null, sel: null });
  if (v === "games") { blankBoard(); listPanel(); }
  if (v === "play") showPlay();
  if (v === "weak") { blankBoard(); loadProfile(); }
  if (v === "train") { names(); evalBar(null); draw(); }
  $("main").classList.toggle("wide", v === "prog" || v === "goal" || v === "today");
  $("main").classList.toggle("noboard", v === "games" || v === "weak" || v === "set" || v === "goal" || v === "today");
  if (v === "prog") loadProgress();
  if (v === "today") { blankBoard(); loadToday(); }
  if (v === "goal") { blankBoard(); loadGoal(); }
  if (v === "learn") { blankBoard(); lessonsPanel(); }
  if (v === "set") { blankBoard(); settingsPanel(); }
  $("#controls").classList.toggle("play", v !== "review" && v !== "play");
  $("#controls").style.visibility = v === "learn" || v === "games" || v === "weak" || v === "prog" || v === "set" || v === "goal" || v === "today" ? "hidden" : "visible";
}

// ---------- Partienliste ----------
async function loadGames() { games = await api("games"); if (view === "games") listPanel(); }
function listPanel() {
  const f = games.filter(g => (!filter.tc || g.time_class === filter.tc) && (!filter.res || outcomeOf(g) === filter.res));
  const opt = (v, t, cur) => `<option value="${v}"${v === cur ? " selected" : ""}>${t}</option>`;
  const top = $("#panel").scrollTop;
  $("#panel").innerHTML = `<h2>${f.length} Partien</h2>
    <div class="filters"><select id="f-tc" aria-label="Spielart">${opt("", "Alle Spielarten", filter.tc)}${Object.entries(TC).map(([k, t]) => opt(k, t, filter.tc)).join("")}</select>
    <select id="f-res" aria-label="Ergebnis">${opt("", "Alle Ergebnisse", filter.res)}${opt("win", "Gewonnen", filter.res)}${opt("loss", "Verloren", filter.res)}${opt("draw", "Remis", filter.res)}</select></div>
    ${f.slice(0, shown).map(g => {
      const [opp, elo, acc] = g.me_white ? [g.black, g.black_elo, g.aw] : [g.white, g.white_elo, g.ab];
      const o = outcomeOf(g), d = new Date(g.end_time * 1000);
      return `<button type="button" class="row" data-id="${esc(g.id)}"><i class="${o}" title="${{ win: "Gewonnen", loss: "Verloren", draw: "Remis" }[o]}"></i>
        <span>${esc(opp)} ${elo ? `<span class="dim">${elo}</span>` : ""}<small>${TC[g.time_class] || esc(g.time_class)}, ${d.toLocaleDateString("de-AT", { day: "numeric", month: "short" })}${g.opening ? ", " + esc(g.opening) : ""}</small></span>
        <span class="acc">${acc != null ? acc.toFixed(1).replace(".", ",") + " %" : '<span class="dim">offen</span>'}</span></button>`;
    }).join("")}
    ${f.length > shown ? '<div class="actions"><button type="button" id="more">Mehr anzeigen</button></div>' : ""}
    ${!games.length ? '<p class="dim">Deine Partien werden gerade geladen.</p>' : !f.length ? '<p class="dim">Keine Partie passt zu diesem Filter.</p>' : ""}`;
  $("#panel").scrollTop = top;
  $("#f-tc").onchange = e => { filter.tc = e.target.value; shown = 60; listPanel(); };
  $("#f-res").onchange = e => { filter.res = e.target.value; shown = 60; listPanel(); };
  if ($("#more")) $("#more").onclick = () => { shown += 100; listPanel(); };
  document.querySelectorAll(".row").forEach(b => b.onclick = () => openGame(b.dataset.id));
}

// ---------- Analyse ----------
async function openGame(id, at = 0) {
  review = await api("game?id=" + encodeURIComponent(id));
  setView("review");
  board.flip = !review.me_white;
  ply = 0; showBest = false; review.bestAt = {};
  reviewPanel();
  go(at);
  poll();
}
function reviewPanel() {
  const g = review, a = g.analysis;
  const word = { win: "Gewonnen", loss: "Verloren", draw: "Remis" }[outcomeOf(g)];
  const who = g.me_white ? ["Du", g.black] : [g.white, "Du"];
  let h = `<button type="button" class="quiet" id="back">← Alle Partien</button>
    <h2 style="margin-top:12px">${word} gegen ${esc(g.me_white ? g.black : g.white)}</h2>
    <div class="dim">${esc(g.opening)} ${g.url ? `<a style="color:inherit" href="${esc(g.url)}" target="_blank" rel="noopener">Auf chess.com ansehen</a>` : ""}</div>`;
  if (a) {
    const pct = v => v == null ? "–" : v.toFixed(1).replace(".", ",") + " %";
    const gr = s => { const r = gameRating(s ? a.acc_white : a.acc_black, a.moves, s); return r == null ? "" : `<small class="grate" title="Geschätzt aus Genauigkeit und groben Fehlern dieser Partie, noch nicht mit chess.com abgeglichen">Game Rating ≈ <b>${r}</b>${a.moves.length < 30 ? " (kurze Partie, unsicher)" : ""}</small>`; };
    h += `<div class="accs"><div>${esc(who[0])} (Weiß)<strong>${pct(a.acc_white)}</strong>${gr(true)}</div><div>${esc(who[1])} (Schwarz)<strong>${pct(a.acc_black)}</strong>${gr(false)}</div></div>${graph(a.pos)}`;
  } else h += `<p>Stockfish analysiert die Partie. Du kannst sie währenddessen schon durchklicken.</p><progress id="prog" max="1" value="0"></progress>`;
  h += whyBox(g, true);
  h += `<div id="explain" aria-live="polite"></div>`;
  h += `<div class="jump">${a ? '<button type="button" id="err-prev">Voriger Fehler</button>' : ""}<button type="button" id="best" aria-pressed="false" title="Taste B">Bester Zug</button>${a ? '<button type="button" id="err-next" class="primary">Mein nächster Fehler</button>' : ""}</div>`;
  h += moveList(g.sans, a && a.moves);
  if (a) {
    const n = (c, s) => a.moves.filter((m, i) => m.cls === c && i % 2 === s).length;
    h += `<table><tr><th>Züge</th><th>${esc(who[0])}</th><th>${esc(who[1])}</th></tr>${Object.keys(CLS).map(c => `<tr><td>${badge(c)}${CLS[c][1]}</td><td>${n(c, 0)}</td><td>${n(c, 1)}</td></tr>`).join("")}</table>`;
  }
  $("#panel").innerHTML = h;
  $("#panel").scrollTop = 0;
  $("#back").onclick = () => setView("games");
  $("#best").onclick = toggleBest;
  bindWhy(g, () => go(g.why.turn.ply));
  bindMoves(go);
  if (a) {
    $("#err-prev").onclick = () => jumpError(-1);
    $("#err-next").onclick = () => jumpError(1);
    $("#graph").onclick = e => { const r = $("#graph").getBoundingClientRect(); go(Math.round((e.clientX - r.left) / r.width * g.moves.length)); };
  }
}
// "Warum verloren?" (Regeln in js/whylost.js) + optionale eigene Gruende fuer den Wendepunkt
const WHY_REASONS = [["seen", "Übersehen"], ["time", "Zeitnot"], ["plan", "Plan fehlte"], ["logic", "Nicht logisch für mich"], ["calc", "Rechenfehler"]];
function whyBox(g, jump) {
  const w = g && g.why;
  if (!w) return "";
  return `<div class="why" id="why"><h3>Warum verloren?</h3><ul>${w.points.map(p => `<li>${p}</li>`).join("")}</ul>${w.tip ? `<p class="dim">Tipp: ${esc(w.tip)}</p>` : ""}
    ${w.turn ? `<div class="whyr"><span class="dim">Dein Grund für ${esc(w.turn.san)} (freiwillig):</span>${WHY_REASONS.map(([k, n]) => `<button type="button" class="chip" data-why="${k}" aria-pressed="${g.why_reason === k}">${n}</button>`).join("")}</div>
    ${jump ? `<div class="actions" style="margin:8px 0 0"><button type="button" id="why-go">Zum Wendepunkt</button></div>` : ""}` : ""}</div>`;
}
function bindWhy(g, jump) {
  document.querySelectorAll("[data-why]").forEach(b => b.onclick = async () => {
    const r = g.why_reason === b.dataset.why ? null : b.dataset.why;
    g.why_reason = r;
    document.querySelectorAll("[data-why]").forEach(x => x.setAttribute("aria-pressed", x.dataset.why === r));
    try { await api("why_reason", { id: g.id, r }); } catch { /* bleibt lokal sichtbar */ }
  });
  if ($("#why-go") && jump) $("#why-go").onclick = jump;
}
// Game Rating (Schaetzung): Spielstaerke in dieser einen Partie, aus Genauigkeit + groben Fehlern.
// Stuetzpunkte Genauigkeit -> Rating sind vorlaeufig; sobald ~20 Paare aus chess.com Game Review da sind, hier anpassen.
const GR_POINTS = [[40, 100], [50, 250], [60, 500], [70, 850], [80, 1300], [85, 1600], [90, 1950], [95, 2400], [98, 2750], [100, 3000]];
const GR_BLUNDER = 60; // Abzug je grobem Patzer ueber 1 pro 40 eigene Zuege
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
function moveList(sans, info) {
  let h = '<div class="moves">';
  sans.forEach((s, i) => {
    if (i % 2 === 0) h += `<span>${i / 2 + 1}.</span>`;
    h += `<button type="button" data-ply="${i + 1}">${info ? badge(info[i].cls) : ""}${s}</button>`;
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
  const dots = review.analysis.moves.map((m, i) => col[m.cls] && (i % 2 === 0) === !!review.me_white
    ? `<line x1="${x(i + 1)}" x2="${x(i + 1)}" y1="${y(pos[i + 1])}" y2="${y(pos[i + 1])}" stroke="${col[m.cls]}" stroke-width="8" stroke-linecap="round" vector-effect="non-scaling-stroke"/>` : "").join("");
  return `<svg id="graph" viewBox="0 0 500 100" preserveAspectRatio="none" role="img" aria-label="Bewertungsverlauf, oben ist Weiß besser"><polygon points="0,100 ${pts} 500,100" fill="#e6e2d6"/><line x1="0" x2="500" y1="50" y2="50" stroke="#8a969e" vector-effect="non-scaling-stroke"/>${dots}<line id="cursor" y1="0" y2="100" stroke="#e0a94a" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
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
  const g = review, a = g.analysis;
  ply = Math.max(0, Math.min(g.moves.length, n));
  const m = ply && a ? a.moves[ply - 1] : null;
  board.fen = g.fens[ply];
  board.last = ply ? g.moves[ply - 1] : null;
  board.mark = m ? { sq: m.uci.slice(2, 4), cls: m.cls } : null;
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
    h = `<div class="head">${badge(m.cls)}${m.san}: ${CLS[m.cls][1]}${own ? "" : ' <span class="dim">(Gegner)</span>'}</div>`;
    if (m.text) h += `<p><b>${esc(m.tag)}.</b> ${fmtExplain(m.text)}</p>${m.tip && own ? `<p class="tip"><b>Lerntipp:</b> ${esc(m.tip)}</p>` : ""}`;
    else if (m.cls === "brilliant") h += "<p>Ein Opfer, das funktioniert.</p>";
    else if (m.cls === "great") h += "<p>Der einzige gute Zug in dieser Stellung.</p>";
    else if (m.best && m.loss >= .02) h += `<p>Noch besser: ${m.line}</p>`;
  } else if (a && !showBest) h = "<p>Geh mit den Pfeiltasten durch die Partie oder spring direkt zu deinem nächsten Fehler. Der grüne Pfeil zeigt, was besser gewesen wäre. „Bester Zug“ zeigt den besten Zug in der aktuellen Stellung.</p>";
  const own = (ply % 2 === 1) === !!g.me_white;
  if (m && own && m.best && BAD.includes(m.cls)) h += `<div class="actions" style="margin-bottom:0"><button type="button" id="retry">Besseren Zug selbst finden</button></div>`;
  if (showBest) h += '<div id="bestbox" class="bestbox"><p class="dim">Suche den besten Zug ...</p></div>';
  $("#explain").innerHTML = h;
  $("#explain").hidden = !h;
  if ($("#retry")) $("#retry").onclick = () => openPuzzle("id=" + encodeURIComponent(g.id + ":" + ply));
  if ($("#best")) { $("#best").classList.toggle("on", showBest); $("#best").setAttribute("aria-pressed", showBest); }
  if (showBest) loadBest(ply);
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

// ---------- Spielen ----------
function showPlay() {
  evalBar(null);
  if (!play) {
    board.fen = START; board.flip = setup.color === "b"; names(); draw();
    $("#panel").innerHTML = `<h2>Gegner wählen</h2><div class="levels">${levels.map(l => `<button type="button" data-l="${l.id}" class="${l.id === setup.level ? "on" : ""}"><span>${l.name}</span><span class="dim">${l.id === 3500 ? "Maximum" : "ca. " + l.id}</span></button>`).join("")}</div>
      <h2>Deine Farbe</h2><div class="colors">${[["w", "Weiß"], ["r", "Zufall"], ["b", "Schwarz"]].map(([c, t]) => `<button type="button" data-c="${c}" class="${c === setup.color ? "on" : ""}">${t}</button>`).join("")}</div>
      <h2>Bedenkzeit</h2><div class="times">${TIMES.map(([v, t]) => `<button type="button" data-t="${v}" class="${v === setup.time ? "on" : ""}">${t}</button>`).join("")}</div>
      <label class="check"><input type="checkbox" id="trainer"${setup.trainer ? " checked" : ""}><span>Meine Schwächen testen<br><span class="dim">Der Bot baut Drohungen ein, die du oft übersiehst. Er spielt dadurch etwas stärker.</span></span></label>
      <h2>Versteckte Fehler des Bots</h2><div class="times">${HIDDEN.map(([v, t]) => `<button type="button" data-h="${v}" class="${v === setup.hidden ? "on" : ""}">${t}</button>`).join("")}</div>
      <div class="dim">Ab und zu spielt der Bot einen Zug, der gut aussieht, aber an einer Taktik scheitert. Finde die Widerlegung.</div>
      <h2>Töne</h2><div class="times">${SOUNDS.map(([v, t]) => `<button type="button" data-s="${v}" class="${v === sound.level ? "on" : ""}">${t}</button>`).join("")}</div>
      <label class="check"><input type="checkbox" id="premove"${setup.premove ? " checked" : ""}><span>Premoves<br><span class="dim">Zug vormerken, während der Bot überlegt. Ist er dann legal, wird er sofort gespielt. Rechtsklick oder Klick auf ein leeres Feld löscht ihn.</span></span></label>
      <label class="check"><input type="checkbox" id="botpre"${setup.botPremove ? " checked" : ""}><span>Bot darf vormerken<br><span class="dim">Nur mit Uhr: In Zeitnot (und bei klaren Zurückschlägen im Blitz) merkt der Bot seinen Zug vor und zieht sofort.</span></span></label>
      <button type="button" class="primary" id="start">Partie starten</button>`;
    document.querySelectorAll("[data-s]").forEach(b => b.onclick = () => { setSound(b.dataset.s); showPlay(); });
    $("#premove").onchange = e => { setup.premove = e.target.checked; localStorage.setItem("premove", e.target.checked ? "1" : "0"); };
    $("#botpre").onchange = e => { setup.botPremove = e.target.checked; localStorage.setItem("botPremove", e.target.checked ? "1" : "0"); };
    document.querySelectorAll("[data-t]").forEach(b => b.onclick = () => { setup.time = b.dataset.t; showPlay(); });
    $("#trainer").onchange = e => { setup.trainer = e.target.checked; };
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
  const back = past && !o ? `<p class="dim">Du siehst gerade Zug ${Math.ceil(play.at / 2)}${play.at % 2 ? "" : " (Schwarz)"}. <button type="button" class="quiet" id="live">Zur aktuellen Stellung</button></p>` : "";
  $("#panel").innerHTML = `<p class="result" role="status">${text}</p>${back}${o ? `<div class="dim">${o.reason}</div>${testReport()}${play.review ? whyBox(play.review, false) : play.whyWait ? '<p class="dim" id="why-wait">Stockfish analysiert die Partie, gleich steht hier, warum du verloren hast ...</p>' : ""}` : ""}${play.error ? `<p>${play.error}</p>` : ""}
    <div class="actions">${o ? `${play.saved ? '<button type="button" class="primary" id="ana">Partie analysieren</button>' : ""}<button type="button" id="new">Neue Partie</button>`
      : `<button type="button" id="snd" title="Töne">Töne: ${SOUNDS.find(x => x[0] === sound.level)[1]}</button><button type="button" id="undo"${play.busy || play.clock || play.moves.length < 2 ? " disabled" : ""}>Zug zurücknehmen</button><button type="button" id="resign"${play.busy ? " disabled" : ""}>${play.moves.length < 2 ? "Abbrechen" : "Aufgeben"}</button>`}</div>${moveList(play.sans, null)}`;
  markMove(past ? play.at : play.moves.length);
  bindMoves(n => { play.at = n >= play.moves.length ? null : n; showPlay(); });
  if ($("#live")) $("#live").onclick = () => { play.at = null; showPlay(); };
  if ($("#ana")) $("#ana").onclick = () => openGame(play.saved, play.review && play.review.why && play.review.why.turn ? play.review.why.turn.ply : 0);
  if (play.review) bindWhy(play.review);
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
    trainer: setup.trainer, tests: [], hidden: setup.hidden && Math.random() < 1 / setup.hidden ? 14 + (Math.random() * 30 | 0) : 0, clock: setup.time ? { me: base, bot: base, base, inc } : null };
  refresh();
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
  const d = await api("bot", { moves: p.moves, level: p.level, trainer: p.trainer, test: open || null,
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
    if (p.over) p.tests.filter(t => !("verdict" in t)).forEach(t => { t.verdict = p.over.result === "1/2-1/2" ? null : "pass"; });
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

// ---------- Schwaechen ----------
async function loadProfile() {
  if (!profile) $("#panel").innerHTML = "<h2>Schwächen</h2><p>Deine Partien werden ausgewertet.</p>";
  try { [profile, collapseData, whyStats, konto] = await Promise.all([api("profile"), api("collapse"), api("why_stats"), api("konto").catch(e => { console.error("Lernkonto", e); return null; })]); } catch { if (view === "weak") $("#panel").innerHTML = `<p>${OFFLINE}</p>`; return; }
  if (view === "weak") (weakSub === "collapse" ? collapsePanel : weakSub === "tactics" ? () => tacticsPanel(true) : weakSub === "konto" ? kontoPanel : weakPanel)();
}
function weakPanel() {
  const p = profile, pct = ([n, b]) => n ? Math.round(b / n * 100) + " %" : "–", top = $("#panel").scrollTop;
  const max = Math.max(.1, ...p.themes.map(t => Math.max(t.me, t.opp)));
  const bar = (l, v, c) => `<span>${l}</span><div class="${c}" style="width:${v / max * 100}%"></div><span>${num(v, 2)}</span>`;
  let h = `<h2>Deine Schwächen aus ${p.games} Partien</h2>
    <p class="dim">Fehler pro Partie, ohne Bullet. Oben steht, was dich am meisten Gewinnchancen kostet. Ein Fehler kann bei mehreren Themen zählen.${p.games < 30 ? " Unter 30 Partien ist das noch ungenau." : ""}</p>`;
  h += kontoCard();
  const c = collapseData;
  if (c && c.winning) h += `<div class="weak"><h3>Gewinnstellung verspielt</h3><p>In ${c.winning} Partien standest du klar auf Gewinn. ${c.thrown} davon hast du nicht gewonnen (${Math.round(c.thrown / c.winning * 100)} %). Deine Gegner: ${c.opp_winning ? Math.round(c.opp_thrown / c.opp_winning * 100) : 0} %.</p>
    <div class="actions" style="margin:8px 0 0"><button type="button" id="col-open">Details</button><button type="button" data-train="collapse"${c.turns ? "" : " disabled"}>Wendepunkte üben</button></div></div>`;
  if (whyStats && whyStats.n) h += `<div class="weak"><h3>Deine eigenen Gründe bei Niederlagen</h3><p class="dim">Was du nach verlorenen Partien beim Wendepunkt angeklickt hast (${whyStats.n} Partien).</p><table>${whyStats.list.filter(x => x.count).sort((a, b) => b.count - a.count).map(x => `<tr><td>${x.name}</td><td>${x.count}</td></tr>`).join("")}</table></div>`;
  h += `<div class="weak"><h3>Taktiken</h3><p>Wie oft du Matts, freie Figuren, Opfer, Gabeln, Fesselungen, gefangene Figuren und Abzüge findest und zulässt, im Vergleich zu deinen Gegnern.</p><div class="actions" style="margin:8px 0 0"><button type="button" id="tac-open">Details</button></div></div>`;
  if (p.open) h += `<div class="actions"><button type="button" id="more-ana"${lastStatus.queue ? " disabled" : ""}>${lastStatus.queue ? "Analyse läuft ..." : "50 weitere Partien auswerten"}</button></div>`;
  let ctx = false;
  for (const t of p.themes) {
    const s = t.tests, n = s.pass + s.fail;
    if (t.context && !ctx) { ctx = true; h += `<h2 style="margin-top:18px">Wann und wo du Fehler machst</h2>`; }
    h += `<div class="weak"><h3>${t.name}</h3><div class="cmp">${bar("Du", t.me, "me")}${bar("Gegner", t.opp, "")}</div>`;
    if (t.id === "king" && t.count >= 5) h += `<p>Bei ${Math.round(t.attack * 100)} % dieser Fehler warst du gerade selbst am Angreifen oder Schlagen.</p>`;
    if (t.recent != null && t.count >= 10 && Math.abs(t.recent - t.older) > .2 * t.older) h += `<p class="${t.recent < t.older ? "good-text" : "bad-text"}">Zuletzt ${t.recent < t.older ? "besser" : "schlechter"}: ${num(t.recent, 2)} statt ${num(t.older, 2)} pro Partie.</p>`;
    if (n) h += `<p>Vom Bot getestet: ${s.pass} von ${n} gesehen.</p>`;
    h += `<p class="dim">${t.tip}</p>`;
    if (t.count) h += `<div class="actions" style="margin:8px 0 0"><button type="button" data-train="${t.id}">Dazu üben</button>${t.examples.slice(0, 2).map((e, i) => `<button type="button" class="quiet" data-ex="${esc(e.id)}" data-at="${e.ply}">Beispiel ${i + 1}</button>`).join("")}</div>`;
    h += "</div>";
  }
  h += `<div class="weak"><h3>Wann passieren die Fehler?</h3><table><tr><th>Phase</th><th>Fehler pro Zug</th></tr><tr><td>Eröffnung</td><td>${pct(p.phases.open)}</td></tr><tr><td>Mittelspiel</td><td>${pct(p.phases.mid)}</td></tr><tr><td>Endspiel</td><td>${pct(p.phases.end)}</td></tr></table>
    <table><tr><th>Tempo in Rapid, ab Zug 9</th><th>Fehler pro Zug</th></tr><tr><td>Bis 3 Sekunden überlegt</td><td>${pct(p.speed.fast)}</td></tr><tr><td>Länger überlegt</td><td>${pct(p.speed.slow)}</td></tr></table></div>`;
  $("#panel").innerHTML = h;
  $("#panel").scrollTop = top;
  if ($("#more-ana")) $("#more-ana").onclick = async () => { $("#more-ana").disabled = true; await api("more", { n: 50 }).catch(() => {}); poll(); };
  if ($("#col-open")) $("#col-open").onclick = () => { weakSub = "collapse"; $("#panel").scrollTop = 0; collapsePanel(); };
  if ($("#tac-open")) $("#tac-open").onclick = () => { weakSub = "tactics"; $("#panel").scrollTop = 0; tacticsPanel(true); };
  bindKonto();
  document.querySelectorAll("[data-train]").forEach(b => b.onclick = () => { trainTheme = b.dataset.train; openPuzzle(); });
  document.querySelectorAll("[data-ex]").forEach(b => b.onclick = () => openGame(b.dataset.ex, +b.dataset.at));
}

// ---------- Lernkonto je Thema ----------
const LEVEL = { schwach: ["Schwäche", "lv-bad"], unsicher: ["Unsicher", "lv-mid"], gefestigt: ["Gefestigt", "lv-good"], unbekannt: ["Zu wenig Daten", "lv-none"] };
const TREND = { 1: ['<span class="good-text" title="besser geworden">▲</span>'], "-1": ['<span class="bad-text" title="schlechter geworden">▼</span>'], 0: [""] };
function kontoRow(t) {
  const [lv, cls] = LEVEL[t.level];
  const tag = t.recurring ? '<b class="rec">wiederkehrend</b>' : t.once ? '<span class="dim">einmaliger Fehler</span>' : "";
  return `<button type="button" class="krow" data-konto="${t.id}"><span class="kname">${esc(t.name)} ${TREND[t.trend][0]}<small>${tag}</small></span>
    <span class="kbar"><i class="${cls}" style="width:${t.score == null ? 0 : t.score}%"></i></span><span class="kval">${t.score == null ? "–" : t.score}</span><span class="klv ${cls}">${lv}</span></button>`;
}
function kontoCard() {
  if (!konto) return "";
  const list = konto.themes.filter(t => t.score != null).slice(0, 5);
  if (!list.length) return `<div class="weak"><h3>Lernkonto</h3><p class="dim">Noch zu wenig ausgewertete Partien. Ab 5 Partien steht hier, wie sicher du jedes Thema beherrschst.</p></div>`;
  return `<div class="weak"><h3>Lernkonto: deine wichtigsten Baustellen</h3><p class="dim">Beherrschung 0–100 aus Partien, Aufgaben und Bot-Tests. „Wiederkehrend“ heißt: passiert immer wieder, nicht nur einmal.</p>
    <div class="klist">${list.map(kontoRow).join("")}</div><div class="actions" style="margin:8px 0 0"><button type="button" id="konto-open">Ganzes Lernkonto</button></div></div>`;
}
function bindKonto() {
  if ($("#konto-open")) $("#konto-open").onclick = () => { weakSub = "konto"; kontoTheme = ""; $("#panel").scrollTop = 0; kontoPanel(); };
  document.querySelectorAll("[data-konto]").forEach(b => b.onclick = () => { weakSub = "konto"; kontoTheme = b.dataset.konto; $("#panel").scrollTop = 0; kontoPanel(); });
}
function kontoPanel() {
  if (!konto) { $("#panel").innerHTML = `<h2>Lernkonto</h2><p>Das Lernkonto konnte nicht berechnet werden. Lade die App neu (am PC Strg+F5).</p><div class="actions"><button type="button" id="k-back">Zurück</button></div>`; $("#k-back").onclick = () => { weakSub = ""; weakPanel(); }; return; }
  if (kontoTheme) return kontoDetail(konto.themes.find(t => t.id === kontoTheme));
  const known = konto.themes.filter(t => t.score != null), unk = konto.themes.filter(t => t.score == null);
  const n = k => known.filter(t => t.level === k).length;
  let h = `<h2>Lernkonto je Thema</h2><div class="actions"><button type="button" id="k-back">Zurück</button></div>
    <p class="dim">Aus ${konto.games} ausgewerteten Partien (ohne Bullet), deinen Aufgaben, Bot-Tests, Lektionen und Konvertieren-Übungen. Klick auf ein Thema zeigt Verlauf, Wirkung deines Trainings und Tipps aus deinen eigenen Fehlern.</p>
    <div class="tiles"><div class="tile"><span>Schwächen</span><b>${n("schwach")}</b><span>davon wiederkehrend: ${known.filter(t => t.level === "schwach" && t.recurring).length}</span></div>
    <div class="tile"><span>Unsicher</span><b>${n("unsicher")}</b></div><div class="tile"><span>Gefestigt</span><b>${n("gefestigt")}</b></div></div>
    <div class="klist">${known.map(kontoRow).join("")}</div>`;
  if (unk.length) h += `<h3 style="margin-top:14px">Noch zu wenig Daten</h3><div class="klist">${unk.map(kontoRow).join("")}</div>`;
  h += `<p class="dim">So wird gerechnet: Partien zählen 60 % (in wie vielen der letzten 20 Partien das Thema als Fehler vorkam), Aufgaben 25 % (letzte 20 Versuche), Bot-Tests 15 %. Unter 50 Schwäche, ab 75 gefestigt. Wiederkehrend: in 3 der letzten 20 oder 2 der letzten 10 Partien.</p>`;
  $("#panel").innerHTML = h;
  $("#k-back").onclick = () => { weakSub = ""; $("#panel").scrollTop = 0; weakPanel(); };
  bindKonto();
}
function kontoDetail(t) {
  if (!t) { kontoTheme = ""; return kontoPanel(); }
  const s = t.sources, [lv, cls] = LEVEL[t.level], g = s.games;
  const src = [];
  src.push(`<tr><td>${g.winning ? "Partien mit Gewinnstellung" : "Eigene Partien"}</td><td>${g.window ? `${g.winning ? "nicht gewonnen" : "Fehler"} in ${g.hits} von ${g.window}` : "–"}</td><td>${g.score ?? "–"}</td></tr>`);
  src.push(`<tr><td>${s.puzzles.conv ? "Konvertieren-Übungen" : "Aufgaben"}</td><td>${s.puzzles.recent ? `${s.puzzles.ok} von ${s.puzzles.recent} ${s.puzzles.conv ? "gewonnen" : "richtig"}` : "noch keine"}</td><td>${s.puzzles.score ?? "–"}</td></tr>`);
  if (!s.puzzles.conv) src.push(`<tr><td>Bot-Tests</td><td>${s.tests.n ? `${s.tests.pass} von ${s.tests.n} gesehen` : "noch keine"}</td><td>${s.tests.score ?? "–"}</td></tr>`);
  src.push(`<tr><td>Lektionen</td><td colspan="2">${s.lessons.length ? s.lessons.map(l => esc(l.title) + (l.ts ? ` (${fmtDate(l.ts)})` : "")).join(", ") : "keine erledigt"}</td></tr>`);
  if (s.reasons) src.push(`<tr><td>Eigene Gründe</td><td colspan="2">${s.reasons} Niederlagen mit diesem Fehler begründet</td></tr>`);
  if (s.convErrors) src.push(`<tr><td>Fehler beim Verwerten</td><td colspan="2">${s.convErrors} aus Übungen gespeichert</td></tr>`);
  const kind = t.recurring ? `<p class="bad-text">Wiederkehrende Schwäche: kam in ${g.hits} der letzten ${g.window} Partien vor.</p>`
    : t.once ? `<p>Einmaliger Fehler: nur in 1 der letzten ${g.window} Partien. Kein Grund zur Sorge, solange es so bleibt.</p>`
    : g.window && !g.hits ? `<p class="good-text">In den letzten ${g.window} Partien kein Fehler zu diesem Thema.</p>` : "";
  const trend = t.trend === 1 ? '<p class="good-text">Trend: besser als in den 10 Partien davor.</p>' : t.trend === -1 ? '<p class="bad-text">Trend: schlechter als in den 10 Partien davor.</p>' : "";
  const blocks = t.blocks.length ? `<table><tr><th>Block</th><th>Training</th><th>Fehler pro Partie vorher → nachher</th></tr>${t.blocks.slice(-5).reverse().map(b => `<tr><td>${fmtDate(b.start)}${b.end - b.start > DAY_S ? "–" + fmtDate(b.end) : ""}</td>
      <td>${[b.puzzles ? `${b.puzzles} ${s.puzzles.conv ? "Übungen" : "Aufgaben"}` : "", b.lessons ? `${b.lessons} Lektion` : "", b.tests ? `${b.tests} Bot-Tests` : ""].filter(Boolean).join(", ")}</td>
      <td>${b.before == null ? "–" : num(b.before, 2)} → ${b.after == null ? "–" : num(b.after, 2)}<br><small class="${b.verdict === "weniger Fehler" ? "good-text" : b.verdict === "mehr Fehler" ? "bad-text" : "dim"}">${b.verdict}</small></td></tr>`).join("")}</table>`
    : `<p class="dim">Noch kein Trainingsblock. Ein Block sind mindestens 8 Aufgaben (oder eine Lektion oder 2 Bot-Tests) zu diesem Thema innerhalb weniger Tage. Danach vergleicht das Lernkonto deine Fehler in 10 Partien davor und danach.</p>`;
  const tips = t.tips.map(x => `<li>${esc(x.text)}${x.gid ? ` <button type="button" class="quiet" data-ex="${esc(x.gid)}" data-at="${x.ply}">Ansehen</button>` : ""}</li>`).join("");
  const train = t.id === "conv" ? `<button type="button" id="k-conv">Konvertieren üben</button>` : `<button type="button" data-train="${t.id}"${g.errors ? "" : " disabled"}>Dazu üben</button>`;
  const L = (window.LESSONS || []).find(x => x.weak.includes(t.id) || (t.id === "conv" && x.weak.includes("collapse")));
  $("#panel").innerHTML = `<h2>${esc(t.name)}</h2><div class="actions"><button type="button" id="k-back">Zurück</button>${train}${L ? `<button type="button" class="quiet" data-lesson="${L.id}">Lektion: ${esc(L.title)}</button>` : ""}</div>
    <div class="tiles"><div class="tile"><span>Beherrschung</span><b>${t.score ?? "–"}</b><span class="${cls}">${lv}</span></div><div class="tile"><span>Belege</span><b>${t.evidence}</b><span>Fehler, Aufgaben, Tests</span></div></div>
    ${kind}${trend}
    <div class="weak"><h3>Tipps aus deinen eigenen Partien</h3>${tips ? `<ul class="ktips">${tips}</ul>` : ""}<p class="dim">${esc(t.tip)}</p></div>
    <div class="weak"><h3>Verlauf</h3><p class="dim">Beherrschung aus Partien, je 10 Partien zusammengefasst.</p>${t.history.length >= 2 ? chart([{ color: "#e0b252", pts: t.history }], { yMin: 0, yMax: 100, label: "Verlauf der Beherrschung" }) : '<p class="dim">Ab 15 ausgewerteten Partien gibt es hier einen Verlauf.</p>'}</div>
    <div class="weak"><h3>Wirkt dein Training?</h3>${blocks}</div>
    <div class="weak"><h3>Woher die Zahl kommt</h3><table><tr><th>Quelle</th><th>Stand</th><th>Wert</th></tr>${src.join("")}</table></div>`;
  $("#k-back").onclick = () => { kontoTheme = ""; $("#panel").scrollTop = 0; kontoPanel(); };
  if ($("#k-conv")) $("#k-conv").onclick = () => openConv();
  document.querySelectorAll("#panel [data-lesson]").forEach(b => b.onclick = () => { setView("learn"); openLesson(b.dataset.lesson); });
  document.querySelectorAll("#panel [data-train]").forEach(b => b.onclick = () => { trainTheme = b.dataset.train; openPuzzle(); });
  document.querySelectorAll("#panel [data-ex]").forEach(b => b.onclick = () => openGame(b.dataset.ex, +b.dataset.at));
}


// ---------- Taktiken wie chess.com Insights (TAKTIK-PATCH) ----------
let tacData = null, tacMode = "found", tacTc = "", tacOpen = "";
async function tacticsPanel(reload) {
  if (!tacData || reload) {
    if (!tacData) $("#panel").innerHTML = "<h2>Taktiken</h2><p>Deine Partien werden ausgewertet ...</p>";
    try { tacData = await api("tactics" + (tacTc ? "?tc=" + tacTc : "")); } catch { $("#panel").innerHTML = `<p>${OFFLINE}</p>`; return; }
    if (view !== "weak" || weakSub !== "tactics") return;
  }
  const d = tacData, top = $("#panel").scrollTop, pc = ([n, k]) => n ? Math.round(k / n * 100) : null;
  const per10 = n => d.games ? (n / d.games * 10).toFixed(1).replace(".", ",") : "–";
  // Note: Vergleich mit deinen Gegnern aus denselben Partien (wie "Peers" bei chess.com)
  const grade = (mine, theirs, n, lowGood) => {
    if (n < 8 || mine == null || theirs == null) return 0;
    const diff = lowGood ? theirs - mine : mine - theirs, rel = theirs ? diff / theirs : diff;
    return lowGood ? (rel >= .2 ? 4 : rel >= 0 ? 3 : rel >= -.2 ? 2 : 1) : (diff >= 8 ? 4 : diff >= 0 ? 3 : diff >= -8 ? 2 : 1);
  };
  const SYM = ["·", "!", "?", "✓", "★"], TIP = ["Zu wenig Fälle", "Deutlich schlechter als deine Gegner", "Etwas schlechter als deine Gegner", "So gut wie oder besser als deine Gegner", "Deutlich besser als deine Gegner"];
  const ex = (list, label) => list.map((e, i) => `<button type="button" class="quiet" data-ex="${esc(e.id)}" data-at="${e.ply}">${label} ${i + 1}</button>`).join("");
  let rows = "";
  for (const t of d.types) {
    let mine, theirs, n, g, a, b;
    if (tacMode === "found") {
      mine = pc(t.me); theirs = pc(t.opp); n = t.me[0]; g = grade(mine, theirs, Math.min(t.me[0], t.opp[0]));
      a = mine == null ? "–" : mine + " %"; b = theirs == null ? "–" : theirs + " %";
    } else {
      mine = t.allowed[0] / Math.max(1, d.games) * 10; theirs = t.opp_allowed[0] / Math.max(1, d.games) * 10; n = t.allowed[0] + t.opp_allowed[0];
      g = grade(mine, theirs, n, true); a = per10(t.allowed[0]); b = per10(t.opp_allowed[0]);
    }
    rows += `<tr class="r" data-t="${t.id}"><td>${esc(t.name)}</td><td><span class="grade g${g}" title="${TIP[g]}">${SYM[g]}</span></td><td class="v${g}">${a}</td><td>${b}</td><td>${tacOpen === t.id ? "▴" : "▾"}</td></tr>`;
    if (tacOpen === t.id) {
      let det = tacMode === "found"
        ? `Gelegenheiten: ${t.me[0]}, davon gefunden ${t.me[1]}, verpasst ${t.me[0] - t.me[1]}. Deine Gegner: ${t.opp[1]} von ${t.opp[0]} gefunden.`
        : `Du hast diese Taktik ${t.allowed[0]}-mal zugelassen (${per10(t.allowed[0])} pro 10 Partien). Deine Gegner haben davon ${t.allowed[1]} genutzt${t.allowed[0] ? ` (${pc(t.allowed)} %)` : ""}. Umgekehrt haben dir deine Gegner ${t.opp_allowed[0]}-mal so eine Chance gegeben, du hast ${t.opp_allowed[1]} genutzt.`;
      const btn = (tacMode === "found" ? ex(t.missed_ex, "Verpasst") + ex(t.found_ex, "Gefunden") : ex(t.allowed_ex, "Zugelassen"))
        + (t.train && tacMode === "found" ? `<button type="button" data-train="${t.train}">Dazu üben</button>` : "");
      rows += `<tr class="det"><td colspan="5">${det}<br>${esc(t.tip)}${btn ? `<div class="actions">${btn}</div>` : ""}</td></tr>`;
    }
  }
  const tcs = [["", "Alle"], ["rapid", "Rapid"], ["blitz", "Blitz"], ["daily", "Daily"]];
  $("#panel").innerHTML = `<h2>Taktiken</h2>
    <p class="dim">${d.games} ausgewertete Partien ohne Bullet. Verglichen wird mit deinen Gegnern in denselben Partien. Als Taktik zählt ein Zug, der Matt in höchstens 5 Zügen oder mindestens 2 Bauern Material gewinnt und klar besser ist als jeder andere Zug.${d.games < 100 ? " Unter 100 Partien ist das noch ungenau." : ""}</p>
    <div class="actions"><button type="button" id="tac-back">Zurück</button>${d.open ? `<button type="button" id="tac-more"${lastStatus.queue ? " disabled" : ""}>${lastStatus.queue ? "Analyse läuft ..." : "50 weitere Partien auswerten"}</button>` : ""}</div>
    <div><span class="seg">${tcs.map(([k, l]) => `<button type="button" data-tc="${k}" class="${tacTc === k ? "on" : ""}">${l}</button>`).join("")}</span>
    <span class="seg"><button type="button" data-mode="found" class="${tacMode === "found" ? "on" : ""}">Gefunden</button><button type="button" data-mode="allowed" class="${tacMode === "allowed" ? "on" : ""}">Zugelassen</button></span></div>
    <table class="tac"><tr><th>Taktik</th><th>Note</th><th>${tacMode === "found" ? "Du" : "Du lässt zu"}</th><th>${tacMode === "found" ? "Gegner" : "Gegner lassen zu"}</th><th></th></tr>${rows}</table>
    <p class="dim">${tacMode === "found" ? "Prozent: Wie oft die Taktik gefunden wurde, wenn sie auf dem Brett war." : "Zahl: Wie oft pro 10 Partien jemand dem anderen so eine Taktik geschenkt hat. Weniger ist besser."} Note: ★ deutlich besser als deine Gegner, ✓ gleich gut oder besser, ? etwas schlechter, ! deutlich schlechter, · zu wenig Fälle. Klick auf eine Zeile zeigt Beispiele.</p>`;
  $("#panel").scrollTop = top;
  $("#tac-back").onclick = () => { weakSub = ""; $("#panel").scrollTop = 0; weakPanel(); };
  if ($("#tac-more")) $("#tac-more").onclick = async () => { $("#tac-more").disabled = true; await api("more", { n: 50 }).catch(() => {}); poll(); };
  document.querySelectorAll("[data-tc]").forEach(b => b.onclick = () => { tacTc = b.dataset.tc; tacticsPanel(true); });
  document.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => { tacMode = b.dataset.mode; tacticsPanel(); });
  document.querySelectorAll(".tac tr.r").forEach(r => r.onclick = () => { tacOpen = tacOpen === r.dataset.t ? "" : r.dataset.t; tacticsPanel(); });
  document.querySelectorAll("[data-train]").forEach(b => b.onclick = () => { trainTheme = b.dataset.train; openPuzzle(); });
  document.querySelectorAll("[data-ex]").forEach(b => b.onclick = () => openGame(b.dataset.ex, +b.dataset.at));
}

// ---------- Gewinn verspielt ----------
function collapsePanel() {
  const c = collapseData, pc = (a, b) => b ? Math.round(a / b * 100) + " %" : "–", top = $("#panel").scrollTop;
  const rate = ([n, b]) => pc(b, n), clock = s => s == null ? "–" : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const rows = o => Object.entries(o).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v}</td></tr>`).join("");
  const med = a => a.length ? a[Math.floor(a.length / 2)] : 0;
  let h = `<h2>Gewinnstellung verspielt</h2>
    <p class="dim">Gezählt sind alle ausgewerteten Partien ohne Bullet (${c.games}). „Klar auf Gewinn“ heißt: Gewinnchance mindestens einmal über 75 %. Der Wendepunkt ist dein Zug, der danach aus noch guter Stellung (über 60 %) am meisten gekostet hat.${c.games < 100 ? " Unter 100 Partien ist das noch ungenau." : ""}</p>
    <div class="actions"><button type="button" class="primary" data-train="collapse"${c.turns ? "" : " disabled"}>Wendepunkte üben (${c.turns})</button><button type="button" id="col-back">Zurück</button>${c.open ? `<button type="button" id="col-more"${lastStatus.queue ? " disabled" : ""}>${lastStatus.queue ? "Analyse läuft ..." : "50 weitere Partien auswerten"}</button>` : ""}</div>
    <div class="weak"><h3>Wie oft?</h3><table><tr><th></th><th>Du</th><th>Gegner</th></tr>
    <tr><td>Klar auf Gewinn (über 75 %)</td><td>${c.winning}</td><td>${c.opp_winning}</td></tr>
    <tr><td>Davon nicht gewonnen</td><td>${c.thrown} (${pc(c.thrown, c.winning)})</td><td>${c.opp_thrown} (${pc(c.opp_thrown, c.opp_winning)})</td></tr>
    <tr><td>Völlig gewonnen (über 90 %)</td><td>${c.winning90}</td><td>${c.opp_winning90}</td></tr>
    <tr><td>Davon nicht gewonnen</td><td>${c.thrown90} (${pc(c.thrown90, c.winning90)})</td><td>${c.opp_thrown90} (${pc(c.opp_thrown90, c.opp_winning90)})</td></tr></table>
    <p>Von deinen ${c.thrown} verspielten Partien: ${c.lost} verloren, ${c.draw} remis.</p></div>
    <div class="weak"><h3>Nach Zeitformat</h3><table><tr><th>Format</th><th>Du verspielst</th><th>Gegner verspielen</th></tr>
    ${Object.entries(c.by_tc).filter(([, v]) => v.winning || v.opp_winning).map(([k, v]) => `<tr><td>${TC[k]}</td><td>${v.thrown} von ${v.winning} (${pc(v.thrown, v.winning)})</td><td>${v.opp_thrown} von ${v.opp_winning} (${pc(v.opp_thrown, v.opp_winning)})</td></tr>`).join("")}</table></div>`;
  if (c.turns) h += `<div class="weak"><h3>Der Wendepunkt</h3><table><tr><th>Phase</th><th>Partien</th></tr>${rows(c.phase)}</table>
    <table><tr><th>Fehlertyp</th><th>Partien</th></tr>${rows(c.tag)}</table>
    <p>Wenig Restzeit (unter 10 %): ${c.low_time} von ${c.with_clock}. In 3 Sekunden oder schneller gezogen: ${c.fast}. Angriffszug (Schach, Schlagen, Vorstoß): ${c.attack} von ${c.turns}.</p>
    <p>Bis zum Wendepunkt hattest du im Mittel ${med(c.lead_moves)} Züge lang klaren Vorteil.</p>
    <p>Ende der verspielten Partien: ${Object.entries(c.reasons).map(([k, v]) => `${esc(k)} ${v}`).join(", ")}.</p></div>
    <div class="weak"><h3>Fehlerquote pro Zug</h3><table><tr><th>Lage</th><th>Fehler pro Zug</th></tr>
    <tr><td>Du stehst auf Gewinn</td><td>${rate(c.err.winning)}</td></tr><tr><td>Ausgeglichen</td><td>${rate(c.err.even)}</td></tr>
    <tr><td>Auf Gewinn, Angriffszug</td><td>${rate(c.err.attack)}</td></tr><tr><td>Auf Gewinn, ruhiger Zug</td><td>${rate(c.err.quiet)}</td></tr>
    <tr><td>Auf Gewinn, wenig Restzeit</td><td>${rate(c.err.winning_low)}</td></tr></table></div>`;
  h += `<h2 style="margin-top:18px">Die Partien</h2>${c.list.map(g => {
    const d = new Date(g.t * 1000).toLocaleDateString("de-AT", { day: "numeric", month: "short", year: "2-digit" });
    return `<button type="button" class="row" data-ex="${esc(g.id)}" data-at="${g.ply || 0}"><i class="${g.res ? "draw" : "loss"}"></i>
      <span>${esc(g.opp)} <span class="dim">${TC[g.tc] || ""}, ${d}</span><small>${g.ply ? `Zug ${Math.ceil(g.ply / 2)}: ${esc(g.san)}, ${pc(g.before, 1)} → ${pc(g.after, 1)}, ${esc(g.tag || "Bessere Fortsetzung verpasst")}, ${g.phase}, Restzeit ${clock(g.clock)}${g.low ? " (knapp)" : ""}` : "Kein einzelner Wendepunkt"} · ${esc(g.reason)}</small></span>
      <span class="acc">${pc(g.peak, 1)}</span></button>`;
  }).join("")}`;
  $("#panel").innerHTML = h;
  $("#panel").scrollTop = top;
  $("#col-back").onclick = () => { weakSub = ""; $("#panel").scrollTop = 0; weakPanel(); };
  if ($("#col-more")) $("#col-more").onclick = async () => { $("#col-more").disabled = true; await api("more", { n: 50 }).catch(() => {}); poll(); };
  document.querySelectorAll("[data-train]").forEach(b => b.onclick = () => { trainTheme = b.dataset.train; openPuzzle(); });
  document.querySelectorAll("[data-ex]").forEach(b => b.onclick = () => openGame(b.dataset.ex, +b.dataset.at));
}

// ---------- Ueben ----------
async function openPuzzle(query) {
  trainMode = "tasks"; localStorage.setItem("trainMode", "tasks");
  const skip = puzzle ? puzzle.id : "";
  setView("train");
  let z;
  try {
    z = await api("puzzle?" + (query || `theme=${trainTheme}&skip=${encodeURIComponent(skip || "")}`));
    if (!z.none) z.pos = await api("position", { moves: z.moves });
  } catch { $("#panel").innerHTML = `<p>${OFFLINE}</p>`; return; }
  if (view !== "train") return;
  if (z.none) {
    puzzle = null;
    $("#panel").innerHTML = `<h2>Gerade keine Aufgabe</h2><p>Hier hast du alles gelöst, was fällig ist. Neue Aufgaben entstehen aus deinen nächsten Partien.</p>${trainTheme ? '<button type="button" id="all">Alle Themen üben</button>' : ""}`;
    if ($("#all")) $("#all").onclick = () => { trainTheme = ""; openPuzzle(); };
   
    return;
  }
  puzzle = { ...z, state: "ask", wrong: 0, single: !!query };
  board.flip = z.color === "b";
  trainPanel();
}
function trainPanel(msg = "") {
  const z = puzzle, done = z.state === "done", ask = z.state === "ask";
  const own = done && z.after, miss = z.state === "wrong" && z.miss;  // geloest bzw. falsch: Stellung danach zeigen
  Object.assign(board, { fen: own ? z.after.fen : miss ? z.miss.fen : z.pos.fen, last: own ? z.mine : miss ? z.miss.reply : z.moves.at(-1) || null,
    check: own ? (z.after.check ? (z.color === "w" ? "b" : "w") : null) : miss ? (z.miss.check ? z.color : null) : z.pos.check ? z.color : null, sel: null, mark: null,
    arrow: miss ? z.miss.reply : done && !own ? z.best : null, side: ask ? z.color : null, legal: ask ? z.pos.legal : [] });
  names(); draw();
  $("#panel").innerHTML = `<h2>${done ? "Lösung" : `${z.color === "w" ? "Weiß" : "Schwarz"} am Zug: ${z.avoid ? "Finde einen Zug ohne Blunder" : "Finde einen guten Zug"}`}</h2>
    <p class="dim">Aus deiner Partie gegen ${esc(z.opponent)}, Zug ${Math.ceil(z.ply / 2)}. ${done ? "" : trainTheme === "collapse" ? `Du stehst auf Gewinn (${Math.round(z.chance * 100)} %). Hier hast du den Sieg verspielt. Bring ihn sicher nach Hause.` : "Hier ging es schief."}</p><div role="status">${msg}</div>
    ${done ? `<p>Du hast damals ${z.played} gespielt. ${esc(z.text)}</p><p>Beste Fortsetzung: ${z.line}</p>${z.themes.length ? `<p class="dim">Thema: ${z.themes.join(", ")}</p>` : ""}` : z.hinted ? `<p>${z.hint}</p>` : ""}
    <div class="actions">${done ? '<button type="button" class="primary" id="next">Nächste Aufgabe</button><button type="button" id="game">Partie ansehen</button>' + (z.after && z.pv && z.pv.length ? '<button type="button" id="idea">Idee nochmal zeigen</button>' : "")
      : `${miss ? '<button type="button" class="primary" id="again">Nochmal versuchen</button>' : ""}<button type="button" id="hint"${z.hinted ? " disabled" : ""}>Tipp</button><button type="button" id="show">Lösung zeigen</button>`}</div>`;
 
  if (done) { $("#next").onclick = () => openPuzzle(); $("#game").onclick = () => openGame(z.game, z.ply); ideaButton(); }
  else { if (miss) $("#again").onclick = () => { z.state = "ask"; z.miss = null; trainPanel(); };
    $("#hint").onclick = () => { z.hinted = true; trainPanel(msg); }; $("#show").onclick = () => { z.after = null; endPuzzle(false, ""); }; }
}
// ---------- Lektionen: kurze Erklärung, dann Übung auf dem Brett ----------
let lesson = null, lessonCat = "open";
const lessonsDone = () => { try { return JSON.parse(localStorage.getItem("lessonsDone") || "[]"); } catch { return []; } };
// Deine größten Lücken (gleiche Regel wie beim Elo-Ziel, berechnet in backend.profile mit regeln.gaps)
function weakTop() { return profile && profile.weak ? profile.weak : []; }
async function lessonsPanel() {
  lesson = null;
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
}
function openLesson(id) {
  const L = window.LESSONS.find(x => x.id === id);
  if (!L) return lessonsPanel();
  lessonCat = L.cat;
  lesson = { L, i: -1, fen: null, state: "intro", wrong: 0, msg: "", hinted: false };
  lessonStep(0);
}
function lessonStep(i) {
  const z = lesson, s = z.L.steps[i];
  z.i = i; z.state = "ask"; z.wrong = 0; z.hinted = false; z.msg = ""; z.last = null;
  if (s.fen) z.fen = s.fen;
  z.pos = window.lessonPos(z.fen);
  z.color = z.pos.turn;
  board.flip = z.color === "b";
  lessonPanel();
}
function lessonBoard(pos, last, mine) {
  Object.assign(board, { fen: pos.placement, last: last || null, check: pos.check, sel: null, mark: null, arrow: null, bad: null,
    side: mine ? lesson.color : null, legal: mine ? pos.legal : [] });
  draw();
}
function lessonPanel() {
  const z = lesson, L = z.L, s = L.steps[z.i], end = z.state === "end", ask = z.state === "ask";
  $("main").classList.remove("noboard");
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
  if ($("#l-hint")) $("#l-hint").onclick = () => { z.hinted = true; lessonPanel(); };
  if ($("#l-show")) $("#l-show").onclick = () => { z.showArrow = true; z.msg = `<p>Die Lösung ist der grüne Pfeil. Spiel ihn auf dem Brett.</p>`; lessonPanel(); };
  if ($("#l-go")) $("#l-go").onclick = () => z.i + 1 < L.steps.length ? lessonStep(z.i + 1) : lessonEnd();
  if ($("#l-again")) $("#l-again").onclick = () => openLesson(L.id);
  if ($("#l-next")) $("#l-next").onclick = () => {
    const all = window.LESSONS, done = lessonsDone(), k = all.indexOf(L);
    const nx = all.slice(k + 1).concat(all.slice(0, k)).find(x => !done.includes(x.id)) || all[(k + 1) % all.length];
    openLesson(nx.id);
  };
  if ($("#l-prac")) $("#l-prac").onclick = () => { if (L.practice === "conv") openConv(); else { trainTheme = L.practice; openPuzzle(); } };
}
function lessonEnd() {
  const done = lessonsDone();
  if (!done.includes(lesson.L.id)) { done.push(lesson.L.id); localStorage.setItem("lessonsDone", JSON.stringify(done)); }
  api("lesson_done", { id: lesson.L.id }).catch(() => {});   // mit Datum fuers Lernkonto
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
    z.fen = after.fen; z.pos = after; z.last = u; z.showArrow = false;
    z.state = s.reply ? "wait" : "ok";
    z.msg = `<p class="good-text">${esc(also[u] || s.good)}</p>`;
    if (also[u] && s.ok.length) z.msg += `<p class="dim">Am besten passt hier: ${s.ok.map(m => esc(window.lessonPos(from, m).san)).join(", ")}</p>`;
    snd(); lessonPanel();
    if (s.reply) {
      await nap(700);
      if (lesson !== z) return;
      const r = window.lessonPos(z.fen, s.reply);
      z.fen = r.fen; z.pos = r; z.last = s.reply; z.state = "ok";
      playSound(r.check ? "check" : r.capture ? "capture" : "move"); lessonPanel();
    }
    return;
  }
  // falscher Zug: kurz zeigen, dann zurück
  z.wrong++; z.state = "wrong";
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
  const z = cv, o = z.over, res = convResult(z), st = z.stats;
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
    if ($("#err-back")) $("#err-back").onclick = () => { z.pick = null; convPanel(); };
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
  if (convLive(z) && !sol) z.line && z.line.length ? showSolution(z, CONV_IDEA) : convPanel();
  try { z.review = (await api("conv_review", { moves: z.moves, start: z.start, id: z.id })).mistakes; }
  catch { z.review = []; z.reviewFail = true; }
  if (convLive(z) && !sol) convPanel();
  else if (convLive(z) && sol && sol.done) { sol = null; convPanel(); }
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
  stopSolution(false);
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
  z.pick = null;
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
  let before = start.fen;
  for (let i = 0; i < steps.length; i++) {
    await sleep(i ? SOL_STEP : 1200);
    if (!live() || !$("#sol-stop")) return;
    const p = steps[i];
    Object.assign(board, { fen: p.fen, last: z.line[i], check: p.check ? p.turn : null, arrow: null, sel: null });
    draw(); moveSound(before, p); before = p.fen;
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
  sol = { z, done: true };
}
function stopSolution(redraw = true) {
  if (!sol) return;
  const z = sol.z;
  sol = null;
  if (redraw && cv === z && view === "train" && trainMode === "conv") convPanel();   // zurueck zum Partieende
}

async function solve(u) {
  const z = puzzle;
  z.state = "wait";
  board.legal = []; board.last = u; board.sel = null; draw();
  let ok, after, res;
  try {
    after = await api("position", { moves: [...z.moves, u] });
    if (puzzle === z && view === "train") { board.fen = after.fen; board.last = u; draw(); }  // Figur sichtbar ziehen
    res = await api("try", { moves: z.moves, uci: u, best: z.best, limit: z.limit, played_uci: z.played_uci });
    ok = res.ok;
  } catch { z.state = "ask"; if (view === "train") trainPanel(`<p>${OFFLINE}</p>`); return; }
  if (puzzle !== z || view !== "train") return;
  if (!ok) await new Promise(r => setTimeout(r, 900));  // falschen Zug kurz stehen lassen
  if (puzzle !== z || view !== "train") return;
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
  const r = await api("rate", { id: z.id, ok }).catch(() => null);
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
    draw(); moveSound(before, p); before = p.fen;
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
$("#board").addEventListener("pointerdown", () => { if (idea) stopIdea(); if (sol && !sol.done) stopSolution(); }, true);   // Klick aufs Brett bricht ab

// ---------- Fortschritt ----------
let progress = null;
const progOpt = { tc: "nobullet", theme: "all", avg: 10, shown: 30 };
const TC_COL = { rapid: "#338ced", blitz: "#e76624", bullet: "#00a888", daily: "#d28e05" };
const DAY_S = 86400;
const fmtDate = t => new Date(t * 1000).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit" });
const fmtNum = v => Number.isInteger(v) ? String(v) : num(v, Math.abs(v) < 10 ? 1 : 0);
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
function niceStep(x) { const p = 10 ** Math.floor(Math.log10(x)), f = x / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; }
function smooth(pts, k) {   // gleitender Schnitt ueber die letzten k Punkte
  return pts.map((p, i) => [p[0], mean(pts.slice(Math.max(0, i - k + 1), i + 1).map(q => q[1]))]);
}
async function loadProgress() {
  if (!progress) $("#panel").innerHTML = "<h2>Fortschritt</h2><p>Wird geladen ...</p>";
  try { progress = await api("progress"); } catch { if (view === "prog") $("#panel").innerHTML = `<p>${OFFLINE}</p>`; return; }
  if (view === "prog") progPanel();
}
function chart(series, o = {}) {
  // series: [{name, color, pts: [[zeit, wert]], dots, line}]; o: {yMin, yMax, unit, label}
  const all = series.flatMap(s => s.pts);
  if (!all.length) return `<p class="dim">Noch keine Daten.</p>`;
  const W = 640, H = 220, L = 46, R = 14, T = 10, B = 26, unit = o.unit || "";
  const day = x => fmtDate(o.dates ? o.dates[Math.round(x)] : x);   // o.dates: x ist die Partie-Nummer
  let x0 = Math.min(...all.map(p => p[0])), x1 = Math.max(...all.map(p => p[0]));
  if (x1 === x0) { x0 -= o.dates ? 1 : DAY_S; x1 += o.dates ? 1 : DAY_S; }
  let y0 = o.yMin ?? Math.min(...all.map(p => p[1])), y1 = o.yMax ?? Math.max(...all.map(p => p[1]));
  if (y1 === y0) { y0 -= 1; y1 += 1; }
  const step = niceStep((y1 - y0) / 4);
  y0 = Math.floor(y0 / step) * step; y1 = Math.ceil(y1 / step) * step;
  const X = t => (L + (t - x0) / (x1 - x0) * (W - L - R)).toFixed(1), Y = v => (T + (1 - (v - y0) / (y1 - y0)) * (H - T - B)).toFixed(1);
  let g = "";
  for (let v = y0; v <= y1 + step / 1e6; v += step)
    g += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${L - 6}" y="${+Y(v) + 4}" text-anchor="end">${fmtNum(+v.toFixed(6))}${unit}</text>`;
  for (let i = 0; i <= 3; i++) {
    const t = x0 + (x1 - x0) * i / 3;
    g += `<text x="${X(t)}" y="${H - 6}" text-anchor="${["start", "middle", "middle", "end"][i]}">${day(t)}</text>`;
  }
  for (const s of series) {
    if (s.line !== false && s.pts.length > 1) g += `<polyline points="${s.pts.map(p => X(p[0]) + "," + Y(p[1])).join(" ")}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round"/>`;
    g += s.pts.map(p => `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="${s.dots ? 3.5 : 6}" fill="${s.dots ? s.color : "transparent"}"${s.dots ? ` stroke="#242c33" stroke-width="1" opacity="${s.op || 1}"` : ""}><title>${s.name ? esc(s.name) + ", " : ""}${day(p[0])}: ${fmtNum(+p[1].toFixed(1))}${unit}</title></circle>`).join("");
  }
  const named = series.filter(s => s.name);
  const legend = named.length > 1 ? `<div class="legend">${named.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join("")}</div>` : "";
  return legend + `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label || "")}">${g}</svg>`;
}
function progPanel() {
  const P = progress, top = $("#panel").scrollTop, o = progOpt;
  const tcs = o.tc === "nobullet" ? ["rapid", "blitz", "daily"] : o.tc === "all" ? ["rapid", "blitz", "bullet", "daily"] : [o.tc];
  const gs = P.games.filter(g => tcs.includes(g.tc)), now = Date.now() / 1000;
  const opt = (v, t, cur) => `<option value="${v}"${v === cur ? " selected" : ""}>${t}</option>`;
  // Kennzahlen
  const tiles = [];
  for (const tc of tcs) {
    const r = P.games.filter(g => g.tc === tc && g.elo);
    if (!r.length) continue;
    const cur = r.at(-1).elo, old = r.filter(g => g.t <= now - 30 * DAY_S).at(-1), d = old ? cur - old.elo : null;
    tiles.push(`<div class="tile"><span>${TC[tc]}-Rating</span><b>${cur}</b><span>${d == null ? "" : `${d >= 0 ? "+" : "−"}${Math.abs(d)} in 30 Tagen`}</span></div>`);
  }
  const accs = gs.filter(g => g.acc != null).map(g => g.acc);
  if (accs.length >= 4) {
    const k = Math.min(10, Math.floor(accs.length / 2)), a = mean(accs.slice(-k)), b = mean(accs.slice(-2 * k, -k));
    tiles.push(`<div class="tile"><span>Genauigkeit, letzte ${k}</span><b>${num(a, 1)} %</b><span>${a >= b ? "+" : "−"}${num(Math.abs(a - b), 1)} zu den ${k} davor</span></div>`);
  }
  const ana = gs.filter(g => g.err);
  if (ana.length >= 4) {
    const k = Math.min(10, Math.floor(ana.length / 2)), e = ana.map(g => g.err.all), a = mean(e.slice(-k)), b = mean(e.slice(-2 * k, -k));
    tiles.push(`<div class="tile"><span>Fehler pro Partie, letzte ${k}</span><b>${num(a, 1)}</b><span>${a <= b ? "weniger" : "mehr"} als davor (${num(b, 1)})</span></div>`);
  }
  // Rating: letzter Stand pro Tag
  const rating = tcs.map(tc => {
    const m = new Map();
    for (const g of P.games) if (g.tc === tc && g.elo) m.set(Math.floor(g.t / DAY_S), [g.t, g.elo]);
    return { name: TC[tc], color: TC_COL[tc], pts: [...m.values()] };
  }).filter(s => s.pts.length);
  const accG = gs.filter(g => g.acc != null), acc = accG.map((g, i) => [i, g.acc]);
  const err = ana.map((g, i) => [i, g.err[o.theme] || 0]);
  const months = new Map();
  for (const g of gs) {
    const d = new Date(g.t * 1000), key = d.getFullYear() * 12 + d.getMonth();
    const m = months.get(key) || [Date.UTC(d.getFullYear(), d.getMonth(), 1) / 1000, 0, 0];
    m[1] += g.res; m[2]++; months.set(key, m);
  }
  const winrate = [...months.values()].filter(m => m[2] >= 5).map(m => [m[0], m[1] / m[2] * 100]);
  let solved = 0;
  const puz = P.log.map(([t, ok]) => [t, solved += ok]);
  const today = P.log.filter(([t]) => t >= now - DAY_S).length, week = P.log.filter(([t]) => t >= now - 7 * DAY_S).length;
  const theme = o.theme === "all" ? "alle Fehler" : P.themes[o.theme];
  let h = `<h2>Dein Fortschritt</h2>
    <div class="actions"><select id="pg-tc" aria-label="Zeitformat">${opt("nobullet", "Ohne Bullet", o.tc)}${opt("rapid", "Rapid", o.tc)}${opt("blitz", "Blitz", o.tc)}${opt("bullet", "Bullet", o.tc)}${opt("daily", "Täglich", o.tc)}${opt("all", "Alle", o.tc)}</select>
    ${lastStatus.queue ? '<button type="button" disabled>Analyse läuft ...</button>' : '<button type="button" id="pg-more">50 weitere Partien auswerten</button>'}</div>
    <div class="tiles">${tiles.join("")}</div>
    <div class="weak"><h3>Rating</h3>${chart(rating, { label: "Ratingverlauf" })}</div>
    <div class="weak"><h3>Genauigkeit pro Partie</h3><p class="dim">Punkte: einzelne Partien, in Spielreihenfolge. Linie: Schnitt der letzten 10. ${acc.length} ausgewertete Partien.</p>
      ${chart([{ color: "#338ced", pts: acc, dots: true, line: false, op: .45 }, { color: "#338ced", pts: smooth(acc, 10) }], { unit: " %", label: "Genauigkeit", dates: accG.map(g => g.t) })}</div>
    <div class="weak"><h3>Fehler pro Partie: ${esc(theme)}</h3>
      <div class="actions"><select id="pg-theme" aria-label="Thema">${opt("all", "Alle Fehler", o.theme)}${Object.entries(P.themes).map(([k, v]) => opt(k, v, o.theme)).join("")}</select>
      <select id="pg-avg" aria-label="Schnitt über">${[5, 10, 25, 50].map(k => opt(k, `Schnitt über ${k} Partien`, o.avg)).join("")}</select></div>
      <p class="dim">Punkte: jede ausgewertete Partie einzeln, in Spielreihenfolge. Linie: gleitender Schnitt über ${o.avg} Partien. Unten ist besser. ${ana.length} ausgewertete Partien.</p>
      ${chart([{ color: "#e76624", pts: err, dots: true, line: false, op: .45 }, { color: "#e76624", pts: smooth(err, o.avg) }], { yMin: 0, label: "Fehler pro Partie", dates: ana.map(g => g.t) })}</div>
    <div class="weak"><h3>Alle Partien: ${esc(theme)}</h3><p class="dim">Neueste zuerst. Klick öffnet die Partie in der Analyse.</p>
      ${ana.length ? `<table class="errlist"><tr><th>Datum</th><th>Gegner</th><th>Format</th><th>Genauigkeit</th><th>Fehler</th></tr>${ana.slice().reverse().slice(0, o.shown).map(g => {
        const r = g.res === 1 ? "win" : g.res === 0 ? "loss" : "draw";
        return `<tr data-gid="${esc(g.id)}"><td><i class="${r}" title="${{ win: "Gewonnen", loss: "Verloren", draw: "Remis" }[r]}"></i>${fmtDate(g.t)}</td><td>${esc(g.opp || "")}</td><td>${TC[g.tc] || esc(g.tc)}</td><td>${g.acc != null ? num(g.acc, 1) + " %" : "–"}</td><td><b>${g.err[o.theme] || 0}</b></td></tr>`;
      }).join("")}</table>${ana.length > o.shown ? `<div class="actions"><button type="button" id="pg-list-more">Mehr anzeigen (${ana.length - o.shown} weitere)</button></div>` : ""}` : '<p class="dim">Noch keine ausgewerteten Partien.</p>'}</div>
    <div class="weak"><h3>Punkte pro Monat</h3><p class="dim">Sieg 1, Remis ½. Nur Monate mit mindestens 5 Partien.</p>
      ${chart([{ color: "#00a888", pts: winrate, dots: true }], { yMin: 0, yMax: 100, unit: " %", label: "Punkte pro Monat" })}</div>
    <div class="weak"><h3>Üben</h3><p>Aufgaben heute: ${today}, letzte 7 Tage: ${week}. Insgesamt ${P.tries} Versuche, ${P.solved} Aufgaben zuletzt richtig gelöst.</p>
      ${P.log.length > 1 ? chart([{ color: "#d28e05", pts: puz }], { yMin: 0, label: "Gelöste Aufgaben" }) : '<p class="dim">Der Verlauf wird ab jetzt aufgezeichnet.</p>'}</div>`;
  $("#panel").innerHTML = h;
  $("#panel").scrollTop = top;
  $("#pg-tc").onchange = e => { o.tc = e.target.value; progPanel(); };
  $("#pg-theme").onchange = e => { o.theme = e.target.value; progPanel(); };
  $("#pg-avg").onchange = e => { o.avg = +e.target.value; progPanel(); };
  if ($("#pg-list-more")) $("#pg-list-more").onclick = () => { o.shown += 50; progPanel(); };
  document.querySelectorAll(".errlist tr[data-gid]").forEach(tr => tr.onclick = () => openGame(tr.dataset.gid));
  if ($("#pg-more")) $("#pg-more").onclick = async () => { $("#pg-more").disabled = true; await api("more", { n: 50 }).catch(() => {}); poll(); };
}

// ---------- Heute (Startseite) ----------
// Tagesplan aus dem Lernkonto: fällige Wiederholungen, wichtigste Schwäche, passende Lektion und Aufgaben, optional eine Partie.
let todayData = null;
async function loadToday() {
  if (!todayData) $("#panel").innerHTML = "<h2>Heute</h2><p>Wird geladen ...</p>";
  try { todayData = await api(`today?target=${+localStorage.getItem("eloGoal") || 1000}&done=${encodeURIComponent(lessonsDone().join(","))}`); }
  catch (e) {
    console.error("Heute", e);
    if (view === "today") $("#panel").innerHTML = `<h2>Heute</h2><p>Der Tagesplan konnte nicht berechnet werden. Lade die App neu (am PC Strg+F5).</p><p class="dim">${esc(e && e.message || e)}</p>`;
    return;
  }
  if (view === "today") todayPanel();
}
function todayPanel() {
  const T = todayData, P = T.progress, top = $("#panel").scrollTop, f = T.focus;
  const date = new Date().toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
  let h = `<h2>Heute <span class="dim today-date">${esc(date)}</span></h2>`;
  // Fortschritt des Tages
  h += `<div class="goalbar" role="img" aria-label="Tagesplan ${P.pct} % erledigt"><div style="width:${P.pct}%"></div><span>${P.all ? "Alles geschafft!" : `${P.n} von ${P.of} erledigt`}</span><span>${P.pct} %</span></div>`;
  const D = T.today;
  h += `<div class="tiles"><div class="tile"><span>Aufgaben heute</span><b>${D.puzzles}</b><span>${D.puzzles ? `${Math.round(100 * D.ok / D.puzzles)} % richtig` : "noch keine"}</span></div>
    <div class="tile"><span>Wiederholungen</span><b>${D.reps}</b><span>${T.items.some(i => i.kind === "rep") ? "heute fällig" : "keine fällig"}</span></div>
    <div class="tile"><span>Lektionen</span><b>${D.lessons}</b><span>heute</span></div>
    <div class="tile"><span>Partien</span><b>${D.bot}</b><span>gegen Bots</span></div></div>`;
  // Wichtigste Schwäche
  if (f) {
    const lv = LEVEL[f.level][0], tip = f.tips && f.tips.length ? f.tips[0].text : f.tip;
    h += `<div class="weak"><h3>Deine wichtigste Schwäche</h3>
      <div class="klist">${kontoRow(f)}</div>
      <p>${esc(tip)}</p>${f.tips && f.tips.length && tip !== f.tip ? `<p class="dim">${esc(f.tip)}</p>` : ""}
      <p class="dim">${f.recurring ? "Kommt in deinen Partien immer wieder vor." : "Noch keine wiederkehrende Schwäche: das ist dein schwächstes Thema."} Beherrschung ${f.score} von 100 (${lv}).</p></div>`;
  } else h += `<div class="weak"><h3>Deine wichtigste Schwäche</h3><p class="dim">${T.games < 5 ? `Noch zu wenig ausgewertete Partien (${T.games}). Ab 5 Partien zeigt das Lernkonto deine Schwächen.` : "Keine Schwäche erkannt. Weiter so: spielen, auswerten, Aufgaben lösen."}</p></div>`;
  // Tagesplan
  const btn = i => i.kind === "rep" ? `<button type="button" data-tgo="rep">Wiederholen</button>`
    : i.kind === "lesson" ? `<button type="button" data-tgo="lesson" data-id="${i.lesson}">Öffnen</button>`
    : i.kind === "puzzles" ? `<button type="button" data-tgo="puzzles" data-id="${i.theme}">Üben</button>`
    : i.kind === "conv" ? `<button type="button" data-tgo="conv">Konvertieren</button>`
    : `<button type="button" data-tgo="bot" data-id="${i.level}">Spielen</button>`;
  h += `<div class="weak"><h3>Dein Plan für heute${P.all ? ' <span class="good-text">– alles geschafft!</span>' : ""}</h3><ul class="plan">${T.items.map(i =>
    `<li class="${i.n >= i.of ? "done" : ""}"><span class="tick">${i.n >= i.of ? "✓" : `${i.n}/${i.of}`}</span><span>${esc(i.text)}${i.optional ? ' <small class="dim">(freiwillig)</small>' : ""}</span>${btn(i)}</li>`).join("")}</ul>
    <p class="dim">Der Plan kommt aus deinem Lernkonto: die Themen, die in deinen Partien immer wieder schiefgehen, zuerst. Die Aufgaben stammen aus deinen eigenen Partien. Nach jeder neuen Partie rechnet die App neu.${T.open ? ` ${T.open} Partien sind noch nicht ausgewertet.` : ""}</p>
    ${T.open && !lastStatus.queue ? '<div class="actions"><button type="button" id="t-more">50 weitere Partien auswerten</button></div>' : ""}</div>`;
  $("#panel").innerHTML = h;
  $("#panel").scrollTop = top;
  document.querySelectorAll("#panel [data-konto]").forEach(b => b.onclick = () => { weakSub = "konto"; kontoTheme = b.dataset.konto; setView("weak"); });
  document.querySelectorAll("#panel [data-tgo]").forEach(b => b.onclick = () => {
    const k = b.dataset.tgo, id = b.dataset.id;
    if (k === "rep") { trainTheme = ""; openPuzzle(); }
    else if (k === "puzzles") { trainTheme = id; openPuzzle(); }
    else if (k === "lesson") { setView("learn"); openLesson(id); }
    else if (k === "conv") openConv();
    else { setup.level = +id; setup.trainer = true; if (play && play.over) play = null; setView("play"); }
  });
  if ($("#t-more")) $("#t-more").onclick = async () => { $("#t-more").disabled = true; await api("more", { n: 50 }).catch(() => {}); poll(); };
}

// ---------- Elo-Ziel ----------
// Ziel-Rating + Format. Zeigt, welche Fehler dich vom Ziel trennen (Vergleich mit Gegnern auf Ziel-Niveau),
// und einen Tagesplan mit Aufgaben genau zu diesen Fehlern.
const goalOpt = { target: +localStorage.getItem("eloGoal") || 0, tc: localStorage.getItem("eloGoalTc") || "rapid",
  start: +localStorage.getItem("eloGoalStart") || 0, since: +localStorage.getItem("eloGoalSince") || 0, edit: false };
let goalData = null;
async function loadGoal() {
  if (!goalData) $("#panel").innerHTML = "<h2>Elo-Ziel</h2><p>Wird geladen ...</p>";
  const o = goalOpt;
  if (!o.edit && localStorage.getItem("eloGoal")) Object.assign(o, { target: +localStorage.getItem("eloGoal"), tc: localStorage.getItem("eloGoalTc") || "rapid",
    start: +localStorage.getItem("eloGoalStart") || 0 });   // kann von einem anderen Gerät kommen
  try { goalData = await api(`goal?target=${o.target || 1000}&tc=${o.tc}`); }
  catch (e) {
    console.error("Ziel", e);
    if (view === "goal") $("#panel").innerHTML = `<h2>Elo-Ziel</h2><p>Das Ziel konnte nicht berechnet werden. Lade die App neu (am PC Strg+F5).</p><p class="dim">${esc(e && e.message || e)}</p>`;
    return;
  }
  if (!o.target) {   // erstes Öffnen: nächster sinnvoller Schritt, z. B. 800 -> 1000
    o.target = goalData.current ? Math.ceil((goalData.current + 150) / 100) * 100 : 1000;
    o.edit = true;
    goalData = await api(`goal?target=${o.target}&tc=${o.tc}`).catch(() => goalData);
  }
  if (view === "goal") goalPanel();
}
function saveGoal(target, tc) {
  const o = goalOpt, changed = target !== +localStorage.getItem("eloGoal") || tc !== localStorage.getItem("eloGoalTc");
  Object.assign(o, { target, tc, edit: false });
  localStorage.setItem("eloGoal", target); localStorage.setItem("eloGoalTc", tc);
  if (changed) { o.start = 0; o.since = Math.floor(Date.now() / 1000); localStorage.setItem("eloGoalSince", o.since); localStorage.removeItem("eloGoalStart"); }
  goalData = null;
  loadGoal();
}
function goalPanel() {
  const G = goalData, o = goalOpt, top = $("#panel").scrollTop, cur = G.current;
  if (cur && !o.start && localStorage.getItem("eloGoal")) { o.start = cur; localStorage.setItem("eloGoalStart", cur); }
  const opt = (v, t, c) => `<option value="${v}"${v === c ? " selected" : ""}>${t}</option>`;
  const tcName = { rapid: "Rapid", blitz: "Blitz", daily: "Täglich", all: "alle Formate" }[G.tc];
  let h = `<h2>Dein Weg zu ${G.target}</h2>`;
  if (o.edit) h += `<div class="actions goalset"><label>Ziel <input type="text" inputmode="numeric" id="g-target" maxlength="5" value="${G.target}" aria-label="Ziel-Rating"></label>
    <select id="g-tc" aria-label="Format">${opt("rapid", "Rapid", o.tc)}${opt("blitz", "Blitz", o.tc)}${opt("daily", "Täglich", o.tc)}</select>
    <button type="button" class="primary" id="g-save">Ziel speichern</button></div><p id="g-msg" class="bad-text" role="alert"></p>`;
  if (!o.edit) h += `<div class="actions"><button type="button" class="quiet" id="g-edit">Ziel ändern (${G.target}, ${tcName})</button></div>`;
  // Fortschritt Richtung Ziel
  let ratingChart = "";
  if (cur) {
    const start = Math.min(o.start || cur, cur, G.target - 1), pct = Math.max(0, Math.min(100, (cur - start) / (G.target - start) * 100));
    const left = G.target - cur;
    h += `<div class="tiles"><div class="tile"><span>${tcName}-Rating jetzt</span><b>${cur}</b><span>${G.month != null ? `${cur - G.month >= 0 ? "+" : "−"}${Math.abs(cur - G.month)} in 30 Tagen` : ""}</span></div>
      <div class="tile"><span>Ziel</span><b>${G.target}</b><span>${left > 0 ? `noch ${left} Punkte` : "erreicht!"}</span></div>
      ${G.me.all != null ? `<div class="tile"><span>Fehler pro Partie</span><b>${num(G.me.all, 1)}</b><span>${G.bench ? `Ziel-Niveau: ${num(G.bench.all, 1)}` : ""}</span></div>` : ""}</div>
      <div class="goalbar" role="img" aria-label="Fortschritt ${Math.round(pct)} %"><div style="width:${pct}%"></div><span>${start}</span><span>${G.target}</span></div>`;
    if (left <= 0) h += `<p class="good-text">Ziel erreicht. Setz dir das nächste: ${Math.ceil((cur + 150) / 100) * 100}?</p>`;
    const since = G.ratings.filter(r => r[0] >= Date.now() / 1000 - 90 * DAY_S), pts = (since.length >= 2 ? since : G.ratings.slice(-30));
    if (pts.length >= 2) ratingChart = `<div class="weak"><h3>Rating, letzte Zeit</h3>${chart([{ name: tcName, color: "#338ced", pts }, { name: "Ziel " + G.target, color: "#5c8f2e", pts: [[pts[0][0], G.target], [pts.at(-1)[0], G.target]] }], { label: "Rating und Ziel" })}</div>`;
  } else h += `<p class="dim">Noch keine gewertete ${tcName}-Partie gefunden. Drück oben auf Aktualisieren.</p>`;
  // Was trennt dich vom Ziel?
  const head = h;
  h = "";
  const T = Object.fromEntries(G.themes.map(t => [t.id, t]));
  if (G.games < 5) {
    h += `<div class="weak"><h3>Zu wenig ausgewertete Partien</h3><p>Für den Vergleich brauche ich mindestens 5 ausgewertete Partien, besser 20.</p><div class="actions"><button type="button" id="g-more">50 Partien auswerten</button></div></div>`;
  } else {
    const B = G.bench;
    h += `<div class="weak"><h3>Was dich von ${G.target} trennt</h3>
      <p class="dim">Deine letzten ${G.games} ausgewerteten Partien im Vergleich mit ${B ? (B.how === "near" ? `${B.n} Gegnern mit Rating ${B.lo}–${B.hi}` : `einer Schätzung aus ${B.n} Gegnern (Rating ${B.lo}–${B.hi})`) : "deinen Gegnern"}. Das sind die Fehler, die Spieler auf ${G.target} schon seltener machen.</p>`;
    if (B) h += `<p>Fehler pro Partie: du <b>${num(G.me.all, 1)}</b>, Ziel-Niveau <b>${num(B.all, 1)}</b>. Grobe Patzer (−20 % und mehr): du <b>${num(G.me.big, 1)}</b>, Ziel-Niveau <b>${num(B.big, 1)}</b>.${G.me.acc != null && B.acc != null ? ` Genauigkeit: du ${num(G.me.acc, 1)} %, Ziel-Niveau ${num(B.acc, 1)} %.` : ""}</p>`;
    if (!G.focus.length) h += `<p class="good-text">Bei keinem Thema machst du deutlich mehr Fehler als Spieler auf ${G.target}. Jetzt zählt vor allem: mehr Partien spielen und auswerten.</p>`;
    const rows = G.themes.filter(t => t.me >= 0.05 || G.focus.includes(t.id)).slice(0, 9);
    h += `<table class="goaltab"><tr><th>Fehler</th><th>Du</th><th>Ziel</th><th>Letzte 10</th><th></th></tr>${rows.map(t => {
      const f = G.focus.includes(t.id), ok = t.bench != null && t.last10 <= t.bench;
      return `<tr class="${f ? "focus" : ""}"><td>${esc(t.name)}</td><td>${num(t.me, 2)}</td><td>${t.bench == null ? "–" : num(t.bench, 2)}</td>
        <td class="${ok ? "good-text" : t.bench != null && t.last10 > t.me ? "bad-text" : ""}">${num(t.last10, 2)}${ok ? " ✓" : ""}</td>
        <td><button type="button" class="${f ? "" : "quiet"}" data-train="${t.id}">Üben</button></td></tr>`;
    }).join("")}</table><p class="dim">Fehler pro Partie. „Ziel“ = so oft machen Spieler auf ${G.target} diesen Fehler. ✓ = in deinen letzten 10 Partien schon auf Ziel-Niveau.</p></div>`;
    // Die 3 wichtigsten Fehler mit Tipp
    if (G.focus.length) {
      const save = G.focus.reduce((s, id) => s + Math.max(0, T[id].gap), 0);
      h += `<div class="weak"><h3>Deine ${G.focus.length === 1 ? "wichtigste Baustelle" : `${G.focus.length} wichtigsten Baustellen`}</h3>
        <p>Wenn du diese Fehler auf Ziel-Niveau senkst, sind das etwa <b>${num(save, 1)} Fehler weniger pro Partie</b>. Genau das bringt die Punkte.</p>
        ${G.focus.map((id, i) => {
          const t = T[id], trend = t.older != null && t.newer != null && Math.abs(t.newer - t.older) > .15 * Math.max(t.older, .1)
            ? `<span class="${t.newer < t.older ? "good-text" : "bad-text"}">${t.newer < t.older ? "Wird besser" : "Zuletzt öfter"}: ${num(t.older, 2)} → ${num(t.newer, 2)}</span>` : "";
          return `<div class="goalfocus"><b>${i + 1}. ${esc(t.name)}</b> <span class="dim">${num(t.me, 2)} statt ${num(t.bench ?? 0, 2)} pro Partie</span> ${trend}<p class="dim">${esc(t.tip)}</p></div>`;
        }).join("")}</div>`;
    }
  }
  // Der Tagesplan steht auf der Startseite "Heute" (aus dem Lernkonto), hier nur der Verweis
  const gap = h;
  h = `<div class="weak"><h3>Heute</h3><p>Dein Tagesplan (Wiederholungen, wichtigste Schwäche, Lektion, Aufgaben) steht jetzt auf der Startseite „Heute“. Er kommt aus deinem Lernkonto.</p>
    <div class="actions"><button type="button" id="g-today">Zum Tagesplan</button></div></div>`;
  $("#panel").innerHTML = head + h + gap + ratingChart;   // Tagesplan oben, dann Vergleich, dann Verlauf
  $("#panel").scrollTop = top;
  if ($("#g-edit")) $("#g-edit").onclick = () => { o.edit = true; goalPanel(); };
  if ($("#g-save")) $("#g-save").onclick = () => {
    // "1.000", "1000 Elo" usw. akzeptieren; ein ungültiges Zahlenfeld liefert value "" -> Hinweis statt nichts
    const raw = String($("#g-target").value || $("#g-target").getAttribute("value") || "").replace(/[^0-9]/g, "");
    const t = Math.round(+raw / 50) * 50;
    if (!(t >= 400 && t <= 3000)) { $("#g-msg").textContent = "Bitte eine Zahl zwischen 400 und 3000 eingeben, z. B. 1000."; $("#g-target").focus(); return; }
    $("#g-save").disabled = true; $("#g-save").textContent = "Wird gespeichert ...";
    try { saveGoal(t, $("#g-tc").value); } catch (e) { console.error(e); $("#g-msg").textContent = "Speichern hat nicht geklappt: " + (e.message || e); $("#g-save").disabled = false; }
  };
  if ($("#g-target")) $("#g-target").onkeydown = e => { if (e.key === "Enter") $("#g-save").click(); };
  if ($("#g-tc")) $("#g-tc").onchange = e => { o.tc = e.target.value; goalData = null; loadGoal(); };
  document.querySelectorAll("#panel [data-train]").forEach(b => b.onclick = () => { trainTheme = b.dataset.train; openPuzzle(); });
  if ($("#g-today")) $("#g-today").onclick = () => setView("today");
  document.querySelectorAll("#g-more").forEach(b => b.onclick = async () => { b.disabled = true; await api("more", { n: 50 }).catch(() => {}); poll(); });
}

// ---------- Bedienung ----------
function nav(k) {
  if (view === "play" && play && play.moves.length) {
    const n = play.at ?? play.moves.length, to = Math.max(0, Math.min(play.moves.length, { first: 0, prev: n - 1, next: n + 1, last: play.moves.length }[k]));
    play.at = to >= play.moves.length ? null : to;
    return showPlay();
  }
  if (view !== "review") return;
  go({ first: 0, prev: ply - 1, next: ply + 1, last: review.moves.length }[k]);
}
document.querySelectorAll("[data-nav]").forEach(b => b.onclick = () => nav(b.dataset.nav));
addEventListener("keydown", e => {
  const k = { ArrowLeft: "prev", ArrowRight: "next", Home: "first", End: "last" }[e.key];
  if (k && (view === "review" || view === "play") && !["SELECT", "INPUT"].includes(e.target.tagName)) { e.preventDefault(); nav(k); }
  if ((e.key === "b" || e.key === "B") && view === "review" && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && !e.ctrlKey && !e.metaKey && !e.altKey) toggleBest();
});
$("#flip").onclick = () => {
  if (view === "review") { board.flip = !board.flip; go(ply); }
  else if (view === "train") { board.flip = !board.flip; draw(); }
  else if (play) { play.flip = !play.flip; showPlay(); }
};
$("#tab-today").onclick = () => setView("today");
$("#tab-games").onclick = () => setView("games");
$("#tab-play").onclick = () => setView("play");
$("#tab-train").onclick = () => lastPractice === "learn" ? setView("learn") : openTrain();
$("#tab-stand").onclick = () => { weakSub = ""; setView(lastStand); };
$("#tab-set").onclick = () => setView("set");
// ---------- Reiter Einstellungen (EINSTELLUNGEN-PATCH) ----------
function settingsPanel() {
  const bt = localStorage.getItem("boardTheme") || "blue";
  $("#panel").innerHTML = `<h2>Töne</h2>
    <label class="check"><input type="checkbox" id="s-on"${sound.level !== "off" ? " checked" : ""}><span>Töne an</span></label>
    <div class="volrow"><span>Lautstärke</span><input type="range" id="s-vol" min="5" max="100" step="5" value="${sound.vol}"${sound.level === "off" ? " disabled" : ""}><span id="s-pct">${sound.vol} %</span><button type="button" id="s-test"${sound.level === "off" ? " disabled" : ""}>Testen</button></div>
    <h2>Figuren</h2><div class="setgrid">${PIECE_SETS.map(([id, t]) => {
      const u = c => setUrl(id, c);
      return `<button type="button" data-ps="${id}" class="${id === pieceSet ? "on" : ""}"><span class="pcs">${["wK", "wN", "bQ", "bB"].map(c => `<i style="background-image:url(&quot;${u(c)}&quot;)"></i>`).join("")}</span><span>${t}</span></button>`;
    }).join("")}</div>
    <h2>Brett</h2><div class="setgrid">${BOARDS.map(([id, t, l, d]) =>
      `<button type="button" data-bt="${id}" class="${id === bt ? "on" : ""}"><span class="sw" style="background:conic-gradient(${d} 25%, ${l} 0 50%, ${d} 0 75%, ${l} 0) 0 0 / 50% 100%"></span><span>${t}</span></button>`).join("")}</div>
    <p class="dim">Gilt überall: Spielen, Üben, Konvertieren und Analyse. Wird gespeichert.</p><div id="syncbox"></div>`;
  window.syncPanel && window.syncPanel($("#syncbox"));
  fetch("sw.js", { cache: "no-cache" }).then(r => r.text()).then(t => { const m = t.match(/VERSION = "([^"]+)"/); if (m && $("#syncbox")) $("#syncbox").insertAdjacentHTML("afterend", `<p class="dim">App-Version ${m[1]}</p>`); }).catch(() => {});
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
    $("#sync").disabled = s.sync === "running";
    if (old.sync !== s.sync || old.current !== s.current || old.rev !== s.rev || (s.sync === "running" && old.text !== s.text)) { await loadGames(); if (view === "weak") loadProfile(); if (view === "prog") loadProgress(); if (view === "goal" && !goalOpt.edit) loadGoal(); if (view === "today") loadToday(); }
    if (play && play.whyWait && play.saved && games.some(g => g.id === play.saved && g.done)) {
      const p = play;
      p.whyWait = false;
      try { const d = await api("game?id=" + encodeURIComponent(p.saved)); if (d.why) p.review = d; } catch { /* dann eben nur in der Partieanalyse */ }
      if (play === p) refresh();
    }
    // Nachanalyse einer geoeffneten Partie fertig: Erklaerungen neu laden, Stellung bleibt
    if (view === "review" && review.analysis && s.deep_done === review.id && old.deep_done !== s.deep_done) {
      const id = review.id, d = await api("game?id=" + encodeURIComponent(id));
      if (view === "review" && review.id === id) { review = d; reviewPanel(); go(ply); }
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
(async () => {
  setView("today");
  try { levels = await api("levels"); await api("sync", {}); await loadGames(); } catch { /* poll zeigt den Fehler */ }
  poll();
})();
