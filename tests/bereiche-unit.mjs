// Einzeltests Phase C: gemeinsame Definitionen (regeln.js), gemeinsame Motive (motive.js) und die Bereiche
// Analyse, Schwaechenprofil, "Warum verloren?", Verspielte Gewinne, Konvertieren und Aufgabenpruefung.
// Aufruf: node tests/bereiche-unit.mjs  (ohne Engine, Exit-Code 1 bei Fehler)
import { Board, Move, KING, ROOK, QUEEN, KNIGHT } from "../js/pc.js";
import * as R from "../js/regeln.js";
import * as M from "../js/motive.js";
import { classify, currentCls, win, fork_targets as anaFork, INACCURACY, MISTAKE, BLUNDER } from "../js/analysis.js";
import { motive } from "../js/explain.js";
import * as weakness from "../js/weakness.js";
import * as tactics from "../js/tactics.js";
import { whyLost, whyGame, detailName, cleanDetail } from "../js/whylost.js";
import * as collapse from "../js/collapse.js";
import { review } from "../js/conv.js";
import { threats, judge } from "../js/trainer.js";

let fail = 0, ok = 0;
const t = (name, cond, info = "") => { if (cond) ok++; else { fail++; console.log("FEHLER:", name, info); } };
const eq = (name, a, b) => t(name, JSON.stringify(a) === JSON.stringify(b), `${JSON.stringify(a)} != ${JSON.stringify(b)}`);
const cpFor = w => Math.log(w / (1 - w)) / 0.00368208;      // Gewinnchance -> Centipawns (Umkehrung von win)

// ---------- 1. regeln.js: Schwellen und Fehler ----------
eq("Schwellen der Analyse = regeln", [INACCURACY, MISTAKE, BLUNDER], [R.INACCURACY, R.MISTAKE, R.BLUNDER]);
t("BAD = Fehler-Schwelle", R.BAD === R.MISTAKE);
t("weakness.BAD = regeln.BAD", weakness.BAD === R.BAD);
for (const cls of ["mistake", "blunder", "miss"]) t(`isError(${cls})`, R.isError({ cls, loss: 0.3 }));
for (const cls of ["inaccuracy", "good", "best", "brilliant"]) t(`!isError(${cls})`, !R.isError({ cls, loss: 0.3 }));
t("isError ohne Klasse: Verlust >= 0,10", R.isError({ loss: 0.1 }) && !R.isError({ loss: 0.099 }));
t("isBlunder", R.isBlunder({ cls: "blunder", loss: 0.25 }) && !R.isBlunder({ cls: "mistake", loss: 0.15 }));

// ---------- 2. Partiephase: eine Definition fuer Erklaerung, Profil, Warum verloren, Verspielte Gewinne ----------
t("Startstellung = Eröffnung", R.phase(new Board()) === "open");
const b12 = new Board("r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 4 12");
const b13 = new Board("r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R w KQkq - 4 13");
t("Zug 12 = Eröffnung (OPENING_MOVES)", R.phase(b12) === "open" && R.OPENING_MOVES === 12);
t("Zug 13 = Mittelspiel", R.phase(b13) === "mid");
t("Turmendspiel = Endspiel", R.phase(new Board("4k3/pp3r2/8/8/8/8/PP3R2/4K3 w - - 0 5")) === "end");
t("weakness.phase ist regeln.phase", weakness.phase === R.phase);

