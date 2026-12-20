// Einzeltests fuer js/explain.js. Aufruf: node tests/explain-unit.mjs  (Exit-Code 1 bei Fehler)
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Board, Move } from "../js/pc.js";
import { explainFull, explainText, TIPS, tipFor, FALLBACK_TAG, settle, kindOf } from "../js/explain.js";
import { isRelevant } from "../js/analysis.js";

const here = path.dirname(fileURLToPath(import.meta.url));
let fail = 0, ok = 0;
const t = (name, cond, info = "") => { if (cond) ok++; else { fail++; console.log("FEHLER:", name, info); } };
const ex = (fen, uci, p, q, cls) => explainFull(new Board(fen), Move.from_uci(uci), p, q, cls, true);

// 1. Jeder Tag, den explain.js erzeugen kann, hat einen eigenen Lerntipp
const src = fs.readFileSync(path.join(here, "../js/explain.js"), "utf8");
const tags = new Set();
for (const m of src.matchAll(/\b(?:R|RL|RP)\(\s*"([^"]+)"/g)) tags.add(m[1]);
for (const m of src.matchAll(/const T = \{([^}]+)\}/g)) for (const x of m[1].matchAll(/:\s*"([^"]+)"/g)) tags.add(x[1]);
// Tags, die ueber "a ? b : c" gewaehlt werden
for (const x of ["Grundreihenmatt verpasst", "Matt verpasst", "Grundreihenmatt", "Mattdrohung übersehen", "Rochade verpasst",
  "Entwicklung vernachlässigt", "Figur ungedeckt", "Figur hängen gelassen",
  // Phase 4 (ueber "a ? b : c" gewaehlt)
  "Überlastung zugelassen", "Ablenkung zugelassen", "Überlastung übersehen", "Ablenkung übersehen"]) tags.add(x);
for (const tag of tags) t(`Tipp fuer "${tag}" vorhanden`, !!TIPS[tag], "fehlt in TIPS");
t("mindestens 40 Tags gefunden", tags.size >= 40, tags.size);

// 2. Fallback-Tipp: "Kein grober Fehler" nie bei Fehler oder Patzer
for (const cls of ["mistake", "blunder", "miss"])
  for (let k = 0; k < 40; k++) {
    const tip = tipFor(FALLBACK_TAG, { cls, phase: "mid" }, "k" + k);
    t(`Fallback-Tipp bei ${cls}`, !/Kein grober Fehler/.test(tip), tip);
  }

// 3. Matt verpasst/uebersehen bekommt keinen Tipp fuer zugelassenes Matt
for (const tag of ["Matt übersehen", "Matt verpasst", "Grundreihenmatt verpasst"])
  for (let k = 0; k < 20; k++) {
    const tip = tipFor(tag, {}, "m" + k);
    t(`Matt-Tipp fuer ${tag}`, !/Schachs des Gegners|deinen König|deinem König/.test(tip), tip);
  }

// 4. Kein Endspiel-Tipp in der Eroeffnung / im Mittelspiel
for (const ph of ["open", "mid"])
  for (let k = 0; k < 20; k++) {
    const tip = tipFor("Bauer verloren", { phase: ph, piece: "der Bauer auf g4" }, "b" + k);
    t(`Bauer-verloren-Tipp in Phase ${ph}`, !/Endspiel entscheidet|im Endspiel oft/.test(tip), tip);
  }

