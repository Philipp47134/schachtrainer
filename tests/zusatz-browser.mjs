// Browser-Test Zusatzsuche (Phase J, Philipp 15.12.): Eine Partie mit Nachanalyse, aber ohne Zusatzsuche öffnen. Die App rechnet die
// Zusatzsuche im Hintergrund nur für den unerklärten Fehler und zeigt danach den neuen Text. Auf dem Handy-Nachbau (CPU 4x gedrosselt)
// wird die Zeit gemessen.
// Aufruf: node tests/zusatz-browser.mjs <import_analysis*.json ...>
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
const here = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(here, "..");
const args = process.argv.slice(2);
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log("FEHLER:", m); } else console.log("ok:", m); };
const SETS = { kontrolle: [JSON.parse(fs.readFileSync(path.join(here, "kontrolle.json"), "utf8")), JSON.parse(fs.readFileSync(path.join(here, "kontrolle-deep.json"), "utf8")).deep] };
// kontrolle #1080: Sxa4 gibt die Deckung des Springers e2 auf (vorher Stellungstext „Figur ins Abseits“)
const FALL = ["kontrolle", 1080, "Deckung aufgegeben", /Der Springer auf c3 hat den Springer auf e2 gedeckt/];
const all = {};
for (const f of args) Object.assign(all, JSON.parse(fs.readFileSync(f, "utf8")));
const [set, id, tag, re] = FALL, G = SETS[set][0].find(x => x.id === id), A = all[G.game];
if (!A) { console.log("FEHLER: Partie fehlt (Aufruf mit den import_analysis*.json)"); process.exit(1); }
const an = JSON.parse(JSON.stringify(A));
an.moves[G.ply].deep = SETS[set][1][id]; an.dv = 2; delete an.zv;
// andere eigene Fehler der Partie ohne Nachanalyse lassen nichts rechnen: nur diese Stellung ist offen
an.moves.forEach((m, i) => { if (i !== G.ply && m.deep) m.deep.zv = 1; });
const me = G.ply % 2 === 0 ? 1 : 0, last = an.pos.at(-1).cp;
const game = { id: G.game, source: "chess.com", end_time: 1765000000, time_class: "rapid", white: me ? "Ich" : "Gegner", black: me ? "Gegner" : "Ich", white_elo: 800, black_elo: 800,
  result: last > 150 ? "1-0" : last < -150 ? "0-1" : "1/2-1/2", me_white: me, opening: "", moves: an.moves.map(m => m.uci), pgn: "", url: "" };
const MIME = { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json", ".svg": "image/svg+xml", ".webmanifest": "application/json", ".png": "image/png" };
const server = await new Promise(res => {
  const s = http.createServer((q, r) => {
    const f = path.join(ROOT, decodeURIComponent(new URL(q.url, "http://x").pathname));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r);
  });
  s.listen(0, () => res(s));
});
const browser = await chromium.launch();
async function run(viewport, name, throttle) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await ctx.route("https://api.chess.com/**", r => r.abort());
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", e => { if (!/Failed to fetch/.test(e.message)) errors.push(e.message); });
  page.on("console", m => { if (m.type() === "error" && !/chess\.com|Failed to load resource|net::|Failed to fetch/.test(m.text())) errors.push(m.text()); });
  if (throttle) { const cdp = await ctx.newCDPSession(page); await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle }); }
  await page.goto(`http://localhost:${server.address().port}/index.html`);
  await page.waitForFunction(() => window.BACKEND, null, { timeout: 60000 });
  await page.evaluate(async ([g, a]) => {
    await BACKEND.store.putMany("games", [[g.id, g]]);
    await BACKEND.store.put("analysis", g.id, a, { sync: null });
    BACKEND.bump();
  }, [game, an]);
  await page.evaluate(() => BACKEND.refreshTexts());
  await page.evaluate(([gid, ply]) => openGame(gid, ply), [G.game, G.ply + 1]);
  await page.waitForFunction(() => view === "review" && review && review.analysis, null, { timeout: 30000 });
  const t0 = Date.now();
  await page.waitForTimeout(500);
  const before = await page.textContent("#panel");
  ok(!re.test(before), `${name}: vor der Zusatzsuche noch der alte Text`);
  let shown = false;
  try { await page.waitForFunction(r => new RegExp(r).test(document.querySelector("#panel").textContent), re.source, { timeout: 300000, polling: 500 }); shown = true; } catch { /* Zeit abgelaufen */ }
  const sec = Math.round((Date.now() - t0) / 100) / 10;
  const t = await page.textContent("#panel");
  ok(shown && t.includes(tag), `${name}: nach der Zusatzsuche „${tag}“ (${sec} s${throttle ? `, CPU ${throttle}x gedrosselt` : ""})`);
  const zv = await page.evaluate(gid => BACKEND.analysisOf(gid).zv, G.game);
  ok(zv === 1, `${name}: Partie als erledigt markiert`);
  ok(!errors.length, `${name}: keine Fehler in der Konsole ${errors.slice(0, 3).join(" | ")}`);
  await ctx.close();
}
await run({ width: 1280, height: 900 }, "pc", 0);
await run({ width: 390, height: 844 }, "handy", 4);
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "alle Tests ok");
process.exitCode = fail ? 1 : 0;
