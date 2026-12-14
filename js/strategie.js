// Strategische Stellungsanalyse (Phase H): langfristige Stellungsprobleme statt taktischer Fehler.
// Reine Brett-Logik auf Rastern (Array 64 von {type,color}|null, wie motive.js) plus der Beleg-Regel:
//
//   Ein strategischer Befund wird nur ausgegeben, wenn
//   1. in beiden Engine-Varianten (Partiezug + Widerlegung, bester Zug + Fortsetzung) am Ende dasselbe Material steht
//      (sonst ist es ein Materialfehler, kein Stellungsfehler),
//   2. das Merkmal am Ende der Widerlegung vorhanden ist und auch schon zwei Halbzuege davor (dauerhaft, nicht nur ein Zwischenstand),
//   3. das Merkmal am Ende der besten Variante NICHT vorhanden ist (der bessere Zug vermeidet es),
//   4. das Merkmal vor dem Partiezug noch nicht bestand (es ist neu entstanden),
//   5. bei Schwaechen ein Ziel: Der Gegner nutzt sie am Ende der Variante (greift den Bauern an, besetzt das Feld/die Linie ...).
//
// Getestet in tests/strategie-unit.mjs (Lehrbuchstellungen und Gegenproben).
import { Move, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, sqName, file, rank, square, attacksOn, attackersOn } from "./pc.js";
import { gAfter } from "./motive.js";

const VALS = { [PAWN]: 1, [KNIGHT]: 3, [BISHOP]: 3, [ROOK]: 5, [QUEEN]: 9, [KING]: 0 };
const FL = "abcdefgh";
// Relative Reihe aus Sicht von color (0 = eigene Grundreihe)
export const rr = (s, color) => color ? rank(s) : 7 - rank(s);
const fwd = color => color ? 8 : -8;
const isP = (g, s, c) => !!g[s] && g[s].type === PAWN && g[s].color === c;
const ofType = (g, c, ...t) => { const o = []; for (let s = 0; s < 64; s++) if (g[s] && g[s].color === c && t.includes(g[s].type)) o.push(s); return o; };
const lightSq = s => (file(s) + rank(s)) % 2 === 1;

export function materialG(g, c) {
  let m = 0;
  for (let s = 0; s < 64; s++) if (g[s]) m += g[s].color === c ? VALS[g[s].type] : -VALS[g[s].type];
  return m;
}
// Felder, die die Bauern von color angreifen
export function pawnAttacks(g, color) {
  const out = new Set();
  for (const s of ofType(g, color, PAWN)) for (const t of attacksOn(g, s)) out.add(t);
  return out;
}
// Kann ein Bauer von color das Feld s jemals angreifen? (Bauer auf Nachbarlinie, der noch hinter dem Angriffsfeld steht.
// Blockaden werden nicht beachtet: lieber ein Vorposten zu wenig als einer zu viel.)
export function pawnCanAttack(g, s, color) {
  for (const df of [-1, 1]) {
    const f = file(s) + df;
    if (f < 0 || f > 7) continue;
    for (let r = 0; r < 8; r++) { const p = square(f, r); if (isP(g, p, color) && rr(p, color) < rr(s, color)) return true; }
  }
  return false;
}
// Sichere Beweglichkeit einer Figur: angegriffene Felder ohne eigene Steine und nicht von gegnerischen Bauern gedeckt
export function mobility(g, s) {
  const p = g[s];
  if (!p) return 0;
  const pa = pawnAttacks(g, !p.color);
  return attacksOn(g, s).filter(t => !(g[t] && g[t].color === p.color) && !pa.has(t)).length;
}

// ---------- 1. Bauernstruktur ----------
// Schwache Bauern von c: isoliert, doppelt, rueckstaendig. -> [{ key, art, sq, file }]
export function pawnWeaknesses(g, c) {
  const mine = ofType(g, c, PAWN), theirs = ofType(g, !c, PAWN), cnt = Array(8).fill(0);
  mine.forEach(s => cnt[file(s)]++);
  const opa = pawnAttacks(g, !c), out = [];
  for (let f = 0; f < 8; f++) {
    if (!cnt[f]) continue;
    const onF = mine.filter(s => file(s) === f).sort((a, b) => rr(b, c) - rr(a, c));   // vorderster zuerst
    if (!(cnt[f - 1] || 0) && !(cnt[f + 1] || 0)) out.push({ key: `iso:${f}`, art: "iso", sq: onF[0], file: f });
    else {
      // rueckstaendig: kein eigener Bauer auf den Nachbarlinien gleich weit oder weiter hinten, das Feld davor deckt ein gegnerischer Bauer,
      // und die Linie ist fuer den Gegner halboffen (kein gegnerischer Bauer davor), also angreifbar
      const s = onF[onF.length - 1], stop = s + fwd(c);
      const support = mine.some(t => Math.abs(file(t) - f) === 1 && rr(t, c) <= rr(s, c));
      const front = theirs.some(t => file(t) === f && rr(t, c) > rr(s, c));
      if (!support && stop >= 0 && stop < 64 && opa.has(stop) && !front && rr(s, c) <= 3) out.push({ key: `bw:${f}`, art: "bw", sq: s, file: f });
    }
    if (cnt[f] > 1) out.push({ key: `dbl:${f}`, art: "dbl", sq: onF[0], file: f });
  }
  return out;
}
// Greift der Gegner den Bauern auf sq mit einer Figur an oder blockiert eine Figur das Feld davor?
function pressure(g, sq, c) {
  const atk = attackersOn(g, !c, sq).filter(s => g[s].type !== PAWN && g[s].type !== KING);
  const stop = sq + fwd(c), blk = stop >= 0 && stop < 64 && g[stop] && g[stop].color !== c && g[stop].type !== PAWN ? stop : null;
  return { atk, blk };
}

