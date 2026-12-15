// Goldener Testsatz fuer die Zug-Erklaerungen (js/explain.js).
// Aufruf:  node tests/gold.mjs                 -> Trefferquoten je Kategorie
//          node tests/gold.mjs --save base.json -> Ergebnis speichern (z. B. als Vergleichsstand)
//          node tests/gold.mjs --compare tests/gold-baseline.json -> alt gegen neu
//          node tests/gold.mjs --list falsch    -> Einzelfaelle (richtig|unsicher|falsch)
// Die erwarteten Ursachen in gold.json stammen aus einer tieferen, unabhaengigen Stockfish-Analyse
// (siehe tests/README.md), nicht aus explain.js.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Board, Move } from "../js/pc.js";
import { explainFull, explainText, FALLBACK_TAG } from "../js/explain.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = k => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : null; };
// --set kontrolle: Kontrollsatz (nicht zum Verbessern benutzt, nur zum Gegenpruefen)
const gold = JSON.parse(fs.readFileSync(path.join(here, (arg("--set") || "gold") + ".json"), "utf8"));
// --deep: Nachanalyse (Phase 2) aus tests/<set>-deep.json mitgeben, wie sie die App bei Fehlern rechnet
// (erzeugt mit tests/werkzeuge/nachanalyse.mjs). Ohne --deep: Stand ohne Nachanalyse.
const DEEP = process.argv.includes("--deep") ? JSON.parse(fs.readFileSync(path.join(here, (arg("--set") || "gold") + "-deep.json"), "utf8")).deep : null;
const isRel = cls => ["mistake", "blunder", "miss"].includes(cls);
// --zusatz datei: Zusatzsuche (Phase J, tests/werkzeuge/zusatz-daten.mjs) je id in die Nachanalyse einsetzen (Feld z)
// Ohne Angabe: tests/zusatz-<set>.json (Stand der App), --ohne-zusatz schaltet sie ab
const ZF = arg("--zusatz") || (process.argv.includes("--ohne-zusatz") ? null : path.join(here, `zusatz-${arg("--set") || "gold"}.json`));
if (DEEP && ZF && fs.existsSync(ZF)) for (const e of JSON.parse(fs.readFileSync(ZF, "utf8"))) if (e.z && DEEP[e.id]) DEEP[e.id] = { ...DEEP[e.id], z: e.z };

// Zuordnung App-Tag -> Hauptkategorie
export const CAT = {
  MATT_ZUGELASSEN: ["Matt zugelassen", "Mattdrohung übersehen", "Grundreihenmatt", "Ersticktes Matt", "Doppelschach"],
  MATT_VERPASST: ["Matt verpasst", "Grundreihenmatt verpasst", "Matt übersehen"],
  MATERIAL_VERLOREN: ["Figur ungedeckt", "Figur hängen gelassen", "Figur eingestellt", "Deckung aufgegeben", "Linie geöffnet", "Verteidiger beseitigt", "Gefesselter Verteidiger",
    "Figur gefangen", "Drohung übersehen", "Schlechter Tausch", "Bauer verloren", "Gabel zugelassen", "Fesselung zugelassen",
    "Spieß zugelassen", "Abzug zugelassen", "Taktik des Gegners übersehen", "Umwandlung zugelassen",
    // Phase 4
    "Überlastung zugelassen", "Ablenkung zugelassen", "Zwischenzug des Gegners übersehen", "Damenfesselung zugelassen", "Zweizügige Drohung übersehen",
    // Phase F
    "Quadratregel übersehen"],
  GEWINN_VERPASST: ["Materialgewinn verpasst", "Freies Material übersehen", "Bauerngewinn übersehen", "Gabel übersehen",
    "Fesselung übersehen", "Spieß übersehen", "Abzug übersehen", "Taktik übersehen",
    // Phase 4
    "Umwandlung verpasst", "Überlastung übersehen", "Ablenkung übersehen", "Zwischenzug übersehen", "Damenfesselung übersehen",
    // Phase F
    "Freibauer-Lauf verpasst"],
  // Phase 4: Remis. Der Pruefer kennt nur "Remis zugelassen"; "Remis verpasst" ist eine eigene Kategorie und zaehlt sonst als falsch.
  REMIS_ZUGELASSEN: ["Dauerschach zugelassen", "Patt zugelassen"],
  REMIS_VERPASST: ["Dauerschach verpasst", "Patt verpasst"],
};
// Phase F: Opposition verloren / Falsche Abwicklung haben keine feste Kategorie. Der Befund traegt sie selbst
// (kind: lost = Material geht in der Variante verloren, won = Gewinn verpasst, pos = nur die Bewertung kippt).
const KIND_CAT = { lost: "MATERIAL_VERLOREN", won: "GEWINN_VERPASST" };
const BY_KIND = new Set(["Opposition verloren", "Falsche Abwicklung"]);
export function catOf(tag, kind = null) {
  if (tag === FALLBACK_TAG) return "UNSICHER";
  if (BY_KIND.has(tag)) return KIND_CAT[kind] || "POSITIONELL";
  for (const [k, v] of Object.entries(CAT)) if (v.includes(tag)) return k;
  return "POSITIONELL";
}
// Phase 4: neue Motive (Auswertung je Motiv: erkannt = belegter Befund, Haupt-/Nebenursache, Hauptursache richtig)
export const P4 = ["Überlastung zugelassen", "Überlastung übersehen", "Ablenkung zugelassen", "Ablenkung übersehen", "Zwischenzug des Gegners übersehen",
  "Zwischenzug übersehen", "Damenfesselung zugelassen", "Damenfesselung übersehen", "Umwandlung zugelassen", "Umwandlung verpasst",
  "Dauerschach zugelassen", "Dauerschach verpasst", "Patt zugelassen", "Patt verpasst", "Zweizügige Drohung übersehen"];
