// Gemeinsame Definitionen (Phase C). Analyse, Erklaerungen, Schwaechenprofil, "Warum verloren?",
// Verspielte Gewinne, Konvertieren, Elo-Ziel, Lektionen und Aufgaben benutzen nur diese Werte und Funktionen.
// Keine Engine, keine Oberflaeche: alles hier ist in tests/regeln-unit.mjs getestet.
import { PAWN, KING } from "./pc.js";
import { VAL } from "./motive.js";

// ---------- Fehler ----------
// Verlust an Gewinnchance (0..1) fuer die Zugklassen
export const INACCURACY = 0.05, MISTAKE = 0.10, BLUNDER = 0.20;
export const BAD = MISTAKE;                         // ab hier zaehlt ein Zug als Fehler
export const ERROR_CLS = ["mistake", "blunder", "miss"];
// Fehler = Fehler, Patzer oder Verpasst. Zeilen ohne Zugklasse (z. B. alte Daten): Verlust >= BAD.
export function isError(row) {
  if (!row) return false;
  return row.cls ? ERROR_CLS.includes(row.cls) : (row.loss || 0) >= BAD;
}
// Grober Patzer (Elo-Ziel "groß", Aufgaben-Grenze)
export const isBlunder = row => isError(row) && (row.loss || 0) >= BLUNDER;

// ---------- Partiephase ----------
// Endspiel: Figuren (ohne Bauern und Koenige) zusammen hoechstens ENDGAME_MATERIAL; sonst Eroeffnung bis Zug OPENING_MOVES.
export const OPENING_MOVES = 12, ENDGAME_MATERIAL = 26;
export const PHASE_NAME = { open: "Eröffnung", mid: "Mittelspiel", end: "Endspiel" };
export function phase(b) {
  let heavy = 0;
  for (const [, p] of b.piece_map()) if (p.type !== PAWN && p.type !== KING) heavy += VAL[p.type];
  return heavy <= ENDGAME_MATERIAL ? "end" : b.fullmove_number <= OPENING_MOVES ? "open" : "mid";
}

// ---------- Zeit ----------
// Zeitnot: weniger als 10 % der Grundzeit, mindestens aber unter 10 Sekunden
export const LOW_TIME = 0.10, LOW_TIME_MIN = 10;
export const lowTime = (clock, base) => clock !== null && clock !== undefined && !!base && clock < Math.max(LOW_TIME_MIN, base * LOW_TIME);
// Zu schnell: hoechstens FAST Sekunden fuer den Zug, nur bei langer Bedenkzeit (ab TEMPO_BASE) und nach der Eroeffnung (ab Halbzug TEMPO_PLY)
export const FAST = 3, TEMPO_BASE = 600, TEMPO_PLY = 16;
export const tempoCounts = (base, i) => !!base && base >= TEMPO_BASE && i >= TEMPO_PLY;
export const tooFast = (spent, base, i) => spent !== null && spent !== undefined && tempoCounts(base, i) && spent <= FAST;

