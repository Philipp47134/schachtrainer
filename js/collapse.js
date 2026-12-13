// Verspielte Gewinnstellungen (Port von collapse.py)
import { Board, Move } from "./pc.js";
import { win } from "./analysis.js";
import { BAD, THEMES, is_aggressive, phase, clockData } from "./weakness.js";

export const WINNING = 0.75; const SAFE = 0.60, EVEN = [0.35, 0.65], LOW_TIME = 0.10;
const PHASE = { open: "Eröffnung", mid: "Mittelspiel", end: "Endspiel" };

function reason(term, won) {
  const t = term.replace(/^\S+ /, "");
  if (t.includes("time") && !t.includes("drawn")) return won ? "Zeit (Gegner)" : "Zeit";
  for (const [k, v] of [["checkmate", "Matt"], ["resignation", "Aufgabe"], ["abandoned", "Abbruch"], ["stalemate", "Patt"],
    ["repetition", "Wiederholung"], ["agreement", "Remis vereinbart"], ["insufficient", "Remis, Material"], ["50", "50-Züge-Regel"]])
    if (t.includes(k)) return v;
  return t || "?";
}

// g: Partie mit analysis (Objekt) und themes (Objekt)
export function one_game(g) {
  const a = g.analysis, moves = g.moves, pos = a.pos, info = a.moves;
  const me = !!g.me_white, sign = me ? 1 : -1;
  const w = pos.map(p => win(p.cp * sign));
  const res = g.result === "1/2-1/2" ? 0.5 : ((g.result === "1-0") === me ? 1 : 0);
  const cd = clockData(g.pgn, moves.length);
  const themes = {};
  if (g.themes) for (const e of g.themes.errors) themes[e.ply] = e.themes;
  const board = new Board(), mine = [];
  for (let i = 0; i < moves.length; i++) {
    if (board.turn === me) {
      const m = info[i];
      mine.push({ ply: i + 1, before: w[i], after: w[i + 1], loss: m.loss, san: m.san, tag: m.tag || "",
        themes: themes[i + 1] || [], phase: phase(board), attack: is_aggressive(board, Move.from_uci(moves[i])),
        clock: cd.before && i < cd.before.length ? cd.before[i] : null,
        spent: cd.spent && i < cd.spent.length ? cd.spent[i] : null, best: "best" in m });
    }
    board.push_uci(moves[i]);
  }
  const peak = Math.max(...w);
  const out = { id: g.id, tc: g.time_class, t: g.end_time, res, base: cd.base, reason: reason(cd.term, res === 1),
    peak: Math.round(peak * 1000) / 1000, moves: mine, opp: me ? g.black : g.white, opp_peak: Math.round((1 - Math.min(...w)) * 1000) / 1000 };
  if (peak < WINNING) return out;
  const first = w.findIndex(x => x >= WINNING);
  out.first_ply = first;
  const cand = mine.filter(m => m.ply > first && m.before >= SAFE && m.loss >= BAD);
  if (cand.length) {
    const tp = cand.reduce((a, b) => b.loss > a.loss ? b : a);
    out.turn = tp;
    out.lead_moves = mine.filter(m => first < m.ply && m.ply < tp.ply).length;
    out.len = mine.length;
  }
  return out;
}

const low = (m, base) => m.clock !== null && base && m.clock < Math.max(10, base * LOW_TIME);
function count(it) {
  const o = {};
  for (const x of it) o[x] = (o[x] || 0) + 1;
  return Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]));
}

export function summarize(games) {
  const winning = games.filter(g => g.peak >= WINNING), lost = winning.filter(g => g.res < 1), held = winning.filter(g => g.res === 1);
  const opp_win = games.filter(g => g.opp_peak >= WINNING);
  const by_tc = {};
  for (const tc of ["rapid", "blitz", "daily"]) {
    const w_ = winning.filter(g => g.tc === tc), o_ = opp_win.filter(g => g.tc === tc);
    by_tc[tc] = { winning: w_.length, thrown: w_.filter(g => g.res < 1).length, opp_winning: o_.length, opp_thrown: o_.filter(g => g.res > 0).length };
  }
  const tps = lost.filter(g => g.turn).map(g => g.turn);
  const err = { winning: [0, 0], even: [0, 0], winning_low: [0, 0], winning_ok: [0, 0], attack: [0, 0], quiet: [0, 0] };
  for (const g of games) for (const m of g.moves) {
    const bad = m.loss >= BAD ? 1 : 0;
    if (m.before >= WINNING) {
      err.winning[0]++; err.winning[1] += bad;
      if (m.clock !== null) { const k = low(m, g.base) ? "winning_low" : "winning_ok"; err[k][0]++; err[k][1] += bad; }
      const k = m.attack ? "attack" : "quiet"; err[k][0]++; err[k][1] += bad;
    } else if (EVEN[0] <= m.before && m.before <= EVEN[1]) { err.even[0]++; err.even[1] += bad; }
  }
  const themes = count(tps.flatMap(m => m.themes.filter(t => !["time", "opening", "endgame"].includes(t))));
  const lst = [...lost].sort((a, b) => b.t - a.t).map(g => {
    const tp = g.turn;
    return { id: g.id, t: g.t, tc: g.tc, opp: g.opp, res: g.res, reason: g.reason, peak: g.peak,
      ply: tp ? tp.ply : null, san: tp ? tp.san : null, before: tp ? Math.round(tp.before * 1000) / 1000 : null,
      after: tp ? Math.round(tp.after * 1000) / 1000 : null, tag: tp ? tp.tag : null, phase: tp ? PHASE[tp.phase] : null,
      clock: tp ? tp.clock : null, low: !!(tp && low(tp, g.base)), spent: tp ? tp.spent : null, attack: !!(tp && tp.attack) };
  });
  return {
    games: games.length, winning: winning.length, thrown: lost.length, held: held.length,
    lost: lost.filter(g => g.res === 0).length, draw: lost.filter(g => g.res === 0.5).length,
    opp_winning: opp_win.length, opp_thrown: opp_win.filter(g => g.res > 0).length,
    winning90: games.filter(g => g.peak >= 0.9).length, thrown90: games.filter(g => g.peak >= 0.9 && g.res < 1).length,
    opp_winning90: games.filter(g => g.opp_peak >= 0.9).length, opp_thrown90: games.filter(g => g.opp_peak >= 0.9 && g.res > 0).length,
    lead_moves: lost.filter(g => g.turn).map(g => g.lead_moves).sort((a, b) => a - b),
    by_tc, reasons: count(lost.map(g => g.reason)), no_turn: lost.filter(g => !g.turn).length,
    phase: count(tps.map(m => PHASE[m.phase])), tag: count(tps.map(m => m.tag || "Bessere Fortsetzung verpasst")),
    themes: Object.fromEntries(Object.entries(themes).map(([k, v]) => [THEMES[k][0], v])),
    low_time: lost.filter(g => g.turn && low(g.turn, g.base)).length,
    with_clock: tps.filter(m => m.clock !== null).length, attack: tps.filter(m => m.attack).length,
    fast: tps.filter(m => m.spent !== null && m.spent <= 3).length, turns: tps.length, err, list: lst,
  };
}

export function puzzle_ids(games) {
  return [...games].sort((a, b) => b.t - a.t).filter(g => g.peak >= WINNING && g.res < 1 && g.turn).map(g => `${g.id}:${g.turn.ply}`);
}
