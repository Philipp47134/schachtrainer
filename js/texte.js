// Texte der Zug-Erklärungen: Figurennamen, Wortbausteine und Lerntipps je Fehlertyp.
// Die Erkennung (welcher Fehler, welche Figur, welches Feld) steht in explain.js / befund.js / endgame.js;
// hier steht nur, wie es formuliert wird. Platzhalter kommen über das Objekt c (z. B. c.piece, c.sq, c.threat).
import { PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING } from "./pc.js";

export const FALLBACK_TAG = "Bessere Fortsetzung verpasst";

// ---------- Figurennamen und Wortbausteine ----------
export const NAME = { [PAWN]: "Bauer", [KNIGHT]: "Springer", [BISHOP]: "Läufer", [ROOK]: "Turm", [QUEEN]: "Dame", [KING]: "König" };
// Akkusativ mit Artikel ("greift den Springer an")
export const ACC = { [PAWN]: "den Bauern", [KNIGHT]: "den Springer", [BISHOP]: "den Läufer", [ROOK]: "den Turm", [QUEEN]: "die Dame", [KING]: "den König" };
export const NOM = { [PAWN]: "Der Bauer", [KNIGHT]: "Der Springer", [BISHOP]: "Der Läufer", [ROOK]: "Der Turm", [QUEEN]: "Die Dame", [KING]: "Der König" };
export const list = a => a.length > 1 ? a.slice(0, -1).join(", ") + " und " + a[a.length - 1] : a[0] || "";
export const pawnStr = n => n === 1 ? "einen Bauern" : `${n} Bauern`;
export const matStr = n => n >= 9 ? "die Dame" : n === 5 ? "einen Turm" : n === 3 ? "eine Leichtfigur" : n === 1 ? "einen Bauern" : `Material im Wert von ${n} Bauern`;
export const evalStr = cp => {
  if (Math.abs(cp) >= 9000) return cp > 0 ? "Matt" : "Matt gegen dich";
  const v = (cp / 100).toFixed(1).replace(".", ",");
  return cp > 0 ? "+" + v : cp < 0 ? "−" + v.slice(1) : "0,0";
};
export const Cap = x => x[0].toUpperCase() + x.slice(1);

