// Browser-Test (30.12.): Service Worker bei gutem, hängendem und fehlendem Netz.
// Aufruf: node tests/sw-browser.mjs
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const MIME = { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/json" };
let hang = false, stamp = "ALT", n = 0;
const server = http.createServer((q, r) => {
  let p = new URL(q.url, "http://x").pathname; if (p === "/") p = "/index.html";
  const go = () => {
    const f = path.join(ROOT, p);
    if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    let d = fs.readFileSync(f); if (p === "/index.html") d = String(d).replace("<title>", `<title>${stamp} `);
    r.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" }); r.end(d);
  };
  n++; hang ? setTimeout(go, 8000) : go();
});
await new Promise(r => server.listen(0, r));
let fail = 0;
const ok = (c, msg) => { console.log((c ? "ok    " : "FEHLER ") + msg); if (!c) fail++; };
const browser = await chromium.launch(), ctx = await browser.newContext(), page = await ctx.newPage(), base = `http://localhost:${server.address().port}/`;
await ctx.route(/chess\.com|supabase\.co/, r => r.abort());
const open = async () => { const t = Date.now(); await page.goto(base, { waitUntil: "commit" }); await page.waitForFunction(() => typeof setView === "function" && document.querySelector("#panel h2"), null, { timeout: 60000 }); return [Date.now() - t, await page.title()]; };
await open();
await page.evaluate(async () => { localStorage.setItem("autoAna", "0"); await navigator.serviceWorker.register("sw.js"); await navigator.serviceWorker.ready; });
let [ms, title] = await open();
ok(await page.evaluate(() => !!navigator.serviceWorker.controller) && /^ALT/.test(title), `normales Netz: ${ms} ms`);
stamp = "NEU"; [ms, title] = await open();
ok(/^NEU/.test(title), "Update kommt beim nächsten Öffnen sofort an");
stamp = "SPÄT"; hang = true; n = 0; [ms, title] = await open();
ok(/^NEU/.test(title) && ms < 6000, `Netz hängt (8 s je Datei): startet aus dem Zwischenspeicher nach ${ms} ms, ${n} Abrufe`);
await page.waitForTimeout(8500);
await ctx.setOffline(true); server.closeAllConnections(); [ms, title] = await open();
ok(/^NEU/.test(title), `offline: ${ms} ms, späte Antwort wurde nicht dazugemischt (${title})`);
await browser.close(); server.close();
process.exit(fail ? 1 : 0);
