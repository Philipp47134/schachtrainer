# Bewertungsleitfaden für Zug-Erklärungen (Phase J, 14.12.2026)

Gilt für die Handbewertung der Prüfsätze A (`pruefung-100.json`), B (`pruefung-100b.json`) und C (`pruefung-100c.json`).
Frage: **Versteht jemand mit ~800 Elo, der nicht weiß, warum sein Zug schlecht war, es nach dem Text?**
Bewertet wird der ganze Text (Hauptsatz, „Außerdem“, Widerlegung, „Besser war“), mit Stockfish-Gegenprobe.

## Stufen

**R – richtig, hohes Niveau.** Alle drei Punkte erfüllt:
1. Der Text nennt den **echten Hauptgrund** zuerst (so, wie ein Trainer ihn nennen würde, der die Engine-Varianten kennt).
2. Er ist **konkret**: Figur, Feld und Mechanismus (z. B. „Ke5 greift Springer d6 und Läufer f5 zugleich an“), nicht nur das Ergebnis.
3. Nichts im Text ist **falsch** (keine falschen Felder/Steine, keine erfundene Ursache, keine Behauptung, die die Variante nicht belegt).
Ein Unsicher-Satz ist erlaubt, wenn der Hauptgrund trotzdem klar ist. Kleine Längen sind erlaubt.

**T – teilweise.** Der Kern stimmt, aber: Mechanismus fehlt (nur „du verlierst den Springer“), der Hauptgrund steht nur im Nebensatz,
ein Detail ist falsch (Feld, Stein), oder der Text ist so verworren, dass man den Grund nur mit Mühe findet.

**F – falsch oder irreführend.** Die Hauptursache stimmt nicht, ein zentraler Satz ist sachlich falsch,
oder der Text erfindet einen Grund für einen Zug, der kein echter Fehler war.

**G – Floskel.** Der Text passt zu fast jeder Stellung („Gegner wird aktiv“, „Entwicklung vernachlässigt“, „Zentrum“, Rückfalltext)
und erklärt diese Stellung nicht.

## Sonderfälle
- **Kein echter Fehler** (z. B. +5,2 → +4,9, Stellung bleibt klar gewonnen): R nur, wenn der Text das ehrlich sagt („kein schwerer Fehler …“).
- **Stellungsfehler ohne Materialverlust:** R, wenn der Text belegt sagt, was konkret passiert (z. B. „Tg3 greift mit Tempo die Dame an“, „Lxc4 holt den Bauern zurück, nach h3 fällt d4“). Allgemeines ohne Bezug = G.
- **„Besser war“ allein reicht nicht:** Der Text muss auch sagen, warum dein Zug schlecht ist oder was dir entgeht.
- **Ehrliches „nicht sicher“:** Wenn der Text ehrlich sagt, dass der Grund tiefer liegt, und den konkreten Unterschied der Varianten nennt, ist das höchstens T.

## Regeln für die Messung
- Satz A darf zum Verbessern gelesen werden. **Satz B und C werden nur gemessen**, nie zum Optimieren gelesen.
- Satz C wird erst in der Abschlussmessung (J9) gelesen und bewertet.
- Je Schritt wird die Bewertung im Feld `stufen` mit dem Schritt-Namen gespeichert (`node tests/pruefung-100.mjs [--b|--c]`).