// ---------- 2. Schwache Felder und Vorposten ----------
// Gegnerische Springer/Laeufer auf einem Vorposten in der Haelfte von c: von einem gegnerischen Bauern gedeckt,
// von keinem Bauern von c je vertreibbar. -> [{ key, sq, type }]
export function outposts(g, c) {
  const out = [], opa = pawnAttacks(g, !c);
  for (const s of ofType(g, !c, KNIGHT, BISHOP)) {
    const r = rr(s, !c);
    if (r < 3 || r > 5 || file(s) === 0 || file(s) === 7) continue;
    if (!opa.has(s) || pawnCanAttack(g, s, c)) continue;
    out.push({ key: `op:${s}`, sq: s, type: g[s].type });
  }
  return out;
}

// ---------- 3. Schlechter Laeufer ----------
// Laeufer von c, dessen eigene Mittelbauern (c-f-Linie) auf seiner Farbe festgelegt sind (gegnerischer Bauer direkt davor).
export function badBishops(g, c) {
  const out = [];
  const mine = ofType(g, c, PAWN);
  for (const s of ofType(g, c, BISHOP)) {
    const col = lightSq(s), same = mine.filter(p => lightSq(p) === col);
    const fixed = same.filter(p => file(p) >= 2 && file(p) <= 5 && isP(g, p + fwd(c), !c));
    if (same.length >= 3 && fixed.length >= 2 && mobility(g, s) <= 4) out.push({ key: `bb:${col ? "w" : "s"}`, sq: s, fixed, light: col });
  }
  return out;
}

// ---------- 4. Offene Linien und siebte Reihe ----------
// Gegnerischer Turm (oder Dame) auf einer offenen Linie, auf der c keinen Turm und keine Dame hat; gegnerischer Turm auf der 2. Reihe von c.
export function lines(g, c) {
  const out = [];
  for (const s of ofType(g, !c, ROOK, QUEEN)) {
    const f = file(s);
    let pawns = 0, mineHeavy = false;
    for (let r = 0; r < 8; r++) { const t = g[square(f, r)]; if (t && t.type === PAWN) pawns++; if (t && t.color === c && (t.type === ROOK || t.type === QUEEN)) mineHeavy = true; }
    if (!pawns && !mineHeavy && g[s].type === ROOK) out.push({ key: `of:${f}`, art: "of", sq: s, file: f });
    if (g[s].type === ROOK && rr(s, c) === 1 && (ofType(g, c, PAWN).some(p => rr(p, c) === 1) || rr(ofType(g, c, KING)[0] ?? 0, c) === 0))
      out.push({ key: "r7", art: "r7", sq: s });
  }
  return out;
}

// Koordination des Gegners (H10): zwei gegnerische Schwerfiguren (mind. ein Turm) hintereinander auf einer Linie ohne
// gegnerische Bauern, und vor ihnen steht ein Stein von c auf dieser Linie (das Ziel des Drucks).
export function coordination(g, c) {
  const out = [], hv = ofType(g, !c, ROOK, QUEEN);
  for (let i = 0; i < hv.length; i++) for (let j = i + 1; j < hv.length; j++) {
    const a = hv[i], b = hv[j], f = file(a);
    if (file(b) !== f || (g[a].type === QUEEN && g[b].type === QUEEN)) continue;
    let theirP = false;
    for (let r = 0; r < 8; r++) if (isP(g, square(f, r), !c)) theirP = true;
    if (theirP) continue;
    // Zwischen den beiden darf nichts stehen; vor der vorderen (Richtung c) das erste Hindernis = Stein von c
    // dir: Richtung zum Lager von c (c weiss: nach unten)
    const [back, front] = rr(a, !c) < rr(b, !c) ? [a, b] : [b, a], dir = c ? -8 : 8;
    let ok = true;
    for (let s = back + dir; s !== front; s += dir) if (g[s]) ok = false;
    if (!ok) continue;
    let tgt = null;
    for (let s = front + dir; s >= 0 && s < 64; s += dir) if (g[s]) { if (g[s].color === c) tgt = s; break; }
    if (tgt !== null) out.push({ key: `hv:${f}`, art: "hv", file: f, sqs: [back, front], tgt });
  }
  return out;
}

