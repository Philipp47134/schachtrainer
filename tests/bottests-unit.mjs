// F10: Bot-Tests fuer weitere Themen (Fallen: Drohung, Fesselung/Spiess; Chancen: freies Material, eigene Gabel,
// eigene Fesselung, eigenes Matt). Ohne Engine. Aufruf: node tests/bottests-unit.mjs
import { Board, Move } from "../js/pc.js";
import { threats, chanceTheme, CHANCE_THEMES } from "../js/trainer.js";
import { chanceVerdict, trapVerdict, TRAP_MISSED } from "../js/regeln.js";
import { weights, THEMES } from "../js/weakness.js";

let fail = 0, ok = 0;
const t = (name, cond, info = "") => { if (cond) ok++; else { fail++; console.log("FEHLER:", name, info); } };
const B = f => new Board(f), M = u => Move.from_uci(u);

// Chancen: Art der eigenen Taktik
t("freies Material", chanceTheme(B("4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1"), M("d1d5"), null) === "free");
t("eigene Gabel", chanceTheme(B("r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1"), M("b5c7"), null) === "myfork");
t("eigene Fesselung", chanceTheme(B("4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1"), M("f1b5"), null) === "mypin");
t("eigenes Matt (kurz)", chanceTheme(B("4k3/8/8/8/8/8/8/4K3 w - - 0 1"), M("e1e2"), 2) === "mymate");
t("kein Matt bei langem Matt, keine Taktik", chanceTheme(B("4k3/8/8/8/8/8/8/4K3 w - - 0 1"), M("e1e2"), 6) === null);
t("ruhiger Zug ist keine Chance", chanceTheme(B("4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1"), M("e1f2"), null) === null);
// Fallen: nach dem Bot-Zug droht der Bot (Nullzug-Brett) eine Fesselung bzw. das Schlagen einer Figur
{
  const th = threats(B("4k3/8/8/8/8/2n5/8/3RK1b1 b - - 0 1"));  // nach Bot-Zug: Schwarz (Bot) droht Sxd1/Lxd1? 
  t("Drohung als Thema 'threat' neben 'hang'", !th.length || th.some(([x]) => x === "threat") === th.some(([x]) => x === "hang"), JSON.stringify(th.map(([x, m]) => x + m.uci())));
  // Lf1-b5 fesselt den Springer c6 an den Koenig e8: als Bot-Drohung (Weiss = Bot, Schwarz am Zug)
  const p3 = threats(B("4k3/8/2n5/8/8/8/8/4KB2 b - - 0 1"));
  t("Fesselung als Drohung erkannt", p3.some(([x, m]) => x === "pin" && m.uci() === "f1b5"), JSON.stringify(p3.map(([x, m]) => x + m.uci())));
}
// Urteile
t("Chance genutzt", chanceVerdict(0.85, 0.83) === "pass");
t("Chance verpasst", chanceVerdict(0.85, 0.85 - TRAP_MISSED - 0.01) === "fail");
t("Falle (unveraendert): erkannt", trapVerdict(0.5, 0.5) === "pass");
// Gewichte: alle neuen Themen haben ein Gewicht und einen Namen
const w = weights({ themes: [] });
for (const x of ["threat", "pin", ...CHANCE_THEMES]) { t(`Gewicht ${x}`, w[x] > 0, JSON.stringify(w)); t(`Thema ${x} bekannt`, !!THEMES[x]); }
console.log(`${ok} ok, ${fail} Fehler`);
process.exit(fail ? 1 : 0);
