// Browser-Test schnellere Partieanalyse (20.12.): mehrere Stockfish-Worker rechnen parallel (backend.helpers).
// Analysiert eine echte Partie aus kompakt-partien.json einmal mit 1 Engine und einmal mit der automatischen Anzahl,
// misst die Zeit und prüft, dass das Ergebnis vollständig ist (Bewertung je Stellung, Nachanalyse an jedem eigenen Fehler).
// Aufruf: node tests/parallel-browser.mjs [Kerne, Standard 4]. Braucht Playwright + Chromium.
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
const here = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(here, "..");
const CORES = +process.argv[2] || 4;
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
const game = JSON.parse(fs.readFileSync(path.join(here, "kompakt-partien.json"), "utf8"))[0];
const browser = await chromium.launch();
const page = await browser.newPage();
await page.addInitScript(n => Object.defineProperty(navigator, "hardwareConcurrency", { get: () => n }), CORES);
page.on("pageerror", e => { fail++; console.log("Seitenfehler:", e.message); });
await page.goto(`http://localhost:${server.address().port}/index.html`);
await page.waitForFunction(() => window.BACKEND && window.BACKEND.engine, null, { timeout: 30000 });
const run = lanes => page.evaluate(async ([g, lanes]) => {
  const B = window.BACKEND, analysis = await import("./js/analysis.js");
  if (lanes) localStorage.setItem("anaLanes", lanes); else localStorage.removeItem("anaLanes");
  const t0 = performance.now();
  const L = B.lanes(), extra = L.slice(1);
  const res = await analysis.analyze(L[0], g.moves, () => {}, analysis.NODES, !!g.me_white, extra);
  return { s: (performance.now() - t0) / 1000, n: 1 + extra.length, pos: res.pos.filter(Boolean).length, moves: res.moves.length,
    rel: res.moves.filter((r, i) => (i % 2 === 0) === !!g.me_white && analysis.isRelevant(r)).length,
    deep: res.moves.filter(r => r.deep && r.deep.p && r.deep.q).length, texts: res.moves.filter(r => r.deep && r.text).length,
    acc: [res.acc_white, res.acc_black] };
}, [game, lanes]);
const one = await run(1);
console.log(`1 Engine: ${one.s.toFixed(1)} s`, JSON.stringify(one));
const auto = await run(0);
console.log(`${auto.n} Engines (${CORES} Kerne): ${auto.s.toFixed(1)} s`, JSON.stringify(auto));
ok(auto.n === Math.max(1, Math.min(4, CORES - 1)), `Anzahl Engines nach Kernen (${auto.n})`);
for (const r of [one, auto]) {
  ok(r.pos === game.moves.length + 1, "jede Stellung bewertet");
  ok(r.rel > 0 && r.deep === r.rel && r.texts === r.rel, `Nachanalyse + Erklärung an jedem eigenen Fehler (${r.deep}/${r.rel})`);
}
ok(Math.abs(one.acc[0] - auto.acc[0]) < 4 && Math.abs(one.acc[1] - auto.acc[1]) < 4, "Genauigkeit gleich (Engine-Rauschen < 4 %)");
if (CORES >= 4) ok(auto.s < one.s * 0.7, `schneller (${(one.s / auto.s).toFixed(1)}x)`);
// Einstellung „Rechner gleichzeitig“ (1–6): Knöpfe, Speicherung, genaue Anzahl, Aufgaben-Engine bleibt ab 2 frei
await page.evaluate(() => BACKEND.autoSet(false));
await page.click("#tab-set"); await page.waitForSelector("#s-lanes");
ok(await page.$eval("#s-lanes [data-lanes='0']", b => b.classList.contains("on")), "Standard ist Auto");
ok((await page.textContent("#s-lanesinfo")).includes(`Empfohlen für dein Gerät: ${Math.max(1, Math.min(4, CORES - 1))}`), `Empfehlung aus ${CORES} Kernen`);
ok(await page.$$eval("#s-lanes button", (bs, c) => bs.length === 7 && bs.every(b => b.disabled === (+b.dataset.lanes > c)), CORES), `Auto und 1 bis 6, mehr als ${CORES} Kerne gesperrt`);
for (const n of [1, 2, Math.min(6, CORES)]) {
  await page.click(`#s-lanes [data-lanes='${n}']`);
  await page.waitForFunction(n => document.querySelector(`#s-lanes [data-lanes='${n}']`).classList.contains("on"), n);
  const r = await page.evaluate(() => { const B = BACKEND; const l = B.lanes(); return [l.length, l.includes(B.engine)]; });
  ok(r[0] === n && r[1] === (n === 1), `Einstellung ${n}: genau ${n} Rechner (${JSON.stringify(r)})`);
  ok((await page.textContent("#s-lanesinfo")).includes(`Jetzt ${n} Rechner`), `Einstellung ${n}: Hinweis mit Speicherbedarf`);
}
if (process.env.SHOT) await (await page.$("#panel")).screenshot({ path: process.env.SHOT });
await page.click("#s-lanes [data-lanes='0']");
await page.waitForFunction(() => localStorage.getItem("anaLanes") === null);
// Umstellen während die Automatik läuft: Partie beginnt mit der neuen Anzahl neu und wird fertig
await page.evaluate(async g => { await BACKEND.store.putMany("games", [["x1", { ...g, id: "x1", source: "chess.com", time_class: "rapid", end_time: 1, analysis: undefined }]]); BACKEND.autoSet(true); }, game);
await page.waitForFunction(() => BACKEND.auto && BACKEND.progress > 0.05, null, { timeout: 60000 });
await page.evaluate(() => BACKEND.lanesSet(2));
await page.waitForFunction(() => BACKEND._helpers.length === 2 && BACKEND.auto && !BACKEND.auto.stop, null, { timeout: 20000 });
await page.waitForFunction(() => BACKEND.analysisOf("x1"), null, { timeout: 120000 });
ok((await page.evaluate(() => BACKEND.analysisOf("x1").pos.filter(Boolean).length)) === game.moves.length + 1 && !(await page.$("#errbox")), "Umstellen mitten in der Analyse: neu begonnen, vollständig, keine Fehlermeldung");
// Zusatz-Engines werden nach 60 s ohne Analyse beendet (hier: Leerlauf sofort auslösen)
const off = await page.evaluate(async () => { const B = window.BACKEND; B.helpersIdle(); clearTimeout(B._helpersOff); for (const e of B._helpers.splice(0)) e.quit(); return B._helpers.length; });
ok(off === 0, "Zusatz-Engines beendet");
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "alles ok");
process.exit(fail ? 1 : 0);
