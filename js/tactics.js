// Taktik-Statistik wie chess.com Insights (Port von tactics.py). Nur aus gespeicherten Analysen.
import { Board, Move, PAWN, KING, BISHOP, ROOK, QUEEN, DIRS, file, rank, square, ray } from "./pc.js";
import { VAL, see as seeG, win } from "./analysis.js";

export const VERSION = 1;
const MATE_N = 5, MIN_GAIN = 2, MIN_CP = 200, UNIQUE = 0.12, FOUND = 0.03, ALLOW = 0.05, DEPTH = 8;
export const TYPES = [
  ["mate", "Matts", "Bei offenem König zuerst alle Schachs und Schlagzüge durchrechnen.", "mymate"],
  ["free", "Freie Figuren", "Nach jedem Gegnerzug fragen: Was steht jetzt ungedeckt?", "free"],
  ["sac", "Opfer", "Wenn ein Opfer den König aufreißt oder Matt droht: bis zum Ende rechnen, nicht nur Material zählen.", ""],
  ["fork", "Gabeln", "Springer- und Damenzüge suchen, die zwei Ziele gleichzeitig angreifen.", "myfork"],
  ["pin", "Fesselungen und Spieße", "König oder Dame hinter einer anderen Figur auf einer Linie? Dann Läufer, Turm oder Dame dorthin.", "mypin"],
  ["trap", "Gefangene Figuren", "Prüfe bei gegnerischen Figuren am Rand oder tief im eigenen Lager: Hat sie noch ein sicheres Feld?", ""],
  ["disc", "Abzüge", "Steht eine eigene Figur vor deinem Läufer, Turm oder deiner Dame? Wegziehen kann zwei Dinge zugleich angreifen.", ""],
  ["other", "Andere Taktiken", "Materialgewinn ohne eines der Muster oben, z. B. Überlastung oder Zwischenzug.", ""],
];

