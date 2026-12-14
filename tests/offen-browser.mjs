// Browser-Test der letzten offenen Punkte: D3 (Aufgabe speichert Zug, Zeit, Tipp), D5 (Lektion speichert Fehler je Schritt,
// Lernkonto zeigt sie), E6 (Trainingspartie mit Schwerpunkt aus dem Lernkonto, Bot bekommt ihn), A1 (Warteschlange fuer den Abgleich).
// Aufruf: node tests/offen-browser.mjs [import_analysis*.json ...] [--shots Ordner]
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
  await page.evaluate(() => BACKEND.refreshTexts());

  // ---------- D3: Aufgabe mit Tipp loesen ----------
  await page.evaluate(() => { trainMode = "tasks"; trainTheme = ""; setView("train"); openPuzzle(); });
  await page.waitForFunction(() => view === "train" && puzzle && puzzle.id && puzzle.state === "ask", null, { timeout: 60000 });
  await page.waitForTimeout(1200);
  await page.click("#hint");
  const best = await page.evaluate(() => puzzle.best);
  await page.evaluate(u => onMove(u), best);
  await page.waitForFunction(() => puzzle.state === "done" || (puzzle.state === "ask" && puzzle.step > 1), null, { timeout: 60000 });
  // mehrzuegig: weiter mit den besten Zuegen
  for (let i = 0; i < 6; i++) {
    const st = await page.evaluate(() => puzzle.state);
    if (st === "done") break;
    await page.evaluate(() => onMove(puzzle.best));
    await page.waitForFunction(() => puzzle.state === "done" || puzzle.state === "ask", null, { timeout: 60000 });
    await page.waitForTimeout(300);
  }
  await page.waitForFunction(() => BACKEND.store.all("puzzle_log").length > 0, null, { timeout: 30000 });
  const log = await page.evaluate(() => BACKEND.store.all("puzzle_log").at(-1));
  ok(log.uci === best && log.hint === 1 && typeof log.sec === "number" && log.sec >= 1 && log.ok === 1, `${name}: Aufgabe gespeichert mit Zug ${log.uci}, ${log.sec} s, Tipp ${log.hint}`);
  ok(await page.evaluate(id => BACKEND.store.m.outbox.has("puzzle_log|" + id), log.id), `${name}: Aufgaben-Eintrag steht in der Abgleich-Warteschlange`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-aufgabe.png`) });

  // ---------- D5: Lektion mit einem Fehler und einem Tipp ----------
  const L = await page.evaluate(() => { const L = window.LESSONS.find(x => !x.my && x.steps.length >= 2 && x.steps[0].ok && x.steps[0].ok.length); setView("learn"); openLesson(L.id); return { id: L.id, title: L.title, n: L.steps.length, weak: L.weak }; });
  await page.waitForFunction(() => lesson && lesson.state === "ask", null, { timeout: 10000 });
  for (let i = 0; i < L.n; i++) {
    await page.waitForFunction(k => lesson.i === k && (lesson.state === "ask" || lesson.state === "ok"), i, { timeout: 15000 });
    if (await page.evaluate(() => lesson.state === "ask")) {
      if (i === 0) {   // erst ein falscher Zug, dann Tipp
        const wrong = await page.evaluate(() => { const s = lesson.L.steps[lesson.i], also = s.also || {}; return lesson.pos.legal.find(m => !s.ok.includes(m) && !also[m]); });
        await page.evaluate(u => onMove(u), wrong);
        await page.waitForFunction(() => lesson.state === "ask", null, { timeout: 10000 });
        if (await page.$("#l-hint:not([disabled])")) await page.click("#l-hint");
        else await page.evaluate(() => { lesson.hinted = true; if (!lesson.hints.includes(lesson.i)) lesson.hints.push(lesson.i); });
      }
      await page.evaluate(() => onMove(lesson.L.steps[lesson.i].ok[0]));
      await page.waitForFunction(() => lesson.state === "ok", null, { timeout: 15000 });
    }
    await page.click("#l-go");
  }
  await page.waitForFunction(() => lesson.state === "end", null, { timeout: 10000 });
  await page.waitForFunction(id => [...BACKEND.store.m.meta.keys()].some(k => k.startsWith("lessonrun|")), L.id, { timeout: 10000 });
  const run1 = await page.evaluate(() => [...BACKEND.store.m.meta].filter(([k]) => k.startsWith("lessonrun|")).map(([, v]) => v)[0]);
  ok(run1.lid === L.id && run1.steps.length === L.n && run1.steps[0] === 1 && run1.errors === 1 && run1.hints.includes(0), `${name}: Lektion „${L.title}“ gespeichert: Fehler je Schritt ${JSON.stringify(run1.steps)}, Tipp bei ${JSON.stringify(run1.hints)}`);
  const ob = await page.evaluate(id => [...BACKEND.store.m.outbox.keys()].filter(k => k.startsWith("lesson")), L.id);
  ok(ob.includes("lesson|" + L.id) && ob.includes("lessonrun|" + run1.id), `${name}: Warteschlange ohne doppelte Art: ${JSON.stringify(ob)}`);
  const th = L.weak[0] === "collapse" ? "conv" : L.weak[0];
  await page.evaluate(t => { weakSub = "konto"; kontoTheme = t; setView("weak"); }, th);
  await page.waitForFunction(() => /Lektionen/.test(document.querySelector("#panel").textContent), null, { timeout: 30000 });
  await page.waitForTimeout(500);
  const det = await page.textContent("#panel");
  ok(/zuletzt 1 Fehler/.test(det), `${name}: Lernkonto zeigt „zuletzt 1 Fehler“ bei der Lektion`);
  if (SHOTS) { await page.$$eval("#panel td", tds => { const t = tds.find(x => /Lektionen/.test(x.textContent)); if (t) t.scrollIntoView(); }); await page.screenshot({ path: path.join(SHOTS, `${name}-lernkonto.png`) }); }

  // ---------- E6: Trainingspartie mit Schwerpunkt ----------
  const T = await page.evaluate(() => BACKEND.call("today?target=1000&done="));
  const bot = T.items.find(i => i.kind === "bot");
  const k = await page.evaluate(() => BACKEND.call("konto"));
  const expect = k.themes.filter(t => t.recurring && t.score != null).slice(0, 3).map(t => t.id);
  console.log(`${name}: Lernkonto-Fokus ${JSON.stringify(expect)}, Bot-Punkt: ${bot && bot.text}`);
  ok(bot && bot.theme && /Schwerpunkt: /.test(bot.text), `${name}: Heute-Plan nennt Schwerpunkt ${bot && bot.theme}`);
  await page.evaluate(() => setView("today"));
  await page.waitForSelector('#panel [data-tgo="bot"]', { timeout: 30000 });
  if (SHOTS) { await page.$eval('#panel [data-tgo="bot"]', b => b.scrollIntoView()); await page.screenshot({ path: path.join(SHOTS, `${name}-heute.png`) }); }
  await page.click('#panel [data-tgo="bot"]');
  await page.waitForSelector("#focus", { timeout: 10000 });
  const ft = await page.textContent("#focus");
  ok(new RegExp(bot.themeName).test(ft), `${name}: Spielen zeigt „${ft.trim()}“`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-spielen.png`) });
  await page.evaluate(() => { window.__bot = []; const orig = BACKEND.call.bind(BACKEND); BACKEND.call = (p, d) => { if (p === "bot") window.__bot.push(d); return orig(p, d); }; setup.color = "b"; });
  await page.click("#start");
  await page.waitForFunction(() => window.__bot.length > 0, null, { timeout: 60000 });
  const sent = await page.evaluate(() => window.__bot[0]);
  ok(sent.focus === bot.theme && sent.trainer === true, `${name}: Bot-Anfrage enthält Schwerpunkt ${sent.focus}`);
  const w = await page.evaluate(t => import("./js/weakness.js").then(m => { const a = m.weights(BACKEND.profile()), b = m.focusWeights(a, t); return [a[t], b[t]]; }), bot.theme);
  ok(w[1] > w[0], `${name}: Gewicht für ${bot.theme} ${w[0].toFixed(2)} → ${w[1].toFixed(2)}`);
  ok(!errors.length, `${name}: keine Fehler in der Konsole ${errors.slice(0, 3).join(" | ")}`);
  await ctx.close();
}
await run({ width: 1280, height: 800 }, "pc");
await run({ width: 390, height: 844 }, "handy");
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "alles ok");
process.exit(fail ? 1 : 0);
