// Phase J (Prüfer, Philipp 15.12. „1+2“): Datensatz für den automatischen Prüfer.
// Eigene Fehler (Fehler/Patzer/verpasst) aus den ausgewerteten Partien (import_analysis*.json), ohne die Partien der
// Prüfsätze B und C (die bleiben unberührt). Je Fehler: Nachanalyse wie in der App (deepen, App-Engine) und eine
// Stockfish-16-Gegenprobe vor und nach dem Zug (lange Varianten), damit Aussagen der Erklärung automatisch geprüft werden können.
// Aufruf: node tests/werkzeuge/pruefer-daten.mjs <Ordner chess.com-Archive> <Ausgabe.json> [Anzahl=1200] <import_analysis*.json ...>
// Setzt eine vorhandene Ausgabe fort (bereits gerechnete Fehler werden übersprungen).
import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { fileURLToPath } from "url";
import { Board, Move } from "../../js/pc.js";
import { Engine } from "../../js/engine.js";
import { deepen } from "../../js/analysis.js";
import { splitPgn, gameFromPgn } from "../../js/pgn.js";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, "..", "..");
const ME = "mrpi314159265358";
const [dir, outFile, nArg, ...files] = process.argv.slice(2);
const N = +nArg || 1200;
const blind = new Set();
for (const f of ["pruefung-100b.json", "pruefung-100c.json"]) for (const g of JSON.parse(fs.readFileSync(path.join(root, "tests", f), "utf8"))) blind.add(g.gid);
const side = {};
for (const f of fs.readdirSync(dir).filter(f => /^\d{4}_\d{2}\.json$/.test(f)))
  for (const g of JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")).games) {
    if (!g.pgn || !g.uuid) continue;
    const r = gameFromPgn(splitPgn(g.pgn)[0], { names: [ME] });
    if (r.game && r.game.me_white != null) side[g.uuid] = !!r.game.me_white;
  }
const all = {};
for (const f of files) Object.assign(all, JSON.parse(fs.readFileSync(f, "utf8")));
let cand = [];
for (const [gid, a] of Object.entries(all)) {
  if (blind.has(gid) || side[gid] == null) continue;
  a.moves.forEach((row, i) => { if (["mistake", "blunder", "miss"].includes(row.cls) && (i % 2 === 0) === side[gid]) cand.push([gid, i]); });
}
let seed = 20261215; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
cand = cand.map(x => [rnd(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]).slice(0, N);
console.error(`${Object.keys(all).length} Partien, Seite bekannt für ${Object.keys(side).length}, ${cand.length} Fehler gewählt`);

function start(cmd, args) {
  const proc = spawn(cmd, args);
  let buf = "", cb = null;
  proc.stdout.on("data", d => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (cb && l) cb(l); } });
  return { proc, engine: new Engine({ send: c => proc.stdin.write(c + "\n"), onLine: f => { cb = f; } }) };
}
const app = start(process.execPath, [path.join(root, "lib", "stockfish-19-lite-single.js")]);
const sf = start("/usr/games/stockfish", []);
const out = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, "utf8")) : [];
const done = new Set(out.map(e => e.gid + ":" + e.ply));
const t0 = Date.now();
for (const [gid, i] of cand) {
  if (done.has(gid + ":" + i)) continue;
  const a = all[gid], b = new Board();
  let ok = true;
  for (let k = 0; k < i; k++) { const m = Move.from_uci(a.moves[k].uci); if (!b.is_legal(m)) { ok = false; break; } b.push(m); }
  if (!ok) continue;
  const m = Move.from_uci(a.moves[i].uci), p = a.pos[i], q = a.pos[i + 1];
  if (!p || !q) continue;
  const c = new Board(b.fen());
  await app.engine.newgame();
  const deep = await deepen(app.engine, c, m, p);
  const after = c.copy(false); after.push(m);
  const lb = await sf.engine.analyse(c.fen(), [], { movetime: 700 }, 2);
  const la = after.is_game_over() ? [] : await sf.engine.analyse(after.fen(), [], { movetime: 700 }, 2);
  const slim = l => l.map(x => ({ cp: x.cp ?? null, mate: x.mate ?? null, pv: x.pv }));
  out.push({ gid, ply: i, fen: c.fen(), uci: a.moves[i].uci, san: a.moves[i].san, cls: a.moves[i].cls, p, q, deep, sf: { b: slim(lb), a: slim(la) } });
  if (out.length % 25 === 0) { fs.writeFileSync(outFile, JSON.stringify(out)); console.error(`${out.length}/${cand.length} ${Math.round((Date.now() - t0) / 1000)} s`); }
}
fs.writeFileSync(outFile, JSON.stringify(out));
app.proc.kill(); sf.proc.kill();
console.log(`${out.length} Fehler gespeichert in ${outFile}`);
