// Phase J (Philipp 15.12. „1+2“): Automatischer Prüfer. Prüft jede Erklärung gegen die Stockfish-16-Varianten (Feld sf:
// b = vor dem Zug, a = nach dem Zug, je MultiPV 2), ohne die Texte von Hand zu lesen.
// Aufruf: node tests/werkzeuge/pruefer.mjs <daten.json> [--liste] [--json out.json] [--hand stufe]
//   daten.json: tests/werkzeuge/pruefer-daten.mjs oder ein Prüfsatz mit Feld sf.
//   --hand stufe: vergleicht das Urteil mit der Handbewertung (stufen[stufe]) zur Eichung.
// Urteile:
//   bestätigt   konkrete Aussage (Material verloren/verpasst, Matt, Remis) stimmt mit Stockfish überein
//   teilweise   genannter Stein fällt auch bei Stockfish, aber der Unterschied zum besseren Zug ist kleiner als ein Bauer
//   widerlegt   genannter Stein fällt bei Stockfish nicht (bzw. Matt/Remis stimmt nicht)
//   übersehen   Stellungstext oder Rückfalltext, obwohl Stockfish einen Materialunterschied von mindestens 2 zeigt
//   stellung    Stellungstext ohne Materialunterschied bei Stockfish (nicht automatisch prüfbar)
//   allgemein   Rückfalltext ohne Materialunterschied
// Mit Feld sf11 (tests/werkzeuge/stellung-daten.mjs) wird "stellung" geteilt: stellung+ = der zum Text passende Bewertungsteil von
// Stockfish 11 (Königssicherheit, Mobilität, Bauern ...) ist nach dem Partiezug mindestens 0,3 Bauern schlechter, stellung- = nicht.
// Eichung A/B (Stand EXPLAIN_VERSION 23): stellung- war von Hand nie R (0 von 15), stellung+ 7 von 18.
import fs from "fs";
import { Board, Move } from "../../js/pc.js";
import { explainFull, explainText, settle, kindOf, proofOf, FALLBACK_TAG, _pruef } from "../../js/explain.js";

const args = process.argv.slice(2);
const file = args[0], flag = k => args.includes(k), val = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const data = JSON.parse(fs.readFileSync(file, "utf8"));
const N = 13;
// Stellungstexte -> Bewertungsteile von Stockfish 11, die den Text stützen
const TERM_OF = {
  "King safety": ["Königsangriff zugelassen", "Königsangriff vorbereitet", "Königsstellung geschwächt", "Offene Linie vor dem König", "Rochaderecht verloren", "Rochade verschenkt", "Rochade verpasst",
    "Offene Linie abgegeben", "Verdopplung zugelassen", "Entwicklung vernachlässigt", "Drohung zugelassen", "Angriff verpasst", "Initiative verpasst"],
  Mobility: ["Figur nicht verbessert", "Figur passiv", "Gegner wird aktiv", "Figur ins Abseits", "Entwicklung vernachlässigt", "Entwicklungsrückstand", "Tempo hergegeben", "Dame zu früh",
    "Figur zurückgezogen", "Initiative verpasst", "König nicht aktiviert", "Zentrum vernachlässigt", "Zentrum aufgegeben", "Angriff verpasst"],
  Pawns: ["Isolierter Bauer", "Bauernschwäche", "Doppelbauer", "Rückständiger Bauer", "Bauerntausch verpasst", "Zentrum vernachlässigt", "Zentrum aufgegeben"],
  Passed: ["Freibauer für den Gegner", "Turm vor den Freibauern", "Turm hinter den Freibauern verpasst", "Freibauer vergessen", "Freibauer unterschätzt"],
  Space: ["Zentrum vernachlässigt", "Zentrum aufgegeben", "Raumnachteil"],
  Rooks: ["Offene Linie abgegeben", "Verdopplung zugelassen", "Offene Linie übersehen", "Turm auf der 2. Reihe zugelassen"],
  Bishops: ["Schlechter Läufer"], Imbalance: ["Läuferpaar abgegeben"], Knights: ["Vorposten für den Gegner"],
  Threats: ["Drohung zugelassen", "Angriff verpasst", "Schlagzug übersehen", "Abtausch verpasst", "Initiative verpasst"],
};
const TERMS_FOR = {};
for (const [t, tags] of Object.entries(TERM_OF)) for (const g of tags) (TERMS_FOR[g] ||= []).push(t);
export function stellungUrteil(e, tag) {
  if (!e.sf11 || !TERMS_FOR[tag]) return "stellung";
  return TERMS_FOR[tag].some(t => e.sf11.d[t] <= -0.3) ? "stellung+" : "stellung-";
}

