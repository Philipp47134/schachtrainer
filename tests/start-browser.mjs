// Messung + Test (30.12.): Wie lange dauert der Start am Handy bei ~2070 Partien und 1100 Auswertungen im Speicher?
// Handy-Emulation: CPU 6x gebremst, wahlweise langsames Netz (Mobilfunk: 150 ms Verzögerung).
// Aufruf: node tests/start-browser.mjs [--root andererOrdner] [--netz] [--roh] [--cpu 6] [--profil datei.cpuprofile]
//   --roh: frisch aus der Cloud geladen (Schwächen, Texte usw. noch nicht vorgerechnet)
import fs from "fs";
import os from "os";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
const here = path.dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2);
const val = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const ROOT = path.resolve(val("--root", path.join(here, ".."))), RAW = args.includes("--roh"), NET = args.includes("--netz"), CPU = +val("--cpu", 6), PROF = val("--profil", null);
const MIME = { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/json" };
const server = await new Promise(res => {
  const s = http.createServer((q, r) => {
    const p = decodeURIComponent(new URL(q.url, "http://x").pathname);
    if (p === "/leer.html") { r.writeHead(200, { "Content-Type": "text/html" }); return r.end("<!DOCTYPE html>"); }
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r);
  });
  s.listen(0, () => res(s));
});
const base = `http://localhost:${server.address().port}/`, dir = fs.mkdtempSync(path.join(os.tmpdir(), "start-"));
const ctx = await chromium.launchPersistentContext(dir, { serviceWorkers: "block", viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
await ctx.route(/chess\.com|supabase\.co/, r => r.abort());
const src = JSON.parse(fs.readFileSync(path.join(here, "kompakt-partien.json"), "utf8"));
const p0 = await ctx.newPage();
await p0.goto(base + "leer.html");
await p0.evaluate(async ({ src, RAW }) => {
  localStorage.setItem("chesscomUser", "A"); localStorage.setItem("autoAna", "0"); localStorage.setItem("convGen", "off");
  const W = await import("/js/weakness.js"), C = await import("/js/collapse.js"), E = await import("/js/eroeffnung.js"), { Backend } = await import("/js/backend.js");
  const { Store } = await import("/js/store.js"), { DEEP_VERSION, ZUSATZ_VERSION } = await import("/js/analysis.js");
  E.setDaten(await (await fetch("/lib/eroeffnungen.json")).json());
  const fresh = Backend.prototype.fresh, cooked = src.map((s, k) => {
    const me = k % 2, g = { source: "chess.com", time_class: "rapid", white_elo: 800, black_elo: 800, result: k % 3 ? "1-0" : "0-1", me_white: me, opening: "", moves: s.moves, pgn: "x".repeat(2500), url: "", white: me ? "A" : "B", black: me ? "B" : "A" };
    const a = { ...s.analysis, dv: DEEP_VERSION, zv: ZUSATZ_VERSION };
    delete a.xv;
    if (!RAW) {
      fresh.call({}, g, a);
      g.themes = W.game_themes(g.moves, a, g.me_white, g.pgn); g.colf = C.boardFeatures(g.moves, g.me_white);
    }
    if (!RAW) g.eroe = E.erkenne(g.moves);
    return { g, a };
  });
  const st = await Store.open(), now = Math.floor(Date.now() / 1000), games = [], anas = [];
  for (let i = 0; i < 2070; i++) {
    const c = cooked[i % cooked.length], id = "g" + String(i).padStart(4, "0"), bullet = i >= 1100;
    games.push([id, { ...c.g, id, end_time: now - 14400 * (i + 1), ...(bullet ? { time_class: "bullet", themes: undefined, colf: undefined } : {}) }]);
    if (!bullet) anas.push([id, c.a]);
  }
  await st.putMany("games", games); await st.putMany("analysis", anas); await st.setMeta("convSeeded", 1);
  st.db.close();
}, { src, RAW });
await p0.close();

const page = await ctx.newPage(), errors = [];
page.on("pageerror", e => { if (!/Failed to fetch/.test(e.message)) errors.push(e.message); });
await page.addInitScript(() => {
  window.M = { long: [] };
  new PerformanceObserver(l => { for (const e of l.getEntries()) M.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: "longtask", buffered: true });
  const t = setInterval(() => {
    if (!M.shell && document.querySelector("#board > *")) M.shell = Math.round(performance.now());
    if (!M.plan && document.querySelector("#panel .plan")) { M.plan = Math.round(performance.now()); clearInterval(t); }
  }, 20);
});
const cdp = await ctx.newCDPSession(page);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });
if (NET) { await cdp.send("Network.enable"); await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 1.5e6, uploadThroughput: 5e5 }); }
if (PROF) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.start"); }
await page.goto(base + "index.html");
await page.waitForFunction(() => M.plan, null, { timeout: 240000 });
const m = await page.evaluate(() => ({ shell: M.shell, plan: M.plan, req: performance.getEntriesByType("resource").length }));
await page.waitForTimeout(15000);
if (PROF) fs.writeFileSync(PROF, JSON.stringify((await cdp.send("Profiler.stop")).profile));
const long = await page.evaluate(() => M.long);
const sum = f => long.filter(f).reduce((s, x) => s + x[1], 0);
console.log(JSON.stringify({ cpu: CPU, netz: NET, roh: RAW, "Oberfläche ms": m.shell, "Tagesplan ms": m.plan, Dateien: m.req,
  "blockiert danach ms (15 s)": sum(x => x[0] > m.plan), "längste Blockade": Math.max(0, ...long.map(x => x[1])) }));
console.log("Blockaden:", long.filter(x => x[1] > 300).map(x => x.join("+")).join(" "));
if (errors.length) console.log("Fehler:", errors.join(" | "));
await ctx.close(); server.close(); fs.rmSync(dir, { recursive: true, force: true });
process.exit(errors.length ? 1 : 0);