// ---------- 5. Raum und Zentrum ----------
// Gegner hat mindestens zwei Bauern im Zentrum (c-f-Linie, 4./5. Reihe aus seiner Sicht), c keinen mehr auf d/e jenseits der 3. Reihe.
export function center(g, c) {
  const opp = ofType(g, !c, PAWN).filter(s => file(s) >= 2 && file(s) <= 5 && rr(s, !c) >= 3 && rr(s, !c) <= 4);
  const mine = ofType(g, c, PAWN).filter(s => (file(s) === 3 || file(s) === 4) && rr(s, c) >= 3);
  const dOpp = opp.filter(s => file(s) === 3 || file(s) === 4);
  return dOpp.length >= 2 && !mine.length ? [{ key: "zc", sqs: opp }] : [];
}

// ---------- 6. Koenigssicherheit ----------
// Koenigsumgebung von c (Koenigsfeld + Nachbarn): Wie viele gegnerische Figuren (ohne Bauern/Koenig) greifen dort an?
// Offene Linie vor dem Koenig: Linie des Koenigs oder daneben ohne eigenen Bauern, gegnerischer Turm/Dame darauf.
export function kingSafety(g, c) {
  const k = ofType(g, c, KING)[0];
  if (k === undefined || !ofType(g, !c, QUEEN).length) return [];         // ohne gegnerische Dame kaum Angriffsgefahr
  const zone = new Set([k, ...attacksOn(g, k)]), atk = [];
  for (let s = 0; s < 64; s++) {
    const p = g[s];
    if (!p || p.color === c || p.type === PAWN || p.type === KING) continue;
    if (attacksOn(g, s).some(t => zone.has(t))) atk.push(s);
  }
  const out = [];
  if (atk.length >= 3) out.push({ key: "ka", art: "ka", atk, k });
  for (let f = Math.max(0, file(k) - 1); f <= Math.min(7, file(k) + 1); f++) {
    let own = false, heavy = null;
    for (let r = 0; r < 8; r++) { const s = square(f, r), t = g[s]; if (isP(g, s, c)) own = true; if (t && t.color !== c && (t.type === ROOK || t.type === QUEEN)) heavy = s; }
    if (!own && heavy !== null) out.push({ key: `kf:${f}`, art: "kf", file: f, sq: heavy, k });
  }
  return out;
}

// ---------- 7. Figurenaktivitaet ----------
// Leichtfiguren und Tuerme von c mit hoechstens einem sicheren Feld (passiv/eingesperrt). Feld -> Herkunft ueber track().
export function passive(g, c) {
  const out = [];
  for (const s of ofType(g, c, KNIGHT, BISHOP, ROOK)) if (mobility(g, s) <= (g[s].type === ROOK ? 2 : 1)) out.push({ sq: s, type: g[s].type });
  return out;
}

