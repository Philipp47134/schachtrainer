// F7/F8: Aufgabenpruefung mit einer Suche (MultiPV) und mehrzuegige Aufgaben. Ohne echte Engine (Attrappe mit festen Linien).
// Aufruf: node tests/aufgaben-unit.mjs  (Exit-Code 1 bei Fehler)
import { Board } from "../js/pc.js";
import { Backend } from "../js/backend.js";
import * as R from "../js/regeln.js";

let fail = 0, ok = 0;
const t = (name, cond, info = "") => { if (cond) ok++; else { fail++; console.log("FEHLER:", name, info); } };

// 1. Regel: weiter oder nicht?
t("weiter: eindeutig und gewonnen", R.puzzleContinues({ step: 1, find: true, top: 0.9, second: 0.6 }));
t("nicht weiter: Fehler vermeiden", !R.puzzleContinues({ step: 1, find: false, top: 0.9, second: 0.6 }));
t("nicht weiter: zwei gleich gute Zuege", !R.puzzleContinues({ step: 1, find: true, top: 0.9, second: 0.8 }));
t("nicht weiter: nicht mehr klar besser", !R.puzzleContinues({ step: 1, find: true, top: 0.6, second: 0.2 }));
t("nicht weiter: nach 3 Zuegen", !R.puzzleContinues({ step: 3, find: true, top: 0.95, second: 0.5 }));
t("nicht weiter: nur Zurueckschlagen", !R.puzzleContinues({ step: 1, find: true, top: 0.95, second: 0.5, recapture: true }));
t("nicht weiter: nur ein legaler Zug", !R.puzzleContinues({ step: 1, find: true, top: 0.95, second: null, legal: 1 }));
t("weiter: klar gewonnen, Abstand eine Figur", R.puzzleContinues({ step: 1, find: true, top: 0.96, second: 0.88, topCp: 883, secondCp: 531 }));
t("nicht weiter: klar gewonnen, kaum Abstand", !R.puzzleContinues({ step: 1, find: true, top: 0.92, second: 0.92, topCp: 649, secondCp: 648 }));
t("weiter: Mattfuehrung", R.puzzleContinues({ step: 2, find: true, top: 1, second: 1, mate: 2 }));

// 2. Pruefung mit Attrappe: Linien je Stellung (Schluessel = Zugfolge) und searchmoves
function fake(table) {
  const calls = [];
  return { calls, analyse: async (fen, moves, lim, multipv, sm) => {
    const key = moves.join(" ") + (sm ? " |" + sm.join(",") : "");
    calls.push({ key, multipv });
    const l = table[key];
    if (!l) throw new Error("keine Linie fuer " + key);
    return l.slice(0, multipv);
  } };
}
const L = (score, pv, mate = null) => ({ cp: score, mate, pv: pv.split(" "), score });
const be = engine => Object.assign(Object.create(Backend.prototype), { engine });
const B = moves => { const b = new Board(); for (const u of moves) b.push_uci(u); return b; };
const start = ["e2e4", "e7e5", "g1f3", "b8c6"];   // Weiss am Zug
{
  const e = fake({ [start.join(" ")]: [L(60, "f1b5 a7a6 b5a4"), L(50, "f1c4 f8c5 c2c3"), L(40, "d2d4 e5d4 f3d4"), L(10, "b1c3 g8f6 d2d4")],
    [start.join(" ") + " |h2h3"]: [L(-80, "h2h3 d7d5 e4d5")] });
  const r1 = await be(e).attempt(B(start), "f1b5", "f1b5", 0.04, null, {});
  t("bester Zug richtig", r1.ok && r1.pv[0] === "a7a6", JSON.stringify(r1));
  t("eine Suche mit MultiPV", e.calls.length === 1 && e.calls[0].multipv === R.PUZZLE_MULTIPV, JSON.stringify(e.calls));
  const r2 = await be(e).attempt(B(start), "f1c4", "f1b5", 0.04, null, {});
  t("gleich guter Zug aus derselben Suche richtig", r2.ok, JSON.stringify(r2));
  const r3 = await be(e).attempt(B(start), "d2d4", "f1b5", 0.04, "d2d4", {});
  t("Partiezug bleibt falsch", !r3.ok && r3.reply === "e5d4", JSON.stringify(r3));
  e.calls.length = 0;
  const r4 = await be(e).attempt(B(start), "h2h3", "f1b5", 0.04, null, {});
  t("Zug ausserhalb der Linien: eigene Suche in derselben Stellung", e.calls.some(c => c.key.endsWith("|h2h3")), JSON.stringify(e.calls));
  t("schlechter Zug falsch mit Antwort", !r4.ok && r4.reply === "d7d5" && r4.drop > 0, JSON.stringify(r4));
}
// 3. Mehrzuegig: nach richtiger Antwort geht es weiter, wenn der naechste Zug eindeutig ist
{
  const k0 = start.join(" "), k1 = [...start, "f1b5", "a7a6"].join(" ");
  const e = fake({ [k0]: [L(300, "f1b5 a7a6 b5c6 d7c6"), L(50, "f1c4 f8c5")], [k1]: [L(320, "b5c6 d7c6 f3e5"), L(20, "b5a4 g8f6")] });
  const r = await be(e).attempt(B(start), "f1b5", "f1b5", 0.04, null, { find: true, step: 1 });
  t("weiter mit Zug 2", r.ok && r.next && r.next.reply === "a7a6" && r.next.best === "b5c6" && r.next.step === 2, JSON.stringify(r));
  const r2 = await be(e).attempt(B(start), "f1b5", "f1b5", 0.04, null, { find: false, step: 1 });
  t("Fehler vermeiden: nicht weiter", r2.ok && !r2.next, JSON.stringify(r2));
  const r3 = await be(e).attempt(B(start), "f1b5", "f1b5", 0.04, null, { find: true, step: 3 });
  t("nach Zug 3: Ende", r3.ok && !r3.next, JSON.stringify(r3));
}
// 4. Matt in einem Zug ist immer richtig
{
  const m = ["f2f3", "e7e5", "g2g4"];   // Schwarz: Dh4 matt
  const e = fake({ [m.join(" ")]: [L(30000, "d8h4", 1), L(200, "d7d5")] });
  const r = await be(e).attempt(B(m), "d8h4", "d8h4", 0.04, null, { find: true });
  t("Matt richtig, nicht weiter", r.ok && !r.next, JSON.stringify(r));
}
console.log(`${ok} ok, ${fail} Fehler`);
process.exit(fail ? 1 : 0);
