// Phase H: Einzeltests fuer die strategische Stellungsanalyse (js/strategie.js und die Befunde in js/explain.js).
// Aufruf: node tests/strategie-unit.mjs  (Exit-Code 1 bei Fehler). Ohne Engine: echte Engine-Daten aus kontrolle-deep.json / gold-deep.json.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Board, Move } from "../js/pc.js";
import { pawnWeaknesses, outposts, badBishops, lines, center, kingSafety, passive, strategicFindings, track, quietEnd, STRAT_TAGS } from "../js/strategie.js";
import { explainFull, explainText, TIPS } from "../js/explain.js";
import { THEMES, withStrat, profile } from "../js/weakness.js";
import { account } from "../js/konto.js";

const here = path.dirname(fileURLToPath(import.meta.url));
let fail = 0, ok = 0;
const t = (name, cond, info = "") => { if (cond) ok++; else { fail++; console.log("FEHLER:", name, info); } };
const G = f => new Board(f).grid();
const keys = a => a.map(x => x.key);

// 1. Bauernstruktur
t("isolierter d-Bauer", keys(pawnWeaknesses(G("6k1/5ppp/8/8/3P4/8/PP3PPP/6K1 w - - 0 1"), true)).includes("iso:3"));
t("kein Isolani mit c-Bauer", !keys(pawnWeaknesses(G("6k1/5ppp/8/8/3P4/8/PPP2PPP/6K1 w - - 0 1"), true)).includes("iso:3"));
t("rueckstaendiger d6-Bauer", keys(pawnWeaknesses(G("6k1/pp3ppp/3p4/4p3/2P5/8/PP3PPP/6K1 b - - 0 1"), false)).includes("bw:3"));
t("nicht rueckstaendig mit c-Bauer daneben", !keys(pawnWeaknesses(G("6k1/pp3ppp/2pp4/4p3/2P5/8/PP3PPP/6K1 b - - 0 1"), false)).includes("bw:3"));
t("Doppelbauer", keys(pawnWeaknesses(G("6k1/5ppp/8/8/8/5P2/5PPP/6K1 w - - 0 1"), true)).includes("dbl:5"));
// 2. Vorposten
t("Vorposten Sd5", keys(outposts(G("6k1/pp3ppp/3p4/3N4/4P3/8/PP3PPP/6K1 b - - 0 1"), false)).includes("op:35"));
t("kein Vorposten, c-Bauer kann vertreiben", !outposts(G("6k1/ppp2ppp/3p4/3N4/4P3/8/PP3PPP/6K1 b - - 0 1"), false).length);
t("kein Vorposten ohne Bauerndeckung", !outposts(G("6k1/pp3ppp/3p4/3N4/8/8/PP3PPP/6K1 b - - 0 1"), false).length);
// 3. Schlechter Laeufer
t("schlechter Laeufer c1", badBishops(G("6k1/5ppp/4p3/3pP3/3P4/2P5/1P1N1PPP/2B3K1 w - - 0 1"), true).length === 1);
t("guter Laeufer (helle Felder)", !badBishops(G("6k1/5ppp/4p3/3pP3/3P4/2P5/1P1N1PPP/5BK1 w - - 0 1"), true).length);
// 4. Linien
t("offene d-Linie beim Gegner", keys(lines(G("6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1"), false)).includes("of:3"));
t("keine offene Linie, eigener Turm dagegen", !keys(lines(G("3r2k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 1"), false)).includes("of:3"));
t("Turm auf der 2. Reihe", keys(lines(G("6k1/1R3ppp/8/8/8/8/5PPP/6K1 b - - 0 1"), false)).includes("r7"));
// 5. Zentrum
t("Zentrum aufgegeben", center(G("6k1/pp3ppp/3p4/8/3PP3/8/PP3PPP/6K1 b - - 0 1"), false).length === 1);
t("Zentrum gehalten", !center(G("6k1/pp3ppp/8/3p4/3PP3/8/PP3PPP/6K1 b - - 0 1"), false).length);
// 6. Koenig
t("offene g-Linie vor dem Koenig", keys(kingSafety(G("6k1/5p1p/8/8/8/6R1/5PPP/3Q2K1 b - - 0 1"), false)).includes("kf:6"));
t("ohne Dame keine Koenigsgefahr", !kingSafety(G("6k1/5p1p/8/8/8/6R1/5PPP/6K1 b - - 0 1"), false).length);
// 7. Aktivitaet
t("eingesperrter Laeufer a7", passive(G("6k1/Bp3ppp/1Pp5/8/8/8/5PPP/6K1 w - - 0 1"), true).some(x => x.sq === 48));

// 8. Varianten verfolgen
{
  const tr = track(new Board().grid(), ["e2e4", "d7d5", "e4d5", "d8d5", "b1c3"]);
  t("Herkunft verfolgt (Bauer e2 -> d5 geschlagen)", tr.where.get(12) === null && tr.where.get(59) === 35 && tr.where.get(1) === 18);
  t("ruhiges Ende", quietEnd(tr) === 5);
}

