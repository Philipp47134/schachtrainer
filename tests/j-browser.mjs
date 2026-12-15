// Browser-Test Phase J (Mechanismus aus der Variante, verpasster Gewinn mit Mechanismus): Echte Partien aus Gold/Kontrolle
// mit ihrer Nachanalyse laden, Texte neu berechnen lassen und in der Partieanalyse prüfen, dass der neue Text erscheint.
// Aufruf: node tests/j-browser.mjs <import_analysis*.json ...> [--shots Ordner]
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
const SETS = { gold: [JSON.parse(fs.readFileSync(path.join(here, "gold.json"), "utf8")), JSON.parse(fs.readFileSync(path.join(here, "gold-deep.json"), "utf8")).deep],
  kontrolle: [JSON.parse(fs.readFileSync(path.join(here, "kontrolle.json"), "utf8")), JSON.parse(fs.readFileSync(path.join(here, "kontrolle-deep.json"), "utf8")).deep] };
const FAELLE = [["gold", 115, "Gabel zugelassen", /Der Springer auf c6 greift den Läufer auf e7 und den Turm auf b8 gleichzeitig an/],
  ["kontrolle", 1040, "Verteidiger beseitigt", /tauscht mit Dxd3 Txd3 die Dame auf d3 ab, die den Bauern auf e4 gedeckt hat/],
  ["kontrolle", 1026, "Figur gefangen", /Läufer auf c5 in der Falle/],
  ["gold", 88, "Gabel übersehen", /Se5 gewinnt Material\. Nach Se5 greift der Springer auf e5 die Dame auf d7 und den Springer auf c6/],
  ["gold", 134, "Rochaderecht verloren", /antwortet Dh4\+, und dein König muss nach e2 ausweichen/],
  ["kontrolle", 1102, "Gewinn bleibt", /weiter klar besser/],
  ["gold", 41, "Figur ins Abseits", /Mit Sf5 stünde er auf f5 und kontrollierte 8/]];
const all = {};
for (const f of args) Object.assign(all, JSON.parse(fs.readFileSync(f, "utf8")));
const src = [];
for (const [set, id] of FAELLE) {
  const g = SETS[set][0].find(x => x.id === id), a = all[g.game];
  if (!a) { console.log("FEHLER: Partie fehlt:", set, id, "(Aufruf mit den import_analysis*.json)"); process.exitCode = 1; continue; }
  if (src.some(s => s.id === g.game)) continue;
  const an = JSON.parse(JSON.stringify(a));
  // Nachanalyse aus dem Testsatz für alle Stellungen dieser Partie, die im Satz vorkommen
  for (const [s2, i2] of FAELLE) { const h = SETS[s2][0].find(x => x.id === i2); if (h.game === g.game) an.moves[h.ply].deep = SETS[s2][1][i2]; }
  an.dv = 2; an.zv = 1;   // Zusatzsuche gilt als erledigt (eigener Test: zusatz-browser.mjs)
  src.push({ id: g.game, moves: an.moves.map(m => m.uci), analysis: an, me_white: g.ply % 2 === 0 ? 1 : 0 });
}
const games = src.map((g, k) => {
  const last = g.analysis.pos.at(-1).cp, me = g.me_white;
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
  for (const [set, id, tag, re] of FAELLE) {
    const g = SETS[set][0].find(x => x.id === id);
    if (!src.some(s => s.id === g.game)) continue;
    await page.evaluate(([gid, ply]) => openGame(gid, ply), [g.game, g.ply + 1]);
    await page.waitForFunction(() => view === "review" && review && review.analysis, null, { timeout: 30000 });
    await page.waitForTimeout(500);
    const t = await page.textContent("#panel");
    ok(t.includes(tag) && re.test(t), `${name}: ${set} #${id} zeigt „${tag}“`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-${set}-${id}.png`) });
  }
  ok(!errors.length, `${name}: keine Fehler in der Konsole ${errors.slice(0, 3).join(" | ")}`);
  await ctx.close();
}
await run({ width: 1280, height: 900 }, "pc");
await run({ width: 390, height: 844 }, "handy");
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "alle Tests ok");
process.exit(fail ? 1 : 0);
