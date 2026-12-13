# Phase B5b: Unbelegte Stellungstexte (13.12.2026)

Vergleichsstand vorher: `gold-phaseB5.json` / `kontrolle-phaseB5.json` (main nach PR #36). Neu: `gold-phaseB5b.json` / `kontrolle-phaseB5b.json`.
```
node tests/gold.mjs --deep --compare tests/gold-phaseB5b.json
node tests/gold.mjs --set kontrolle --deep --compare tests/kontrolle-phaseB5b.json
```

## Befund
In beiden Testsätzen endeten 57 Fehler mit einem unbelegten Stellungstext („Angriff verpasst“, „Tempo hergegeben“,
„Schlagzug übersehen“ …). Davon passten nur 28 zum Prüfer. In **keinem** der 57 Fälle hatte die App einen Materialbefund
in der Hauptvariante: Der Prüfer sieht den Verlust erst tiefer oder in einer anderen Antwort.
- Längere Varianten (bis 20 Halbzüge) trennen richtig und falsch nicht (etwa halb/halb), sie wurden **nicht** genutzt.
- Brauchbar ist die MultiPV-Nachanalyse: Holt eine **fast gleich starke andere Antwort** (höchstens 0,6 Bauern schwächer)
  Material, und bleibt es bis zum Ende ihrer langen Variante weg, dann lässt der Zug wirklich Material stehen.

## Änderung (`js/explain.js`, `js/befund.js`)
- Neuer Befund (Gruppe 4.8, nach allem Material und den Strategie-Befunden, vor den unbelegten Stellungstexten):
  „Nach Dd8 lässt du Material stehen: Mit h4, fast so stark wie die Engine-Antwort g3, verlierst du den Springer e2 und
  bekommst nur den Bauern d6. Unsicher: Die Hauptvariante der Engine holt das Material nicht sofort, der genaue Grund ist nicht
  sicher erkannt.“ Mit der Nebenvariante als „Variante“. Tag „Bauer verloren“ (nur Bauern) bzw. „Taktik des Gegners übersehen“.
- Bedingungen: nur mit Nachanalyse; kein Matt; Verlust in der Nebenvariante mindestens 1 Bauer größer als in der Hauptvariante,
  bis zur ruhigen Stellung (12 Halbzüge) **und** bis zum Ende der langen Variante; Bilanz geht auf (kein offener Rückschlag);
  gewinnt die beste Variante selbst mindestens so viel, erklärt der verpasste Gewinn den Unterschied (kein Befund).
- Immer „Unsicher“, nie Nebenursache, und neben ihm keine Nebenursachen (die beschreiben die Hauptvariante).
- Er ersetzt nur einen unbelegten Stellungstext. Steht sonst nur die allgemeine Aussage („Bewertung fällt, kein sicheres Motiv“) da, bleibt sie.
- Gruppe der unbelegten Stellungstexte wieder 5 (stand versehentlich auf 4.5 wie die Strategie-Befunde; Reihenfolge unverändert).
- `EXPLAIN_VERSION` 11 (gespeicherte Erklärungen werden neu berechnet).

## Vorher – nachher (mit Nachanalyse)
| Kennzahl | Gold vorher | Gold nachher | Kontrolle vorher | Kontrolle nachher |
|---|---|---|---|---|
| Hauptursache richtig | 184 (74 %) | **185 (75 %)** | 78 (76 %) | **80 (78 %)** |
| Nebenursachen belegt / falsch / nicht prüfbar | 21/5/32 | 21/5/32 | 13/0/18 | 13/0/18 |
| Falsche konkrete Behauptungen | 37 | 37 | 10 | 10 |
| Falsche Erklärungen ohne Unsicher | 24 | 24 | 15 | **14** |
| Einzelfälle besser / schlechter | | 1 / 0 | | 2 / 0 |

Ohne Nachanalyse unverändert (die Regel braucht MultiPV).
Besser: #182 (Springer e2 fällt nach h4, vorher „Schlagzug übersehen“), #1067 (vorher „Bauerntausch verpasst“), #1100 (Läufer h5 fällt nach Th8, vorher „Königsangriff zugelassen“).

Verworfene Varianten (gemessen): ohne die Bedingung „beste Variante gewinnt selbst“ wurde #250 falsch (Bauer g4 statt Königsstellung);
auch anstelle der allgemeinen Aussage wurde #221 falsch; ohne Bilanz-Prüfung nannte #1067 einen Turm, ohne dass der Rückschlag klar war.

## Offen (Grenze erreicht)
- Stellungsfehler (Gold 52 %): Die übrigen falschen Fälle verlieren Material erst jenseits aller App-Varianten (#35 c2, #1039, #1076, #1080, #1099).
  Ohne tiefere Engine-Rechnung lässt sich das nicht belegen; die Texte bleiben, bei Patzern mit „Unsicher“.
- Erwartet „Stellung“, App nennt Material (25 Fälle Gold): Die App-Varianten zeigen den Gewinn/Verlust wirklich, der Prüfer rechnet tiefer.
