// Einzeltests für js/ki.js (KI-Erklärungen mit Claude Haiku 5.5): Faktenblatt und Prüfschritt.
// Aufruf: node tests/ki-unit.mjs [import_analysis*.json ...] [--ki ki.json]
// Mit Analysen: Faktenblatt für alle 100 Fälle aus Satz A bauen und die Probetexte vom 15.12. (ki.json) prüfen lassen.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { fakten, pruefe, costOf, evalDe, _userText } from "../js/ki.js";
const here = path.dirname(fileURLToPath(import.meta.url));
let ok = 0, bad = 0;
const check = (name, cond, info = "") => { if (cond) ok++; else { bad++; console.log("FEHLER:", name, info); } };

// Kleines Beispiel: 1. e4 e5 2. Sf3 Sc6 3. Lc4 Sd4?? (Fehler von Schwarz), beste Antwort 4. Sxe5
const moves = ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "c6d4"];
const pos = [];
for (let i = 0; i <= 6; i++) pos.push({ cp: 30, mate: null, pv: [] });
pos[5] = { cp: 40, mate: null, pv: ["g8f6", "d2d3"] };
pos[6] = { cp: 150, mate: null, pv: ["f3e5", "d8g5", "e5f7"] };
const row = { uci: "c6d4", cls: "mistake", best: "g8f6", tag: "Bauer verloren", text: "…" };
const { f, check: c } = fakten(moves, 5, row, pos);
check("Spieler Schwarz", f.ich === "Schwarz", f.ich);
check("gespielter Zug deutsch", f.zug === "Sd4", f.zug);
check("Bewertung aus Spielersicht", f.bew_nachher === "−1,5" && f.bew_vorher === "−0,4", f.bew_vorher + " " + f.bew_nachher);
check("Widerlegung mit Zugnummer", f.widerlegung.startsWith("4. Sxe5"), f.widerlegung);
check("Schlag in Widerlegung", f.widerlegung_schlaege.some(s => s === "Sxe5 schlägt Bauer e5"), JSON.stringify(f.widerlegung_schlaege));
check("Faktenblatt-Text enthält Widerlegung", _userText(f).includes("Widerlegung"));
check("richtiger Text besteht", pruefe("Sd4 lässt den Bauern auf e5 ohne Deckung: Sxe5, und der Springer auf e5 greift f7 an. Besser war Sf6. Merke: Erst Bauern decken.", c).length === 0,
  JSON.stringify(pruefe("Sd4 lässt den Bauern auf e5 ohne Deckung: Sxe5, und der Springer auf e5 greift f7 an. Besser war Sf6. Merke: Erst Bauern decken.", c)));
check("erfundene Figur fällt auf", pruefe("Dein Läufer auf e5 hängt.", c).length === 1);
check("falsche Farbe fällt auf", pruefe("Der weiße Springer auf c6 steht gut.", c).length === 1);
check("richtige Farbe besteht", pruefe("Der schwarze Springer auf c6 steht gut.", c).length === 0);
check("erfundener Zug fällt auf", pruefe("Besser war Lb4.", c).length === 1);
check("Rochade ohne Variante fällt auf", pruefe("Besser war 0-0.", c).length === 1);
check("Bauernschlag geprüft", pruefe("Nach exd4 ist alles gut.", c).length === 1);
check("Feldname allein ist kein Zug", pruefe("Das Feld f7 ist schwach.", c).length === 0);
check("falsche Bewertung fällt auf", pruefe("Jetzt steht es +3,0.", c).length === 1);
check("richtige Bewertung besteht", pruefe("Die Bewertung fällt auf −1,5.", c).length === 0);
check("Matt erfunden", pruefe("Das ist Matt in 2.", c).length === 1);
check("Matt-Bewertung", evalDe({ cp: 0, mate: -3 }, false) === "Matt in 3 für dich");
check("Kosten Haiku 5.5", Math.abs(costOf({ input_tokens: 1e6, output_tokens: 1e6 }) - 0.6) < 1e-9);

// Satz A: Probetexte vom 15.12. gegen die Fakten der App prüfen (zeigt, wie oft der Prüfer anschlägt)
const args = process.argv.slice(2), kiAt = args.indexOf("--ki");
const kiFile = kiAt >= 0 ? args[kiAt + 1] : null, files = args.filter((a, i) => a !== "--ki" && i !== kiAt + 1);
if (files.length) {
  const all = {};
  for (const fl of files) Object.assign(all, JSON.parse(fs.readFileSync(fl, "utf8")));
  const A = JSON.parse(fs.readFileSync(path.join(here, "pruefung-100.json"), "utf8"));
  const KI = kiFile ? JSON.parse(fs.readFileSync(kiFile, "utf8")) : {};
  let n = 0, flagged = 0, tokens = 0;
  for (const x of A) {
    const an = all[x.gid];
    if (!an) continue;
    const i = +x.ply, r = an.moves[i];
    let res;
    try { res = fakten(an.moves.map(m => m.uci), i, r, an.pos); } catch (e) { check(`Fakten #${x.nr}`, false, e.message); continue; }
    n++;
    tokens += (_userText(res.f).length + 1400) / 3.2;
    check(`#${x.nr} gespielter Zug`, res.f.zug === x.san, res.f.zug + " / " + x.san);
    const t = KI[x.nr];
    if (t) { const b = pruefe(t, res.check); if (b.length) { flagged++; console.log(`  #${x.nr}: ${b.join("; ")}`); } }
  }
  console.log(`Satz A: ${n} Faktenblätter, ca. ${Math.round(tokens / Math.max(1, n))} Eingabe-Token je Fehler (geschätzt)${kiFile ? `, Prüfer schlägt bei ${flagged} Probetexten an` : ""}`);
}
console.log(`${ok} ok, ${bad} Fehler`);
process.exitCode = bad ? 1 : 0;