// ---------- Lerntipps je Fehlertyp (mit Figuren/Feldern aus der Stellung) ----------
export const TIPS = {
  "Matt zugelassen": [c => "Prüfe vor jedem Zug alle Schachs des Gegners. Gibt es eins, das deinen König festsetzt?", c => "Wenn gegnerische Dame und Türme nahe an deinem König stehen, frag dich bei jedem Zug: Kann er jetzt matt setzen?"],
  "Mattdrohung übersehen": [c => `Nach jedem gegnerischen Zug zuerst fragen: Was droht er? Hier drohte ${c.threat}.`, c => "Eine Mattdrohung geht vor jedem eigenen Plan. Erst den König sichern, dann angreifen."],
  "Grundreihenmatt": [c => "Gib deinem König rechtzeitig ein Luftloch (z. B. h3 oder h6), solange die Stellung ruhig ist.", c => "Zieh den letzten Turm nicht von der Grundreihe weg, solange dein König dort keine Luft hat."],
  "Ersticktes Matt": [c => "Steht der König in der Ecke, umringt von eigenen Figuren, achte besonders auf Springerschachs."],
  "Grundreihenmatt verpasst": [c => "Steht der gegnerische König hinter seinen eigenen Bauern ohne Luftloch, prüf jedes Schach auf der Grundreihe."],
  "Doppelschach": [c => "Beim Doppelschach hilft nur ein Königszug. Achte auf gegnerische Figuren, die vor einem Läufer, Turm oder der Dame stehen und mit Schach abziehen können."],
  "Matt übersehen": [c => "Suche in jeder Stellung zuerst nach Schachs, dann nach Schlägen, dann nach Drohungen.", c => "Steht der gegnerische König eingeengt, rechne jedes Schach durch, auch Opfer."],
  "Matt verpasst": [c => "Suche in jeder Stellung zuerst nach Schachs, dann nach Schlägen, dann nach Drohungen.", c => "Steht der gegnerische König eingeengt, rechne jedes Schach durch, auch Opfer."],
  "Figur ungedeckt": [c => `Bevor du ziehst: Ist die Figur auf dem Zielfeld gedeckt? ${Cap(c.piece)} hatte keinen Schutz.`, c => "Ungedeckte Figuren sind das häufigste Ziel von Taktiken. Stell Figuren nur auf gedeckte Felder, wenn der Gegner sie angreifen kann."],
  "Figur hängen gelassen": [c => `Zähle Angreifer und Verteidiger: ${Cap(c.piece)} war öfter angegriffen als gedeckt.`, c => "Ein Feld ist nur sicher, wenn du mindestens so viele Verteidiger hast wie der Gegner Angreifer, und der billigste Angreifer nicht weniger wert ist als deine Figur."],
  "Figur eingestellt": [c => `Schau vor jedem Zug, welche gegnerischen Figuren nach deinem Zug etwas schlagen können. Hier traf es ${c.pieceAcc}.`, c => "Nimm dir vor jedem Zug zwei Sekunden für die Frage: Was kann der Gegner jetzt schlagen?"],
  "Deckung aufgegeben": [c => `Bevor eine Figur zieht: Was deckt sie gerade? ${Cap(c.mover)} hat ${c.pieceAcc} geschützt.`, c => "Eine Figur, die etwas deckt, ist an ihre Aufgabe gebunden. Wenn sie zieht, prüfe, was danach ungedeckt ist."],
  "Gefesselter Verteidiger": [c => `Eine gefesselte Figur deckt nur scheinbar. Zähle ${c.pinned} nicht als Verteidiger mit.`, c => "Wenn eine Figur vor deinem König steht, kann sie nicht zurückschlagen. Rechne dann mit einem Verteidiger weniger."],
  "Linie geöffnet": [c => `Bevor ein Stein zieht: Versperrt er eine gegnerische Linie? ${Cap(c.mover)} stand vor ${c.pieceAcc}.`, c => "Wenn du einen Stein wegziehst, prüfe, welche gegnerische Dame, welcher Turm oder Läufer danach freie Bahn hat."],
  "Verteidiger beseitigt": [c => `Zähle bei jedem Schlagabtausch mit: Wer deckt ${c.pieceAcc}? Fällt der Verteidiger, fällt oft auch der Stein dahinter.`, c => "Ein Stein, der nur einmal gedeckt ist, hängt, sobald der Gegner den Verteidiger schlagen oder ablenken kann."],
  "Figur gefangen": [c => `Bevor du eine Figur tief ins gegnerische Lager ziehst, prüfe ihre Rückzugsfelder. ${Cap(c.piece)} hatte keines mehr.`, c => "Figuren am Rand oder in der gegnerischen Hälfte können eingesperrt werden. Zähle ihre sicheren Felder."],
  "Drohung übersehen": [c => `Frag dich nach jedem gegnerischen Zug: Was will er jetzt schlagen? Hier war ${c.piece} angegriffen.`, c => "Bevor du deinen eigenen Plan verfolgst, prüfe, ob eine deiner Figuren angegriffen ist."],
  "Schlechter Tausch": [c => "Vor jedem Abtausch: Zähle, was du gibst und was du bekommst, mit allen Rückschlägen bis zum Ende.", c => "Schlag nicht mit einer wertvolleren Figur auf ein gedecktes Feld, wenn du nur weniger zurückbekommst."],
  "Bauer verloren": [c => `Prüfe vor jedem Zug, welche Bauern danach ungedeckt sind. Hier ging ${c.piece || "ein Bauer"} verloren.`,
    c => c.phase === "end" ? "Im Endspiel entscheidet oft ein einziger Bauer. Lass ihn nicht ohne Gegenwert liegen."
      : c.phase === "open" ? "Auch in der Eröffnung zählt jeder Bauer. Gib ihn nur her, wenn du dafür sichtbar Entwicklung oder Angriff bekommst."
      : "Ein Bauer mehr ist im späteren Endspiel oft der Sieg. Lass ihn nicht ohne Gegenwert liegen."],
  "Gabel zugelassen": [c => `Achte auf Felder, von denen eine gegnerische Figur zwei deiner Figuren zugleich angreift. Hier war es das Feld ${c.sq}.`, c => "König und Dame im Springerabstand zueinander sind besonders anfällig für Gabeln."],
  "Fesselung zugelassen": [c => "Stell König und Dame nicht auf dieselbe Linie oder Diagonale wie gegnerische Läufer, Türme oder die Dame.", c => "Eine Figur vor deinem König kann sich nicht frei bewegen. Löse Fesselungen früh, z. B. mit einem Zwischenzug oder einem Königszug."],
  "Spieß zugelassen": [c => "Zwei wertvolle Figuren auf einer Linie sind ein Ziel für einen Spieß. Prüfe die Linien deines Königs und deiner Dame."],
  "Abzug zugelassen": [c => "Achte auf gegnerische Figuren, die vor einem Läufer, Turm oder der Dame stehen. Wenn sie ziehen, öffnet sich ein zweiter Angriff."],
  "Taktik des Gegners übersehen": [c => "Rechne Antworten mit Schach oder Schlag immer bis zum Ende durch, nicht nur einen Zug.", c => "Nach deinem Zug: Welche Schachs, Schläge und Drohungen hat der Gegner? Spiel erst, wenn du alle geprüft hast."],
  "Materialgewinn verpasst": [c => "Prüfe vor jedem Zug alle Schlagzüge: Steht eine gegnerische Figur ungedeckt oder ist öfter angegriffen als gedeckt?", c => "Wenn der Gegner eine Figur angreifbar stehen lässt, schlag zuerst und spiel deinen Plan danach."],
  "Freies Material übersehen": [c => `Schau nach jedem gegnerischen Zug, ob eine Figur ungedeckt steht. Hier war es ${c.pieceAcc}.`, c => "Freies Material zu nehmen ist fast immer richtig. Prüf nur kurz, ob der Gegner danach Matt oder eine Gabel hat."],
  "Bauerngewinn übersehen": [c => "Auch ein freier Bauer zählt. Prüf vor jedem Zug, ob ein gegnerischer Bauer ungedeckt ist."],
  "Gabel übersehen": [c => "Suche bei jedem Springerzug und jedem Damenzug nach Feldern, die zwei Ziele gleichzeitig angreifen."],
  "Fesselung übersehen": [c => "Stehen gegnerischer König oder Dame hinter einer Figur auf einer Linie, prüfe eine Fesselung."],
  "Spieß übersehen": [c => "Stehen zwei gegnerische Figuren auf einer Linie, greif die vordere an: Muss sie weichen, fällt die hintere."],
  "Abzug übersehen": [c => "Steht eine eigene Figur vor deinem Läufer, Turm oder der Dame, prüf, was ein Abzug mit Angriff oder Schach bringt."],
  "Taktik übersehen": [c => "Schau vor jedem Zug nach Schachs, Schlägen und Drohungen, auch für Kombinationen über zwei, drei Züge."],
  "Umwandlung zugelassen": [c => "Zähle bei Freibauern die Züge bis zum Umwandlungsfeld, für beide Seiten. Ein Bauer auf der vorletzten Reihe ist so viel wert wie eine Figur.", c => "Halte gegnerische Freibauern mit dem König oder einer Figur vor dem Bauern auf, bevor sie loslaufen."],
  "Quadratregel übersehen": [c => "Quadratregel: Zieh vom Bauern ein Quadrat bis zur Umwandlungsreihe. Steht dein König darin (und du bist am Zug), holt er den Bauern ein. Prüf vor jedem Königszug, ob er im Quadrat bleibt.", c => "Bei gegnerischen Freibauern im Bauernendspiel zuerst das Quadrat prüfen, dann erst den König woanders hinschicken."],
  "Freibauer-Lauf verpasst": [c => "Quadratregel: Steht der gegnerische König außerhalb des Quadrats deines Freibauern, läuft der Bauer allein durch. Dann einfach schieben.", c => "Zähle im Bauernendspiel bei jedem Freibauern: Erreicht der gegnerische König das Umwandlungsfeld rechtzeitig? Wenn nicht, lauf."],
  "Opposition verloren": [c => "Bei König gegen König mit Bauern: Stell deinen König so, dass zwischen den Königen ein Feld frei ist und der Gegner am Zug ist. Dann muss er weichen.", c => "Im Bauernendspiel zählt jedes Tempo. Prüf vor jedem Königszug, wer danach die Opposition hat."],
  "Falsche Abwicklung": [c => "Vor jedem Tausch ins Bauernendspiel genau rechnen: Wer hat die Opposition, wer den entfernten Freibauern, wessen König ist aktiver? Ein Bauernendspiel lässt sich nicht mehr korrigieren.", c => "Tausch die letzte Figur nur, wenn du das Bauernendspiel sicher durchgerechnet hast. Im Zweifel die Figuren behalten."],
  "Turm vor den Freibauern": [c => "Tarrasch-Regel: Türme gehören hinter Freibauern, die eigenen wie die gegnerischen. Vor dem Bauern versperrt der Turm ihm den Weg.", c => "Stell den Turm hinter deinen Freibauern. Dann wird er mit jedem Bauernschritt aktiver statt passiver."],
  "Turm hinter den Freibauern verpasst": [c => "Tarrasch-Regel: Türme gehören hinter Freibauern. Hinter dem eigenen schiebt der Turm, hinter dem gegnerischen hält er auf.", c => "Im Turmendspiel zuerst fragen: Wo ist der Freibauer, und steht mein Turm dahinter?"],
  "Umwandlung verpasst": [c => "Zähle bei deinem Freibauern die Züge bis zur Umwandlung. Oft ist Durchlaufen stärker als jeder andere Plan.", c => "Prüf bei einem weit vorgerückten Bauern zuerst, ob der Gegner ihn noch aufhalten kann."],
  "Überlastung zugelassen": [c => "Frag dich bei jeder Figur: Was deckt sie alles? Deckt eine Figur zwei Dinge, kann sie nur eines davon halten.", c => "Wenn ein Verteidiger zwei Aufgaben hat, gib ihm Hilfe oder zieh eines der gedeckten Ziele weg."],
  "Überlastung übersehen": [c => "Such gegnerische Figuren, die zwei Dinge gleichzeitig decken. Schlag auf das eine Ziel, dann fällt das andere."],
  "Ablenkung zugelassen": [c => "Prüf, welche Figur bei dir eine wichtige Deckung hält. Kann der Gegner sie mit einem Opfer oder Schach weglocken?"],
  "Ablenkung übersehen": [c => "Hält eine gegnerische Figur eine wichtige Deckung, such ein Opfer oder Schach, das sie von ihrem Posten weglockt."],
  "Zwischenzug des Gegners übersehen": [c => "Rechne nach einem Schlagzug nicht nur mit dem Zurückschlagen. Prüf, ob der Gegner vorher ein Schach oder eine Drohung einschieben kann."],
  "Zwischenzug übersehen": [c => "Bevor du zurückschlägst: Gibt es zuerst ein Schach oder eine stärkere Drohung? Das Zurückschlagen läuft oft nicht weg."],
  "Damenfesselung zugelassen": [c => "Stell die Dame nicht auf eine Linie oder Diagonale mit dem eigenen König, wenn ein gegnerischer Läufer oder Turm sie erreichen kann."],
  "Damenfesselung übersehen": [c => "Stehen gegnerische Dame und König auf einer Linie, prüf, ob ein Läufer oder Turm die Dame fesseln kann."],
  "Zweizügige Drohung übersehen": [c => "Frag nach jedem gegnerischen Zug nicht nur, was er sofort schlagen kann, sondern auch, was er mit zwei Zügen vorhat (Schach, dann Schlag)."],
  "Dauerschach zugelassen": [c => "In einer gewonnenen Stellung zuerst den König absichern. Prüf, ob der Gegner mit Schachs nicht mehr aufhört."],
  "Dauerschach verpasst": [c => "In einer verlorenen Stellung nach Dauerschach suchen: Kann die Dame oder ein Springer den König immer wieder angreifen?"],
  "Patt zugelassen": [c => "Wenn du klar vorne liegst, prüf vor jedem Zug, ob der gegnerische König danach noch einen Zug hat."],
  "Patt verpasst": [c => "In verlorenen Endspielen mit wenig Material: Such nach einem Patt, etwa indem du deine letzten Figuren loswirst."],
  "Königsangriff zugelassen": [c => "Wenn der Gegner mehrere Figuren in Richtung deines Königs hat, zieh Verteidiger heran, bevor du selbst angreifst."],
  "Königsstellung geschwächt": [c => "Bauern vor dem rochierten König nur ziehen, wenn es nötig ist. Jede Lücke wird ein Einfallsfeld."],
  "Rochaderecht verloren": [c => "Prüfe vor jedem Zug, ob der Gegner Schach geben kann und dein König dann ziehen muss. Solange du nicht rochiert hast, kostet so ein Schach das Rochaderecht."],
  "Rochade verschenkt": [c => "Rochiere früh, bevor der König ziehen muss. Ohne Rochaderecht bleibt der König oft in der Mitte."],
  "Dame zu früh": [c => "In der Eröffnung zuerst Springer und Läufer entwickeln. Die Dame kommt später, sonst verliert sie Zeit."],
  "Entwicklung vernachlässigt": [c => "Bis zur Rochade: jeder Zug eine neue Figur. Doppelzüge und Bauernzüge am Rand kosten Zeit."],
  "Rochade verpasst": [c => "Rochiere in den ersten zehn Zügen. Ein König in der Mitte wird zum Ziel, sobald Linien aufgehen."],
  "Drohung zugelassen": [c => `Frag dich nach jedem Zug: Was will der Gegner als Nächstes? Hier drohte nach seiner Antwort ${c.threat}.`],
  "Tempo hergegeben": [c => `Frag dich vor dem Zug, ob der Gegner danach mit Angriff auf eine Figur antworten kann. Hier traf es ${c.pieceAcc}.`],
  "Freibauer unterschätzt": [c => "Gegnerische Freibauern früh blockieren, am besten mit einer Leichtfigur direkt vor dem Bauern."],
  "Bauernschwäche": [c => "Vermeide Doppel- und isolierte Bauern ohne Gegenwert. Sie werden im Endspiel oft zur Zielscheibe."],
  "Figur ins Abseits": [c => "Springer gehören ins Zentrum. Ein Springer am Rand kontrolliert nur halb so viele Felder."],
  "Figur zurückgezogen": [c => "Zieh Figuren nur zurück, wenn sie bedroht sind. Passive Figuren fehlen später im Angriff und in der Verteidigung."],
  "Gegner wird aktiv": [c => "Frag dich bei jedem Zug, welche Figur des Gegners danach am stärksten wird, und verhindere das."],
  "Angriff verpasst": [c => "Such nach Zügen, die eine gegnerische Figur mit Tempo angreifen. So gewinnst du Zeit für deinen Plan."],
  "Initiative verpasst": [c => "Ein Schach oder ein Angriff zwingt den Gegner zu reagieren. Prüf solche Züge zuerst, bevor du ruhig ziehst."],
  "Figur nicht verbessert": [c => "Frag dich: Welche meiner Figuren steht am schlechtesten? Bring sie auf ein Feld, wo sie mehr kontrolliert."],
  "Zentrum vernachlässigt": [c => "In der Eröffnung gehört mindestens ein Bauer ins Zentrum (e4, d4, e5, d5). Das gibt deinen Figuren Platz."],
  "Offene Linie übersehen": [c => "Türme gehören auf offene Linien. Dort dringen sie in die gegnerische Stellung ein."],
  "König nicht aktiviert": [c => "Im Endspiel ist der König eine starke Figur. Bring ihn Richtung Zentrum oder zu den Bauern."],
  "Bauerntausch verpasst": [c => "Prüf bei Bauernspannung, ob das Schlagen Linien für deine Figuren öffnet oder eine Schwäche beim Gegner schafft."],
  "Freibauer vergessen": [c => "Freibauern müssen laufen. Jeder Schritt nach vorn bindet mehr gegnerische Figuren."],
  "Schlagzug übersehen": [c => "Schau vor jedem Zug zuerst alle Schlagzüge an, auch wenn du einen anderen Plan hast."],
  "Läuferpaar abgegeben": [c => "Gib das Läuferpaar nicht ohne Grund für einen Springer her. Zwei Läufer werden stärker, je offener das Brett und je weniger Figuren übrig sind.",
    c => "Bevor du Läufer gegen Springer tauschst, frag dich: Was bekommst du dafür? Ohne konkreten Gewinn behalte lieber beide Läufer."],
  "Abtausch verpasst": [c => c.ahead ? "Wenn du mehr Material hast, tausche Figuren. Jede getauschte Figur macht deinen Vorteil größer."
    : "Tausche gegnerische Figuren ab, die aktiv stehen und deine Stellung bedrängen."],
  "Gewinn bleibt": [c => "Wenn du klar gewinnst: Such den einfachsten sicheren Weg zum Sieg. Schnelles Matt ist schön, aber kein Muss."],
  [FALLBACK_TAG]: [c => "Vergleiche deinen Zug mit dem besten: Was macht der bessere Zug, das deiner nicht macht? Oft ist es Aktivität, Druck oder Sicherheit.",
    c => c.cls === "blunder" || c.cls === "miss" ? "Ein großer Fehler, dessen Grund nicht sicher erkannt wurde. Spiel die Engine-Antwort am Brett nach, bis du siehst, was verloren geht."
      : c.cls === "mistake" ? "Ein deutlicher Fehler. Spiel die Engine-Antwort am Brett nach und such die Drohung, die du übersehen hast."
      : "Kein grober Fehler, aber ein Schritt in die falsche Richtung. Achte auf die aktivste Fortsetzung, nicht nur auf die sichere."],
};
// Phase H: strategische Befunde. Der Tipp nennt den Plan (was man selbst tun sollte und was der Gegner vorhat).
Object.assign(TIPS, {
  "Isolierter Bauer": [c => "Ein isolierter Bauer braucht Figuren als Schutz. Vermeide Bauernzüge und Tausche, die ihn entstehen lassen, wenn der Gegner ihn danach angreifen kann.", c => "Gegen einen isolierten Bauern blockiert man das Feld davor (am besten mit einem Springer) und greift ihn mit Türmen an. Gib dem Gegner diesen Plan nicht."],
  "Doppelbauer": [c => "Doppelbauern sind schwach, wenn sie isoliert sind oder auf einer offenen Linie angegriffen werden. Prüf vor dem Abtausch, wie du zurückschlägst."],
  "Rückständiger Bauer": [c => "Ein rückständiger Bauer kann nicht mehr vorrücken und das Feld davor wird zum Ziel. Zieh Nachbarbauern nicht vorschnell an ihm vorbei."],
  "Vorposten für den Gegner": [c => "Bevor du einen Bauern vorschiebst, frag dich: Welche Felder kann er danach nie mehr decken? Ein gegnerischer Springer auf so einem Feld bleibt für immer.", c => "Ein Vorposten ist ein Feld, das kein Bauer mehr angreifen kann. Tausch die Figur dort ab oder verhindere, dass sie hinkommt."],
  "Schlechter Läufer": [c => "Stell deine Bauern auf die Farbe, die dein Läufer nicht braucht. Sonst sperrt er sich selbst ein.", c => "Ein schlechter Läufer gehört getauscht oder vor die eigene Bauernkette. Tausch nicht den guten Läufer ab und behalte den schlechten."],
  "Offene Linie abgegeben": [c => "Offene Linien gehören den Türmen. Besetze sie zuerst oder stell einen Turm dagegen, bevor der Gegner sie nimmt."],
  "Verdopplung zugelassen": [c => "Zwei Schwerfiguren hintereinander auf einer Linie drücken doppelt. Stell rechtzeitig einen eigenen Turm dagegen oder nimm dem Ziel auf der Linie den Druck, bevor sie sich aufbauen."],
  "Turm auf der 2. Reihe zugelassen": [c => "Ein Turm auf der eigenen zweiten Reihe greift Bauern von der Seite an. Halte die offene Linie davor zu oder besetze sie selbst."],
  "Zentrum aufgegeben": [c => "Gib das Zentrum nicht kampflos auf. Wenn deine Mittelbauern verschwinden, brauchst du Figuren oder Bauernhebel, die die gegnerischen Zentrumsbauern angreifen."],
  "Königsangriff vorbereitet": [c => "Zähle die gegnerischen Figuren, die auf deinen König zielen. Sind es drei oder mehr, geht die Verteidigung vor jedem eigenen Plan."],
  "Offene Linie vor dem König": [c => "Öffne keine Linie vor deinem eigenen König, solange der Gegner Dame und Türme hat. Kommt ein Turm darauf, stell einen eigenen dagegen."],
  // Phase GM: Grossmeister-Faktoren
  "Freibauer für den Gegner": [c => "Ein Freibauer im Mittelspiel bindet deine Figuren. Prüf vor jedem Bauerntausch, ob danach ein gegnerischer Bauer frei laufen kann.", c => "Einen Freibauern blockiert man am besten mit einer Figur direkt vor ihm (oft dem Springer), bevor er weiter vorrückt."],
  "Entwicklungsrückstand": [c => "In der Eröffnung zählt jedes Tempo: erst Leichtfiguren raus und rochieren, dann Pläne mit Bauern oder Dame.", c => "Zähle die entwickelten Figuren beider Seiten. Liegst du zwei Schritte zurück, ist Entwicklung wichtiger als jeder Bauerngewinn."],
  "Raumnachteil": [c => "Wenn gegnerische Bauern weit in deine Hälfte kommen, fehlt deinen Figuren Platz. Greif die Bauernkette mit einem Bauernhebel an ihrer Basis an.", c => "Gegen Raumvorteil hilft Tauschen: Je weniger Figuren, desto weniger stört der fehlende Platz."],
  "Figur passiv": [c => "Frag bei jedem Plan: Welche meiner Figuren ist am schlechtesten? Bring sie auf ein Feld, auf dem sie mehr Felder kontrolliert.", c => "Eine Figur mit nur einem sicheren Feld spielt nicht mit. Zieh sie nicht dorthin, wo sie eingesperrt werden kann."],
});
export const POS_TIP = c => "Spiel die bessere Variante einmal am Brett nach und frag dich, was sie anders macht.";