// 5. Stellungen aus echten Partien (Regressionen)
// 5a. Se1? fesselt die Dame an den Koenig (vorher: "Tempo hergegeben ... Dame muss weichen")
{
  const r = ex("r4rk1/pb1qppbp/1p4p1/8/3P4/4BN2/PPQ2PPP/2KR3R w - - 2 16", "f3e1",
    { cp: -295, mate: null, pv: ["c1b1", "f8c8", "c2e2", "b7d5", "d1c1", "d7g4", "e2b5", "d5f3"] },
    { cp: -643, mate: null, pv: ["f8c8", "d4d5", "c8c2", "e1c2", "a8c8", "c1b1", "d7a4", "c2a3"] }, "mistake");
  // Phase 4: Die gefesselte Figur ist die Dame (Tc8 fesselt Dc2 an Kc1) -> eigenes Motiv "Damenfesselung"
  t("Se1: Fesselung erkannt", r.tag === "Damenfesselung zugelassen", r.tag);
  t("Se1: nicht 'muss weichen'", !/muss weichen/.test(explainText(r)));
}
// 5b. Dc1?? Dame war bedroht, wurde aber gerettet; verloren geht der Springer c3 (vorher: "drohte die Dame auf d1 zu schlagen")
{
  const r = ex("r7/pp2nk1p/4pN2/2bp4/8/P1N5/1qb2PPP/R2Q1RK1 w - - 1 19", "d1c1",
    { cp: 236, mate: null, pv: ["d1d2", "b2b3", "f6g4", "c2g6", "d2f4", "f7e8", "c3a4", "c5a3"] },
    { cp: -261, mate: null, pv: ["b2c3", "f6h7", "e7f5", "a1a2", "f5d4", "c1h6", "a8h8", "h6f4"] }, "blunder");
  t("Dc1: keine falsche Damen-Drohung", !/Dame auf d1/.test(explainText(r)), explainText(r));
}
// 5c. Patzer mit Stellungs-Ursache wird als unsicher gekennzeichnet
{
  const r = ex("r1bqk2r/p1pp1ppp/2p5/2b5/2B1n3/4B3/PPP2PPP/RN1Q1RK1 b kq - 3 8", "c8b7",
    { cp: -104, mate: null, pv: ["c5e3", "f2e3", "d7d5"] }, { cp: 154, mate: null, pv: ["b1d2", "d7d5", "d2e4", "c5e3", "f2e3"] }, "blunder");
  // Hier wird inzwischen eine Taktik erkannt; falls doch eine Stellungs-Ursache kommt, muss sie als unsicher markiert sein
  const soft = ["Tempo hergegeben", "Gegner wird aktiv", "Königsangriff zugelassen", FALLBACK_TAG];
  t("Patzer + Stellungs-Ursache: sure=false", !soft.includes(r.tag) || r.sure === false, JSON.stringify([r.tag, r.sure]));
}
// 5d. Bauer verloren im 12. Zug: kein Endspiel-Tipp
{
  const r = ex("rnbqk2r/2p3pp/p2p1p2/1p2p3/n1P5/PB1P1N2/3Q1PPP/R1B2RK1 w kq - 0 12", "g2g4",
    { cp: -24, mate: null, pv: ["c4b5"] }, { cp: -364, mate: null, pv: ["c8g4"] }, "blunder");
  t("g4: Bauer verloren", r.tag === "Bauer verloren", r.tag);
  t("g4: kein Endspiel-Tipp", !/Endspiel/.test(r.tip), r.tip);
}

// 6. Phase 2: Nachanalyse
{
  const b = new Board();
  // Ruhige Stellung: e4 d5 exd5 Dxd5 Sc3 -> nach Sc3 ruhig (5 Halbzuege); mit Grenze 4 nur bis d5 (2)
  const pv = ["e2e4", "d7d5", "e4d5", "d8d5", "b1c3"];
  t("settle: bis zur ruhigen Stellung", settle(b, pv, 20).length === 5, settle(b, pv, 20).length);
  t("settle: Grenze beachtet, Schlagfolge nicht halbiert", settle(b, pv, 4).length === 2, settle(b, pv, 4).length);
  t("settle: offener Schlag am Ende zaehlt nicht", settle(b, ["e2e4", "d7d5", "e4d5"], 20).length === 2);
  t("kindOf", kindOf("Figur ungedeckt") === "lost" && kindOf("Gabel übersehen") === "won" && kindOf("Tempo hergegeben") === "pos"
    && kindOf("Matt verpasst") === "matev" && kindOf("Mattdrohung übersehen") === "matez", "");
  t("Nachanalyse nur bei Fehler/Patzer/verpasst", isRelevant({ cls: "blunder", best: "e2e4" }) && isRelevant({ cls: "miss", best: "e2e4" })
    && !isRelevant({ cls: "inaccuracy", best: "e2e4" }) && !isRelevant({ cls: "mistake" }), "");
  // Ohne Nachanalyse bleibt alles wie bisher
  const fen = "rnbqk2r/2p3pp/p2p1p2/1p2p3/n1P5/PB1P1N2/3Q1PPP/R1B2RK1 w kq - 0 12";
  const P = { cp: -24, mate: null, pv: ["c4b5"] }, Q = { cp: -364, mate: null, pv: ["c8g4"] };
  const r0 = explainFull(new Board(fen), Move.from_uci("g2g4"), P, Q, "blunder", true);
  const r1 = explainFull(new Board(fen), Move.from_uci("g2g4"), P, Q, "blunder", true, null);
  t("deep=null aendert nichts", r0.tag === r1.tag && r0.why === r1.why, r1.tag);
  // Mit gespeicherter Nachanalyse (tests/gold-deep.json): Nullzug erkennt eine mehrzuegige Mattdrohung (#130)
  const gold = JSON.parse(fs.readFileSync(path.join(here, "gold.json"), "utf8"));
  const deep = JSON.parse(fs.readFileSync(path.join(here, "gold-deep.json"), "utf8")).deep;
  const g = gold.find(x => x.id === 130);
  const r = explainFull(new Board(g.fen), Move.from_uci(g.uci), g.p, g.q, g.cls, true, deep[130]);
  t("Nullzug: Mattdrohung schon vorher (#130)", /drohte schon vorher Matt mit/.test(r.why), r.why);
  // Kurze und lange Pruefung uneinig -> als unsicher gekennzeichnet (#11; bis Phase 2 war es #111: dort sind sich seit
  // Phase 3 beide einig, dass der Springer d4 ungedeckt ist, weil der Verlust-Zweig jetzt auch bei groesserem verpassten Gewinn laeuft)
  const g2 = gold.find(x => x.id === 11);
  const r2 = explainFull(new Board(g2.fen), Move.from_uci(g2.uci), g2.p, g2.q, g2.cls, true, deep[11]);
  t("Uneinig -> sure=false und Hinweis (#11)", r2.sure === false && /Unsicher:/.test(r2.why), JSON.stringify([r2.tag, r2.sure]));
  const g3 = gold.find(x => x.id === 111);
  const r3 = explainFull(new Board(g3.fen), Move.from_uci(g3.uci), g3.p, g3.q, g3.cls, true, deep[111]);
  t("Sd4 haengt: Figur ungedeckt (#111)", r3.tag === "Figur ungedeckt" && /Dxd4/.test(r3.why), r3.tag);
  // Gleiche Abtausche werden in der Variante nicht aufgezaehlt
  for (const x of gold) {
    if (!deep[x.id]) continue;
    const rr = explainFull(new Board(x.fen), Move.from_uci(x.uci), x.p, x.q, x.cls, true, deep[x.id]);
    const m = rr.why.match(/holst du (.*) und gibst (.*)\./);
    if (m) for (const n of ["Dame", "Turm"]) t(`#${x.id}: kein ${n} gegen ${n} in der Bilanz`, !(m[1].includes(n === "Dame" ? "die Dame" : "den Turm") && m[2].includes(n === "Dame" ? "die Dame" : "den Turm")), rr.why);
  }
}

