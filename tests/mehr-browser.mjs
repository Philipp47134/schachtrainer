// Browser-Test „Mehr Partien analysieren“: läuft nur auf Klick, Häppchen zu 10, Anhalten, wartet bei verdeckter App, Akku-Hinweis.
// Aufruf: node tests/mehr-browser.mjs [--shots Ordner]
// Nimmt tests/kompakt-partien.json (8 analysierte Partien) und 14 kurze, noch nicht ausgewertete Partien (schnell zu rechnen).
// Braucht Playwright + Chromium. chess.com und Supabase sind gesperrt.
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
const src = JSON.parse(fs.readFileSync(path.join(here, "kompakt-partien.json"), "utf8"));
const base = (id, k, moves, me) => ({ id, source: "chess.com", end_time: 1765000000 + k, time_class: "rapid", white: me ? "Ich" : "G" + k, black: me ? "G" + k : "Ich",
  white_elo: 800, black_elo: 800, result: "1/2-1/2", me_white: me, opening: "", moves, pgn: "", url: "" });
const done = src.map((g, k) => ({ ...base(g.id, k, g.moves, g.me_white ?? k % 2), analysis: g.analysis }));
const SHORT = [["e2e4", "e7e5", "g1f3", "b8c6"], ["d2d4", "d7d5", "c2c4", "e7e6"], ["e2e4", "c7c5", "g1f3", "d7d6"], ["c2c4", "e7e5", "b1c3", "g8f6"], ["e2e4", "e7e6", "d2d4", "d7d5"]];
const open = Array.from({ length: 14 }, (_, k) => base("offen-" + k, 100 + k, SHORT[k % SHORT.length], k % 2));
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
const st = page => page.evaluate(() => BACKEND.status());
const nOpen = page => page.evaluate(() => BACKEND.openCount());
const setHidden = (page, h) => page.evaluate(h => { Object.defineProperty(document, "hidden", { get: () => h, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }, h);

async function run(viewport, name, akku) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await ctx.route("https://api.chess.com/**", r => r.abort());
  if (akku) await ctx.addInitScript(() => { navigator.getBattery = () => Promise.resolve({ level: 0.2, charging: false, addEventListener() {} }); });
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", e => { if (!/Failed to fetch/.test(e.message)) errors.push(e.message); });
  page.on("console", m => { if (m.type() === "error" && !/chess\.com|Failed to load resource|net::|Failed to fetch/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://localhost:${server.address().port}/index.html`);
  await page.waitForFunction(() => window.BACKEND, null, { timeout: 60000 });
  await page.evaluate(async ([a, b]) => {
    await BACKEND.store.putMany("games", [...a, ...b].map(g => [g.id, { ...g, analysis: undefined }]));
    for (const g of a) await BACKEND.store.put("analysis", g.id, g.analysis, { sync: null });
    BACKEND.bump();
  }, [done, open]);
  await page.waitForTimeout(3000);
  let s = await st(page);
  ok(!s.batch && !s.queue && !s.current && await nOpen(page) === 14, `${name}: ohne Klick läuft nichts (Warteschlange ${s.queue}, offen ${await nOpen(page)})`);
  // Schwächen-Seite: Kasten mit Hinweis
  await page.click("#tab-stand");
  await page.click('#subnav [data-sub="weak"]');
  await page.waitForSelector("#more-box");
  let t = await page.textContent("#more-box");
  ok(/14 Partien sind noch nicht ausgewertet/.test(t) && /nächsten 10 Partien/.test(t) && /Akku/.test(t) && /nur, wenn du hier klickst/.test(t), `${name}: Kasten mit Anzahl, Häppchen und Akku-Hinweis`);
  ok(akku ? /Akku bei 20 %/.test(t) : !/Akku bei/.test(t), `${name}: Warnung bei niedrigem Akku ${akku ? "da" : "nicht da"}`);
  if (SHOTS) { await page.$eval("#more-box", e => e.scrollIntoView()); await page.screenshot({ path: path.join(SHOTS, `${name}-vorher.png`) }); }
  // Verdeckte App: Häppchen wartet
  await setHidden(page, true);
  await page.click("#more-box [data-more]");
  s = await st(page);
  ok(s.batch && s.batch.total === 10, `${name}: Klick startet genau 10 Partien (${s.batch && s.batch.total})`);
  await page.waitForTimeout(4000);
  s = await st(page);
  ok(s.batch && s.batch.done === 0 && s.batch.paused && await nOpen(page) === 14, `${name}: bei verdeckter App wird nicht gerechnet (pausiert ${s.batch && s.batch.paused})`);
  await setHidden(page, false);
  await page.waitForFunction(() => BACKEND.status().batch && BACKEND.status().batch.done >= 2, null, { timeout: 120000 });
  await page.waitForTimeout(1000);
  t = await page.textContent("#more-box");
  ok(/Analyse läuft: \d+ von 10/.test(t) && await page.$("#more-box [data-more-stop]"), `${name}: Kasten zeigt Fortschritt und „Anhalten“`);
  if (SHOTS) { await page.$eval("#more-box", e => e.scrollIntoView()); await page.screenshot({ path: path.join(SHOTS, `${name}-laeuft.png`) }); }
  // Zählen und Klicken im selben Schritt (kurze Testpartien sind in ~1 s fertig)
  const before = await page.evaluate(() => { const n = 14 - BACKEND.openCount(); document.querySelector("#more-box [data-more-stop]").click(); return n; });
  await page.waitForFunction(() => !BACKEND.status().batch, null, { timeout: 60000 });
  await page.waitForTimeout(2000);
  s = await st(page);
  const after = 14 - await nOpen(page);
  ok(!s.queue && !s.current && after >= before && after <= before + 1 && after < 10, `${name}: Anhalten stoppt (vorher ${before}, danach ${after} ausgewertet, Warteschlange ${s.queue})`);
  // Andere Seiten zeigen denselben Kasten
  await page.click("#tab-today"); await page.waitForSelector("#more-box", { timeout: 30000 });
  ok(/noch nicht ausgewertet/.test(await page.textContent("#more-box")), `${name}: Heute hat den Kasten`);
  await page.click("#tab-stand"); await page.click('#subnav [data-sub="prog"]'); await page.waitForSelector("#more-box", { timeout: 30000 });
  ok(true, `${name}: Fortschritt hat den Kasten`);
  ok(!(await page.textContent("#panel")).includes("50 weitere"), `${name}: alter 50er-Knopf ist weg`);
  // Rest-Häppchen bis zum Ende: letzte Runde nimmt nur, was noch offen ist
  while (await nOpen(page) > 0) {
    const n = await nOpen(page);
    await page.evaluate(() => BACKEND.call("more", { n: 10 }));
    s = await st(page);
    ok(s.batch.total === Math.min(10, n), `${name}: Häppchen ${s.batch.total} bei ${n} offenen`);
    await page.waitForFunction(() => !BACKEND.status().batch, null, { timeout: 180000 });
  }
  await page.waitForTimeout(1500);
  ok(!(await page.$("#more-box")), `${name}: alles ausgewertet, Kasten verschwindet`);
  const sec = (await st(page)).sec;
  ok(sec >= 0 && sec < 90, `${name}: gemessene Zeit je Partie ${sec} s fließt in die Schätzung`);
  ok(!errors.length, `${name}: keine Fehler in der Konsole ${errors.slice(0, 3).join(" | ")}`);
  await ctx.close();
}
await run({ width: 1280, height: 900 }, "pc", false);
await run({ width: 390, height: 844 }, "handy", true);
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "alle Tests ok");
process.exit(fail ? 1 : 0);
