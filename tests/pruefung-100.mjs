// Pruefung der Zug-Erklaerungen an 100 Fehlern aus 72 Partien, die NICHT im goldenen Satz / Kontrollsatz sind (14.12.).
// Aufruf: node tests/pruefung-100.mjs            -> alle 100 Erklaerungen (Stand jetzt) neben der Handbewertung
//         node tests/pruefung-100.mjs --diff     -> nur Stellungen, deren Text sich gegenueber der Pruefung geaendert hat
// Daten: tests/pruefung-100.json (Stellung, Bewertung vor/nach, Nachanalyse, Stockfish-16-Gegenprobe, Handbewertung R/T/F/G).
// R = richtig und verstaendlich, T = Kern richtig, aber Mechanismus fehlt oder ein Detail stimmt nicht,
// F = falsch oder irrefuehrend, G = allgemeine Floskel ohne Bezug zur Stellung. Bericht: tests/ergebnis-pruefung-100.md
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Board, Move } from "../js/pc.js";
import { explainFull, explainText } from "../js/explain.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(fs.readFileSync(path.join(here, "pruefung-100.json"), "utf8"));
const diff = process.argv.includes("--diff");
const mems = {};
let changed = 0;
for (const g of data) {
  const mem = mems[g.gid] ||= new Map();
  const r = explainFull(new Board(g.fen), Move.from_uci(g.uci), g.p, g.q, g.cls, true, g.deep, mem);
  const text = explainText(r);
  const neu = text !== g.app_vorher.text || r.tag !== g.app_vorher.tag;
  if (neu) changed++;
  if (diff && !neu) continue;
  const zug = `${(g.ply >> 1) + 1}${g.ply % 2 ? "..." : "."}${g.san}`;
  console.log(`#${g.nr} [${g.phase}] ${zug} (${g.cls}), Handbewertung ${g.bewertung}: ${g.kommentar}`);
  if (neu) console.log(`  vorher: [${g.app_vorher.tag}] ${g.app_vorher.text}`);
  console.log(`  ${neu ? "jetzt: " : ""}[${r.tag}] ${text}`);
  console.log(`  Stockfish: vorher ${g.stockfish.before}, nachher ${g.stockfish.after}, bester Zug ${g.stockfish.best}\n`);
}
console.log(`${changed} von ${data.length} Texten anders als bei der Prüfung.`);
