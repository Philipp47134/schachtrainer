// Browser-Test: "Warum verloren?" - genauer Grund bei "Übersehen" (Vorschlag aus der Widerlegung, z. B. "Lxh8: Läufer schlägt Turm",
// Art des Übersehens, Figurenwahl), Speichern in meta why|id, Anzeige nach erneutem Öffnen, Statistik in den Schwächen.
// Aufruf: node tests/grund-browser.mjs [import_analysis.json] [--shots Ordner]
// Standard-Daten: /mnt/project-files/schach-v4/data/import_analysis.json, Partie 55e51791-... (Schwarz verliert, Widerlegung Lxh8)
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
const here = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(here, "..");
const args = process.argv.slice(2), si = args.indexOf("--shots"), SHOTS = si >= 0 ? args.splice(si, 2)[1] : null;
const FILE = args[0] || "/mnt/project-files/schach-v4/data/import_analysis.json", GID = "55e51791-8f87-11f1-ad0a-18022f01000f";
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log("FEHLER:", m); } else console.log("ok:", m); };
const a = JSON.parse(fs.readFileSync(FILE, "utf8"))[GID];
const last = a.pos.at(-1).cp;
const game = { id: GID, source: "chess.com", end_time: 1765000000, time_class: "rapid", white: "Gegner", black: "Ich", white_elo: 800, black_elo: 800,
  result: last > 150 ? "1-0" : last < -150 ? "0-1" : "1/2-1/2", me_white: 0, opening: "", moves: a.moves.map(m => m.uci), pgn: "", url: "" };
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
const ctx = await browser.newContext({ viewport: { width: 1335, height: 900 }, deviceScaleFactor: 1 });
await ctx.route("https://api.chess.com/**", r => r.abort());
const page = await ctx.newPage(), errors = [];
page.on("pageerror", e => { if (!/Failed to fetch/.test(e.message)) errors.push(e.message); });
page.on("console", m => { if (m.type() === "error" && !/chess\.com|Failed to load resource|net::|Failed to fetch/.test(m.text())) errors.push(m.text()); });
await page.goto(`http://localhost:${server.address().port}/index.html`);
await page.waitForFunction(() => window.BACKEND && typeof poll === "function" && typeof openGame === "function", null, { timeout: 60000 });
await page.evaluate(async ([g, an]) => {
  await BACKEND.store.putMany("games", [[g.id, g]]);
  await BACKEND.store.put("analysis", g.id, an, { sync: null });
  BACKEND.bump();
}, [game, a]);
const open = async () => {
  await page.evaluate(id => openGame(id, 0), GID);
  await page.waitForFunction(() => view === "review" && review && review.analysis && document.querySelector("#why [data-why]"), null, { timeout: 30000 });
};
const meta = () => page.evaluate(id => BACKEND.store.meta("why|" + id), GID);
const pressed = () => page.evaluate(() => [...document.querySelectorAll("#why button[aria-pressed=true]")].map(b => b.textContent));
await open();
ok(!(await page.$("[data-whyd]")), "ohne Grund keine Unterauswahl");
const quick = await page.textContent("[data-whyq]");
ok(quick === "Lxh8 übersehen: Läufer schlägt Turm", `Schnellknopf direkt bei den Gründen: ${quick}`);
await page.click("[data-whyq]"); await page.waitForTimeout(200);
let q0 = await meta();
ok(q0.r === "seen" && JSON.stringify(q0.d) === '{"k":"cap","by":"b","of":"r"}', `Schnellknopf speichert Übersehen + Läufer schlägt Turm: ${JSON.stringify(q0)}`);
if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await (await page.$("#why")).screenshot({ path: path.join(SHOTS, "grund-0.png") }); }
await page.click("[data-whyq]"); await page.waitForTimeout(200);
q0 = await meta();
ok(q0.r === null && !q0.d && !(await page.$("[data-whyd]")), "Schnellknopf nochmal: abgewählt");
await page.click('[data-why="seen"]');
await page.waitForSelector("[data-whyd]");
const sug = await page.textContent("[data-whyd][data-by]");
ok(/Lxh8: Läufer schlägt Turm/.test(sug), `Vorschlag aus der Widerlegung: ${sug}`);
await page.click("[data-whyd][data-by]");
await page.waitForTimeout(200);
let m = await meta();
ok(m && m.r === "seen" && m.d && m.d.k === "cap" && m.d.by === "b" && m.d.of === "r", `gespeichert: ${JSON.stringify(m)}`);
ok(JSON.stringify(await pressed()) === JSON.stringify([quick, "Übersehen …", sug, "Läufer", "Turm"]), `angezeigt: ${JSON.stringify(await pressed())}`);
if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await (await page.$("#why")).screenshot({ path: path.join(SHOTS, "grund-1.png") }); }
await page.evaluate(() => { view = "games"; });
await open();
ok(JSON.stringify(await pressed()) === JSON.stringify([quick, "Übersehen …", sug, "Läufer", "Turm"]), "nach erneutem Öffnen noch gewählt");
// Andere Figur waehlen: Springer schlaegt Dame
await page.click('[data-whyby="n"]'); await page.click('[data-whyof="q"]');
await page.waitForTimeout(200);
m = await meta();
ok(m.d.by === "n" && m.d.of === "q", `Figuren selbst gewählt: ${JSON.stringify(m.d)}`);
ok((await pressed()).includes("Gegner kann schlagen"), "allgemeiner Knopf „Gegner kann schlagen“ aktiv");
await page.click('[data-whyd="fork"]'); await page.waitForTimeout(200);
m = await meta();
ok(JSON.stringify(m.d) === '{"k":"fork"}' && !(await page.$("[data-whyby]")), "Gabel gewählt, Figurenwahl weg");
const st = await page.evaluate(() => BACKEND.why_stats());
ok(st.details.length === 1 && st.details[0].name === "Gabel / Doppelangriff", `Statistik: ${JSON.stringify(st.details)}`);
await page.click('[data-why="time"]'); await page.waitForTimeout(200);
m = await meta();
ok(m.r === "time" && !m.d && !(await page.$("[data-whyd]")), "anderer Grund löscht die Unterauswahl");
await page.click('[data-why="time"]'); await page.waitForTimeout(200);
ok((await meta()).r === null, "Grund abwählen geht weiter");
const k = await page.evaluate(() => BACKEND.lernkonto());
ok(k && Array.isArray(k.themes), "Lernkonto läuft");
// Dieselbe Partie als Sieg: "Warum Patzer?" ist da, aber nicht zuerst offen; Grund wird gespeichert und mitgezählt
await page.evaluate(async g => { view = "games"; await BACKEND.store.putMany("games", [[g.id, g]]); BACKEND.bump(); }, { ...game, result: game.me_white ? "1-0" : "0-1" });
await open();
ok(await page.textContent('[data-rtab="why"]') === "Warum Patzer?" && await page.textContent("#why h3") === "Warum Patzer?", "Sieg mit Patzer: Knopf „Warum Patzer?“");
ok(await page.isVisible('[data-rsec="rate"]') && !(await page.isVisible("#why")), "Sieg: „Bewertung“ ist weiter zuerst offen");
await page.click('[data-rtab="why"]');
await page.click('[data-why="calc"]'); await page.waitForTimeout(200);
ok((await meta()).r === "calc", "Sieg: Grund gespeichert");
const sw = await page.evaluate(() => BACKEND.why_stats());
ok(sw.n === 1 && sw.list.find(x => x.id === "calc").count === 1, "Sieg: Grund zählt in der Statistik");
ok(await page.evaluate(() => BACKEND.lernkonto().themes.some(x => JSON.stringify(x).includes('"reasons":1'))), "Sieg: Grund zählt im Lernkonto");
if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "grund-sieg.png") });
await page.click("#why-go");
ok(await page.isVisible("#explain .head"), "„Zum Patzer“ springt zum Zug");
ok(!errors.length, "keine Fehler in der Konsole" + (errors.length ? ": " + errors.join(" | ") : ""));
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "alle Tests ok");
process.exit(fail ? 1 : 0);
