// Partie-Analyse: Bewertung jeder Stellung, Zugklassen, Genauigkeit (Lichess-Formel), Erklaerungen.
import { Board, Move, STARTFEN, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, sqName, attackersOn } from "./pc.js";
import { MATE } from "./engine.js";
import { explain, explainFull, explainText, needsZusatz } from "./explain.js";
import { VAL, see, fork_targets, is_sac, pinned_sac, material } from "./motive.js";
export { VAL, see, fork_targets, material };
export { explain, explainFull, explainText };
export { MATE };

import { INACCURACY, MISTAKE, BLUNDER } from "./regeln.js";
export { INACCURACY, MISTAKE, BLUNDER };
export const NODES = 150000;     // Rechenaufwand pro Stellung
export const win = cp => 1 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, cp))));

// --- Material-Hilfen (VAL, see und die Motive kommen aus motive.js) ---
export function captured_value(b, m) {
  m = typeof m === "string" ? Move.from_uci(m) : m;
  if (!b.is_capture(m)) return 0;
  return b.is_en_passant(m) ? 1 : VAL[b.piece_type_at(m.to_square)];
}
// Netto-Gewinn eines Schlagzugs (geschlagener Wert minus Rueckschlag)
export function gain(b, m) {
  m = typeof m === "string" ? Move.from_uci(m) : m;
  if (!b.is_capture(m)) return 0;
  const cap = captured_value(b, m);
  b.push(m);
  const r = cap - see(b.grid(), m.to_square, b.turn);
  b.pop();
  return r;
}
export function best_capture_gain(b) {
  let best = 0;
  for (const m of b.generate_legal_captures()) best = Math.max(best, gain(b, m));
  return best;
}
export function is_recapture(prev, last, m) {
  return prev.is_capture(last) && m.to_square === last.to_square;
}

// --- Deutsche Notation ---
const DE = { K: "K", Q: "D", R: "T", B: "L", N: "S" };
export const de = san => san.replace(/[KQRBN]/g, c => DE[c]);
export function san_de(b, m) { return de(b.san(m)); }
export function line_de(b, pv, n = 5) {
  const c = b.copy(false), out = [];
  for (let i = 0; i < Math.min(n, pv.length); i++) {
    const m = Move.from_uci(pv[i]), num = c.fullmove_number, white = c.turn;
    try { c.push(m); } catch (e) { break; }   // ungueltiger Zug: Variante hier beenden
    const s = de(c.last_san);
    out.push(white ? `${num}. ${s}` : i === 0 ? `${num}... ${s}` : s);
  }
  return out.join(" ");
}

// --- Engine-Bewertung (Sicht Weiss) ---
export function terminal(b) {
  if (b.is_checkmate()) return { cp: b.turn ? -MATE : MATE, mate: null, pv: [], second: null };
  if (b.is_stalemate() || b.is_insufficient_material()) return { cp: 0, mate: null, pv: [], second: null };
  return null;
}
const rootOf = b => b.root === STARTFEN ? "startpos" : b.root;
export async function evaluate(engine, b, nodes = NODES, multipv = 1) {
  const t = terminal(b);
  if (t) return t;
  const s = b.turn ? 1 : -1;
  // Mit Ausgangsstellung + Zugfolge statt nur FEN, damit die Engine Stellungswiederholungen (Remis) kennt
  const info = await engine.analyse(rootOf(b), b.move_stack.map(m => m.uci()), { nodes }, multipv);
  const top = info[0];
  return {
    cp: s * top.score, mate: top.mate === null ? null : s * top.mate, pv: top.pv.slice(0, 8),
    second: info[1] ? s * info[1].score : null,
  };
}

// Mehrere Linien in einer Suche (Aufgabenpruefung, F8). Mit Zugfolge (Wiederholungen bekannt).
// -> Liste nach multipv: {cp, mate, pv, score} aus Sicht der Seite am Zug
export async function searchLines(engine, b, nodes = NODES, multipv = 1, searchmoves = null) {
  return engine.analyse(rootOf(b), b.move_stack.map(m => m.uci()), { nodes }, multipv, searchmoves);
}