const PAWNISH = new Set(["Bauer verloren", "Bauerngewinn übersehen"]);

// ---------- Nebenursachen (Phase 3) ----------
// Erwartete Nebenursachen aus dem Pruefer (expected.secondary). "Eröffnungsphase" ist nur Kontext und wird nicht gezaehlt.
function expSides(E) {
  const out = [];
  for (const x of E.secondary || []) {
    if (/^Außerdem Materialgewinn verpasst/.test(x)) out.push("GEWINN_VERPASST");
    else if (/^Außerdem Material verloren/.test(x)) out.push("MATERIAL_VERLOREN");
    else if (/Schachs an den König/.test(x)) out.push("KOENIGSANGRIFF");
    else if (/^Mattdrohung bestand schon vorher/.test(x)) out.push("MATTDROHUNG");
  }
  return out;
}
// Kategorie einer Nebenursache der App; null = vom Pruefer nicht abgedeckt (nicht pruefbar)
export function sideCat(tag) {
  const c = catOf(tag);
  if (c === "REMIS_VERPASST") return null;     // Phase 4: kennt der Pruefer nicht
  if (c !== "POSITIONELL" && c !== "UNSICHER") return c;
  if (tag === "Königsangriff zugelassen") return "KOENIGSANGRIFF";
  return null;
}
// Kennzahlen Phase 3. Funktioniert auch mit gespeicherten Ergebnissen aelterer Staende (dort ohne Nebenursachen).
export function metrics(res) {
  const n = res.length, M = { n };
  M.haupt = res.filter(r => r.verdict === "richtig").length;
  // Nebenursachen-Trefferquote: erwartete Nebenursachen, die die App als Nebenursache (oder als Hauptursache) nennt
  let expN = 0, expHit = 0, appN = 0, appOk = 0, appWrong = 0, appUnk = 0, sideWrongIds = [];
  for (const r of res) {
    const appCats = (r.side || []).map(sideCat);
    const mainCats = [r.cat, r.tag === "Mattdrohung übersehen" || r.tag === "Grundreihenmatt" && /drohte schon vorher/.test(r.text) ? "MATTDROHUNG" : null];
    for (const e of r.expSide || []) { expN++; if (appCats.includes(e) || mainCats.includes(e)) expHit++; }
    for (const c of appCats) {
      appN++;
      if (c === null) { appUnk++; continue; }
      if ((r.expSide || []).includes(c) || c === r.exp || (r.accept || []).includes(c)) appOk++;
      else { appWrong++; sideWrongIds.push(r.id); }
    }
  }
  Object.assign(M, { expN, expHit, appN, appOk, appWrong, appUnk, sideWrongIds });
  const concrete = r => ["MATT_ZUGELASSEN", "MATT_VERPASST", "MATERIAL_VERLOREN", "GEWINN_VERPASST"].includes(r.cat);
  const wrongMain = res.filter(r => r.verdict === "falsch" && concrete(r));
  M.konkretFalsch = wrongMain.length + appWrong;
  M.konkretFalschUnmarkiert = wrongMain.filter(r => r.sure !== false).length;
  M.unmarkiertFalsch = res.filter(r => r.verdict === "falsch" && r.sure !== false).length;
  M.unsicher = res.filter(r => r.sure === false).length;
  return M;
}
function printMetrics(M, O) {
  const p = (a, b) => b ? `${(100 * a / b).toFixed(0)} %` : "–";
  const row = (name, f) => console.log(`  ${name.padEnd(52)} ${O ? f(O).padEnd(16) + " -> " : ""}${f(M)}`);
  console.log(`\nKennzahlen Phase 3${O ? " (Vergleichsstand -> jetzt)" : ""}:`);
  row("Hauptursache richtig", x => `${x.haupt} (${p(x.haupt, x.n)})`);
  row("Nebenursachen gefunden (von erwarteten)", x => `${x.expHit}/${x.expN} (${p(x.expHit, x.expN)})`);
  row("Nebenursachen der App: belegt / falsch / nicht prüfbar", x => `${x.appOk}/${x.appWrong}/${x.appUnk}`);
  row("Falsche konkrete Behauptungen (Haupt + Neben)", x => `${x.konkretFalsch}`);
  row("  davon Hauptursache ohne Unsicher-Hinweis", x => `${x.konkretFalschUnmarkiert}`);
  row("Falsche Erklärungen ohne Unsicher-Hinweis", x => `${x.unmarkiertFalsch}`);
  row("Als unsicher gekennzeichnet", x => `${x.unsicher} (${p(x.unsicher, x.n)})`);
}

