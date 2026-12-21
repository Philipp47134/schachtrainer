# Phase J: Erklärungen auf Top-Niveau – Ergebnisse

Ziel: mindestens 80 von 100 Erklärungen auf hohem Niveau richtig (R), falsch unter 5 – auf Satz A (Messsatz),
Satz B (Gegenprobe, nie zum Optimieren gelesen) und Satz C (Blindsatz, erst in J9 gelesen).
Bewertungsregeln: `bewertung-leitfaden.md`.

| Schritt | PR | Satz A R | T | F | G | Gold | Kontrolle |
|---|---|---|---|---|---|---|---|
| Ausgang (PR #59) | – | 57 | 25 | 8 | 10 | – | – |
| J1+J3+J5 | #60 | 59 | 23 | 8 | 10 | 1 besser, 0 schlechter | 0 / 0 |
| J6 Teil 1 | #61 | 63 | 21 | 6 | 10 | 1 besser, 0 schlechter | 0 / 0 |
| J6/J7 Teil 2 | #62 | 65 | 19 | 6 | 10 | 1 besser, 0 schlechter | 0 / 0 |
| J7 Teil 3 | dieser | 68 | 17 | 5 | 10 | 1 besser, 0 schlechter | 0 / 0 |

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

## J6 Teil 1 (EXPLAIN_VERSION 21)
- **Rochaderecht verloren** (neuer Tag, Gruppe 4,9, nie Nebenursache): Die Engine-Antwort ist ein Schach ohne Schlag, der König
  muss ziehen und verliert das Rochaderecht; in der besten Variante bleibt es in den ersten 4 Halbzügen erhalten.
  „Nach X gibt es dieses Schach nicht“ nur, wenn es nach dem besseren Zug wirklich nicht geht.
- **Sofort fallender Stein als Nebenursache**: Bei Stellungstexten, wenn die Engine-Antwort einen Stein sofort schlägt, die beste
  Variante aber netto genauso viel hergibt (darum nicht Hauptursache, siehe J3).
- **Weiter klar besser**: Fehler (kein Patzer) von mindestens +4 auf mindestens +2: Stellungstext ohne konkreten Schlag →
  „Kein schwerer Fehler: Du stehst weiter klar besser“ (Unsicher-Hinweis der alten Erklärung bleibt); konkreter Verlust bleibt
  Ursache und bekommt „Trotzdem stehst du danach weiter klar besser (jetzt …)“.
- Satz A: #27 T → R (Dh4+, Kd1), #47 T → R (Txc6), #93 F → R (kein echter Fehler), #97 T → R (Gabel + Einordnung),
  #8 F → T (Einordnung richtig, Nebensatz Turm vor Freibauer bleibt unpassend), #16 F → F (Hauptursache weiter falsch), #72 R → R.
- Satz B: 3 Texte anders, Satz C: 5 Texte anders (nicht gelesen).
- Gold „Falsche ohne Unsicher“ 25 wie main, Kontrolle 14 wie main.

## J6/J7 Teil 2 (EXPLAIN_VERSION 22)
- Besserer Zug schlägt ohne Rückschlag in der Variante: „schlägt den Springer“ (bzw. „holt … zurück“, wenn man so viel zurückliegt)
  statt „tauscht … ab“.
- Fällt ein Stein durch einen Bauernschlag und wird der Bauer dadurch frei: „Danach hat der Gegner auf a5 einen Freibauern.“
- Dieselbe Figur hätte ein Feld mit mindestens 4 Feldern mehr Kontrolle gehabt (ruhige Züge, kein Schach): „Der Springer geht nach c8
  und kontrolliert dort nur 4 Felder. Mit Sf5 stünde er auf f5 und kontrollierte 8.“ (Gruppe 4,95, vor allgemeinen Stellungstexten)
- Höchstens ein Unsicher-Satz je Erklärung.
- Satz A: #4 T → R (Freibauer), #77 T → R (ein Unsicher-Satz), #13/#24/#69/#85 nur „schlägt“ statt „tauscht ab“ (Stufe gleich).

## J2 Zusatzsuche (gemessen, verworfen)
Nachanalyse mit 2 Mio. statt 300k Knoten für Satz A (10 s je Fehler in der Cloud, auf dem Handy grob 30–50 s): 45 von 100 Erklärungen
ändern ihre Ursache, etwa 4 besser (#12, #16, #33, #56), etwa 7 schlechter (#9, #27, #28, #72, #87, #90, #93). Nicht eingebaut.

## J7 Teil 3 (EXPLAIN_VERSION 23)
- Eröffnungs-Nebenursachen („Rochade verpasst“, „entwickelt keine neue Figur“, „Dame zu früh“) entfallen neben einem Materialbefund
  oder einer konkreten Drohung.
- Strategie-Text zur offenen Linie, während der Gegner sofort einen Stein schlägt (nicht den gezogenen): Der Schlag wird Hauptursache,
  die Linie Nebenursache.
- Satz A: #16 F → R (d5 fällt), #22 T → R, #74 T → R. Satz B: 1 Text anders, Satz C: 4 (nicht gelesen).

## Stellungsfehler: konkrete Ereignisse (EXPLAIN_VERSION 24, Philipp 15.12.: „nur konkrete Ereignisse“)
- Neu `js/ereignis.js`: Ereignisse in einer Variante (Angriff mit Tempo bzw. Gabel, wenn die angegriffene Figur danach wirklich
  ausweicht; Schach, nach dem der König zieht und das Rochaderecht verliert; drei Figuren gegen die Felder um den König).
- Nur wenn beide Varianten materiell gleich bleiben (auch über 20 Halbzüge), keine Material-/Matt-/Remis-Ursache da ist, und nur früh in
  der Variante (Gegner: erste zwei Züge, du: bester Zug und der nächste). Turm auf offener Linie und Freibauer werden nicht genutzt
  (mit Stockfish 11 gemessen meist nicht der Grund).
- Texte: „Nach X gewinnt der Gegner Zeit: Sb4 greift deine Dame auf d3 an, sie weicht nach e2 aus. Nach b4 gibt es diesen Angriff nicht.“,
  „Sxe5 war möglich wegen einer Gabel: d4 greift den gegnerischen Läufer auf c5 und den gegnerischen Springer auf e5 gleichzeitig an …“.
- 1.237 eigene Fehler: 16 Texte anders, Stockfish-11-Stütze netto unverändert (stellung+ 91 → 92). Satz A: #29 T → R (Gabeltrick
  Sxe5 Sxe5 d4), Stufe „j7b“: R 69, T 16, F 5, G 10. Satz B: 5 Texte anders (nicht gelesen). Gold 1 besser/0 schlechter, Kontrolle 0/0
  (wie main).
- Ergebnis ehrlich: Feste Regeln erreichen bei Stellungsfehlern nur wenige Fälle sicher. Der Rest der Stellungstexte bleibt so,
  wie er ist, weil zwei gleich gute Engine-Varianten in etwa der Hälfte der Fälle verschiedene Stellungsgründe zeigen.

## Zusatzsuche für unerklärte Fehler (EXPLAIN_VERSION 25, Philipp 15.12.)
Philipps Idee: Nur Fehler, die nach 1–3 Zügen mit den Regeln unerklärt bleiben, bekommen eine genauere Suche, bevor die Erklärung
geschrieben wird.
- Auswahl (`explain.needsZusatz`): Hauptursache ist ein Stellungstext oder der Rückfalltext. Bei den 1.237 eigenen Fehlern sind das 309 (25 %).
- Suche (`analysis.zusatz`): bester Zug und die besten drei Antworten auf den Partiezug mit 1 Mio. Knoten, jede gleich starke Antwort
  (höchstens 0,8 Bauern schwächer) wird bis 24 Halbzüge weitergespielt.
- Regeln (`explain.zusatzGrund`): Die vorhandenen Regeln laufen auf jeder dieser Antworten. Ein konkreter Grund (Material, Matt, Remis)
  ersetzt den Text nur, wenn alle gleich starken Antworten denselben Grund mit denselben Steinen zeigen und keine unsicher ist. Bei einem
  verpassten Gewinn müssen die Steine auch in der besten Variante der Nachanalyse fallen. Sonst bleibt der bisherige Text.
- App: läuft bei neuen Analysen direkt nach der Nachanalyse, bei alten Partien im Hintergrund nach dem Öffnen (`backend.zusatzGame`,
  Markierung `zv`), danach werden die Texte neu geladen.

| Messung | Ergebnis |
|---|---|
| 1.237 eigene Fehler | 36 von 309 unerklärten Fehlern bekommen einen konkreten Grund. Stockfish 16: bestätigt 18, teilweise 13, widerlegt 5 |
| Prüfer gesamt | bestätigt 779 → 797, stellung/allgemein 259 → 231, widerlegt 82 → 87 |
| Satz A (Hand) | #12 T → R (Sec8+ gibt die Deckung von f5 auf), #33 F → R (d5 fällt), #47 R bleibt R (jetzt mit dem Bauern c6). Stufe „j7c“: R 71, T 15, F 4, G 10 |
| Satz B | 2 Texte anders (nicht gelesen) |
| Kontrolle | 2 besser, 0 schlechter |
| Gold | 4 besser, 4 schlechter. Die 4 „schlechteren“ (#149, #152, #167, #171) mit Stockfish 16 (3 s, MultiPV) nachgeprüft: der genannte Bauer fällt dort ebenfalls, die Gold-Erwartung „Stellungsfehler“ stammt aus kürzeren Varianten. #152 nennt zwei Bauern, Stockfish zeigt einen. |
| Laufzeit | Cloud (Node) 4,5 s je unerklärtem Fehler; Browser am PC 6,5 s. Handy geschätzt 15–25 s je unerklärtem Fehler (etwa jeder vierte eigene Fehler), im Hintergrund |

Ehrlich: Einzelne Antworten (nur eine gleich starke Antwort) liefern die 5 widerlegten Fälle, Übereinstimmung von zwei oder drei Antworten
war in allen 10 Fällen bestätigt oder teilweise.

## Satz B neu gemessen und Hebel 1 „Bilanz“ (EXPLAIN_VERSION 26, Philipp 20.12.)
- Satz B mit Stand EXPLAIN_VERSION 25 neu bewertet (Stufe „j7c“): R 55, T 24, F 12, G 9 (vorher j7a R 57). 7 Texte anders, 2 besser
  (#37, #44 G → T), 2 schlechter (#9 R → T, #29 R → G: Ereignis- bzw. Gewinnregel ersetzt einen guten Text). Die Regeln aus J6–J7
  helfen also vor allem Satz A.
- Philipp per Karte: „Regeln weiter (Bilanz)“ (nicht KI-Texte, nicht Ende).
- Regel (`explain.anker`): Steht als Grund nur eine Bilanz („Unterm Strich verlierst du …“ oder „X gewinnt Material. In der Variante holst
  du …“), wird der erste Zug der Variante genannt, mit dem, was er direkt angreift: höherwertige oder ungedeckte Figuren, gefangene Figur
  („hat kein sicheres Feld mehr“), Doppelangriff. Eine lange Bilanzliste wird durch den Nettowert ersetzt („Unterm Strich gewinnst du so
  etwa eine Figur“). Greift der Zug nichts an (oder gibt nur Schach), bleibt der Text.

| Messung | Ergebnis |
|---|---|
| 1.237 eigene Fehler | 127 Texte mit Bilanz als Grund, 44 davon geändert; Prüfer-Urteile unverändert (35 bestätigt, 5 widerlegt, 4 teilweise) |
| Satz A (Hand) | #31, #44, #62 T → R (Lg5 greift die Dame an; Sd4 greift die Dame an; h3 fängt den Springer). #13, #65 besser, aber T. Stufe „j8a“: R 74, T 12, F 4, G 10 |
| Satz B (Hand, nur die 2 geänderten) | #22 T → R (Sxf2 greift den Turm d1 an), #85 bleibt F. Stufe „j8a“: R 56, T 23, F 12, G 9 |
| Gold / Kontrolle | 4/4 bzw. 2/0 wie vorher |

## J8/J9 Endmessung (EXPLAIN_VERSION 26, Philipp 20.12.: „endmessung“)

Satz C (Blindsatz aus J1) wurde hier zum ersten Mal gelesen und von Hand bewertet (Stufe `j9` in `tests/pruefung-100c.json`,
Gründe je Fall im Feld `kommentar`). Vorher wurde die Zusatzsuche für C gerechnet (`tests/zusatz-C.json`: 27 von 100 Fehlern unerklärt,
3,2 s je Fehler in der Cloud). Seit PR #75 hat sich am Code nichts geändert, A und B gelten mit Stufe `j8a`.

| Satz | R | T | F | G | Ziel R ≥ 80, F < 5 |
|---|---|---|---|---|---|
| A (zum Verbessern gelesen) | 74 | 12 | 4 | 10 | nein |
| B (nur gemessen) | 56 | 23 | 12 | 9 | nein |
| C (blind, erstmals gelesen) | 44 | 35 | 10 | 11 | nein |

Satz C nach Art des Fehlers: Patzer R 30 / T 15 / F 4 / G 0 (49), Fehler R 8 / T 17 / F 5 / G 10 (40), verpasst R 6 / T 3 / F 1 / G 1 (11).
Stellungstexte (Läuferpaar, offene Linie, Vorposten, besseres Feld, Rückfalltext …): 18 Fälle, davon 0 R, 6 T, 1 F, 11 G.
Konkrete Texte (Material, Taktik, Matt): 82 Fälle, R 44 / T 29 / F 9.

Häufigste Gründe für T/F auf C:
- Ergebnis richtig, Mechanismus fehlt (Fesselung, Gabel, Abzug nicht genannt, nur „verlierst X“): #17, #26, #45, #58, #61, #69.
- Bilanz aus der App-Variante statt aus dem echten Grund (Stein wird freiwillig geopfert, falsche Figur): #14, #21, #22, #31, #36, #57, #87.
- „Freies Material übersehen“, obwohl der gespielte Zug dasselbe holt (#81) oder ein gefangener Stein entkommt (#73).
- Stellungstexte am Variantenende statt des konkreten Grunds (Te1+, Dxe2+ kostet Rochade, Se6-Gabel): #29, #71, #77, #78.

Fazit: Das Ziel 80 % ist mit festen Regeln nicht erreicht. Satz A (74) ist durch das Optimieren überschätzt, B (56) und C (44) zeigen
den echten Stand: etwa 45–55 % „richtig auf hohem Niveau“, 80–90 % mit richtigem Kern (R+T), 10–12 % falsch.
Patzer werden gut erklärt (C: 61 % R), Fehler ohne sofortigen Materialverlust kaum (C: 20 % R).

J8 Laufzeit: Zusatzsuche im Browser-Test 5 s am PC, 5,2 s auf dem Handy-Nachbau (CPU 4x gedrosselt), nur für unerklärte eigene Fehler
(etwa jeder vierte), im Hintergrund (`node tests/zusatz-browser.mjs …`, alle Tests ok).
