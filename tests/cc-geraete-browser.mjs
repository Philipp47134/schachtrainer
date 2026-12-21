// Browser-Test (21.12.): chess.com-Partien kommen über Supabase auf jedes Gerät, ein chess.com-Fehler blockiert nichts,
// ein Monat, der nicht geladen werden konnte, wird beim nächsten Abruf nachgeholt (früher blieb er eine Lücke).
// Aufruf: node tests/cc-geraete-browser.mjs   (Playwright + Chromium, nachgebauter Supabase-Server und chess.com)
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");

const here = path.dirname(fileURLToPath(import.meta.url)), NEW = path.join(here, "..");
const MIME = { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json", ".svg": "image/svg+xml", ".webmanifest": "application/json" };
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
// ---- Supabase (wie in abgleich-erst-browser.mjs) ----
const URL_ = "https://semaenxhrwepixpetixq.supabase.co", USER = "00000000-0000-0000-0000-000000000001";
const table = new Map();
let clock = 0;
const stamp = () => new Date(Date.UTC(2026, 11, 21, 8, 0, 0) + clock++).toISOString().replace("Z", "000+00:00");
const quoted = s => [...s.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(m => m[1].replace(/\\(.)/g, "$1"));
const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
async function supabase(route) {
  const req = route.request(), u = new URL(req.url()), p = u.searchParams, m = req.method();
  if (!u.pathname.startsWith("/rest/v1/items")) return route.fulfill({ status: 404, body: "{}" });
  if (m === "POST") { const t = stamp(); for (const r of JSON.parse(req.postData())) table.set(r.kind + "|" + r.id, { kind: r.kind, id: r.id, data: r.data, updated_at: t }); return route.fulfill({ status: 201, body: "" }); }
  if (m === "DELETE") return route.fulfill({ status: 204, body: "" });
  let rows = [...table.values()].sort((a, b) => cmp(a.updated_at, b.updated_at) || cmp(a.kind, b.kind) || cmp(a.id, b.id));
  if (p.get("or")) { const [t, , k, , , i] = quoted(p.get("or")); rows = rows.filter(r => cmp(r.updated_at, t) > 0 || (r.updated_at === t && (cmp(r.kind, k) > 0 || (r.kind === k && cmp(r.id, i) > 0)))); }
  else if (p.get("updated_at")) rows = rows.filter(r => r.updated_at >= p.get("updated_at").slice(4));
  return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rows.slice(0, +(p.get("limit") || 1e9))) });
}
// ---- chess.com: drei Monate, je 2 Partien ----
const MONTHS = ["2026/10", "2026/11", "2026/12"], cc = { block: new Set(), calls: [] };
const ccGame = (mon, k) => {
  const end = Date.UTC(+mon.slice(0, 4), +mon.slice(5) - 1, 3 + k) / 1000;
  return { uuid: `cc-${mon.replace("/", "-")}-${k}`, url: "https://www.chess.com/game/live/" + k, end_time: end, time_class: "rapid", rules: "chess",
    white: { username: "A", rating: 800 }, black: { username: "B", rating: 810 },
    pgn: `[Event "Live Chess"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 ${k ? "4. d3" : "4. Ng5"} 1-0` };
};
async function chess(route) {
  const u = route.request().url();
  cc.calls.push(u.replace("https://api.chess.com/pub/player/a/games/", ""));
  if (cc.block.has("all") || [...cc.block].some(m => u.endsWith(m))) return route.abort();   // im Browser: "Failed to fetch"
  if (u.endsWith("/archives")) return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ archives: MONTHS.map(m => "https://api.chess.com/pub/player/a/games/" + m) }) });
  const mon = u.slice(-7);
  return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ games: [ccGame(mon, 0), ccGame(mon, 1)] }) });
}

