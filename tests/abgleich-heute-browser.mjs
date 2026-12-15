// Browser-Test: Tagesplan "Heute" zwischen zwei Geraeten (Laptop erledigt, Handy zeigt es). Nachgebauter Supabase-Server
// im Speicher (wie kompakt-browser.mjs). Prueft auch: Netzfehler beim Erneuern der Anmeldung meldet nicht ab,
// echte Ablehnung zeigt einen Hinweis auf der Startseite, verdeckte App sendet sofort.
// Aufruf: node tests/abgleich-heute-browser.mjs   (Playwright + Chromium, Daten: tests/kompakt-partien.json)
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");

const here = path.dirname(fileURLToPath(import.meta.url)), NEW = path.join(here, "..");
const data = JSON.parse(fs.readFileSync(path.join(here, "kompakt-partien.json"), "utf8"));
const games = data.map((g, k) => ({ id: g.id, source: "chess.com", end_time: 1765000000 + k, time_class: "rapid", white: "A", black: "B",
  white_elo: 800, black_elo: 800, result: "1-0", me_white: g.me_white, opening: "", moves: g.moves, pgn: "", url: "" }));
const MIME = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json", ".svg": "image/svg+xml", ".webmanifest": "application/json" };
function serve(root) {
  return new Promise(res => {
    const s = http.createServer((q, r) => {
      const f = path.join(root, decodeURIComponent(new URL(q.url, "http://x").pathname));
      if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r);
    });
    s.listen(0, () => res(s));
  });
}

// --- nachgebauter Supabase-Server (Tabelle items) ---
const table = new Map();
let clock = 0;
const stamp = () => new Date(Date.UTC(2026, 11, 13, 8, 0, 0) + clock++).toISOString().replace("Z", "000+00:00");
const quoted = s => [...s.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(m => m[1].replace(/\\(.)/g, "$1"));
const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
let auth = "ok";   // Verhalten von /auth/v1/token: ok | net (Netzfehler) | reject (Server lehnt ab)
async function supabase(route) {
  const req = route.request(), u = new URL(req.url()), p = u.searchParams, m = req.method();
  if (u.pathname.startsWith("/auth/v1/token")) {
    if (auth === "net") return route.abort("internetdisconnected");
    if (auth === "reject") return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error_description: "Invalid Refresh Token" }) });
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ access_token: "t2", refresh_token: "r2", expires_in: 3600, user: { id: "00000000-0000-0000-0000-000000000001", email: "test@example.org" } }) });
  }
  if (!u.pathname.startsWith("/rest/v1/items")) return route.fulfill({ status: 404, body: "{}" });
  if (m === "POST") {
    const t = stamp();
    for (const r of JSON.parse(req.postData())) table.set(r.kind + "|" + r.id, { kind: r.kind, id: r.id, data: r.data, updated_at: t });
    return route.fulfill({ status: 201, body: "" });
  }
  if (m === "DELETE") {
    const kind = p.get("kind").slice(3), ids = quoted(p.get("id"));
    for (const id of ids) table.delete(kind + "|" + id);
    return route.fulfill({ status: 204, body: "" });
  }
  let rows = [...table.values()].sort((a, b) => cmp(a.updated_at, b.updated_at) || cmp(a.kind, b.kind) || cmp(a.id, b.id));
  if (p.get("or")) {
    const [t, , k, , , i] = quoted(p.get("or"));
    rows = rows.filter(r => cmp(r.updated_at, t) > 0 || (r.updated_at === t && (cmp(r.kind, k) > 0 || (r.kind === k && cmp(r.id, i) > 0))));
  } else if (p.get("updated_at")) rows = rows.filter(r => r.updated_at >= p.get("updated_at").slice(4));
  const off = +(p.get("offset") || 0), lim = +(p.get("limit") || 1e9);
  return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rows.slice(off, off + lim)) });
}