// ---------- 3. Zeit: Zeitnot, zu schnell, Uhren aus PGN ----------
t("Zeitnot 10 min: 59 s ja, 60 s nein", R.lowTime(59, 600) && !R.lowTime(60, 600));
t("Zeitnot 1 min: unter 10 s", R.lowTime(9, 60) && !R.lowTime(10, 60));
t("Zeitnot ohne Uhr: nein", !R.lowTime(null, 600) && !R.lowTime(5, null));
t("zu schnell: 3 s ab Halbzug 16 bei 10 min", R.tooFast(3, 600, 16) && !R.tooFast(4, 600, 16));
t("zu schnell: nicht in der Eröffnung", !R.tooFast(1, 600, 15));
t("zu schnell: nicht im Blitz", !R.tooFast(1, 300, 30));
const MOVES10 = ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "g8f6", "d2d3", "f8c5", "e1g1", "d7d6"];
const MOVES_DEFAULT = MOVES10;
const clk = s => `{[%clk 0:${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}]}`;
const CLOCKS = [598, 590, 500, 400, 300, 200, 100, 150, 30, 140];   // vor Halbzug 9 hat Weiss 100 s, nach dem Zug 30 s
const PGN = `[TimeControl "600"]\n[Termination "x won on time"]\n\n` + MOVES10.map((u, i) => `${u} ${clk(CLOCKS[i])}`).join(" ");
const cd = R.clockData(PGN, 10);
eq("clockData: Grundzeit", cd.base, 600);
eq("clockData: Restzeit vor Halbzug 1, 3, 9", [cd.before[0], cd.before[2], cd.before[8]], [600, 598, 100]);
eq("clockData: verbrauchte Zeit Halbzug 9", cd.spent[8], 70);
t("clockData ohne PGN", R.clockData(null, 4).before === null);

// ---------- 4. Synthetische Partie fuer Profil, Warum verloren, Verspielte Gewinne ----------
// Gewinnchance fuer Weiss nach jedem Halbzug (Index 0 = Startstellung)
function game(ws, me_white = true, result = "0-1", MOVES10 = MOVES_DEFAULT) {
  const pos = ws.map((w, i) => ({ cp: Math.round(cpFor(w)), mate: null, pv: [], second: null }));
  const b = new Board(), moves = [];
  for (let i = 0; i < MOVES10.length; i++) {
    const s = b.turn ? 1 : -1, p = pos[i], q = pos[i + 1];
    const loss = Math.round(Math.max(0, win(p.cp * s) - win(q.cp * s)) * 1000) / 1000;
    const alt = b.legal_moves().find(m => m.uci() !== MOVES10[i]).uci();
    p.pv = [alt];
    const cls = classify(b, Move.from_uci(MOVES10[i]), p, q, loss, i ? moves[i - 1].loss : 0, i ? pos[i - 1] : null);
    moves.push({ uci: MOVES10[i], san: b.san(Move.from_uci(MOVES10[i])), cls, loss, best: alt, best_san: alt, tag: cls === "blunder" ? "Figur eingestellt" : "" });
    b.push_uci(MOVES10[i]);
  }
  return { g: { id: "t", moves: MOVES10, me_white, result, pgn: null, time_class: "rapid", end_time: 1, white: "w", black: "b" }, a: { moves, pos, acc_white: 50, acc_black: 60 } };
}
// Weiss: Fehler mit Halbzug 1 (0,55 -> 0,40), Gewinnstellung nach Halbzug 3 (0,85), Patzer mit Halbzug 5 (0,85 -> 0,50)
// und Halbzug 9 (0,50 -> 0,28). Der beste Zug ist in der Testpartie nie der Partiezug.
const A = game([0.55, 0.40, 0.45, 0.85, 0.85, 0.50, 0.50, 0.50, 0.50, 0.28, 0.28]);
eq("Zugklassen der Testpartie", A.a.moves.map(m => m.cls), ["mistake", "inaccuracy", "excellent", "excellent", "blunder", "excellent", "excellent", "excellent", "blunder", "excellent"]);
const mine = A.a.moves.map((m, i) => ({ ...m, ply: i + 1, before: win(A.a.pos[i].cp * (i % 2 ? -1 : 1)) })).filter((m, i) => i % 2 === 0);
const wW = A.a.pos.map(p => win(p.cp));
eq("Wendepunkt: groesster Fehler nach der Gewinnstellung", R.turningPoint(mine, wW).ply, 5);
eq("Wendepunkt bei Gleichstand: frueherer Zug", R.turningPoint([{ ply: 3, before: 0.6, loss: 0.3, cls: "blunder" }, { ply: 5, before: 0.5, loss: 0.3, cls: "blunder" }]).ply, 3);
t("Wendepunkt: entschiedene Stellung zaehlt nicht", R.turningPoint([{ ply: 3, before: 0.15, loss: 0.12, cls: "mistake" }]) === null);
t("Wendepunkt: Ungenauigkeit zaehlt nicht", R.turningPoint([{ ply: 3, before: 0.6, loss: 0.09, cls: "inaccuracy" }]) === null);
eq("Wendepunkt ohne Gewinnstellung: alle Zuege", R.turningPoint(mine).ply, 5);
const early = [{ ply: 1, before: 0.6, loss: 0.4, cls: "blunder" }, { ply: 5, before: 0.9, loss: 0.3, cls: "blunder" }];
eq("Wendepunkt: Fehler vor der Gewinnstellung zaehlt nicht", R.turningPoint(early, [0.6, 0.2, 0.3, 0.8, 0.9, 0.6]).ply, 5);
eq("Wendepunkt: ohne Gewinnstellung der groesste", R.turningPoint(early, [0.6, 0.2, 0.3, 0.5, 0.6, 0.3]).ply, 1);

