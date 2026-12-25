// Lernkonto je Thema: fuehrt alle Belege zu einem Schachthema zusammen und schaetzt, wie sicher du es beherrschst.
// Reine Funktionen ohne Browser, Engine oder Speicher (testbar mit node tests/konto.mjs).
//
// Eingang (backend.lernkontoDaten baut ihn; nach der gemeinsamen Erkennung aus Phase C wird nur diese Quelle getauscht):
//   partien:   [{ gid, t, opp, url?, errors: [{ ply, themes: [...], loss, attack }] }]   eigene Fehler, aelteste zuerst
//   aufgaben:  [{ ts, ok, themes: [...] }]               Aufgaben-Versuche
//   tests:     [{ ts, theme, verdict: "pass"|"fail" }]  Bot-Tests (Trainer)
//   lektionen: [{ id, title, ts|null, themes: [...] }]   erledigte Lektionen
//   gruende:   [{ gid, r, d }]                             eigene Gruende zum Wendepunkt bzw. groessten Fehler (why|gid)
//   konv:      { partien: [{ t, gid, thrown }], log: [{ ts, result }], fehler: [{ ts, tags: [...] }] }
//   themen:    { id: [Name, Standard-Tipp] }               weakness.THEMES (+ "conv")
//   gruendeNamen: { r: Name }
//
// Ausgang: { themes: [{ id, name, tip, score, level, recurring, evidence, trend, ...Details }] }
//   score 0–100 (hoeher = besser) oder null; level "schwach" | "unsicher" | "gefestigt" | "unbekannt";
//   recurring = wiederkehrende Schwaeche (nicht nur ein einmaliger Fehler); trend -1 schlechter, 0, 1 besser.

export const KONTO_VERSION = 1;
export const CONV = ["Gewinn verwerten", "Steht es klar auf Gewinn: Tausche Figuren, sichere deinen König und schalte vor jedem Zug die Drohungen des Gegners aus."];

const DAY = 86400;
export const N_GAMES = 20;        // Fenster fuer den Beherrschungswert aus Partien
export const MIN_GAMES = 5;       // darunter: zu wenig Daten aus Partien
const N_PUZZLES = 20, MIN_PUZZLES = 3, MIN_TESTS = 2;
const W = { games: 0.6, puzzles: 0.25, tests: 0.15 };
const BLOCK_GAP = 3 * DAY, BLOCK_MIN_PUZZLES = 8, BLOCK_WIN = 10, BLOCK_MIN_AFTER = 5;

const round = x => Math.round(x);
const r2 = x => Math.round(x * 100) / 100;

// Beherrschung aus Partien: Anteil der Partien, in denen das Thema als Fehler vorkam (p) -> 100 * (1 - p)^2.
// 1 von 20 Partien -> 90, 3 von 20 -> 72, 6 von 20 -> 49, jede zweite -> 25.
export const gameScore = p => 100 * (1 - p) ** 2;
export function level(score) {
  if (score == null) return "unbekannt";
  return score < 50 ? "schwach" : score < 75 ? "unsicher" : "gefestigt";
}
// Wiederkehrend: in mindestens 3 der letzten 20 Partien oder in 2 der letzten 10.
export function isRecurring(hitsFlags) {
  const last20 = hitsFlags.slice(-N_GAMES), last10 = hitsFlags.slice(-10);
  return last20.filter(Boolean).length >= 3 || last10.filter(Boolean).length >= 2;
}

