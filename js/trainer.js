// Trainer-Bot (Port von trainer.py): Fallen zu den Schwaechen, menschliche Denkzeit, Vormerken.
import { Move, NULL } from "./pc.js";
import { MATE, gain, is_recapture, win } from "./analysis.js";
import { fork_targets, is_long_diagonal, line_tactic } from "./motive.js";
import { trapVerdict, chanceVerdict, TRAP_MISSED } from "./regeln.js";
import { style } from "./bots.js";

const BAIT_COST = 0.10, BAIT_RATE = 0.85, HANG_RATE = 0.2, PREMOVE_BLIND = 0.35;
// F10: Chancen-Tests (der Bot laesst eine eigene Taktik zu: freies Material, Gabel, Fesselung/Spiess, Matt).
// Seltener als Fallen, weil der Bot dafuer bewusst etwas hergibt. Kosten fuer den Bot 12-45 % Gewinnchance,
// die Taktik muss eindeutig sein (bester Zug mindestens CHANCE_UNIQUE vor dem zweitbesten).
export const CHANCE_THEMES = ["free", "myfork", "mypin", "mymate"];
const CHANCE_RATE = 0.12, CHANCE_MIN = 0.12, CHANCE_MAX = 0.45, CHANCE_UNIQUE = 0.12;
const W = info => win(info.score);
const uniform = (a, b) => a + Math.random() * (b - a);
const lognorm = (mu, sigma) => { const u = 1 - Math.random(), v = Math.random(); return Math.exp(mu + sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)); };
const r2 = x => Math.round(x * 100) / 100;

function nullBoard(b) { const n = b.copy(false); n.push(NULL); return n; }

export function threats(after) {
  if (after.is_check() || after.is_game_over()) return [];
  const n = nullBoard(after), out = [];
  for (const m of n.legal_moves()) {
    const wins = n.is_capture(m) && gain(n, m) >= 2;
    n.push(m); const mate = n.is_checkmate(); n.pop();
    if (mate) out.push(["king", m]);
    if ((wins || mate) && is_long_diagonal(n, m)) out.push(["diag", m]);
    else if (wins) out.push(["hang", m]);
    if (fork_targets(n, m).length) out.push(["fork", m]);
    if (wins) out.push(["threat", m]);                                   // Drohung: Figur wird angegriffen und faellt
    if (line_tactic(n, m)) out.push(["pin", m]);                         // Fesselung oder Spiess (Gewinn prueft find_bait)
  }
  return out;
}
// Art der eigenen Taktik des Spielers mit Zug u in Stellung a -> Thema | null
export function chanceTheme(a, u, mate) {
  if (mate !== null && mate > 0 && mate <= 3) return "mymate";
  if (a.is_capture(u) && gain(a, u) >= 2) return "free";
  if (fork_targets(a, u).length) return "myfork";
  if (line_tactic(a, u)) return "mypin";
  return null;
}
export async function find_chance(engine, b, weights) {
  const want = CHANCE_THEMES.filter(t => weights[t] !== undefined);
  if (!want.length) return null;
  const infos = await engine.analyse(b.fen(), [], { depth: 10 }, 16);
  const top = W(infos[0]), options = [];
  for (const info of infos) {
    const w = W(info), cost = top - w;
    if (cost < CHANCE_MIN || cost > CHANCE_MAX) continue;
    const move = Move.from_uci(info.pv[0]);
    if (move.promotion || style(b, move) <= -30) continue;
    const after = b.copy(false); after.push(move);
    if (after.is_game_over()) continue;
    const r = await engine.analyse(after.fen(), [], { depth: 10 }, 2);
    if (!r[0] || !r[0].pv.length) continue;
    const best = W(r[0]), second = r[1] ? W(r[1]) : 0;
    if (best - second < CHANCE_UNIQUE) continue;
    const u = Move.from_uci(r[0].pv[0]), theme = chanceTheme(after, u, r[0].mate);
    if (!theme || !want.includes(theme)) continue;
    options.push([weights[theme] * uniform(0.6, 1.4), theme, u, move, best]);
    if (options.length >= 3) break;
  }
  if (!options.length) return null;
  options.sort((a, b) => b[0] - a[0]);
  const [, theme, u, move, best] = options[0];
  return [move, { theme, uci: u.uci(), win: Math.round(best * 1000) / 1000, kind: "chance" }];
}