const th = weakness.game_themes(A.g.moves, A.a, true, null);
eq("Profil: eigene Fehler (Halbzug)", th.errors.filter(e => e.me).map(e => e.ply), [1, 5, 9]);
t("Profil: Eröffnungsfehler bis Zug 12 (Halbzug 9 = Zug 5)", th.errors.filter(e => e.me).every(e => e.themes.includes("opening")));
eq("Profil: Fehler je Phase", th.phases.open, [5, 3]);
const why = whyLost(A.g, A.a, th);
eq("Warum verloren: Wendepunkt", why.turn, { ply: 5, san: A.a.moves[4].san, cap: null });
// Genauer Grund: Widerlegung schlaegt etwas -> Vorschlag "Laeufer schlaegt Turm" (1.g4 b6 2.Sf3 Lb7 3.Sg5?? Lxh1)
{
  const L = game([0.5, 0.5, 0.5, 0.85, 0.85, 0.2, 0.2], true, "0-1", ["g2g4", "b7b6", "g1f3", "c8b7", "f3g5", "b7h1"]);
  L.a.pos[5].pv = ["b7h1"];
  const wl = whyLost(L.g, L.a, null);
  eq("Warum verloren: Schlagzug der Widerlegung", wl.turn && wl.turn.cap, { san: "Lxh1", by: "b", of: "r" });
  L.a.moves[4].deep = { q: { pv: ["b7f3"] } };
  eq("Warum verloren: ohne Schlag kein Vorschlag", whyLost(L.g, L.a, null).turn.cap, null);
}
eq("Genauer Grund: Name Schlagzug", detailName({ k: "cap", by: "b", of: "r" }), "Läufer schlägt Turm");
eq("Genauer Grund: nur Art", detailName({ k: "fork" }), "Gabel / Doppelangriff");
eq("Genauer Grund: ungueltig", detailName({ k: "xx" }), null);
eq("Genauer Grund: bereinigt", cleanDetail({ k: "cap", by: "b", of: "k", x: 1 }), { k: "cap", by: "b" });
t("Warum verloren: Gewinnstellung erwähnt", why.points.some(p => /auf Gewinn/.test(p)));
const col = collapse.one_game({ ...A.g, analysis: A.a, themes: th });
eq("Verspielte Gewinne: derselbe Wendepunkt wie Warum verloren", col.turn && col.turn.ply, why.turn.ply);
const sum = collapse.summarize([col]);
eq("Verspielte Gewinne: Zusammenfassung", [sum.winning, sum.thrown, sum.turns, sum.phase], [1, 1, 1, { "Eröffnung": 1 }]);
// mit Uhren: Halbzug 9 in Zeitnot (100 s vor dem Zug ist unter 10 %? nein: 100 >= 60) -> Uhr anpassen
const PGN2 = PGN.replace("0:01:40", "0:00:50");   // vor Halbzug 9 nur noch 50 s
const th2 = weakness.game_themes(A.g.moves, A.a, true, PGN2);
t("Profil: Zeitnot-Thema bei Halbzug 9", th2.errors.find(e => e.ply === 9).themes.includes("time"));
t("Profil: keine Zeitnot bei Halbzug 5", !th2.errors.find(e => e.ply === 5).themes.includes("time"));
const why2 = whyLost({ ...A.g, pgn: PGN2 }, A.a, th2);
t("Warum verloren: auf Zeit verloren erkannt", why2.points.includes("Du hast auf Zeit verloren."));
t("Warum verloren: nur bei Niederlage", whyLost({ ...A.g, result: "1-0" }, A.a, th) === null);
eq("Niederlage: Titel", whyGame(A.g, A.a, th).title, "Warum verloren?");
for (const [result, name] of [["1-0", "Sieg"], ["1/2-1/2", "Remis"]]) {
  const w = whyGame({ ...A.g, result }, A.a, th);
  eq(`Warum Patzer (${name}): Titel und größter Patzer`, [w.title, w.turn.ply], ["Warum Patzer?", 5]);
}
{
  const only = (...cls) => ({ ...A.a, moves: A.a.moves.map(m => ({ ...m, cls: cls.includes(m.cls) ? m.cls : "good" })) }), W = { ...A.g, result: "1-0" };
  const f = whyGame(W, only("mistake"), th);
  eq("Sieg nur mit Fehler: Warum Fehler?", [f.title, f.turn.ply], ["Warum Fehler?", 1]);
  t("Sieg ohne Patzer und Fehler: kein Bereich", whyGame(W, only("inaccuracy"), th) === null);
  t("Patzer des Gegners zählt nicht", whyGame({ ...W, me_white: false, result: "0-1" }, only("blunder"), th) === null);
}
// Schwarz-Sicht derselben Partie: Schwarz hat nicht verloren
t("Verspielte Gewinne: Gegner-Gewinnstellung", collapse.one_game({ ...A.g, me_white: false, analysis: A.a }).opp_peak >= 0.75);

