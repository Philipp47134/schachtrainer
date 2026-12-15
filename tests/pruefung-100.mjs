// Pruefung der Zug-Erklaerungen an 100 Fehlern aus 72 Partien, die NICHT im goldenen Satz / Kontrollsatz sind (14.12.).
// Aufruf: node tests/pruefung-100.mjs [--b|--c [--zeigen]]  -> alle 100 Erklaerungen (Stand jetzt) neben der Handbewertung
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
// --b: zweiter Satz (Gegenprobe, 100 weitere Fehler aus 73 Partien, nur am Anfang und Ende jedes Schritts bewertet)
// --c: Blindsatz C (Phase J1, 100 Fehler aus frisch analysierten Partien, tests/werkzeuge/satz-c.mjs). Texte nur mit --zeigen (erst in J9).
const C = process.argv.includes("--c");
const data = JSON.parse(fs.readFileSync(path.join(here, C ? "pruefung-100c.json" : process.argv.includes("--b") ? "pruefung-100b.json" : "pruefung-100.json"), "utf8"));
const quiet = C && !process.argv.includes("--zeigen");
const diff = process.argv.includes("--diff");
// --zusatz datei: Zusatzsuche (Phase J, tests/werkzeuge/zusatz-daten.mjs) je Nummer einsetzen
// Ohne Angabe: tests/zusatz-A.json bzw. -B.json (Stand der App), --ohne-zusatz schaltet sie ab
const zi = process.argv.indexOf("--zusatz"), zDef = path.join(here, `zusatz-${C ? "C" : process.argv.includes("--b") ? "B" : "A"}.json`);
const zFile = zi >= 0 ? process.argv[zi + 1] : !process.argv.includes("--ohne-zusatz") && fs.existsSync(zDef) ? zDef : null;
const ZU = new Map(zFile ? JSON.parse(fs.readFileSync(zFile, "utf8")).filter(e => e.z).map(e => [e.nr, e.z]) : []);
const mems = {};
let changed = 0;
for (const g of data) {
  const mem = mems[g.gid] ||= new Map();
  const r = explainFull(new Board(g.fen), Move.from_uci(g.uci), g.p, g.q, g.cls, true, ZU.has(g.nr) ? { ...g.deep, z: ZU.get(g.nr) } : g.deep, mem);
  const text = explainText(r);
  const neu = text !== g.app_vorher.text || r.tag !== g.app_vorher.tag;
  if (neu) changed++;
  if ((diff && !neu) || quiet) continue;
  const zug = `${(g.ply >> 1) + 1}${g.ply % 2 ? "..." : "."}${g.san}`;
  const st = g.stufen ? Object.entries(g.stufen).map(([k, v]) => `${k} ${v}`).join(", ") : g.bewertung;
  console.log(`#${g.nr} [${g.phase}] ${zug} (${g.cls}), Handbewertung ${st}${g.kommentar ? ": " + g.kommentar : ""}`);
  if (neu) console.log(`  vorher: [${g.app_vorher.tag}] ${g.app_vorher.text}`);
  console.log(`  ${neu ? "jetzt: " : ""}[${r.tag}] ${text}`);
  if (g.stockfish) console.log(`  Stockfish: vorher ${g.stockfish.before}, nachher ${g.stockfish.after}, bester Zug ${g.stockfish.best}\n`);
}
console.log(`${changed} von ${data.length} Texten anders als bei der Prüfung.`);
const last = data[0] && data[0].stufen ? Object.keys(data[0].stufen).pop() : null;
if (last) { const c = {}; for (const g of data) c[g.stufen[last]] = (c[g.stufen[last]] || 0) + 1; console.log(`Handbewertung Stand ${last}: R ${c.R || 0}, T ${c.T || 0}, F ${c.F || 0}, G ${c.G || 0}`); }
