// Phase J1: Blindsatz C bauen – 100 eigene Fehler aus Partien, die in keinem anderen Testsatz vorkommen
// (nicht in gold, kontrolle, pruefung-100, pruefung-100b und nicht unter den 366 bisher ausgewerteten Partien).
// Die Partien werden hier frisch mit der App-Engine (Stockfish 19 lite) analysiert, wie in der App,
// danach Nachanalyse (deepen) und eine Gegenprobe mit Stockfish 16 (/usr/games/stockfish, falls vorhanden).
// Aufruf: node tests/werkzeuge/satz-c.mjs <Ordner mit chess.com-Monatsarchiven *.json> [Partien-ids-Datei]
// Ergebnis: tests/pruefung-100c.json. Die Texte werden NICHT ausgegeben (Blindsatz: erst in J9 lesen und bewerten).
import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { fileURLToPath } from "url";
import { Board, Move } from "../../js/pc.js";
import { Engine } from "../../js/engine.js";
import { analyze, deepen } from "../../js/analysis.js";
import { explainFull, explainText } from "../../js/explain.js";
import { splitPgn, gameFromPgn } from "../../js/pgn.js";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, "..", "..");
const ME = "mrpi314159265358";
const dir = process.argv[2];
const known = new Set();
for (const f of ["gold.json", "kontrolle.json"]) for (const g of JSON.parse(fs.readFileSync(path.join(root, "tests", f), "utf8"))) known.add(g.game);
for (const f of ["pruefung-100.json", "pruefung-100b.json"]) for (const g of JSON.parse(fs.readFileSync(path.join(root, "tests", f), "utf8"))) known.add(g.gid);
if (process.argv[3]) for (const id of JSON.parse(fs.readFileSync(process.argv[3], "utf8"))) known.add(id);

// Kandidaten-Partien: normale Regeln, Rapid/Blitz, gegen Menschen (Archiv enthält keine Computerpartien), mind. 20 Züge
let games = [];
for (const f of fs.readdirSync(dir).filter(f => /^\d{4}_\d{2}\.json$/.test(f))) {
  for (const g of JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")).games) {
    if (g.rules !== "chess" || !["rapid", "blitz"].includes(g.time_class) || known.has(g.uuid) || !g.pgn) continue;
    const r = gameFromPgn(splitPgn(g.pgn)[0], { names: [ME] });
    if (!r.game || r.game.moves.length < 40) continue;
    games.push({ gid: g.uuid, me_white: r.game.me_white, moves: r.game.moves, tc: g.time_class });
  }
}
// feste Zufallsreihenfolge (Seed), damit der Satz nachvollziehbar ist
let seed = 20261214; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
games = games.map(g => [rnd(), g]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
console.error(`${games.length} unbenutzte Partien`);

function start(cmd, args) {
  const proc = spawn(cmd, args);
  let buf = "", cb = null;
  proc.stdout.on("data", d => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (cb && l) cb(l); } });
  return { proc, engine: new Engine({ send: c => proc.stdin.write(c + "\n"), onLine: f => { cb = f; } }) };
}
const app = start(process.execPath, [path.join(root, "lib", "stockfish-19-lite-single.js")]);
const sf16 = fs.existsSync("/usr/games/stockfish") ? start("/usr/games/stockfish", []) : null;
if (sf16) { await sf16.engine.newgame?.(); }

// Ziel-Mischung wie Satz A: 49 Patzer, 40 Fehler, 11 verpasst; höchstens 2 je Partie
const want = { blunder: 49, mistake: 40, miss: 11 }, have = { blunder: 0, mistake: 0, miss: 0 };
const out = [];
const sanLine = (b, pv, n = 12) => {
  const c = b.copy(false), o = [];
  for (let i = 0; i < Math.min(n, pv.length); i++) {
    const m = Move.from_uci(pv[i]), num = c.fullmove_number, white = c.turn;
    if (!c.is_legal(m)) break;
    c.push(m);
    o.push(white ? `${num}. ${c.last_san}` : i === 0 ? `${num}... ${c.last_san}` : c.last_san);
  }
  return o.join(" ");
};
const fmt = (l, s) => l.mate != null ? (l.mate * s > 0 ? "M" : "-M") + Math.abs(l.mate) : ((l.cp * s >= 0 ? "+" : "") + (l.cp * s / 100).toFixed(2));
let n = 0;
for (const g of games) {
  if (out.length >= 100) break;
  await app.engine.newgame();
  const res = await analyze(app.engine, g.moves, () => {}, undefined, "off");
  const b = new Board(); const picks = [];
  for (let i = 0; i < g.moves.length; i++) {
    const row = res.moves[i], mine = (i % 2 === 0) === !!g.me_white;
    if (mine && want[row.cls] && have[row.cls] < want[row.cls] && row.best) picks.push(i);
    b.push(Move.from_uci(g.moves[i]));
  }
  // zufällig bis zu 2 Fehler je Partie
  const chosen = picks.map(i => [rnd(), i]).sort((a, b) => a[0] - b[0]).slice(0, 2).map(x => x[1]).sort((a, b) => a - b);
  const mem = new Map();
  const c = new Board();
  for (let i = 0; i < g.moves.length && out.length < 100; i++) {
    if (chosen.includes(i) && have[res.moves[i].cls] < want[res.moves[i].cls]) {
      const row = res.moves[i], m = Move.from_uci(g.moves[i]), p = res.pos[i], q = res.pos[i + 1];
      await app.engine.newgame();
      const deep = await deepen(app.engine, c, m, p);
      const r = explainFull(c, m, p, q, row.cls, true, deep, mem);
      const e = { nr: out.length + 1, gid: g.gid, ply: i, phase: i < 20 ? "Eröffnung" : null, fen: c.fen(), uci: g.moves[i], san: row.san, cls: row.cls, p, q, deep,
        app_vorher: { tag: r.tag, text: explainText(r), tip: r.tip, sure: r.sure, side: r.side } };
      if (sf16) {
        const s = c.turn ? 1 : -1;
        const lb = await sf16.engine.analyse(c.fen(), [], { movetime: 1000 }, 3);
        const a = c.copy(false); a.push(m);
        const la = a.is_game_over() ? [] : await sf16.engine.analyse(a.fen(), [], { movetime: 1000 }, 1);
        e.stockfish = { before: lb[0] ? fmt(lb[0], 1) : "?", alts: lb.map(l => [sanLine(c, l.pv, 1), fmt(l, 1)]),
          best: lb[0] ? sanLine(c, lb[0].pv) : "", after: la[0] ? fmt(la[0], -1) : "Ende", ref: la[0] ? sanLine(a, la[0].pv) : "" };
      }
      out.push(e); have[row.cls]++;
    }
    c.push(Move.from_uci(g.moves[i]));
  }
  n++;
  console.error(`${n} Partien, ${out.length} Fehler (${JSON.stringify(have)})`);
}
// Spielphase grob: Eröffnung bis Zug 10, Endspiel wenig Material, sonst Mittelspiel
for (const e of out) {
  if (e.phase) continue;
  const pieces = e.fen.split(" ")[0].replace(/[^qrbnQRBN]/g, "").length;
  e.phase = pieces <= 6 ? "Endspiel" : "Mittelspiel";
}
app.proc.kill(); if (sf16) sf16.proc.kill();
fs.writeFileSync(path.join(root, "tests", "pruefung-100c.json"), JSON.stringify(out));
console.log(`${out.length} Fehler aus ${new Set(out.map(e => e.gid)).size} Partien gespeichert (Texte nicht ausgegeben).`);
