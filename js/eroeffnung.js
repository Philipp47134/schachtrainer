// Eroeffnungsanalyse (Phase I): Eroeffnung erkennen, Buchzuege und Abweichung, persoenliche Statistik,
// typische Fehler je Eroeffnung und Vorschlaege fuers Repertoire.
// Daten: lib/eroeffnungen.json, gebaut aus der Lichess-Liste "chess-openings" (CC0, siehe lib/eroeffnungen-LICENSE.txt)
// mit tests/werkzeuge/eroeffnungen-bauen.mjs. Erkannt wird ueber Stellungen (nicht Zugfolgen), damit Zugumstellungen passen.
// Keine Engine, keine Oberflaeche: getestet in tests/eroeffnung-unit.mjs.
import { Board } from "./pc.js";
import * as regeln from "./regeln.js";

export const VERSION = 1;
export const MAX_PLY = 40;                         // tiefer reicht keine Linie der Liste
export const OPEN_PLIES = regeln.OPENING_MOVES * 2;  // Eroeffnungsphase wie ueberall: bis Zug 12
export const MIN_GAMES = 5;                        // Statistik je Eroeffnung erst ab so vielen Partien
export const WEAK_GAMES = 8, WEAK_GAP = 0.15;      // schwache Eroeffnung: ab 8 Partien, 15 Prozentpunkte unter deinem Schnitt
export const REPEAT = 2;                           // typischer Fehler: gleiche Stellung, gleicher Zug, mindestens 2-mal
export const AFTER_DEV = 6;
export const BACK = 8;                            // so viele Halbzuege nach dem Buch wird noch nach Zugumstellungen gesucht                        // Fehler bis 6 Halbzuege nach einer Abweichung des Gegners zaehlen dazu