// ---------- 5. Analyse: Zugklassen ----------
{
  const b = new Board(), m = Move.from_uci("e2e4");
  const P = (w, pv = ["d2d4"]) => ({ cp: Math.round(cpFor(w)), mate: null, pv, second: null });
  eq("classify: Patzer", classify(b, m, P(0.6), P(0.35), 0.25, 0, null), "blunder");
  eq("classify: Fehler", classify(b, m, P(0.6), P(0.48), 0.12, 0, null), "mistake");
  eq("classify: Ungenauigkeit", classify(b, m, P(0.6), P(0.54), 0.06, 0, null), "inaccuracy");
  eq("classify: bester Zug ohne Verlust", classify(b, m, P(0.6, ["e2e4"]), P(0.5), 0.1, 0, null), "best");
  const b2 = new Board(); b2.push_uci("e2e4");
  eq("classify: verpasst nach gegnerischem Fehler", classify(b2, Move.from_uci("a7a6"), P(0.3), P(0.15), 0.15, 0.2, P(0.6)), "miss");
  // Opfer beim Zurückschlagen (25.12.): 8.Sxb5 gegen Bartolomeo1979, chess.com zeigt !!
  const nach = zuege => { const x = new Board(); for (const u of zuege.split(" ")) x.push_uci(u); return x; };
  const re = (x, u, cls = "best") => {
    const p = P(0.55, [u]), q = P(0.55, u === "c3b5" ? ["a6b5"] : []), mv = Move.from_uci(u);
    return [classify(x, mv, p, q, 0, 0, null), currentCls(x, mv, p, q, cls)];
  };
  const vor = "d2d4 d7d5 c2c4 d5c4 e2e4 e7e6 b1c3 a7a6 g1f3 b7b5 a2a4 c7c6 a4b5 c6b5";
  eq("Zurückschlagen mit Opfer: Sxb5 ist !!", re(nach(vor), "c3b5"), ["brilliant", "brilliant"]);
  eq("alte Analyse: andere Klassen bleiben", re(nach(vor), "c3b5", "excellent")[1], "excellent");
  eq("normales Zurückschlagen ist kein !!", re(nach("e2e4 d7d5 e4d5 g8f6 b1c3 f6d5"), "c3d5"), ["best", "best"]);
  // Fesselung ausnutzen ist kein !! (31.12.): Der Gegner kann nur wegen der Fesselung nicht nehmen
  const pinTest = (name, x, u, antwort, soll) => {
    const w = x.turn ? 0.6 : 0.4, p = P(w, [u]), q = P(w, [antwort]), mv = Move.from_uci(u);
    eq(name, [classify(x, mv, p, q, 0, 0, null), currentCls(x, mv, p, q, "brilliant")], [soll, soll]);
  };
  pinTest("Fesselung an die Dame (Lg5, Sf6, Dd8): Lxh7+ ist kein !!", nach("d2d4 g8f6 c2c4 d7d5 b1c3 d5c4 c1f4 e7e6 e2e3 f8b4 f1c4 b4c3 b2c3 e8g8 g1e2 b8c6 d1c2 a7a6 e1g1 b7b5 c4d3 c8b7 f4g5 c6a5"), "d3h7", "g8h8", "best");
  pinTest("Fesselung an den König (Tg8, Bg2): Lh3 ist kein !!", nach("e2e4 c7c6 d2d4 d7d5 e4e5 c8f5 b1c3 c6c5 g1f3 e7e6 d4c5 f8c5 f1b5 b8c6 c1g5 f7f6 e5f6 g8f6 f3e5 a8c8 e1g1 d5d4 c3a4 c5b6 a4b6 d8b6 g5f6 g7f6 b5c6 b7c6 e5c4 b6c5 b2b3 h8g8 d1d2"), "f5h3", "g2g3", "best");
  pinTest("Opfer ohne Fesselung: Lxh7+ bleibt !!", nach("d2d4 d7d5 c1f4 e7e6 e2e3 f8d6 f4g3 d6g3 h2g3 g8f6 f1d3 e8g8"), "d3h7", "f6h7", "brilliant");
  pinTest("Beste Antwort nimmt trotz Fesselung: Sxb5 bleibt !!", nach(vor), "c3b5", "a6b5", "brilliant");
  // Schwarzer Springer e4 hing schon (Bauer f3): Sxc3 nimmt nur etwas mit
  const hing = new Board("r1b1kb1r/pp1p1ppp/8/n7/1q1Pn3/2n2P2/PP1PB1PP/RNB1K1NR w KQkq - 0 12"); hing.push_uci("d2c3");
  t("hängende Figur: Sxc3 kann mit Verlust geschlagen werden", M.is_sac(hing, Move.from_uci("e4c3")));
  eq("hängende Figur schlägt zurück: kein !!", re(hing, "e4c3"), ["best", "best"]);
}

