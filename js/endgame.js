// Endspiel-Erkennung (Phase F): Opposition, Quadratregel, Turm und Freibauer, Abwicklung ins Bauernendspiel.
// Reine Brett-Logik ohne Engine. Die Belege (Umwandlung, Bewertung) prueft explain.js an der Engine-Variante.
// Getestet in tests/endgame-unit.mjs mit Lehrbuchstellungen.
import { PAWN, ROOK, KING, sqName, file, rank, square } from "./pc.js";

// Nur Koenige und Bauern (reines Bauernendspiel; mindestens ein Bauer)
export function pawnsOnly(b) {
  let pawns = 0;
  for (const [, p] of b.piece_map()) { if (p.type === PAWN) pawns++; else if (p.type !== KING) return false; }
  return pawns > 0;
}
// Turmendspiel: jede Seite hat genau Koenig, Tuerme und Bauern, beide mindestens einen Turm
export function rooksOnly(b) {
  const r = { true: 0, false: 0 };
  for (const [, p] of b.piece_map()) { if (p.type === ROOK) r[p.color]++; else if (p.type !== PAWN && p.type !== KING) return false; }
  return r.true > 0 && r.false > 0;
}

// Opposition: Koenige auf derselben Linie, Reihe oder Diagonale mit ungerader Felderzahl dazwischen.
// Die Opposition hat die Seite, die NICHT am Zug ist. -> { art: "direkt"|"fern"|"diagonal", holder } | null
export function opposition(b) {
  const w = b.king(true), k = b.king(false);
  if (w === null || k === null) return null;
  const df = Math.abs(file(w) - file(k)), dr = Math.abs(rank(w) - rank(k));
  let art = null;
  if ((df === 0 && dr % 2 === 0 && dr >= 2) || (dr === 0 && df % 2 === 0 && df >= 2)) art = Math.max(df, dr) === 2 ? "direkt" : "fern";
  else if (df === dr && df % 2 === 0 && df >= 2) art = "diagonal";
  if (!art) return null;
  // Felder zwischen den Koenigen muessen frei sein (ein Bauer dazwischen ist keine Opposition im Lehrbuchsinn)
  const sf = Math.sign(file(k) - file(w)), sr = Math.sign(rank(k) - rank(w)), g = b.grid();
  for (let f = file(w) + sf, r = rank(w) + sr; square(f, r) !== k; f += sf, r += sr) if (g[square(f, r)]) return null;
  return { art, holder: !b.turn };
}

// Freibauern einer Farbe: kein gegnerischer Bauer davor auf derselben oder einer Nachbarlinie
export function passers(b, color) {
  const theirs = b.pieces(PAWN, !color);
  return b.pieces(PAWN, color).filter(s => !theirs.some(t => Math.abs(file(t) - file(s)) <= 1 && (color ? rank(t) > rank(s) : rank(t) < rank(s))));
}

// Quadratregel. Zuege bis zur Umwandlung (Doppelschritt von der Grundstellung zaehlt als ein Zug).
export function pawnSteps(sq, color) {
  const d = color ? 7 - rank(sq) : rank(sq);
  return rank(sq) === (color ? 1 : 6) ? d - 1 : d;
}
// Steht der Koenig auf kSq im Quadrat des Bauern auf pSq? Seitenlaenge = Zuege bis zur Umwandlung.
// Ist der Gegner des Bauern am Zug (defToMove), reicht es, wenn der Koenig ins Quadrat hineinziehen kann (ein Feld mehr).
export function inSquare(pSq, color, kSq, defToMove) {
  const d = pawnSteps(pSq, color), pr = color ? 7 : 0;
  const kd = Math.max(Math.abs(file(kSq) - file(pSq)), Math.abs(rank(kSq) - pr));
  return kd <= (defToMove ? d + 1 : d);
}
// Eckfelder des Quadrats Richtung Koenig, z. B. "b5-b1-f1-f5" (bei Doppelschritt ab dem Feld davor); null wenn es ueber den Rand geht
export function squareText(pSq, color, kSq) {
  const d = pawnSteps(pSq, color), pr = color ? 7 : 0, r0 = color ? pr - d : pr + d;
  const dir = file(kSq) < file(pSq) ? -1 : 1, f2 = file(pSq) + dir * d;
  if (f2 < 0 || f2 > 7) return null;
  return [square(file(pSq), r0), square(file(pSq), pr), square(f2, pr), square(f2, r0)].map(sqName).join("-");
}
// Kann die Seite am Zug mit einem legalen Koenigszug die Opposition nehmen? -> Zug | null
// (direkte Opposition vor Fernopposition vor diagonaler)
export function takeOpposition(b) {
  const k = b.king(b.turn), RANK = { direkt: 0, fern: 1, diagonal: 2 };
  let best = null, bestR = 9;
  for (const mv of b.legal_moves()) {
    if (mv.from_square !== k) continue;
    const c = b.copy(false); c.push(mv);
    const o = opposition(c);
    if (o && o.holder === b.turn && RANK[o.art] < bestR) { best = mv; bestR = RANK[o.art]; }
  }
  return best;
}

// Steht der Turm auf rSq auf der Linie eines Freibauern, ohne Steine dazwischen?
// -> { pawn, own, behind } (behind: hinter dem Bauern, von der Umwandlungsrichtung aus gesehen) | null
export function rookAndPasser(b, rSq) {
  const rk = b.piece_at(rSq);
  if (!rk || rk.type !== ROOK) return null;
  const g = b.grid();
  for (const color of [rk.color, !rk.color])
    for (const ps of passers(b, color)) {
      if (file(ps) !== file(rSq)) continue;
      const lo = Math.min(rank(ps), rank(rSq)), hi = Math.max(rank(ps), rank(rSq));
      let free = true;
      for (let r = lo + 1; r < hi; r++) if (g[square(file(ps), r)]) { free = false; break; }
      if (!free) continue;
      const behind = color ? rank(rSq) < rank(ps) : rank(rSq) > rank(ps);
      return { pawn: ps, own: color === rk.color, behind };
    }
  return null;
}
