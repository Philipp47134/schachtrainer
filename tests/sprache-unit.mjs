// Unit-Test: gesprochene Feldnamen (Spracherkennung Deutsch) -> Felder. Aufruf: node tests/sprache-unit.mjs
import { lastSquare, squaresIn } from "../js/sprache.js";
let fail = 0;
const CASES = [
  ["e4", "e4"], ["E4", "e4"], ["e 4", "e4"], ["E vier", "e4"], ["Ehe vier", "e4"], ["evier", "e4"], ["E-4", "e4"],
  ["a acht", "a8"], ["A8", "a8"], ["ah acht", "a8"], ["aacht", "a8"],
  ["B5", "b5"], ["be fünf", "b5"], ["Bee 5", "b5"], ["bevier", "b4"],
  ["C3", "c3"], ["Zeh drei", "c3"], ["zeh 3", "c3"], ["tse drei", "c3"], ["Ce 7", "c7"],
  ["D1", "d1"], ["de eins", "d1"], ["Deh eins", "d1"], ["d zwo", "d2"],
  ["eff sechs", "f6"], ["F6", "f6"], ["ef 2", "f2"],
  ["ge sieben", "g7"], ["G7", "g7"], ["Geh 5", "g5"],
  ["Ha acht", "h8"], ["H1", "h1"], ["hacht", "h8"], ["ha eins", "h1"], ["H 2", "h2"],
  ["äh e4", "e4"], ["c4 nein e4", "e4"], ["Feld d5", "d5"],
  ["hallo", null], ["", null], ["i5", null], ["e9", null], ["e 45", null],
];
for (const [t, want] of CASES) {
  const got = lastSquare(t);
  if (got !== want) { fail++; console.log("FEHLER:", JSON.stringify(t), "->", got, "erwartet", want, squaresIn(t)); }
}
console.log(fail ? `${fail} von ${CASES.length} falsch` : `alle ${CASES.length} ok`);
process.exit(fail ? 1 : 0);
