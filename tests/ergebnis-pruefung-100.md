# Prüfung der Zug-Erklärungen an 100 Fehlern (14.12.2026)

**Frage:** Versteht jemand, der nicht weiß, warum sein Zug schlecht war, es nach der Erklärung?

## Vorgehen

- **Auswahl:** 100 eigene Fehler (49 Patzer, 40 Fehler, 11 verpasste Chancen) aus **72 Partien**, die weder im goldenen Satz noch im Kontrollsatz vorkommen. Die Texte wurden also nie auf diese Stellungen hin verbessert. Höchstens 2 Fehler pro Partie, gestreut über alle Fehlertypen. 29 Fehler aus der Eröffnung (bis Zug 10), 55 aus dem Mittelspiel, 16 aus dem Endspiel.
- **Erklärung wie in der App:** gespeicherte Analyse, dazu die Nachanalyse mit der App-Engine (Stockfish 19 lite, MultiPV 3, lange Varianten) und das Textgedächtnis je Partie.
- **Gegenprobe:** Stockfish 16, 1 s je Stellung vor und nach dem Zug: Bewertung, beste Variante, Widerlegung, Material am Ende der Varianten.
- **Handbewertung** jedes einzelnen Zuges in vier Stufen:
  - **R** = richtig und verständlich: Der Text nennt den echten Grund konkret (Figur, Feld, Mechanismus).
  - **T** = teilweise: Der Kern stimmt, aber der Mechanismus fehlt (z. B. „verlierst den Springer“, ohne zu sagen, dass es eine Königsgabel ist) oder ein Detail ist falsch.
  - **F** = falsch oder irreführend: Die Hauptursache stimmt nicht, oder der Text verwirrt mehr, als er hilft.
  - **G** = allgemeine Floskel: Der Text passt zu jeder Stellung („Entwicklung vernachlässigt“, „Gegner wird aktiv“), erklärt diese aber nicht.

Daten und Einzelbewertungen: `tests/pruefung-100.json`, neu ausgeben mit `node tests/pruefung-100.mjs` (mit `--diff` nur die geänderten Texte).

## Ergebnis (Stand main, EXPLAIN_VERSION 15)

| | R richtig | T teilweise | F falsch | G Floskel |
|---|---|---|---|---|
| **alle 100** | **36** | **31** | **17** | **16** |
| Taktik/Material (71) | 36 | 24 | 11 | 0 |
| Stellungstexte (25) | 0 | 7 | 6 | 12 |
| Rückfalltext „Bessere Fortsetzung verpasst“ (4) | 0 | 0 | 0 | 4 |
| Eröffnung (29) | 14 | 8 | 3 | 4 |
| Mittelspiel (55) | 18 | 17 | 10 | 10 |
| Endspiel (16) | 4 | 6 | 4 | 2 |

**Trefferquote auf hohem Niveau (R): 36 %.** Kern richtig (R + T): 67 %. Glatt falsch: 17 %.

