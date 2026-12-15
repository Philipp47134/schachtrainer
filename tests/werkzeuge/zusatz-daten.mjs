// Phase J (Zusatzsuche, Philipp 15.12.): rechnet für unerklärte Fehler (Erklärung ist ein Stellungstext oder der Rückfalltext)
// die Zusatzsuche der App (analysis.zusatz, App-Engine) und speichert sie im Feld z. Setzt eine vorhandene Ausgabe fort.
// Aufruf: node tests/werkzeuge/zusatz-daten.mjs <daten.json> [<ausgabe.json>=daten.json] [--alle]
//   daten.json: Prüfer-Datensatz, Prüfsatz (pruefung-100*.json) oder gold/kontrolle mit Feld deep (Listen mit fen, uci, p, q, cls, deep)
import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { fileURLToPath } from "url";
import { Board, Move } from "../../js/pc.js";
import { Engine } from "../../js/engine.js";
import { zusatz } from "../../js/analysis.js";
import { explainFull, needsZusatz } from "../../js/explain.js";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, "..", "..");
const args = process.argv.slice(2).filter(a => !a.startsWith("--")), alle = process.argv.includes("--alle");
const [file, outFile = file] = args;
const data = JSON.parse(fs.readFileSync(fs.existsSync(outFile) ? outFile : file, "utf8"));
const proc = spawn(process.execPath, [path.join(root, "lib", "stockfish-19-lite-single.js")]);
let buf = "", cb = null;
proc.stdout.on("data", d => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (cb && l) cb(l); } });
const engine = new Engine({ send: c => proc.stdin.write(c + "\n"), onLine: f => { cb = f; } });
let n = 0, ms = 0, sel = 0;
const t0 = Date.now();
for (const e of data) {
  if (e.z) continue;
  const b = new Board(e.fen), m = Move.from_uci(e.uci);
  const r = explainFull(b, m, e.p, e.q, e.cls, true, e.deep);
  if (!alle && !needsZusatz(r)) continue;
  sel++;
  await engine.newgame();
  e.z = await zusatz(engine, b, m, e.p);
  n++; ms += e.z.ms;
  if (n % 10 === 0) { fs.writeFileSync(outFile, JSON.stringify(data)); console.error(`${n} gerechnet, ${Math.round(ms / n)} ms je Fehler, ${Math.round((Date.now() - t0) / 1000)} s`); }
}
fs.writeFileSync(outFile, JSON.stringify(data));
console.error(`fertig: ${n} Zusatzsuchen, im Mittel ${n ? Math.round(ms / n) : 0} ms`);
proc.kill();