// 7. Befund-System (Phase 3): Belege, Haupt- und Nebenursachen
{
  const gold = JSON.parse(fs.readFileSync(path.join(here, "gold.json"), "utf8"));
  const deep = JSON.parse(fs.readFileSync(path.join(here, "gold-deep.json"), "utf8")).deep;
  const MECH = /Gabel|Fesselung|Spieß|Abzug/;
  let checked = 0;
  for (const g of gold) {
    const d = ["mistake", "blunder", "miss"].includes(g.cls) ? deep[g.id] : null;
    const r = explainFull(new Board(g.fen), Move.from_uci(g.uci), g.p, g.q, g.cls, true, d);
    // jede Erklaerung: hoechstens 2 Nebenursachen, keine doppelt, keine bei Matt
    t(`#${g.id} hoechstens 2 Nebenursachen`, r.side.length <= 2, r.side.length);
    t(`#${g.id} Nebenursache nicht gleich Hauptursache`, !r.side.some(x => x.tag === r.tag), r.tag);
    if (/Matt|matt/.test(r.tag)) t(`#${g.id} keine Nebenursache bei Matt`, r.side.length === 0, JSON.stringify(r.side));
    // Gabel/Fesselung/Spiess/Abzug als Hauptursache nur mit Beleg (Ziel geht in der Variante wirklich verloren bzw. wird gewonnen)
    if (MECH.test(r.tag)) { checked++; t(`#${g.id} ${r.tag} belegt`, r.proof === true, JSON.stringify(r.pieces)); }
    // verworfene Behauptungen tauchen nicht im Text auf
    for (const f of r.dropped || []) if (MECH.test(f.tag)) t(`#${g.id} verworfene ${f.tag} nicht im Text`, !explainText(r).includes(f.why.slice(0, 40)), f.why);
  }
  t("Motiv-Hauptursachen geprueft", checked >= 10, checked);
  // #59: De6 "fesselt" den Turm f7, er geht aber nicht verloren -> weder als Ursache noch als "Schluessel" nennen
  const g = gold.find(x => x.id === 59);
  const r = explainFull(new Board(g.fen), Move.from_uci(g.uci), g.p, g.q, g.cls, true, deep[59]);
  t("#59 keine unbelegte Fesselung", !/fesselt/.test(explainText(r)), explainText(r));
  // #18: Bauernverlust erst spaet in der Variante -> Unsicher, der Angriffszug Sd4 als Nebenursache
  const g18 = gold.find(x => x.id === 18);
  const r18 = explainFull(new Board(g18.fen), Move.from_uci(g18.uci), g18.p, g18.q, g18.cls, true, deep[18]);
  t("#18 spaeter Verlust unsicher", r18.sure === false && /erst spät/.test(r18.why), r18.why);
  t("#18 Sd4 als Nebenursache", r18.side.some(x => /Sd4/.test(x.text)), JSON.stringify(r18.side));
}

