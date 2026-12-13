# Ergebnis Phase 4: neue taktische Motive (13.12.2026)

Vorher = Stand nach Phase 3 (main nach PR #19), gespeichert als `tests/gold-phase3.json` / `tests/kontrolle-phase3.json`.
```
node tests/gold.mjs --deep --compare tests/gold-phase3.json
node tests/gold.mjs --set kontrolle --deep --compare tests/kontrolle-phase3.json
```
`gold.json`, `kontrolle.json`, `gold-baseline.json`, `kontrolle-baseline.json` und die `*-deep.json` sind unverändert.

## Geänderte Dateien
| Datei | Änderung |
|---|---|
| `js/explain.js` | Neue Befunde: Überlastung, Ablenkung, Zwischenzug, Damenfesselung, Umwandlung, Dauerschach/Patt, zweizügige Drohung (je „zugelassen“ und „übersehen/verpasst“); Hilfen `steps`, `perpetual`, `promotionOf`, `pinnerOf`, `overload`; Lerntipps; `EXPLAIN_VERSION` 7 |
| `js/befund.js` | Art `remis`: Remis zugelassen vor Material (wie der Prüfer), Remis verpasst nach Material; verpasstes Dauerschach als Nebenursache; zugelassenes Patt/Dauerschach als Nebenursache neben „Matt verpasst“ |
| `sw.js` | v23 |
| `tests/gold.mjs` | neue Tags den Kategorien zugeordnet (Remis verpasst = eigene Kategorie, zählt nicht als richtig), Auswertung je Motiv |
| `tests/explain-unit.mjs` | Tests für Überlastung, Ablenkung (mit Gegenprobe ohne Beleg), Patt, Dauerschach (mit Gegenprobe Bewertung ≠ 0); Se1-Test erwartet jetzt „Damenfesselung zugelassen“ |
| `tests/gold-phase3.json`, `tests/kontrolle-phase3.json` (neu) | Ergebnis Phase 3 als Vergleichsstand |

## Belege je Motiv (ohne Beleg kein Befund)
- **Überlastung / Ablenkung**: In den ersten zwei Zügen der Variante zieht eine Seite auf X, der Verteidiger D schlägt dort, danach wird der Stein auf Y mit Gewinn geschlagen. D hat Y vorher gedeckt und danach nicht mehr; solange D stand, war der Schlag auf Y kein Gewinn. Y wird in der Variante wirklich geschlagen und die Bilanz ist negativ (bzw. positiv). Überlastung = D deckte auch X (zwei Aufgaben), sonst Ablenkung.
- **Zwischenzug**: Nach dem eigenen Schlag war das Zurückschlagen möglich, der Gegner gibt aber erst Schach oder schlägt anderswo und schlägt im 2. oder 3. Zug auf demselben Feld zurück; netto-Verlust früh in der Variante. Verpasst: umgekehrt in der besten Variante.
- **Damenfesselung**: Die Dame ist an den König gefesselt (durch die Antwort des Gegners oder durch den eigenen Zug) und geht in der Variante netto verloren. Sonst bleibt es bei der allgemeinen Fesselung.
- **Umwandlung**: Der Gegner wandelt in der Variante (bis 14 Halbzüge) um, behält netto ≥ 3 Bauern, die Bewertung bestätigt es, in der besten Variante wandelt er nicht (so früh) um.
- **Dauerschach / Patt**: Stellungswiederholung nach lauter Schachs bzw. Patt in der Variante, eine Seite stand ≥ 1,5 besser, die andere Variante steht bei 0 (±0,5).
- **Zweizügige Drohung**: Nullzug-Drohung, deren erster Zug kein Schlag ist und deren Ziel im zweiten Zug fällt; genau dieser Stein geht nach dem Partiezug verloren.

## Vorher – nachher (mit Nachanalyse)
| Kennzahl | Gold Phase 3 | Gold Phase 4 | Kontrolle Phase 3 | Kontrolle Phase 4 |
|---|---|---|---|---|
| Hauptursache richtig | 180 (73 %) | **181 (73 %)** | 74 (72 %) | 74 (72 %) |
| Nebenursachen gefunden | 26/83 | 26/83 | 13/53 | 13/53 |
| Nebenursachen belegt / falsch / nicht prüfbar | 19/5/26 | 20/5/26 | 12/0/16 | 12/0/17 |
| Falsche konkrete Behauptungen | 37 | 37 | 10 | 10 |
| Falsche Erklärungen ohne Unsicher | 25 | 25 | 20 | 20 |
| Als unsicher gekennzeichnet | 80 | 79 | 25 | 25 |
| Einzelfälle besser / schlechter | | 1 / 0 | | 0 / 0 |

Ohne Nachanalyse (Gold): 175 → 176 richtig, falsche konkrete Behauptungen 32 → 32, unmarkiert falsch 41 → 42 (#63, siehe unten).
Gegen die Baselines vor Phase 1: Gold 40 besser / 22 schlechter, Kontrolle 10 / 5 (Phase 3: 39/22 und 10/5).

## Motive (Gold + Kontrolle, mit Nachanalyse)
Erkannt = belegter Befund. Hand geprüft = die Aussage des Motivs stimmt am Brett.
| Motiv | erkannt | Hauptursache (davon richtig laut Prüfer) | Hand geprüft |
|---|---|---|---|
| Umwandlung zugelassen | 6 | 2 (2) | 6/6 |
| Umwandlung verpasst | 2 | 2 (2) | 2/2 |
| Damenfesselung zugelassen | 3 | 1 (1) | 3/3 |
| Damenfesselung übersehen | 2 | 2 (2) | 2/2 |
| Zweizügige Drohung übersehen | 7 | 7 (4) | 7/7 (3× erwartet der Prüfer „Stellung“) |
| Dauerschach zugelassen | 1 | 1 (1) | 1/1 |
| Dauerschach verpasst | 2 | 0 (als Nebenursache) | 2/2 |
| Zwischenzug (des Gegners / übersehen) | 2 | 2 (2) | 2/2 |
| Überlastung übersehen | 1 | 1 (1) | 1/1 |
| Ablenkung, Patt | 0 | – | nur Einzeltests |

Der Prüfer kennt nur „Umwandlung“ (Hinweis), „Dame an König gefesselt“ und „Remis zugelassen“; die übrigen Motive sind von Hand geprüft.
Ein Prüfer-Hinweis „Gegner wandelt um“ steht bei 11 Stellungen; 5 davon erkennt die App als Umwandlung (die anderen 6: die neue Figur wird sofort zurückgewonnen, netto kein Gewinn, oder die Umwandlung liegt außerhalb der App-Variante). Dazu #162 (Matt durch Umwandlung, Hauptursache bleibt Matt).

## Beispiele
- **#228 Tg1** (vorher „Königsangriff zugelassen“, falsch): „Nach Tg1 rettet sich der Gegner mit Dauerschach ins Remis … Die Bewertung fällt von +9,8 auf 0,0.“
- **#1071 Kh4** (vorher „Der Gegner gewinnt die Dame“): „Nach Kh4 ist der Bauer auf g4 nicht mehr aufzuhalten: In der Variante wandelt er auf h8 in eine Dame um.“
- **#141 Sxd1** (vorher „Taktik des Gegners übersehen“): „Nach Sxd1 schlägt der Gegner nicht sofort zurück, sondern schiebt den Zwischenzug Lxa5 ein. Erst danach folgt Txd1.“
- **#142 gxh4+**: „Statt sofort gxh4+ zu spielen, gab es den Zwischenzug Te3+. Auf h4 schlagen konntest du danach immer noch.“
- **#50 Se1**: „Tfc8 fesselt die Dame auf c2 an den König … ist gegen den Turm nicht mehr zu retten.“
- **#42 Sb3**: „Der Bauer auf b7 war überlastet: Er deckte den Springer auf c6 und den Bauern auf a6 zugleich. Nach Sxc6 bxc6 hätte Dxa6 den Bauern gewonnen.“
- **#103 Te1**: „Der Gegner drohte schon vorher eine Kombination über zwei Züge: erst Lc8+, dann fällt die Dame auf a6.“

## Laufzeit
Nur die Erklärung (Node, 247 Stellungen): mit Nachanalyse 275 → 307 ms je Fehler, ohne 79 → 89 ms. Engine-Nachanalyse unverändert.

## Offene Probleme
1. Überlastung/Ablenkung und Patt kommen in den echten Partien kaum vor (1 bzw. 0 Treffer); das Muster ist streng (Verteidiger schlägt, danach fällt der zweite Stein sofort). Längere Ablenkungen werden nicht erkannt.
2. „Dauerschach verpasst“ ohne Nachanalyse (#63) wird Hauptursache; die Aussage stimmt, der Prüfer erwartet aber „Stellung“ (kennt Remis verpasst nicht) → zählt als falsch.
3. Zweizügige Drohung: 3 von 7 Hauptursachen sieht der Prüfer als Stellungsfehler (die Drohung stimmt, ist aber laut Tiefenanalyse nicht der Hauptgrund).
4. Die Netto-Bilanz verrechnet gleichartige Steine beliebig; deshalb wird z. B. ein überlastungsbedingter Bauerngewinn, der später zurückgegeben wird, nicht als Beleg gezählt.
