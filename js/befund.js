// Befund-System (Phase 3)
// Die Erkennungsregeln in explain.js (collect) liefern Befunde statt fertiger Erklaerungen. Ein Befund:
//   tag, why, refute, label, better, tip, sure   Text-Bausteine wie bisher
//   kind    matev (Matt verpasst) | matez (Matt zugelassen) | remis (Dauerschach/Patt, Phase 4) | lost (Material verloren) | won (Gewinn verpasst) | pos (Stellung) | none
//   grp     Rang der Ursachen-Art: 0 Matt verpasst, 1 Matt zugelassen, 1.5 Remis zugelassen, 2/3 groesserer/kleinerer Materialanteil, 3.6 Remis verpasst, 5 Stellung, 9 Fallback
//   rank    Reihenfolge der Regel (bisherige Prioritaet, nur noch Gleichstand-Regel)
//   pieces  [[Typ, Feld]] die konkret behaupteten Steine (Gabelziele, gefesselte Figur, geschlagene Figur ...)
//   proof   true/false: Gehen diese Steine in der Engine-Variante wirklich netto verloren bzw. werden sie gewonnen?
//   mat     belegter Materialwert in Bauern, ply: Halbzug der Variante, in dem der belegte Verlust/Gewinn passiert
//   generic true: nur Materialbilanz, kein Mechanismus;  late: Verlust erst spaet in der Variante;  via: Befund betrifft die Gegnerantwort
// decide() waehlt daraus eine Hauptursache und hoechstens zwei Nebenursachen. Reine Logik ohne Brett.

import { STRAT_TAGS } from "./strategie.js";
// Stellungsbefunde, die als Nebenursache taugen (Phase H: strategische Befunde sind belegt und eigenstaendig) (eigenstaendig, nicht nur Beschreibung der Widerlegung)
const SIDE_POS = new Set(["Königsangriff zugelassen", "Königsstellung geschwächt", "Rochade verschenkt", "Rochade verpasst", "Dame zu früh", "Entwicklung vernachlässigt", "Läuferpaar abgegeben",
  "Opposition verloren", "Falsche Abwicklung", "Turm vor den Freibauern", ...STRAT_TAGS]);
// Stellungsbefunde, die beschreiben, wie der Gegner einen Verlust einleitet (nur neben einer reinen Materialbilanz sinnvoll)
const SIDE_HOW = new Set(["Tempo hergegeben", "Gegner wird aktiv", "Freibauer unterschätzt"]);
const MATERIAL = new Set(["lost", "won"]);
// Eroeffnungs-Befunde beschreiben dieselbe Sache (Entwicklung) -> hoechstens einer
const OPENING = new Set(["Rochade verpasst", "Dame zu früh", "Entwicklung vernachlässigt", "Entwicklungsrückstand"]);

// Erster Satz ohne Unsicher-Zusatz, fuer die Nebenursache
export function shortOf(f) {
  const t = (f.why || "").replace(/\s*Unsicher:.*$/, "").trim();
  const m = t.match(/^.*?[.!?](?=\s|$)/);
  return (m ? m[0] : t).replace(/\.?$/, ".");
}
const same = (a, b) => a[0] === b[0] && a[1] === b[1];
// Sind alle Steine von f schon in der Hauptursache enthalten? -> f ist dieselbe Sache oder deren Folge
const within = (f, main) => (f.pieces || []).length > 0 && f.pieces.every(x => (main.pieces || []).some(y => same(x, y)));

// Reihenfolge innerhalb derselben Ursachen-Art: belegter Mechanismus vor reiner Bilanz, dann mehr belegtes Material,
// dann der fruehere Zeitpunkt, zuletzt die bisherige Regel-Reihenfolge.
function better(a, b) {
  if (MATERIAL.has(a.kind) && a.kind === b.kind) {
    if (!!a.generic !== !!b.generic) return a.generic ? 1 : -1;
    if (a.generic) return a.rank - b.rank;
    // Schritt 1 (80-%-Plan): Der Stein, den der Gegner sofort schlaegt, erklaert den Zug direkt (Deckung weg, ungedeckt, eingestellt).
    // Das geht einer indirekten Erklaerung vor, auch wenn die laengere Variante dort mehr Material zaehlt.
    if (!!a.direct !== !!b.direct) return a.direct ? -1 : 1;
    if (!!a.late !== !!b.late) return a.late ? 1 : -1;
    const ma = a.mat ?? 0, mb = b.mat ?? 0;
    if (ma !== mb) return mb - ma;
    const pa = a.ply ?? 99, pb = b.ply ?? 99;
    if (pa !== pb) return pa - pb;
  }
  return a.rank - b.rank;
}

