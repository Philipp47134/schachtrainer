// Tests fuer die Startseite "Heute" (js/heute.js): node tests/heute.mjs
import { plan, pickLesson, openingItem } from "../js/heute.js";
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log("FEHLER:", m); } else console.log("ok:", m); };
const th = (id, score, recurring, extra = {}) => ({ id, name: id, tip: "Tipp " + id, score, level: score == null ? "unbekannt" : score < 50 ? "schwach" : score < 75 ? "unsicher" : "gefestigt", recurring, trend: 0, tips: [], ...extra });
const lessons = [{ id: "t-fork", title: "Gabel", weak: ["myfork", "fork"] }, { id: "m-free", title: "Frei", weak: ["free", "hang"] }, { id: "s-trade", title: "Tausch", weak: ["collapse"] }];
const done0 = { puzzles: 0, ok: 0, by: {}, bot: 0, conv: 0, lessons: [] };
const base = { due: 0, reps: 0, avail: { hang: 20, fork: 20, free: 20 }, availAll: 50, done: done0, lessons, lessonsDone: [], level: 1000, open: 0 };

// 1. Reihenfolge kommt nur aus dem Lernkonto
let r = plan({ ...base, konto: { games: 20, themes: [th("hang", 30, true), th("fork", 45, true), th("free", 60, true), th("king", 20, false)] } });
ok(r.focus.id === "hang", "wichtigste Schwaeche = erstes wiederkehrendes Thema im Lernkonto");
ok(r.items.filter(i => i.kind === "puzzles").map(i => i.theme).join() === "hang,fork,free", "Aufgaben 8/5/3 in Konto-Reihenfolge");
ok(r.items.filter(i => i.kind === "puzzles").map(i => i.of).join() === "8,5,3", "Anzahlen 8/5/3");
ok(r.items.find(i => i.kind === "lesson").lesson === "m-free", "Lektion passt zur wichtigsten Schwaeche (hang -> m-free)");
ok(r.items.find(i => i.kind === "bot").optional, "Bot-Partie ist freiwillig");
ok(r.progress.of === 1 + 16 && r.progress.n === 0, "Fortschritt zaehlt nur Pflichtschritte");

// 2. Wiederholungen + Fortschritt
r = plan({ ...base, due: 3, reps: 2, done: { ...done0, puzzles: 4, ok: 3, by: { hang: 4 }, lessons: ["m-free"] }, lessonsDone: ["m-free"], konto: { themes: [th("hang", 30, true)] } });
const rep = r.items.find(i => i.kind === "rep");
ok(rep && rep.of === 5 && rep.n === 2, "fällige Wiederholungen: 2 von 5");
ok(r.items.find(i => i.kind === "lesson").n === 1, "heute erledigte Lektion bleibt abgehakt stehen");
ok(r.items.find(i => i.kind === "puzzles" && i.theme === "hang").n === 4, "Aufgaben heute je Thema gezaehlt");

// 3. Gewinn verwerten als Schwaeche -> Konvertieren
r = plan({ ...base, konto: { themes: [th("conv", 25, true), th("hang", 40, true)] } });
ok(r.items.some(i => i.kind === "conv" && i.of === 3), "Thema conv -> 3 Gewinnstellungen verwerten");
ok(r.items.find(i => i.kind === "lesson").lesson === "s-trade", "Lektion zu conv (weak collapse)");

// 4. Keine Schwaeche / zu wenig Daten
r = plan({ ...base, konto: { games: 2, themes: [th("hang", null, false)] } });
ok(r.focus === null, "ohne Daten keine Schwaeche");
ok(r.items.some(i => i.kind === "puzzles" && i.theme === "" && i.of === 10), "dann 10 Aufgaben aus deinen Partien");

// 5. Nicht mehr Aufgaben verlangen, als es gibt
r = plan({ ...base, avail: { hang: 2 }, konto: { themes: [th("hang", 30, true)] } });
ok(r.items.find(i => i.kind === "puzzles" && i.theme === "hang").of === 2, "Aufgabenzahl begrenzt auf vorhandene Aufgaben");

// 6. Alle passenden Lektionen erledigt -> Wiederholen, freiwillig
const pl = pickLesson([th("fork", 30, true)], lessons, ["t-fork"], []);
ok(pl.repeat && pl.L.id === "t-fork", "alle erledigt -> Lektion zum Wiederholen");

// 7. Eroeffnung (I7): ein wiederholter Eroeffnungsfehler pro Tag
const op = (p, extra = {}) => ({ family: "Sizilianisch", color: "b", n: 3, moveNo: 5, san: "Le7", best: "Sf6", puzzle: p, later: false, today: false, ...extra });
ok(openingItem([]) === null, "keine Eroeffnungsfehler -> kein Punkt");
ok(openingItem([op(null)]) === null, "ohne Aufgabe -> kein Punkt");
let oi = openingItem([op("g1:9", { later: true }), op("g2:11")]);
ok(oi && oi.puzzle === "g2:11" && oi.n === 0 && oi.of === 1, "spaeter faellige Aufgabe uebersprungen, naechste genommen");
ok(/Sizilianisch mit Schwarz, Zug 5 \(Le7 kam 3× vor\)/.test(oi.text), "Text nennt Eroeffnung, Farbe, Zug und Haeufigkeit");
oi = openingItem([op("g1:9", { later: true, today: true }), op("g2:11")]);
ok(oi.puzzle === "g1:9" && oi.n === 1, "heute geuebt -> abgehakt");
ok(openingItem([op("g1:9", { later: true })]) === null, "alle spaeter faellig -> kein Punkt");
r = plan({ ...base, openings: [op("g2:11")], konto: { themes: [th("hang", 30, true)] } });
ok(r.items.some(i => i.kind === "opening") && r.progress.of === 1 + 1 + 8, "Eroeffnung zaehlt im Tagesplan als Pflichtschritt");
r = plan({ ...base, konto: { themes: [th("hang", 30, true)] } });
ok(!r.items.some(i => i.kind === "opening"), "ohne openings-Eingang unveraendert");
console.log(fail ? `${fail} Fehler` : "alle Tests ok");
process.exit(fail ? 1 : 0);
