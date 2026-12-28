// Browser-Test Merksätze: Hauptfehler in der Partieanalyse, Tagesplan, Abfrage, "passt wieder", Motiv-Training, Checkliste im Bot-Spiel (PC + Handy).
// Aufruf: node tests/merksatz-browser.mjs [import_analysis.json] [--shots Ordner]
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
const here = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(here, "..");
const args = process.argv.slice(2), si = args.indexOf("--shots"), SHOTS = si >= 0 ? args.splice(si, 2)[1] : null;
const FILE = args[0] || "/mnt/project-files/schach-v4/data/import_analysis.json";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let fail = 0;
const log = (c, m) => { if (!c) { fail++; console.log("FEHLER:", m); } else console.log("ok:", m); };
const src = Object.entries(JSON.parse(fs.readFileSync(FILE, "utf8"))).slice(0, 12), t0 = Math.floor(Date.now() / 1000) - 60;
const games = src.map(([id, a], k) => {
  const last = a.pos.at(-1).cp;
  return { id, source: "chess.com", end_time: t0 - k * 5, time_class: "rapid", white: "Gegner" + k, black: "Ich", white_elo: 800, black_elo: 800,
    result: last > 150 ? "1-0" : last < -150 ? "0-1" : "1/2-1/2", me_white: 0, opening: "", moves: a.moves.map(m => m.uci), pgn: "", url: "" };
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
  const ok = (c, m) => log(c, `[${name}] ${m}`);
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await ctx.route("https://api.chess.com/**", r => r.abort());
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", e => { if (!/Failed to fetch/.test(e.message)) errors.push(e.message); });
  page.on("console", m => { if (m.type() === "error" && !/chess\.com|Failed to load resource|net::|Failed to fetch/.test(m.text())) errors.push(m.text()); });
  const shot = async n => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-${n}.png`) }); };
  const text = s => page.textContent(s), wide = async m => ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nichts läuft seitlich raus: " + m + (await page.evaluate(() => [...document.querySelectorAll("body *")].filter(e => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 3).map(e => " " + e.tagName + "#" + e.id + "." + e.className + " " + e.textContent.slice(0, 20)).join())));
  await page.goto(`http://localhost:${server.address().port}/index.html`);
  await page.waitForFunction(() => window.BACKEND && typeof poll === "function" && typeof startMotif === "function", null, { timeout: 60000 });
  await page.evaluate(async ([gs, as]) => {
    await BACKEND.store.putMany("games", gs.map(g => [g.id, g]));
    for (const [id, a] of as) await BACKEND.store.put("analysis", id, a, { sync: null });
    BACKEND.bump(); await BACKEND.refreshTexts(); setView("today");
  }, [games, src]);

  // Tagesplan -> Hauptfehler
  await page.waitForSelector('[data-tgo="main"]', { timeout: 60000 });
  ok(/Hauptfehler festhalten: 3 Partien/.test(await text(".plan")), "Heute: Hauptfehler aus höchstens 3 frischen Partien");
  await shot("1-heute");
  await page.click('[data-tgo="main"]');
  await page.waitForSelector("#rule-text", { timeout: 60000 });
  ok(await page.isVisible("#rule"), "Analyse öffnet gleich beim Hauptfehler");
  ok((await page.$$("#rule")).length === 1 && await page.evaluate(() => ply === review.main.ply), "genau ein Hauptfehler, Brett steht dort");
  await page.click("[data-rule-save]"); await page.waitForSelector("#rule-err:not([hidden])");
  ok(/kurzen Satz/.test(await text("#rule-err")), "leerer Satz wird abgelehnt");
  await page.fill("#rule-text", "Erst schauen, was <b>er</b> droht");
  await page.evaluate(() => { reviewPanel(); });
  ok(await page.inputValue("#rule-text") === "Erst schauen, was <b>er</b> droht", "angefangener Satz übersteht Neuzeichnen");
  await wide("Hauptfehler"); await shot("2-hauptfehler");
  await page.press("#rule-text", "Enter");
  await page.waitForSelector("#rule .rule-text");
  ok((await text("#rule .rule-text")).includes("<b>er</b>"), "gespeichert, HTML bleibt Text");
  await shot("3-gespeichert");
  const st = await page.evaluate(() => { const r = BACKEND.rulesAll()[0]; return { r, ob: BACKEND.store.m.outbox.has("rule|" + r.id), g: review.id }; });
  ok(st.ob && st.r.games[0].gid === st.g, "für den Abgleich vorgemerkt");

  // Gleiches Muster in einer anderen Partie: passt wieder
  const other = await page.evaluate(([th, me]) => BACKEND.gamesAll().filter(g => g.id !== me).find(g => { try { return BACKEND.themesAt(g, BACKEND.mainOf(g.id).ply).includes(th); } catch { return false; } })?.id, [st.r.theme, st.g]);
  ok(!!other, "zweite Partie mit demselben Muster gefunden");
  if (other) {
    await page.evaluate(id => openGame(id, 0, "why"), other);
    await page.waitForSelector("[data-rule-same]", { timeout: 60000 });
    await page.click("[data-rule-same]"); await page.waitForSelector("#rule .rule-text");
    ok(/schon für 2 Partien/.test(await text("#rule")), "„passt wieder“ hängt die Partie an");
  }

  // Liste, Abfrage
  await page.evaluate(async () => { const r = BACKEND.rulesAll()[0]; await BACKEND.store.put("meta", "rule|" + r.id, { ...r, due: 1, t0: 1 }, { sync: null }); setView("today"); });
  await page.waitForSelector('[data-tgo="rule"]');
  await page.evaluate(() => setView("rules"));
  await page.waitForSelector("#r-ask");
  ok(/häufigstes Muster/.test(await text("#panel")) && /von \d+ Partien wieder passiert/.test(await text("#panel")), "Liste zeigt Muster und Wirkung");
  await wide("Merksätze"); await shot("4-liste");
  await page.evaluate(() => setView("today")); await page.waitForSelector('[data-tgo="rule"]');
  await page.click('[data-tgo="rule"]');
  await page.waitForSelector("#q-show");
  ok(await page.isVisible("#board") && !(await text("#panel")).includes("Erst schauen"), "Abfrage zeigt die Stellung, nicht den Satz");
  await shot("5-abfrage");
  await page.click("#q-show"); await page.waitForSelector("[data-rate]"); await shot("6-aufgedeckt");
  await page.click('[data-rate="1"]'); await page.waitForSelector("#q-today");
  ok(/1 von 1 gewusst/.test(await text("#panel")) && await page.evaluate(() => BACKEND.rulesAll()[0].streak === 1), "Antwort gespeichert");

  // Motiv-Training
  await page.click("#q-train");
  await page.waitForFunction(() => puzzle && puzzle.state === "ask" && document.querySelector("#motif-left"), null, { timeout: 60000 });
  ok(await page.evaluate(() => trainTheme === motif.theme), "nur Aufgaben zum Motiv");
  await shot("7-motiv");
  await page.click("#show"); await page.waitForSelector("#next");
  ok(/Dein Merksatz dazu/.test(await text("#panel")) && await page.evaluate(() => motif.n === 1 && motif.ok === 0), "nach der Lösung steht der Merksatz, Zähler läuft");
  await page.evaluate(() => { motif.end = 0; }); await page.click("#next");
  await page.waitForSelector("#m-today");
  ok(/Zeit um/.test(await text("#panel")) && !!(await page.$('a[href^="https://lichess.org/training/"]')), "nach 10 Minuten Ergebnis und Link zu neuen Stellungen");
  await shot("8-ende");
  await page.click("#m-again"); await page.waitForSelector("#motif-left");
  await page.evaluate(() => setView("games"));
  ok(await page.evaluate(() => motif === null), "Verlassen beendet die Runde");

  ok(await page.evaluate(() => !board.bad), "roter Pfeil der Abfrage bleibt nicht stehen");
  // Bot-Spiel mit Checkliste
  await page.evaluate(() => { setup.color = "w"; setup.trainer = false; setView("play"); });
  await page.click("#start");
  await page.waitForSelector(".checklist p");
  ok((await page.$$(".checklist li")).length === 3, "Checkliste: 3 Fragen und Merksatz");
  await wide("Spielen"); await shot("9-spiel");
  await page.evaluate(() => { play = null; setView("play"); });
  await page.click("#checkon"); await page.click("#start");
  await page.waitForFunction(() => play && !play.busy);
  ok(!(await page.$(".checklist")) && await page.evaluate(() => localStorage.getItem("checkOn") === "0"), "abschaltbar");

  // Löschen
  await page.evaluate(() => { play = null; setView("rules"); });
  await page.click("[data-rdel]"); await page.click("[data-rdel]");
  await page.waitForSelector("#r-games");
  ok(await page.evaluate(() => BACKEND.rulesAll().length === 0), "Löschen mit Nachfrage");
  ok(!errors.length, "keine Fehler in der Konsole" + (errors.length ? ": " + errors.join(" | ") : ""));
  await ctx.close();
}
await Promise.all([run({ width: 1335, height: 900 }, "pc"), run({ width: 390, height: 844 }, "handy")]);
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "alle Tests ok");
process.exit(fail ? 1 : 0);