const browser = await chromium.launch(), server = await serve(NEW);
let fail = 0;
const ok = (c, msg) => { console.log((c ? "ok    " : "FEHLER ") + msg); if (!c) fail++; };
const errors = [];
async function device() {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  await ctx.route(URL_ + "/**", supabase);
  await ctx.route("https://api.chess.com/**", chess);
  await ctx.addInitScript(([u]) => {
    if (!localStorage.getItem("chesscomUser")) localStorage.setItem("chesscomUser", "A");
    if (!localStorage.getItem("syncSession")) localStorage.setItem("syncSession", JSON.stringify({ access: "t", refresh: "r", exp: Date.now() / 1000 + 3600, user: u, email: "t@example.org" }));
  }, [USER]);
  const page = await ctx.newPage();
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/index.html`);
  await page.waitForFunction(() => window.BACKEND && window.SYNC && typeof setView === "function", null, { timeout: 60000 });
  return page;
}
const ccIds = p => p.evaluate(() => BACKEND.gamesAll().filter(g => g.source === "chess.com").map(g => g.id).sort());
const idle = p => p.waitForFunction(() => BACKEND.sync_state !== "running" && !SYNC.busy && !BACKEND.store.m.outbox.size && SYNC.state === "ok", null, { timeout: 30000 });

// Laptop: Oktober scheitert beim ersten Abruf
cc.block.add("2026/10");
const lap = await device();
await idle(lap);
ok((await ccIds(lap)).length === 4, "Laptop: 4 Partien (Oktober fehlt) " + (await ccIds(lap)).join(","));
ok(await lap.evaluate(() => /1 Monat von chess.com nicht geladen/.test(BACKEND.sync_text)), "Meldung nennt den fehlenden Monat: " + await lap.evaluate(() => BACKEND.sync_text));
cc.block.clear(); cc.calls.length = 0;
await lap.evaluate(() => BACKEND.start_sync());
await idle(lap);
ok((await ccIds(lap)).length === 6, "zweiter Abruf holt den Oktober nach (keine Lücke mehr)");
ok(!cc.calls.includes("2026/11") && cc.calls.includes("2026/10") && cc.calls.includes("2026/12"), "fertige Monate nicht erneut abgerufen: " + cc.calls.join(" "));
ok([...table.keys()].filter(k => k.startsWith("ccgames|")).length === 6, "alle 6 chess.com-Partien in Supabase");
ok([...table.values()].every(r => r.kind !== "ccgames" || (!r.data.themes && r.data.pgn)), "ohne berechnete Felder, mit PGN");

// PC: neues Gerät, chess.com komplett blockiert -> Partien kommen trotzdem aus Supabase
cc.block.add("all");
const pc = await device();
await pc.waitForFunction(() => BACKEND.gamesAll().filter(g => g.source === "chess.com").length === 6, null, { timeout: 30000 });
ok(true, "PC: alle 6 Partien aus Supabase, obwohl chess.com nicht erreichbar ist");
await pc.waitForFunction(() => BACKEND.sync_state === "error", null, { timeout: 30000 });
ok(await pc.evaluate(() => /nicht erreichbar: .*kommen trotzdem über den Abgleich/.test(BACKEND.sync_text)), "verständliche Meldung: " + await pc.evaluate(() => BACKEND.sync_text));
await pc.evaluate(() => setView("games"));
await pc.waitForTimeout(1500);
const head = await pc.evaluate(() => document.querySelector(".listhead h2")?.textContent || "");
ok(/^6 Partien/.test(head), "Partienliste zeigt sie: " + head);
ok(await pc.evaluate(() => ![...BACKEND.store.m.outbox.keys()].some(k => k.startsWith("ccgames|"))), "PC schickt die geholten Partien nicht zurück");

// PC mit alter App-Version: hat die ccgames-Zeilen schon "gesehen" (uebersprungen), der Merker steht dahinter.
// Neue Version holt einmal alles neu -> Partien kommen trotzdem an (Philipp, 21.12. abends)
{
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  await ctx.route(URL_ + "/**", supabase);
  await ctx.route("https://api.chess.com/**", r => r.abort());
  const last = [...table.values()].sort((a, b) => cmp(a.updated_at, b.updated_at)).pop();
  await ctx.addInitScript(([u, l]) => {
    if (localStorage.getItem("syncSession")) return;
    localStorage.setItem("chesscomUser", "A");
    localStorage.setItem("syncSession", JSON.stringify({ access: "t", refresh: "r", exp: Date.now() / 1000 + 3600, user: u, email: "t@example.org" }));
    localStorage.setItem("syncFull|" + u, 1); localStorage.setItem("syncCC|" + u, 1);
    localStorage.setItem("syncSince", l.updated_at); localStorage.setItem("syncSinceK", l.kind); localStorage.setItem("syncSinceI", l.id);
  }, [USER, last]);
  const old = await ctx.newPage();
  old.on("pageerror", e => errors.push(e.message));
  await old.goto(`http://localhost:${server.address().port}/index.html`);
  await old.waitForFunction(() => window.BACKEND && BACKEND.gamesAll().filter(g => g.source === "chess.com").length === 6, null, { timeout: 30000 }).catch(() => {});
  ok((await ccIds(old)).length === 6, "PC mit altem Merker: holt einmal alles neu, alle 6 Partien da " + (await ccIds(old)).length);
}

