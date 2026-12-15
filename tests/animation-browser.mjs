// Browser-Test: Animation in der Partieanalyse (js/ui/animation.js). Spielt die Widerlegung eines eigenen Fehlers Zug fuer Zug ab,
// gelber Pfeil = naechster Zug, rotes Feld = hier faellt Material. Hinweis "zeigt sich erst nach N Zuegen" bei spaeten Folgen.
// Aufruf: node tests/animation-browser.mjs [import_analysis*.json ...] [--shots Ordner]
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
const src = JSON.parse(fs.readFileSync(path.join(here, "gm-partie.json"), "utf8"));
for (const f of args) for (const [id, a] of Object.entries(JSON.parse(fs.readFileSync(f, "utf8"))).slice(0, 25)) src.push({ id, moves: a.moves.map(m => m.uci), analysis: a });
const games = src.map((g, k) => {
  const last = g.analysis.pos.at(-1).cp, me = g.me_white ?? (k % 2 ? 1 : 0);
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
  await page.waitForFunction(() => window.BACKEND && typeof startAnim === "function", null, { timeout: 60000 });
  await page.evaluate(async gs => {
    await BACKEND.store.putMany("games", gs.map(g => [g.id, { ...g, analysis: undefined }]));
    for (const g of gs) await BACKEND.store.put("analysis", g.id, g.analysis, { sync: null });
    BACKEND.bump();
  }, games.map((g, k) => ({ ...g, analysis: src[k].analysis })));
  // Kandidaten: eigene Fehler mit Variante; spaete Folge (key.i >= 2) und sofortige Folge suchen
  const found = await page.evaluate(async ids => {
    let late = null, soon = null, n = 0;
    for (const id of ids) {
      const g = await api("game?id=" + encodeURIComponent(id));
      if (!g.analysis) continue;
      for (let i = 0; i < g.analysis.moves.length && (!late || !soon); i++) {
        const m = g.analysis.moves[i];
        if ((i % 2 === 0) !== !!g.me_white || !BAD.includes(m.cls) || !m.best) continue;
        const r = await animPrepare(g, i + 1, "q"); n++;
        if (!r) continue;
        if (r.late && r.key && !r.key.mate && !late) late = [id, i + 1, r.key.i, r.steps.length, r.steps.map(s => s.san).join(" ")];
        if (!r.late && r.key && !soon) soon = [id, i + 1, r.key.i];
      }
      if (late && soon) break;
    }
    return { late, soon, n };
  }, games.map(g => g.id));
  console.log(name, "geprüft:", found.n, "spät:", JSON.stringify(found.late), "sofort:", JSON.stringify(found.soon));
  ok(found.late, `${name}: Fehler mit später Folge gefunden`);
  if (found.late) {
    const [id, at, ki, len] = found.late;
    await page.evaluate(([id, at]) => openGame(id, at), [id, at]);
    await page.waitForFunction(() => view === "review" && review && review.analysis, null, { timeout: 30000 });
    await page.waitForSelector("#anim-q");
    await page.waitForFunction(() => !$("#anim-hint").hidden, null, { timeout: 10000 });
    const hint = await page.textContent("#anim-hint");
    ok(/erst nach \d+ Zügen/.test(hint), `${name}: Hinweis "${hint}"`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-1-fehler.png`) });
    const fen0 = await page.evaluate(() => board.fen);
    await page.click("#anim-q");
    await page.waitForSelector("#anim .sol-line span");
    const st = await page.evaluate(() => ({ n: anim.info.steps.length, arrow: [...document.querySelectorAll("#board svg.arrows:not(.user) polyline")].map(l => l.getAttribute("stroke")) }));
    ok(st.n === len, `${name}: Variante hat ${st.n} Halbzüge`);
    ok(st.arrow.length === 1 && st.arrow[0] === "rgb(255,170,0)", `${name}: gelber Pfeil auf den nächsten Zug ${JSON.stringify(st.arrow)}`);
    // automatisch abspielen bis zum Schluesselmoment
    await page.waitForFunction(k => anim && anim.i === k, ki, { timeout: 30000 }).catch(async e => { console.log(await page.evaluate(() => JSON.stringify(anim && { i: anim.i, p: anim.playing }))); throw e; });
    await page.waitForTimeout(350);
    const k = await page.evaluate(() => ({ hot: document.querySelectorAll("#board .hot").length, cap: $(".anim-cap").textContent, now: $("#anim .now") && $("#anim .now").textContent, fen: board.fen }));
    ok(k.hot === 1, `${name}: Feld rot markiert`);
    ok(/fällt|Materialbilanz/.test(k.cap), `${name}: Text am Schlüsselmoment "${k.cap}"`);
    ok(k.fen !== fen0, `${name}: Brett zeigt die Variante`);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-2-schluessel.png`) });
    // Steuerung: Pause, zurueck, Pfeiltaste
    await page.evaluate(() => animCtl("first"));
    ok(await page.evaluate(() => anim.i === -1 && !anim.playing), `${name}: Anfang + Pause`);
    await page.keyboard.press("ArrowRight");
    ok(await page.evaluate(() => anim.i === 0), `${name}: Pfeiltaste geht einen Zug der Variante weiter`);
    await page.click('[data-anim="stop"]');
    ok(await page.evaluate(f => !anim && board.fen === f && !$("#anim"), fen0), `${name}: zurück zur Partie`);
    // bessere Variante
    if (await page.$("#anim-p")) {
      await page.click("#anim-p");
      await page.waitForSelector("#anim .sol-line span");
      ok(await page.evaluate(() => anim.info.kind === "p" && anim.info.steps[0].uci === review.analysis.moves[ply - 1].best), `${name}: bessere Variante beginnt mit dem besten Zug`);
      if (SHOTS) { await page.waitForTimeout(1500); await page.screenshot({ path: path.join(SHOTS, `${name}-3-besser.png`) }); }
      await page.keyboard.press("Escape");
      ok(await page.evaluate(() => !anim), `${name}: Esc beendet die Animation`);
    }
    // Navigation in der Partie beendet die Animation
    await page.click("#anim-q"); await page.waitForSelector("#anim .sol-line span");
    await page.evaluate(() => go(ply + 1));
    ok(await page.evaluate(() => !anim && !document.querySelector("#board .hot")), `${name}: Zugwechsel beendet die Animation`);
  }
  if (found.soon) {
    await page.evaluate(([id, at]) => openGame(id, at), found.soon);
    await page.waitForSelector("#anim-q");
    await page.waitForTimeout(800);
    ok(await page.evaluate(() => $("#anim-hint").hidden), `${name}: kein Spät-Hinweis bei sofortiger Folge`);
  }
  ok(!errors.length, `${name}: keine Fehler in der Konsole ${errors.slice(0, 3).join(" | ")}`);
  await ctx.close();
}
await run({ width: 1280, height: 900 }, "pc");
await run({ width: 390, height: 844 }, "handy");
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "alle Tests ok");
process.exit(fail ? 1 : 0);
