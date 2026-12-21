// KI-Erklärungen per Claude-API (Modell Claude Haiku 5.5), 21.12.
// Ablauf je eigenem Fehler: 1. Faktenblatt aus den Stockfish-Daten der App (fakten), 2. Haiku schreibt daraus den Text,
// 3. Prüfschritt (pruefe): jede genannte Figur auf einem Feld und jeder genannte Zug muss am Brett bzw. in den
// Engine-Varianten stimmen. Fällt die Prüfung durch, schreibt Haiku einmal neu (mit den Fehlern als Hinweis); fällt sie
// wieder durch, bleibt es beim Regeltext. Ohne Schlüssel oder bei einem Fehler der API gilt ebenfalls der Regeltext.
// Der Schlüssel liegt nur im Browser (localStorage "kiKey"), wird nicht abgeglichen und steht nie im Repo.
import { Board, Move, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, sqName } from "./pc.js";
import { VAL, material, see } from "./motive.js";
import { MATE } from "./engine.js";

export const KI_VERSION = 1;
export const MODEL = "claude-haiku-5-5";
// Preise Claude Haiku 5.5 in US-Dollar je 1 Mio. Token (Eingaben bis 100.000 Token): Eingabe 0,10, Ausgabe 0,50
export const PRICE = { input: 0.10, output: 0.50 };
const API = "https://api.anthropic.com/v1/messages";
const NAME = { [PAWN]: "Bauer", [KNIGHT]: "Springer", [BISHOP]: "Läufer", [ROOK]: "Turm", [QUEEN]: "Dame", [KING]: "König" };
const DE = { K: "K", Q: "D", R: "T", B: "L", N: "S" };
const de = san => san.replace(/[KQRBN]/g, c => DE[c]);
const LINE_PLIES = 10;

// ---------- Faktenblatt ----------
// Bewertung aus Sicht des Spielers (white = Spieler hat Weiß), wie in der App: "+1,5", "−0,8", "Matt in 3 für dich"
export function evalDe(p, white) {
  if (!p) return "?";
  const s = white ? 1 : -1;
  if (p.mate != null) { const m = s * p.mate; return m > 0 ? `Matt in ${m} für dich` : `Matt in ${-m} für den Gegner`; }
  const cp = s * p.cp;
  if (Math.abs(cp) >= MATE - 1000) return cp > 0 ? "Matt für dich" : "Matt für den Gegner";
  return (cp > 0 ? "+" : cp < 0 ? "−" : "") + (Math.abs(cp) / 100).toFixed(1).replace(".", ",");
}
// Variante abspielen: Text mit Zugnummern, Schläge, Stellungen (für die Prüfung), Zugnamen (SAN, deutsch)
function playLine(b, pv, n = LINE_PLIES) {
  const c = b.copy(false), out = [], caps = [], boards = [], sans = [];
  for (const u of (pv || []).slice(0, n)) {
    let mv;
    try { mv = Move.from_uci(u); if (!c.is_legal(mv)) break; } catch { break; }
    const num = c.fullmove_number, white = c.turn, victim = c.piece_at(mv.to_square), cap = c.is_capture(mv);
    const san = de(c.san(mv));
    c.push(mv);
    sans.push(san); boards.push(c.board_fen());
    out.push(white ? `${num}. ${san}` : out.length === 0 ? `${num}... ${san}` : san);
    if (cap) caps.push(`${san} schlägt ${victim ? NAME[victim.type] : "Bauer"} ${sqName(mv.to_square)}`);
  }
  return { text: out.join(" "), caps, boards, sans, end: c };
}
// Eigene Steine, die nach dem Zug ungenügend gedeckt angegriffen sind
function hanging(b, color) {
  const g = b.grid(), out = [];
  for (let s = 0; s < 64; s++) {
    const p = g[s];
    if (!p || p.color !== color || p.type === KING) continue;
    const atk = b.attackers(!color, s);
    if (!atk.length) continue;
    const def = b.attackers(color, s).length;
    if (see(g, s, !color) > 0) out.push(`${NAME[p.type]} ${sqName(s)} angegriffen (${atk.length} Angreifer, ${def} Verteidiger)`);
  }
  return out;
}
const PHASE = b => { const n = b.piece_map().filter(([, p]) => p.type !== PAWN && p.type !== KING).length; return b.fullmove_number <= 12 ? "Eröffnung" : n <= 6 ? "Endspiel" : "Mittelspiel"; };
const CLS = { blunder: "grober Patzer", mistake: "Fehler", miss: "verpasster Gewinn" };