// 8. Phase 4: neue Motive an gebauten Stellungen (Varianten von Hand, so wie die Engine sie liefern wuerde)
{
  const valid = (r, tag) => (r.findings || []).find(f => f.tag === tag && f.proof !== false);
  // Ueberlastung: Der Turm d8 deckt den Springer d5 und den Laeufer b8. Lxd5 Txd5, dann faellt b8.
  const r1 = ex("1b1r2k1/5ppp/8/3n4/2B5/8/5PPP/1R4K1 w - - 0 1", "g1f1",
    { cp: 600, mate: null, pv: ["c4d5", "d8d5", "b1b8", "d5d8", "b8d8"] }, { cp: 0, mate: null, pv: ["d5b6", "c4b3"] }, "blunder");
  const f1 = valid(r1, "Überlastung übersehen");
  t("Ueberlastung erkannt", !!f1, (r1.findings || []).map(f => f.tag).join(", "));
  t("Ueberlastung nennt Verteidiger und beide Ziele", f1 && /Turm auf d8/.test(f1.why) && /d5/.test(f1.why) && /b8/.test(f1.why), f1 && f1.why);
  // Ablenkung: Lb4 lockt die Dame e7 weg, danach faellt der Turm e5 (vorher war Txe5 nur ein Tausch)
  const r2 = ex("6k1/4qppp/8/4r3/8/8/3B1PPP/4R1K1 w - - 0 1", "g1f1",
    { cp: 300, mate: null, pv: ["d2b4", "e7b4", "e1e5", "h7h6"] }, { cp: 0, mate: null, pv: ["h7h6", "h2h3"] }, "blunder");
  const f2 = valid(r2, "Ablenkung übersehen");
  t("Ablenkung erkannt", !!f2, (r2.findings || []).map(f => f.tag).join(", "));
  t("Ablenkung keine Ueberlastung", !valid(r2, "Überlastung übersehen"));
  // Gegenprobe: gleicher Aufbau, aber in der Variante faellt der Turm nicht -> kein Befund
  const r2b = ex("6k1/4qppp/8/4r3/8/8/3B1PPP/4R1K1 w - - 0 1", "g1f1",
    { cp: 300, mate: null, pv: ["d2b4", "e7b4", "h2h3", "h7h6"] }, { cp: 0, mate: null, pv: ["h7h6", "h2h3"] }, "blunder");
  t("Ablenkung ohne Schlag nicht behauptet", !valid(r2b, "Ablenkung übersehen") && !valid(r2b, "Überlastung übersehen"));
  // Patt zugelassen: Db6 nimmt dem Koenig a8 alle Felder, ohne Schach
  const r3 = ex("k7/2K5/3Q4/8/8/8/8/8 w - - 0 1", "d6b6",
    { cp: 9999, mate: 1, pv: ["d6b8"] }, { cp: 0, mate: null, pv: [] }, "blunder");
  // Pruefung an 100 Partien (14.12.): Das Patt ist die Hauptsache (aus Gewinn wird Remis), das verpasste Matt die Nebenursache
  t("Patt ist Hauptursache", r3.tag === "Patt zugelassen", r3.tag);
  t("Matt verpasst als Nebenursache", r3.side.some(x => x.tag === "Matt verpasst"), JSON.stringify(r3.side));
  // Dauerschach zugelassen: Springer pendelt mit Schach (Stellung aus dem goldenen Satz, #228, ohne Nachanalyse)
  const r4 = ex("Qn3b1r/p2pkppp/8/5q2/8/2N5/PP1PNnPP/R1B1KB1R w KQ - 0 10", "h1g1",
    { cp: 978, mate: null, pv: ["c3d5", "e7d6", "a8b8", "d6d5"] }, { cp: 0, mate: null, pv: ["f2d3", "e1d1", "d3f2", "d1e1", "f2d3"] }, "blunder");
  t("Dauerschach erkannt", r4.tag === "Dauerschach zugelassen", r4.tag);
  // Kein Dauerschach, wenn die Bewertung nicht bei 0 liegt
  const r4b = ex("Qn3b1r/p2pkppp/8/5q2/8/2N5/PP1PNnPP/R1B1KB1R w KQ - 0 10", "h1g1",
    { cp: 978, mate: null, pv: ["c3d5", "e7d6", "a8b8", "d6d5"] }, { cp: 400, mate: null, pv: ["f2d3", "e1d1", "d3f2", "d1e1", "f2d3"] }, "blunder");
  t("Dauerschach nur bei Bewertung um 0", r4b.tag !== "Dauerschach zugelassen", r4b.tag);
}


