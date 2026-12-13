# Phase F: Endspiel-Erkennung und Game Rating

## Endspiel-Erkennung (js/endgame.js, Befunde in js/explain.js)
Neue Befunde, nur in reinen Endspielen und nur mit Beleg:

| Befund | Wann | Beleg |
|---|---|---|
| Opposition verloren | Bauernendspiel. Der beste Zug (Königszug) nimmt die Opposition, der Partiezug nicht, und der Gegner nimmt sie danach selbst (Engine-Antwort oder gleich starke Antwort der Nachanalyse). Felder zwischen den Königen müssen frei sein. | Bewertung kippt (Gewinn → Remis/schlechter oder Remis → verloren) |
| Quadratregel übersehen | Bauernendspiel. Der eigene König stand im Quadrat eines gegnerischen Freibauern und verlässt es (der beste Zug hält ihn drin). | Umwandlung in der Widerlegung, Materialbilanz |
| Freibauer-Lauf verpasst | Bauernendspiel. Gegnerischer König außerhalb des Quadrats, der beste Zug schiebt den Freibauern. | Umwandlung in der besten Variante |
| Falsche Abwicklung | Partiezug tauscht in höchstens 4 Halbzügen ins reine Bauernendspiel, der Tausch selbst ist ausgeglichen, die beste Variante vermeidet es. | Bewertung kippt |
| Turm vor den Freibauern | Turmendspiel. Partiezug stellt den Turm vor den eigenen Freibauern. | nur Stellungsbefund (bei Patzer „Unsicher“) |
| Turm hinter den Freibauern verpasst | Turmendspiel. Bester Zug stellt den Turm hinter einen Freibauern. | nur Stellungsbefund, beschreibt den besseren Zug |

Quadratregel: Seitenlänge = Züge bis zur Umwandlung (Doppelschritt aus der Grundstellung zählt als ein Zug). Ist die Seite des Königs am Zug, reicht es, ins Quadrat hineinziehen zu können.

Rang im Befund-System: Opposition und Abwicklung sind die Ursache des folgenden Material- oder Umwandlungsverlusts und stehen deshalb vor den Materialbefunden (Gruppe 1,9, nach Matt und Remis). Ohne Materialfolge zählen sie als Stellungsbefund (Gruppe 4). Quadratregel und Freibauer-Lauf ersetzen „Umwandlung zugelassen/verpasst“, wenn die Quadratregel zutrifft.

## Tests
- `node tests/endgame-unit.mjs`: 59 Einzeltests. Brett-Logik (Opposition, Quadrat inkl. Doppelschritt, Turm/Freibauer) und 13 Lehrbuchstellungen (`endspiel-faelle.json`) mit echten Engine-Daten (`endspiel-stellungen.json`, Stockfish 19 lite wie die App, neu erzeugen mit `node tests/werkzeuge/endspiel-stellungen.mjs`). Darunter Gegenproben: bester Zug ohne Endspielbefund, Patzer ohne Oppositionsmotiv ohne Opposition-Behauptung.
- Gold- und Kontrollsatz (unverändert) mit Nachanalyse gegen den Stand von main vor Phase F:
  - Gold: 181 → 181 richtig, 0 besser, 0 schlechter, alle Phase-3-Kennzahlen gleich (unsicher 79 → 78).
  - Kontrolle: 74 → 74 richtig, 0 besser, 0 schlechter.
  - Geänderte Erklärungen: genau eine (#1069, K+B gegen K): vorher „Umwandlung zugelassen“, jetzt „Opposition verloren“ (Kc7 hält die Opposition, Kd8 lässt Kd6 zu). Von Hand geprüft: richtig.
  - Während der Arbeit gefunden und behoben: #180 (Gold) hätte „Opposition verloren“ mit einem Bauern zwischen den Königen behauptet. Jetzt zählt das nicht als Opposition.
- `gold.mjs`: Opposition/Abwicklung werden nach der Art des Befunds (Material verloren / Gewinn verpasst / Stellung) gezählt, Quadratregel unter Material verloren, Freibauer-Lauf unter Gewinn verpasst.

Grenzen: Die Testsätze enthalten kaum reine Bauern- oder Turmendspiele; die Turm-Regeln sind dort nicht vorgekommen und nur an Lehrbuchstellungen geprüft. In den Lehrbuchstellungen war kein Turmzug ein echter Fehler laut Engine, deshalb wird dort nur geprüft, dass der Befund erkannt wird.

## Game Rating
Bleibt blockiert: Die Stützpunkte in `app.js` (GR_POINTS, GR_BLUNDER) sind unverändert vorläufig. Vorbereitet ist `tests/werkzeuge/gamerating-kalibrieren.mjs`: Es liest `tests/gamerating-paare.json` (Vorlage: `gamerating-paare.vorlage.json`), passt die Stützpunkte mit Daten in der Nähe an und zeigt die Abweichung alt/neu. Es ändert app.js nicht. Gebraucht werden rund 20 Paare aus chess.com Game Review (Genauigkeit und Game Rating je Seite).