// moves: alle Züge der Partie (uci), i: Index des Fehlers, row = analysis.moves[i], pos = analysis.pos
export function fakten(moves, i, row, pos) {
  const b = Board.fromMoves(moves.slice(0, i)), white = b.turn, me = white ? "Weiß" : "Schwarz";
  const played = Move.from_uci(row.uci), playedSan = de(b.san(played));
  const deep = row.deep || {};
  const bestPv = (deep.p && deep.p.pv && deep.p.pv.length ? deep.p.pv : pos[i] && pos[i].pv) || [];
  const after = b.copy(false); after.push(played);
  const refPv = (deep.q && deep.q.pv && deep.q.pv.length ? deep.q.pv : pos[i + 1] && pos[i + 1].pv) || [];
  const best = playLine(b, bestPv), ref = playLine(after, refPv);
  const alt = ((deep.p && deep.p.alt) || []).filter(l => l.pv && l.pv[0] && l.pv[0] !== played.uci()).slice(0, 1).map(l => {
    const x = playLine(b, l.pv, 1); return { san: x.sans[0], bew: evalDe(l, white), boards: x.boards };
  });
  const f = {
    phase: PHASE(b), ich: me, fen: b.fen(), zug: playedSan, klasse: CLS[row.cls] || row.cls,
    bew_vorher: evalDe(pos[i], white), bew_nachher: evalDe(pos[i + 1], white),
    bester: best.text, bester_schlaege: best.caps,
    widerlegung: ref.text, widerlegung_schlaege: ref.caps,
    material_jetzt: material(b, white), material_ende_bester: material(best.end, white), material_ende_widerlegung: material(ref.end, white),
    nach_zug_haengt: hanging(after, white), schach_nach_zug: after.is_check(),
    zweitbester: alt.length ? `${alt[0].san} (${alt[0].bew})` : null,
    app_erklaerung: row.tag ? `${row.tag}: ${row.text || ""}` : null,
  };
  // Für die Prüfung: alle Stellungen, in denen eine genannte Figur stehen darf, und alle Züge, die genannt werden dürfen
  const check = {
    boards: [b.board_fen(), after.board_fen(), ...best.boards, ...ref.boards, ...alt.flatMap(a => a.boards)],
    sans: new Set([playedSan, ...best.sans, ...ref.sans, ...alt.map(a => a.san)].map(s => s.replace(/[+#]/g, ""))),
    evals: new Set([f.bew_vorher, f.bew_nachher, ...alt.map(a => a.bew), ...((deep.p && deep.p.alt) || []).map(l => evalDe(l, white))]),
    white,
  };
  return { f, check };
}

// ---------- Text schreiben (Claude Haiku 5.5) ----------
export const SYSTEM = `Du bist ein geduldiger Schachtrainer für einen Spieler mit etwa 800 Elo (Schnellschach). Du erklärst ihm auf Deutsch in der Du-Form, warum ein Zug aus seiner Partie schlecht war.
Du bekommst ein Faktenblatt mit Stockfish-Daten. Schreibe NUR, was aus diesem Faktenblatt folgt:
- Nenne nur Züge, die im Faktenblatt stehen (gespielter Zug, beste Variante, Widerlegung, zweitbester Zug). Erfinde keine Züge und keine Varianten.
- Nenne eine Figur auf einem Feld nur, wenn sie dort in der Stellung (FEN) oder in einer der Varianten wirklich steht.
- Bewertungen nur so, wie sie im Faktenblatt stehen (z. B. +1,5 oder Matt in 3). Keine anderen Zahlen.
- Deutsche Kurzschrift: K König, D Dame, T Turm, L Läufer, S Springer, Bauernzüge ohne Buchstaben.
- Wenn das Faktenblatt den Grund nicht klar zeigt, sag ehrlich, dass der Zug die Stellung verschlechtert, statt einen Grund zu erfinden.
Aufbau, 3 bis 5 kurze Sätze, ohne Überschrift, ohne Aufzählung, ohne Markdown:
1. Was der Zug falsch macht. 2. Die konkrete Widerlegung (was der Gegner darauf spielt und was du verlierst). 3. Was besser war und warum.
Zum Schluss ein Satz, der mit "Merke:" beginnt: eine allgemeine Regel, die er in der nächsten Partie anwenden kann.`;

function userText(f, hint) {
  const L = [
    `Spielphase: ${f.phase}. Du spielst ${f.ich}.`,
    `Stellung vor dem Zug (FEN): ${f.fen}`,
    `Gespielter Zug: ${f.zug} (${f.klasse})`,
    `Bewertung vorher: ${f.bew_vorher}, nachher: ${f.bew_nachher} (aus deiner Sicht, + = gut für dich)`,
    `Bester Zug mit Variante: ${f.bester || "unbekannt"}`,
    f.bester_schlaege.length ? `Schläge in der besten Variante: ${f.bester_schlaege.join("; ")}` : "",
    `Widerlegung (Antwort des Gegners und Fortsetzung): ${f.widerlegung || "unbekannt"}`,
    f.widerlegung_schlaege.length ? `Schläge in der Widerlegung: ${f.widerlegung_schlaege.join("; ")}` : "",
    `Material aus deiner Sicht (Bauerneinheiten): jetzt ${f.material_jetzt}, am Ende der besten Variante ${f.material_ende_bester}, am Ende der Widerlegung ${f.material_ende_widerlegung}`,
    f.nach_zug_haengt.length ? `Nach deinem Zug angegriffen: ${f.nach_zug_haengt.join("; ")}` : "",
    f.schach_nach_zug ? "Dein Zug gibt Schach." : "",
    f.zweitbester ? `Zweitbester Zug: ${f.zweitbester}` : "",
    f.app_erklaerung ? `Erklärung der Regel-Engine (kann ungenau sein): ${f.app_erklaerung}` : "",
  ].filter(Boolean);
  if (hint) L.push("", `Dein letzter Text hatte diese falschen Angaben, vermeide sie: ${hint}`);
  return L.join("\n");
}

export const costOf = u => ((u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0)) / 1e6 * PRICE.input + (u.output_tokens || 0) / 1e6 * PRICE.output;

// Ein Aufruf der Messages-API direkt aus dem Browser. -> { text, usage }
export async function ask(key, system, user, maxTokens = 2000, fetchFn = fetch) {
  const r = await fetchFn(API, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2026-10-21", "anthropic-dangerous-direct-browser-access": "true" },
    body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }], output_config: { effort: "low" } }),
  });
  let d = null;
  try { d = await r.json(); } catch { /* kein JSON */ }
  if (!r.ok) {
    const msg = d && d.error && d.error.message || `HTTP ${r.status}`;
    const e = new Error(r.status === 401 ? "Schlüssel ungültig" : r.status === 429 ? "Zu viele Anfragen oder kein Guthaben" : msg);
    e.status = r.status; throw e;
  }
  if (d.stop_reason === "refusal") throw new Error("Anfrage abgelehnt");
  const text = (d.content || []).filter(c => c.type === "text").map(c => c.text).join("").trim();
  return { text, usage: d.usage || {} };
}

