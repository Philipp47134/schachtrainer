// Konvertieren ueben: Angriffsstellungen (Port von conv.py)
import { Board, Move, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, WHITE, file, rank, square, NULL } from "./pc.js";
import { VAL, best_capture_gain, win, see, gain, san_de, line_de, explainFull, explainText, MISTAKE, BLUNDER, INACCURACY } from "./analysis.js";
import { FALLBACK_TAG } from "./explain.js";
import { turningPoint } from "./regeln.js";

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

// ---------- Nach Niederlage/Remis: Idee des Angriffs und eigene Fehler erklaeren (regelbasiert) ----------
const NAME = { [PAWN]: "Bauer", [KNIGHT]: "Springer", [BISHOP]: "Läufer", [ROOK]: "Turm", [QUEEN]: "Dame", [KING]: "König" };
const DEN = { [PAWN]: "den Bauern", [KNIGHT]: "den Springer", [BISHOP]: "den Läufer", [ROOK]: "den Turm", [QUEEN]: "die Dame", [KING]: "den König" };
const sq = s => "abcdefgh"[file(s)] + (rank(s) + 1);

// Was macht ein Zug fuer den Angriff? -> kurzer Satzteil ("opfert den Turm auf f8")
function moveIdea(b, m) {
  m = typeof m === "string" ? Move.from_uci(m) : m;
  const me = b.turn, pt = b.piece_type_at(m.from_square), san = san_de(b, m);
  const cap = b.is_capture(m), a0 = attack(b, me).score;
  b.push(m);
  const mate = b.is_checkmate(), check = b.is_check(), lost = see(b.grid(), m.to_square, b.turn), a1 = attack(b, me).score;
  b.pop();
  if (mate) return `${san} setzt matt`;
  const capVal = cap ? (b.is_en_passant(m) ? 1 : VAL[b.piece_type_at(m.to_square)]) : 0;
  if (pt !== PAWN && pt !== KING && lost >= VAL[pt] && VAL[pt] - capVal >= 2) return `${san} opfert ${DEN[pt]} auf ${sq(m.to_square)}, um den König freizulegen`;
  if (cap && gain(b, m) >= 2) return `${san} schlägt ${DEN[b.piece_type_at(m.to_square)] || "den Bauern"} und gewinnt Material`;
  if (check) return `${san} gibt Schach und treibt den König`;
  // haengende eigene Figur retten/decken, gegnerische Figur angreifen
  const risk = (g, side, by) => { let best = [0, null]; for (let x = 0; x < 64; x++) if (g[x] && g[x].color === side && g[x].type !== KING) { const v = see(g, x, by); if (v > best[0]) best = [v, x]; } return best; };
  const g0 = b.grid(), [h0, hs] = risk(g0, me, !me), [t0] = risk(g0, !me, me);
  b.push(m);
  const g1 = b.grid(), [h1] = risk(g1, me, !me), [t1, ts] = risk(g1, !me, me);
  b.pop();
  if (h0 >= 2 && h1 < h0) return hs === m.from_square ? `${san} bringt ${DEN[pt]} in Sicherheit` : `${san} deckt ${DEN[g0[hs].type]} auf ${sq(hs)}`;
  if (t1 >= 2 && t1 > t0) return `${san} greift ${DEN[g1[ts].type]} auf ${sq(ts)} an`;
  if (a1 >= a0 + 2) return `${san} bringt ${DEN[pt]} näher an den König`;
  if (pt === PAWN) return cap ? `${san} schlägt einen Bauern und öffnet Linien` : `${san} öffnet mit dem Bauern Linien zum König`;
  return `${san} verstärkt den Druck`;
}
// Plan aus der Engine-Linie: erster Zug + Ergebnis der Linie
export function plan(b0, pv) {
  if (!pv.length) return "";
  const me = b0.turn, b = b0.copy(false), base = material(b0, me);
  const first = moveIdea(b, pv[0]);
  let mateAt = null, gained = 0;
  for (let i = 0; i < pv.length; i++) {
    const m = Move.from_uci(pv[i]);
    if (!b.is_legal(m)) break;
    b.push(m);
    if (b.is_checkmate()) { mateAt = i; break; }
    if (i % 2 === 1) gained = Math.max(gained, material(b, me) - base);
  }
  // die naechsten eigenen Zuege (3. und 5. Halbzug) als Fortsetzung
  const c = b0.copy(false), follow = [];
  for (let i = 0; i < Math.min(5, pv.length); i++) {
    const m = Move.from_uci(pv[i]);
    if (!c.is_legal(m)) break;
    if (i % 2 === 0 && i > 0) follow.push(san_de(c, m));
    c.push(m);
  }
  const goal = mateAt !== null ? `Am Ende steht Matt (nach ${Math.ceil((mateAt + 1) / 2)} Zügen).`
    : gained >= 2 ? `Am Ende gewinnst du Material (+${gained}).`
    : "Der Druck bleibt, ohne dass du Material zurückgibst.";
  return `${first}.${follow.length ? ` Danach folgen ${follow.join(" und ")}.` : ""} ${goal}`;
}