// 53-Bit-Hash (cyrb53) als Schluessel fuer Stellungen, base36
export function hash(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
// Stellung = Figuren, Seite am Zug, Rochaderechte (ohne en passant und Zugzaehler)
export const keyOf = b => hash(b.fen().split(" ").slice(0, 3).join(" "));

let D = null;
export function setDaten(json) {
  if (!json || !Array.isArray(json.n) || !json.p) throw new Error("Eröffnungsdaten ungültig");
  D = { names: json.n, map: new Map(Object.entries(json.p)), v: json.v || 0 };
}
export const bereit = () => !!D;
export const datenVersion = () => (D ? D.v : 0);
export const familie = name => (name || "").split(":")[0].trim();
export const variante = name => (name || "").includes(":") ? name.slice(name.indexOf(":") + 1).trim() : "";

// Erkennung einer Partie (moves = UCI). Ergebnis:
// eco, name (tiefste benannte Stellung, auch nach Zugumstellung), named (Halbzug dazu),
// book (Halbzuege am Stueck im Buch), dev (Abweichung: Halbzug-Index, Seite, Buchzuege an der Stelle) oder null,
// keys (Stellungsschluessel vor jedem Halbzug der Eroeffnungsphase) fuer die Statistik
export function erkenne(moves) {
  if (!D) return null;
  const b = new Board(), keys = [], n = Math.min(moves.length, MAX_PLY);
  let book = 0, inBook = true, named = -1, namedPly = 0;
  for (let i = 0; i <= n; i++) {
    if (i) b.push_uci(moves[i - 1]);
    const k = keyOf(b);
    if (i <= OPEN_PLIES) keys.push(k);
    const v = D.map.get(k);
    if (v === undefined) {
      inBook = false;
      // Zurueck ins Buch (Zugumstellung) kommt nur kurz nach dem Verlassen vor
      if (i >= OPEN_PLIES && i > Math.max(book, namedPly) + BACK) break;
      continue;
    }
    if (inBook) book = i;
    if (+v >= 0) { named = +v; namedPly = i; }
  }
  const [eco, name] = named >= 0 ? D.names[named] : ["", ""];
  let dev = null;
  if (book < moves.length && book < MAX_PLY) {
    const p = Board.fromMoves(moves.slice(0, book));
    const alt = [];
    for (const m of p.legal_moves()) {
      p.push(m);
      if (D.map.has(keyOf(p))) alt.push(m.uci());
      p.pop();
    }
    dev = { ply: book, white: book % 2 === 0, uci: moves[book], book: alt };
  }
  return { v: VERSION, dv: D.v, eco, name, named: namedPly, book, dev, keys };
}

// ---------- Statistik ----------
const score = (result, white) => result === "1/2-1/2" ? 0.5 : (result === "1-0") === white ? 1 : result === "1-0" || result === "0-1" ? 0 : null;

// liste: [{ id, me_white, result, info (erkenne), a (Analyse oder null), themes (weakness.game_themes oder null) }]
// Ergebnis: je Farbe Familien mit Varianten, typische Fehler, Abweichungen des Gegners, erste Zuege, Vorschlaege
export function statistik(liste) {
  const fam = new Map(), seen = new Map(), errs = new Map(), devs = new Map(), first = { w: new Map(), b: new Map() };
  const colorSum = { w: [0, 0], b: [0, 0] };
  for (const g of liste) {
    const white = !!g.me_white, col = white ? "w" : "b", s = score(g.result, white), info = g.info;
    if (s === null || !info) continue;
    colorSum[col][0] += s; colorSum[col][1]++;
    const fname = familie(info.name) || "Unbekannt", key = col + "|" + fname;
    if (!fam.has(key)) fam.set(key, { color: col, name: fname, eco: info.eco, n: 0, pts: 0, w: 0, d: 0, l: 0, book: 0, an: 0, errs: 0, firstErr: [], chance: [], themes: {}, vars: new Map(), devMe: 0, devOpp: 0, games: [] });
    const f = fam.get(key);
    f.n++; f.pts += s; f[s === 1 ? "w" : s === 0 ? "l" : "d"]++;
    f.book += info.book; f.games.push(g.id);
    if (info.dev) info.dev.white === white ? f.devMe++ : f.devOpp++;
    const vname = variante(info.name) || "Hauptlinie";
    if (!f.vars.has(vname)) f.vars.set(vname, { name: vname, eco: info.eco, n: 0, pts: 0 });
    const v = f.vars.get(vname); v.n++; v.pts += s;
    // Erster Zug (Weiss) bzw. Antwort auf den ersten Zug (Schwarz)
    const fk = white ? g.moves[0] : g.moves.slice(0, 2).join(" ");
    if (fk && (white || g.moves.length > 1)) { const x = first[col].get(fk) || { key: fk, n: 0, pts: 0 }; x.n++; x.pts += s; first[col].set(fk, x); }
    // Wie oft stand die Stellung bei dir auf dem Brett (fuer "3 von 4 Mal falsch")
    info.keys.forEach((k, i) => { if ((i % 2 === 0) === white && i < info.keys.length - 1) seen.set(k, (seen.get(k) || 0) + 1); });
    const a = g.a;
    if (!a || !a.moves) continue;
    f.an++;
    const mine = i => (i % 2 === 0) === white;
    let firstErr = null;
    for (let i = 0; i < Math.min(OPEN_PLIES, a.moves.length); i++) {
      const r = a.moves[i];
      if (!mine(i) || !regeln.isError(r)) continue;
      f.errs++;
      if (firstErr === null) firstErr = Math.floor(i / 2) + 1;
      const ek = info.keys[i] + ">" + r.uci;
      if (!errs.has(ek)) errs.set(ek, { key: info.keys[i], uci: r.uci, color: col, family: fname, n: 0, loss: 0, refs: [] });
      const e = errs.get(ek); e.n++; e.loss += r.loss || 0; e.refs.push({ id: g.id, ply: i + 1, t: g.end_time || 0 });
      // Fehler kurz nach einer Abweichung des Gegners: "Lerne die Antwort auf ..."
      const d = info.dev;
      if (d && d.white !== white && i > d.ply && i - d.ply <= AFTER_DEV) {
        const dk = info.keys[d.ply] + ">" + d.uci;
        if (!devs.has(dk)) devs.set(dk, { key: info.keys[d.ply], uci: d.uci, color: col, family: fname, n: 0, games: new Set(), refs: [] });
        const x = devs.get(dk);
        if (!x.games.has(g.id)) { x.games.add(g.id); x.n++; x.refs.push({ id: g.id, ply: d.ply + 1, err: i + 1, t: g.end_time || 0 }); }
      }
    }
    if (firstErr !== null) f.firstErr.push(firstErr);
    const p = a.pos && a.pos[OPEN_PLIES];
    if (p) f.chance.push(winFor(p.cp, white));
    for (const e of (g.themes && g.themes.errors) || []) if (e.ply <= OPEN_PLIES) for (const t of e.themes) if (t !== "opening") f.themes[t] = (f.themes[t] || 0) + 1;
  }
  const avg = c => colorSum[c][1] ? colorSum[c][0] / colorSum[c][1] : null;
  const med = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const families = [...fam.values()].map(f => ({
    color: f.color, name: f.name, eco: f.eco, n: f.n, w: f.w, d: f.d, l: f.l, score: f.pts / f.n,
    book: f.book / f.n / 2, analysed: f.an, errs: f.an ? f.errs / f.an : null, firstErr: med(f.firstErr),
    chance: mean(f.chance), devMe: f.devMe, devOpp: f.devOpp, enough: f.n >= MIN_GAMES,
    themes: Object.entries(f.themes).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([id, n]) => ({ id, n })),
    vars: [...f.vars.values()].sort((x, y) => y.n - x.n).map(v => ({ name: v.name, eco: v.eco, n: v.n, score: v.pts / v.n })),
    games: f.games,
  })).sort((x, y) => y.n - x.n);
  const typical = [...errs.values()].filter(e => e.n >= REPEAT)
    .map(e => ({ ...e, seen: Math.max(e.n, seen.get(e.key) || 0), loss: e.loss / e.n, refs: e.refs.sort((x, y) => y.t - x.t) }))
    .sort((x, y) => y.n * y.loss - x.n * x.loss);
  const answers = [...devs.values()].filter(d => d.n >= REPEAT)
    .map(d => ({ key: d.key, uci: d.uci, color: d.color, family: d.family, n: d.n, refs: d.refs.sort((x, y) => y.t - x.t) }))
    .sort((x, y) => y.n - x.n);
  const firsts = c => [...first[c].values()].filter(x => x.n >= MIN_GAMES).map(x => ({ ...x, score: x.pts / x.n })).sort((x, y) => y.n - x.n);
  const out = { avg: { w: avg("w"), b: avg("b") }, n: { w: colorSum.w[1], b: colorSum.b[1] }, families, typical, answers, first: { w: firsts("w"), b: firsts("b") } };
  out.tips = vorschlaege(out);
  out.jeEroeffnung = jeEroeffnung(out);
  return out;
}