// ---------- 6. Gemeinsame Motive: dieselbe Antwort in allen Bereichen ----------
{
  const fork = new Board("r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1"), fm = Move.from_uci("d5c7");
  eq("Gabel: motive.fork_targets", M.fork_targets(fork, fm).sort(), [KING, ROOK].sort());
  t("Gabel: analysis.fork_targets ist motive", anaFork === M.fork_targets);
  eq("Gabel: Erklärung nennt Gabel", motive(fork, fm, []).tag, "fork");
  // Trainer-Falle: Drohung "Gabel" mit derselben Funktion
  const after = new Board("r3k3/8/8/3N4/8/8/8/4K3 b - - 0 1");
  t("Gabel: Trainer erkennt Gabeldrohung", threats(after).some(([k, m]) => k === "fork" && m.uci() === "d5c7"));

  const pin = new Board("4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1"), pm = Move.from_uci("f1b5");
  eq("Fesselung: motive.line_tactic", M.line_tactic(pin, pm) && M.line_tactic(pin, pm).kind, "pin");
  t("Fesselung: Profil (weakness.line_tactic)", weakness.line_tactic(pin, pm));
  eq("Fesselung: Erklärung", motive(pin, pm, []).tag, "pin");
  // Fesselung, bei der der Laeufer mit Gewinn geschlagen wird, zaehlt nirgends
  const pin2 = new Board("4k3/8/p1n5/8/8/8/8/4KB2 w - - 0 1");
  t("Fesselung mit Verlust: keine", !M.line_tactic(pin2, pm) && !weakness.line_tactic(pin2, pm));

  const skew = new Board("8/8/1q6/8/3k4/8/8/4K1R1 w - - 0 1"), sm = Move.from_uci("g1g4");
  t("Kein Spieß ohne Linie", !M.line_tactic(skew, sm));
  const skew2 = new Board("8/5q2/8/3k4/8/8/8/3BK3 w - - 0 1"), s2 = Move.from_uci("d1b3");
  eq("Spieß: König vor Dame", M.line_tactic(skew2, s2) && M.line_tactic(skew2, s2).kind, "skewer");
  t("Spieß: Profil", weakness.line_tactic(skew2, s2));

  const disc = new Board("3qk3/8/8/8/8/8/3N4/3RK3 w - - 0 1");
  t("Abzug: Springer gibt Turmlinie auf die Dame frei", M.discovery(disc, Move.from_uci("d2e4")).some(x => x.type === QUEEN));
  const sac = new Board("4k3/8/4p3/8/8/2N5/8/4K3 w - - 0 1");
  t("Opfer: Springer auf gedecktes Feld", M.is_sac(sac, Move.from_uci("c3d5")));
  t("Kein Opfer: Springer auf sicheres Feld", !M.is_sac(sac, Move.from_uci("c3b5")));
  t("Lange Diagonale", M.is_long_diagonal(new Board("4k3/8/8/8/8/8/8/B3K3 w - - 0 1"), Move.from_uci("a1e5"))
    && !M.is_long_diagonal(new Board("4k3/8/8/8/8/8/8/B3K3 w - - 0 1"), Move.from_uci("a1c3")));
}

