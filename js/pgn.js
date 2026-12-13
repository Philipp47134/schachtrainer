// PGN- und Lichess-Import, PGN-Export (Phase G3). Reine Funktionen ohne Speicher und Netz, damit sie in Node testbar sind.
// Importierte Partien bekommen source "pgn" oder "lichess" und dieselben Felder wie chess.com-Partien (backend.parseGame).
import { Board } from "./pc.js";

const RESULTS = new Set(["1-0", "0-1", "1/2-1/2", "*"]);

// Text mit einer oder mehreren Partien -> [{ tags, body }]. Eine neue Partie beginnt mit einem Tag nach dem Zugtext
// oder mit dem Zugtext nach einem Ergebnis.
export function splitPgn(text) {
  const out = [];
  let cur = null, inBody = false;
  for (const raw of String(text || "").replace(/^﻿/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line && !cur) continue;
    const tag = line.match(/^\[(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]$/);
    if (tag) {
      if (!cur || inBody) { cur = { tags: {}, body: "" }; out.push(cur); inBody = false; }
      cur.tags[tag[1]] = tag[2].replace(/\\(.)/g, "$1");
      continue;
    }
    if (!line || line.startsWith("%")) continue;
    if (!cur) { cur = { tags: {}, body: "" }; out.push(cur); }
    inBody = true;
    cur.body += "\n" + line;
    if (/(^|\s)(1-0|0-1|1\/2-1\/2|\*)\s*$/.test(line.replace(/\{[^}]*\}/g, ""))) { cur = null; inBody = false; }
  }
  return out.filter(g => g.body.trim() || Object.keys(g.tags).length);
}

// Zugtext -> SAN-Liste: Kommentare {..} und ;.., Varianten (..), NAGs $n, !/?, Zugnummern und Ergebnis entfernen
export function sanList(body) {
  let s = String(body).replace(/\{[^}]*\}/g, " ").replace(/;[^\n]*/g, " ");
  let depth = 0, flat = "";
  for (const ch of s) { if (ch === "(") depth++; else if (ch === ")") depth = Math.max(0, depth - 1); else if (!depth) flat += ch; }
  return flat.replace(/\$\d+/g, " ").replace(/\d+\.(\.\.)?/g, " ").split(/\s+/)
    .map(t => t.replace(/[!?]+$/, "").replace(/^0-0-0/, "O-O-O").replace(/^0-0/, "O-O").replace(/e\.p\.$/, ""))
    .filter(t => t && !RESULTS.has(t));
}

// Spielart aus "Sekunden+Inkrement" wie Lichess (geschätzte Dauer = Basis + 40 x Inkrement)
export function timeClassOf(tc) {
  const m = String(tc || "").match(/^(\d+)(?:\+(\d+))?$/);
  if (!m) return /^-$|^\d+\/\d+$/.test(String(tc || "").trim()) ? "daily" : "";
  const est = +m[1] + 40 * (+m[2] || 0);
  return est < 180 ? "bullet" : est < 480 ? "blitz" : est < 1500 ? "rapid" : "classical";
}
const SPEED = { ultraBullet: "bullet", bullet: "bullet", blitz: "blitz", rapid: "rapid", classical: "classical", correspondence: "daily" };

function endTimeOf(t) {
  const d = (t.UTCDate || t.Date || "").replace(/\./g, "-"), tm = t.UTCTime || t.EndTime || "00:00:00";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const ms = Date.parse(`${d}T${/^\d{1,2}:\d{2}:\d{2}$/.test(tm) ? tm.padStart(8, "0") : "00:00:00"}Z`);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}
const lichessId = t => ((t.Site || "").match(/lichess\.org\/([A-Za-z0-9]{8})/) || [])[1] || null;
const num = v => /^\d+$/.test(String(v || "")) ? +v : null;
// Schlüssel zum Erkennen doppelter Partien (auch eine eingefügte chess.com-Partie, die schon geladen ist)
export const gameKey = g => [String(g.white || "").toLowerCase(), String(g.black || "").toLowerCase(), g.moves.join(" ")].join("|");

