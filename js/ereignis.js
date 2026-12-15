// Phase J (Stellungsfehler, Philipp 15.12.: „nur konkrete Ereignisse“): Was passiert in einer Engine-Variante konkret?
// Statt allgemeiner Stellungstexte („Gegner wird aktiv“) nennt die Erklärung Ereignisse, die in der Variante wirklich
// vorkommen: Schach treibt den König, Angriff mit Tempo, mehrere Figuren gegen den König, Freibauer, Turm auf offener Linie.
// events(b, ucis, side, n) -> [{ ply, kind, key, san, text, ... }] für die Züge von side in den ersten n Halbzügen.
import { Move, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, sqName, file, rank, square, attacksOn } from "./pc.js";
import { VAL, see, de } from "./analysis.js";
import { gAfter, defendedG } from "./motive.js";
import { NAME, ACC } from "./texte.js";

const kingOf = (g, c) => { for (let s = 0; s < 64; s++) if (g[s] && g[s].type === KING && g[s].color === c) return s; return -1; };
const val = t => t === KING ? 100 : VAL[t];
const art = t => t === QUEEN ? "die" : "den";
// Figuren von c (ohne Bauern/König), die ein Feld um den gegnerischen König angreifen
function kingAttackers(g, c) {
  const k = kingOf(g, !c);
  if (k < 0) return [];
  const zone = new Set([k, ...attacksOn(g, k)]), out = [];
  for (let s = 0; s < 64; s++) {
    const p = g[s];
    if (p && p.color === c && p.type !== PAWN && p.type !== KING && attacksOn(g, s).some(t => zone.has(t))) out.push(s);
  }
  return out;
}
function passed(g, s) {
  const p = g[s], f = file(s), r = rank(s);
  for (let x = Math.max(0, f - 1); x <= Math.min(7, f + 1); x++) for (let y = 0; y < 8; y++) {
    const q = g[square(x, y)];
    if (q && q.type === PAWN && q.color !== p.color && (p.color ? y > r : y < r)) return false;
  }
  return true;
}
const castleRights = (b, c) => (c ? /[KQ]/ : /[kq]/).test(b.fen().split(" ")[2]);