// ---------- Nachanalyse (Phase 2): nur fuer relevante Fehler ----------
// Mehr Rechenzeit, MultiPV 3, lange Varianten bis zu einer ruhigen Stellung und eine Nullzug-Suche
// (Was droht der Gegner, wenn man selbst nicht zieht?). Ergebnis wird an der Zeile gespeichert (row.deep).
export const DEEP_VERSION = 2;   // 2: nul2 = Drohung nach der Engine-Antwort (80-%-Plan Schritt 2)
export const DEEP = { nodes: 300000, multipv: 3, nullNodes: 100000, extNodes: 40000, minPlies: 16, maxPlies: 20 };
export const isRelevant = row => row && ["mistake", "blunder", "miss"].includes(row.cls) && !!row.best;
// Ruhig = letzter Zug war kein Schlag/keine Umwandlung und es steht kein Schach
function quietAfter(c, capOrPromo) { return !capOrPromo && !c.is_check(); }
// Variante auf 16-20 Halbzuege verlaengern: fehlende Zuege mit kurzen Suchen am Variantenende anhaengen,
// ab 16 Halbzuegen nur noch, solange die Stellung nicht ruhig ist.
async function longLine(engine, b, pv, cfg) {
  const c = b.copy(false), out = [];
  let quiet = false;
  const add = u => {
    const mv = Move.from_uci(u);
    if (!c.is_legal(mv)) return false;
    const cp = c.is_capture(mv) || !!mv.promotion;
    c.push(mv); out.push(u); quiet = quietAfter(c, cp);
    return true;
  };
  for (const u of pv) { if (out.length >= cfg.maxPlies || !add(u)) break; }
  for (let ext = 0; ext < 4 && out.length < cfg.maxPlies && (out.length < cfg.minPlies || !quiet); ext++) {
    if (c.is_game_over()) break;
    const info = await engine.analyse(c.fen(), [], { nodes: cfg.extNodes }, 1);
    const more = info[0] ? info[0].pv : [];
    if (!more.length) break;
    let n = 0;
    for (const u of more) {
      if (out.length >= cfg.maxPlies || (out.length >= cfg.minPlies && quiet)) break;
      if (!add(u)) break;
      n++;
    }
    if (!n) break;
  }
  return out;
}
const pack = (l, s) => ({ cp: s * l.score, mate: l.mate === null ? null : s * l.mate, pv: l.pv });
// b: Stellung vor dem Zug, m: Partiezug, p: Bewertung vor dem Zug (aus der Hauptanalyse, Sicht Weiss)
// -> { v, p: {cp, mate, pv, alt}, q: {cp, mate, pv, alt}, nul: {cp, mate, pv} | null, ms }  (Sicht Weiss)
export async function deepen(engine, b, m, p, cfg = DEEP) {
  const t0 = Date.now();
  m = typeof m === "string" ? Move.from_uci(m) : m;
  const s = b.turn ? 1 : -1, out = { v: DEEP_VERSION, p: null, q: null, nul: null };
  // 1. vor dem Zug: MultiPV 3. Bester Zug bleibt der aus der Hauptanalyse (Pfeil und Text passen zusammen).
  const want = p && p.pv && p.pv[0];
  let lines = await engine.analyse(b.fen(), [], { nodes: cfg.nodes }, cfg.multipv);
  let top = lines.find(l => l.pv[0] === want);
  if (!top && want) top = (await engine.analyse(b.fen(), [], { nodes: cfg.nodes }, 1, [want]))[0];
  top = top || lines[0];
  if (top) out.p = { ...pack(top, s), pv: await longLine(engine, b, top.pv, cfg), alt: lines.filter(l => l !== top).map(l => pack(l, s)) };
  // 2. nach dem Zug: MultiPV 3 fuer die Widerlegung und gleichwertige Alternativen
  const a = b.copy(false); a.push(m);
  const t = terminal(a);
  if (t) out.q = { cp: t.cp, mate: null, pv: [], alt: [] };
  else {
    const la = await engine.analyse(a.fen(), [], { nodes: cfg.nodes }, cfg.multipv);
    if (la.length) out.q = { ...pack(la[0], -s), pv: await longLine(engine, a, la[0].pv, cfg), alt: la.slice(1).map(l => pack(l, -s)) };
  }
  // 3. Nullzug: Was droht der Gegner in der Stellung vor dem Zug?
  if (!b.is_check()) {
    const f = b.fen().split(" "); f[1] = f[1] === "w" ? "b" : "w"; f[3] = "-";
    const n = new Board(f.join(" "));
    if (!n.is_check() && !n.is_game_over()) {
      const ln = await engine.analyse(n.fen(), [], { nodes: cfg.nullNodes }, 1);
      if (ln[0]) out.nul = { ...pack(ln[0], -s), pv: await longLine(engine, n, ln[0].pv, { ...cfg, minPlies: 2, maxPlies: 12 }) };
    }
  }
  // 4. Nullzug nach der Engine-Antwort (Schritt 2, 80-%-Plan): Was droht der Gegner, wenn man auf seine Antwort nicht reagiert?
  const r0 = out.q && out.q.pv && out.q.pv[0];
  if (r0 && !t) {
    const ar = a.copy(false); const rm = Move.from_uci(r0);
    if (ar.is_legal(rm)) {
      ar.push(rm);
      if (!ar.is_check() && !ar.is_game_over()) {
        const f = ar.fen().split(" "); f[1] = f[1] === "w" ? "b" : "w"; f[3] = "-";
        const n = new Board(f.join(" "));
        if (!n.is_check() && !n.is_game_over()) {
          const ln = await engine.analyse(n.fen(), [], { nodes: cfg.nullNodes }, 1);
          if (ln[0]) out.nul2 = { ...pack(ln[0], -s), pv: await longLine(engine, n, ln[0].pv, { ...cfg, minPlies: 2, maxPlies: 12 }) };
        }
      }
    }
  }
  out.ms = Date.now() - t0;
  return out;
}