async function find_bait(engine, b, weights) {
  const infos = await engine.analyse(b.fen(), [], { depth: 10 }, 16);
  const top = W(infos[0]), options = [];
  if (Math.random() > HANG_RATE) weights = Object.fromEntries(Object.entries(weights).filter(([t]) => t !== "hang" && t !== "threat"));
  for (const info of infos) {
    const w = W(info);
    if (top - w > BAIT_COST || !(1 - w >= 0.2 && 1 - w <= 0.95)) continue;
    const move = Move.from_uci(info.pv[0]);
    if (move.promotion || style(b, move) <= -30) continue;
    const after = b.copy(false); after.push(move);
    let found = threats(after).filter(([t, m]) => weights[t] !== undefined && !(b.is_legal(m) && !m.eq(move)));
    if (!found.length && !after.is_check() && !after.is_game_over()) {
      const n = nullBoard(after);
      const s = (await engine.analyse(n.fen(), [], { depth: 7 }, 1))[0];
      if (s && s.mate && s.mate > 0 && s.pv.length) found = [["king", Move.from_uci(s.pv[0])]];
    }
    for (const [t, m] of found) options.push([weights[t] * uniform(0.6, 1.4), t, m, move, w, after]);
  }
  options.sort((a, b) => b[0] - a[0]);
  for (const [, theme, threat, move, w, after] of options.slice(0, 6)) {
    const n = nullBoard(after);
    if (!n.is_legal(threat)) continue;
    const s = (await engine.analyse(n.fen(), [], { depth: 9 }, 1, [threat.uci()]))[0];
    if (s && W(s) - w >= 0.12) return [move, { theme, uci: threat.uci(), win: Math.round((1 - w) * 1000) / 1000 }];
  }
  return null;
}

// Aufgabenpruefung der Falle: Urteil in regeln.trapVerdict (getestet in tests/regeln-unit.mjs)
export async function judge(engine, b, test) {
  const best = W((await engine.analyse(b.fen(), [], { depth: 11 }, 1))[0]);
  // Chance: b ist die Stellung nach dem Zug des Spielers (Bot am Zug). Hat er die Taktik genutzt?
  if (test.kind === "chance") return chanceVerdict(+test.win, 1 - best);
  let threat = null;
  if (+test.win - (1 - best) >= TRAP_MISSED) {
    const m = Move.from_uci(test.uci);
    if (b.is_legal(m)) threat = W((await engine.analyse(b.fen(), [], { depth: 11 }, 1, [test.uci]))[0]);
  }
  return trapVerdict(+test.win, best, threat);
}

async function think_time(engine, b, clock) {
  const [left, inc, base] = clock ? [clock.left, clock.inc, clock.base] : [240, 0, 600];
  const pace = Math.min(1, Math.max(0.25, base / 300));
  const legal = b.legal_moves().length, last = b.peek();
  let retake = false;
  if (last) {
    const prev = b.copy(); prev.pop();
    retake = prev.is_capture(last) && b.generate_legal_captures().some(m => is_recapture(prev, last, m) && gain(b, m) >= 0);
  }
  let t;
  if (legal === 1 || retake) t = uniform(0.5, 1.6) * pace;
  else if (b.fullmove_number <= 5) t = uniform(0.6, 2.5) * pace;
  else {
    const infos = await engine.analyse(b.fen(), [], { depth: 9 }, 4);
    const quick = (await engine.analyse(b.fen(), [], { depth: 1 }, 1))[0];
    const wins = infos.map(W);
    const close = wins.filter(w => wins[0] - w < 0.04).length;
    let hard = 0.55 + 0.15 * close;
    if (quick && quick.pv[0] !== infos[0].pv[0]) hard += 0.5;
    if (b.is_check()) hard *= 0.8;
    if (b.generate_legal_captures().some(m => gain(b, m) >= 3)) hard *= 0.7;
    if (wins[0] > 0.15 && wins[0] < 0.85) hard *= 1.2;
    const movesLeft = Math.max(18, 42 - b.fullmove_number);
    t = (left / movesLeft + inc * 0.7) * hard * lognorm(-0.1, 0.45);
  }
  if (clock) {
    if (left < base * 0.1) t = Math.min(t, left / 15 + inc * 0.6);
    return r2(Math.max(0.15, Math.min(t, left * 0.15 + inc * 0.5)));
  }
  return r2(Math.max(0.4, Math.min(t * 0.45, 5)));
}