// Trainingsbloecke: Trainingsaktionen eines Themas, die hoechstens 3 Tage auseinander liegen.
// Ein Block zaehlt ab 8 Aufgaben oder mit einer Lektion oder mit 2 Bot-Tests.
export function blocks(events) {
  const ev = [...events].sort((a, b) => a.ts - b.ts), out = [];
  let cur = null;
  for (const e of ev) {
    if (!cur || e.ts - cur.end > BLOCK_GAP) { cur = { start: e.ts, end: e.ts, puzzles: 0, ok: 0, lessons: 0, tests: 0 }; out.push(cur); }
    cur.end = e.ts;
    if (e.kind === "puzzle") { cur.puzzles++; cur.ok += e.ok ? 1 : 0; }
    else if (e.kind === "lesson") cur.lessons++;
    else if (e.kind === "test") cur.tests++;
  }
  return out.filter(b => b.puzzles >= BLOCK_MIN_PUZZLES || b.lessons > 0 || b.tests >= 2);
}
// Wirkung eines Blocks: Fehler pro Partie in den 10 Partien davor gegen bis zu 10 Partien danach.
export function blockEffect(b, games) {
  const before = games.filter(g => g.t < b.start).slice(-BLOCK_WIN), after = games.filter(g => g.t > b.end).slice(0, BLOCK_WIN);
  const rate = gs => gs.length ? gs.reduce((s, g) => s + g.n, 0) / gs.length : null;
  const out = { start: b.start, end: b.end, puzzles: b.puzzles, ok: b.ok, lessons: b.lessons, tests: b.tests,
    before_n: before.length, after_n: after.length, before: rate(before), after: rate(after), verdict: "offen" };
  if (before.length < BLOCK_MIN_AFTER) out.verdict = "zu wenig Partien davor";
  else if (after.length < BLOCK_MIN_AFTER) out.verdict = `noch ${BLOCK_MIN_AFTER - after.length} Partien abwarten`;
  else {
    const d = out.after - out.before;
    out.verdict = Math.abs(d) < 0.1 && Math.abs(d) <= 0.25 * Math.max(out.before, 0.1) ? "keine klare Änderung" : d < 0 ? "weniger Fehler" : "mehr Fehler";
  }
  if (out.before != null) out.before = r2(out.before);
  if (out.after != null) out.after = r2(out.after);
  return out;
}

const fmtDay = ts => { const d = new Date(ts * 1000); return `${d.getDate()}.${d.getMonth() + 1}.`; };
const pct = x => Math.round(x * 100) + " %";

