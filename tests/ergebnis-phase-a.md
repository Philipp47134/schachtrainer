# Phase A: Technische Grundlage (12.12.)

Ziel: vorhandene App stabilisieren, ohne Architektur oder Oberfläche zu ändern.

## Änderungen
| Aufgabe | Datei | Was |
|---|---|---|
| K4 / F1 | `js/sync.js`, `js/main.js` | `lessonsDone` wird abgeglichen. Eine Liste `SETTING_KEYS` (in sync.js, main.js nutzt sie). Lektionen werden vereinigt statt überschrieben; fehlt am Server etwas, schickt das Gerät es zurück. |
| K5 / F6 | `js/engine.js` | Zeitgrenze je Befehl (uci/isready 60 s, go 120 s). Bei `go` zuerst `stop` (Ergebnis bis dahin zählt), nach 5 s ohne Antwort Neustart des Workers. Worker-Absturz (`onerror`) beendet den laufenden Auftrag mit Fehler und startet neu; Warteschlange läuft weiter. Höchstens 3 Neustarts in 5 Minuten. Meldung im roten Fehlerkasten. |
| K5 / F7 | `js/store.js`, `js/main.js` | Schreibfehler (auch Abbruch, z. B. Speicher voll) werden in der Konsole und im roten Fehlerkasten gemeldet. `put/putMany/del` liefern `true`/`false`, werfen weiterhin nicht. |
| K6 / F2 | `js/backend.js` | Bullet wird nach dem Import nicht mehr automatisch analysiert. |
| N8 | `js/sync.js` | Abholen mit `updated_at >= since` und `offset` für die schon verarbeiteten Zeilen mit genau diesem Zeitstempel (`syncSinceN`). Vorher gingen Zeilen verloren, wenn mehr als 500 Zeilen denselben Zeitstempel hatten (Supabase setzt `now()` je Transaktion, ein Push schickt 200 Zeilen auf einmal). |
| H8 / F5, F8 | `js/analysis.js` | `evaluate` schickt Ausgangsstellung + Zugfolge statt nur FEN; der tote Ausdruck ist weg. Nachanalyse (`deepen`) unverändert. |
| – | `sw.js` | v23 |

## Messungen
**Erklärungen (Phase-2/3-Testsätze, unverändert):** `gold.mjs --deep` und `--set kontrolle --deep` liefern vor und nach den Änderungen
byteweise dieselbe Ausgabe. Einzeltests 874/874.

**H8 Zugfolge alt/neu** (`node tests/werkzeuge/zugfolge-vergleich.mjs 8`, 8 Partien, 687 Halbzüge):
- 5 Partien ohne Stellungswiederholung: 0 Unterschiede (Bewertung, Klasse, Erklärung).
- 3 Partien mit Wiederholung: Unterschiede beginnen genau ab der ersten Wiederholung (Halbzug 4/5, 60/60, 73/75).
  Insgesamt 84 Bewertungen, 25 Zugklassen, 4 Erklärungstexte anders. Das ist die gewollte Korrektur (die Engine erkennt jetzt Remis durch Wiederholung).
- Analysezeit gleich (198 s alt, 198 s neu).
- Bestehende Analysen werden nicht neu gerechnet.

**N4 Leistung** (Chromium am PC, lokal, ohne Daten):
- Start bis Oberfläche: ca. 0,3 s, Engine bereit nach ca. 0,2 s.
- JS-Speicher: ca. 10 MB (ohne Partien; mit vielen Partien liegt alles zusätzlich im Arbeitsspeicher, siehe store.js).
- Analyse: ca. 0,25 s je Halbzug im Browser (40 Halbzüge 10,1 s), in Node 0,19–0,42 s je Halbzug inkl. Nachanalyse.
- Noch nicht gemessen: Handy und echter Datenbestand (Gerät nicht erreichbar). Optimierung erst danach.

**N4 mit echtem Datenbestand (14.12.):** Philipp misst bei normalem Öffnen: Handy 16 s, Laptop 4 s bis die Startseite steht.
Nachgestellt mit `tests/werkzeuge/start-messen.mjs` (366 analysierte + 1.100 weitere Partien, „Heute“-Seite sichtbar):

| | vorher | nachher |
|---|---|---|
| PC (ohne Drosselung) | 4,6 s | 0,4 s |
| CPU 6× gedrosselt (≈ Handy) | 31 s | 1,4 s |

Ursachen (Profil): 1. pc.js nutzte chess.js `move()`, `undo()` und `moves({verbose})`, die zu jedem Zug SAN und zwei FEN-Texte bauen
(80 % der Rechenzeit); jetzt interne Züge, SAN nur bei Bedarf. Schwächen + Erklärungen für 366 Partien: 632 s → 33 s, Ergebnis byte-gleich
(`tests/pc-unit.mjs`). 2. Erkannte Eröffnungen wurden nicht gespeichert, nur im Speicher: jeder Start erkannte alle Partien neu.
3. Die Verspielt-Auswertung spielte jede Partie bei jedem Start nach; die Brett-Merkmale (Phase, Angriffszug) liegen jetzt am Partie-Datensatz
(`collapse.boardFeatures`, Ergebnis byte-gleich).

## Tests
- `node tests/phase-a.mjs`: Engine (normal, langsam -> stop, Hänger -> Neustart, Absturz, Neustart-Grenze, ohne Neustart),
  Abgleich (lessonsDone, Vereinigung, 600 Zeilen mit gleichem Zeitstempel, keine Doppelten).
- Browser (Playwright): Start ohne Fehler, Zeitgrenze, Absturz -> Neustart -> nächste Analyse, Speicherfehler im Fehlerkasten, alle Reiter.

## Offen
- Abgleich: Transaktionen, die früher beginnen, aber später fertig werden, können einen kleineren Zeitstempel haben und übersehen werden
  (bräuchte eine Server-Sequenznummer statt `now()`; Änderung an `supabase-setup.sql`, daher nicht in Phase A).
- Leistung auf dem Handy mit echtem Datenbestand messen.
- F3, F4 (Lektionsthemen, Phasengrenzen) gehören zu „einheitliche Definitionen“ (H1).
