// Schwaechenprofil (Port von weakness.py)
import { Board, Move, PAWN, BISHOP, QUEEN, KING, DIRS, file, rank, square, NULL } from "./pc.js";
import { VAL, captured_value, fork_targets, gain, win } from "./analysis.js";

export const VERSION = 2;
export const BAD = 0.10;
const LONG = 4, FAST = 3;

export const THEMES = {
  king: ["Eigenen König vergessen", "Schau vor jedem Angriffszug zuerst auf deinen König: Welche Schachs hat der Gegner?"],
  diag: ["Weite Diagonalen übersehen", "Fahr vor deinem Zug jede Diagonale der gegnerischen Läufer und der Dame bis zum Brettrand ab."],
  fork: ["Gabeln zugelassen", "Prüfe die Springer- und Bauernzüge des Gegners: Kann einer zwei Figuren zugleich angreifen?"],
  hang: ["Figuren eingestellt", "Zähle vor dem Loslassen: Wie oft ist das Feld angegriffen, wie oft gedeckt?"],
  free: ["Freies Material übersehen", "Frag nach jedem Gegnerzug: Was steht jetzt ungedeckt?"],
  myfork: ["Eigene Gabeln übersehen", "Such nach Zügen, die zwei Ziele zugleich angreifen, vor allem mit dem Springer."],
  mymate: ["Eigenes Matt übersehen", "Rechne bei offenem gegnerischem König zuerst alle Schachs durch."],
  threat: ["Drohung des Gegners übersehen", "Frag nach jedem Gegnerzug: Was will er jetzt schlagen? Erst die Drohung lösen, dann der eigene Plan."],
  pin: ["Fesselung oder Spieß zugelassen", "Stehen zwei deiner Figuren (oder Figur und König) auf einer Linie? Dann prüfe gegnerische Läufer, Türme und Dame."],
  mypin: ["Eigene Fesselung oder Spieß übersehen", "Such Linien, auf denen König oder Dame des Gegners hinter einer anderen Figur stehen."],
  recap: ["Zwischenzug übersehen", "Vor dem Zurückschlagen kurz prüfen: Gibt es zuerst ein Schach oder einen stärkeren Zug?"],
  time: ["Fehler in Zeitnot", "Teil die Zeit besser ein: Eröffnung zügig, in kritischen Stellungen länger nachdenken."],
  opening: ["Fehler in der Eröffnung", "Entwickle Figuren, rochiere früh, zieh keine Figur ohne Grund zweimal und hol die Dame nicht zu früh raus."],
  endgame: ["Fehler im Endspiel", "Im Endspiel: König aktivieren, Freibauern schieben, vor jedem Tausch nachzählen."],
};
export const CONTEXT = new Set(["time", "opening", "endgame"]);

export function is_long_diagonal(b, m) {
  const t = b.piece_type_at(m.from_square);
  if (t !== BISHOP && t !== QUEEN) return false;
  const df = Math.abs(file(m.from_square) - file(m.to_square)), dr = Math.abs(rank(m.from_square) - rank(m.to_square));
  return df === dr && df >= LONG;
}

export function line_tactic(b0, m) {
  let piece = m.promotion || b0.piece_type_at(m.from_square);
  if (!DIRS[piece]) return false;
  const b = b0.copy(false);
  b.push(m);
  const me = !b.turn;
  if (b.generate_legal_captures(m.to_square).some(x => gain(b, x) > 0)) return false;
  const val = t => t === KING ? 100 : VAL[t];
  for (const [df, dr] of DIRS[piece]) {
    let f = file(m.to_square), r = rank(m.to_square);
    const hit = [];
    while (hit.length < 2) {
      f += df; r += dr;
      if (f < 0 || f > 7 || r < 0 || r > 7) break;
      const p = b.piece_at(square(f, r));
      if (p) { if (p.color === me) break; hit.push([p.type, square(f, r)]); }
    }
    if (hit.length < 2) continue;
    const [[x], [y, ys]] = hit;
    const pinned = val(y) > val(x) && val(y) > VAL[piece] && (x !== PAWN || y === KING || y === QUEEN);
    const skewer = (x === KING || val(x) > VAL[piece]) && y !== PAWN && (val(y) > VAL[piece] || !b.is_attacked_by(!me, ys));
    if (pinned || skewer) return true;
  }
  return false;
}

