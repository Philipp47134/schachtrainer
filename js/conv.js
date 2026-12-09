// Konvertieren ueben: Angriffsstellungen (Port von conv.py)
import { Board, Move, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, WHITE, file, rank, square, NULL } from "./pc.js";
import { VAL, best_capture_gain, win } from "./analysis.js";

const CP_MIN = 500, CP_MAX = 1000, MAT_MIN = -3, MAT_MAX = 1, MATE_MIN = 5, ATTACK_MIN = 9, SANE = 60;
const FAST = { nodes: 3000 }, PRE = { nodes: 150000 }, CHECK = { nodes: 600000 };
const WEIGHT = { [KNIGHT]: 2, [BISHOP]: 2, [ROOK]: 3, [QUEEN]: 5 };

export function material(b, color) { let m = 0; for (const [, p] of b.piece_map()) m += p.color === color ? VAL[p.type] : -VAL[p.type]; return m; }

export function attack(b, winner) {
  const loser = !winner, ks = b.king(loser);
  if (ks === null) return { score: 0, att: 0, weight: 0, missing: 0, open: 0, queen: false };
  const kf = file(ks), kr = rank(ks), fwd = loser === WHITE ? 1 : -1;
  const files = [kf - 1, kf, kf + 1].filter(f => f >= 0 && f <= 7);
  const zone = new Set([ks]);
  for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) {
    const f = kf + df, r = kr + dr;
    if (f >= 0 && f < 8 && r >= 0 && r < 8) zone.add(square(f, r));
  }
  for (const f of files) { const r = kr + 2 * fwd; if (r >= 0 && r <= 7) zone.add(square(f, r)); }
  let att = 0, weight = 0;
  for (const [sq, p] of b.piece_map())
    if (p.color === winner && WEIGHT[p.type] && b.attacks(sq).some(s => zone.has(s))) { att++; weight += WEIGHT[p.type]; }
  const pawns = new Set(b.pieces(PAWN, loser));
  let missing = 0, opn = 0;
  for (const f of files) {
    const near = [1, 2].map(d => kr + d * fwd).filter(r => r >= 0 && r <= 7).map(r => square(f, r));
    if (!near.some(s => pawns.has(s))) missing++;
    if (![...pawns].some(s => file(s) === f)) opn++;
  }
  const home = loser === WHITE ? kr : 7 - kr, exposed = home >= 2 ? 2 : 0;
  const queen = b.pieces(QUEEN, winner).length > 0;
  return { score: weight + 2 * missing + opn + exposed, att, weight, missing, open: opn, queen };
}
export function attacking(b, winner) {
  const a = attack(b, winner);
  return a.score >= ATTACK_MIN && a.att >= 2 && a.missing >= 1 && a.queen;
}
function after(b, m, winner) { b.push(m); const s = attack(b, winner).score; b.pop(); return s; }
const choice = (items, weights) => {
  const t = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * t;
  for (let i = 0; i < items.length; i++) { r -= weights[i]; if (r <= 0) return items[i]; }
  return items[items.length - 1];
};

async function sane(engine, b, winner) {
  const infos = await engine.analyse(b.fen(), [], FAST, 4);
  const sc = infos.map(i => [Move.from_uci(i.pv[0]), i.score]), top = sc[0][1];
  const good = sc.filter(([, s]) => top - s <= SANE);
  const w = b.turn === winner && b.move_stack.length >= 10
    ? good.map(([m, s]) => Math.exp((s - top) / 25 + 0.35 * after(b, m, winner)))
    : good.map(([, s]) => Math.exp((s - top) / 25));
  return choice(good.map(g => g[0]), w);
}
async function weaker(engine, b, winner) {
  const infos = await engine.analyse(b.fen(), [], FAST, 10);
  const top = infos[0].score, me = b.turn, base = attack(b, winner).score, cands = [];
  for (const i of infos) {
    if (!i.pv.length || i.mate !== null) continue;
    const loss = top - i.score;
    if (loss >= 40 && loss <= 200) {
      const c = b.copy(false);
      for (const u of i.pv.slice(0, 4)) { const m = Move.from_uci(u); if (!c.is_legal(m)) break; c.push(m); }
      if (material(c, me) >= material(b, me) - 1) cands.push([Move.from_uci(i.pv[0]), after(b, Move.from_uci(i.pv[0]), winner) - base]);
    }
  }
  if (!cands.length) return null;
  return choice(cands.map(c => c[0]), cands.map(([, g]) => Math.exp(0.5 * Math.max(-4, Math.min(6, g)))));
}
function quiet(b) {
  if (b.is_check() || b.is_game_over()) return false;
  if (best_capture_gain(b) >= 2) return false;
  const n = b.copy(false); n.push(NULL);
  return best_capture_gain(n) < 2;
}
export function stored_ok(moves, color, cp, mat) {
  if (cp === null || cp === undefined || cp < CP_MIN || cp > CP_MAX || (mat || 0) < MAT_MIN || (mat || 0) > MAT_MAX) return false;
  try { return attacking(Board.fromMoves(moves), color === "w"); } catch { return false; }
}
// Ein Versuch -> {moves,color,cp,mat} oder null
export async function generate(engine) {
  const b = new Board(), winner = Math.random() < 0.5, end = 24 + Math.floor(Math.random() * 37);
  for (;;) {
    if (b.is_game_over() || b.move_stack.length > 80) return null;
    const n = b.move_stack.length;
    if (n >= end && b.turn === winner) break;
    if (n >= 20 && b.turn === winner && attacking(b, winner) && material(b, winner) >= MAT_MIN && material(b, winner) <= MAT_MAX && Math.random() < 0.5) break;
    let m = null;
    if (b.turn !== winner && n >= 8 && Math.random() < 0.6) m = await weaker(engine, b, winner);
    b.push(m || await sane(engine, b, winner));
  }
  const mat = material(b, winner);
  if (mat < MAT_MIN || mat > MAT_MAX || !attacking(b, winner) || !quiet(b)) return null;
  const pov = r => b.turn === winner ? r : { ...r, score: -r.score, mate: r.mate === null ? null : -r.mate };
  let s = pov((await engine.analyse(b.fen(), [], PRE, 1))[0]);
  if (s.mate !== null ? s.mate < MATE_MIN : !(s.score >= CP_MIN - 80 && s.score <= CP_MAX + 150)) return null;
  s = pov((await engine.analyse(b.fen(), [], CHECK, 1))[0]);
  let cp;
  if (s.mate !== null) { if (s.mate < MATE_MIN) return null; cp = CP_MAX; } else cp = s.score;
  if (cp < CP_MIN || cp > CP_MAX) return null;
  return { moves: b.move_stack.map(m => m.uci()), color: winner ? "w" : "b", cp, mat };
}
export { win };
