// Game Rating kalibrieren (Phase F, vorbereitet). Die Stuetzpunkte GR_POINTS und GR_BLUNDER in js/ui/partien.js sind vorlaeufig.
// Sobald echte Paare aus chess.com Game Review vorliegen, rechnet dieses Skript daraus neue Werte aus.
// Es aendert js/ui/partien.js NICHT, sondern zeigt nur Vorschlag und Abweichung (alt gegen neu).
//
// Eingabe: tests/gamerating-paare.json, Liste von Eintraegen (eine Seite einer Partie):
//   { "partie": "https://www.chess.com/game/live/...", "farbe": "w"|"b",
//     "genauigkeit": 78.4,            // Genauigkeit laut chess.com Game Review
//     "game_rating": 1150,            // Game Rating laut chess.com Game Review
//     "patzer": 1, "zuege": 34 }      // grobe Patzer (Patzer + Verpasst) und eigene Zuege, aus der eigenen Analyse
// Aufruf: node tests/werkzeuge/gamerating-kalibrieren.mjs [datei]
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, "..", "..");
const file = process.argv[2] || path.join(root, "tests", "gamerating-paare.json");
if (!fs.existsSync(file)) { console.log(`Keine Paare gefunden (${file}). Vorlage: tests/gamerating-paare.vorlage.json`); process.exit(0); }
const pairs = JSON.parse(fs.readFileSync(file, "utf8")).filter(x => x.genauigkeit != null && x.game_rating != null);
const MIN = 20;
if (pairs.length < MIN) console.log(`Achtung: nur ${pairs.length} Paare (Ziel mindestens ${MIN}). Ergebnis ist noch unsicher.`);
if (pairs.length < 3) process.exit(0);

// Aktuelle Werte aus js/ui/partien.js lesen (dieselbe Formel wie gameRating() dort)
const src = fs.readFileSync(path.join(root, "js/ui/partien.js"), "utf8");
const KN = JSON.parse(src.match(/const GR_POINTS = (\[.*?\]);/)[1]);
const BL0 = +src.match(/const GR_BLUNDER = (\d+)/)[1];
const interp = (pts, acc) => {
  let r = pts[0][1];
  for (let i = 1; i < pts.length; i++) { const [a0, r0] = pts[i - 1], [a1, r1] = pts[i]; if (acc >= a0) r = acc >= a1 ? r1 : r0 + (acc - a0) / (a1 - a0) * (r1 - r0); }
  return r;
};
const excess = x => Math.max(0, (x.patzer || 0) - (x.zuege || 40) / 40);
const rate = (pts, bl, x) => Math.round(Math.max(100, Math.min(3000, interp(pts, x.genauigkeit) - bl * excess(x))) / 25) * 25;
const mae = (pts, bl) => pairs.reduce((a, x) => a + Math.abs(rate(pts, bl, x) - x.game_rating), 0) / pairs.length;

// Anpassung: Koordinatenabstieg auf die Rating-Werte der Stuetzpunkte (Genauigkeiten bleiben), nur Stuetzpunkte mit Daten in der Naehe,
// Werte bleiben monoton steigend. Danach GR_BLUNDER (0..200).
let pts = KN.map(p => [...p]), bl = BL0;
const near = a => pairs.some(x => Math.abs(x.genauigkeit - a) <= 7.5);
for (let round = 0; round < 40; round++) {
  for (let i = 0; i < pts.length; i++) {
    if (!near(pts[i][0])) continue;
    let best = pts[i][1], bestE = mae(pts, bl);
    for (let v = (i ? pts[i - 1][1] : 0); v <= (i < pts.length - 1 ? pts[i + 1][1] : 3000); v += 25) {
      const old = pts[i][1]; pts[i][1] = v; const e = mae(pts, bl); if (e < bestE - 1e-9) { bestE = e; best = v; } pts[i][1] = old;
    }
    pts[i][1] = best;
  }
  let bestB = bl, eB = mae(pts, bl);
  for (let v = 0; v <= 200; v += 5) { const e = mae(pts, v); if (e < eB - 1e-9) { eB = e; bestB = v; } }
  bl = bestB;
}
console.log(`Paare: ${pairs.length}`);
console.log(`Mittlere Abweichung alt: ${mae(KN, BL0).toFixed(0)}  neu: ${mae(pts, bl).toFixed(0)} Rating-Punkte`);
console.log(`Vorschlag fuer js/ui/partien.js:\nconst GR_POINTS = ${JSON.stringify(pts)};\nconst GR_BLUNDER = ${bl};`);
const unsupported = pts.filter(p => !near(p[0])).map(p => p[0]);
if (unsupported.length) console.log(`Ohne Daten (unveraendert): Genauigkeit ${unsupported.join(", ")} %`);
