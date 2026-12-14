// Phase GM: Kandidaten-Merkmale (Grossmeister-Faktoren) an echten Fehlern/Ungenauigkeiten zaehlen. Beleg-Regel wie strategie.js.
// Aufruf: node tests/werkzeuge/gm-kandidaten.mjs  (SHOW=bpair,passer2,... zeigt die Faelle; CLS=mistake nur Fehler). Liest schach-v4/data/import_analysis*.json aus dem Projektordner.
import fs from "fs";
const R = new URL("../../", import.meta.url).pathname;
const { Board, Move, sqName, file, rank, square, attacksOn, attackersOn, KNIGHT, BISHOP, ROOK, QUEEN, PAWN, KING } = await import(R + "js/pc.js");
const S = await import(R + "js/strategie.js");
const CLS = new Set((process.env.CLS || "mistake,inaccuracy").split(","));
const cases = [];
for (const set of ["gold", "kontrolle"]) {
  const G = JSON.parse(fs.readFileSync(R + `tests/${set}.json`)), D = JSON.parse(fs.readFileSync(R + `tests/${set}-deep.json`)).deep;
  for (const x of G) { if (!CLS.has(x.cls)) continue; const d = D[x.id];
    cases.push({ src: set + "#" + x.id, cls: x.cls, fen: x.fen, uci: x.uci, A: d && d.q ? d.q.pv : x.q.pv, B: d && d.p ? d.p.pv : x.p.pv, pm: x.p.mate, qm: x.q.mate, exp: x.expected && x.expected.main }); }
}
for (const f of ["import_analysis.json", "import_analysis2.json", "import_analysis3.json"]) {
  const d = JSON.parse(fs.readFileSync("/mnt/project-files/schach-v4/data/" + f));
  for (const [id, a] of Object.entries(d)) { const b = new Board();
    a.moves.forEach((m, i) => { if (CLS.has(m.cls) && a.pos[i] && a.pos[i + 1] && a.pos[i].pv[0] !== m.uci)
      cases.push({ src: f.slice(15, -5) + ":" + id.slice(0, 8) + ":" + (i + 1), cls: m.cls, fen: b.fen(), uci: m.uci, A: a.pos[i + 1].pv, B: a.pos[i].pv, pm: a.pos[i].mate, qm: a.pos[i + 1].mate, cp0: a.pos[i].cp, cp1: a.pos[i + 1].cp, oldtag: m.tag });
      b.push_uci(m.uci); });
  }
}
const own = (g, c, ...t) => { const o = []; for (let s = 0; s < 64; s++) if (g[s] && g[s].color === c && t.includes(g[s].type)) o.push(s); return o; };
const light = s => (file(s) + rank(s)) % 2 === 1;
// Laeuferpaar: Gegner hat zwei Laeufer (verschiedenfarbig), c nicht
function bpair(g, c) { const o = own(g, !c, BISHOP), m = own(g, c, BISHOP);
  const two = x => x.length >= 2 && new Set(x.map(light)).size === 2; return two(o) && !two(m) ? ["bp"] : []; }
// Freibauer des Gegners (kein Bauer von c davor oder daneben), ab seiner 4. Reihe
function passer(g, c) { const out = [];
  for (const s of own(g, !c, PAWN)) { const f = file(s), r = S.rr(s, !c); if (r < 3) continue;
    let free = true; for (const q of own(g, c, PAWN)) if (Math.abs(file(q) - f) <= 1 && S.rr(q, !c) > r) free = false;
    if (free) out.push("fp:" + f); } return out; }
// Entwicklungsrueckstand (nur mit Damen): entwickelte Leichtfiguren + Rochade des Gegners minus eigene >= 2
const HOME = { [KNIGHT]: [1, 6], [BISHOP]: [2, 5] };
function devScore(g, c) { let n = 0; for (const t of [KNIGHT, BISHOP]) for (const f of HOME[t]) { const s = square(f, c ? 0 : 7); if (!(g[s] && g[s].type === t && g[s].color === c)) n++; }
  const k = own(g, c, KING)[0]; if (k !== undefined && S.rr(k, c) === 0 && (file(k) >= 6 || file(k) <= 2)) n++; return n; }
function devlag(g, c) { if (!own(g, c, QUEEN).length || !own(g, !c, QUEEN).length) return []; return devScore(g, !c) - devScore(g, c) >= 2 ? ["dl"] : []; }
// Farbkomplex: c hat keinen Laeufer der Farbe X, Gegner schon; >=3 Felder der Farbe X in c's Haelfte (Reihen 2-4 rel, Linien b-g) leer/geg., nicht von c-Bauern angreifbar, vom Gegner angegriffen
function colorc(g, c) { const out = []; const mb = own(g, c, BISHOP).map(light), ob = own(g, !c, BISHOP).map(light);
  for (const X of [true, false]) { if (mb.includes(X) || !ob.includes(X)) continue; let n = 0;
    for (let f = 1; f <= 6; f++) for (const r of [1, 2, 3]) { const s = square(f, c ? r : 7 - r); if (light(s) !== X) continue; if (g[s] && g[s].color === c) continue;
      if (S.pawnAttacks(g, c).has(s) || S.pawnCanAttack(g, s, c)) continue; if (attackersOn(g, !c, s).length) n++; }
    if (n >= 3) out.push("cc:" + (X ? "w" : "s")); } return out; }
