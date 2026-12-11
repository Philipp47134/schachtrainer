// Partie-Analyse: Bewertung jeder Stellung, Zugklassen, Genauigkeit (Lichess-Formel), Erklaerungen.
import { Board, Move, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, sqName, attackersOn } from "./pc.js";
import { MATE } from "./engine.js";
export { MATE };

export const VAL = { [PAWN]: 1, [KNIGHT]: 3, [BISHOP]: 3, [ROOK]: 5, [QUEEN]: 9, [KING]: 0 };
export const INACCURACY = 0.05, MISTAKE = 0.10, BLUNDER = 0.20;
export const NODES = 150000;     // Rechenaufwand pro Stellung
const NAME = { [PAWN]: "Bauer", [KNIGHT]: "Springer", [BISHOP]: "Läufer", [ROOK]: "Turm", [QUEEN]: "Dame", [KING]: "König" };
const NAME_ACC = { ...NAME };   // gleiche Form im Text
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
    const m = Move.from_uci(pv[i]);
    if (!c.is_legal(m)) break;
    const num = c.fullmove_number;
    if (c.turn) out.push(`${num}. ${san_de(c, m)}`);
    else out.push(i === 0 ? `${num}... ${san_de(c, m)}` : san_de(c, m));
    c.push(m);
  }
  return out.join(" ");
}

// --- Engine-Bewertung (Sicht Weiss) ---
export function terminal(b) {
  if (b.is_checkmate()) return { cp: b.turn ? -MATE : MATE, mate: null, pv: [], second: null };
  if (b.is_stalemate() || b.is_insufficient_material()) return { cp: 0, mate: null, pv: [], second: null };
  return null;
}
export async function evaluate(engine, b, nodes = NODES, multipv = 1) {
  const t = terminal(b);
  if (t) return t;
  const s = b.turn ? 1 : -1;
  const info = await engine.analyse(b.root === undefined ? b.fen() : b.fen(), [], { nodes }, multipv);
  const top = info[0];
  return {
    cp: s * top.score, mate: top.mate === null ? null : s * top.mate, pv: top.pv.slice(0, 8),
    second: info[1] ? s * info[1].score : null,
  };
}

// Wie viel Material gewinnt die Seite am Zug entlang der Variante (nach vollen Zugpaaren)?
function line_gain(b, pv, plies = 6) {
  const me = b.turn, c = b.copy(false), base = material(b, me);
  let best = null, n = 0;
  for (let i = 0; i < Math.min(plies, pv.length); i++) {
    const m = Move.from_uci(pv[i]);
    if (!c.is_legal(m)) break;
    c.push(m); n = i + 1;
    if (i % 2 === 1) best = best === null ? material(c, me) - base : Math.max(best, material(c, me) - base);
  }
  if (n % 2 === 1) {
    const last = Move.from_uci(pv[n - 1]);
    const v = material(c, me) - base - see(c.grid(), last.to_square, c.turn);
    best = best === null ? v : Math.max(best, v);
  }
  return best ?? 0;
}
const listDe = types => {
  const n = types.map(t => NAME[t]);
  return n.length > 1 ? n.slice(0, -1).join(", ") + " und " + n[n.length - 1] : n[0];
};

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

export function explain(b, m, p, q, cls) {
  const me = b.turn, s = me ? 1 : -1, best = p.pv[0];
  const bestSan = best ? san_de(b, best) : "";
  const better = best && best !== m.uci() ? ` Besser war ${bestSan}.` : "";
  const after = b.copy(false); after.push(m);
  const nb = n => `${n}`;
  // Matt verpasst / zugelassen
  if (p.mate !== null && p.mate * s > 0 && !(q.mate !== null && q.mate * s > 0))
    return ["Matt verpasst", `Hier gab es Matt in ${nb(p.mate * s)}: ${line_de(b, p.pv, 7)}.`];
  if (q.mate !== null && q.mate * s < 0 && !(p.mate !== null && p.mate * s < 0))
    return ["Matt zugelassen", `Das erlaubt Matt in ${nb(-q.mate * s)}: ${line_de(after, q.pv, 6)}.${better}`];
  // eigener Fehler: was gewinnt der Gegner?
  if (q.pv.length) {
    const reply = Move.from_uci(q.pv[0]);
    if (after.is_legal(reply)) {
      const fk = fork_targets(after, reply);
      if (fk.length >= 2 && line_gain(after, q.pv) >= 2)
        return ["Gabel zugelassen", `${san_de(after, reply)} greift ${listDe(fk)} gleichzeitig an.${better}`];
      if (b.is_capture(m) && after.is_capture(reply) && reply.to_square === m.to_square && gain(b, m) < 0)
        return ["Schlechter Tausch", `Du gibst mehr her, als du bekommst: ${san_de(after, reply)} schlägt zurück.${better}`];
      if (after.is_capture(reply) && gain(after, reply) >= 2) {
        const t = after.piece_type_at(reply.to_square);
        const tag = reply.to_square === m.to_square ? "Figur hängen gelassen" : "Figur eingestellt";
        const txt = reply.to_square === m.to_square
          ? `${NAME[t]} auf ${sqName(reply.to_square)} war nicht ausreichend gedeckt: ${san_de(after, reply)}.${better}`
          : `${NAME[t]} auf ${sqName(reply.to_square)} geht verloren: ${san_de(after, reply)}.${better}`;
        return [tag, txt];
      }
      const lg = line_gain(after, q.pv);
      if (lg >= 2) return ["Taktik des Gegners übersehen", `Der Gegner gewinnt Material mit ${line_de(after, q.pv, 5)}.${better}`];
      if (lg === 1) return ["Bauer verloren", `Das kostet einen Bauern: ${line_de(after, q.pv, 4)}.${better}`];
    }
  }
  // verpasste Chance
  if (best) {
    const bm = Move.from_uci(best);
    if (b.is_capture(bm) && gain(b, bm) >= 2) {
      const t = b.piece_type_at(bm.to_square);
      return ["Freies Material übersehen", `${bestSan} gewinnt Material (${NAME_ACC[t] || "Bauer"} auf ${sqName(bm.to_square)}).`];
    }
    const fk = fork_targets(b, bm);
    if (fk.length >= 2 && line_gain(b, p.pv) >= 2) return ["Gabel übersehen", `${bestSan} greift ${listDe(fk)} gleichzeitig an.`];
    const lg = line_gain(b, p.pv);
    if (lg >= 2) return ["Taktik übersehen", `Material zu gewinnen war mit ${line_de(b, p.pv, 5)}.`];
    if (lg === 1) return ["Bauerngewinn übersehen", `Einen Bauern gewinnt ${line_de(b, p.pv, 4)}.`];
  }
  return ["Stellung verschlechtert", `Kein direkter Materialverlust, aber deine Stellung wird schlechter.${better}${best ? ` Idee: ${line_de(b, p.pv, 5)}.` : ""}`];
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
export async function analyze(engine, moves, progress = () => {}, nodes = NODES) {
  const b = new Board(), pos = [];
  for (let i = 0; i <= moves.length; i++) {
    pos.push(await evaluate(engine, b, nodes, 2));
    progress((i + 1) / (moves.length + 1));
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
      if (loss >= INACCURACY) [row.tag, row.text] = explain(c, m, p, q, row.cls);
    }
    out.push(row);
    c.push(m);
  }
  const wins = pos.map(p => win(p.cp));
  return { acc_white: accuracy(wins, true), acc_black: accuracy(wins, false), moves: out, pos };
}