// Lernkonto (I7): eigene Eroeffnungsfehler je Eroeffnung gezaehlt (nur ausgewertete Partien, bis Zug 12)
// { family, color, games, errs, perGame, repeated, firstErr }, meiste Fehler zuerst
export function jeEroeffnung(s) {
  const rep = new Map();
  for (const e of s.typical) rep.set(e.color + "|" + e.family, (rep.get(e.color + "|" + e.family) || 0) + 1);
  return s.families.filter(f => f.analysed && f.errs)
    .map(f => ({ family: f.name, color: f.color, games: f.analysed, errs: Math.round(f.errs * f.analysed), perGame: f.errs,
      repeated: rep.get(f.color + "|" + f.name) || 0, firstErr: f.firstErr }))
    .sort((x, y) => y.errs - x.errs || y.perGame - x.perGame);
}
const winFor = (cp, white) => 1 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, white ? cp : -cp))));

// Vorschlaege fuers Repertoire (nur Regeln, alle mit Beleg aus deinen Partien)
// kind: repeat (gleicher Fehler mehrmals), weak (Eroeffnung klar unter deinem Schnitt), answer (Antwort auf Abweichung lernen), first (bester erster Zug)
export function vorschlaege(s) {
  const tips = [];
  for (const e of s.typical.slice(0, 5)) tips.push({ kind: "repeat", color: e.color, family: e.family, n: e.n, seen: e.seen, loss: e.loss, ref: e.refs[0], uci: e.uci });
  for (const f of s.families) {
    const avg = s.avg[f.color];
    if (f.name !== "Unbekannt" && avg !== null && f.n >= WEAK_GAMES && f.score <= avg - WEAK_GAP)
      tips.push({ kind: "weak", color: f.color, family: f.name, n: f.n, score: f.score, avg, firstErr: f.firstErr });
  }
  for (const d of s.answers.slice(0, 3)) tips.push({ kind: "answer", color: d.color, family: d.family, n: d.n, ref: d.refs[0], uci: d.uci });
  for (const c of ["w", "b"]) {
    const list = c === "w" ? s.first.w : s.first.b;
    if (c === "w" && list.length >= 2) {
      const best = [...list].sort((x, y) => y.score - x.score)[0];
      if (best.score - (s.avg.w ?? best.score) >= 0.05) tips.push({ kind: "first", color: "w", key: best.key, n: best.n, score: best.score, avg: s.avg.w });
    }
  }
  return tips;
}

// Buchzug-Marke fuer die Zugliste: Halbzug i (0-basiert) ist ein Buchzug, wenn i < book
export const istBuch = (info, i) => !!info && i < info.book;

// ---------- Lektion zu einer eigenen Eroeffnung (I6 Drill, I8 Lektionen) ----------
// Nur aus Daten: Buchzuege aus der Liste, Linie/Abweichungen/Fehler aus deinen Partien. Die Engine-Pruefung (MultiPV)
// macht backend.openingLesson; hier nur der Plan ohne Engine.
export const LINE_STEPS = 4;      // so viele eigene Zuege der Hauptlinie (die tiefsten)
export const DRILL_STEPS = 4;     // so viele Abweich-/Fehlerstellungen
export const LINE_MIN = 2;        // Hauptlinie: Zug mindestens so oft in deinen Partien
export const BOOK_LIMIT = 0.05;   // Buchzug zaehlt als richtig, wenn er hoechstens 5 % Gewinnchance hinter Stockfishs bestem Zug liegt

