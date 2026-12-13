// Browser-Test Phase B6/B8: Begruendung guter Zuege und persoenlicher Hinweis zu haeufigen Fehlertypen in der Partieanalyse.
// Aufruf: node tests/gute-zuege-browser.mjs [import_analysis*.json ...] [--shots Ordner]
// Ohne Dateien: tests/kompakt-partien.json (8 Partien). Braucht Playwright + Chromium. chess.com und Supabase sind gesperrt.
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
// Partien: Seite und Ergebnis kuenstlich (Ergebnis aus der letzten Bewertung), Zuege und Analyse echt
const src = [];
if (args.length) for (const f of args) for (const [id, a] of Object.entries(JSON.parse(fs.readFileSync(f, "utf8")))) src.push({ id, moves: a.moves.map(m => m.uci), analysis: a });
else for (const g of JSON.parse(fs.readFileSync(path.join(here, "kompakt-partien.json"), "utf8"))) src.push(g);
const games = src.map((g, k) => {
  const last = g.analysis.pos.at(-1).cp, me = g.me_white ?? (k % 2 ? 1 : 0);
  return { id: g.id, source: "chess.com", end_time: 1765000000 + k, time_class: ["rapid", "blitz"][k % 2], white: me ? "Ich" : "Gegner" + k, black: me ? "Gegner" + k : "Ich",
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
  const t0 = Date.now();
  await page.evaluate(() => BACKEND.refreshTexts());
  // Zuege mit Begruendung (!!, !, bester Zug) und eigene Fehler mit haeufigem Typ suchen
  const info = await page.evaluate(() => {
    const out = { good: { brilliant: 0, great: 0, best: 0 }, firstGood: null, firstGreat: null, tips: 0, tipRepeat: 0 };
    const tc = BACKEND.tagCounts();
    for (const g of BACKEND.gamesAll()) {
      const a = BACKEND.analysisOf(g.id); if (!a) continue;
      const seen = new Map();
      a.moves.forEach((m, i) => {
        if (m.good) { out.good[m.cls]++; if (!out.firstGood) out.firstGood = [g.id, i + 1]; if (m.cls !== "best" && !out.firstGreat) out.firstGreat = [g.id, i + 1]; }
        if (m.tip && (i % 2 === 0) === !!g.me_white) { out.tips++; const k = m.tag + "|" + m.tip; if (seen.has(k)) out.tipRepeat++; seen.set(k, 1); }
        if (!out.often && m.tag && (i % 2 === 0) === !!g.me_white && ["mistake", "blunder", "miss"].includes(m.cls) && tc.n[m.tag] >= 3) out.often = [g.id, i + 1, m.tag, tc.n[m.tag]];
      });
    }
    return out;
  });
  console.log(`${name}: Texte neu in ${Math.round((Date.now() - t0) / 1000)} s, Begründungen ${JSON.stringify(info.good)}, eigene Tipps ${info.tips}, davon in derselben Partie wiederholt ${info.tipRepeat}`);
  ok(info.good.best + info.good.great + info.good.brilliant > 0, `${name}: Begründungen für gute Züge berechnet`);
  const target = info.firstGreat || info.firstGood;
  await page.evaluate(([id, at]) => openGame(id, at), target);
  await page.waitForSelector("#explain:not([hidden])");
  const ex = await page.textContent("#explain");
  ok(/zweitbeste|Opfer|gewinnt|Gabel|matt|Schach|Sicherheit|Fesselung|Spieß|Abzug|Freibauer/.test(ex), `${name}: Analyse zeigt Begründung: ${ex.slice(0, 160)}`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-guter-zug.png`) });
  if (info.often) {
    await page.evaluate(([id, at]) => openGame(id, at), info.often);
    await page.waitForSelector("#explain:not([hidden])");
    const e2 = await page.textContent("#explain");
    ok(e2.includes("Das passiert dir öfter") && e2.includes(String(info.often[3]) + "-mal"), `${name}: persönlicher Hinweis bei „${info.often[2]}“ (${info.often[3]}-mal)`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-haeufig.png`) });
  } else console.log(`${name}: kein Fehlertyp mit 3+ Vorkommen in diesen Partien`);
  ok(!errors.length, `${name}: keine Fehler in der Konsole ${errors.slice(0, 3).join(" | ")}`);
  await ctx.close();
}
await run({ width: 1280, height: 900 }, "pc");
await run({ width: 390, height: 844 }, "handy");
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "alle Tests ok");
process.exit(fail ? 1 : 0);