// Phase B5: Bewertungs-Pruefung relativ (Bauernverlust in klar besserer Stellung) und Netto-Bilanz nach Zeitnaehe
{
  const K = JSON.parse(fs.readFileSync(path.join(here, "kontrolle.json"), "utf8"));
  const KD = JSON.parse(fs.readFileSync(path.join(here, "kontrolle-deep.json"), "utf8")).deep;
  const kx = id => { const g = K.find(x => x.id === id); return explainFull(new Board(g.fen), Move.from_uci(g.uci), g.p, g.q, g.cls, true, KD[id]); };
  // #1038 g5: Schwarz steht +5, nach g5 schlaegt Lxg5 den Bauern. Vorher "Rochade verpasst", jetzt der Bauernverlust,
  // und genannt wird der Bauer g5 (nicht der spaeter getauschte e4-Bauer)
  const a = kx(1038);
  t("#1038 Bauernverlust trotz klarer Ueberlegenheit erkannt", a.tag === "Bauer verloren", a.tag);
  t("#1038 nennt den Bauern g5", /g5/.test(a.why) && !/e4/.test(a.why), a.why);
  // #1042 Ke3: Txa2 holt den a-Bauern; der b3-Bauer faellt erst nach einem Rueckgewinn und wird mit ihm verrechnet
  const b2 = kx(1042);
  t("#1042 nennt den Bauern a2", b2.tag === "Bauer verloren" && /a2/.test(b2.why) && !/b3/.test(b2.why), b2.why);
  // Gegenprobe: Mit fast gleich starker Antwort ohne Materialverlust (altSafe) reicht der Bewertungsabfall nicht (#1102)
  const c = kx(1102);
  t("#1102 kein sicherer Materialbefund nur aus dem Bewertungsabfall", !(kindOf(c.tag) === "lost" && c.sure !== false), c.tag + " " + c.sure);
  // Nur ueber den Bewertungsabfall belegter Gewinn ist keine Nebenursache (#1045)
  const d = kx(1045);
  t("#1045 kein verpasster Gewinn als Nebenursache", !d.side.some(x => x.tag === "Materialgewinn verpasst"), JSON.stringify(d.side));
}

// Phase B5b: Material in einer fast gleich starken Nebenvariante statt unbelegtem Stellungstext
{
  const load = set => [JSON.parse(fs.readFileSync(path.join(here, set + ".json"), "utf8")), JSON.parse(fs.readFileSync(path.join(here, set + "-deep.json"), "utf8")).deep];
  const [G, GD] = load("gold"), [K, KD] = load("kontrolle");
  const run = (S, D, id) => { const g = S.find(x => x.id === id); return explainFull(new Board(g.fen), Move.from_uci(g.uci), g.p, g.q, g.cls, true, D[id]); };
  // #1100 Sd4: Hauptvariante h2+ holt nichts, die fast gleich starke Antwort Th8 holt den Laeufer h5 (vorher "Königsangriff zugelassen")
  const a = run(K, KD, 1100);
  t("#1100 Material aus Nebenvariante", kindOf(a.tag) === "lost" && /Th8/.test(a.why) && /Läufer h5/.test(a.why), a.tag + " " + a.why);
  t("#1100 als unsicher markiert, ohne Nebenursachen", a.sure === false && a.side.length === 0, JSON.stringify(a.side));
  // #182 Dd8: mit h4 faellt der Springer e2 (vorher "Schlagzug übersehen")
  const b = run(G, GD, 182);
  t("#182 Material aus Nebenvariante", b.tag === "Taktik des Gegners übersehen" && /Springer e2/.test(b.why), b.tag + " " + b.why);
  // #221: Ohne unbelegten Stellungstext bleibt die allgemeine Aussage (Nebenvariante ersetzt nur Stellungstexte)
  t("#221 bleibt allgemein", run(G, GD, 221).tag === FALLBACK_TAG, run(G, GD, 221).tag);
  // #250: Die beste Variante gewinnt selbst Material -> kein eigener Verlust aus der Nebenvariante
  t("#250 kein Nebenvarianten-Verlust bei Gewinn in der besten Variante", ["Königsstellung geschwächt", "Gewinn bleibt"].includes(run(G, GD, 250).tag), run(G, GD, 250).tag);
  // Ohne Nachanalyse (keine MultiPV) greift die Regel nie
  const g = G.find(x => x.id === 182);
  t("#182 ohne Nachanalyse unveraendert", !/Nebenvariante|fast so stark/.test(explainFull(new Board(g.fen), Move.from_uci(g.uci), g.p, g.q, g.cls, true, null).why));
}

// Tauschzuege (Philipp 14.12.): 1.d4 Sc6 2.Lf4 e5 3.dxe5 d6 4.e3 Sxe5 5.Lxe5 war "Entwicklung vernachlaessigt"
{
  const r = ex("r1bqkbnr/ppp2ppp/3p4/4n3/5B2/4P3/PPP2PPP/RN1QKBNR w KQkq - 0 5", "f4e5",
    { cp: 38, mate: null, pv: ["g1f3", "e5d7", "b1c3", "g8f6", "d1e2", "g7g6", "e3e4", "f8g7"] },
    { cp: -29, mate: null, pv: ["d6e5", "d1d8", "e8d8", "a2a4", "c7c6", "a4a5", "d8c7", "f1c4"] }, "inaccuracy");
  t("Lxe5: Laeuferpaar abgegeben", r.tag === "Läuferpaar abgegeben", r.tag);
  t("Lxe5: Damentausch genannt", /Damen getauscht \(6\. Dxd8\+ Kxd8\)/.test(r.why), r.why);
  t("Lxe5: keine Entwicklung", !/Entwicklung|entwickelt keine/.test(r.why) && !(r.side || []).some(x => /Entwicklung/.test(x.tag)), explainText(r));
  // Ohne Laeuferpaar (Lf1 fehlt): kein Laeuferpaar-Text, aber auch nicht "Entwicklung vernachlaessigt" fuer einen Schlagzug
  const r2 = ex("r1bqkbnr/ppp2ppp/3p4/4n3/5B2/4P3/PPP2PPP/RN1QK1NR w KQkq - 0 5", "f4e5",
    { cp: -475, mate: null, pv: ["b1c3", "f8e7", "d1e2", "e5g6", "e1c1", "a7a6", "h2h4", "h7h5"] },
    { cp: -542, mate: null, pv: ["d6e5", "d1d8", "e8d8", "b1c3", "c7c6", "f2f4", "e5f4", "e3f4"] }, "inaccuracy");
  t("Lxe5 ohne Paar: kein Laeuferpaar", r2.tag !== "Läuferpaar abgegeben", r2.tag);
  t("Lxe5 ohne Paar: keine Entwicklung", r2.tag !== "Entwicklung vernachlässigt" && r2.tag !== "Rochade verpasst", r2.tag);
}

