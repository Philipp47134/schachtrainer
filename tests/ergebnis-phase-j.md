# Phase J: Erklärungen auf Top-Niveau – Ergebnisse

Ziel: mindestens 80 von 100 Erklärungen auf hohem Niveau richtig (R), falsch unter 5 – auf Satz A (Messsatz),
Satz B (Gegenprobe, nie zum Optimieren gelesen) und Satz C (Blindsatz, erst in J9 gelesen).
Bewertungsregeln: `bewertung-leitfaden.md`.

| Schritt | PR | Satz A R | T | F | G | Gold | Kontrolle |
|---|---|---|---|---|---|---|---|
| Ausgang (PR #59) | – | 57 | 25 | 8 | 10 | – | – |
| J1+J3+J5 | dieser | 59 | 23 | 8 | 10 | 1 besser, 0 schlechter | 0 / 0 |

## J1 Messgrundlage
- `bewertung-leitfaden.md`: was R/T/F/G heißt, Sonderfälle, Messregeln.
- Satz C: `node tests/werkzeuge/satz-c.mjs <Ordner mit chess.com-Monatsarchiven> [ids.json]` analysiert frische Partien
  (Rapid/Blitz, nicht unter den 366 ausgewerteten, nicht in Gold/Kontrolle/A/B) mit der App-Engine, wählt 100 eigene Fehler
  (49 Patzer, 40 Fehler, 11 verpasst; höchstens 2 je Partie, fester Zufall), rechnet die Nachanalyse und eine Stockfish-16-Gegenprobe.
  Ergebnis `pruefung-100c.json` (100 Fehler aus 53 Partien; 23 Eröffnung, 52 Mittelspiel, 25 Endspiel).
  `node tests/pruefung-100.mjs --c` zeigt nur, wie viele Texte sich ändern; die Texte erst mit `--zeigen` (J9).

## J3 Mechanismus aus der Widerlegung (`js/mechanik.js` refuteCause)
Nennt die Erklärung nur das Ergebnis („Nach Lf5 verlierst du den Springer d6“) oder einen Stellungstext, obwohl ein eigener Stein
netto fällt, sucht die App in den ersten beiden Gegenzügen den Grund: Deckung aufgegeben, Linie geöffnet, Verteidiger geschlagen
oder abgetauscht, Doppelangriff (auch durch König und Bauer), gefangene Figur, Stein öfter angegriffen als gedeckt.
Bedingungen: Der Stein fällt netto, er ist der erste, der fällt, und die Bilanz ist schlechter als in der besten Variante.
Verworfen (gemessen): Stellungstext ersetzen, wenn die Bilanz gleich der besten Variante ist (Gold #109 wurde schlechter).

## J5 Verpasster Gewinn mit Mechanismus (`bestCause`)
„Lg5 gewinnt Material. In der Variante holst du …“ wird zu „Se5 gewinnt Material. Nach Se5 greift der Springer … gleichzeitig an“
(Doppelangriff, Fesselung, Spieß, gefangene Figur, Verteidiger geschlagen, freie Figur).

## Satz A, geänderte Texte (Handbewertung)
- #2 Lf5 T → R: „Ke5: Der König greift Läufer f5 und Springer d6 gleichzeitig an“ + Folge remis.
- #90 Db6 T → R: „O-O-O greift den Springer d4 noch einmal an: dreimal angegriffen, zweimal gedeckt“.
- #4 g4 T → T (a5 richtig benannt, der Freibauer fehlt noch), #8 Txh6 F → F (b4 richtig, aber Stellung bleibt klar gewonnen),
  #36 T → T, #87 R → R.
