# Tests

**Spracherkennung für Opera (29.12.):** `node tests/koord-sprache-browser.mjs` spielt mit `pico2wave` (apt: libttspico-utils) und ffmpeg gesprochene Felder ins Mikrofon des Browsers und prüft die eigene Erkennung (`js/ui/koord-sprache.js`): Modell laden, Felder erkennen, zweiter Start ohne Laden, Umstieg nach „network“, Mikrofon verboten. Modell neu bauen: `tests/werkzeuge/vosk-modell.py`.

**Koordinaten-Trainer (28.12.):** `node tests/koordinaten-browser.mjs [--shots Ordner]` prüft Üben → Koordinaten (`js/ui/koordinaten.js`) mit nachgestellter Spracherkennung: Feld nennen, Feld finden, Uhr, Rekord, Protokoll, Abbrechen, Eintippen ohne Mikrofon, Handy. Vereinigen mehrerer Geräte: `node tests/phase-a.mjs`.

**Zurückblättern (26.12.):** `node tests/blaettern-browser.mjs [--shots Ordner]` prüft Pfeiltasten und Knöpfe bei Aufgabe, Konvertieren, Lektion, laufender Bot-Partie und Partieanalyse (`js/ui/blaettern.js`).

**Opfer beim Zurückschlagen (25.12.):** `node tests/opfer-browser.mjs [--shots Ordner]` rechnet die Partie mit 8.Sxb5 mit der echten Engine (muss !! sein) und prüft, dass alte Analysen nachgezogen werden.

**Supabase-Abgleich (20.12.):** `node tests/abgleich-erst-browser.mjs` prüft fest eingebaute URL/Publishable Key, Hinweis „Nicht angemeldet“, Komplett-Upload aller lokalen Daten beim ersten Login (nichts wird gelöscht), automatischen Upload, Cloud-Anzeige oben und die Meldung bei 403.

Technische Grundlage (Phase A): `node tests/phase-a.mjs`, Ergebnis `ergebnis-phase-a.md`.

**Eigener Grund genauer (20.12.):** `node tests/grund-browser.mjs [import_analysis.json] [--shots Ordner]` prüft bei „Übersehen“ den Vorschlag aus der Widerlegung (z. B. „Lxh8: Läufer schlägt Turm“), Art und Figurenwahl, Speichern und Statistik.

Startseite „Heute“ (Phase E): `node tests/heute.mjs` (Tagesplan aus dem Lernkonto, js/heute.js).

**Phase F (Endspiel):** `node tests/endgame-unit.mjs` prüft `js/endgame.js` und die Endspiel-Befunde an Lehrbuchstellungen (`endspiel-faelle.json`, Engine-Daten `endspiel-stellungen.json`, neu erzeugen: `node tests/werkzeuge/endspiel-stellungen.mjs`). Game Rating kalibrieren, sobald Paare da sind: `node tests/werkzeuge/gamerating-kalibrieren.mjs`. Ergebnis: `ergebnis-phase-f.md`.

**Schnellere Analyse (20.12.):** `node tests/parallel-browser.mjs [Kerne]` analysiert eine Partie mit 1 Engine und mit mehreren parallelen Stockfish-Workern (`backend.helpers`, Anzahl = Kerne − 1, höchstens 4; Einstellung „Rechner gleichzeitig“ 1–6 überschreibt, ebenfalls geprüft) und prüft Vollständigkeit und Zeit.

**Rechnen im Hintergrund (29.12.):** `node tests/hintergrund-browser.mjs [Sekunden]` prüft in einem echten verdeckten Tab, dass die Automatik trotz Timer-Drosselung weiterläuft; mit 420 auch die strenge Stufe nach 5 Minuten. Braucht Xvfb.

**Auswertungen aus der Cloud laden (30.12.):** `node tests/laden-browser.mjs [--shots Ordner]` prüft ein Gerät, das 1100 fertige Auswertungen erst holen muss: Anzeige „Lade Auswertungen …“ statt „Noch N auszuwerten“, nichts wird selbst gerechnet, Abbruch mitten im Laden geht weiter, nach 2 Minuten Stillstand rechnet es doch selbst.