const res = [];
for (const g of gold) {
  if (g.unclear) continue;     // von Hand als "nicht eindeutig" markiert: wird nicht bewertet
  const b = new Board(g.fen), m = Move.from_uci(g.uci);
  let r;
  const deep = DEEP && isRel(g.cls) ? DEEP[g.id] : null;
  try { r = explainFull(b, m, g.p, g.q, g.cls, true, deep); } catch (e) { r = { tag: "FEHLER: " + e.message, why: "" }; }
  const text = r.why ? explainText(r) : "";
  const mainText = r.why ? explainText({ ...r, side: [] }) : "";   // Feld-Treffer nur im Text der Hauptursache zaehlen
  const E = g.expected, cat = catOf(r.tag, r.kind);
  // 1. Hauptursache
  const okCats = [E.main, ...(E.accept || [])];
  let verdict = okCats.includes(cat) ? "richtig" : cat === "UNSICHER" ? "unsicher" : "falsch";
  // Positionell erwartet: weiche (positionelle) Erklaerung ist richtig
  // 2. Unterart Bauer/Figur (nur Material)
  let sub = null;
  if (verdict === "richtig" && cat === E.main && (E.main === "MATERIAL_VERLOREN" || E.main === "GEWINN_VERPASST") && E.sub !== "UMWANDLUNG") {
    sub = PAWNISH.has(r.tag) === (E.sub === "BAUER");
  }
  // 3. Schluesselfeld im Text
  const keys = E.key_squares || [];
  const keyHit = keys.length ? keys.some(s => mainText.includes(s)) : null;
  // 4. Widerlegung bzw. bester Zug wie in der Tiefenanalyse
  const own = E.main === "GEWINN_VERPASST" || E.main === "MATT_VERPASST";
  const ref = own ? g.p.pv && g.p.pv[0] : g.q.pv && g.q.pv[0];
  const refHit = ref ? (own ? E.ok_best : E.ok_refutations).includes(ref) : null;
  res.push({ id: g.id, exp: E.main, sub: E.sub || "", tag: r.tag, cat, verdict, subOk: sub, keyHit, refHit, sure: r.sure, text, checked: g.checked || "auto",
    side: (r.side || []).map(x => x.tag), expSide: expSides(E), accept: E.accept || [],
    p4: [...new Set((r.findings || []).filter(f => f.proof !== false && P4.includes(f.tag)).map(f => f.tag))] });
}