// Phase J (Philipp 15.12.): Zusatzsuche nur für Fehler, die nach 1–3 Zügen mit den Regeln unerklärt bleiben.
// Die besten drei Antworten des Gegners werden tiefer gerechnet und lang (bis 24 Halbzüge) weitergespielt, dazu die beste
// eigene Variante. Die Erklärung nennt einen Grund nur, wenn alle gleich starken Antworten ihn zeigen (explain.js zusatzGrund).
export const ZUSATZ_VERSION = 1;
export const ZUSATZ = { nodes: 1000000, multipv: 3, extNodes: 100000, minPlies: 20, maxPlies: 24, window: 80 };
export async function zusatz(engine, b, m, p, cfg = ZUSATZ) {
  const t0 = Date.now();
  m = typeof m === "string" ? Move.from_uci(m) : m;
  const s = b.turn ? 1 : -1, out = { v: ZUSATZ_VERSION, p: null, q: [] };
  const want = p && p.pv && p.pv[0];
  const lb = want ? await engine.analyse(b.fen(), [], { nodes: cfg.nodes }, 1, [want]) : await engine.analyse(b.fen(), [], { nodes: cfg.nodes }, 1);
  if (lb[0]) out.p = { ...pack(lb[0], s), pv: await longLine(engine, b, lb[0].pv, cfg) };
  const a = b.copy(false); a.push(m);
  if (!terminal(a)) {
    const la = await engine.analyse(a.fen(), [], { nodes: cfg.nodes }, cfg.multipv);
    const top = la[0];
    // gleich starke Antworten: höchstens window Centipawns schwächer als die beste (Matt: gleiche Richtung)
    const near = l => top.mate !== null ? l.mate !== null && Math.sign(l.mate) === Math.sign(top.mate) : l.mate === null && Math.abs(l.score - top.score) <= cfg.window;
    for (const l of la.filter(near)) out.q.push({ ...pack(l, -s), pv: await longLine(engine, a, l.pv, cfg) });
  }
  out.ms = Date.now() - t0;
  return out;
}

// Zusatzsuche für eine Zeile, falls die Erklärung mit der Nachanalyse unerklärt bleibt (sonst null). Ergebnis gehört nach deep.z.
export async function zusatzRow(engine, b, m, p, q, cls, deep) {
  if (!deep || !deep.p || !deep.q) return null;
  const r = explainFull(b, typeof m === "string" ? Move.from_uci(m) : m, p, q, cls, true, deep);
  return needsZusatz(r) ? zusatz(engine, b, m, p) : null;
}

