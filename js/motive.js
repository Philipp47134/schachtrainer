// Gemeinsame Motiverkennung (Phase C): Erklaerungen (explain.js), Schwaechenprofil (weakness.js),
// Taktikstatistik (tactics.js), Zugklassen (analysis.js) und Trainer-Fallen (trainer.js) benutzen
// dieselben Funktionen. Raster = Array 64 von {type,color}|null, Board = pc.js.
import { Move, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, DIRS, file, rank, square, attacksOn, attackersOn } from "./pc.js";

export const VAL = { [PAWN]: 1, [KNIGHT]: 3, [BISHOP]: 3, [ROOK]: 5, [QUEEN]: 9, [KING]: 0 };
// Materialbilanz aus Sicht von color (in Bauerneinheiten)
export function material(b, color) {
  let m = 0;
  for (const [, p] of b.piece_map()) m += p.color === color ? VAL[p.type] : -VAL[p.type];
  return m;
}
// Wert fuer Vergleiche (Koenig hoeher als alles)
export const val = t => t === KING ? 100 : VAL[t];
const um = m => typeof m === "string" ? Move.from_uci(m) : m;

// Statischer Abtausch auf sq: Was gewinnt color, wenn sie dort zuerst schlaegt (0 = nichts)?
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

// ---------- Raster-Hilfen ----------
export function gAfter(g, m) {
  const n = g.slice(), p = n[m.from_square], from = m.from_square, to = m.to_square;
  if (!p) return n;
  if (p.type === PAWN && file(from) !== file(to) && !n[to]) n[to + (p.color ? -8 : 8)] = null;
  if (p.type === KING && Math.abs(file(to) - file(from)) === 2) {
    const r = to > from ? from + 3 : from - 4, rt = to > from ? from + 1 : from - 1;
    n[rt] = n[r]; n[r] = null;
  }
  n[to] = m.promotion ? { type: m.promotion, color: p.color } : p; n[from] = null;
  return n;
}
export const kingSq = (g, c) => { for (let s = 0; s < 64; s++) if (g[s] && g[s].type === KING && g[s].color === c) return s; return null; };
export const inCheckG = (g, c) => { const k = kingSq(g, c); return k !== null && attackersOn(g, !c, k).length > 0; };
export const defendedG = (g, sq) => !!g[sq] && attackersOn(g, g[sq].color, sq).length > 0;
// Netto-Gewinn eines Schlagzugs auf dem Raster
export function gainG(g, m) {
  const t = g[m.to_square], p = g[m.from_square];
  if (!p) return 0;
  const cap = t ? VAL[t.type] : (p.type === PAWN && file(m.from_square) !== file(m.to_square) ? 1 : 0);
  if (!cap && !t) return 0;
  return cap - see(gAfter(g, m), m.to_square, !p.color);
}

// Schlagzuege einer Seite (legal: eigener Koenig danach nicht im Schach)
export function capturesG(g, side, to = null) {
  const out = [];
  for (let s = 0; s < 64; s++) {
    const p = g[s];
    if (!p || p.color !== side) continue;
    for (const t of attacksOn(g, s)) {
      if (to !== null && t !== to) continue;
      const q = g[t];
      if (!q || q.color === side || q.type === KING) continue;
      const m = new Move(s, t, p.type === PAWN && (rank(t) === 0 || rank(t) === 7) ? QUEEN : null);
      if (!inCheckG(gAfter(g, m), side)) out.push(m);
    }
  }
  return out;
}

