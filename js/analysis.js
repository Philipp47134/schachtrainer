// Partie-Analyse: Bewertung jeder Stellung, Zugklassen, Genauigkeit (Lichess-Formel), Erklaerungen.
import { Board, Move, STARTFEN, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, sqName, attackersOn } from "./pc.js";
import { MATE } from "./engine.js";
import { explain, explainFull, explainText } from "./explain.js";
export { explain, explainFull, explainText };
export { MATE };

export const VAL = { [PAWN]: 1, [KNIGHT]: 3, [BISHOP]: 3, [ROOK]: 5, [QUEEN]: 9, [KING]: 0 };
export const INACCURACY = 0.05, MISTAKE = 0.10, BLUNDER = 0.20;
export const NODES = 150000;     // Rechenaufwand pro Stellung
export const win = cp => 1 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, cp))));

// --- Material-Hilfen ---
export function see(grid, sq, color) {
  const target = grid[sq];
  if (!target || target.color === color) return 0;
  const atk = attackersOn(grid, color, sq);
  if (!atk.length) return 0;
  const v = t => t === KING ? 99 : VAL[t];
  const s0 = atk.reduce((a, s) => v(grid[s].type) < v(grid[a].type) ? s : a, atk[0]);
  if (grid[s0].type === KING && attackersOn(grid, !color, sq).length) return 0;
  const g = grid.slice();
  g[sq] = g[s0]; g[s0] = null;
  return Math.max(0, VAL[target.type] - see(g, sq, !color));
}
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
function threatened(a, sq, me) {
  const pc = a.piece_at(sq);
  if (!pc || pc.color === me) return false;
  if (pc.type === KING) return a.is_attacked_by(me, sq);
  const at = a.attackers(me, sq);
  if (!at.length) return false;
  const low = Math.min(...at.map(s => a.piece_type_at(s) === KING ? 99 : VAL[a.piece_type_at(s)]));
  return VAL[pc.type] >= 3 && (!a.is_attacked_by(pc.color, sq) || VAL[pc.type] > low);
}
// Greift der Zug zwei oder mehr Ziele gleichzeitig an (Gabel)? -> Liste der Figurtypen
export function fork_targets(b, m) {
  m = typeof m === "string" ? Move.from_uci(m) : m;
  if (!b.is_legal(m)) return [];
  const me = b.turn;
  b.push(m);
  let out = [];
  if (see(b.grid(), m.to_square, b.turn) < 2)
    out = b.attacks(m.to_square).filter(s => threatened(b, s, me)).map(s => b.piece_type_at(s));
  b.pop();
  return out.length >= 2 ? out : [];
}
export function material(b, color) {
  let m = 0;
  for (const [, p] of b.piece_map()) m += p.color === color ? VAL[p.type] : -VAL[p.type];
  return m;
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

// ---------- Nachanalyse (Phase 2): nur fuer relevante Fehler ----------
// Mehr Rechenzeit, MultiPV 3, lange Varianten bis zu einer ruhigen Stellung und eine Nullzug-Suche
// (Was droht der Gegner, wenn man selbst nicht zieht?). Ergebnis wird an der Zeile gespeichert (row.deep).
export const DEEP_VERSION = 1;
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
  out.ms = Date.now() - t0;
  return out;
}

// Ist der Zug ein echtes Opfer (Figur kann mit Gewinn geschlagen werden)?
function is_sac(b, m) {
  const pt = m.promotion || b.piece_type_at(m.from_square);
  if (pt === PAWN || pt === KING) return false;
  b.push(m);
  const mate = b.is_checkmate(), lost = see(b.grid(), m.to_square, b.turn);
  b.pop();
  if (mate) return false;
  if (b.is_capture(m)) return VAL[pt] - captured_value(b, m) >= 2 && lost >= VAL[pt];
  return lost >= 2;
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
  // bester Zug: !! oder ! ? Nie beim Zurueckschlagen oder Abtausch.
  const prev = b.peek();
  const recapture = prev && b.is_capture(m) && m.to_square === prev.to_square;
  const trade = b.is_capture(m) && gain(b, m) >= 0 && captured_value(b, m) >= VAL[b.piece_type_at(m.from_square)];
  if (!recapture && !trade && before < 0.9 && after >= 0.5) {
    if (is_sac(b, m) && (q.mate === null || q.mate * s > 0)) return "brilliant";
    if (p.second !== null && before - win(p.second * s) >= 0.15 && after - before > -0.01 && b.legal_moves().length > 1) return "great";
  }
  return "best";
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
export async function analyze(engine, moves, progress = () => {}, nodes = NODES, deep = null) {
  const deepFor = side => deep !== "off" && (deep === null || deep === side);
  const b = new Board(), pos = [];
  for (let i = 0; i <= moves.length; i++) {
    pos.push(await evaluate(engine, b, nodes, 2));
    progress((i + 1) / (moves.length + 1) * (deep === "off" ? 1 : 0.9));
    if (i < moves.length) b.push_uci(moves[i]);
  }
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
  const d = new Board(), todo = out.filter((r, i) => deepFor(i % 2 === 0) && isRelevant(r)).length;
  let done = 0;
  for (let i = 0; i < moves.length; i++) {
    const row = out[i], m = Move.from_uci(moves[i]);
    if (deepFor(d.turn) && isRelevant(row)) {
      try { row.deep = await deepen(engine, d, m, pos[i]); } catch (e) { console.error("Nachanalyse", i, e); }
      progress(0.9 + 0.1 * ++done / todo);
      [row.tag, row.text, row.tip] = explain(d, m, pos[i], pos[i + 1], row.cls, true, row.deep);
    }
    d.push(m);
  }
  const wins = pos.map(p => win(p.cp));
  return { acc_white: accuracy(wins, true), acc_black: accuracy(wins, false), moves: out, pos, dv: deep === "off" ? 0 : DEEP_VERSION };
}
