// Ersetzt den Python-Server: dieselben /api-Pfade, aber alles laeuft im Browser.
import { Board, Move } from "./pc.js";
import { Engine } from "./engine.js";
import * as analysis from "./analysis.js";
import { EXPLAIN_VERSION, motive } from "./explain.js";
import * as vor from "./vorrechnen.js";
import * as weakness from "./weakness.js";
import * as tactics from "./tactics.js";
import * as collapse from "./collapse.js";
import * as regeln from "./regeln.js";
import * as conv from "./conv.js";
import * as bots from "./bots.js";
import * as trainer from "./trainer.js";
import { Store } from "./store.js";
import { whyGame, REASONS, cleanDetail, detailName } from "./whylost.js";
import * as merksatz from "./merksatz.js";
import * as konto from "./konto.js";
import * as heute from "./heute.js";
import { LESSONS } from "./lessons.js";
import * as eroeffnung from "./eroeffnung.js";
import * as pgn from "./pgn.js";
import * as ki from "./ki.js";
const setGood = vor.setGood;

// Ansichten, die ueber alle Partien rechnen: vorher fehlende Auswertungen im Hintergrund nachholen (ready)
const NEEDS_BASE = new Set(["today", "profile", "konto", "rules", "collapse", "progress", "openings", "goal", "tactics"]);
const IDEA_PLIES = 4;
const FIND_THEMES = new Set(["free", "mymate", "myfork", "mypin", "recap"]);
const AUTO = 10, AUTO_NEW = 40, DAY = 86400, STEPS = [1, 3, 7, 16, 35, 90];
// Automatik (29.12., Philipps Wunsch): alle Partien nacheinander im Hintergrund auswerten, neueste zuerst.
// Bullet nie (zaehlt in keiner Statistik), nur wenn man so eine Partie oeffnet.
// Schalter: localStorage autoAna ("0" = angehalten), gilt nur fuer dieses Geraet.
export const SEC_GUESS = 90;   // Schaetzung je Partie, bis eine echte Messung da ist
export const LANES_MAX = 6;   // hoechste Zahl gleichzeitiger Rechner (Stockfish-Worker) in den Einstellungen
const AUTO_START_MS = 4000, AUTO_CLOUD_MS = 120000, AUTO_FLUSH_MS = 60000, AUTO_LOW = 0.3;
class Stopped extends Error {}
const CONV_POOL = 15, CONV_LINE_PLIES = 16;
const now = () => Math.floor(Date.now() / 1000);
// Kurz Luft fuer die Oberflaeche. Verdeckt ohne Timer: Chromium laesst Timer dort nur 1x pro Sekunde, nach 5 Minuten 1x pro
// Minute laufen; Nachrichten (MessageChannel, Worker) sind davon nicht betroffen.
const breathe = () => typeof document !== "undefined" && document.hidden && typeof MessageChannel !== "undefined"
  ? new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); })
  : new Promise(r => setTimeout(r, 15));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
export const userName = () => localStorage.getItem("chesscomUser") || "MrPi314159265358";
export const lichessName = () => localStorage.getItem("lichessUser") || "";
export const LICHESS_MAX = [10, 20, 50, 100];

function replay(ucis) {
  if (!Array.isArray(ucis) || ucis.length > 1000) throw new Error("moves");
  return Board.fromMoves(ucis);
}
function outcome(b) {
  if (b.is_checkmate()) return { result: b.turn ? "0-1" : "1-0", reason: "Schachmatt" };
  if (b.is_stalemate()) return { result: "1/2-1/2", reason: "Patt" };
  if (b.is_insufficient_material()) return { result: "1/2-1/2", reason: "Remis, zu wenig Material" };
  if (b.is_repetition()) return { result: "1/2-1/2", reason: "Remis durch Stellungswiederholung" };
  if (b.is_fifty_moves()) return { result: "1/2-1/2", reason: "Remis nach der 50-Züge-Regel" };
  return null;
}
function position(b) {
  const sans = [], t = new Board();
  for (const m of b.move_stack) { sans.push(analysis.san_de(t, m)); t.push(m); }
  return { fen: b.board_fen(), turn: b.turn ? "w" : "b", check: b.is_check(), legal: b.legal_moves().map(m => m.uci()),
    sans, over: outcome(b), moves: b.move_stack.map(m => m.uci()) };
}

