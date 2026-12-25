// Browser-Test (25.12.): 8.Sxb5 gegen Bartolomeo1979 ist !! (Opfer beim Zurückschlagen). Rechnet die Partie mit der echten
// Engine der App und prüft, dass eine alte Analyse (Klasse "best") beim Laden nachgezogen wird. Aufruf: node tests/opfer-browser.mjs
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const si = process.argv.indexOf("--shots"), SHOTS = si >= 0 ? process.argv[si + 1] : null;
const SAN = "d4 d5 c4 dxc4 e4 e6 Nc3 a6 Nf3 b5 a4 c6 axb5 cxb5 Nxb5 Bb4+ Bd2 Bxd2+ Qxd2 axb5 Rxa8 Bb7 Ra7 Bxe4 Be2 Nf6 Ne5 Bxg2 Rg1 Ne4 Qe3 Qb6 Rxf7 Qa5+ Kd1 Qa1+ Qc1 Nxf2+ Rxf2 Qa4+ Qc2 Qa1+ Qc1 Qa4+ Ke1 Qb4+ Qc3 Qxc3+ bxc3 Bd5 Rxg7 h6 Bh5+ Kd8 Nf7+ Kc7 Nxh8+ Kd6 Nf7+".split(" ");
let fail = 0;
const ok = (c, m) => { if (!c) fail++; console.log(c ? "ok:" : "FEHLER:", m); };
const MIME = { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json", ".svg": "image/svg+xml", ".webmanifest": "application/json", ".png": "image/png" };
const server = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(new URL(q.url, "http://x").pathname));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r);
});
await new Promise(res => server.listen(0, res));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1380, height: 830 } }), errors = [];
await page.route(/api\.chess\.com|supabase\.co/, r => r.abort());
page.on("pageerror", e => { if (!/Failed to fetch/.test(e.message)) errors.push(e.message); });
await page.goto(`http://localhost:${server.address().port}/index.html`);
await page.waitForFunction(() => window.BACKEND);
const r = await page.evaluate(async SAN => {
  const an = await import("./js/analysis.js"), { Board } = await import("./js/pc.js");
  const b = new Board(), moves = SAN.map(s => { const x = b.c.move(s); return x.from + x.to + (x.promotion || ""); });
  const a = await an.analyze(BACKEND.engine, moves, () => {}, undefined, true);
  const neu = a.moves.map(m => m.cls), p = a.pos[14], q = a.pos[15];
  a.moves[14].cls = "best"; delete a.moves[14].good; a.xv = "26:1";   // Stand vor der Änderung
  await BACKEND.store.putMany("games", [["opfer", { id: "opfer", source: "chess.com", end_time: 1766690560, time_class: "rapid", white: "Ich", black: "Gegner",
    white_elo: 898, black_elo: 814, result: "1-0", me_white: 1, opening: "", moves, pgn: "", url: "" }]]);
  await BACKEND.store.put("analysis", "opfer", a, { sync: null });
  BACKEND.bump(); await BACKEND.refreshTexts();
  const x = BACKEND.analysisOf("opfer").moves;
  openGame("opfer", 15);
  return { neu: neu[14], brillant: neu.map((c, i) => c === "brilliant" ? SAN[i] : 0).filter(Boolean), alt: x[14].cls, good: x[14].good, p, q };
}, SAN);
console.log(JSON.stringify(r));
ok(r.neu === "brilliant", "neue Analyse: Sxb5 ist !!");
ok(r.alt === "brilliant", "alte Analyse wird auf !! nachgezogen");
await page.waitForSelector("#explain:not([hidden])");
const ex = await page.textContent("#explain");
ok(/Sxb5.*Brillant/.test(ex) && /Opfer/.test(ex), `Anzeige: ${ex.trim().slice(0, 300)}`);
if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "sxb5.png") });
ok(!errors.length, `keine Fehler im Browser ${errors.join(" | ")}`);
await browser.close(); server.close();
process.exit(fail ? 1 : 0);
