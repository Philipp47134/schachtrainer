// Phase H: Einzeltests fuer die strategische Stellungsanalyse (js/strategie.js und die Befunde in js/explain.js).
// Aufruf: node tests/strategie-unit.mjs  (Exit-Code 1 bei Fehler). Ohne Engine: echte Engine-Daten aus kontrolle-deep.json / gold-deep.json.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Board, Move } from "../js/pc.js";
import { pawnWeaknesses, outposts, badBishops, lines, center, kingSafety, passive, strategicFindings, track, quietEnd, STRAT_TAGS, coordination, planOf, planText, bishopPair, passers, devLag, space } from "../js/strategie.js";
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

// H10: Koordination des Gegners (Schwerfiguren hintereinander) und Plan der besten Variante
{
  // Schwarz: Te8 + De7 auf der e-Linie ohne schwarzen e-Bauern, vorn steht der weisse Bauer e3
  const c1 = coordination(G("4r1k1/p3qp1p/1p4p1/2p5/5P2/2PRP1P1/P1Q4P/1KN5 w - - 0 1"), true);
  t("Verdopplung e-Linie erkannt", c1.length === 1 && c1[0].key === "hv:4" && c1[0].tgt === 20, JSON.stringify(c1));
  t("keine Verdopplung mit eigenem Bauern der Figuren auf der Linie", !coordination(G("4r1k1/p3qp1p/1p2p1p1/2p5/5P2/2PRP1P1/P1Q4P/1KN5 w - - 0 1"), true).length);
  t("keine Verdopplung, wenn etwas dazwischen steht", !coordination(G("4r1k1/p3np1p/1p4p1/2p1q3/5P2/2PRP1P1/P1Q4P/1KN5 w - - 0 1"), true).length);
  t("keine Verdopplung ohne Ziel auf der Linie", !coordination(G("4r1k1/p3qp1p/1p4p1/2p5/5P2/2PR2P1/P1Q4P/1KN5 w - - 0 1"), true).length);
  t("Tipp fuer Verdopplung zugelassen", !!TIPS["Verdopplung zugelassen"]);
  // Echte Partie (import_analysis3, Zug 27...): Sxf4 statt Tb8 mit Tg8-b8-b2 in die 2. Reihe
  const fen = "6r1/p4k1p/8/2Pn4/r4P2/PN2p1P1/7P/R4RK1 b - - 1 27", b = new Board(fen);
  const pl = planOf(b.grid(), false, "g8b8 b3c1 a4d4 g1g2 d4d2 g2f3 b8b2 f1e1".split(" "), "d5f4 f1f3 f7e7 f3e3 e7d7 a1d1 d7c8 d1d4".split(" "));
  t("Plan Tg8-b8-b2 gefunden", pl && pl.art === "r7" && planText(pl) === "mit dem Plan Tg8–b8–b2: Der Turm kommt in die zweite Reihe des Gegners (b2)", pl && planText(pl));
  // Echte Partie (import_analysis, Zug 12...): Dd7 statt Sd7 mit Sf6-d7-c5 auf den Vorposten
  const b2 = new Board("r2q1rk1/pbp1nppp/1p1p1n2/3Pp1B1/2B1P3/P1P2N2/2P1QPPP/R4RK1 b - - 2 12");
  const p2 = planOf(b2.grid(), false, "f6d7 a1e1 h7h6 g5h4 d7c5 c4d3 b7c8 f3d2".split(" "), "d8d7 f3h4 g8h8 g5f6 g7f6 e2f3 f6f5".split(" "));
  t("Plan Sf6-d7-c5 gefunden", p2 && p2.art === "op" && /Sf6–d7–c5: Der Springer kommt auf den Vorposten c5/.test(planText(p2)), p2 && planText(p2));
  // Gegenproben: Partiezug wird sofort getauscht (Turmtausch ins Bauernendspiel) -> kein Plan; Figur kehrt auf ihr Feld zurueck -> kein Plan
  const b3 = new Board("4k3/8/1r5R/5P1K/7P/8/8/8 b - - 0 56");
  t("kein Plan bei sofortigem Tausch", !planOf(b3.grid(), false, "b6b4 h5g6 e8d7 g6f6 b4e4 h6h7 d7c6".split(" "), "b6h6 h5h6 e8f7 h6g5 f7e7 g5g6 e7f8 h4h5 f8e7".split(" ")));
  const b4 = new Board("3r2k1/3r1pp1/7p/1N2p3/1R1Pb3/1P6/P5PP/3R2K1 b - - 0 27");
  t("kein Plan, wenn die Figur zurueckkehrt", !planOf(b4.grid(), false, "f7f5 a2a4 e4a8 b4c4 a8d5 c4c3 d5e4 d4d5".split(" "), "e5d4 b4d4 e4f5 d4d7 f5d7 a2a4 g8f8 b3b4 f8e7".split(" ")));
  // Ganze Erklaerung an echten Engine-Daten (gold #149): Verdopplung als Hauptursache mit Variante
  const gold = JSON.parse(fs.readFileSync(path.join(here, "gold.json"), "utf8")), gd = JSON.parse(fs.readFileSync(path.join(here, "gold-deep.json"), "utf8")).deep;
  const x = gold.find(y => y.id === 149), r = explainFull(new Board(x.fen), Move.from_uci(x.uci), x.p, x.q, x.cls, true, gd[149]);
  t("#149 Verdopplung zugelassen", r.tag === "Verdopplung zugelassen" && /Dame auf e7 und den Turm auf e8/.test(r.why) && /Bauern auf e3/.test(r.why), r.tag + ": " + r.why);
}

