// Kompaktes Analyse-Format fuer den Abgleich (js/kompakt.js): verlustfrei und kleiner?
// Aufruf: node tests/kompakt.mjs   (Daten: tests/kompakt-partien.json, erzeugt mit tests/werkzeuge/kompakt-daten.mjs)
import fs from "fs";
import path from "path";
import { gzipSync } from "zlib";
import { fileURLToPath } from "url";
import { pack, unpack, essential, same } from "../js/kompakt.js";
import { Backend } from "../js/backend.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(fs.readFileSync(path.join(here, "kompakt-partien.json"), "utf8"));
const fresh = (g, a) => Backend.prototype.fresh.call({}, g, a);
const texts = a => a.moves.map(m => [m.tag, m.text, m.tip]);
let fail = 0, raw = 0, small = 0, rawZ = 0, smallZ = 0;
const ok = (cond, msg) => { if (!cond) { fail++; console.log("FEHLER:", msg); } };
for (const g of data) {
  const a = JSON.parse(JSON.stringify(g.analysis));
  const c = pack(a);
  ok(c, `${g.id}: pack liefert null`);
  if (!c) continue;
  const back = unpack(JSON.parse(JSON.stringify(c)));   // wie nach dem Weg ueber den Server
  ok(same(back, essential(a)), `${g.id}: unpack weicht ab`);
  // Texte: das andere Geraet rechnet sie mit backend.fresh -> muss genau das zeigen, was dieses Geraet zeigt
  const mine = fresh(g, JSON.parse(JSON.stringify(a))), other = fresh(g, back);
  ok(JSON.stringify(texts(mine)) === JSON.stringify(texts(other)), `${g.id}: Erklärungen nach fresh verschieden`);
  ok(same(essential(other), essential(mine)), `${g.id}: nach fresh verschieden`);
  const s1 = JSON.stringify(a), s2 = JSON.stringify(c);
  raw += s1.length; small += s2.length; rawZ += gzipSync(s1).length; smallZ += gzipSync(s2).length;
}
// Absicherung: Analysen, die nicht passen, werden nicht kompakt gesendet (dann altes Format)
ok(pack({ moves: [{ uci: "e2e4", san: "e4", cls: "best", loss: 0 }] }) === null, "ohne Bewertungen muss pack null liefern");
const odd = JSON.parse(JSON.stringify(data[0].analysis)); odd.moves[3].neu = 1;
ok(pack(odd) === null, "unbekanntes Feld muss pack null liefern");
const wrong = JSON.parse(JSON.stringify(data[0].analysis)); wrong.moves[5].best = "a2a3"; wrong.moves[5].san = "x";
ok(pack(wrong) === null, "abweichender Zugname muss pack null liefern");
const kb = x => (x / 1024).toFixed(1) + " KB";
console.log(`${data.length} Partien. Je Analyse im Schnitt: vorher ${kb(raw / data.length)} (gepackt ${kb(rawZ / data.length)}), ` +
  `nachher ${kb(small / data.length)} (gepackt ${kb(smallZ / data.length)}). Ersparnis ${Math.round((1 - small / raw) * 100)} % roh, ${Math.round((1 - smallZ / rawZ) * 100)} % gepackt.`);
console.log(fail ? `${fail} Fehler` : "Alles richtig.");
process.exit(fail ? 1 : 0);
