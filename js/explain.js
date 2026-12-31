// Regelbasierte Erklaerungen fuer Fehler (ohne Sprachmodell).
// Liefert [Tag, Text]. Zuerst: Was passiert nach dem Partiezug (Engine-Linie q.pv)?
// Dann: Was haette der beste Zug (p.pv) gebracht? Zuletzt Stellungsmerkmale
// (Entwicklung, Dame zu frueh, Koenigssicherheit, Bauernstruktur, Abtausch, Tempo, Freibauer).
import { Move, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, DIRS, sqName, file, rank, square, attacksOn, attackersOn } from "./pc.js";
import { VAL, see, material, san_de, line_de, de } from "./analysis.js";
import { decide } from "./befund.js";
import { phase } from "./regeln.js";
import { pawnsOnly, rooksOnly, opposition, inSquare, squareText, rookAndPasser } from "./endgame.js";
import { strategicFindings, GM_AREAS, tagOf as stratTag, textOf as stratText, planOf, planText } from "./strategie.js";
import { gAfter, kingSq, inCheckG, defendedG, gainG, capturesG, forkG, lineTactic, discovered } from "./motive.js";
export { gAfter };
import { refuteCause, bestCause } from "./mechanik.js";
import { events, eventText } from "./ereignis.js";
import { FALLBACK_TAG, NAME, ACC, NOM, list, pawnStr, matStr, evalStr, Cap, TIPS, POS_TIP } from "./texte.js";
export { FALLBACK_TAG, TIPS };