// ---------- Prüfschritt ----------
const PIECE = { "König": KING, "Königs": KING, "Dame": QUEEN, "Turm": ROOK, "Turms": ROOK, "Läufer": BISHOP, "Läufers": BISHOP, "Springer": KNIGHT, "Springers": KNIGHT, "Bauer": PAWN, "Bauern": PAWN };
const FEN_P = { k: KING, q: QUEEN, r: ROOK, b: BISHOP, n: KNIGHT, p: PAWN };
function pieceOn(fen, sq) {
  let f = 0, r = 8;
  for (const c of fen) {
    if (c === "/") { r--; f = 0; continue; }
    if (+c) { f += +c; continue; }
    if ("abcdefgh"[f] + r === sq) return { type: FEN_P[c.toLowerCase()], white: c === c.toUpperCase() };
    f++;
  }
  return null;
}
// -> Liste der falschen Angaben (leer = Text besteht die Prüfung)
export function pruefe(text, check) {
  const bad = [];
  // 1. Figur auf/nach Feld: muss in einer der Stellungen (vorher, nachher, entlang der Varianten) dort stehen
  const re = /(?:(weiße|weißen|weißer|schwarze|schwarzen|schwarzer|deine|deinen|deiner|dein|gegnerische|gegnerischen|gegnerischer)\s+)?(König|Königs|Dame|Turm|Turms|Läufers?|Springers?|Bauern?)\s+(?:auf\s+|nach\s+|von\s+|in\s+|aus\s+)?([a-h][1-8])\b/g;
  for (const m of text.matchAll(re)) {
    const type = PIECE[m[2]], sq = m[3], adj = (m[1] || "").toLowerCase();
    const col = /^weiß/.test(adj) ? true : /^schwarz/.test(adj) ? false : /^dein/.test(adj) ? check.white : /^gegner/.test(adj) ? !check.white : null;
    const found = check.boards.some(fen => { const p = pieceOn(fen, sq); return p && p.type === type && (col === null || p.white === col); });
    if (!found) bad.push(`${m[0]} stimmt nicht`);
  }
  // 2. Züge mit Figurenbuchstaben oder Schlag (Txd2, Sf3, exd5, O-O): müssen in den Varianten vorkommen
  for (const m of text.matchAll(/(?<![A-Za-zÄÖÜäöüß])((?:[KDTLS][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8])(?:=[DTLS])?|O-O(?:-O)?|0-0(?:-0)?)[+#]?(?![A-Za-z0-9])/g)) {
    const san = m[1].replace(/0/g, "O");
    if (!check.sans.has(san)) bad.push(`Zug ${m[1]} steht nicht in den Varianten`);
  }
  // 3. Bewertungszahlen (+1,5 / −0,8) und "Matt in N" nur wie im Faktenblatt
  for (const m of text.matchAll(/[+−-]\d+,\d/g)) {
    const v = m[0].replace("-", "−");
    if (![...check.evals].some(e => e.startsWith(v))) bad.push(`Bewertung ${m[0]} steht nicht im Faktenblatt`);
  }
  for (const m of text.matchAll(/Matt in (\d+)/g)) if (![...check.evals].some(e => e.includes(`Matt in ${m[1]} `))) bad.push(`„Matt in ${m[1]}“ steht nicht im Faktenblatt`);
  return [...new Set(bad)];
}

// Ganzer Ablauf für einen Fehler. -> { t, ok, cost, tries, bad, model, v, ts }  (ok = false: Prüfung zweimal nicht bestanden)
export async function schreibe(key, moves, i, row, pos, fetchFn = fetch) {
  const { f, check } = fakten(moves, i, row, pos);
  let cost = 0, hint = "", last = null, bad = [];
  for (let n = 1; n <= 2; n++) {
    const r = await ask(key, SYSTEM, userText(f, hint), 2000, fetchFn);
    cost += costOf(r.usage);
    last = r.text;
    bad = r.text ? pruefe(r.text, check) : ["leerer Text"];
    if (!bad.length) return { t: r.text, ok: true, cost, tries: n, model: MODEL, v: KI_VERSION, ts: Date.now() };
    hint = bad.join("; ");
  }
  return { t: null, ok: false, cost, tries: 2, bad, verworfen: last, model: MODEL, v: KI_VERSION, ts: Date.now() };
}
export { userText as _userText };