// Umweg über Supabase (Edge Function chesscom): Browser gesperrt, neue Partie kommt trotzdem; danach 6 h kein direkter Abruf
{
  MONTHS.push("2027/01");
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  await ctx.route(URL_ + "/rest/**", supabase);
  const direct = [], via = [];
  await ctx.route(URL_ + "/functions/v1/chesscom**", r => {
    const u = new URL(r.request().url()), path = u.searchParams.get("path");
    via.push(path);
    if (r.request().headers()["authorization"] !== "Bearer t") return r.fulfill({ status: 401, body: "{}" });
    const body = path.endsWith("/archives") ? { archives: MONTHS.map(m => "https://api.chess.com/pub/player/a/games/" + m) } : { games: [ccGame(path.slice(-7), 0), ccGame(path.slice(-7), 1)] };
    return r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  });
  await ctx.route("https://api.chess.com/**", r => { direct.push(r.request().url()); return r.abort(); });
  await ctx.addInitScript(([u]) => {
    if (localStorage.getItem("syncSession")) return;
    localStorage.setItem("chesscomUser", "A");
    localStorage.setItem("syncSession", JSON.stringify({ access: "t", refresh: "r", exp: Date.now() / 1000 + 3600, user: u, email: "t@example.org" }));
  }, [USER]);
  const p = await ctx.newPage();
  p.on("pageerror", e => errors.push(e.message));
  await p.goto(`http://localhost:${server.address().port}/index.html`);
  await p.waitForFunction(() => window.BACKEND && BACKEND.sync_state === "done" && BACKEND.gamesAll().some(g => g.id === "cc-2027-01-1"), null, { timeout: 40000 }).catch(() => {});
  ok(await p.evaluate(() => BACKEND.gamesAll().some(g => g.id === "cc-2027-01-1")), "Umweg: neue Partie trotz gesperrtem Browser geladen");
  ok(await p.evaluate(() => /über Supabase/.test(BACKEND.sync_text)), "Meldung: " + await p.evaluate(() => BACKEND.sync_text));
  await p.waitForFunction(() => !BACKEND.store.m.outbox.size && !SYNC.busy, null, { timeout: 30000 });
  ok(table.has("ccgames|cc-2027-01-1"), "über den Umweg geladene Partie geht auch nach Supabase");
  direct.length = 0; via.length = 0;
  await p.evaluate(() => BACKEND.start_sync());
  await p.waitForFunction(() => BACKEND.sync_state !== "running", null, { timeout: 30000 });
  ok(!direct.length && via.length > 0, `zweiter Abruf ohne direkten chess.com-Zugriff (direkt ${direct.length}, Umweg ${via.length})`);
  await ctx.close();
}

// Grund für "Failed to fetch" (ccWhy): Sperre von chess.com / Blocker nur für die API / gar nichts erreichbar
{
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  let mode = "";
  await ctx.route("https://api.chess.com/**", r => {
    const nc = r.request().url().includes("?t=");   // nur ccWhy haengt ?t= an (no-cors-Abruf)
    if (mode === "sperre" && nc) return r.fulfill({ status: 403, contentType: "text/plain", body: "Blocked: Archive crawl was too heavy" });   // ohne CORS-Kopf
    return r.abort();
  });
  await ctx.route("https://www.chess.com/**", r => mode === "api" ? r.fulfill({ status: 200, body: "" }) : r.abort());
  const p = await ctx.newPage();
  await p.goto(`http://localhost:${server.address().port}/index.html`);
  await p.waitForFunction(() => window.BACKEND, null, { timeout: 60000 });
  for (const [m, re] of [["sperre", /sperrt diesen Browser/], ["api", /Browser-Erweiterung \(Werbe/], ["alles", /gar nicht erreichbar/]]) {
    mode = m;
    const t = await p.evaluate(() => BACKEND.ccWhy());
    ok(re.test(t), `Grund bei „${m}“: ${t}`);
  }
  await ctx.close();
}
ok(!errors.length, "keine Fehler im Browser " + errors.join(" | "));
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "Alles richtig.");
process.exit(fail ? 1 : 0);
