// Phase J (Stellungsfehler, 15.12.): Ergänzt einen Prüfer-Datensatz um die Bewertungsteile von Stockfish 11.
// Stockfish 11 hat noch die klassische Bewertung und zerlegt sie in Teile (Königssicherheit, Mobilität, Bauern, Freibauern, Raum,
// Drohungen ...). Verglichen werden die ruhigen Endstellungen der Stockfish-16-Varianten (Feld sf): beste Variante gegen
// Partiezug + Antwort. Ergebnis je Fehler: Feld sf11 = { Term: Unterschied in Bauern aus Sicht des Ziehenden } (negativ = schlechter
// nach dem Partiezug), dazu eq (gleiches Material am Ende beider Varianten).
// Stockfish 11 bauen: git clone --depth 1 --branch sf_11 https://github.com/official-stockfish/Stockfish.git && cd Stockfish/src && make build ARCH=x86-64-modern
// Aufruf: node tests/werkzeuge/stellung-daten.mjs <daten.json> <stockfish11> [<ausgabe.json>=daten.json]
import fs from "fs";
import { spawn } from "child_process";
import readline from "readline";
import { Board, Move } from "../../js/pc.js";
import { settle, _pruef } from "../../js/explain.js";

const [file, bin, outFile = file] = process.argv.slice(2);
const data = JSON.parse(fs.readFileSync(file, "utf8"));
const TERMS = ["Material", "Imbalance", "Pawns", "Knights", "Bishops", "Rooks", "Queens", "Mobility", "King safety", "Threats", "Passed", "Space", "Initiative"];
const NPM = { n: 781, b: 825, r: 1276, q: 2538 };
const N = 13;

const sf = spawn(bin, [], { stdio: ["pipe", "pipe", "inherit"] });
const rl = readline.createInterface({ input: sf.stdout });
let waiting = null, buf = [];
rl.on("line", l => { buf.push(l); if (l.startsWith("readyok") && waiting) { const w = waiting; waiting = null; w(buf); buf = []; } });
const ask = cmd => new Promise(res => { waiting = res; sf.stdin.write(cmd + "\nisready\n"); });

// Phase wie Stockfish 11 (Mittelspiel/Endspiel-Mischung nach Figurenmaterial)
function phase(fen) {
  let npm = 0;
  for (const ch of fen.split(" ")[0]) npm += NPM[ch.toLowerCase()] || 0;
  return (Math.max(3915, Math.min(15258, npm)) - 3915) * 128 / (15258 - 3915);
}
async function terms(fen) {
  const lines = await ask(`position fen ${fen}\neval`), ph = phase(fen), out = {};
  for (const l of lines) {
    const m = l.match(/^\s*([A-Za-z ]+?)\s*\|.*\|\s*(-?[\d.]+|----)\s+(-?[\d.]+|----)\s*$/);
    if (m && TERMS.includes(m[1]) && m[2] !== "----") out[m[1]] = (+m[2] * ph + +m[3] * (128 - ph)) / 128;
    const t = l.match(/^Total evaluation: (-?[\d.]+)/);
    if (t) out.Total = +t[1];
  }
  return out.Total === undefined ? null : out;   // im Schach gibt Stockfish 11 keine Bewertung aus
}
const play = (b, u) => { const c = b.copy(false); for (const x of u) c.push(Move.from_uci(x)); return c; };

let n = 0;
for (const e of data) {
  delete e.sf11;
  if (!e.sf || !e.sf.b?.[0] || !e.sf.a?.[0]) continue;
  const b = new Board(e.fen), a = b.copy(false); a.push(Move.from_uci(e.uci));
  let LB = settle(b, e.sf.b[0].pv, N - 1), LP = [e.uci, ...settle(a, e.sf.a[0].pv, N - 1)];
  // gleiche Seite am Zug in beiden Endstellungen
  if ((LB.length - LP.length) % 2) { if (LB.length > LP.length) LB = LB.slice(0, -1); else LP = LP.slice(0, -1); }
  const tB = await terms(play(b, LB).fen()), tP = await terms(play(b, LP).fen());
  if (!tB || !tP) continue;
  const s = b.turn ? 1 : -1, d = {};
  for (const t of [...TERMS, "Total"]) d[t] = Math.round(100 * s * ((tP[t] || 0) - (tB[t] || 0))) / 100;
  e.sf11 = { d, eq: _pruef.net(b, LB, N) === _pruef.net(b, LP, N) };
  n++;
}
sf.stdin.write("quit\n");
fs.writeFileSync(outFile, JSON.stringify(data));
console.log(`${n} von ${data.length} Fehlern mit Stockfish-11-Bewertungsteilen`);
