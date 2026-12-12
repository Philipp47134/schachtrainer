// Phase 2: Nachanalyse (analysis.deepen) fuer alle Stellungen eines Testsatzes erzeugen,
// mit derselben Engine wie die App (Stockfish 19 lite, WASM) und denselben Einstellungen (analysis.DEEP).
// Aufruf: node tests/werkzeuge/nachanalyse.mjs gold      -> tests/gold-deep.json
//         node tests/werkzeuge/nachanalyse.mjs kontrolle -> tests/kontrolle-deep.json
// Veraendert gold.json/kontrolle.json nicht. Misst die Laufzeit je Fehler.
import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { fileURLToPath } from "url";
import { Board, Move } from "../../js/pc.js";
import { Engine } from "../../js/engine.js";
import { deepen, DEEP } from "../../js/analysis.js";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, "..", "..");
const set = process.argv[2] || "gold";
const data = JSON.parse(fs.readFileSync(path.join(root, "tests", set + ".json"), "utf8"));
const proc = spawn(process.execPath, [path.join(root, "lib", "stockfish-19-lite-single.js")]);
let buf = "", cb = null;
proc.stdout.on("data", d => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (cb && l) cb(l); } });
const engine = new Engine({ send: c => proc.stdin.write(c + "\n"), onLine: f => { cb = f; } });
const out = {}, times = [];
const t0 = Date.now();
for (const g of data) {
  const b = new Board(g.fen);
  await engine.newgame();
  const d = await deepen(engine, b, Move.from_uci(g.uci), g.p);
  out[g.id] = d; times.push(d.ms);
  if (Object.keys(out).length % 25 === 0) console.error(`${Object.keys(out).length}/${data.length}`);
}
proc.kill();
times.sort((a, b) => a - b);
const avg = times.reduce((a, b) => a + b, 0) / times.length;
const meta = { engine: "stockfish-19-lite-single (Node)", cfg: DEEP, n: times.length, ms_avg: Math.round(avg), ms_median: times[times.length >> 1], ms_p90: times[Math.floor(times.length * 0.9)], total_s: Math.round((Date.now() - t0) / 1000) };
fs.writeFileSync(path.join(root, "tests", set + "-deep.json"), JSON.stringify({ meta, deep: out }));
console.log(JSON.stringify(meta));
