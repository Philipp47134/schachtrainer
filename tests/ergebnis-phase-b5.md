# Phase B5: Materialverlust in klar besserer Stellung, richtiger Stein in der Bilanz (13.12.2026)

Vergleichsstand vorher: `gold-phaseH.json` / `kontrolle-phaseH.json` (main nach PR #31). Neu: `gold-phaseB5.json` / `kontrolle-phaseB5.json`.
```
node tests/gold.mjs --deep --compare tests/gold-phaseB5.json
node tests/gold.mjs --set kontrolle --deep --compare tests/kontrolle-phaseB5.json
```

## Was war falsch
1. **Bauernverlust wurde übersehen, wenn man vorher schon klar besser stand.** Die Bewertungs-Prüfung verlangte, dass die
   Bewertung nach dem Zug unter „Material minus 1 Bauer“ liegt. Wer z. B. mit +5 steht und einen Bauern einstellt, steht danach
   immer noch +2,6 und lag damit über der Grenze. Der Verlust fiel weg, übrig blieb ein unbelegter Stellungstext
   („Rochade verpasst“, „Angriff verpasst“, „Figur nicht verbessert“). Beispiele: #1038 g5, #1040 e4, #1042 Ke3, #1075 Te8, #183 Lf3.
   Spiegelbildlich bei verpassten Gewinnen, wenn man vorher schon schlechter stand (#184 Dxf4+).
2. **Falscher Stein in der Bilanz.** Gleichartige Steine wurden in Listenreihenfolge verrechnet: Ein früh verlorener Bauer
   wurde gegen einen viel später zurückgewonnenen aufgerechnet, genannt wurde dann ein anderer Bauer, der erst spät fiel
   (#1038 „Bauer e4“ statt g5, #1042 „b3“ statt a2, #1062 „b2“ statt c3, #8 „e4“ statt c6). Das war Problem 4 im Phase-4-Bericht.

## Änderung (`js/explain.js`, `js/befund.js`)
- Bauern-/Materialverlust: Die Bewertung bestätigt den Verlust auch dann, wenn sie um mindestens den verlorenen Wert
  (bis 3, minus 0,3) fällt. **Nicht**, wenn eine fast gleich starke andere Antwort kein Material gewinnt (MultiPV-Gegenprobe).
- Verpasster Gewinn: ebenso über den Bewertungsabfall, aber nur ab 2 Bauern Gewinn und nur, wenn der Gewinn bis zum
  3. eigenen Zug der besten Variante passiert. So belegte Gewinne (`relOnly`) können Hauptursache sein, aber **keine Nebenursache**.
  (Ein Versuch ab 1 Bauer brachte falsche „gewinnt in der Variante einen Bauern“-Texte und wurde verworfen.)
- `netOf`: Ein gewonnener Stein hebt den gleichartigen verlorenen auf, der zeitlich am nächsten liegt (Schlag und Rückschlag).
  `ledgerText` und die Bilanz des besten Zugs nutzen dieselbe Funktion.
- Wird der gezogene Bauer selbst geschlagen, heißt es jetzt „Der Bauer auf g5 ist dort nicht ausreichend gedeckt: Lxg5 schlägt ihn.“ statt „Der Bauer auf g5 ist nach g5 nicht mehr zu halten.“
- `EXPLAIN_VERSION` 10 (gespeicherte Erklärungen werden neu berechnet).

## Vorher – nachher (mit Nachanalyse, so rechnet die App)
| Kennzahl | Gold vorher | Gold nachher | Kontrolle vorher | Kontrolle nachher |
|---|---|---|---|---|
| Hauptursache richtig | 182 (74 %) | **184 (74 %)** | 74 (72 %) | **78 (76 %)** |
| Nebenursachen gefunden | 26/83 | 28/83 | 13/53 | 14/53 |
| Nebenursachen belegt / falsch / nicht prüfbar | 20/5/32 | 21/5/32 | 12/0/17 | 13/0/18 |
| Falsche konkrete Behauptungen | 37 | 37 | 10 | 10 |
| Falsche Erklärungen ohne Unsicher | 25 | 24 | 20 | **15** |
| Einzelfälle besser / schlechter | | 2 / 0 | | 4 / 0 |

Ohne Nachanalyse (alte Analysen, bevor die App nachrechnet): Gold 176 → 178 (2 besser, 1 schlechter: #25, vorher „unsicher“, jetzt „Bauer verloren“),
Kontrolle 69 → 72 (4 besser, 1 schlechter: #1045, dort mit Nachanalyse richtig). Falsche konkrete Behauptungen ohne
Nachanalyse 32 → 33 bzw. 8 → 10. Die App rechnet bei eigenen Fehlern immer nach, maßgeblich ist die Messung mit Nachanalyse.

Hinweis: Die Schwachstelle wurde in der Fehlerliste des Kontrollsatzes gefunden. Die Regel ist allgemein (keine Einzelfall-Anpassung),
und am goldenen Satz wurde sie gegengeprüft (2 besser, 0 schlechter, keine neue falsche Behauptung).

## Handprüfung (24 geänderte Texte gelesen)
- Richtig und besser: #1038 („Der Bauer auf g5 ist dort nicht ausreichend gedeckt: Lxg5 schlägt ihn.“), #1040 (e4 fällt nach Dxd3 Txd3 Sxe4),
  #1042 (a2 fällt mit Txa2), #1075 (a3 fällt), #183 (b2 fällt mit Dxb2), #184 (Dxf4+ gewinnt f4 und e5), #1062 (c3 statt b2),
  #8 (c6 statt e4), #124 (b5 statt e4), #1008 (d5 statt c6), #80 (d4 statt d5), #1077, #205, #86 (genannter Stein stimmt jetzt).
- Neutral: #25 (vorher falsch, jetzt anders falsch: der b4-Bauer fällt in der Variante wirklich, der Prüfer sieht es als Stellungsfehler),
  #179 (fxe6 holt den Bauern wirklich, der Prüfer erwartet Stellung; vorher schon falsch), #1102 (bleibt falsch, als unsicher markiert).
- Nur Zusatz „Unsicher (kurz: …)“ oder eine neue Nebenursache „Bauer verloren“: #35, #90, #131, #98, #1002, #1045. #1012: Nebenursache nennt jetzt d5 statt c4 (nicht von Hand nachgerechnet).

## Offen
- Stellungsfehler (Gold 52 % richtig): Unbelegte Stellungstexte („Angriff verpasst“, „Figur nicht verbessert“, „Zentrum vernachlässigt“)
  stehen noch da, wo der Prüfer einen Materialverlust jenseits der App-Variante sieht (#1039, #1076, #1080, #1099).
- „Gewinn verpasst“ im Kontrollsatz (67 %): Oft liegt der Gewinn tiefer als die Varianten der App (#1044, #1087, #1089, #1090).
