// Lektionen (F6): Aufbau und Legalitaet ohne Engine pruefen. Engine-Pruefung: python3 tests/werkzeuge/lektionen-pruefen.py
import { LESSONS, CATS } from "../js/lessons.js";
import { Board } from "../js/pc.js";
import { THEMES } from "../js/weakness.js";

let ok = 0, bad = 0;
const check = (c, msg) => { if (c) ok++; else { bad++; console.log("FEHLER:", msg); } };

check(LESSONS.length >= 25, `mindestens 25 Lektionen (${LESSONS.length})`);
for (const [k] of CATS) check(LESSONS.filter(L => L.cat === k).length >= 5, `Kategorie ${k} hat mindestens 5`);
const ids = new Set();
for (const L of LESSONS) {
  check(!ids.has(L.id), `${L.id} doppelt`); ids.add(L.id);
  check(CATS.some(c => c[0] === L.cat), `${L.id}: Kategorie ${L.cat}`);
  for (const w of L.weak) check(w === "collapse" || w in THEMES, `${L.id}: unbekanntes Thema ${w}`);
  check(L.practice === "" || L.practice === "conv" || L.practice in THEMES, `${L.id}: Uebung ${L.practice}`);
  let fen = null;
  L.steps.forEach((s, i) => {
    fen = s.fen || fen;
    check(!!fen, `${L.id}#${i}: keine Stellung`);
    const b = new Board(fen), legal = new Set(b.legal_moves().map(m => m.uci()));
    check(s.ask && s.hint && s.good && s.ok.length, `${L.id}#${i}: Texte/ok fehlen`);
    for (const u of [...s.ok, ...Object.keys(s.also || {}), ...Object.keys(s.bad || {})]) check(legal.has(u), `${L.id}#${i}: ${u} nicht legal`);
    // Folgeschritt ohne fen setzt nach ok[0] + reply fort: dann darf es nur einen richtigen Zug geben
    const next = L.steps[i + 1];
    if (next && !next.fen) check(s.ok.length === 1 && !Object.keys(s.also || {}).length, `${L.id}#${i}: Folgeschritt ohne fen, aber mehrere richtige Zuege`);
    b.push_uci(s.ok[0]);
    if (s.reply) { check(new Set(b.legal_moves().map(m => m.uci())).has(s.reply), `${L.id}#${i}: Antwort ${s.reply} nicht legal`); b.push_uci(s.reply); }
    fen = b.fen();
  });
}
// Jedes Brett-Thema aus dem Profil hat mindestens eine Lektion (ausser Zeitnot, das ist kein Brettmotiv)
for (const t of Object.keys(THEMES)) if (t !== "time") check(LESSONS.some(L => L.weak.includes(t)), `Thema ${t} ohne Lektion`);
check(LESSONS.some(L => L.weak.includes("collapse")), "verspielte Gewinne ohne Lektion");
console.log(`${ok} ok, ${bad} Fehler`);
process.exit(bad ? 1 : 0);