export function move_themes(board, move, pos, nxt) {
  const me = board.turn, sign = me ? 1 : -1, out = [];
  const after = board.copy(false); after.push(move);
  const had = pos.mate !== null ? pos.mate * sign : 0;
  const now = nxt.mate !== null ? nxt.mate * sign : 0;
  let threats = new Set();
  if (!board.is_check()) {
    const n = board.copy(false); n.push(NULL);
    threats = new Set(n.generate_legal_captures().filter(m => gain(n, m) >= 2).map(m => m.to_square));
  }
  if (nxt.pv && nxt.pv.length) {
    const reply = Move.from_uci(nxt.pv[0]);
    const b = after.copy(false);
    let checks = 0;
    for (let i = 0; i < Math.min(5, nxt.pv.length); i++) {
      const mm = Move.from_uci(nxt.pv[i]);
      if (!b.is_legal(mm)) break;
      b.push(mm);
      if (i % 2 === 0 && b.is_check()) checks++;
    }
    if ((now < 0 && 0 <= had) || checks >= 2) out.push("king");
    if (after.is_legal(reply)) {
      const wins = after.is_capture(reply) && gain(after, reply) - captured_value(board, move) >= 2;
      if (wins) {
        out.push("hang");
        if (threats.has(reply.to_square) && reply.to_square !== move.to_square && !threats.has(move.from_square)) out.push("threat");
      }
      if (fork_targets(after, reply).length) out.push("fork");
      if (is_long_diagonal(after, reply) && (wins || after.gives_check(reply))) out.push("diag");
      if (line_tactic(after, reply)) out.push("pin");
    }
  }
  if (!pos.pv || !pos.pv.length) return out;
  const best = Move.from_uci(pos.pv[0]);
  if (!board.is_legal(best)) return out;
  if (had > 0 && 0 >= now) out.push("mymate");
  if (board.is_capture(best) && gain(board, best) >= 2) {
    out.push("free");
    if (is_long_diagonal(board, best) && !out.includes("diag")) out.push("diag");
  }
  if (fork_targets(board, best).length) out.push("myfork");
  if (line_tactic(board, best)) out.push("mypin");
  if (board.move_stack.length && !best.eq(move)) {
    const prev = board.peek(), b0 = board.copy();
    b0.pop();
    if (b0.is_capture(prev) && board.is_capture(move) && move.to_square === prev.to_square && best.to_square !== prev.to_square)
      out.push("recap");
  }
  return out;
}

export function is_aggressive(b, m) {
  const r = rank(m.to_square), far = b.turn ? r >= 4 : r <= 3;
  return b.piece_type_at(m.from_square) !== KING && (far || b.is_capture(m) || b.gives_check(m));
}
export function phase(b) {
  let heavy = 0;
  for (const [, p] of b.piece_map()) if (p.type !== PAWN) heavy += VAL[p.type];
  return heavy <= 26 ? "end" : b.fullmove_number <= 10 ? "open" : "mid";
}