// Opfer beim Zurückschlagen (25.12., Sxb5 gegen Bartolomeo1979, bei chess.com !!): Die zurückschlagende Figur kann selbst mit
// klarem Verlust geschlagen werden. Hing sie schon vorher, ist es kein Opfer, sondern sie nimmt nur noch etwas mit.
function recaptureSac(b, m) {
  return is_sac(b, m) && see(b.grid(), m.from_square, !b.turn) < 2;
}
// Klassen alter Analysen nachziehen: "best" beim Zurückschlagen kann jetzt "brilliant" sein; "brilliant" fällt weg, wenn der
// Gegner nur wegen einer Fesselung nicht nehmen kann. Alle anderen Klassen bleiben.
export function currentCls(b, m, p, q, cls) {
  if (cls === "brilliant") return pinned_sac(b, m, q.pv && q.pv[0]) ? classify(b, m, p, q, 0, 0) : cls;
  const prev = cls === "best" ? b.peek() : null;
  if (!prev || m.to_square !== prev.to_square || !b.is_capture(m)) return cls;
  return classify(b, m, p, q, 0, 0) === "brilliant" ? "brilliant" : cls;
}

export function classify(b, m, p, q, loss, prevLoss, pp = null) {
  const me = b.turn, s = me ? 1 : -1, isBest = p.pv[0] === m.uci();
  const before = win(p.cp * s), after = win(q.cp * s);
  if (isBest) loss = 0;
  if (loss >= MISTAKE) {
    // verpasst: Der Gegner hat davor gepatzt, und man steht danach nicht besser als vor dessen Fehler
    if (prevLoss >= MISTAKE && pp && after >= win(pp.cp * s) - 0.05) return "miss";
    return loss >= BLUNDER ? "blunder" : "mistake";
  }
  if (loss >= INACCURACY) return "inaccuracy";
  if (!isBest) return loss < 0.02 ? "excellent" : "good";
  // bester Zug: !! oder ! ? Nie beim Abtausch; beim Zurueckschlagen nur !!, wenn die Figur dabei geopfert wird.
  // Kein !!, wenn die Figur nur wegen einer Fesselung nicht geschlagen werden kann.
  const prev = b.peek();
  const recapture = prev && b.is_capture(m) && m.to_square === prev.to_square;
  const trade = b.is_capture(m) && gain(b, m) >= 0 && captured_value(b, m) >= VAL[b.piece_type_at(m.from_square)];
  if (!trade && before < 0.9 && after >= 0.5) {
    if ((recapture ? recaptureSac(b, m) : is_sac(b, m)) && (q.mate === null || q.mate * s > 0) && !pinned_sac(b, m, q.pv && q.pv[0])) return "brilliant";
    if (!recapture && p.second !== null && before - win(p.second * s) >= 0.15 && after - before > -0.01 && b.legal_moves().length > 1) return "great";
  }
  return "best";
}

// Aufträge auf mehrere Engines verteilen: Jede Engine nimmt sich den nächsten freien Auftrag (Reihenfolge wie in items).
export async function parallel(lanes, items, fn) {
  let next = 0;
  await Promise.all(lanes.map(async e => { while (next < items.length) { const k = next++; await fn(e, items[k], k); } }));
}

// Lichess-Genauigkeit
function accuracy(wins, white) {
  const n = wins.length - 1;
  if (n < 2) return null;
  const pct = wins.map(w => w * 100);
  const win_ = Math.max(2, Math.min(8, Math.floor(n / 10)));
  const windows = [];
  for (let i = 0; i < Math.min(win_, n + 1) - 2; i++) windows.push(pct.slice(0, win_));
  for (let i = 0; i + win_ <= pct.length; i++) windows.push(pct.slice(i, i + win_));
  const sd = a => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
  const weights = windows.map(w => Math.max(0.5, Math.min(12, sd(w))));
  let ws = 0, wt = 0, hs = 0, hn = 0;
  for (let i = 0; i < n; i++) {
    if ((i % 2 === 0) !== white) continue;
    const b = white ? pct[i] : 100 - pct[i], a = white ? pct[i + 1] : 100 - pct[i + 1];
    const acc = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * Math.max(0, b - a)) - 3.1669 + 1));
    const w = weights[i] ?? 1;
    ws += acc * w; wt += w; hs += 1 / Math.max(acc, 1); hn++;
  }
  if (!hn) return null;
  return Math.round(((ws / wt) + hn / hs) / 2 * 10) / 10;
}

