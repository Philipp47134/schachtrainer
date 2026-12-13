// Phase F: Engine-Daten fuer die Endspiel-Lehrbuchstellungen erzeugen (wie die App: evaluate mit NODES, Nachanalyse deepen).
// Aufruf: node tests/werkzeuge/endspiel-stellungen.mjs  -> tests/endspiel-stellungen.json
// Die Stellungsliste (FEN, Partiezug, erwarteter Befund) steht in tests/endspiel-faelle.json.
import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { fileURLToPath } from "url";
import { Board, Move } from "../../js/pc.js";
import { Engine } from "../../js/engine.js";
import { evaluate, deepen, classify, win, NODES } from "../../js/analysis.js";
import { explainFull } from "../../js/explain.js";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, "..", "..");
const cases = JSON.parse(fs.readFileSync(path.join(root, "tests", "endspiel-faelle.json"), "utf8"));
const proc = spawn(process.execPath, [path.join(root, "lib", "stockfish-19-lite-single.js")]);
let buf = "", cb = null;
proc.stdout.on("data", d => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (cb && l) cb(l); } });
const engine = new Engine({ send: c => proc.stdin.write(c + "\n"), onLine: f => { cb = f; } });
const out = {};
for (const c of cases) {
  const b = new Board(c.fen), m = Move.from_uci(c.uci), s = b.turn ? 1 : -1;
  await engine.newgame();
  const p = await evaluate(engine, b, NODES);
  const a = b.copy(false); a.push(m);
  const q = await evaluate(engine, a, NODES);
  const loss = Math.max(0, win(p.cp * s) - win(q.cp * s));
  const cls = classify(b, m, p, q, loss, 0);
  const deep = ["mistake", "blunder", "miss"].includes(cls) ? await deepen(engine, b, m, p) : null;
  out[c.id] = { p, q, cls, loss: +loss.toFixed(3), deep };
  const r = explainFull(b, m, p, q, cls, true, deep);
  console.log(c.id, c.uci, "best", p.pv[0], "ev", p.cp * s, "->", q.cp * s, cls, "|", r.tag, "|", (r.findings || []).map(f => f.tag).join(", "));
}
proc.kill();
fs.writeFileSync(path.join(root, "tests", "endspiel-stellungen.json"), JSON.stringify(out));
