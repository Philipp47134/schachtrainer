// Browser-Test KI-Erklärungen (einmaliger Test 15.12.): Partie aus Satz A öffnen, beim Fehler steht unter der normalen
// Erklärung der Kasten „KI-Erklärung (Test, Fall N)“. In der Partienliste filtert „Mit KI-Erklärungen (Test)“ diese Partien.
// Aufruf: node tests/ki-browser.mjs <import_analysis*.json ...>
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
const here = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(here, "..");
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log("FEHLER:", m); } else console.log("ok:", m); };
const all = {};
for (const f of process.argv.slice(2)) Object.assign(all, JSON.parse(fs.readFileSync(f, "utf8")));
const A100 = JSON.parse(fs.readFileSync(path.join(here, "pruefung-100.json"), "utf8"));
const F = A100.find(x => all[x.gid]);
if (!F) { console.log("FEHLER: keine Partie aus Satz A in den Analysen (Aufruf mit den import_analysis*.json)"); process.exit(1); }
const an = JSON.parse(JSON.stringify(all[F.gid])); an.dv = 2; an.zv = 1;
an.moves.forEach(m => { if (m.deep) m.deep.zv = 1; });
const me = F.ply % 2 === 0 ? 1 : 0;
const game = { id: F.gid, source: "chess.com", end_time: 1765000000, time_class: "rapid", white: me ? "Ich" : "Gegner", black: me ? "Gegner" : "Ich", white_elo: 800, black_elo: 800,
  result: "1/2-1/2", me_white: me, opening: "", moves: an.moves.map(m => m.uci), pgn: "", url: "" };
const other = { ...game, id: "andere-partie", white: "Andere", black: "Ich", me_white: 0 };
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
for (const [viewport, name] of [[{ width: 1280, height: 900 }, "pc"], [{ width: 390, height: 844 }, "handy"]]) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await ctx.route("https://api.chess.com/**", r => r.abort());
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", e => { if (!/Failed to fetch/.test(e.message)) errors.push(e.message); });
  page.on("console", m => { if (m.type() === "error" && !/chess\.com|Failed to load resource|net::|Failed to fetch/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://localhost:${server.address().port}/index.html`);
  await page.waitForFunction(() => window.BACKEND, null, { timeout: 60000 });
  await page.evaluate(async ([g, o, a]) => {
    await BACKEND.store.putMany("games", [[g.id, g], [o.id, o]]);
    await BACKEND.store.put("analysis", g.id, a, { sync: null });
    BACKEND.bump();
  }, [game, other, an]);
  await page.evaluate(() => BACKEND.refreshTexts());
  await page.evaluate(async () => { games = await api("games"); filter.src = "ki"; listPanel(); });
  const list = await page.$$eval("#panel .row", r => r.map(x => x.textContent));
  ok(list.length === 1 && list[0].includes("KI-Test"), `${name}: Filter zeigt nur die Partie mit KI-Text (${list.length})`);
  await page.evaluate(([gid, ply]) => openGame(gid, ply), [F.gid, F.ply + 1]);
  await page.waitForFunction(() => view === "review" && review && review.analysis, null, { timeout: 30000 });
  await page.evaluate(n => go(n), F.ply + 1);
  await page.waitForTimeout(300);
  const box = await page.$(".kibox");
  const t = box ? await box.textContent() : "";
  ok(t.includes(`Fall ${F.nr}`) && t.includes("Merke:"), `${name}: KI-Kasten bei Fall ${F.nr}`);
  await page.evaluate(n => go(n), F.ply);
  ok(!(await page.$(".kibox")), `${name}: kein KI-Kasten beim Zug davor`);
  await page.evaluate(n => go(n), F.ply + 1);
  await page.screenshot({ path: `/tmp/ki-${name}.png`, fullPage: name === "handy" });
  ok(!errors.length, `${name}: keine Fehler in der Konsole ${errors.slice(0, 3).join(" | ")}`);
  await ctx.close();
}
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "alle Tests ok");
process.exitCode = fail ? 1 : 0;
