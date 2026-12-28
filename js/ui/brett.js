"use strict";
// Grundlagen: Hilfsfunktionen, Brett, Material, eigene Pfeile, Töne, Figuren und Brettfarben.
// Normales Skript (kein Modul): alle Dateien unter js/ui/ und app.js teilen sich die globalen Namen.
// Ladereihenfolge steht in js/main.js (UI_FILES).
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";
const STAR = '<svg viewBox="0 0 24 24"><path d="M12 1l3.2 7.3 7.8.8-5.900 5.200 1.700 7.700L12 18l-6.800 4 1.700-7.700L1 9.100l7.800-.8z"/></svg>';
const THUMB = '<svg viewBox="0 0 24 24"><path d="M1 10h5v12H1zM8 10l5-9c2 0 3 1.500 2.600 3.500L14.800 9H21c1.500 0 2.300 1.200 2 2.500l-2 8.500c-.3 1.200-1.200 2-2.500 2H8z"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24"><path d="M9 21L1 13l3.200-3.200L9 14.600 19.800 3.800 23 7z"/></svg>';
const CROSS = '<svg viewBox="0 0 24 24"><path d="M5 2l7 7 7-7 3 3-7 7 7 7-3 3-7-7-7 7-3-3 7-7-7-7z"/></svg>';
const BOOK_ICON = '<svg viewBox="0 0 24 24"><path d="M2 4c3-1 6.500-1 10 1.500C15.500 3 19 3 22 4v16c-3-1-6.500-1-10 1.500C8.500 19 5 19 2 20z"/></svg>';
// "book" ist nur eine Anzeige-Klasse (Partieanalyse: Buchzuege der Eroeffnungsliste), die Analyse selbst vergibt sie nie
const CLS = {
  brilliant: ["!!", "Brillant"], great: ["!", "Großartig"], best: [STAR, "Bester Zug"],
  excellent: [THUMB, "Exzellent"], good: [CHECK, "Gut"], book: [BOOK_ICON, "Buchzug"], inaccuracy: ["?!", "Ungenauigkeit"],
  mistake: ["?", "Fehler"], miss: [CROSS, "Verpasst"], blunder: ["??", "Patzer"],
};
const BAD = ["mistake", "miss", "blunder"];
const TC = { bullet: "Bullet", blitz: "Blitz", rapid: "Rapid", daily: "Täglich", classical: "Klassisch", import: "Importiert", bot: "Bot" };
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
  if (!board.noCoord) for (let i = 0; i < 8; i++) {   // Koordinaten-Training: Beschriftung aus
    add("coord", (board.flip ? "h" : "a") + (i + 1)).textContent = i + 1;
    add("coord file", "abcdefgh"[i] + (board.flip ? 8 : 1)).textContent = "abcdefgh"[i];
  }
  if (board.paint) for (const [s, p] of Object.entries(board.paint)) {   // Koordinaten-Training: gesuchtes Feld, Antwort, Farbkarte
    const d = add("paint " + (p.cls || ""), s);
    d.style.background = p.bg || ""; d.textContent = p.text || ""; d.title = p.title || "";
  }
  if (board.last) { add("hl", board.last.slice(0, 2)); add("hl", board.last.slice(2, 4)); }
  if (board.hot) for (const s of board.hot) add("hot", s);   // Animation: hier geht Material verloren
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
  // Programm-Pfeile sehen genauso aus wie selbst gezeichnete (arrowShape, Deckkraft .72):
  // gruen = bester Zug, rot (board.bad) = eigener Fehlerzug, in der Partieanalyse ist der beste Zug orange.
  const ana = typeof view !== "undefined" && view === "review";
  let svg = "";
  for (const [u, c] of [[board.bad, "r"], [board.arrow, ana ? "o" : "g"]]) {
    if (!u || u.slice(0, 2) === u.slice(2, 4)) continue;
    svg += penArrow(arrowShape(u.slice(0, 2), u.slice(2, 4)), `rgb(${PEN_ARROW[c]})`);
  }
  if (svg) el.insertAdjacentHTML("beforeend", `<svg class="arrows" viewBox="0 0 8 8">${svg}</svg>`);
  userArrows(el);
  keepHeld(el, pcs);
  if (board.big) add("big", "a1").textContent = board.big;   // Koordinaten-Training: gesuchte Koordinate groß über dem Brett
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
// Gruppen-Deckkraft: Schaft und Spitze überlappen ohne dunkle Stelle
const penArrow = (s, c) => `<g opacity=".72"><polyline points="${s.line}" fill="none" stroke="${c}" stroke-width="${s.W}" stroke-linejoin="miter" stroke-linecap="butt"/><polygon points="${s.head}" fill="${c}"/></g>`;
function userArrows(el) {
  const arrows = drawn.filter(d => d.from !== d.to);
  if (!arrows.length) return;
  let svg = '<svg class="arrows user" viewBox="0 0 8 8">';
  for (const d of arrows) {
    svg += penArrow(arrowShape(d.from, d.to), `rgb(${PEN_ARROW[d.color]})`);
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

