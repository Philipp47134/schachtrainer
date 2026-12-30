// Browser-Test (30.12.): Gerät holt viele fertige Auswertungen aus Supabase. Solange steht oben „Lade Auswertungen …“ und es wird
// nichts selbst gerechnet, auch wenn das Laden länger als 2 Minuten dauert oder abbricht.
// Aufruf: node tests/laden-browser.mjs [--shots Ordner]   (Playwright + Chromium, nachgebauter Supabase-Server)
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

import { pack } from "../js/kompakt.js";
const args = process.argv.slice(2), si = args.indexOf("--shots"), SHOTS = si >= 0 ? args[si + 1] : null;
const src = JSON.parse(fs.readFileSync(path.join(here, "kompakt-partien.json"), "utf8")), N = 1100;
const packed = src.map(g => pack(g.analysis)), long = src.map((g, i) => i).filter(i => packed[i]);
for (let k = 0; k < N; k++) {
  const j = long[k % long.length], g = src[j], id = "g" + String(k).padStart(4, "0");
  table.set("ccgames|" + id, { kind: "ccgames", id, updated_at: stamp(), data: { id, source: "chess.com", end_time: 1765000000 + k, time_class: "rapid", white: "A", black: "B" + k,
    white_elo: 800, black_elo: 800, result: "1-0", me_white: 1, opening: "", moves: g.moves, pgn: "", url: "" } });
}
for (let k = 0; k < N; k++) table.set("analysis2|g" + String(k).padStart(4, "0"), { kind: "analysis2", id: "g" + String(k).padStart(4, "0"), updated_at: stamp(), data: packed[long[k % long.length]] });

let fail = 0;
const ok = (c, msg) => { console.log((c ? "ok    " : "FEHLER ") + msg); if (!c) fail++; };
const browser = await chromium.launch(), server = await serve(NEW), errors = [];
const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
// Seite 4 (Auswertungen) hält an, bis der Test sie freigibt; Seite 5 scheitert einmal
const posts = []; let gets = 0, release, broken = true; const gate = new Promise(r => { release = r; });
await ctx.route(URL_ + "/**", async route => {
  if (route.request().method() === "GET") { gets++; if (gets === 4) await gate; if (gets === 5 && broken) { broken = false; return route.abort(); } }
  if (route.request().method() === "POST") posts.push(route.request().postData());
  return supabase(route);
});
await ctx.route("https://api.chess.com/**", r => r.abort());
await ctx.addInitScript(u => {
  if (localStorage.getItem("syncSession")) return;
  localStorage.setItem("chesscomUser", "A");
  localStorage.setItem("syncSession", JSON.stringify({ access: "t", refresh: "r", exp: Date.now() / 1000 + 3600, user: u, email: "t@example.org" }));
}, USER);
const page = await ctx.newPage();
page.on("pageerror", e => { if (!/Failed to fetch/.test(e.message)) errors.push(e.message); });
await page.goto(`http://localhost:${server.address().port}/index.html`);
await page.waitForFunction(() => window.BACKEND && window.SYNC && typeof setView === "function", null, { timeout: 60000 });
await page.evaluate(() => { window.RECHNET = 0; const f = BACKEND.lanes.bind(BACKEND); BACKEND.lanes = (...a) => { if (BACKEND.auto) RECHNET++; return f(...a); }; });
const ana = () => page.textContent("#ana"), st = () => page.evaluate(() => BACKEND.status().auto);
await page.waitForFunction(() => /Lade Auswertungen/.test(document.querySelector("#ana").textContent), null, { timeout: 60000 }).catch(() => {});
while (gets < 4) await page.waitForTimeout(200);
await page.waitForTimeout(6000);
ok(/^Lade Auswertungen … \d+\/1100$/.test(await ana()), "Anzeige beim Laden: " + await ana());
await page.click("#ana"); ok(/aus der Cloud geladen/.test(await page.textContent("#ana-pop")), "Klick erklärt das Laden");
ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "passt in die Handybreite");
if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "laden.png") });
// App läuft schon länger als 2 Minuten, Abgleich kommt aber voran
await page.evaluate(() => { BACKEND._t0 -= 200000; BACKEND._shown -= 200000; SYNC.beat = Date.now(); BACKEND.kick(); });
await page.waitForTimeout(1500);
ok((await st()).state === "wait" && await page.evaluate(() => RECHNET) === 0, "nach über 2 Minuten wird trotzdem nichts selbst gerechnet");
// Stillstand: dann doch selbst rechnen
const stand = await page.evaluate(() => { const b = SYNC.beat; SYNC.beat -= 200000; const s = BACKEND.autoState(); SYNC.beat = b; return s; });
ok(stand === "run", "2 Minuten Stillstand: rechnet selbst (" + stand + ")");
release();
await page.waitForFunction(() => SYNC.state === "error", null, { timeout: 60000 });
ok((await st()).loading && (await st()).state === "wait", "Abbruch mitten im Laden: wartet weiter (" + (await st()).done + " da)");
await page.reload();   // App mitten im Laden geschlossen und neu geöffnet
await page.waitForFunction(() => window.BACKEND && window.SYNC && typeof setView === "function", null, { timeout: 60000 });
await page.evaluate(() => { window.RECHNET = 0; const f = BACKEND.lanes.bind(BACKEND); BACKEND.lanes = (...a) => { if (BACKEND.auto) RECHNET++; return f(...a); }; });
const t0 = Date.now();
await page.waitForFunction(() => document.querySelector("#ana").textContent === "✓ Alle ausgewertet", null, { timeout: 60000 });
ok(true, `nach Neustart in ${Math.round((Date.now() - t0) / 1000)} s fertig geladen, danach „✓ Alle ausgewertet“`);
ok(await page.evaluate(() => RECHNET) === 0, "keine einzige Partie selbst gerechnet");
await page.waitForFunction(() => SYNC.state === "ok" && !SYNC.busy, null, { timeout: 30000 });
ok(await page.evaluate(() => ![...BACKEND.store.m.outbox.keys()].some(k => k.startsWith("analysis"))) && !posts.some(b => /"kind":"analysis/.test(b)), "keine Auswertung wird zurückgeschickt");
await page.evaluate(() => openGame("g0000"));
await page.waitForFunction(() => view === "review" && review.id === "g0000" && review.analysis, null, { timeout: 30000 });
ok(await page.evaluate(() => review.analysis.moves.some(m => m.text)), "geöffnete Partie hat Erklärungen");
ok(!errors.length, "keine Fehler auf der Seite " + errors.slice(0, 3).join(" | "));
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "alle Tests ok");
process.exit(fail ? 1 : 0);
