// Startseite "Heute": baut den Tagesplan nur aus dem Lernkonto (konto.js) und dem, was heute schon erledigt ist.
// Keine eigene Empfehlungslogik: welche Schwaeche zuerst kommt, entscheidet allein die Reihenfolge im Lernkonto.
// Reine Funktion ohne Browser, Engine oder Speicher (testbar mit node tests/heute.mjs).
//
// Eingang (backend.today baut ihn):
//   konto:   backend.lernkonto()  { themes: [{ id, name, tip, score, level, recurring, trend, tips, ... }] }, schon sortiert
//   due:     Zahl der jetzt faelligen Wiederholungen
//   reps:    Zahl der heute schon gemachten Wiederholungen (Aufgaben, die vor heute schon einmal dran waren)
//   avail:   { thema: Zahl der Aufgaben, die es zu diesem Thema gerade gibt (neu oder faellig) }
//   done:    { puzzles, ok, by: { thema: n }, bot, conv, lessons: [Lektions-ids, heute erledigt] }
//   lessons: [{ id, title, weak: [...], steps: n }]  (weak "collapse" = Thema "conv")
//   lessonsDone: [ids]   level: Bot-Stufe fuer die Trainingspartie   open: nicht ausgewertete Partien
//   main:    { open: Partien von gestern/heute, deren Hauptfehler noch keinen Merksatz hat, done: heute geschrieben, gid }
//   rules:   { due: faellige Merksaetze, done: heute abgefragt }  (merksatz.js)
//   openings: wiederholte Eroeffnungsfehler (I7), wichtigster zuerst:
//            [{ family, color, n, moveNo, san, best, puzzle, later: Aufgabe erst spaeter wieder faellig, today: heute geuebt }]
//
// Ausgang: { focus, items: [{ kind, text, n, of, optional, theme?, lesson?, level? }], progress: { n, of, pct, all }, today }

import { ASK_MAX, MAIN_MAX } from "./merksatz.js";
export const PLAN = [8, 5, 3];       // Aufgaben pro Tag fuer die 3 wichtigsten Schwaechen
export const CONV_PLAN = 3;          // Gewinnstellungen verwerten, wenn "Gewinn verwerten" eine der Schwaechen ist
export const FREE = 10;              // ohne erkannte Schwaeche: Aufgaben aus deinen Partien

// E6: Themen, die der Trainer-Bot gezielt testen kann (Schluessel von weakness.weights)
export const BOT_THEMES = ["king", "diag", "fork", "hang", "threat", "pin", "free", "myfork", "mypin", "mymate"];
// Schwerpunkt der Trainingspartie: die wichtigste Schwaeche, die der Bot testen kann; sonst das schwaechste testbare Thema
export function botTheme(konto, focusList) {
  const ok = t => BOT_THEMES.includes(t.id);
  return focusList.find(ok) || (konto && konto.themes || []).find(t => ok(t) && t.score != null && t.level !== "gefestigt") || null;
}

const lessonThemes = L => L.weak.map(w => w === "collapse" ? "conv" : w);

// Die wichtigsten Schwaechen: wiederkehrend und mit Beherrschungswert, in der Reihenfolge des Lernkontos (max. 3)
export function focusThemes(konto) {
  return (konto && konto.themes || []).filter(t => t.recurring && t.score != null).slice(0, PLAN.length);
}

// Passende Lektion: zur wichtigsten Schwaeche zuerst, sonst zur naechsten. Heute erledigt bleibt stehen (abgehakt),
// sonst die erste noch nicht erledigte; sind alle erledigt, eine zum Wiederholen.
export function pickLesson(themes, lessons, lessonsDone, today) {
  for (const t of themes) {
    const fit = lessons.filter(L => lessonThemes(L).includes(t.id));
    if (!fit.length) continue;
    const L = fit.find(x => today.includes(x.id)) || fit.find(x => !lessonsDone.includes(x.id));
    if (L) return { L, theme: t, repeat: false, done: today.includes(L.id) };
    return { L: fit[0], theme: t, repeat: true, done: false };
  }
  return null;
}

// Eroeffnung (I7): ein wiederholter Eroeffnungsfehler pro Tag als Aufgabe. Heute geuebt = abgehakt;
// sonst der wichtigste, dessen Aufgabe nicht erst spaeter wieder faellig ist.
const COLOR = { w: "Weiß", b: "Schwarz" };
export function openingItem(list) {
  const c = (list || []).filter(x => x.puzzle);
  const x = c.find(o => o.today) || c.find(o => !o.later);
  if (!x) return null;
  return { kind: "opening", text: `Eröffnung üben: ${x.family} mit ${COLOR[x.color] || x.color}, Zug ${x.moveNo} (${x.san} kam ${x.n}× vor)`,
    n: x.today ? 1 : 0, of: 1, puzzle: x.puzzle, theme: "opening" };
}