// Eine Partie (aus splitPgn) -> Datensatz oder { error }.
// opts.names: eigene Namen (chess.com, Lichess), opts.side: "w"|"b" erzwingt die Farbe, opts.now: Ersatz für fehlendes Datum
export function gameFromPgn({ tags: t, body }, opts = {}) {
  const v = (t.Variant || "Standard").toLowerCase();
  if (!["standard", "chess"].includes(v)) return { error: "keine normale Schachpartie (" + (t.Variant || "") + ")" };
  if (t.SetUp === "1" || t.FEN) return { error: "beginnt nicht in der Grundstellung" };
  const b = new Board(), moves = [];
  for (const san of sanList(body)) {
    let r = null;
    try { r = b.c.move(san); } catch { r = null; }
    if (!r) return { error: `Zug ${Math.floor(moves.length / 2) + 1}${moves.length % 2 ? "…" : "."} ${san} ist nicht möglich` };
    moves.push(r.from + r.to + (r.promotion || ""));
  }
  if (moves.length < 2) return { error: "weniger als zwei Züge" };
  const white = t.White && t.White !== "?" ? t.White : "Weiß", black = t.Black && t.Black !== "?" ? t.Black : "Schwarz";
  const names = (opts.names || []).filter(Boolean).map(n => n.toLowerCase());
  let side = opts.side === "w" || opts.side === "b" ? opts.side : null;
  if (!side) side = names.includes(white.toLowerCase()) ? "w" : names.includes(black.toLowerCase()) ? "b" : null;
  if (!side) return { error: `dein Name kommt nicht vor (${white} – ${black}). Wähle oben „Ich hatte Weiß“ oder „Schwarz“.` };
  let result = RESULTS.has(t.Result) ? t.Result : "*";
  if (result === "*") { const o = b.c.isCheckmate() ? (b.c.turn() === "w" ? "0-1" : "1-0") : b.c.isDraw() ? "1/2-1/2" : "*"; result = o; }
  const lid = lichessId(t), src = opts.source || (lid ? "lichess" : "pgn");
  const tc = opts.timeClass || timeClassOf(t.TimeControl) || "";
  const row = {
    source: src, end_time: opts.endTime || endTimeOf(t) || opts.now || Math.floor(Date.now() / 1000),
    time_class: tc || "import", white, black, white_elo: num(t.WhiteElo), black_elo: num(t.BlackElo), result,
    me_white: side === "w" ? 1 : 0, opening: t.Opening || "", moves, pgn: "", url: /^https?:\/\//.test(t.Link || t.Site || "") ? (t.Link || t.Site) : "",
  };
  row.id = lid ? "lichess:" + lid : "pgn:" + hash(gameKey(row) + "|" + (t.Date || "") + "|" + (t.Round || ""));
  return { game: row };
}

// Ganzer Text -> { games, errors: [{ n, text }] }
export function importPgn(text, opts = {}) {
  const games = [], errors = [];
  splitPgn(text).forEach((p, i) => {
    let r;
    try { r = gameFromPgn(p, opts); } catch (e) { r = { error: e.message || String(e) }; }
    if (r.game) games.push(r.game); else errors.push({ n: i + 1, text: r.error });
  });
  return { games, errors };
}

