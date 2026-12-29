// Browser-Test Hintergrund: rechnet die Automatik in einem WIRKLICH verdeckten Tab (wie minimiertes Fenster) weiter, auch mit der strengen Drosselung?
// Startet Chromium selbst (ohne Playwright, das jede Drosselung abschaltet) mit Fenster in Xvfb und steuert es per DevTools.
// Verdeckte Timer laufen sofort nur 1x pro Sekunde, nach 5 Minuten 1x pro Minute. Für die zweite Stufe: Aufruf mit 420.
// Aufruf: node tests/hintergrund-browser.mjs [Sekunden im Hintergrund, Standard 40]. Braucht Xvfb + Chromium + Node 22.
import fs from "fs"; import os from "os"; import http from "http"; import path from "path"; import { spawn } from "child_process"; import { fileURLToPath } from "url";
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
const here = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(here, ".."), SEC = +process.argv[2] || 40;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log("FEHLER:", m); } else console.log("ok:", m); };
const MIME = { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json", ".svg": "image/svg+xml" };
const server = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(new URL(q.url, "http://x").pathname));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r);
});
await new Promise(r => server.listen(0, r));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hg-")), DISP = ":" + (90 + process.pid % 900);
const xvfb = spawn("Xvfb", [DISP, "-screen", "0", "1280x900x24"], { stdio: "ignore" });
await sleep(1500);
const chrome = spawn(chromium.executablePath(), ["--no-sandbox", "--no-first-run", "--disable-gpu", "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost", "--user-data-dir=" + dir, "--remote-debugging-port=0", "about:blank"], { env: { ...process.env, DISPLAY: DISP }, stdio: ["ignore", "ignore", "pipe"] });
const stop = () => { chrome.kill(); xvfb.kill(); server.close(); };
try {
  const wsUrl = await new Promise((res, rej) => { let t = ""; chrome.stderr.on("data", d => { t += d; const m = t.match(/ws:\/\/\S+/); if (m) res(m[0]); }); setTimeout(() => rej(new Error("Chromium startet nicht: " + t.slice(-500))), 20000); });
  const port = new URL(wsUrl).port, tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === "page");
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
  let n = 0; const wait = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } };
  const cdp = (method, params = {}) => new Promise(r => { wait.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async x => { const m = await cdp("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }); if (m.result.exceptionDetails) throw new Error(JSON.stringify(m.result.exceptionDetails).slice(0, 400)); return m.result.result.value; };
  await cdp("Page.navigate", { url: `http://localhost:${server.address().port}/index.html` });
  for (let i = 0; i < 60 && !(await ev("!!window.BACKEND").catch(() => false)); i++) await sleep(500);
  const moves = [["e2e4", "e7e5", "g1f3", "b8c6"], ["d2d4", "d7d5", "c2c4", "e7e6"], ["e2e4", "c7c5", "g1f3", "d7d6"]];
  await ev(`(async () => { BACKEND.autoSet(false); const M = ${JSON.stringify(moves)}; await BACKEND.store.putMany("games", Array.from({ length: 1500 }, (_, k) => ["g" + k, { id: "g" + k, source: "chess.com", end_time: 1765000000 + k, time_class: "rapid", white: "Ich", black: "G", white_elo: 800, black_elo: 800, result: "1-0", me_white: 1, opening: "", moves: M[k % 3], pgn: "", url: "" }])); BACKEND.bump(); return 1; })()`);
  ok(await ev("BACKEND.autoBg()"), "am PC ist „Auch im Hintergrund rechnen“ von selbst an");
  await sleep(4500);
  const count = () => ev("BACKEND.autoStatus().done");
  await ev("BACKEND.autoSet(true)"); const v0 = await count(); await sleep(12000); const vis = (await count() - v0) / 12;
  // Anderer Tab nach vorn: für den Browser derselbe Zustand wie ein minimiertes Fenster (Seite „hidden“); Xvfb hat keinen Fenstermanager zum Minimieren
  await cdp("Target.createTarget", { url: "about:blank" });
  await sleep(1000);
  ok(await ev("document.hidden"), "anderer Tab vorn, Seite gilt als verdeckt");
  await ev("window.T = 0; (function f() { T++; setTimeout(f, 15); })(); 1");   // Vergleich: so stark werden Timer gebremst
  await sleep(3000);
  if (SEC > 60) await sleep((SEC - 60) * 1000);   // gemessen wird die letzte Minute
  const W = Math.min(SEC, 60), h0 = await count(), t0 = await ev("T"); await sleep(W * 1000);
  const bg = (await count() - h0) / W, ticks = await ev("T") - t0;
  ok(ticks <= (SEC >= 400 ? 5 : W * 1.5), `Timer sind wirklich gedrosselt (${ticks} statt rund ${Math.round(W * 1000 / 15)} in ${W} s)`);
  ok(vis > 0 && bg > vis * 0.6, `Analyse läuft verdeckt weiter: ${bg.toFixed(2)} Partien/s, sichtbar ${vis.toFixed(2)}`);
  await ev("BACKEND.autoBgSet(false)"); await sleep(3000); const s1 = await count(); await sleep(4000);
  ok(await count() === s1, "Schalter aus: verdeckt wird angehalten");
  ws.close();
} catch (e) { fail++; console.log("FEHLER:", e.message); }
stop(); await sleep(500); fs.rmSync(dir, { recursive: true, force: true });
console.log(fail ? `${fail} Fehler` : "alle Tests ok");
process.exit(fail ? 1 : 0);