// Konvertieren-Gruende, wenn kein Materialverlust die Ursache ist
const SPECIFIC = /Matt|Gabel|Figur (eingestellt|hängen|ungedeckt|gefangen)|Material|Taktik|Bauer verloren|Schlechter Tausch|Fessel|Spieß|Abzug|Drohung|Deckung|Verteidiger/;
function convReason(b, m, p, q) {
  const me = b.turn, after = b.copy(false); after.push(m);
  const pt = b.piece_type_at(m.from_square);
  const reply = q.pv && q.pv[0] ? Move.from_uci(q.pv[0]) : null;
  const ok = reply && after.is_legal(reply);
  if (ok && after.is_capture(reply) && after.piece_type_at(reply.to_square) === QUEEN && after.piece_type_at(reply.from_square) === QUEEN)
    return ["Damentausch erlaubt", `Der Gegner tauscht mit ${san_de(after, reply)} die Damen. Ohne Dame ist dein Angriff meist vorbei.`];
  if (b.is_capture(m) && pt !== PAWN && ok && after.is_capture(reply) && reply.to_square === m.to_square && gain(b, m) <= 0)
    return ["Abtausch nimmt Druck raus", `Nach ${san_de(b, m)} ${san_de(after, reply)} fehlt dir eine Angriffsfigur. Wer angreift, tauscht nicht ab, solange der Gegner sich wehren kann.`];
  const a0 = attack(b, me).score, a1 = attack(after, me).score;
  if (a1 <= a0 - 3 && pt !== KING)
    return ["Angriff abgeschwächt", `${san_de(b, m)} zieht ${DEN[pt]} vom König weg, dein Angriff verliert Kraft.`];
  if (ok && (after.gives_check(reply) || after.is_capture(reply)))
    return ["Gegenspiel erlaubt", `Der Gegner bekommt mit ${san_de(after, reply)} Zeit für Gegenspiel.`];
  return ["Zu langsam", `Der Gegner hat Zeit sich zu verteidigen: ${line_de(after, q.pv, 4)}.`];
}
// -> [Tag, Text ohne "Besser war", Lerntipp]
export function convExplain(b, m, p, q, cls) {
  const r = explainFull(b, m, p, q, cls), tag = r.tag, text = explainText(r, false);
  if (SPECIFIC.test(tag)) return [tag, text, r.tip];          // Material/Matt: allgemeine Erklaerung reicht
  const [t2, x2] = convReason(b, m, p, q);
  if (["Damentausch erlaubt", "Abtausch nimmt Druck raus", "Angriff abgeschwächt"].includes(t2)) return [t2, x2, ""];
  if (tag !== FALLBACK_TAG) return [tag, text, r.tip];   // eigene Erklaerung der Partieanalyse
  return [t2, x2, ""];
}
// Eigene Zuege ab start bewerten. ev(board) -> {cp (Sicht Weiss), mate, pv}
export async function review(moves, start, ev, progress = () => {}) {
  const b = Board.fromMoves(moves.slice(0, start)), me = b.turn, s = me ? 1 : -1, out = [];
  const plies = moves.slice(start);
  let p = await ev(b);
  for (let i = 0; i < plies.length; i++) {
    const m = Move.from_uci(plies[i]), mine = b.turn === me;
    const pb = b.copy(false);
    b.push(m);
    const q = await ev(b);
    progress((i + 1) / plies.length);
    if (mine) {
      const before = win(p.cp * s), aft = win(q.cp * s), best = p.pv[0];
      let loss = Math.max(0, before - aft);
      const lostMate = p.mate !== null && p.mate * s > 0 && !(q.mate !== null && q.mate * s > 0);
      if (best === m.uci()) loss = 0;
      if (best && best !== m.uci() && (loss >= INACCURACY || lostMate)) {
        const cls = loss >= BLUNDER ? "blunder" : loss >= MISTAKE || lostMate ? "mistake" : "inaccuracy";
        const [tag, text, tip] = convExplain(pb, m, p, q, cls);
        const bm = Move.from_uci(best);
        out.push({ ply: start + i, uci: m.uci(), san: san_de(pb, m), best, best_san: san_de(pb, bm), idea: moveIdea(pb, bm),
          cls, tag, text, tip, loss: Math.round(loss * 1000) / 1000,
          before: Math.round(before * 100), after: Math.round(aft * 100) });
      }
    }
    p = q;
  }
  // Wendepunkt: gemeinsame Definition (regeln.turningPoint), wie bei "Warum verloren?" und den verspielten Gewinnen.
  // Die Konvertieren-Stellung ist schon eine Gewinnstellung, also zaehlen alle Zuege ab dem Start.
  const tp = turningPoint(out.map(e => ({ ...e, before: e.before / 100, ref: e })));
  if (tp) tp.ref.turn = true;
  return out;
}
