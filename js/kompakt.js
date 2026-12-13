// Kompaktes Format fuer Analysen im Abgleich (Supabase). Nur fuer den Versand: im Browser (IndexedDB) bleibt
// die Analyse unveraendert im vollen Format.
//
// Weggelassen wird nur, was jedes Geraet ohne Verlust neu berechnet:
//   san, best, best_san, line  -> aus den Zuegen (uci) und den gespeicherten Varianten (pos[i].pv)
//   text, tip, good            -> Erklaerungen, rechnet backend.fresh() mit der aktuellen Regel-Version neu
//                                 (das passiert ohnehin vor jeder Anzeige, siehe backend.fresh)
//   xv                         -> Merker, welche Regel-Version die Texte haben (neu berechnet)
// Alles andere (Klassen, Verlust, Bewertungen, Varianten, Nachanalyse, Merkmal tag, Genauigkeit) bleibt exakt erhalten,
// nur kuerzer geschrieben (Zuglisten als Text, Klassen als ein Buchstabe, Verlust in Tausendsteln als ganze Zahl).
//
// Sicherheit: pack() prueft jede Analyse sofort mit unpack() gegen das Original. Weicht irgendein Wert ab
// (z. B. aeltere Analysen ohne Bewertungen), liefert pack() null und die Analyse geht im alten, vollen Format hinaus.
import { Board, Move } from "./pc.js";
import { san_de, line_de } from "./analysis.js";

export const KIND = "analysis2";   // eigene Art im Abgleich: aeltere App-Versionen ignorieren sie, statt sie falsch zu speichern
export const FORMAT = 1;
const CLS = { best: "b", great: "g", brilliant: "s", excellent: "e", good: "o", inaccuracy: "i", mistake: "m", blunder: "x", miss: "v" };
const CLS_BACK = Object.fromEntries(Object.entries(CLS).map(([k, v]) => [v, k]));
const DROP = new Set(["text", "tip", "good"]);  // neu berechenbar (good: Begruendung guter Zuege, Phase B6)
const ROW_KEYS = new Set(["uci", "san", "cls", "loss", "best", "best_san", "line", "tag", "text", "tip", "good", "deep"]);
const TOP_KEYS = new Set(["acc_white", "acc_black", "moves", "pos", "dv", "xv"]);

// Varianten (pv: Liste von Zuegen) in Nachanalyse-Objekten als Text mit Leerzeichen
function pvToStr(o) {
  if (Array.isArray(o)) return o.map(pvToStr);
  if (!o || typeof o !== "object") return o;
  const r = {};
  for (const [k, v] of Object.entries(o)) r[k] = k === "pv" && Array.isArray(v) ? v.join(" ") : pvToStr(v);
  return r;
}
function strToPv(o) {
  if (Array.isArray(o)) return o.map(strToPv);
  if (!o || typeof o !== "object") return o;
  const r = {};
  for (const [k, v] of Object.entries(o)) r[k] = k === "pv" && typeof v === "string" ? (v ? v.split(" ") : []) : strToPv(v);
  return r;
}
const thousandths = x => Math.round(x * 1000);

// Vergleich unabhaengig von der Reihenfolge der Schluessel
function canon(x) {
  if (Array.isArray(x)) return x.map(canon);
  if (!x || typeof x !== "object") return x;
  const r = {};
  for (const k of Object.keys(x).sort()) if (x[k] !== undefined) r[k] = canon(x[k]);
  return r;
}
export const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
// Das, was nach dem Abgleich exakt gleich sein muss: alles ausser den neu berechneten Texten
export function essential(a) {
  const r = { ...a, moves: a.moves.map(m => { const x = { ...m }; for (const k of DROP) delete x[k]; return x; }) };
  delete r.xv;
  return r;
}

function packUnchecked(a) {
  if (!a || !Array.isArray(a.moves) || !Array.isArray(a.pos) || a.pos.length !== a.moves.length + 1) return null;
  const out = { f: FORMAT, aw: a.acc_white, ab: a.acc_black, dv: a.dv, u: a.moves.map(m => m.uci).join(" "), c: "", l: [], p: [] };
  for (const m of a.moves) {
    if (!CLS[m.cls] || typeof m.loss !== "number") return null;
    for (const k of Object.keys(m)) if (!ROW_KEYS.has(k)) return null;   // unbekanntes Feld: lieber voll senden
    out.c += CLS[m.cls];
    out.l.push(thousandths(m.loss));
  }
  const tags = {}, deep = {};
  a.moves.forEach((m, i) => { if (m.tag !== undefined) tags[i] = m.tag; if (m.deep !== undefined) deep[i] = pvToStr(m.deep); });
  if (Object.keys(tags).length) out.t = tags;
  if (Object.keys(deep).length) out.d = deep;
  for (const p of a.pos) {
    if (!p || typeof p !== "object" || !Array.isArray(p.pv)) return null;
    for (const k of Object.keys(p)) if (!["cp", "mate", "pv", "second"].includes(k)) return null;
    // [cp, Variante, matt, zweitbester]; null am Ende weglassen (unpack setzt sie wieder auf null)
    if (p.mate === undefined || p.second === undefined) return null;
    const e = [p.cp, p.pv.join(" "), p.mate, p.second];
    while (e.length > 2 && e[e.length - 1] === null) e.length--;
    out.p.push(e);
  }
  const rest = {};
  for (const [k, v] of Object.entries(a)) if (!TOP_KEYS.has(k)) rest[k] = v;
  if (Object.keys(rest).length) out.x = rest;
  return out;
}

// Analyse -> kompakt (oder null, wenn sie nicht verlustfrei passt)
export function pack(a) {
  let c = null;
  try { c = packUnchecked(a); if (c && !same(unpack(c), essential(a))) c = null; } catch { c = null; }
  return c;
}

// kompakt -> volle Analyse (ohne text/tip; die rechnet backend.fresh)
export function unpack(c) {
  if (!c || c.f !== FORMAT) throw new Error("Unbekanntes Analyse-Format");
  const uci = c.u ? c.u.split(" ") : [], b = new Board(), moves = [];
  const pos = c.p.map(e => {
    return { cp: e[0], mate: e[2] ?? null, pv: e[1] ? e[1].split(" ") : [], second: e[3] ?? null };
  });
  uci.forEach((u, i) => {
    const m = Move.from_uci(u), row = { uci: u, san: san_de(b, m), cls: CLS_BACK[c.c[i]], loss: c.l[i] / 1000 };
    const p = pos[i];
    if (p && p.pv[0] && p.pv[0] !== u) { row.best = p.pv[0]; row.best_san = san_de(b, p.pv[0]); row.line = line_de(b, p.pv, 5); }
    if (c.t && c.t[i] !== undefined) row.tag = c.t[i];
    if (c.d && c.d[i] !== undefined) row.deep = strToPv(c.d[i]);
    moves.push(row);
    b.push(m);
  });
  const a = { ...(c.x || {}), acc_white: c.aw, acc_black: c.ab, moves, pos };
  if (c.dv !== undefined) a.dv = c.dv;
  return a;
}
