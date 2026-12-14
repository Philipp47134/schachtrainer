// Startzeit mit vielen Partien messen (N4): 366 analysierte + 1.100 weitere Partien, Handy per CPU-Drosselung nachgestellt.
// Aufruf: T=6 node tests/werkzeuge/start-messen.mjs   (T = Drosselung, 6 ~ Mittelklasse-Handy; UD = Browser-Profilordner, ROOT = App-Ordner,
// PROF=datei.cpuprofile speichert ein Profil vom 2. Lauf). Daten: /mnt/project-files/schach-v4/data/import_analysis*.json
import fs from "fs"; import http from "http"; import path from "path";
import { createRequire } from "module";
import { fileURLToPath } from "url";
const { chromium } = createRequire(import.meta.url)("playwright");
const ROOT = process.env.ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), "../.."), THROTTLE = +(process.env.T || 6), PROF = process.env.PROF;
const src = [];
for (const f of ["import_analysis", "import_analysis2", "import_analysis3"]) for (const [id, a] of Object.entries(JSON.parse(fs.readFileSync(`/mnt/project-files/schach-v4/data/${f}.json`, "utf8")))) src.push({ id, moves: a.moves.map(m => m.uci), analysis: a });
const games = src.map((g, k) => { const last = g.analysis.pos.at(-1).cp, me = k % 2;
  return { id: g.id, source: "chess.com", end_time: 1765000000 - k * 3600, time_class: ["rapid", "blitz"][k % 2], white: me ? "Ich" : "Gegner" + k, black: me ? "Gegner" + k : "Ich",
    white_elo: 800, black_elo: 800, result: last > 150 ? "1-0" : last < -150 ? "0-1" : "1/2-1/2", me_white: me, opening: "", moves: g.moves, pgn: "", url: "" }; });
// plus unanalysierte Partien wie bei chess.com (insgesamt ~1500)
const extra = [];
for (let k = 0; k < 1100; k++) { const g = games[k % games.length]; extra.push({ ...g, id: "x" + k, end_time: 1700000000 - k * 3600 }); }
const MIME = { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json", ".svg": "image/svg+xml", ".webmanifest": "application/json", ".png": "image/png" };
const server = await new Promise(res => { const s = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(new URL(q.url, "http://x").pathname)); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r); }); s.listen(8765, () => res(s)); });
const FRESH = !fs.existsSync(process.env.UD || "/tmp/perf/ud");
const ctx = await chromium.launchPersistentContext(process.env.UD || "/tmp/perf/ud", { viewport: { width: 390, height: 844 } });
const browser = { close: () => ctx.close() };
await ctx.route("https://api.chess.com/**", r => r.abort());
const page = await ctx.newPage();
const url = `http://localhost:${server.address().port}/index.html`;
await page.goto(url); await page.waitForFunction(() => window.BACKEND, null, { timeout: 60000 });
if (FRESH) {
await page.evaluate(async ([gs, ex]) => {
  await BACKEND.store.putMany("games", [...gs.map(g => [g.id, { ...g, analysis: undefined }]), ...ex.map(g => [g.id, g])]);
  for (const g of gs) await BACKEND.store.put("analysis", g.id, g.analysis, { sync: null });
  localStorage.setItem("chesscomUser", "Ich");
}, [games.map((g, k) => ({ ...g, analysis: src[k].analysis })), extra]);
console.log("Daten geladen"); await page.evaluate(() => { for (const g of BACKEND.gamesAll()) { const a = BACKEND.analysisOf(g.id); if (a) BACKEND.fresh(g, a); } }); console.log("Texte fertig");
await page.waitForTimeout(8000); } console.log(await page.evaluate(() => { const gs = BACKEND.gamesAll(); return JSON.stringify({ n: gs.length, themes: gs.filter(g => g.themes && g.themes.v === 3).length, eroe: gs.filter(g => g.eroe).length }); }));   // Hintergrund (Eroeffnungen, Themen) fertig werden lassen
for (let run = 0; run < 2; run++) {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: THROTTLE });
  if (PROF && run === 1) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 500 }); await cdp.send("Profiler.start"); }
  const t0 = Date.now();
  await page.reload();
  await page.waitForFunction(() => window.BACKEND, null, { timeout: 120000 });
  const tB = Date.now() - t0;
  console.log("beim Start:", await page.evaluate(() => { const gs = BACKEND.gamesAll(); return JSON.stringify({ themes: gs.filter(g => g.themes && g.themes.v === 3).length, eroe: gs.filter(g => g.eroe).length }); }));
  await page.waitForFunction(() => /Dein Plan für heute/.test(document.querySelector("#panel")?.textContent || ""), null, { timeout: 180000 });
  const tP = Date.now() - t0;
  console.log(await page.evaluate(() => { const gs = BACKEND.gamesAll(); return JSON.stringify({ n: gs.length, themes: gs.filter(g => g.themes && g.themes.v === 3).length, eroe: gs.filter(g => g.eroe).length, an: gs.filter(g => BACKEND.analysisOf(g.id)).length }); }));
  console.log(`Lauf ${run + 1} (CPU /${THROTTLE}): Backend ${tB} ms, Heute-Plan sichtbar ${tP} ms`);
  if (PROF && run === 1) { const { profile } = await cdp.send("Profiler.stop"); fs.writeFileSync(process.env.PROF, JSON.stringify(profile)); }
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
}
await browser.close(); server.close();