// ---------- 8. Grossmeister-Faktoren (Phase GM) ----------
// Laeuferpaar: Der Gegner hat zwei Laeufer auf verschiedenen Farben, c nicht mehr.
const pairOf = (g, c) => { const b = ofType(g, c, BISHOP); return b.length >= 2 && new Set(b.map(lightSq)).size === 2; };
export function bishopPair(g, c) {
  return pairOf(g, !c) && !pairOf(g, c) ? [{ key: "lp", sqs: ofType(g, !c, BISHOP) }] : [];
}
// Mittelspiel: beide Seiten haben noch mindestens drei Figuren (ohne Bauern und Koenig)
const midgame = g => ofType(g, true, KNIGHT, BISHOP, ROOK, QUEEN).length >= 3 && ofType(g, false, KNIGHT, BISHOP, ROOK, QUEEN).length >= 3;
// Freibauer des Gegners im Mittelspiel: kein Bauer von c auf derselben oder einer Nachbarlinie vor ihm, ab seiner 4. Reihe,
// und entweder von einem Bauern gedeckt oder schon in der Haelfte von c (ab seiner 5. Reihe). Schluessel = Linie (der Bauer zieht weiter).
export function passers(g, c) {
  if (!midgame(g)) return [];
  const out = [], pa = pawnAttacks(g, !c), mine = ofType(g, c, PAWN);
  const seen = new Set();
  for (const s of ofType(g, !c, PAWN).sort((a, b) => rr(b, !c) - rr(a, !c))) {
    const f = file(s), r = rr(s, !c);
    if (seen.has(f) || r < 3) continue;
    seen.add(f);
    if (mine.some(q => Math.abs(file(q) - f) <= 1 && rr(q, !c) > r)) continue;
    const prot = pa.has(s);
    if (prot || r >= 4) out.push({ key: `fp:${f}`, sq: s, file: f, prot });
  }
  return out;
}
// Entwicklung: Leichtfiguren nicht mehr auf dem Ausgangsfeld + Rochade (Koenig auf der Grundreihe auf b/c/g-h-Seite)
const HOMEF = { [KNIGHT]: [1, 6], [BISHOP]: [2, 5] };
export function devScore(g, c) {
  let n = 0;
  const home = [];
  for (const t of [KNIGHT, BISHOP]) for (const f of HOMEF[t]) {
    const s = square(f, c ? 0 : 7);
    if (g[s] && g[s].type === t && g[s].color === c) home.push(s); else n++;
  }
  const k = ofType(g, c, KING)[0], castled = k !== undefined && rr(k, c) === 0 && (file(k) >= 6 || file(k) <= 2);
  return { n: n + (castled ? 1 : 0), home, castled };
}
// Entwicklungsrueckstand (nur Eroeffnung, beide Damen noch da): Gegner ist mindestens zwei Entwicklungsschritte voraus
export function devLag(g, c) {
  if (!ofType(g, c, QUEEN).length || !ofType(g, !c, QUEEN).length) return [];
  const a = devScore(g, c), b = devScore(g, !c);
  return b.n - a.n >= 2 ? [{ key: "ev", mine: a, theirs: b }] : [];
}
// Raumnachteil (Mittelspiel mit Damen): mindestens zwei gegnerische Bauern auf c-f stehen in der Haelfte von c (ab ihrer 5. Reihe),
// kein eigener Bauer auf c-f ist so weit. sqs: Felder in der Haelfte von c, die diese Bauern angreifen.
export function space(g, c) {
  if (!ofType(g, c, QUEEN).length || !ofType(g, !c, QUEEN).length || !midgame(g)) return [];
  const op = ofType(g, !c, PAWN).filter(s => file(s) >= 2 && file(s) <= 5 && rr(s, !c) >= 4);
  const mp = ofType(g, c, PAWN).filter(s => file(s) >= 2 && file(s) <= 5 && rr(s, c) >= 4);
  if (op.length < 2 || mp.length) return [];
  const ctl = [...new Set(op.flatMap(s => attacksOn(g, s)))].filter(t => rr(t, c) <= 3 && !isP(g, t, !c)).sort((a, b) => a - b);
  return [{ key: "rm", sqs: op.sort((a, b) => file(a) - file(b)), ctl }];
}
// Tausch Laeufer gegen Springer in der Variante: Wurde ein Laeufer von c gegen einen Springer des Gegners getauscht?
// -> { how, sq } | null. how: "own" (der Partiezug schlaegt mit dem Laeufer einen Springer), "mine" (spaeter in der Variante
// schlaegt ein Laeufer von c einen Springer), "nxb" (ein gegnerischer Springer schlaegt einen Laeufer von c), "net" (sonst, nur in der Bilanz)
function bishopForKnight(t, n, c) {
  let lostB = null, lostN = false, how = null, sq = null;
  for (let i = 0; i < n; i++) {
    const g = t.grids[i], m = t.moves[i], p = g[m.from_square], v = g[m.to_square];
    if (!v) continue;
    if (p.color !== c && v.type === BISHOP) { if (lostB === null) lostB = m.to_square; if (!how && p.type === KNIGHT) { how = "nxb"; sq = m.to_square; } }
    if (p.color === c && v.type === KNIGHT) { lostN = true; if (!how && p.type === BISHOP) { how = i === 0 ? "own" : "mine"; sq = m.to_square; } }
  }
  if (lostB === null || !lostN) return null;
  return how ? { how, sq } : { how: "net", sq: lostB };
}