// Raum: Gegner-Bauern ab seiner 5. Reihe (rr>=4) auf c-f mind. 2, eigene Bauern nicht ueber die 4. Reihe hinaus auf c-f, und Gegner kontrolliert mehr Felder in c's Haelfte
function space(g, c) { const op = own(g, !c, PAWN).filter(s => file(s) >= 2 && file(s) <= 5 && S.rr(s, !c) >= 4), mp = own(g, c, PAWN).filter(s => file(s) >= 2 && file(s) <= 5 && S.rr(s, c) >= 4);
  return op.length >= 2 && !mp.length ? ["sp"] : []; }
// Bauernmehrheit des Gegners am Fluegel (a-c bzw. f-h) bei sonst gleicher Bauernzahl, Mehrheit ohne Doppelbauer
function majority(g, c) { const out = []; const side = (x, lo, hi) => x.filter(s => file(s) >= lo && file(s) <= hi);
  const O = own(g, !c, PAWN), M = own(g, c, PAWN); if (O.length !== M.length) return [];
  for (const [nm, lo, hi] of [["q", 0, 2], ["k", 5, 7]]) { const o = side(O, lo, hi), m = side(M, lo, hi); if (o.length > m.length && new Set(o.map(file)).size === o.length) out.push("mj:" + nm); }
  return out; }
const pieces = (g, c) => own(g, c, KNIGHT, BISHOP, ROOK, QUEEN).length;
const midg = g => pieces(g, true) >= 3 && pieces(g, false) >= 3;
function passer2(g, c) { if (!midg(g)) return []; const pa = S.pawnAttacks(g, !c);
  return passer(g, c).filter(k => { const f = +k.split(":")[1]; const s = own(g, !c, PAWN).filter(q => file(q) === f).sort((a, b) => S.rr(b, !c) - S.rr(a, !c))[0];
    return pa.has(s) || S.rr(s, !c) >= 4; }); }
function space2(g, c) { return own(g, c, QUEEN).length && own(g, !c, QUEEN).length && midg(g) ? space(g, c) : []; }
function devlag2(g, c) { return devlag(g, c); }
// Tausch: Gegner hatte vorher einen schlechten Laeufer, am Ende A nicht mehr (getauscht), am Ende B noch
function badb(g, c) { return S.badBishops(g, !c).length ? ["obb"] : []; }
const FEAT = { passer2, space2, badbInv: null, bpair, passer, devlag, colorc, space, majority };
const cnt = {}, seenBy = {}; let n = 0;
const show = process.env.SHOW ? new Set(process.env.SHOW.split(",")) : new Set();
for (const c of cases) {
  if (c.pm !== null || c.qm !== null) continue;
  const b = new Board(c.fen), me = b.turn, g0 = b.grid();
  const lineA = [c.uci, ...c.A], tA = S.track(g0, lineA, 12), tB = S.track(g0, c.B, 12), nA = S.quietEnd(tA), nB = S.quietEnd(tB);
  if (nA < 4 || nB < 3) continue;
  const eA = tA.grids[nA], eB = tB.grids[nB], pA = tA.grids[nA - 2];
  if (S.materialG(eA, me) !== S.materialG(eB, me)) continue; n++;
  { const z = badb(g0, me).length, a = badb(eA, me).length, bb = badb(eB, me).length; if (z && !a && bb) { cnt.obbtrade = (cnt.obbtrade || 0) + 1; if (show.has("obb")) console.log("obb", c.cls, c.src, c.fen, c.uci, "| A:", lineA.slice(0, nA).join(" "), "| B:", c.B.slice(0, nB).join(" ")); } }
  // aktive eigene Figur gegen passive gegnerische getauscht: in A verschwinden je eine eigene und gegnerische Leichtfigur, in B nicht
  { const cntm = (g, cc) => own(g, cc, KNIGHT, BISHOP).length; if (cntm(eA, me) < cntm(g0, me) && cntm(eA, !me) < cntm(g0, !me) && cntm(eB, me) === cntm(g0, me) && cntm(eB, !me) === cntm(g0, !me)) { cnt.minorTrade = (cnt.minorTrade || 0) + 1; } }
  for (const [nm, f] of Object.entries(FEAT)) { if (!f) continue; const a = new Set(f(eA, me)), a2 = new Set(f(pA, me)), bb = new Set(f(eB, me)), z = new Set(f(g0, me));
    for (const k of a) if (a2.has(k) && !bb.has(k) && !z.has(k)) { const key = nm + ":" + c.cls; cnt[key] = (cnt[key] || 0) + 1;
      if (show.has(nm)) console.log(nm, c.cls, c.src, c.exp || c.oldtag || "", c.fen, c.uci, k, c.cp0 ?? "", c.cp1 ?? "", "| A:", lineA.slice(0, nA).join(" "), "| B:", c.B.slice(0, nB).join(" ")); } }
}
console.log("Faelle ruhig+gleiches Material:", n, "von", cases.length, cnt);