// ---------- 7. Konvertieren: Wendepunkt nach derselben Regel ----------
{
  const start = 0, ws = [0.9, 0.78, 0.78, 0.55, 0.55, 0.52, 0.52];     // Weiss: Halbzug 1 Fehler (0,9->0,78), Halbzug 3 Patzer (0,78->0,55), Halbzug 5 kaum Verlust
  const ev = async b => {
    const i = b.move_stack.length, alt = b.legal_moves().find(m => m.uci() !== MOVES10[i]);
    return { cp: Math.round(cpFor(ws[i])), mate: null, pv: alt ? [alt.uci()] : [], second: null };
  };
  const out = await review(MOVES10.slice(0, 6), start, ev);
  eq("Konvertieren: eigene Fehler", out.map(e => [e.ply, e.cls]), [[0, "mistake"], [2, "blunder"]]);
  eq("Konvertieren: Wendepunkt = größter Fehler", out.filter(e => e.turn).map(e => e.ply), [2]);
  const ws2 = [0.9, 0.84, 0.84, 0.78, 0.78, 0.72, 0.72];
  const ev2 = async b => { const i = b.move_stack.length, alt = b.legal_moves().find(m => m.uci() !== MOVES10[i]);
    return { cp: Math.round(cpFor(ws2[i])), mate: null, pv: alt ? [alt.uci()] : [], second: null }; };
  const out2 = await review(MOVES10.slice(0, 6), 0, ev2);
  t("Konvertieren: nur Ungenauigkeiten -> kein Wendepunkt", out2.length > 0 && !out2.some(e => e.turn));
}