export function plan(inp) {
  const konto = inp.konto || { themes: [] }, done = inp.done, avail = inp.avail || {};
  const focusList = focusThemes(konto);
  // Wichtigste Schwaeche: erste wiederkehrende; gibt es keine, das schwaechste bekannte Thema (nur zur Info)
  const focus = focusList[0] || konto.themes.find(t => t.score != null && t.level !== "gefestigt") || null;
  const items = [];
  // Merksaetze zuerst: Hauptfehler festhalten, solange die Partie frisch ist, dann alte Regeln aus dem Kopf abrufen
  const mainN = Math.min(inp.main ? inp.main.done : 0, MAIN_MAX), mainAll = inp.main ? Math.min(MAIN_MAX, mainN + inp.main.open) : 0;
  if (mainAll) items.push({ kind: "main", text: `Hauptfehler festhalten: ${mainAll} ${mainAll === 1 ? "Partie" : "Partien"}`, n: mainN, of: mainAll, game: inp.main.gid || null });
  const askN = Math.min(inp.rules ? inp.rules.done : 0, ASK_MAX), askAll = inp.rules ? Math.min(ASK_MAX, askN + inp.rules.due) : 0;
  if (askAll) items.push({ kind: "rule", text: `${askAll} ${askAll === 1 ? "Merksatz" : "Merksätze"} abfragen`, n: askN, of: askAll });
  const repsAll = inp.due + inp.reps;
  if (repsAll > 0) items.push({ kind: "rep", text: `${repsAll} ${repsAll === 1 ? "fällige Wiederholung" : "fällige Wiederholungen"}`, n: Math.min(inp.reps, repsAll), of: repsAll });
  const les = pickLesson(focusList.length ? focusList : focus ? [focus] : [], inp.lessons, inp.lessonsDone, done.lessons);
  if (les) items.push({ kind: "lesson", text: `Lektion: ${les.L.title}${les.repeat ? " (wiederholen)" : ""}`, n: les.done ? 1 : 0, of: 1,
    optional: les.repeat, lesson: les.L.id, theme: les.theme.id });
  const op = openingItem(inp.openings);
  if (op) items.push(op);
  let k = 0;
  for (const t of focusList) {
    if (t.id === "conv") { items.push({ kind: "conv", text: `${CONV_PLAN} Gewinnstellungen verwerten`, n: Math.min(done.conv, CONV_PLAN), of: CONV_PLAN, theme: "conv" }); continue; }
    const want = PLAN[k++], n = Math.min(done.by[t.id] || 0, want);
    const total = Math.max(Math.min(want, (avail[t.id] || 0) + n), n);   // nicht mehr verlangen, als es Aufgaben gibt
    if (!total) continue;
    items.push({ kind: "puzzles", text: `${total} Aufgaben: ${t.name}`, n, of: total, theme: t.id });
  }
  if (!focusList.some(t => t.id !== "conv")) {
    const n = Math.min(done.puzzles, FREE), total = Math.max(Math.min(FREE, (inp.availAll ?? FREE) + n), n);
    if (total) items.push({ kind: "puzzles", text: `${total} Aufgaben aus deinen Partien`, n, of: total, theme: "" });
  }
  if (inp.level) {
    const bt = botTheme(konto, focusList);
    items.push({ kind: "bot", text: `1 Partie gegen Bot ${inp.level} mit „Meine Schwächen testen“${bt ? `, Schwerpunkt: ${bt.name}` : ""}`,
      n: Math.min(done.bot, 1), of: 1, optional: true, level: inp.level, ...(bt ? { theme: bt.id, themeName: bt.name } : {}) });
  }
  const req = items.filter(i => !i.optional);
  const n = req.reduce((s, i) => s + Math.min(i.n, i.of), 0), of = req.reduce((s, i) => s + i.of, 0);
  return { focus, focusList: focusList.map(t => t.id), items,
    progress: { n, of, pct: of ? Math.round(100 * n / of) : 0, all: req.length > 0 && req.every(i => i.n >= i.of) },
    today: { puzzles: done.puzzles, ok: done.ok, reps: inp.reps, lessons: done.lessons.length, bot: done.bot, conv: done.conv },
    open: inp.open || 0, games: konto.games || 0 };
}