// Gabel: Zug greift zwei oder mehr Ziele an -> Figurtypen
export function forkG(g, m) {
  const side = g[m.from_square].color, n = gAfter(g, m);
  if (see(n, m.to_square, !side) >= 2) return [];
  const out = [];
  for (const s of attacksOn(n, m.to_square)) {
    const pc = n[s];
    if (!pc || pc.color === side) continue;
    if (pc.type === KING) { out.push(KING); continue; }
    const at = attackersOn(n, side, s);
    const low = Math.min(...at.map(x => n[x].type === KING ? 99 : VAL[n[x].type]));
    if (VAL[pc.type] >= 3 && (attackersOn(n, pc.color, s).length === 0 || VAL[pc.type] > low)) out.push(pc.type);
  }
  return out.length >= 2 ? out : [];
}
// Fesselung oder Spiess durch die Langschrittfigur auf sq (Raster n nach dem Zug)
export function lineTactic(n, sq) {
  const pc = n[sq];
  if (!pc || !DIRS[pc.type]) return null;
  const me = pc.color;
  if (capturesG(n, !me, sq).some(x => gainG(n, x) > 0)) return null;
  for (const [df, dr] of DIRS[pc.type]) {
    let f = file(sq), r = rank(sq);
    const hit = [];
    while (hit.length < 2) {
      f += df; r += dr;
      if (f < 0 || f > 7 || r < 0 || r > 7) break;
      const p = n[square(f, r)];
      if (p) { if (p.color === me) break; hit.push([p.type, square(f, r)]); }
    }
    if (hit.length < 2) continue;
    const [[x, xs], [y, ys]] = hit;
    if (val(y) > val(x) && val(y) > VAL[pc.type] && (x !== PAWN || y === KING || y === QUEEN))
      return { kind: "pin", front: [x, xs], back: [y, ys] };
    if ((x === KING || val(x) > VAL[pc.type]) && y !== PAWN && (val(y) > VAL[pc.type] || attackersOn(n, !me, ys).length === 0))
      return { kind: "skewer", front: [x, xs], back: [y, ys] };
  }
  return null;
}
// Abzug: Zug gibt die Linie einer anderen eigenen Figur frei, die nun etwas Wertvolles angreift
export function discovered(g, m) {
  const me = g[m.from_square].color, n = gAfter(g, m), out = [];
  for (let s = 0; s < 64; s++) {
    const p = n[s];
    if (!p || p.color !== me || s === m.to_square || !DIRS[p.type]) continue;
    const before = new Set(attacksOn(g, s));
    for (const t of attacksOn(n, s)) {
      const q = n[t];
      if (!q || q.color === me || before.has(t)) continue;
      if (q.type === KING || (val(q.type) > VAL[p.type] || !defendedG(n, t)) && VAL[q.type] >= 3) out.push({ by: p.type, from: s, type: q.type, sq: t });
    }
  }
  return out;
}

