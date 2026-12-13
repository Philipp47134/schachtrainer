# Phase C: Gemeinsame Erkennungslogik – Ergebnis

## Was jetzt gemeinsam ist
- **`js/motive.js`** – eine Motiverkennung für alle Bereiche: Gabel, Fesselung/Spieß, Abzug, Opfer, gefangene Figur, lange Diagonale
  (dazu `VAL`, `see`, Raster-Hilfen). Benutzt von Erklärungen (`explain.js`), Schwächenprofil (`weakness.js`), Taktikstatistik
  (`tactics.js`), Zugklassen/!! (`analysis.js`) und Trainer-Fallen (`trainer.js`). Vorher gab es Gabel 3×, Fesselung/Spieß 3×, Opfer 2×.
- **`js/regeln.js`** – alle Definitionen an einer Stelle:
  - Fehler: Ungenauigkeit/Fehler/Patzer (0,05/0,10/0,20), `isError` = Fehler, Patzer oder Verpasst.
  - Phase: Eröffnung bis **Zug 12** (vorher Profil 10, Erklärung 12), Endspiel ab höchstens 26 Punkten Figuren.
  - Zeit: Zeitnot unter 10 % der Grundzeit (mind. 10 s); „zu schnell“ = höchstens 3 s, nur ab 10 min Grundzeit und ab Halbzug 16
    (vorher: Profil ab 10 min, „Warum verloren?“ ab 5 min und ohne Eröffnungsgrenze, Verspielte Gewinne ganz ohne Grenze).
  - Wendepunkt: eigener Fehler mit dem größten Verlust, solange die Gewinnchance vorher mindestens 20 % war; hatte man eine
    Gewinnstellung (≥ 75 %), nur Züge danach. Gleich für „Warum verloren?“, Verspielte Gewinne und Konvertieren.
  - Lücken: mindestens 0,15 Fehler pro Partie und 0,08 mehr als die Vergleichsgruppe. Gleich für Lektions-Empfehlung
    (Vergleich: eigene Gegner) und Elo-Ziel (Vergleich: Spieler auf Ziel-Niveau). Verspielte Gewinne zählen als Lücke ab 25 %
    oder öfter als die Gegner (Tagesplan und die Lektionen „Quadratregel“ und „Mit Vorteil abtauschen“, die vorher nie empfohlen wurden).
  - Aufgabenprüfung: Grenze je Aufgabe, Antwort richtig/falsch, Urteil der Trainer-Falle.

## Messung (ohne Engine)
**Erklärungen:** Gold und Kontrolle mit Nachanalyse vorher/nachher byte-gleich (Tag, Text, Bewertung jeder Stellung),
`explain-unit.mjs` 895/895. `EXPLAIN_VERSION` bleibt 7.

**365 Partien** (`werkzeuge/bereiche-messen.mjs`, jede Partie aus Sicht beider Farben; die Daten haben keine Farbe/Ergebnis/Uhren):

| | vorher | nachher |
|---|---|---|
| Eigene Fehler Eröffnung / Mittelspiel / Endspiel | 773 / 1654 / 607 | 1060 / 1361 / 604 |
| Taktikstatistik (alle Typen) | – | unverändert |
| Profil-Themen außer Phase | – | unverändert bis auf „Eigene Fesselung übersehen“ 132 → 131 |
| Verspielte Gewinne: Wendepunkt gleich wie bei „Warum verloren?“ | 306 von 375 | 375 von 375 |
| Verspielte Gewinne: Wendepunkt-Phase Eröffnung / Mittel / Endspiel | 76 / 488 / 186 | 132 / 420 / 198 |
| Echte Niederlagen (Bewertung am Ende < 30 %): Wendepunkt geändert | – | 9 von 338, keiner fällt weg |

Die Unterschiede kommen nur aus den vereinheitlichten Definitionen: Phase bis Zug 12, Fehler nach Zugklasse
(9 von ~24 000 Zügen alter Analysen hatten Klasse und Verlust widersprüchlich), Wendepunkt nach der Gewinnstellung.

## Tests
```
node tests/bereiche-unit.mjs     # 88 Einzeltests: regeln, motive, Analyse, Profil, Warum verloren, Verspielte Gewinne, Konvertieren, Aufgaben
node tests/werkzeuge/bereiche-messen.mjs /pfad/zu/data ausgabe.json   # Vorher/Nachher-Messung (ca. 3 min)
```
Testsätze `gold.json`, `kontrolle.json` und alle Baselines unverändert.

## Gespeicherte Daten
`weakness.VERSION` 3 (Profil wird beim Öffnen neu berechnet), `tactics.VERSION` 2, `WHY_VERSION` 2, `sw.js` v24.
