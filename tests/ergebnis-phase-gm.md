# Phase GM: Großmeister-Faktoren in den Erklärungen (14.12.)

Auftrag: „alle fortgeschrittenen Faktoren, auf die ein Großmeister immer schaut, einbauen“. Auslöser: 5.Lxe5 in
1.d4 Sc6 2.Lf4 e5 3.dxe5 d6 4.e3 Sxe5 wurde als „Entwicklung vernachlässigt“ erklärt.

## Beleg-Regel (wie Phase H)
Ein Befund erscheint nur, wenn beide Engine-Varianten (Partiezug + Widerlegung, bester Zug + Fortsetzung) am Ende
gleiches Material haben, das Merkmal am Ende der Widerlegung und 2 Halbzüge davor besteht, in der besten Variante nicht,
vorher nicht. Neu: Die GM-Faktoren gelten auch für **Ungenauigkeiten** (dort nur sie, nicht die alten Phase-H-Befunde),
nur bei Bewertung vorher höchstens ±3, nie bei Patzern. EXPLAIN_VERSION 15 (alte Analysen werden beim Start neu erklärt).

## Eingebaut (js/strategie.js, Gruppe 4.5)
| Faktor | Tag | Zusatzbeleg | Treffer in 3.555 echten Zügen (Ungenauigkeit+Fehler) | Handprüfung |
|---|---|---|---|---|
| Läuferpaar / Läufer gegen Springer ohne Not | Läuferpaar abgegeben | in der Widerlegung wird wirklich ein eigener Läufer gegen einen Springer getauscht; Text sagt, wer tauscht (eigener Zug / später / Springer schlägt Läufer) | 30 Haupt, 2 Neben | ~26 klar richtig, 4 strittig (Ursache eher Taktik/Bauer, Aussage aber wahr) |
| Entwicklungsvorsprung / Initiative | Entwicklungsrückstand | nur bis Zug 15, beide Damen da, Gegner ≥ 2 Schritte voraus (Leichtfiguren + Rochade) | 9 Haupt, 2 Neben | 8 richtig, 1 strittig |
| Freibauer im Mittelspiel | Freibauer für den Gegner | beide Seiten ≥ 3 Figuren, Freibauer gedeckt oder schon in der eigenen Hälfte | 3 Haupt, 1 Neben | 2 richtig, 1 strittig (taktische Stellung) |
| Raumvorteil | Raumnachteil | Mittelspiel mit Damen, ≥ 2 gegnerische Bauern c–f auf der 5. Reihe, eigene nicht | 1 Haupt, 1 Neben | beide richtig |

Philipps Fall 5.Lxe5: jetzt „Läuferpaar abgegeben. Mit Lxe5 gibst du deinen Läufer für einen Springer her. Danach hat der
Gegner das Läuferpaar (am Ende der Variante Läufer auf c8 und f8) …“ (Einzeltest + Browser-Test).

## Geprüft, nicht belegbar (nicht eingebaut)
Werkzeug: `node tests/werkzeuge/gm-kandidaten.mjs` (SHOW=… zeigt die Fälle).
- Bauernmehrheit / Minoritätsangriff: 22 Treffer, fast alle Eröffnungsstellungen ohne Bezug zur Bewertung (Rauschen).
- Farbkomplexe (fehlender Läufer einer Farbe + Felder dieser Farbe): 16 Treffer, überwiegend taktische Stellungen, nicht trennbar.
- Prophylaxe (bester Zug verhindert die gegnerische Antwort): 38 von 88 Strategie-Befunden, aber fast nur „Zurückschlagen geht nicht mehr“ – keine echte Prophylaxe; die 7 Bauern-Fälle gemischt.
- Weitere Tauschentscheidungen (guten gegen schlechten Läufer getauscht): 1 Treffer.
- Figurenkoordination (unverbundene Türme): schon in Phase H 0 Treffer.
- Lange Diagonale, Löcher ohne Figur: schon in Phase H zu unsicher.

## Tests
- `node tests/strategie-unit.mjs`: 95 (neu 28: Merkmale an Lehrbuchstellungen, echte Engine-Daten `tests/gm-faelle.json`, Gegenproben Patzer und +4,7).
- `node tests/explain-unit.mjs` 918, gut-unit 14, bereiche-unit 88, endgame-unit 59, lektionen-unit 425, eroeffnung-unit 58: alle ok.
- Gold/Kontrolle gegen B5b: 0 besser, 0 schlechter (dort nur Fehler/Patzer; 2 Erklärungen zeigen neue Befunde).
- Browser: `node tests/gm-browser.mjs [import_analysis*.json] [--shots Ordner]` (PC + Handy, 366 Partien): alte Erklärung wird ersetzt, jede neue Art erscheint in der Partieanalyse, keine Konsolenfehler.

## Zusammenführung mit PR #53
PR #53 (anderer Thread, gleicher Auftrag) hat parallel eine einfache Tauschregel „Läuferpaar abgegeben“ (Gruppe 5: Läufer schlägt Springer,
Rückschlag ist die Engine-Antwort) und die Sperre „kein Entwicklung vernachlässigt bei Schlagzügen“ gebracht. Beides bleibt.
Der belegte GM-Befund (Gruppe 4.5) hat Vorrang; die einfache Regel greift nur, wenn er nicht greift (z. B. bei Patzern).
Den Damentausch in der Variante nennt jetzt auch der GM-Befund. EXPLAIN_VERSION 15. Echte Züge: „Läuferpaar abgegeben“ 48× als Hauptursache (beide Regeln).