// ---------- Motive auf dem Brett (Board) ----------
// Gabel: Liste der angegriffenen Figurtypen (mind. 2), sonst []
export function fork_targets(b, m) {
  m = um(m);
  if (!b.is_legal(m)) return [];
  return forkG(b.grid(), m);
}
// Fesselung oder Spiess durch den gezogenen Stein (Langschrittfigur): {kind, front, back} | null
export function line_tactic(b, m) {
  m = um(m);
  const g = b.grid();
  if (!g[m.from_square]) return null;
  return lineTactic(gAfter(g, m), m.to_square);
}
// Abzug: Zug gibt die Linie einer anderen eigenen Figur frei, die nun etwas Wertvolles angreift
export function discovery(b, m) {
  m = um(m);
  const g = b.grid();
  return g[m.from_square] ? discovered(g, m) : [];
}
// Weite Diagonale: Laeufer- oder Damenzug ueber mindestens LONG_DIAG Felder
export const LONG_DIAG = 4;
export function is_long_diagonal(b, m) {
  const t = b.piece_type_at(m.from_square);
  if (t !== BISHOP && t !== QUEEN) return false;
  const df = Math.abs(file(m.from_square) - file(m.to_square)), dr = Math.abs(rank(m.from_square) - rank(m.to_square));
  return df === dr && df >= LONG_DIAG;
}
// Echtes Opfer: Figur (kein Bauer/Koenig) kann danach mit Gewinn geschlagen werden; Matt zaehlt nicht als Opfer
export function is_sac(b, m) {
  m = um(m);
  const pt = m.promotion || b.piece_type_at(m.from_square);
  if (pt === PAWN || pt === KING) return false;
  const cap = b.is_capture(m) ? (b.is_en_passant(m) ? 1 : VAL[b.piece_type_at(m.to_square)]) : 0;
  b.push(m);
  const mate = b.is_checkmate(), lost = see(b.grid(), m.to_square, b.turn);
  b.pop();
  if (mate) return false;
  if (b.is_capture(m)) return VAL[pt] - cap >= 2 && lost >= VAL[pt];
  return lost >= 2;
}
// Opfer nur scheinbar, weil der Gegner wegen einer Fesselung nicht nehmen kann (31.12., Philipp: eine Fesselung ausnutzen ist
// nicht brillant). true, wenn jeder Stein, der die gezogene Figur mit Gewinn schlagen könnte, gefesselt ist:
// - an den König: das Schlagen ist kein legaler Zug, oder
// - an eine Figur: nach dem Schlagen holt eine Langschrittfigur auf der frei gewordenen Linie mindestens den Einsatz zurück
//   (nicht, wenn das Schlagen Schach gibt: dann bleibt keine Zeit dafür).
// reply: beste Antwort der Engine (uci). Nimmt sie die Figur trotz Fesselung, ist das Opfer echt (Sxb5 gegen Bartolomeo1979:
// axb5 Txa8, bei chess.com !!).
export function pinned_sac(b, m, reply = null) {
  m = um(m);
  if (!is_sac(b, m)) return false;
  const g = b.grid(), me = b.turn, n = gAfter(g, m), to = m.to_square;
  const cap = g[to] ? VAL[g[to].type] : 0, sliders = [];
  for (let s = 0; s < 64; s++) if (n[s] && n[s].color === me && DIRS[n[s].type]) sliders.push([s, new Set(attacksOn(n, s))]);
  for (const x of capturesG(n, !me, to)) {
    const n2 = gAfter(n, x), lost = VAL[n[to].type] - see(n2, to, me);
    if (lost - cap < 2) continue;                      // Schlagen lohnt sich nicht
    if (inCheckG(n2, me) || reply && x.uci() === reply.slice(0, 4)) return false;
    const pinned = sliders.some(([s, before]) => s !== to && attacksOn(n2, s).some(t =>
      n2[t] && n2[t].color !== me && !before.has(t) && VAL[n2[t].type] >= 3 && see(n2, t, me) >= lost - cap));
    if (!pinned) return false;                         // echtes Opfer: dieser Stein darf nehmen
  }
  return true;
}
// Gefangene Figur: Nach m hat eine angegriffene gegnerische Figur kein sicheres Feld mehr und wird in der Variante pv geschlagen
export function trapped_target(b, m, pv, depth = 8) {
  const me = b.turn, a = b.copy(false); a.push(m);
  if (a.is_check()) return false;
  const caps = new Set(), c = a.copy(false);
  for (let i = 0; i < Math.min(pv.length, depth) - 1; i++) {
    const x = Move.from_uci(pv[i + 1]);
    if (!c.is_legal(x)) break;
    if (i % 2 === 1 && c.is_capture(x) && !c.is_en_passant(x)) caps.add(c.piece_type_at(x.to_square));
    c.push(x);
  }
  for (const sq of a.occupied_co(!me)) {
    const pt = a.piece_type_at(sq);
    if (pt === PAWN || pt === KING || !a.is_attacked_by(me, sq) || see(a.grid(), sq, me) < 2) continue;
    let safe = false;
    for (const x of a.legal_moves()) {
      if (x.from_square !== sq) continue;
      a.push(x);
      const ok = see(a.grid(), x.to_square, me) < 2;
      a.pop();
      if (ok) { safe = true; break; }
    }
    if (!safe && caps.has(pt)) return true;
  }
  return false;
}
