// Kleine python-chess-artige Huelle um chess.js, damit die Python-Logik fast 1:1 portiert werden kann.
// Felder sind Zahlen 0..63 (a1=0, h8=63) wie in python-chess.
import { Chess } from "../lib/chess.js";

export const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
export const WHITE = true, BLACK = false;
const T = { p: 1, n: 2, b: 3, r: 4, q: 5, k: 6 }, L = " pnbrqk";
export const FILES = "abcdefgh";
export const sqName = s => FILES[s & 7] + ((s >> 3) + 1);
export const sqIdx = n => FILES.indexOf(n[0]) + 8 * (+n[1] - 1);
export const file = s => s & 7, rank = s => s >> 3;
export const square = (f, r) => f + 8 * r;
export const STARTFEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export class Move {
  constructor(from, to, promotion = null) { this.from_square = from; this.to_square = to; this.promotion = promotion; }
  static from_uci(u) { return new Move(sqIdx(u.slice(0, 2)), sqIdx(u.slice(2, 4)), u[4] ? T[u[4]] : null); }
  uci() { return sqName(this.from_square) + sqName(this.to_square) + (this.promotion ? L[this.promotion] : ""); }
  eq(m) { return m && m.from_square === this.from_square && m.to_square === this.to_square && (m.promotion || null) === (this.promotion || null); }
}
const asMove = m => typeof m === "string" ? Move.from_uci(m) : m;
// Leistung (Start am Handy): chess.js baut fuer move(), undo() und moves({verbose}) zu jedem Zug ein Objekt mit SAN und
// zwei FEN-Texten und erzeugt dafuer alle legalen Zuege mehrfach. Hier werden die internen Zuege direkt benutzt
// (gleiche Regeln, gleiche Ergebnisse), SAN nur bei Bedarf.
const x88 = s => (7 - (s >> 3)) * 16 + (s & 7), fromX88 = x => (7 - (x >> 4)) * 8 + (x & 7);
const fits = (x, m) => x.to === x88(m.to_square) && (!x.promotion || x.promotion === L[m.promotion]);

const KN = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const KG = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
export const DIRS = { [BISHOP]: [[1, 1], [1, -1], [-1, 1], [-1, -1]], [ROOK]: [[1, 0], [-1, 0], [0, 1], [0, -1]] };
DIRS[QUEEN] = [...DIRS[BISHOP], ...DIRS[ROOK]];

// Angriffe einer Figur auf einem Raster (Array 64 von {type,color}|null)
export function attacksOn(grid, sq) {
  const p = grid[sq];
  if (!p) return [];
  const f = file(sq), r = rank(sq), out = [];
  const step = (df, dr) => { const x = f + df, y = r + dr; if (x >= 0 && x < 8 && y >= 0 && y < 8) out.push(square(x, y)); };
  if (p.type === PAWN) { const d = p.color ? 1 : -1; step(1, d); step(-1, d); }
  else if (p.type === KNIGHT) KN.forEach(([a, b]) => step(a, b));
  else if (p.type === KING) KG.forEach(([a, b]) => step(a, b));
  else for (const [df, dr] of DIRS[p.type]) {
    let x = f + df, y = r + dr;
    while (x >= 0 && x < 8 && y >= 0 && y < 8) { const s = square(x, y); out.push(s); if (grid[s]) break; x += df; y += dr; }
  }
  return out;
}
export function attackersOn(grid, color, sq) {
  const out = [];
  for (let s = 0; s < 64; s++) { const p = grid[s]; if (p && p.color === color && attacksOn(grid, s).includes(sq)) out.push(s); }
  return out;
}
// Strahl zwischen zwei Feldern (wie BB_RAYS: ganze Linie durch beide Felder) -> Set oder leer
export function ray(a, b) {
  const df = Math.sign(file(b) - file(a)), dr = Math.sign(rank(b) - rank(a));
  const adf = Math.abs(file(b) - file(a)), adr = Math.abs(rank(b) - rank(a));
  if (a === b || !(adf === 0 || adr === 0 || adf === adr)) return new Set();
  const out = new Set([a]);
  for (const k of [1, -1]) {
    let x = file(a) + k * df, y = rank(a) + k * dr;
    while (x >= 0 && x < 8 && y >= 0 && y < 8) { out.add(square(x, y)); x += k * df; y += k * dr; }
  }
  return out;
}