// Lichess: eine Zeile aus /api/games/user/<name> (application/x-ndjson, pgnInJson=true)
export function gameFromLichess(o, user) {
  if (!o || !o.id) return { error: "leere Zeile" };
  if (o.variant && o.variant !== "standard") return { error: `${o.id}: Variante ${o.variant}` };
  if (["created", "started", "aborted", "noStart"].includes(o.status)) return { error: `${o.id}: nicht beendet (${o.status})` };
  const nameOf = p => p && p.user ? p.user.name : p && p.aiLevel ? `Lichess-KI Stufe ${p.aiLevel}` : "Anonym";
  const w = o.players && o.players.white, bl = o.players && o.players.black;
  const tags = {
    White: nameOf(w), Black: nameOf(bl), WhiteElo: w && w.rating, BlackElo: bl && bl.rating,
    Result: o.winner === "white" ? "1-0" : o.winner === "black" ? "0-1" : ["draw", "stalemate"].includes(o.status) ? "1/2-1/2" : "*",
    Site: "https://lichess.org/" + o.id, Opening: o.opening && o.opening.name || "",
  };
  const u = String(user || "").toLowerCase();
  const side = w && w.user && w.user.id === u ? "w" : bl && bl.user && bl.user.id === u ? "b" : null;
  const body = o.moves != null ? o.moves : (o.pgn || "").replace(/^\s*\[[^\]]*\]\s*$/gm, "");
  const r = gameFromPgn({ tags, body }, { side, source: "lichess", timeClass: SPEED[o.speed] || "",
    endTime: Math.floor((o.lastMoveAt || o.createdAt || Date.now()) / 1000) });
  if (r.game) r.game.url = "https://lichess.org/" + o.id;
  return r;
}
export function importLichess(ndjson, user) {
  const games = [], errors = [];
  for (const line of String(ndjson || "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    let o;
    try { o = JSON.parse(line); } catch { errors.push({ text: "Antwort von Lichess nicht lesbar" }); continue; }
    const r = gameFromLichess(o, user);
    if (r.game) games.push(r.game); else errors.push({ text: r.error });
  }
  return { games, errors };
}
export const lichessUrl = (user, max) =>
  `https://lichess.org/api/games/user/${encodeURIComponent(String(user).trim())}?max=${max}&moves=true&tags=false&clocks=false&evals=false&opening=true&finished=true`;

// ---------- Export ----------
const esc = s => String(s ?? "").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
// Datensatz -> PGN-Text (englische Kurznotation, damit jedes Programm sie lesen kann)
export function toPgn(g) {
  const d = new Date((g.end_time || 0) * 1000), p2 = n => String(n).padStart(2, "0");
  const date = `${d.getUTCFullYear()}.${p2(d.getUTCMonth() + 1)}.${p2(d.getUTCDate())}`;
  const site = g.url || (g.source === "bot" ? "Schachtrainer (Bot)" : g.source === "chess.com" ? "Chess.com" : "?");
  const tags = [["Event", g.source === "bot" ? "Partie gegen den Trainer-Bot" : g.source === "chess.com" ? "Chess.com " + (g.time_class || "") : "?"],
    ["Site", site], ["Date", date], ["White", g.white], ["Black", g.black], ["Result", g.result || "*"]];
  if (g.white_elo && g.source !== "bot") tags.push(["WhiteElo", g.white_elo]);
  if (g.black_elo && g.source !== "bot") tags.push(["BlackElo", g.black_elo]);
  if (g.opening) tags.push(["Opening", g.opening]);
  const b = new Board(), parts = [];
  g.moves.forEach((u, i) => { const r = b.c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); parts.push((i % 2 ? "" : (i / 2 + 1) + ". ") + r.san); });
  parts.push(g.result || "*");
  const lines = [];
  let cur = "";
  for (const t of parts) { if (cur && cur.length + t.length + 1 > 79) { lines.push(cur); cur = t; } else cur = cur ? cur + " " + t : t; }
  if (cur) lines.push(cur);
  return tags.map(([k, v]) => `[${k} "${esc(v)}"]`).join("\n") + "\n\n" + lines.join("\n") + "\n";
}

function hash(s) {   // FNV-1a, 2 x 32 Bit -> kurze, stabile Kennung
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193) >>> 0; b = Math.imul(b ^ c, 0x5bd1e995) >>> 0; }
  return a.toString(36) + b.toString(36);
}