function parseGame(g, user) {
  if (g.rules !== "chess" || !g.pgn) return null;
  if (/\[SetUp "1"\]/.test(g.pgn)) return null;
  const body = g.pgn.replace(/^\s*\[[^\]]*\]\s*$/gm, "").replace(/\{[^}]*\}/g, " ").replace(/\d+\.(\.\.)?/g, " ")
    .replace(/(1-0|0-1|1\/2-1\/2|\*)\s*$/, " ");
  const b = new Board(), moves = [];
  try {
    for (const san of body.split(/\s+/).filter(Boolean)) { const r = b.c.move(san); moves.push(r.from + r.to + (r.promotion || "")); }
  } catch { return null; }
  if (moves.length < 2) return null;
  const eco = (g.pgn.match(/\[ECOUrl "[^"]*\/openings\/([^"?]+)/) || [])[1];
  const opening = eco ? eco.split(/-\d+\./)[0].replace(/-/g, " ") : "";
  return { id: g.uuid, source: "chess.com", end_time: g.end_time, time_class: g.time_class,
    white: g.white.username, black: g.black.username, white_elo: g.white.rating, black_elo: g.black.rating,
    result: (g.pgn.match(/\[Result "([^"]*)"\]/) || [])[1] || "*",
    me_white: g.white.username.toLowerCase() === user.toLowerCase() ? 1 : 0,
    opening, moves, pgn: g.pgn, url: g.url };
}

export class Backend {
  async init(base = "") {
    this.store = await Store.open();
    this.engineUrl = base + "lib/stockfish-19-lite-single.js";
    this.engine = Engine.browser(this.engineUrl);   // Analyse, Aufgaben
    this.botEngine = Engine.browser(base + "lib/stockfish-19-lite-single.js"); // Spielen
    this.bot = new bots.Bot(this.botEngine);
    this.queue = []; this.current = null; this.progress = 0;
    this.sync_state = "idle"; this.sync_text = ""; this.conv_busy = false;
    this._cache = {}; this._per = new Map();
    this.autoInit();
    this.convSeed();
    this.work();
    this.prep = { done: 0, total: 0 };   // Fortschritt beim Vorbereiten (Startseite)
    setTimeout(() => this.warmUp(), 1500);
    this.loadOpenings(base);
    return this;
  }
  // ---------- Eroeffnungen (Phase I) ----------
  // Liste laden (lib/eroeffnungen.json, ~100 KB gezippt), danach im Hintergrund jede Partie erkennen.
  // Das Ergebnis liegt am Partie-Datensatz (g.eroe, nur lokal, wird nicht abgeglichen).
  async loadOpenings(base = "") {
    try {
      const r = await fetch(base + "lib/eroeffnungen.json");
      if (!r.ok) throw new Error("HTTP " + r.status);
      eroeffnung.setDaten(await r.json());
      if (!this.fillOpenings()) this.bump();   // sonst meldet sich fillOpenings am Ende selbst
    } catch (e) { console.error("Eröffnungsliste", e); }
  }
  openingOf(g) {
    if (!eroeffnung.bereit() || !g || !Array.isArray(g.moves)) return null;
    const e = g.eroe;
    if (e && e.v === eroeffnung.VERSION && e.dv === eroeffnung.datenVersion()) return e;
    try { g.eroe = eroeffnung.erkenne(g.moves); } catch (err) { console.error("Eröffnung", g.id, err); g.eroe = null; }
    this.saveSoon(g);   // speichern, sonst wird jede Partie bei jedem Start neu erkannt
    if (this._cache) delete this._cache.games;   // Partienliste zeigt den Eroeffnungsnamen
    return g.eroe;
  }
  // Partien, an denen nur Zwischenergebnisse (Eroeffnung) neu berechnet wurden, gesammelt lokal speichern
  saveSoon(g) {
    if (!g || !g.id || !this.store || this.store.get("games", g.id) !== g) return;   // nur echte Datensaetze, keine Kopien
    (this._dirtyGames ||= new Map()).set(g.id, g);
    if (this._dirtyTimer) return;
    this._dirtyTimer = setTimeout(() => {
      const rows = [...this._dirtyGames]; this._dirtyGames.clear(); this._dirtyTimer = null;
      if (rows.length) this.store.putMany("games", rows);
    }, 500);
  }
  fillOpenings() {
    const ok = g => g.eroe && g.eroe.v === eroeffnung.VERSION && g.eroe.dv === eroeffnung.datenVersion();
    const todo = this.gamesAll().filter(g => !ok(g)).sort((a, b) => b.end_time - a.end_time);
    if (!todo.length || this._openFill) return !!this._openFill;
    this._openFill = true;   // solange melden sich die Eröffnungs-Ansichten mit "loading", statt alles auf einmal zu rechnen
    let i = 0;
    const step = () => {
      const rows = [], t0 = Date.now();
      while (i < todo.length && Date.now() - t0 < 12) { const g = todo[i++]; this.openingOf(g); rows.push([g.id, g]); }
      if (rows.length) this.store.putMany("games", rows);
      if (i < todo.length) setTimeout(step, 15);
      else { this._openFill = false; if (!this.fillOpenings()) this.bump(); }   // evtl. kamen inzwischen Partien dazu
    };
    setTimeout(step, 50);
    return true;
  }
  // Halbzuege als Text mit Zugnummern (deutsche Figurenbuchstaben), z. B. "1. e4 c6 2. d4 d5"
  lineText(moves, n) {
    const b = new Board(), out = [];
    for (let i = 0; i < n && i < moves.length; i++) {
      const san = analysis.san_de(b, moves[i]);
      out.push(i % 2 === 0 ? `${i / 2 + 1}. ${san}` : i === 0 ? `1. … ${san}` : san);
      b.push_uci(moves[i]);
    }
    return out.join(" ");
  }
  sanAt(moves, ply, uci) { const b = Board.fromMoves(moves.slice(0, ply)); return analysis.san_de(b, uci); }
  openingBrief(g) {
    const e = this.openingOf(g);
    if (!e) return null;
    const out = { eco: e.eco, name: e.name, family: eroeffnung.familie(e.name), book: e.book, named: e.named, dev: null };
    if (e.dev) {
      const b = Board.fromMoves(g.moves.slice(0, e.dev.ply));
      out.dev = { ply: e.dev.ply + 1, mine: e.dev.white === !!g.me_white, san: analysis.san_de(b, e.dev.uci),
        book: e.dev.book.slice(0, 4).map(u => analysis.san_de(b, u)), more: Math.max(0, e.dev.book.length - 4) };
    }
    return out;
  }
  openings(tc = "") {
    const ck = "open:" + tc;
    if (this._cache[ck]) return this._cache[ck];
    if (!eroeffnung.bereit() || this._openFill) return { loading: true };
    const { gs, liste } = this.openingList(tc);
    const s = eroeffnung.statistik(liste);
    const byId = new Map(gs.map(g => [g.id, g]));
    const pz = (g, ply) => { const a = this.analysisOf(g.id), r = a && a.moves[ply - 1]; return r && (r.best || (a.pos[ply - 1] && a.pos[ply - 1].pv[0])) ? g.id + ":" + ply : null; };
    const decorate = x => {
      const g = byId.get(x.ref.id), a = this.analysisOf(g.id), p = a && a.pos[x.ref.ply - 1];
      const best = x.kind === "repeat" && p && p.pv[0] && p.pv[0] !== x.uci ? this.sanAt(g.moves, x.ref.ply - 1, p.pv[0]) : null;
      return { ...x, line: this.lineText(g.moves, x.ref.ply - 1), san: this.sanAt(g.moves, x.ref.ply - 1, x.uci), best, game: g.id, ply: x.ref.ply,
        moveNo: Math.floor((x.ref.ply - 1) / 2) + 1, puzzle: x.kind === "repeat" ? pz(g, x.ref.ply) : x.ref.err ? pz(g, x.ref.err) : null };
    };
    s.tips = s.tips.map(t => {
      if (t.ref) return decorate(t);
      if (t.kind === "first") return { ...t, line: t.key.split(" ").length === 1 ? this.lineText([t.key], 1) : this.lineText(t.key.split(" "), 2) };
      return t;
    });
    s.typical = s.typical.slice(0, 12).map(e => decorate({ ...e, kind: "repeat", ref: e.refs[0] }));
    for (const c of ["w", "b"]) s.first[c] = s.first[c].map(x => ({ ...x, line: this.lineText(x.key.split(" "), x.key.split(" ").length) }));
    s.families.forEach(f => { f.themes = f.themes.map(t => ({ ...t, name: (weakness.THEMES[t.id] || [t.id])[0] })); });
    s.answers = s.answers.length;
    s.tc = tc; s.games = liste.length; s.analysed = liste.filter(x => x.a).length;
    s.pending = gs.length - liste.length;
    return (this._cache[ck] = s);
  }

  openingList(tc = "", themes = true) {
    const tcs = tc ? [tc] : ["rapid", "blitz", "daily"];
    const gs = this.gamesAll().filter(g => g.source === "chess.com" && tcs.includes(g.time_class));
    const liste = gs.map(g => {
      const a = this.analysisOf(g.id);
      return { id: g.id, me_white: g.me_white, result: g.result, moves: g.moves, end_time: g.end_time, info: this.openingOf(g), a, themes: a && themes ? this.themesOf(g) : null };
    }).filter(x => x.info);
    return { gs, liste };
  }
  // Lektion zu einer eigenen Eroeffnung (I6/I8): Plan aus deinen Partien (eroeffnung.lektionPlan), jede Stellung mit
  // Stockfish geprueft (MultiPV wie bei den Aufgaben, Buchzuege ausserhalb der Linien per searchmoves).
  // Richtig = Buchzug hoechstens BOOK_LIMIT hinter dem besten Zug; gleich gute Nicht-Buchzuege zaehlen auch.
  // Ergebnis lokal zwischengespeichert (meta "olesson|..."), neu nur wenn sich der Plan aendert.
  async openingLesson(color, family) {
    if (!eroeffnung.bereit()) return { loading: true };
    const plan = eroeffnung.lektionPlan(this.openingList("", false).liste, color === "b" ? "b" : "w", family);
    if (!plan || !plan.steps.length) return { none: true };
    const mk = "olesson|" + plan.color + "|" + family;
    const sig = JSON.stringify(["mit Zugfolge", eroeffnung.VERSION, eroeffnung.datenVersion(), eroeffnung.BOOK_LIMIT, plan.n, plan.steps.map(s => [s.moves.join(" "), s.played, s.n])]);
    const old = this.store.meta(mk);
    if (old && old.sig === sig) return old.lesson;
    const steps = [];
    for (const s of plan.steps) { const st = await this.openingStep(s); if (st) steps.push(st); }
    if (!steps.length) return { none: true };
    const col = plan.color === "w" ? "Weiß" : "Schwarz", nl = plan.steps.filter(s => s.kind === "line").length;
    const lesson = { id: "my|" + plan.color + "|" + family, my: true, color: plan.color, family, cat: "open", weak: ["opening"], practice: "opening",
      title: `Deine Eröffnung: ${family} (${col})`,
      text: `${plan.n} Partien mit ${col}, ${Math.round(plan.score * 100)} % der Punkte. ` +
        (nl ? `Zuerst spielst du deine häufigste Linie aus deinen Partien nach (${nl} ${nl === 1 ? "Zug" : "Züge"}). ` : "") +
        (steps.length > nl ? "Dann kommen Stellungen, in denen du das Buch verlassen oder einen Fehler gemacht hast. " : "") +
        `Buchzüge stammen aus der Lichess-Eröffnungsliste und sind mit Stockfish geprüft: Richtig ist ein Buchzug, der höchstens ${Math.round(eroeffnung.BOOK_LIMIT * 100)} % Gewinnchance hinter dem besten Zug liegt.`,
      steps };
    await this.store.setMeta(mk, { sig, lesson, ts: now() });
    return lesson;
  }
  // Eine Stellung pruefen: Buchzuege + dein Zug + Stockfishs beste Zuege (MultiPV), Verlust je Zug in Gewinnchance
  async openingStep(s) {
    const b = Board.fromMoves(s.moves);
    if (b.is_game_over()) return null;
    const book = eroeffnung.buchZuege(b), name = new Map(book.map(x => [x.uci, x.name]));
    const lines = await analysis.searchLines(this.engine, b, analysis.NODES, regeln.PUZZLE_MULTIPV);
    const top = lines[0];
    if (!top) return null;
    const drop = new Map(lines.map(l => [l.pv[0], Math.max(0, analysis.win(top.score) - analysis.win(l.score))]));
    for (const u of [...book.map(x => x.uci), s.played]) {
      if (drop.has(u)) continue;
      const l = (await analysis.searchLines(this.engine, b, analysis.NODES, 1, [u]))[0];
      drop.set(u, l ? Math.max(0, analysis.win(top.score) - analysis.win(l.score)) : 1);
    }
    const lim = eroeffnung.BOOK_LIMIT, san = u => analysis.san_de(b, u), pct = x => Math.max(1, Math.round(x * 100));
    const good = u => drop.get(u) <= lim;
    let ok = book.map(x => x.uci).filter(good).sort((x, y) => drop.get(x) - drop.get(y));
    const noBook = !ok.length;
    if (noBook) ok = [top.pv[0]];
    const also = {}, bad = {};
    for (const l of lines) { const u = l.pv[0]; if (!ok.includes(u) && good(u)) also[u] = "Laut Stockfish auch gut, steht aber nicht in der Eröffnungsliste."; }
    for (const x of book) if (!ok.includes(x.uci) && !good(x.uci)) bad[x.uci] = `Steht in der Eröffnungsliste, kostet hier laut Stockfish aber ${pct(drop.get(x.uci))} % Gewinnchance.`;
    const p = s.played, ps = san(p), times = s.n === 1 ? "1-mal" : `${s.n}-mal`;
    if (!ok.includes(p)) {
      if (good(p)) also[p] = `Das spielst du hier (${times}). Laut Stockfish in Ordnung, steht aber nicht in der Eröffnungsliste.`;
      else bad[p] = `Das ist dein Partiezug (${times}). Laut Stockfish kostet er ${pct(drop.get(p))} % Gewinnchance.`;
    }
    const moveNo = Math.floor(s.moves.length / 2) + 1;
    const ask = s.kind === "line" ? `Zug ${moveNo} deiner Hauptlinie (${s.n} Partien). Spiel einen Buchzug.`
      : s.kind === "dev" ? `Hier hast du ${times} ${ps} gespielt und damit das Buch verlassen. Finde einen Buchzug.`
      : `Hier hast du ${times} ${ps} gespielt, ein Fehler (im Schnitt ${pct(s.loss)} % Gewinnchance). Finde einen besseren Zug.`;
    const nm = name.get(ok[0]);
    const hint = (nm ? `Gesucht ist zum Beispiel der Zug zur Linie „${nm}“. ` : "") + `Ein passender Zug beginnt auf ${ok[0].slice(0, 2)}.`;
    const goodTxt = noBook ? `Richtig. Kein Buchzug hält hier laut Stockfish, am besten ist ${san(ok[0])}.`
      : s.kind === "line" ? (ok.includes(p) ? `Richtig, ein Buchzug, den Stockfish bestätigt. In deinen Partien folgt hier meist ${ps}.` : `Richtig, ein Buchzug, den Stockfish bestätigt. Du spielst hier meist ${ps}.`)
      : "Richtig, ein Buchzug, den Stockfish bestätigt.";
    return { fen: b.fen(), moves: s.moves, kind: s.kind, ask, ok, also, bad, hint, good: goodTxt, book: book.length, checked: [...drop].map(([u, d]) => ({ uci: u, drop: Math.round(d * 1000) / 1000 })) };
  }

  bump() { this._cache = {}; this.rev = (this.rev || 0) + 1; this.kick(); }

  // ---------- Partien ----------
  gamesAll() { return this.store.all("games"); }
  analysisOf(id) { return this.store.get("analysis", id) || null; }
  async start_sync() {
    if (this.sync_state === "running") return;
    this.sync_state = "running"; this.sync_text = "Suche neue Partien ...";
    this.sync().catch(async e => {
      console.error(e);
      // "Failed to fetch" sagt im Browser nichts ueber den Grund. Darum nachpruefen, wo es haengt (ccWhy).
      let why = e.message;
      if (e instanceof TypeError) { this.sync_text = "chess.com nicht erreichbar, prüfe den Grund ..."; why = await this.ccWhy(); }
      this.sync_state = "error";
      this.sync_text = e instanceof TypeError ? `chess.com nicht erreichbar: ${why}. Neue Partien kommen trotzdem über den Abgleich, sobald ein anderes Gerät sie geladen hat`
        : `Fehler beim Laden: ${e.message}`;
    });
  }
  // Grund fuer "Failed to fetch" bei chess.com herausfinden:
  // - kein Netz
  // - api.chess.com antwortet, aber ohne CORS-Freigabe -> chess.com sperrt (403 "zu viele Abrufe" / 429), wird beim no-cors-Abruf sichtbar
  // - api.chess.com gar nicht erreichbar, www.chess.com schon -> etwas im Browser/Netz blockiert gezielt die API (Werbe-/Tracking-Blocker)
  // - beides nicht erreichbar -> Firewall, Jugendschutz-Filter oder Netzproblem
  async ccWhy() {
    if (!navigator.onLine) return "keine Internetverbindung";
    const reach = async url => { try { await fetch(url, { mode: "no-cors", cache: "no-store" }); return true; } catch { return false; } };
    const user = userName().toLowerCase();
    if (await reach(`https://api.chess.com/pub/player/${encodeURIComponent(user)}/games/archives?t=${Date.now()}`))
      return "chess.com sperrt diesen Browser gerade (zu viele Abrufe, meist nach ein paar Stunden vorbei)";
    if (await reach("https://www.chess.com/favicon.ico?t=" + Date.now()))
      return "die Seite chess.com geht, nur die Schnittstelle api.chess.com wird blockiert, meist von einer Browser-Erweiterung (Werbe- oder Tracking-Blocker). Für diese Seite ausschalten";
    return "chess.com ist von diesem Gerät aus gar nicht erreichbar (Firewall, Netzwerk-Filter oder Browser-Erweiterung)";
  }
  // chess.com-Abruf mit Wiederholung: Netzfehler einmal nach 3 s, 429/5xx bis zu zweimal mit Pause
  async ccDirect(url) {
    for (let i = 0; ; i++) {
      try {
        const r = await fetch(url);
        if ((r.status === 429 || r.status >= 500) && i < 2) { await sleep(2000 * (i + 1)); continue; }
        return r;
      } catch (e) { if (i >= 1) throw e; await sleep(3000); }
    }
  }
  // Umweg ueber Supabase (Edge Function "chesscom"): holt dieselben oeffentlichen Daten vom Server aus. Nur angemeldet.
  // null = Umweg nicht moeglich (nicht angemeldet, kein Netz)
  async ccProxy(path) {
    const S = typeof window !== "undefined" && window.SYNC;
    if (!S || !S.session()) return null;
    try {
      const c = S.config(), s = await S.token();
      return await fetch(`${c.url}/functions/v1/chesscom?path=${encodeURIComponent(path)}`, { headers: { apikey: c.key, Authorization: `Bearer ${s.access}` } });
    } catch (e) { console.error("chess.com-Umweg", e); return null; }
  }
  // chess.com abrufen: direkt; sperrt chess.com diesen Browser (Failed to fetch, 403, 429), ueber den Umweg.
  // Hat der Umweg geklappt, 6 Stunden lang gleich den Umweg nehmen: der Browser fragt chess.com dann gar nicht,
  // die Sperre kann auslaufen statt durch neue Versuche verlaengert zu werden.
  async ccFetch(url) {
    const path = new URL(url).pathname, LS = localStorage, KEY = "ccProxyUntil";
    const useful = r => r && r.ok;   // 404 vom Umweg kann auch "Funktion fehlt" heissen -> nicht verwenden
    if (+(LS.getItem(KEY) || 0) > Date.now()) {
      const p = await this.ccProxy(path);
      if (useful(p)) { this.ccVia = true; return p; }
      LS.removeItem(KEY);
    }
    let r = null, err = null;
    try { r = await this.ccDirect(url); } catch (e) { err = e; }
    if (r && r.status !== 403 && r.status !== 429) return r;
    const p = await this.ccProxy(path);
    if (useful(p)) { LS.setItem(KEY, Date.now() + 6 * 3600 * 1000); this.ccVia = true; return p; }
    if (r) return r;
    throw err;
  }
  async sync() {
    const user = userName();
    this.ccVia = false;
    const mine = this.gamesAll().filter(g => g.source === "chess.com");
    const last = mine.reduce((a, g) => Math.max(a, g.end_time), 0);
    const since = last ? new Date(last * 1000).toISOString().slice(0, 7).replace("-", "/") : "";
    const r = await this.ccFetch(`https://api.chess.com/pub/player/${user.toLowerCase()}/games/archives`);
    if (r.status === 404) throw new Error(`chess.com kennt den Namen „${user}“ nicht`);
    if (!r.ok) throw new Error("chess.com antwortet mit Fehler " + r.status);
    const archives = (await r.json()).archives || [];
    // Fertig geladene Monate merken (je Benutzername). Ein Monat, der nicht geladen werden konnte, wird beim naechsten
    // Abruf wiederholt; frueher blieb er fuer immer eine Luecke, weil nur ab dem Monat der neuesten Partie gesucht wurde.
    const doneKey = "ccMonths|" + user.toLowerCase();
    let done = this.store.meta(doneKey);
    if (!Array.isArray(done)) done = archives.map(u => u.slice(-7)).filter(m => since && m < since);   // bisheriges Verhalten
    done = new Set(done);
    let n = 0, failed = 0;
    const newest = archives.length ? archives[archives.length - 1].slice(-7) : "";
    let fetched = 0;
    for (const url of archives) {
      const month = url.slice(-7);
      if (done.has(month)) continue;
      if (fetched || failed) await sleep(400);   // chess.com bittet um wenige Abrufe hintereinander
      let list;
      try { const a = await this.ccFetch(url); if (!a.ok) { failed++; continue; } list = (await a.json()).games || []; }
      catch (e) { console.error(url, e); failed++; continue; }
      const rows = [];
      for (const g of list) {
        if (!g.uuid || this.store.has("games", g.uuid)) continue;
        let row = null;
        try { row = parseGame(g, user); } catch (e) { console.error("Partie", g.url, e); }
        if (row) rows.push([row.id, row]);
      }
      if (rows.length) {
        await this.store.putMany("games", rows); n += rows.length; this.bump();
        await this.store.queue(rows.map(([id]) => "ccgames|" + id));   // auch in Supabase sichern, andere Geraete holen sie dort
      }
      if (month !== newest) { done.add(month); await this.store.setMeta(doneKey, [...done]); }
      fetched++;
      this.sync_text = `${n} neue Partien geladen ...`;
    }
    const count = Math.min(Math.max(AUTO, last ? n : 0), AUTO_NEW);
    // Bullet wird nirgends ausgewertet (Profil, Taktik, Fortschritt filtern es heraus) -> nicht automatisch analysieren
    // Laeuft die Automatik, holt sie sich die Partien selbst (autoNext); sonst wie frueher nur die neuesten
    if (!this.autoOn()) this.gamesAll().filter(g => g.source === "chess.com" && g.time_class !== "bullet").sort((a, b) => b.end_time - a.end_time).slice(0, count)
      .forEach(g => { if (!this.analysisOf(g.id)) this.enqueue(g.id); });
    this.sync_text = (n === 1 ? "1 neue Partie" : n ? `${n} neue Partien` : "Alles aktuell") + (this.ccVia ? " (über Supabase, chess.com sperrt diesen Browser gerade)" : "")
      + (failed ? ` · ${failed} ${failed === 1 ? "Monat" : "Monate"} von chess.com nicht geladen, neuer Versuch beim nächsten Abruf` : "");
    this.sync_state = "done";
    await this.store.setMeta("lastSync", now());
  }

  // ---------- Import (Phase G3): PGN-Text oder Lichess, nur auf Klick ----------
  // Neue Partien werden wie Bot-Partien abgeglichen (Art "botgames"); doppelte (gleiche Spieler + Zuege) werden uebersprungen.
  async addImported(rows) {
    const seen = new Set(this.gamesAll().map(pgn.gameKey)), fresh = [];
    let dup = 0;
    for (const g of rows) {
      const k = pgn.gameKey(g);
      if (this.store.has("games", g.id) || seen.has(k)) { dup++; continue; }
      seen.add(k); fresh.push(g);
    }
    for (const g of fresh) await this.store.put("games", g.id, g, { sync: "botgames" });
    if (fresh.length) this.bump();
    return { added: fresh.length, dup, ids: fresh.map(g => g.id) };
  }
  async import_pgn(text, side) {
    if (String(text || "").length > 5e6) throw new Error("Text zu lang (höchstens 5 MB)");
    const r = pgn.importPgn(text, { names: [userName(), lichessName()], side });
    const a = await this.addImported(r.games);
    return { ...a, found: r.games.length + r.errors.length, errors: r.errors.slice(0, 20), more_errors: Math.max(0, r.errors.length - 20) };
  }
  async import_lichess(user, max) {
    user = String(user || "").trim();
    if (!/^[A-Za-z0-9_-]{2,30}$/.test(user)) throw new Error("Ungültiger Lichess-Name");
    max = LICHESS_MAX.includes(+max) ? +max : 20;
    let r;
    try { r = await fetch(pgn.lichessUrl(user, max), { headers: { Accept: "application/x-ndjson" } }); }
    catch (e) { throw new Error(`Lichess nicht erreichbar (${e.message}). Du kannst die Partien auf lichess.org als PGN herunterladen und hier einfügen.`); }
    if (r.status === 404) throw new Error(`Lichess kennt den Namen „${user}“ nicht`);
    if (r.status === 429) throw new Error("Lichess bremst gerade (zu viele Anfragen). Versuch es in einer Minute noch einmal.");
    if (!r.ok) throw new Error("Lichess antwortet mit Fehler " + r.status);
    localStorage.setItem("lichessUser", user);
    const p = pgn.importLichess(await r.text(), user);
    const a = await this.addImported(p.games);
    return { ...a, found: p.games.length + p.errors.length, errors: p.errors.slice(0, 20), more_errors: Math.max(0, p.errors.length - 20) };
  }
  export_pgn(ids) {
    const want = ids && ids.length ? new Set(ids) : null;
    const gs = this.gamesAll().filter(g => !want || want.has(g.id)).sort((a, b) => a.end_time - b.end_time);
    return { n: gs.length, text: gs.map(g => { try { return pgn.toPgn(g); } catch (e) { console.error("PGN", g.id, e); return ""; } }).filter(Boolean).join("\n") };
  }

  // ---------- Analyse-Warteschlange ----------
  // Rechner für die Partieanalyse: eigene Stockfish-Worker, die sich eine Partie teilen. Anzahl: Einstellung „Rechner
  // gleichzeitig“ (localStorage anaLanes 1..LANES_MAX, je Gerät), sonst Empfehlung = Kerne − 1, höchstens 4.
  // Ab 2 bleibt this.engine für Aufgaben frei; bei 1 rechnet this.engine selbst (spart Speicher).
  // Die Knoten je Stellung sind immer gleich, nur die Verteilung ändert sich. Worker enden nach 60 s ohne Analyse.
  lanesInfo() {
    const hc = (typeof navigator !== "undefined" && navigator.hardwareConcurrency) || 1, best = Math.max(1, Math.min(4, hc - 1));
    const want = Math.max(0, Math.min(LANES_MAX, Math.round(+localStorage.getItem("anaLanes")) || 0));
    return { want, best, n: want || best, cores: hc, max: LANES_MAX };
  }
  lanesSet(n) {
    n = Math.max(0, Math.min(LANES_MAX, Math.round(+n) || 0));
    if (n) localStorage.setItem("anaLanes", n); else localStorage.removeItem("anaLanes");
    if (this.auto) this.auto.stop = true;   // laufende automatische Partie neu beginnen, damit es sofort gilt
  }
  lanes() { const h = this.helpers(); return h.length ? h : [this.engine]; }
  helpers() {
    const want = this.lanesInfo().n, n = want > 1 ? want : 0;
    clearTimeout(this._helpersOff);
    this._helpers = this._helpers || [];
    while (this._helpers.length < n) this._helpers.push(Engine.browser(this.engineUrl));
    while (this._helpers.length > n) this._helpers.pop().quit();
    return this._helpers;
  }
  helpersIdle() {
    clearTimeout(this._helpersOff);
    if (this._helpers && this._helpers.length) this._helpersOff = setTimeout(() => { for (const e of this._helpers.splice(0)) e.quit(); }, 60000);
  }
  enqueue(gid, first = false) {
    if (gid === this.current) { this.auto = null; return; }   // laeuft gerade automatisch: ab jetzt wie angefordert behandeln
    const i = this.queue.indexOf(gid);
    if (i >= 0) { if (!first) return; this.queue.splice(i, 1); }
    first ? this.queue.unshift(gid) : this.queue.push(gid);
    if (this.auto) this.auto.stop = true;   // Angefordertes geht vor; die automatische Partie kommt spaeter wieder dran
    this.kick();
  }
  kick() { if (this._wake) this._wake(); }
  async work() {
    for (;;) {
      const next = this.queue.length ? null : this.autoNext();
      if (!this.queue.length && !next) {
        this.autoFlush(true); this.helpersIdle();
        await new Promise(r => { this._wake = r; }); this._wake = null;
        continue;
      }
      const run = next ? { stop: false } : null;
      this.auto = run; this.current = next ? next.id : this.queue.shift(); this.progress = 0;
      try {
        if (this.current.startsWith("deep:")) await this.deepGame(this.current.slice(5));
        else if (this.current.startsWith("zusatz:")) await this.zusatzGame(this.current.slice(7));
        else {
          const g = this.store.get("games", this.current);
          if (g && !this.analysisOf(g.id)) {
            // Nachanalyse nur fuer die eigenen Fehler/Patzer (bei fremden Partien ohne Spieler: beide Seiten)
            const side = g.me_white === undefined || g.me_white === null ? null : !!g.me_white;
            const t0 = Date.now();
            const lanes = this.lanes();
            const res = await analysis.analyze(lanes[0], g.moves, f => { if (run && run.stop) throw new Stopped(); this.progress = f; }, analysis.NODES, side, lanes.slice(1));
            const quiet = this.auto === run && !!run;   // geoeffnet, waehrend sie lief -> sofort anzeigen
            if (!this.analysisOf(g.id)) await this.store.put("analysis", g.id, res, { quiet });   // evtl. kam sie inzwischen vom anderen Geraet
            await this.store.setMeta("anaSec", [...(this.store.meta("anaSec") || []), Math.round((Date.now() - t0) / 1000)].slice(-10));
            if (quiet) await this.autoDone(g); else this.bump();
          }
        }
      } catch (e) {
        if (!(e instanceof Stopped)) {
          console.error("Analyse-Fehler", this.current, e);
          if (run) this._autoBad.add(this.current);   // nicht endlos dieselbe Partie versuchen (bis zum naechsten Start)
        }
      }
      this.current = null; this.auto = null;
    }
  }

  // ---------- Automatik: alle Partien ----------
  autoInit() {
    this.auto = null; this._autoBad = new Set(); this._t0 = this._shown = Date.now(); this._flushed = 0; this._dirty = false;
    this.battery = null;   // { level, charging }, nur wo der Browser es verraet (Chrome, Android)
    const kick = () => this.kick();
    // _shown: das Handy friert verdeckte Apps ein; danach bekommt der Abgleich wieder die volle Wartezeit
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => { this._shown = Date.now(); kick(); });
    if (typeof addEventListener !== "undefined") addEventListener("syncchange", kick);
    setTimeout(kick, AUTO_START_MS + 50); setTimeout(kick, AUTO_CLOUD_MS + 50);
    if (typeof navigator !== "undefined" && navigator.getBattery) navigator.getBattery().then(b => {
      const upd = () => { this.battery = { level: b.level, charging: b.charging }; this.kick(); };
      upd(); b.addEventListener("levelchange", upd); b.addEventListener("chargingchange", upd);
    }).catch(() => {});
  }
  autoOn() { return localStorage.getItem("autoAna") !== "0"; }
  // Auch bei minimiertem Fenster / verdecktem Tab rechnen (localStorage autoBg "1"/"0", je Geraet). Standard: am PC an, am
  // Handy aus (dort haelt das System verdeckte Apps ohnehin an).
  autoBg() {
    const v = localStorage.getItem("autoBg");
    if (v !== null) return v === "1";
    return !(typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches);
  }
  autoBgSet(on) { localStorage.setItem("autoBg", on ? "1" : "0"); this.kick(); }
  autoSet(on) {
    localStorage.setItem("autoAna", on ? "1" : "0");
    if (!on && this.auto) this.auto.stop = true;
    this.kick();
  }
  autoPool() { return this.gamesAll().filter(g => g.time_class !== "bullet" && Array.isArray(g.moves)); }   // ohne Bullet
  // off | hidden | battery | wait (Start, erster Abgleich) | run
  autoState() {
    if (!this.autoOn()) return "off";
    if (typeof document !== "undefined" && document.hidden && !this.autoBg()) return "hidden";
    if (this.battery && !this.battery.charging && this.battery.level < AUTO_LOW) return "battery";
    if (Date.now() - this._t0 < AUTO_START_MS || this.autoLoading()) return "wait";
    return "run";
  }
  // Erst den Abgleich abwarten: was ein anderes Geraet schon ausgewertet hat, nicht noch einmal rechnen. Ein grosser Abruf
  // darf beliebig lange dauern, solange er vorankommt; erst nach 2 Minuten Stillstand wird selbst gerechnet.
  autoLoading() {
    const S = typeof window !== "undefined" && window.SYNC;
    return !!S && S.loading() && Date.now() - Math.max(S.beat, this._shown) < AUTO_CLOUD_MS;
  }
  autoNext() {
    if (this.autoState() !== "run") {
      if (this.autoLoading()) { clearTimeout(this._again); this._again = setTimeout(() => this.kick(), 30000); }   // Stillstand bemerken
      return null;
    }
    let best = null;
    for (const g of this.autoPool()) if (!this.analysisOf(g.id) && !this._autoBad.has(g.id) && (!best || g.end_time > best.end_time)) best = g;
    return best;
  }
  // Nach einer automatischen Partie: Auswertungen vorrechnen (mit Pausen), Anzeige und Abgleich nur gesammelt (autoFlush),
  // sonst wuerde sich die offene Seite stundenlang alle paar Sekunden neu aufbauen
  async autoDone(g) {
    this._dirty = true;
    this.themesOf(g); await breathe();
    this.perGame(g, "tac"); await breathe();
    this.perGame(g, "col"); await breathe();
    this.autoFlush();
  }
  autoFlush(force = false) {
    if (!this._dirty || (!force && Date.now() - this._flushed < AUTO_FLUSH_MS)) return;
    this._dirty = false; this._flushed = Date.now();
    this.bump(); this.store.notify();
  }
  autoStatus() {
    const pool = this.autoPool(), done = pool.reduce((n, g) => n + (this.analysisOf(g.id) ? 1 : 0), 0);
    const bad = pool.reduce((n, g) => n + (this._autoBad.has(g.id) && !this.analysisOf(g.id) ? 1 : 0), 0);
    return { total: pool.length, done, bad, state: this.autoState(), loading: this.autoLoading(), bg: this.autoBg(), battery: this.battery ? Math.round(this.battery.level * 100) : null,
      now: this.auto ? Math.round(100 * this.progress) : null };   // Fortschritt der Partie, die gerade automatisch laeuft
  }

  // Nachanalyse fuer eine schon analysierte Partie nachholen (aeltere Analysen ohne row.deep), nur eigene relevante Fehler
  async deepGame(gid) {
    const g = this.store.get("games", gid), a = this.analysisOf(gid);
    if (!g || !a || !a.pos || !a.moves || a.dv === analysis.DEEP_VERSION) return;
    const b = new Board(), rows = [];
    g.moves.forEach((u, i) => {
      const r = a.moves[i];
      if (r && analysis.isRelevant(r) && (i % 2 === 0) === !!g.me_white && a.pos[i] && (!r.deep || r.deep.v !== analysis.DEEP_VERSION)) rows.push([i, b.copy(false), u]);
      b.push_uci(u);
    });
    let done = 0;
    await analysis.parallel(this.lanes(), rows, async (e, [i, bb, u]) => {
      try { a.moves[i].deep = await analysis.deepen(e, bb, Move.from_uci(u), a.pos[i]); } catch (err) { console.error("Nachanalyse", gid, i, err); }
      this.progress = ++done / rows.length;
    });
    a.dv = analysis.DEEP_VERSION; a.xv = null; this._per.delete(gid);
    await this.store.put("analysis", gid, a);
    this.deepDone = gid; this.deepRev = (this.deepRev || 0) + 1; this._cache = {};
    this.bump();
    if (a.zv !== analysis.ZUSATZ_VERSION) this.enqueue("zusatz:" + gid, true);
  }
  // Phase J: Zusatzsuche fuer schon analysierte Partien nachholen. Nur eigene Fehler, die nach der Nachanalyse unerklaert
  // bleiben (Stellungs- oder Rueckfalltext), bekommen sie (analysis.zusatzRow); die anderen werden nur markiert (deep.zv).
  async zusatzGame(gid) {
    const g = this.store.get("games", gid), a = this.analysisOf(gid);
    if (!g || !a || !a.pos || !a.moves || a.dv !== analysis.DEEP_VERSION || a.zv === analysis.ZUSATZ_VERSION) return;
    const b = new Board(), rows = [];
    g.moves.forEach((u, i) => {
      const r = a.moves[i];
      if (r && r.deep && analysis.isRelevant(r) && (i % 2 === 0) === !!g.me_white && a.pos[i] && a.pos[i + 1] && r.deep.zv !== analysis.ZUSATZ_VERSION) rows.push([i, b.copy(false), u]);
      b.push_uci(u);
    });
    let done = 0;
    await analysis.parallel(this.lanes(), rows, async (e, [i, bb, u]) => {
      const r = a.moves[i];
      try { const z = await analysis.zusatzRow(e, bb, Move.from_uci(u), a.pos[i], a.pos[i + 1], r.cls, r.deep); if (z) r.deep.z = z; r.deep.zv = analysis.ZUSATZ_VERSION; } catch (err) { console.error("Zusatzsuche", gid, i, err); }
      this.progress = ++done / rows.length;
    });
    a.zv = analysis.ZUSATZ_VERSION; a.xv = null; this._per.delete(gid);
    await this.store.put("analysis", gid, a);
    this.deepDone = gid; this.deepRev = (this.deepRev || 0) + 1; this._cache = {};
    this.bump();
  }
  // Erklaerungen alter Analysen mit der aktuellen Regel-Version neu berechnen (nur im Speicher, kein Abgleich)
  fresh(g, a) {
    const key = `${EXPLAIN_VERSION}:${g.me_white ? 1 : 0}`;
    if (!a || a.xv === key || !a.pos || !a.moves) return a;
    a.xv = key;
    try {
      const b = new Board(), mem = new Map();   // Textgedaechtnis je Partie (Phase B8)
      g.moves.forEach((u, i) => {
        const r = a.moves[i], m = Move.from_uci(u);
        if (r && r.best && r.loss >= analysis.INACCURACY && a.pos[i] && a.pos[i + 1])
          [r.tag, r.text, r.tip] = analysis.explain(b, m, a.pos[i], a.pos[i + 1], r.cls, (i % 2 === 0) === !!g.me_white, r.deep || null, mem);
        if (r && a.pos[i] && a.pos[i + 1]) setGood(r, b, u, a.pos[i], a.pos[i + 1], (i % 2 === 0) === !!g.me_white);
        b.push(m);
      });
    } catch (e) { console.error("Erklärung", g.id, e); }
    if (this._per) this._per.delete(g.id);   // Tags haben sich evtl. geaendert (Verspielt-Auswertung nutzt sie)
    // lokal speichern (ohne Abgleich), damit es beim naechsten Start nicht wieder anfaellt
    if (this.store && this.analysisOf(g.id) === a) this.store.put("analysis", g.id, a, { sync: null });
    return a;
  }
  // Erklaerungen aller Partien im Hintergrund auf die aktuelle Regel-Version bringen (neueste zuerst). Gerechnet wird im
  // Worker (js/vorrechnen.js): eine Erklaerung kostet am Handy leicht 0,5 s und hielt frueher die Oberflaeche an.
  // Ergebnis lokal speichern (ohne Abgleich): beim naechsten Start ist nichts mehr zu tun.
  async refreshTexts() {
    const key = g => `${EXPLAIN_VERSION}:${g.me_white ? 1 : 0}`;
    const todo = this.gamesAll().filter(g => { const a = this.analysisOf(g.id); return a && a.pos && a.moves && a.xv !== key(g); })
      .sort((x, y) => (y.end_time || 0) - (x.end_time || 0));
    let n = 0;
    for (const g of todo) {
      const a = this.analysisOf(g.id);
      if (!a || a.xv === key(g)) continue;          // inzwischen beim Oeffnen schon neu berechnet
      const was = [a.xv, a.dv, a.zv].join();
      let out;
      try { out = (await this.prepJob(g, a, ["texts"])).texts; } catch (e) { console.error("Erklärung", g.id, e); continue; }
      if (this.analysisOf(g.id) !== a || [a.xv, a.dv, a.zv].join() !== was) continue;   // hat sich waehrenddessen geaendert
      for (const { i, set: { good, ...rest } } of out) { const r = a.moves[i]; Object.assign(r, rest); if (good) r.good = good; else delete r.good; }
      a.xv = key(g);
      this._per.delete(g.id);
      await this.store.put("analysis", g.id, a, { sync: null });
      n++;
      if (n % 10 === 0) this._cache = {};
    }
    if (n) this.bump();   // offene Ansichten neu laden: Klassen können sich geändert haben (best -> brilliant)
  }
  // Bester Zug in einer Stellung der Partie (aus der Analyse, sonst kurz rechnen)
  async best(gid, ply) {
    const g = this.store.get("games", gid);
    if (!g) throw new Error("Partie nicht gefunden");
    ply = Math.max(0, Math.min(g.moves.length, +ply || 0));
    const b = new Board();
    for (const u of g.moves.slice(0, ply)) b.push_uci(u);
    const over = outcome(b);
    if (over) return { none: true, text: over.reason };
    const a = this.analysisOf(gid);
    let p = a && a.pos && a.pos[ply];
    if (!p || !p.pv || !p.pv.length) p = await analysis.evaluate(this.botEngine, b, analysis.NODES);
    const u = p.pv[0];
    if (!u) return { none: true, text: "Kein Zug gefunden." };
    const mv = motive(b, u, p.pv);
    return { ply, uci: u, san: analysis.san_de(b, u), line: analysis.line_de(b, p.pv, 6), cp: p.cp, mate: p.mate,
      motive: mv ? mv.text : "", white: b.turn };
  }

  // ---------- Schwaechen ----------
  themesOf(g) {
    const a = this.analysisOf(g.id);
    if (!a) return null;
    if (vor.missing(g, ["themes"]).length) { g.themes = vor.compute(g, a, "themes"); this.saveSoon(g); }
    return weakness.withStrat(g.themes, a);
  }
  themed() {
    if (this._cache.themed) return this._cache.themed;
    const out = [];
    for (const g of this.gamesAll().filter(g => g.time_class !== "bullet").sort((a, b) => b.end_time - a.end_time)) {
      const t = this.themesOf(g);
      if (t) out.push([g.id, t, g.source]);
    }
    return (this._cache.themed = out);
  }
  openCount() { return this.autoPool().filter(g => !this.analysisOf(g.id)).length; }
  profile() {
    const rows = this.themed().filter(r => r[2] === "chess.com").map(([i, t]) => [i, t]);
    const tests = weakness.collect_tests(this.gamesAll().filter(g => g.tests).map(g => g.tests));
    const p = weakness.profile(rows, tests);
    // Luecken fuer die Lektions-Empfehlung: dieselbe Regel wie beim Elo-Ziel (regeln.gaps), Vergleich = eigene Gegner
    const cr = this.collapseRates();
    p.weak = regeln.gaps(p.themes.map(t => ({ id: t.id, me: t.me, ref: t.opp })), 4);
    if (regeln.collapseGap(cr.thrown, cr.opp_thrown)) p.weak.push("collapse");
    p.due = this.store.all("puzzles").filter(r => r.due <= now()).length;
    p.open = this.openCount();
    return p;
  }
  // Gemessene Sekunden je Partie (Mittel der letzten 10), sonst Schaetzung
  secPerGame() {
    const t = this.store && this.store.meta("anaSec");
    return Array.isArray(t) && t.length ? Math.round(t.reduce((a, x) => a + x, 0) / t.length) : SEC_GUESS;
  }
  withAnalysis(src = "chess.com") {
    return this.gamesAll().filter(g => this.analysisOf(g.id) && (!src || g.source === src) && g.time_class !== "bullet");
  }
  collapse_games() {
    if (this._cache.collapse) return this._cache.collapse;
    this.themed();
    const out = [];
    for (const g of this.withAnalysis()) {
      const r = this.perGame(g, "col");
      if (r) out.push(r);
    }
    return (this._cache.collapse = out);
  }
  // Ergebnis je Partie (Taktik-Ereignisse, Verspielt-Auswertung) im Speicher halten, solange sich die Analyse nicht aendert.
  // Leistung: vorher wurde das bei jedem Leeren von _cache fuer alle Partien neu gerechnet (mehrere Sekunden Haenger).
  perGame(g, kind) {
    const a = this.analysisOf(g.id);
    if (!a) return null;
    let e = this._per.get(g.id);
    if (!e || e.a !== a) { e = { a }; this._per.set(g.id, e); }
    if (!(kind in e)) {
      try {
        if (kind === "tac") {
          if (vor.missing(g, ["tacf"]).length) { g.tacf = vor.compute(g, a, "tacf"); this.saveSoon(g); }
          e[kind] = g.tacf;
        } else {
          if (!collapse.featuresFit(g.colf, g.moves, g.me_white)) { g.colf = collapse.boardFeatures(g.moves, g.me_white); this.saveSoon(g); }
          e[kind] = collapse.one_game({ ...g, analysis: a }, g.colf);
        }
      }
      catch (err) { console.error(err); e[kind] = null; }
    }
    return e[kind];
  }
  // Beim Start im Hintergrund vorrechnen (neueste Partien zuerst, mit Pausen), damit spaetere Anzeigen nichts mehr rechnen muessen.
  // Danach die Erklaerungstexte (refreshTexts).
  // Laeuft es schon (grosser Abruf vom Server kommt dazwischen), danach noch einmal fuer die neuen Partien.
  async warmUp() {
    if (this._warm) { this._warmAgain = true; return; }
    this._warm = true;
    try { do { this._warmAgain = false; await this.warmOnce(); } while (this._warmAgain); }
    catch (e) { console.error("Vorrechnen", e); }
    finally { this._warm = false; }
  }
  async warmOnce() {
    await this.ready();
    await this.ready("tacf");
    await this.refreshTexts();
  }
  // Fehlende Auswertungen je Partie nachrechnen, bevor eine Ansicht sie braucht: "base" = Schwaechen + Brett-Merkmale,
  // "tacf" = Taktiken. Frueher rechnete die erste Ansicht (Startseite) alles auf einmal im Haupt-Thread: nach dem Laden
  // von 1000 Auswertungen aus der Cloud stand die App am Handy ueber eine halbe Minute still, bei jedem Start von vorn.
  // Jede fertige Partie wird gleich gespeichert, ein Neustart macht also dort weiter.
  async ready(what = "base") {
    this._ready ||= {};
    return this._ready[what] ||= this.prepare(what === "base" ? ["themes", "colf"] : [what], what === "base").finally(() => { this._ready[what] = null; });
  }
  async prepare(kinds, show) {
    const todo = this.gamesAll().filter(g => g.time_class !== "bullet" && this.analysisOf(g.id) && vor.missing(g, kinds).length).sort((a, b) => b.end_time - a.end_time);
    if (!todo.length) return;
    if (show) this.prep = { done: 0, total: todo.length };
    let i = 0;
    const lane = async () => {
      while (i < todo.length) {
        const g = todo[i++], a = this.analysisOf(g.id), need = a ? vor.missing(g, kinds) : [];
        try {
          const out = need.length ? await this.prepJob(g, a, need) : {};
          if (this.analysisOf(g.id) === a && this.store.get("games", g.id) === g) { Object.assign(g, out); if (need.length) this.saveSoon(g); }
        } catch (e) { console.error("Vorbereiten", g.id, e); }   // die Ansicht rechnet diese Partie dann selbst
        if (show) this.prep.done++;
      }
    };
    await Promise.all(Array.from({ length: show ? this.prepLanes() : 1 }, lane));
    this._cache = {};
  }
  // Worker fuers Vorbereiten: so viele, dass am Handy noch Kerne fuer die Oberflaeche frei bleiben; enden nach 10 s ohne Arbeit
  prepLanes() { return Math.max(1, Math.min(3, ((typeof navigator !== "undefined" && navigator.hardwareConcurrency) || 1) - 1)); }
  async prepJob(g, a, kinds) {
    const data = { g: { moves: g.moves, me_white: g.me_white, pgn: g.pgn }, a, kinds };
    const w = await this.prepWorker();
    if (!w) { await breathe(); return vor.job(data); }
    try {
      return await new Promise((res, rej) => {
        w.onmessage = e => { if (e.data.up) return; e.data.err ? rej(new Error(e.data.err)) : res(e.data.out); };
        w.onerror = e => { if (e.preventDefault) e.preventDefault(); w.dead = true; rej(new Error(e.message || "Worker-Fehler")); };
        w.postMessage(data);
      });
    } finally {
      if (w.dead) w.terminate();
      else { this._prepFree.push(w); clearTimeout(this._prepOff); this._prepOff = setTimeout(() => { for (const x of this._prepFree.splice(0)) x.terminate(); }, 10000); }
    }
  }
  // Freier oder neuer Worker; null, wenn der Browser ihn nicht starten kann (dann rechnet der Haupt-Thread mit Pausen)
  async prepWorker() {
    this._prepFree ||= [];
    if (this._prepFree.length) return this._prepFree.pop();
    if (this._prepNone || typeof Worker === "undefined") return null;
    let w;
    try {
      w = new Worker(new URL("./vorrechnen-worker.js", import.meta.url), { type: "module" });
      await new Promise((res, rej) => {
        const t = setTimeout(() => rej(new Error("keine Antwort")), 20000);
        w.onmessage = () => { clearTimeout(t); res(); };
        w.onerror = e => { if (e.preventDefault) e.preventDefault(); clearTimeout(t); rej(new Error(e.message || "Worker-Fehler")); };
      });
      return w;
    } catch (e) { console.error("Vorbereiten ohne Worker", e); if (w) w.terminate(); this._prepNone = true; return null; }
  }
  collapse() { const s = collapse.summarize(this.collapse_games()); s.open = this.openCount(); return s; }
  // Anteil verspielter Gewinnstellungen (du / Gegner), erst ab 10 Gewinnstellungen
  collapseRates() {
    const col = collapse.summarize(this.collapse_games());
    return { thrown: col.winning >= 10 ? col.thrown / col.winning : null, opp_thrown: col.opp_winning >= 10 ? col.opp_thrown / col.opp_winning : null };
  }
  tactic_stats(tc = "") {
    if (!this._cache.tactics) {
      const out = [];
      for (const g of this.withAnalysis().sort((a, b) => b.end_time - a.end_time)) {
        const ev = this.perGame(g, "tac");
        if (ev) out.push([g.id, g.me_white, ev, g.time_class]);
      }
      this._cache.tactics = out;
    }
    const all = this._cache.tactics;
    const s = tactics.summarize(all.filter(g => !tc || g[3] === tc));
    s.tc = tc;
    s.by_tc = Object.fromEntries(["rapid", "blitz", "daily"].map(t => [t, all.filter(g => g[3] === t).length]));
    s.open = this.openCount();
    return s;
  }

  // ---------- Konvertieren ----------
  async convSeed() {
    if (this.store.meta("convSeeded")) return;
    try {
      const rows = await (await fetch(new URL("./conv_import.json", import.meta.url))).json();
      for (const r of rows) if (conv.stored_ok(r.moves, r.color, r.cp, r.mat) && !this.store.has("conv", r.id))
        await this.store.put("conv", r.id, { id: r.id, moves: r.moves, color: r.color, cp: r.cp, mat: r.mat, created: now(), tries: 0, wins: 0, last: null }, { sync: null });
      await this.store.setMeta("convSeeded", 1);
    } catch (e) { console.error("Konvertieren-Import", e); }
  }
  conv_fill() {
    if (this.conv_busy || localStorage.getItem("convGen") === "off") return;
    const fresh = this.store.all("conv").filter(r => !r.tries).length;
    if (fresh >= CONV_POOL / 2) return;
    this.conv_busy = true;
    (async () => {
      try {
        for (let k = 0; k < CONV_POOL - fresh; k++) {
          for (let t = 0; t < 60; t++) {
            const r = await conv.generate(this.engine);
            if (r) { const id = uid(); await this.store.put("conv", id, { id, ...r, created: now(), tries: 0, wins: 0, last: null }); break; }
          }
        }
      } catch (e) { console.error(e); } finally { this.conv_busy = false; }
    })();
  }
  conv_stats() {
    const log = this.store.all("conv_log").sort((a, b) => b.ts - a.ts);
    return { played: log.length, won: log.filter(r => r.result === "win").length, drawn: log.filter(r => r.result === "draw").length,
      last10: log.slice(0, 10).map(r => r.result), fresh: this.store.all("conv").filter(r => !r.tries).length, busy: this.conv_busy };
  }
  conv_next(skip = "", cid = "") {
    this.conv_fill();
    let r;
    if (cid) r = this.store.get("conv", cid);
    else {
      const rows = this.store.all("conv").filter(x => x.id !== skip)
        .map(x => [x.tries > 0 ? 1 : 0, x.wins > 0 ? 1 : 0, x.last || 0, Math.random(), x])
        .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]);
      r = rows.length ? rows[0][4] : null;
    }
    const out = { stats: this.conv_stats() };
    if (!r) return { ...out, none: true };
    return { ...out, id: r.id, moves: r.moves, color: r.color, cp: r.cp, mat: r.mat, chance: Math.round(analysis.win(r.cp) * 1000) / 1000, tries: r.tries, wins: r.wins };
  }
  async conv_line(moves) {
    const b = replay(moves), out = [];
    for (let i = 0; i < CONV_LINE_PLIES && !b.is_game_over(); i++) {
      const info = await this.engine.analyse(b.fen(), [], { nodes: 150000 }, 1);
      const m = info[0].pv[0];
      out.push(m); b.push_uci(m);
    }
    return { pv: out, plan: conv.plan(replay(moves), out) };
  }
  async conv_review(moves, start, cid = "") {
    if (!Number.isInteger(start) || start < 0 || start > moves.length) throw new Error("start");
    const mistakes = await conv.review(moves, start, bb => analysis.evaluate(this.engine, bb, 120000));
    // Fuers Lernkonto merken (Thema "Gewinn verwerten"): welche Fehlerarten beim Verwerten passieren
    if (cid) {
      const id = uid();
      await this.store.put("meta", "convrev|" + id, { ts: now(), cid: String(cid), tags: mistakes.filter(m => m.cls !== "inaccuracy").map(m => m.tag || "Ungenau").slice(0, 10) }, { sync: "convrev" });
      this.bump();
    }
    return { mistakes };
  }
  async conv_result(cid, result, plies) {
    const r = this.store.get("conv", cid);
    if (!["win", "draw", "loss"].includes(result) || !r) throw new Error("result");
    await this.store.put("conv", cid, { ...r, tries: r.tries + 1, wins: r.wins + (result === "win" ? 1 : 0), last: now() });
    const id = uid();
    await this.store.put("conv_log", id, { id, cid, ts: now(), result, plies: +plies || 0 });
    return this.conv_stats();
  }

  // ---------- Ueben ----------
  next_puzzle(theme, skip) {
    const seen = new Map(this.store.all("puzzles").map(r => [r.id, r.due]));
    const t = now(), due = [], fresh = [];
    if (theme === "collapse") {
      collapse.puzzle_ids(this.collapse_games()).forEach((pid, k) => {
        if (pid === skip) return;
        if (!seen.has(pid)) fresh.push([Math.random() - k / 1000, pid]);
        else if (seen.get(pid) <= t) due.push([seen.get(pid), pid]);
      });
    } else {
      for (const [gid, th] of this.themed()) for (const e of th.errors) {
        const pid = `${gid}:${e.ply}`;
        if (!e.me || pid === skip || !(regeln.PUZZLE_MIN_BEFORE <= e.before) || (theme && !e.themes.includes(theme))) continue;
        if (!seen.has(pid)) fresh.push([e.loss * (e.themes.some(x => !weakness.CONTEXT.has(x)) ? 1.5 : 0.5) * Math.random(), pid]);
        else if (seen.get(pid) <= t) due.push([seen.get(pid), pid]);
      }
    }
    if (due.length) return this.puzzle(due.sort((a, b) => a[0] - b[0])[0][1]);
    return fresh.length ? this.puzzle(fresh.sort((a, b) => b[0] - a[0])[0][1]) : null;
  }
  puzzle(pid) {
    const k = pid.lastIndexOf(":"), gid = pid.slice(0, k), ply = pid.slice(k + 1);
    const g = this.store.get("games", gid), a = g && this.analysisOf(gid);
    if (!a || !/^\d+$/.test(ply)) return null;
    this.fresh(g, a);
    const i = +ply - 1, m = a.moves;
    if (!(i >= 0 && i < m.length) || !m[i].best) return null;
    const th = this.themesOf(g);
    const ids = (th ? th.errors : []).filter(e => e.ply === i + 1).flatMap(e => e.themes);
    const names = ids.map(t => weakness.THEMES[t]), rule = this.rulesAll().find(r => ids.includes(r.theme));
    const avoid = !ids.some(t => FIND_THEMES.has(t));
    const loss = m[i].loss || 0, pos = a.pos[i];
    const chance = analysis.win(pos.cp * (i % 2 === 0 ? 1 : -1));
    const limit = regeln.puzzleLimit(avoid, loss);
    return { avoid, limit, id: pid, game: gid, ply: i + 1, moves: g.moves.slice(0, i), color: i % 2 ? "b" : "w",
      played: m[i].san, played_uci: m[i].uci, best: m[i].best, best_san: m[i].best_san, line: m[i].line, text: m[i].text || "",
      rule: rule ? rule.text : "", themes: names.map(n => n[0]), hint: names.length ? names[0][1] : "Prüfe zuerst alle Schachs, dann alle Schlagzüge, dann alle Drohungen.",
      opponent: g.me_white ? g.black : g.white, chance: Math.round(chance * 1000) / 1000 };
  }
  // Antwort auf eine Aufgabe pruefen (F8: eine Suche mit MultiPV statt zwei getrennter Bewertungen vor/nach dem Zug).
  // opts.find: Aufgabe "Zug finden" (nicht "Fehler vermeiden"), opts.step: wievielter eigener Zug (F7 mehrzuegig).
  async attempt(b, uci, best, limit = regeln.PUZZLE_FIND_LIMIT, played = null, opts = {}) {
    const step = opts.step || 1;
    const lines = await analysis.searchLines(this.engine, b, analysis.NODES, regeln.PUZZLE_MULTIPV);
    const top = lines[0];
    let line = lines.find(l => l.pv[0] === uci);
    if (!line) line = (await analysis.searchLines(this.engine, b, analysis.NODES, 1, [uci]))[0];
    const a = b.copy(); a.push_uci(uci);   // mit Zugfolge (Stellungswiederholung fuer die Engine)
    const mate = a.is_checkmate();
    const drop = mate ? 0 : top && line ? Math.max(0, analysis.win(top.score) - analysis.win(line.score)) : 1;
    const out = { ok: regeln.attemptOk({ uci, best, played, drop, limit, mate }) };
    if (out.ok) {
      out.pv = mate || !line ? [] : line.pv.slice(1, 1 + IDEA_PLIES);
      if (!mate && line && line.pv.length >= 3 && opts.find) {
        const reply = Move.from_uci(line.pv[1]);
        if (a.is_legal(reply)) {
          const n = a.copy(); n.push(reply);
          if (!n.is_game_over()) {
            const nl = await analysis.searchLines(this.engine, n, analysis.NODES, 2);
            const nb = nl[0] && nl[0].pv[0] ? Move.from_uci(nl[0].pv[0]) : null;
            const recapture = !!nb && a.is_capture(reply) && nb.to_square === reply.to_square;
            if (nb && regeln.puzzleContinues({ step, find: true, top: analysis.win(nl[0].score), second: nl[1] ? analysis.win(nl[1].score) : null,
              mate: nl[0].mate, recapture, legal: n.legal_moves().length, topCp: nl[0].score, secondCp: nl[1] ? nl[1].score : null })) {
              out.next = { reply: reply.uci(), reply_san: analysis.san_de(a, reply), best: nb.uci(), best_san: analysis.san_de(n, nb), step: step + 1 };
            }
          }
        }
      }
    }
    if (!out.ok && line && line.pv.length > 1) {
      const r = Move.from_uci(line.pv[1]);
      if (a.is_legal(r)) {
        Object.assign(out, { reply: r.uci(), reply_san: analysis.san_de(a, r), line: analysis.line_de(a, line.pv.slice(1)),
          drop: Math.round(Math.max(drop, 0) * 100), mate: line.mate !== null && line.mate < 0 ? -line.mate : null });
        a.push(r);
        Object.assign(out, { fen: a.board_fen(), check: a.is_check() });
      }
    }
    return out;
  }
  // D3: neben richtig/falsch auch der erste gezogene Zug (uci), die Zeit in Sekunden, ob ein Tipp genommen
  // und ob die Loesung gezeigt wurde. Alles optional (aeltere Eintraege haben es nicht).
  async rate(pid, ok, det = {}) {
    if (!this.puzzle(pid)) throw new Error("puzzle");
    const old = this.store.get("puzzles", pid);
    const streak = ok ? (old ? old.streak : 0) + 1 : 0;
    const days = ok ? STEPS[Math.min(streak, STEPS.length) - 1] : 0;
    await this.store.put("puzzles", pid, { id: pid, due: now() + (ok ? days * DAY : 600), streak, tries: (old ? old.tries : 0) + 1, ts: now() });
    const id = uid();
    await this.store.put("puzzle_log", id, { id, pid, ts: now(), ok: ok ? 1 : 0, ...regeln.puzzleDetail(det) });
    return { days };
  }
  history() {
    this.themed();
    const out = [];
    for (const g of this.gamesAll().filter(g => g.source === "chess.com").sort((a, b) => a.end_time - b.end_time)) {
      const a = this.analysisOf(g.id);
      const res = g.result === "1/2-1/2" ? 0.5 : ((g.result === "1-0") === !!g.me_white ? 1 : 0);
      const r = { id: g.id, t: g.end_time, tc: g.time_class, res, elo: g.me_white ? g.white_elo : g.black_elo, acc: a ? (g.me_white ? a.acc_white : a.acc_black) : null,
        opp: g.me_white ? g.black : g.white, opening: g.opening || "" };
      if (g.themes && a) {
        const err = { all: 0 };
        for (const e of g.themes.errors) if (e.me) { err.all++; for (const t of e.themes) err[t] = (err[t] || 0) + 1; }
        r.err = err;
      }
      out.push(r);
    }
    const pz = this.store.all("puzzles");
    return { games: out, themes: Object.fromEntries(Object.entries(weakness.THEMES).map(([k, v]) => [k, v[0]])),
      log: this.store.all("puzzle_log").sort((a, b) => a.ts - b.ts).map(r => [r.ts, r.ok]),
      tries: pz.reduce((s, r) => s + r.tries, 0), solved: pz.filter(r => r.streak > 0).length, open: this.openCount() };
  }


  // ---------- Elo-Ziel ----------
  // Vergleicht deine Fehler pro Partie (letzte Partien) mit den Fehlern deiner Gegner auf Ziel-Niveau.
  // Wo du deutlich mehr Fehler machst als Spieler mit dem Ziel-Rating, liegt der Weg nach oben.
  goal(target, tc) {
    target = Math.max(400, Math.min(3000, Math.round(+target || 1000)));
    const tcs = tc === "all" ? ["rapid", "blitz", "daily"] : [tc || "rapid"];
    const all = this.gamesAll().filter(g => g.source === "chess.com").sort((a, b) => a.end_time - b.end_time);
    const mine = all.filter(g => tcs.includes(g.time_class));
    const myElo = g => g.me_white ? g.white_elo : g.black_elo, oppElo = g => g.me_white ? g.black_elo : g.white_elo;
    const rated = mine.filter(g => myElo(g));
    const current = rated.length ? myElo(rated.at(-1)) : null;
    const peak = rated.length ? Math.max(...rated.map(myElo)) : null;
    const month = rated.filter(g => g.end_time <= now() - 30 * DAY).at(-1);
    const ids = new Map(this.themed().map(([gid, t]) => [gid, t]));
    const ana = g => ids.get(g.id) && this.analysisOf(g.id);
    const count = (g, me) => {
      const c = { all: 0, big: 0 };
      for (const e of ids.get(g.id).errors) if (!!e.me === me) {
        c.all++; if (e.loss >= regeln.BLUNDER) c.big++;
        for (const t of e.themes) c[t] = (c[t] || 0) + 1;
      }
      const a = this.analysisOf(g.id);
      c.acc = (!!g.me_white === me ? a.acc_white : a.acc_black) ?? null;
      return c;
    };
    // Du: letzte 30 ausgewertete Partien im gewählten Format (bei weniger als 10: alle Formate ohne Bullet)
    let myGames = mine.filter(ana);
    if (myGames.length < 10) myGames = all.filter(g => g.time_class !== "bullet" && ana(g));
    const recent = myGames.slice(-30), me = recent.map(g => count(g, true));
    // Ziel-Niveau: Fehler deiner Gegner mit Rating um das Ziel herum (alle Formate ohne Bullet)
    const opp = all.filter(g => g.time_class !== "bullet" && ana(g) && oppElo(g)).map(g => [oppElo(g), count(g, false)]);
    const keys = ["all", "big", "acc", ...Object.keys(weakness.THEMES)];
    const avg = (rows, k) => {
      if (k === "acc") rows = rows.filter(r => r.acc != null);
      return rows.length ? rows.reduce((s, r) => s + (r[k] || 0), 0) / rows.length : null;
    };
    let bench = null;
    for (const w of [75, 125, 200]) {
      const near = opp.filter(([e]) => Math.abs(e - target) <= w);
      if (near.length >= 12) { bench = { n: near.length, lo: target - w, hi: target + w, how: "near", v: Object.fromEntries(keys.map(k => [k, avg(near.map(x => x[1]), k)])) }; break; }
    }
    if (!bench && opp.length >= 25) {
      // Trend über alle Gegner: Wert = a + b * Elo, am Ziel ausgewertet (geschätzt)
      const xs = opp.map(x => x[0]), mx = xs.reduce((s, x) => s + x, 0) / xs.length;
      const sxx = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
      if (sxx > 0) {
        const v = {};
        for (const k of keys) {
          const pts = opp.filter(x => k !== "acc" || x[1].acc != null);
          if (pts.length < 10) { v[k] = null; continue; }
          const xk = pts.map(x => x[0]), mk = xk.reduce((s, x) => s + x, 0) / xk.length, sk = xk.reduce((s, x) => s + (x - mk) ** 2, 0) || 1;
          const ys = pts.map(x => x[1][k] || 0), my = ys.reduce((s, y) => s + y, 0) / ys.length;
          const b = xk.reduce((s, x, i) => s + (x - mk) * (ys[i] - my), 0) / sk;
          v[k] = Math.max(0, my + b * (target - mk));
          if (k === "acc") v[k] = Math.min(100, v[k]);
        }
        bench = { n: opp.length, lo: Math.min(...xs), hi: Math.max(...xs), how: "trend", v };
      }
    }
    const half = Math.floor(recent.length / 2), last10 = me.slice(-10);
    const themes = Object.entries(weakness.THEMES).map(([id, [name, tip]]) => {
      const m = avg(me, id) || 0, b = bench ? bench.v[id] : null, l = avg(last10, id) || 0;
      return { id, name, tip, me: m, bench: b, last10: l, gap: regeln.gapOf({ me: m, ref: b }), older: half >= 5 ? avg(me.slice(0, half), id) : null,
        newer: half >= 5 ? avg(me.slice(half), id) : null, context: weakness.CONTEXT.has(id) };
    }).sort((a, b) => b.gap - a.gap);
    const focus = regeln.gaps(themes.map(t => ({ id: t.id, me: t.me, ref: t.bench })), 3);
    // Heute erledigt (Tagesbeginn in lokaler Zeit)
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    const today = d0.getTime() / 1000, pidThemes = pid => {
      const k = pid.lastIndexOf(":"), t = ids.get(pid.slice(0, k));
      const e = t && t.errors.find(x => x.ply === +pid.slice(k + 1));
      return e ? e.themes : [];
    };
    const done = { puzzles: 0, by: {}, bot: 0, conv: 0 };
    for (const r of this.store.all("puzzle_log")) if (r.ts >= today && r.pid) {
      done.puzzles++;
      for (const t of pidThemes(r.pid)) done.by[t] = (done.by[t] || 0) + 1;
    }
    done.bot = this.gamesAll().filter(g => g.source === "bot" && g.end_time >= today && (g.me_white ? g.black_elo : g.white_elo) >= target - 100).length;
    done.conv = this.store.all("conv_log").filter(r => r.ts >= today).length;
    const col = this.collapseRates();
    return { target, tc: tcs.length > 1 ? "all" : tcs[0], current, peak, month: month ? myElo(month) : null,
      ratings: rated.map(g => [g.end_time, myElo(g)]), games: recent.length, open: this.openCount(),
      me: { all: avg(me, "all"), big: avg(me, "big"), acc: avg(me, "acc"), last10: avg(last10, "all") },
      bench: bench && { n: bench.n, lo: Math.round(bench.lo), hi: Math.round(bench.hi), how: bench.how, all: bench.v.all, big: bench.v.big, acc: bench.v.acc },
      themes, focus, done, thrown: col.thrown, opp_thrown: col.opp_thrown, collapse_gap: regeln.collapseGap(col.thrown, col.opp_thrown),
      levels: bots.LEVELS.map(l => l.id) };
  }

  // ---------- Lernkonto je Thema ----------
  // Kleine Schnittstelle: sammelt die Belege fuer konto.account(). Fehlerthemen kommen heute aus weakness.game_themes;
  // nach der gemeinsamen Erkennung (Phase C) wird nur dieser Teil umgestellt.
  lernkontoDaten() {
    const pid2 = pid => { const k = pid.lastIndexOf(":"); return [pid.slice(0, k), +pid.slice(k + 1)]; };
    const themed = new Map(this.themed().map(([gid, t]) => [gid, t]));
    const partien = this.gamesAll().filter(g => g.source === "chess.com" && themed.has(g.id)).sort((a, b) => a.end_time - b.end_time)
      .map(g => ({ gid: g.id, t: g.end_time, opp: g.me_white ? g.black : g.white,
        errors: themed.get(g.id).errors.filter(e => e.me).map(e => ({ ply: e.ply, themes: e.themes, loss: e.loss, attack: !!e.attack, ...(e.strat ? { strat: e.strat } : {}) })) }));
    const themesAt = (gid, ply) => { const t = themed.get(gid), e = t && t.errors.find(x => x.ply === ply); return e ? e.themes : []; };
    const aufgaben = this.store.all("puzzle_log").filter(r => r.pid).sort((a, b) => a.ts - b.ts)
      .map(r => ({ ts: r.ts, ok: !!r.ok, themes: themesAt(...pid2(r.pid)), ...(r.hint ? { hint: true } : {}), ...(r.sec != null ? { sec: r.sec } : {}) }));
    const tests = [];
    for (const g of this.gamesAll()) if (g.tests) for (const x of g.tests) if (x.verdict === "pass" || x.verdict === "fail") tests.push({ ts: g.end_time, theme: x.theme, verdict: x.verdict });
    let done = [];
    try { done = JSON.parse(localStorage.getItem("lessonsDone") || "[]"); } catch { /* leer */ }
    const lektionen = LESSONS.filter(L => done.includes(L.id) || this.store.meta("lesson|" + L.id))
      .map(L => { const m = this.store.meta("lesson|" + L.id), r = this.lessonRuns(L.id).at(-1);
        return { id: L.id, title: L.title, ts: m ? m.ts : null, themes: L.weak.map(w => w === "collapse" ? "conv" : w), ...(r ? { errors: r.errors, runs: this.lessonRuns(L.id).length } : {}) }; });
    const gruende = [];
    for (const [k, v] of this.store.m.meta) if (k.startsWith("why|") && v && v.r) gruende.push({ gid: k.slice(4), r: v.r, d: v.r === "seen" ? detailName(v.d) : null });
    const konvPartien = this.collapse_games().filter(c => c.peak >= collapse.WINNING).sort((a, b) => a.t - b.t)
      .map(c => ({ gid: c.id, t: c.t, thrown: c.res < 1, ply: c.turn ? c.turn.ply : (c.first_ply || 0) }));
    const fehler = [];
    for (const [k, v] of this.store.m.meta) if (k.startsWith("convrev|") && v && Array.isArray(v.tags)) fehler.push({ ts: v.ts, tags: v.tags });
    return { partien, aufgaben, tests, lektionen, gruende, themen: weakness.THEMES, gruendeNamen: Object.fromEntries(REASONS),
      konv: { partien: konvPartien, log: this.store.all("conv_log").sort((a, b) => a.ts - b.ts).map(r => ({ ts: r.ts, result: r.result })), fehler } };
  }
  // { themes: [{ id, name, tip, score, level, recurring, evidence, trend, ...Details }] } (Form mit der Startseite "Heute" abgestimmt)
  lernkonto() {
    const r = konto.account(this.lernkontoDaten());   // ohne Cache: Aufgaben und Uebungen aendern sich ohne bump()
    r.open = this.openCount();
    const rules = this.rulesAll();
    for (const t of r.themes) t.rules = rules.filter(x => x.theme === t.id).slice(0, 5).map(x => ({ text: x.text, n: x.games.length }));
    // Eroeffnung (I7): wiederholte Fehler in deinen Eroeffnungen als erster Tipp beim Thema "Fehler in der Eroeffnung"
    const op = this.openingErrors()[0], th = op && r.themes.find(t => t.id === "opening");
    // Fehler je Eroeffnung (I7) fuer die Tabelle im Lernkonto
    const thO = r.themes.find(t => t.id === "opening");
    if (thO) { const s = this.openingStats(); if (s && s.jeEroeffnung) thO.openings = s.jeEroeffnung.slice(0, 8); }
    if (th) (th.tips = th.tips || []).unshift({ text: `In ${op.family} (${op.color === "w" ? "Weiß" : "Schwarz"}) spielst du in Zug ${op.moveNo} immer wieder ${op.san} (${op.n}×)${op.best ? `, besser ist ${op.best}` : ""}.`, gid: op.game, ply: op.ply });
    return r;
  }
  // Wiederholte Eroeffnungsfehler mit Aufgabe (aus der Eroeffnungsstatistik, Phase I), wichtigster zuerst
  openingStats() {
    let s;
    try { s = this.openings(""); } catch (e) { console.error("Eröffnungen", e); return null; }
    return !s || s.loading ? null : s;
  }
  openingErrors() {
    const s = this.openingStats();
    if (!s || !s.typical) return [];
    return s.typical.filter(x => x.puzzle).map(x => ({ family: x.family, color: x.color, n: x.n, moveNo: x.moveNo, san: x.san, best: x.best, puzzle: x.puzzle, game: x.game, ply: x.ply }));
  }
  // ---------- Startseite "Heute" ----------
  // Tagesplan aus dem Lernkonto (heute.js) + was heute schon erledigt ist. target = Elo-Ziel (für die Stufe der Bot-Partie).
  today(target, lessonsDone = []) {
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    const day = d0.getTime() / 1000, t = now();
    const themed = new Map(this.themed().map(([gid, th]) => [gid, th]));
    const themesOf = pid => { const k = pid.lastIndexOf(":"), th = themed.get(pid.slice(0, k)), e = th && th.errors.find(x => x.ply === +pid.slice(k + 1)); return e ? e.themes : []; };
    const seen = new Map(this.store.all("puzzles").map(r => [r.id, r.due]));
    // Fällig: gespeicherte Aufgaben mit Termin bis jetzt, die es noch gibt (Partie ausgewertet)
    const dueIds = new Set([...seen].filter(([pid, d]) => d <= t && themed.has(pid.slice(0, pid.lastIndexOf(":")))).map(([pid]) => pid));
    // Verfügbare Aufgaben je Thema (neu oder fällig), wie next_puzzle sie auswählt
    const avail = {};
    let availAll = 0;
    for (const [gid, th] of themed) for (const e of th.errors) {
      if (!e.me || !(regeln.PUZZLE_MIN_BEFORE <= e.before)) continue;
      const pid = `${gid}:${e.ply}`;
      if (seen.has(pid) && seen.get(pid) > t) continue;
      availAll++;
      for (const x of e.themes) avail[x] = (avail[x] || 0) + 1;
    }
    const log = this.store.all("puzzle_log").filter(r => r.pid), before = new Set(log.filter(r => r.ts < day).map(r => r.pid));
    const done = { puzzles: 0, ok: 0, by: {}, bot: 0, conv: 0, lessons: [] };
    // Wiederholungen heute: Aufgaben, die vor heute schon dran waren (jede nur einmal; wieder fällig = noch offen)
    const repIds = new Set();
    for (const r of log) if (r.ts >= day) {
      done.puzzles++; if (r.ok) done.ok++;
      if (before.has(r.pid)) repIds.add(r.pid);
      for (const x of themesOf(r.pid)) done.by[x] = (done.by[x] || 0) + 1;
    }
    done.bot = this.gamesAll().filter(g => g.source === "bot" && g.end_time >= day).length;
    done.conv = this.store.all("conv_log").filter(r => r.ts >= day).length;
    // Lektion heute erledigt: erstes Mal (lesson|id) oder ein weiterer Durchgang heute (lessonrun, auch von einem anderen Geraet)
    const ranToday = new Set();
    for (const [k, v] of this.store.m.meta) if (k.startsWith("lessonrun|") && v && v.ts >= day) ranToday.add(v.lid);
    done.lessons = LESSONS.filter(L => { const m = this.store.meta("lesson|" + L.id); return (m && m.ts >= day) || ranToday.has(L.id); }).map(L => L.id);
    target = Math.max(400, Math.min(3000, Math.round(+target || 1000)));
    const lv = bots.LEVELS.map(l => l.id).filter(l => l <= 1200).reduce((a, b) => Math.abs(b - target) < Math.abs(a - target) ? b : a, 800);
    const konto = this.lernkonto();
    const solvedToday = new Set(log.filter(r => r.ts >= day).map(r => r.pid));
    const openings = this.openingErrors().map(x => ({ ...x, later: seen.has(x.puzzle) && seen.get(x.puzzle) > t, today: solvedToday.has(x.puzzle) }));
    return { target, ...heute.plan({ konto, ...this.rulesToday(day), due: dueIds.size, openings, reps: [...repIds].filter(pid => !dueIds.has(pid)).length, avail, availAll, done, level: lv, open: konto.open,
      lessons: LESSONS.map(L => ({ id: L.id, title: L.title, weak: L.weak, steps: L.steps.length })),
      lessonsDone: [...new Set([...lessonsDone, ...LESSONS.filter(L => this.store.meta("lesson|" + L.id)).map(L => L.id)])] }) };
  }

  // D5: alle Durchgaenge einer Lektion, aelteste zuerst
  lessonRuns(id) {
    const out = [];
    for (const [k, v] of this.store.m.meta) if (k.startsWith("lessonrun|") && v && v.lid === id) out.push(v);
    return out.sort((a, b) => a.ts - b.ts);
  }

  // Lektion erledigt: mit Datum merken (fuer Trainingsbloecke im Lernkonto), abgeglichen
  async lesson_done(id, steps = null, hints = null) {
    if (!LESSONS.some(L => L.id === id)) throw new Error("lesson");
    if (!this.store.meta("lesson|" + id)) await this.store.put("meta", "lesson|" + id, { ts: now() }, { sync: "lesson" });
    // D5: jeder Durchgang mit den Fehlern je Schritt (falsche Zuege) und genommenen Tipps, abgeglichen
    const run = regeln.lessonRun(id, steps, hints, now(), uid());
    if (run) await this.store.put("meta", "lessonrun|" + run.id, run, { sync: "lessonrun" });
    return { ok: true };
  }

  // ---------- KI-Erklärungen (Claude Haiku 5.5, js/ki.js) ----------
  // Je eigenem Fehler einmal schreiben und in meta "ki|<Partie>:<Halbzug-Index>" speichern (nur lokal, kein Abgleich),
  // damit nichts doppelt kostet. Ohne Schlüssel oder bei Fehlern bleibt es beim Regeltext.
  kiKey() { return (localStorage.getItem("kiKey") || "").trim(); }
  kiOf(gid, i) { const r = this.store.meta(`ki|${gid}:${i}`); return r && r.v === ki.KI_VERSION ? r : null; }
  kiCost(gid = null) {
    let cost = 0, n = 0, fail = 0;
    const pre = gid ? `ki|${gid}:` : "ki|";
    for (const [k, v] of this.store.m.meta) if (k.startsWith(pre) && v) { cost += v.cost || 0; n++; if (!v.ok) fail++; }
    return { cost, n, fail };
  }
  kiMistakes(g, a) { return (a && a.moves || []).map((m, i) => i).filter(i => (i % 2 === 0) === !!g.me_white && analysis.isRelevant(a.moves[i])); }
  kiGame(gid) {
    const g = this.store.get("games", gid), a = this.analysisOf(gid);
    if (!g || !a) return { key: !!this.kiKey(), n: 0, done: 0, cost: 0 };
    const ids = this.kiMistakes(g, a);
    const have = ids.map(i => this.kiOf(gid, i)).filter(Boolean);
    return { key: !!this.kiKey(), auto: localStorage.getItem("kiAuto") !== "0", n: ids.length, done: have.filter(r => r.ok).length, tried: have.length, ...this.kiCost(gid) };
  }
  async kiText(gid, i, make = true, retry = false) {
    i = +i;
    const have = this.kiOf(gid, i);
    if (have && !(retry && !have.ok)) return have;
    if (!make) return null;
    const key = this.kiKey();
    if (!key) return { none: "key" };
    const g = this.store.get("games", gid), a = this.analysisOf(gid);
    if (!g || !a || !a.moves[i] || !a.pos || !a.pos[i + 1] || !analysis.isRelevant(a.moves[i])) return { none: "data" };
    this._kiRun = this._kiRun || new Map();
    const id = `${gid}:${i}`;
    if (!this._kiRun.has(id)) this._kiRun.set(id, (async () => {
      try {
        const r = await ki.schreibe(key, g.moves, i, a.moves[i], a.pos);
        if (have && have.cost) r.cost += have.cost;   // Kosten eines verworfenen Versuchs mitzählen
        await this.store.setMeta("ki|" + id, r);
        return r;
      } finally { this._kiRun.delete(id); }
    })());
    return this._kiRun.get(id);
  }
  async kiAll(gid) {
    const g = this.store.get("games", gid), a = this.analysisOf(gid);
    if (!g || !a) return this.kiGame(gid);
    for (const i of this.kiMistakes(g, a)) if (!this.kiOf(gid, i)) await this.kiText(gid, i);
    return this.kiGame(gid);
  }
  async kiTest(key) {
    const r = await ki.ask(String(key || "").trim(), "Antworte nur mit OK.", "Test", 50);
    return { ok: true, text: r.text, cost: ki.costOf(r.usage) };
  }

  // ---------- Allgemein ----------
  status() {
    const cur = this.auto ? null : this.current;   // current/queue: nur Angefordertes, die Automatik steht unter auto
    return { deep_done: this.deepDone || null, deep_rev: this.deepRev || 0, rev: this.rev || 0, sync: this.sync_state, text: this.sync_text, queue: this.queue.length, current: cur, progress: Math.round(this.progress * 100) / 100,
      auto: this.autoStatus(), sec: this.secPerGame() };
  }
  games() {
    if (this._cache.games) return this._cache.games;
    return (this._cache.games = this.gamesAll().sort((a, b) => b.end_time - a.end_time).map(g => {
      const a = this.analysisOf(g.id);
      return { id: g.id, source: g.source, end_time: g.end_time, time_class: g.time_class, white: g.white, black: g.black,
        white_elo: g.white_elo, black_elo: g.black_elo, result: g.result, me_white: g.me_white,
        opening: (g.eroe && g.eroe.name) || g.opening, eco: g.eroe ? g.eroe.eco : "",
        aw: a ? a.acc_white : null, ab: a ? a.acc_black : null, done: a ? 1 : 0 };
    }));
  }
  // Alle eigenen !!-Züge aller ausgewerteten Partien, neueste zuerst. Buchzüge zählen nicht (dort zeigt die Analyse das Buch-Zeichen).
  brilliants() {
    if (this._cache.brilliants) return this._cache.brilliants;
    const list = [], fens = (this._briFen ||= new WeakMap());   // Stellung je Zug merken: der Cache leert sich nach jeder neuen Auswertung
    let n = 0;
    for (const g of this.gamesAll().sort((a, b) => b.end_time - a.end_time)) {
      const a = this.analysisOf(g.id);
      if (!a || !a.moves) continue;
      n++;
      for (let i = g.me_white ? 0 : 1; i < a.moves.length; i += 2) {
        const m = a.moves[i];
        if (m.cls !== "brilliant") continue;
        const e = this.openingOf(g);
        if (i < (e ? e.book : 0)) continue;
        if (!fens.has(m)) fens.set(m, Board.fromMoves(g.moves.slice(0, i + 1)).board_fen());
        list.push({ id: g.id, ply: i + 1, uci: m.uci, san: m.san, fen: fens.get(m), me_white: g.me_white, result: g.result, end_time: g.end_time,
          time_class: g.time_class, opponent: g.me_white ? g.black : g.white, elo: g.me_white ? g.black_elo : g.white_elo });
      }
    }
    return (this._cache.brilliants = { list, games: n });
  }
  game(gid) {
    const src = this.store.get("games", gid);
    if (!src) return null;
    const g = { ...src, analysis: this.fresh(src, this.analysisOf(gid)) };
    delete g.pgn; delete g.themes; delete g.eroe; delete g.colf; delete g.tacf;
    try { g.eroeffnung = this.openingBrief(src); } catch (e) { console.error("Eröffnung", gid, e); }
    if (g.eroeffnung && g.eroeffnung.name) g.opening = g.eroeffnung.name;
    const b = new Board();
    g.fens = [b.board_fen()]; g.sans = [];
    for (const u of g.moves) { g.sans.push(analysis.san_de(b, u)); b.push_uci(u); g.fens.push(b.board_fen()); }
    if (!g.analysis) this.enqueue(gid, true);
    else if (g.analysis.dv !== analysis.DEEP_VERSION) this.enqueue("deep:" + gid, true);
    else if (g.analysis.zv !== analysis.ZUSATZ_VERSION) { this.enqueue("zusatz:" + gid, true); try { g.why = whyGame(src, g.analysis, this.themesOf(src)); } catch (e) { console.error("Warum verloren/Patzer", gid, e); } }
    else try { g.why = whyGame(src, g.analysis, this.themesOf(src)); } catch (e) { console.error("Warum verloren/Patzer", gid, e); }
    this.addMain(g, src);
    const r = this.store.meta("why|" + gid);
    g.why_reason = r ? r.r : null;
    g.why_detail = r && r.r === "seen" ? cleanDetail(r.d) : null;
    // Phase B8: persoenlicher Hinweis - wie oft kam dieser Fehlertyp in den eigenen analysierten Partien vor?
    try { const tc = this.tagCounts(); g.tagCount = {}; for (const m of (g.analysis && g.analysis.moves) || []) if (m.tag && tc.n[m.tag]) g.tagCount[m.tag] = tc.n[m.tag]; g.tagGames = tc.games; } catch (e) { console.error("Fehlertypen", e); }
    return g;
  }
  // Eigene Fehler (Fehler, Patzer, verpasst) je Erklaerungs-Tag ueber alle analysierten Partien
  tagCounts() {
    if (this._cache.tagCount) return this._cache.tagCount;
    const n = {};
    let games = 0;
    for (const g of this.gamesAll()) {
      const a = this.analysisOf(g.id);
      if (!a || !a.moves) continue;
      games++;
      a.moves.forEach((m, i) => { if (m.tag && (i % 2 === 0) === !!g.me_white && ["mistake", "blunder", "miss"].includes(m.cls)) n[m.tag] = (n[m.tag] || 0) + 1; });
    }
    return (this._cache.tagCount = { n, games });
  }
  // ---------- Merksaetze (js/merksatz.js) ----------
  rulesAll() {
    const out = [];
    for (const [k, v] of this.store.m.meta) if (k.startsWith("rule|") && v && !v.del) out.push(v);
    return out.sort((a, b) => b.t0 - a.t0);
  }
  themesAt(g, ply) {
    const th = this.themesOf(g), e = th && th.errors.find(x => x.ply === ply);
    return merksatz.sortThemes(e ? e.themes : []);
  }
  // Partieanalyse: der eine Hauptfehler (Wendepunkt bzw. groesster Patzer), sein Merksatz und passende fruehere
  addMain(g, src) {
    const t = g.why && g.why.turn;
    g.main = null; g.rule = null;
    if (!t) return;
    const ids = this.themesAt(src, t.ply), rules = this.rulesAll(), mine = merksatz.ruleOf(rules, g.id);
    g.main = { ply: t.ply, san: t.san, themes: ids.map(id => ({ id, name: merksatz.themeName(id) })),
      same: rules.filter(r => r !== mine && ids.includes(r.theme)).slice(0, 3).map(r => ({ id: r.id, text: r.text, n: r.games.length })) };
    g.rule = mine && { id: mine.id, text: mine.text, theme: mine.theme, n: mine.games.length };
  }
  putRule(r) { return this.store.put("meta", "rule|" + r.id, r, { sync: "rule" }); }
  ruleById(id) { const r = this.store.meta("rule|" + id); if (!r || r.del) throw new Error("Merksatz nicht gefunden"); return r; }
  mainOf(gid) {
    const g = this.store.get("games", gid), a = g && this.analysisOf(gid), w = a && whyGame(g, a, this.themesOf(g));
    if (!w || !w.turn) throw new Error("Zu dieser Partie gibt es keinen Hauptfehler");
    return { gid, ply: w.turn.ply, san: w.turn.san };
  }
  // Merksatz zur Partie schreiben oder aendern
  async rule_save(gid, text, theme) {
    const old = merksatz.ruleOf(this.rulesAll(), gid), t = now();
    await this.putRule(old ? merksatz.edit(old, text, theme, t) : merksatz.create(uid(), text, theme, this.mainOf(gid), t));
    return this.ruleState(gid);
  }
  // "Passt wieder": die Partie gehoert zu einem frueheren Merksatz
  async rule_same(gid, id) {
    const t = now(), r = this.ruleById(id), game = this.mainOf(gid), old = merksatz.ruleOf(this.rulesAll(), gid);
    if (old && old.id !== id) await this.putRule(merksatz.dropGame(old, gid, t));
    await this.putRule(merksatz.addGame(r, game, t));
    return this.ruleState(gid);
  }
  ruleState(gid) { const g = this.game(gid); return { rule: g.rule, main: g.main }; }
  async rule_del(id) { const r = this.ruleById(id); await this.putRule({ ...r, del: 1, ts: now() }); return { ok: true }; }
  async rule_rate(id, ok) {
    const { rule, days } = merksatz.rate(this.ruleById(id), ok, now());
    await this.putRule(rule);
    return { days };
  }
  // Alle Merksaetze mit Wirkung (Partien seither), Stellung des letzten Hauptfehlers und dem haeufigsten Muster
  rules() {
    const t = now(), all = this.rulesAll();
    const later = all.length ? this.themed().map(([gid, th]) => ({ t: this.store.get("games", gid).end_time, themes: new Set(th.errors.filter(e => e.me).flatMap(e => e.themes)) })) : [];
    const list = all.map(r => {
      const at = [...r.games].sort((a, b) => b.ts - a.ts).find(x => this.store.has("games", x.gid));
      const g = at && this.store.get("games", at.gid), a = g && this.analysisOf(g.id), m = a && a.moves[at.ply - 1];
      return { id: r.id, text: r.text, theme: r.theme, name: merksatz.themeName(r.theme), n: r.games.length, t0: r.t0, due: r.due <= t, next: r.due, since: merksatz.since(r, later),
        pos: g ? { gid: g.id, ply: at.ply, san: at.san, moves: g.moves.slice(0, at.ply - 1), uci: g.moves[at.ply - 1], best: m ? m.best || null : null, best_san: m ? m.best_san || "" : "",
          color: g.me_white ? "w" : "b", opponent: g.me_white ? g.black : g.white } : null };
    });
    const top = merksatz.topPattern(all);
    return { list, top: top && { ...top, name: merksatz.themeName(top.theme) } };
  }
  // Tagesplan: frische Partien (seit gestern) mit Hauptfehler ohne Merksatz, heute geschriebene und abgefragte
  rulesToday(day) {
    const rules = this.rulesAll(), t = now(), open = [];
    for (const g of this.gamesAll().filter(g => g.end_time >= merksatz.dayStart(day, -1) && g.time_class !== "bullet").sort((a, b) => b.end_time - a.end_time)) {
      const a = this.analysisOf(g.id);
      if (!a || merksatz.ruleOf(rules, g.id)) continue;
      try { const w = whyGame(g, a, this.themesOf(g)); if (w && w.turn) open.push(g.id); } catch (e) { console.error("Hauptfehler", g.id, e); }
    }
    return { main: { open: open.length, gid: open[0] || null, done: rules.reduce((n, r) => n + r.games.filter(x => x.ts >= day).length, 0) },
      rules: { due: rules.filter(r => r.due <= t).length, done: rules.filter(r => r.last >= day).length } };
  }
  // Eigener Grund fuer den Wendepunkt (optional, pro Partie); r = null loescht
  // d (nur bei "seen"): was genau uebersehen wurde, { k, by?, of? } (whylost.DETAILS/PIECES)
  async why_reason(gid, r, d = null) {
    if (r !== null && !REASONS.some(x => x[0] === r)) throw new Error("reason");
    const det = r === "seen" ? cleanDetail(d) : null;
    await this.store.put("meta", "why|" + gid, det ? { r, d: det, ts: Date.now() } : { r, ts: Date.now() }, { sync: "why" });
    return { ok: true };
  }
  why_stats() {
    const c = Object.fromEntries(REASONS.map(([k]) => [k, 0]));
    let n = 0;
    const det = {};
    for (const [k, v] of this.store.m.meta) if (k.startsWith("why|") && v && v.r in c) {
      c[v.r]++; n++;
      const dn = v.r === "seen" ? detailName(v.d) : null;
      if (dn) det[dn] = (det[dn] || 0) + 1;
    }
    return { n, list: REASONS.map(([k, name]) => ({ id: k, name, count: c[k] })), details: Object.entries(det).map(([name, count]) => ({ name, count })) };
  }
  async save(d) {
    const b = replay(d.moves), white = d.color === "w", lv = bots.BY_ID[+d.level];
    const over = outcome(b), result = over ? over.result : d.result;
    if (!["1-0", "0-1", "1/2-1/2"].includes(result)) throw new Error("result");
    const bot = `Bot ${lv.name}`, gid = uid(), me = userName();
    const g = { id: gid, source: "bot", end_time: now(), time_class: "bot", white: white ? me : bot, black: white ? bot : me,
      white_elo: white ? null : lv.id, black_elo: white ? lv.id : null, result, me_white: white ? 1 : 0, opening: "",
      moves: d.moves, pgn: "", url: "", tests: d.tests && d.tests.length ? d.tests : null, term: over ? over.reason : String(d.reason || "").slice(0, 80) };
    await this.store.put("games", gid, g, { sync: "botgames" });
    this.bump();
    this.enqueue(gid, true);
    return { id: gid };
  }

  async call(path, body) {
    const u = new URL(path, "http://x/"), q = Object.fromEntries(u.searchParams), p = u.pathname.slice(1);
    const d = body || {};
    if (NEEDS_BASE.has(p) || (p === "puzzle" && !q.id) || (p === "bot" && d.trainer)) await this.ready();
    if (p === "tactics") await this.ready("tacf");
    switch (p) {
      case "status": return this.status();
      case "games": return this.games();
      case "brilliants": return this.brilliants();
      case "profile": return this.profile();
      case "why_stats": return this.why_stats();
      case "konto": return this.lernkonto();
      case "rules": return this.rules();
      case "today": return this.today(q.target, (q.done || "").split(",").filter(Boolean));
      case "conv": return this.conv_next(q.skip || "", q.id || "");
      case "tactics": return this.tactic_stats(q.tc || "");
      case "collapse": return this.collapse();
      case "progress": return this.history();
      case "opening_lesson": return this.openingLesson(q.color || "w", q.family || "");
      case "openings": return this.openings(["rapid", "blitz", "bullet", "daily"].includes(q.tc) ? q.tc : "");
      case "goal": return this.goal(q.target, q.tc || "rapid");
      case "puzzle": return (q.id ? this.puzzle(q.id) : this.next_puzzle(q.theme || "", q.skip || "")) || { none: true };
      case "levels": return bots.LEVELS.map(l => ({ id: l.id, name: l.name }));
      case "game": { const g = this.game(q.id || ""); if (!g) throw new Error("Partie nicht gefunden"); return g; }
      case "sync": this.start_sync(); return this.status();
      case "best": return this.best(q.id || "", q.ply);
      case "ki": return this.kiText(q.id || "", q.i, q.make !== "0", q.retry === "1");
      case "ki_game": return this.kiGame(q.id || "");
      case "ki_all": return this.kiAll(String(d.id || ""));
      case "ki_cost": return this.kiCost();
      case "ki_test": return this.kiTest(d.key);
      case "position": return position(replay(d.moves));
      // Variante Zug fuer Zug (Animation in der Partieanalyse): Stellung nach jedem Zug, bricht beim ersten illegalen Zug ab
      case "line": {
        const b = replay(d.moves), out = [];
        for (const u of (Array.isArray(d.line) ? d.line : []).slice(0, 24)) {
          const mv = Move.from_uci(String(u));
          if (!b.is_legal(mv)) break;
          const san = analysis.san_de(b, mv);
          b.push(mv);
          out.push({ uci: mv.uci(), san, fen: b.board_fen(), turn: b.turn ? "w" : "b", check: b.is_check(), over: outcome(b) });
        }
        return out;
      }
      case "bot": {
        const b = replay(d.moves);
        if (outcome(b)) return position(b);
        const clock = d.clock ? Object.fromEntries(["left", "inc", "base"].map(k => [k, Math.max(0, +d.clock[k])])) : null;
        const w = d.trainer ? weakness.focusWeights(weakness.weights(this.profile()), d.focus) : null;
        const r = await trainer.turn(this.bot, b, +d.level, clock, w, d.test || null,
          !!d.hidden && b.move_stack.length >= +d.hidden, d.premove || null, !!d.ponder);
        const mv = r.move; delete r.move;
        b.push(mv);
        return { ...position(b), ...r };
      }
      case "lanes": this.lanesSet(d.n); return this.lanesInfo();
      case "auto_bg": this.autoBgSet(!!d.on); return this.status();
      case "auto": this.autoSet(!!d.on); return this.status();
      case "try": return this.attempt(replay(d.moves), d.uci, d.best, Math.min(+(d.limit ?? 0.04), 0.2), d.played_uci || null,
        { find: d.avoid === false, step: Math.max(1, Math.min(regeln.PUZZLE_MAX_STEPS, +d.step || 1)) });
      case "conv_line": return this.conv_line(d.moves);
      case "conv_review": return this.conv_review(d.moves, +d.start, d.id || "");
      case "conv_result": return this.conv_result(String(d.id), d.result, d.plies || 0);
      case "rate": return this.rate(d.id, !!d.ok, d);
      case "why_reason": return this.why_reason(String(d.id), d.r ?? null, d.d ?? null);
      case "rule_save": return this.rule_save(String(d.id), d.text, d.theme || "");
      case "rule_same": return this.rule_same(String(d.id), String(d.rule));
      case "rule_del": return this.rule_del(String(d.rule));
      case "rule_rate": return this.rule_rate(String(d.rule), !!d.ok);
      case "save": return this.save(d);
      case "import_pgn": return this.import_pgn(d.text, d.side);
      case "import_lichess": return this.import_lichess(d.user, d.max);
      case "export_pgn": return this.export_pgn(Array.isArray(d.ids) ? d.ids.map(String) : null);
      case "lesson_done": return this.lesson_done(String(d.id), d.steps, d.hints);
    }
    throw new Error("not found: " + p);
  }
}