export function events(b0, ucis, side, n = 6) {
  const b = b0.copy(false), out = [];
  for (let i = 0; i < Math.min(n, ucis.length); i++) {
    const m = Move.from_uci(ucis[i]);
    if (!b.is_legal(m)) break;
    const mover = b.turn, g = b.grid(), p = g[m.from_square], cap = b.is_capture(m), san = de(b.san(m));
    const a = b.copy(false); a.push(m);
    const ga = a.grid(), next = i + 1 < ucis.length ? Move.from_uci(ucis[i + 1]) : null, nextOk = next && a.is_legal(next);
    if (mover === side) {
      // 1. Schach, der König muss ziehen (nicht schlagen, keine Rochade)
      if (!cap && a.is_check() && nextOk && a.piece_type_at(next.from_square) === KING && !a.is_capture(next)) {
        const lost = castleRights(a, !side) && !(() => { const c = a.copy(false); c.push(next); return castleRights(c, !side); })();
        out.push({ ply: i, kind: "koenig", key: "koenig", san, to: next.to_square, lost, term: "King safety" });
      } else if (!cap && !a.is_check()) {
        // 2. Angriff mit Tempo: neuer Angriff auf eine Figur, die nicht einfach geschlagen werden kann, und die angegriffene Figur zieht weg
        if (see(ga, m.to_square, !side) < 1 && nextOk) {
          const tg = [];
          for (const t of attacksOn(ga, m.to_square)) {
            const q = ga[t];
            if (!q || q.color === side || q.type === PAWN || q.type === KING) continue;
            if (attacksOn(g, m.from_square).includes(t)) continue;                 // vorher schon angegriffen
            if (val(q.type) > val(p.type) || !defendedG(ga, t)) tg.push([q.type, t]);
          }
          const hit = tg.find(([, t]) => next.from_square === t);
          if (hit && !a.is_capture(next))
            out.push({ ply: i, kind: "tempo", key: `tempo:${hit[0]}`, san, target: hit, others: tg.filter(x => x !== hit), to: next.to_square, term: "Mobility" });
        }
        // 3. Königsangriff: nach dem Zug greifen mindestens drei Figuren die Felder um den König an (vorher weniger)
        const k0 = kingAttackers(g, side).length, k1 = kingAttackers(ga, side);
        if (k1.length >= 3 && k1.length > k0 && k1.includes(m.to_square) && ga.some(x => x && x.type === QUEEN && x.color === side))
          out.push({ ply: i, kind: "angriff", key: "angriff", san, sqs: k1, k: kingOf(ga, !side), term: "King safety" });
        // 4. Freibauer: Bauernzug erzeugt einen Freibauern oder bringt ihn auf die 6./7. Reihe
        if (p.type === PAWN && passed(ga, m.to_square)) {
          const rr = side ? rank(m.to_square) : 7 - rank(m.to_square);
          if (!passed(g, m.from_square) || rr >= 5) out.push({ ply: i, kind: "frei", key: `frei:${file(m.to_square)}`, san, sq: m.to_square, rr, term: "Passed" });
        }
        // 5. Turm auf offener Linie (keine Bauern) oder auf der 2. Reihe des Gegners
        if (p.type === ROOK) {
          const f = file(m.to_square);
          let pawns = 0; for (let y = 0; y < 8; y++) { const q = ga[square(f, y)]; if (q && q.type === PAWN) pawns++; }
          const r2 = side ? rank(m.to_square) === 6 : rank(m.to_square) === 1;
          if (r2 && rank(m.from_square) !== rank(m.to_square)) out.push({ ply: i, kind: "linie", key: "r2", san, sq: m.to_square, r2: true, term: "Rooks" });
          else if (!pawns && file(m.from_square) !== f) out.push({ ply: i, kind: "linie", key: `of:${f}`, san, sq: m.to_square, term: "Rooks" });
        }
      }
    }
    b.push(m);
  }
  return out;
}
// Text eines Ereignisses. mine: Die betroffenen Steine gehören dem Spieler ("dein König"), sonst dem Gegner ("der gegnerische König").
export function eventText(e, mine = true) {
  const t = e.target ? e.target[0] : null, fem = t === QUEEN;
  const akk = mine ? (fem ? "deine" : "deinen") : (fem ? "die gegnerische" : "den gegnerischen");
  const kNom = mine ? "dein König" : "der gegnerische König", kAkk = mine ? "deinen König" : "den gegnerischen König";
  switch (e.kind) {
    case "koenig": return `${e.san} gibt Schach, ${kNom} geht nach ${sqName(e.to)}${e.lost ? " und verliert das Rochaderecht" : ""}`;
    case "tempo": {
      // Zwei Ziele: Gabel (A#29: Sxe5 Sxe5 d4 greift Läufer c5 und Springer e5 an)
      const o = e.others && e.others[0], oA = o ? (mine ? (o[0] === QUEEN ? "deine" : "deinen") : (o[0] === QUEEN ? "die gegnerische" : "den gegnerischen")) : "";
      return o ? `${e.san} greift ${akk} ${NAME[t]} auf ${sqName(e.target[1])} und ${oA} ${NAME[o[0]]} auf ${sqName(o[1])} gleichzeitig an (Gabel), ${fem ? "die Dame" : `der ${NAME[t]}`} weicht nach ${sqName(e.to)} aus`
        : `${e.san} greift ${akk} ${NAME[t]} auf ${sqName(e.target[1])} an, ${fem ? "sie" : "er"} weicht nach ${sqName(e.to)} aus`;
    }
    case "angriff": return `nach ${e.san} greifen ${["", "", "zwei", "drei", "vier", "fünf"][e.sqs.length] || e.sqs.length} Figuren die Felder um ${kAkk} auf ${sqName(e.k)} an`;
    case "frei": return e.rr >= 5 ? `${e.san} bringt den Freibauern bis auf ${sqName(e.sq)}` : `${e.san} schafft einen Freibauern auf der ${"abcdefgh"[file(e.sq)]}-Linie`;
    case "linie": return e.r2 ? `${e.san} bringt den Turm auf ${mine ? "deine" : "die gegnerische"} zweite Reihe` : `${e.san} stellt den Turm auf die offene ${"abcdefgh"[file(e.sq)]}-Linie`;
  }
  return "";
}
