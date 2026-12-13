// Einzeltests fuer js/konto.js (Lernkonto je Thema). Aufruf: node tests/konto.mjs  (Exit-Code 1 bei Fehler)
import { account, gameScore, level, isRecurring, blocks, blockEffect } from "../js/konto.js";
import { THEMES } from "../js/weakness.js";

let fail = 0, ok = 0;
const t = (name, cond, info = "") => { if (cond) ok++; else { fail++; console.log("FEHLER:", name, info); } };
const DAY = 86400, T0 = 1_700_000_000;

// Hilfen: n Partien, Fehler zum Thema in den Partien mit Index aus "with"
const games = (n, with_ = {}, start = T0) => Array.from({ length: n }, (_, i) => ({
  gid: "g" + i, t: start + i * DAY, opp: "Gegner" + i,
  errors: Object.entries(with_).filter(([, idx]) => idx.includes(i)).map(([th]) => ({ ply: 21, themes: [th], loss: 0.3, attack: false })),
}));
const inp = (o = {}) => ({ partien: [], aufgaben: [], tests: [], lektionen: [], gruende: [], themen: THEMES, gruendeNamen: { seen: "Übersehen" },
  konv: { partien: [], log: [], fehler: [] }, ...o });
const th = (r, id) => r.themes.find(x => x.id === id);

// 1. Formeln
t("gameScore 0 -> 100", gameScore(0) === 100);
t("gameScore 0,3 -> 49", Math.round(gameScore(0.3)) === 49);
t("Stufen", level(null) === "unbekannt" && level(49) === "schwach" && level(50) === "unsicher" && level(75) === "gefestigt");
t("einmalig nicht wiederkehrend", !isRecurring([0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0].map(Boolean)));
t("3 von 20 wiederkehrend", isRecurring(Array.from({ length: 20 }, (_, i) => [1, 8, 15].includes(i))));
t("2 von 10 wiederkehrend", isRecurring(Array.from({ length: 10 }, (_, i) => [3, 7].includes(i))));

// 2. Zu wenig Daten
let r = account(inp({ partien: games(3, { hang: [0] }) }));
t("unter 5 Partien: unbekannt", th(r, "hang").level === "unbekannt" && th(r, "hang").score === null);
t("alle 14 Themen + conv", r.themes.length === Object.keys(THEMES).length + 1 && !!th(r, "conv"));

// 3. Einmalig vs. wiederkehrend
r = account(inp({ partien: games(20, { fork: [5], hang: [2, 9, 13, 17, 19], pin: [] }) }));
const fork = th(r, "fork"), hang = th(r, "hang"), pin = th(r, "pin");
t("Gabel einmalig", fork.once && !fork.recurring, JSON.stringify(fork.sources.games));
t("Gabel gefestigt (1 von 20)", fork.level === "gefestigt" && fork.score === 90, fork.score);
t("Hängen wiederkehrend", hang.recurring && !hang.once);
t("Hängen schwächer als Gabel", hang.score < fork.score);
t("ohne Fehler: 100", pin.score === 100 && !pin.recurring);
t("Reihenfolge: wiederkehrend zuerst", r.themes[0].id === "hang", r.themes[0].id);
t("Phase-E-Felder vorhanden", ["id", "name", "tip", "score", "level", "recurring", "evidence", "trend"].every(k => k in hang));
t("Tipp nennt letzte Partie", hang.tips[0].gid === "g19" && /Gegner19/.test(hang.tips[0].text), JSON.stringify(hang.tips[0]));

// 4. Aufgaben und Bot-Tests fliessen ein
const aufg = Array.from({ length: 10 }, (_, i) => ({ ts: T0 + i * 3600, ok: false, themes: ["fork"] }));
const r2 = account(inp({ partien: games(20, { fork: [5] }), aufgaben: aufg, tests: [{ ts: T0, theme: "fork", verdict: "fail" }, { ts: T0, theme: "fork", verdict: "fail" }] }));
t("falsche Aufgaben + Tests senken den Wert", th(r2, "fork").score < 90, th(r2, "fork").score);
t("Belege gezählt", th(r2, "fork").evidence === 1 + 10 + 2, th(r2, "fork").evidence);
t("Aufgaben-Tipp bei vielen Fehlern", th(r2, "fork").tips.some(x => /daneben/.test(x.text)));

