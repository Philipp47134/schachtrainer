# Phase H: Strategische Stellungsanalyse

Neue Datei `js/strategie.js` (reine Brett-Logik) und neue Befunde in `js/explain.js` (Gruppe 4,5: hinter allen Material-, Matt- und Remis-Befunden, vor den bisherigen unbelegten Stellungsbefunden). EXPLAIN_VERSION 9, strategie.js im Service Worker.

## Was erkannt wird
| Bereich | Befund | Merkmal am Ende der Widerlegung |
|---|---|---|
| Bauernstruktur | Isolierter Bauer, Doppelbauer, Rückständiger Bauer | eigener schwacher Bauer, **den der Gegner mit einer Figur angreift oder blockiert** |
| Schwache Felder | Vorposten für den Gegner | gegnerischer Springer/Läufer auf der 4.–6. Reihe, von einem Bauern gedeckt, von keinem eigenen Bauern mehr vertreibbar |
| Läufer | Schlechter Läufer | mind. 3 eigene Bauern auf seiner Farbe, davon 2 Mittelbauern festgelegt, höchstens 4 sichere Felder |
| Linien | Offene Linie abgegeben, Turm auf der 2. Reihe zugelassen | gegnerischer Turm auf offener Linie ohne eigenen Turm/Dame dort; gegnerischer Turm in der eigenen 2. Reihe |
| Raum/Zentrum | Zentrum aufgegeben | Gegner hat 2 Bauern auf d/e (4./5. Reihe), eigene d/e-Bauern sind nicht mehr vorne |
| Königssicherheit | Königsangriff vorbereitet, Offene Linie vor dem König | mind. 3 gegnerische Figuren zielen auf die Königsumgebung (2 mehr als in der besten Variante); Linie am König ohne eigenen Bauern mit gegnerischem Turm/Dame |
| Aktivität | Figur passiv | dieselbe Figur (über die Variante verfolgt) hat höchstens 1 sicheres Feld (Turm 2), in der besten Variante mind. 4 |
| Pläne | Lerntipp je Befund | nennt den Plan (was man tun sollte / was der Gegner vorhat) |

## Beleg-Regel (jeder Befund)
1. Nur bei Fehlern bis 20 % (mistake). Ein Patzer hat fast immer eine konkrete Ursache.
2. Kein Matt in den Varianten, gleiches Material am Ende beider Varianten (ruhige Stellung, bis 12 Halbzüge) und keine Materialdifferenz in der Bilanz.
3. Merkmal am Ende der Widerlegung **und** zwei Halbzüge davor (dauerhaft).
4. Merkmal am Ende der besten Variante **nicht** vorhanden (der bessere Zug vermeidet es).
5. Merkmal vor dem Partiezug noch nicht vorhanden (neu entstanden).
6. Bei Bauernschwächen: Der Gegner nutzt sie (Angriff/Blockade). Doppelbauer nur mit Angriff.

Die Variante bis zu diesem Ende wird angezeigt („Variante: …“), der Text nennt Felder und Figuren.

