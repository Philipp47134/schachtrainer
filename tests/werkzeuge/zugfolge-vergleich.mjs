// Phase A (H8): Vergleich Engine-Bewertung "nur FEN" (alt) gegen "Ausgangsstellung + Zugfolge" (neu).
// Erzeugt Testpartien per Selbstspiel (Stockfish 19 lite, WASM in Node, mit Zufall unter den besten 3 Zuegen),
// darunter Partien mit Zugwiederholung, und laesst analysis.analyze zweimal laufen. Misst dabei die Analysezeit.
// Aufruf: node tests/werkzeuge/zugfolge-vergleich.mjs [Anzahl=8]
import path from "path";
import { spawn } from "child_process";
import { fileURLToPath } from "url";
import { Board } from "../../js/pc.js";
import { Engine } from "../../js/engine.js";
import { analyze, NODES } from "../../js/analysis.js";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, "..", "..");
const N = +(process.argv[2] || 8);
function start() {
  const proc = spawn(process.execPath, [path.join(root, "lib", "stockfish-19-lite-single.js")]);
  let buf = "", cb = null;
  proc.stdout.on("data", d => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (cb && l) cb(l); } });
  return { proc, engine: new Engine({ send: c => proc.stdin.write(c + "\n"), onLine: f => { cb = f; } }) };
}
const { proc, engine } = start();
// alte Variante nachbilden: Zugfolge in FEN umrechnen und ohne Zuege schicken
const fenOnly = { analyse: (fen, moves, ...r) => {
  if (!moves.length) return engine.analyse(fen, [], ...r);
  const b = fen === "startpos" ? new Board() : new Board(fen);
  for (const u of moves) b.push_uci(u);
  return engine.analyse(b.fen(), [], ...r);
} };
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
async function selfplay(k) {
  const b = new Board(), moves = [];
  while (!b.is_game_over() && moves.length < 120) {
    const info = await engine.analyse(b.fen(), [], { nodes: 2000 + 3000 * (k % 3) }, 3);
    const pick = info[Math.floor(rnd() * Math.min(info.length, rnd() < 0.7 ? 1 : 3))] || info[0];
    moves.push(pick.pv[0]); b.push_uci(pick.pv[0]);
  }
  return moves;
}
// Springer-Hin-und-Her: Stellung wiederholt sich, danach normale Eroeffnung
const REP = "g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8 e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7".split(" ");
const games = [REP];
for (let k = 0; k < N - 1; k++) { await engine.newgame(); games.push(await selfplay(k)); }
let diffPos = 0, diffCls = 0, diffText = 0, total = 0, tOld = 0, tNew = 0;
const rows = [];
for (const [gi, mv] of games.entries()) {
  await engine.newgame(); let t = Date.now();
  const a = await analyze(fenOnly, mv, () => {}, NODES, true); tOld += Date.now() - t;
  await engine.newgame(); t = Date.now();
  const b = await analyze(engine, mv, () => {}, NODES, true); const dt = Date.now() - t; tNew += dt;
  let dp = 0, dc = 0, dx = 0;
  a.pos.forEach((p, i) => { if (p.cp !== b.pos[i].cp) dp++; });
  a.moves.forEach((r, i) => { if (r.cls !== b.moves[i].cls) dc++; if ((r.text || "") !== (b.moves[i].text || "")) dx++; });
  // erste abweichende Stellung: gab es bis dahin eine Stellungswiederholung (seit dem letzten Bauernzug/Schlag)?
  const first = a.pos.findIndex((p, i) => p.cp !== b.pos[i].cp);
  let rep = null;
  if (first >= 0) {
    const bb = new Board(), seen = [bb.fen().split(" ").slice(0, 4).join(" ")];
    for (let i = 0; i < first; i++) {
      bb.push_uci(mv[i]); const k = bb.fen().split(" ").slice(0, 4).join(" ");
      if (bb.fen().split(" ")[4] === "0") seen.length = 0;
      if (seen.includes(k) && rep === null) rep = i + 1;
      seen.push(k);
    }
  }
  diffPos += dp; diffCls += dc; diffText += dx; total += mv.length;
  rows.push({ partie: gi, halbzuege: mv.length, ms: dt, ms_je_halbzug: Math.round(dt / mv.length), bewertung_anders: dp, klasse_anders: dc, erklaerung_anders: dx, erste_abweichung: first, wiederholung_ab: rep });
  console.error(JSON.stringify(rows[rows.length - 1]));
}
proc.kill();
console.log(JSON.stringify({ partien: games.length, halbzuege: total, bewertung_anders: diffPos, klasse_anders: diffCls, erklaerung_anders: diffText,
  analyse_s_alt: Math.round(tOld / 1000), analyse_s_neu: Math.round(tNew / 1000), ms_je_halbzug_neu: Math.round(tNew / total) }));
