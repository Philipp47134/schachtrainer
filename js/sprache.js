// Gesprochene Feldnamen (Spracherkennung, Deutsch) in Felder wie "e4" übersetzen.
// Die Erkennung liefert je nach Gerät "E4", "e 4", "E vier", "Ehe vier", "Zeh 5", "Ha acht", "B-Vier" usw.
// squaresIn(text) gibt alle erkannten Felder in der Reihenfolge zurück, lastSquare(text) das zuletzt gesagte.

// Zahlwörter (längere zuerst, "eins" vor "ein")
const NUMS = [["sieben", 7], ["siebn", 7], ["sechs", 6], ["sex", 6], ["fuenf", 5], ["funf", 5], ["fünf", 5], ["vier", 4], ["fier", 4],
  ["drei", 3], ["zwei", 2], ["zwo", 2], ["acht", 8], ["eins", 1], ["ein", 1]];
// Gesprochene Buchstaben -> Linie. Mehrere Schreibweisen, wie sie die Erkennung ausgibt.
const LETTERS = {
  a: ["a", "ah", "aa", "aah"],
  b: ["b", "be", "beh", "bee", "bä"],
  c: ["c", "ce", "cee", "ceh", "zeh", "ze", "zee", "tse", "tze", "see", "zä"],
  d: ["d", "de", "deh", "dee", "dä", "te", "the"],
  e: ["e", "eh", "ee", "ehe", "ä"],
  f: ["f", "ef", "eff", "ev"],
  g: ["g", "ge", "geh", "gee", "gä"],
  h: ["h", "ha", "hah", "haa", "hat"],
};
const WORD = {};
for (const [f, ws] of Object.entries(LETTERS)) for (const w of ws) WORD[w] = f;
const ALT = Object.keys(WORD).sort((a, b) => b.length - a.length).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
// Buchstabe (als eigenes Wort oder direkt vor der Zahl), dann Zahl 1-8
const RE = new RegExp(`(?:^|[^a-zäöüß])(${ALT})\\s*-?\\s*([1-8])(?![0-9])`, "g");

export function normalize(text) {
  let s = String(text || "").toLowerCase().replace(/[.,!?;:"'„“]/g, " ");
  s = s.normalize("NFC");
  // Zahlwörter -> Ziffern (auch zusammengeschrieben: "evier", "hacht", "zehfünf")
  for (const [w, n] of NUMS) s = s.replaceAll(w, " " + n + " ");
  return s.replace(/\s+/g, " ").trim();
}
export function squaresIn(text) {
  const s = normalize(text), out = [];
  // Ziffern direkt hinter Buchstaben ohne Leerzeichen: "e4" bleibt, "e 4" ebenso
  for (const m of s.replace(/(\d)(?=[a-zäöü])/g, "$1 ").matchAll(RE)) out.push(WORD[m[1]] + m[2]);
  return out;
}
export const lastSquare = text => squaresIn(text).at(-1) || null;