export const EXPLAIN_VERSION = 28;  // 28: Fesselung ausnutzen ist kein !! mehr (motive.pinned_sac, auch in alten Analysen). 27: Opfer beim Zurückschlagen ist !! (auch in alten Analysen, analysis.currentCls). 26: Bilanz-Texte nennen den ersten Zug der Variante und was er angreift (Hebel 1). 25: Zusatzsuche für unerklärte Fehler (deep.z, Grund nur bei Übereinstimmung aller gleich starken Antworten). 24: Stellungsfehler mit konkreten Ereignissen aus der Variante (Angriff mit Tempo, Gabel, Schach kostet die Rochade, Figuren gegen den König; js/ereignis.js). 23: Phase J7 (keine Eröffnungs-Nebenursache neben Material oder Drohung, sofortiger Schlag vor Strategie-Text zur offenen Linie). 22: Phase J6/J7 Teil 2 (Schlag ohne Rückschlag nicht "tauscht ab", Freibauer als Folge, Figur hätte besseres Feld gehabt, höchstens ein Unsicher-Satz). 21: Phase J6 (Schach kostet die Rochade, sofort fallender Stein als Nebenursache, "weiter klar besser" bei Fehlern aus klarem Vorteil). 20: Phase J3 (Mechanismus aus der Variante: Doppelangriff auch durch König/Bauer, gefangene Figur, Deckung weg, Linie geöffnet, Verteidiger beseitigt). 19: 80-%-Plan Schritte 3+5 (Folge "Gewinn/Vorteil weg" bei Absturz auf ausgeglichen, Dauerschach/Patt der kurzen Prüfung bei Bewertung 0). 18: 80-%-Plan Schritte 2+4 (Drohung nach der Engine-Antwort aus der Nachanalyse nul2, Bilanz ab drei Steinen ohne Felder zusammengezaehlt, Gabel mit drei Zielen). 17: 80-%-Plan Schritt 1 (Mechanismus zuerst: direkter Verlust vor indirekter Bilanz, Deckung aufgegeben auch für Bauern und im 2. Gegenzug, Mechanismus der flachen Analyse schlägt allgemeinen Text, Mechanismus bei Drohungen genannt). 16: Pruefung 100 Partien (Bilanz nennt Steine mit aktuellem Feld, Patt vor Matt verpasst, "Gewinn bleibt", en passant, verstaendliche Unsicher-Saetze). 15: Phase GM (Läuferpaar mit Beleg aus beiden Varianten, Freibauer im Mittelspiel, Entwicklungsrückstand, Raum; auch bei Ungenauigkeiten). 14: Tauschzuege (Laeuferpaar abgegeben, kein "Entwicklung vernachlaessigt" bei Schlagzuegen). 13: H10 (Verdopplung zugelassen, Plan der besten Variante). 12: Phase B6/B8. 11: Phase B5b. 10: Phase B5
// Laenge der Varianten fuer Materialbilanzen: 8 Halbzuege, mit Nachanalyse bis 20 (bis zur ruhigen Stellung)
let PL = 8;
const val = t => t === KING ? 100 : VAL[t];
const at = (t, s) => `${ACC[t]} auf ${sqName(s)}`;
const um = m => typeof m === "string" ? Move.from_uci(m) : m;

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
let EVREL = !globalThis.NOEVREL;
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
// Zwischenspeicher fuer net()/ledger(): dieselbe Variante wird je Erklaerung oft mehrfach durchgespielt (Leistung, Ergebnis gleich)
const MEMO = new Map(), MEMO_MAX = 4000;
function memo(key, fn) {
  if (MEMO.has(key)) return MEMO.get(key);
  const v = fn();
  if (MEMO.size >= MEMO_MAX) MEMO.clear();
  MEMO.set(key, v);
  return v;
}
function net(b, ucis, plies = PL, evenSee = true) {
  return memo(`n|${b.fen()}|${(ucis || []).slice(0, plies).join(" ")}|${evenSee ? 1 : 0}`, () => netRaw(b, ucis, plies, evenSee));
}
function netRaw(b, ucis, plies, evenSee) {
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
// Abtausch Laeufer gegen Springer mit Rueckschlag (Engine-Antwort) bei gleichem Material.
// pair: Ziehende Seite hatte das Laeuferpaar, danach hat es nur noch der Gegner. queens: Damentausch in den ersten 6 Halbzuegen der Antwort.
function trade(b, m, reply, replyOk, pv) {
  if (!replyOk || !b.is_capture(m) || reply.to_square !== m.to_square) return null;
  const pt = b.piece_type_at(m.from_square), ct = b.piece_type_at(m.to_square);
  if (pt !== BISHOP || ct !== KNIGHT) return null;
  const me = b.turn, sqc = x => (file(x) + rank(x)) % 2;
  const pair = c => { const l = b.pieces(BISHOP, c); return l.length >= 2 && new Set(l.map(sqc)).size === 2; };
  if (net(b, [m.uci(), ...settle(play(b, m), pv || [])]) !== 0) return null;
  return { pair: pair(me) && pair(!me), queens: queensIn(play(b, m), pv) };
}
// Damentausch in den ersten 6 Halbzuegen einer Variante ab Stellung c0 -> "6. Dxd8+ Kxd8" oder ""
function queensIn(c0, pv) {
  const c = c0.copy(false);
  for (let i = 0; i < Math.min(6, (pv || []).length); i++) {
    const x = Move.from_uci(pv[i]);
    if (!c.is_legal(x)) break;
    const cap = c.piece_type_at(x.to_square), pre = c.copy(false);
    c.push(x);
    if (cap === QUEEN) {
      const y = pv[i + 1] ? Move.from_uci(pv[i + 1]) : null;
      return y && c.is_legal(y) && y.to_square === x.to_square ? line_de(pre, pv.slice(i, i + 2), 2) : "";
    }
  }
  return "";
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
    // Phase J6: "tauscht ab" nur, wenn in der Variante auch zurückgeschlagen wird. Sonst schlägt der Zug die Figur einfach,
    // und liegt man vorher an Material zurück, holt er sie zurück (A#85: Dxc2 holt den Läufer zurück).
    const r1 = pv.length >= 2 ? Move.from_uci(pv[1]) : null;
    if (t !== PAWN && pv.length >= 2 && pv[0] === m.uci() && r1.to_square !== m.to_square && a.is_legal(r1))
      return { tag: "capture", text: `${material(b, me) <= -VAL[t] + 1 ? "holt" : "schlägt"} ${at(t, m.to_square)}${a.is_check() ? " mit Schach" : ""}${material(b, me) <= -VAL[t] + 1 ? " zurück" : ""}` };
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
// Schritt 4 (80-%-Plan): Bilanz kurz. Bis zu zwei Steine insgesamt mit Feld ("den Springer c7 ... den Bauern g6"),
// sonst ohne Felder und zusammengezaehlt ("den Läufer und den Springer ... zwei Bauern"): Felder aus der Mitte einer
// langen Variante verwirrten mehr, als sie erklaerten.
const ZAHL = ["", "", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht"], PLUR = { [PAWN]: "Bauern", [KNIGHT]: "Springer", [BISHOP]: "Läufer", [ROOK]: "Türme", [QUEEN]: "Damen" };
function stones(a) {
  const n = {};
  for (const [t] of a) n[t] = (n[t] || 0) + 1;
  return list([QUEEN, ROOK, BISHOP, KNIGHT, PAWN].filter(t => n[t]).map(t => n[t] === 1 ? ACC[t] : `${ZAHL[n[t]] || n[t]} ${PLUR[t]}`));
}
function bil(lost, won) {
  const kurz = lost.length + won.length <= 2, nm = ([t, sq, , o]) => pcS(t, o ?? sq);
  return kurz ? [list(lost.map(nm)), list(won.map(nm))] : [stones(lost), stones(won)];
}
function hashStr(x) { let h = 7; for (let i = 0; i < x.length; i++) h = (h * 31 + x.charCodeAt(i)) >>> 0; return h; }
// Feste, aber je Stellung wechselnde Formulierung
const pick = (arr, key) => arr[hashStr(key) % arr.length];

// Was wird entlang einer Variante geschlagen? Sicht der Seite am Zug in b.
function ledger(b, ucis, plies = PL) {
  const r = memo(`l|${b.fen()}|${(ucis || []).slice(0, plies).join(" ")}`, () => ledgerRaw(b, ucis, plies));
  return { lost: r.lost.slice(), won: r.won.slice(), sum: r.sum };   // Aufrufer veraendern die Listen
}
function ledgerRaw(b, ucis, plies) {
  const me = b.turn, c = b.copy(false), lost = [], won = [];
  // Pruefung 100 Partien (14.12.): Steine im Text mit dem Feld nennen, auf dem sie JETZT stehen (Herkunft), nicht mit dem
  // Feld, auf dem sie spaeter in der Variante geschlagen werden ("den Bauern e3", obwohl dort ein Turm steht, verwirrte).
  // Viertes Element = Herkunftsfeld; Feld (zweites Element) bleibt fuer Belege (proofOf) unveraendert.
  const from = new Map();
  for (const [s0] of c.piece_map()) from.set(s0, s0);
  for (let i = 0; i < Math.min(plies, ucis.length); i++) {
    const mv = Move.from_uci(ucis[i]);
    if (!c.is_legal(mv)) break;
    if (c.is_capture(mv)) {
      const t = c.piece_type_at(mv.to_square) || PAWN, sq = c.is_en_passant(mv) ? mv.to_square + (c.turn ? -8 : 8) : mv.to_square;
      (c.turn === me ? won : lost).push([t, sq, i, from.has(sq) ? from.get(sq) : sq]);
      from.delete(sq);
    }
    // Herkunft mitziehen (Rochade: Turm ebenfalls)
    const o = from.has(mv.from_square) ? from.get(mv.from_square) : mv.from_square;
    from.delete(mv.from_square); from.set(mv.to_square, o);
    if (c.is_castling(mv)) {
      const r = mv.to_square > mv.from_square ? [mv.from_square + 3, mv.from_square + 1] : [mv.from_square - 4, mv.from_square - 1];
      const ro = from.has(r[0]) ? from.get(r[0]) : r[0]; from.delete(r[0]); from.set(r[1], ro);
    }
    c.push(mv);
    // Der erste Zug ist der gespielte (bzw. beste) Zug: Steine heissen wie nach diesem Zug ("der Springer c5" nach Sc5)
    if (i === 0) { from.clear(); for (const [s0] of c.piece_map()) from.set(s0, s0); }
  }
  const sum = won.reduce((x, [t]) => x + VAL[t], 0) - lost.reduce((x, [t]) => x + VAL[t], 0);
  return { lost, won, sum };
}
// Netto-Bilanz: gleichwertige Abtausche herausrechnen (wie ledgerText). -> { lost, won } mit [Typ, Feld, Halbzug]
// Phase B5: Ein gewonnener Stein hebt den gleichartigen verlorenen Stein auf, der zeitlich am naechsten liegt
// (Schlag und Rueckschlag gehoeren zusammen). Vorher war es der erste in der Liste, dadurch konnte ein spaeter
// zurueckgewonnener Bauer statt des wirklich verlorenen genannt werden.
function netOf(L0) {
  const lost = L0.lost.slice(), won = L0.won.slice();
  for (const w of L0.won) {
    let i = -1;
    for (let k = 0; k < lost.length; k++) if (lost[k][0] === w[0] && (i < 0 || Math.abs(lost[k][2] - w[2]) < Math.abs(lost[i][2] - w[2]))) i = k;
    if (i >= 0) { lost.splice(i, 1); won.splice(won.indexOf(w), 1); }
  }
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
  const L = netOf(L0);
  if (!L.lost.length) return "";
  const [lost, won] = bil(L.lost, L.won);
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
// Schritt 2 (80-%-Plan): Was droht der Gegner nach seiner Antwort? (Nachanalyse: Nullzug nach der Antwort, deep.nul2)
function replyThreat(ar0, reply, replyOk, deep) {
  const t = deep && deep.nul2;
  if (!t || !t.pv || !t.pv.length || !replyOk) return null;
  const ar = play(ar0, reply);
  if (ar.is_check()) return null;
  const n = ar.copy(false);
  n.push_null();
  const mv = Move.from_uci(t.pv[0]);
  if (!n.is_legal(mv)) return null;
  const pv = settle(n, t.pv, 12), s = n.turn ? 1 : -1;
  const L = netOf(ledger(n, pv, 12));
  return { gain: net(n, pv, 12), san: san_de(n, mv), line: line_de(n, pv, 5), targets: L.won, first: t.pv[0],
    mate: t.mate !== null && t.mate * s > 0 ? t.mate * s : null };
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

// Lerntipps (TIPS) und POS_TIP stehen in texte.js
// Phase B8: Textgedaechtnis. mem (Map Tag -> zuletzt benutzte Varianten, je Partie und Seite) sorgt dafuer, dass
// derselbe Fehlertyp in einer Partie nicht zweimal denselben Lerntipp bekommt, solange es noch eine andere Formulierung gibt.
// Ohne mem wie bisher: Formulierung nach Hash der Stellung.
export function tipFor(tag, ctx, key, mem = null) {
  const arr = TIPS[tag] || (/Matt/.test(tag) ? TIPS[/verpasst|übersehen/.test(tag) ? "Matt verpasst" : "Matt zugelassen"] : null);
  if (!arr) return POS_TIP(ctx);
  let i = hashStr(key + tag) % arr.length;
  if (mem) {
    const used = mem.get(tag) || [];
    const free = [...Array(arr.length).keys()].map(k => (i + k) % arr.length).find(k => !used.includes(k));
    // alle schon benutzt: die am laengsten nicht benutzte Formulierung
    i = free !== undefined ? free : used[0];
    mem.set(tag, [...used.filter(k => k !== i), i]);   // zuletzt benutzte hinten
  }
  try { return arr[i](ctx); } catch (e) { return POS_TIP(ctx); }
}

// ---------- Hauptfunktion ----------
// Befunde sammeln und daraus Haupt- und Nebenursachen bestimmen (befund.js)
function explainCore(b, m, p, q, cls, own, deep) {
  return decide(collect(b, m, p, q, cls, own, deep));
}
// b: Stellung vor dem Zug, m: Partiezug, p/q: Bewertung vor/nach dem Zug (Sicht Weiss), own: Zug des Nutzers
// -> { tag, why, refute, better, tip, text }
export function explainFull(b, m, p, q, cls, own = true, deep = null, mem = null) {
  let r = klarer(b, m, p, q, own, mechanismus(b, m, p, q, own, deep, explainDeep(b, m, p, q, cls, own, deep)), cls);
  if (deep && deep.z) r = zusatzGrund(b, m, p, q, cls, own, deep, r);
  r = anker(b, m, own, deep, r);
  // Phase B8: Lerntipp mit Textgedaechtnis neu waehlen (nur eigene Fehler, gleicher Kontext wie beim Befund)
  if (mem && own && r.tctx) r.tip = tipFor(r.tag, r.tctx, r.tkey, mem);
  return r;
}
// Phase J (Hebel 1 „Bilanz“, Philipp 20.12.): Steht als Grund nur eine Materialbilanz („Unterm Strich verlierst du ...“ bzw.
// „Lg5 gewinnt Material. In der Variante holst du ...“), fehlt der Zug, mit dem es losgeht. Dann wird der erste Zug der Variante
// mit dem genannt, was er direkt angreift (Schach, höherwertige oder ungedeckte Figuren), und eine lange Bilanzliste wird durch
// den Nettowert ersetzt. Ohne solche Angriffe bleibt der Text, wie er ist.
const WERT = n => n >= 9 ? "etwa eine Dame" : n >= 5 ? "etwa einen Turm" : n >= 3 ? "etwa eine Figur" : n === 2 ? "Material im Wert von zwei Bauern" : "einen Bauern";
// Wert einer Steinliste aus dem Bilanztext („den Läufer und zwei Bauern“)
const STEINWERT = { Dame: 9, Turm: 5, Türme: 5, Läufer: 3, Springer: 3, Bauer: 1, Bauern: 1 };
const ANZ = { zwei: 2, drei: 3, vier: 4, fünf: 5 };
function textWert(t) {
  let n = 0;
  for (const m of t.matchAll(/(?:(zwei|drei|vier|fünf) )?(Dame|Türme|Turm|Läufer|Springer|Bauern|Bauer)\b/g)) n += (ANZ[m[1]] || 1) * STEINWERT[m[2]];
  return n;
}
export function ankerZiele(b, mv) {
  const g = b.grid(), me = b.turn, n = gAfter(g, mv), to = mv.to_square, P = n[to];
  if (!P) return null;
  const ziele = [];
  for (const s2 of attacksOn(n, to)) {
    const Q = n[s2];
    if (!Q || Q.color === me) continue;
    if (Q.type === KING) { ziele.unshift(["K", s2]); continue; }
    const neu = !(g[mv.from_square] && attacksOn(g, mv.from_square).includes(s2) && mv.from_square !== to);
    if (!neu) continue;
    if (val(Q.type) > val(P.type) || (VAL[Q.type] >= 3 && !attackersOn(n, !me, s2).length)) ziele.push([Q.type, s2]);
  }
  const cap = g[to] && g[to].color !== me ? [g[to].type, to] : null;
  // Angegriffene Figur ohne sicheres Feld (jedes Ziel besetzt oder angegriffen): gefangen
  const gefangen = ziele.filter(([t, s2]) => t !== "K" && t !== PAWN && !attacksOn(n, s2).some(d => !(n[d] && n[d].color !== me) && !attackersOn(n, me, d).length) && !attacksOn(n, s2).includes(to));
  return { ziele, cap, san: san_de(b, mv), gefangen };
}
function ankerSatz(z, wer) {
  const chk = z.ziele.some(([t]) => t === "K"), rest = z.ziele.filter(([t]) => t !== "K");
  const teile = [];
  if (z.cap) teile.push(`schlägt ${at(z.cap[0], z.cap[1])}`);
  if (chk) teile.push("gibt Schach");
  if (rest.length) teile.push(`greift ${list(rest.map(([t, s2]) => at(t, s2)))} an`);
  if (!rest.length) return null;   // nur „gibt Schach“ erklärt nichts
  const t = teile.length > 1 ? teile.slice(0, -1).join(", ") + " und " + teile.at(-1) : teile[0];
  const gf = z.gefangen && z.gefangen.length === 1 && rest.length === 1 ? `; ${NOM[z.gefangen[0][0]].replace(/^Der |^Die /, x => x === "Die " ? "die " : "der ")} hat kein sicheres Feld mehr` : "";
  return `${wer} ${t}${(chk ? 1 : 0) + rest.length >= 2 ? " (Doppelangriff)" : ""}${gf}`;
}
function anker(b, m, own, deep, r) {
  const why = r && r.why || "";
  const lostM = why.match(/^Unterm Strich verlierst du ([^.]*) und bekommst nur ([^.]*)\./);
  const wonM = why.match(/^(\S+) gewinnt Material\. In der Variante holst du ([^.]*?)(?: und gibst ([^.]*))?\./);
  if (!deep || (!lostM && !wonM)) return r;
  m = um(m);
  try {
    if (lostM) {
      if (!deep.q || !deep.q.pv || !deep.q.pv.length) return r;
      const a = play(b, m), y = Move.from_uci(deep.q.pv[0]);
      if (!a.is_legal(y)) return r;
      const z = ankerZiele(a, y), opp = own ? "Der Gegner" : (b.turn ? "Schwarz" : "Weiß");
      const satz = z && ankerSatz(z, `${opp} antwortet ${z.san} und`);
      if (!satz) return r;
      const wert = textWert(lostM[1]) - textWert(lostM[2]);
      const netto = wert >= 1 ? ` Unterm Strich verlierst du so ${WERT(wert)}.` : " " + lostM[0];
      return { ...r, why: why.replace(lostM[0], satz + "." + netto), anker: true, side: (r.side || []).filter(x => !(x.text && x.text.includes(`antwortet ${z.san} `))) };
    }
    if (!deep.p || !deep.p.pv || !deep.p.pv.length) return r;
    const bm = Move.from_uci(deep.p.pv[0]);
    if (!b.is_legal(bm) || san_de(b, bm) !== wonM[1]) return r;
    const z = ankerZiele(b, bm), satz = z && ankerSatz(z, z.san);
    if (!satz) return r;
    const wert = textWert(wonM[2]) - textWert(wonM[3] || "");
    const kurz = !wonM[3] && !/ und /.test(wonM[2]);
    const netto = kurz ? `In der Variante holst du ${wonM[2]}.` : wert >= 1 ? `Unterm Strich gewinnst du so ${WERT(wert)}.` : wonM[0].replace(/^\S+ gewinnt Material\. /, "");
    return { ...r, why: why.replace(wonM[0], `${wonM[1]} gewinnt Material: ${satz.replace(/^\S+ /, "")}. ${netto}`.replace(/: (schlägt|gibt|greift)/, ": Der Zug $1")), anker: true };
  } catch (e) { return r; }
}
// Phase J (Zusatzsuche, Philipp 15.12.): Bleibt ein Fehler nach 1–3 Zügen unerklärt, wurden die besten Antworten des Gegners
// tiefer gerechnet (deep.z, analysis.zusatz). Die vorhandenen Regeln werden auf jede dieser Antworten angewendet. Ein konkreter
// Grund (Material, Matt, Remis) ersetzt den Stellungstext nur, wenn alle gleich starken Antworten denselben Grund zeigen
// (gleiche Art, gleiche Steine). Sonst bleibt der bisherige Text.
const KONKRET = new Set(["lost", "won", "matez", "matev", "remis"]);
function zusatzGrund(b, m, p, q, cls, own, deep, r) {
  const z = deep.z;
  if (!needsZusatz(r) || !z.p || !z.p.pv || !z.p.pv.length || !z.q || !z.q.length) return r;
  if (p.pv && p.pv[0] && z.p.pv[0] !== p.pv[0]) return r;          // bester Zug wie in der Hauptanalyse (Pfeil und Text)
  const K = x => x.tag === FALLBACK_TAG ? "none" : (x.kind && x.kind !== "none" ? x.kind : kindOf(x.tag));
  const sig = x => `${K(x)}|${(x.pieces || []).map(([t]) => t).sort().join(",") || x.tag}`;
  const res = [];
  for (const zq of z.q) {
    if (!zq.pv || !zq.pv.length) return r;
    const d = { ...deep, z: null, p: { ...z.p, alt: [] }, q: { ...zq, alt: [] } };
    const pI = { ...p, pv: z.p.pv.slice(0, 8) }, qI = { ...q, pv: zq.pv.slice(0, 8) };
    const x = klarer(b, m, pI, qI, own, mechanismus(b, m, pI, qI, own, d, explainDeep(b, m, pI, qI, cls, own, d)), cls);
    if (!KONKRET.has(K(x)) || x.sure === false) return r;
    res.push(x);
  }
  if (res.some(x => sig(x) !== sig(res[0]))) return r;
  const x = res[0];
  // Verpasster Gewinn: Die Zusatzsuche rechnet nach dem besten Zug nur eine Variante. Die genannten Steine müssen deshalb auch in
  // der besten Variante der Nachanalyse fallen (zwei unabhängige Suchen stimmen überein).
  if (K(x) === "won" && x.pieces && x.pieces.length && !(deep.p && deep.p.pv && proofOf(x.pieces, netOf(ledger(b, deep.p.pv, 20)).won).proof)) return r;
  if (res.length >= 2) x.why = `${x.why.replace(/\.?$/, ".")} Das zeigen alle ${["", "", "zwei", "drei"][res.length] || res.length} gleich starken Antworten der Zusatzsuche.`;
  x.zusatz = res.length;
  return x;
}
// Pruefung an 100 Partien (14.12.): zwei Faelle, in denen die Erklaerung den Zug nicht verstaendlich machte.
// 1. Die Stellung bleibt klar gewonnen (vorher und nachher mindestens +4 oder Matt fuer dich), und der Befund ist nur ein
//    Stellungstext: Dann ist der Zug nur ungenauer. Ein erfundener Stellungsgrund ("Königsstellung geschwächt" bei Matt in 9)
//    wird durch eine ehrliche Aussage ersetzt.
// 2. Die Widerlegung beginnt mit einem Schlag en passant: Das Wort fehlte, ohne es versteht man "bxa3" nach a4 nicht.
export const KLAR_GEWONNEN = 400;
function klarer(b, m, p, q, own, r, cls = null) {
  if (!r || !r.why || !p || !q) return r;
  m = um(m);
  const s = b.turn ? 1 : -1;
  const won = x => x.mate != null ? x.mate * s > 0 : x.cp != null && x.cp * s >= KLAR_GEWONNEN;
  const kind = r.tag === FALLBACK_TAG ? "pos" : (r.kind && r.kind !== "none" ? r.kind : kindOf(r.tag));
  if (kind === "pos" && won(p) && won(q)) {
    const ev = x => x.mate != null ? `Matt in ${Math.abs(x.mate)}` : evalStr(x.cp * s);
    const wer = own ? "Du stehst" : `${b.turn ? "Weiß" : "Schwarz"} steht`;
    const san = san_de(b, m);
    r = { ...r, tag: "Gewinn bleibt", kind: "pos", side: [], sure: true, tctx: null,
      why: `Kein schwerer Fehler: ${wer} nach ${san} weiter klar auf Gewinn (vorher ${ev(p)}, jetzt ${ev(q)}${own ? " aus deiner Sicht" : ""}). Der bessere Zug gewinnt nur schneller oder sicherer`,
      tip: TIPS["Gewinn bleibt"][0]({}) };
  }
  // Phase J6: Ein Fehler (kein Patzer) aus klarem Vorteil (ab +4), nach dem du weiter klar besser stehst (ab +2): Das ehrlich sagen.
  // Stellungstext -> "Gewinn bleibt"; konkreter Verlust bleibt die Ursache, bekommt aber die Einordnung dazu.
  const big = x => x.mate != null ? x.mate * s > 0 : x.cp != null && x.cp * s >= 200;
  if (cls === "mistake" && r.tag !== "Gewinn bleibt" && kind !== "remis" && won(p) && !won(q) && big(q)) {
    const ev = x => x.mate != null ? `Matt in ${Math.abs(x.mate)}` : evalStr(x.cp * s);
    const wer = own ? "Du stehst" : `${b.turn ? "Weiß" : "Schwarz"} steht`;
    const san = san_de(b, um(m));
    // Ein Stellungstext, der selbst einen konkreten Schlag nennt ("Txg7 schlägt den Bauern"), bleibt und bekommt nur die Einordnung
    const konkret = /schlägt|gewinnt/.test(r.why.replace(/ Unsicher:.*$/, ""));
    // Ein Unsicher-Hinweis der alten Erklaerung bleibt (z. B. die kurze Pruefung sah Materialverlust)
    const uns = r.sure === false ? (r.why.match(/ Unsicher: Eine zweite[^.]*\.?/) || [""])[0] : "";
    if (kind === "pos" && !konkret)
      r = { ...r, tag: "Gewinn bleibt", kind: "pos", side: [], sure: !uns, tctx: null,
        why: `Kein schwerer Fehler: ${wer} nach ${san} weiter klar besser (vorher ${ev(p)}, jetzt ${ev(q)}${own ? " aus deiner Sicht" : ""}). Der bessere Zug hält den Vorteil nur größer.${uns}`.replace(/\.$/, ""),
        tip: TIPS["Gewinn bleibt"][0]({}) };
    else if (kind === "lost" || kind === "pos") {
      const i = r.why.indexOf(" Unsicher:");
      const satz = ` Trotzdem ${own ? "stehst du" : (b.turn ? "steht Weiß" : "steht Schwarz")} danach weiter klar besser (jetzt ${ev(q)}).`;
      r = { ...r, why: i >= 0 ? `${r.why.slice(0, i).replace(/\.?$/, ".")}${satz}${r.why.slice(i)}` : `${r.why.replace(/\.?$/, ".")}${satz}`.replace(/\.$/, "") };
    }
  }
  // Schritt 5 (80-%-Plan): Folge aussprechen, wenn aus einer klar besseren Stellung (ab +1,5) eine ausgeglichene wird
  // (hoechstens +-0,6). Im Endspiel heisst das meist: Das Material reicht nicht mehr zum Gewinn.
  if (r.tag !== "Gewinn bleibt" && kind !== "remis" && q.mate == null && q.cp != null && Math.abs(q.cp) <= 60
    && (p.mate != null ? p.mate * s > 0 : p.cp != null && p.cp * s >= 150) && !/remis|ausgeglichen/i.test(r.why)) {
    m = um(m);
    const vor = r.why.includes(`Nach ${san_de(b, m)}`) ? "Damit" : `Nach ${san_de(b, m)}`;
    const ev = x => x.mate != null ? `Matt in ${Math.abs(x.mate)}` : evalStr(x.cp * s);
    const folge = phase(b) === "end"
      ? `${vor} ist der Gewinn weg: Vorher stand es ${ev(p)}, danach ${ev(q)}, das Endspiel ist laut Engine nur noch remis.`
      : `${vor} ist der Vorteil weg: Vorher stand es ${ev(p)}, danach ${ev(q)}, die Stellung ist laut Engine ausgeglichen.`;
    // vor einen Unsicher-Zusatz, damit die Folge direkt an der Ursache steht
    const i = r.why.indexOf(" Unsicher:");
    r = { ...r, why: i >= 0 ? `${r.why.slice(0, i)} ${folge}${r.why.slice(i)}` : `${r.why.replace(/\.?$/, ".")} ${folge}`.replace(/\.$/, "") };
  }
  // Phase J7: hoechstens ein Unsicher-Satz (zwei hintereinander lesen sich wie Ausreden, A#77)
  if (r.why && (r.why.match(/ Unsicher: /g) || []).length > 1) {
    let n = 0;
    r = { ...r, why: r.why.replace(/ Unsicher: [^.]*\.?/g, x => (n++ === 0 ? x : "")).replace(/\s+$/, "") };
  }
  const a = play(b, m), r0 = q.pv && q.pv[0] ? Move.from_uci(q.pv[0]) : null;
  if (r0 && a.is_legal(r0) && a.is_en_passant(r0) && !/en passant/.test(r.why)) {
    const ep = san_de(a, r0);
    r = { ...r, why: `${r.why.replace(/\.?$/, ".")} ${ep} ist ein Schlag en passant („im Vorbeigehen“): Ein Bauer, der zwei Felder vorrückt, kann im nächsten Zug so geschlagen werden, als wäre er nur ein Feld gezogen` };
  }
  return r;
}
// Phase J3: Nennt die Erklaerung nur das Ergebnis ("Nach Lf5 verlierst du den Springer d6") oder einen Stellungstext,
// obwohl in der Widerlegung ein eigener Stein netto faellt, wird der Mechanismus aus der Variante belegt (mechanik.js):
// Deckung aufgegeben, Linie geoeffnet, Verteidiger geschlagen, Doppelangriff (auch durch Koenig/Bauer), gefangene Figur.
const J3_TAG = { deckung: "Deckung aufgegeben", linie: "Linie geöffnet", verteidiger: "Verteidiger beseitigt", doppelangriff: "Gabel zugelassen", gefangen: "Figur gefangen" };
const J3_GENERIC = new Set(["Taktik des Gegners übersehen", "Bauer verloren"]);
// Stellungsbefunde, die selbst schon einen Mechanismus nennen, werden nicht ersetzt
const J3_KEEP = new Set(["Drohung zugelassen", "Gewinn bleibt"]);
// Phase J5: Verpasster Gewinn nur als Bilanz ("Lg5 gewinnt Material. In der Variante holst du ...") -> Mechanismus der besten Variante
const J5_TAG = { doppelangriff: "Gabel übersehen", pin: "Fesselung übersehen", skewer: "Spieß übersehen", gefangen: "Taktik übersehen", verteidiger: "Taktik übersehen", ueberzahl: "Freies Material übersehen" };
function gewinnMechanismus(b, m, p, own, deep, r) {
  if (!deep.p || !deep.p.pv || !deep.p.pv.length || !p || !p.pv || deep.p.pv[0] !== p.pv[0]) return r;
  const bc = bestCause(b, settle(b, deep.p.pv));
  if (!bc || bc.wonSum < 2 || (bc.kind === "ueberzahl" && bc.j > 0)) return r;
  // nur, wenn die eigene Erklaerung den gleichen Stein meint oder gar keinen nennt (allgemeine Bilanz)
  const bm0 = Move.from_uci(deep.p.pv[0]), bs = san_de(b, bm0);
  const tag = J5_TAG[bc.kind];
  const why = `${bs} gewinnt Material. ${bc.text}`;
  const rest = (r.why || "").match(/ Unsicher: [^.]*\.?/);
  const tctx = { ...(r.tctx || {}), sq: sqName(bc.pieces[0][1]), piece: pcN(bc.pieces[0][0], bc.pieces[0][1]), pieceAcc: at(bc.pieces[0][0], bc.pieces[0][1]) };
  return { ...r, tag, why: why.replace(/\.?$/, ".") + (rest ? rest[0].replace(/\.$/, "") : ""), generic: false, mech: bc.kind, proof: true, pieces: bc.pieces, tctx, tip: TIPS[tag] ? TIPS[tag][0](tctx) : r.tip };
}
function mechanismus(b, m, p, q, own, deep, r) {
  if (!r || !deep || !deep.q || !deep.q.pv || !deep.q.pv.length) return r;
  m = um(m);
  const kind = r.tag === FALLBACK_TAG ? "pos" : (r.kind && r.kind !== "none" ? r.kind : kindOf(r.tag));
  if (kind === "won" && (r.generic || r.tag === "Taktik übersehen")) return gewinnMechanismus(b, m, p, own, deep, r);
  const generic = kind === "lost" && (r.generic || J3_GENERIC.has(r.tag));
  if (!generic && kind !== "pos") return r;
  if (J3_KEEP.has(r.tag)) return r;
  const a = play(b, m), s = b.turn ? 1 : -1;
  const rc = refuteCause(b, m, settle(a, deep.q.pv), { opp: own ? "Der Gegner" : (b.turn ? "Schwarz" : "Weiß") });
  if (!rc) return r;
  // Stellungstext ersetzen nur, wenn der Verlust die Bewertung erklaert (mindestens ein Bauer, Bewertung faellt entsprechend)
  const pvq = settle(a, deep.q.pv);
  // Der Verlust muss den Unterschied zur besten Variante ausmachen (verliert man den Stein dort auch, ist er nicht der Grund)
  const nPlayed = net(b, [m.uci(), ...pvq], BILANZ_PLIES + 1, false);
  const nBest = deep.p && deep.p.pv && deep.p.pv.length ? net(b, settle(b, deep.p.pv), BILANZ_PLIES, false) : 0;
  // (Gemessen 14.12.: Bei gleicher Bilanz wie die beste Variante trennt auch "Stein fällt sofort und ohne Rückschlag"
  // nicht sicher zwischen Ursache und Stellungsfehler, Gold #109 wurde schlechter. Darum nur bei echtem Unterschied.)
  if (nBest - nPlayed < 1) {
    // Phase J6: Faellt der Stein sofort (Engine-Antwort schlaegt ihn), wird das bei Stellungstexten als Nebenursache genannt.
    // Als Hauptursache nicht, weil die beste Variante netto genauso viel hergibt (Gold #109).
    // Phase J6: Ein Strategie-Text ueber eine offene Linie, waehrend der Gegner sofort einen Stein schlaegt, verwechselt Folge und
    // Ursache (Satz A #16, #33): Dann wird der Schlag die Hauptursache, die Linie Nebenursache.
    if (kind === "pos" && rc.immediate && rc.j === 0 && rc.pieces[0][1] !== m.to_square && ["Offene Linie abgegeben", "Offene Linie vor dem König"].includes(r.tag)) {
      const [t0, sq0] = rc.pieces[0];
      const tag = rc.kind === "ueberzahl" ? (t0 === PAWN ? "Bauer verloren" : / ungedeckt/.test(rc.text) ? "Figur ungedeckt" : "Figur hängen gelassen") : J3_TAG[rc.kind];
      let uns = (r.why || "").match(/ Unsicher: [^.]*\.?/);
      if (uns && new RegExp(`\\(dort: (${[...KIND_LOST].join("|")})\\)`).test(uns[0])) uns = null;
      const tctx = { ...(r.tctx || {}), sq: sqName(sq0), piece: pcN(t0, sq0), pieceAcc: at(t0, sq0) };
      return { ...r, label: "Widerlegung", tag, kind: "lost", why: (rc.text.replace(/\.?$/, ".") + (uns ? uns[0] : "")).replace(/\.$/, ""), generic: false, mech: rc.kind, proof: true, pieces: rc.pieces, tctx,
        tip: TIPS[tag] ? TIPS[tag][0](tctx) : r.tip, sure: !uns, side: [{ tag: r.tag, kind: "pos", text: (r.why || "").replace(/ Unsicher:.*$/, "").split(/(?<=\.) /)[0] }] };
    }
    if (kind === "pos" && rc.immediate && rc.j === 0 && !(r.side || []).some(x => x.text && x.text.includes(sqName(rc.pieces[0][1]))) && !(r.why || "").includes(sqName(rc.pieces[0][1])))
      return { ...r, side: [{ tag: "Stein verloren", text: rc.text }, ...(r.side || [])].slice(0, 2) };
    return r;
  }
  if (kind === "pos" && !(rc.lostSum >= 1 && nPlayed <= -1 && p && q && p.cp != null && q.cp != null && (p.cp - q.cp) * s >= Math.min(rc.lostSum, 3) * 50)) return r;
  const [t, sq] = rc.pieces[0];
  const pt = b.piece_type_at(m.from_square);
  const tctx = { ...(r.tctx || {}), sq: sqName(sq), piece: pcN(t, sq), pieceAcc: at(t, sq), mover: pcN(pt, m.from_square) };
  const unterm = (r.why || "").match(/Unterm Strich[^.]*\./);
  // Unsicher-Hinweise der bisherigen Erklaerung bleiben (ehrlich: der Mechanismus macht die Variante nicht sicherer)
  let unsicher = (r.why || "").match(/ Unsicher: [^.]*\.?/);
  // Phase J6: Schlaegt ein Bauer und wird dadurch zum Freibauern, ist das oft die eigentliche Folge (A#4: bxa5)
  let frei = "";
  const r1 = pvq[0] ? Move.from_uci(pvq[0]) : null;
  if (r1 && r1.to_square === sq && a.is_legal(r1) && a.piece_type_at(r1.from_square) === PAWN) {
    const a2 = play(a, r1);
    if (isPassed(a2, sq) && !isPassed(a, r1.from_square)) frei = ` Danach hat ${own ? "der Gegner" : (b.turn ? "Schwarz" : "Weiß")} auf ${sqName(sq)} einen Freibauern.`;
  }
  const whyOf = u => rc.text.replace(/\.?$/, ".") + frei + (generic && unterm ? " " + unterm[0] : "") + (u ? u[0] : "");
  // Ueberzahl am Feld: bestehende Tags (Bauer verloren / Figur ungedeckt / Figur haengen gelassen), nur der Text nennt den Mechanismus
  const tag0 = rc.kind === "ueberzahl" ? (t === PAWN ? "Bauer verloren" : / ungedeckt/.test(rc.text) ? "Figur ungedeckt" : "Figur hängen gelassen") : J3_TAG[rc.kind];
  const tag = tag0;
  // "Eine zweite Prüfung kommt zu einem anderen Ergebnis (dort: Bauer verloren)" passt nicht mehr, wenn das jetzt die Erklärung ist
  if (unsicher && kindOf(tag) === "lost" && new RegExp(`zweite, kürzere Prüfung[^.]*\\(dort: (${[...KIND_LOST].join("|")})\\)`).test(unsicher[0])) unsicher = null;
  // Stellungstext ohne "Besser war": den besten Zug mit seinem Motiv nennen
  let better = r.better;
  if (!better && kind === "pos" && p && p.pv && p.pv[0] && p.pv[0] !== m.uci()) {
    const bm0 = Move.from_uci(p.pv[0]);
    if (b.is_legal(bm0)) { const mo = motive(b, bm0, p.pv); better = `${san_de(b, bm0)}${mo ? `, ${mo.text}` : ""}`; }
  }
  return { ...r, better, tag, kind: "lost", why: whyOf(unsicher).replace(/\.$/, ""), generic: false, tctx, mech: rc.kind, proof: true, pieces: rc.pieces,
    tip: TIPS[tag] ? TIPS[tag][0](tctx) : r.tip, sure: !unsicher,
    // Nebenursache, die nur denselben Gegenzug beschreibt ("Der Gegner antwortet Ke5 und greift ..."), entfaellt
    side: kind === "pos" ? [] : (r.side || []).filter(x => !["Tempo hergegeben", "Gegner wird aktiv"].includes(x.tag) && !(x.text && rc.text.includes(x.text.split(" ").slice(0, 4).join(" ")))) };
}
// Befunde mit klarem Mechanismus (Schritt 1): nur diese ersetzen eine allgemeine Erklaerung der langen Pruefung
const MECH_TAGS = new Set(["Deckung aufgegeben", "Figur ungedeckt", "Figur hängen gelassen", "Figur eingestellt", "Gefesselter Verteidiger", "Gabel zugelassen",
  "Fesselung zugelassen", "Damenfesselung zugelassen", "Spieß zugelassen", "Abzug zugelassen", "Figur gefangen", "Schlechter Tausch",
  "Gabel übersehen", "Freies Material übersehen", "Fesselung übersehen", "Spieß übersehen", "Abzug übersehen", "Damenfesselung übersehen"]);
function explainDeep(b, m, p, q, cls, own, deep) {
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
  // Schritt 1 (80-%-Plan): Findet die kurze Pruefung einen konkreten Mechanismus (Deckung aufgegeben, Gabel, ungedeckte Figur ...)
  // und die lange nur eine allgemeine Materialbilanz oder einen Stellungstext, ist die kurze Erklaerung die verstaendlichere.
  const spec = x => x && x.tag !== FALLBACK_TAG && !x.generic && x.proof !== false && x.sure !== false && !x.alt && (K(x) === "lost" || K(x) === "won");
  if (!spec(r) && spec(r0) && MECH_TAGS.has(r0.tag) && (K(r) === K(r0) || K(r) === "pos")) return r0;
  // Schritt 5 (80-%-Plan): Steht es nach dem Zug laut Engine genau ausgeglichen (hoechstens +-0,3) und fand die kurze Pruefung
  // ein Dauerschach oder Patt, ist das der Grund (vorher klar besser, jetzt remis); die lange Variante weicht nur spaeter ab.
  if (K(r0) === "remis" && K(r) !== "remis" && q.mate === null && Math.abs(q.cp) <= 30) return r0;
  if (r.sure !== false && r.tag !== FALLBACK_TAG && K(r0) !== K(r)) {
    r.sure = false;
    r.why = `${r.why.replace(/\.?$/, ".")} Unsicher: Eine zweite, kürzere Prüfung kommt zu einem anderen Ergebnis${kindOf(r0.tag) === "pos" || r0.tag === FALLBACK_TAG ? "" : ` (dort: ${r0.tag})`}`;
  }
  return r;
}
// Art der Ursache eines Tags: Matt, Material verloren, Gewinn verpasst oder Stellung
const KIND_MATE = /Matt|matt|Doppelschach/, KIND_LOST = new Set(["Figur ungedeckt", "Figur hängen gelassen", "Figur eingestellt", "Deckung aufgegeben", "Gefesselter Verteidiger",
  "Figur gefangen", "Drohung übersehen", "Schlechter Tausch", "Bauer verloren", "Linie geöffnet", "Verteidiger beseitigt", "Gabel zugelassen", "Fesselung zugelassen", "Spieß zugelassen", "Abzug zugelassen", "Taktik des Gegners übersehen",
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
      tip: tipFor(tag, ctx, key), tctx: { ...ctx }, tkey: key, sure: o.sure === undefined ? tag !== FALLBACK_TAG : o.sure, kind: tag === FALLBACK_TAG ? "none" : kindOf(tag), rank: F.length, grp, ...(o.ev || NX || {}) };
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
  // Schritt 1 (80-%-Plan): direkter Mechanismus = der Gegner schlaegt den genannten Stein sofort mit der Engine-Antwort.
  // Beleg auch dann, wenn die lange Variante spaeter gleichartige Steine tauscht (netOf hebt sie sonst auf), solange
  // insgesamt wirklich Material verloren geht. direct: hat Vorrang vor indirekten Erklaerungen (befund.js better()).
  const tausch = b.is_capture(m) && replyOk && reply.to_square === m.to_square && VAL[b.piece_type_at(m.to_square) || PAWN] >= VAL[pt];
  const EVD = pcs => { const e = EVL(pcs); return e.proof ? { ...e, direct: true } : !tausch && Lp.sum <= -Math.min(2, VAL[pcs[0][0]]) ? { ...e, proof: true, mat: VAL[pcs[0][0]], ply: 1, direct: true } : e; };
  // Widerlegung so lang zeigen, dass alle genannten Schlagzuege drin sind
  const refLong = replyOk ? line_de(after, q.pv, 7) : "";
  const RL = (tag, why, o = {}) => altSafe
    ? R(tag, `${why.replace(/\.?$/, ".")} Unsicher: Es gibt eine fast gleich gute andere Antwort, nach der kein Material verloren geht`, { refute: refLong, sure: false, ...o })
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
      ev(EVD([[old.type, old.sq]]));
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
      ev({ ...EVL([[gave, m.to_square]]), direct: true });
      RL("Schlechter Tausch", pick([`${san} gibt ${ACC[gave]} für ${ACC[got]}: ${rSan} schlägt zurück.`,
        `Das Feld ${sqName(m.to_square)} ist gedeckt. Nach ${san} ${rSan} ist ${nomL(gave)} weg, geholt wurde nur ${nomL(got)}.`], key) + (story ? " " + story : ""));
    }
    if (capT && gainG(g1, reply) >= 2 && diff >= 2) {
      const sq = reply.to_square, moved = sq === m.to_square;
      Object.assign(ctx, { piece: pcN(capT, sq), pieceAcc: at(capT, sq), sq: sqName(sq) });
      const pin = pinnedDefender(gAfter(g1, reply), me, sq);
      if (pin && attackersOn(g1, me, sq).length) {
        ctx.pinned = pcN(pin.type, pin.sq);
        ev(EVD([[capT, sq]]));
        RL("Gefesselter Verteidiger", `${Cap(pcN(capT, sq))} scheint gedeckt, aber ${pcN(pin.type, pin.sq)} ist an den König gefesselt und darf nach ${rSan} nicht zurückschlagen.` + (story ? " " + story : ""));
      }
      const loose = after.attackers(me, sq).length === 0;
      if (moved) ev(EVD([[capT, sq]])), RL(loose ? "Figur ungedeckt" : "Figur hängen gelassen", loose
        ? pick([`${Cap(pcN(capT, sq))} steht nach ${san} ungedeckt. ${rSan} schlägt ${capT === QUEEN ? "sie" : "ihn"} einfach.`,
            `Auf ${sqName(sq)} hat ${nomL(capT)} keinen Schutz: ${rSan} nimmt ${capT === QUEEN ? "sie" : "ihn"} kostenlos.`], key)
        : pick([`${Cap(pcN(capT, sq))} ist öfter angegriffen als gedeckt und geht mit ${rSan} verloren.`,
            `Auf ${sqName(sq)} ist ${nomL(capT)} nicht ausreichend gedeckt: ${rSan} gewinnt Material.`], key), { refute: story ? `${refLine}. ${story}`.replace(/\.\s*$/, "") : refLine });
      // eigener Zug hat eine Deckung weggenommen?
      const defBefore = b.attackers(me, sq), defAfter = after.attackers(me, sq);
      if (defBefore.includes(m.from_square) && !defAfter.includes(m.to_square))
        ev(EVD([[capT, sq]])), RL("Deckung aufgegeben", pick([`${Cap(pcN(pt, m.from_square))} hat ${at(capT, sq)} gedeckt, nach ${san} fehlt diese Deckung und ${rSan} schlägt zu.`,
          `Mit ${san} zieht ${nomL(pt)} weg und lässt ${at(capT, sq)} ohne Schutz zurück, ${rSan} nutzt das sofort.`], key) + (story ? " " + story : ""));
      ev(EVD([[capT, sq]]));
      RL("Figur eingestellt", `${Cap(pcN(capT, sq))} geht verloren: ${rSan}.` + (story ? " " + story : ""));
    }
    // Schritt 1: Deckung aufgegeben auch fuer Bauern (sofort geschlagen) und wenn der Stein erst im zweiten Gegenzug faellt
    // (der Gegner spielt erst einen Zug mit Tempo, dann schlaegt er den Stein, den der gezogene Stein gedeckt hatte).
    const deckWeg = sq0 => b.attackers(me, sq0).includes(m.from_square) && !after.attackers(me, sq0).includes(m.to_square) && sq0 !== m.from_square;
    if (capT === PAWN && gainG(g1, reply) >= 1 && diff >= 1 && deckWeg(reply.to_square)) {
      const sq = reply.to_square;
      Object.assign(ctx, { piece: pcN(PAWN, sq), pieceAcc: at(PAWN, sq), sq: sqName(sq) });
      ev(EVD([[PAWN, sq]]));
      RL("Deckung aufgegeben", `${Cap(pcN(pt, m.from_square))} hat ${at(PAWN, sq)} gedeckt, nach ${san} fehlt diese Deckung und ${rSan} schlägt zu.` + (story ? " " + story : ""));
    }
    if (!capT && q.pv && q.pv.length >= 3) {
      const c = after.copy(false), u1 = Move.from_uci(q.pv[1]), u2 = Move.from_uci(q.pv[2]);
      if (tryPush(c, reply) && c.is_legal(u1) && !c.is_capture(u1)) {
        const sanMine = san_de(c, u1); c.push(u1);
        const t2 = c.is_legal(u2) && c.is_capture(u2) ? (c.piece_type_at(u2.to_square) || PAWN) : null, sq = u2.to_square;
        if (t2 && t2 !== KING && b.piece_type_at(sq) === t2 && b.color_at(sq) === me && deckWeg(sq) && gainG(c.grid(), u2) >= 1 && diff >= 1) {
          Object.assign(ctx, { piece: pcN(t2, sq), pieceAcc: at(t2, sq), sq: sqName(sq) });
          ev(EVL([[t2, sq]]));
          RL("Deckung aufgegeben", `${Cap(pcN(pt, m.from_square))} hat ${at(t2, sq)} gedeckt, nach ${san} fehlt diese Deckung: ${Opp} spielt erst ${rSan}, und nach ${sanMine} schlägt ${opp} mit ${san_de(c, u2)} zu.` + (story ? " " + story : ""),
            { refute: line_de(after, q.pv, 7) });
        }
      }
    }
    const fk = forkG(g1, reply);
    if (fk.length >= 2 && lg >= 2) {
      const n2 = gAfter(g1, reply), tg = attacksOn(n2, reply.to_square).filter(x => n2[x] && n2[x].color === me && fk.includes(n2[x].type));
      ctx.sq = sqName(reply.to_square);
      const nm = NAME[after.piece_type_at(reply.from_square)];
      ev({ ...EVL(tg.map(x => [n2[x].type, x])), direct: true });
      RL("Gabel zugelassen", pick([`${rSan} ist eine Gabel: ${nm === "Dame" ? "Die" : "Der"} ${nm} auf ${sqName(reply.to_square)} greift ${list(tg.map(x => at(n2[x].type, x)))} gleichzeitig an.`,
        `Nach ${san} hat ${opp} die Gabel ${rSan}. Angegriffen sind ${list(tg.map(x => pcN(n2[x].type, x)))}, man kann nicht ${tg.length > 2 ? "alle" : "beide"} retten.`], key) + (story ? " " + story : ""));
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
        : `${ol.a.san} lenkt ${at(ol.Dt, ol.D)} ab: Nach ${ol.r.san} deckt ${pr} ${at(ol.tY, ol.Y)} nicht mehr, und ${ol.z.san} schlägt zu.`,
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
    // Phase B5: oder der Bewertungsabfall selbst bestaetigt den Verlust (wer schon vorher positionell klar besser stand,
    // bleibt nach dem Bauernverlust ueber der Materialgrenze, obwohl der Bauer wirklich weg ist)
    const evOk = q.mate !== null || q.cp * s <= (material(b, me) - 1) * 100 + 80 || (EVREL && !altSafe && evB - evA >= Math.min(-dPlayed, 3) * 100 - 30);
    // Bilanz ohne den geschaetzten Rueckschlag am Variantenende muss zur Schlagliste passen
    if (lg === 1 && Lp.sum === net(b, [m.uci(), ...(q.pv || [])], 8, false) && early && early[0] === PAWN && evOk) {
      Object.assign(ctx, { piece: pcN(PAWN, early[1]), pieceAcc: at(PAWN, early[1]) });
      ev(EVL([[PAWN, early[1]]]));
      // Der gezogene Bauer selbst faellt: "Der Bauer auf g5 ist nach g5 ..." klingt doppelt
      if (early[1] === m.to_square && pt === PAWN) RL("Bauer verloren", `Der Bauer auf ${sqName(early[1])} ist dort nicht ausreichend gedeckt: ${reply.to_square === m.to_square ? rSan : "der Gegner"} schlägt ihn.`);
      else RL("Bauer verloren", pick([`Nach ${san} geht der Bauer auf ${sqName(early[1])} verloren.`, `${san} lässt den Bauern auf ${sqName(early[1])} im Stich.`, `Der Bauer auf ${sqName(early[1])} ist nach ${san} nicht mehr zu halten.`], key));
    }
    // Phase 3: Materialverlust ist in der Variante belegt, aber kein Mechanismus passt (bisher fiel das zur Stellungsregel durch).
    // Kommt der Verlust erst nach dem zweiten Gegenzug, ist er womoeglich nur eine Folge -> Unsicher.
    if (lg >= 1 && Lp.sum <= -1 && NL.lost.length && evOk) {
      const first = Math.min(...NL.lost.map(x => x[2])), late = first > 4, pawns = NL.lost.every(([t]) => t === PAWN);
      const fl = NL.lost.find(x => x[2] === first);
      Object.assign(ctx, { piece: pcN(fl[0], fl[1]), pieceAcc: at(fl[0], fl[1]), sq: sqName(fl[1]) });
      ev({ ...EVL(NL.lost.map(([t, sq]) => [t, sq])), generic: true, late });
      const [lostS, wonS] = bil(NL.lost, NL.won);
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
  // Phase B5: oder der Bewertungsabfall gegenueber dem besten Zug bestaetigt den Gewinn (wer schon vorher schlechter stand,
  // erreicht die Materialgrenze nicht, obwohl der Gewinn in der Variante echt ist)
  const solidAbs = p.mate !== null || p.cp * s >= (material(b, me) + Math.min(dBest, 3)) * 100 - 80;
  // Nur mit Bewertungsabfall belegt: mindestens zwei Bauern, und der Gewinn passiert frueh in der Variante (bis zum 3. eigenen Zug)
  const relWon = !solidAbs && EVREL && bestOk && dBest >= 2 && evB - evA >= Math.min(dBest, 3) * 100 - 30 ? netOf(ledger(b, p.pv)).won : [];
  const solidRel = relWon.length > 0 && Math.min(...relWon.map(x => x[2])) <= 4;
  const solid = solidAbs || solidRel, nF = F.length;
  if (bm && diff >= 1 && (solid || bm.tag === "win" || bm.tag === "mate" || (bm.tag === "pawn" && b.is_capture(best) && gainG(g0, best) >= 1))) {
    const T = {
      mate: "Matt verpasst", win: "Freies Material übersehen", fork: "Gabel übersehen", pin: "Fesselung übersehen",
      skewer: "Spieß übersehen", disc: "Abzug übersehen", combo: "Taktik übersehen", pawn: "Bauerngewinn übersehen",
    };
    // Gleichwertige Abtausche (z. B. Dame gegen Dame) nicht aufzaehlen, nur was netto bleibt
    const Lb0 = ledger(b, p.pv), Lb = { ...netOf(Lb0), sum: Lb0.sum };
    const [bW, bL] = bil(Lb.won, Lb.lost);
    const bstory = Lb.sum === dBest && Lb.won.length ? `In der Variante holst du ${bW}${Lb.lost.length ? ` und gibst ${bL}` : ""}.` : "";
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
  // Phase B5: nur ueber den Bewertungsabfall belegte Gewinne taugen als Hauptursache, nicht als Nebenursache (befund.js)
  if (!solidAbs) for (let i = nF; i < F.length; i++) F[i].relOnly = true;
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
        : `${olB.a.san} hätte ${at(olB.Dt, olB.D)} abgelenkt: Nach ${olB.r.san} deckt ${pr} ${at(olB.tY, olB.Y)} nicht mehr, und ${olB.z.san} gewinnt ${ACC[olB.tY]}.`,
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
  let planTxt = null;
  // Phase GM (Grossmeister-Faktoren: Laeuferpaar, Freibauer, Entwicklungsrueckstand, Raum) auch bei Ungenauigkeiten, dort nur diese.
  // Nur in offenen Stellungen (Bewertung vorher hoechstens +-3), sonst entscheidet anderes.
  const gmOk = p.cp !== null && Math.abs(p.cp) <= 300;
  if ((cls === "mistake" || (cls === "inaccuracy" && gmOk)) && bestOk && p.mate === null && q.mate === null && Math.abs(diff) < 1) {
    const open = +(b.fen().split(" ")[5] || 1) <= 15;
    const SF = strategicFindings(g0, me, [m.uci(), ...rawQ], rawP, { open, onlyGM: cls === "inaccuracy" })
      .filter(x => gmOk || !GM_AREAS.has(x.area));
    // H10: Plan der besten Variante (mehrzuegiges Manoever auf ein starkes Feld) haengt an „Besser war“ der Stellungsbefunde
    const pl = planOf(g0, me, rawP, [m.uci(), ...rawQ]);
    if (pl) planTxt = `${betterTxt}, ${planText(pl)}`;
    const w = own ? { dein: "dein", deine: "deine", deinen: "deinen", deinem: "deinem", eigener: "eigener", du: "du", dir: "dir", hast: "hast", deiner: "deiner", deinen2: "deinen", gibst: "gibst du", tauschst: "tauschst du" }
      : { dein: `der ${me ? "weiße" : "schwarze"}`, deine: `die ${me ? "weißen" : "schwarzen"}`, deinen: `den ${me ? "weißen" : "schwarzen"}`, deinem: `dem ${me ? "weißen" : "schwarzen"}`, eigener: me ? "weißer" : "schwarzer",
        du: who, dir: who, hast: "hat", deiner: `der ${me ? "weißen" : "schwarzen"}`, deinen2: `den ${me ? "weißen" : "schwarzen"}`, gibst: `gibt ${who}`, tauschst: `tauscht ${who}` };
    Object.assign(w, { san, bestSan, opp, Opp });
    const seen = new Set();
    for (const x of SF) {
      const tag = stratTag(x);
      if (seen.has(tag)) continue;
      seen.add(tag);
      // Laeuferpaar: Damentausch in der Variante nennen (je weniger Figuren, desto staerker die Laeufer)
      const qx = x.area === "paar" ? queensIn(after, rawQ) : "";
      RP(tag, stratText(x, w) + (qx ? ` Danach werden in der Engine-Variante auch die Damen getauscht (${qx}). Je weniger Figuren auf dem Brett stehen, desto stärker wird das Läuferpaar.` : ""), { refute: line_de(after, rawQ, Math.max(x.plyA - 1, 1)), label: "Variante", ev: { proof: true, strat: x.area } });
    }
  }
  // Schritt 2 (80-%-Plan): Drohung nach der Engine-Antwort. Die Nachanalyse rechnet in der Stellung nach der Antwort einen
  // Nullzug (nul2): Was holt der Gegner, wenn man nicht reagiert? Ist das viel (mindestens zwei Bauern oder Matt), stand die
  // Drohung vor dem Zug nicht schon (nul), und kostet der Zug mindestens einen Bauern an Bewertung, ist sie der konkrete Grund,
  // den sonst ein allgemeiner Stellungstext ersetzt ("Gegner wird aktiv", "Tempo hergegeben", Fallback).
  // Gruppe 4.85: nach allem Material (auch dem aus Nebenvarianten, 4.8), vor den unbelegten Stellungstexten (5).
  grp = 4.85;
  drohung: {
    // Nur nach einer ruhigen Antwort: Nach einem Schlag muss man zuerst zurueckschlagen, der Nullzug waere kein sinnvoller Vergleich.
    const nt = replyOk && !after.is_capture(reply) ? replyThreat(after, reply, replyOk, deep) : null;
    const nt0 = nullThreat(b, deep);
    const neu = nt && !(nt0 && (nt0.first === nt.first || (nt0.mate && nt.mate)) );
    if (neu && (nt.mate || nt.gain >= 2) && evB - evA >= 100 && q.mate === null) {
      // Nur Steine, die der Gegner mit dem ersten oder zweiten Drohzug dort schlaegt, wo sie jetzt stehen (hoechstens zwei)
      const tg = nt.targets.filter(x => x[2] <= 2 && (x[3] ?? x[1]) === x[1]).slice(0, 2);
      // Der gezogene Stein selbst: Das ist meist eine Flucht vor einer alten Drohung auf ein neues angegriffenes Feld, nicht eine neue Drohung
      if (tg.some(x => x[1] === m.to_square)) break drohung;
      if (!nt.mate && !tg.length) break drohung;
      Object.assign(ctx, { threat: nt.san, pieceAcc: tg.length ? at(tg[0][0], tg[0][3] ?? tg[0][1]) : "" });
      const was = nt.mate ? `Matt (${nt.line})` : `${nt.san} (${nt.line}), danach ${tg.length === 1 ? "fällt" : "fallen"} ${list(tg.map(([t, sq, , o]) => pcN(t, o ?? sq)))}`;
      R("Drohung zugelassen", `${Opp} antwortet ${rSan} und droht ${was}. ${san} lässt das zu.`,
        { label: "Antwort", ev: { proof: true, threat: true } });
    }
  }
  // Phase B5b: Material in einer fast gleich starken Nebenvariante. Die Hauptvariante der Engine verliert nichts, aber eine
  // andere Antwort der Nachanalyse (MultiPV, hoechstens 0,6 Bauern schwaecher) holt Material, und es bleibt bis zum Ende
  // der langen Variante weg. Das ist ein Beleg dafuer, dass der Zug Material stehen laesst; ohne ihn bliebe nur ein
  // unbelegter Stellungstext. Darum Gruppe 4.8: nach allem Material und den belegten Strategie-Befunden (4.5), vor den
  // unbelegten Stellungsbefunden (5). Immer "Unsicher" (die Hauptvariante nimmt das Material nicht) und nie Nebenursache.
  grp = 4.8;
  // (15.12. gemessen: Bei Fehlern (mistake) war diese Aussage laut automatischem Pruefer oefter widerlegt (9) als bestaetigt (4).
  // Nur bei Patzern/verpassten Chancen zu erlauben machte aber Gold und Kontrolle je einen Fall schlechter, darum unveraendert.)
  if (deep && deep.q && deep.q.alt && deep.q.mate === null && q.mate === null) {
    const mainN = net(b, [m.uci(), ...(q.pv || [])]), mainF = net(b, [m.uci(), ...rawQ], 99);
    for (const l of deep.q.alt) {
      if (l.mate !== null || !l.pv || !l.pv.length || Math.abs(l.cp - deep.q.cp) > 60) continue;
      const lS = settle(after, l.pv);
      const altN = net(b, [m.uci(), ...lS]);
      if (altN > mainN - 1 || net(b, [m.uci(), ...l.pv], 99) > mainF - 1) continue;
      // Gewinnt die beste Variante mindestens so viel, erklaert der verpasste Gewinn den Unterschied, nicht ein eigener Verlust
      if (mainN - altN <= Math.max(dBest, 0) && dBest > 0) continue;
      // Bilanz muss aufgehen (kein ausstehender Rueckschlag am Ende der Variante), sonst waeren die genannten Steine unsicher
      const L0 = ledger(b, [m.uci(), ...lS]);
      if (L0.sum !== altN) continue;
      const La = netOf(L0);
      if (!La.lost.length) continue;
      const pawns = La.lost.every(([t]) => t === PAWN);
      const won = La.won.length ? ` und ${V.get} nur ${list(La.won.map(([t, sq]) => pcS(t, sq)))}` : "";
      const last = Math.max(...La.lost.map(x => x[2]), ...La.won.map(x => x[2]));
      ev({ pieces: La.lost.map(([t, sq]) => [t, sq]), proof: true, generic: true, alt: true, mat: 1, ply: Math.min(...La.lost.map(x => x[2])) });
      R(pawns ? "Bauer verloren" : "Taktik des Gegners übersehen",
        `Nach ${san} lässt du Material stehen: Mit ${san_de(after, Move.from_uci(l.pv[0]))}, fast so stark wie die Engine-Antwort${rSan ? ` ${rSan}` : ""}, ${V.lose} ${list(La.lost.map(([t, sq]) => pcS(t, sq)))}${won}. Unsicher: Die Hauptvariante der Engine holt das Material nicht sofort, der genaue Grund ist nicht sicher erkannt`,
        { refute: line_de(after, l.pv, Math.max(last, 4)), label: "Variante", sure: false });
      break;
    }
  }
  // 4. Stellungsfehler
  grp = 5;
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
  // Phase J6: Schach mit Tempo kostet die Rochade. Die Engine-Antwort ist ein Schach, dein Koenig muss ziehen (keine Rochade,
  // kein Schlag) und verliert das Rochaderecht. In der besten Variante behaeltst du es (oder rochierst) in den ersten 4 Halbzuegen.
  if (replyOk && !after.is_capture(reply) && ph !== "end" && cr(after) && q.pv && q.pv.length >= 2 && bestOk) {
    const a2 = after.copy(false); a2.push(reply);
    const k = Move.from_uci(q.pv[1]);
    if (a2.is_check() && a2.is_legal(k) && a2.piece_type_at(k.from_square) === KING && !a2.is_castling(k) && !a2.is_capture(k)) {
      const a3 = a2.copy(false); a3.push(k);
      let keep = true; const bb = b.copy(false);
      for (const u of (p.pv || []).slice(0, 4)) { const x = Move.from_uci(u); if (!bb.is_legal(x)) break; if (bb.turn === me && bb.is_castling(x)) break; bb.push(x); if (!cr(bb)) { keep = false; break; } }
      if (!cr(a3) && keep) {
        const ab = b.copy(false); ab.push(best);
        const noCheck = bestSan && !ab.is_check() && !(ab.is_legal(reply) && ab.gives_check(reply));
        const g0 = grp; grp = 4.9;
        RP("Rochaderecht verloren", `${Opp} antwortet ${rSan}, und ${own ? "dein" : "der"} König muss nach ${sqName(k.to_square)} ausweichen. Damit ist das Rochaderecht weg, der König bleibt in der Mitte stehen.${noCheck ? ` Nach ${bestSan} gibt es dieses Schach nicht.` : ""}`);
        grp = g0;
      }
    }
  }
  if (pt === QUEEN && ph === "open" && undeveloped(b, me) >= 2) {
    const hit = replyOk && after.attackers(!me, m.to_square).length === 0 && attackersOn(gAfter(g1, reply), !me, m.to_square).length > 0;
    RP("Dame zu früh", `Die Dame zieht nach ${sqName(m.to_square)}, während noch ${undeveloped(b, me)} Leichtfiguren zu Hause stehen.${hit ? ` ${Opp} entwickelt sich mit Tempo: ${rSan} greift die Dame an.` : " Sie kann leicht mit Tempo angegriffen werden."}`);
  }
  // Abtausch statt Entwicklung: Laeufer schlaegt Springer, wird zurueckgeschlagen, und der Gegner behaelt das Laeuferpaar.
  // Beleg: Rueckschlag ist die Engine-Antwort, Material bleibt gleich, die beste Variante tauscht nicht ebenso.
  const tr = trade(b, m, reply, replyOk, q.pv);
  // Phase GM: Hat der belegte Strategie-Befund (Gruppe 4.5) das Laeuferpaar schon erklaert, nicht noch einmal
  if (tr && tr.pair && bestOk && !F.some(f => f.tag === "Läuferpaar abgegeben") && !(b.piece_type_at(best.from_square) === BISHOP && b.piece_type_at(best.to_square) === KNIGHT)) {
    const qx = tr.queens ? ` Danach werden in der Engine-Variante auch die Damen getauscht (${tr.queens}). Je weniger Figuren auf dem Brett stehen, desto stärker wird das Läuferpaar.` : "";
    ev({ pieces: [[BISHOP, m.from_square]] });
    RP("Läuferpaar abgegeben", `${san} gibt das Läuferpaar ab: Läufer gegen Springer, ${rSan} schlägt zurück, und ${opp} behält beide Läufer. ${own ? "Du hast" : `${who} hat`} nur noch einen.${qx}`);
  }
  if (ph === "open" && bestOk && (isDeveloping(b, best) || b.is_castling(best)) && !isDeveloping(b, m) && !b.is_capture(m)) {
    const again = pt !== PAWN && b.move_stack.length >= 2 && b.move_stack.some((x, i) => i % 2 === b.move_stack.length % 2 && x.to_square === m.from_square);
    RP(b.is_castling(best) ? "Rochade verpasst" : "Entwicklung vernachlässigt",
      again ? `${Cap(pcN(pt, m.from_square))} zieht ein zweites Mal, während ${undeveloped(b, me)} Leichtfiguren noch nicht entwickelt sind.`
        : b.is_castling(best) ? "Der König steht noch in der Mitte, die Rochade war jetzt möglich." : `${san} entwickelt keine neue Figur, ${undeveloped(b, me)} Leichtfiguren stehen noch auf der Grundreihe.`);
  }
  // Phase J (Stellungsfehler, Philipp 15.12.: „nur konkrete Ereignisse“): Bleibt das Material in beiden Varianten gleich, nennt
  // die Erklärung, was in der Variante konkret passiert (js/ereignis.js), statt eines allgemeinen Stellungstextes. Nur Ereignisse,
  // die in der anderen Variante nicht vorkommen. Gemessen mit Stockfish 11 (tests/ergebnis-pruefer.md): Angriff mit Tempo und
  // Schach gegen den König sind meist gestützt, Turm auf offener Linie nicht (deshalb nicht verwendet).
  if (bestOk && rawP.length >= 2 && rawQ.length >= 1 && !F.some(f => ["lost", "won", "matez", "matev", "remis"].includes(f.kind))) {
    const LP = [m.uci(), ...rawQ], sP = [m.uci(), ...settle(after, rawQ, BILANZ_PLIES - 1)], sB = settle(b, rawP);
    // Auch in den vollen Varianten (bis 20 Halbzüge) kein Materialunterschied: sonst liegt der Grund im Material, nicht in der Stellung
    if (net(b, sP) === net(b, sB) && net(b, rawP, 20) <= net(b, LP, 20)) {
      const keys = L => new Set(L.map(x => x.key));
      // Früh in der Variante (Gegner: seine ersten beiden Züge, du: der beste Zug und dein nächster), sonst ist der Bezug zum Zug zu lose.
      // Schach zählt nur, wenn der König dabei das Rochaderecht verliert (ein einzelnes Schach ist meist kein Grund).
      const oppP = events(b, LP, !me, 4), oppB = keys(events(b, rawP, !me, 7)), myB = events(b, rawP, me, 3), myP = keys(events(b, LP, me, 6));
      const okE = x => ["tempo", "angriff"].includes(x.kind) || (x.kind === "koenig" && x.lost);
      const nOpp = oppP.filter(x => !oppB.has(x.key) && okE(x)), nMy = myB.filter(x => !myP.has(x.key) && okE(x) && x.kind !== "angriff");
      const pickK = (L, k) => L.find(x => x.kind === k);
      const g0r = grp; grp = 4.97;
      const oT = pickK(nOpp, "tempo"), bK = pickK(nMy, "koenig"), bT = pickK(nMy, "tempo"), oK = pickK(nOpp, "koenig"), oA = pickK(nOpp, "angriff");
      const upto = (L, e) => line_de(b, L, Math.max(e.ply + 2, 3));
      if (oT) RP("Tempo hergegeben", `Nach ${san} gewinnt ${opp} Zeit: ${eventText(oT, own)}. Nach ${bestSan} gibt es diesen Angriff nicht.`, { refute: upto(LP, oT), label: "Variante" });
      else if (bK) RP("Initiative verpasst", `${bestSan} hätte den gegnerischen König unter Druck gesetzt: ${eventText(bK, false)}. ${san} lässt das aus.`, { refute: upto(rawP, bK), label: "Variante", better: "" });
      else if (bT) RP("Angriff verpasst", bT.others.length ? `${bestSan} war möglich wegen einer Gabel: ${eventText(bT, false)}. ${san} lässt das aus.`
        : `Mit ${bestSan} hättest du Zeit gewonnen: ${eventText(bT, false)}. ${san} lässt das aus.`, { refute: line_de(b, rawP, Math.max(bT.ply + (bT.others.length ? 3 : 2), 3)), label: "Variante", better: "" });
      else if (oK) RP("Königsangriff zugelassen", `Nach ${san} kommt ${opp} an ${own ? "deinen" : "den"} König heran: ${eventText(oK, own)}.`, { refute: upto(LP, oK), label: "Variante" });
      else if (oA) RP("Königsangriff zugelassen", `Nach ${san} sammelt ${opp} Figuren vor ${own ? "deinem" : "dem"} König: ${eventText(oA, own)}.`, { refute: upto(LP, oA), label: "Variante" });
      grp = g0r;
    }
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
  // Phase J6: Dieselbe Figur hätte ein deutlich besseres Feld gehabt (A#14: La2 statt Le4). Belegt über die Zahl der kontrollierten
  // Felder auf beiden Zielfeldern; nur ruhige Züge (kein Schlag, kein Schach), mindestens 4 Felder Unterschied.
  if (bestOk && best.from_square === m.from_square && [KNIGHT, BISHOP, ROOK, QUEEN].includes(pt) && !b.is_capture(m) && !b.is_capture(best) && !after.is_check()) {
    const gb = gAfter(g0, best), nB = attacksOn(gb, best.to_square).length, nP = attacksOn(g1, m.to_square).length;
    const ab = play(b, best);
    if (!ab.is_check() && nB >= nP + 4 && nP <= 5) {
      const g0r = grp; grp = 4.95;
      RP("Figur ins Abseits", `${Cap(nomL(pt))} geht nach ${sqName(m.to_square)} und kontrolliert dort nur ${nP} Felder. Mit ${bestSan} ${pt === QUEEN ? "stünde sie" : "stünde er"} auf ${sqName(best.to_square)} und kontrollierte ${nB}.`, { better: "" });
      grp = g0r;
    }
  }
  if (pt === KNIGHT && [0, 7].includes(file(m.to_square)) && ![0, 7].includes(file(m.from_square)))
    RP("Figur ins Abseits", `Der Springer auf ${sqName(m.to_square)} steht am Rand und kontrolliert nur ${attacksOn(g1, m.to_square).length} Felder.`);
  if (pt !== PAWN && pt !== KING && pt !== QUEEN && rank(m.to_square) === (me ? 0 : 7) && rank(m.from_square) !== rank(m.to_square) && !b.is_capture(m))
    RP("Figur zurückgezogen", `${Cap(nomL(pt))} geht zurück auf ${sqName(m.to_square)} und wird passiv.`);
  if (bm) {
    const T = { pawntrade: "Bauerntausch verpasst", attack: "Angriff verpasst", check: "Initiative verpasst", passer: "Freibauer vergessen", castle: "Rochade verpasst",
      develop: "Entwicklung vernachlässigt", file: "Offene Linie übersehen", king: "König nicht aktiviert", center: "Zentrum vernachlässigt", improve: "Figur nicht verbessert", capture: "Schlagzug übersehen" };
    // Ein Schlag- oder Tauschzug wird nicht als "Entwicklung vernachlaessigt"/"Rochade verpasst" erklaert (wie die Regel oben)
    const devTag = bm.tag === "develop" || bm.tag === "castle";
    if (T[bm.tag] && !(devTag && b.is_capture(m))) RP(T[bm.tag], `${bestSan} ${bm.text}. ${san} lässt das aus.`, { better: "", ev: { viaBest: true } });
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
  // H10: Stellungsbefunde (ab Gruppe 4.5) nennen den Plan der besten Variante, wenn er belegt ist
  if (planTxt) for (const f of F) if (f.grp >= 4.5 && f.better && f.better.startsWith(bestSan)) f.better = planTxt;
  return F;
}

// Text aus den Teilen: Warum + Widerlegung/Variante + Besser war
// Phase J (Zusatzsuche): Braucht diese Erklärung die Zusatzsuche? Nur wenn die Regeln nach 1–3 Zügen keinen konkreten Grund
// finden: Stellungstext (kind pos) oder Rückfalltext.
export function needsZusatz(r) {
  return !!r && (r.tag === FALLBACK_TAG || r.kind === "pos" || r.kind === "none");
}
export function explainText(r, withBetter = true) {
  const dot = x => /[.!?]$/.test(x) ? x : x + ".";
  // Nebenursachen (Phase 3, hoechstens zwei) stehen hinter der Hauptursache
  const side = r.side && r.side.length ? ` Außerdem: ${r.side.map(x => dot(x.text)).join(" ")}` : "";
  return `${dot(r.why)}${side}${r.refute ? ` ${r.label}: ${dot(r.refute)}` : ""}${withBetter && r.better ? ` Besser war ${dot(r.better)}` : ""}`;
}
// Kompatibel zu allen Aufrufern: [Tag, Text, Lerntipp]
export function explain(b, m, p, q, cls, own = true, deep = null, mem = null) {
  const r = explainFull(b, m, p, q, cls, own, deep, mem);
  return [r.tag, explainText(r), r.tip];
}
// Nur fuer Testwerkzeuge (automatischer Pruefer, tests/werkzeuge/pruefer.mjs): Bilanz-Funktionen von aussen nutzbar
export const _pruef = { ledger: (b, u, n) => netOf(ledger(b, u, n)), raw: (b, u, n) => ledger(b, u, n), net: (b, u, n) => net(b, u, n, false) };