// Persoenliche Tipps aus der eigenen Fehlerhistorie (Regeln, kein Sprachmodell)
function tips(id, hits, games, puzzles, reasons, gruendeNamen, blocksOut, details = []) {
  const out = [];
  const errs = hits.flatMap(g => g.errs.map(e => ({ ...e, g })));
  if (errs.length) {
    const last = errs.at(-1);
    out.push({ text: `Zuletzt am ${fmtDay(last.g.t)} gegen ${last.g.opp || "?"}, Zug ${Math.ceil(last.ply / 2)}.`, gid: last.g.gid, ply: last.ply });
  }
  // Phase H9: Bei "Dauerhafte Schwaechen" steht dabei, welche es waren (Befund der Erklaerung)
  if (id === "strat") {
    const c = {};
    for (const e of errs) if (e.strat) c[e.strat] = (c[e.strat] || 0) + 1;
    const l = Object.entries(c).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
    if (l.length) out.push({ text: `Welche Schwächen: ${l.map(([t, n]) => `${t} ${n}-mal`).join(", ")}. Die Erklärung im Zug zeigt jeweils die Variante und den Plan dagegen.` });
  }
  if (errs.length >= 4) {
    const n = errs.length;
    if (id !== "opening" && id !== "endgame") {
      const open = errs.filter(e => e.themes.includes("opening")).length, end = errs.filter(e => e.themes.includes("endgame")).length;
      if (open / n >= 0.5) out.push({ text: `${pct(open / n)} dieser Fehler passieren in der Eröffnung. Dort lohnt sich die Prüfung am meisten.` });
      else if (end / n >= 0.5) out.push({ text: `${pct(end / n)} dieser Fehler passieren im Endspiel. Dort lohnt sich die Prüfung am meisten.` });
    }
    if (id !== "time") {
      const tn = errs.filter(e => e.themes.includes("time")).length;
      if (tn / n >= 0.3) out.push({ text: `${pct(tn / n)} davon in Zeitnot. Spar früher Zeit, dann bleibt sie für solche Stellungen.` });
    }
    const att = errs.filter(e => e.attack).length;
    if (att / n >= 0.6) out.push({ text: `Bei ${pct(att / n)} dieser Fehler warst du gerade selbst am Angreifen oder Schlagen. Vor jedem Angriffszug kurz auf deine eigene Stellung schauen.` });
    else if (att / n <= 0.25) out.push({ text: `Meist passiert es in ruhigen Stellungen (nur ${pct(att / n)} bei eigenen Angriffen). Auch bei ruhigen Zügen die Gegnerzüge prüfen.` });
    const big = errs.filter(e => e.loss >= 0.3).length;
    if (big / n >= 0.5) out.push({ text: `${pct(big / n)} dieser Fehler waren Patzer, die mehr als 30 % Gewinnchance kosteten.` });
  }
  if (reasons.length >= 2) {
    const c = {};
    for (const r of reasons) c[r] = (c[r] || 0) + 1;
    const [r, n] = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
    if (n >= 2) out.push({ text: `In Partien mit diesem Fehler hast du ${n}-mal „${gruendeNamen[r] || r}“ als Grund angeklickt.` });
    const cd = {};
    for (const d of details) if (d) cd[d] = (cd[d] || 0) + 1;
    const td = Object.entries(cd).sort((a, b) => b[1] - a[1])[0];
    if (td && td[1] >= 2) out.push({ text: `Genauer übersehen: ${td[1]}-mal „${td[0]}“.${/schlägt|schlagen/.test(td[0]) ? " Vor dem Loslassen prüfen: Was kann der Gegner danach schlagen, mit jeder Figur, auch mit Läufern über die lange Diagonale?" : ""}` });
  }
  const pz = puzzles.slice(-N_PUZZLES);
  if (pz.length >= 5) {
    const bad = pz.filter(x => !x.ok).length;
    if (bad / pz.length >= 0.4) out.push({ text: `In den Aufgaben dazu lagst du ${bad}-mal von ${pz.length} daneben. Lass dir mehr Zeit und prüf die Antwort des Gegners.` });
    else if (bad / pz.length <= 0.15 && hits.length && games.length >= MIN_GAMES && hits.slice(-3).some(h => h.t > (pz.at(-1).ts - 30 * DAY)))
      out.push({ text: "In den Aufgaben findest du es fast immer, in Partien passiert es trotzdem. Übertrag die Prüfung in die Partie: vor jedem Zug kurz das Muster abfragen." });
  }
  const done = blocksOut.filter(b => b.verdict === "weniger Fehler" || b.verdict === "mehr Fehler").at(-1);
  if (done) out.push({ text: done.verdict === "weniger Fehler"
    ? `Training wirkt: nach dem Block ab ${fmtDay(done.start)} ${String(done.after).replace(".", ",")} statt ${String(done.before).replace(".", ",")} Fehler pro Partie.`
    : `Nach dem Block ab ${fmtDay(done.start)} sind es nicht weniger Fehler geworden (${String(done.after).replace(".", ",")} statt ${String(done.before).replace(".", ",")}). Probier eine andere Übungsart, z. B. die Lektion oder Bot-Tests.` });
  return out.slice(0, 5);
}

// Verlauf: Beherrschung aus Partien in gleitenden Fenstern zu 10 Partien (Schritt 5)
function history(flags, games) {
  const pts = [];
  for (let end = 10; end <= flags.length; end += 5) {
    const w = flags.slice(end - 10, end), p = w.filter(Boolean).length / w.length;
    pts.push([games[end - 1].t, round(gameScore(p))]);
  }
  if (flags.length >= 10 && (flags.length - 10) % 5) {
    const w = flags.slice(-10), p = w.filter(Boolean).length / w.length;
    pts.push([games.at(-1).t, round(gameScore(p))]);
  }
  return pts;
}

function combine(parts) {
  const have = parts.filter(p => p.score != null);
  if (!have.length) return null;
  const w = have.reduce((s, p) => s + p.w, 0);
  return round(have.reduce((s, p) => s + p.score * p.w, 0) / w);
}