export class Board {
  constructor(fen = STARTFEN, opts = {}) {
    this.c = new Chess(fen, { skipValidation: !!opts.skip });
    this.root = fen;
    this.move_stack = [];
    this._g = null; this._legal = null;
  }
  static fromMoves(ucis) { const b = new Board(); for (const u of ucis) b.push_uci(u); return b; }
  // SAN des zuletzt gezogenen Zuges: erst bei Bedarf (Zug kurz zuruecknehmen, SAN bilden, wieder ziehen)
  get last_san() {
    if (this._san === undefined) {
      const c = this.c, mo = this._mo;
      if (!mo) return (this._san = null);
      c._undoMove(); this._san = c._moveToSan(mo, c._moves({ legal: true })); c._makeMove(mo);
    }
    return this._san;
  }
  _dirty() { this._g = null; this._legal = null; }
  get turn() { return this.c.turn() === "w"; }
  get fullmove_number() { return this.c.moveNumber(); }
  fen() { return this.c.fen(); }
  board_fen() { return this.c.fen().split(" ")[0]; }
  grid() {
    if (!this._g) {
      const g = new Array(64).fill(null);
      this.c.board().forEach((row, i) => row.forEach((p, j) => { if (p) g[j + 8 * (7 - i)] = { type: T[p.type], color: p.color === "w" }; }));
      this._g = g;
    }
    return this._g;
  }
  piece_at(s) { return this.grid()[s]; }
  piece_type_at(s) { const p = this.grid()[s]; return p ? p.type : null; }
  color_at(s) { const p = this.grid()[s]; return p ? p.color : null; }
  pieces(type, color) { const g = this.grid(), o = []; for (let s = 0; s < 64; s++) if (g[s] && g[s].type === type && g[s].color === color) o.push(s); return o; }
  piece_map() { const g = this.grid(), o = []; for (let s = 0; s < 64; s++) if (g[s]) o.push([s, g[s]]); return o; }
  occupied_co(color) { return this.piece_map().filter(([, p]) => p.color === color).map(([s]) => s); }
  king(color) { const k = this.pieces(KING, color); return k.length ? k[0] : null; }
  attacks(s) { return attacksOn(this.grid(), s); }
  attackers(color, s) { return attackersOn(this.grid(), color, s); }
  is_attacked_by(color, s) { return this.attackers(color, s).length > 0; }
  copy(stack = true) {
    if (!stack) return new Board(this.fen(), { skip: true });
    const b = new Board(this.root, { skip: true });
    for (const m of this.move_stack) b.push(m);
    return b;
  }
  push(m) {
    m = asMove(m);
    if (m.null) { // Nullzug: Seite wechseln, en passant loeschen
      const f = this.fen().split(" "); f[1] = f[1] === "w" ? "b" : "w"; f[3] = "-";
      this.c = new Chess(f.join(" "), { skipValidation: true }); this.root = this.c.fen(); this.move_stack = []; this._mo = null; this._san = undefined; this._dirty();
      return;
    }
    const c = this.c, mo = c._moves({ legal: true, square: sqName(m.from_square) }).find(x => fits(x, m));
    if (!mo) throw new Error(`Invalid move: ${m.uci ? m.uci() : JSON.stringify(m)}`);
    c._makeMove(mo); c._incPositionCount();
    this._mo = mo; this._san = undefined;
    this.move_stack.push(m); this._dirty();
  }
  push_uci(u) { this.push(Move.from_uci(u)); }
  push_null() { this.push({ null: true }); }
  pop() { const c = this.c, h = c._hash; if (c._undoMove()) c._decPositionCount(h); this._mo = null; this._san = undefined; this._dirty(); return this.move_stack.pop(); }
  peek() { return this.move_stack[this.move_stack.length - 1]; }
  legal_moves() {
    if (!this._legal) this._legal = this.c._moves({ legal: true }).map(v => new Move(fromX88(v.from), fromX88(v.to), v.promotion ? T[v.promotion] : null));
    return this._legal;
  }
  is_legal(m) {
    m = asMove(m);
    if (!m || m.null) return false;
    if (this._legal) return this._legal.some(x => x.eq(m));
    return this.c._moves({ legal: true, square: sqName(m.from_square) }).some(x => fits(x, m) && (!!x.promotion === !!m.promotion));
  }
  is_en_passant(m) { m = asMove(m); return this.piece_type_at(m.from_square) === PAWN && file(m.from_square) !== file(m.to_square) && !this.piece_at(m.to_square); }
  is_capture(m) { m = asMove(m); const t = this.piece_at(m.to_square); return (!!t && t.color !== this.turn) || this.is_en_passant(m); }
  is_castling(m) { m = asMove(m); return this.piece_type_at(m.from_square) === KING && Math.abs(file(m.from_square) - file(m.to_square)) > 1; }
  gives_check(m) { this.push(m); const c = this.is_check(); this.pop(); return c; }
  generate_legal_captures(to = null) { return this.legal_moves().filter(m => this.is_capture(m) && (to === null || m.to_square === to)); }
  is_check() { return this.c.inCheck(); }
  is_checkmate() { return this.c.isCheckmate(); }
  is_stalemate() { return this.c.isStalemate(); }
  is_insufficient_material() { return this.c.isInsufficientMaterial(); }
  is_repetition() { return this.c.isThreefoldRepetition(); }
  is_fifty_moves() { return this.c.isDrawByFiftyMoves(); }
  is_game_over() { return this.c.isGameOver(); }
  san(m) { m = asMove(m); this.push(m); const s = this.last_san; this.pop(); return s; }
}

export const NULL = { null: true };
