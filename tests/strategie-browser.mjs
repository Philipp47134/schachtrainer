// Browser-Test Phase H9: Thema "Dauerhafte Schwaechen zugelassen" (strat) im Schwaechenprofil, Lernkonto und beim Ueben.
// Aufruf: node tests/strategie-browser.mjs [import_analysis*.json ...] [--shots Ordner]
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
  // Erklaerungen auf die aktuelle Regel-Version bringen (das macht die App beim Start im Hintergrund)
  const t0 = Date.now();
  await page.evaluate(() => BACKEND.refreshTexts());
  const info = await page.evaluate(() => {
    const out = { strat: 0, me: 0, tags: {} };
    for (const [gid, t] of BACKEND.themed()) for (const e of t.errors) if (e.themes.includes("strat")) { out.strat++; if (e.me) out.me++; out.tags[e.strat] = (out.tags[e.strat] || 0) + 1; }
    return out;
  });
  console.log(`${name}: Erklärungen neu in ${Math.round((Date.now() - t0) / 1000)} s, Strategie-Fehler: ${info.strat} (eigene ${info.me})`, JSON.stringify(info.tags));
  ok(info.strat > 0, `${name}: Fehler mit Strategie-Befund gefunden`);
  const prof = await page.evaluate(() => BACKEND.call("profile"));
  const ps = prof.themes.find(t => t.id === "strat");
  ok(ps && ps.count === info.me && Array.isArray(ps.kinds), `${name}: Profil zählt ${ps && ps.count} eigene, Befunde ${ps && JSON.stringify(ps.kinds)}`);
  const k = await page.evaluate(() => BACKEND.call("konto"));
  const ks = k.themes.find(t => t.id === "strat");
  ok(!!ks && ks.sources.games.errors >= 0, `${name}: Lernkonto hat das Thema (Wert ${ks && ks.score}, ${ks && ks.level})`);
  // Oberflaeche: Mein Stand > Schwaechen
  await page.click("#tab-stand");
  await page.click('#subnav [data-sub="weak"]');
  await page.waitForFunction(() => /Schwächen aus/.test(document.querySelector("#panel h2")?.textContent || ""), null, { timeout: 30000 });
  const txt = await page.textContent("#panel");
  ok(/Dauerhafte Schwächen zugelassen/.test(txt), `${name}: Schwächen-Seite zeigt das Thema`);
  if (info.me) ok(/Welche: /.test(txt), `${name}: Schwächen-Seite nennt die Befunde`);
  if (SHOTS) { await page.$$eval("#panel .weak h3", hs => { const h = hs.find(x => /Dauerhafte/.test(x.textContent)); if (h) h.scrollIntoView(); }); await page.screenshot({ path: path.join(SHOTS, `${name}-schwaechen.png`) }); }
  // Lernkonto-Detail
  await page.evaluate(() => { weakSub = "konto"; kontoTheme = "strat"; kontoPanel(); });
  const det = await page.textContent("#panel");
  ok(/Dauerhafte Schwächen zugelassen/.test(det) && /Lektion: /.test(det), `${name}: Lernkonto-Detail mit Lektion`);
  if (info.me) ok(/Welche Schwächen: /.test(det), `${name}: Lernkonto-Tipp nennt die Befunde`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-lernkonto.png`) });
  // Dazu ueben -> Aufgabe aus einem Strategie-Fehler
  const tr = await page.$('#panel [data-train="strat"]:not([disabled])');
  if (tr && info.me) {
    await page.click('#panel [data-train="strat"]:not([disabled])');   // nicht tr: die Seite baut sich kurz nach dem Start noch einmal neu auf
    await page.waitForFunction(() => view === "train" && puzzle && puzzle.id, null, { timeout: 30000 }).catch(() => {});
    const pz = await page.evaluate(() => puzzle ? { id: puzzle.id, themes: puzzle.themes } : null);
    ok(pz && pz.themes.includes("Dauerhafte Schwächen zugelassen"), `${name}: Üben öffnet Aufgabe zum Thema ${pz && JSON.stringify(pz.themes)}`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-aufgabe.png`) });
  }
  // H10: Verdopplung / Plan der besten Variante in der Partieanalyse (nur wenn die Daten so einen Fall enthalten)
  const h10 = await page.evaluate(() => {
    for (const g of BACKEND.gamesAll()) { const a = BACKEND.analysisOf(g.id); if (!a) continue;
      for (let i = 0; i < a.moves.length; i++) { const r = a.moves[i]; if (r && (r.tag === "Verdopplung zugelassen" || /mit dem Plan/.test(r.text || ""))) return { id: g.id, ply: i + 1, tag: r.tag }; } }
    return null;
  });
  if (h10) {
    await page.evaluate(([id, ply]) => openGame(id, ply), [h10.id, h10.ply]);
    await page.waitForFunction(() => view === "review" && review && review.analysis, null, { timeout: 30000 });
    await page.waitForTimeout(500);
    const rt = await page.textContent("#panel");
    ok(/Verdopplung zugelassen|mit dem Plan/.test(rt), `${name}: Partieanalyse zeigt H10 (${h10.tag}, Halbzug ${h10.ply})`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-h10.png`) });
  } else console.log(`${name}: kein H10-Fall in diesen Partien`);
  ok(!errors.length, `${name}: keine Fehler in der Konsole ${errors.slice(0, 3).join(" | ")}`);
  await ctx.close();
}
await run({ width: 1280, height: 900 }, "pc");
await run({ width: 390, height: 844 }, "handy");
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "alle Tests ok");
process.exit(fail ? 1 : 0);
