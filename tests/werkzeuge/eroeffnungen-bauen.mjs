// Baut lib/eroeffnungen.json aus der Lichess-Liste "chess-openings" (CC0).
// Aufruf: node tests/werkzeuge/eroeffnungen-bauen.mjs [Ordner mit a.tsv ... e.tsv]
// Ohne Ordner werden die Dateien von raw.githubusercontent.com/lichess-org/chess-openings/master geladen.
// Format: { v, quelle, n: [[eco, name], ...], p: { stellungsschluessel: index in n oder -1 (Buchstellung ohne eigenen Namen) } }
import { readFileSync, writeFileSync } from "node:fs";
import { Board } from "../../js/pc.js";
import { keyOf } from "../../js/eroeffnung.js";

const dir = process.argv[2];
const URL0 = "https://raw.githubusercontent.com/lichess-org/chess-openings/master/";
const files = ["a", "b", "c", "d", "e"];
const text = [];
for (const f of files) text.push(dir ? readFileSync(`${dir}/${f}.tsv`, "utf8") : await (await fetch(URL0 + f + ".tsv")).text());
const names = [], p = {};
let lines = 0, maxPly = 0;
for (const t of text) for (const line of t.split("\n").slice(1)) {
  if (!line.trim()) continue;
  const [eco, name, pgn] = line.split("\t");
  const b = new Board();
  const sans = pgn.replace(/\d+\.(\.\.)?/g, " ").split(/\s+/).filter(Boolean);
  for (const san of sans) {
    if (!(keyOf(b) in p)) p[keyOf(b)] = -1;
    b.c.move(san);
  }
  maxPly = Math.max(maxPly, sans.length);
  const k = keyOf(b);
  // Mehrere Namen fuer dieselbe Stellung: der erste in der Liste (kuerzere ECO-Linie) gewinnt
  if (!(k in p) || p[k] === -1) { p[k] = names.length; names.push([eco, name]); }
  lines++;
}
const out = { v: 1, quelle: "lichess-org/chess-openings (CC0)", linien: lines, n: names, p };
writeFileSync(new URL("../../lib/eroeffnungen.json", import.meta.url), JSON.stringify(out));
console.log(`${lines} Linien, ${names.length} Namen, ${Object.keys(p).length} Buchstellungen, längste Linie ${maxPly} Halbzüge`);