// ---------- Pruefung an 100 Partien (14.12.): Klarheit der Texte ----------
{
  // Bilanz nennt Steine mit dem Feld, auf dem sie jetzt stehen (Springer f3, nicht g5, wo er spaeter geschlagen wird)
  const r1 = ex("r3kbr1/pp1n1p1p/4p2p/2ppP1q1/3P4/2N2NP1/PPPQ1P1P/2KR3R b q - 2 11", "c5d4",
    {"cp": 10, "mate": null, "pv": ["g5d2", "d1d2", "h6h5", "c1b1", "a8c8", "c3e2", "g8g4", "h2h3"]}, {"cp": 414, "mate": null, "pv": ["f3g5", "d4c3", "d2c3", "h6g5", "c1b1", "f8c5", "f2f4", "c5b6"]}, "miss");
  const x1 = explainText(r1);
  // Schritt 4 (80-%-Plan): mehr als zwei Steine -> ohne Felder, zusammengezaehlt
  t("Bilanz: kurz ohne Felder bei mehr als zwei Steinen", /verlierst du die Dame und bekommst nur zwei Springer/.test(x1) && !/Springer g5/.test(x1), x1);
  t("Bilanz: Material bleibt Material", r1.tag === "Figur eingestellt", r1.tag);
  // en passant wird erklaert (52.a4 bxa3+ mit Abzugsschach; 24.f4 exf3)
  const r2 = ex("8/6k1/6P1/K7/1p6/1PbB4/P1P5/8 w - - 1 52", "a2a4",
    {"cp": 571, "mate": null, "pv": ["a5a4", "g7f8", "a2a3", "b4a3", "a4a3", "f8e7", "a3a4", "e7e6"]}, {"cp": -605, "mate": null, "pv": ["b4a3", "a5b5", "a3a2", "d3f5", "a2a1q", "b5c4", "c3f6", "c4d3"]}, "blunder");
  t("en passant genannt (bxa3)", /bxa3\+ ist ein Schlag en passant/.test(r2.why), r2.why);
  const r3 = ex("2r1r1k1/1p2bppp/p7/4B3/1P2p3/2P1P3/5PPP/R2R2K1 w - - 2 24", "f2f4",
    {"cp": 23, "mate": null, "pv": ["e5d4", "e8d8"]}, {"cp": -97, "mate": null, "pv": ["e4f3"]}, "mistake");
  t("en passant genannt (exf3)", /exf3 ist ein Schlag en passant/.test(r3.why), r3.why);
  // Stellung bleibt klar gewonnen: kein erfundener Stellungsgrund
  const r4 = ex("4b3/6pk/7p/4N3/6p1/7P/3Q1P2/6K1 w - - 0 39", "h3g4",
    {"cp": 1013, "mate": null, "pv": ["d2d3", "h7g8"]}, {"cp": 519, "mate": null, "pv": ["e8g6", "d2d5", "g6c2", "e5g6", "c2a4", "f2f3", "a4e8", "g1g2"]}, "mistake");
  t("Gewinn bleibt", r4.tag === "Gewinn bleibt" && /Kein schwerer Fehler/.test(r4.why) && !/Lücke/.test(r4.why), r4.tag + " " + r4.why);
  t("Gewinn bleibt: Tipp", /einfachsten sicheren Weg/.test(r4.tip || ""), r4.tip);
}

