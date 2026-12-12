# Ergebnis Phase 3: Befund-System mit Haupt- und Nebenursachen (12.12.2026)

Vorher = Stand nach Phase 2 (main nach PR #18), gespeichert als `tests/gold-phase2.json` / `tests/kontrolle-phase2.json`.
Gemessen mit Nachanalyse (`--deep`), so wie die App eigene Fehler erklärt:
```
node tests/gold.mjs --deep --compare tests/gold-phase2.json
node tests/gold.mjs --set kontrolle --deep --compare tests/kontrolle-phase2.json
node tests/gold.mjs --deep --compare tests/gold-baseline.json          # gegen den Stand vor Phase 1
```
`gold.json`, `kontrolle.json`, `gold-baseline.json`, `kontrolle-baseline.json` und die `*-deep.json` sind unverändert.

## Geänderte Dateien
| Datei | Änderung |
|---|---|
| `js/befund.js` (neu) | Entscheidung: Belege prüfen, Hauptursache wählen, Folgen erkennen, höchstens 2 Nebenursachen |
| `js/explain.js` | Regeln liefern Befunde statt `return`; Belegprüfung (`proofOf`, `netOf`); neuer Befund „Materialverlust ohne erkannten Mechanismus“; Nebenursachen im Text („Außerdem: …“); Fix: „Grundreihenmatt“ zählt als Matt; `EXPLAIN_VERSION` 6 |
| `app.js` | nur `fmtExplain`: „Außerdem:“ bekommt eine eigene Zeile wie „Widerlegung:“ |
| `sw.js` | v22, `js/befund.js` im Cache |
| `tests/gold.mjs` | neue Kennzahlen (Haupt/Neben/konkret falsch/unmarkiert/unsicher); „Feld genannt“ zählt nur im Text der Hauptursache |
| `tests/explain-unit.mjs` | Tests für das Befund-System (874 Prüfungen) |
| `tests/gold-phase2.json`, `tests/kontrolle-phase2.json` (neu) | Ergebnis Phase 2 als Vergleichsstand |

## Architektur
1. **Sammeln** (`explain.js`, `collect`): Alle bisherigen Regeln laufen weiter (Matt, Materialverlust mit gefangen / Drohung / Nullzug-Drohung /
   schlechter Tausch / gefesselter Verteidiger / ungedeckt / hängen / Deckung aufgegeben / eingestellt / Gabel / Fesselung / Spieß / Abzug /
   Taktik / Bauer, verpasster Gewinn mit Motiv des besten Zugs, 13 Stellungsregeln, Fallback). Keine Regel wurde entfernt.
   Statt sofort zurückzugeben, liefert jede Regel einen **Befund**: Art (`matev`, `matez`, `lost`, `won`, `pos`), Rang der Art (`grp`),
   behauptete Steine mit Feld (`pieces`), Beleg (`proof`), belegtes Material (`mat`), Zeitpunkt in der Variante (`ply`),
   `generic` (nur Bilanz), `late` (erst spät), Texte wie bisher.
2. **Belege prüfen** (`proofOf`): Netto-Bilanz der Engine-Variante (gleichwertige Abtausche herausgerechnet).
   Gabel, Fesselung, Spieß, Abzug, Drohung, ungedeckt usw. gelten nur, wenn mindestens einer der genannten Steine dort wirklich netto
   verloren geht (bzw. gewonnen wird). Bei Schach als Ziel muss früh etwas anderes fallen. Ohne Beleg wird die Behauptung verworfen,
   auch als „Der Schlüssel ist …“-Satz.
3. **Entscheiden** (`befund.js`, `decide`):
   - Art: Matt verpasst > Matt zugelassen > größerer Materialanteil (verloren oder verpasst) > Stellung > Fallback.
   - Innerhalb der Art: belegter Mechanismus vor reiner Bilanz, nicht-später vor spätem Verlust, mehr belegtes Material, früherer Zeitpunkt,
     zuletzt die alte Regel-Reihenfolge.
   - Folgen: Befunde über dieselben Steine, über denselben oder einen späteren Schlag, Stellungsbefunde, die nur die Widerlegung oder den
     besseren Zug beschreiben.
   - Nebenursachen (max. 2): belegter Verlust neben verpasstem Gewinn (oder umgekehrt), ein früherer eigenständiger Verlust,
     Königsangriff (nicht neben verpasstem Gewinn), ein Eröffnungsfehler, und neben einer reinen Bilanz der Angriffszug des Gegners.
     Bei Matt keine Nebenursachen.
   - Unsicher: wie Phase 2 (kurz/lang uneinig, MultiPV), neu: Verlust erst nach dem 2. Gegenzug ohne erkannten Mechanismus.

## Vorher – nachher (mit Nachanalyse)
| Kennzahl | Gold Phase 2 | Gold Phase 3 | Kontrolle Phase 2 | Kontrolle Phase 3 |
|---|---|---|---|---|
| Hauptursache richtig | 172 (70 %) | **180 (73 %)** | 72 (70 %) | **74 (72 %)** |
| davon von Hand geprüft (49) | 61 % | **71 %** | – | – |
| Nebenursachen gefunden (von erwarteten) | 8/83 (10 %) | **26/83 (31 %)** | 3/53 (6 %) | **13/53 (25 %)** |
| Nebenursachen der App: belegt / falsch / nicht prüfbar | – | 19 / 5 / 26 | – | 12 / 0 / 16 |
| Falsche konkrete Behauptungen (Haupt + Neben) | 28 | 37 | 7 | 10 |
| davon Hauptursache ohne Unsicher-Hinweis | 12 | 14 | 4 | 5 |
| Falsche Erklärungen ohne Unsicher-Hinweis | 29 | **25** | 19 | 20 |
| Als unsicher gekennzeichnet | 78 (32 %) | 80 (32 %) | 28 (27 %) | 25 (24 %) |
| Einzelfälle besser / schlechter | | 12 / 5 | | 3 / 3 |

Gegen die unveränderten Baselines (Stand vor Phase 1): Gold 66 % → 73 % (39 besser, 22 schlechter), Kontrolle 66 % → 72 % (10 besser, 5 schlechter).

Ohne Nachanalyse (so erklärt die App Gegnerzüge und noch nicht nachanalysierte Partien): Gold 68 % → 71 %, Kontrolle 66 % → 67 %,
falsche Material-Behauptungen 19 → 25 (Gold), davon die meisten mit „Unsicher“.

„Nicht prüfbar“: Nebenursachen, die der unabhängige Prüfer nicht kennt (Eröffnungsfehler, Angriffszug des Gegners).
„Falsche konkrete Behauptungen“ steigen, weil die App jetzt bei belegtem Materialverlust eine Material-Ursache nennt, statt auf eine
Stellungsregel auszuweichen. Von den 9 zusätzlichen (Gold) sind 5 Nebenursachen, die der Prüfer nicht bestätigt (meist ein Bauerngewinn,
den nur die App-Variante zeigt), und 4 Hauptursachen, davon 2 ohne „Unsicher“. Gleichzeitig sind 12 Fälle besser und 5 schlechter.

## Beispiele: besser
- **#59 De6**, vorher „Fesselung zugelassen: De6 fesselt den Turm f7“. Der Turm geht in der Variante nicht verloren, sondern die Dame.
  Jetzt: „Unterm Strich verlierst du die Dame e4 und bekommst nur den Bauern d4 und den Turm f1.“ Keine Fesselung mehr erwähnt.
- **#1043 Le7** (Kontrolle), gleiches Muster: unbelegte Fesselung ersetzt durch „Nach Le7 verlierst du den Turm f8“.
- **#114 Tb4**, vorher „Drohung Sxb1: der Bauer c2 war in Gefahr … dabei verlierst du den Turm e4“ (Drohung und Verlust passten nicht
  zusammen). Jetzt: „Nach Tb4 verlierst du den Turm e4.“
