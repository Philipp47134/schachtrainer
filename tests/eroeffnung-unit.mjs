// Tests fuer die Eroeffnungsanalyse (Phase I, js/eroeffnung.js): node tests/eroeffnung-unit.mjs
import { readFileSync } from "node:fs";
import * as E from "../js/eroeffnung.js";
import { Board } from "../js/pc.js";
let fail = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fail++; console.log("FEHLER:", m); } else console.log("ok:", m); };
const data = JSON.parse(readFileSync(new URL("../lib/eroeffnungen.json", import.meta.url), "utf8"));
ok(!E.bereit() && E.erkenne(["e2e4"]) === null, "ohne Liste keine Erkennung (kein Absturz)");
E.setDaten(data);
ok(E.bereit() && data.linien === 3865 && data.n.length > 3800, "Liste geladen (3865 Linien)");
ok(/CC0/.test(data.quelle), "Quelle mit Lizenz vermerkt");
// SAN -> UCI
const uci = sans => { const b = new Board(), out = []; for (const s of sans.split(" ")) { const r = b.c.move(s); out.push(r.from + r.to + (r.promotion || "")); } return out; };

let r = E.erkenne(uci("e4 e5 Nf3 Nc6 Bc4"));
ok(r.eco === "C50" && r.name.startsWith("Italian Game"), "Italienisch erkannt: " + r.eco + " " + r.name);
ok(r.book === 5 && r.dev === null, "ganze Partie im Buch, keine Abweichung");
r = E.erkenne(uci("e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6"));
ok(r.name === "Sicilian Defense: Najdorf Variation" && r.eco === "B90", "Najdorf erkannt: " + r.name);
ok(E.familie(r.name) === "Sicilian Defense" && E.variante(r.name) === "Najdorf Variation", "Familie und Variante getrennt");
const a = E.erkenne(uci("d4 Nf6 c4 e6 Nc3 Bb4")), b = E.erkenne(uci("c4 e6 Nc3 Nf6 d4 Bb4"));
ok(a.name === b.name && /Nimzo-Indian/.test(a.name), "Zugumstellung: gleiche Stellung, gleicher Name (" + a.name + ")");
// Abweichung: Spanisch Hauptlinie, dann 6. h4 (nicht im Buch)
r = E.erkenne(uci("e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 h4 b5"));
ok(r.book === 10 && r.dev && r.dev.ply === 10 && r.dev.white && r.dev.uci === "h2h4", "Abweichung bei Halbzug 11 durch Weiß erkannt");
ok(r.dev.book.includes("f1e1"), "Buchzüge an der Abweichung enthalten Te1");
ok(/Ruy Lopez/.test(r.name), "Name bleibt der letzte Buchname: " + r.name);
ok(E.istBuch(r, 9) && !E.istBuch(r, 10), "Buchzug-Marke bis zur Abweichung");
// Abweichung gleich im ersten Zug unmoeglich (jeder Zug ist in der Liste), aber Gegner weicht ab
r = E.erkenne(uci("e4 e5 Ke2 Ke7 Ke1"));
ok(r.dev && r.dev.white === false || r.dev && r.dev.ply >= 3, "seltsame Züge: Abweichung erkannt (Halbzug " + (r.dev && r.dev.ply + 1) + ")");
// Zurueck ins Buch nach Zugumstellung: Name kommt aus der spaeteren Stellung
r = E.erkenne(uci("Nf3 d5 d4 Nf6 c4 e6 Nc3 Be7"));
ok(/Queen's Gambit Declined/.test(r.name), "Réti-Zugfolge landet im Damengambit: " + r.name);
ok(r.keys.length === E.OPEN_PLIES + 1 || r.keys.length === 9, "Stellungsschlüssel für die Eröffnungsphase");
ok(E.keyOf(new Board()) === E.erkenne([]).keys[0], "Schlüssel der Grundstellung stabil");

// ---------- Statistik ----------
const row = (u, cls = "good", loss = 0) => ({ uci: u, cls, loss });
const game = (id, sans, meWhite, result, errAt = -1, t = 0) => {
  const mv = uci(sans);
  return { id, me_white: meWhite, result, moves: mv, end_time: t, info: E.erkenne(mv), themes: null,
    a: { moves: mv.map((u, i) => i === errAt ? row(u, "mistake", 0.15) : row(u)), pos: mv.concat([""]).map(() => ({ cp: 0, pv: [] })) } };
};
const liste = [
  // 3x gleicher Fehler mit Weiss: 1.e4 e5 2.Dh5 Sc6 3.Lc4 Sf6?? (Weiss spielt dann 4.Dxf7#) -> Fehler von Weiss: 3.Lc4? hier kuenstlich bei Halbzug 2 (Dh5)
  game("g1", "e4 e5 Qh5 Nc6 Bc4 g6", 1, "0-1", 2, 3), game("g2", "e4 e5 Qh5 Nc6 Bc4 Nf6", 1, "0-1", 2, 2), game("g3", "e4 e5 Qh5 Nf6 Qxe5+ Be7", 1, "0-1", 2, 1),
  game("g4", "e4 e5 Nf3 Nc6 Bc4 Bc5", 1, "1-0", -1), game("g5", "e4 e5 Nf3 Nc6 Bb5 a6", 1, "1-0", -1), game("g6", "e4 e5 Nf3 Nc6 Bc4 Nf6", 1, "1-0", -1),
  game("g7", "e4 e5 Nf3 Nc6 d4 exd4", 1, "1-0", -1), game("g8", "e4 e5 Nf3 Nc6 Bc4 Nf6", 1, "1/2-1/2", -1),
  // Schwarz: Caro-Kann, Gegner weicht ab (3. h4?!), danach Fehler von dir
  game("b1", "e4 c6 d4 d5 a4 dxe4 Nc3 Nf6", 0, "1-0", 5), game("b2", "e4 c6 d4 d5 a4 dxe4 Nc3 Bf5", 0, "1-0", 5), game("b3", "e4 c6 d4 d5 e5 Bf5", 0, "0-1", -1),
];
const s = E.statistik(liste);
const t1 = s.typical[0];
ok(t1 && t1.n === 3 && t1.uci === "d1h5" && t1.color === "w", "typischer Fehler: gleiche Stellung, gleicher Zug, 3-mal");
ok(t1.seen === 8, "wie oft die Stellung bei dir vorkam (8 Partien nach 1. e4 e5)");
ok(t1.refs[0].id === "g1", "neuestes Beispiel zuerst");
ok(s.avg.w === 4.5 / 8 && s.n.w === 8 && s.n.b === 3, "Schnitt je Farbe");
const ital = s.families.find(f => f.color === "w" && f.name === "Italian Game");
ok(ital && ital.n === 3 && ital.w === 2 && ital.d === 1, "Familie Italienisch: 3 Partien, 2 gewonnen, 1 remis");
const kp = s.families.find(f => f.color === "w" && f.name === "King's Pawn Game");
ok(kp && kp.errs === 1 && kp.firstErr === 2, "Fehler je Partie und erster Fehlerzug in der Familie");
ok(s.answers.length === 1 && s.answers[0].uci === "a2a4" && s.answers[0].n === 2 && s.answers[0].color === "b", "Antwort lernen: Gegner weicht 2-mal mit a4 ab, danach Fehler");
ok(s.tips.some(t => t.kind === "repeat" && t.n === 3), "Vorschlag: gleicher Fehler");
ok(s.tips.some(t => t.kind === "answer"), "Vorschlag: Antwort lernen");
ok(!s.tips.some(t => t.kind === "weak"), "keine schwache Eröffnung unter 8 Partien");
const many = [...liste];
for (let i = 0; i < 9; i++) many.push(game("s" + i, "e4 c5 Nf3 d6", 1, "0-1", -1));
for (let i = 0; i < 12; i++) many.push(game("f" + i, "d4 d5 c4 e6", 1, "1-0", -1));
const s2 = E.statistik(many);
ok(s2.tips.some(t => t.kind === "weak" && t.family === "Sicilian Defense" && t.n === 9), "Vorschlag: schwache Eröffnung (0 % in 9 Partien)");
ok(s2.tips.some(t => t.kind === "first" && t.key === "d2d4"), "Vorschlag: bester erster Zug mit Weiß (1. d4)");
ok(s2.first.w.length === 2 && s2.first.w.every(x => x.n >= E.MIN_GAMES), "erste Züge erst ab 5 Partien");
ok(E.statistik([]).families.length === 0, "leere Liste ohne Absturz");
// I7: Fehler je Eroeffnung fuers Lernkonto
const je = s.jeEroeffnung, kpJe = je.find(o => o.family === "King's Pawn Game" && o.color === "w");
ok(Array.isArray(je) && je.length > 0 && je.every(o => o.errs > 0 && o.games > 0), "Fehler je Eröffnung: nur Eröffnungen mit Fehlern");
ok(kpJe && kpJe.errs === Math.round(kp.errs * kp.analysed) && kpJe.perGame === kp.errs, "Fehler je Eröffnung zählt wie die Statistik");
ok(kpJe.repeated === s.typical.filter(e => e.family === "King's Pawn Game" && e.color === "w").length && kpJe.repeated >= 1, "wiederholte Fehler je Eröffnung");
ok(je.every((o, i) => !i || je[i - 1].errs >= o.errs), "meiste Fehler zuerst");
ok(E.statistik([]).jeEroeffnung.length === 0, "leer ohne Partien");
// Partie ohne Analyse zaehlt fuer Ergebnisse, nicht fuer Fehler
const s3 = E.statistik([{ ...liste[3], a: null }]);
ok(s3.families[0].n === 1 && s3.families[0].analysed === 0 && s3.families[0].errs === null, "ohne Analyse: nur Ergebnis, keine Fehlerzahl");

// Laufzeit
const t0 = performance.now();
for (let i = 0; i < 50; i++) E.erkenne(uci("e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Na5 Bc2 c5 d4 Qc7"));
const ms = (performance.now() - t0) / 50;
ok(ms < 30, `Erkennung schnell genug (${ms.toFixed(1)} ms je Partie)`);
console.log(`\n${n - fail} von ${n} ok`);
process.exit(fail ? 1 : 0);
