// Phase B6: Begründung für gute und beste Züge (!!, !, bester Zug).
// Jede Aussage stammt aus den Engine-Daten der Analyse: Motiv des Zugs (motive), Materialbilanz der Variante,
// Bewertung des besten gegen den zweitbesten Zug (p.second, MultiPV 2). Ohne Beleg kein Satz.
import { Move } from "./pc.js";
import { material, see, is_sac } from "./motive.js";
import { san_de, line_de } from "./analysis.js";
import { motive } from "./explain.js";
import { NOM, evalStr, pawnStr } from "./texte.js";

export const GOOD_VERSION = 1;
const GOOD = new Set(["best", "great", "brilliant"]);
// Motive, die einen konkreten Grund nennen (beim "besten Zug" ohne ! nur diese, sonst wäre es eine Beschreibung)
const CONCRETE = new Set(["mate", "win", "pawn", "fork", "pin", "skewer", "disc", "combo", "passer", "save"]);
// Bewertung aus Sicht der Seite am Zug in Centipawns, Matt als +-10000
const pov = (cp, mate, s) => mate !== null && mate !== undefined ? (mate * s > 0 ? 10000 : -10000) : cp * s;
// kleine Werte als 0,0 (sonst "−0,0")
const ev = x => evalStr(Math.abs(x) < 5 ? 0 : x);

// Materialbilanz der ziehenden Seite entlang [m, ...pv]; endet die Variante mitten im Abtausch, wird der
// ausstehende Rückschlag mit SEE geschätzt (wie net() in explain.js)
function balance(b, ucis) {
  const me = b.turn, c = b.copy(false), base = material(b, me);
  let n = 0, lastCap = false, lastTo = null;
  for (const u of ucis) {
    const mv = Move.from_uci(u);
    if (!c.is_legal(mv)) break;
    lastCap = c.is_capture(mv); lastTo = mv.to_square;
    c.push(mv); n++;
  }
  let v = material(c, me) - base;
  if (n % 2 === 1) v -= see(c.grid(), lastTo, c.turn);
  else if (n && lastCap) v += see(c.grid(), lastTo, c.turn);
  return v;
}

// -> Text (ein bis drei Sätze) oder "" wenn nichts belegt ist
// b: Stellung vor dem Zug, m: Zug (uci), p/q: Bewertung vor/nach dem Zug (Sicht Weiß), cls: Zugklasse
export function goodText(b, m, p, q, cls) {
  if (!GOOD.has(cls) || !p || !q || !p.pv || !p.pv.length) return "";
  const uci = typeof m === "string" ? m : m.uci();
  if (p.pv[0] !== uci) return "";
  const me = b.turn, s = me ? 1 : -1;
  const san = san_de(b, uci);
  const a = b.copy(false); a.push(Move.from_uci(uci));
  const evB = pov(p.cp, p.mate, s), evA = pov(q.cp, q.mate, s);
  const sec = p.second !== null && p.second !== undefined ? p.second * s : null;
  const mv = motive(b, uci, p.pv);
  const out = [], who = `aus Sicht von ${me ? "Weiß" : "Schwarz"}`;
  // Opfer nur, wenn der gezogene Stein jetzt wirklich geschlagen werden kann (ältere Analysen: Klasse evtl. nach alter Regel)
  if (cls === "brilliant" && is_sac(b.copy(false), Move.from_uci(uci))) {
    // Opfer: der gezogene Stein kann geschlagen werden (is_sac). Was passiert, wenn der Gegner annimmt?
    const to = uci.slice(2, 4), pt = a.piece_type_at(Move.from_uci(uci).to_square);
    out.push(`${san} ist ein Opfer: ${NOM[pt] || "Der Stein"} auf ${to} kann geschlagen werden.`);
    const took = q.pv && q.pv[0] && q.pv[0].slice(2, 4) === to;
    if (!took && q.pv && q.pv.length) out.push(`In der Variante nimmt der Gegner nicht an: ${line_de(a, q.pv, 5)}.`);
    else if (q.mate !== null && q.mate !== undefined && q.mate * s > 0) out.push(`Danach gibt es Matt in ${q.mate * s}: ${line_de(a, q.pv, 7)}.`);
    else {
      const v = balance(b, [uci, ...(q.pv || []).slice(0, 7)]);
      if (v >= 0) out.push(`In der Variante kommt das Material zurück: ${line_de(a, q.pv, 6)}.`);
      else out.push(`Das Material (${pawnStr(-v)}) bleibt in der Variante weg, trotzdem steht es danach ${ev(evA)} (${who}): Die Engine sieht dafür genug Ausgleich (${line_de(a, q.pv, 6)}).`);
    }
  } else if (mv && (cls !== "best" || CONCRETE.has(mv.tag))) out.push(`${san} ${mv.text}.`);
  else if (cls === "best") return "";
  // Vergleich mit der zweitbesten Möglichkeit (nur wenn der Abstand deutlich ist)
  if (sec !== null && Number.isFinite(evB) && Math.abs(evB) < 9000 && Math.abs(sec) < 9000 && evB - sec >= 100) {
    const name = p.second_uci && p.second_uci !== uci ? ` (${san_de(b, p.second_uci)})` : "";
    out.push(cls === "great"
      ? `Der einzige gute Zug: Er hält die Bewertung bei ${ev(evB)}, die zweitbeste Möglichkeit${name} hätte nur ${ev(sec)} gebracht (${who}).`
      : `Die zweitbeste Möglichkeit${name} hätte nur ${ev(sec)} statt ${ev(evB)} gebracht (${who}).`);
  } else if (cls !== "best" && sec !== null && evB >= 9000 && Math.abs(sec) < 9000)
    out.push(`Der einzige Zug, der zum Matt führt; die zweitbeste Möglichkeit hätte nur ${ev(sec)} gebracht (${who}).`);
  return out.join(" ");
}
