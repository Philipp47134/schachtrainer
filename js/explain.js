// Regelbasierte Erklaerungen fuer Fehler (ohne Sprachmodell).
// Liefert [Tag, Text]. Zuerst: Was passiert nach dem Partiezug (Engine-Linie q.pv)?
// Dann: Was haette der beste Zug (p.pv) gebracht? Zuletzt Stellungsmerkmale
// (Entwicklung, Dame zu frueh, Koenigssicherheit, Bauernstruktur, Abtausch, Tempo, Freibauer).
import { Move, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, DIRS, sqName, file, rank, square, attacksOn, attackersOn } from "./pc.js";
import { VAL, see, material, san_de, line_de, de } from "./analysis.js";
import { decide } from "./befund.js";
import { phase } from "./regeln.js";
import { pawnsOnly, rooksOnly, opposition, inSquare, squareText, rookAndPasser } from "./endgame.js";
import { strategicFindings, tagOf as stratTag, textOf as stratText } from "./strategie.js";
import { gAfter, kingSq, inCheckG, defendedG, gainG, capturesG, forkG, lineTactic, discovered } from "./motive.js";
export { gAfter };

export const EXPLAIN_VERSION = 9;   // 9: Phase H (strategische Befunde)
// Laenge der Varianten fuer Materialbilanzen: 8 Halbzuege, mit Nachanalyse bis 20 (bis zur ruhigen Stellung)
let PL = 8;
export const FALLBACK_TAG = "Bessere Fortsetzung verpasst";
const NAME = { [PAWN]: "Bauer", [KNIGHT]: "Springer", [BISHOP]: "Läufer", [ROOK]: "Turm", [QUEEN]: "Dame", [KING]: "König" };
// Akkusativ mit Artikel ("greift den Springer an")
const ACC = { [PAWN]: "den Bauern", [KNIGHT]: "den Springer", [BISHOP]: "den Läufer", [ROOK]: "den Turm", [QUEEN]: "die Dame", [KING]: "den König" };
const NOM = { [PAWN]: "Der Bauer", [KNIGHT]: "Der Springer", [BISHOP]: "Der Läufer", [ROOK]: "Der Turm", [QUEEN]: "Die Dame", [KING]: "Der König" };
const val = t => t === KING ? 100 : VAL[t];
const at = (t, s) => `${ACC[t]} auf ${sqName(s)}`;
const list = a => a.length > 1 ? a.slice(0, -1).join(", ") + " und " + a[a.length - 1] : a[0] || "";
const um = m => typeof m === "string" ? Move.from_uci(m) : m;
const pawnStr = n => n === 1 ? "einen Bauern" : `${n} Bauern`;
const matStr = n => n >= 9 ? "die Dame" : n === 5 ? "einen Turm" : n === 3 ? "eine Leichtfigur" : n === 1 ? "einen Bauern" : `Material im Wert von ${n} Bauern`;
const evalStr = cp => {
  if (Math.abs(cp) >= 9000) return cp > 0 ? "Matt" : "Matt gegen dich";
  const v = (cp / 100).toFixed(1).replace(".", ",");
  return cp > 0 ? "+" + v : cp < 0 ? "−" + v.slice(1) : "0,0";
};

// ---------- Brett-Hilfen ----------
// Schnelle Rasterfunktionen (Array 64 von {type,color}|null); chess.js nur fuer Legalitaet der Engine-Linien und SAN.
function play(b, m) { const c = b.copy(false); c.push(um(m)); return c; }
function tryPush(c, m) { try { c.push(m); return true; } catch (e) { return false; } }
// Was koennte eine Seite sofort mit Gewinn schlagen? -> [{sq, type, gain, m}]
function winningCaptures(g, side, min = 1) {
  const out = [];
  for (const m of capturesG(g, side)) {
    const gn = gainG(g, m);
    if (gn >= min) out.push({ sq: m.to_square, type: g[m.to_square].type, gain: gn, m });
  }
  return out.sort((x, y) => y.gain - x.gain);
}
// Drohungen gegen die Seite am Zug (was koennte der Gegner schlagen, wenn er dran waere?)
function threatsAgainstMover(b, min = 2) { return b.is_check() ? [] : winningCaptures(b.grid(), !b.turn, min); }
function pvBoards(b, pv, n) {
  const c = b.copy(false), out = [];
  for (let i = 0; i < Math.min(n, pv.length); i++) {
    const m = Move.from_uci(pv[i]), g = c.grid(), side = c.turn;
    if (!tryPush(c, m)) break;
    out.push({ g, side, m });
  }
  return { list: out, end: c };
}
// Variante bis zur letzten ruhigen Stellung kuerzen (letzter Zug kein Schlag/keine Umwandlung, kein Schach; oder Matt).
// Ohne ruhige Stellung bleibt die Variante ganz (dann schaetzt net() den Rueckschlag am Ende mit SEE).
// Gemessen (Phase 2): Bilanzen ueber 12 Halbzuege hinaus machen die Erklaerungen schlechter, weil spaete
// Schlagzuege der Variante Folgen und nicht Ursache des Fehlers sind. Die Varianten selbst sind 16-20 Halbzuege lang.
export const BILANZ_PLIES = 12;
export function settle(b, pv, plies = BILANZ_PLIES) {
  const c = b.copy(false);
  let n = 0;
  for (let i = 0; i < Math.min(plies, pv.length); i++) {
    const mv = Move.from_uci(pv[i]);
    if (!c.is_legal(mv)) break;
    const cp = c.is_capture(mv) || !!mv.promotion;
    c.push(mv);
    if ((!cp && !c.is_check()) || c.is_checkmate()) n = i + 1;
  }
  return n ? pv.slice(0, n) : pv.slice(0, plies);
}
// Materialbilanz der Seite am Zug am Ende der Variante (gerade Halbzuege; ungerades Ende mit SEE)
function net(b, ucis, plies = PL, evenSee = true) {
  const me = b.turn, c = b.copy(false), base = material(b, me);
  let n = 0, lastCap = false;
  for (let i = 0; i < Math.min(plies, ucis.length); i++) {
    const mv = Move.from_uci(ucis[i]), cap = c.is_legal(mv) && c.is_capture(mv);
    if (!tryPush(c, mv)) break;
    n = i + 1; lastCap = cap;
  }
  let v = material(c, me) - base;
  // Variante endet mitten im Abtausch: ausstehenden Rueckschlag mit SEE abschaetzen (beide Seiten gleich behandeln)
  if (n % 2 === 1) v -= see(c.grid(), Move.from_uci(ucis[n - 1]).to_square, c.turn);
  else if (evenSee && n && lastCap) v += see(c.grid(), Move.from_uci(ucis[n - 1]).to_square, c.turn);
  return v;
}
// Bester Zwischenstand fuer die Seite am Zug entlang der Variante
function lineGain(b, pv, plies = PL) {
  const me = b.turn, c = b.copy(false), base = material(b, me);
  let best = null, n = 0;
  for (let i = 0; i < Math.min(plies, pv.length); i++) {
    if (!tryPush(c, Move.from_uci(pv[i]))) break;
    n = i + 1;
    if (i % 2 === 1) best = best === null ? material(c, me) - base : Math.max(best, material(c, me) - base);
  }
  if (n % 2 === 1) {
    const v = material(c, me) - base - see(c.grid(), Move.from_uci(pv[n - 1]).to_square, c.turn);
    best = best === null ? v : Math.max(best, v);
  }
  return best ?? 0;
}
// Neue Angriffe des gezogenen Steins auf wertvolle Ziele
function newAttacks(g, m) {
  const me = g[m.from_square].color, n = gAfter(g, m), pt = n[m.to_square].type, out = [];
  if (see(n, m.to_square, !me) >= 1) return out;    // Stein wird einfach geschlagen
  for (const t of attacksOn(n, m.to_square)) {
    const q = n[t];
    if (!q || q.color === me || q.type === KING) continue;
    if (val(q.type) > val(pt) || (!defendedG(n, t) && VAL[q.type] >= 1)) out.push({ type: q.type, sq: t });
  }
  return out.sort((x, y) => val(y.type) - val(x.type));
}

// ---------- Stellungsmerkmale ----------
function pawnInfo(b, color) {
  const mine = b.pieces(PAWN, color), theirs = b.pieces(PAWN, !color), files = Array(8).fill(0);
  mine.forEach(s => files[file(s)]++);
  let isolated = 0, doubled = 0;
  const passed = [];
  for (let f = 0; f < 8; f++) {
    if (files[f] > 1) doubled += files[f] - 1;
    if (files[f] && !(files[f - 1] || 0) && !(files[f + 1] || 0)) isolated += files[f];
  }
  for (const s of mine) {
    const blocked = theirs.some(t => Math.abs(file(t) - file(s)) <= 1 && (color ? rank(t) > rank(s) : rank(t) < rank(s)));
    if (!blocked) passed.push(s);
  }
  return { isolated, doubled, passed, files };
}
const isPassed = (b, s) => { const p = b.piece_at(s); return !!p && p.type === PAWN && pawnInfo(b, p.color).passed.includes(s); };
function shield(b, color) {
  const k = b.king(color);
  if (k === null) return null;
  const back = color ? 0 : 7, f = file(k);
  if (rank(k) !== back || (f > 2 && f < 5)) return null;     // nur fuer rochierten / seitlichen Koenig
  let n = 0;
  for (let df = -1; df <= 1; df++) {
    const x = f + df;
    if (x < 0 || x > 7) continue;
    for (const dr of [1, 2]) { const p = b.piece_at(square(x, back + (color ? dr : -dr))); if (p && p.type === PAWN && p.color === color) { n++; break; } }
  }
  return n;
}
const HOME = { true: { [KNIGHT]: [1, 6], [BISHOP]: [2, 5] }, false: { [KNIGHT]: [57, 62], [BISHOP]: [58, 61] } };
function undeveloped(b, color) {
  let n = 0;
  for (const t of [KNIGHT, BISHOP]) for (const s of HOME[color][t]) { const p = b.piece_at(s); if (p && p.type === t && p.color === color) n++; }
  return n;
}
function isDeveloping(b, m) {
  m = um(m);
  const p = b.piece_at(m.from_square);
  if (!p) return false;
  if (b.is_castling(m)) return true;
  return (p.type === KNIGHT || p.type === BISHOP) && HOME[p.color][p.type].includes(m.from_square);
}
function openFile(b, f, color) {
  const own = b.pieces(PAWN, color).some(s => file(s) === f), opp = b.pieces(PAWN, !color).some(s => file(s) === f);
  return own ? null : opp ? "halboffene" : "offene";
}
const center = s => { const f = file(s), r = rank(s); return Math.max(Math.abs(f - 3.5), Math.abs(r - 3.5)); };

// ---------- Motiv eines Zuges (ein Satzteil, z. B. "greift die Dame auf d8 an") ----------
export function motive(b, m, pv = [], opts = {}) {
  m = um(m);
  if (!b.is_legal(m)) return null;
  const me = b.turn, p = b.piece_at(m.from_square), g = b.grid(), a = play(b, m), ag = a.grid();
  if (a.is_checkmate()) return { tag: "mate", text: "setzt matt" };
  if (pv.length >= 3) {
    const { list: l, end } = pvBoards(b, pv, 7);
    if (l.length % 2 === 1 && end.is_checkmate()) return { tag: "mate", text: `führt zum Matt (${line_de(b, pv, 7)})` };
  }
  const lg = pv.length ? net(b, pv) : (b.is_capture(m) ? gainG(g, m) : 0);
  if (b.is_capture(m) && lg >= 1) {
    const t = b.piece_type_at(m.to_square) || PAWN;
    if (lg >= 2 && gainG(g, m) >= 2) return { tag: "win", text: `gewinnt ${t === PAWN ? "einen Bauern" : at(t, m.to_square)}`, gain: lg, sqs: [[t, m.to_square]] };
    if (lg === 1 && t === PAWN) return { tag: "pawn", text: "gewinnt einen Bauern", gain: 1, sqs: [[PAWN, m.to_square]] };
  }
  const fk = forkG(g, m);
  if (fk.length >= 2 && (lg >= 2 || !pv.length)) {
    const n = gAfter(g, m), sqs = attacksOn(n, m.to_square).filter(x => n[x] && n[x].color !== me && fk.includes(n[x].type)).map(x => [n[x].type, x]);
    return { tag: "fork", text: `greift ${list(fk.map(t => NAME[t]))} gleichzeitig an (Gabel)`, gain: lg, sqs };
  }
  const lt = lineTactic(ag, m.to_square);
  if (lt && (lg >= 2 || !pv.length)) {
    const [x, xs] = lt.front, [y, ys] = lt.back;
    return lt.kind === "pin"
      ? { tag: "pin", text: `fesselt ${at(x, xs)} an ${ACC[y]}`, gain: lg, sqs: [[x, xs], [y, ys]] }
      : { tag: "skewer", text: `greift ${at(x, xs)} an, dahinter steht ${y === QUEEN ? "die" : "der"} ${NAME[y]} auf ${sqName(ys)} (Spieß)`, gain: lg, sqs: [[x, xs], [y, ys]] };
  }
  const dc = discovered(g, m);
  if (dc.length && (lg >= 2 || a.is_check()) && p.type !== KING) {
    const d = dc[0];
    return { tag: "disc", text: `gibt die Linie ${d.by === QUEEN ? "der Dame" : d.by === ROOK ? "des Turms" : "des Läufers"} frei, die nun ${at(d.type, d.sq)} angreift (Abzug)`, gain: lg, sqs: dc.map(x => [x.type, x.sq]) };
  }
  if (lg >= 2 && (pv.length >= 6 || b.is_capture(m) || a.is_check())) return { tag: "combo", text: `gewinnt Material: ${line_de(b, pv, 5)}`, gain: lg };
  if (m.promotion || (p.type === PAWN && isPassed(b, m.from_square) && (me ? rank(m.to_square) >= 4 : rank(m.to_square) <= 3)))
    return { tag: "passer", text: m.promotion ? "wandelt den Bauern um" : "schiebt den Freibauern nach vorne" };
  // rettet eine bedrohte Figur?
  const thr = threatsAgainstMover(b, 2);
  if (thr.length && !opts.noSave) {
    const after = new Set(winningCaptures(ag, !me, 2).map(x => x.sq));
    const saved = thr.find(x => !after.has(x.sq === m.from_square ? m.to_square : x.sq));
    if (saved) {
      const ct = b.is_capture(m) ? (b.piece_type_at(m.to_square) || PAWN) : null, chk = a.is_check() ? " mit Schach" : "";
      const txt = ct ? `schlägt ${at(ct, m.to_square)}${chk} und ${saved.sq === m.from_square ? `bringt dabei ${ACC[saved.type]} in Sicherheit` : `wehrt so die Drohung gegen ${at(saved.type, saved.sq)} ab`}`
        : saved.sq === m.from_square ? `bringt ${ACC[saved.type]}${chk} nach ${sqName(m.to_square)} in Sicherheit` : `wehrt die Drohung gegen ${at(saved.type, saved.sq)} ab`;
      return { tag: "save", sq: saved.sq, type: saved.type, text: txt };
    }
  }
  if (b.is_castling(m)) return { tag: "castle", text: "bringt den König mit der Rochade in Sicherheit" };
  if (b.is_capture(m) && lg >= 0) {
    const t = b.piece_type_at(m.to_square) || PAWN;
    if (t !== PAWN) return { tag: "trade", text: `tauscht ${at(t, m.to_square)} ab` };
    if (p.type === PAWN) return { tag: "pawntrade", text: `löst die Bauernspannung auf ${sqName(m.to_square)} auf und öffnet Linien` };
  }
  // Schlagzug ohne klares Motiv: wenigstens korrekt sagen, was geschlagen wird
  if (b.is_capture(m)) return { tag: "capture", text: `schlägt ${at(b.piece_type_at(m.to_square) || PAWN, m.to_square)}${a.is_check() ? " mit Schach" : ""}` };
  const na = newAttacks(g, m);
  if (a.is_check() && na.length) return { tag: "check", text: `gibt Schach und greift ${at(na[0].type, na[0].sq)} an` };
  if (na.length && na[0].type !== PAWN) return { tag: "attack", text: `greift ${at(na[0].type, na[0].sq)} an und gewinnt Zeit` };
  if (a.is_check()) return { tag: "check", text: "gibt Schach und treibt den König" };
  if (lg === 1 && pv.length >= 6) return { tag: "pawn", text: `gewinnt in der Variante einen Bauern: ${line_de(b, pv, 4)}` };
  if (isDeveloping(b, m) && b.fullmove_number <= 20) return { tag: "develop", text: `entwickelt ${ACC[p.type]}` };
  if (p.type === ROOK && file(m.from_square) !== file(m.to_square)) {
    const of = openFile(a, file(m.to_square), me);
    if (of) return { tag: "file", text: `stellt den Turm auf die ${of} ${"abcdefgh"[file(m.to_square)]}-Linie` };
  }
  if (p.type === KING && phase(b) === "end" && center(m.to_square) < center(m.from_square)) return { tag: "king", text: "aktiviert den König" };
  if (p.type === PAWN && !b.is_capture(m) && [3, 4].includes(file(m.to_square)) && [3, 4].includes(rank(m.to_square))) return { tag: "center", text: "besetzt das Zentrum" };
  if (p.type !== PAWN && p.type !== KING && !b.is_capture(m)) {
    const n0 = b.attacks(m.from_square).length, n1 = a.attacks(m.to_square).length;
    if (n1 >= n0 + 2 || center(m.to_square) < center(m.from_square) - 0.9)
      return { tag: "improve", text: `bringt ${ACC[p.type]} nach ${sqName(m.to_square)}${n1 > n0 ? `, dort kontrolliert ${p.type === QUEEN ? "sie" : "er"} ${n1} statt ${n0} Felder` : " ins Zentrum"}` };
  }
  return null;
}