function score(p, white) {
  const s = white ? 1 : -1;
  if (p.mate !== null && p.mate !== undefined) { const m = p.mate * s; return [m > 0 ? 1 : 0, m > 0 ? 10000 : -10000]; }
  const cp = (p.cp || 0) * s;
  return [win(cp), cp];
}
function material(b, color) { let m = 0; for (const [, p] of b.piece_map()) m += p.color === color ? VAL[p.type] : -VAL[p.type]; return m; }
const see = (b, sq, color) => seeG(b.grid(), sq, color);
function defended(b, sq) { const p = b.piece_at(sq); return p && b.is_attacked_by(p.color, sq); }
function capture_gain(b, m) {
  if (!b.is_capture(m)) return 0;
  const cap = b.is_en_passant(m) ? 1 : VAL[b.piece_type_at(m.to_square)];
  const a = b.copy(false); a.push(m);
  return cap - see(a, m.to_square, a.turn);
}
function threatened(a, sq, me) {
  const pc = a.piece_at(sq);
  if (!pc || pc.color === me) return false;
  if (pc.type === KING) return a.is_attacked_by(me, sq);
  const at = a.attackers(me, sq);
  if (!at.length) return false;
  const low = Math.min(...at.map(s => a.piece_type_at(s) === KING ? 99 : VAL[a.piece_type_at(s)]));
  return VAL[pc.type] >= 3 && (!defended(a, sq) || VAL[pc.type] > low);
}
function is_fork(b, m) {
  const me = b.turn, a = b.copy(false); a.push(m);
  if (see(a, m.to_square, a.turn) >= 2) return false;
  return a.attacks(m.to_square).filter(s => threatened(a, s, me)).length >= 2;
}
function is_pin(b, m) {
  const piece = m.promotion || b.piece_type_at(m.from_square);
  if (!DIRS[piece]) return false;
  const a = b.copy(false); a.push(m);
  const me = !a.turn;
  if (see(a, m.to_square, a.turn) >= 2) return false;
  const val = t => t === KING ? 100 : VAL[t];
  for (const [df, dr] of DIRS[piece]) {
    let f = file(m.to_square), r = rank(m.to_square);
    const hit = [];
    while (hit.length < 2) {
      f += df; r += dr;
      if (f < 0 || f > 7 || r < 0 || r > 7) break;
      const p = a.piece_at(square(f, r));
      if (p) { if (p.color === me) break; hit.push([p.type, square(f, r)]); }
    }
    if (hit.length < 2) continue;
    const [[x], [y, ys]] = hit;
    const pinned = val(y) > val(x) && val(y) > VAL[piece] && (x !== PAWN || y === KING || y === QUEEN);
    const skewer = (x === KING || val(x) > VAL[piece]) && y !== PAWN && (val(y) > VAL[piece] || !a.is_attacked_by(!me, ys));
    if (pinned || skewer) return true;
  }
  return false;
}
function is_discovery(b, m) {
  const me = b.turn, a = b.copy(false); a.push(m);
  const sliders = [...b.pieces(BISHOP, me), ...b.pieces(ROOK, me), ...b.pieces(QUEEN, me)];
  for (const sq of sliders) {
    if (sq === m.from_square) continue;
    const old = new Set(b.attacks(sq));
    const fresh = a.attacks(sq).filter(s => !old.has(s));
    const r = ray(sq, m.from_square);
    if (!fresh.some(s => r.has(s))) continue;
    for (const t of fresh) if (threatened(a, t, me) && t !== m.to_square) return true;
  }
  return false;
}
function is_sac(b, m) {
  const a = b.copy(false); a.push(m);
  if (a.is_checkmate()) return false;
  const pt = m.promotion || b.piece_type_at(m.from_square);
  if (pt === PAWN || pt === KING) return false;
  const took = b.is_capture(m) ? capture_gain(b, m) : 0;
  const lost = see(a, m.to_square, a.turn);
  if (b.is_capture(m)) {
    const cap = b.is_en_passant(m) ? 1 : VAL[b.piece_type_at(m.to_square)];
    return VAL[pt] - cap >= 2 && lost >= VAL[pt];
  }
  return lost >= 2 && took === 0;
}
function trapped_target(b, m, pv) {
  const me = b.turn, a = b.copy(false); a.push(m);
  if (a.is_check()) return false;
  const caps = new Set(), c = a.copy(false);
  for (let i = 0; i < Math.min(pv.length, DEPTH) - 1; i++) {
    const x = Move.from_uci(pv[i + 1]);
    if (!c.is_legal(x)) break;
    if (i % 2 === 1 && c.is_capture(x) && !c.is_en_passant(x)) caps.add(c.piece_type_at(x.to_square));
    c.push(x);
  }
  for (const sq of a.occupied_co(!me)) {
    const pt = a.piece_type_at(sq);
    if (pt === PAWN || pt === KING || !a.is_attacked_by(me, sq) || see(a, sq, me) < 2) continue;
    let safe = false;
    for (const x of a.legal_moves()) {
      if (x.from_square !== sq) continue;
      a.push(x);
      const ok = see(a, x.to_square, me) < 2;
      a.pop();
      if (ok) { safe = true; break; }
    }
    if (!safe && caps.has(pt)) return true;
  }
  return false;
}
function motifs(b, m, pv, mate) {
  if (mate) return is_sac(b, m) ? ["mate", "sac"] : ["mate"];
  const out = [];
  if (is_sac(b, m)) out.push("sac");
  if (is_fork(b, m)) out.push("fork");
  if (is_pin(b, m)) out.push("pin");
  if (is_discovery(b, m)) out.push("disc");
  if (trapped_target(b, m, pv)) out.push("trap");
  if (!out.length && b.is_capture(m) && capture_gain(b, m) >= 2) {
    const cap = b.piece_type_at(m.to_square);
    if (cap && VAL[cap] >= 3) out.push("free");
  }
  return out.length ? out : ["other"];
}
function line_gain(b, pv, base) {
  const me = b.turn, c = b.copy(false);
  let best = null, n = 0;
  for (let i = 0; i < Math.min(pv.length, DEPTH); i++) {
    const m = Move.from_uci(pv[i]);
    if (!c.is_legal(m)) break;
    c.push(m); n = i + 1;
    if (i % 2 === 1) best = material(c, me) - base;
  }
  if (n % 2 === 1) {
    const last = Move.from_uci(pv[n - 1]);
    const v = material(c, me) - base - see(c, last.to_square, c.turn);
    best = best === null ? v : Math.max(best, v);
  }
  return best ?? 0;
}
function opportunity(b, p, prev_mat) {
  const pv = p.pv || [];
  if (!pv.length) return null;
  const white = b.turn, [w, cp] = score(p, white);
  const mate = p.mate !== null && p.mate !== undefined && p.mate * (white ? 1 : -1) > 0 && p.mate * (white ? 1 : -1) <= MATE_N;
  if (!mate) {
    if (cp < MIN_CP) return null;
    if (p.second !== null && p.second !== undefined && w - win(p.second * (white ? 1 : -1)) < UNIQUE) return null;
    if (line_gain(b, pv, Math.min(material(b, white), prev_mat)) < MIN_GAIN) return null;
  }
  const m = Move.from_uci(pv[0]);
  if (!b.is_legal(m)) return null;
  return [m, motifs(b, m, pv, mate)];
}
function played_ok(white, p, q, loss) {
  if (!q || loss > FOUND) return false;
  if (p.mate !== null && p.mate !== undefined) return q.mate !== null && q.mate !== undefined && q.mate * (white ? 1 : -1) > 0;
  return score(q, white)[1] >= score(p, white)[1] - 100;
}
export function game_events(moves, analysis) {
  const b = new Board(), out = [], chain = { true: false, false: false };
  const pos = analysis.pos, mv = analysis.moves;
  let prev_mat = 0;
  for (let i = 0; i < moves.length; i++) {
    if (i >= pos.length || i >= mv.length) break;
    const me = b.turn;
    const opp = !b.is_game_over() ? opportunity(b, pos[i], prev_mat) : null;
    const move = Move.from_uci(moves[i]);
    if (opp) {
      const [best, types] = opp;
      const found = move.eq(best) || played_ok(me, pos[i], pos[i + 1], mv[i].loss);
      if (!chain[me]) out.push({ ply: i, white: me, types, found, allowed: i > 0 && mv[i - 1].loss >= ALLOW, best: best.uci() });
      chain[me] = found;
    } else chain[me] = false;
    prev_mat = material(b, !me);
    b.push(move);
  }
  return { v: VERSION, ev: out };
}
export function summarize(games) {
  const acc = {};
  for (const t of TYPES) acc[t[0]] = { me: [0, 0], opp: [0, 0], allowed: [0, 0], opp_allowed: [0, 0], found_ex: [], missed_ex: [], allowed_ex: [] };
  for (const [gid, me_white, ev] of games) for (const e of ev.ev) {
    const mine = e.white === !!me_white;
    for (const t of e.types) {
      const a = acc[t], k = mine ? "me" : "opp";
      a[k][0]++; a[k][1] += e.found ? 1 : 0;
      const ex = e.found ? "found_ex" : "missed_ex";
      if (mine && a[ex].length < 3) a[ex].push({ id: gid, ply: e.ply });
      if (e.allowed) {
        const k2 = mine ? "opp_allowed" : "allowed";
        a[k2][0]++; a[k2][1] += e.found ? 1 : 0;
        if (!mine && a.allowed_ex.length < 3) a.allowed_ex.push({ id: gid, ply: e.ply });
      }
    }
  }
  return { games: games.length, types: TYPES.map(([id, name, tip, train]) => ({ id, name, tip, train, ...acc[id] })) };
}