// D3: Tipp und Zeit der letzten Aufgaben (nur Eintraege, die das schon speichern). sec = Median in Sekunden.
export function puzzleDetails(pz) {
  const secs = pz.map(x => x.sec).filter(x => typeof x === "number").sort((a, b) => a - b);
  const out = { hint: pz.filter(x => x.hint).length };
  if (secs.length) out.sec = secs[secs.length >> 1];
  return out;
}
// D5: Lektion mit den Fehlern des letzten Durchgangs (falls gespeichert)
const lessonOut = l => ({ id: l.id, title: l.title, ts: l.ts, ...(l.errors != null ? { errors: l.errors, runs: l.runs } : {}) });

function themeAccount(id, name, tip, inp) {
  const games = inp.partien;
  const per = games.map(g => {
    const errs = g.errors.filter(e => e.themes.includes(id));
    return { gid: g.gid, t: g.t, opp: g.opp, n: errs.length, errs };
  });
  const flags = per.map(g => g.n > 0), hits = per.filter(g => g.n > 0);
  const win20 = flags.slice(-N_GAMES), p = win20.length ? win20.filter(Boolean).length / win20.length : 0;
  const gScore = games.length >= MIN_GAMES ? gameScore(p) : null;
  const puzzles = inp.aufgaben.filter(a => a.themes.includes(id));
  const pz = puzzles.slice(-N_PUZZLES), pOk = pz.filter(x => x.ok).length;
  const pScore = pz.length >= MIN_PUZZLES ? 100 * (pOk + 2) / (pz.length + 4) : null;
  const tests = inp.tests.filter(x => x.theme === id), tPass = tests.filter(x => x.verdict === "pass").length;
  const tScore = tests.length >= MIN_TESTS ? 100 * (tPass + 1) / (tests.length + 2) : null;
  const lessons = inp.lektionen.filter(l => l.themes.includes(id));
  let score = combine([{ score: gScore, w: W.games }, { score: pScore, w: W.puzzles }, { score: tScore, w: W.tests }]);
  if (gScore == null && pz.length < 5) score = null;
  const recurring = isRecurring(flags);
  let trend = 0;
  if (flags.length >= 15) {
    const a = flags.slice(-10).filter(Boolean).length / 10, bw = flags.slice(-20, -10), b = bw.filter(Boolean).length / bw.length;
    if (Math.abs(a - b) >= 0.1) trend = a < b ? 1 : -1;
  }
  const events = [...puzzles.map(x => ({ ts: x.ts, kind: "puzzle", ok: x.ok })), ...tests.map(x => ({ ts: x.ts, kind: "test" })),
    ...lessons.filter(l => l.ts).map(l => ({ ts: l.ts, kind: "lesson" }))];
  const blocksOut = blocks(events).map(b => blockEffect(b, per));
  const hitIds = new Set(hits.map(h => h.gid));
  const reasons = inp.gruende.filter(r => hitIds.has(r.gid)).map(r => r.r);
  const reasonDetails = inp.gruende.filter(r => hitIds.has(r.gid) && r.d).map(r => r.d);
  const errCount = hits.reduce((s, h) => s + h.n, 0);
  return {
    id, name, tip, score, level: level(score), recurring, trend,
    evidence: errCount + puzzles.length + tests.length,
    once: !recurring && win20.filter(Boolean).length === 1,
    sources: {
      games: { n: games.length, window: win20.length, hits: win20.filter(Boolean).length, errors: errCount, score: gScore == null ? null : round(gScore) },
      puzzles: { n: puzzles.length, recent: pz.length, ok: pOk, score: pScore == null ? null : round(pScore), ...puzzleDetails(pz) },
      tests: { n: tests.length, pass: tPass, score: tScore == null ? null : round(tScore) },
      lessons: lessons.map(lessonOut),
      reasons: reasons.length,
    },
    history: history(flags, games),
    blocks: blocksOut,
    tips: tips(id, hits, games, puzzles, reasons, inp.gruendeNamen || {}, blocksOut, reasonDetails),
    examples: hits.slice(-3).reverse().map(h => ({ id: h.gid, ply: h.errs[0].ply, t: h.t })),
  };
}