// ---------- 8. Luecken: Lektionen und Elo-Ziel nach derselben Regel ----------
eq("gaps: Mindestrate und Abstand", R.gaps([{ id: "a", me: 0.5, ref: 0.2 }, { id: "b", me: 0.14, ref: 0 }, { id: "c", me: 0.3, ref: 0.25 }, { id: "d", me: 0.35, ref: 0.1 }]), ["a", "d"]);
eq("gaps: ohne Vergleich zaehlt die eigene Rate", R.gaps([{ id: "a", me: 0.2, ref: null }]), ["a"]);
eq("gaps: Anzahl begrenzt", R.gaps([{ id: "a", me: 1, ref: 0 }, { id: "b", me: 0.9, ref: 0 }, { id: "c", me: 0.8, ref: 0 }], 2), ["a", "b"]);
t("collapseGap", R.collapseGap(0.3, 0.4) && R.collapseGap(0.2, 0.1) && !R.collapseGap(0.2, 0.3) && !R.collapseGap(null, 0.1));

// ---------- 9. Aufgabenpruefung ----------
eq("Grenze: Zug finden", R.puzzleLimit(false, 0.3), 0.04);
eq("Grenze: Fehler vermeiden nach Patzer", R.puzzleLimit(true, 0.25), R.BLUNDER);
eq("Grenze: Fehler vermeiden nach Fehler", R.puzzleLimit(true, 0.12), R.BAD);
t("Antwort: bester Zug richtig", R.attemptOk({ uci: "e2e4", best: "e2e4", drop: 0.5 }));
t("Antwort: Matt richtig", R.attemptOk({ uci: "a1a8", best: "e2e4", mate: true }));
t("Antwort: Partiezug falsch, auch wenn knapp", !R.attemptOk({ uci: "d2d4", best: "e2e4", played: "d2d4", drop: 0 }));
t("Antwort: anderer guter Zug richtig", R.attemptOk({ uci: "g1f3", best: "e2e4", played: "d2d4", drop: 0.03, limit: 0.04 }));
t("Antwort: zu großer Verlust falsch", !R.attemptOk({ uci: "g1f3", best: "e2e4", played: "d2d4", drop: 0.05, limit: 0.04 }));
eq("Falle: Drohung verhindert = bestanden", R.trapVerdict(0.7, 0.35), "pass");
eq("Falle: Drohung zugelassen = nicht bestanden", R.trapVerdict(0.7, 0.6, 0.55), "fail");
eq("Falle: unklar", R.trapVerdict(0.7, 0.6, 0.3), null);
{
  // Test-Engine: Bewertung aus Sicht des Bots (am Zug) fuer seinen besten Zug und fuer die Drohung
  const engine = score => ({ analyse: async (fen, _, o, n, only) => [{ score: only ? score.threat : score.best, mate: null, pv: [] }] });
  const b = new Board("r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1"), test = { uci: "d5c7", win: 0.7 };
  eq("judge: bestanden", await judge(engine({ best: Math.round(cpFor(0.35)) }), b, test), "pass");
  eq("judge: nicht bestanden", await judge(engine({ best: Math.round(cpFor(0.6)), threat: Math.round(cpFor(0.55)) }), b, test), "fail");
  eq("judge: unklar", await judge(engine({ best: Math.round(cpFor(0.6)), threat: Math.round(cpFor(0.3)) }), b, test), null);
}

console.log(`${ok} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
