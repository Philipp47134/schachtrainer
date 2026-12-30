// Teure Auswertungen je Partie (Schwächen, Brett-Merkmale, Taktiken, Erklärungstexte), ohne Oberfläche und Speicher.
// Läuft im Hintergrund-Worker (js/vorrechnen-worker.js), damit die App am Handy beim Start bedienbar bleibt;
// ohne Worker rechnet backend.js damit im Haupt-Thread.
import { Board, Move } from "./pc.js";
import * as analysis from "./analysis.js";
import * as weakness from "./weakness.js";
import * as tactics from "./tactics.js";
import * as collapse from "./collapse.js";
import { goodText } from "./gut.js";

// Phase B6: Begruendung fuer !!, ! und beste Zuege (js/gut.js); leer = kein belegter Grund, Feld entfaellt
// Beste Zuege ohne ! nur bei eigenen Zuegen (Rechenzeit; beim Gegner zeigt die Seite die Klasse)
export function setGood(r, b, u, p, q, own) {
  let t = "";
  r.cls = analysis.currentCls(b, Move.from_uci(u), p, q, r.cls);   // alte Analysen: Klasse nach heutiger Regel
  if (r.cls === "best" && !own) { delete r.good; return; }
  try { t = goodText(b, u, p, q, r.cls); } catch (e) { console.error("Begründung", e); }
  if (t) r.good = t; else delete r.good;
}

// Was fehlt einer Partie noch? Liste aus "themes", "colf", "tacf" (leer = fertig)
export function missing(g, kinds) {
  return kinds.filter(k => k === "themes" ? !g.themes || g.themes.v !== weakness.VERSION
    : k === "colf" ? !collapse.featuresFit(g.colf, g.moves, g.me_white)
    : !g.tacf || g.tacf.v !== tactics.VERSION);
}
const NO_THEMES = () => ({ v: weakness.VERSION, errors: [], speed: { fast: [0, 0], slow: [0, 0] }, phases: { open: [0, 0], mid: [0, 0], end: [0, 0] } });
export function compute(g, a, kind) {
  if (kind === "colf") return collapse.boardFeatures(g.moves, g.me_white);
  if (kind === "tacf") return tactics.game_events(g.moves, a);
  try { return weakness.game_themes(g.moves, a, g.me_white, g.pgn); } catch (e) { console.error(e); return NO_THEMES(); }
}

// Erklärungen einer Partie nach der heutigen Regel-Version: [{ i, set: { tag, text, tip, cls, good } }]; good null = entfernen
export function texts(g, a) {
  const out = [], b = new Board(), mem = new Map();   // Textgedaechtnis je Partie (Phase B8)
  for (let i = 0; i < g.moves.length; i++) {
    const r = a.moves[i], m = Move.from_uci(g.moves[i]), own = (i % 2 === 0) === !!g.me_white;
    if (r && a.pos[i] && a.pos[i + 1]) {
      const set = {}, x = { ...r };
      if (r.best && r.loss >= analysis.INACCURACY) [set.tag, set.text, set.tip] = analysis.explain(b, m, a.pos[i], a.pos[i + 1], r.cls, own, r.deep || null, mem);
      setGood(x, b, g.moves[i], a.pos[i], a.pos[i + 1], own);
      set.cls = x.cls; set.good = x.good || null;
      out.push({ i, set });
    }
    b.push(m);
  }
  return out;
}

// Ein Auftrag: { g: { moves, me_white, pgn }, a, kinds: [...] } -> { themes?, colf?, tacf?, texts? }
export function job({ g, a, kinds }) {
  const out = {};
  for (const k of kinds) out[k] = k === "texts" ? texts(g, a) : compute(g, a, k);
  return out;
}