**Alle Partien automatisch auswerten (29.12.):** `node tests/mehr-browser.mjs [--shots Ordner]` prüft die Automatik (`backend.autoNext`): startet von selbst, neueste zuerst, Bullet nie (nur beim Öffnen), feste Anzeige oben (`#ana`), Pause bei verdeckter App und Akku unter 30 %, Schalter und Anhalten, Geöffnetes geht vor, Aufgaben-Engine bleibt frei, Anzeige, Vormerken für den Abgleich. Dazu der Filter „Ohne Bullet“ im Reiter Partien.

**Partieanalyse-Knöpfe:** `node tests/knoepfe-browser.mjs [--shots Ordner]` prüft „Warum verloren?“ / „Bewertung“ / „Mehr“ (nur ein Bereich offen, PC und Handy). Bei Sieg und Remis mit eigenem Patzer oder Fehler heißt der Bereich „Warum Patzer?“ bzw. „Warum Fehler?“ (geprüft in `grund-browser.mjs` und `bereiche-unit.mjs`).

**Import/Export (Phase G3):** `node tests/pgn-unit.mjs` prüft `js/pgn.js` (PGN mit Kommentaren/Varianten, Fehlerfälle, Lichess-Zeilen, Export und Rundreise). Browser: `node tests/import-browser.mjs [--shots Ordner]` (PGN einfügen, Datei, doppelte Partien, Lichess mit nachgestellter Antwort, Analyse, PGN speichern, Abgleich; Lichess nur auf Klick).

**Phase H (Strategie):** `node tests/strategie-unit.mjs` prüft `js/strategie.js` (Bauernstruktur, Vorposten, schlechter Läufer, Linien, Zentrum, Königssicherheit, Aktivität) und die Beleg-Regel. Vergleichsstand: `gold-phaseH.json`, `kontrolle-phaseH.json` (`node tests/gold.mjs --deep --compare tests/gold-phaseH.json`). Browser (H9, Thema im Profil/Lernkonto/Üben): `node tests/strategie-browser.mjs [import_analysis*.json] [--shots Ordner]`. Kandidaten-Regeln prüfen: `node tests/werkzeuge/h-kandidaten.mjs [import_analysis*.json]`. Ergebnis: `ergebnis-phase-h.md`.

**Phase GM (Großmeister-Faktoren: Läuferpaar, Freibauer im Mittelspiel, Entwicklungsrückstand, Raum):** Einzeltests in `node tests/strategie-unit.mjs` (Engine-Daten `gm-faelle.json`). Browser: `node tests/gm-browser.mjs [import_analysis*.json] [--shots Ordner]` (mit `gm-partie.json`, 5.Lxe5). Kandidaten prüfen: `node tests/werkzeuge/gm-kandidaten.mjs`. Ergebnis: `ergebnis-phase-gm.md`.