// 9. Beleg-Regel (Gegenproben)
const K = JSON.parse(fs.readFileSync(path.join(here, "kontrolle.json"), "utf8")), KD = JSON.parse(fs.readFileSync(path.join(here, "kontrolle-deep.json"), "utf8")).deep;
const byId = id => K.find(x => x.id === id);
{
  const g = byId(1088), d = KD[1088], b = new Board(g.fen);
  const SF = strategicFindings(b.grid(), b.turn, [g.uci, ...d.q.pv], d.p.pv);
  t("#1088 exd4: isolierter d-Bauer belegt", SF.some(x => x.key === "iso:3"), JSON.stringify(SF.map(x => x.key)));
  t("Gegenprobe: gleiche Variante als beste -> kein Befund", !strategicFindings(b.grid(), b.turn, [g.uci, ...d.q.pv], [g.uci, ...d.q.pv]).length);
  t("Gegenprobe: zu kurze Variante -> kein Befund", !strategicFindings(b.grid(), b.turn, [g.uci, d.q.pv[0]], d.p.pv).length);
  const r = explainFull(b, Move.from_uci(g.uci), g.p, g.q, g.cls, true, d);
  t("#1088 Hauptursache Isolierter Bauer", r.tag === "Isolierter Bauer", r.tag);
  t("#1088 Text nennt Feld und Angreifer", /d4 isoliert/.test(r.why) && /Turm auf d1/.test(r.why), r.why);
  t("#1088 Tipp vorhanden", !!TIPS["Isolierter Bauer"] && r.tip.length > 20);
  const rb = explainFull(b, Move.from_uci(g.uci), g.p, g.q, "blunder", true, d);
  t("Gegenprobe: Patzer bekommt keinen Strategie-Befund", !(rb.findings || []).some(f => STRAT_TAGS.has(f.tag)), rb.tag);
  const r0 = explainFull(b, Move.from_uci(g.uci), g.p, g.q, g.cls, false, d);
  t("#1088 fremder Zug: dritte Person", /der schwarze Bauer auf d4/.test(r0.why), r0.why);
}
{
  const g = byId(1078), d = KD[1078], b = new Board(g.fen);
  const r = explainFull(b, Move.from_uci(g.uci), g.p, g.q, g.cls, true, d);
  t("#1078 a5: Vorposten b5", r.tag === "Vorposten für den Gegner" && /b5/.test(r.why), r.tag + " " + r.why);
  t("#1078 Variante gezeigt", /Sb5/.test(explainText(r)), explainText(r));
}
// 10. Alle Strategie-Tags haben einen Tipp
for (const tag of STRAT_TAGS) t(`Tipp fuer ${tag}`, !!TIPS[tag]);

// 11. H9: Strategie im Schwaechenprofil und Lernkonto
{
  t("Thema strat vorhanden", !!THEMES.strat && THEMES.strat[0] === "Dauerhafte Schwächen zugelassen");
  const th = { v: 3, errors: [{ ply: 5, me: true, loss: 0.15, themes: [], attack: false }, { ply: 8, me: false, loss: 0.12, themes: ["opening"], attack: false }, { ply: 11, me: true, loss: 0.4, themes: ["hang"], attack: true }],
    speed: { fast: [0, 0], slow: [0, 0] }, phases: { open: [0, 0], mid: [0, 0], end: [0, 0] } };
  const moves = []; moves[4] = { tag: "Isolierter Bauer" }; moves[7] = { tag: "Vorposten für den Gegner" }; moves[10] = { tag: "Figur eingestellt" };
  const w = withStrat(th, { moves });
  t("eigener Fehler mit Strategie-Befund bekommt strat", w.errors[0].themes.includes("strat") && w.errors[0].strat === "Isolierter Bauer");
  t("Gegnerfehler auch (Vergleich)", w.errors[1].themes.includes("strat") && w.errors[1].themes.includes("opening"));
  t("Materialfehler bleibt ohne strat", !w.errors[2].themes.includes("strat") && !w.errors[2].strat);
  t("Original unveraendert (nicht gespeichert)", !th.errors[0].themes.includes("strat"));
  t("doppelt anwenden fuegt nichts hinzu", withStrat(w, { moves }).errors[0].themes.filter(x => x === "strat").length === 1);
  t("ohne Analyse unveraendert", withStrat(th, null) === th && withStrat(th, { moves: [] }) === th);
  const P = profile([["g1", w], ["g2", w]], {}), st = P.themes.find(x => x.id === "strat");
  t("Profil zaehlt strat", st.count === 2 && st.opp === 1 && st.me === 1, JSON.stringify(st));
  t("Profil nennt die Befunde", st.kinds && st.kinds[0].tag === "Isolierter Bauer" && st.kinds[0].n === 2, JSON.stringify(st.kinds));
  const partien = Array.from({ length: 6 }, (_, i) => ({ gid: "g" + i, t: 1e9 + i * 86400, opp: "X" + i,
    errors: i % 2 ? [] : [{ ply: 21, themes: ["strat"], strat: i === 4 ? "Vorposten für den Gegner" : "Isolierter Bauer", loss: 0.15, attack: false }] }));
  const K = account({ partien, aufgaben: [], tests: [], lektionen: [], gruende: [], themen: THEMES, gruendeNamen: {}, konv: { partien: [], log: [], fehler: [] } });
  const ks = K.themes.find(x => x.id === "strat");
  t("Lernkonto hat strat mit Wert", ks && ks.score != null && ks.recurring, JSON.stringify(ks && ks.sources.games));
  t("Lernkonto-Tipp nennt die Befunde", ks.tips.some(x => /Isolierter Bauer 2-mal, Vorposten für den Gegner 1-mal/.test(x.text)), JSON.stringify(ks.tips));
}

console.log(`${ok} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
