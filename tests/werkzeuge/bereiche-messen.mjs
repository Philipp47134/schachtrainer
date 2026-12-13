// Phase C: Vorher/Nachher-Messung der Bereiche Schwaechenprofil, Taktikstatistik, "Warum verloren?" und
// Verspielte Gewinne auf gespeicherten Analysen (ohne Engine).
// Aufruf: node tests/werkzeuge/bereiche-messen.mjs <ordner mit import_analysis*.json> <ausgabe.json>
// Die Analysen enthalten keine Partiedaten (Farbe, Ergebnis, PGN). Deshalb wird jede Partie zweimal gerechnet,
// einmal aus Sicht von Weiss und einmal aus Sicht von Schwarz, jeweils als verlorene Partie ohne Uhren.
import fs from "fs";
import path from "path";
import * as weakness from "../../js/weakness.js";
import * as tactics from "../../js/tactics.js";
import { whyLost } from "../../js/whylost.js";
import * as collapse from "../../js/collapse.js";

const [dir, outFile] = process.argv.slice(2);
const games = [];
for (const f of fs.readdirSync(dir).filter(f => /^import_analysis.*\.json$/.test(f)).sort())
  for (const [id, a] of Object.entries(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")))) games.push([id, a]);
const out = { games: games.length, themes: {}, tactics: {}, why: {}, collapse: {} };
const prof = [], tac = [], col = [];
for (const [id, a] of games) {
  const moves = a.moves.map(m => m.uci);
  for (const white of [true, false]) {
    const th = weakness.game_themes(moves, a, white, null);
    out.themes[id + (white ? ":w" : ":b")] = th.errors.filter(e => e.me).map(e => `${e.ply}:${e.themes.join(",")}`);
    prof.push([id, th]);
    const g = { id, moves, me_white: white, result: white ? "0-1" : "1-0", pgn: null, time_class: "rapid", end_time: 0, white: "w", black: "b" };
    const w = whyLost(g, a, th);
    out.why[id + (white ? ":w" : ":b")] = w ? { turn: w.turn, points: w.points } : null;
    // verspielte Gewinne: als Niederlage und als Remis
    for (const result of [white ? "0-1" : "1-0", "1/2-1/2"]) {
      const c = collapse.one_game({ ...g, result, analysis: a, themes: th });
      col.push(c);
      out.collapse[id + (white ? ":w" : ":b") + result] = c.turn ? { ply: c.turn.ply, phase: c.turn.phase } : null;
    }
  }
  const ev = tactics.game_events(moves, a);
  out.tactics[id] = ev.ev.map(e => `${e.ply}:${e.types.join(",")}:${e.found ? 1 : 0}`);
  tac.push([id, true, ev]);
}
out.profile = weakness.profile(prof, {}).themes.map(t => [t.id, t.count, Math.round(t.loss * 1000) / 1000]);
out.phases = weakness.profile(prof, {}).phases;
out.tacsum = tactics.summarize(tac).types.map(t => [t.id, t.me]);
const cs = collapse.summarize(col);
out.colsum = { winning: cs.winning, thrown: cs.thrown, turns: cs.turns, phase: cs.phase, themes: cs.themes, tag: cs.tag };
fs.writeFileSync(outFile, JSON.stringify(out));
console.log("Partien", games.length, "Profil", JSON.stringify(out.profile), "Phasen", JSON.stringify(out.phases));
console.log("Taktik", JSON.stringify(out.tacsum));
console.log("Verspielt", JSON.stringify(out.colsum));
