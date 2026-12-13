// Testdaten fuer tests/kompakt.mjs erzeugen: echte Partien mit derselben Analyse wie die App
// (analysis.analyze inkl. Nachanalyse der eigenen Fehler, Stockfish 19 lite WASM in Node).
// Aufruf: node tests/werkzeuge/kompakt-daten.mjs <partien.json> -> tests/kompakt-partien.json
// partien.json: [{ id, moves: [uci...] }]
import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { fileURLToPath } from "url";
import { Engine } from "../../js/engine.js";
import { analyze, NODES } from "../../js/analysis.js";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, "..", "..");
const games = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const proc = spawn(process.execPath, [path.join(root, "lib", "stockfish-19-lite-single.js")]);
let buf = "", cb = null;
proc.stdout.on("data", d => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (cb && l) cb(l); } });
const engine = new Engine({ send: c => proc.stdin.write(c + "\n"), onLine: f => { cb = f; } });
const out = [];
for (const [k, g] of games.entries()) {
  const me_white = k % 2 === 0 ? 1 : 0;   // abwechselnd: eigene Seite Weiss/Schwarz
  await engine.newgame();
  const a = await analyze(engine, g.moves, () => {}, NODES, !!me_white);
  out.push({ id: g.id, me_white, moves: g.moves, analysis: a });
  console.error(`${k + 1}/${games.length}`);
}
proc.kill();
fs.writeFileSync(path.join(root, "tests", "kompakt-partien.json"), JSON.stringify(out));