// Eigenes Thema "Gewinn verwerten": Partien mit klarer Gewinnstellung (verspielt ja/nein) + Konvertieren-Uebungen
function convAccount(inp) {
  const k = inp.konv || { partien: [], log: [], fehler: [] };
  const games = k.partien, flags = games.map(g => !!g.thrown);
  const win20 = flags.slice(-N_GAMES), p = win20.length ? win20.filter(Boolean).length / win20.length : 0;
  const gScore = games.length >= MIN_GAMES ? gameScore(p) : null;
  const log = k.log.slice(-N_PUZZLES), won = log.filter(r => r.result === "win").length;
  const pScore = log.length >= MIN_PUZZLES ? 100 * (won + 2) / (log.length + 4) : null;
  const lessons = inp.lektionen.filter(l => l.themes.includes("conv"));
  let score = combine([{ score: gScore, w: W.games }, { score: pScore, w: W.puzzles }]);
  if (gScore == null && log.length < 5) score = null;
  let trend = 0;
  if (flags.length >= 10) {
    const h = Math.floor(flags.length / 2), a = flags.slice(h), b = flags.slice(0, h);
    const ra = a.filter(Boolean).length / a.length, rb = b.filter(Boolean).length / b.length;
    if (Math.abs(ra - rb) >= 0.15) trend = ra < rb ? 1 : -1;
  }
  const tips = [];
  const lastThrown = games.filter(g => g.thrown).at(-1);
  if (lastThrown) tips.push({ text: `Zuletzt am ${fmtDay(lastThrown.t)} eine Gewinnstellung nicht gewonnen.`, gid: lastThrown.gid, ply: lastThrown.ply || 0 });
  const tags = {};
  for (const f of k.fehler) for (const t of f.tags) tags[t] = (tags[t] || 0) + 1;
  const top = Object.entries(tags).sort((a, b) => b[1] - a[1]).slice(0, 2);
  if (top.length && top[0][1] >= 2) tips.push({ text: `Beim Verwerten passiert dir am häufigsten: ${top.map(([t, n]) => `${t} (${n}×)`).join(", ")}.` });
  if (log.length >= 5 && won / log.length < 0.5) tips.push({ text: `In den Konvertieren-Übungen hast du ${won} von ${log.length} gewonnen. Spiel sie langsamer, mit Plan: erst sichern, dann tauschen.` });
  const events = [...k.log.map(r => ({ ts: r.ts, kind: "puzzle", ok: r.result === "win" })), ...lessons.filter(l => l.ts).map(l => ({ ts: l.ts, kind: "lesson" }))];
  const per = games.map(g => ({ t: g.t, n: g.thrown ? 1 : 0 }));
  const blocksOut = blocks(events).map(b => blockEffect(b, per));
  return {
    id: "conv", name: CONV[0], tip: CONV[1], score, level: level(score), recurring: isRecurring(flags), trend,
    evidence: games.length + k.log.length, once: !isRecurring(flags) && win20.filter(Boolean).length === 1,
    sources: {
      games: { n: games.length, window: win20.length, hits: win20.filter(Boolean).length, errors: flags.filter(Boolean).length, score: gScore == null ? null : round(gScore), winning: true },
      puzzles: { n: k.log.length, recent: log.length, ok: won, score: pScore == null ? null : round(pScore), conv: true },
      tests: { n: 0, pass: 0, score: null },
      lessons: lessons.map(lessonOut),
      reasons: 0, convErrors: k.fehler.reduce((s, f) => s + f.tags.length, 0),
    },
    history: history(flags, games), blocks: blocksOut, tips,
    examples: games.filter(g => g.thrown).slice(-3).reverse().map(g => ({ id: g.gid, ply: g.ply || 0, t: g.t })),
  };
}

export function account(inp) {
  const themes = Object.entries(inp.themen).map(([id, [name, tip]]) => themeAccount(id, name, tip, inp));
  themes.push(convAccount(inp));
  // Reihenfolge: wiederkehrende Schwaechen zuerst, dann nach Beherrschung (unbekannt ans Ende)
  const key = t => (t.score == null ? 1000 : t.score) - (t.recurring ? 200 : 0);
  themes.sort((a, b) => key(a) - key(b));
  return { v: KONTO_VERSION, games: inp.partien.length, themes };
}
