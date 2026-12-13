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

  // ---------- Strategie ----------
  {
    id: "s-file", cat: "plan", title: "Türme auf offene Linien", weak: ["opening"], practice: "",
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
];
