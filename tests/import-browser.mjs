// Browser-Test Import/Export (Phase G3): PGN einfügen, PGN-Datei, Lichess (Antwort nachgestellt, lichess.org ist im Test gesperrt),
// doppelte Partien, Fehlermeldungen, Partie öffnen + analysieren, PGN speichern, Lichess nur auf Klick.
// Aufruf: node tests/import-browser.mjs [--shots Ordner]. Braucht Playwright + Chromium.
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
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, acceptDownloads: true });
  await ctx.route("https://api.chess.com/**", r => r.abort());
  let liCalls = [];
  await ctx.route("https://lichess.org/**", r => {
    liCalls.push(r.request().url());
    if (/games\/user\/niemand_da/.test(r.request().url())) return r.fulfill({ status: 404, body: "" });
    return r.fulfill({ status: 200, contentType: "application/x-ndjson", headers: { "Access-Control-Allow-Origin": "*" }, body: LICHESS });
  });
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", e => { if (!/Failed to fetch/.test(e.message)) errors.push(e.message); });
  page.on("console", m => { if (m.type() === "error" && !/chess\.com|Failed to load resource|net::|Failed to fetch/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://localhost:${server.address().port}/index.html`);
  await page.waitForFunction(() => window.BACKEND, null, { timeout: 60000 });
  await page.click("#tab-games");
  await page.waitForTimeout(1500);
  ok(liCalls.length === 0, `${name}: ohne Klick keine Anfrage an Lichess`);
  await page.click("#imp-open");
  await page.waitForSelector("#imp-text");
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-import.png`), fullPage: false });
  // PGN einfügen
  await page.fill("#imp-text", PGN);
  await page.click("#imp-go");
  await page.waitForSelector("#imp-msg p");
  let t = await page.textContent("#imp-msg");
  ok(/1 Partie importiert/.test(t) && /Partie 2: dein Name kommt nicht vor/.test(t) && /Partie 3: Zug 2\. Ke3 ist nicht möglich/.test(t), `${name}: PGN – 1 übernommen, 2 mit Grund abgelehnt (${t.replace(/\s+/g, " ")})`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-pgn-ergebnis.png`) });
  // Noch einmal: doppelt
  await page.click("#imp-go");
  await page.waitForFunction(() => /schon da/.test(document.querySelector("#imp-msg").textContent));
  ok(/0 Partien importiert, 1 war schon da/.test(await page.textContent("#imp-msg")), `${name}: doppelte Partie erkannt`);
  // Farbe erzwingen: Partie 2 als Weiß
  await page.selectOption("#imp-side", "w");
  await page.fill("#imp-text", PGN.split("\n\n[White \"Fremd\"]")[1] ? '[White "Fremd"]' + PGN.split('[White "Fremd"]')[1].split("[White")[0] : "");
  await page.click("#imp-go");
  await page.waitForFunction(() => /importiert/.test(document.querySelector("#imp-msg").textContent));
  ok(/1 Partie importiert/.test(await page.textContent("#imp-msg")), `${name}: mit „Ich hatte Weiß“ übernommen`);
  await page.selectOption("#imp-side", "");
  // PGN-Datei
  const file = path.join(os.tmpdir(), "g3-test.pgn");
  fs.writeFileSync(file, `[White "Datei"]\n[Black "MrPi314159265358"]\n[Result "1/2-1/2"]\n\n1. c4 e5 2. Nc3 Nf6 1/2-1/2\n`);
  await page.setInputFiles("#imp-file", file);
  await page.waitForFunction(() => /1 Partie importiert/.test(document.querySelector("#imp-msg").textContent));
  ok(true, `${name}: PGN-Datei importiert`);
  // Lichess: unbekannter Name, dann echter Ablauf
  await page.fill("#li-user", "niemand_da");
  await page.click("#li-go");
  await page.waitForSelector("#li-msg .bad-text");
  ok(/kennt den Namen „niemand_da“ nicht/.test(await page.textContent("#li-msg")), `${name}: Lichess 404 verständlich gemeldet`);
  await page.fill("#li-user", "Philipp_Li");
  await page.selectOption("#li-max", "10");
  await page.click("#li-go");
  await page.waitForFunction(() => /importiert/.test(document.querySelector("#li-msg").textContent));
  t = await page.textContent("#li-msg");
  const last = liCalls[liCalls.length - 1];
  ok(/1 Partie importiert/.test(t) && /Variante chess960/.test(t) && /max=10/.test(last) && /games\/user\/Philipp_Li/.test(last), `${name}: Lichess – 1 übernommen, Chess960 übersprungen, Anfrage ${last}`);
  ok(await page.evaluate(() => localStorage.getItem("lichessUser")) === "Philipp_Li", `${name}: Lichess-Name gemerkt`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-lichess.png`) });
  // Export: alle importierten
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#exp-imp")]);
  const txt = fs.readFileSync(await dl.path(), "utf8");
  ok((txt.match(/\[Event /g) || []).length === 4 && /1\. e4 d5 2\. exd5 Qxd5 3\. Nc3 Qa5 4\. d4 Nf6 0-1/.test(txt) && dl.suggestedFilename() === "schachtrainer-importiert.pgn", `${name}: Export importierter Partien (4 Partien, Datei ${dl.suggestedFilename()})`);
  // Liste
  await page.click("#imp-back");
  await page.waitForSelector(".row");
  const rows = await page.$$eval(".row", r => r.map(x => x.textContent.replace(/\s+/g, " ")));
  ok(rows.length === 4 && rows.some(r => /Gegner2 1400.*Lichess, Blitz/.test(r)) && rows.some(r => /Gegner1 1480.*Lichess, Rapid/.test(r)) && rows.some(r => /PGN, Importiert/.test(r)), `${name}: Liste zeigt Quelle und Spielart`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-liste.png`) });
  // Partie öffnen: Analyse startet, Link zu Lichess, PGN speichern
  await page.click('.row[data-id="lichess:q7ZvsdUF"]');
  await page.waitForSelector("[data-rtab]");
  ok(/Auf Lichess ansehen/.test(await page.textContent("#panel")) && !(await page.$("#board .flip")) , `${name}: Partie geöffnet, Link „Auf Lichess ansehen“`);
  await page.waitForFunction(() => BACKEND.analysisOf("lichess:q7ZvsdUF"), null, { timeout: 120000 });
  ok(true, `${name}: Stockfish hat die importierte Partie analysiert`);
  await page.click('[data-rtab="rate"]');
  await page.waitForSelector(".accs", { timeout: 30000 });
  await page.click('[data-rtab="more"]');
  const [d1] = await Promise.all([page.waitForEvent("download"), page.click("#pgn-save")]);
  const one = fs.readFileSync(await d1.path(), "utf8");
  ok(/\[Site "https:\/\/lichess.org\/q7ZvsdUF"\]/.test(one) && /\[White "Gegner2"\]/.test(one) && /0-1\n$/.test(one), `${name}: einzelne Partie als PGN gespeichert (${d1.suggestedFilename()})`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-partie.png`) });
  // Abgleich: importierte Partie steht im Ausgang wie eine Bot-Partie
  ok(await page.evaluate(() => BACKEND.store.has("outbox", "botgames|lichess:q7ZvsdUF")), `${name}: Partie wird zwischen Geräten abgeglichen`);
  ok(!errors.length, `${name}: keine Fehler in der Konsole ${errors.join(" | ")}`);
  await ctx.close();
}
await run({ width: 1280, height: 860 }, "pc");
await run({ width: 390, height: 844 }, "handy");
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "alles ok");
process.exit(fail ? 1 : 0);