export function urteil(e) {
  const b = new Board(e.fen), m = Move.from_uci(e.uci), a = b.copy(false); a.push(m);
  const r = explainFull(b, m, e.p, e.q, e.cls, true, e.z && e.deep && !flag("--ohne-zusatz") ? { ...e.deep, z: e.z } : e.deep);   // Feld z: Zusatzsuche (zusatz-daten.mjs)
  const kind = r.tag === FALLBACK_TAG ? "none" : (r.kind && r.kind !== "none" ? r.kind : kindOf(r.tag));
  const sb = e.sf && e.sf.b && e.sf.b[0], sa = e.sf && e.sf.a && e.sf.a[0];
  const s = b.turn ? 1 : -1;
  const refPV = sa ? [e.uci, ...settle(a, sa.pv, N - 1)] : [e.uci];
  const bestPV = sb ? settle(b, sb.pv, N - 1) : [];
  const dPlayed = _pruef.net(b, refPV, N), dBest = bestPV.length ? _pruef.net(b, bestPV, N) : 0;
  const diff = dBest - dPlayed;
  const out = { tag: r.tag, kind, diff, text: explainText(r) };
  const mateFor = x => x && x.mate != null ? Math.sign(x.mate) : 0;   // Sicht der Seite am Zug in der jeweiligen Stellung
  if (/Matt|matt/.test(r.tag) && (kind === "matez" || /zugelassen|gesetzt/.test(r.tag))) {
    out.u = mateFor(sa) > 0 ? "bestätigt" : "widerlegt"; return out;
  }
  if (/Matt|matt/.test(r.tag)) { out.u = mateFor(sb) > 0 ? "bestätigt" : "widerlegt"; return out; }
  if (kind === "remis") {
    const ev = sa ? (sa.mate != null ? 999 : Math.abs(sa.cp)) : 0;
    out.u = r.tag.includes("zugelassen") ? (ev <= 50 ? "bestätigt" : "widerlegt") : (sb && sb.mate == null && Math.abs(sb.cp) <= 50 ? "bestätigt" : "widerlegt");
    return out;
  }
  // Umwandlung: Kommt in einer Stockfish-Variante die Umwandlung vor?
  if (/Umwandlung/.test(r.tag)) {
    const lines = /zugelassen/.test(r.tag) ? (e.sf.a || []).map(x => x.pv) : (e.sf.b || []).map(x => x.pv);
    out.u = lines.some(l => l.slice(0, N).some(u => u.length === 5)) ? "bestätigt" : "widerlegt"; return out;
  }
  if (kind === "lost" || (r.tag === "Drohung zugelassen" && r.pieces && r.pieces.length)) {
    // Beleg in einer der beiden Stockfish-Antworten (MultiPV 2): die Engine-Antwort der App kann eine andere, gleich gute sein
    // Behauptung "Stein X fällt": X wird in der Stockfish-Variante geschlagen (Rohliste, ohne Verrechnung späterer Abtausche);
    // ob das Material zählt, sagt diff (Bilanz gegen die beste Variante)
    const lostIn = x => _pruef.raw(b, [e.uci, ...settle(a, x.pv, N - 1)], N).lost;
    const pr = r.pieces && r.pieces.length ? { proof: (e.sf.a || []).some(x => proofOf(r.pieces, lostIn(x)).proof) } : { proof: dPlayed <= -1 };
    out.u = !pr.proof ? "widerlegt" : diff >= 1 ? "bestätigt" : "teilweise";
    return out;
  }
  if (kind === "won") {
    const appBest = e.p && e.p.pv && e.p.pv[0];
    const sfTop = (e.sf.b || []).find(x => x.pv[0] === appBest);
    if (!sfTop) { out.u = diff >= 1 ? "teilweise" : "widerlegt"; out.note = "anderer bester Zug"; return out; }
    const L = { won: (e.sf.b || []).filter(x => x.pv[0] === appBest).flatMap(x => _pruef.raw(b, settle(b, x.pv, N - 1), N).won) };
    const pr = r.pieces && r.pieces.length ? proofOf(r.pieces, L.won) : { proof: _pruef.net(b, settle(b, sfTop.pv, N - 1), N) >= 1 };
    out.u = !pr.proof ? "widerlegt" : diff >= 1 ? "bestätigt" : "teilweise";
    return out;
  }
  out.u = diff >= 2 ? "übersehen" : kind === "none" ? "allgemein" : stellungUrteil(e, r.tag);
  // Rückfalltext: welcher Bewertungsteil von Stockfish 11 verliert am meisten? (zeigt, was eine Erklärung nennen müsste)
  if (e.sf11 && out.u !== "bestätigt") out.sf11 = Object.entries(e.sf11.d).filter(([t]) => !["Material", "Imbalance", "Total"].includes(t)).sort((a, b) => a[1] - b[1])[0];
  return out;
}

const res = data.map(e => ({ id: e.nr ?? `${e.gid}:${e.ply}`, cls: e.cls, ...urteil(e), hand: val("--hand") && e.stufen ? e.stufen[val("--hand")] : null }));
const cnt = {}; for (const x of res) cnt[x.u] = (cnt[x.u] || 0) + 1;
const pct = n => `${n} (${Math.round(100 * n / res.length)} %)`;
console.log(`${res.length} Erklärungen geprüft`);
for (const k of ["bestätigt", "teilweise", "widerlegt", "übersehen", "stellung", "stellung+", "stellung-", "allgemein"]) if (cnt[k] || k !== "stellung") console.log(`  ${k.padEnd(11)} ${pct(cnt[k] || 0)}`);
if (val("--hand")) {
  const t = {};
  for (const x of res) { t[x.u] ||= {}; t[x.u][x.hand] = (t[x.u][x.hand] || 0) + 1; }
  console.log("Eichung gegen Handbewertung (Urteil -> R/T/F/G):");
  for (const [u, h] of Object.entries(t)) console.log(`  ${u.padEnd(11)} ${JSON.stringify(h)}`);
}
if (flag("--liste")) for (const x of res) console.log(`${x.id} ${x.u} [${x.tag}] diff ${x.diff}${x.hand ? " hand " + x.hand : ""}: ${x.text.slice(0, 160)}`);
if (val("--json")) fs.writeFileSync(val("--json"), JSON.stringify(res));
