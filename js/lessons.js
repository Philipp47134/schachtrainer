// Lektionen: kurze Erklärung, dann Übungen auf dem Brett. Alles lokal geschrieben, Stellungen mit Stockfish geprüft.
// Schritt: fen (sonst weiter ab der Stellung davor), ask = Aufgabe, ok = richtige Züge (UCI),
// also = auch gute Züge {uci: Text}, bad = typische Fehler {uci: Text}, hint = Tipp, reply = Antwort des Gegners, good = Lob.
// weak = Schwächenthemen aus dem Profil, zu denen die Lektion passt ("collapse" = verspielte Gewinne, regeln.collapseGap); practice = Übungsmodus danach (Thema oder "conv").
export const CATS = [
  ["open", "Eröffnungen"], ["mid", "Mittelspiel"], ["end", "Endspiele"], ["plan", "Strategie"], ["tac", "Taktik"],
];

export const LESSONS = [
  // ---------- Eröffnungen ----------
  {
    id: "o-develop", cat: "open", title: "Entwickeln und rochieren", weak: ["opening"], practice: "opening",
    text: "In der Eröffnung zählt Tempo. Bring Springer und Läufer zuerst ins Spiel, besetze das Zentrum und rochiere früh. Randbauern ziehen oder dieselbe Figur zweimal ziehen kostet Zeit, die dem Gegner zugutekommt.",
    steps: [
      {
        fen: "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3",
        ask: "Weiß am Zug. Mach einen guten Entwicklungszug.",
        ok: ["f1b5", "f1c4", "b1c3", "d2d4"],
        bad: { a2a3: "Ein Randbauer entwickelt nichts. Nimm lieber eine Leichtfigur.", h2h3: "Ein Randbauer entwickelt nichts. Nimm lieber eine Leichtfigur.", d1e2: "Die Dame blockiert so deinen Läufer f1. Erst Leichtfiguren entwickeln.", f3g5: "Derselbe Springer ein zweites Mal, und er greift allein nichts Echtes an. Bring eine neue Figur ins Spiel." },
        hint: "Welche Figuren stehen noch auf der Grundreihe? Läufer f1 und Springer b1 warten auf ihren Einsatz.",
        good: "Genau. Neue Figur im Spiel, Kontrolle über das Zentrum.",
      },
      {
        fen: "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 1 5",
        ask: "Springer und Läufer am Königsflügel sind draußen. Was jetzt?",
        ok: ["e1g1"],
        also: { c2c3: "Gut, c3 bereitet d4 vor. Denk danach aber bald an die Rochade.", b1c3: "Gut entwickelt. Als Nächstes sollte die Rochade folgen.", b1d2: "Spielbar. Als Nächstes sollte die Rochade folgen." },
        bad: { c1g5: "Spielbar, aber hier geht es um den König. Er steht noch in der Mitte." },
        hint: "Dein König steht noch auf e1. Zwischen ihm und dem Turm ist der Weg frei.",
        good: "Richtig, rochieren! Der König ist in Sicherheit und der Turm kommt ins Spiel.",
      },
    ],
  },
  {
    id: "o-queen", cat: "open", title: "Frühe Damenangriffe abwehren", weak: ["opening", "threat"], practice: "threat",
    text: "Holt der Gegner die Dame früh heraus, zielt sie meist mit dem Läufer c4 auf f7. Erst die Drohung decken, dann mit Tempo entwickeln: jede Figur, die gleichzeitig die Dame angreift, gewinnt Zeit.",
    steps: [
      {
        fen: "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3",
        ask: "Du bist Schwarz. Weiß droht etwas Gefährliches. Verhindere es.",
        ok: ["g7g6", "d8e7"],
        also: { d8f6: "Deckt f7. Die Dame steht auf f6 aber dem Springer g8 im Weg." },
        bad: { g8f6: "Nach Dxf7 ist das Matt. Erst f7 decken!", d7d6: "Nach Dxf7 ist das Matt. Erst f7 decken!", f8c5: "Nach Dxf7 ist das Matt. Erst f7 decken!", a7a6: "Nach Dxf7 ist das Matt. Erst f7 decken!" },
        hint: "Dame h5 und Läufer c4 zielen beide auf f7. Nur der König deckt es.",
        reply: "h5f3", good: "Gut gedeckt. Die Dame greift f7 jetzt von f3 aus wieder an.",
      },
      {
        fen: "r1bqkbnr/pppp1p1p/2n3p1/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR b KQkq - 1 4",
        ask: "Die Dame zielt von f3 wieder auf f7. Deck f7 und entwickle dabei eine Figur.",
        ok: ["g8f6"],
        also: { d8e7: "Deckt, entwickelt aber keine Leichtfigur. Sf6 macht beides." , d8f6: "Deckt, entwickelt aber keine Leichtfigur. Sf6 macht beides." },
        hint: "Welcher Springer kann ein Feld vor f7 besetzen und die Dame aussperren?",
        good: "Perfekt. Sf6 sperrt die Dame aus und entwickelt. Die frühe Dame hat Weiß nichts gebracht.",
      },
    ],
  },

  {
    id: "o-fried", cat: "open", title: "Angriffe auf f7 abwehren", weak: ["opening", "fork"], practice: "opening",
    text: "f7 (bei Weiß f2) ist am Anfang nur vom König gedeckt. Springer g5 und Läufer c4 zielen oft gemeinsam darauf. Antworte mit einem Gegenschlag im Zentrum und bring den angegriffenen Springer mit Tempo in Sicherheit, statt passiv zu warten.",
    steps: [
      {
        fen: "r1bqkb1r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R b KQkq - 5 4",
        ask: "Du bist Schwarz. Weiß droht Sxf7 mit Gabel gegen Dame und Turm. Was tust du?",
        ok: ["d7d5"],
        bad: { d7d6: "Nach Sxf7 gabelt der Springer Dame und Turm h8.", h7h6: "Zu langsam: Sxf7 gabelt Dame und Turm.", d8e7: "Deckt f7, aber nach Lxf7+ Kd8 steht dein König schlecht.", f6e4: "Nach Lxf7+ Ke7 hängt dein König in der Mitte." },
        hint: "Sperr die Diagonale des Läufers c4, und zwar mit einem Bauern, der zugleich das Zentrum öffnet.",
        reply: "e4d5", good: "Richtig, d5 schneidet den Läufer ab. Weiß schlägt auf d5.",
      },
      {
        ask: "Weiß hat exd5 gespielt. Der Springer f6 darf jetzt NICHT zurückschlagen. Was ist besser?",
        ok: ["c6a5"],
        bad: { f6d5: "Riskant: Nach Sxf7! Kxf7 Df3+ muss dein König in die Mitte und Weiß greift an. Sa5 ist sicherer und besser." },
        hint: "Greif den Läufer c4 an, der f7 ins Visier nimmt.",
        good: "Genau. Sa5 jagt den gefährlichen Läufer, du bekommst den Bauern später oft zurück und hast Tempo.",
      },
    ],
  },
  {
    id: "o-legal", cat: "open", title: "Die Fesselung ist nicht immer echt", weak: ["opening", "mypin", "mymate"], practice: "opening",
    text: "Ein Springer, der vor der Dame steht, ist nur relativ gefesselt: Er darf ziehen, wenn dafür etwas Größeres herausspringt. Hier gewinnt Weiß, weil Schwarz die Dame nimmt und dabei die Entwicklung vergisst.",
    steps: [
      {
        fen: "rn1qkbnr/ppp2p1p/3p2p1/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5",
        ask: "Der Läufer g4 fesselt deinen Springer f3. Trotzdem gibt es einen starken Springerzug.",
        ok: ["f3e5"],
        hint: "Wenn Schwarz die Dame nimmt: Welche Schachs hast du dann gegen f7?",
        good: "Stark! Der Springer schlägt e5. Nimmt Schwarz jetzt die Dame, folgt Matt.",
      },
      {
        fen: "rn1qkbnr/ppp2p1p/3p2p1/4N3/2B1P3/2N5/PPPP1PPP/R1BbK2R w KQkq - 0 6",
        ask: "Schwarz hat gierig deine Dame genommen (Lxd1). Setz matt, ein Schach nach dem anderen.",
        ok: ["c4f7"],
        hint: "Beginne mit dem Läufer auf f7.",
        reply: "e8e7", good: "Lxf7+, der König muss nach e7.",
      },
      {
        ask: "Jetzt der letzte Zug.",
        ok: ["c3d5"],
        hint: "Der zweite Springer kann d5 besetzen.",
        good: "Matt! Drei Leichtfiguren gegen den König sind mehr wert als die Dame. Das ist das Seekadettenmatt.",
      },
    ],
  },
  {
    id: "o-tempo", cat: "open", title: "Mit Tempo entwickeln", weak: ["opening"], practice: "opening",
    text: "Steht die gegnerische Dame früh in der Mitte, entwickle deine Figuren so, dass sie die Dame angreifen. Jeder Angriff zwingt sie zu einem weiteren Zug, und du gewinnst Zeit. Umgekehrt: Steht deine Dame vorne, bring sie auf ein sicheres Feld.",
    steps: [
      {
        fen: "rnb1kbnr/ppp1pppp/8/3q4/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3",
        ask: "Die schwarze Dame steht auf d5. Entwickle eine Figur mit Tempo.",
        ok: ["b1c3"],
        also: { g1f3: "Gute Entwicklung. Sc3 hätte dazu noch die Dame angegriffen.", d2d4: "Gut fürs Zentrum. Sc3 hätte die Dame mit Tempo angegriffen." },
        hint: "Welche Leichtfigur greift d5 an?",
        good: "Genau. Sc3 entwickelt und greift die Dame an. Sie muss schon wieder ziehen.",
      },
      {
        fen: "rnb1kbnr/ppp1pppp/8/3q4/8/2N5/PPPP1PPP/R1BQKBNR b KQkq - 1 3",
        ask: "Jetzt bist du Schwarz. Wohin mit der Dame?",
        ok: ["d5a5", "d5d6", "d5d8"],
        also: { d5e5: "Spielbar. Nach Le2 und Sf3 muss die Dame aber bald wieder ziehen.", d5d4: "Spielbar, aber im Zentrum wird die Dame bald wieder angegriffen (Sf3 oder Sb5)." },
        bad: { d5e4: "Nach Sxe4 ist die Dame weg: Der Springer c3 deckt e4.", d5c6: "Nach Lb5 ist die Dame an den König gefesselt und geht verloren.", d5c4: "Nach Lxc4 ist die Dame weg." },
        hint: "Such ein Feld, auf dem keine weiße Figur die Dame gleich wieder angreift.",
        good: "Gut. Die Dame steht sicher und kann nicht mehr mit Tempo gejagt werden.",
      },
    ],
  },

  // ---------- Mittelspiel ----------
  {
    id: "m-threat", cat: "mid", title: "Erst die Drohung, dann dein Plan", weak: ["threat", "hang", "king"], practice: "threat",
    text: "Nach jedem Zug des Gegners fragst du zuerst: Was will er jetzt schlagen oder matt setzen? Erst wenn die Drohung gelöst ist, kommt dein eigener Plan.",
    steps: [
      {
        fen: "r1bqk2r/pppp1pp1/2n2n1p/2b1p1B1/2B1P3/2NP4/PPP2PPP/R2QK1NR w KQkq - 0 6",
        ask: "Schwarz hat gerade h6 gespielt. Was ist die Drohung? Reagiere darauf.",
        ok: ["g5h4", "g5e3", "g5f6", "g5d2", "g5c1"],
        hint: "Der Bauer h6 greift deinen Läufer g5 an.",
        good: "Richtig, der Läufer war angegriffen. Ein Zug zurück oder ein Tausch auf f6 löst das.",
      },
      {
        fen: "r1b2rk1/ppp2ppp/2nb4/8/3P3q/2PB4/PP3PPP/RNBQ1RK1 w - - 0 1",
        ask: "Schwarz droht Matt in einem Zug. Wehre es ab.",
        ok: ["g2g3", "f2f4"],
        also: { h2h3: "Hält vorerst, aber nach Lxh3 wird es gefährlich. g3 greift die Dame mit Tempo an." },
        bad: { c1f4: "Nach Dxf4 hast du einen Läufer weniger." },
        hint: "Dame h4 und Läufer d6 zielen beide auf h2. Wer deckt h2?",
        good: "Sehr gut. Das Matt auf h2 ist weg.",
      },
    ],
  },
  {
    id: "m-free", cat: "mid", title: "Freie Figuren sehen", weak: ["free", "hang"], practice: "free",
    text: "Viele Partien unter 1200 werden durch ungedeckte Figuren entschieden. Frag nach jedem Gegnerzug: Steht jetzt etwas ungedeckt, das ich schlagen kann? Zähle Angreifer und Verteidiger.",
    steps: [
      {
        fen: "rnbqkb1r/pppp1ppp/8/4n3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 4",
        ask: "Schwarz hat gerade einen Fehler gemacht. Nutze ihn.",
        ok: ["f3e5"],
        hint: "Welche schwarze Figur wird von keiner anderen gedeckt?",
        good: "Genau. Der Springer e5 war ungedeckt. Eine ganze Figur mehr.",
      },
      {
        fen: "r1b1kbnr/pppp1ppp/2n5/qB2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 0 1",
        ask: "Du bist Schwarz. Weiß hat gerade Lb5 gespielt. Was steht ungedeckt?",
        ok: ["a5b5"],
        bad: { g8f6: "Entwickelt zwar, aber du lässt eine ganze Figur liegen.", a7a6: "Greift den Läufer an, aber du kannst ihn sofort schlagen." },
        hint: "Wer deckt den Läufer b5? Und wer greift ihn an?",
        good: "Genau. Der Läufer war von deiner Dame angegriffen und von nichts gedeckt.",
      },
    ],
  },

  {
    id: "m-diag", cat: "mid", title: "Die lange Diagonale", weak: ["diag", "king"], practice: "diag",
    text: "Dame und Läufer auf derselben Diagonale sind eine Batterie. Zielt sie auf das Feld vor dem König (g7 oder g2), droht oft sofort Matt. Fahr bei jedem Zug die Diagonalen von Dame und Läufern bis zum Brettrand ab, die eigenen und die des Gegners.",
    steps: [
      {
        fen: "r4rk1/5p1p/6p1/8/8/2Q5/1B3PPP/6K1 w - - 0 1",
        ask: "Matt in einem Zug.",
        ok: ["c3g7", "c3h8"],
        hint: "Dame c3 und Läufer b2 stehen auf derselben Diagonale bis h8.",
        good: "Matt! Der Läufer b2 deckt die Dame, der König kann sie nicht schlagen.",
      },
      {
        fen: "6k1/1b3pp1/2q4p/8/8/Q5P1/5P1P/4R1K1 w - - 0 1",
        ask: "Jetzt hat Schwarz die Batterie. Was droht, und wie hältst du?",
        ok: ["g1f1", "f2f3"],
        bad: { e1e4: "Nach Dxe4 droht wieder Dh1 oder Dg2 matt, und du hast einen Turm weniger.", a3a8: "Schach, aber nach Lxa8 hast du die Dame verloren.", e1e8: "Nach Dxe8 hast du einen Turm weniger." },
        hint: "Dc6 und Lb7 zielen auf g2 und h1. Entweder den König zur Seite oder die Diagonale mit einem Bauern sperren.",
        good: "Richtig. Das Matt auf der langen Diagonale ist verhindert.",
      },
    ],
  },
  {
    id: "m-recap", cat: "mid", title: "Vor dem Zurückschlagen: erst Schachs prüfen", weak: ["recap", "mymate"], practice: "recap",
    text: "Schlägt der Gegner eine Figur, will man sofort zurückschlagen. Prüf vorher zehn Sekunden lang, ob es etwas Stärkeres gibt: ein Schach, ein Matt oder einen Angriff auf die Dame. Die geschlagene Figur läuft meistens nicht weg.",
    steps: [
      {
        fen: "5rk1/pp3ppp/8/7Q/8/3B1b2/PP3PPP/6K1 w - - 0 1",
        ask: "Schwarz hat gerade deinen Springer auf f3 geschlagen. Zurückschlagen? Oder gibt es mehr?",
        ok: ["h5h7"],
        bad: { g2f3: "Holt die Figur zurück, aber Dxh7 war Matt.", h5f3: "Holt die Figur zurück, aber Dxh7 war Matt." },
        hint: "Dame h5 und Läufer d3 zielen beide auf h7.",
        good: "Matt! Erst schauen, dann zurückschlagen.",
      },
      {
        fen: "r5k1/5ppp/8/q7/8/5b2/PP2QPPP/4R1K1 w - - 0 1",
        ask: "Wieder hat Schwarz auf f3 geschlagen, und jetzt greift der Läufer sogar deine Dame an. Was ist am stärksten?",
        ok: ["e2e8"],
        bad: { g2f3: "Gewinnt die Figur zurück. Aber De8+ setzt in zwei Zügen matt." },
        hint: "Die schwarze Grundreihe ist nur vom Turm a8 gedeckt. Gib Schach auf e8.",
        reply: "a8e8", good: "De8+! Schwarz muss mit dem Turm schlagen.",
      },
      {
        ask: "Und jetzt?",
        ok: ["e1e8"],
        hint: "Der Turm e1 steht hinter der Dame auf derselben Linie.",
        good: "Grundreihenmatt! Das Damenopfer war das Zwischenschach vor dem Zurückschlagen.",
      },
    ],
  },
  {
    id: "m-count", cat: "mid", title: "Erst zählen, dann schlagen", weak: ["hang", "free"], practice: "hang",
    text: "Sieht ein Bauer oder eine Figur ungedeckt aus, zähl Angreifer und Verteidiger und schau auch nach Fesselungen, die nur scheinbar halten. Diese Falle (die Elefantenfalle) kostet viele Spieler eine Figur.",
    steps: [
      {
        fen: "r1bqkb1r/pppn1ppp/5n2/3p2B1/3P4/2N5/PP2PPPP/R2QKBNR w KQkq - 0 6",
        ask: "Der Bauer d5 scheint gefesselt zu verteidigen: Sf6 kann wegen Lg5 nicht schlagen? Spiel einen guten Zug.",
        ok: ["e2e3", "g1f3", "d1c2"],
        also: { a2a3: "Spielbar.", a1c1: "Spielbar.", g5h4: "Spielbar." },
        bad: { c3d5: "Falle! Sxd5 Lxd8 Lb4+ Dd2 Lxd2+ Kxd2 Kxd8 und Schwarz hat eine Figur mehr." },
        hint: "Der Springer f6 ist nicht wirklich gefesselt. Schwarz opfert die Dame und bekommt mehr zurück.",
        good: "Gut. Ruhige Entwicklung, keine Falle.",
      },
      {
        fen: "r1bqkb1r/pppn1ppp/5n2/3N2B1/3P4/8/PP2PPPP/R2QKBNR b KQkq - 0 6",
        ask: "Jetzt bist du Schwarz: Weiß hat gierig Sxd5 gespielt. Lass die Falle zuschnappen.",
        ok: ["f6d5"],
        hint: "Schlag zurück, auch wenn deine Dame dann hängt.",
        reply: "g5d8", good: "Richtig. Weiß nimmt die Dame.",
      },
      {
        ask: "Deine Dame ist weg. Wie holst du dir mehr zurück?",
        ok: ["f8b4"],
        hint: "Ein Schach mit dem Läufer zwingt Weiß, die Dame zu opfern.",
        good: "Lb4+! Nach Dd2 Lxd2+ Kxd2 Kxd8 hast du eine Figur mehr. Erst zählen, dann schlagen!",
      },
    ],
  },

  // ---------- Endspiele ----------
  {
    id: "e-mate", cat: "end", title: "Dame und König: Matt statt Patt", weak: ["endgame"], practice: "endgame",
    text: "Mit Dame und König gegen den König drängst du den König an den Rand und setzt dann matt. Die größte Gefahr ist das Patt: Hat der Gegner keinen legalen Zug und steht nicht im Schach, ist es Remis.",
    steps: [
      {
        fen: "k7/8/2K5/8/8/8/8/1Q6 w - - 0 1",
        ask: "Setz matt in einem Zug. Aber Achtung vor dem Patt!",
        ok: ["b1b7"],
        bad: { b1b6: "Patt! Der König hat kein Feld mehr, steht aber nicht im Schach. Das ist Remis." },
        hint: "Die Dame darf neben den König, wenn dein König sie deckt.",
        good: "Matt! Dein König deckt die Dame auf b7.",
      },
      {
        fen: "6k1/8/7K/8/8/8/8/Q7 w - - 0 1",
        ask: "Noch einmal: Matt in einem Zug.",
        ok: ["a1g7"],
        bad: { a1a8: "Schach, aber der König geht nach f7.", a1g1: "Schach, aber der König geht nach f7 oder f8.", a1a7: "Kein Schach. Der König läuft nach f8." },
        hint: "Die Dame darf direkt neben den König, wenn dein König sie deckt.",
        good: "Matt! Die Dame steht direkt vor dem König und dein König deckt sie.",
      },
    ],
  },
  {
    id: "e-opposition", cat: "end", title: "Opposition im Bauernendspiel", weak: ["endgame"], practice: "endgame",
    text: "Bei König und Bauer gegen König gewinnt meist, wer die Opposition hat: Die Könige stehen sich mit einem Feld Abstand gegenüber, und der Gegner muss ziehen. Dann muss sein König zur Seite und deiner kommt vor.",
    steps: [
      {
        fen: "8/4k3/8/3K4/4P3/8/8/8 w - - 0 1",
        ask: "Gewinne die Partie: Nimm die Opposition.",
        ok: ["d5e5"],
        bad: { e4e5: "Nach Kd7 hält Schwarz die Opposition vor dem Bauern. Das ist Remis.", d5d4: "Der König geht zurück. Schwarz kommt näher und hält Remis.", d5c5: "Schwarz geht nach e6 und blockiert. Das ist Remis.", d5c4: "Der König geht zurück. Schwarz kommt näher und hält Remis." },
        hint: "Stell deinen König genau vor den schwarzen König, mit einem Feld dazwischen.",
        reply: "e7f7", good: "Opposition! Schwarz musste ausweichen.",
      },
      {
        ask: "Schwarz ist zur Seite gegangen. Geh mit dem König vor.",
        ok: ["e5d6"],
        also: { e5d5: "Gewinnt auch, Kd6 ist aber direkter.", e5f5: "Gewinnt auch, Kd6 ist aber direkter." },
        hint: "Dein König soll vor dem Bauern laufen und ihm die Felder freimachen.",
        good: "Genau. Der König läuft vor, der Bauer folgt. So wird er sicher zur Dame.",
      },
    ],
  },
  {
    id: "e-square", cat: "end", title: "Die Quadratregel", weak: ["endgame", "collapse"], practice: "conv",
    text: "Kann der König einen Freibauern noch einholen? Zieh im Kopf ein Quadrat vom Bauern bis zur Umwandlungsreihe. Steht der gegnerische König außerhalb (und du bist am Zug), läuft der Bauer durch.",
    steps: [
      {
        fen: "8/5k2/8/1P6/8/8/5K2/8 w - - 0 1",
        ask: "Weiß am Zug. Gewinne mit dem Freibauern.",
        ok: ["b5b6"],
        bad: { f2e3: "Jetzt kommt Ke7 ins Quadrat und holt den Bauern ein.", f2f3: "Jetzt kommt Ke7 ins Quadrat und holt den Bauern ein.", f2e2: "Jetzt kommt Ke7 ins Quadrat und holt den Bauern ein." },
        hint: "Das Quadrat des Bauern geht von b5 bis e8. Steht der schwarze König schon darin?",
        reply: "f7e7", good: "Richtig. Der König ist außerhalb des Quadrats und kommt zu spät.",
      },
      {
        ask: "Weiter mit dem Bauern.",
        ok: ["b6b7"],
        hint: "Der Bauer läuft einfach weiter.",
        reply: "e7d7", good: "Noch ein Zug.",
      },
      {
        ask: "Wandle um.",
        ok: ["b7b8q"],
        hint: "Der Bauer erreicht die letzte Reihe. Nimm eine Dame.",
        good: "Dame! Schwarz kam einen Zug zu spät.",
      },
    ],
  },

  {
    id: "e-break", cat: "end", title: "Der Bauerndurchbruch", weak: ["endgame"], practice: "endgame",
    text: "Drei Bauern gegen drei auf benachbarten Linien: Ist der gegnerische König weit weg, kann man mit Opfern einen Bauern durchbringen. Der mittlere Bauer geht zuerst.",
    steps: [
      {
        fen: "6k1/ppp5/8/PPP5/8/8/8/6K1 w - - 0 1",
        ask: "Der schwarze König ist zu weit weg. Erzwing eine neue Dame.",
        ok: ["b5b6"],
        bad: { a5a6: "Nach bxa6 ist der Durchbruch vorbei.", c5c6: "Nach bxc6 kommt kein Bauer mehr durch." },
        hint: "Der mittlere Bauer opfert sich zuerst.",
        reply: "a7b6", good: "b6! Schwarz schlägt mit dem a-Bauern.",
      },
      {
        ask: "Weiter opfern.",
        ok: ["c5c6"],
        bad: { a5b6: "Nach cxb6 ist es Remis.", c5b6: "Nach cxb6 ist es Remis." },
        hint: "Welcher Bauer zieht als Nächstes vor, damit der a-Bauer frei wird?",
        reply: "b7c6", good: "c6! Schwarz schlägt wieder.",
      },
      {
        ask: "Jetzt läuft ein Bauer durch.",
        ok: ["a5a6"],
        hint: "Kein schwarzer Bauer kann den a-Bauern mehr aufhalten.",
        good: "a6, a7, a8! Der König ist zu weit weg.",
      },
    ],
  },
  {
    id: "e-keys", cat: "end", title: "Der König geht vor den Bauern", weak: ["endgame", "collapse"], practice: "endgame",
    text: "Im Bauernendspiel gewinnt der König, nicht der Bauer. Stell den König vor den Bauern, möglichst zwei Reihen davor. Wer den Bauern zu früh schiebt, verschenkt oft den Sieg.",
    steps: [
      {
        fen: "8/8/4k3/8/8/4K3/4P3/8 w - - 0 1",
        ask: "Gewinn das Endspiel: Mach den richtigen ersten Zug.",
        ok: ["e3d4", "e3e4", "e3f4"],
        bad: { e3d2: "Der König geht zurück statt nach vorne. Das reicht nur noch zum Remis.", e3f2: "Der König geht zurück statt nach vorne. Das reicht nur noch zum Remis." },
        hint: "Der König geht vor, der Bauer bleibt noch stehen.",
        good: "Richtig, der König kommt vor den Bauern und erobert die wichtigen Felder.",
      },
      {
        fen: "4k3/8/4K3/4P3/8/8/8/8 w - - 0 1",
        ask: "Dein König steht schon auf der 6. Reihe. Schließ den Gewinn ab.",
        ok: ["e6d6", "e6f6"],
        bad: { e6f5: "Der König geht zurück. Danach ist es wieder schwer." },
        hint: "Der König weicht seitlich aus, dann kann der Bauer vorrücken.",
        good: "Gewonnen. König auf der 6. Reihe vor dem Bauern gewinnt immer.",
      },
    ],
  },

  // ---------- Strategie ----------
  {
    id: "s-file", cat: "plan", title: "Türme auf offene Linien", weak: ["opening", "strat"], practice: "",
    text: "Türme brauchen offene Linien, also Linien ohne Bauern. Dort greifen sie bis in die gegnerische Stellung durch. Ein Turm hinter eigenen Bauern ist nur halb so viel wert.",
    steps: [
      {
        fen: "r4rk1/pp3ppp/2n1b3/8/8/2N1B3/PP3PPP/R4RK1 w - - 0 1",
        ask: "Ruhige Stellung. Welcher Turmzug macht deine Türme stärker?",
        ok: ["f1d1", "a1d1", "f1c1", "a1c1"],
        bad: { f1e1: "Die e-Linie ist durch die Läufer verstellt. Such eine Linie ganz ohne Figuren und Bauern.", a1b1: "Auf b1 steht der Turm hinter deinem eigenen Bauern." },
        hint: "Auf welchen Linien steht gar kein Bauer?",
        good: "Richtig, die c- und die d-Linie sind offen. Dein Turm besetzt sie, bevor Schwarz es tut.",
      },
    ],
  },
  {
    id: "s-trade", cat: "plan", title: "Mit Vorteil abtauschen", weak: ["collapse"], practice: "conv",
    text: "Bist du eine Figur voraus, tausch Figuren ab, aber keine Bauern. Je weniger Figuren auf dem Brett sind, desto weniger Tricks hat der Gegner, und dein Vorteil wiegt schwerer. Das schützt vor verspielten Gewinnstellungen.",
    steps: [
      {
        fen: "4q1k1/5pp1/7p/8/8/2N5/5PPP/4Q1K1 w - - 0 1",
        ask: "Du hast einen Springer mehr. Mach es dir einfach.",
        ok: ["e1e8"],
        also: { e1e2: "Gewinnt auch, aber die Damen bleiben auf dem Brett. Tauschen ist einfacher.", e1e4: "Gewinnt auch, aber Dxe8+ tauscht sofort und ist sauberer." },
        hint: "Die Damen stehen sich auf der e-Linie gegenüber.",
        reply: "g8h7", good: "Genau. Ohne Damen kann Schwarz kaum noch Tricks spielen. Mit Springer mehr ist das Endspiel klar gewonnen.",
      },
    ],
  },

  {
    id: "s-luft", cat: "plan", title: "Erst Luft, dann gewinnen", weak: ["collapse", "king"], practice: "conv",
    text: "Mit viel Material mehr verliert man fast nur noch durch ein Matt. Bevor du Bauern einsammelst, frag dich: Hat der Gegner ein Schach oder ein Matt? Ein Luftloch für den König (h3, g3) kostet einen Zug und nimmt alle Konterchancen.",
    steps: [
      {
        fen: "4r1k1/RR3ppp/8/8/8/8/5PPP/6K1 w - - 0 1",
        ask: "Du hast einen Turm mehr. Was droht Schwarz, und welcher Zug sichert den Gewinn?",
        ok: ["h2h4", "h2h3", "g2g3", "g2g4", "f2f4", "f2f3", "g1f1", "b7e7"],
        also: { a7a1: "Deckt die Grundreihe. Ein Luftloch wäre noch aktiver.", b7b1: "Deckt die Grundreihe. Ein Luftloch wäre noch aktiver." },
        bad: { b7f7: "Te1 ist Matt! Deine Grundreihe war offen.", b7d7: "Te1 ist Matt! Deine Grundreihe war offen.", b7c7: "Te1 ist Matt! Deine Grundreihe war offen.", b7b8: "Nach Txb8 ist dein Mehrturm weg." },
        hint: "Schwarz hat Te1. Was passiert dann mit deinem König?",
        good: "Richtig. Das Grundreihenmatt ist weg, jetzt gewinnst du in Ruhe.",
      },
    ],
  },
  {
    id: "s-hole", cat: "plan", title: "Schwache Felder besetzen", weak: ["strat"], practice: "strat",
    text: "Spielt der Gegner ...e5 und ...d6, kann kein schwarzer Bauer mehr d5 angreifen. Ein solches Loch ist ein idealer Platz für deine Figuren, vor allem für einen Springer. Erst das Feld kontrollieren, dann besetzen.",
    steps: [
      {
        fen: "r2q1rk1/pp2bppp/3p1n2/4p3/4P3/2N5/PPP1BPPP/R2Q1RK1 w - - 0 12",
        ask: "Das Feld d5 ist ein Loch in der schwarzen Stellung. Bring eine Figur in Stellung, die d5 kontrolliert.",
        ok: ["e2c4"],
        also: { e2b5: "Spielbar, aber der Läufer zielt nicht auf d5.", e2f3: "Kontrolliert d5 ebenfalls, aber von c4 wirkt der Läufer stärker.", e2g4: "Spielbar, aber der Läufer zielt nicht auf d5." },
        hint: "Welcher Läufer kann nach c4 und von dort d5 und f7 ins Visier nehmen?",
        good: "Genau. Lc4 kontrolliert d5. Bald kann der Springer dort landen, und Schwarz kann ihn nie mit einem Bauern vertreiben.",
      },
    ],
  },
  {
    id: "s-kingpawns", cat: "plan", title: "Keine Bauern vor dem eigenen König ziehen", weak: ["king", "opening"], practice: "king",
    text: "Die Bauern vor dem rochierten König sind sein Schutz. Ziehst du sie ohne Not (etwa ...g5, um eine Fesselung loszuwerden), öffnest du Linien für den Gegner. Oft kann er dann eine Figur opfern und sofort angreifen.",
    steps: [
      {
        fen: "r1bq1rk1/ppp2pp1/2np1n1p/2b1p3/2B1P2B/2NP1N2/PPP2PPP/R2Q1RK1 b - - 1 8",
        ask: "Du bist Schwarz. Der Läufer h4 fesselt deinen Springer f6. Spiel einen guten Zug.",
        ok: ["c8g4", "c6d4", "c8e6"],
        bad: { g7g5: "Sxg5! hxg5 Lxg5 und Weiß greift deinen offenen König an." },
        hint: "Entwickle lieber eine Figur, statt den Bauern vor dem König zu ziehen.",
        good: "Gut. Deine Königsstellung bleibt geschlossen.",
      },
    ],
  },

  // ---------- Taktik ----------
  {
    id: "t-fork", cat: "tac", title: "Die Springergabel", weak: ["myfork", "fork"], practice: "myfork",
    text: "Eine Gabel greift zwei Ziele zugleich an. Der Gegner kann nur eines retten. Besonders stark ist die Springergabel mit Schach, denn dann muss der König zuerst ziehen.",
    steps: [
      {
        fen: "r3kb1r/ppp2ppp/2n5/1N6/8/8/PPP2PPP/R1B1K2R w KQkq - 0 1",
        ask: "Finde die Gabel.",
        ok: ["b5c7"],
        bad: { b5a7: "Nach Sxa7 nimmt der Springer c6 zurück." },
        hint: "Von welchem Feld aus greift der Springer König und Turm gleichzeitig an?",
        reply: "e8d7", good: "Schach und Angriff auf den Turm a8!",
      },
      {
        ask: "Jetzt hol dir den Turm.",
        ok: ["c7a8"],
        hint: "Der Turm a8 steht noch da.",
        good: "Ein ganzer Turm mehr. Merke: Prüfe bei jedem Springer die Felder, die zwei Ziele angreifen.",
      },
    ],
  },
  {
    id: "t-skewer", cat: "tac", title: "Der Spieß", weak: ["mypin", "pin"], practice: "mypin",
    text: "Beim Spieß greifst du eine wertvolle Figur an, meist den König, und dahinter auf derselben Linie steht eine andere Figur. Der König muss weg, und die Figur dahinter fällt.",
    steps: [
      {
        fen: "1q6/8/8/4k3/8/8/1P4PP/4B1K1 w - - 0 1",
        ask: "König und Dame stehen auf einer Diagonale. Nutze das.",
        ok: ["e1g3"],
        bad: { e1c3: "Schach, aber hinter dem König steht hier nichts." },
        hint: "Verbinde e5 und b8 mit einer Linie. Wo kann dein Läufer auf diese Linie?",
        reply: "e5f5", good: "Schach! Der König musste aus der Linie.",
      },
      {
        ask: "Schlag die Dame.",
        ok: ["g3b8"],
        hint: "Die Dame b8 steht jetzt ungeschützt auf der Diagonale.",
        good: "Dame gewonnen. Merke: Stehen König und Dame auf einer Linie, such nach einem Spieß.",
      },
    ],
  },
  {
    id: "t-mate", cat: "tac", title: "Mattbilder: Grundreihe und ersticktes Matt", weak: ["mymate", "king"], practice: "mymate",
    text: "Rechne bei einem eingesperrten König immer zuerst alle Schachs durch. Zwei häufige Muster: das Grundreihenmatt (der König steckt hinter seinen Bauern) und das erstickte Matt (der König ist von eigenen Figuren umstellt).",
    steps: [
      {
        fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1",
        ask: "Matt in einem Zug.",
        ok: ["d1d8"],
        hint: "Die eigenen Bauern sperren den schwarzen König ein. Gib Schach auf der Grundreihe.",
        good: "Grundreihenmatt! Darum braucht dein König selbst ein Luftloch (h3 oder g3).",
      },
      {
        fen: "6rk/6pp/8/6N1/8/8/6PP/6K1 w - - 0 1",
        ask: "Matt in einem Zug mit dem Springer.",
        ok: ["g5f7"],
        bad: { g5h7: "Schach? Nein, der Springer steht auf h7 nur im Weg und wird geschlagen." },
        hint: "Der König ist von Turm und Bauern umstellt. Welches Feld gibt mit dem Springer Schach?",
        good: "Ersticktes Matt! Der König hat keine Flucht, weil die eigenen Figuren alles verstellen.",
      },
    ],
  },
  {
    id: "t-pin", cat: "tac", title: "Gefesselte Figuren angreifen", weak: ["mypin", "pin"], practice: "mypin",
    text: "Eine an den König gefesselte Figur darf nicht ziehen. Greif sie deshalb noch einmal an, am besten mit einem Bauern: Sie kann nicht weg, und du gewinnst sie.",
    steps: [
      {
        fen: "4k3/pp3ppp/2n5/1B6/3P4/8/PP3PPP/4K3 w - - 0 1",
        ask: "Der Springer c6 ist an den König gefesselt. Gewinn ihn.",
        ok: ["d4d5"],
        also: { b5c6: "Tauscht nur Läufer gegen Springer. Mit d5 gewinnst du den Springer für einen Bauern." },
        hint: "Greif den gefesselten Springer mit einem Bauern an.",
        good: "d5! Der Springer kann nicht ziehen, er geht verloren.",
      },
      {
        fen: "4k3/pp3ppp/8/3p4/1b6/2N5/PP3PPP/4K3 b - - 0 1",
        ask: "Jetzt umgekehrt: Du bist Schwarz. Der weiße Springer c3 ist gefesselt.",
        ok: ["d5d4"],
        also: { b4c3: "Tauscht nur. Mit d4 gewinnst du den Springer für einen Bauern." },
        hint: "Derselbe Trick: Bauer gegen die gefesselte Figur.",
        good: "d4! Der Springer ist verloren.",
      },
    ],
  },
  {
    id: "t-discover", cat: "tac", title: "Der Abzugsangriff", weak: ["myfork", "free"], practice: "myfork",
    text: "Steht eine deiner Figuren zwischen einer anderen eigenen Figur und einem Ziel, zieh sie weg und greif dabei selbst etwas an. Jetzt gibt es zwei Angriffe auf einmal. Am stärksten ist es, wenn einer davon ein Schach ist.",
    steps: [
      {
        fen: "4k3/pp3ppp/3q4/8/4N3/8/PP3PPP/4R1K1 w - - 0 1",
        ask: "Der Springer e4 steht zwischen deinem Turm und dem schwarzen König. Gewinn die Dame.",
        ok: ["e4d6"],
        hint: "Zieht der Springer weg, gibt der Turm Schach. Wohin soll der Springer dabei springen?",
        good: "Sxd6+! Abzugsschach durch den Turm, und der Springer nimmt die Dame.",
      },
      {
        fen: "3q2k1/pp3ppp/5n2/8/8/3B4/PP3PPP/3Q2K1 w - - 0 1",
        ask: "Dein Läufer d3 steht vor deiner Dame. Die schwarze Dame d8 ist ungedeckt.",
        ok: ["d3h7"],
        hint: "Der Läufer zieht mit Schach weg und gibt die d-Linie frei.",
        good: "Lxh7+! Nach dem Schach nimmt deine Dame auf d8.",
      },
    ],
  },
];