const browser = await chromium.launch();
const server = await serve(NEW);
let fail = 0;
const ok = (c, msg) => { console.log((c ? "ok    " : "FEHLER ") + msg); if (!c) fail++; };
async function device(name) {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  await ctx.route("https://test.supabase.co/**", supabase);
  await ctx.route("https://api.chess.com/**", r => r.abort());
  await ctx.addInitScript(() => {
    if (localStorage.getItem("syncConfig")) return;
    localStorage.setItem("syncConfig", JSON.stringify({ url: "https://test.supabase.co", key: "k".repeat(40) }));
    localStorage.setItem("syncSession", JSON.stringify({ access: "t", refresh: "r", exp: 9e9, user: "00000000-0000-0000-0000-000000000001", email: "test@example.org" }));
    localStorage.setItem("chesscomUser", "A");
  });
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/index.html`);
  await page.waitForFunction(() => window.BACKEND && window.SYNC && typeof setView === "function", null, { timeout: 60000 });
  const d = { page, errors, name, ctx, run: (f, arg) => page.evaluate(f, arg) };
  d.sync = () => page.evaluate(async () => { for (let k = 0; k < 4; k++) { while (SYNC.busy) await new Promise(r => setTimeout(r, 100)); await SYNC.run(); if (!BACKEND.store.m.outbox.size) break; } return SYNC.state + " " + SYNC.text; });
  d.plan = () => page.evaluate(() => { const T = BACKEND.today(1000, []); return { items: T.items.map(i => `${i.kind}:${i.theme || ""}:${i.n}/${i.of}`), today: T.today, pct: T.progress.pct }; });
  d.ui = () => page.evaluate(() => { const e = document.querySelector("#panel .plan"); return e ? e.innerText.replace(/\n/g, " | ") : ""; });
  return d;
}
const laptop = await device("Laptop"), handy = await device("Handy");
for (const d of [laptop, handy]) {
  await d.run(async ([gs, fx]) => { await BACKEND.store.putMany("games", gs.map(g => [g.id, g])); for (const g of fx) await BACKEND.store.put("analysis", g.id, g.analysis, { sync: null }); BACKEND.bump(); }, [games, data]);
  await d.sync();
}
ok(JSON.stringify(await laptop.plan()) === JSON.stringify(await handy.plan()), "vorher: beide Geräte zeigen denselben Plan");
await handy.run(() => setView("today"));
await handy.page.waitForSelector("#panel .plan");
ok(await handy.run(() => /abgeglichen/i.test(document.querySelector("#panel .synchint")?.innerText || "")), "Startseite zeigt, wann zuletzt abgeglichen wurde");

// Laptop: Aufgaben zu jedem Planthema, Lektion (erstes Mal), eine schon fruehere Lektion noch einmal, Konvertieren, Bot-Partie
await laptop.run(async () => {
  const T = BACKEND.today(1000, []), errs = [];
  for (const [gid, th] of BACKEND.themed()) for (const e of th.errors) if (e.me) errs.push([`${gid}:${e.ply}`, e.themes]);
  for (const it of T.items.filter(i => i.kind === "puzzles")) { let n = 0; for (const [pid, ths] of errs) if (n < 3 && (!it.theme || ths.includes(it.theme))) { try { await BACKEND.rate(pid, true); n++; } catch { /* keine Aufgabe */ } } }
  const L = T.items.find(i => i.kind === "lesson");
  if (L) await BACKEND.lesson_done(L.lesson, [0, 1], []);
  await BACKEND.store.put("conv_log", "c1", { id: "c1", cid: "x", ts: Date.now() / 1000, result: "win", plies: 9 });
  BACKEND.bump();
});
const lap = await laptop.plan();
ok(lap.today.puzzles > 0 && lap.today.lessons === 1 && lap.today.conv === 1, "Laptop zählt Aufgaben, Lektion und Konvertieren");
// App auf dem Laptop wird verdeckt (zugeklappt): sendet sofort, ohne auf den 3-s-Takt zu warten
await laptop.run(() => { Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
await laptop.page.waitForTimeout(1500);
ok(await laptop.run(() => BACKEND.store.m.outbox.size === 0), "verdeckte App hat alles sofort gesendet");
// Handy kommt in den Vordergrund (Token abgelaufen, Netz noch nicht da): darf NICHT abmelden
auth = "net";
await handy.run(() => { const s = JSON.parse(localStorage.getItem("syncSession")); s.exp = 0; localStorage.setItem("syncSession", JSON.stringify(s)); });
await handy.run(() => SYNC.run());
ok(await handy.run(() => !!SYNC.session()), "Netzfehler beim Erneuern der Anmeldung: Handy bleibt angemeldet");
ok(await handy.run(() => /fehlgeschlagen/.test(document.querySelector("#panel .synchint")?.innerText || "")), "Startseite zeigt den fehlgeschlagenen Abgleich");
auth = "ok";
await handy.run(() => document.dispatchEvent(new Event("visibilitychange")));
await handy.page.waitForTimeout(3000);
const han = await handy.plan();
ok(JSON.stringify(han) === JSON.stringify(lap), "Handy zeigt dasselbe Erledigte wie der Laptop " + JSON.stringify(han.today));
const ui = await handy.ui();
ok(ui.includes("✓") && ui === await (async () => { await laptop.run(() => setView("today")); await laptop.page.waitForSelector("#panel .plan"); return laptop.ui(); })(), "Handy-Startseite ist ohne Neuladen aktualisiert: " + ui.slice(0, 120));
// Lektion noch einmal (zweiter Durchgang) am naechsten Tag zaehlt heute auf beiden Geraeten
await laptop.run(async () => { for (const [k, v] of BACKEND.store.m.meta) if (k.startsWith("lesson|")) v.ts -= 86400; });
const before = (await laptop.plan()).today.lessons;
await laptop.run(async () => { const id = [...BACKEND.store.m.meta.keys()].find(k => k.startsWith("lesson|")).slice(7); await BACKEND.lesson_done(id, [0, 0], []); });
await laptop.sync(); await handy.sync();
ok(before === 1 && (await laptop.plan()).today.lessons === 1 && (await handy.plan()).today.lessons === 1, "wiederholte Lektion zählt heute (auch auf dem Handy)");
// Server lehnt die Anmeldung ab: abmelden und auf der Startseite sagen
auth = "reject";
await handy.run(() => { const s = JSON.parse(localStorage.getItem("syncSession")); s.exp = 0; localStorage.setItem("syncSession", JSON.stringify(s)); });
await handy.run(() => SYNC.run());
await handy.run(() => setView("today")); await handy.page.waitForTimeout(1500);
ok(await handy.run(() => !SYNC.session() && /nicht angemeldet/.test(document.querySelector("#panel")?.innerText || "")), "abgelehnte Anmeldung: Hinweis mit Anmelden-Knopf auf der Startseite");
for (const d of [laptop, handy]) ok(!d.errors.length, `${d.name}: keine Fehler im Browser ${d.errors.join(" | ")}`);
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "Alles richtig.");
process.exit(fail ? 1 : 0);