// ---------- Varianten ----------
// Variante Zug fuer Zug auf dem Raster; verfolgt, wo die Steine der Ausgangsstellung stehen (Herkunftsfeld -> Feld).
export function track(g0, ucis, max = 12) {
  let g = g0.slice();
  const where = new Map(), grids = [g];
  for (let s = 0; s < 64; s++) if (g[s]) where.set(s, s);
  const ucisOk = [];
  for (let i = 0; i < Math.min(max, ucis.length); i++) {
    const m = typeof ucis[i] === "string" ? Move.from_uci(ucis[i]) : ucis[i];
    const p = g[m.from_square];
    if (!p) break;
    const ep = p.type === PAWN && file(m.from_square) !== file(m.to_square) && !g[m.to_square];
    const capSq = g[m.to_square] ? m.to_square : ep ? m.to_square + (p.color ? -8 : 8) : null;
    for (const [o, s] of where) {
      if (s === capSq) where.set(o, null);
    }
    for (const [o, s] of where) if (s === m.from_square) where.set(o, m.to_square);
    if (p.type === KING && Math.abs(file(m.to_square) - file(m.from_square)) === 2) {
      const rf = m.to_square > m.from_square ? m.from_square + 3 : m.from_square - 4, rt = m.to_square > m.from_square ? m.from_square + 1 : m.from_square - 1;
      for (const [o, s] of where) if (s === rf) where.set(o, rt);
    }
    g = gAfter(g, m);
    grids.push(g); ucisOk.push(m);
  }
  return { grids, where, moves: ucisOk };
}
// Ende der Variante: letzte ruhige Stellung (letzter Zug kein Schlag, keine Umwandlung). Gibt den Index in grids zurueck.
export function quietEnd(t) {
  let n = 0;
  for (let i = 0; i < t.moves.length; i++) {
    const g = t.grids[i], m = t.moves[i];
    if (!g[m.to_square] && !m.promotion && !(g[m.from_square].type === PAWN && file(m.from_square) !== file(m.to_square))) n = i + 1;
  }
  return n;
}

// ---------- Beleg-Regel ----------
// Merkmale einer Stellung aus Sicht von c (alles, was fuer c schlecht ist), als Map key -> Eintrag
function features(g, c, o = {}) {
  const F = new Map(), add = (area, x) => F.set(x.key, { area, ...x });
  // Phase GM: Laeuferpaar, Freibauer, Entwicklung (nur Eroeffnung), Raum
  for (const x of bishopPair(g, c)) add("paar", x);
  for (const x of passers(g, c)) add("frei", x);
  if (o.open) for (const x of devLag(g, c)) add("entw", x);
  for (const x of space(g, c)) add("raum", x);
  if (o.onlyGM) return F;
  for (const x of pawnWeaknesses(g, c)) add("bauern", x);
  for (const x of outposts(g, c)) add("feld", x);
  for (const x of badBishops(g, c)) add("laeufer", x);
  for (const x of lines(g, c)) add("linie", x);
  for (const x of coordination(g, c)) add("linie", x);
  for (const x of center(g, c)) add("zentrum", x);
  for (const x of kingSafety(g, c)) add("koenig", x);
  return F;
}
// Rang der Bereiche (wichtigster zuerst): Koenig vor Vorposten vor Linien vor Laeufer vor Bauern vor Zentrum vor Aktivitaet
const AREA_RANK = { koenig: 0, feld: 1, linie: 2, paar: 2.5, laeufer: 3, frei: 3.5, bauern: 4, entw: 4.5, zentrum: 5, raum: 5.5, aktiv: 6 };
export const GM_AREAS = new Set(["paar", "frei", "entw", "raum"]);