**Phase B5 (Materialverlust in klar besserer Stellung, richtiger Stein in der Bilanz):** Vergleichsstand `gold-phaseB5.json`, `kontrolle-phaseB5.json` (`node tests/gold.mjs --deep --compare tests/gold-phaseB5.json`). Einzeltests in `explain-unit.mjs` (#1038, #1042, #1045, #1102 aus dem Kontrollsatz). Ergebnis: `ergebnis-phase-b5.md`.

**Phase B5b (unbelegte Stellungstexte, Material in fast gleich starker Nebenvariante):** Vergleichsstand `gold-phaseB5b.json`, `kontrolle-phaseB5b.json` (`node tests/gold.mjs --deep --compare tests/gold-phaseB5b.json`). Einzeltests in `explain-unit.mjs` (#182, #221, #250, #1100). Ergebnis: `ergebnis-phase-b5b.md`.

**Phase B6/B7/B8 (gute Züge begründen, Textgedächtnis, persönlicher Hinweis):** `node tests/gut-unit.mjs` (Fälle aus echten Partien in `gut-faelle.json`), Browser: `node tests/gute-zuege-browser.mjs [import_analysis*.json] [--shots Ordner]`. Ergebnis: `ergebnis-phase-b-ende.md`.

**Phase I (Eröffnungen):** `node tests/eroeffnung-unit.mjs` prüft `js/eroeffnung.js` (Erkennung auch nach Zugumstellung, Buchtiefe, Abweichung, Statistik, typische Fehler, Vorschläge). Browser: `node tests/eroeffnung-browser.mjs [import_analysis*.json ...] [--shots Ordner]`. Liste neu bauen: `node tests/werkzeuge/eroeffnungen-bauen.mjs`. Ergebnis: `ergebnis-phase-i.md`.

**Aufgaben (F7/F8):** `node tests/aufgaben-unit.mjs` prüft die Aufgabenprüfung mit einer Suche (MultiPV) und mehrzügige Aufgaben (`regeln.puzzleContinues`), mit einer Engine-Attrappe.

**Bot-Tests (F10):** `node tests/bottests-unit.mjs` prüft die neuen Bot-Themen: Fallen (Drohung, Fesselung) und Chancen für dich (Figur gratis, Gabel, Fesselung, Matt) inkl. Urteil `chanceVerdict`. Bei verpasster Chance spielt der Bot normal weiter.

**Lektionen (F6):** `node tests/lektionen-unit.mjs` prüft Aufbau, Legalität aller Züge, 5 Lektionen je Kategorie und dass jedes Brett-Thema eine Lektion hat. Mit Engine: `python3 tests/werkzeuge/lektionen-pruefen.py [id ...]` (python-chess + Stockfish).

**Phase J (Erklärungen auf Top-Niveau):** Bewertung nach `bewertung-leitfaden.md`, Sätze A/B/C mit `node tests/pruefung-100.mjs [--b|--c]`, Blindsatz bauen mit `node tests/werkzeuge/satz-c.mjs`. Browser: `node tests/j-browser.mjs import_analysis*.json [--shots Ordner]`. Ergebnis: `ergebnis-phase-j.md`.

**Prüfung an 100 Partien (14.12.):** `node tests/pruefung-100.mjs [--diff]` zeigt die Erklärungen zu 100 Fehlern aus 72 Partien außerhalb von Gold/Kontrolle neben der Handbewertung (R/T/F/G) und der Stockfish-Gegenprobe (`pruefung-100.json`). Ergebnis: `ergebnis-pruefung-100.md`.

# Tests für die Zug-Erklärungen (`js/explain.js`)

**Phase C (gemeinsame Erkennungslogik):** `node tests/bereiche-unit.mjs` prüft `js/regeln.js` (Definitionen) und `js/motive.js` (Motive) sowie Analyse, Schwächenprofil, „Warum verloren?“, Verspielte Gewinne, Konvertieren und Aufgabenprüfung. Ergebnis: `ergebnis-phase-c.md`.

Alle Tests laufen mit Node (ab v18), ohne Installation und ohne Engine:

```
node tests/explain-unit.mjs                                        # Einzeltests (Lerntipps, Regressionen)
node tests/gold.mjs                                                 # Goldener Testsatz: Trefferquote je Kategorie
node tests/gold.mjs --compare tests/gold-baseline.json              # alt (Stand vor Phase 1) gegen neu
node tests/gold.mjs --set kontrolle --compare tests/kontrolle-baseline.json   # Gegenprobe am Kontrollsatz
node tests/gold.mjs --list falsch                                   # Einzelfälle anzeigen (richtig|unsicher|falsch)
node tests/gold.mjs --deep --compare tests/gold-baseline.json       # mit Nachanalyse (Phase 2), wie die App sie bei Fehlern rechnet
node tests/gold.mjs --set kontrolle --deep --compare tests/kontrolle-baseline.json
```

## Nachanalyse (Phase 2)
`gold-deep.json` und `kontrolle-deep.json` enthalten die Nachanalyse (`analysis.deepen`: MultiPV 3, lange Varianten, Nullzug) für jede Stellung,
gerechnet mit derselben Engine wie die App (Stockfish 19 lite, WASM in Node). Neu erzeugen (dauert ca. 6 bzw. 2,5 Minuten):
```
node tests/werkzeuge/nachanalyse.mjs gold
node tests/werkzeuge/nachanalyse.mjs kontrolle
```
Die Dateien enthalten auch die gemessene Laufzeit je Fehler (`meta`). Ergebnis: `ergebnis-phase2.md`.

## Befund-System (Phase 3)
`gold.mjs` gibt zusätzlich „Kennzahlen Phase 3“ aus: Hauptursache richtig, Nebenursachen gefunden (gegen `expected.secondary` des Prüfers),
Nebenursachen der App belegt/falsch/nicht prüfbar, falsche konkrete Behauptungen (Material/Matt, Haupt + Neben), falsche Erklärungen ohne
„Unsicher“, Anteil „Unsicher“. Vergleichsstand Phase 2: `gold-phase2.json`, `kontrolle-phase2.json`.
```
node tests/gold.mjs --deep --compare tests/gold-phase2.json
node tests/gold.mjs --set kontrolle --deep --compare tests/kontrolle-phase2.json
node tests/gold.mjs --deep --side-falsch          # Stellungen mit nicht bestätigter Nebenursache
```
Ergebnis: `ergebnis-phase3.md`.

## Neue Motive (Phase 4)
`gold.mjs` gibt zusätzlich „Motive Phase 4“ aus (je Motiv: belegt erkannt, als Haupt-/Nebenursache, Stellungen).
Vergleichsstand Phase 3: `gold-phase3.json`, `kontrolle-phase3.json`.
```
node tests/gold.mjs --deep --compare tests/gold-phase3.json
node tests/gold.mjs --set kontrolle --deep --compare tests/kontrolle-phase3.json
```
Ergebnis: `ergebnis-phase4.md`.

## Goldener Testsatz (`gold.json`, 250 Stellungen)

**Herkunft.** Fehler und Patzer (Verlust ≥ 10 %) aus 365 echten Partien (`schach-v4/data/import_analysis*.json`).
Die Auswahl ist nach dem alten Erklärungstyp geschichtet, damit alle Typen vorkommen, und enthält höchstens 2 Stellungen pro Partie.

**Erwartete Ursache.** Sie kommt *nicht* aus `explain.js`, sondern aus einem unabhängigen Prüfer (`werkzeuge/label.py`, python-chess):
- Stockfish 16, Tiefe 22 bzw. 1,5 s, MultiPV 3, vor und nach dem Zug.
- Nur Züge, die auch in der Tiefenanalyse ≥ 8 % Gewinnchance kosten, kommen in den Satz.
- Hauptursache:
  - Matt in höchstens 5 Zügen zugelassen oder verpasst.
  - Remis/Dauerschach zugelassen.
  - Sonst die Materialbilanz beider Varianten an der letzten **ruhigen** Stellung (kein Schlag, kein Schach): Material verloren oder Gewinn verpasst.
  - Sonst `POSITIONELL`.
- Zu jeder Stellung gespeichert:
  - Unterart (Bauer oder Figur)
  - netto verlorene bzw. gewonnene Steine mit Feld (`lost`, `won`, `key_squares`)
  - Widerlegung und beste Variante in deutscher Notation
  - gleichwertige Widerlegungszüge (bis 0,5 Bauern schlechter)
  - Nebenursachen und Mechanismus-Hinweise (Gabel, Fesselung, ungedeckt …; automatisch, werden nicht bewertet)
- `accept`: zweite gültige Hauptursache, wenn beides stimmt (z. B. Material verloren *und* Gewinn verpasst).

**Von Hand geprüft.** 52 Stellungen (`checked: "hand"`, Notiz in `note`), siehe `werkzeuge/hand.py`. Davon:
- 3 als `unclear` markiert. Sie werden nicht bewertet.
- 3 bekommen eine zweite gültige Ursache.

Die übrigen 198 Stellungen sind automatisch beschriftet. Die Stichprobe von Hand hat gezeigt:
- Die Hauptursache stimmt fast immer.
- Die Unterart Bauer/Figur und die Schlüsselfelder sind weniger sicher.

**Bewertung je Stellung** (`gold.mjs`):
- `richtig`: Die Kategorie des App-Tags passt zur erwarteten Hauptursache (oder zu `accept`).
- `unsicher`: Die App gibt den Fallback „Bessere Fortsetzung verpasst“, sagt also selbst, dass sie die Ursache nicht kennt.
- `falsch`: alles andere. Eine Stellungs-Ursache, die die App bei einem Patzer als „Unsicher“ kennzeichnet, zählt **trotzdem als falsch**. Sie wird nur extra gezählt.

Zusätzliche Spalten:
- „Bauer/Figur ok“ (nur bei richtiger Kategorie)
- „Feld genannt“: Steht ein Schlüsselfeld im Text?
- „Widerlegung ok“: Ist der erste Zug der gezeigten Widerlegung bzw. des besseren Zuges laut Tiefenanalyse gleichwertig?

## Kontrollsatz (`kontrolle.json`, 103 Stellungen)
Die übrigen bestätigten Fehler, die nicht im goldenen Satz sind. Sie wurden **nicht** benutzt, um Regeln zu verbessern. Sie zeigen, ob eine Verbesserung auch auf unbekannten Stellungen wirkt (Schutz gegen Überanpassung).

## Neu erzeugen
`werkzeuge/` enthält die Skripte. Pfade sind die der Cloud-Testumgebung, bei Bedarf anpassen:
- `select.py`: Auswahl
- `deep.py`: Stockfish
- `label.py`: Prüfer
- `hand.py`: Handprüfung
- `build.py`: Testsatz

Ablauf:
```
pip install chess; apt install stockfish
python3 select.py && python3 deep.py && python3 label.py && python3 build.py
```
Wichtig: Der Testsatz soll stabil bleiben, damit Vergleiche über die Phasen gültig sind. Neu erzeugen nur bewusst und dann eine neue Baseline speichern.

## Lernkonto (Phase D)
```
node tests/konto.mjs      # Beherrschungswert, einmalig vs. wiederkehrend, Trend, Trainingsblöcke vorher/nachher, Tipps, Gewinn verwerten
```

## Kompakter Abgleich (Supabase)
`js/kompakt.js` schreibt Analysen für den Abgleich kürzer (Erklärungen und Zugnamen rechnet jedes Gerät neu, alles andere bleibt exakt).
```
node tests/kompakt.mjs                          # verlustfrei? Größe vorher/nachher (8 echte Partien, tests/kompakt-partien.json)
git worktree add /tmp/alt origin/main           # alte App-Version zum Vergleich (optional)
node tests/kompakt-browser.mjs /tmp/alt         # Browser-Test mit mehreren Geräten gegen einen nachgebauten Supabase-Server
node tests/werkzeuge/kompakt-daten.mjs p.json   # Testdaten neu erzeugen (p.json: [{id, moves}])
```

**Letzte offene Punkte (D3, D5, E6, A1):** `node tests/offen-unit.mjs` prüft Aufgaben-Details (Zug, Zeit, Tipp), Lektions-Durchgänge mit Fehlern je Schritt, den Schwerpunkt der Trainingspartie aus dem Lernkonto und den Abgleich zwischen zwei Geräten (nachgestellter Server; deckte auf, dass Lektionen, „Warum verloren?“-Gründe und Konvertieren-Fehler vorher nie hochgeladen wurden). Browser: `node tests/offen-browser.mjs [import_analysis*.json] [--shots Ordner]`.

**Startzeit (N4):** `T=6 node tests/werkzeuge/start-messen.mjs` misst den Start mit 1.466 Partien (Handy per CPU-Drosselung). `node tests/pc-unit.mjs` prüft, dass js/pc.js genau wie chess.js zieht (SAN, FEN, legale Züge, Zurücknehmen).

**PGN ins Fenster ziehen, importierte Partien finden:** `node tests/drop-browser.mjs [--shots Ordner]` (Datei-Drop, Knopf „Importierte Partien zeigen“, Filter „Lichess / PGN“, doppelte Partien, falscher Dateityp).

**Pfeilfarbe Partieanalyse:** `node tests/pfeil-browser.mjs [--shots Ordner]` (Pfeil „bester Zug“ in der Partieanalyse gelb wie ein selbst gezeichneter Pfeil, rgb(255,170,0) mit Deckkraft .72; Üben-Pfeil bleibt grün, Fehlerpfeil rot; PC und Handy).

**Animation in der Partieanalyse:** `node tests/animation-browser.mjs <import_analysis.json> [--shots Ordner]` (Knopf „Animation ansehen“ bei eigenen Fehlern spielt die Widerlegung Zug für Zug ab: gelber Pfeil = nächster Zug, rotes Feld = hier fällt Material, Hinweis „zeigt sich erst nach N Zügen“ nur bei späten Folgen, Steuerung mit Knöpfen/Pfeiltasten/Esc, „Besseren Zug abspielen“, fertige Nachanalyse bricht die Animation nicht ab; PC und Handy).

**Automatischer Prüfer (Phase J, Plan 1+2):** Daten `node tests/werkzeuge/pruefer-daten.mjs <Archive> <daten.json> [N] import_analysis*.json` (Stockfish 16 unter /usr/games/stockfish), Urteil `node tests/werkzeuge/pruefer.mjs <daten.json> [--hand stufe]`. Ergebnis: `ergebnis-pruefer.md`.
**Zusatzsuche (Phase J):** `node tests/werkzeuge/zusatz-daten.mjs <daten.json> [ausgabe.json]` rechnet die Zusatzsuche der App für unerklärte Fehler (Feld z). Gespeichert für die Testsätze in `zusatz-A.json`, `zusatz-B.json`, `zusatz-gold.json`, `zusatz-kontrolle.json`; `pruefung-100.mjs` und `gold.mjs --deep` setzen sie automatisch ein (`--ohne-zusatz` schaltet ab). Stellungstexte mit Stockfish 11 prüfen: `node tests/werkzeuge/stellung-daten.mjs <daten.json> <stockfish11>`. Browser-Test: `node tests/zusatz-browser.mjs <import_analysis*.json>`.

**Merksätze (ein Hauptfehler pro Partie):** `node tests/merksatz-unit.mjs` (Abstände, „passt wieder“, Wirkung, Tagesplan, Abgleich) und `node tests/merksatz-browser.mjs [import_analysis.json] [--shots Ordner]` (Hauptfehler, Abfrage, 10-Minuten-Motiv, Checkliste; PC und Handy).

**Brillante Züge (bei Partien und bei Mein Stand):** `node tests/brillant-browser.mjs [import_analysis.json] [--shots Ordner]` (Liste gleich der Zählung in den einzelnen Partien, Filter, Öffnen am Zug, Zurück an dieselbe Stelle; PC und Handy).

## Start-Tempo (30.12.)
- `node tests/start-browser.mjs [--roh] [--netz] [--root alterStand]`: misst den Start mit 6-fach gebremster CPU bei 2070 Partien und 1100 Auswertungen. `--roh` = frisch aus der Cloud geladen. Worker werden von der Bremse nicht erfasst, „Tagesplan ms“ ist mit `--roh` also zu günstig.
- `node tests/sw-browser.mjs`: Service Worker bei gutem, hängendem und fehlendem Netz.
- `node tests/dateien-unit.mjs`: Dateilisten in index.html und sw.js vollständig. `node tests/vorrechnen-unit.mjs`: Worker liefert dieselben Texte wie `backend.fresh`.
