// Einzeltests für js/ereignis.js (konkrete Ereignisse in einer Variante, Phase J Stellungsfehler)
import { Board } from "../js/pc.js";
import { events, eventText } from "../js/ereignis.js";
let ok = 0, bad = 0;
const check = (name, cond, info = "") => { if (cond) ok++; else { bad++; console.log("FEHLER:", name, info); } };

// A#29: 4. Sxe5 Sxe5 5. d4 greift Läufer c5 und Springer e5 an (Gabel), der Läufer weicht aus
{
  const b = new Board("r1bqk1nr/pppp1ppp/2n5/2b1p3/4P3/3P1N2/PPP2PPP/RNBQKB1R w KQkq - 3 4");
  const ev = events(b, ["f3e5", "c6e5", "d3d4", "c5b4", "c2c3", "b4d6"], true, 3);
  const t = ev.find(x => x.kind === "tempo");
  check("Gabel d4 erkannt", t && t.san === "d4" && t.others.length === 1, JSON.stringify(ev));
  check("Gabel-Text", t && /Läufer auf c5 und den gegnerischen Springer auf e5 gleichzeitig an \(Gabel\)/.test(eventText(t, false)), t && eventText(t, false));
}
// Schach kostet die Rochade: 1. e4 e5 2. Lc4 Sf6 3. Lxf7+?? ist ein Schlag (zählt nicht); 3. Df3 ... einfacher: Läuferschach, König muss ziehen
{
  const b = new Board("rnbqk2r/pppp1ppp/5n2/2b1p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 4 4");
  const ev = events(b, ["d2d3", "c5f2", "e1f2"], false, 3);   // Lxf2+ ist ein Schlag: kein Ereignis "koenig"
  check("Schlag mit Schach ist kein Königsereignis", !ev.some(x => x.kind === "koenig"), JSON.stringify(ev));
  const b2 = new Board("rnbqk1nr/pppp1ppp/8/4p3/1b2P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3");
  const ev2 = events(b2, ["f1b5", "c7c6", "b5c6"], true, 1);
  check("ohne Schach kein Königsereignis", !ev2.some(x => x.kind === "koenig"));
  const b3 = new Board("rnbqkbnr/pppp1ppp/8/4p3/4P3/3P1N2/PPP2PPP/RNBQKB1R b KQkq - 0 3");
  const ev3 = events(b3, ["f8b4", "e1e2"], false, 2);
  const k = ev3.find(x => x.kind === "koenig");
  check("Schach treibt den König, Rochaderecht weg", k && k.lost && k.to === 12, JSON.stringify(ev3));
  check("Königstext", k && eventText(k, true) === "Lb4+ gibt Schach, dein König geht nach e2 und verliert das Rochaderecht", k && eventText(k, true));
}
// Angriff mit Tempo nur, wenn die angegriffene Figur danach wirklich ausweicht (nicht schlägt)
{
  const b = new Board("rnbqkb1r/pppppppp/5n2/8/4P3/2N5/PPPP1PPP/R1BQKBNR b KQkq - 2 2");
  const ev = events(b, ["e7e5", "g1f3", "f8b4", "a2a3"], false, 4);
  check("kein Tempo ohne Ausweichen", !ev.some(x => x.kind === "tempo"), JSON.stringify(ev));
}
console.log(`${ok} bestanden, ${bad} fehlgeschlagen`);
if (bad) process.exit(1);
