# Automatischer Prüfer (Plan „1+2“, 15.12.)

## Werkzeuge
- `node tests/werkzeuge/pruefer-daten.mjs <chess.com-Archive> <ausgabe.json> [Anzahl] <import_analysis*.json …>`:
  eigene Fehler (Fehler/Patzer/verpasst) aus den ausgewerteten Partien, ohne die Partien von Satz B und C; je Fehler
  Nachanalyse wie in der App und Stockfish-16-Varianten vor/nach dem Zug (MultiPV 2, 0,7 s). Ergebnis 15.12.:
  1.237 Fehler aus 366 Partien, 59 min (liegt in /mnt/project-files/phase-j/pruefer/daten.json, 2,5 MB, nicht im Repo).
- `node tests/werkzeuge/pruefer.mjs <daten.json> [--hand stufe] [--liste] [--json out.json]`: Urteil je Erklärung
  (bestätigt / teilweise / widerlegt / übersehen / stellung / allgemein), siehe Kopf der Datei.

## Eichung an der Handbewertung (Satz A und B, Stand EXPLAIN_VERSION 23)
| Urteil | Satz A (R/T/F/G) | Satz B (R/T/F/G) |
|---|---|---|
| bestätigt | 57 / 8 / 1 / 0 | 48 / 11 / 5 / 0 |
| widerlegt | 1 / 1 / 1 / 0 | 3 / 2 / 3 / 0 |
| stellung | 6 / 6 / 2 / 8 | 3 / 7 / 2 / 6 |
„bestätigt“ ist zu rund 80 % auch von Hand richtig. Stellungstexte kann der Prüfer nicht beurteilen.

## Ist-Stand auf 1.237 eigenen Fehlern
| | Anteil |
|---|---|
| bestätigt | 63 % |
| teilweise | 5 % |
| widerlegt | 7 % |
| übersehen (Stellungstext, Stockfish zeigt ≥ 2 Bauern Material) | 4 % |
| stellung (nicht prüfbar) | 16 % |
| allgemein (Rückfalltext) | 5 % |

Nach Zugklasse: Patzer 82 % bestätigt, verpasste Chancen 60 %, **Fehler (9–20 %) nur 45 %** (27 % Stellungstexte).
Nach Phase: Eröffnung 53 %, Mittelspiel 64 %, Endspiel 70 % bestätigt.
Unsichere Texte: „zweite, kürzere Prüfung“ 190 (13 % widerlegt), „Verlust spät“ 63 (35 % widerlegt),
„Nebenvariante“ 37 (38 % widerlegt), Stellungstext bei Patzer 80 (24 % übersehen). Sichere Texte: 2 % widerlegt.

## Schritt 2 (weniger falsche Aussagen) – gemessen, nicht eingebaut
- Abstimmung über die gleich starken Antworten der Nachanalyse, wenn kurze und lange Prüfung sich widersprechen:
  ändert nur 1 von 575 Texten.
- Nebenvarianten-Aussage nur bei Patzern/verpassten Chancen: widerlegt 82 → 77, aber Gold und Kontrolle je 1 schlechter.

## Stellungstexte mit Stockfish 11 prüfen (15.12., Schwerpunkt Stellungsfehler)

`node tests/werkzeuge/stellung-daten.mjs <daten.json> <stockfish11>` ergänzt je Fehler die Bewertungsteile der klassischen
Stockfish-11-Bewertung (Königssicherheit, Mobilität, Bauern, Freibauern, Raum, Drohungen …) an den ruhigen Endstellungen der
Stockfish-16-Varianten. Der Prüfer teilt Stellungstexte dann in `stellung+` (der passende Teil ist mindestens 0,3 Bauern schlechter)
und `stellung-` (nicht gestützt).

| Satz | stellung+ | stellung- |
|---|---|---|
| 1.237 eigene Fehler | 91 | 89 |
| A (Hand) | 10: R 4, T 2, F 1, G 3 | 9: R 0, T 4, F 1, G 4 |
| B (Hand) | 11: R 3, T 5, G 3 | 6: R 0, T 1, F 2, G 3 |

Ungestützte Stellungstexte waren von Hand nie richtig. Gestützt heißt aber noch nicht richtig (R 7 von 21).

Positionsfälle (gleiches Material am Ende beider Stockfish-16-Varianten, 202 Fehler), größter Verlust nach Stockfish 11:
Königssicherheit 58, Drohungen am Variantenende 41, Mobilität 22, Freibauern 13, Bauern 11, Türme 6, Rest wenige.

Grenze: Derselbe Bewertungsteil an den Enden der App-Varianten und der Stockfish-16-Varianten stimmt nur in rund der Hälfte der
Fälle überein (Königssicherheit ≤ −0,5 auf App-Varianten: 42 von 82 auch auf Stockfish-Varianten). Ein nachgebautes Maß für die
Königsgefahr trifft auf den App-Varianten 50–55 % (Grundrate 40 %). Statische Merkmale am Ende einer Variante sind deshalb kein
sicherer Beleg für die Hauptursache.