- **#18 Sh4**, vorher „Tempo hergegeben“. Jetzt: „Nach Sh4 verlierst du in der Variante den Bauern h3. Unsicher: Der Verlust kommt erst
  spät … Außerdem: Der Gegner antwortet Sd4 und greift die Dame auf e2 an.“
- **#24 Dd5**, vorher nur „Dame zu früh“ (Unsicher). Jetzt Materialverlust (Läufer d8 gegen Springer, Bauer c2) als Hauptursache,
  „Dame zu früh“ als Nebenursache.
- **#126 Lxg4**, vorher „fesselt den Bauern e2 an die Dame“ (gewonnen wird anderes). Jetzt „Lxg4 hätte Material gewonnen. In der
  Variante holst du …“.

## Beispiele: weiter falsch
- **#71 Dxg4**: Die App-Engine (300.000 Knoten) sieht Dame gegen Turm, die tiefere Prüfung (Tiefe 22) nicht. Unterschiedliche
  Varianten kann keine Regel ausgleichen.
- **#55 Lxc6**: Gegner holt in der App-Variante zwei Bauern, laut Prüfer nur Stellungsnachteil.
- **#1087 gxf6** (Kontrolle): „Bauernschwäche“, erwartet „Gewinn verpasst“ (Sxf6). Der verpasste Gewinn wird in der kurzen App-Variante nicht bestätigt.
- **#1044 Sb4** (Kontrolle): „Zentrum vernachlässigt“, erwartet „Gewinn verpasst“: Kein Motiv des besten Zugs erkannt.
- Stellungsfehler bleiben die schwächste Kategorie (Gold 50 %): Wo die lange Variante irgendwo Material verliert, nennt die App
  Material (meist mit „Unsicher“).

## Performance
Nur die Erklärung (Node, ohne Engine), 247 Stellungen: mit Nachanalyse 292 → 354 ms je Fehler, ohne 77 → 97 ms
(alle Regeln laufen jetzt statt nur bis zur ersten passenden). Die Engine-Nachanalyse (≈ 1,45 s je Fehler) bleibt unverändert,
pro Partie also etwa 0,25 s mehr.

## Offene Probleme
1. Unterschiedliche Engine-Varianten (App gegen Prüfer) bleiben die größte Fehlerquelle bei Stellungsfehlern.
2. Remis/Dauerschach zugelassen wird weiter nicht erkannt.
3. Nebenursachen „Eröffnungsfehler“ und „Angriffszug“ sind vom Prüfer nicht abgedeckt (nicht messbar).
4. Gewinn verpasst im Kontrollsatz (63 %): Motiv des besten Zugs oft nicht erkannt.
5. Ohne Nachanalyse steigen die falschen Material-Behauptungen leicht (meist als „Unsicher“ gekennzeichnet).