// moves: UCI-Liste. progress(f): 0..1. -> {acc_white, acc_black, moves, pos}
// deep: null = alle Seiten, true/false = nur Weiss/Schwarz (eigene Fehler), "off" = keine Nachanalyse
// extra: weitere Engines (eigene Worker), die parallel mitrechnen. Ergebnis wie mit einer Engine, nur schneller.
export async function analyze(engine, moves, progress = () => {}, nodes = NODES, deep = null, extra = []) {
  const deepFor = side => deep !== "off" && (deep === null || deep === side);
  const lanes = [engine, ...extra];
  // Grundanalyse: Die Stellungen werden in zusammenhängende Abschnitte geteilt, je Engine einer (Hash bleibt innerhalb
  // eines Abschnitts warm). Mit nur einer Engine genau wie früher: alle Stellungen der Reihe nach.
  const n = moves.length + 1, pos = new Array(n), per = Math.ceil(n / lanes.length);
  let ready = 0;
  await Promise.all(lanes.map(async (e, k) => {
    const from = k * per, to = Math.min(n, from + per);
    if (from >= to) return;
    const b = new Board();
    for (let i = 0; i < from; i++) b.push_uci(moves[i]);
    for (let i = from; i < to; i++) {
      pos[i] = await evaluate(e, b, nodes, 2);
      progress(++ready / n * (deep === "off" ? 1 : 0.9));
      if (i < moves.length) b.push_uci(moves[i]);
    }
  }));
  const out = [], c = new Board();
  for (let i = 0; i < moves.length; i++) {
    const m = Move.from_uci(moves[i]), p = pos[i], q = pos[i + 1], s = c.turn ? 1 : -1;
    const loss = Math.round(Math.max(0, win(p.cp * s) - win(q.cp * s)) * 1000) / 1000;
    const row = { uci: moves[i], san: san_de(c, m) };
    row.cls = classify(c, m, p, q, loss, i ? out[i - 1].loss : 0, i ? pos[i - 1] : null);
    row.loss = row.cls === "best" || row.cls === "great" || row.cls === "brilliant" ? Math.min(loss, 0.017) : loss;
    if (row.cls === "best" || row.cls === "great") row.loss = 0;
    if (p.pv[0] && p.pv[0] !== moves[i]) {
      row.best = p.pv[0]; row.best_san = san_de(c, p.pv[0]); row.line = line_de(c, p.pv, 5);
      if (loss >= INACCURACY && !(deepFor(c.turn) && isRelevant(row))) [row.tag, row.text, row.tip] = explain(c, m, p, q, row.cls);
    }
    out.push(row);
    c.push(m);
  }
  // Nachanalyse nur fuer relevante Fehler (Fehler, Patzer, verpasst) der gewaehlten Seite(n)
  const d = new Board(), todo = [];
  for (let i = 0; i < moves.length; i++) {
    if (deepFor(d.turn) && isRelevant(out[i])) todo.push([i, d.copy()]);
    d.push(Move.from_uci(moves[i]));
  }
  let done = 0;
  // Jeder Fehler wird ganz von einer Engine gerechnet (Nachanalyse + Zusatzsuche); mehrere Engines teilen sich die Fehler.
  await parallel(lanes, todo, async (e, [i, b]) => {
    const row = out[i], m = Move.from_uci(moves[i]);
    try { row.deep = await deepen(e, b, m, pos[i]); } catch (err) { console.error("Nachanalyse", i, err); }
    // Phase J: Zusatzsuche nur für Fehler, die nach der Nachanalyse unerklärt bleiben
    try { const z = await zusatzRow(e, b, m, pos[i], pos[i + 1], row.cls, row.deep); if (z) row.deep.z = z; if (row.deep) row.deep.zv = ZUSATZ_VERSION; } catch (err) { console.error("Zusatzsuche", i, err); }
    progress(0.9 + 0.1 * ++done / todo.length);
    [row.tag, row.text, row.tip] = explain(b, m, pos[i], pos[i + 1], row.cls, true, row.deep);
  });
  const wins = pos.map(p => win(p.cp));
  return { acc_white: accuracy(wins, true), acc_black: accuracy(wins, false), moves: out, pos, dv: deep === "off" ? 0 : DEEP_VERSION, zv: deep === "off" ? 0 : ZUSATZ_VERSION };
}