const THREAT = new Set(["Drohung übersehen", "Zweizügige Drohung übersehen"]);
const MECH = new Set(["Gabel zugelassen", "Fesselung zugelassen", "Damenfesselung zugelassen", "Spieß zugelassen", "Abzug zugelassen", "Figur gefangen", "Gefesselter Verteidiger", "Überlastung zugelassen", "Ablenkung zugelassen"]);
export function decide(F) {
  // 1. Belege pruefen: konkrete Behauptungen ohne Beleg in der Variante fallen weg
  const valid = F.filter(f => f.proof !== false);
  const dropped = F.filter(f => f.proof === false);
  if (!valid.length) return { ...F[F.length - 1], side: [], findings: F, dropped };
  // 2. Hauptursache: wichtigste Ursachen-Art (grp), darin der beste Beleg
  const g0 = Math.min(...valid.map(f => f.grp));
  let main = valid.filter(f => f.grp === g0).sort(better)[0];
  // Phase B5b: Material aus einer Nebenvariante (alt) ersetzt nur einen unbelegten Stellungstext. Gibt es keinen,
  // bleibt die allgemeine Aussage (Bewertung faellt, kein sicheres Motiv): Die Hauptvariante holt das Material ja nicht.
  if (main.alt && !valid.some(f => f.kind === "pos")) main = valid.find(f => f.kind === "none") || main;
  // 3. Folgen und Nebenursachen
  const side = [], folgen = [];
  // Bei Matt und Remis (Dauerschach/Patt) gibt es keine Nebenursachen: alles andere in der Variante ist Folge
  // Phase B5b: Neben einer unsicheren Nebenvarianten-Ursache keine Nebenursachen (sie beschreiben die Hauptvariante, nicht diese)
  if (main.grp > 1 && !main.alt && main.kind !== "matev" && main.kind !== "matez" && main.kind !== "remis" && main.kind !== "none") {
    const cand = [];
    for (const f of valid) {
      if (f === main || f.kind === "none" || f.tag === main.tag) continue;
      if (f.kind === main.kind && MATERIAL.has(f.kind)) {
        // gleiche Art: nur wenn es andere Steine betrifft (sonst dieselbe Sache oder eine Folge)
        if (f.generic || within(f, main) || !f.mat) { folgen.push(f); continue; }
        // Nebenursache nur, wenn es ein eigener, frueherer Schlag ist; derselbe Zug oder ein spaeterer ist Teil bzw. Folge der Hauptursache
        if (main.ply === null || main.ply === undefined || f.ply === null || f.ply === undefined || f.ply >= main.ply) { folgen.push(f); continue; }
        cand.push([f, 10 + f.mat]);
      } else if (MATERIAL.has(f.kind)) {
        // andere Materialart (verloren <-> verpasst): nur mit Beleg in der Variante (genannte Steine fallen wirklich),
        // mindestens ein Bauer, nicht erst spaet und nicht selbst unsicher
        // Phase B5: nicht, wenn der Gewinn nur ueber den Bewertungsabfall bestaetigt ist (relOnly)
        if (f.proof === true && (f.mat ?? 0) >= 1 && !f.late && f.sure !== false && !f.relOnly) cand.push([f, 20 + f.mat]);
        else folgen.push(f);
      } else if (f.kind === "remis") {
        // Phase 4: verpasstes Dauerschach/Patt neben einem Materialverlust ist ein eigener Punkt (Rettung war moeglich)
        if (f.grp > 2 && f.sure !== false) cand.push([f, 15]);
        else folgen.push(f);
      } else if (f.kind === "pos") {
        // Koenigsangriff in der Widerlegung ist nur neben einem eigenen Verlust oder Stellungsfehler eine Ursache,
        // neben einem verpassten Gewinn beschreibt er nur, was danach passiert
        // Befunde, die nur den besseren Zug beschreiben, stehen schon unter "Besser war"
        if (f.viaBest || (f.tag === "Königsangriff zugelassen" && main.kind === "won")) folgen.push(f);
        // Phase J7: Eroeffnungs-Hinweise ("Rochade verpasst", "entwickelt keine neue Figur") neben einem konkreten Materialbefund
        // lenken nur ab (Pruefung Satz A #22, #74, #78)
        else if (OPENING.has(f.tag) && (MATERIAL.has(main.kind) || main.tag === "Drohung zugelassen")) folgen.push(f);
        else if (SIDE_POS.has(f.tag)) cand.push([f, 5]);
        else if (SIDE_HOW.has(f.tag) && main.generic) cand.push([f, 6]);
        else folgen.push(f);
      }
    }
    cand.sort((x, y) => y[1] - x[1] || x[0].rank - y[0].rank);
    for (const [f] of cand) {
      if (side.length >= 2) break;
      // je Art nur eine Nebenursache (zwei Saetze ueber denselben verpassten Gewinn waeren doppelt)
      if (side.some(x => x.tag === f.tag || (x.kind === f.kind && MATERIAL.has(f.kind)) || (SIDE_HOW.has(x.tag) && SIDE_HOW.has(f.tag)) || (OPENING.has(x.tag) && OPENING.has(f.tag)) || (main.tag === "Entwicklungsrückstand" && OPENING.has(f.tag)))) continue;
      side.push({ tag: f.tag, kind: f.kind, text: shortOf(f) });
    }
  }
  // Phase 4: Neben einem verpassten Matt ist ein zugelassenes Patt/Dauerschach kein Folgefehler, sondern der Grund, warum der Zug so schlecht ist
  // Schritt 1 (80-%-Plan): "Drohung übersehen" sagt, DASS etwas drohte. Gibt es fuer dieselbe Sache einen belegten Mechanismus
  // (Gabel, Fesselung, gefangene Figur ...), kommt dessen erster Satz dazu, damit man versteht, WARUM der Stein faellt.
  if (THREAT.has(main.tag)) {
    const mech = valid.find(f => MECH.has(f.tag) && f.proof === true && f !== main);
    if (mech) main = { ...main, why: `${main.why.replace(/\.?$/, ".")} ${shortOf(mech)}`.replace(/\.$/, ""), mech: mech.tag };
  }
  // Pruefung 100 Partien (14.12.): Fuehrt der Zug sofort ins Patt bzw. Dauerschach, ist das die Hauptsache (aus Gewinn wird Remis);
  // das verpasste Matt steht dann als Nebenursache. Vorher stand das Patt nur unter "Außerdem".
  if (main.kind === "matev") {
    const rz = valid.find(f => f.kind === "remis" && /zugelassen/.test(f.tag));
    if (rz) return { ...rz, better: rz.better || main.better, side: [{ tag: main.tag, kind: main.kind, text: shortOf(main) }], findings: F, dropped, folgen: folgen.map(f => f.tag) };
  }
  return { ...main, side, findings: F, dropped, folgen: folgen.map(f => f.tag) };
}