// b0: Raster vor dem Partiezug, me: Farbe des Ziehenden, lineA: [Partiezug, ...Widerlegung], lineB: beste Variante (uci)
// -> [{ area, key, ...Daten, endA, plyA, lineA (Zuege bis Ende) }] nach Wichtigkeit sortiert; leer, wenn kein Beleg
export function strategicFindings(g0, me, lineA, lineB, opts = {}) {
  const max = opts.plies || 12;
  const tA = track(g0, lineA, max), tB = track(g0, lineB, max);
  const nA = quietEnd(tA), nB = quietEnd(tB);
  // Beide Varianten muessen lang genug sein, sonst zeigt das Ende nichts Dauerhaftes
  if (nA < 4 || nB < 3) return [];
  const eA = tA.grids[nA], eB = tB.grids[nB], pA = tA.grids[nA - 2];
  // 1. Gleiches Material am Ende beider Varianten
  if (materialG(eA, me) !== materialG(eB, me)) return [];
  const fo = { open: !!opts.open, onlyGM: !!opts.onlyGM };
  const fA = features(eA, me, fo), fA2 = features(pA, me, fo), fB = features(eB, me, fo), f0 = features(g0, me, fo);
  const out = [];
  for (const [k, x] of fA) {
    if (!fA2.has(k) || fB.has(k) || f0.has(k)) continue;        // 2. dauerhaft, 3. bester Zug vermeidet es, 4. neu
    // Laeuferpaar: nur wenn in der Widerlegung wirklich ein eigener Laeufer gegen einen Springer getauscht wird
    if (x.area === "paar") {
      const tr = bishopForKnight(tA, nA, me);
      if (!tr) continue;
      x.trade = tr;
    }
    // 5. Der Gegner nutzt die Schwaeche am Ende der Variante
    if (x.area === "bauern") {
      const pr = pressure(eA, x.sq, me);
      if (!pr.atk.length && pr.blk === null) continue;
      if (x.art === "dbl" && !pr.atk.length) continue;
      x.pr = pr;
    }
    if (x.area === "koenig" && x.art === "ka") {
      // Angriff nur, wenn am Ende der besten Variante mindestens zwei Angreifer weniger stehen
      const kb = kingSafety(eB, me).find(y => y.art === "ka"), nb = kb ? kb.atk.length : (() => {
        const k = eB.findIndex(p => p && p.type === KING && p.color === me);
        const zone = new Set([k, ...attacksOn(eB, k)]);
        let n = 0; for (let s = 0; s < 64; s++) { const p = eB[s]; if (p && p.color !== me && p.type !== PAWN && p.type !== KING && attacksOn(eB, s).some(t => zone.has(t))) n++; }
        return n;
      })();
      if (x.atk.length - nb < 2) continue;
    }
    out.push({ ...x, endA: eA, plyA: nA });
  }
  if (opts.onlyGM) return out.sort((a, b) => AREA_RANK[a.area] - AREA_RANK[b.area]);
  // 7. Figurenaktivitaet: dieselbe Figur (Herkunftsfeld) ist am Ende der Widerlegung passiv, in der besten Variante aktiv (>= 4 sichere Felder)
  const pasA = new Set(passive(eA, me).map(x => x.sq)), pasA2 = new Set(passive(pA, me).map(x => x.sq));
  const whereA2 = track(g0, lineA, nA - 2).where;
  for (const [o, s] of tA.where) {
    if (s === null || !pasA.has(s)) continue;
    const s2 = whereA2.get(o), sb = tB.where.get(o);
    if (s2 === null || s2 === undefined || !pasA2.has(s2) || sb === null || sb === undefined) continue;
    if (mobility(eB, sb) < 4) continue;
    if (passive(g0, me).some(x => x.sq === o)) continue;           // war schon vorher passiv
    if (s === o && rr(o, me) === 0) continue;                       // unentwickelte Figur: das beschreiben die Eroeffnungsbefunde
    out.push({ area: "aktiv", key: `pas:${o}`, sq: s, type: eA[s].type, from: o, sqB: sb, mobA: mobility(eA, s), mobB: mobility(eB, sb), endA: eA, plyA: nA });
  }
  // Isolierter Doppelbauer: ein Befund statt zwei
  const res = out.filter(x => !(x.art === "dbl" && out.some(y => y.art === "iso" && y.file === x.file)));
  for (const x of res) if (x.art === "iso" && out.some(y => y.art === "dbl" && y.file === x.file)) x.doubled = true;
  return res.sort((a, b) => AREA_RANK[a.area] - AREA_RANK[b.area]);
}

