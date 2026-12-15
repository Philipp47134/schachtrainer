"use strict";
// Einmaliger Test 15.12. (Phase J): KI-Erklärungen für die 100 Fehler aus Satz A (tests/pruefung-100.json),
// geschrieben nur aus Stockfish-16-Fakten. Schlüssel "Partie-ID:Halbzug-Index" (0 = erster Zug). Wird in der Partieanalyse
// unter der normalen Erklärung angezeigt. Normales Skript, globaler Name KI_TEXTE.
const KI_TEXTE = {
"0b923b59-a6ff-11f1-8acf-f45fe701000f:99": {
"nr": 1,
"t": "Txd2 schlägt den Läufer, aber dein Turm steht danach auf d2 direkt neben dem weißen König und ist ungedeckt: Kxd2, und du hast den Turm gegen den Läufer getauscht. Aus einem Matt in 12 wird eine Stellung, die kaum noch zu gewinnen ist (+2,6). Richtig war zuerst das Schach Td3+: Der König muss weg, und danach nimmst du den Läufer auf d2 gefahrlos. Merke: Vor jedem Schlag prüfen, ob die schlagende Figur auf dem Zielfeld gedeckt ist."
},
"0b923b59-a6ff-11f1-8acf-f45fe701000f:117": {
"nr": 2,
"t": "Lf5 stellt Läufer und Springer so, dass der weiße König mit Ke5 beide gleichzeitig angreift (Königsgabel auf f5 und d6). Einer geht verloren, nach Kxd6 bleibt dir nur der Läufer, und mit Läufer allein kann man nicht mattsetzen: remis statt Gewinn. Besser Sc4: Der Springer geht aus der Reichweite des Königs. Merke: Im Endspiel keine zwei Figuren auf Felder stellen, die der gegnerische König mit einem Zug beide erreicht."
},
"1a0588ff-b8ce-11f1-9a2c-ece1e601000f:47": {
"nr": 3,
"t": "Lxd4 tauscht die Läufer, und nach Txd4 steht der weiße Turm aktiv auf der d-Linie, während du einen Bauern weniger hast und kein Gegenspiel bekommst (−0,3 → −1,8). Mit Lh6 hättest du den Tausch auf e3 erzwungen: Nach Le3 Lxe3 fxe3 hat Weiß einen Doppelbauern und dein Turm dringt über f8 und f1 ein. Merke: Mit einem Bauern weniger so tauschen, dass der Gegner Schwächen bekommt und dein Turm aktiv wird."
},
"22b1b85a-9299-11f1-95b2-76a93401000f:51": {
"nr": 4,
"t": "Der Bauer a5 wurde vom Bauern b4 angegriffen, und g4 kümmert sich nicht darum: bxa5 gewinnt ihn. Danach hat Weiß am Damenflügel einen Freibauern auf a5 mit dem b-Bauern dahinter, die dein Turm allein nicht aufhält (−4,7). Besser axb4: Du tauschst den angegriffenen Bauern ab, und die Stellung bleibt ausgeglichen. Merke: Erst eigene angegriffene Bauern versorgen, dann am anderen Flügel spielen."
},
"32bc7b7b-d704-11f1-84bd-2fe6da01000f:66": {
"nr": 5,
"t": "Td7 deckt den Läufer c7 nur scheinbar: Ke8 greift den Turm an, er muss weg, und danach schlägt Txc7. In der Variante fallen anschließend noch c3, a6 und b4. Besser Lb6: Dort steht der Läufer sicher, und Weiß verliert höchstens den Bauern c3. Merke: Eine Deckung zählt nur, wenn die deckende Figur nicht einfach vertrieben werden kann."
},
"6a47db88-b829-11f1-becf-3c44d601000f:93": {
"nr": 6,
"t": "b1=D setzt den weißen König patt: Er steht nicht im Schach, hat aber kein Feld mehr. Die Partie ist remis statt gewonnen. Mit der Unterverwandlung b1=T bleibt ihm das Feld h7, und nach Kh7 Tb7+ Kh8 Dg7# ist er matt. Merke: Wenn der gegnerische König kaum Felder hat, vor jedem Zug prüfen, ob er danach noch ziehen kann."
},
"88a5359a-c924-11f1-bb2b-6b63e801000f:102": {
"nr": 7,
"t": "a4 erlaubt bxa3 en passant, und das ist gleichzeitig Abzugsschach: Der Läufer c3 schaut über das frei gewordene Feld b4 auf deinen König a5. Weil du auf das Schach antworten musst, läuft der Bauer a3 nach a1 und wird Dame (+6,6 → −5,8). Besser Ka4, danach a3: Den Bauern b4 schlägst du später einfach mit dem König. Merke: Zieht ein Bauer zwei Felder neben einen gegnerischen Bauern, immer en passant prüfen."
},
"89bbb5e3-d703-11f1-9e10-24852401000f:60": {
"nr": 8,
"t": "Kein großer Fehler: Du stehst danach weiter klar auf Gewinn (+4,3). Txh6 holt einen Bauern am Königsflügel, aber dafür nimmt der schwarze König erst b4 und dann a5. Mit Txc7 hättest du zuerst c7 und danach a7 geschlagen, also die Bauern genau dort, wo der König angreift. Merke: Bauern auf der Seite schlagen, wo das Spiel gerade läuft."
},
"98c9b5d9-d218-11f1-99a2-8f738e01000f:76": {
"nr": 9,
"t": "Das ist kein echter Fehler: Nach hxg4 hast du Matt in 9 statt Matt in 8. Mit Dc2+ und Dc8 wäre es einen Zug schneller gegangen. Merke: Bei klarem Gewinn mit Schachs den kürzesten Weg suchen, aber hier war nichts in Gefahr."
},
"c3abfb06-ed5f-11f1-9f97-59e84101000f:66": {
"nr": 10,
"t": "Sc5+ ist zwar Schach, aber auf c5 ist der Springer ungedeckt: Der schwarze Springer d3 schlägt ihn einfach (Sxc5). Ein Schach schützt die Figur nicht. Besser Sb5: Damit rettest du den Springer a7 aus der Ecke, wo ihm der König c6 und c8 nimmt. Merke: Auch bei Schachgeboten prüfen, ob die Figur auf dem Zielfeld geschlagen werden kann."
},
"d86f523f-8e83-11f1-87f1-304b1e01000f:83": {
"nr": 11,
"t": "Du hast exd3 übersehen: Der Bauer e4 konnte den Springer d3 gratis schlagen. Stattdessen spielst du Kg5, und Weiß rettet den Springer mit Sb4 (+34 → +4,8). Merke: Vor jedem Zug alle Schlagzüge prüfen, auch die mit Bauern."
},
"dd84d514-b751-11f1-837b-7ca6b701000f:93": {
"nr": 12,
"t": "Der Springer e7 hat den Bauern f5 gedeckt. Sec8+ zieht genau diesen Springer weg: Weiß antwortet Kd5 und schlägt danach Sxf5. Besser das gleiche Schach mit dem anderen Springer, Sac8+, dann bleibt f5 gedeckt. Merke: Bevor eine Figur zieht, fragen, was sie bisher gedeckt hat."
},
"dd84d514-b751-11f1-837b-7ca6b701000f:111": {
"nr": 13,
"t": "Der weiße Springer h6 war ungedeckt, und Kxh6 hätte ihn gewonnen. Lxd4 holt stattdessen nur einen Bauern, und der Springer entkommt mit Sf5: Von dort greift er den Springer e7 an und deckt gleichzeitig deinen Angriffspunkt, den Bauern g7. Nach Sxe7 Lxg7 bleibt dir nur Läufer und Springer gegen Springer, remis. Mit Kxh6 Kxe7 Kxg7 behältst du Läufer und Springer gegen einen Bauern und gewinnst. Merke: Ungedeckte gegnerische Figuren zuerst schlagen."
},
"e127d3f1-d13d-11f1-a4dc-cb51df01000f:61": {
"nr": 14,
"t": "Ein Stellungsfehler: Weiß hat am Damenflügel zwei verbundene Freibauern (a4 und b3), und dein König steht weit weg auf g8. La2 schiebt nur den Läufer hin und her, in der Variante kommt er mit Lb1 gleich zurück. Besser g6 und Kf8–e7–d6: Der König muss vor die Freibauern. Material ändert sich in beiden Varianten nicht, es geht um die Königsstellung im Endspiel. Merke: Gegen Freibauern den König davor bringen."
},
"e127d3f1-d13d-11f1-a4dc-cb51df01000f:63": {
"nr": 15,
"t": "Auf b3 steht der Läufer ungedeckt, und der Springer d4 schlägt ihn sofort (Sxb3). Danach laufen die weißen a- und b-Bauern durch. Besser Kf8: Der König geht Richtung Freibauern, der Läufer bleibt sicher. Merke: Vor jedem Zug prüfen, ob das Zielfeld von einer gegnerischen Figur angegriffen ist."
},
"fb4a6f25-d7a9-11f1-9db9-d43d3b01000f:57": {
"nr": 16,
"t": "Deine Bauern d5 und h5 standen beide unter Beschuss des Turms f5. Sxa3 holt einen Bauern, aber Weiß nimmt erst d5 und später h5, und dein Springer steht auf a3 abseits (+1,5 → +0,4). Besser Sb6: Der Springer deckt d5, du gibst nur h5 und bleibst klar besser. Merke: Erst eigene hängende Bauern sichern, dann Bauern schlagen."
},
"06e98c15-cabb-11f1-a1b0-cf070e01000f:17": {
"nr": 17,
"t": "Nach bxc5 springt Weiß nach b5: Der Springer greift den Bauern d6 an, der schon vom Läufer f4 und der Dame d1 bedroht ist, und zielt auf c7 mit Gabel gegen König e8 und Turm a8. In der Variante fällt erst d6, danach gewinnt Sc7+ die Qualität (−1,8 → −4,4). Besser Sxc5: Du bleibst nur den Bauern d6 hinten. Merke: Beim Zurückschlagen prüfen, welche Felder dein Zug für gegnerische Springer frei lässt."
},
"0da7e3f2-a3e9-11f1-bb1f-e68c2101000f:8": {
"nr": 18,
"t": "Sxc6 tauscht deinen starken Springer e5 gegen den Springer c6. Nach dxc6 bekommen der Läufer c8 und die Dame d8 freie Linien, und dein Entwicklungsvorsprung ist weg (+1,5 → 0,0). Besser De2: Die Dame greift den Springer e4 an, und Schwarz muss Zeit aufwenden, um ihn zu halten. Das Material bleibt in beiden Varianten gleich, es geht um Aktivität. Merke: Einen aktiven Springer nicht ohne Grund gegen einen passiven tauschen."
},
"12610d55-a76d-11f1-bb1f-e68c2101000f:12": {
"nr": 19,
"t": "Der Läufer f1 hat den Bauern g2 gedeckt. Nach Ld3 schlägt fxg2, der Bauer greift den Turm h1 an, und nach Tg1 schlägt Schwarz noch gxf6. Beide Bauern sind weg und dein Vorteil von +1,5 ist dahin. Besser Lg5: Der Läufer deckt den Bauern f6 und f1 bleibt bei g2. Merke: Bevor eine Figur zieht, fragen, was sie bisher gedeckt hat."
},
"31870a9e-d4a2-11f1-ad82-7f235901000f:19": {
"nr": 20,
"t": "Se5+ ist ein Schach ohne Folgen: Der König geht nach e1, Weiß stellt den Springer mit Sd4 ins Zentrum und tauscht deinen aktiven Läufer g4 ab. Dein Läufer f8 und Springer g8 stehen weiter auf der Grundreihe (−0,8 → −1,9). Besser Lc5: Du entwickelst eine Figur und tauschst den starken Läufer e3. Material bleibt gleich, es geht um Entwicklung. Merke: Ein Schach ist nur gut, wenn danach etwas passiert."
},
"4c9c9b93-a3f6-11f1-8b87-51b40001000f:11": {
"nr": 21,
"t": "Dxf7 schlägt den Läufer, aber f7 ist vom Springer g5 gedeckt: Sxf7, und du hast die Dame für Läufer und Springer gegeben (−0,7 → −4,5). Besser Kd8: Der König geht aus dem Schach und du bleibst fast ausgeglichen. Merke: Vor dem Schlagen mit der Dame immer die Deckung des Zielfelds prüfen."
},
"52cffc19-8f4a-11f1-bf80-6a5c6501000f:4": {
"nr": 22,
"t": "b3 tut nichts für die Entwicklung, während deine Dame auf h5 früh draußen steht. Schwarz greift sie mit Sf6 an, nach Dh4 springt Sd4 mit Druck auf c2, und d5 öffnet das Zentrum (−0,3 → −2,1). Besser Lc4: Du entwickelst und zielst mit Dame und Läufer auf f7, Schwarz muss erst g6 spielen. Merke: Mit früh ausgezogener Dame jeden Zug für die Entwicklung nutzen."
},
"55e51791-8f87-11f1-ad0a-18022f01000f:19": {
"nr": 23,
"t": "Dein Turm h8 hing schon vorher am Läufer e5, und Sc6 tut nichts dagegen: Lxh8, und Weiß hat eine Qualität mehr (+0,7 → −4,1). Besser f6: Der Bauer vertreibt den Läufer, und h8 ist gerettet. Merke: Vor dem Entwickeln prüfen, ob gerade etwas angegriffen ist."
},
"6581add3-a76c-11f1-8cd6-ece1e601000f:15": {
"nr": 24,
"t": "Nach Lb7 greift Weiß mit Sc3 den Springer e4 an. Du musst mit d5 decken, und nach Sxe4 Lxe3 fxe3 dxc4 ist das Material zwar wieder gleich, aber deine Bauern am Damenflügel sind zerrissen und Sc5 greift den Läufer b7 an. Besser zuerst O-O oder Lxe3, dann kann der Springer zurück. Eine einzelne Ursache ist hier unsicher, die Engine bewertet vor allem die entstehende Struktur schlechter (+1,1 → −1,6). Merke: Einen vorgeschobenen Springer ohne Bauernschutz rechtzeitig absichern."
},
"674bdc98-e779-11f1-9972-1b556d01000f:8": {
"nr": 25,
"t": "dxe7 schlägt den Springer, aber dein Bauer d6 hatte die d-Linie gesperrt. Jetzt steht die schwarze Dame d8 direkt gegen deine Dame d1, die nur vom König gedeckt ist. Lf2+ lenkt den König ab (Kxf2), und Dxd1 gewinnt die Dame (+0,8 → −2,3). Besser Sf3: Du entwickelst und lässt die Linie geschlossen. Merke: Wenn ein Bauer eine Linie zwischen den Damen verlässt, prüfen, ob deine Dame danach gedeckt bleibt."
},
"6a17f814-b831-11f1-837b-7ca6b701000f:11": {
"nr": 26,
"t": "g6 ist zu langsam. Dd5 hätte den Springer e4 angegriffen, und nach Sg5 nimmt die Dame den Bauern e5 zurück, mit aktiven Figuren für dich. Nach g6 löst Weiß mit c3 den Bauern d4 auf, die Dame kommt nach b3 und zielt auf b7 und f7, und du liegst in der Entwicklung zurück (+0,5 → −1,0). Material bleibt in beiden Varianten etwa gleich. Merke: In der Eröffnung zuerst Züge prüfen, die mit Tempo eine Figur angreifen."
},
"7857f972-b8c7-11f1-8ba1-8500da01000f:14": {
"nr": 27,
"t": "Mit f3 und g4 hast du die Diagonale h4–e1 geöffnet, und Dd4 tut nichts dagegen: Dh4+ zwingt deinen König nach d1, die Rochade ist weg und der König bleibt in der Mitte. Besser h4: Dann deckt der Turm h1 das Feld h4, Dh4+ ist nicht mehr möglich, und h5 droht den Läufer g6 anzugreifen. Merke: Nach f3 und g4 ist die Diagonale h4–e1 die Schwachstelle deines Königs."
},
"7a747e9f-d5f3-11f1-9e10-24852401000f:10": {
"nr": 28,
"t": "Dxd3 schlägt den Läufer, aber d3 ist vom Springer b4 gedeckt: Sxd3+, und deine Dame ist für einen Läufer weg (+0,4 → −5,8). Mit dem Bauern zurückschlagen (cxd3) war richtig, dann hast du Läufer gegen nichts. Merke: Mit der Dame nur auf ungedeckte Felder schlagen, sonst mit dem billigsten Stein."
},
"87191815-93dd-11f1-a4bd-5ec74501000f:6": {
"nr": 29,
"t": "Sxe5 war spielbar und stark: Nimmt Schwarz mit Sxe5 zurück, gabelt d4 den Läufer c5 und den Springer e5. Schwarz muss mit Lxf2+ Kxf2 Sxe5 die Figur zurückgeben, und du hast danach das Zentrum. c4 schwächt dagegen das Feld d4 und bringt keine Figur ins Spiel (+0,6 → −0,3). Merke: Bei einem scheinbar gedeckten Bauern prüfen, ob ein Bauernzug danach eine Gabel ergibt."
},
"87957018-8e88-11f1-9385-d205c901000f:13": {
"nr": 30,
"t": "Die Dame b7 greift den Turm a8 und den Springer b8 an. Ta7 rettet den Turm nicht: Auf a7 steht er direkt neben der Dame und ist ungedeckt, Dxa7 (−2,9 → −6,0). Besser Sd7: Dann deckt die Dame d8 den Turm a8 über die Grundreihe, und du verlierst nur den Bauern a6. Merke: Wenn eine Figur flieht, prüfen, ob sie auf dem neuen Feld gedeckt ist."
},
"9a651926-b82a-11f1-9343-8dc15001000f:16": {
"nr": 31,
"t": "Lxh6 tauscht nur Läufer gegen Springer (gxh6), das Material bleibt gleich. Mit Lg5 greifst du zuerst die Dame d8 an: Nach f6 exf6 gxf6 schlägt Lxh6 den Springer, und jetzt kann kein Bauer mehr zurückschlagen. Du gewinnst eine ganze Figur (+6,5 statt +3,5). Merke: Erst mit Tempo die Dame angreifen, dann die Figur nehmen, wenn ihr Verteidiger weg ist."
},
"a6b80eb7-d1fc-11f1-b4c2-98844d01000f:14": {
"nr": 32,
"t": "b4 vertreibt die Dame, aber Sc7+ war viel stärker: Schach dem König e8 und gleichzeitig Angriff auf den Turm a8 (Gabel). Nach Kd8 Sxa8 gewinnst du die Qualität (+3,8 statt +1,6). Merke: Wenn ein Springer Schach geben kann, immer prüfen, was er dabei noch angreift."
},
"a92e8ecf-d324-11f1-b0e2-291b0901000f:17": {
"nr": 33,
"t": "Der Bauer d5 wird von Sc3 und Df3 angegriffen und von der Dame d8 und dem Springer f6 gedeckt. Nach g6 greift Le5 den Springer f6 an, also einen der beiden Verteidiger, und Sxd5 gewinnt den Bauern (−0,2 → −1,9). Besser e6: Damit hat d5 einen dritten Verteidiger, und der Läufer f8 kann raus. Merke: Angriffe zählen, und Verteidiger, die vertrieben werden können, nicht voll mitzählen."
},
"b5bca0f7-9290-11f1-932c-9a5dc801000f:11": {
"nr": 34,
"t": "Der Gegner drohte Dxf7 matt: f7 wird von der Dame h5 und dem Springer e5 angegriffen und nur vom König gedeckt. cxb5 nimmt einen Läufer, tut aber nichts gegen die Drohung, Dxf7#. Besser dxe5: Du schlägst den Springer, einen der beiden Angreifer, und die Drohung ist weg. Merke: Vor jedem Schlag fragen: Was droht der Gegner gerade?"
},
"bedba275-b82d-11f1-a6ac-8eeeee01000f:11": {
"nr": 35,
"t": "Da5+ war eine Gabel: Schach dem König und gleichzeitig Angriff auf den Springer b5, der ungedeckt ist. Nach c3 Dxb5 hast du eine ganze Figur mehr. Sxe5 tauscht stattdessen nur Springer, und du gewinnst weniger (+3,5 → +2,3). Merke: Vor einem Tausch prüfen, ob ein Damenschach zwei Ziele trifft."
},
"c9f50d3e-d49d-11f1-84bd-2fe6da01000f:17": {
"nr": 36,
"t": "Der Läufer b5 fesselt deinen Springer c6 an den König e8. Lxc5 holt einen Bauern, öffnet aber die c-Linie: Nach Dc2 stehen Dame und Turm c1 gegen c6. Sobald dein Läufer von c5 weggeht (in der Variante Lb4), folgt Lxc6+ bxc6 Dxc6+ mit Angriff auf den Turm a8, und am Ende gewinnt Weiß Material (+1,6 → −0,8). Besser Ld7: Die Fesselung ist aufgehoben und c6 sicher. Unsicher: Der genaue Weg hängt von deinen Antworten ab, aber in allen Varianten bleibt der Druck auf c6. Merke: Eine gefesselte Figur zuerst entfesseln, bevor du Bauern schlägst."
},
"d4f6e575-e274-11f1-b595-be8e3401000f:10": {
"nr": 37,
"t": "h3 fragt nur den Läufer, Schwarz tauscht auf f3, und du hast den Bauern c4 noch nicht zurückgeholt, während Läufer c1 und f1 zu Hause stehen (+2,3 → +1,1). Besser Lxc4: Du holst den Bauern mit Entwicklung zurück, und nach Lxf3 kommt Db3 mit Angriff auf f7 und b7. Merke: In der Eröffnung zuerst Figuren entwickeln und Material zurückholen, Randbauernzüge später."
},
"dd29257a-a3e7-11f1-93e5-8500da01000f:14": {
"nr": 38,
"t": "Der Bauer d4 griff schon deinen Springer c3 an. Sxc6 schlägt einen Bauern, aber jetzt hängen zwei Springer: c3 am Bauern d4 und c6 an der Dame nach Dd7. Beide rettest du nicht, nach Sxd4 Dxd4 bist du eine Figur für Bauern los (+2,3 → −1,2). Besser Se2: Der bedrohte Springer geht weg, und dein Springer e5 bleibt stark. Merke: Erst die eigene angegriffene Figur retten, dann Bauern holen."
},
"e235b16a-8f6e-11f1-bf80-6a5c6501000f:6": {
"nr": 39,
"t": "Hier gab es Matt in 1: Dxf7#. Die Dame ist auf f7 vom Läufer c4 gedeckt, der König kann sie nicht schlagen und hat kein Fluchtfeld. Df3 lässt das aus, und nach Sd4 muss deine Dame zurück. Merke: Bei Dame und Läufer gegen f7 immer zuerst nach Matt suchen."
},
"e6dc22da-a330-11f1-8acf-f45fe701000f:7": {
"nr": 40,
"t": "Der Bauer d4 war ungedeckt (die Dame d1 wird vom Läufer d3 verdeckt), und Sxd4 hätte ihn gewonnen. De7+ ist ein Schach ohne Folgen: Nach Le2 steht deine Dame im Weg des Läufers f8, und d4 ist wieder gedeckt (+0,9 → −0,5). Merke: Vor einem Schach erst prüfen, ob es freies Material gibt."
},
"e6dc22da-a330-11f1-8acf-f45fe701000f:9": {
"nr": 41,
"t": "Sxd4 hätte einen Bauern gewonnen und dabei die Dame e2 angegriffen. Nach Dxe7+ Lxe7 bist du einen Bauern vorn. Mit Dxe2+ tauschst du die Damen zuerst, und nach Sxe2 deckt der weiße Springer den Bauern d4 (+1,6 → +0,5). Merke: Vor einem Damentausch prüfen, ob der Tausch dem Gegner eine Deckung bringt."
},
"ea819b78-b782-11f1-837b-7ca6b701000f:10": {
"nr": 42,
"t": "Der Bauer c2 war ungedeckt, und Le3 stellt den Läufer auf ein Feld, das der Springer von c2 aus ebenfalls angreift. Sxc2+ gabelt König e1, Turm a1 und Läufer e3, und am Ende verlierst du Turm und Läufer (−1,6 → −5,6). Besser Sa3: Der Springer deckt c2. Merke: Gegen einen Springer auf d4 zuerst die Gabelfelder c2 und e2 decken."
},
"f2c282cd-d7a7-11f1-9e0e-7abe0901000f:7": {
"nr": 43,
"t": "Weiß hatte gerade auf c6 deinen Springer geschlagen, und dxc6 holt den Läufer zurück. exf3 schlägt zwar den Springer f3, aber der Läufer c6 entkommt mit Lxf3, und du hast am Ende einen Bauern weniger (+1,8 → −1,5). Bei dxc6 hängt außerdem der Springer f3 weiter am Bauern e4. Merke: Zuerst die Figur zurückschlagen, die gerade geschlagen hat."
},
"f2d28cc0-d701-11f1-88d4-fc890901000f:17": {
"nr": 44,
"t": "Sd4 hätte die Dame f3 angegriffen und zugleich Sxc2+ mit Gabel gegen König e1 und Turm a1 gedroht. In der Variante e3 Sxc2+ Kd1 Lg4 gewinnt Schwarz die Dame (Lxf3). Sg5 greift die Dame auch an, aber sie weicht einfach nach g3 aus (+6,3 → +2,4). Merke: Bei Angriff auf die Dame den Zug wählen, der noch etwas Zweites droht."
},
"fb9af9d5-d702-11f1-acd9-9b9ddd01000f:18": {
"nr": 45,
"t": "Auf g5 steht der Springer ungedeckt, und die Dame d8 schlägt ihn über die freie Diagonale (Dxg5). Das kostet eine ganze Figur (+0,6 → −4,1). Besser Se5: Dort ist der Springer durch den Bauern d4 gedeckt. Merke: Vor jedem Springerzug fragen, wer das Zielfeld angreift und wer es deckt."
},
"080bcef8-cb11-11f1-bc1f-5e0f4d01000f:21": {
"nr": 46,
"t": "Dc7 stellt die Dame auf die Diagonale des Läufers g3: g3–f4–e5–d6–c7 ist frei, Lxc7 gewinnt die Dame (+0,1 → −7,6). Besser O-O. Merke: Vor jedem Damenzug die Diagonalen der gegnerischen Läufer prüfen."
},
"0ef41051-ef3f-11f1-a213-cdcce301000f:47": {
"nr": 47,
"t": "Nach Td8 steht der Bauer c6 ungedeckt, und Txc6 nimmt ihn. Danach ist dein König auf b8 Schachs ausgesetzt (Tb6+), und deine Bauern c4 und e4 bleiben schwach (−0,5 → −2,5). Besser Kc7: Du greifst den Turm d6 mit Tempo an und hast danach Zeit für Tb8 und Gegenspiel am b-Bauern. Merke: Im Turmendspiel aktiv spielen und nicht passiv tauschen."
},
"0f8666ab-e40d-11f1-a76f-fc1b6401000f:34": {
"nr": 48,
"t": "Nach Sb5 hat Schwarz Dc6: Die Dame greift gleichzeitig den Springer b5 und über die lange Diagonale den Turm h1 an. Du rettest den Turm mit O-O-O, und Dxb5 nimmt den Springer (−2,2 → −4,5). Besser sofort O-O-O, dann steht nichts auf der Diagonale. Merke: Bei offener Diagonale zum Turm h1 keine Figur ungedeckt stellen."
},
"12610d55-a76d-11f1-bb1f-e68c2101000f:30": {
"nr": 49,
"t": "Du standest im Schach durch den Turm e8. Kf1 geht aus dem Schach, aber dort setzt Ld3 matt: Der Läufer gibt über e2 Schach, e1 und e2 deckt der Turm e8, und g1 und g2 sind von deinen eigenen Steinen besetzt. Besser Le3: Der Läufer stellt sich in die e-Linie und blockt das Schach. Merke: Beim Ausweichen vor einem Schach prüfen, ob das neue Feld eine Mattfalle ist."
},
"1a0588ff-b8ce-11f1-9a2c-ece1e601000f:23": {
"nr": 50,
"t": "Td8 stellt den Turm auf die d-Linie vor deinen König d7. Weiß rochiert lang mit Schach (O-O-O+), danach öffnet e6 die Stellung, und dein König wird mit Schachs gejagt, während Läufer f8 und Turm h8 noch nicht mitspielen (−0,2 → −2,4). Material bleibt dabei gleich, es geht um deinen König in der Mitte. Besser Ke6: Der König verlässt die d-Linie, bevor Weiß lang rochiert. Merke: Den König nicht auf einer Linie stehen lassen, die der Gegner mit Tempo öffnen kann."
},
"1d013902-b1f1-11f1-a51b-ebd42201000f:31": {
"nr": 51,
"t": "Zwei Dinge waren gleichzeitig zu lösen: Dein Läufer c2 hing am Turm c1, und der Bauer d5 war nur vom Springer f6 gedeckt. c5 greift die Dame d4 mit Tempo an, danach kannst du den Läufer retten. Sd7 zieht dagegen den Verteidiger von d5 weg: Dxd5, und nach Txc2 ist auch der Läufer weg (−3,7 → −6,5). Merke: Erst prüfen, was gerade hängt, dann Züge mit Tempo suchen."
},
"1d013902-b1f1-11f1-a51b-ebd42201000f:35": {
"nr": 52,
"t": "Die weiße Dame stand auf d7 und war ungeschützt: Dein Läufer a4 hätte sie mit Lxd7 geschlagen. Lxb2 nimmt stattdessen einen Bauern, und Weiß setzt mit Dxf7+ Kh8 Dxh7# matt. Merke: Bevor du Bauern schlägst, prüfen, ob eine gegnerische Figur gratis zu haben ist, vor allem die Dame."
},
"2933ac3b-d700-11f1-b662-f50b4301000f:42": {
"nr": 53,
"t": "Der König g2 hat den Springer f3 gedeckt, sonst nichts. Kh2 nimmt ihm diese Deckung, und die Dame d5 schlägt Dxf3 (+1,5 → −4,0). Besser Dd2: Die Dame deckt d4 und f2, der König bleibt bei f3. Merke: Auch der König ist ein Verteidiger; bevor er zieht, fragen, was er deckt."
},
"2933ac3b-d700-11f1-b662-f50b4301000f:124": {
"nr": 54,
"t": "Dg8 setzt den schwarzen König patt: Er steht nicht im Schach, hat aber kein freies Feld mehr. Die Partie ist remis statt gewonnen. Mit Dh6 (oder D8f4) war es sofort Matt. Merke: Mit zwei Damen gegen den nackten König vor jedem Zug prüfen, ob der König danach noch ziehen kann."
},
"32bc7b7b-d704-11f1-84bd-2fe6da01000f:46": {
"nr": 55,
"t": "f4 will den Bauern e4 festlegen, aber er schlägt en passant: exf3. Danach nimmt der Bauer noch auf g2, und nach Kxg2 hast du einen Bauern weniger und einen offenen König, vor dem der Turm mit Tg6+ auftaucht (+0,2 → −1,0). Besser Td5: Der Turm wird aktiv und e4 bleibt schwach. Merke: Ein Doppelschritt neben einen gegnerischen Bauern erlaubt en passant."
},
"377cecab-d7a7-11f1-a0bc-c09d0b01000f:23": {
"nr": 56,
"t": "Der Läufer a5 musste vor dem Bauern b4 weg. Auf c7 hätte er den Bauern e5 gedeckt: Nach dxe5 schlägst du mit dem Springer zurück. Von b6 aus schaut er ins Leere, und in der Engine-Variante holt Schwarz e5 nicht mehr zurück: Weiß stützt den Bauern mit d4, und später kommt Sd6+ (−0,1 → −2,6). Das Material bleibt fast gleich, aber Weiß bekommt einen starken Bauern auf e5. Merke: Beim Rückzug ein Feld wählen, von dem die Figur weiter etwas deckt."
},
"377cecab-d7a7-11f1-a0bc-c09d0b01000f:53": {
"nr": 57,
"t": "Die Dame e6 hat den Turm b3 über die Diagonale e6–d5–c4–b3 gedeckt. Dh3 zieht sie weg, und Dxb3 nimmt den Turm (+2,7 → −5,6). Besser c5: Du bleibst klar besser, und die Dame deckt weiter. Merke: Bevor die Dame angreift, prüfen, was sie bisher gedeckt hat."
},
"3b1a0e51-8f68-11f1-8f72-ce1c6401000f:20": {
"nr": 58,
"t": "Auf g4 steht die Dame auf der Diagonale des Läufers d7 (d7–e6–f5–g4), und Lxg4 gewinnt sie für einen Läufer (−0,4 → −6,5). Besser De5: Dort steht die Dame sicher und greift den Springer h5 an. Merke: Vor jedem Damenzug die Diagonalen der gegnerischen Läufer prüfen."
},
"3b771743-a3be-11f1-bbdf-8eeeee01000f:35": {
"nr": 59,
"t": "Da4 schickt die Dame an den Rand, weit weg von deinem König. Weiß nutzt das mit Sh4 und Dg4+, der Springer kommt über f5 an deinen König, und deine Bauern f6 und h7 schützen ihn schlecht (−0,6 → −1,9). Besser d5: Du öffnest das Zentrum, und die Dame bleibt mit De6 bei der Verteidigung. Das Material bleibt gleich, es geht um die Königssicherheit. Merke: Die Dame nicht auf Bauernjagd schicken, wenn der eigene König Hilfe braucht."
},
"4c9c9b93-a3f6-11f1-8b87-51b40001000f:25": {
"nr": 60,
"t": "Der weiße Springer c7 war gefangen: Dein Läufer d6 hätte ihn mit Lxc7 geschlagen. b6 lässt ihn entkommen, Sxd5 holt noch den Bauern d5 und nach Sxf6+ ist deine Struktur kaputt (−0,8 → −5,9). Merke: Zuerst prüfen, ob du etwas schlagen kannst, bevor du ruhige Bauernzüge spielst."
},
"52cffc19-8f4a-11f1-bf80-6a5c6501000f:20": {
"nr": 61,
"t": "Th1 stellt den Turm passiv hinter den Bauern h2, und die schwarze Dame h3 bleibt ungestört. Schwarz bringt mit Sh5–f4 und Ld4 weitere Figuren an deinen König in der Mitte und holt später f3 (−2,1 → −5,1). Besser Tg3: Der Turm greift die Dame mit Tempo an, und danach bietet Df1 den Damentausch an. Merke: Wenn die gegnerische Dame tief in deinem Lager steht, mit Tempo angreifen."
},
"530b80c9-e679-11f1-86f3-b0464e01000f:26": {
"nr": 62,
"t": "Der Springer f3 hat den Bauern e5 gedeckt. Nach Sh4 wird e5 dreimal angegriffen (Sc6, Sg4, f6) und nur zweimal gedeckt, und der Springer g4 bleibt stark. Schwarz spielt f5, und dein Vorteil sinkt von +2,5 auf +0,8. Besser h3: Du vertreibst den Springer g4 sofort, und nach f5 rettet Lg6 deinen Läufer h7. Material ändert sich in beiden Varianten nicht. Merke: Bevor ein Springer den Rand sucht, fragen, was er im Zentrum deckt."
},
"548eadb0-a851-11f1-9983-3c44d601000f:21": {
"nr": 63,
"t": "Du standest im Schach durch die Dame a4. Dd7 blockt, aber die Dame a4 greift gleichzeitig den Läufer b4 an, und den deckt jetzt nichts: Dxb4 (−0,2 → −4,8). Besser Sc6: Der Springer blockt das Schach und deckt b4. Merke: Beim Abwehren eines Schachs prüfen, was die schachgebende Figur sonst noch angreift."
},
"55e51791-8f87-11f1-ad0a-18022f01000f:49": {
"nr": 64,
"t": "Sc4+ war eine Gabel: Schach dem König d2 und Angriff auf den Läufer b6, du hättest die Figur gewonnen. Tb8 greift den Läufer zwar auch an, aber der Turm gibt den Bauern a7 auf: Txa7+ kommt mit Schach, und danach geht der Läufer nach c7 in Sicherheit (+0,2 → −5,7). Merke: Ein Angriff mit Schach ist stärker als ein Angriff ohne, weil der Gegner nicht beides retten kann."
},
"5cd0a070-8f83-11f1-bf80-6a5c6501000f:46": {
"nr": 65,
"t": "Sxc7 holt einen Bauern, aber auf c7 sitzt der Springer fest: Da5 greift ihn an, und nach Se8+ Ke7 fängt ihn der König (Kxe8). Ohne Springer ist dein Vorteil weg (+3,0 → −0,2). Besser Lb3: Läufer sichern und den Springer im Zentrum lassen. Merke: Bevor ein Springer am Rand Bauern holt, prüfen, wie er zurückkommt."
},
"6581add3-a76c-11f1-8cd6-ece1e601000f:29": {
"nr": 66,
"t": "Deine Dame e7 und dein König e8 stehen auf der e-Linie gegenüber dem Turm e1, nur der Bauer e6 trennt sie. Nach d5 kann Weiß auf d5 Material geben: Schlägt der Bauer e6 zurück, ist die e-Linie offen, und Txe7+ gewinnt die Dame. Die Engine sieht Weiß danach vorn (+0,7 → −1,0). Besser O-O-O: Der König verlässt die e-Linie. Merke: Steht die Dame vor dem König auf einer Linie mit einem Turm, nichts öffnen."
},
"6a47db88-b829-11f1-becf-3c44d601000f:31": {
"nr": 67,
"t": "Lxc3 holt einen Bauern, aber der Läufer steht jetzt auf der c-Linie vor deinem König c8. Dc2 greift ihn an und fesselt ihn: Er darf nicht weg, und nach dem Damentausch und Txc3 ist er verloren (+0,6 → −4,1). Besser Dxd1 Taxd1, dann Kb8. Merke: Keine Figur auf eine Linie vor den eigenen König stellen, wenn der Gegner sie dort angreifen kann."
},
"6fae622d-e738-11f1-ac9d-eac64901000f:29": {
"nr": 68,
"t": "Nach e6 hat dein König nur e7 und e8 und kommt den Schachs nicht davon: Da8+ Ke7 Da3+ Ke8 Da8+ ist Dauerschach, remis (+4,5 → 0,0). Mit f6 schaffst du das Fluchtfeld f7: Nach Da8+ Kf7 sind die Schachs vorbei, und du gewinnst. Merke: Bei klarem Vorteil gegen eine aktive Dame dem König zuerst ein sicheres Feld geben."
},
"82f24bd2-a708-11f1-93e5-8500da01000f:38": {
"nr": 69,
"t": "Du standest im Schach durch den Springer f3, und gxf3 schlägt ihn einfach. Kh1 geht nur aus dem Schach: Schwarz nimmt erst deinen Springer g6, nach gxf3 holt der Läufer noch c2, und der d-Bauer läuft bis d2 (−0,0 → −3,5). Merke: Bei einem Schach immer zuerst prüfen, ob du die schachgebende Figur schlagen kannst."
},
"82f24bd2-a708-11f1-93e5-8500da01000f:42": {
"nr": 70,
"t": "Auf e5 steht der Läufer ungedeckt, und der Springer f3 schlägt ihn (Sxe5). Besser Lf4: Der Läufer bleibt sicher, und nach Sh4 Lg5 gewinnst du den Springer h4 (+1,2 statt −5,5). Merke: Vor jedem Zug prüfen, ob das Zielfeld von einem gegnerischen Springer angegriffen ist."
},
"89bbb5e3-d703-11f1-9e10-24852401000f:34": {
"nr": 71,
"t": "Dein Bauer d4 hat die d-Linie gesperrt und den Springer d2 vor dem Turm d8 geschützt. dxc5 öffnet die Linie, und Txd2 nimmt den Springer (+6,2 → +2,2). Besser Sf3: Der Springer geht vorher aus der Linie. Merke: Bevor ein Bauer eine Linie öffnet, prüfen, was hinter ihm steht."
},
"9035c249-e753-11f1-af33-2b31e401000f:38": {
"nr": 72,
"t": "Txg7 hätte den ungedeckten Bauern g7 geholt, danach auch h7. Tc2 ist zu passiv: Schwarz spielt g6, sperrt deinen Turm g4 aus und bekommt mit d5–d6 Gegenspiel (+5,0 → +2,8). Du stehst weiter klar besser, aber der leichte Gewinn ist weg. Merke: Im Vorteil zuerst nach freien Bauern suchen."
},
"98c9b5d9-d218-11f1-99a2-8f738e01000f:20": {
"nr": 73,
"t": "e5 hätte zwei Figuren gleichzeitig angegriffen, den Springer f6 und den Läufer d6. Der Läufer weicht aus, dann tauschst du die Damen auf d8 und schlägst mit exf6 den Springer, eine ganze Figur mehr (+4,3). Te1 lässt das aus, und Schwarz spielt Le7 (+0,8). Merke: Wenn zwei gegnerische Figuren vor einem deiner Bauern stehen, an eine Bauerngabel denken."
},
"9a651926-b82a-11f1-9343-8dc15001000f:22": {
"nr": 74,
"t": "Sd2 nimmt dem Bauern d4 einen Verteidiger. Schwarz spielt Sc6 mit Druck auf d4, Db4 bietet Damentausch an, und nach Sxd4 ist dein Vorteil halbiert (+3,6 → +1,7). Besser O-O: Der König kommt in Sicherheit und der Springer bleibt auf f3 bei d4. Merke: Einen Springer nicht zurückziehen, wenn er einen Zentrumsbauern deckt."
},
"9d8b1726-8f50-11f1-9385-d205c901000f:20": {
"nr": 75,
"t": "Zwei Dinge hingen: Der Bauer b2 und danach der Turm a1 an der Dame d4, und dein Läufer g5 am Läufer e7. h3 greift den Läufer g4 an, aber Schwarz nimmt Dxb2, und nach hxg4 holt Dxa1+ den Turm (+1,7 → −3,6). Besser Lxe7: Du schlägst zuerst den Läufer e7, und nach Te8 Dh4 greifst du an. Selbst wenn Schwarz später b2 und a1 nimmt, holst du dafür beide Läufer. Merke: Wenn mehrere Steine hängen, zuerst den Zug mit dem größten Gewinn prüfen."
},
"9de4a60d-d702-11f1-8747-63457701000f:27": {
"nr": 76,
"t": "Tab8 ist ein langsamer Zug, und Weiß springt sofort nach e5. Nach Lxe5 dxe5 wird deine Dame f6 mit Tempo vertrieben, und dein Vorteil schrumpft (+1,5 → +0,5). Besser Lg4: Der Läufer fesselt den Springer f3 an die Dame d1, dann ist Se5 nicht möglich. Das Material bleibt in beiden Varianten gleich. Merke: Wenn ein gegnerischer Springer auf ein starkes Feld will, ihn vorher fesseln oder tauschen."
},
"a0b72f73-b781-11f1-9c4d-f45fe701000f:23": {
"nr": 77,
"t": "Dein König steht noch auf e8, und die e-Linie ist offen. Tb8 tut dafür nichts: Weiß stellt mit The1 einen Turm gegen deinen König, Lh6 verhindert die kurze Rochade, und Lc4 mit Lxf7 holt einen Bauern, während dein König zu Fuß nach c7 muss (−0,2 → −2,0). Besser Sb6: Der Springer nimmt dem Läufer das Feld c4. Merke: Mit dem König in der Mitte zuerst die Felder sichern, über die der Gegner angreifen will."
},
"ade29e2f-928d-11f1-a476-59664c01000f:22": {
"nr": 78,
"t": "Der Bauer g5 war nur vom Läufer f4 gedeckt, und b3 kümmert sich nicht darum. fxg5 schlägt ihn, und der neue Bauer auf g5 greift gleichzeitig deinen Läufer f4 und den Springer h4 an (Bauerngabel). Du rettest dich mit Sg6 und holst den Turm h8, aber Schwarz bekommt den Läufer und steht danach klar besser (+1,9 → −3,1). Besser Le2: Laut Engine behältst du dann deinen Vorteil. Merke: Wenn zwei Figuren nebeneinander vor einem gegnerischen Bauern stehen, an eine Bauerngabel denken."
},
"b59df1d0-9026-11f1-8447-8f055d01000f:23": {
"nr": 79,
"t": "Lxf3 tauscht deinen Läufer gegen den Springer, aber nach Lxf3 steht der weiße Läufer auf der langen Diagonale gegen deinen Turm a8 (b7, c6, d5 und e4 sind frei). In der Variante kommt Weiß mit Da4 und Lxa8 an den Turm und gewinnt die Qualität (−3,4 → −4,8). Besser O-O: Der Läufer g4 bleibt, und die lange Diagonale bleibt geschlossen. Merke: Vor einem Tausch prüfen, wohin die zurückschlagende Figur danach zielt."
},
"b6da0c7b-8e7f-11f1-bf80-6a5c6501000f:29": {
"nr": 80,
"t": "Du standest im Schach durch die Dame a4 (über b5–c6–d7). Ld7 blockt, aber d7 wird von der Dame a4 und dem Läufer g4 angegriffen und nur vom König gedeckt: Dxd7 ist Matt. Besser Ke7: Der König geht aus dem Schach. Merke: Beim Blocken eines Schachs zählen, wie oft das Blockfeld angegriffen ist."
},
"c3abfb06-ed5f-11f1-9f97-59e84101000f:34": {
"nr": 81,
"t": "Der Springer d2 hat das Feld e4 kontrolliert. Sb3 zieht ihn weg, und Schwarz springt Se4 mit Angriff auf deine Dame c3. Danach dringen die schwarzen Springer über d3 ein und holen den Bauern f2 (+0,6 → −1,4). Besser Se5: Der andere Springer steht stark im Zentrum, und d2 bleibt bei e4. Merke: Bevor ein Springer zieht, fragen, welche Felder er gerade bewacht."
},
"c6f77e3c-ebcc-11f1-9286-75b54501000f:22": {
"nr": 82,
"t": "Der schwarze Springer h2 stand mitten in deiner Stellung, und Sxh2 hätte ihn geschlagen. Nach Lxh2+ Kxh2 hast du eine Figur mehr, Schwarz holt dafür nur den Bauern d3. Te1 lässt das aus, Schwarz tauscht mit Sxf3+, und vom großen Vorteil bleibt wenig (+5,0 → +1,9). Merke: Eine gegnerische Figur, die tief in deiner Stellung steht, zuerst auf Schlagbarkeit prüfen."
},
"c6f77e3c-ebcc-11f1-9286-75b54501000f:28": {
"nr": 83,
"t": "Auf g4 wird die Dame vom Springer e5 und von der Dame h4 angegriffen und nur vom Bauern h3 gedeckt: Sxg4, und du hast die Dame für einen Springer gegeben (+2,2 → −5,9). Besser De2: Dort steht sie sicher. Merke: Vor jedem Damenzug prüfen, ob ein gegnerischer Springer das Zielfeld angreift."
},
"ccb0af68-bbd7-11f1-8978-05db3501000f:22": {
"nr": 84,
"t": "Lxh6 tauscht deinen guten Läufer gegen den Springer am Rand. Nach Dxh6 ist das Material gleich, aber der Springer h6 war ein schlechter Stein, und dein Vorteil ist weg (+2,2 → +0,2). Besser g4: Der Springer h6 hat kaum Felder, g4 nimmt ihm f5 und g4, und mit g5 drängst du ihn nach g8 zurück. Merke: Eine schlecht stehende gegnerische Figur nicht tauschen, sondern einsperren."
},
"cf060227-b750-11f1-9c4d-f45fe701000f:22": {
"nr": 85,
"t": "Der schwarze Läufer c2 stand ungedeckt in deiner Stellung, und Dxc2 hätte ihn geschlagen. Dafür nimmt hxg5 zwar deinen Springer, aber das Material bleibt gleich. Sh3 rettet den Springer, doch der Läufer c2 bleibt, Schwarz spielt Sb4 und d4 und bricht über Sxd3+ in deine Stellung ein (−2,9 → −5,7). Merke: Wenn eine eigene und eine gegnerische Figur hängen, oft zuerst die gegnerische schlagen."
},
"cf060227-b750-11f1-9c4d-f45fe701000f:36": {
"nr": 86,
"t": "Deine Dame d2 steht mit deinem König e1 auf einer Diagonale. Schwarz drohte schon vorher Lb4: Der Läufer fesselt die Dame an den König, und sie geht für einen Läufer verloren. f4 tut nichts dagegen (−2,1 → −8,5). Besser Kf1: Der König verlässt die Diagonale, und die Fesselung ist nicht mehr möglich. Merke: Stehen Dame und König auf einer Diagonale, an Fesselungen durch Läufer denken."
},
"d4f6e575-e274-11f1-b595-be8e3401000f:20": {
"nr": 87,
"t": "Dxb7 war der Gewinnzug: Die Dame greift auf b7 gleichzeitig den Turm a8 und den Springer b8 an, und nach exf6 nimmt Dxa8 den Turm (+6,3). fxg7 holt nur einen Bauern, Lxg7 schlägt zurück, und Schwarz bekommt Zeit für Sc6 und Gegenspiel mit der Dame c4. Die Engine sieht Schwarz danach sogar leicht vorn (−1,2). Merke: Bevor du einen Bauern schlägst, nach Doppelangriffen der Dame suchen."
},
"db19bd71-b44b-11f1-a51b-ebd42201000f:26": {
"nr": 88,
"t": "Nach Tad1 schiebt Schwarz f4: Der Bauer greift die Dame g3 und den Läufer e3 gleichzeitig an (Bauerngabel). Die Dame muss weg, und fxe3 nimmt den Läufer. In der Variante holt Weiß später zwar Material zurück, aber die Engine sieht dich klar im Nachteil (+0,1 → −2,3). Besser Lg5: Der Läufer verlässt e3 und greift dabei den Springer e7 an. Merke: Stehen Dame und Läufer schräg nebeneinander vor einem gegnerischen Bauern, an eine Bauerngabel denken."
},
"e10c4c5a-e752-11f1-9085-ab301801000f:23": {
"nr": 89,
"t": "Sxg5 holt einen Bauern, aber der Springer ist nur von der Dame d8 gedeckt (über e7 und f6). Weiß schiebt das Schach Lb5+ ein: Nach Ke7 steht dein König genau auf dieser Diagonale und verdeckt die Dame, und Lxg5+ gewinnt den Springer (+1,2 → −3,5). Besser Sxc3: Erst tauschen, dann Lc5. Merke: Wenn eine Figur nur über eine lange Linie gedeckt ist, prüfen, ob ein Schach diese Linie zustellen kann."
},
"e15fd30f-d4a2-11f1-9b77-03eb4701000f:23": {
"nr": 90,
"t": "Dein Springer d4 wird von Le3 und Dc3 angegriffen und vom Bauern e5 und der Dame gedeckt. Nach Db6 rochiert Weiß lang, und der Turm d1 ist ein dritter Angreifer: Der Springer ist nicht mehr zu halten (+2,3 → −0,9). Besser Tc8: Der Turm greift die Dame c3 an, und nach Lxd4 Txc3 Lxc3 hast du Turm und Springer gegen Dame getauscht, also klar gewonnen. Merke: Angreifer und Verteidiger zählen, und dabei den nächsten Zug des Gegners mitdenken."
},
"e44cb173-a84f-11f1-856c-7c639201000f:26": {
"nr": 91,
"t": "Sf6+ gibt Schach, aber f6 wird von der Dame d8 und dem Läufer a1 (lange Diagonale) angegriffen und nur von deiner Dame gedeckt: Dxf6, und du hast eine Figur weniger (+5,9 → −2,9). Besser Dh5+: Ein Angriff mit Schach, ohne Material herzugeben. Merke: Ein Schach ist nur gut, wenn die schachgebende Figur nicht einfach geschlagen wird."
},
"e44cb173-a84f-11f1-856c-7c639201000f:44": {
"nr": 92,
"t": "Lf4 greift den Bauern d6 an, aber Schwarz tauscht mit Txd1+ die Türme, und danach steht deine Dame passiv auf d1, während die schwarze Dame aktiv wird (−0,2 → −2,5). Besser De4+: Erst kommt das Schach, nach Kf8 tauschst du selbst mit Txa1 Lxa1, und Lh6+ setzt den Angriff fort. Unsicher: Die Engine-Varianten zeigen keinen direkten Materialverlust, der Unterschied liegt in der Aktivität der Figuren. Merke: Mit Schach den Tausch selbst bestimmen, statt ihn dem Gegner zu überlassen."
},
"e582ce9f-d2b3-11f1-99a2-8f738e01000f:42": {
"nr": 93,
"t": "Das ist kein echter Fehler (+5,0 → +4,8): Sxh4 tauscht nur die Springer, und du stehst weiter klar auf Gewinn. De2 hätte etwas mehr Druck behalten. Merke: Hier gab es nichts zu lernen, du hast gut gespielt."
},
"e582ce9f-d2b3-11f1-99a2-8f738e01000f:46": {
"nr": 94,
"t": "Df2 nimmt deinem König das Fluchtfeld f2. Jetzt setzt Dh1 matt: Der Turm h8 deckt h1 über die offene h-Linie, und dein König kommt nicht weg, f2 ist von der eigenen Dame besetzt und g2 vom eigenen Bauern. Besser Dxb5: Du nimmst einen Bauern, und f2 bleibt frei. Merke: Vor jedem Zug prüfen, ob du deinem König das letzte Fluchtfeld nimmst."
},
"e6ab3246-ebd0-11f1-8a35-9f6b7c01000f:20": {
"nr": 95,
"t": "Lxe5 schlägt einen Bauern, aber e5 ist vom Bauern d6 gedeckt: dxe5, und du hast einen Läufer für einen Bauern gegeben (+0,3 → −3,8). Besser Lg3: Der Läufer geht aus dem Angriff. Merke: Mit einer Figur nie einen gedeckten Bauern schlagen, außer du hast etwas Konkretes danach."
},
"e6ab3246-ebd0-11f1-8a35-9f6b7c01000f:30": {
"nr": 96,
"t": "Schwarz drohte schon vorher Dxg2 matt: Die Dame d5 und der Läufer b7 stehen auf der langen Diagonale gegen g2, und g2 deckt nur dein König. Le2 tut nichts dagegen, Dxg2#. Besser e4: Der Bauer greift die Dame an und sperrt die Diagonale. Merke: Bei Dame und Läufer auf der langen Diagonale immer g2 (bzw. g7) im Blick behalten."
},
"ebf6e735-8f48-11f1-a6a3-48669c01000f:39": {
"nr": 97,
"t": "Kein großer Fehler, du bleibst klar vorn (+4,3). Nach Tab8 bietet Weiß mit Da5 den Damentausch an: Die Dame greift deine Dame a2 und den Springer a6 an, und nach dem Tausch ist dein Angriff auf den König e3 vorbei. Besser Tad8: Der Turm kommt auf die offene d-Linie, und der Angriff läuft weiter. Merke: Mit Angriff auf den gegnerischen König den Damentausch vermeiden."
},
"faab7306-d143-11f1-99a2-8f738e01000f:52": {
"nr": 98,
"t": "Der schwarze b-Bauer ist ein Freibauer. Kf2 tut nichts gegen ihn: Schwarz zieht b3, der Bauer läuft, und Ta2+ dringt in deine Stellung ein (−1,1 → −4,5). Besser f5: Du öffnest Linien gegen den schwarzen König und bekommst Gegenspiel, bevor der b-Bauer läuft. Das Material bleibt in beiden Varianten gleich. Merke: Gegen einen Freibauern entweder sofort blockieren oder sofort Gegenspiel suchen."
},
"faab7306-d143-11f1-99a2-8f738e01000f:60": {
"nr": 99,
"t": "Txa1 schlägt den Turm a1, aber der Bauer b2 schlägt zurück und wird dabei Dame (bxa1=D). Danach bist du laut Engine matt in 9. Besser fxe6: Du greifst den König an, und nach Txb1 exf7+ bekommst du Gegenspiel. Merke: Steht ein gegnerischer Bauer auf der vorletzten Reihe, prüfen, ob dein Schlag ihm das Umwandeln mit Schlag erlaubt."
},
"fb4a6f25-d7a9-11f1-9db9-d43d3b01000f:21": {
"nr": 100,
"t": "Deine Dame g5 stand der weißen Dame d2 auf der Diagonale gegenüber und wurde zusätzlich vom Springer f3 angegriffen. Dxd2+ hätte die Damen getauscht. cxd4 greift den Springer c3 an, aber Sxg5 nimmt deine Dame: Du bekommst zwei Springer dafür, die Dame ist aber mehr wert (−0,1 → −4,5). Merke: Ist die eigene Dame angegriffen, zuerst sie versorgen, dann Gegenangriff."
}
};
