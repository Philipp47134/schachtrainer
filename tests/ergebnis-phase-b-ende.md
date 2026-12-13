# Phase B abgeschlossen: B6, B7, B8 (13.12.2026)

## B6: Begründung für gute Züge (`js/gut.js`)
Für **!!**, **!** und (bei eigenen Zügen) den **besten Zug** steht in der Partieanalyse jetzt eine Begründung, wenn sie belegt ist:
- **Motiv** des Zugs (gleiche Erkennung wie bei Fehlern): gewinnt Material, Gabel, Fesselung, Spieß, Abzug, Matt, rettet eine Figur …
  Beim besten Zug ohne ! nur konkrete Motive, sonst kein Text.
- **Vergleich mit der zweitbesten Möglichkeit** (MultiPV 2 der Analyse), wenn der Abstand mindestens 1 Bauer ist:
  „Der einzige gute Zug: Er hält die Bewertung bei −0,1, die zweitbeste Möglichkeit hätte nur −3,4 gebracht (aus Sicht von Weiß).“
- **Opfer (!!)**: welcher Stein geschlagen werden kann, ob der Gegner in der Variante annimmt, und die Bilanz:
  Material kommt zurück / Matt / Material bleibt weg und die Engine sieht trotzdem Ausgleich (mit Variante).
  Ältere Analysen, in denen ein Königszug als !! steht, bekommen keinen Opfer-Text (is_sac schließt den König aus).
- Geprüft an 8.582 guten Zügen aus 365 echten Partien (import_analysis*.json): Text bei 4.195 von 8.389 besten Zügen,
  allen 154 !, 25 von 39 !!; 17 ms je Zug. Stichproben von Hand gelesen.
- Texte werden nicht abgeglichen (kompakt.js: `good` wie `text`/`tip` neu berechnet).

## B8: Textgedächtnis und persönlicher Hinweis
- `tipFor(tag, ctx, key, mem)`: Je Partie merkt sich die App, welche Formulierung eines Lerntipps schon benutzt wurde.
  Derselbe Fehlertyp bekommt erst eine andere Formulierung, bevor sich eine wiederholt. Ohne Gedächtnis wie bisher.
- Unter dem Lerntipp: „Das passiert dir öfter: „Taktik des Gegners übersehen“ steht 4-mal in deinen 8 analysierten Partien.“
  (ab 3 eigenen Fehlern, Fehler/Patzer/verpasst, gezählt über alle analysierten Partien).

## B7: an echten Partien bestätigt
Alle 5.406 Fehler der 365 Partien ohne Nachanalyse: Ablenkung zugelassen 5, Ablenkung übersehen 1, Patt zugelassen 6
(1 als Hauptursache), Dauerschach 11, Überlastung 14. Vier Ablenkungs-Texte gelesen, Mechanismus stimmt
(z. B. „Lf2+ lenkt den König auf e1 ab: Nach Kxf2 deckt er die Dame auf d1 nicht mehr“).
Dabei gefunden und behoben: „lenkt **der** König ab“ → „lenkt **den** König ab“.

## Messung
Gold 185 → 185, Kontrolle 80 → 80, 0 besser, 0 schlechter (B6/B8 ändern keine Ursachen). EXPLAIN_VERSION 12.
Tests: `node tests/gut-unit.mjs` (14), `node tests/gute-zuege-browser.mjs [--shots Ordner]` (Handy + PC), alle übrigen Unit-Tests grün.