Das Bild ist zweigeteilt:
- **Taktik und Material sind gut.** Hängende Figuren, Gabeln, Matt, freies Material, Fesselungen: Bei 60 von 71 stimmt der Kern, 36 sind wirklich gut erklärt (Beispiele: #5 „Txc7 drohte schon vorher“, #25 Ablenkung Lf2+, #28 „d3 ist gedeckt, Sxd3+“, #52 Matt in 2 plus verpasstes Lxd7, #67 Fesselung auf der c-Linie).
- **Stellungsfehler sind nicht gut.** Von 25 Stellungstexten ist **keiner** auf hohem Niveau richtig. Die Hälfte sind Floskeln, ein Viertel nennt einen falschen Grund. Oft war der Fehler in Wahrheit taktisch (ein Bauer fällt), und die App hat das nicht gefunden.

## Die häufigsten Schwächen

1. **Die Bilanz nennt falsche Felder (13 Fälle).** „Unterm Strich verlierst du …“ nannte Steine mit dem Feld, auf dem sie *später in der Variante* geschlagen werden, nicht mit ihrem Feld jetzt. Ergebnis: „Bauer e3“, wo ein Turm steht (#4), „Turm h5“, den es nicht gibt (#78), „Turm g6“ statt Springer f3 (#53). Für einen Lernenden sind solche Sätze unverständlich.
2. **Das Ergebnis wird genannt, der Mechanismus nicht (11 Fälle).** „Nach Lf5 verlierst du den Springer d6“ (#2), aber nicht: Der König auf e5 greift Springer *und* Läufer an. Genauso fehlen „Deckung aufgegeben“ (#12 f5, #51 d5, #57 Turm b3), „en passant“ (#7, #55), „Bauerngabel“ (#88) und „Fesselung“ (#86). Wer das Motiv nicht schon sieht, versteht es nach dem Text auch nicht.
3. **Falsche Hauptursache, obwohl die richtige im Text steht (9 Fälle).** Patt steht nur unter „Außerdem“ hinter „Matt verpasst“ (#6, #54). „Isolierter Bauer“ statt „d6 fällt“ (#17), „offene d-Linie“ statt „d5 fällt“ (#16, #33), „Rochade verpasst“ statt „e6 ist gefesselt, Sxd5“ (#66). Mehrmals hatte die kurze Prüfung recht und die lange lag daneben.
4. **Floskeln bei Stellungsfehlern (16 Fälle).** „Entwicklung vernachlässigt“, „Gegner wird aktiv“, „Zentrum vernachlässigt“ (mit Eröffnungs-Tipp im 18. Zug, #59), „Abtausch verpasst“ ohne Grund. Dazu 4 Rückfalltexte ohne jede Erklärung.
5. **Kein echter Fehler, trotzdem ein erfundener Grund (3 Fälle).** Matt in 9 statt Matt in 8 bekam „Königsstellung geschwächt“ (#9). Bei +5 → +4,4 (#93, #97) ebenso.
6. **Technische Sätze.** 24 von 100 Texten enthalten „Unsicher: …“, davon 15-mal „Die kurze und die lange Prüfung finden verschiedene Ursachen“. Das versteht nur, wer den Code kennt. #77 hat zwei Unsicher-Sätze hintereinander.

## Verbesserungsvorschläge

1. **Bilanz mit dem Feld von jetzt** (umgesetzt im PR): Steine heißen so, wie sie nach deinem Zug stehen.
2. **Mechanismus immer nennen:** Wenn Material fällt, zuerst prüfen, *warum*: Hat der gezogene Stein etwas gedeckt (Deckung aufgegeben)? Greift der Gegner zwei Ziele an (auch König und Bauer als Gabelgeber)? Ist der Verteidiger gefesselt? Dieser Satz gehört an den Anfang, die Bilanz danach. Bei #53 findet die Erklärung ohne Nachanalyse „Deckung aufgegeben“ sogar richtig, mit Nachanalyse geht es verloren: Ein Befund mit klarem Mechanismus sollte Vorrang vor einer längeren Variante haben.
3. **Stellungstexte nur mit Beleg, sonst ehrlich:** Wenn kein Stellungsgrund belegt ist, lieber „Dein Zug verliert keinen Stein sofort, aber …“ plus *was der bessere Zug konkret macht* (z. B. „Lh6 tauscht auf e3 und gibt dem Gegner einen Doppelbauern“), statt einer Floskel. Vorher prüfen, ob in der Widerlegung nicht doch ein Bauer fällt (#16, #17, #33).
4. **Folgen im Endspiel aussprechen:** „Ohne den Springer reicht dein Läufer allein nicht zum Gewinn: remis“ (#2). Patt und Dauerschach als Hauptsache, wenn aus Gewinn Remis wird (Patt umgesetzt im PR).
5. **Texte für Menschen:** Keine internen Begriffe („kurze/lange Prüfung“), höchstens ein Unsicher-Satz, en passant und andere Sonderregeln beim Namen nennen, und ehrlich sagen, wenn der Zug kein echter Fehler war (umgesetzt im PR).

## Was der PR schon ändert (EXPLAIN_VERSION 16)

- Bilanz nennt Steine mit ihrem Feld nach deinem Zug (wirkt auch auf „In der Variante holst du …“).
- Patt zugelassen ist Hauptursache, „Matt verpasst“ steht daneben.
- Neuer Befund **„Gewinn bleibt“**: Bleibt die Stellung vorher und nachher klar gewonnen (ab +4 oder Matt) und gab es nur einen Stellungstext, sagt die App ehrlich „Kein schwerer Fehler …“ statt eines erfundenen Grundes.
- En passant wird erklärt, wenn die Widerlegung damit beginnt.
- Unsicher-Sätze verständlicher formuliert.

Geschätzte Wirkung auf die 100 Stellungen (gleiche Maßstäbe, von Hand nachbewertet): **R 36 → 45, F 17 → 13**, T 31 → 26, G unverändert 16. Goldener Satz und Kontrollsatz: 0 besser, 0 schlechter (Kategorien unverändert). In allen 1.466 eigenen Fehlern der 365 Partien greift „Gewinn bleibt“ 4-mal, Patt als Hauptursache 4-mal, en passant 8-mal; die Bilanz-Felder betreffen etwa jeden sechsten Text.

Nicht im PR (größerer Umbau, eigene Phase): Vorschläge 2, 3 und 4 (Mechanismus vor Bilanz, belegte Stellungstexte, Endspiel-Folgen).