// Phase GM: Grossmeister-Faktoren (Laeuferpaar, Freibauer im Mittelspiel, Entwicklungsrueckstand, Raum)
{
  t("Laeuferpaar beim Gegner", keys(bishopPair(G("r2qk2r/ppp2ppp/2nb4/4p3/4P1b1/2N2N2/PPP2PPP/R2QK2R w KQkq - 0 1"), true)).includes("lp"));
  t("kein Laeuferpaar-Befund, wenn beide es haben", !bishopPair(G("r2qk2r/ppp2ppp/2nb4/4p3/2B1P1b1/2N1BN2/PPP2PPP/R2QK2R w KQkq - 0 1"), true).length);
  t("kein Laeuferpaar mit zwei gleichfarbigen Laeufern", !bishopPair(G("r2qk2r/ppp2ppp/2n1b3/4p3/4P1b1/2N2N2/PPP2PPP/R2QK2R w KQkq - 0 1"), true).length);
  t("Freibauer e4 gedeckt (Mittelspiel)", keys(passers(G("r1b2rk1/pp4b1/8/5p2/2P1pP2/3B2QP/q5P1/3R1RK1 w - - 0 1"), true)).includes("fp:4"));
  t("kein Freibauer, wenn ein Bauer davor steht", !passers(G("r1b2rk1/pp4b1/8/4pp2/2P1P3/3B2QP/q5P1/3R1RK1 w - - 0 1"), true).length);
  t("kein Freibauer-Befund im Endspiel", !passers(G("6k1/8/8/5p2/4pP2/8/6P1/6K1 w - - 0 1"), true).length);
  t("Entwicklungsrueckstand", devLag(G("rnbqkb1r/pppppppp/8/8/2B1P3/2N2N2/PPPP1PPP/R1BQ1RK1 b kq - 0 1"), false).length === 1);
  t("kein Entwicklungsrueckstand bei einem Schritt", !devLag(G("r1bqkb1r/pppppppp/2n5/8/2B1P3/2N2N2/PPPP1PPP/R1BQK2R b KQkq - 0 1"), false).length);
  const sp = space(G("r1bqkbnr/pppp1ppp/8/3PP3/8/2N2N2/PPP2PPP/R1BQKB1R b KQkq - 0 1"), false);
  t("Raumnachteil d5/e5", sp.length === 1 && sp[0].ctl.length === 4, JSON.stringify(sp));
  t("kein Raumnachteil mit eigenem Bauern in der gegnerischen Haelfte", !space(G("r1bqkbnr/ppp2ppp/8/3PPp2/4p3/2N2N2/PPP2PPP/R1BQKB1R b KQkq - 0 1"), false).length);
  for (const tag of ["Läuferpaar abgegeben", "Freibauer für den Gegner", "Entwicklungsrückstand", "Raumnachteil"]) t(`GM-Tag ${tag} in STRAT_TAGS`, STRAT_TAGS.has(tag));

  // Echte Engine-Daten (tests/gm-faelle.json)
  const F = JSON.parse(fs.readFileSync(path.join(here, "gm-faelle.json"), "utf8")), by = k => F.find(x => x.src.startsWith(k));
  const exF = (x, own = true, cls = x.cls) => explainFull(new Board(x.fen), Move.from_uci(x.uci), x.p, x.q, cls, own);
  // Philipps Partie: 5.Lxe5 war als "Entwicklung vernachlaessigt" erklaert
  const ph = by("Philipp"), rp = exF(ph);
  t("5.Lxe5: Laeuferpaar abgegeben", rp.tag === "Läuferpaar abgegeben", rp.tag);
  t("5.Lxe5: Text nennt den Tausch", /^Mit Lxe5 gibst du deinen Läufer für einen Springer her\. Danach hat der Gegner das Läuferpaar \(am Ende der Variante Läufer auf c8 und f8\)/.test(rp.why), rp.why);
  t("5.Lxe5: nicht mehr Entwicklung vernachlaessigt", !/Entwicklung/.test(explainText(rp)), explainText(rp));
  const rpo = exF(ph, false);
  t("5.Lxe5 aus Sicht des Gegners", /^Mit Lxe5 gibt Weiß den weißen Läufer für einen Springer her\. Danach hat Schwarz das Läuferpaar/.test(rpo.why) && /Weiß nur noch einen Läufer/.test(rpo.why), rpo.why);
  const rpb = exF(ph, true, "blunder");
  t("5.Lxe5 als Patzer: kein GM-Befund (nur die einfache Tauschregel)", !/am Ende der Variante Läufer auf/.test(rpb.why), rpb.why);
  t("5.Lxe5: Damentausch genannt", /Damen getauscht \(6\. Dxd8\+ Kxd8\)/.test(rp.why), rp.why);
  const r1 = exF(by("05bf730e"));
  t("Lxc6 (Spanisch): Laeuferpaar abgegeben", r1.tag === "Läuferpaar abgegeben" && /^Mit Lxc6 gibst du/.test(r1.why), r1.tag + ": " + r1.why);
  const r2 = exF(by("00b34e13"));
  t("Ld7?: Springer schlaegt den Laeufer", r2.tag === "Läuferpaar abgegeben" && /schlägt der Gegner deinen Läufer auf d7 mit dem Springer/.test(r2.why), r2.why);
  const r3 = exF(by("a38f2299"));
  t("Gegenprobe +4,7: kein Laeuferpaar", r3.tag !== "Läuferpaar abgegeben", r3.tag);
  const r4 = exF(by("16bc998d"));
  t("f4?: Freibauer e4", r4.tag === "Freibauer für den Gegner" && /Freibauern auf e4, gedeckt von einem Bauern/.test(r4.why), r4.tag + ": " + r4.why);
  const r5 = exF(by("c87fc69c"));
  t("Sc6? (Sb4-c6 zurueck): Entwicklungsrueckstand", r5.tag === "Entwicklungsrückstand" && /Sb8, Sg8 und Lc8/.test(r5.why), r5.tag + ": " + r5.why);
  t("Sc6?: Raumnachteil als Nebenursache", (r5.side || []).some(s => s.tag === "Raumnachteil"), JSON.stringify(r5.side));
  t("Sc6?: Entwicklung vernachlaessigt nicht doppelt", !(r5.side || []).some(s => s.tag === "Entwicklung vernachlässigt"), JSON.stringify(r5.side));
  const r6 = exF(by("9f53ce34"));
  t("Ld7?: Raumnachteil c5/d6", r6.tag === "Raumnachteil" && /Bauern auf c5 und d6/.test(r6.why) && !/Felder[^.]*d6/.test(r6.why), r6.tag + ": " + r6.why);
}

console.log(`${ok} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
