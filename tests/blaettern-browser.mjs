// Browser-Test: Vor- und Zurückblättern (Pfeiltasten, Knöpfe) auf allen Brettern:
// Aufgabe, Konvertieren, Lektion, laufende Bot-Partie, Partieanalyse.
// Aufruf: node tests/blaettern-browser.mjs [--shots Ordner]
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
for (const f of args) for (const [id, a] of Object.entries(JSON.parse(fs.readFileSync(f, "utf8")))) src.push({ id, moves: a.moves.map(m => m.uci), analysis: a });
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
  await page.waitForFunction(() => window.BACKEND && typeof timer !== "undefined" && timer, null, { timeout: 60000 });
  await page.evaluate(async gs => {
    await BACKEND.store.putMany("games", gs.map(g => [g.id, { ...g, analysis: undefined }]));
    for (const g of gs) await BACKEND.store.put("analysis", g.id, g.analysis, { sync: null });
    BACKEND.bump();
  }, games.map((g, k) => ({ ...g, analysis: src[k].analysis })));
  const st = () => page.evaluate(() => ({ fen: board.fen, side: board.side, legal: board.legal.length, note: document.querySelector("#looknote")?.textContent || "", at: look && look.at }));
  const key = async (k, n = 1) => { for (let i = 0; i < n; i++) await page.keyboard.press(k); return st(); };
  const btn = async k => { await page.click(`[data-nav="${k}"]`); return st(); };
  const shot = async t => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-${t}.png`) }); };
  const boardClick = async () => { const b = await page.locator("#board").boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); return st(); };
  const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";
  const posAt = (moves, n) => page.evaluate(([m, n]) => positionsOf(m.slice(0, n)).at(-1).fen, [moves, n]);

  // --- Aufgabe ---
  const pid = await page.evaluate(() => { const a = BACKEND.analysisOf("gm-lxe5");
    for (let i = 6; i < a.moves.length; i++) if (a.moves[i].best && a.moves[i].loss >= .02 && BACKEND.puzzle("gm-lxe5:" + (i + 1))) return "gm-lxe5:" + (i + 1); return null; });
  ok(pid, `${name}: Aufgabe gefunden ${pid}`);
  await page.evaluate(p => openPuzzle("id=" + encodeURIComponent(p)), pid);
  await page.waitForFunction(() => view === "train" && puzzle && puzzle.state === "ask");
  const pm = await page.evaluate(() => puzzle.moves), live = await st();
  let s = await key("ArrowLeft", 2);
  ok(s.fen === await posAt(pm, pm.length - 2) && !s.side && !s.legal, `${name}: Aufgabe, 2x Pfeil links zeigt die Stellung 2 Halbzüge vorher, ohne Ziehen`);
  ok(/Du siehst gerade Zug/.test(s.note), `${name}: Hinweis "${s.note}"`);
  await shot("aufgabe-zurueck");
  s = await btn("first"); ok(s.fen === START_FEN && /Ausgangsstellung/.test(s.note), `${name}: Knopf zum Anfang`);
  s = await btn("prev"); ok(s.fen === START_FEN, `${name}: am Anfang bleibt es stehen`);
  s = await btn("last"); ok(JSON.stringify(s) === JSON.stringify(live), `${name}: Knopf ans Ende = Aufgabe wieder lösbar`);
  await key("ArrowLeft"); s = await key("ArrowRight"); ok(JSON.stringify(s) === JSON.stringify(live), `${name}: links, rechts = aktuelle Stellung`);
  await key("ArrowLeft", 3); s = await boardClick(); ok(s.fen === live.fen && s.legal === live.legal, `${name}: Klick aufs Brett = aktuelle Stellung`);
  await key("ArrowLeft"); await page.click("#look-live"); s = await st(); ok(JSON.stringify(s) === JSON.stringify(live), `${name}: Knopf "Zur aktuellen Stellung"`);
  // lösen: mehrzügig möglich, danach läuft die Idee, Pfeil links hält sie an
  await page.evaluate(() => solve(puzzle.best));
  for (let i = 0; i < 4; i++) {
    await page.waitForFunction(() => puzzle.state !== "wait", null, { timeout: 60000 });
    if (await page.evaluate(() => puzzle.state === "ask")) await page.evaluate(() => solve(puzzle.best));
  }
  await page.waitForFunction(() => puzzle.state === "done");
  const done = await page.evaluate(() => ({ m: [...puzzle.moves, puzzle.mine], pv: puzzle.pv, after: puzzle.after.fen }));
  if (done.pv.length) {
    await page.waitForFunction(() => idea && idea.i >= 0, null, { timeout: 10000 });
    s = await key("ArrowLeft"); await page.waitForTimeout(2500);
    ok(await page.evaluate(() => !idea), `${name}: Pfeiltaste hält das Vorspielen der Idee an`);
    s = await btn("last"); if (s.fen === done.after) s = await btn("last");
    ok(s.fen === await posAt([...done.m, ...done.pv], done.m.length + done.pv.length), `${name}: nach der Lösung vorwärts bis ans Ende der Idee`);
  }
  await btn("first"); s = await btn("last"); ok(s.fen === done.after && !s.note, `${name}: zurück zur Stellung nach der Lösung`);

  // --- Konvertieren ---
  await page.evaluate(() => { window.realCall = BACKEND.call.bind(BACKEND); const c = realCall;
    BACKEND.call = async (p, d) => { if (p === "bot" && window.slowBot) await new Promise(r => setTimeout(r, window.slowBot)); return c(p, d); };
    openConv("8073666d-5ac8-4c49-8ed3-69ee30de953d"); });
  await page.waitForFunction(() => view === "train" && trainMode === "conv" && cv && cv.legal, null, { timeout: 90000 });
  const cm = await page.evaluate(() => cv.moves), clive = await st();
  s = await key("ArrowLeft", 3); ok(s.fen === await posAt(cm, cm.length - 3) && !s.legal, `${name}: Konvertieren zurück`);
  ok(await page.evaluate(() => +document.querySelector(".moves .on").dataset.ply === look.at), `${name}: Zugliste markiert den gezeigten Zug`);
  await shot("konvertieren-zurueck");
  await page.click('.moves button[data-ply="4"]'); s = await st(); ok(s.fen === await posAt(cm, 4), `${name}: Klick in die Zugliste`);
  s = await btn("last"); ok(JSON.stringify(s) === JSON.stringify(clive), `${name}: Konvertieren weiter spielbar`);
  // während der Bot überlegt zurückblättern: sein Zug reißt einen nicht heraus
  await page.evaluate(() => { window.slowBot = 2500; convMove(cv.legal[0]); });
  await page.waitForFunction(n => cv.moves.length === n + 1 && cv.busy, cm.length);
  await page.waitForTimeout(200); s = await key("ArrowLeft", 2);
  const during = s.fen;
  await page.waitForFunction(() => !cv.busy, null, { timeout: 60000 }); s = await st();
  ok(s.fen === during && /Zug/.test(s.note), `${name}: Bot zieht, die alte Stellung bleibt stehen`);
  s = await btn("last"); ok(s.fen === await page.evaluate(() => cv.fen) && s.legal > 0, `${name}: danach zur neuen Stellung, Ziehen möglich`);
  // Aufgeben: Idee wird vorgespielt, Pfeil hält an, Zurück führt zum Partieende
  await page.click("#cv-resign");
  await page.waitForFunction(() => sol && sol.i >= 1, null, { timeout: 90000 });
  s = await key("ArrowLeft"); const held1 = s.fen; await page.waitForTimeout(2600);
  ok((await st()).fen === held1, `${name}: Vorspielen der Lösung angehalten`);
  s = await key("ArrowRight"); ok(s.fen !== held1, `${name}: Lösung selbst weiterblättern`);
  await page.click("#sol-stop"); s = await st();
  ok(await page.evaluate(() => !sol && !look && board.fen === cv.fen), `${name}: zurück zum Partieende`);

  // --- Lektion: eigene Eröffnung (Zugfolge) und feste Lektion ---
  await page.evaluate(() => setView("learn"));
  ok(await page.evaluate(() => getComputedStyle(document.querySelector("#controls")).visibility === "hidden"), `${name}: Lektionsliste ohne Knöpfe`);
  await page.evaluate(() => openLesson(LESSONS[0].id));
  ok(await page.locator('[data-nav="prev"]').isVisible(), `${name}: Lektion zeigt die Pfeil-Knöpfe`);
  const l0 = await st();
  await page.evaluate(() => lessonMove(LESSONS[0].steps[0].ok[0]));
  await page.waitForFunction(() => lesson.state === "ok");
  const l1 = await st(); s = await key("Home"); ok(s.fen === l0.fen && s.fen !== l1.fen, `${name}: Lektion zurück zum Anfang der Übung`);
  await shot("lektion-zurueck");
  s = await key("End"); ok(JSON.stringify(s) === JSON.stringify(l1), `${name}: Lektion wieder aktuell`);
  await page.evaluate(() => { setView("learn"); lesson = { L: { id: "my|x", my: true, cat: "open", title: "T", text: "t", steps: [{ moves: ["e2e4", "e7e5"], fen: lessonPos(lessonPos(START + " w KQkq - 0 1", "e2e4").fen, "e7e5").fen, ask: "?", ok: ["g1f3"], hint: "", good: "gut" }] }, errs: [], hints: [] }; lessonStep(0); });
  s = await key("ArrowLeft", 2); ok(s.fen === START_FEN, `${name}: eigene Eröffnung zurück bis zur Grundstellung`);
  await key("End"); s = await st(); ok(s.legal > 0, `${name}: eigene Eröffnung wieder spielbar`);

  // --- laufende Bot-Partie ---
  await page.evaluate(() => { window.slowBot = 0; setView("play"); setup.level = 800; setup.color = "w"; setup.time = "600+0"; startGame(); });
  await page.waitForFunction(() => play && !play.busy && play.legal.length);
  for (const m of ["e2e4", "d2d3"]) { await page.evaluate(u => playMove(u), m); await page.waitForFunction(() => !play.busy, null, { timeout: 60000 }); }
  const gm = await page.evaluate(() => play.moves);
  s = await key("ArrowLeft", 2); ok(s.fen === await posAt(gm, gm.length - 2) && !s.legal, `${name}: laufende Partie zurück`);
  await shot("partie-zurueck");
  await key("Home"); ok(/Ausgangsstellung/.test(await page.textContent("#panel")), `${name}: laufende Partie, Ausgangsstellung`);
  await key("End"); s = await st(); ok(s.legal > 0 && s.fen === await page.evaluate(() => play.fen), `${name}: laufende Partie, weiter spielbar`);

  // --- Partieanalyse ---
  await page.evaluate(() => openGame("gm-lxe5", 10));
  await page.waitForFunction(() => view === "review" && review && review.analysis);
  await key("ArrowLeft", 2); ok(await page.evaluate(() => ply) === 8, `${name}: Partieanalyse zurück`);
  ok(!errors.length, `${name}: keine Fehler in der Konsole ${errors.slice(0, 3).join(" | ")}`);
  await ctx.close();
}
await Promise.all([run({ width: 1280, height: 900 }, "pc"), run({ width: 390, height: 844 }, "handy")]);   // gleichzeitig, spart Zeit
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "alle Tests ok");
process.exit(fail ? 1 : 0);
