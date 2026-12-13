# Schachtrainer (Web-App)

Läuft komplett im Browser (Handy, PC, Laptop): Partien von chess.com laden (dazu PGN einfügen oder Lichess-Partien auf Knopfdruck holen, Export als PGN), mit Stockfish analysieren,
Schwächen, Taktiken, Trainer-Bot, Üben mit Wiederholung, Konvertieren. Installierbar als App (PWA).

Abgleich zwischen Geräten über Supabase. URL und Schlüssel werden in der App unter
Einstellungen eingetragen und nur im Browser gespeichert. Die Tabelle legt `supabase-setup.sql` an.

Engine: Stockfish 19 lite (stockfish.js, GPLv3, siehe lib/stockfish-LICENSE.txt). Figuren: Lichess-Sätze.
Eröffnungsnamen und Buchzüge: Lichess „chess-openings“ (CC0, siehe lib/eroeffnungen-LICENSE.txt).
