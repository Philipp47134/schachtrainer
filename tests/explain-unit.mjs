// Einzeltests fuer js/explain.js. Aufruf: node tests/explain-unit.mjs  (Exit-Code 1 bei Fehler)
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Board, Move } from "../js/pc.js";
import { explainFull, explainText, TIPS, tipFor, FALLBACK_TAG } from "../js/explain.js";

const here = path.dirname(fileURLToPath(import.meta.url));
let fail = 0, ok = 0;
const t = (name, cond, info = "") => { if (cond) ok++; else { fail++; console.log("FEHLER:", name, info); } };
const ex = (fen, uci, p, q, cls) => explainFull(new Board(fen), Move.from_uci(uci), p, q, cls, true);

// 1. Jeder Tag, den explain.js erzeugen kann, hat einen eigenen Lerntipp
const src = fs.readFileSync(path.join(here, "../js/explain.js"), "utf8");
const tags = new Set();
for (const m of src.matchAll(/\b(?:R|RL|RP)\(\s*"([^"]+)"/g)) tags.add(m[1]);
for (const m of src.matchAll(/const T = \{([^}]+)\}/g)) for (const x of m[1].matchAll(/:\s*"([^"]+)"/g)) tags.add(x[1]);
// Tags, die ueber "a ? b : c" gewaehlt werden
for (const x of ["Grundreihenmatt verpasst", "Matt verpasst", "Grundreihenmatt", "Mattdrohung übersehen", "Rochade verpasst",
  "Entwicklung vernachlässigt", "Figur ungedeckt", "Figur hängen gelassen"]) tags.add(x);
for (const tag of tags) t(`Tipp fuer "${tag}" vorhanden`, !!TIPS[tag], "fehlt in TIPS");
t("mindestens 40 Tags gefunden", tags.size >= 40, tags.size);

// 2. Fallback-Tipp: "Kein grober Fehler" nie bei Fehler oder Patzer
for (const cls of ["mistake", "blunder", "miss"])
  for (let k = 0; k < 40; k++) {
    const tip = tipFor(FALLBACK_TAG, { cls, phase: "mid" }, "k" + k);
    t(`Fallback-Tipp bei ${cls}`, !/Kein grober Fehler/.test(tip), tip);
  }

// 3. Matt verpasst/uebersehen bekommt keinen Tipp fuer zugelassenes Matt
for (const tag of ["Matt übersehen", "Matt verpasst", "Grundreihenmatt verpasst"])
  for (let k = 0; k < 20; k++) {
    const tip = tipFor(tag, {}, "m" + k);
    t(`Matt-Tipp fuer ${tag}`, !/Schachs des Gegners|deinen König|deinem König/.test(tip), tip);
  }

// 4. Kein Endspiel-Tipp in der Eroeffnung / im Mittelspiel
for (const ph of ["open", "mid"])
  for (let k = 0; k < 20; k++) {
    const tip = tipFor("Bauer verloren", { phase: ph, piece: "der Bauer auf g4" }, "b" + k);
    t(`Bauer-verloren-Tipp in Phase ${ph}`, !/Endspiel entscheidet|im Endspiel oft/.test(tip), tip);
  }

// 5. Stellungen aus echten Partien (Regressionen)
// 5a. Se1? fesselt die Dame an den Koenig (vorher: "Tempo hergegeben ... Dame muss weichen")
{
  const r = ex("r4rk1/pb1qppbp/1p4p1/8/3P4/4BN2/PPQ2PPP/2KR3R w - - 2 16", "f3e1",
    { cp: -295, mate: null, pv: ["c1b1", "f8c8", "c2e2", "b7d5", "d1c1", "d7g4", "e2b5", "d5f3"] },
    { cp: -643, mate: null, pv: ["f8c8", "d4d5", "c8c2", "e1c2", "a8c8", "c1b1", "d7a4", "c2a3"] }, "mistake");
  t("Se1: Fesselung erkannt", r.tag === "Fesselung zugelassen", r.tag);
  t("Se1: nicht 'muss weichen'", !/muss weichen/.test(explainText(r)));
}
// 5b. Dc1?? Dame war bedroht, wurde aber gerettet; verloren geht der Springer c3 (vorher: "drohte die Dame auf d1 zu schlagen")
{
  const r = ex("r7/pp2nk1p/4pN2/2bp4/8/P1N5/1qb2PPP/R2Q1RK1 w - - 1 19", "d1c1",
    { cp: 236, mate: null, pv: ["d1d2", "b2b3", "f6g4", "c2g6", "d2f4", "f7e8", "c3a4", "c5a3"] },
    { cp: -261, mate: null, pv: ["b2c3", "f6h7", "e7f5", "a1a2", "f5d4", "c1h6", "a8h8", "h6f4"] }, "blunder");
  t("Dc1: keine falsche Damen-Drohung", !/Dame auf d1/.test(explainText(r)), explainText(r));
}
// 5c. Patzer mit Stellungs-Ursache wird als unsicher gekennzeichnet
{
  const r = ex("r1bqk2r/p1pp1ppp/2p5/2b5/2B1n3/4B3/PPP2PPP/RN1Q1RK1 b kq - 3 8", "c8b7",
    { cp: -104, mate: null, pv: ["c5e3", "f2e3", "d7d5"] }, { cp: 154, mate: null, pv: ["b1d2", "d7d5", "d2e4", "c5e3", "f2e3"] }, "blunder");
  // Hier wird inzwischen eine Taktik erkannt; falls doch eine Stellungs-Ursache kommt, muss sie als unsicher markiert sein
  const soft = ["Tempo hergegeben", "Gegner wird aktiv", "Königsangriff zugelassen", FALLBACK_TAG];
  t("Patzer + Stellungs-Ursache: sure=false", !soft.includes(r.tag) || r.sure === false, JSON.stringify([r.tag, r.sure]));
}
// 5d. Bauer verloren im 12. Zug: kein Endspiel-Tipp
{
  const r = ex("rnbqk2r/2p3pp/p2p1p2/1p2p3/n1P5/PB1P1N2/3Q1PPP/R1B2RK1 w kq - 0 12", "g2g4",
    { cp: -24, mate: null, pv: ["c4b5"] }, { cp: -364, mate: null, pv: ["c8g4"] }, "blunder");
  t("g4: Bauer verloren", r.tag === "Bauer verloren", r.tag);
  t("g4: kein Endspiel-Tipp", !/Endspiel/.test(r.tip), r.tip);
}

console.log(`${ok} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
