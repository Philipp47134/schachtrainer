// Schwaechenprofil (Port von weakness.py)
import { Board, Move, KING, rank, NULL } from "./pc.js";
import { captured_value, gain, win } from "./analysis.js";
import { fork_targets, line_tactic as lineMotif, is_long_diagonal } from "./motive.js";
import { STRAT_TAGS } from "./strategie.js";
import { BAD, isError, phase, clockData, lowTime, tooFast, tempoCounts } from "./regeln.js";
export { BAD, phase, clockData, is_long_diagonal };

export const VERSION = 3;   // 3: Phase C (Eroeffnung bis Zug 12, gemeinsame Motive/Fehlerdefinition)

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
  // Phase H9: belegte strategische Befunde aus der Erklaerung (strategie.js), Zuordnung in backend.themesOf
  strat: ["Dauerhafte Schwächen zugelassen", "In ruhigen Stellungen vor dem Zug fragen: Bekommt der Gegner dadurch etwas Dauerhaftes zum Angreifen (einen schwachen Bauern, ein sicheres Feld für eine Figur, eine offene Linie)? Wenn ja, such einen Zug, der das vermeidet."],
};
export const CONTEXT = new Set(["time", "opening", "endgame"]);

// Fesselung oder Spiess (gemeinsame Motiverkennung, motive.js)
export const line_tactic = (b, m) => !!lineMotif(b, m);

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
    const prev = board.peek();
    // Stellung vor dem Vorzug nur bauen, wenn der Rest passt (copy() spielt die ganze Partie nach: teuer)
    if (board.is_capture(move) && move.to_square === prev.to_square && best.to_square !== prev.to_square) {
      const b0 = board.copy();
      b0.pop();
      if (b0.is_capture(prev)) out.push("recap");
    }
  }
  return out;
}

// Phase H9: Ist die Hauptursache der Erklaerung eines Fehlers ein belegter strategischer Befund (strategie.js),
// bekommt der Fehler das Thema "strat" und den Befund (strat: Tag). Nicht gespeichert: Die Erklaerungen haengen an
// EXPLAIN_VERSION und werden im Hintergrund neu berechnet, die Zuordnung folgt ihnen so automatisch.
export function withStrat(t, a) {
  if (!t || !a || !a.moves) return t;
  let hit = false;
  const errors = t.errors.map(e => {
    const r = a.moves[e.ply - 1];
    if (!r || !STRAT_TAGS.has(r.tag) || e.themes.includes("strat")) return e;
    hit = true;
    return { ...e, themes: [...e.themes, "strat"], strat: r.tag };
  });
  return hit ? { ...t, errors } : t;
}
export function is_aggressive(b, m) {
  const r = rank(m.to_square), far = b.turn ? r >= 4 : r <= 3;
  return b.piece_type_at(m.from_square) !== KING && (far || b.is_capture(m) || b.gives_check(m));
}
export function game_themes(moves, analysis, me_white, pgn) {
  const board = new Board(), errors = [];
  const cd = clockData(pgn, moves.length);
  const speed = { fast: [0, 0], slow: [0, 0] };
  const phases = { open: [0, 0], mid: [0, 0], end: [0, 0] };
  for (let i = 0; i < moves.length; i++) {
    const move = Move.from_uci(moves[i]), m = analysis.moves[i], p = analysis.pos[i], q = analysis.pos[i + 1];
    const mine = board.turn === !!me_white, bad = isError(m);
    if (mine) {
      const ph = phases[phase(board)];
      ph[0]++; ph[1] += bad;
      if (cd.spent && tempoCounts(cd.base, i) && p.second !== null && p.second !== undefined) {
        const s = speed[tooFast(cd.spent[i], cd.base, i) ? "fast" : "slow"];
        s[0]++; s[1] += bad;
      }
    }
    if (bad) {
      const before = win(p.cp * (board.turn ? 1 : -1));
      const th = move_themes(board, move, p, q);
      if (cd.before && i < cd.before.length && lowTime(cd.before[i], cd.base)) th.push("time");
      const ph = phase(board);
      if (ph !== "mid") th.push(ph === "open" ? "opening" : "endgame");
      errors.push({ ply: i + 1, me: mine, loss: m.loss, before: Math.round(before * 1000) / 1000, themes: th, attack: is_aggressive(board, move) });
    }
    board.push(move);
  }
  return { v: VERSION, errors, speed, phases };
}

// Phase H9: welche strategischen Befunde (Tag -> Anzahl), haeufigste zuerst
export const kindList = c => Object.entries(c).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).map(([tag, n]) => ({ tag, n }));
export function profile(rows, tests) {
  const n = rows.length, recent = n >= 30 ? Math.floor(n / 3) : 0;
  const acc = {};
  for (const t in THEMES) acc[t] = { count: 0, opp: 0, loss: 0, recent: 0, attack: 0, ex: [], kinds: {} };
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
        if (t === "strat" && e.strat) a.kinds[e.strat] = (a.kinds[e.strat] || 0) + 1;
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
    ...(t === "strat" ? { kinds: kindList(a.kinds) } : {}),
  }));
  out.sort((x, y) => (x.context - y.context) || (y.loss - x.loss));
  return { games: n, errors, themes: out, speed, phases };
}

export function weights(prof) {
  // Fallen (Drohung des Bots) und Chancen (eigene Taktik, F10); Chancen etwas seltener
  const w = { king: 1.0, diag: 1.0, fork: 1.0, hang: 0.4, threat: 0.6, pin: 0.8, free: 0.6, myfork: 0.6, mypin: 0.6, mymate: 0.6 };
  for (const t of prof.themes) if (t.id in w) {
    const s = t.tests, total = s.pass + s.fail;
    w[t.id] += Math.min(1.5, t.me) + (total >= 3 ? s.fail / total : 0);
  }
  return w;
}

// E6: Schwerpunkt der Trainingspartie aus dem Lernkonto (Startseite "Heute"): dieses Thema deutlich haeufiger testen
export const FOCUS_BOOST = 2.5;
export function focusWeights(w, focus) {
  if (!focus || !(focus in w)) return w;
  return { ...w, [focus]: w[focus] + FOCUS_BOOST };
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
