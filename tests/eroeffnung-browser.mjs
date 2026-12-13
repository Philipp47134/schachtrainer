// Browser-Test der Eroeffnungsanalyse (Phase I): Ansicht Mein Stand > Eroeffnungen, Details, Buchzuege in der Partieanalyse.
// Aufruf: node tests/eroeffnung-browser.mjs [import_analysis*.json ...] [--shots Ordner]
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
  page.on("pageerror", e => { if (!/Failed to fetch/.test(e.message)) errors.push(e.message); });   // chess.com ist im Test gesperrt
  page.on("console", m => { if (m.type() === "error" && !/chess\.com|Failed to load resource|net::|Failed to fetch/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://localhost:${server.address().port}/index.html`);
  await page.waitForFunction(() => window.BACKEND, null, { timeout: 60000 });
  await page.evaluate(async gs => {
    await BACKEND.store.putMany("games", gs.map(g => [g.id, { ...g, analysis: undefined }]));
    for (const g of gs) await BACKEND.store.put("analysis", g.id, g.analysis, { sync: null });
    BACKEND.bump();
  }, games.map((g, k) => ({ ...g, analysis: src[k].analysis })));
  // Hintergrund-Erkennung abwarten
  const t0 = Date.now();
  await page.evaluate(() => BACKEND.fillOpenings());
  await page.waitForFunction(n => BACKEND.gamesAll().filter(g => g.eroe).length >= n, games.length, { timeout: 120000 });
  const fillMs = Date.now() - t0;
  const st = await page.evaluate(() => BACKEND.call("openings?tc="));
  ok(!st.loading && st.games === games.length, `${name}: Statistik über ${st.games} Partien (Erkennung im Hintergrund ${fillMs} ms, parallel zur Neuberechnung der Erklärungen)`);
  await page.click("#tab-stand");
  await page.click('#subnav [data-sub="open"]');
  await page.waitForSelector("#panel h2");
  const txt = await page.textContent("#panel");
  ok(/Deine Eröffnungen/.test(txt) && /Mit Weiß/.test(txt) && /Mit Schwarz/.test(txt), `${name}: Ansicht Eröffnungen mit Weiß/Schwarz`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-uebersicht.png`), fullPage: false });
  if (SHOTS) { await page.$eval("table.otab", t => t.scrollIntoView()); await page.screenshot({ path: path.join(SHOTS, `${name}-tabelle.png`) }); }
  const fam = await page.$("tr.click[data-ofam]");
  ok(!!fam, `${name}: Eröffnung anklickbar`);
  if (fam) {
    await fam.click();
    const t2 = await page.textContent("#panel");
    ok(/← Alle Eröffnungen/.test(t2) && /Variante/.test(t2), `${name}: Detailansicht mit Varianten`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-details.png`) });
    const row = await page.$("#panel button.row[data-ogame]");
    if (row) {
      await row.click();
      await page.waitForSelector(".moves");
      const bl = await page.textContent(".book-line").catch(() => "");
      ok(/Eröffnungsbuch/.test(bl), `${name}: Partieanalyse zeigt Buchtiefe: ${bl.trim().slice(0, 120)}`);
      ok(await page.$$eval(".moves .badge.book", x => x.length) > 0, `${name}: Buchzüge in der Zugliste markiert`);
      if (await page.$("#dev-go")) { await page.click("#dev-go"); ok(true, `${name}: Sprung zur Abweichung`); }
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-partie.png`) });
    }
  }
  // Vorschlag "Üben" oeffnet die Aufgabe
  await page.click("#tab-stand"); await page.click('#subnav [data-sub="open"]'); await page.waitForSelector("#panel h2");
  const pz = await page.$("[data-opz]");
  if (pz) { await pz.click(); await page.waitForFunction(() => view === "train" && puzzle, null, { timeout: 20000 }).catch(() => {}); ok(await page.evaluate(() => view === "train" && !!puzzle), `${name}: Üben öffnet die Aufgabe`); }
  // Partienliste zeigt den neuen Namen
  await page.click("#tab-games");
  const lst = await page.textContent("#panel");
  ok(/Game|Defense|Opening|Gambit|Attack/.test(lst), `${name}: Partienliste mit Eröffnungsnamen`);
  // I7: Lernkonto zaehlt Fehler je Eroeffnung, Heute hat den Punkt "Eroeffnung ueben"
  const k = await page.evaluate(() => BACKEND.call("konto"));
  const kop = k.themes.find(t => t.id === "opening");
  const jeN = st.jeEroeffnung.filter(o => o.errs).length;
  ok(kop && Array.isArray(kop.openings) && kop.openings.length === Math.min(8, jeN), `${name}: Lernkonto-Thema Eröffnung mit ${kop && kop.openings ? kop.openings.length : 0} Eröffnungen (Statistik: ${jeN})`);
  if (kop && kop.openings && kop.openings.length) {
    await page.evaluate(() => { weakSub = "konto"; kontoTheme = "opening"; setView("weak"); });
    await page.waitForSelector("table.kopen", { timeout: 20000 });
    const kt = await page.textContent("#panel");
    const o0 = kop.openings[0];
    ok(/Fehler je Eröffnung/.test(kt) && kt.includes(o0.family) && kt.includes(`${o0.errs} in ${o0.games}`), `${name}: Tabelle Fehler je Eröffnung (${o0.family}: ${o0.errs} in ${o0.games})`);
    if (SHOTS) { await page.$eval("table.kopen", t => t.scrollIntoView()); await page.screenshot({ path: path.join(SHOTS, `${name}-lernkonto.png`) }); }
    await page.click("#k-open"); await page.waitForSelector("#panel h2");
    ok(await page.evaluate(() => view === "open"), `${name}: Knopf führt zur Eröffnungsstatistik`);
  }
  const td = await page.evaluate(() => BACKEND.call("today?target=1000"));
  const opItem = td.items.find(i => i.kind === "opening");
  ok(!st.typical.some(t => t.puzzle) || !!opItem, `${name}: Heute: ${opItem ? opItem.text : "kein wiederholter Eröffnungsfehler mit Aufgabe"}`);
  ok(!(await page.$("#errbox")) && !errors.length, `${name}: keine Fehler (${errors.join(" | ").slice(0, 300)})`);
  await ctx.close();
  return st;
}
const st = await run({ width: 1280, height: 900 }, "pc");
await run({ width: 390, height: 844 }, "handy");
console.log(`\nFamilien ${st.families.length}, typische Fehler ${st.typical.length}, Vorschläge: ${st.tips.map(t => t.kind).join(", ") || "keine"}`);
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "Alles richtig.");
process.exit(fail ? 1 : 0);