// ---------- Bausteine fuer konkrete Erklaerungen ----------
const nomL = t => NOM[t].replace(/^D/, "d");                 // "der Läufer"
const pcN = (t, sq) => `${nomL(t)} auf ${sqName(sq)}`;        // "der Läufer auf g5"
const pcS = (t, sq) => `${ACC[t]} ${sqName(sq)}`;            // "den Läufer g5"
const Cap = x => x[0].toUpperCase() + x.slice(1);
function hashStr(x) { let h = 7; for (let i = 0; i < x.length; i++) h = (h * 31 + x.charCodeAt(i)) >>> 0; return h; }
// Feste, aber je Stellung wechselnde Formulierung
const pick = (arr, key) => arr[hashStr(key) % arr.length];

// Was wird entlang einer Variante geschlagen? Sicht der Seite am Zug in b.
function ledger(b, ucis, plies = PL) {
  const me = b.turn, c = b.copy(false), lost = [], won = [];
  for (let i = 0; i < Math.min(plies, ucis.length); i++) {
    const mv = Move.from_uci(ucis[i]);
    if (!c.is_legal(mv)) break;
    if (c.is_capture(mv)) {
      const t = c.piece_type_at(mv.to_square) || PAWN, sq = c.is_en_passant(mv) ? mv.to_square + (c.turn ? -8 : 8) : mv.to_square;
      (c.turn === me ? won : lost).push([t, sq, i]);
    }
    c.push(mv);
  }
  const sum = won.reduce((x, [t]) => x + VAL[t], 0) - lost.reduce((x, [t]) => x + VAL[t], 0);
  return { lost, won, sum };
}
// Netto-Bilanz: gleichwertige Abtausche herausrechnen (wie ledgerText). -> { lost, won } mit [Typ, Feld, Halbzug]
function netOf(L0) {
  const lost = L0.lost.slice(), won = L0.won.slice();
  for (const w of L0.won) { const i = lost.findIndex(([t]) => t === w[0]); if (i >= 0) { lost.splice(i, 1); won.splice(won.indexOf(w), 1); } }
  return { lost, won };
}
// Beleg fuer eine konkrete Behauptung: Welche der genannten Steine [[Typ, Feld]] gehen in der Variante netto verloren
// (bzw. werden gewonnen)? Gleiches Feld, oder gleicher Typ bei Figuren (eine angegriffene Figur kann vorher noch ausweichen).
export function proofOf(pcs, net) {
  if (pcs.some(([t]) => t === KING) && net.some(x => x[2] <= 3)) return { pieces: pcs, proof: true, mat: net.filter(x => x[2] <= 3).reduce((x, [t]) => x + VAL[t], 0), ply: Math.min(...net.map(x => x[2])) };
  const hit = pcs.filter(([t, sq]) => net.some(([t2, sq2]) => t2 === t && (sq2 === sq || VAL[t] >= 3)));
  const plies = net.filter(([t2, sq2]) => hit.some(([t, sq]) => t2 === t && (sq2 === sq || VAL[t] >= 3))).map(x => x[2]);
  return { pieces: pcs, proof: hit.length > 0, mat: hit.reduce((x, [t]) => x + VAL[t], 0), ply: plies.length ? Math.min(...plies) : null };
}
// Steht nach dem Ende der Variante noch ein Rueckschlag aus? Dann ist die Bilanz nicht fertig.
function ledgerText(L0, V) {
  // Gleichwertige Abtausche herausrechnen, nur der Rest zaehlt
  const L = { lost: L0.lost.slice(), won: [] };
  for (const w of L0.won) { const i = L.lost.findIndex(([t]) => t === w[0]); if (i >= 0) L.lost.splice(i, 1); else L.won.push(w); }
  if (!L.lost.length) return "";
  const lost = list(L.lost.map(([t, s]) => pcS(t, s))), won = list(L.won.map(([t, s]) => pcS(t, s)));
  return L.won.length ? `Unterm Strich ${V.lose} ${lost} und ${V.get} nur ${won}.` : `Dabei ${V.lose} ${lost}.`;
}
// Erster eigener Stein, den der Gegner in seinen ersten beiden Antworten schlaegt -> [Typ, Feld] | null
function earlyCapture(a, pv, me) {
  const c = a.copy(false);
  for (let i = 0; i < Math.min(3, (pv || []).length); i++) {
    const mv = Move.from_uci(pv[i]);
    if (!c.is_legal(mv)) return null;
    if (c.turn !== me && c.is_capture(mv)) return [c.piece_type_at(mv.to_square) || PAWN, mv.to_square];
    c.push(mv);
  }
  return null;
}
// Mattdrohung: koennte der Gegner sofort matt setzen, wenn er am Zug waere?
function mateThreat(b) {
  if (b.is_check()) return null;
  const n = b.copy(false);
  n.push_null();
  for (const mv of n.legal_moves()) {
    if (!n.gives_check(mv)) continue;
    n.push(mv);
    const mate = n.is_checkmate();
    n.pop();
    if (mate) return { m: mv, san: san_de(n, mv).replace(/[#+]$/, "") };
  }
  return null;
}
// Nullzug-Drohung aus der Nachanalyse: Was haette der Gegner gespielt, wenn man selbst nicht zieht?
// -> { gain (Material fuer den Gegner bis zur ruhigen Stellung), san, line, targets: [[Typ, Feld]] eigener Steine, mate }
function nullThreat(b, deep) {
  const t = deep && deep.nul;
  if (!t || !t.pv || !t.pv.length || b.is_check()) return null;
  const n = b.copy(false);
  n.push_null();
  const mv = Move.from_uci(t.pv[0]);
  if (!n.is_legal(mv)) return null;
  const pv = settle(n, t.pv, 12), s = b.turn ? 1 : -1;
  const L = ledger(n, pv, 12);
  return { gain: net(n, pv, 12), san: san_de(n, mv), line: line_de(n, pv, 5), targets: L.won, first: t.pv[0], quiet: !n.is_capture(mv),
    mate: t.mate !== null && t.mate * s < 0 ? -t.mate * s : null };
}
// Stellung am Ende einer Mattvariante
function mateEnd(b, pv) {
  const c = b.copy(false);
  for (let i = 0; i < Math.min(pv.length, 12); i++) {
    if (!tryPush(c, Move.from_uci(pv[i]))) return null;
    if (c.is_checkmate()) return c;
  }
  return null;
}
// Mattbild benennen (nur wenn sicher)
function matePattern(c) {
  if (!c || !c.is_checkmate()) return null;
  const side = c.turn, g = c.grid(), k = c.king(side), chk = attackersOn(g, !side, k);
  if (chk.length >= 2) return { tag: "Doppelschach", text: "Doppelschach mit Matt" };
  const t = g[chk[0]].type, back = side ? 0 : 7, f = file(k);
  const nb = [];
  for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) {
    const x = f + df, y = rank(k) + dr;
    if ((df || dr) && x >= 0 && x < 8 && y >= 0 && y < 8) nb.push(square(x, y));
  }
  if (t === KNIGHT && nb.every(s => g[s] && g[s].color === side)) return { tag: "Ersticktes Matt", text: "ersticktes Matt: der König ist von den eigenen Figuren eingesperrt" };
  if ((t === ROOK || t === QUEEN) && rank(k) === back && rank(chk[0]) === back) {
    const front = nb.filter(s => rank(s) !== back), own = front.filter(s => g[s] && g[s].color === side);
    if (own.length >= 2 && front.every(s => (g[s] && g[s].color === side) || attackersOn(g, !side, s).length))
      return { tag: "Grundreihenmatt", text: `Grundreihenmatt: ${t === ROOK ? "der Turm" : "die Dame"} auf ${sqName(chk[0])} gibt Schach und die eigenen Bauern versperren dem König die Flucht` };
  }
  return null;
}
// Kann ein Verteidiger auf sq nicht zurueckschlagen, weil er an den Koenig gefesselt ist?
function pinnedDefender(g, me, sq) {
  for (const d of attackersOn(g, me, sq)) {
    if (g[d].type === KING) continue;
    const n = g.slice(); n[sq] = n[d]; n[d] = null;
    if (inCheckG(n, me)) return { type: g[d].type, sq: d };
  }
  return null;
}
// Gefangene Figur: hat die Figur auf sq (Seite me) kein sicheres Feld mehr und steht selbst angegriffen?
function trapped(b, sq) {
  const pc = b.piece_at(sq), g = b.grid();
  if (!pc || pc.type === PAWN || pc.type === KING || b.turn !== pc.color) return false;
  if (see(g, sq, !pc.color) < 2) return false;
  for (const mv of b.legal_moves()) {
    if (mv.from_square !== sq) continue;
    const after = gAfter(g, mv), cap = g[mv.to_square] ? VAL[g[mv.to_square].type] : 0;
    if (see(after, mv.to_square, !pc.color) - cap < 2) return false;
  }
  return true;
}

// ---------- Phase 4: weitere Motive (Ueberlastung, Ablenkung, Zwischenzug, Damenfesselung, Umwandlung, Dauerschach/Patt) ----------
// Alle Motive werden an der Engine-Variante belegt; ohne Beleg gibt es keinen Befund.
// Stellungsschluessel fuer Wiederholungen: Brett und Zugrecht (Rochaderechte, die im Schachgeben verloren gehen, zaehlen nicht)
const posKey = c => c.fen().split(" ").slice(0, 2).join(" ");
// Variante Zug fuer Zug: Raster vor dem Zug, Seite, Zug, geschlagener Stein, Schach, Umwandlung, Stellungsschluessel, Patt
// (SAN wird aus der Partie-Notation von chess.js genommen; Patt nur auf Wunsch, weil teuer)
export function steps(b, ucis, max = 16, stale = false) {
  const c = b.copy(false), out = [];
  for (let i = 0; i < Math.min(max, (ucis || []).length); i++) {
    const mv = Move.from_uci(ucis[i]), g = c.grid(), side = c.turn, pc = g[mv.from_square];
    if (!pc || pc.color !== side) break;
    const ep = pc.type === PAWN && file(mv.from_square) !== file(mv.to_square) && !g[mv.to_square];
    const capSq = g[mv.to_square] ? mv.to_square : ep ? mv.to_square + (side ? -8 : 8) : null;
    if (!tryPush(c, mv)) break;
    const check = c.is_check();
    out.push({ i, g, side, m: mv, san: de(c.last_san), piece: pc.type, cap: capSq !== null ? (g[capSq] ? g[capSq].type : PAWN) : null, capSq,
      check, promo: mv.promotion || null, key: posKey(c), stale: stale && !check && c.is_stalemate() });
  }
  return out;
}
// Dauerschach: Jeder Zug von side bis zur Stellungswiederholung gibt Schach (mindestens zwei Schachs)
export function perpetual(b, st, side) {
  const seen = new Set([posKey(b)]);
  let checks = 0;
  for (const x of st) {
    if (x.side === side) { if (!x.check) return null; checks++; }
    if (seen.has(x.key)) return checks >= 2 ? x.i : null;
    seen.add(x.key);
  }
  return null;
}
// Erste Umwandlung von side in der Variante; Startfeld des Bauern zurueckverfolgen
export function promotionOf(st, side) {
  const k = st.findIndex(x => x.side === side && x.promo);
  if (k < 0) return null;
  let sq = st[k].m.from_square;
  for (let j = k - 1; j >= 0; j--) if (st[j].side === side && st[j].m.to_square === sq && st[j].piece === PAWN) sq = st[j].m.from_square;
  return { i: st[k].i, from: sq, to: st[k].m.to_square, promo: st[k].promo };
}
// Fesselt eine Langschrittfigur von !color die Figur auf sq an den eigenen Koenig? -> Feld des Fesselnden | null
export function pinnerOf(g, sq) {
  const pc = g[sq];
  if (!pc) return null;
  const k = kingSq(g, pc.color);
  if (k === null) return null;
  const df = Math.sign(file(sq) - file(k)), dr = Math.sign(rank(sq) - rank(k));
  const diag = Math.abs(file(sq) - file(k)) === Math.abs(rank(sq) - rank(k));
  if (!(diag || file(sq) === file(k) || rank(sq) === rank(k)) || (df === 0 && dr === 0)) return null;
  let f = file(k) + df, r = rank(k) + dr;
  while (square(f, r) !== sq) { if (g[square(f, r)]) return null; f += df; r += dr; }
  for (f += df, r += dr; f >= 0 && f < 8 && r >= 0 && r < 8; f += df, r += dr) {
    const p = g[square(f, r)];
    if (!p) continue;
    if (p.color === pc.color) return null;
    return p.type === QUEEN || p.type === (diag ? BISHOP : ROOK) ? square(f, r) : null;
  }
  return null;
}
// Ueberlastung / Ablenkung in einer Variante: side zieht auf X (a), der Verteidiger D schlaegt dort (r) und
// deckt danach den Stein auf Y nicht mehr, den side sofort mit Gewinn schlaegt (z). Solange D stand, war Y sicher.
// Ueberlastung: X war ein eigener Stein, den D ebenfalls deckte (zwei Aufgaben). Sonst Ablenkung (Opfer oder Schach auf X).
export function overload(st, side, firstMoves = 2) {
  for (let j = 0; j + 2 < st.length; j++) {
    const a = st[j], r = st[j + 1], z = st[j + 2];
    if (a.side !== side || j >= firstMoves * 2) continue;
    if (r.cap === null || r.m.to_square !== a.m.to_square || z.cap === null || z.capSq === a.m.to_square) continue;
    const D = r.m.from_square, Y = z.capSq;
    if (!attacksOn(r.g, D).includes(Y) || attacksOn(z.g, r.m.to_square).includes(Y)) continue;
    if (gainG(z.g, z.m) < 1 || !r.g[z.m.from_square] || gainG(r.g, z.m) >= 1) continue;
    const over = a.cap !== null && attacksOn(a.g, D).includes(a.m.to_square);
    return { over, a, r, z, D, Dt: r.piece, X: a.m.to_square, tX: a.cap, Y, tY: z.cap };
  }
  return null;
}

// ---------- Lerntipps je Fehlertyp (mit Figuren/Feldern aus der Stellung) ----------
export const TIPS = {
  "Matt zugelassen": [c => "Prüfe vor jedem Zug alle Schachs des Gegners. Gibt es eins, das deinen König festsetzt?", c => "Wenn gegnerische Dame und Türme nahe an deinem König stehen, frag dich bei jedem Zug: Kann er jetzt matt setzen?"],
  "Mattdrohung übersehen": [c => `Nach jedem gegnerischen Zug zuerst fragen: Was droht er? Hier drohte ${c.threat}.`, c => "Eine Mattdrohung geht vor jedem eigenen Plan. Erst den König sichern, dann angreifen."],
  "Grundreihenmatt": [c => "Gib deinem König rechtzeitig ein Luftloch (z. B. h3 oder h6), solange die Stellung ruhig ist.", c => "Zieh den letzten Turm nicht von der Grundreihe weg, solange dein König dort keine Luft hat."],
  "Ersticktes Matt": [c => "Steht der König in der Ecke, umringt von eigenen Figuren, achte besonders auf Springerschachs."],
  "Grundreihenmatt verpasst": [c => "Steht der gegnerische König hinter seinen eigenen Bauern ohne Luftloch, prüf jedes Schach auf der Grundreihe."],
  "Doppelschach": [c => "Beim Doppelschach hilft nur ein Königszug. Achte auf gegnerische Figuren, die vor einem Läufer, Turm oder der Dame stehen und mit Schach abziehen können."],
  "Matt übersehen": [c => "Suche in jeder Stellung zuerst nach Schachs, dann nach Schlägen, dann nach Drohungen.", c => "Steht der gegnerische König eingeengt, rechne jedes Schach durch, auch Opfer."],
  "Matt verpasst": [c => "Suche in jeder Stellung zuerst nach Schachs, dann nach Schlägen, dann nach Drohungen.", c => "Steht der gegnerische König eingeengt, rechne jedes Schach durch, auch Opfer."],
  "Figur ungedeckt": [c => `Bevor du ziehst: Ist die Figur auf dem Zielfeld gedeckt? ${Cap(c.piece)} hatte keinen Schutz.`, c => "Ungedeckte Figuren sind das häufigste Ziel von Taktiken. Stell Figuren nur auf gedeckte Felder, wenn der Gegner sie angreifen kann."],
  "Figur hängen gelassen": [c => `Zähle Angreifer und Verteidiger: ${Cap(c.piece)} war öfter angegriffen als gedeckt.`, c => "Ein Feld ist nur sicher, wenn du mindestens so viele Verteidiger hast wie der Gegner Angreifer, und der billigste Angreifer nicht weniger wert ist als deine Figur."],
  "Figur eingestellt": [c => `Schau vor jedem Zug, welche gegnerischen Figuren nach deinem Zug etwas schlagen können. Hier traf es ${c.pieceAcc}.`, c => "Nimm dir vor jedem Zug zwei Sekunden für die Frage: Was kann der Gegner jetzt schlagen?"],
  "Deckung aufgegeben": [c => `Bevor eine Figur zieht: Was deckt sie gerade? ${Cap(c.mover)} hat ${c.pieceAcc} geschützt.`, c => "Eine Figur, die etwas deckt, ist an ihre Aufgabe gebunden. Wenn sie zieht, prüfe, was danach ungedeckt ist."],
  "Gefesselter Verteidiger": [c => `Eine gefesselte Figur deckt nur scheinbar. Zähle ${c.pinned} nicht als Verteidiger mit.`, c => "Wenn eine Figur vor deinem König steht, kann sie nicht zurückschlagen. Rechne dann mit einem Verteidiger weniger."],
  "Figur gefangen": [c => `Bevor du eine Figur tief ins gegnerische Lager ziehst, prüfe ihre Rückzugsfelder. ${Cap(c.piece)} hatte keines mehr.`, c => "Figuren am Rand oder in der gegnerischen Hälfte können eingesperrt werden. Zähle ihre sicheren Felder."],
  "Drohung übersehen": [c => `Frag dich nach jedem gegnerischen Zug: Was will er jetzt schlagen? Hier war ${c.piece} angegriffen.`, c => "Bevor du deinen eigenen Plan verfolgst, prüfe, ob eine deiner Figuren angegriffen ist."],
  "Schlechter Tausch": [c => "Vor jedem Abtausch: Zähle, was du gibst und was du bekommst, mit allen Rückschlägen bis zum Ende.", c => "Schlag nicht mit einer wertvolleren Figur auf ein gedecktes Feld, wenn du nur weniger zurückbekommst."],
  "Bauer verloren": [c => `Prüfe vor jedem Zug, welche Bauern danach ungedeckt sind. Hier ging ${c.piece || "ein Bauer"} verloren.`,
    c => c.phase === "end" ? "Im Endspiel entscheidet oft ein einziger Bauer. Lass ihn nicht ohne Gegenwert liegen."
      : c.phase === "open" ? "Auch in der Eröffnung zählt jeder Bauer. Gib ihn nur her, wenn du dafür sichtbar Entwicklung oder Angriff bekommst."
      : "Ein Bauer mehr ist im späteren Endspiel oft der Sieg. Lass ihn nicht ohne Gegenwert liegen."],
  "Gabel zugelassen": [c => `Achte auf Felder, von denen eine gegnerische Figur zwei deiner Figuren zugleich angreift. Hier war es das Feld ${c.sq}.`, c => "König und Dame im Springerabstand zueinander sind besonders anfällig für Gabeln."],
  "Fesselung zugelassen": [c => "Stell König und Dame nicht auf dieselbe Linie oder Diagonale wie gegnerische Läufer, Türme oder die Dame.", c => "Eine Figur vor deinem König kann sich nicht frei bewegen. Löse Fesselungen früh, z. B. mit einem Zwischenzug oder einem Königszug."],
  "Spieß zugelassen": [c => "Zwei wertvolle Figuren auf einer Linie sind ein Ziel für einen Spieß. Prüfe die Linien deines Königs und deiner Dame."],
  "Abzug zugelassen": [c => "Achte auf gegnerische Figuren, die vor einem Läufer, Turm oder der Dame stehen. Wenn sie ziehen, öffnet sich ein zweiter Angriff."],
  "Taktik des Gegners übersehen": [c => "Rechne Antworten mit Schach oder Schlag immer bis zum Ende durch, nicht nur einen Zug.", c => "Nach deinem Zug: Welche Schachs, Schläge und Drohungen hat der Gegner? Spiel erst, wenn du alle geprüft hast."],
  "Materialgewinn verpasst": [c => "Prüfe vor jedem Zug alle Schlagzüge: Steht eine gegnerische Figur ungedeckt oder ist öfter angegriffen als gedeckt?", c => "Wenn der Gegner eine Figur angreifbar stehen lässt, schlag zuerst und spiel deinen Plan danach."],
  "Freies Material übersehen": [c => `Schau nach jedem gegnerischen Zug, ob eine Figur ungedeckt steht. Hier war es ${c.pieceAcc}.`, c => "Freies Material zu nehmen ist fast immer richtig. Prüf nur kurz, ob der Gegner danach Matt oder eine Gabel hat."],
  "Bauerngewinn übersehen": [c => "Auch ein freier Bauer zählt. Prüf vor jedem Zug, ob ein gegnerischer Bauer ungedeckt ist."],
  "Gabel übersehen": [c => "Suche bei jedem Springerzug und jedem Damenzug nach Feldern, die zwei Ziele gleichzeitig angreifen."],
  "Fesselung übersehen": [c => "Stehen gegnerischer König oder Dame hinter einer Figur auf einer Linie, prüfe eine Fesselung."],
  "Spieß übersehen": [c => "Stehen zwei gegnerische Figuren auf einer Linie, greif die vordere an: Muss sie weichen, fällt die hintere."],
  "Abzug übersehen": [c => "Steht eine eigene Figur vor deinem Läufer, Turm oder der Dame, prüf, was ein Abzug mit Angriff oder Schach bringt."],
  "Taktik übersehen": [c => "Schau vor jedem Zug nach Schachs, Schlägen und Drohungen, auch für Kombinationen über zwei, drei Züge."],
  "Umwandlung zugelassen": [c => "Zähle bei Freibauern die Züge bis zum Umwandlungsfeld, für beide Seiten. Ein Bauer auf der vorletzten Reihe ist so viel wert wie eine Figur.", c => "Halte gegnerische Freibauern mit dem König oder einer Figur vor dem Bauern auf, bevor sie loslaufen."],
  "Quadratregel übersehen": [c => "Quadratregel: Zieh vom Bauern ein Quadrat bis zur Umwandlungsreihe. Steht dein König darin (und du bist am Zug), holt er den Bauern ein. Prüf vor jedem Königszug, ob er im Quadrat bleibt.", c => "Bei gegnerischen Freibauern im Bauernendspiel zuerst das Quadrat prüfen, dann erst den König woanders hinschicken."],
  "Freibauer-Lauf verpasst": [c => "Quadratregel: Steht der gegnerische König außerhalb des Quadrats deines Freibauern, läuft der Bauer allein durch. Dann einfach schieben.", c => "Zähle im Bauernendspiel bei jedem Freibauern: Erreicht der gegnerische König das Umwandlungsfeld rechtzeitig? Wenn nicht, lauf."],
  "Opposition verloren": [c => "Bei König gegen König mit Bauern: Stell deinen König so, dass zwischen den Königen ein Feld frei ist und der Gegner am Zug ist. Dann muss er weichen.", c => "Im Bauernendspiel zählt jedes Tempo. Prüf vor jedem Königszug, wer danach die Opposition hat."],
  "Falsche Abwicklung": [c => "Vor jedem Tausch ins Bauernendspiel genau rechnen: Wer hat die Opposition, wer den entfernten Freibauern, wessen König ist aktiver? Ein Bauernendspiel lässt sich nicht mehr korrigieren.", c => "Tausch die letzte Figur nur, wenn du das Bauernendspiel sicher durchgerechnet hast. Im Zweifel die Figuren behalten."],
  "Turm vor den Freibauern": [c => "Tarrasch-Regel: Türme gehören hinter Freibauern, die eigenen wie die gegnerischen. Vor dem Bauern versperrt der Turm ihm den Weg.", c => "Stell den Turm hinter deinen Freibauern. Dann wird er mit jedem Bauernschritt aktiver statt passiver."],
  "Turm hinter den Freibauern verpasst": [c => "Tarrasch-Regel: Türme gehören hinter Freibauern. Hinter dem eigenen schiebt der Turm, hinter dem gegnerischen hält er auf.", c => "Im Turmendspiel zuerst fragen: Wo ist der Freibauer, und steht mein Turm dahinter?"],
  "Umwandlung verpasst": [c => "Zähle bei deinem Freibauern die Züge bis zur Umwandlung. Oft ist Durchlaufen stärker als jeder andere Plan.", c => "Prüf bei einem weit vorgerückten Bauern zuerst, ob der Gegner ihn noch aufhalten kann."],
  "Überlastung zugelassen": [c => "Frag dich bei jeder Figur: Was deckt sie alles? Deckt eine Figur zwei Dinge, kann sie nur eines davon halten.", c => "Wenn ein Verteidiger zwei Aufgaben hat, gib ihm Hilfe oder zieh eines der gedeckten Ziele weg."],
  "Überlastung übersehen": [c => "Such gegnerische Figuren, die zwei Dinge gleichzeitig decken. Schlag auf das eine Ziel, dann fällt das andere."],
  "Ablenkung zugelassen": [c => "Prüf, welche Figur bei dir eine wichtige Deckung hält. Kann der Gegner sie mit einem Opfer oder Schach weglocken?"],
  "Ablenkung übersehen": [c => "Hält eine gegnerische Figur eine wichtige Deckung, such ein Opfer oder Schach, das sie von ihrem Posten weglockt."],
  "Zwischenzug des Gegners übersehen": [c => "Rechne nach einem Schlagzug nicht nur mit dem Zurückschlagen. Prüf, ob der Gegner vorher ein Schach oder eine Drohung einschieben kann."],
  "Zwischenzug übersehen": [c => "Bevor du zurückschlägst: Gibt es zuerst ein Schach oder eine stärkere Drohung? Das Zurückschlagen läuft oft nicht weg."],
  "Damenfesselung zugelassen": [c => "Stell die Dame nicht auf eine Linie oder Diagonale mit dem eigenen König, wenn ein gegnerischer Läufer oder Turm sie erreichen kann."],
  "Damenfesselung übersehen": [c => "Stehen gegnerische Dame und König auf einer Linie, prüf, ob ein Läufer oder Turm die Dame fesseln kann."],
  "Zweizügige Drohung übersehen": [c => "Frag nach jedem gegnerischen Zug nicht nur, was er sofort schlagen kann, sondern auch, was er mit zwei Zügen vorhat (Schach, dann Schlag)."],
  "Dauerschach zugelassen": [c => "In einer gewonnenen Stellung zuerst den König absichern. Prüf, ob der Gegner mit Schachs nicht mehr aufhört."],
  "Dauerschach verpasst": [c => "In einer verlorenen Stellung nach Dauerschach suchen: Kann die Dame oder ein Springer den König immer wieder angreifen?"],
  "Patt zugelassen": [c => "Wenn du klar vorne liegst, prüf vor jedem Zug, ob der gegnerische König danach noch einen Zug hat."],
  "Patt verpasst": [c => "In verlorenen Endspielen mit wenig Material: Such nach einem Patt, etwa indem du deine letzten Figuren loswirst."],
  "Königsangriff zugelassen": [c => "Wenn der Gegner mehrere Figuren in Richtung deines Königs hat, zieh Verteidiger heran, bevor du selbst angreifst."],
  "Königsstellung geschwächt": [c => "Bauern vor dem rochierten König nur ziehen, wenn es nötig ist. Jede Lücke wird ein Einfallsfeld."],
  "Rochade verschenkt": [c => "Rochiere früh, bevor der König ziehen muss. Ohne Rochaderecht bleibt der König oft in der Mitte."],
  "Dame zu früh": [c => "In der Eröffnung zuerst Springer und Läufer entwickeln. Die Dame kommt später, sonst verliert sie Zeit."],
  "Entwicklung vernachlässigt": [c => "Bis zur Rochade: jeder Zug eine neue Figur. Doppelzüge und Bauernzüge am Rand kosten Zeit."],
  "Rochade verpasst": [c => "Rochiere in den ersten zehn Zügen. Ein König in der Mitte wird zum Ziel, sobald Linien aufgehen."],
  "Tempo hergegeben": [c => `Frag dich vor dem Zug, ob der Gegner danach mit Angriff auf eine Figur antworten kann. Hier traf es ${c.pieceAcc}.`],
  "Freibauer unterschätzt": [c => "Gegnerische Freibauern früh blockieren, am besten mit einer Leichtfigur direkt vor dem Bauern."],
  "Bauernschwäche": [c => "Vermeide Doppel- und isolierte Bauern ohne Gegenwert. Sie werden im Endspiel oft zur Zielscheibe."],
  "Figur ins Abseits": [c => "Springer gehören ins Zentrum. Ein Springer am Rand kontrolliert nur halb so viele Felder."],
  "Figur zurückgezogen": [c => "Zieh Figuren nur zurück, wenn sie bedroht sind. Passive Figuren fehlen später im Angriff und in der Verteidigung."],
  "Gegner wird aktiv": [c => "Frag dich bei jedem Zug, welche Figur des Gegners danach am stärksten wird, und verhindere das."],
  "Angriff verpasst": [c => "Such nach Zügen, die eine gegnerische Figur mit Tempo angreifen. So gewinnst du Zeit für deinen Plan."],
  "Initiative verpasst": [c => "Ein Schach oder ein Angriff zwingt den Gegner zu reagieren. Prüf solche Züge zuerst, bevor du ruhig ziehst."],
  "Figur nicht verbessert": [c => "Frag dich: Welche meiner Figuren steht am schlechtesten? Bring sie auf ein Feld, wo sie mehr kontrolliert."],
  "Zentrum vernachlässigt": [c => "In der Eröffnung gehört mindestens ein Bauer ins Zentrum (e4, d4, e5, d5). Das gibt deinen Figuren Platz."],
  "Offene Linie übersehen": [c => "Türme gehören auf offene Linien. Dort dringen sie in die gegnerische Stellung ein."],
  "König nicht aktiviert": [c => "Im Endspiel ist der König eine starke Figur. Bring ihn Richtung Zentrum oder zu den Bauern."],
  "Bauerntausch verpasst": [c => "Prüf bei Bauernspannung, ob das Schlagen Linien für deine Figuren öffnet oder eine Schwäche beim Gegner schafft."],
  "Freibauer vergessen": [c => "Freibauern müssen laufen. Jeder Schritt nach vorn bindet mehr gegnerische Figuren."],
  "Schlagzug übersehen": [c => "Schau vor jedem Zug zuerst alle Schlagzüge an, auch wenn du einen anderen Plan hast."],
  "Abtausch verpasst": [c => c.ahead ? "Wenn du mehr Material hast, tausche Figuren. Jede getauschte Figur macht deinen Vorteil größer."
    : "Tausche gegnerische Figuren ab, die aktiv stehen und deine Stellung bedrängen."],
  [FALLBACK_TAG]: [c => "Vergleiche deinen Zug mit dem besten: Was macht der bessere Zug, das deiner nicht macht? Oft ist es Aktivität, Druck oder Sicherheit.",
    c => c.cls === "blunder" || c.cls === "miss" ? "Ein großer Fehler, dessen Grund nicht sicher erkannt wurde. Spiel die Engine-Antwort am Brett nach, bis du siehst, was verloren geht."
      : c.cls === "mistake" ? "Ein deutlicher Fehler. Spiel die Engine-Antwort am Brett nach und such die Drohung, die du übersehen hast."
      : "Kein grober Fehler, aber ein Schritt in die falsche Richtung. Achte auf die aktivste Fortsetzung, nicht nur auf die sichere."],
};
// Phase H: strategische Befunde. Der Tipp nennt den Plan (was man selbst tun sollte und was der Gegner vorhat).
Object.assign(TIPS, {
  "Isolierter Bauer": [c => "Ein isolierter Bauer braucht Figuren als Schutz. Vermeide Bauernzüge und Tausche, die ihn entstehen lassen, wenn der Gegner ihn danach angreifen kann.", c => "Gegen einen isolierten Bauern blockiert man das Feld davor (am besten mit einem Springer) und greift ihn mit Türmen an. Gib dem Gegner diesen Plan nicht."],
  "Doppelbauer": [c => "Doppelbauern sind schwach, wenn sie isoliert sind oder auf einer offenen Linie angegriffen werden. Prüf vor dem Abtausch, wie du zurückschlägst."],
  "Rückständiger Bauer": [c => "Ein rückständiger Bauer kann nicht mehr vorrücken und das Feld davor wird zum Ziel. Zieh Nachbarbauern nicht vorschnell an ihm vorbei."],
  "Vorposten für den Gegner": [c => "Bevor du einen Bauern vorschiebst, frag dich: Welche Felder kann er danach nie mehr decken? Ein gegnerischer Springer auf so einem Feld bleibt für immer.", c => "Ein Vorposten ist ein Feld, das kein Bauer mehr angreifen kann. Tausch die Figur dort ab oder verhindere, dass sie hinkommt."],
  "Schlechter Läufer": [c => "Stell deine Bauern auf die Farbe, die dein Läufer nicht braucht. Sonst sperrt er sich selbst ein.", c => "Ein schlechter Läufer gehört getauscht oder vor die eigene Bauernkette. Tausch nicht den guten Läufer ab und behalte den schlechten."],
  "Offene Linie abgegeben": [c => "Offene Linien gehören den Türmen. Besetze sie zuerst oder stell einen Turm dagegen, bevor der Gegner sie nimmt."],
  "Turm auf der 2. Reihe zugelassen": [c => "Ein Turm auf der eigenen zweiten Reihe greift Bauern von der Seite an. Halte die offene Linie davor zu oder besetze sie selbst."],
  "Zentrum aufgegeben": [c => "Gib das Zentrum nicht kampflos auf. Wenn deine Mittelbauern verschwinden, brauchst du Figuren oder Bauernhebel, die die gegnerischen Zentrumsbauern angreifen."],
  "Königsangriff vorbereitet": [c => "Zähle die gegnerischen Figuren, die auf deinen König zielen. Sind es drei oder mehr, geht die Verteidigung vor jedem eigenen Plan."],
  "Offene Linie vor dem König": [c => "Öffne keine Linie vor deinem eigenen König, solange der Gegner Dame und Türme hat. Kommt ein Turm darauf, stell einen eigenen dagegen."],
  "Figur passiv": [c => "Frag bei jedem Plan: Welche meiner Figuren ist am schlechtesten? Bring sie auf ein Feld, auf dem sie mehr Felder kontrolliert.", c => "Eine Figur mit nur einem sicheren Feld spielt nicht mit. Zieh sie nicht dorthin, wo sie eingesperrt werden kann."],
});
const POS_TIP = c => "Spiel die bessere Variante einmal am Brett nach und frag dich, was sie anders macht.";
export function tipFor(tag, ctx, key) {
  const arr = TIPS[tag] || (/Matt/.test(tag) ? TIPS[/verpasst|übersehen/.test(tag) ? "Matt verpasst" : "Matt zugelassen"] : null);
  try { return arr ? pick(arr, key + tag)(ctx) : POS_TIP(ctx); } catch (e) { return POS_TIP(ctx); }
}

// ---------- Hauptfunktion ----------
// Befunde sammeln und daraus Haupt- und Nebenursachen bestimmen (befund.js)
function explainCore(b, m, p, q, cls, own, deep) {
  return decide(collect(b, m, p, q, cls, own, deep));
}
// b: Stellung vor dem Zug, m: Partiezug, p/q: Bewertung vor/nach dem Zug (Sicht Weiss), own: Zug des Nutzers
// -> { tag, why, refute, better, tip, text }
export function explainFull(b, m, p, q, cls, own = true, deep = null) {
  if (!deep || !deep.p || !deep.q) return explainCore(b, m, p, q, cls, own, null);
  // Nachanalyse: lange Varianten, Materialbilanz bis zur letzten ruhigen Stellung (hoechstens BILANZ_PLIES).
  // Bewertung (cp/Matt) bleibt die der Hauptanalyse, damit Text, Zugklasse und Bewertungsleiste zusammenpassen.
  m = um(m);
  const a = play(b, m);
  const p2 = { cp: p.cp, mate: p.mate, pv: settle(b, deep.p.pv), second: p.second };
  const q2 = { cp: q.cp, mate: q.mate, pv: settle(a, deep.q.pv), second: q.second };
  let r;
  PL = BILANZ_PLIES;
  try { r = explainCore(b, m, p2, q2, cls, own, deep); } finally { PL = 8; }
  // Zweitmeinung: Kommt die kurze Variante (8 Halbzuege) zu einer anderen Art von Ursache, ist die Erklaerung unsicher.
  const r0 = explainCore(b, m, p, q, cls, own, null);
  // Art der Ursache: Endspiel-Befunde (Phase F) tragen ihre Art selbst (Material verloren/verpasst oder Stellung)
  const K = x => x.tag === FALLBACK_TAG ? "pos" : (x.kind && x.kind !== "none" ? x.kind : kindOf(x.tag));
  if (r.sure !== false && r.tag !== FALLBACK_TAG && K(r0) !== K(r)) {
    r.sure = false;
    r.why = `${r.why.replace(/\.?$/, ".")} Unsicher: Die kurze und die lange Prüfung finden verschiedene Ursachen${kindOf(r0.tag) === "pos" || r0.tag === FALLBACK_TAG ? "" : ` (kurz: ${r0.tag})`}`;
  }
  return r;
}
// Art der Ursache eines Tags: Matt, Material verloren, Gewinn verpasst oder Stellung
const KIND_MATE = /Matt|matt|Doppelschach/, KIND_LOST = new Set(["Figur ungedeckt", "Figur hängen gelassen", "Figur eingestellt", "Deckung aufgegeben", "Gefesselter Verteidiger",
  "Figur gefangen", "Drohung übersehen", "Schlechter Tausch", "Bauer verloren", "Gabel zugelassen", "Fesselung zugelassen", "Spieß zugelassen", "Abzug zugelassen", "Taktik des Gegners übersehen",
  "Umwandlung zugelassen", "Quadratregel übersehen", "Überlastung zugelassen", "Ablenkung zugelassen", "Zwischenzug des Gegners übersehen", "Damenfesselung zugelassen", "Zweizügige Drohung übersehen"]);
const KIND_WON = new Set(["Materialgewinn verpasst", "Freies Material übersehen", "Bauerngewinn übersehen", "Gabel übersehen", "Fesselung übersehen", "Spieß übersehen", "Abzug übersehen", "Taktik übersehen",
  "Umwandlung verpasst", "Freibauer-Lauf verpasst", "Überlastung übersehen", "Ablenkung übersehen", "Zwischenzug übersehen", "Damenfesselung übersehen"]);
const KIND_REMIS = new Set(["Dauerschach zugelassen", "Patt zugelassen", "Dauerschach verpasst", "Patt verpasst"]);
export function kindOf(tag) {
  if (KIND_REMIS.has(tag)) return "remis";
  if (KIND_MATE.test(tag)) return /verpasst|übersehen$/.test(tag) && tag !== "Mattdrohung übersehen" ? "matev" : "matez";
  return KIND_LOST.has(tag) ? "lost" : KIND_WON.has(tag) ? "won" : "pos";
}
function collect(b, m, p, q, cls, own, deep) {
  m = um(m);
  const me = b.turn, s = me ? 1 : -1, key = b.fen() + m.uci();
  const opp = own ? "der Gegner" : (me ? "Schwarz" : "Weiß"), Opp = Cap(opp);
  const who = me ? "Weiß" : "Schwarz";
  const V = own ? { lose: "verlierst du", get: "bekommst" } : { lose: `verliert ${who}`, get: "bekommt" };
  const best = p.pv && p.pv[0] && p.pv[0] !== m.uci() ? Move.from_uci(p.pv[0]) : null;
  const bestOk = best && b.is_legal(best);
  const bestSan = bestOk ? san_de(b, best) : "";
  const bm = bestOk ? motive(b, best, p.pv) : null;
  const betterTxt = bestOk ? `${bestSan}${bm ? `, ${bm.text}` : ""}` : "";
  const after = play(b, m), pt = b.piece_type_at(m.from_square), g0 = b.grid(), g1 = after.grid();
  const san = san_de(b, m);
  const reply = q.pv && q.pv.length ? Move.from_uci(q.pv[0]) : null;
  const replyOk = reply && after.is_legal(reply);
  const rSan = replyOk ? san_de(after, reply) : "";
  const refLine = replyOk ? line_de(after, q.pv, 5) : "";
  const ctx = { sq: "", piece: "", pieceAcc: "", mover: pcN(pt, m.from_square), phase: phase(b), cls, ahead: material(b, me) >= 2 };
  // Ergebnis: why = warum schlecht, refute = gegnerische Widerlegung, better = besserer Zug
  // sure: Ursache sicher erkannt? false beim Fallback und bei einer reinen Stellungs-Ursache fuer einen Patzer
  // Phase 3: Jede Regel liefert einen Befund (statt sofort die Erklaerung zu bestimmen); entschieden wird in befund.js.
  const F = [];
  let grp = 0;
  let NX = null;                       // Beleg fuer den naechsten Befund (ev(...) direkt vor R/RL/RP)
  const ev = x => { NX = x; };
  const R = (tag, why, o = {}) => {
    const f = { tag, why, refute: o.refute === undefined ? refLine : o.refute, label: o.label || "Widerlegung", better: o.better === undefined ? betterTxt : o.better,
      tip: tipFor(tag, ctx, key), sure: o.sure === undefined ? tag !== FALLBACK_TAG : o.sure, kind: tag === FALLBACK_TAG ? "none" : kindOf(tag), rank: F.length, grp, ...(o.ev || NX || {}) };
    NX = null;
    F.push(f);
    return f;
  };

  // 1. Matt
  if (p.mate !== null && p.mate * s > 0 && !(q.mate !== null && q.mate * s > 0)) {
    const pat = matePattern(mateEnd(b, p.pv));
    const n = p.mate * s;
    R(pat && pat.tag === "Grundreihenmatt" ? "Grundreihenmatt verpasst" : "Matt verpasst",
      pick([`Hier gab es Matt in ${n}${pat ? ` (${pat.text})` : ""}.`, `${bestSan} hätte in ${n} ${n === 1 ? "Zug" : "Zügen"} matt gesetzt${pat ? ` (${pat.text})` : ""}.`], key),
      { refute: "", better: line_de(b, p.pv, 7) });
  }
  grp = 1;
  if (q.mate !== null && q.mate * s < 0 && !(p.mate !== null && p.mate * s < 0)) {
    const n = -q.mate * s, pat = matePattern(mateEnd(after, q.pv)), thr = mateThreat(b);
    const stillThr = thr && after.is_legal(thr.m) && (() => { const c = after.copy(false); c.push(thr.m); return c.is_checkmate(); })();
    const mateLine = line_de(after, q.pv, 7);
    if (stillThr) {
      ctx.threat = thr.san;
      R(pat && pat.tag === "Grundreihenmatt" ? "Grundreihenmatt" : "Mattdrohung übersehen",
        pick([`${Opp} drohte schon vorher ${thr.san} matt. ${san} verhindert das nicht.`, `Die Mattdrohung ${thr.san} stand schon auf dem Brett und ${san} ändert nichts daran.`], key) + (pat ? ` Es ist ein ${pat.text}.` : ""),
        { refute: mateLine });
    }
    // Nullzug: Mattangriff stand schon vorher (auch mehrzuegig) und der Partiezug aendert nichts daran
    const nt = nullThreat(b, deep);
    if (nt && nt.mate && nt.mate <= 5 && q.pv && nt.first === q.pv[0] && !b.is_capture(m)) {
      ctx.threat = nt.san;
      R(pat && pat.tag === "Grundreihenmatt" ? "Grundreihenmatt" : "Mattdrohung übersehen",
        `${Opp} drohte schon vorher Matt mit ${nt.san} (${nt.line}). ${san} verhindert das nicht.` + (pat ? ` Es ist ein ${pat.text}.` : ""), { refute: mateLine });
    }
    if (pat) R(pat.tag, `${san} erlaubt Matt in ${n}: ${pat.text}.`, { refute: mateLine });
    R("Matt zugelassen", n === 1 ? `${san} erlaubt sofort ${rSan} matt.` : `${san} erlaubt ein erzwungenes Matt in ${n} Zügen.`, { refute: mateLine });
  }

  // Phase 4: lange Varianten (mit Nachanalyse bis 20 Halbzuege, sonst die der Hauptanalyse) fuer Umwandlung, Dauerschach, Ueberlastung
  const rawQ = deep && deep.q && deep.q.pv ? deep.q.pv : (q.pv || []), rawP = bestOk ? (deep && deep.p && deep.p.pv ? deep.p.pv : (p.pv || [])) : [];
  const evB = p.cp * s, evA = q.cp * s, even = x => x.mate === null && Math.abs(x.cp) <= 50;
  const stQ = steps(after, rawQ, 16, evB >= 150 && even(q)), stP = steps(b, rawP, 16, evA <= -150 && even(p));
  // Remis zugelassen / verpasst: Beleg ist die Stellungswiederholung nach lauter Schachs bzw. das Patt in der Variante,
  // und die Bewertung bestaetigt es (eine Seite stand klar besser, die andere Variante steht bei 0).
  grp = 1.5;
  const dsQ = evB >= 150 && even(q) ? perpetual(after, stQ, !me) : null;
  const patQ = evB >= 150 && even(q) ? (after.is_stalemate() ? -1 : (stQ.find(x => x.stale && x.side === me && x.i <= 8) || { i: null }).i) : null;
  if (dsQ !== null && perpetual(b, stP, !me) === null)
    R("Dauerschach zugelassen", `Nach ${san} rettet sich ${opp} mit Dauerschach ins Remis: Jeder Zug ist ein Schach, bis sich die Stellung wiederholt. Die Bewertung fällt von ${evalStr(evB)} auf ${evalStr(evA)}.`,
      { refute: line_de(after, rawQ, Math.max(dsQ + 2, 5)), ev: { proof: true, ply: 1 } });
  else if (patQ !== null && patQ !== undefined)
    R("Patt zugelassen", patQ === -1 ? `Nach ${san} hat ${opp} keinen legalen Zug mehr, steht aber nicht im Schach: Patt, die Partie ist remis.`
      : `Nach ${san} endet die Variante im Patt: ${opp} hat keinen legalen Zug mehr und steht nicht im Schach. Die Bewertung fällt von ${evalStr(evB)} auf ${evalStr(evA)}.`,
      { refute: patQ === -1 ? "" : line_de(after, rawQ, patQ + 1), ev: { proof: true, ply: 1 } });
  // Remis verpasst ist ein verpasster Rettungsweg: nach Material, vor Stellung (Hauptursache nur ohne Materialbefund)
  grp = 3.6;
  if (bestOk && evA <= -150 && even(p)) {
    const dsP = perpetual(b, stP, me), patP = stP.find(x => x.stale && x.side === !me && x.i <= 8);
    if (dsP !== null && perpetual(after, stQ, me) === null)
      R("Dauerschach verpasst", `${bestSan} hätte ein Dauerschach erzwungen und die Partie remis gehalten. Nach ${san} steht es ${evalStr(evA)}${own ? " aus deiner Sicht" : ""}.`,
        { better: "", refute: line_de(b, rawP, Math.max(dsP + 2, 5)), label: "Variante", ev: { proof: true, ply: 0 } });
    else if (patP)
      R("Patt verpasst", `${bestSan} hätte ins Patt geführt und die Partie remis gehalten. Nach ${san} steht es ${evalStr(evA)}${own ? " aus deiner Sicht" : ""}.`,
        { better: "", refute: line_de(b, rawP, patP.i + 1), label: "Variante", ev: { proof: true, ply: 0 } });
  }

  // 2. Material: Partiezug + Gegnerlinie gegen beste Variante (Sicht des Ziehenden)
  const thrBefore = threatsAgainstMover(b, 2);
  const dBest = bestOk ? net(b, p.pv) : 0;
  const dPlayed = net(b, [m.uci(), ...(q.pv || [])]);
  // MultiPV-Gegenprobe (Nachanalyse): Geht das Material auch nach den anderen fast gleich starken Antworten
  // (bis 0,6 Bauern schlechter) verloren? Wenn nicht, ist "Material verloren" nicht erzwungen -> Unsicher.
  let altSafe = false;
  if (deep && deep.q && deep.q.alt && deep.q.mate === null)
    for (const l of deep.q.alt)
      if (l.mate === null && l.pv.length && Math.abs(l.cp - deep.q.cp) <= 60 && net(b, [m.uci(), ...settle(after, l.pv)]) >= 0) altSafe = true;
  const diff = dBest - dPlayed;
  const Lp = ledger(b, [m.uci(), ...(q.pv || [])]);
  const story = Lp.sum === dPlayed ? ledgerText(Lp, V) : "";
  const NL = netOf(Lp), EVL = pcs => proofOf(pcs, NL.lost);
  // Widerlegung so lang zeigen, dass alle genannten Schlagzuege drin sind
  const refLong = replyOk ? line_de(after, q.pv, 7) : "";
  const RL = (tag, why, o = {}) => altSafe
    ? R(tag, `${why.replace(/\.?$/, ".")} Unsicher: Nach einer fast gleich starken anderen Antwort geht kein Material verloren`, { refute: refLong, sure: false, ...o })
    : R(tag, why, { refute: refLong, ...o });
  // Hauptursache = der groessere Anteil: verpasster Gewinn wiegt schwerer als ein kleinerer eigener Verlust
  const lostFirst = -dPlayed >= Math.max(0, dBest);
  // Gruppen (Rang der Ursachen-Art): Matt verpasst 0, Matt zugelassen 1, dann der groessere Materialanteil, dann Stellung.
  // Der Verlust-Zweig laeuft jetzt auch, wenn der verpasste Gewinn groesser ist (fuer Nebenursachen).
  const GL = lostFirst ? 2 : 3, GW = lostFirst ? 3 : 2;
  // Phase F: Endspiel. Opposition und Abwicklung ins Bauernendspiel. Beleg: Die Bewertung kippt (Gewinn -> Remis oder Remis -> Verlust).
  // Geht dabei Material verloren (oder wird Gewinn verpasst), ist der Endspiel-Befund der Mechanismus dafuer (nicht generisch).
  {
    const kippt = Number.isFinite(evB) && Number.isFinite(evA) && ((evB >= 150 && evA < 100) || (evB > -150 && evA <= -150 && evB - evA >= 150));
    // Gruppe 1.9: vor jedem Materialbefund (der Materialverlust/-gewinn ist hier die Folge des Endspielfehlers), nach Matt und Remis
    // Umwandlung in der Variante zaehlt als Material (der Bauer wird zur Dame)
    const prA = promotionOf(stQ, !me), prB = promotionOf(stP, me);
    const endEv = () => dPlayed <= -1 || (prA && !prB) ? { grp: 1.9, kind: "lost", generic: false, mat: Math.max(-dPlayed, 1), ply: NL.lost.length ? Math.min(...NL.lost.map(x => x[2])) : null, proof: true }
      : dBest >= 1 || (prB && !prA) ? { grp: 1.9, kind: "won", generic: false, mat: Math.max(dBest, 1), ply: 0, proof: true } : { grp: 4, kind: "pos", proof: true };
    const lostNow = q.mate !== null || evA <= -500, wonBefore = p.mate !== null || evB >= 500;
    const kipText = evB >= 150 && evA > -150 ? `Aus ${wonBefore ? "dem Gewinn" : "dem Vorteil"} wird ${evA >= -50 ? "ein Remis" : "eine schlechtere Stellung"}.`
      : evB > -150 && lostNow ? `Aus ${evB >= -50 && evB <= 50 ? "dem Remis" : "der Stellung"} wird eine verlorene Stellung.`
      : `Die Bewertung fällt von ${evalStr(evB)} auf ${evalStr(evA)}.`;
    if (kippt && bestOk && pawnsOnly(b) && pawnsOnly(after) && b.piece_type_at(best.from_square) === KING && !after.is_game_over()) {
      const oB = opposition(play(b, best)), oA = opposition(after);
      // Gegner nimmt die Opposition: mit der Engine-Antwort oder einer fast gleich starken Antwort der Nachanalyse (bis 0,6 Bauern)
      const alts = deep && deep.q && deep.q.alt ? deep.q.alt.filter(l => l.pv && l.pv.length && (l.mate !== null ? deep.q.mate !== null && Math.sign(l.mate) === Math.sign(deep.q.mate) : Math.abs(l.cp - deep.q.cp) <= 60)).map(l => l.pv) : [];
      const tkLine = [replyOk ? rawQ : null, ...alts].find(l => { if (!l || !l.length) return false; const x = Move.from_uci(l[0]); return after.is_legal(x) && after.piece_type_at(x.from_square) === KING && (opposition(play(after, x)) || {}).holder === !me; }) || null;
      const tk = tkLine ? Move.from_uci(tkLine[0]) : null;
      if (oB && oB.holder === me && !(oA && oA.holder === me) && tk) {
        const oR = opposition(play(after, tk)), ART = { direkt: "", fern: "Fern-", diagonal: "diagonale " };
        ev(endEv());
        R("Opposition verloren", `Mit ${bestSan} ${own ? "hättest du" : `hätte ${who}`} die ${ART[oB.art]}Opposition gehabt: Die Könige stehen sich gegenüber und ${opp} muss ausweichen. Nach ${san} nimmt ${opp} mit ${san_de(after, tk)} selbst die ${ART[oR.art]}Opposition, jetzt muss ${own ? "dein" : "der eigene"} König weichen. ${kipText}`,
          { refute: line_de(after, tkLine, 6) });
      }
    }
    // Abwicklung: Partiezug fuehrt in hoechstens 4 Halbzuegen ins reine Bauernendspiel, die beste Variante nicht
    if (kippt && !pawnsOnly(b) && replyOk && (b.is_capture(m) || after.is_capture(reply))) {
      const pawnEnd = (ucis) => { const c = b.copy(false); for (let i = 0; i < Math.min(4, ucis.length); i++) { if (!tryPush(c, Move.from_uci(ucis[i]))) return -1; if (pawnsOnly(c)) return i; } return -1; };
      const kA = pawnEnd([m.uci(), ...rawQ]), kB = bestOk ? pawnEnd(rawP) : -1;
      // Der Tausch selbst muss ausgeglichen sein (sonst ist der Materialverlust die Ursache)
      if (kA >= 0 && kB < 0 && net(b, [m.uci(), ...rawQ], kA + 1, false) >= 0) {
        ev(endEv());
        const tausch = []; { const c = b.copy(false); for (const u of [m.uci(), ...rawQ].slice(0, kA + 1)) { tausch.push(san_de(c, Move.from_uci(u))); c.push(Move.from_uci(u)); } }
        R("Falsche Abwicklung", `${san} wickelt ins reine Bauernendspiel ab (${tausch.join(" ")}). ${kipText} Im Bauernendspiel zählt jedes Tempo, und hier hat ${opp} das bessere.`,
          { refute: line_de(after, rawQ, Math.max(kA + 2, 6)) });
      }
    }
  }
  grp = GL;
  if (replyOk && diff >= 1 && dPlayed <= -1) {
    const lg = Math.min(lineGain(after, q.pv), diff);
    const capT = after.is_capture(reply) ? (after.piece_type_at(reply.to_square) || PAWN) : null;
    // Gefangene Figur: der gezogene Stein findet nach der Antwort kein sicheres Feld mehr
    if (!capT && pt !== PAWN && pt !== KING && lg >= 2) {
      const ar = play(after, reply);
      const later = (q.pv || []).slice(1, 6).some((u, i) => i % 2 === 1 && u.slice(2, 4) === sqName(m.to_square)) && !(q.pv || []).slice(1, 6).some((u, i) => i % 2 === 0 && u.slice(0, 2) === sqName(m.to_square));
      if (!ar.is_check() && later && trapped(ar, m.to_square)) {
        Object.assign(ctx, { piece: pcN(pt, m.to_square), pieceAcc: at(pt, m.to_square) });
        ev(EVL([[pt, m.to_square]]));
        RL("Figur gefangen", pick([`${Cap(pcN(pt, m.to_square))} hat nach ${rSan} kein sicheres Feld mehr und geht verloren.`,
          `Nach ${rSan} sitzt ${pcN(pt, m.to_square)} in der Falle: Jedes Feld, auf das ${pt === QUEEN ? "sie" : "er"} ziehen kann, ist angegriffen.`], key) + (story ? " " + story : ""));
      }
    }
    // Drohung schon vorher da und nicht beachtet
    const old = thrBefore.find(x => x.sq !== m.from_square && after.piece_at(x.sq) && after.piece_at(x.sq).color === me && reply.to_square === x.sq);
    if (old && lg >= 2 && !b.is_capture(m)) {
      Object.assign(ctx, { piece: pcN(old.type, old.sq), pieceAcc: at(old.type, old.sq), sq: sqName(old.sq) });
      ev(EVL([[old.type, old.sq]]));
      RL("Drohung übersehen", pick([`${Opp} drohte schon vorher, ${at(old.type, old.sq)} zu schlagen. ${san} ändert daran nichts.`,
        `${Cap(pcN(old.type, old.sq))} war schon angegriffen. ${san} rettet ${old.type === QUEEN ? "sie" : "ihn"} nicht, und ${rSan} schlägt zu.`], key) + (story ? " " + story : ""));
    }
    // Nullzug: Die Drohung stand schon vorher (auch eine mehrzuegige), und genau diese Steine gehen verloren
    const nt = lg >= 2 && !b.is_capture(m) ? nullThreat(b, deep) : null;
    const hit = nt && nt.gain >= 2 && nt.targets.find(([t, sq]) => sq !== m.from_square && Lp.lost.some(([t2, sq2]) => t2 === t && sq2 === sq));
    if (hit) {
      Object.assign(ctx, { piece: pcN(hit[0], hit[1]), pieceAcc: at(hit[0], hit[1]), sq: sqName(hit[1]) });
      // Phase 4: zweizuegige Drohung = der erste Drohzug ist kein Schlag, der Stein faellt genau im zweiten Zug des Gegners
      const hit2 = nt.targets.find(([t, sq]) => t === hit[0] && sq === hit[1]);
      if (nt.quiet && hit2 && hit2[2] === 2) {
        ev(EVL([hit]));
        RL("Zweizügige Drohung übersehen", `${Opp} drohte schon vorher eine Kombination über zwei Züge: erst ${nt.san}, dann fällt ${pcN(hit[0], hit[1])} (${nt.line}). ${san} wehrt das nicht ab.` + (story ? " " + story : ""));
      }
      ev(EVL([hit]));
      RL("Drohung übersehen", pick([`${Opp} drohte schon vorher ${nt.san} (${nt.line}). ${san} ändert daran nichts.`,
        `Schon vor ${san} stand die Drohung ${nt.san} auf dem Brett: ${Cap(pcN(hit[0], hit[1]))} war in Gefahr. ${san} wehrt das nicht ab.`], key) + (story ? " " + story : ""));
    }
    if (b.is_capture(m) && after.is_capture(reply) && reply.to_square === m.to_square && gainG(g0, m) < 0 && diff >= 2) {
      const gave = pt, got = b.piece_type_at(m.to_square) || PAWN;
      Object.assign(ctx, { piece: pcN(gave, m.to_square), pieceAcc: at(gave, m.to_square) });
      ev(EVL([[gave, m.to_square]]));
      RL("Schlechter Tausch", pick([`${san} gibt ${ACC[gave]} für ${ACC[got]}: ${rSan} schlägt zurück.`,
        `Das Feld ${sqName(m.to_square)} ist gedeckt. Nach ${san} ${rSan} ist ${nomL(gave)} weg, geholt wurde nur ${nomL(got)}.`], key) + (story ? " " + story : ""));
    }
    if (capT && gainG(g1, reply) >= 2 && diff >= 2) {
      const sq = reply.to_square, moved = sq === m.to_square;
      Object.assign(ctx, { piece: pcN(capT, sq), pieceAcc: at(capT, sq), sq: sqName(sq) });
      const pin = pinnedDefender(gAfter(g1, reply), me, sq);
      if (pin && attackersOn(g1, me, sq).length) {
        ctx.pinned = pcN(pin.type, pin.sq);
        ev(EVL([[capT, sq]]));
        RL("Gefesselter Verteidiger", `${Cap(pcN(capT, sq))} scheint gedeckt, aber ${pcN(pin.type, pin.sq)} ist an den König gefesselt und darf nach ${rSan} nicht zurückschlagen.` + (story ? " " + story : ""));
      }
      const loose = after.attackers(me, sq).length === 0;
      if (moved) ev(EVL([[capT, sq]])), RL(loose ? "Figur ungedeckt" : "Figur hängen gelassen", loose
        ? pick([`${Cap(pcN(capT, sq))} steht nach ${san} ungedeckt. ${rSan} schlägt ${capT === QUEEN ? "sie" : "ihn"} einfach.`,
            `Auf ${sqName(sq)} hat ${nomL(capT)} keinen Schutz: ${rSan} nimmt ${capT === QUEEN ? "sie" : "ihn"} kostenlos.`], key)
        : pick([`${Cap(pcN(capT, sq))} ist öfter angegriffen als gedeckt und geht mit ${rSan} verloren.`,
            `Auf ${sqName(sq)} ist ${nomL(capT)} nicht ausreichend gedeckt: ${rSan} gewinnt Material.`], key), { refute: story ? `${refLine}. ${story}`.replace(/\.\s*$/, "") : refLine });
      // eigener Zug hat eine Deckung weggenommen?
      const defBefore = b.attackers(me, sq), defAfter = after.attackers(me, sq);
      if (defBefore.includes(m.from_square) && !defAfter.includes(m.to_square))
        ev(EVL([[capT, sq]])), RL("Deckung aufgegeben", pick([`${Cap(pcN(pt, m.from_square))} hat ${at(capT, sq)} gedeckt. Nach ${san} fehlt diese Deckung und ${rSan} schlägt zu.`,
          `Mit ${san} zieht ${nomL(pt)} weg und lässt ${at(capT, sq)} ohne Schutz zurück. ${rSan} nutzt das sofort.`], key) + (story ? " " + story : ""));
      ev(EVL([[capT, sq]]));
      RL("Figur eingestellt", `${Cap(pcN(capT, sq))} geht verloren: ${rSan}.` + (story ? " " + story : ""));
    }
    const fk = forkG(g1, reply);
    if (fk.length >= 2 && lg >= 2) {
      const n2 = gAfter(g1, reply), tg = attacksOn(n2, reply.to_square).filter(x => n2[x] && n2[x].color === me && fk.includes(n2[x].type));
      ctx.sq = sqName(reply.to_square);
      const nm = NAME[after.piece_type_at(reply.from_square)];
      ev(EVL(tg.map(x => [n2[x].type, x])));
      RL("Gabel zugelassen", pick([`${rSan} ist eine Gabel: ${nm === "Dame" ? "Die" : "Der"} ${nm} auf ${sqName(reply.to_square)} greift ${list(tg.map(x => at(n2[x].type, x)))} gleichzeitig an.`,
        `Nach ${san} hat ${opp} die Gabel ${rSan}. Angegriffen sind ${list(tg.map(x => pcN(n2[x].type, x)))}, beide kann man nicht retten.`], key) + (story ? " " + story : ""));
    }
    const g2 = gAfter(g1, reply), lt = lineTactic(g2, reply.to_square);
    if (lt && lg >= 2) {
      const [x, xs] = lt.front, [y, ys] = lt.back;
      ctx.sq = sqName(xs);
      ev({ ...EVL([[x, xs], [y, ys]]), restricted: lt.kind !== "pin" || y === KING || val(y) > val(x) });
      // Phase 4: Damenfesselung (die Dame ist an den Koenig gefesselt). Beleg: die Dame selbst geht netto verloren.
      // Ohne diesen Beleg bleibt es bei der allgemeinen Fesselung.
      if (lt.kind === "pin" && x === QUEEN && y === KING && EVL([[QUEEN, xs]]).proof) {
        const pinBy = NAME[after.piece_type_at(reply.from_square)];
        ev(EVL([[QUEEN, xs]]));
        RL("Damenfesselung zugelassen", `${rSan} fesselt die Dame auf ${sqName(xs)} an den König. Sie darf die Linie nicht verlassen und ist gegen ${pinBy === "Dame" ? "die" : "den"} ${pinBy} nicht mehr zu retten.` + (story ? " " + story : ""));
      } else lt.kind === "pin"
        ? RL("Fesselung zugelassen", `${rSan} fesselt ${at(x, xs)} an ${y === KING ? "den König" : at(y, ys)}. ${y === KING ? `${Cap(nomL(x))} kann die Linie zum König nicht verlassen` : `Zieht ${nomL(x)} weg, fällt ${nomL(y)}`}.` + (story ? " " + story : ""))
        : RL("Spieß zugelassen", `${rSan} greift ${at(x, xs)} an, dahinter steht ${nomL(y)} auf ${sqName(ys)}. Weicht die vordere Figur aus, fällt die hintere.` + (story ? " " + story : ""));
    }
    const dc = discovered(g1, reply);
    if (dc.length && lg >= 2 && after.piece_type_at(reply.from_square) !== KING)
      ev(EVL(dc.map(d => [d.type, d.sq]))), RL("Abzug zugelassen", `${rSan} gibt die Linie ${dc[0].by === QUEEN ? "der Dame" : dc[0].by === ROOK ? "des Turms" : "des Läufers"} auf ${sqName(dc[0].from)} frei. Jetzt ist ${pcN(dc[0].type, dc[0].sq)} angegriffen.` + (story ? " " + story : ""));
    // Phase 4: Damenfesselung durch den eigenen Zug (Dame oder Koenig zieht in die Fesselung)
    const qs = after.pieces(QUEEN, me).find(x => pinnerOf(g1, x) !== null);
    if (qs !== undefined && lg >= 2) {
      const qs0 = qs === m.to_square ? m.from_square : qs, ps = pinnerOf(g1, qs);
      if (pinnerOf(g0, qs0) === null && g1[ps].type !== QUEEN) {
        ev(EVL([[QUEEN, qs]]));
        RL("Damenfesselung zugelassen", `Nach ${san} steht die Dame auf ${sqName(qs)} gefesselt vor dem König: ${Cap(pcN(g1[ps].type, ps))} hält sie fest.${rSan ? ` ${rSan} nutzt das aus.` : ""}` + (story ? " " + story : ""));
      }
    }
    // Phase 4: Ueberlastung / Ablenkung in der Widerlegung (erster oder zweiter Zug des Gegners)
    const ol = lg >= 1 ? overload(stQ, !me) : null;
    if (ol) {
      const pr = ol.Dt === QUEEN ? "sie" : "er";
      Object.assign(ctx, { piece: pcN(ol.tY, ol.Y), pieceAcc: at(ol.tY, ol.Y), sq: sqName(ol.Y) });
      // Beleg: Der zweite gedeckte Stein wird in der Variante wirklich geschlagen (mit Gewinn, siehe overload) und die Bilanz ist negativ.
      // (Nicht ueber die Netto-Liste: dort koennte er gegen einen gleichartigen eigenen Stein "verrechnet" sein.)
      ev({ pieces: [[ol.tY, ol.Y]], proof: dPlayed <= -1 && Lp.lost.some(([t, sq]) => t === ol.tY && sq === ol.Y), mat: -dPlayed, ply: ol.z.i + 1 });
      RL(ol.over ? "Überlastung zugelassen" : "Ablenkung zugelassen", ol.over
        ? `${Cap(pcN(ol.Dt, ol.D))} ist überlastet: ${Cap(pr)} deckt ${at(ol.tX, ol.X)} und ${at(ol.tY, ol.Y)} zugleich. Nach ${ol.a.san} ${ol.r.san} fehlt die Deckung, und ${ol.z.san} holt ${ACC[ol.tY]}.`
        : `${ol.a.san} lenkt ${pcN(ol.Dt, ol.D)} ab: Nach ${ol.r.san} deckt ${pr} ${at(ol.tY, ol.Y)} nicht mehr, und ${ol.z.san} schlägt zu.`,
        { refute: line_de(after, rawQ, Math.max(ol.z.i + 1, 5)) });
    }
    // Phase 4: Zwischenzug des Gegners. Nach dem eigenen Schlagzug haette der Gegner sofort zurueckschlagen koennen,
    // schiebt aber erst ein Schach oder einen Schlag ein und schlaegt danach auf demselben Feld zurueck.
    if (b.is_capture(m) && lg >= 1 && reply.to_square !== m.to_square && capturesG(g1, !me, m.to_square).length && (stQ[0] && (stQ[0].check || stQ[0].cap !== null))) {
      const back = stQ.find(x => x.i <= 4 && x.i >= 2 && x.side === !me && x.capSq === m.to_square);
      const early = NL.lost.filter(x => x[2] <= 5);
      if (back && early.length) {
        ev(EVL(early.map(([t, sq]) => [t, sq])));
        RL("Zwischenzug des Gegners übersehen", `Nach ${san} schlägt ${opp} nicht sofort zurück, sondern schiebt den Zwischenzug ${rSan} ein${stQ[0].check && !/\+/.test(rSan) ? " mit Schach" : ""}. Erst danach folgt ${back.san}.` + (story ? " " + story : ""),
          { refute: line_de(after, rawQ, Math.max(back.i + 1, 5)) });
      }
    }
    if (lg >= 2) {
      const rm = motive(after, reply, q.pv, { noSave: true });
      // Den "Schluessel" nur nennen, wenn sein Motiv belegt ist (z. B. die gefesselte Figur geht wirklich verloren)
      const rmOk = rm && (!rm.sqs || proofOf(rm.sqs, NL.lost).proof);
      const how = rmOk && !["combo", "win", "capture", "trade"].includes(rm.tag) ? ` Der Schlüssel ist ${rSan}: ${rm.text.replace(/ \(.*\)$/, "")}.` : "";
      // "Dabei verlierst du ..." braucht hier einen Bezug: "Nach Sd4 verlierst du ..."
      ev({ ...EVL(NL.lost.map(([t, sq]) => [t, sq])), generic: true, proof: true, mat: Math.max(lg, -Lp.sum) });
      RL("Taktik des Gegners übersehen", (story ? story.replace(/^Dabei (verlierst du|verliert \S+)/, (x, v) => `Nach ${san} ${v}`) : `${Opp} gewinnt ${matStr(lg)}.`) + how);
    }
    // Bauernverlust nur, wenn der Gegner sofort (1. oder 2. Antwort) einen Bauern schlaegt und die Bilanz stimmt
    const early = earlyCapture(after, q.pv, me);
    // Engine-Bewertung muss den Bauernverlust bestaetigen (sonst nur voruebergehend, z. B. Gambit)
    const evOk = q.mate !== null || q.cp * s <= (material(b, me) - 1) * 100 + 80;
    // Bilanz ohne den geschaetzten Rueckschlag am Variantenende muss zur Schlagliste passen
    if (lg === 1 && Lp.sum === net(b, [m.uci(), ...(q.pv || [])], 8, false) && early && early[0] === PAWN && evOk) {
      Object.assign(ctx, { piece: pcN(PAWN, early[1]), pieceAcc: at(PAWN, early[1]) });
      ev(EVL([[PAWN, early[1]]]));
      RL("Bauer verloren", pick([`Nach ${san} geht der Bauer auf ${sqName(early[1])} verloren.`, `${san} lässt den Bauern auf ${sqName(early[1])} im Stich.`, `Der Bauer auf ${sqName(early[1])} ist nach ${san} nicht mehr zu halten.`], key));
    }
    // Phase 3: Materialverlust ist in der Variante belegt, aber kein Mechanismus passt (bisher fiel das zur Stellungsregel durch).
    // Kommt der Verlust erst nach dem zweiten Gegenzug, ist er womoeglich nur eine Folge -> Unsicher.
    if (lg >= 1 && Lp.sum <= -1 && NL.lost.length && evOk) {
      const first = Math.min(...NL.lost.map(x => x[2])), late = first > 4, pawns = NL.lost.every(([t]) => t === PAWN);
      const fl = NL.lost.find(x => x[2] === first);
      Object.assign(ctx, { piece: pcN(fl[0], fl[1]), pieceAcc: at(fl[0], fl[1]), sq: sqName(fl[1]) });
      ev({ ...EVL(NL.lost.map(([t, sq]) => [t, sq])), generic: true, late });
      const lostS = list(NL.lost.map(([t, sq]) => pcS(t, sq))), wonS = list(NL.won.map(([t, sq]) => pcS(t, sq)));
      RL(pawns && !NL.won.length ? "Bauer verloren" : "Taktik des Gegners übersehen", (NL.won.length ? `Nach ${san} ${V.lose} in der Variante unterm Strich ${lostS} und ${V.get} nur ${wonS}.` : `Nach ${san} ${V.lose} in der Variante ${lostS}.`)
        + (late ? " Unsicher: Der Verlust kommt erst spät in der Variante, der genaue Grund ist nicht sicher erkannt" : ""), late ? { sure: false } : {});
    }
  }

  // Phase 4: Umwandlung zugelassen. Beleg: Der Gegner wandelt in der Variante um, behaelt netto mindestens eine Figur mehr,
  // die Bewertung bestaetigt es, und in der besten Variante wandelt er nicht (oder nicht so frueh) um.
  {
    const pr = promotionOf(stQ, !me), prB = promotionOf(stP, !me);
    if (pr && pr.i <= 13 && !(prB && prB.i <= pr.i + 3) && evA <= -150 && evB - evA >= 150) {
      const loss = -net(b, [m.uci(), ...rawQ], pr.i + 4);
      if (loss >= 3) {
        const earlier = NL.lost.filter(x => x[2] < pr.i + 1).reduce((a, [t]) => a + VAL[t], 0);
        grp = Math.max(loss, -dPlayed) >= Math.max(0, dBest) ? 2 : 3;
        Object.assign(ctx, { sq: sqName(pr.to) });
        // Phase F: Quadratregel. Der eigene Koenig stand vor dem Zug im Quadrat des Bauern, danach nicht mehr (der beste Zug haelt ihn drin).
        const pawnThere = after.piece_type_at(pr.from) === PAWN && b.piece_type_at(pr.from) === PAWN;
        const bestIn = () => { if (!bestOk) return true; const b2 = play(b, best); return b2.piece_type_at(pr.from) !== PAWN || inSquare(pr.from, !me, b2.king(me), false); };
        if (pawnsOnly(after) && pawnThere && inSquare(pr.from, !me, b.king(me), true) && !inSquare(pr.from, !me, after.king(me), false) && bestIn()) {
          const sqT = squareText(pr.from, !me, b.king(me));
          ev({ pieces: [[PAWN, pr.from]], proof: true, mat: loss, ply: pr.i + 1, late: earlier >= 3 });
          RL("Quadratregel übersehen", `${own ? "Dein" : "Der"} König stand im Quadrat des Bauern auf ${sqName(pr.from)}${sqT ? ` (${sqT})` : ""} und hätte ihn eingeholt. Nach ${san} ist er draußen und kommt zu spät: In der Variante wandelt der Bauer auf ${sqName(pr.to)} um.`,
            { refute: line_de(after, rawQ, Math.max(pr.i + 1, 5)) });
        }
        ev({ pieces: [[PAWN, pr.from]], proof: true, mat: loss, ply: pr.i + 1, late: earlier >= 3 });
        RL("Umwandlung zugelassen", `Nach ${san} ist der Bauer auf ${sqName(pr.from)} nicht mehr aufzuhalten: In der Variante wandelt er auf ${sqName(pr.to)} ${pr.promo === QUEEN ? "in eine Dame" : `in ${NAME[pr.promo] === "Turm" ? "einen Turm" : NAME[pr.promo] === "Läufer" ? "einen Läufer" : "einen Springer"}`} um.`,
          { refute: line_de(after, rawQ, Math.max(pr.i + 1, 5)) });
      }
    }
  }

  // 3. Verpasste Chance (der beste Zug gewinnt Material oder setzt matt)
  // Materialgewinn aus einer Variante (nicht direkt geschlagen) nur, wenn die Bewertung ihn bestaetigt
  grp = GW;
  const solid = p.mate !== null || p.cp * s >= (material(b, me) + Math.min(dBest, 3)) * 100 - 80;
  if (bm && diff >= 1 && (solid || bm.tag === "win" || bm.tag === "mate" || (bm.tag === "pawn" && b.is_capture(best) && gainG(g0, best) >= 1))) {
    const T = {
      mate: "Matt verpasst", win: "Freies Material übersehen", fork: "Gabel übersehen", pin: "Fesselung übersehen",
      skewer: "Spieß übersehen", disc: "Abzug übersehen", combo: "Taktik übersehen", pawn: "Bauerngewinn übersehen",
    };
    // Gleichwertige Abtausche (z. B. Dame gegen Dame) nicht aufzaehlen, nur was netto bleibt
    const Lb = ledger(b, p.pv);
    for (const w of Lb.won.slice()) { const i = Lb.lost.findIndex(([t]) => t === w[0]); if (i >= 0) { Lb.lost.splice(i, 1); Lb.won.splice(Lb.won.indexOf(w), 1); } }
    const bstory = Lb.sum === dBest && Lb.won.length ? `In der Variante holst du ${list(Lb.won.map(([t, q2]) => pcS(t, q2)))}${Lb.lost.length ? ` und gibst ${list(Lb.lost.map(([t, q2]) => pcS(t, q2)))}` : ""}.` : "";
    if (bm.tag === "win") Object.assign(ctx, { pieceAcc: at(b.piece_type_at(best.to_square) || PAWN, best.to_square) });
    // Phase 4: Damenfesselung (gegnerische Dame an den Koenig gefesselt). Beleg: die Dame selbst wird gewonnen.
    const damen = bm.tag === "pin" && bm.sqs[0][0] === QUEEN && bm.sqs[1][0] === KING && proofOf([bm.sqs[0]], Lb.won).proof;
    if (damen)
      ev(proofOf([bm.sqs[0]], Lb.won)), R("Damenfesselung übersehen", `${bestSan} ${bm.text}. Die Dame darf die Linie nicht verlassen und geht verloren.${bstory ? " " + bstory.replace("holst du", own ? "holst du" : `holt ${who}`).replace("gibst", own ? "gibst" : "gibt") : ""}`, { better: "", refute: bestOk ? line_de(b, p.pv, 6) : "", label: "Variante" });
    else if (T[bm.tag]) ev(bm.sqs ? proofOf(bm.sqs, Lb.won) : { generic: bm.tag === "combo", mat: Math.max(dBest, 0) }), R(T[bm.tag], `${bestSan} ${bm.text.replace(/: .*$/, "")}.${bstory && !["win", "pawn"].includes(bm.tag) ? " " + bstory.replace("holst du", own ? "holst du" : `holt ${who}`).replace("gibst", own ? "gibst" : "gibt") : ""}`, { better: "", refute: bestOk ? line_de(b, p.pv, 6) : "", label: "Variante" });
    // Die bedrohte Figur faellt trotzdem: entweder steht sie noch da, oder sie wurde auf ein ebenfalls unsicheres Feld gezogen
    const tsq = bm.tag === "save" ? (bm.sq === m.from_square ? m.to_square : bm.sq) : null;
    if (tsq !== null && after.piece_at(tsq) && after.piece_at(tsq).color === me && winningCaptures(g1, !me, 2).some(x => x.sq === tsq)) {
      Object.assign(ctx, { piece: pcN(bm.type, bm.sq), pieceAcc: at(bm.type, bm.sq) });
      if (tsq !== bm.sq)
        ev({ ...EVL([[bm.type, tsq]]), grp: GL }), R("Drohung übersehen", `${Opp} drohte, ${at(bm.type, bm.sq)} zu schlagen. ${san} rettet ${bm.type === QUEEN ? "sie" : "ihn"} nicht: Auch auf ${sqName(tsq)} ist ${nomL(bm.type)} nicht sicher${rSan ? ` und ${rSan} schlägt zu` : ""}.`);
      ev({ ...EVL([[bm.type, tsq]]), grp: GL }), R("Drohung übersehen", `${Opp} drohte, ${at(bm.type, bm.sq)} zu schlagen.`);
    }
    // Phase 3: auch wenn der Partiezug selbst Material kostet (die Gruppe entscheidet, was Hauptursache ist)
    if ((dPlayed >= 0 ? diff >= 2 : dBest >= 2) && bstory)
      ev({ ...proofOf(Lb.won.map(([t, q2]) => [t, q2]), Lb.won), generic: true }), R("Materialgewinn verpasst", `${bestSan} hätte Material gewonnen. ${bstory.replace("holst du", own ? "holst du" : `holt ${who}`).replace("gibst", own ? "gibst" : "gibt")}`, { better: "", refute: line_de(b, p.pv, 6), label: "Variante" });
  }
  // Phase 4: verpasste Motive des besten Zugs, jeweils an der besten Variante belegt
  if (bestOk && diff >= 1 && evB - evA >= 100) {
    const LbN = netOf(ledger(b, p.pv)), won = LbN.won.map(([t, sq]) => [t, sq]);
    const wstory = won.length ? ` In der Variante ${own ? "holst du" : `holt ${who}`} ${list(LbN.won.map(([t, sq]) => pcS(t, sq)))}.` : "";
    // Umwandlung verpasst
    const prM = promotionOf(stP, me), prQ = prM ? promotionOf(steps(b, [m.uci(), ...rawQ], 16), me) : null;
    if (prM && prM.i <= 13 && !(prQ && prQ.i <= prM.i + 4) && evB >= 150) {
      const gain = net(b, rawP, prM.i + 3);
      if (gain >= 3) {
        Object.assign(ctx, { sq: sqName(prM.to) });
        // Phase F: Quadratregel fuer den eigenen Freibauern. Der gegnerische Koenig steht ausserhalb des Quadrats, der beste Zug schiebt den Bauern.
        if (pawnsOnly(b) && best.from_square === prM.from && b.piece_type_at(prM.from) === PAWN && !inSquare(prM.from, me, b.king(!me), false)) {
          const sqT = squareText(prM.from, me, b.king(!me));
          ev({ pieces: [[PAWN, prM.from]], proof: true, mat: gain, ply: prM.i });
          R("Freibauer-Lauf verpasst", `Der gegnerische König stand außerhalb des Quadrats ${own ? "deines" : "des"} Freibauern auf ${sqName(prM.from)}${sqT ? ` (${sqT})` : ""}. Mit ${bestSan} läuft der Bauer durch: In der Variante wandelt er auf ${sqName(prM.to)} um.`,
            { better: "", refute: line_de(b, rawP, Math.max(prM.i + 1, 5)), label: "Variante" });
        }
        ev({ pieces: [[PAWN, prM.from]], proof: true, mat: gain, ply: prM.i });
        R("Umwandlung verpasst", `Mit ${bestSan} hättest du den Bauern auf ${sqName(prM.from)} durchgebracht: In der Variante wandelt er auf ${sqName(prM.to)} um.`,
          { better: "", refute: line_de(b, rawP, Math.max(prM.i + 1, 5)), label: "Variante" });
      }
    }
    // Ueberlastung / Ablenkung: Beleg = der zweite gedeckte Stein wird in der besten Variante netto gewonnen
    const olB = overload(stP, me);
    if (olB) {
      const pr = olB.Dt === QUEEN ? "sie" : "er";
      ev({ pieces: [[olB.tY, olB.Y]], proof: dBest >= 1 && ledger(b, p.pv).won.some(([t, sq]) => t === olB.tY && sq === olB.Y), mat: dBest, ply: olB.z.i });
      R(olB.over ? "Überlastung übersehen" : "Ablenkung übersehen", olB.over
        ? `${Cap(pcN(olB.Dt, olB.D))} war überlastet: ${Cap(pr)} deckte ${at(olB.tX, olB.X)} und ${at(olB.tY, olB.Y)} zugleich. Nach ${olB.a.san} ${olB.r.san} hätte ${olB.z.san} ${ACC[olB.tY]} gewonnen.`
        : `${olB.a.san} hätte ${pcN(olB.Dt, olB.D)} abgelenkt: Nach ${olB.r.san} deckt ${pr} ${at(olB.tY, olB.Y)} nicht mehr, und ${olB.z.san} gewinnt ${ACC[olB.tY]}.`,
        { better: "", refute: line_de(b, rawP, Math.max(olB.z.i + 1, 5)), label: "Variante" });
    }
    // Zwischenzug verpasst: statt sofort zu schlagen erst Schach oder Schlag, zurueckgeschlagen wird danach auf demselben Feld
    if (b.is_capture(m) && best.to_square !== m.to_square && stP[0] && (stP[0].check || stP[0].cap !== null)) {
      const back = stP.find(x => x.i >= 2 && x.i <= 4 && x.side === me && x.capSq === m.to_square);
      if (back && won.length) {
        ev({ ...proofOf(won, LbN.won), mat: Math.max(dBest - Math.max(dPlayed, 0), 0) });
        R("Zwischenzug übersehen", `Statt sofort ${san} zu spielen, gab es den Zwischenzug ${bestSan}${stP[0].check && !/\+/.test(bestSan) ? " mit Schach" : ""}. Auf ${sqName(m.to_square)} schlagen konntest du danach immer noch (${back.san}).${wstory}`,
          { better: "", refute: line_de(b, rawP, Math.max(back.i + 1, 5)), label: "Variante" });
      }
    }
  }
  grp = lostFirst ? 3.5 : 2.5;
  if (bm && bm.tag === "mate") R("Matt übersehen", `${bestSan} ${bm.text}.`, { better: "", refute: "" });

  // Stellungs-Ursache: bei einem Patzer (>= 20 %) nur unter Vorbehalt
  const big = cls === "blunder" || cls === "miss";
  grp = 5;
  const RP = (tag, why, o = {}) => R(tag, big ? `${why.replace(/\.?$/, ".")} Unsicher: Für einen so großen Fehler erklärt das vermutlich nicht alles, die Engine-Antwort zeigt den Rest` : why, { label: "Antwort", sure: !big, ...o });
  // Phase H: strategische Befunde mit Beleg aus beiden Engine-Varianten (js/strategie.js): gleiches Material am Ende,
  // Merkmal dauerhaft in der Widerlegung, nicht in der besten Variante, vorher nicht vorhanden, vom Gegner genutzt.
  // Gruppe 4.5: vor den unbelegten Stellungsbefunden (5), hinter allem Material.
  grp = 4.5;
  // Nur bei Fehlern bis 20 % (mistake): Ein Patzer hat fast immer eine konkrete Ursache, die Struktur erklaert ihn nicht.
  if (cls === "mistake" && bestOk && p.mate === null && q.mate === null && Math.abs(diff) < 1) {
    const SF = strategicFindings(g0, me, [m.uci(), ...rawQ], rawP);
    const w = own ? { dein: "dein", deine: "deine", deinen: "deinen", deinem: "deinem", eigener: "eigener" }
      : { dein: `der ${me ? "weiße" : "schwarze"}`, deine: `die ${me ? "weißen" : "schwarzen"}`, deinen: `den ${me ? "weißen" : "schwarzen"}`, deinem: `dem ${me ? "weißen" : "schwarzen"}`, eigener: me ? "weißer" : "schwarzer" };
    Object.assign(w, { san, bestSan, opp, Opp });
    const seen = new Set();
    for (const x of SF) {
      const tag = stratTag(x);
      if (seen.has(tag)) continue;
      seen.add(tag);
      RP(tag, stratText(x, w), { refute: line_de(after, rawQ, Math.max(x.plyA - 1, 1)), label: "Variante", ev: { proof: true, strat: x.area } });
    }
  }
  // 4. Stellungsfehler
  const ph = phase(b);
  if (q.pv && q.pv.length) {
    const { list: l } = pvBoards(after, q.pv, 6);
    const checks = l.filter((x, i) => i % 2 === 0 && inCheckG(gAfter(x.g, x.m), !x.side)).length;
    if (checks >= 2) RP("Königsangriff zugelassen", `Nach ${san} kommt ${opp} mit Schachs an den König heran.`);
  }
  const sh0 = shield(b, me), sh1 = shield(after, me);
  if (pt === PAWN && sh0 !== null && sh1 !== null && sh1 < sh0)
    RP("Königsstellung geschwächt", `Der Bauernzug ${san} reißt eine Lücke vor dem eigenen König auf der ${"abcdefgh"[file(m.from_square)]}-Linie.`);
  const cr = x => (me ? /[KQ]/ : /[kq]/).test(x.fen().split(" ")[2]);
  if (pt === KING && !b.is_castling(m) && ph !== "end" && cr(b) && !cr(after))
    RP("Rochade verschenkt", `${san} kostet das Rochaderecht. Der König bleibt in der Mitte stehen.`);
  if (pt === QUEEN && ph === "open" && undeveloped(b, me) >= 2) {
    const hit = replyOk && after.attackers(!me, m.to_square).length === 0 && attackersOn(gAfter(g1, reply), !me, m.to_square).length > 0;
    RP("Dame zu früh", `Die Dame zieht nach ${sqName(m.to_square)}, während noch ${undeveloped(b, me)} Leichtfiguren zu Hause stehen.${hit ? ` ${Opp} entwickelt sich mit Tempo: ${rSan} greift die Dame an.` : " Sie kann leicht mit Tempo angegriffen werden."}`);
  }
  if (ph === "open" && bestOk && (isDeveloping(b, best) || b.is_castling(best)) && !isDeveloping(b, m) && !b.is_capture(m)) {
    const again = pt !== PAWN && b.move_stack.length >= 2 && b.move_stack.some((x, i) => i % 2 === b.move_stack.length % 2 && x.to_square === m.from_square);
    RP(b.is_castling(best) ? "Rochade verpasst" : "Entwicklung vernachlässigt",
      again ? `${Cap(pcN(pt, m.from_square))} zieht ein zweites Mal, während ${undeveloped(b, me)} Leichtfiguren noch nicht entwickelt sind.`
        : b.is_castling(best) ? "Der König steht noch in der Mitte, die Rochade war jetzt möglich." : `${san} entwickelt keine neue Figur, ${undeveloped(b, me)} Leichtfiguren stehen noch auf der Grundreihe.`);
  }
  if (replyOk && !after.is_capture(reply)) {
    const na = newAttacks(g1, reply);
    const wasAttacked = na.length && b.attackers(!me, na[0].sq === m.to_square ? m.from_square : na[0].sq).length > 0;
    if (na.length && val(na[0].type) >= 3 && !wasAttacked) {
      Object.assign(ctx, { pieceAcc: at(na[0].type, na[0].sq) });
      RP("Tempo hergegeben", `${Opp} antwortet ${rSan} und greift ${at(na[0].type, na[0].sq)} an. ${Cap(nomL(na[0].type))} muss weichen und ${opp} gewinnt Zeit.`);
    }
  }
  if (replyOk && after.piece_type_at(reply.from_square) === PAWN && isPassed(after, reply.from_square))
    RP("Freibauer unterschätzt", `${Opp} schiebt den Freibauern mit ${rSan} weiter. Er ist nicht mehr aufzuhalten, ohne Figuren zu binden.`);
  if (pt === PAWN || b.is_capture(m)) {
    const p0 = pawnInfo(b, me), p1 = pawnInfo(after, me);
    if (p1.isolated > p0.isolated) RP("Bauernschwäche", `${san} erzeugt einen isolierten Bauern, der leicht angegriffen werden kann.`);
    if (p1.doubled > p0.doubled) RP("Bauernschwäche", `${san} erzeugt einen Doppelbauern.`);
  }
  if (bm && bm.tag === "trade") {
    const ahead = material(b, me) >= 2;
    ev({ viaBest: true });
    RP("Abtausch verpasst", `${bestSan} ${bm.text}.${ahead ? " Mit Materialvorteil vereinfacht jeder Abtausch den Sieg." : " Damit verschwindet eine aktive Figur des Gegners."}`, { better: "" });
  }
  // Phase F: Turmendspiel. Tuerme gehoeren hinter Freibauern (eigene wie gegnerische).
  if (rooksOnly(b)) {
    const rp = pt === ROOK ? rookAndPasser(after, m.to_square) : null;
    const rb = bestOk && b.piece_type_at(best.from_square) === ROOK ? rookAndPasser(play(b, best), best.to_square) : null;
    if (rp && rp.own && !rp.behind && !(rb && rb.own && !rb.behind))
      RP("Turm vor den Freibauern", `Der Turm auf ${sqName(m.to_square)} steht vor dem eigenen Freibauern auf ${sqName(rp.pawn)}. Dort versperrt er dem Bauern den Weg und wird mit jedem Bauernschritt passiver.`);
    const rb0 = bestOk ? rookAndPasser(b, best.from_square) : null;
    if (rb && rb.behind && !(rp && rp.behind) && !(rb0 && rb0.behind && rb0.pawn === rb.pawn)) {
      ev({ viaBest: true });
      RP("Turm hinter den Freibauern verpasst", rb.own
        ? `${bestSan} stellt den Turm hinter den eigenen Freibauern auf ${sqName(rb.pawn)}. Von dort schiebt er den Bauern an und wird mit jedem Schritt aktiver.`
        : `${bestSan} stellt den Turm hinter den gegnerischen Freibauern auf ${sqName(rb.pawn)}. Von dort hält er den Bauern auf, ohne passiv zu werden.`, { better: "" });
    }
  }
  if (pt === KNIGHT && [0, 7].includes(file(m.to_square)) && ![0, 7].includes(file(m.from_square)))
    RP("Figur ins Abseits", `Der Springer auf ${sqName(m.to_square)} steht am Rand und kontrolliert nur ${attacksOn(g1, m.to_square).length} Felder.`);
  if (pt !== PAWN && pt !== KING && pt !== QUEEN && rank(m.to_square) === (me ? 0 : 7) && rank(m.from_square) !== rank(m.to_square) && !b.is_capture(m))
    RP("Figur zurückgezogen", `${Cap(nomL(pt))} geht zurück auf ${sqName(m.to_square)} und wird passiv.`);
  if (bm) {
    const T = { pawntrade: "Bauerntausch verpasst", attack: "Angriff verpasst", check: "Initiative verpasst", passer: "Freibauer vergessen", castle: "Rochade verpasst",
      develop: "Entwicklung vernachlässigt", file: "Offene Linie übersehen", king: "König nicht aktiviert", center: "Zentrum vernachlässigt", improve: "Figur nicht verbessert", capture: "Schlagzug übersehen" };
    if (T[bm.tag]) RP(T[bm.tag], `${bestSan} ${bm.text}. ${san} lässt das aus.`, { better: "", ev: { viaBest: true } });
  }
  if (replyOk && !after.is_capture(reply)) {
    const rm = motive(after, reply, q.pv, { noSave: true });
    if (rm && ["attack", "check", "passer", "file", "center", "improve", "king", "trade"].includes(rm.tag))
      RP("Gegner wird aktiv", `${Opp} antwortet ${rSan} und ${rm.text}.`);
  }
  // Kein sicheres Motiv: allgemeine, aber korrekte Aussage mit der Engine-Variante
  grp = 9;
  const ev0 = p.cp * s, ev1 = q.cp * s;
  R(FALLBACK_TAG, `Nach ${san} sinkt die Bewertung von ${evalStr(ev0)} auf ${evalStr(ev1)} (${own ? "aus deiner Sicht" : `aus Sicht von ${who}`}). Ein einzelnes Motiv ist nicht sicher zu erkennen, die Engine-Varianten zeigen den Unterschied.`,
    { label: "Engine-Antwort", refute: refLine, better: bestOk ? `${bestSan} mit der Idee ${line_de(b, p.pv, 5)}` : "" });
  return F;
}

// Text aus den Teilen: Warum + Widerlegung/Variante + Besser war
export function explainText(r, withBetter = true) {
  const dot = x => /[.!?]$/.test(x) ? x : x + ".";
  // Nebenursachen (Phase 3, hoechstens zwei) stehen hinter der Hauptursache
  const side = r.side && r.side.length ? ` Außerdem: ${r.side.map(x => dot(x.text)).join(" ")}` : "";
  return `${dot(r.why)}${side}${r.refute ? ` ${r.label}: ${dot(r.refute)}` : ""}${withBetter && r.better ? ` Besser war ${dot(r.better)}` : ""}`;
}
// Kompatibel zu allen Aufrufern: [Tag, Text, Lerntipp]
export function explain(b, m, p, q, cls, own = true, deep = null) {
  const r = explainFull(b, m, p, q, cls, own, deep);
  return [r.tag, explainText(r), r.tip];
}
