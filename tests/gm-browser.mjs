// Browser-Test Phase GM (Grossmeister-Faktoren): Alte Erklaerungen werden beim Start neu berechnet, die Partieanalyse zeigt
// "Läuferpaar abgegeben" fuer Philipps 5.Lxe5 (vorher "Entwicklung vernachlässigt") und die anderen neuen Befunde aus echten Partien.
// Aufruf: node tests/gm-browser.mjs [import_analysis*.json ...] [--shots Ordner]
// Immer dabei: tests/gm-partie.json (1.d4 Sc6 2.Lf4 e5 3.dxe5 d6 4.e3 Sxe5 5.Lxe5, gespeichert mit alter Erklaerung).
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
const NEW = ["Läuferpaar abgegeben", "Freibauer für den Gegner", "Entwicklungsrückstand", "Raumnachteil"];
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
  await page.evaluate(() => BACKEND.refreshTexts());
  const found = await page.evaluate(NEW => {
    const out = {};
    for (const g of BACKEND.gamesAll()) { const a = BACKEND.analysisOf(g.id); if (!a) continue;
      a.moves.forEach((r, i) => { if (r && NEW.includes(r.tag)) (out[r.tag] = out[r.tag] || []).push([g.id, i + 1]); }); }
    return out;
  }, NEW);
  console.log(`${name}: neue Befunde`, JSON.stringify(Object.fromEntries(Object.entries(found).map(([k, v]) => [k, v.length]))));
  // Philipps Partie, Halbzug 9 = 5.Lxe5
  await page.evaluate(() => openGame("gm-lxe5", 9));
  await page.waitForFunction(() => view === "review" && review && review.analysis, null, { timeout: 30000 });
  await page.waitForTimeout(500);
  const t = await page.textContent("#panel");
  ok(/Läuferpaar abgegeben/.test(t) && /Mit Lxe5 gibst du deinen Läufer für einen Springer her/.test(t), `${name}: 5.Lxe5 zeigt „Läuferpaar abgegeben“`);
  ok(!/Entwicklung vernachlässigt/.test(t), `${name}: 5.Lxe5 nicht mehr „Entwicklung vernachlässigt“`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-lxe5.png`) });
  // je neuem Befund ein Beispiel aus den echten Partien in der Partieanalyse
  for (const tag of NEW) {
    const hit = (found[tag] || []).find(([id]) => id !== "gm-lxe5");
    if (!hit) { if (args.length) console.log(`${name}: kein Fall für ${tag}`); continue; }
    await page.evaluate(([id, ply]) => openGame(id, ply), hit);
    await page.waitForFunction(() => view === "review" && review && review.analysis, null, { timeout: 30000 });
    await page.waitForTimeout(400);
    ok(new RegExp(tag).test(await page.textContent("#panel")), `${name}: Partieanalyse zeigt ${tag} (Halbzug ${hit[1]})`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-${tag.split(" ")[0].toLowerCase()}.png`) });
  }
  ok(!errors.length, `${name}: keine Fehler in der Konsole ${errors.slice(0, 3).join(" | ")}`);
  await ctx.close();
}
await run({ width: 1280, height: 900 }, "pc");
await run({ width: 390, height: 844 }, "handy");
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "alle Tests ok");
process.exit(fail ? 1 : 0);
