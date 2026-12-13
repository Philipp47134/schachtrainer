// Phase H: Kandidaten-Regeln (hängende Bauern, Löcher ohne Figur, unverbundene Türme) an echten Fehlern prüfen.
// Gleiche Beleg-Regel wie strategie.js: ruhig, gleiches Material, Merkmal am Ende der Widerlegung + 2 Halbzüge davor, nicht in der besten Variante, nicht vorher.
// Aufruf: node tests/werkzeuge/h-kandidaten.mjs [import_analysis*.json ...]
import fs from "fs";
const R = new URL("../../", import.meta.url).pathname;
const DATA = process.argv.slice(2);   // import_analysis*.json (echte Partien), optional
const { Board, sqName, file, rank, square, attacksOn, attackersOn, KNIGHT, BISHOP, ROOK, QUEEN, PAWN, KING } = await import(R + "js/pc.js");
const S = await import(R + "js/strategie.js");
const cases = [];
for (const set of ["gold", "kontrolle"]) {
  const G = JSON.parse(fs.readFileSync(R + `tests/${set}.json`)), D = JSON.parse(fs.readFileSync(R + `tests/${set}-deep.json`)).deep;
  for (const x of G) { if (x.cls !== "mistake") continue; const d = D[x.id];
    cases.push({ src: set + "#" + x.id, fen: x.fen, uci: x.uci, A: d && d.q ? d.q.pv : x.q.pv, B: d && d.p ? d.p.pv : x.p.pv, pm: x.p.mate, qm: x.q.mate, exp: x.expected && x.expected.main }); }
}
for (const f of DATA) {
  const d = JSON.parse(fs.readFileSync(f));
  for (const [id, a] of Object.entries(d)) { const b = new Board();
    a.moves.forEach((m, i) => { if (m.cls === "mistake" && a.pos[i] && a.pos[i + 1] && a.pos[i].pv[0] !== m.uci)
      cases.push({ src: f.split("/").pop().slice(15, -5) + ":" + id.slice(0, 8) + ":" + (i + 1), fen: b.fen(), uci: m.uci, A: a.pos[i + 1].pv, B: a.pos[i].pv, pm: a.pos[i].mate, qm: a.pos[i + 1].mate });
      b.push_uci(m.uci); });
  }
}
const own = (g, c, ...t) => { const o = []; for (let s = 0; s < 64; s++) if (g[s] && g[s].color === c && t.includes(g[s].type)) o.push(s); return o; };
// hängende Bauern: eigene Bauern auf zwei Nachbarlinien (c/d oder d/e) nebeneinander auf derselben Reihe, keine eigenen Bauern auf den äußeren Nachbarlinien, Gegner greift einen davon mit Figur an
function hanging(g, c) { const out = []; const P = own(g, c, PAWN), files = f => P.filter(s => file(s) === f);
  for (const s of P) { const t = s + 1; if (file(s) >= 7 || !P.includes(t)) continue; const f = file(s);
    if (files(f).length !== 1 || files(f + 1).length !== 1) continue; if ((f > 0 && files(f - 1).length) || (f + 2 <= 7 && files(f + 2).length)) continue;
    if (S.rr(s, c) < 2 || S.rr(s, c) > 4) continue;
    const atk = [s, t].some(q => attackersOn(g, !c, q).some(a => g[a].type !== PAWN));
    if (atk) out.push("hb:" + f); } return out; }
// Loch: Feld c..f auf eigener 3./4. Reihe, kein eigener Bauer kann es je angreifen, gegnerischer Springer/Läufer greift es an, Feld leer
function holes(g, c) { const out = [];
  for (let f = 2; f <= 5; f++) for (const r of [2, 3]) { const s = square(f, c ? r : 7 - r); if (g[s]) continue;
    if (S.pawnCanAttack(g, s, c) || S.pawnAttacks(g, c).has(s)) continue;
    if (attackersOn(g, !c, s).some(a => g[a].type === KNIGHT || g[a].type === BISHOP) && S.pawnAttacks(g, !c).has(s)) out.push("ho:" + sqName(s)); }
  return out; }
// unverbundene Türme: zwei eigene Türme auf der Grundreihe, dazwischen eigene Figur
function unconnected(g, c) { const T = own(g, c, ROOK).filter(s => S.rr(s, c) === 0); if (T.length !== 2) return [];
  const [a, b] = T.sort((x, y) => x - y); for (let s = a + 1; s < b; s++) if (g[s] && g[s].type !== KING) return ["uc"]; return []; }
// lose Figuren: eigene Leicht-/Schwerfiguren ohne Deckung, die angegriffen sind
function loose(g, c) { return own(g, c, KNIGHT, BISHOP, ROOK).filter(s => !attackersOn(g, c, s).length && attackersOn(g, !c, s).length).map(s => "lo"); }
const FEAT = { hanging, holes, unconnected };
const cnt = {}; let n = 0;
for (const c of cases) {
  if (c.pm !== null || c.qm !== null) continue;
  const b = new Board(c.fen), me = b.turn, g0 = b.grid();
  const lineA = [c.uci, ...c.A], tA = S.track(g0, lineA, 12), tB = S.track(g0, c.B, 12), nA = S.quietEnd(tA), nB = S.quietEnd(tB);
  if (nA < 4 || nB < 3) continue;
  const eA = tA.grids[nA], eB = tB.grids[nB], pA = tA.grids[nA - 2];
  if (S.materialG(eA, me) !== S.materialG(eB, me)) continue; n++;
  for (const [nm, f] of Object.entries(FEAT)) { const a = new Set(f(eA, me)), a2 = new Set(f(pA, me)), bb = new Set(f(eB, me)), z = new Set(f(g0, me));
    for (const k of a) if (a2.has(k) && !bb.has(k) && !z.has(k)) { cnt[nm] = (cnt[nm] || 0) + 1; console.log(nm, c.src, c.exp || "", c.fen, c.uci, k, "| A:", lineA.slice(0, nA).join(" "), "| B:", c.B.slice(0, nB).join(" ")); } }
}
console.log(n, cnt);