## Messung (Nachanalyse, gegen main vor Phase H)
- `node tests/strategie-unit.mjs`: 41 Tests (Brett-Logik je Merkmal mit Gegenproben, Variantenverfolgung, Beleg-Regel an echten Engine-Daten #1078/#1088, Patzer bekommt keinen Strategie-Befund, Tipps).
- Gold: 181 → 182 richtig, 0 schlechter. Alle Phase-3-Kennzahlen gleich (falsche konkrete Behauptungen 37 → 37).
- Kontrolle: 74 → 74 richtig, 0 besser, 0 schlechter.
- Geänderte Erklärungen: 11 (Gold) + 4 (Kontrolle), alle von Hand geprüft:
  - Klar richtig und gut: #1078 (a5 gibt Sb5 einen Vorposten), #1088 (exd4 isolierter d-Bauer, Td1/Se2 greifen an), #9 (Sf6+ Vorposten nach Lxe5 dxe5), #163 (isolierter Doppelbauer h), #84 (c5 gibt das Zentrum auf, e5–e4), #167 (offene e-Linie mit Te8+ bei König in der Mitte), #200 (Le5-Vorposten nach Lxe4 dxe4).
  - Richtig, aber eher Nebenschauplatz: #15, #129, #109 (offene Linie stimmt, ist aber wohl nicht der Hauptgrund); #109 ist zusätzlich als „Unsicher“ markiert.
  - Prüfer erwartet Material (#93, #132, #200, #1010, #1047): Dort war die App schon vorher falsch (anderer Stellungsbefund); jetzt steht wenigstens ein belegter Befund da.
- `gold-phaseH.json`, `kontrolle-phaseH.json`: neuer Vergleichsstand.

## Grenzen
- Gold- und Kontrollsatz kennen nur „Stellung“ als Kategorie, nicht welches strategische Merkmal. Ob das Merkmal der *Hauptgrund* ist, ist nur von Hand prüfbar.
- Treffer sind selten (15 von 350 Fehlern), weil die Beleg-Regel streng ist. Raum außerhalb des Zentrums und Figurenkoordination (z. B. unverbundene Türme) sind bewusst noch nicht drin, weil sich dafür kein sauberer Beleg aus der Variante ergab.
- Schwächenprofil/Lernkonto zählen die neuen Befunde noch nicht (nächster Schritt H2).

## Fortsetzung (13.12.): H9 Strategie im Schwächenprofil und Lernkonto
- Neues Thema `strat` „Dauerhafte Schwächen zugelassen“ (weakness.THEMES). Ein Fehler bekommt es, wenn die Hauptursache seiner Erklärung ein belegter Strategie-Befund ist (`weakness.withStrat`, aufgerufen in `backend.themesOf`). Nicht gespeichert: Die Zuordnung folgt den Erklärungen, die bei jeder neuen EXPLAIN_VERSION im Hintergrund neu berechnet werden.
- Damit zählt es überall, wo Themen zählen: Schwächenprofil (mit Aufschlüsselung „Welche: Isolierter Bauer 2-mal, …“), Lernkonto (Tipp „Welche Schwächen: …“), Elo-Ziel-Vergleich mit Gegnern, „Dazu üben“ (Aufgaben aus diesen Fehlern), Startseite „Heute“.
- Lektionen „Schwache Felder besetzen“ (Übung: strat) und „Türme auf offene Linien“ sind dem Thema zugeordnet.
- Tests: `tests/strategie-unit.mjs` 52 (11 neu), `tests/strategie-browser.mjs` (Profil, Lernkonto, Detail, Üben, PC und Handy). Gold und Kontrolle unverändert (0 besser, 0 schlechter gegen Phase B5).

## Geprüft und nicht eingebaut (Beleg-Regel)
- Lange Diagonale abgegeben (gegnerischer Läufer auf a1–h8/h1–a8 frei bis zur Königsumgebung, kein eigener Läufer dieser Farbe): 1 Treffer in Gold + Kontrolle, und der war falsch (#1080, eigentlich Materialverlust). Nicht eingebaut.
- Raum abgegeben (gegnerische Bauern greifen mind. 4 Felder mehr in der eigenen Hälfte an, 2 Bauern weit vorne): 0 Treffer. Nicht eingebaut.
- Koordination und Pläne über mehrere Züge: keine Regel gefunden, die sich am Ende beider Engine-Varianten sauber belegen lässt. Bleibt offen.

## Fortsetzung (13.12.): H10 Koordination und mehrzügige Pläne
Geprüft an allen 1.352 Fehlern (Klasse „Fehler“) aus Gold, Kontrolle und 365 echten Partien; davon 231 ruhig mit gleichem Material am Ende beider Varianten (nur dort greift die Beleg-Regel).
- **Verdopplung zugelassen** (neuer Befund, Bereich Linie): Am Ende der Widerlegung stehen zwei gegnerische Schwerfiguren (mind. ein Turm) hintereinander auf einer Linie ohne eigene Bauern des Gegners, nichts dazwischen, und vorn steht ein eigener Stein als Ziel. Sonst dieselbe Beleg-Regel wie alle Phase-H-Befunde. 7 Kandidaten in der Suche, 2 werden Hauptursache (die übrigen haben einen wichtigeren Befund): #149 (e3, De7/Te8 gegen e3) und eine echte Partie (exd4, Dd2/Td1 gegen d4). Beide von Hand geprüft, Aussage stimmt.
- **Plan der besten Variante** (kein eigener Befund, ergänzt „Besser war …“ bei Stellungsbefunden): Die beste Variante führt eine eigene Figur in mind. zwei ruhigen Zügen auf ein starkes Feld (2. Reihe des Gegners, Vorposten, offene Linie), das vorher nicht stark war und das die Widerlegung nicht erreicht. Nicht, wenn der Partiezug sofort getauscht wird oder die Figur auf ihr Ausgangsfeld zurückkehrt. 9 Kandidaten, davon 3 gut (Sf6–d7–c5, Td1–g1–g2, Tg8–b8–b2), die Gegenproben (Turmtausch ins Bauernendspiel, Läufer kehrt zurück) sind jetzt ausgeschlossen. In der App sichtbar: 1 Fall (Tg8–b8–b2), weil der Plan nur bei Stellungsbefunden angehängt wird.
- Gold 0 besser / 0 schlechter, Kontrolle 0 / 0 (gegen Phase B5b). EXPLAIN_VERSION 13. Tests: `strategie-unit.mjs` 63 (11 neu), `strategie-browser.mjs` prüft die Anzeige in der Partieanalyse.
- **Grenzen:** Sehr selten (3 sichtbare Fälle in 1.352 Fehlern). Allgemeine „Figurenkoordination“ (z. B. unverbundene Türme, Figuren decken sich nicht) und längere Pläne über mehr als 12 Halbzüge bleiben offen: Dafür gibt es weiterhin keinen sauberen Beleg aus den Engine-Varianten.

## Abschluss (13.12.): Was geprüft und bewusst nicht eingebaut ist
Mit `node tests/werkzeuge/h-kandidaten.mjs [import_analysis*.json]` an denselben 1.352 Fehlern (231 ruhig mit gleichem Material) geprüft, gleiche Beleg-Regel:

| Kandidat | Treffer | Urteil |
|---|---|---|
| Unverbundene Türme (Figurenkoordination) | 0 | nicht belegbar |
| Hängende Bauern (c/d oder d/e ohne Nachbarn, vom Gegner angegriffen) | 0 | nicht belegbar |
| Schwaches Feld ohne Figur (Loch auf 3./4. Reihe, Gegner kann es besetzen) | 6 | 2–3 plausibel (z. B. c4 → Loch d4), 3 fragwürdig oder eigentlich Material (#164). Zu unsicher, nicht eingebaut |
| Lange Diagonale, Raum allgemein (vorher geprüft) | 1 / 0 | nicht belegbar |
| Pläne über mehr als 12 Halbzüge | – | Grenze der Methode: Die Engine-Varianten der App sind höchstens ~20 Halbzüge lang, darüber gibt es keinen Beleg |

**Phase H ist damit abgeschlossen.** Eingebaut ist alles, was sich an echten Partien belegen ließ (H1–H10). Die Punkte oben bleiben offen, weil sie in den Varianten nicht nachweisbar sind. Neu prüfen lohnt sich erst, wenn deutlich mehr Partien ausgewertet sind (Knopf „Mehr Partien analysieren“).
