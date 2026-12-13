// Taktik-Statistik wie chess.com Insights (Port von tactics.py). Nur aus gespeicherten Analysen.
import { Board, Move } from "./pc.js";
import { win } from "./analysis.js";
import { VAL, see as seeG, fork_targets, line_tactic, discovery, is_sac, trapped_target } from "./motive.js";

export const VERSION = 2;   // 2: Phase C (gemeinsame Motiverkennung motive.js)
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
function capture_gain(b, m) {
  if (!b.is_capture(m)) return 0;
  const cap = b.is_en_passant(m) ? 1 : VAL[b.piece_type_at(m.to_square)];
  const a = b.copy(false); a.push(m);
  return cap - see(a, m.to_square, a.turn);
}
function motifs(b, m, pv, mate) {
  if (mate) return is_sac(b, m) ? ["mate", "sac"] : ["mate"];
  const out = [];
  if (is_sac(b, m)) out.push("sac");
  if (fork_targets(b, m).length) out.push("fork");
  if (line_tactic(b, m)) out.push("pin");
  if (discovery(b, m).length) out.push("disc");
  if (trapped_target(b, m, pv, DEPTH)) out.push("trap");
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