// ---------- Auswertung ----------
const pct = (a, n) => n ? `${(100 * a / n).toFixed(0)} %` : "–";
const cats = ["MATT_ZUGELASSEN", "MATT_VERPASST", "MATERIAL_VERLOREN", "GEWINN_VERPASST", "REMIS_ZUGELASSEN", "POSITIONELL"];
const rows = [];
let tot = { n: 0, r: 0, u: 0, f: 0 };
for (const c of cats) {
  const x = res.filter(y => y.exp === c);
  const r = x.filter(y => y.verdict === "richtig").length, u = x.filter(y => y.verdict === "unsicher").length, f = x.length - r - u;
  const k = x.filter(y => y.keyHit !== null), kh = k.filter(y => y.keyHit).length;
  const w = x.filter(y => y.refHit !== null), wh = w.filter(y => y.refHit).length;
  const s = x.filter(y => y.subOk !== null), sh = s.filter(y => y.subOk).length;
  rows.push([c, x.length, pct(r, x.length), pct(u, x.length), pct(f, x.length), s.length ? pct(sh, s.length) : "–", pct(kh, k.length), pct(wh, w.length)]);
  tot.n += x.length; tot.r += r; tot.u += u; tot.f += f;
}
rows.push(["GESAMT", tot.n, pct(tot.r, tot.n), pct(tot.u, tot.n), pct(tot.f, tot.n), "", "", ""]);
const head = ["Kategorie", "n", "richtig", "unsicher", "falsch", "Bauer/Figur ok", "Feld genannt", "Widerlegung ok"];
const wcol = head.map((h, i) => Math.max(h.length, ...rows.map(r => String(r[i]).length)));
const line = r => r.map((v, i) => String(v).padEnd(wcol[i])).join("  ");
console.log(`Testsatz ${arg("--set") || "gold"}: ${gold.length} Stellungen, davon ${gold.length - res.length} als unklar ausgenommen\n`);
console.log(line(head)); for (const r of rows) console.log(line(r));
const ms = res.filter(r => r.sure === false && r.verdict === "falsch").length;
console.log(`Davon falsch, aber von der App als unsicher gekennzeichnet: ${ms}`);
const hand = res.filter(r => r.checked === "hand");
if (hand.length) {
  const hr = hand.filter(r => r.verdict === "richtig").length, hu = hand.filter(r => r.verdict === "unsicher").length;
  console.log(`\nNur von Hand geprüfte Stellungen (${hand.length}): richtig ${pct(hr, hand.length)}, unsicher ${pct(hu, hand.length)}, falsch ${pct(hand.length - hr - hu, hand.length)}`);
}
// Falsch-sichere Aussagen: App behauptet Taktik/Material, erwartet ist etwas anderes
const conf = res.filter(r => r.verdict === "falsch" && r.cat !== "POSITIONELL").length;
console.log(`Falsche Material-/Matt-Behauptungen: ${conf} von ${res.length}`);

const cmpRes = arg("--compare") ? JSON.parse(fs.readFileSync(arg("--compare"), "utf8")) : null;
// Aeltere Baselines haben kein accept/expSide: aus dem Testsatz ergaenzen, damit beide gleich gezaehlt werden
if (cmpRes) { const G = Object.fromEntries(gold.map(g => [g.id, g])); for (const r of cmpRes) if (G[r.id]) { r.expSide = expSides(G[r.id].expected); r.accept = G[r.id].expected.accept || []; } }
printMetrics(metrics(res), cmpRes ? metrics(cmpRes.filter(r => res.some(x => x.id === r.id))) : null);
// Phase 4: Motive einzeln
{
  const rowsM = P4.map(t => {
    const x = res.filter(r => (r.p4 || []).includes(t)), mn = x.filter(r => r.tag === t), sd = x.filter(r => (r.side || []).includes(t));
    return [t, x.length, mn.length, mn.filter(r => r.verdict === "richtig").length, sd.length, x.map(r => r.id).join(",")];
  }).filter(r => r[1]);
  if (rowsM.length) {
    console.log("\nMotive Phase 4 (belegt erkannt | als Hauptursache | davon richtig | als Nebenursache | Stellungen):");
    for (const [t, n, mn, ok, sd, ids] of rowsM) console.log(`  ${t.padEnd(36)} ${String(n).padStart(3)} ${String(mn).padStart(4)} ${String(ok).padStart(4)} ${String(sd).padStart(4)}   ${ids}`);
  }
}
if (process.argv.includes("--side-falsch")) console.log("Falsche Nebenursachen:", metrics(res).sideWrongIds.join(", "));
const lst = arg("--list");
if (lst) for (const r of res.filter(x => x.verdict === lst)) console.log(`\n#${r.id} erwartet ${r.exp}${r.sub ? "/" + r.sub : ""} | App: ${r.tag}\n  ${r.text}`);
const save = arg("--save");
if (save) fs.writeFileSync(save, JSON.stringify(res, null, 1));
const cmp = arg("--compare");
if (cmp) {
  const old = Object.fromEntries(JSON.parse(fs.readFileSync(cmp, "utf8")).map(r => [r.id, r]));
  let better = 0, worse = 0;
  const rank = { falsch: 0, unsicher: 1, richtig: 2 };
  for (const r of res) {
    const o = old[r.id];
    if (!o) continue;
    if (rank[r.verdict] > rank[o.verdict]) better++;
    if (rank[r.verdict] < rank[o.verdict]) { worse++; console.log(`SCHLECHTER #${r.id}: ${o.tag} -> ${r.tag} (erwartet ${r.exp})`); }
  }
  console.log(`\nVergleich mit ${cmp}: ${better} besser, ${worse} schlechter`);
}
if (process.argv.includes("--strict") && res.some(r => r.tag.startsWith("FEHLER"))) process.exit(1);