// ---------- Texte ----------
const ACC = { [PAWN]: "den Bauern", [KNIGHT]: "den Springer", [BISHOP]: "den Läufer", [ROOK]: "den Turm", [QUEEN]: "die Dame", [KING]: "den König" };
const DAT = { [PAWN]: "dem Bauern", [KNIGHT]: "dem Springer", [BISHOP]: "dem Läufer", [ROOK]: "dem Turm", [QUEEN]: "der Dame", [KING]: "dem König" };
const NOM = { [PAWN]: "der Bauer", [KNIGHT]: "der Springer", [BISHOP]: "der Läufer", [ROOK]: "der Turm", [QUEEN]: "die Dame", [KING]: "der König" };
const NAMEN = { [KNIGHT]: "Springer", [BISHOP]: "Läufer", [ROOK]: "Turm", [QUEEN]: "Dame" };
const liste = a => a.length > 1 ? a.slice(0, -1).join(", ") + " und " + a[a.length - 1] : a[0] || "";
export const TAGS = {
  iso: "Isolierter Bauer", dbl: "Doppelbauer", bw: "Rückständiger Bauer", feld: "Vorposten für den Gegner", laeufer: "Schlechter Läufer",
  of: "Offene Linie abgegeben", hv: "Verdopplung zugelassen", r7: "Turm auf der 2. Reihe zugelassen", zentrum: "Zentrum aufgegeben", ka: "Königsangriff vorbereitet", kf: "Offene Linie vor dem König",
  aktiv: "Figur passiv",
  paar: "Läuferpaar abgegeben", frei: "Freibauer für den Gegner", entw: "Entwicklungsrückstand", raum: "Raumnachteil",
};
export const STRAT_TAGS = new Set(Object.values(TAGS));
export function tagOf(x) {
  return x.area === "bauern" ? TAGS[x.art] : x.area === "linie" ? TAGS[x.art] : x.area === "koenig" ? TAGS[x.art] : TAGS[x.area];
}
// Satz zum Befund. w: { san, opp, Opp, dein (Possessiv "dein"/"der eigene"), line (Variante bis zum Ende) }
export function textOf(x, w) {
  const g = x.endA, S = sqName;
  const tail = ` So steht es am Ende der Variante, nach ${w.bestSan} wäre das nicht passiert.`;
  switch (tagOf(x)) {
    case "Isolierter Bauer": case "Doppelbauer": case "Rückständiger Bauer": {
      const pr = x.pr, art = { iso: "isoliert: Kein eigener Bauer auf den Nachbarlinien kann ihn decken", dbl: `ein Doppelbauer auf der ${FL[x.file]}-Linie`, bw: "rückständig: Er kann nicht mehr gefahrlos vorrücken und kein Nachbarbauer deckt ihn" }[x.art];
      const use = pr.atk.length ? `${w.Opp} greift ihn mit ${liste(pr.atk.map(s => `${DAT[g[s].type]} auf ${S(s)}`))} an` : `${w.Opp} blockiert ihn mit ${DAT[g[pr.blk].type]} auf ${S(pr.blk)}`;
      return `Nach ${w.san} ist ${w.dein} Bauer auf ${S(x.sq)} ${art}. ${use}.${tail}`;
    }
    case "Vorposten für den Gegner":
      return `Nach ${w.san} bekommt ${w.opp} einen Vorposten auf ${S(x.sq)}: Dort steht ${NOM[x.type]}, gedeckt von einem Bauern, und kein ${w.eigener} Bauer kann ihn mehr vertreiben.${tail}`;
    case "Schlechter Läufer":
      return `Nach ${w.san} ist ${w.dein} Läufer auf ${S(x.sq)} schlecht: Die eigenen Bauern auf ${liste(x.fixed.map(S))} stehen fest auf seiner Farbe und sperren ihn ein.${tail}`;
    case "Offene Linie abgegeben":
      return `Nach ${w.san} besetzt ${w.opp} die offene ${FL[x.file]}-Linie mit dem Turm auf ${S(x.sq)}, ${w.deine} Türme haben dort nichts entgegenzusetzen.${tail}`;
    case "Verdopplung zugelassen": {
      const [b, f] = x.sqs;
      return `Nach ${w.san} stellt ${w.opp} ${ACC[g[f].type]} auf ${S(f)} und ${ACC[g[b].type]} auf ${S(b)} hintereinander auf die ${FL[x.file]}-Linie und drückt dort auf ${ACC[g[x.tgt].type]} auf ${S(x.tgt)}.${tail}`;
    }
    case "Turm auf der 2. Reihe zugelassen":
      return `Nach ${w.san} dringt ${w.opp} mit dem Turm auf ${S(x.sq)} in ${w.deine} zweite Reihe ein und greift dort Bauern und König an.${tail}`;
    case "Zentrum aufgegeben":
      return `Nach ${w.san} beherrscht ${w.opp} das Zentrum mit Bauern auf ${liste(x.sqs.map(S))}, ${w.deine} Bauern sind dort verschwunden. Das gibt ${w.opp === "der Gegner" ? "ihm" : "dem Gegner"} mehr Raum für die Figuren.${tail}`;
    case "Königsangriff vorbereitet":
      return `Nach ${w.san} richten sich ${x.atk.length} gegnerische Figuren auf die Felder um ${w.deinen} König auf ${S(x.k)} (${liste(x.atk.map(s => `${NAMEN[g[s].type]} ${S(s)}`))}).${tail}`;
    case "Offene Linie vor dem König":
      return `Nach ${w.san} ist die ${FL[x.file]}-Linie neben ${w.deinem} König offen, und ${w.opp} steht mit ${DAT[g[x.sq].type]} auf ${S(x.sq)} darauf.${tail}`;
    case "Läuferpaar abgegeben": {
      const ls = liste(x.sqs.map(S)), q = S(x.trade.sq), how = {
        own: `Mit ${w.san} ${w.gibst} ${w.deinen} Läufer für einen Springer her`,
        mine: `Nach ${w.san} ${w.tauschst} in der Variante ${w.deinen} Läufer auf ${q} gegen einen Springer`,
        nxb: `Nach ${w.san} schlägt ${w.opp} ${w.deinen} Läufer auf ${q} mit dem Springer`,
        net: `Nach ${w.san} wird ${w.dein} Läufer (zuerst auf ${q} geschlagen) gegen einen Springer getauscht`,
      }[x.trade.how];
      return `${how}. Danach hat ${w.opp} das Läuferpaar (am Ende der Variante Läufer auf ${ls}), ${w.du} nur noch einen Läufer. Zwei Läufer decken Felder beider Farben und werden stärker, je offener die Stellung wird.${tail}`;
    }
    case "Freibauer für den Gegner":
      return `Nach ${w.san} bekommt ${w.opp} einen Freibauern auf ${S(x.sq)}${x.prot ? ", gedeckt von einem Bauern" : ""}: Kein ${w.eigener} Bauer kann ihn mehr aufhalten, also müssen Figuren ihn bewachen.${tail}`;
    case "Entwicklungsrückstand": {
      const NAMS = { [KNIGHT]: "S", [BISHOP]: "L" }, home = x.mine.home.map(s => NAMS[g[s].type] + S(s));
      return `Nach ${w.san} ist ${w.opp} in der Entwicklung klar voraus: Am Ende der Variante hat ${w.opp} ${x.theirs.castled ? "rochiert und " : ""}${x.theirs.n - (x.theirs.castled ? 1 : 0)} Leichtfiguren entwickelt, bei ${w.dir} stehen noch ${liste(home)} auf der Grundreihe${x.mine.castled ? "" : ` und ${w.dein} König ist nicht rochiert`}.${tail}`;
    }
    case "Raumnachteil":
      return `Nach ${w.san} stehen die gegnerischen Bauern auf ${liste(x.sqs.map(S))} schon in ${w.deiner} Hälfte und nehmen ${w.deinen2} Figuren die Felder ${liste(x.ctl.map(S))}. Hinter ihnen ${w.hast} ${w.du} wenig Platz zum Umgruppieren.${tail}`;
    case "Figur passiv":
      return `Nach ${w.san} steht ${w.dein} ${NAMEN[x.type]} am Ende der Variante passiv auf ${S(x.sq)}: ${x.mobA === 1 ? "nur ein sicheres Feld" : x.mobA === 0 ? "kein sicheres Feld" : `nur ${x.mobA} sichere Felder`}. In der Variante nach ${w.bestSan} hat er auf ${S(x.sqB)} ${x.mobB}.`;
  }
  return "";
}

