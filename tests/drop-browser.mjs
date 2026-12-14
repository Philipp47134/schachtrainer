// Browser-Test: PGN-Datei ins Fenster ziehen, importierte Partien zwischen vielen neueren chess.com-Partien finden
// (Knopf „Importierte Partien zeigen“, Filter „Lichess / PGN“). Aufruf: node tests/drop-browser.mjs [--shots Ordner]
// Braucht Playwright + Chromium.
import fs from "fs";
import http from "http";
import path from "path";
import os from "os";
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
const PGN = `[Event "Rated Rapid game"]
[Site "https://lichess.org/AbCd1234"]
[UTCDate "2026.12.01"]
[UTCTime "18:00:00"]
[White "MrPi314159265358"]
[Black "Gegner1"]
[Result "1-0"]
[WhiteElo "1500"]
[BlackElo "1480"]
[TimeControl "600+0"]

1. e4 e5 2. Nf3 {gut} Nc6 (2... d6) 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 1-0

[White "Fremd"]
[Black "Unbekannt"]
[Result "*"]

1. d4 d5 *

[White "MrPi314159265358"]
[Black "Gegner3"]
[Result "0-1"]

1. e4 e5 2. Ke3 *
`;
const LICHESS = [
  { id: "q7ZvsdUF", variant: "standard", speed: "blitz", status: "mate", lastMoveAt: 1765100000000,
    players: { white: { user: { name: "Gegner2", id: "gegner2" }, rating: 1400 }, black: { user: { name: "Philipp_Li", id: "philipp_li" }, rating: 1450 } },
    winner: "black", opening: { name: "Scandinavian Defense" }, moves: "e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6" },
  { id: "x960x960", variant: "chess960", speed: "blitz", status: "resign", players: {}, moves: "e4" },
].map(o => JSON.stringify(o)).join("\n") + "\n";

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
  // 150 neuere chess.com-Partien: die importierten (2026.12.01 und ohne Datum) stehen danach weit unten
  await page.evaluate(async () => {
    const rows = [];
    for (let k = 0; k < 150; k++) rows.push([`cc${k}`, { id: `cc${k}`, source: "chess.com", end_time: 1767000000 - k * 600, time_class: "rapid", white: "MrPi314159265358", black: "G" + k,
      white_elo: 800, black_elo: 800, result: "1-0", me_white: 1, opening: "", moves: ["e2e4", "e7e5"], pgn: "", url: "" }]);
    await BACKEND.store.putMany("games", rows); BACKEND.bump();
    localStorage.setItem("chesscomUser", "MrPi314159265358");
  });
  await page.click("#tab-games");
  await page.waitForFunction(() => /150 Partien/.test(document.querySelector("#panel").textContent), null, { timeout: 20000 });
  // Datei ins Fenster ziehen (wie aus dem Explorer)
  const dt = await page.evaluateHandle(t => { const d = new DataTransfer(); d.items.add(new File([t], "lichess_partien.pgn", { type: "" })); return d; }, PGN);
  await page.dispatchEvent("#panel", "dragover", { dataTransfer: dt });
  ok(await page.evaluate(() => document.body.classList.contains("dropping")), `${name}: Hinweis beim Ziehen sichtbar`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-ziehen.png`) });
  await page.dispatchEvent("#panel", "drop", { dataTransfer: dt });
  await page.waitForSelector("#imp-msg .good-text", { timeout: 20000 });
  const msg = await page.textContent("#imp-msg");
  ok(/1 Partie importiert/.test(msg), `${name}: Datei ins Fenster gezogen -> „${msg.replace(/\s+/g, " ").slice(0, 120)}“`);
  ok(!(await page.evaluate(() => document.body.classList.contains("dropping"))), `${name}: Hinweis wieder weg`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-importiert.png`) });
  // erste Seite der Liste (alle Quellen) zeigt sie nicht: genau das war das Problem
  await page.click("[data-showimp]");
  await page.waitForFunction(() => view === "games" && /1 Partien/.test(document.querySelector("#panel h2").textContent), null, { timeout: 20000 });
  const rows = await page.$$eval("#panel .row", r => r.map(x => x.textContent));
  ok(rows.length === 1 && rows.every(t => /Lichess|PGN/.test(t)), `${name}: „Importierte Partien zeigen“ listet ${rows.length} Partien: ${rows.map(t => t.replace(/\s+/g, " ").trim().slice(0, 40)).join(" | ")}`);
  ok(await page.$eval("#f-src", s => s.value === "imp" && /Lichess \/ PGN \(1\)/.test(s.selectedOptions[0].textContent)), `${name}: Filter „Lichess / PGN (1)“ gesetzt`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-liste.png`) });
  await page.selectOption("#f-src", "");
  ok(/151 Partien/.test(await page.textContent("#panel h2")), `${name}: alle Quellen: 151 Partien`);
  // gleiche Datei nochmal: nichts doppelt
  await page.dispatchEvent("#panel", "drop", { dataTransfer: dt });
  await page.waitForFunction(() => /schon da/.test(document.querySelector("#imp-msg")?.textContent || ""), null, { timeout: 20000 });
  ok(true, `${name}: zweites Ziehen erkennt die Partien als schon vorhanden`);
  // falscher Dateityp
  const bad = await page.evaluateHandle(() => { const d = new DataTransfer(); d.items.add(new File(["x"], "bild.png", { type: "image/png" })); return d; });
  await page.dispatchEvent("#panel", "drop", { dataTransfer: bad });
  ok(/PGN-Datei/.test(await page.textContent("#imp-msg")), `${name}: falsche Datei wird abgelehnt`);
  ok(!errors.length, `${name}: keine Fehler in der Konsole ${errors.slice(0, 3).join(" | ")}`);
  await ctx.close();
}
await run({ width: 1280, height: 800 }, "pc");
await run({ width: 390, height: 844 }, "handy");
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "alles ok");
process.exit(fail ? 1 : 0);