// Uhren aus dem PGN: Restzeit vor jedem Halbzug (before), verbrauchte Zeit (spent), Grundzeit (base)
function pgnInfo(pgn) {
  if (!pgn) return null;
  const tc = (pgn.match(/\[TimeControl "([^"]*)"\]/) || [])[1] || "";
  const clocks = [...pgn.matchAll(/\[%clk (\d+):(\d+):(\d+(?:\.\d+)?)\]/g)].map(m => +m[1] * 3600 + +m[2] * 60 + +m[3]);
  const term = (pgn.match(/\[Termination "([^"]*)"\]/) || [])[1] || "";
  return { tc, clocks, term };
}
export function clockData(pgn, nMoves) {
  const g = pgnInfo(pgn);
  if (!g) return { before: null, spent: null, base: null, term: "" };
  const [b, inc] = g.tc.split("+");
  if (!/^\d+$/.test(b)) return { before: null, spent: null, base: null, term: g.term };
  const base = +b, ic = +(inc || 0);
  if (g.clocks.length < nMoves) return { before: null, spent: null, base, term: g.term };
  const left = [base, base], before = [], spent = [];
  for (let i = 0; i < nMoves; i++) {
    const c = g.clocks[i];
    before.push(left[i % 2]);
    spent.push(Math.max(0, left[i % 2] + ic - c));
    left[i % 2] = c;
  }
  return { before, spent, base, term: g.term };
}

// ---------- Wendepunkt ----------
// Gewinnstellung ab WINNING, entschieden (verloren) unter DECIDED
export const WINNING = 0.75, DECIDED = 0.20;
// Wendepunkt einer Partie: der eigene Fehler mit dem groessten Verlust, solange die Partie noch offen war
// (Gewinnchance vorher >= DECIDED). Hatte man eine Gewinnstellung, zaehlen nur Zuege danach (dort ging der Sieg verloren).
// mine: eigene Zuege [{ply, before, loss, cls?}] (ply = Halbzug ab 1, before = eigene Gewinnchance vor dem Zug 0..1)
// w: eigene Gewinnchance je Stellung (w[0] = Startstellung) oder null. Gleichstand: der fruehere Zug.
export function firstWinning(w) { return w ? w.findIndex(x => x >= WINNING) : -1; }
export function turningPoint(mine, w = null) {
  const first = firstWinning(w);
  let tp = null;
  for (const m of mine) {
    if (first >= 0 && m.ply <= first) continue;
    if (m.before < DECIDED || !isError(m)) continue;
    if (!tp || m.loss > tp.loss) tp = m;
  }
  return tp;
}

// ---------- Luecken (Lektions-Empfehlung, Elo-Ziel) ----------
// Ein Thema ist eine Luecke, wenn es mindestens GAP_RATE Fehler pro Partie gibt und man GAP_MIN mehr macht als die Vergleichsgruppe.
export const GAP_RATE = 0.15, GAP_MIN = 0.08;
// rows: [{id, me, ref}] (Fehler pro Partie; ref = Vergleichsgruppe oder null) -> ids, groesster Abstand zuerst
export const gapOf = t => t.ref === null || t.ref === undefined ? t.me : t.me - t.ref;
export function gaps(rows, n = 3) {
  return rows.filter(t => t.me >= GAP_RATE && gapOf(t) >= GAP_MIN).sort((a, b) => gapOf(b) - gapOf(a)).slice(0, n).map(t => t.id);
}
// Verspielte Gewinne als Luecke: mindestens 25 % der Gewinnstellungen verspielt oder oefter als die Gegner
export const THROWN_RATE = 0.25;
export function collapseGap(thrown, oppThrown) {
  return thrown !== null && thrown !== undefined && (thrown >= THROWN_RATE || (oppThrown !== null && oppThrown !== undefined && thrown > oppThrown));
}

// ---------- Aufgaben ----------
// Aufgabe aus eigenem Fehler nur, wenn die Stellung vorher noch nicht verloren war
export const PUZZLE_MIN_BEFORE = 0.25, PUZZLE_FIND_LIMIT = 0.04;
// Erlaubter Verlust einer Antwort: "Fehler vermeiden" (avoid) bis zur Grenze der Fehlerklasse, "Zug finden" fast verlustfrei
export function puzzleLimit(avoid, loss) { return avoid ? (loss >= BLUNDER ? BLUNDER : BAD) : PUZZLE_FIND_LIMIT; }
// Antwort richtig? uci = Antwort, best = bester Zug, played = Partiezug, drop = Verlust an Gewinnchance, mate = Antwort setzt matt
export function attemptOk({ uci, best, played = null, drop = 1, limit = PUZZLE_FIND_LIMIT, mate = false }) {
  if (uci === best || mate) return true;
  return uci !== played && drop < limit;
}
// F8: Pruefung mit einer Suche. Die Antwort wird mit den besten Linien derselben Suche verglichen (MultiPV),
// nur ein Zug ausserhalb dieser Linien bekommt eine eigene Suche (searchmoves) in derselben Stellung.
export const PUZZLE_MULTIPV = 4;
// F7: Mehrzuegige Aufgaben ("Zug finden"): nach einer richtigen Antwort geht es weiter, wenn der naechste eigene Zug
// eindeutig ist (bester Zug mindestens PUZZLE_NEXT_UNIQUE Gewinnchance vor dem zweitbesten), die Stellung danach noch
// gewonnen bzw. klar besser ist und es kein reines Zurueckschlagen ist. Hoechstens PUZZLE_MAX_STEPS eigene Zuege.
// Eindeutig heisst: Abstand in Gewinnchance >= PUZZLE_NEXT_UNIQUE ODER in Centipawns >= PUZZLE_NEXT_CP
// (bei klar gewonnenen Stellungen liegen die Gewinnchancen eng beieinander, der Unterschied ist trotzdem eine Figur).
export const PUZZLE_MAX_STEPS = 3, PUZZLE_NEXT_UNIQUE = 0.15, PUZZLE_NEXT_CP = 200, PUZZLE_NEXT_MIN = 0.7;
// topCp/secondCp: Bewertung derselben Linien in Centipawns (Matt als grosse Zahl)
// top/second: Gewinnchance (0..1) der besten/zweitbesten Linie fuer die Seite am Zug; mate: Matt fuer die Seite am Zug (Zuege) oder null
export function puzzleContinues({ step, find, top, second = null, mate = null, recapture = false, legal = 2, topCp = null, secondCp = null }) {
  if (!find || step >= PUZZLE_MAX_STEPS || recapture) return false;
  if (legal <= 1) return false;                                   // erzwungen: kein Nachdenken noetig
  if (mate !== null && mate > 0) return true;                     // Mattfuehrung: jeder Zug zaehlt
  if (top < PUZZLE_NEXT_MIN) return false;
  if (second === null || top - second >= PUZZLE_NEXT_UNIQUE) return true;
  return topCp !== null && secondCp !== null && topCp - secondCp >= PUZZLE_NEXT_CP;
}
// Trainer-Falle ("Meine Schwaechen testen"): pass = Drohung erkannt, fail = Drohung zugelassen, null = unklar.
// Nach der Antwort ist der Bot am Zug. testWin = deine Gewinnchance, wenn du die Falle richtig behandelst (beim Stellen gemessen);
// bestWin = Gewinnchance des Bots mit seinem besten Zug; threatWin = Gewinnchance des Bots mit der Drohung.
// pass: deine Chance ist (fast) so gut wie erwartet. fail: die Drohung ist der beste Zug des Bots.
export const TRAP_MISSED = 0.08;
// F10 Chance (eigene Taktik): chanceWin = Gewinnchance des Spielers mit der Taktik (beim Stellen gemessen),
// nowWin = seine Gewinnchance nach seinem tatsaechlichen Zug. pass: (fast) so gut wie mit der Taktik.
export function chanceVerdict(chanceWin, nowWin) {
  return nowWin >= chanceWin - TRAP_MISSED ? "pass" : "fail";
}
export function trapVerdict(testWin, bestWin, threatWin = null) {
  if (testWin - (1 - bestWin) < TRAP_MISSED) return "pass";
  if (threatWin !== null && bestWin - threatWin < TRAP_MISSED) return "fail";
  return null;
}

// ---------- D3/D5: Details zu Aufgaben- und Lektionsversuchen (gespeichert, abgeglichen) ----------
const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
// Aufgabe: erster gezogener Zug, Zeit in Sekunden (gedeckelt), Tipp genommen, Loesung gezeigt. Nur gueltige Felder.
export const PUZZLE_SEC_MAX = 3600;
export function puzzleDetail(d) {
  const out = {};
  if (d && typeof d.uci === "string" && UCI.test(d.uci)) out.uci = d.uci;
  const sec = d ? Number(d.sec) : NaN;
  if (Number.isFinite(sec) && sec >= 0) out.sec = Math.min(PUZZLE_SEC_MAX, Math.round(sec));
  if (d && d.hint) out.hint = 1;
  if (d && d.shown) out.shown = 1;
  return out;
}
// Lektion: ein Durchgang mit den falschen Zuegen je Schritt (steps[i]) und den Schritten mit Tipp (hints).
export const LESSON_STEPS_MAX = 60;
export function lessonRun(lid, steps, hints, ts, id) {
  if (!Array.isArray(steps) || !steps.length) return null;
  const s = steps.slice(0, LESSON_STEPS_MAX).map(n => Math.max(0, Math.min(99, Math.round(Number(n) || 0))));
  const h = Array.isArray(hints) ? [...new Set(hints.map(Number).filter(i => Number.isInteger(i) && i >= 0 && i < s.length))].sort((a, b) => a - b) : [];
  return { id, lid, ts, steps: s, errors: s.reduce((a, b) => a + b, 0), hints: h };
}
