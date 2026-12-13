// Phase F: Einzeltests fuer die Endspiel-Erkennung (js/endgame.js und die Endspiel-Befunde in js/explain.js).
// Aufruf: node tests/endgame-unit.mjs  (Exit-Code 1 bei Fehler). Ohne Engine: Die Engine-Daten der Lehrbuchstellungen
// liegen in tests/endspiel-stellungen.json (erzeugt mit tests/werkzeuge/endspiel-stellungen.mjs, Faelle in tests/endspiel-faelle.json).
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Board, Move, sqIdx } from "../js/pc.js";
import { pawnsOnly, rooksOnly, opposition, inSquare, squareText, pawnSteps, rookAndPasser, takeOpposition } from "../js/endgame.js";
import { explainFull, explainText, TIPS } from "../js/explain.js";

const here = path.dirname(fileURLToPath(import.meta.url));
let fail = 0, ok = 0;
const t = (name, cond, info = "") => { if (cond) ok++; else { fail++; console.log("FEHLER:", name, info); } };
const S = sqIdx, B = f => new Board(f);

// 1. Reine Brett-Logik
t("Bauernendspiel erkannt", pawnsOnly(B("8/8/3k4/8/3K4/3P4/8/8 w - - 0 1")));
t("kein Bauernendspiel mit Turm", !pawnsOnly(B("8/8/3k4/8/3K4/3P4/8/R7 w - - 0 1")));
t("kein Bauernendspiel ohne Bauern", !pawnsOnly(B("8/8/3k4/8/3K4/8/8/8 w - - 0 1")));
t("Turmendspiel erkannt", rooksOnly(B("8/r7/8/P5k1/8/8/6K1/7R w - - 0 1")));
t("kein Turmendspiel mit Laeufer", !rooksOnly(B("8/r7/8/P5k1/8/8/6K1/5B1R w - - 0 1")));
// Opposition: hat die Seite, die nicht am Zug ist
{
  const o = opposition(B("8/4k3/8/4K3/4P3/8/8/8 b - - 0 1"));     // Ke5/Ke7, Schwarz am Zug
  t("direkte Opposition", o && o.art === "direkt" && o.holder === true, JSON.stringify(o));
  const o2 = opposition(B("4k3/8/8/8/4K3/8/4P3/8 w - - 0 1"));    // Ke4/Ke8, Weiss am Zug: Fernopposition fuer Schwarz
  t("Fernopposition", o2 && o2.art === "fern" && o2.holder === false, JSON.stringify(o2));
  const o3 = opposition(B("8/8/5k2/8/3K4/8/8/8 b - - 0 1"));       // Kd4/Kf6 diagonal
  t("diagonale Opposition", o3 && o3.art === "diagonal" && o3.holder === true, JSON.stringify(o3));
  t("keine Opposition bei gerader Felderzahl", opposition(B("4k3/8/8/4K3/8/8/8/8 w - - 0 1")) === null);
  t("keine Opposition mit Bauer dazwischen", opposition(B("8/8/8/8/5KPk/8/8/8 b - - 0 1")) === null);
  t("keine Opposition bei Nachbarlinie", opposition(B("8/3k4/8/4K3/8/8/8/8 w - - 0 1")) === null);
  const mv = takeOpposition(B("8/4k3/8/8/3K4/8/4P3/8 w - - 0 1"));  // Kd4: Ke5 nimmt die Opposition (Ke7)
  t("Opposition nehmen gefunden", mv && mv.uci() === "d4e5", mv && mv.uci());
}
// Quadratregel (Lehrbuch: Seitenlaenge = Zuege bis zur Umwandlung; wer am Zug ist, entscheidet)
t("Schritte b5 schwarz", pawnSteps(S("b5"), false) === 4);
t("Schritte b2 weiss (Doppelschritt)", pawnSteps(S("b2"), true) === 5);
t("Kf2 im Quadrat b5 (Weiss am Zug)", inSquare(S("b5"), false, S("f2"), true));
t("Kg2 nicht im Quadrat b5 (Schwarz am Zug)", !inSquare(S("b5"), false, S("g2"), false));
t("Kf1 im Quadrat b5 (Schwarz am Zug)", inSquare(S("b5"), false, S("f1"), false));
t("Kc7 erreicht g4 (Schwarz am Zug, Weiss zieht g5 zuerst nicht)", inSquare(S("g4"), true, S("c7"), true));
t("Kb7 ausserhalb g4 (Weiss am Zug)", !inSquare(S("g4"), true, S("b7"), false));
t("Doppelschritt: Kg5 erreicht b2 (Schwarz am Zug)", inSquare(S("b2"), true, S("g5"), true));
t("Doppelschritt: Kh4 zu weit von b2 (Weiss am Zug)", !inSquare(S("b2"), true, S("h4"), false));
t("Quadrat-Text b5", squareText(S("b5"), false, S("f2")) === "b5-b1-f1-f5", squareText(S("b5"), false, S("f2")));
t("Quadrat-Text b2 ab b3", squareText(S("b2"), true, S("g5")) === "b3-b8-g8-g3", squareText(S("b2"), true, S("g5")));
// Turm und Freibauer
{
  const b = B("8/r7/8/P5k1/8/8/6K1/R7 w - - 0 1");
  const w = rookAndPasser(b, S("a1")), s = rookAndPasser(b, S("a7"));
  t("Weisser Turm hinter eigenem Freibauern", w && w.own && w.behind, JSON.stringify(w));
  t("Schwarzer Turm vor gegnerischem Freibauern", s && !s.own && !s.behind, JSON.stringify(s));
  const v = rookAndPasser(B("8/8/8/1R4k1/1P6/8/6K1/r7 w - - 0 1"), S("b5"));
  t("Turm vor eigenem Freibauern", v && v.own && !v.behind, JSON.stringify(v));
  t("verstellte Linie zaehlt nicht", rookAndPasser(B("8/8/8/P5k1/8/8/N5K1/R6r w - - 0 1"), S("a1")) === null);
}

// 2. Befunde an Lehrbuchstellungen mit echten Engine-Daten
const cases = JSON.parse(fs.readFileSync(path.join(here, "endspiel-faelle.json"), "utf8"));
const data = JSON.parse(fs.readFileSync(path.join(here, "endspiel-stellungen.json"), "utf8"));
for (const c of cases) {
  const d = data[c.id];
  if (!d) { t(`Engine-Daten fuer ${c.id}`, false, "fehlen: node tests/werkzeuge/endspiel-stellungen.mjs"); continue; }
  const r = explainFull(new Board(c.fen), Move.from_uci(c.uci), d.p, d.q, d.cls, true, d.deep);
  const tags = (r.findings || []).map(f => f.tag);
  if (c.main) t(`${c.id}: Hauptursache ${c.main}`, r.tag === c.main, `${r.tag} | ${explainText(r)}`);
  if (c.find) t(`${c.id}: Befund ${c.find}`, tags.includes(c.find), tags.join(", "));
  for (const x of c.not || []) t(`${c.id}: kein ${x}`, !tags.includes(x), tags.join(", "));
  if (c.text) t(`${c.id}: Text enthaelt "${c.text}"`, explainText(r).includes(c.text), explainText(r));
}
for (const tag of ["Opposition verloren", "Quadratregel übersehen", "Freibauer-Lauf verpasst", "Falsche Abwicklung", "Turm vor den Freibauern", "Turm hinter den Freibauern verpasst"])
  t(`Lerntipp fuer ${tag}`, !!TIPS[tag]);

console.log(`${ok} ok, ${fail} Fehler`);
process.exit(fail ? 1 : 0);