// 5. Trend
const tr = account(inp({ partien: games(20, { hang: [0, 1, 2, 3, 4, 6, 8] }) }));
t("Trend besser", th(tr, "hang").trend === 1, th(tr, "hang").trend);
const tr2 = account(inp({ partien: games(20, { hang: [12, 14, 16, 18, 19] }) }));
t("Trend schlechter", th(tr2, "hang").trend === -1);
t("Verlauf mit Punkten", th(tr, "hang").history.length >= 3, th(tr, "hang").history.length);

// 6. Trainingsbloecke und Wirkung
const bl = blocks([...Array.from({ length: 8 }, (_, i) => ({ ts: T0 + i * 3600, kind: "puzzle", ok: true })), { ts: T0 + 20 * DAY, kind: "puzzle", ok: true }]);
t("Block ab 8 Aufgaben, Einzelaufgabe kein Block", bl.length === 1 && bl[0].puzzles === 8, JSON.stringify(bl));
t("Lektion allein ist ein Block", blocks([{ ts: T0, kind: "lesson" }]).length === 1);
// 10 Partien vorher mit vielen Fehlern, Block, 10 Partien nachher ohne
const before = games(10, { hang: [0, 1, 2, 3, 4, 5, 6, 7] }, T0), after = games(10, { hang: [3] }, T0 + 20 * DAY).map((g, i) => ({ ...g, gid: "n" + i }));
const train = Array.from({ length: 10 }, (_, i) => ({ ts: T0 + 12 * DAY + i * 600, ok: i > 3, themes: ["hang"] }));
const r3 = account(inp({ partien: [...before, ...after], aufgaben: train }));
const b = th(r3, "hang").blocks[0];
t("Block gefunden", th(r3, "hang").blocks.length === 1);
t("vorher/nachher", b.before === 0.8 && b.after === 0.1 && b.verdict === "weniger Fehler", JSON.stringify(b));
t("Tipp zur Wirkung", th(r3, "hang").tips.some(x => /Training wirkt/.test(x.text)));
const pend = blockEffect({ start: T0 + 12 * DAY, end: T0 + 12 * DAY, puzzles: 8 }, [...before, ...after.slice(0, 2)].map(g => ({ t: g.t, n: g.errors.length })));
t("zu wenige Partien danach", /abwarten/.test(pend.verdict), pend.verdict);

// 7. Eigene Gruende und Lektionen
const r4 = account(inp({ partien: games(10, { threat: [2, 5, 8] }), gruende: [{ gid: "g2", r: "seen" }, { gid: "g5", r: "seen" }, { gid: "g1", r: "time" }],
  lektionen: [{ id: "m-threat", title: "Erst die Drohung", ts: T0 + 3 * DAY, themes: ["threat", "hang"] }] }));
t("Gründe nur aus Partien mit dem Fehler", th(r4, "threat").sources.reasons === 2);
t("Gründe-Tipp", th(r4, "threat").tips.some(x => /2-mal „Übersehen“/.test(x.text)), JSON.stringify(th(r4, "threat").tips));
t("Lektion zugeordnet", th(r4, "threat").sources.lessons.length === 1 && th(r4, "hang").sources.lessons.length === 1);

// 8. Gewinn verwerten
const kp = Array.from({ length: 8 }, (_, i) => ({ gid: "w" + i, t: T0 + i * DAY, thrown: i % 2 === 0, ply: 30 }));
const r5 = account(inp({ konv: { partien: kp, log: [{ ts: T0, result: "loss" }], fehler: [{ ts: T0, tags: ["Figur hängen gelassen", "Figur hängen gelassen"] }] } }));
const cv = th(r5, "conv");
t("conv: wiederkehrend bei 4 von 8 verspielt", cv.recurring && cv.score === 25, JSON.stringify([cv.score, cv.recurring]));
t("conv: Fehlerarten im Tipp", cv.tips.some(x => /Figur hängen gelassen \(2×\)/.test(x.text)));

console.log(`${ok} ok, ${fail} Fehler`);
process.exit(fail ? 1 : 0);
