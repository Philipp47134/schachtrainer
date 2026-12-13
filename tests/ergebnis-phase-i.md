# Phase I: Eröffnungsanalyse – Ergebnis

Stand 13.12.2026, Branch `claude/project-thread-3u5f7a` auf main nach Phase H (PR #29, #30).

## Was neu ist
- **Eröffnungsliste** `lib/eroeffnungen.json` aus Lichess „chess-openings“ (CC0): 3.865 Linien, 3.864 Namen, 7.982 Buchstellungen,
  360 KB (104 KB gezippt). Wird erst nach dem Start geladen. Stellungen als 53-Bit-Hash von Figuren, Seite am Zug und Rochaderechten.
- **Erkennung** `js/eroeffnung.js` `erkenne()`: tiefste benannte Stellung (auch nach Zugumstellung, bis 8 Halbzüge nach dem Buch),
  Buchtiefe am Stück, Abweichung (wer, welcher Zug, welche Buchzüge es gab). Gilt für alle Partien, auch Bot-Partien.
  Ergebnis liegt lokal am Partie-Datensatz (`g.eroe`), wird nicht abgeglichen; neue Geräte rechnen es im Hintergrund selbst.
- **Partieanalyse**: ECO + Name, „Im Eröffnungsbuch bis Zug N“, Abweichung mit Sprung dorthin, Buch-Zeichen in der Zugliste.
  Zugklasse und Genauigkeit bleiben unverändert (Buchzug mit Fehlerklasse zeigt weiter die Fehlerklasse).
- **Mein Stand > Eröffnungen**: je Farbe und Familie Partien, Punkte, G/R/V, Buchtiefe, Fehler bis Zug 12, Gewinnchance nach Zug 12
  (ab 5 Partien, Rest aufklappbar), Details mit Varianten, Fehlerthemen und letzten Partien, erste Züge, typische Fehler.
- **Vorschläge** (nur Regeln, mit Beleg): gleicher Fehler in gleicher Stellung ≥ 2-mal (mit „Üben“ = vorhandene Aufgabe),
  schwache Eröffnung (≥ 8 Partien, ≥ 15 Prozentpunkte unter deinem Schnitt), Antwort lernen (Gegner verlässt das Buch, danach
  Fehler innerhalb von 6 Halbzügen, ≥ 2 Partien), bester erster Zug mit Weiß (≥ 5 Partien, ≥ 5 Punkte über Schnitt).

## Tests
- `node tests/eroeffnung-unit.mjs`: 32 ok (Italienisch, Najdorf, Nimzo-Indisch über zwei Zugfolgen, Réti→Damengambit,
  Abweichung + Buchzüge, Statistik, typische Fehler, Antwort lernen, schwache Eröffnung, bester erster Zug, Laufzeit).
- Bestehende Tests unverändert grün: phase-a 10, bereiche-unit 88, explain-unit 901, kompakt, heute, konto 33, strategie-unit 41,
  endgame-unit 59. Gold und Kontrolle mit Nachanalyse gegen Phase H: 0 besser, 0 schlechter.
- `node tests/eroeffnung-browser.mjs` mit 366 echten analysierten Partien (Seite/Ergebnis im Test künstlich), PC und Handy:
  Ansicht, Details, Partieanalyse mit Buchzügen, Sprung zur Abweichung, „Üben“ öffnet die Aufgabe, Partienliste mit Namen, keine Fehler.

## Messung (366 Partien)
- Alle 366 Partien bekommen einen Namen; Buchtiefe Median 4 Halbzüge, höchstens 11.
- Erkennung ~6–8 ms je Partie (Node und Chromium). 1.600 Partien ≈ 12 s einmalig im Hintergrund in kleinen Stücken.

## Grenzen
- Die Liste kennt keine Häufigkeiten: „Buchzug“ heißt „steht in einer benannten Linie“, nicht „wird von Meistern oft gespielt“.
- Namen sind englisch (wie bei chess.com und Lichess).
- Statistik nur chess.com-Partien (wie das Schwächenprofil); Ohne Bullet als Standard, Bullet wählbar.

## I6 + I8: Lektion zu deinen eigenen Eröffnungen (Abschluss Phase I)
- **Plan aus deinen Partien** (`eroeffnung.lektionPlan`, ohne Engine): deine häufigste Buchlinie in der Eröffnung (Zug für Zug der häufigste
  Buchzug, mindestens 2 Partien; die tiefsten 4 eigenen Züge), dazu bis zu 4 Drill-Stellungen: wo du das Buch verlassen hast (I6) oder bis
  Zug 12 einen Fehler gemacht hast. Gleiche Stellung nur einmal; ein Linienzug, der als Fehler markiert ist, wird zur Fehlerstellung.
- **Prüfung mit Stockfish (MultiPV)** (`backend.openingStep`): eine Suche mit MultiPV 4 wie bei den Aufgaben, Buchzüge und dein Zug
  außerhalb der Linien mit eigener Suche (searchmoves). Richtig = Buchzug höchstens 5 % Gewinnchance hinter dem besten Zug.
  Buchzüge darüber werden als falsch erklärt („steht in der Liste, kostet hier x %“), gleich gute Nicht-Buchzüge zählen auch.
  Hält kein Buchzug, ist Stockfishs bester Zug richtig und der Text sagt es. Ergebnis lokal zwischengespeichert, neu nur bei geändertem Plan.
- **Anzeige**: Mein Stand > Eröffnungen > Details: „Lektion zu dieser Eröffnung“; Üben > Lektionen > Eröffnungen: „Zu deinen Eröffnungen“
  (bis 6 Eröffnungen ab 5 Partien). Läuft im vorhandenen Lektions-Spieler; erledigt wird nur lokal gemerkt (zählt nicht zu den 25 festen Lektionen).
- Tests: `node tests/eroeffnung-unit.mjs` 58 ok (Buchzüge, Hauptlinie, Abweichung, Fehlerstellung, MultiPV-Prüfung mit Attrappe).
  `node tests/eroeffnung-browser.mjs` mit 366 Partien, PC und Handy: Lektion „Caro-Kann Defense (Weiß)“ mit 8 Stellungen,
  43 Buchzüge geprüft, 11 von Stockfish verworfen, 9 gleich gute Nicht-Buchzüge, ~19 s beim ersten Öffnen, danach aus dem Speicher.
- Bewusst weggelassen: Häufigkeiten aus dem Lichess Opening Explorer (Online-Dienst, Plan-Entscheidung). Erklärtexte zu Plänen der
  Eröffnung gibt es nicht, weil die Liste nur Namen und Zugfolgen enthält.
