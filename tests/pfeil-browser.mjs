// Browser-Test: Programm-Pfeile haben dieselbe Form wie selbst gezeichnete (Linienzug + Spitze, Deckkraft .72).
// Partieanalyse: bester Zug gelb rgb(255,170,0). Ueben/Fehler zeigen: bester Zug gruen, Fehlerzug rot (Zeichen-Farben).
// Aufruf: node tests/pfeil-browser.mjs [--shots Ordner]
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
const here = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(here, "..");
const args = process.argv.slice(2), si = args.indexOf("--shots"), SHOTS = si >= 0 ? args.splice(si, 2)[1] : null;
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log("FEHLER:", m); } else console.log("ok:", m); };
const src = JSON.parse(fs.readFileSync(path.join(here, "gm-partie.json"), "utf8"));
for (const f of args) for (const [id, a] of Object.entries(JSON.parse(fs.readFileSync(f, "utf8")))) src.push({ id, moves: a.moves.map(m => m.uci), analysis: a });
const games = src.map((g, k) => {
  const last = g.analysis.pos.at(-1).cp, me = g.me_white ?? (k % 2 ? 1 : 0);
  return { id: g.id, source: "chess.com", end_time: 1765000000 + k, time_class: "rapid", white: me ? "Ich" : "Gegner" + k, black: me ? "Gegner" + k : "Ich",
    white_elo: 800, black_elo: 800, result: last > 150 ? "1-0" : last < -150 ? "0-1" : "1/2-1/2", me_white: me, opening: "", moves: g.moves, pgn: "", url: "" };
});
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
async function run(viewport, name) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await ctx.route("https://api.chess.com/**", r => r.abort());
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", e => { if (!/Failed to fetch/.test(e.message)) errors.push(e.message); });
  page.on("console", m => { if (m.type() === "error" && !/chess\.com|Failed to load resource|net::|Failed to fetch/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://localhost:${server.address().port}/index.html`);
  await page.waitForFunction(() => window.BACKEND, null, { timeout: 60000 });
  await page.evaluate(async gs => {
    await BACKEND.store.putMany("games", gs.map(g => [g.id, { ...g, analysis: undefined }]));
    for (const g of gs) await BACKEND.store.put("analysis", g.id, g.analysis, { sync: null });
    BACKEND.bump();
  }, games.map((g, k) => ({ ...g, analysis: src[k].analysis })));
  const hit = await page.evaluate(() => { const a = BACKEND.analysisOf("gm-lxe5"); return a.moves.findIndex(m => m && m.best && m.loss >= .02) + 1; });
  ok(hit > 0, `${name}: Halbzug mit Pfeil gefunden (${hit})`);
  await page.evaluate(p => openGame("gm-lxe5", p), hit);
  await page.waitForFunction(() => view === "review" && review && review.analysis, null, { timeout: 30000 });
  await page.waitForTimeout(400);
  const col = () => page.evaluate(() => [...document.querySelectorAll("#board svg.arrows:not(.user) g")].map(g => [g.querySelector("polyline").getAttribute("stroke"), g.getAttribute("opacity"), g.querySelector("polygon").getAttribute("fill")]));
  let c = await col();
  ok(c.length === 1 && c[0][0] === "rgb(255,170,0)" && c[0][1] === ".72" && c[0][2] === c[0][0], `${name}: Analyse-Pfeil gelb ${JSON.stringify(c)}`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-analyse.png`) });
  // selbst gezeichneter Pfeil (Rechtsklick ziehen) hat dieselbe Farbe
  const box = await page.locator("#board").boundingBox(), q = box.width / 8;
  await page.mouse.move(box.x + q * .5, box.y + q * 4.5); await page.mouse.down({ button: "right" });
  await page.mouse.move(box.x + q * 3.5, box.y + q * 4.5, { steps: 4 }); await page.mouse.up({ button: "right" });
  await page.waitForTimeout(200);
  const u = await page.evaluate(() => [...document.querySelectorAll("#board svg.arrows.user g")].map(g => [g.querySelector("polyline").getAttribute("stroke"), g.getAttribute("opacity"), g.querySelector("polyline").getAttribute("stroke-width")]));
  const w = await page.evaluate(() => document.querySelector("#board svg.arrows:not(.user) polyline").getAttribute("stroke-width"));
  ok(u.length && u[0][0] === "rgb(255,170,0)" && u[0][1] === ".72" && u[0][2] === w, `${name}: eigener Pfeil hat dieselbe Farbe, Deckkraft und Breite ${JSON.stringify(u)}`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-analyse-eigener-pfeil.png`) });
  // ausserhalb der Partieanalyse (Ueben) bleibt der Pfeil gruen
  c = await page.evaluate(() => { view = "train"; board.arrow = "e2e4"; board.bad = "d2d4"; draw();
    return [...document.querySelectorAll("#board svg.arrows:not(.user) polyline")].map(l => l.getAttribute("stroke")); });
  ok(c.includes("rgb(159,207,63)") && c.includes("rgb(248,85,63)"), `${name}: Üben-Pfeil grün, Fehlerpfeil rot ${JSON.stringify(c)}`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-ueben.png`) });
  ok(!errors.length, `${name}: keine Fehler in der Konsole ${errors.slice(0, 3).join(" | ")}`);
  await ctx.close();
}
await run({ width: 1280, height: 900 }, "pc");
await run({ width: 390, height: 844 }, "handy");
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "alle Tests ok");
process.exit(fail ? 1 : 0);
