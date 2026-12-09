// Bots (Port von bots.py): schwache Stufen waehlen mit Zufall, starke nutzen Stockfishs Elo-Begrenzung.
import { Move, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, WHITE, file, rank, sqIdx } from "./pc.js";

export const LEVELS = [
  { id: 400, name: "Anfänger", depth: 1, temp: 160, slip: 0.3 },
  { id: 600, name: "Gelegenheitsspieler", depth: 2, temp: 110, slip: 0.2 },
  { id: 800, name: "Hobbyspieler", depth: 3, temp: 75, slip: 0.13 },
  { id: 1000, name: "Vereinsneuling", depth: 4, temp: 50, slip: 0.08 },
  { id: 1200, name: "Fortgeschritten", depth: 5, temp: 32, slip: 0.04 },
  { id: 1500, name: "Vereinsspieler", elo: 1500 },
  { id: 1800, name: "Starker Vereinsspieler", elo: 1800 },
  { id: 2200, name: "Meisterkandidat", elo: 2200 },
  { id: 3500, name: "Volle Stärke" },
];
export const BY_ID = Object.fromEntries(LEVELS.map(l => [l.id, l]));
const HIDDEN_MIN = 110, HIDDEN_MAX = 450, HIDDEN_LOOK = 35, HIDDEN_DEPTH = 11;
const VALUE = { [PAWN]: 1, [KNIGHT]: 3, [BISHOP]: 3, [ROOK]: 5, [QUEEN]: 9 };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const choice = (items, weights) => {
  const t = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * t;
  for (let i = 0; i < items.length; i++) { r -= weights[i]; if (r <= 0) return items[i]; }
  return items[items.length - 1];
};
const pick = a => a[Math.floor(Math.random() * a.length)];

function mat(b, color) { let m = 0; for (const [, p] of b.piece_map()) if (VALUE[p.type]) m += p.color === color ? VALUE[p.type] : -VALUE[p.type]; return m; }
function drops(b, pv) {
  const me = b.turn, c = b.copy(false), start = mat(b, me), seen = [];
  for (let k = 1; k <= Math.min(7, pv.length); k++) {
    const m = Move.from_uci(pv[k - 1]);
    if (!c.is_legal(m)) break;
    c.push(m);
    if (k >= 4) seen.push(mat(c, me));
  }
  return seen.length ? start - Math.max(...seen) : 0;
}

export const OPEN_UNTIL = 12;
const CENTER = new Set(["d4", "e4", "d5", "e5"].map(sqIdx));
function home(b, color) {
  const sq = (color ? ["b1", "g1", "c1", "f1"] : ["b8", "g8", "c8", "f8"]).map(sqIdx);
  return sq.filter(s => { const p = b.piece_at(s); return p && p.color === color && (p.type === KNIGHT || p.type === BISHOP); }).length;
}
export function style(b, m) {
  const n = b.fullmove_number;
  if (n > OPEN_UNTIL || b.is_check()) return 0;
  const piece = b.piece_at(m.from_square);
  if (!piece) return 0;
  const me = b.turn, t = piece.type, cap = b.is_capture(m), fr = m.from_square, to = m.to_square;
  const attacked = b.is_attacked_by(!me, fr);
  const rk = me ? rank(fr) : 7 - rank(fr), trank = me ? rank(to) : 7 - rank(to), hm = home(b, me);
  let v = 0;
  if (b.is_castling(m)) v = 45;
  else if (t === KING) v = cap ? -10 : -45;
  else if (t === QUEEN) { if (!cap && !attacked) v = -20 - 12 * hm; }
  else if (t === KNIGHT || t === BISHOP) {
    if (rk === 0) {
      v = 30;
      if (t === KNIGHT && (file(to) === 0 || file(to) === 7)) v = 5;
      if (trank >= 5 && !cap) v -= 15;
    } else if (!cap && !attacked) v = -15 - 8 * hm;
  } else if (t === ROOK) { if (!cap && n <= 10) v = -20; }
  else if (t === PAWN && !cap) {
    const f = file(fr);
    if (f === 3 || f === 4) { v = rk === 1 ? 30 : 0; if (CENTER.has(to)) v += 10; }
    else if (f === 2) v = rk === 1 ? 8 : -5;
    else if (f === 5) v = -15;
    else v = rk === 1 ? -22 : -12;
  }
  const w = n <= OPEN_UNTIL - 4 ? 1 : (OPEN_UNTIL + 1 - n) / 5;
  return Math.round(v * w);
}

export class Bot {
  constructor(engine) { this.engine = engine; }
  async move(b, levelId) {
    const lv = BY_ID[levelId];
    if (lv.depth) return this.weak(b, lv);
    const u = await this.engine.play(b.fen(), [], 400, lv.elo || null);
    return Move.from_uci(u);
  }
  async weak(b, lv) {
    const infos = await this.engine.analyse(b.fen(), [], { depth: lv.depth }, 60);
    const scored = infos.filter(i => i.pv.length).map(i => [Move.from_uci(i.pv[0]), clamp(i.score, -1500, 1500)]);
    const top = scored[0][1];
    if (Math.random() < lv.slip) {
      let slips = scored.filter(([, s]) => top - s >= 120 && top - s <= 600).map(x => x[0]);
      if (b.fullmove_number <= OPEN_UNTIL) slips = slips.filter(m => style(b, m) >= 0);
      if (slips.length) return pick(slips);
    }
    const k = 2.5 * Math.max(1, lv.temp / 60);
    const shaped = scored.map(([m, s]) => [m, s + (top - s < 250 ? clamp(k * style(b, m), -100, 100) : 0)]);
    const best = Math.max(...shaped.map(x => x[1]));
    const temp = lv.temp * (b.fullmove_number <= OPEN_UNTIL - 2 ? 0.6 : 1);
    return choice(shaped.map(x => x[0]), shaped.map(([, s]) => Math.exp((s - best) / temp)));
  }
  async hidden(b) {
    if (b.fullmove_number < 8 || b.is_check()) return null;
    const shallow = await this.engine.analyse(b.fen(), [], { depth: 2 }, 40);
    const sc = shallow.filter(i => i.pv.length).map(i => [i.pv[0], i.score]);
    if (sc.length < 3) return null;
    const top = sc[0][1], cands = sc.filter(([, s]) => top - s <= HIDDEN_LOOK).map(x => x[0]);
    if (cands.length < 2) return null;
    const deep = await this.engine.analyse(b.fen(), [], { depth: HIDDEN_DEPTH }, cands.length, cands);
    const best = (await this.engine.analyse(b.fen(), [], { depth: HIDDEN_DEPTH }, 1))[0].score;
    if (best < -250 || best > 700) return null;
    const out = deep.filter(i => i.pv.length >= 2 && best - i.score >= HIDDEN_MIN && best - i.score <= HIDDEN_MAX && drops(b, i.pv) >= 2).map(i => i.pv[0]);
    return out.length ? Move.from_uci(pick(out)) : null;
  }
}