// --- Uhren aus dem PGN ---
function pgnInfo(pgn) {
  if (!pgn) return null;
  const tc = (pgn.match(/\[TimeControl "([^"]*)"\]/) || [])[1] || "";
  const clocks = [...pgn.matchAll(/\[%clk (\d+):(\d+):(\d+(?:\.\d+)?)\]/g)].map(m => +m[1] * 3600 + +m[2] * 60 + +m[3]);
  const term = (pgn.match(/\[Termination "([^"]*)"\]/) || [])[1] || "";
  return { tc, clocks, term };
}
export function clockData(pgn, nMoves) {
  const g = pgnInfo(pgn);
  if (!g) return { before: null, spent: null, base: null, term: "" };
  const [b, inc] = g.tc.split("+");
  if (!/^\d+$/.test(b)) return { before: null, spent: null, base: null, term: g.term };
  const base = +b, ic = +(inc || 0);
  if (g.clocks.length < nMoves) return { before: null, spent: null, base, term: g.term };
  const left = [base, base], before = [], spent = [];
  for (let i = 0; i < nMoves; i++) {
    const c = g.clocks[i];
    before.push(left[i % 2]);
    spent.push(Math.max(0, left[i % 2] + ic - c));
    left[i % 2] = c;
  }
  return { before, spent, base, term: g.term };
}

export function game_themes(moves, analysis, me_white, pgn) {
  const board = new Board(), errors = [];
  const cd = clockData(pgn, moves.length);
  const times = cd.base && cd.base >= 600 ? cd.spent : null;
  const clocks = cd.before ? [cd.before, cd.base] : null;
  const speed = { fast: [0, 0], slow: [0, 0] };
  const phases = { open: [0, 0], mid: [0, 0], end: [0, 0] };
  for (let i = 0; i < moves.length; i++) {
    const move = Move.from_uci(moves[i]), m = analysis.moves[i], p = analysis.pos[i], q = analysis.pos[i + 1];
    const mine = board.turn === !!me_white, bad = m.loss >= BAD;
    if (mine) {
      const ph = phases[phase(board)];
      ph[0]++; ph[1] += bad;
      if (times && i >= 16 && p.second !== null && p.second !== undefined) {
        const s = speed[times[i] <= FAST ? "fast" : "slow"];
        s[0]++; s[1] += bad;
      }
    }
    if (bad) {
      const before = win(p.cp * (board.turn ? 1 : -1));
      const th = move_themes(board, move, p, q);
      if (clocks && i < clocks[0].length && clocks[0][i] < Math.max(10, clocks[1] * 0.1)) th.push("time");
      const ph = phase(board);
      if (ph !== "mid") th.push(ph === "open" ? "opening" : "endgame");
      errors.push({ ply: i + 1, me: mine, loss: m.loss, before: Math.round(before * 1000) / 1000, themes: th, attack: is_aggressive(board, move) });
    }
    board.push(move);
  }
  return { v: VERSION, errors, speed, phases };
}

export function profile(rows, tests) {
  const n = rows.length, recent = n >= 30 ? Math.floor(n / 3) : 0;
  const acc = {};
  for (const t in THEMES) acc[t] = { count: 0, opp: 0, loss: 0, recent: 0, attack: 0, ex: [] };
  const speed = { fast: [0, 0], slow: [0, 0] }, phases = { open: [0, 0], mid: [0, 0], end: [0, 0] };
  let errors = 0;
  rows.forEach(([gid, d], k) => {
    for (const [src, dst] of [[d.speed, speed], [d.phases, phases]])
      for (const key in src) { dst[key][0] += src[key][0]; dst[key][1] += src[key][1]; }
    for (const e of d.errors) {
      errors += e.me ? 1 : 0;
      for (const t of e.themes) {
        const a = acc[t];
        if (!a) continue;
        if (!e.me) { a.opp++; continue; }
        a.count++; a.loss += e.loss; a.recent += k < recent ? 1 : 0; a.attack += e.attack ? 1 : 0;
        if (a.ex.length < 4) a.ex.push({ id: gid, ply: e.ply });
      }
    }
  });
  const out = Object.entries(acc).map(([t, a]) => ({
    id: t, name: THEMES[t][0], tip: THEMES[t][1], count: a.count, examples: a.ex,
    me: n ? a.count / n : 0, opp: n ? a.opp / n : 0, loss: n ? a.loss / n : 0,
    attack: a.count ? a.attack / a.count : 0,
    recent: recent ? a.recent / recent : null, older: recent ? (a.count - a.recent) / (n - recent) : null,
    tests: tests[t] || { pass: 0, fail: 0 }, context: CONTEXT.has(t),
  }));
  out.sort((x, y) => (x.context - y.context) || (y.loss - x.loss));
  return { games: n, errors, themes: out, speed, phases };
}

export function weights(prof) {
  const w = { king: 1.0, diag: 1.0, fork: 1.0, hang: 0.4 };
  for (const t of prof.themes) if (t.id in w) {
    const s = t.tests, total = s.pass + s.fail;
    w[t.id] += Math.min(1.5, t.me) + (total >= 3 ? s.fail / total : 0);
  }
  return w;
}

export function collect_tests(list) {
  const out = {};
  for (const r of list) for (const t of r) {
    if ((t.verdict === "pass" || t.verdict === "fail") && THEMES[t.theme]) {
      out[t.theme] = out[t.theme] || { pass: 0, fail: 0 };
      out[t.theme][t.verdict]++;
    }
  }
  return out;
}
