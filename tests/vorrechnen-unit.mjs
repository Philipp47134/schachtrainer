// Prüft (30.12.): das Vorrechnen (Worker) liefert dieselben Texte wie backend.fresh beim Öffnen einer Partie.
// Aufruf: node tests/vorrechnen-unit.mjs
import fs from "fs";
globalThis.localStorage = { getItem: () => null };
const { Backend } = await import("../js/backend.js"), vor = await import("../js/vorrechnen.js");
const src = JSON.parse(fs.readFileSync(new URL("./kompakt-partien.json", import.meta.url), "utf8"));
let fail = 0;
src.forEach((s, k) => {
  const g = { moves: s.moves, me_white: k % 2 }, a = structuredClone(s.analysis), b = structuredClone(s.analysis);
  delete a.xv;
  Backend.prototype.fresh.call({}, g, a);
  for (const { i, set: { good, ...rest } } of vor.job({ g, a: structuredClone(b), kinds: ["texts"] }).texts) { Object.assign(b.moves[i], rest); if (good) b.moves[i].good = good; else delete b.moves[i].good; }
  const canon = m => JSON.stringify(Object.entries(m).sort((x, y) => x[0] < y[0] ? -1 : 1)), bad = a.moves.filter((m, i) => canon(m) !== canon(b.moves[i])).length;
  console.log((bad ? "FEHLER " : "ok    ") + `Partie ${k + 1}: ${a.moves.length} Züge, ${bad} abweichend`); fail += bad;
});
process.exit(fail ? 1 : 0);