// ---------- 80-%-Plan, Schritt 1: Mechanismus zuerst (Faelle aus tests/pruefung-100*.json, mit Nachanalyse) ----------
{
  const A = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "pruefung-100.json"), "utf8"));
  const B = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "pruefung-100b.json"), "utf8"));
  const run = (S, n) => { const g = S[n - 1]; return explainFull(new Board(g.fen), Move.from_uci(g.uci), g.p, g.q, g.cls, true, g.deep); };
  const a53 = run(A, 53);
  t("S1: Deckung aufgegeben trotz langer Variante (Kh2, Springer f3)", a53.tag === "Deckung aufgegeben" && /König auf g2 hat den Springer auf f3 gedeckt/.test(a53.why), a53.tag + " " + a53.why);
  const a57 = run(A, 57);
  t("S1: direkter Verlust vor indirekter Fesselung (Dh3, Turm b3)", a57.tag === "Deckung aufgegeben" && /Turm auf b3/.test(a57.why), a57.tag);
  const a88 = run(A, 88);
  t("S1: Mechanismus Bauerngabel genannt (f4)", /Gabel/.test(a88.why) && /Dame auf g3/.test(a88.why), a88.tag + " " + a88.why);
  const a86 = run(A, 86);
  t("S1: Fesselung bei zweizügiger Drohung genannt", /fesselt die Dame/.test(a86.why), a86.why);
  const a79 = run(A, 79);
  t("S1: gleicher Abtausch ist keine ungedeckte Figur (Lxf3)", !["Figur ungedeckt", "Figur hängen gelassen", "Figur eingestellt"].includes(a79.tag), a79.tag);
  const a21 = run(A, 21);
  t("S1: Schlagzug mit Verlust bleibt Schlechter Tausch (Dxf7)", a21.tag === "Schlechter Tausch", a21.tag);
  const b5 = run(B, 5);
  t("S1: Deckung aufgegeben im zweiten Gegenzug (c5, d6 fällt)", b5.tag === "Deckung aufgegeben" && /erst Sb5/.test(b5.why) && /Lxd6/.test(b5.why), b5.tag + " " + b5.why);
  const b20 = run(B, 20);
  t("S1: Drohung bestand schon vorher bleibt Hauptursache (Sf3, Läufer c1)", b20.tag === "Drohung übersehen", b20.tag);
  // Schritt 2 (Drohung nach der Antwort, Nachanalyse nul2) und Schritt 4 (Bilanz kurz)
  const a17 = run(A, 17);
  t("S2: Drohung nach der Antwort (Sb5 droht Sxd6+)", a17.tag === "Drohung zugelassen" && /droht Sxd6\+/.test(a17.why) && /Bauer auf d6/.test(a17.why), a17.tag + " " + a17.why);
  const a37 = run(A, 37);
  t("S2: keine Drohung nach einer schlagenden Antwort (Lxf3)", a37.tag !== "Drohung zugelassen", a37.tag);
  const a98 = run(A, 98);
  t("S2: Drohung statt Fallback (T4a7 droht Txc7)", a98.tag === "Drohung zugelassen" && /Turm auf c7/.test(a98.why), a98.tag);
  const a42 = run(A, 42);
  t("S4: Gabel mit drei Zielen sagt nicht 'beide'", /nicht alle retten/.test(a42.why) && !/beide/.test(a42.why), a42.why);
  const a13 = run(A, 13);
  // Phase J Hebel 1 (20.12.): statt der Bilanzliste der erste Zug der Widerlegung mit seinem Angriff und der Nettowert
  t("S4/J: Bilanz durch Anker-Zug ersetzt", /Der Gegner antwortet Sf5 und greift den Springer auf e7 und den Läufer auf d4 an \(Doppelangriff\)\. Unterm Strich verlierst du so etwa eine Figur\./.test(a13.why), a13.why);
  const a31 = run(A, 31), a62 = run(A, 62);
  t("J: Gewinn-Bilanz nennt den Angriff des besseren Zugs", /^Lg5 gewinnt Material: Der Zug greift die Dame auf d8 an\. Unterm Strich gewinnst du so etwa eine Figur\./.test(a31.why), a31.why);
  t("J: gefangene Figur im Anker-Zug", /h3 gewinnt Material: Der Zug greift den Springer auf g4 an; der Springer hat kein sicheres Feld mehr/.test(a62.why), a62.why);
  // Schritt 5: Folge aussprechen (Gewinn -> remis) und Dauerschach der kurzen Pruefung bei Bewertung 0
  const a2 = run(A, 2);
  t("S5: Endspiel-Folge genannt (Gewinn weg, remis)", /(Damit|Nach Lf5) ist der Gewinn weg/.test(a2.why) && /remis/.test(a2.why), a2.why);
  const a68 = run(A, 68);
  t("S5: Dauerschach statt spaeter Materialbilanz bei 0,0", a68.tag === "Dauerschach zugelassen", a68.tag);
  const a76 = run(A, 76);
  t("S5: Vorteil weg auch im Mittelspiel (ausgeglichen)", /Nach Tab8 ist der Vorteil weg/.test(a76.why), a76.why);
  // Phase J3: Mechanismus aus der Variante
  t("J3: Doppelangriff durch den König (Ke5 greift Lf5 und Sd6 an)", a2.tag === "Gabel zugelassen" && /König auf e5 greift den Läufer auf f5 und den Springer auf d6/.test(a2.why), a2.tag + " " + a2.why);
  t("J3: Nebenursache mit demselben Gegenzug entfällt", !(a2.side || []).some(x => /antwortet Ke5/.test(x.text)), JSON.stringify(a2.side));
  // Phase J6 (2. Schritt): Schach kostet die Rochade, sofort fallender Stein als Nebenursache, "weiter klar besser"
  const a27 = run(A, 27);
  t("J6: Schach mit Tempo kostet die Rochade (Dh4+, Kd1)", a27.tag === "Rochaderecht verloren" && /Dh4\+/.test(a27.why) && /nach d1 ausweichen/.test(a27.why), a27.tag + " " + a27.why);
  t("J6: Rochaderecht nicht als Nebenursache neben einer Gabel", !(run(A, 42).side || []).some(x => /ausweichen/.test(x.text)), JSON.stringify(run(A, 42).side));
  const a47 = run(A, 47);
  t("J6: sofort fallender Bauer als Nebenursache (Txc6)", (a47.side || []).some(x => /Bauer auf c6 ungedeckt: Txc6/.test(x.text)), JSON.stringify(a47.side));
  const a93 = run(A, 93);
  t("J6: weiter klar besser statt Stellungsgrund (Sxh4)", a93.tag === "Gewinn bleibt" && /weiter klar besser/.test(a93.why), a93.tag + " " + a93.why);
  const a72 = run(A, 72);
  const a4 = run(A, 4);
  t("J6: Freibauer als Folge des Bauernschlags (bxa5)", /Danach hat der Gegner auf a5 einen Freibauern/.test(a4.why), a4.why);
  const a77 = run(A, 77);
  t("J7: höchstens ein Unsicher-Satz", (a77.why.match(/Unsicher:/g) || []).length === 1, a77.why);
  const a69 = run(A, 69);
  t("J6: Schlag ohne Rückschlag heißt nicht 'tauscht ab' (gxf3)", /gxf3 schlägt den Springer auf f3/.test(a69.why) && !/tauscht/.test(a69.why), a69.why);
  const a16 = run(A, 16);
  t("J6: sofortiger Schlag vor Strategie-Text zur offenen Linie (Txd5)", a16.tag === "Bauer verloren" && /Bauer auf d5 ungedeckt: Txd5/.test(a16.why) && (a16.side || []).some(x => /d-Linie/.test(x.text)), a16.tag + " " + a16.why);
  const a74 = run(A, 74);
  t("J7: kein Eröffnungs-Hinweis neben einer konkreten Drohung (Sd2)", !(a74.side || []).some(x => /Rochade/.test(x.text)), JSON.stringify(a74.side));
  t("J6: konkreter Schlag bleibt, nur Einordnung dazu (Txg7)", a72.tag === "Schlagzug übersehen" && /Trotzdem stehst du danach weiter klar besser/.test(a72.why), a72.tag + " " + a72.why);
}
{
  // Phase J3: Mechanismen direkt an Stellungen aus Gold/Kontrolle (refuteCause)
  const { refuteCause } = await import("../js/mechanik.js");
  const { settle } = await import("../js/explain.js");
  const sets = { gold: [JSON.parse(fs.readFileSync(path.join(here, "gold.json"), "utf8")), JSON.parse(fs.readFileSync(path.join(here, "gold-deep.json"), "utf8")).deep],
    kontrolle: [JSON.parse(fs.readFileSync(path.join(here, "kontrolle.json"), "utf8")), JSON.parse(fs.readFileSync(path.join(here, "kontrolle-deep.json"), "utf8")).deep] };
  const rc = (set, id) => { const g = sets[set][0].find(x => x.id === id), d = sets[set][1][id]; const b = new Board(g.fen), m = Move.from_uci(g.uci), a = b.copy(false); a.push(m); return refuteCause(b, m, settle(a, d.q.pv)); };
  const g115 = rc("gold", 115);
  t("J3: Doppelangriff Sxc6 (Läufer e7, Turm b8)", g115 && g115.kind === "doppelangriff" && /Läufer auf e7 und den Turm auf b8/.test(g115.text), g115 && g115.text);
  const g209 = rc("gold", 209);
  t("J3: Linie geöffnet (Ke3 gibt die 2. Reihe frei, Txc2)", g209 && g209.kind === "linie" && /Turms auf g2/.test(g209.text), g209 && g209.text);
  const k1040 = rc("kontrolle", 1040);
  t("J3: Verteidiger abgetauscht (Dxd3 Txd3, dann Sxe4)", k1040 && k1040.kind === "verteidiger" && /tauscht mit Dxd3 Txd3 die Dame auf d3 ab, die den Bauern auf e4/.test(k1040.text), k1040 && k1040.text);
  const k1038 = rc("kontrolle", 1038);
  t("J3: Fällt zuerst der gezogene Stein, keine Deckungs-Erklärung für einen späteren", !k1038 || k1038.kind !== "deckung", k1038 && k1038.text);
  const k1026 = rc("kontrolle", 1026);
  t("J3: gefangene Figur (Läufer c5 nach b4)", k1026 && k1026.kind === "gefangen" && /Läufer auf c5 in der Falle/.test(k1026.text), k1026 && k1026.text);
}

console.log(`${ok} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
