// Browser-Test Partieanalyse-Knoepfe: "Partie" | "Bewertung" | "Warum verloren?", immer nur ein Bereich offen.
// Aufruf: node tests/knoepfe-browser.mjs [--shots Ordner]. Braucht Playwright + Chromium.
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
const MIME = { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json", ".svg": "image/svg+xml", ".webmanifest": "application/json", ".png": "image/png" };
const server = await new Promise(res => {
  const s = http.createServer((q, r) => {
    const f = path.join(ROOT, decodeURIComponent(new URL(q.url, "http://x").pathname));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r);
  });
  s.listen(0, () => res(s));
});
// Verlorene Partie mit Patzer (Damenverlust) und Matt
const PGN = `[White "MrPi314159265358"]\n[Black "Gegner"]\n[Result "0-1"]\n[TimeControl "600+0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 Bc5 5. O-O d6 6. Qe2 Bg4 7. h3 Nd4 8. Qd1 Bxf3 9. gxf3 Qd7 10. Kh2 Qxh3+ 11. Kg1 Nxf3# 0-1\n`;
const browser = await chromium.launch();
async function run(viewport, name) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await ctx.route("https://api.chess.com/**", r => r.abort());
  await ctx.route("https://lichess.org/**", r => r.abort());
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", e => { if (!/Failed to fetch/.test(e.message)) errors.push(e.message); });
  page.on("console", m => { if (m.type() === "error" && !/chess\.com|Failed to load resource|net::|Failed to fetch/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://localhost:${server.address().port}/index.html`);
  await page.waitForFunction(() => window.BACKEND, null, { timeout: 60000 });
  await page.click("#tab-games");
  await page.click("#imp-open");
  await page.fill("#imp-text", PGN);
  await page.click("#imp-go");
  await page.waitForFunction(() => /1 Partie importiert/.test(document.querySelector("#imp-msg").textContent));
  await page.click("#imp-back");
  await page.click(".row");
  await page.waitForSelector("[data-rtab]");
  await page.waitForFunction(() => document.querySelector('[data-rtab="why"]'), null, { timeout: 180000 });
  const tabs = await page.$$eval("[data-rtab]", b => b.map(x => x.textContent));
  ok(tabs.join("|") === "Partie|Bewertung|Warum verloren?", `${name}: drei Knöpfe (${tabs.join(", ")})`);
  const vis = () => page.$$eval("[data-rsec]", s => s.filter(x => !x.hidden).map(x => x.dataset.rsec).join(","));
  ok(await vis() === "why" && await page.isVisible("#why"), `${name}: „Warum verloren?“ ist bei Niederlage zuerst offen`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-warum.png`) });
  await page.click('[data-rtab="rate"]');
  ok(await vis() === "rate" && await page.isVisible(".accs") && /Game Rating/.test(await page.textContent(".accs")) && /Patzer/.test(await page.textContent('[data-rsec="rate"] table')), `${name}: Bewertung zeigt Genauigkeit, Game Rating und Zugarten`);
  const cb = await page.$('[data-rsec="rate"] button.cnt[data-cls="best"]');
  ok(!!cb, `${name}: Zahlen in der Zugarten-Tabelle sind klickbar`);
  if (cb) {
    await cb.click();
    const t1 = await page.textContent("#cnt-info");
    await cb.click();
    const t2 = await page.textContent("#cnt-info");
    ok(/Zug 1 von \d+/.test(t1) && (/von 1 /.test(t1) || /Zug 2 von/.test(t2)), `${name}: Klick springt zu den Zügen dieser Art (${t1} | ${t2})`);
  }
  // Buchzuege: eigene Zeile in der Zaehlung, Brett-Zeichen und Ueberschrift beim Durchklicken
  const bookN = await page.$$eval('[data-rsec="rate"] button.cnt[data-cls="book"]', b => b.map(x => +x.textContent));
  ok(bookN.length === 2 && bookN.every(k => k >= 3), `${name}: Zählung hat Buchzüge für beide Seiten (${bookN.join("/")})`);
  await page.click('.moves button[data-ply="1"]');
  ok(/Buchzug/.test(await page.textContent("#explain .head")) && !!(await page.$("#board .mark.book")), `${name}: Zug 1 zeigt beim Durchklicken „Buchzug“ und Buch-Zeichen auf dem Brett`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-bewertung.png`) });
  await page.click('[data-rtab="more"]');
  ok(await vis() === "more" && await page.isVisible("#graph") && await page.isVisible("#pgn-save"), `${name}: Partie zeigt Graph und PGN speichern`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-partie.png`) });
  await page.click("#err-next");
  ok(await vis() === "more", `${name}: gewählter Bereich bleibt beim Durchklicken offen`);
  ok(await page.isVisible(".moves") && await page.isVisible("#err-next"), `${name}: Zugliste und Fehler-Knöpfe immer sichtbar`);
  ok(!errors.length, `${name}: keine Fehler in der Konsole ${errors.join(" | ")}`);
  await ctx.close();
}
await run({ width: 1280, height: 860 }, "pc");
await run({ width: 390, height: 844 }, "handy");
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "alles ok");
process.exit(fail ? 1 : 0);
