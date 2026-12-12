// Regelbasierte Erklaerungen fuer Fehler (ohne Sprachmodell).
// Liefert [Tag, Text]. Zuerst: Was passiert nach dem Partiezug (Engine-Linie q.pv)?
// Dann: Was haette der beste Zug (p.pv) gebracht? Zuletzt Stellungsmerkmale
// (Entwicklung, Dame zu frueh, Koenigssicherheit, Bauernstruktur, Abtausch, Tempo, Freibauer).
import { Move, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, DIRS, sqName, file, rank, square, attacksOn, attackersOn } from "./pc.js";
import { VAL, see, material, san_de, line_de } from "./analysis.js";

export const EXPLAIN_VERSION = 2;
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
export function gAfter(g, m) {
  const n = g.slice(), p = n[m.from_square], from = m.from_square, to = m.to_square;
  if (!p) return n;
  if (p.type === PAWN && file(from) !== file(to) && !n[to]) n[to + (p.color ? -8 : 8)] = null;
  if (p.type === KING && Math.abs(file(to) - file(from)) === 2) {
    const r = to > from ? from + 3 : from - 4, rt = to > from ? from + 1 : from - 1;
    n[rt] = n[r]; n[r] = null;
  }
  n[to] = m.promotion ? { type: m.promotion, color: p.color } : p; n[from] = null;
  return n;
}
const kingSq = (g, c) => { for (let s = 0; s < 64; s++) if (g[s] && g[s].type === KING && g[s].color === c) return s; return null; };
const inCheckG = (g, c) => { const k = kingSq(g, c); return k !== null && attackersOn(g, !c, k).length > 0; };
const defendedG = (g, sq) => !!g[sq] && attackersOn(g, g[sq].color, sq).length > 0;
// Netto-Gewinn eines Schlagzugs auf dem Raster
function gainG(g, m) {
  const t = g[m.to_square], p = g[m.from_square];
  if (!p) return 0;
  const cap = t ? VAL[t.type] : (p.type === PAWN && file(m.from_square) !== file(m.to_square) ? 1 : 0);
  if (!cap && !t) return 0;
  return cap - see(gAfter(g, m), m.to_square, !p.color);
}
// Schlagzuege einer Seite (legal: eigener Koenig danach nicht im Schach)
function capturesG(g, side, to = null) {
  const out = [];
  for (let s = 0; s < 64; s++) {
    const p = g[s];
    if (!p || p.color !== side) continue;
    for (const t of attacksOn(g, s)) {
      if (to !== null && t !== to) continue;
      const q = g[t];
      if (!q || q.color === side || q.type === KING) continue;
      const m = new Move(s, t, p.type === PAWN && (rank(t) === 0 || rank(t) === 7) ? QUEEN : null);
      if (!inCheckG(gAfter(g, m), side)) out.push(m);
    }
  }
  return out;
}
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
// Materialbilanz der Seite am Zug am Ende der Variante (gerade Halbzuege; ungerades Ende mit SEE)
function net(b, ucis, plies = 8) {
  const me = b.turn, c = b.copy(false), base = material(b, me);
  let n = 0;
  for (let i = 0; i < Math.min(plies, ucis.length); i++) {
    if (!tryPush(c, Move.from_uci(ucis[i]))) break;
    n = i + 1;
  }
  let v = material(c, me) - base;
  if (n % 2 === 1) v -= see(c.grid(), Move.from_uci(ucis[n - 1]).to_square, c.turn);
  return v;
}
// Bester Zwischenstand fuer die Seite am Zug entlang der Variante
function lineGain(b, pv, plies = 8) {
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
// Gabel: Zug greift zwei oder mehr Ziele an -> Figurtypen
function forkG(g, m) {
  const side = g[m.from_square].color, n = gAfter(g, m);
  if (see(n, m.to_square, !side) >= 2) return [];
  const out = [];
  for (const s of attacksOn(n, m.to_square)) {
    const pc = n[s];
    if (!pc || pc.color === side) continue;
    if (pc.type === KING) { out.push(KING); continue; }
    const at = attackersOn(n, side, s);
    const low = Math.min(...at.map(x => n[x].type === KING ? 99 : VAL[n[x].type]));
    if (VAL[pc.type] >= 3 && (attackersOn(n, pc.color, s).length === 0 || VAL[pc.type] > low)) out.push(pc.type);
  }
  return out.length >= 2 ? out : [];
}
// Fesselung oder Spiess durch die Langschrittfigur auf sq (Raster n nach dem Zug)
function lineTactic(n, sq) {
  const pc = n[sq];
  if (!pc || !DIRS[pc.type]) return null;
  const me = pc.color;
  if (capturesG(n, !me, sq).some(x => gainG(n, x) > 0)) return null;
  for (const [df, dr] of DIRS[pc.type]) {
    let f = file(sq), r = rank(sq);
    const hit = [];
    while (hit.length < 2) {
      f += df; r += dr;
      if (f < 0 || f > 7 || r < 0 || r > 7) break;
      const p = n[square(f, r)];
      if (p) { if (p.color === me) break; hit.push([p.type, square(f, r)]); }
    }
    if (hit.length < 2) continue;
    const [[x, xs], [y, ys]] = hit;
    if (val(y) > val(x) && val(y) > VAL[pc.type] && (x !== PAWN || y === KING || y === QUEEN))
      return { kind: "pin", front: [x, xs], back: [y, ys] };
    if ((x === KING || val(x) > VAL[pc.type]) && y !== PAWN && (val(y) > VAL[pc.type] || attackersOn(n, !me, ys).length === 0))
      return { kind: "skewer", front: [x, xs], back: [y, ys] };
  }
  return null;
}
// Abzug: Zug gibt die Linie einer anderen eigenen Figur frei, die nun etwas Wertvolles angreift
function discovered(g, m) {
  const me = g[m.from_square].color, n = gAfter(g, m), out = [];
  for (let s = 0; s < 64; s++) {
    const p = n[s];
    if (!p || p.color !== me || s === m.to_square || !DIRS[p.type]) continue;
    const before = new Set(attacksOn(g, s));
    for (const t of attacksOn(n, s)) {
      const q = n[t];
      if (!q || q.color === me || before.has(t)) continue;
      if (q.type === KING || (val(q.type) > VAL[p.type] || !defendedG(n, t)) && VAL[q.type] >= 3) out.push({ by: p.type, from: s, type: q.type, sq: t });
    }
  }
  return out;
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
function phase(b) {
  let heavy = 0;
  for (const [, p] of b.piece_map()) if (p.type !== PAWN && p.type !== KING) heavy += VAL[p.type];
  return heavy <= 26 ? "end" : b.fullmove_number <= 12 ? "open" : "mid";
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
    if (lg >= 2 && gainG(g, m) >= 2) return { tag: "win", text: `gewinnt ${t === PAWN ? "einen Bauern" : at(t, m.to_square)}`, gain: lg };
    if (lg === 1 && t === PAWN) return { tag: "pawn", text: "gewinnt einen Bauern", gain: 1 };
  }
  const fk = forkG(g, m);
  if (fk.length >= 2 && (lg >= 2 || !pv.length)) return { tag: "fork", text: `greift ${list(fk.map(t => NAME[t]))} gleichzeitig an (Gabel)`, gain: lg };
  const lt = lineTactic(ag, m.to_square);
  if (lt && (lg >= 2 || !pv.length)) {
    const [x, xs] = lt.front, [y, ys] = lt.back;
    return lt.kind === "pin"
      ? { tag: "pin", text: `fesselt ${at(x, xs)} an ${ACC[y]}`, gain: lg }
      : { tag: "skewer", text: `greift ${at(x, xs)} an, dahinter steht ${y === QUEEN ? "die" : "der"} ${NAME[y]} auf ${sqName(ys)} (Spieß)`, gain: lg };
  }
  const dc = discovered(g, m);
  if (dc.length && (lg >= 2 || a.is_check()) && p.type !== KING) {
    const d = dc[0];
    return { tag: "disc", text: `gibt die Linie ${d.by === QUEEN ? "der Dame" : d.by === ROOK ? "des Turms" : "des Läufers"} frei, die nun ${at(d.type, d.sq)} angreift (Abzug)`, gain: lg };
  }
  if (lg >= 2) return { tag: "combo", text: `gewinnt Material: ${line_de(b, pv, 5)}`, gain: lg };
  if (m.promotion || (p.type === PAWN && isPassed(b, m.from_square) && (me ? rank(m.to_square) >= 4 : rank(m.to_square) <= 3)))
    return { tag: "passer", text: m.promotion ? "wandelt den Bauern um" : "schiebt den Freibauern nach vorne" };
  // rettet eine bedrohte Figur?
  const thr = threatsAgainstMover(b, 2);
  if (thr.length && !opts.noSave) {
    const after = new Set(winningCaptures(ag, !me, 2).map(x => x.sq));
    const saved = thr.find(x => !after.has(x.sq === m.from_square ? m.to_square : x.sq));
    if (saved) return { tag: "save", sq: saved.sq, type: saved.type, text: saved.sq === m.from_square ? `bringt ${ACC[saved.type]} nach ${sqName(m.to_square)} in Sicherheit` : `wehrt die Drohung gegen ${at(saved.type, saved.sq)} ab` };
  }
  if (b.is_castling(m)) return { tag: "castle", text: "bringt den König mit der Rochade in Sicherheit" };
  if (b.is_capture(m) && lg >= 0) {
    const t = b.piece_type_at(m.to_square) || PAWN;
    if (t !== PAWN) return { tag: "trade", text: `tauscht ${at(t, m.to_square)} ab` };
    if (p.type === PAWN) return { tag: "pawntrade", text: `löst die Bauernspannung auf ${sqName(m.to_square)} auf und öffnet Linien` };
  }
  const na = newAttacks(g, m);
  if (a.is_check() && na.length) return { tag: "check", text: `gibt Schach und greift ${at(na[0].type, na[0].sq)} an` };
  if (na.length && na[0].type !== PAWN) return { tag: "attack", text: `greift ${at(na[0].type, na[0].sq)} an und gewinnt Zeit` };
  if (a.is_check()) return { tag: "check", text: "gibt Schach und treibt den König" };
  if (lg === 1) return { tag: "pawn", text: `gewinnt einen Bauern: ${line_de(b, pv, 4)}` };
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

// ---------- Hauptfunktion ----------
// b: Stellung vor dem Zug, m: Partiezug, p/q: Bewertung vor/nach dem Zug (Sicht Weiss), own: Zug des Nutzers
export function explain(b, m, p, q, cls, own = true) {
  m = um(m);
  const me = b.turn, s = me ? 1 : -1;
  const opp = own ? "der Gegner" : (me ? "Schwarz" : "Weiß"), Opp = opp[0].toUpperCase() + opp.slice(1);
  const you = own ? "dir" : (me ? "Weiß" : "Schwarz");
  const best = p.pv && p.pv[0] && p.pv[0] !== m.uci() ? Move.from_uci(p.pv[0]) : null;
  const bestOk = best && b.is_legal(best);
  const bestSan = bestOk ? san_de(b, best) : "";
  const bm = bestOk ? motive(b, best, p.pv) : null;
  const better = bestOk ? ` Besser war ${bestSan}${bm ? `, ${bm.text}` : ""}.` : "";
  const after = play(b, m), pt = b.piece_type_at(m.from_square), g0 = b.grid(), g1 = after.grid();
  const reply = q.pv && q.pv.length ? Move.from_uci(q.pv[0]) : null;
  const replyOk = reply && after.is_legal(reply);
  const rSan = replyOk ? san_de(after, reply) : "";
  const R = (tag, text) => [tag, text + better];

  // 1. Matt
  if (p.mate !== null && p.mate * s > 0 && !(q.mate !== null && q.mate * s > 0))
    return ["Matt verpasst", `Hier gab es Matt in ${p.mate * s}: ${line_de(b, p.pv, 7)}.`];
  if (q.mate !== null && q.mate * s < 0 && !(p.mate !== null && p.mate * s < 0))
    return R("Matt zugelassen", `Das erlaubt Matt in ${-q.mate * s}: ${line_de(after, q.pv, 6)}.`);

  // 2. Was gewinnt der Gegner nach dem Zug?
  const thrBefore = threatsAgainstMover(b, 2);
  // Materialbilanz: beste Variante gegen Partiezug + Gegnerlinie (Sicht des Ziehenden)
  const dBest = bestOk ? net(b, p.pv) : 0;
  const dPlayed = net(b, [m.uci(), ...(q.pv || [])]);
  const diff = dBest - dPlayed;
  if (replyOk && diff >= 1) {
    const lg = Math.min(lineGain(after, q.pv), diff);
    const capT = after.is_capture(reply) ? (after.piece_type_at(reply.to_square) || PAWN) : null;
    // Drohung schon vorher da und nicht beachtet
    const old = thrBefore.find(x => x.sq !== m.from_square && after.piece_at(x.sq) && after.piece_at(x.sq).color === me && reply.to_square === x.sq);
    if (old && lg >= 2 && !b.is_capture(m))
      return R("Drohung übersehen", `${Opp} drohte schon vorher, ${at(old.type, old.sq)} zu schlagen. Der Zug ändert daran nichts: ${line_de(after, q.pv, 4)}.`);
    if (b.is_capture(m) && after.is_capture(reply) && reply.to_square === m.to_square && gainG(g0, m) < 0 && diff >= 2)
      return R("Schlechter Tausch", `Der Abtausch kostet Material: ${rSan} schlägt zurück, unterm Strich fehlen ${pawnStr(Math.min(-gainG(g0, m), diff))}.`);
    if (capT && gainG(g1, reply) >= 2 && diff >= 2) {
      const sq = reply.to_square, moved = sq === m.to_square;
      const loose = after.attackers(me, sq).length === 0;
      if (moved) return R(loose ? "Figur ungedeckt" : "Figur hängen gelassen",
        `${NOM[capT]} auf ${sqName(sq)} ${loose ? "steht ungedeckt" : "ist öfter angegriffen als gedeckt"} und geht mit ${rSan} verloren.`);
      // eigener Zug hat eine Deckung weggenommen?
      const defBefore = b.attackers(me, sq), defAfter = after.attackers(me, sq);
      if (defBefore.includes(m.from_square) && !defAfter.includes(m.to_square))
        return R("Deckung aufgegeben", `${NOM[pt]} hat ${at(capT, sq)} gedeckt. Nach dem Zug fehlt die Deckung: ${rSan}.`);
      return R("Figur eingestellt", `${NOM[capT]} auf ${sqName(sq)} geht verloren: ${line_de(after, q.pv, 3)}.`);
    }
    const fk = forkG(g1, reply);
    if (fk.length >= 2 && lg >= 2) return R("Gabel zugelassen", `${rSan} greift ${list(fk.map(t => NAME[t]))} gleichzeitig an und gewinnt ${matStr(lg)}.`);
    const g2 = gAfter(g1, reply), lt = lineTactic(g2, reply.to_square);
    if (lt && lg >= 2) {
      const [x, xs] = lt.front, [y, ys] = lt.back;
      return lt.kind === "pin"
        ? R("Fesselung zugelassen", `${rSan} fesselt ${at(x, xs)} an ${y === KING ? "den König" : y === QUEEN ? "die Dame" : at(y, ys)} und gewinnt Material.`)
        : R("Spieß zugelassen", `${rSan} greift ${at(x, xs)} an, dahinter steht ${y === QUEEN ? "die" : "der"} ${NAME[y]} auf ${sqName(ys)}.`);
    }
    const dc = discovered(g1, reply);
    if (dc.length && lg >= 2 && after.piece_type_at(reply.from_square) !== KING)
      return R("Abzug zugelassen", `${rSan} gibt eine Linie frei und greift damit ${at(dc[0].type, dc[0].sq)} an.`);
    if (lg >= 2) {
      const rm = motive(after, reply, q.pv, { noSave: true });
      return R("Taktik des Gegners übersehen", `${Opp} gewinnt ${matStr(lg)} mit ${line_de(after, q.pv, 5)}${rm && rm.tag !== "combo" && rm.tag !== "win" ? ` (${rSan} ${rm.text})` : ""}.`);
    }
    if (lg === 1) return R("Bauer verloren", `Das kostet einen Bauern: ${line_de(after, q.pv, 4)}.`);
  }

  // 3. Verpasste Chance (bester Zug hatte ein klares Motiv)
  if (bm) {
    const T = {
      mate: "Matt übersehen", win: "Freies Material übersehen", fork: "Gabel übersehen", pin: "Fesselung übersehen",
      skewer: "Spieß übersehen", disc: "Abzug übersehen", combo: "Taktik übersehen", pawn: "Bauerngewinn übersehen",
    };
    if (T[bm.tag] && (bm.tag === "mate" || diff >= 1)) return [T[bm.tag], `${bestSan} ${bm.text}.`];
    if (bm.tag === "save" && winningCaptures(g1, !me, 2).length) return R("Drohung übersehen", `${Opp} drohte, ${at(bm.type, bm.sq)} zu schlagen.`);
  }

  // 4. Stellungsfehler
  const ph = phase(b);
  // Koenig
  if (q.pv && q.pv.length) {
    const { list: l } = pvBoards(after, q.pv, 6);
    const checks = l.filter((x, i) => i % 2 === 0 && inCheckG(gAfter(x.g, x.m), !x.side)).length;
    if (checks >= 2) return R("Königsangriff zugelassen", `${Opp} kommt mit Schachs an den König: ${line_de(after, q.pv, 5)}.`);
  }
  const sh0 = shield(b, me), sh1 = shield(after, me);
  if (pt === PAWN && sh0 !== null && sh1 !== null && sh1 < sh0)
    return R("Königsstellung geschwächt", `Der Bauernzug ${san_de(b, m)} reißt eine Lücke vor dem eigenen König.`);
  const cr = x => (me ? /[KQ]/ : /[kq]/).test(x.fen().split(" ")[2]);
  if (pt === KING && !b.is_castling(m) && ph !== "end" && cr(b) && !cr(after))
    return R("Rochade verschenkt", "Der König zieht und verliert das Rochaderecht, er bleibt in der Mitte.");
  // Dame zu frueh
  if (pt === QUEEN && ph === "open" && undeveloped(b, me) >= 2) {
    const hit = replyOk && after.attackers(!me, m.to_square).length === 0 && attackersOn(gAfter(g1, reply), !me, m.to_square).length > 0;
    return R("Dame zu früh", `Die Dame zieht, während noch ${undeveloped(b, me)} Leichtfiguren zu Hause stehen.${hit ? ` ${Opp} entwickelt sich mit Tempo: ${rSan} greift die Dame an.` : " Sie kann leicht mit Tempo angegriffen werden."}`);
  }
  // Entwicklung
  if (ph === "open" && bestOk && (isDeveloping(b, best) || b.is_castling(best)) && !isDeveloping(b, m) && !b.is_capture(m)) {
    const again = pt !== PAWN && b.move_stack.length >= 2 && b.move_stack.some((x, i) => i % 2 === b.move_stack.length % 2 && x.to_square === m.from_square);
    return R(b.is_castling(best) ? "Rochade verpasst" : "Entwicklung vernachlässigt",
      again ? `${NOM[pt]} zieht ein zweites Mal, während andere Figuren noch nicht entwickelt sind.` : b.is_castling(best) ? "Der König steht noch in der Mitte." : "In der Eröffnung zählt jeder Zug für die Entwicklung.");
  }
  // Gegner gewinnt Tempo
  if (replyOk && !after.is_capture(reply)) {
    const na = newAttacks(g1, reply);
    const wasAttacked = na.length && b.attackers(!me, na[0].sq === m.to_square ? m.from_square : na[0].sq).length > 0;
    if (na.length && val(na[0].type) >= 3 && !wasAttacked)
      return R("Tempo hergegeben", `${Opp} antwortet ${rSan} und greift ${at(na[0].type, na[0].sq)} an.`);
  }
  // Freibauer des Gegners
  if (replyOk && after.piece_type_at(reply.from_square) === PAWN && isPassed(after, reply.from_square))
    return R("Freibauer unterschätzt", `${Opp} schiebt den Freibauern mit ${rSan}.`);
  // Bauernstruktur
  if (pt === PAWN || b.is_capture(m)) {
    const p0 = pawnInfo(b, me), p1 = pawnInfo(after, me);
    if (p1.isolated > p0.isolated) return R("Bauernschwäche", "Der Zug erzeugt einen isolierten Bauern, der leicht angegriffen werden kann.");
    if (p1.doubled > p0.doubled) return R("Bauernschwäche", "Der Zug erzeugt einen Doppelbauern.");
  }
  // Abtausch verpasst
  if (bm && bm.tag === "trade") {
    const ahead = material(b, me) >= 2;
    return ["Abtausch verpasst", `${bestSan} ${bm.text}.${ahead ? " Mit Materialvorteil vereinfacht jeder Abtausch den Sieg." : " Damit verschwindet eine aktive Figur des Gegners."}`];
  }
  // Figur an den Rand / passiv
  if (pt === KNIGHT && [0, 7].includes(file(m.to_square)) && ![0, 7].includes(file(m.from_square)))
    return R("Figur ins Abseits", "Ein Springer am Rand kontrolliert nur wenige Felder.");
  if (pt !== PAWN && pt !== KING && pt !== QUEEN && rank(m.to_square) === (me ? 0 : 7) && rank(m.from_square) !== rank(m.to_square) && !b.is_capture(m))
    return R("Figur zurückgezogen", `${NOM[pt]} geht zurück auf die Grundreihe und wird passiv.`);
  // Bester Zug hatte ein Stellungsmotiv
  if (bm) {
    const T = { pawntrade: "Bauerntausch verpasst", attack: "Angriff verpasst", check: "Initiative verpasst", passer: "Freibauer vergessen", castle: "Rochade verpasst",
      develop: "Entwicklung vernachlässigt", file: "Offene Linie übersehen", king: "König nicht aktiviert", center: "Zentrum vernachlässigt", improve: "Figur nicht verbessert" };
    if (T[bm.tag]) return [T[bm.tag], `${bestSan} ${bm.text}. Der Partiezug ${san_de(b, m)} lässt das aus.`];
  }
  // Gegner bekommt aktive Fortsetzung
  if (replyOk && !after.is_capture(reply)) {
    const rm = motive(after, reply, q.pv, { noSave: true });
    if (rm && ["attack", "check", "passer", "file", "center", "improve", "king", "trade"].includes(rm.tag))
      return R("Gegner wird aktiv", `${Opp} antwortet ${rSan}, ${rm.text}.`);
  }
  const ev0 = p.cp * s, ev1 = q.cp * s;
  return ["Stellung verschlechtert", `Kein direkter Materialverlust, aber die Bewertung fällt von ${evalStr(ev0)} auf ${evalStr(ev1)} (${own ? "aus deiner Sicht" : `aus Sicht von ${you}`}).${better}${bestOk ? ` Idee: ${line_de(b, p.pv, 5)}.` : ""}`];
}
