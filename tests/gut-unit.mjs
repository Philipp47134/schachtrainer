// Phase B6/B8: Begruendung guter Zuege (js/gut.js) und Textgedaechtnis der Lerntipps (explain.js tipFor mit mem).
// Faelle aus echten Partien (tests/gut-faelle.json: Stellung, Zug, Bewertung vor/nach aus der Analyse). Aufruf: node tests/gut-unit.mjs
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Board } from "../js/pc.js";
import { goodText } from "../js/gut.js";
import { tipFor, TIPS } from "../js/explain.js";
const here = path.dirname(fileURLToPath(import.meta.url));
const F = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(here, "gut-faelle.json"), "utf8")).map(x => [x.id, x]));
let ok = 0, fail = 0;
const t = (name, c, info = "") => { if (c) ok++; else { fail++; console.log("FEHLER:", name, info); } };
const G = id => { const x = F[id]; return goodText(new Board(x.fen), x.uci, x.p, x.q, x.cls); };

// !! Opfer angenommen, Material bleibt weg: Bilanz und Bewertung aus Sicht der ziehenden Seite
let s = G("1bb778ad");
t("Opfer: Springer c3 genannt", /Opfer: Der Springer auf c3/.test(s), s);
t("Opfer: Bilanz ein Bauer, Sicht von Schwarz", /einen Bauern/.test(s) && /aus Sicht von Schwarz/.test(s), s);
// !! Opfer nicht angenommen
s = G("51b7762e");
t("Opfer abgelehnt wird gesagt", /nimmt der Gegner nicht an/.test(s) && !/kommt das Material zurück/.test(s), s);
// !! nach alter Regel mit dem Koenig: kein Opfer (is_sac schliesst den Koenig aus)
s = G("fb32610e");
t("Königszug ist kein Opfer", !/Opfer/.test(s), s);
// ! Gabel + Vergleich mit dem zweitbesten Zug
s = G("6dd30650");
t("! nennt Gabel", /Gabel/.test(s), s);
t("! einziger guter Zug mit beiden Bewertungen", /einzige gute Zug/.test(s) && /−0,1/.test(s) && /−3,4/.test(s), s);
// ! Matt
s = G("ef8299ca");
t("! Matt", /setzt matt/.test(s) && /einzige Zug, der zum Matt führt/.test(s), s);
// bester Zug mit konkretem Motiv
t("bester Zug gewinnt Bauern", /gewinnt einen Bauern/.test(G("9d8b1726")), G("9d8b1726"));
t("bester Zug gewinnt Läufer + Vergleich", /gewinnt den Läufer auf c6/.test(G("0baf746b")) && /zweitbeste/.test(G("0baf746b")), G("0baf746b"));
// nur bester Zug der Partie, sonst leer
const x = F["9d8b1726"];
t("anderer Zug als der beste: leer", goodText(new Board(x.fen), "b1c3", x.p, x.q, "best") === "");
t("Fehlerklasse: leer", goodText(new Board(x.fen), x.uci, x.p, x.q, "mistake") === "");

// Textgedaechtnis: derselbe Fehlertyp zweimal in einer Partie -> verschiedene Lerntipps, solange es Varianten gibt
const tag = Object.keys(TIPS).find(k => TIPS[k].length >= 2), ctx = { sq: "e4", piece: "den Springer", pieceAcc: "den Springer auf e4", threat: "Dxh7" };
const mem = new Map(), a1 = tipFor(tag, ctx, "k1", mem), a2 = tipFor(tag, ctx, "k1", mem);
t("Gedächtnis: zweiter Tipp anders", a1 !== a2, tag);
t("ohne Gedächtnis wie bisher (gleich)", tipFor(tag, ctx, "k1") === tipFor(tag, ctx, "k1"));
const n = TIPS[tag].length, seen = new Set();
const m2 = new Map(); for (let i = 0; i < n; i++) seen.add(tipFor(tag, ctx, "k1", m2));
t("Gedächtnis: alle Varianten, bevor sich eine wiederholt", seen.size === n, `${seen.size}/${n}`);

console.log(`${ok} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
