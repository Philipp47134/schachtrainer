# Ergebnis Phase 2: Nachanalyse bei Fehlern (12.12.2026)

Vorher = Stand nach Phase 1 (main nach PR #16/#17). Gemessen mit
`node tests/gold.mjs --deep --compare tests/gold-baseline.json` und `node tests/gold.mjs --set kontrolle --deep --compare tests/kontrolle-baseline.json`.
`gold.json`, `kontrolle.json` und beide Baselines sind unverändert.

## Was die App jetzt macht
Nur bei **eigenen** Fehlern, Patzern und „verpasst“ (Verlust ≥ 10 %), nach der normalen Analyse (`analysis.deepen`):
1. Stellung vor dem Zug: MultiPV 3, 300.000 Knoten. Der beste Zug bleibt der aus der Hauptanalyse (Pfeil und Text passen zusammen).
2. Stellung nach dem Zug: MultiPV 3, 300.000 Knoten (Widerlegung und gleich starke andere Antworten).
3. Varianten werden auf 16–20 Halbzüge verlängert (kurze Suchen am Variantenende, ab 16 nur noch bis zur ruhigen Stellung).
4. Nullzug: 100.000 Knoten mit dem Gegner am Zug. Ergibt die Drohung, die schon vor dem Zug bestand.
5. Ältere Analysen ohne Nachanalyse werden beim Öffnen der Partie nachgeholt (nur die eigenen Fehler).

`explain.js` (Version 5) nutzt das so:
- Materialbilanz bis zur letzten ruhigen Stellung (kein Schlag, kein Schach), **höchstens 12 Halbzüge** (siehe Messung unten).
- Hauptursache ist der größere Anteil: Ist der verpasste Gewinn größer als der eigene Verlust, heißt es „Gewinn verpasst“.
- Nullzug: „Der Gegner drohte schon vorher …“ auch bei mehrzügigen Drohungen und Mattangriffen.
- **Unsicher** wird gekennzeichnet, wenn (a) die kurze Prüfung (8 Halbzüge) und die lange zu einer anderen Art von Ursache kommen oder
  (b) nach einer fast gleich starken anderen Antwort (MultiPV, bis 0,6 Bauern) kein Material verloren geht.

## Trefferquote

| | Gold vorher | Gold nachher | Kontrolle vorher | Kontrolle nachher |
|---|---|---|---|---|
| richtig | 68 % | **70 %** | 66 % | **70 %** |
| unsicher (App sagt „Bessere Fortsetzung verpasst“) | 7 % | 6 % | 5 % | 4 % |
| falsch | 25 % (62) | 24 % (59) | 29 % (30) | 26 % (27) |
| davon in der App als „Unsicher“ gekennzeichnet | 14 | **30** | 8 | 8 |
| falsch **ohne** Kennzeichnung | 48 | **29** | 22 | **19** |
| falsche Material-/Matt-Behauptungen | 20 | 28 | 5 | 7 |
| Von Hand geprüft (49) richtig | 63 % | 61 % | – | – |

Je Kategorie (richtig, vorher → nachher):

| Kategorie | Gold | Kontrolle |
|---|---|---|
| Matt zugelassen / verpasst | 100 → 100 % | – |
| Material verloren | 66 → 68 % | 67 → 73 % |
| Gewinn verpasst | 67 → 77 % | 58 → 63 % |
| Stellungsfehler | 62 → 55 % | 75 → 67 % |

## Bringen längere Varianten weniger falsche Erklärungen?
**Nein, nicht von allein.** Gleiche Nachanalyse, nur die Länge der Materialbilanz geändert:

| Bilanz bis | Gold richtig | Gold falsche Material-Behauptungen | Kontrolle richtig |
|---|---|---|---|
| ohne Nachanalyse (8) | 68 % | 19 | 66 % |
| 8 | 69 % | 25 | 64 % |
| **12** | **70 %** | 28 | **70 %** |
| 16 | 68 % | 26 | 68 % |
| 20 | 66 % | 30 | 65 % |

- Über 12 Halbzüge hinaus wird es schlechter: Spät in der Variante wird Material geschlagen, das eine Folge des Fehlers ist, nicht die Ursache. Die Stellungsfehler leiden am meisten (62 → 45–48 % bei 20 Halbzügen).
- Die MultiPV-Gegenprobe als Entscheidungsregel (Material nur zählen, wenn auch die anderen guten Antworten es gewinnen) hat 1–3 Punkte gekostet. Sie dient deshalb nur noch zur Kennzeichnung „Unsicher“.
- Den größten Nutzen hat die **Zweitmeinung**: Wo kurze und lange Prüfung sich widersprechen, steht jetzt „Unsicher“. Unmarkiert falsche Erklärungen: Gold 48 → 29, Kontrolle 22 → 19. Dafür tragen auch 32 richtige Erklärungen (Gold) den Hinweis.
- Grenze der Messung: 15 der 60 erwarteten Stellungsfehler im goldenen Satz stammen aus einer Prüfer-Variante mit nur 1–2 Halbzügen. Dort findet die lange Variante oft Material, das der Prüfer nicht gesehen hat. Testsatz und Baselines bleiben trotzdem unverändert.

## Laufzeit
Gemessen mit derselben Engine wie die App (Stockfish 19 lite, WASM, ein Thread):
- Node: 1,45 s je Fehler (Median 1,48 s, 90 % unter 1,67 s), 353 Stellungen.
- Browser (Chromium, headless): 1,42–1,45 s je Fehler.
- Eine Partie hat im Schnitt etwa 4 eigene relevante Fehler (365 Partien: 3.025 Fehler/Patzer beider Seiten) → etwa **6 s mehr pro Partie**. Testpartie mit 30 Halbzügen: 9,4 s → 11,8 s.
- Auf dem Handy ist die Engine langsamer, dort ist mit etwa dem 2- bis 3-fachen zu rechnen (geschätzt, nicht gemessen).

## Welche Fehlerarten weiter Probleme machen
1. **Stellungsfehler** (55 %): Die längere Variante findet oft irgendwo Material. Die Regeln wählen dann eine Material-Ursache. Das ist der Hauptgrund für die 28 falschen Material-Behauptungen.
2. **Gewinn verpasst im Kontrollsatz** (63 %, 33 % falsch): Die App nennt dort weiter oft eine Stellungs-Ursache oder die gegnerische Taktik.
3. **Material verloren** (68 % / 73 %): Meist ist die Kategorie richtig, aber der Mechanismus (Gabel, Abzug, Drohung) passt nicht immer.
4. **Remis zugelassen / Dauerschach**: wird weiter nicht erkannt (1 Stellung).
5. Die erste passende Regel gewinnt. Ein Befund-System mit Haupt- und Nebenursachen (Phase 3) ist der nächste nötige Schritt.
