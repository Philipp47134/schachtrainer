// Browser-Test Brillante Züge: Liste, Filter, Öffnen am Zug, Zurück an dieselbe Stelle, Mitwachsen (PC + Handy).
// Aufruf: node tests/brillant-browser.mjs [import_analysis.json] [--shots Ordner]
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
const here = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(here, "..");
const args = process.argv.slice(2), si = args.indexOf("--shots"), SHOTS = si >= 0 ? args.splice(si, 2)[1] : null;
const FILE = args[0] || "/mnt/project-files/schach-v4/data/import_analysis.json";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let fail = 0;
const log = (c, m) => { if (!c) { fail++; console.log("FEHLER:", m); } else console.log("ok:", m); };
const src = Object.entries(JSON.parse(fs.readFileSync(FILE, "utf8"))), t0 = Math.floor(Date.now() / 1000) - 60;
const games = src.map(([id, a], k) => {
  const last = a.pos.at(-1).cp;
  return { id, source: "chess.com", end_time: t0 - k * 9000, time_class: ["rapid", "bullet", "blitz"][(k % 2 ? 0 : 1) + (k % 4 === 0 ? 1 : 0)], white: k % 2 ? "Ich" : "Gegner" + k, black: k % 2 ? "Gegner" + k : "Ich", white_elo: 800, black_elo: 800,
    result: last > 150 ? "1-0" : last < -150 ? "0-1" : "1/2-1/2", me_white: k % 2, opening: "", moves: a.moves.map(m => m.uci), pgn: "", url: "" };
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
  const ok = (c, m) => log(c, `[${name}] ${m}`);
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await ctx.route("https://api.chess.com/**", r => r.abort());
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", e => { if (!/Failed to fetch/.test(e.message)) errors.push(e.message); });
  page.on("console", m => { if (m.type() === "error" && !/chess\.com|Failed to load resource|net::|Failed to fetch/.test(m.text())) errors.push(m.text()); });
  const shot = async n => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-${n}.png`) }); };
  const text = s => page.textContent(s), wide = async m => ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nichts läuft seitlich raus: " + m + (await page.evaluate(() => [...document.querySelectorAll("body *")].filter(e => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 3).map(e => " " + e.tagName + "#" + e.id + "." + e.className + " " + e.textContent.slice(0, 20)).join())));
  await page.goto(`http://localhost:${server.address().port}/index.html`);
  await page.waitForFunction(() => window.BACKEND && typeof poll === "function" && typeof loadBrilliants === "function", null, { timeout: 60000 });
  await page.evaluate(() => { BACKEND.autoSet(false); setView("brilliant"); });
  await page.waitForFunction(() => /Noch keiner gefunden/.test(document.querySelector("#panel").textContent));
  ok(true, "leer: Hinweis statt leerer Liste");
  await page.evaluate(async ([gs, as]) => {
    await BACKEND.store.putMany("games", gs.map(g => [g.id, g]));
    for (const [id, a] of as) await BACKEND.store.put("analysis", id, a, { sync: null });
    BACKEND.bump(); await BACKEND.refreshTexts(); poll();
  }, [games, src]);
  await page.waitForSelector(".bri", { timeout: 60000 });
  // Gegenprobe unabhängig von backend.brilliants: Zählung, wie sie jede einzelne Partieanalyse anzeigt
  const want = await page.evaluate(async () => { const out = []; for (const x of games) { const g = await api("game?id=" + x.id); g.analysis.moves.forEach((m, i) => { if ((i % 2 === 0) === !!g.me_white && shownCls(g, i) === "brilliant") out.push([g.id + ":" + (i + 1), g.time_class]); }); } return out; });
  await page.evaluate(() => loadBrilliants());
  const n = async () => +(await text("#panel h2")).split(" ")[0];
  ok(want.some(w => w[1] === "bullet") && await n() === want.filter(w => w[1] !== "bullet").length, `Standard ohne Bullet: ${await n()} Züge`);
  await wide("Liste"); await shot("1-liste");
  await page.selectOption("#bri-tc", "");
  ok(await n() === want.length, `alle Spielarten: ${want.length} Züge wie in den einzelnen Partien`);
  while (await page.$("#bri-more")) await page.click("#bri-more");
  const got = await page.$$eval(".bri", els => els.map(e => e.dataset.bri + ":" + e.dataset.at));
  ok([...got].sort().join() === want.map(w => w[0]).sort().join(), "genau dieselben Züge, keiner fehlt oder ist doppelt");
  const k = got.length - 1;
  await page.locator(".bri").nth(k).scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => [document.querySelector("#panel").scrollTop, scrollY]);
  await page.locator(".bri").nth(k).click();
  await page.waitForFunction(() => view === "review" && document.querySelector("#explain .head"));
  ok(await page.evaluate(x => review.id + ":" + ply === x, got[k]) && /Brillant/.test(await text("#explain .head")), "Klick öffnet die Partie genau am Zug");
  ok(await page.evaluate(() => document.querySelector("#board").getBoundingClientRect().top >= 0 && document.querySelector("#board").getBoundingClientRect().top < innerHeight / 2), "Brett ist sofort im Bild");
  await wide("Partie"); await shot("2-partie");
  ok(/Brillante Züge/.test(await text("#back")), "Zurück-Knopf führt zur Liste");
  await page.click("#back"); await page.waitForSelector(".bri");
  await page.waitForTimeout(200);
  const after = await page.evaluate(() => [document.querySelector("#panel").scrollTop, scrollY]);
  ok(before.every((v, i) => Math.abs(v - after[i]) < 3) && before.some(v => v > 0), `dieselbe Stelle der Liste (${before} / ${after})`);
  await page.click('[data-sub="games"]'); await page.waitForSelector(".row"); await shot("3-partien");
  await page.locator(".row").first().click(); await page.waitForSelector("#back");
  ok(/Alle Partien/.test(await text("#back")), "aus der Partienliste geöffnet: zurück zu Alle Partien");
  // Mein Stand → Brillante Züge: dieselbe Liste, Reiter bleibt Mein Stand, auch nach Partie und Neuladen
  const on = () => page.$$eval("#tab-games.on, #tab-stand.on, #subnav button.on", els => els.map(e => e.textContent).join(" > "));
  const all = +want.length, STAND = "Mein Stand > Brillante Züge";
  await page.click("#tab-stand"); await page.click('#subnav [data-sub="brilliant"]'); await page.waitForSelector(".bri");
  ok(await on() === STAND && await n() === all, `Mein Stand: ${await on()}, ${await n()} Züge`);
  await wide("Mein Stand"); await shot("4-stand");
  await page.locator(".bri").first().click(); await page.waitForFunction(() => view === "review" && document.querySelector("#back"));
  await page.click("#back"); await page.waitForSelector(".bri");
  ok(await on() === STAND, "zurück aus der Partie: " + await on());
  await page.click("#tab-games"); await page.click('#subnav [data-sub="brilliant"]'); await page.waitForSelector(".bri");
  ok(await on() === "Partien > Brillante Züge", "über Partien: " + await on());
  await page.click("#tab-stand"); await page.waitForSelector(".bri");
  ok(await on() === STAND, "Mein Stand merkt sich die Liste: " + await on());
  await page.reload(); await page.waitForFunction(() => typeof poll === "function" && typeof loadBrilliants === "function" && document.querySelector("#tab-stand").onclick);
  await page.click("#tab-stand"); await page.waitForSelector(".bri", { timeout: 60000 });
  ok(await on() === STAND, "auch nach Neuladen: " + await on());
  await page.click('#subnav [data-sub="goal"]');
  ok(await on() === "Mein Stand > Ziel", "Wechsel zu Ziel: " + await on());
  ok(!errors.length, "keine Fehler in der Konsole" + (errors.length ? ": " + errors.join(" | ") : ""));
  await ctx.close();
}
await Promise.all([run({ width: 1335, height: 900 }, "pc"), run({ width: 390, height: 844 }, "handy")]);
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "alle Tests ok");
process.exit(fail ? 1 : 0);