// ---------- Mehrzuegiger Plan der besten Variante (H10) ----------
// Die beste Variante fuehrt eine eigene Figur in mindestens zwei ruhigen Zuegen auf ein starkes Feld: Vorposten
// (Springer/Laeufer), offene Linie oder 2. Reihe des Gegners (Turm). Beleg wie bei den Befunden: gleiches Material am Ende
// beider Varianten, das Feld ist am Ende der besten Variante stark und war es vorher nicht, die Widerlegung erreicht
// diese Art von Feld nicht, die Figur endet nicht auf ihrem Ausgangsfeld. Kein Plan, wenn der Partiezug sofort getauscht wird.
// g0: Raster vor dem Partiezug, lineB: beste Variante, lineA: [Partiezug, ...Widerlegung] -> { type, path, art, sq } | null
export function planOf(g0, me, lineB, lineA, max = 12) {
  const tA = track(g0, lineA, max), tB = track(g0, lineB, max), nA = quietEnd(tA), nB = quietEnd(tB);
  if (nA < 4 || nB < 3) return null;
  const eA = tA.grids[nA], eB = tB.grids[nB];
  if (materialG(eA, me) !== materialG(eB, me)) return null;
  const m0 = tA.moves[0], m1 = tA.moves[1];
  if (m1 && m1.to_square === m0.to_square) return null;            // Partiezug wird sofort getauscht: dann geht es um den Tausch
  // Reihenfolge: 2. Reihe vor Vorposten vor offener Linie (das Staerkste zuerst nennen)
  const RANK = { r7: 0, op: 1, of: 2 };
  const strong = g => [...outposts(g, !me).map(x => ["op", x.sq]), ...lines(g, !me).map(x => [x.art, x.sq])].sort((x, y) => RANK[x[0]] - RANK[y[0]]);
  const before = new Set(strong(g0).map(([a, q]) => a + ":" + q)), inA = new Set(strong(eA).map(([a]) => a));
  for (const [art, sq] of strong(eB)) {
    if (before.has(art + ":" + sq) || inA.has(art)) continue;
    const o = [...tB.where].find(([, q]) => q === sq);
    if (!o || o[0] === sq) continue;
    let at = o[0], n = 0, cap = false;
    const path = [at];
    for (let i = 0; i < nB; i++) {
      const m = tB.moves[i];
      if (m.from_square !== at) continue;
      if (tB.grids[i][m.to_square]) cap = true;
      at = m.to_square; n++; path.push(at);
    }
    if (n < 2 || cap) continue;
    return { type: eB[sq].type, path, art, sq };
  }
  return null;
}
// "mit dem Plan Sd7–c5: Der Springer kommt auf den Vorposten c5"
export function planText(x) {
  const K = { [KNIGHT]: "S", [BISHOP]: "L", [ROOK]: "T", [QUEEN]: "D" }[x.type] || "", q = sqName(x.sq);
  const ziel = { op: `auf den Vorposten ${q}`, of: `auf die offene ${FL[file(x.sq)]}-Linie (${q})`, r7: `in die zweite Reihe des Gegners (${q})` }[x.art];
  return `mit dem Plan ${K}${x.path.map(sqName).join("–")}: ${NOM[x.type].replace(/^d/, "D")} kommt ${ziel}`;
}