const zeitnot = c => c.left < Math.max(8, Math.min(30, c.base * 0.12));

async function use_premove(engine, b, pre) {
  let m;
  try { m = Move.from_uci(pre.move); } catch { return null; }
  if (!b.move_stack.length || !b.is_legal(m)) return null;
  if (b.peek().uci() === pre.expect) return m;
  if (Math.random() > PREMOVE_BLIND) return null;
  const top = (await engine.analyse(b.fen(), [], { depth: 6 }, 1))[0];
  const one = (await engine.analyse(b.fen(), [], { depth: 6 }, 1, [m.uci()]))[0];
  return top.score - one.score < 250 ? m : null;
}

async function plan_premove(engine, b, move, clock, think) {
  const left = { ...clock, left: clock.left - think }, rush = zeitnot(left);
  if (!rush && clock.base > 180) return null;
  const after = b.copy(false); after.push(move);
  if (after.is_game_over()) return null;
  const pv = ((await engine.analyse(after.fen(), [], { depth: 8 }, 1))[0] || {}).pv || [];
  if (pv.length < 2) return null;
  const expect = Move.from_uci(pv[0]), answer = Move.from_uci(pv[1]);
  if (!rush && !(after.is_capture(expect) && answer.to_square === expect.to_square)) return null;
  return { expect: expect.uci(), move: answer.uci() };
}

// Ein kompletter Bot-Zug -> {move, think, test, verdict, hidden, premoved, premove}
export async function turn(bot, b, level, clock = null, weights = null, test = null, hidden = false, premove = null, ponder = false) {
  const engine = bot.engine;
  let verdict = null, fresh = null, move = null, used = false, think;
  const pre = premove ? await use_premove(engine, b, premove) : null;
  if (pre) {
    think = r2(uniform(0.1, 0.25));
    if (weights && test) verdict = await judge(engine, b, test);
    move = pre;
  } else think = await think_time(engine, b, clock);
  if (weights && !pre && test) {
    verdict = await judge(engine, b, test);
    // Falle uebersehen: Bot bestraft sofort. Chance verpasst: test.uci ist DEIN Zug, Bot spielt normal weiter
    if (verdict === "fail" && test.kind !== "chance") move = Move.from_uci(test.uci);
  }
  if (!move && hidden && (!clock || clock.left > 20)) { move = await bot.hidden(b); used = !!move; }
  if (weights && !move && !test && Math.random() < CHANCE_RATE && (!clock || clock.left > 30)) {
    const found = await find_chance(engine, b, weights);
    if (found) [move, fresh] = found;
  }
  if (weights && !move && Math.random() < BAIT_RATE && (!clock || clock.left > 30)) {
    const found = await find_bait(engine, b, weights);
    if (found) [move, fresh] = found;
  }
  if (!move) move = await bot.move(b, level);
  const nxt = ponder && clock ? await plan_premove(engine, b, move, clock, think) : null;
  return { move, think, test: fresh, verdict, hidden: used, premoved: !!pre, premove: nxt };
}
