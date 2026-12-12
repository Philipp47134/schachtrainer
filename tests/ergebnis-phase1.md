# Ergebnis Phase 1 (12.12.2026)

Stand vor Phase 1 = main nach PR #15 (`gold-baseline.json`, `kontrolle-baseline.json`).

## Goldener Testsatz (247 bewertete Stellungen)
| Kategorie | n | richtig alt → neu | unsicher alt → neu | falsch alt → neu |
|---|---|---|---|---|
| Matt zugelassen | 16 | 100 → 100 % | 0 → 0 % | 0 → 0 % |
| Matt verpasst | 6 | 100 → 100 % | 0 → 0 % | 0 → 0 % |
| Material verloren | 104 | 62 → 66 % | 6 → 4 % | 33 → 30 % |
| Gewinn verpasst | 60 | 67 → 67 % | 8 → 10 % | 25 → 23 % |
| Remis zugelassen | 1 | 0 → 0 % | – | 100 → 100 % |
| Stellungsfehler | 60 | 60 → 62 % | 13 → 13 % | 27 → 25 % |
| **Gesamt** | 247 | **66 → 68 %** | 8 → 7 % | 27 → 25 % |

- Falsche Material- oder Matt-Behauptungen: 22 → 20
- Nur die 49 von Hand geprüften Stellungen: richtig 61 → 63 %
- 8 Stellungen besser, 1 schlechter (#111)

## Kontrollsatz (103 Stellungen, nicht zum Verbessern benutzt)
- Gesamt richtig 66 → 66 %, falsch 29 → 29 %.
- 1 besser, 1 schlechter (#1011).
- **Die Regel-Korrekturen wirken auf unbekannten Stellungen also kaum.** Die Trefferquote steigt erst mit Phase 2 und 3 (längere Varianten, Befund-System).

## Lerntipps (alle 5.406 Fehler aus 365 Partien)
| | alt | neu |
|---|---|---|
| Allgemeiner Ersatz-Tipp („Spiel die bessere Variante …“) | 831 | 0 |
| „Kein grober Fehler“ bei Fehler oder Patzer | 110 | 0 |
| Endspiel-Tipp vor Halbzug 40 | 136 | 5 (Stellung laut Material schon Endspiel) |
| Gleicher Tipp-Text in derselben Partie wiederholt | 29 % | 22 % |