// Buchzuege in einer Stellung: Zuege, die in eine Stellung der Liste fuehren, mit Namen, falls die Stellung benannt ist
export function buchZuege(b) {
  if (!D) return [];
  const out = [];
  for (const m of b.legal_moves()) {
    b.push(m);
    const v = D.map.get(keyOf(b));
    if (v !== undefined) out.push({ uci: m.uci(), name: +v >= 0 ? D.names[+v][1] : "" });
    b.pop();
  }
  return out;
}

// liste wie bei statistik(). Ergebnis: { color, family, n, score, line, steps: [{ kind, moves, played, n, loss, reply }] } oder null
// kind: line (Zug deiner haeufigsten Buchlinie), dev (du hast hier das Buch verlassen), err (Fehler bis Zug 12)
export function lektionPlan(liste, color, family) {
  const white = color === "w", mine = i => (i % 2 === 0) === white;
  const gs = liste.filter(g => !!g.me_white === white && g.info && (familie(g.info.name) || "Unbekannt") === family && score(g.result, white) !== null);
  if (!gs.length) return null;
  // Hauptlinie: Schritt fuer Schritt der haeufigste Buchzug deiner Partien
  const line = [], lineN = [];
  for (let ply = 0; ply < MAX_PLY; ply++) {
    const cnt = new Map();
    for (const g of gs) if (g.info.book > ply && line.every((u, i) => g.moves[i] === u)) cnt.set(g.moves[ply], (cnt.get(g.moves[ply]) || 0) + 1);
    const best = [...cnt].sort((x, y) => y[1] - x[1])[0];
    if (!best || best[1] < LINE_MIN) break;
    line.push(best[0]); lineN.push(best[1]);
  }
  const lineSteps = [];
  for (let ply = 0; ply < line.length; ply++) if (mine(ply)) lineSteps.push({ kind: "line", moves: line.slice(0, ply), played: line[ply], n: lineN[ply], loss: 0, reply: line[ply + 1] || null });
  // Fehler (bis Zug 12) und eigene Abweichungen, gleiche Stellung + gleicher Zug zusammengefasst
  const cand = new Map();
  const add = (kind, g, ply, u, loss) => {
    const k = g.info.keys[ply] + ">" + u;
    if (!cand.has(k)) cand.set(k, { kind, key: g.info.keys[ply], moves: g.moves.slice(0, ply), played: u, n: 0, loss: 0, games: new Set() });
    const c = cand.get(k);
    if (c.games.has(g.id)) return;
    c.games.add(g.id); c.n++; c.loss += loss || 0;
    if (kind === "err") c.kind = "err";
  };
  for (const g of gs) {
    const d = g.info.dev;
    if (d && d.white === white && d.ply < g.info.keys.length) add("dev", g, d.ply, d.uci, 0);
    const a = g.a;
    if (a && a.moves) for (let i = 0; i < Math.min(OPEN_PLIES, a.moves.length, g.info.keys.length); i++)
      if (mine(i) && regeln.isError(a.moves[i])) add("err", g, i, a.moves[i].uci, a.moves[i].loss);
  }
  // Linienzug, der in deinen Partien als Fehler markiert ist: wird zur Fehlerstellung
  const used = new Set();
  const keyAt = mv => keyOf(Board.fromMoves(mv));
  const steps = lineSteps.slice(-LINE_STEPS).map(st => {
    const k = keyAt(st.moves), c = cand.get(k + ">" + st.played);
    used.add(k);
    return c && c.kind === "err" ? { ...st, kind: "err", n: c.n, loss: c.loss / c.n } : st;
  });
  const drill = [...cand.values()].map(c => ({ ...c, loss: c.n ? c.loss / c.n : 0 }))
    .sort((x, y) => y.n - x.n || (y.kind === "err") - (x.kind === "err") || y.loss - x.loss);
  const nLine = steps.length;
  for (const c of drill) {
    if (steps.length >= nLine + DRILL_STEPS) break;
    if (used.has(c.key)) continue;
    used.add(c.key);
    steps.push({ kind: c.kind, moves: c.moves, played: c.played, n: c.n, loss: c.loss, reply: null });
  }
  const pts = gs.reduce((s, g) => s + score(g.result, white), 0);
  return { color, family, n: gs.length, score: pts / gs.length, line, steps };
}
