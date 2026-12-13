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
