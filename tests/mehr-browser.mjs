// Browser-Test automatische Analyse aller Partien: startet von selbst, neueste zuerst, Bullet nie; Pause bei verdeckter App,
// Akku unter 30 % und Schalter; Geöffnetes geht vor; Aufgaben-Engine bleibt frei.
// Aufruf: node tests/mehr-browser.mjs [--shots Ordner]
// Nimmt tests/kompakt-partien.json (8 analysierte Partien) und 14 kurze, noch nicht ausgewertete Partien (schnell zu rechnen).
// Braucht Playwright + Chromium. chess.com und Supabase sind gesperrt.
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
const src = JSON.parse(fs.readFileSync(path.join(here, "kompakt-partien.json"), "utf8"));
const base = (id, k, moves, me) => ({ id, source: "chess.com", end_time: 1765000000 + k, time_class: "rapid", white: me ? "Ich" : "G" + k, black: me ? "G" + k : "Ich",
  white_elo: 800, black_elo: 800, result: "1/2-1/2", me_white: me, opening: "", moves, pgn: "", url: "" });
const done = src.map((g, k) => ({ ...base(g.id, k, g.moves, g.me_white ?? k % 2), analysis: g.analysis }));
const SHORT = [["e2e4", "e7e5", "g1f3", "b8c6"], ["d2d4", "d7d5", "c2c4", "e7e6"], ["e2e4", "c7c5", "g1f3", "d7d6"], ["c2c4", "e7e5", "b1c3", "g8f6"], ["e2e4", "e7e6", "d2d4", "d7d5"]];
const open = Array.from({ length: 14 }, (_, k) => base("offen-" + k, 100 + k, SHORT[k % SHORT.length], k % 2));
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
const st = page => page.evaluate(() => BACKEND.status());
const doneIds = page => page.evaluate(() => [...BACKEND.store.m.analysis.keys()].filter(k => /^(offen|bullet|lang)/.test(k)));
const setHidden = (page, h) => page.evaluate(h => { Object.defineProperty(document, "hidden", { get: () => h, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }, h);
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + ".png") }); };

async function run(viewport, name, akku) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await ctx.route("https://api.chess.com/**", r => r.abort());
  await ctx.addInitScript(low => {
    const b = new EventTarget(); b.level = low ? 0.2 : 0.9; b.charging = false; window.BAT = b;
    navigator.getBattery = () => Promise.resolve(b);
    if (!sessionStorage.getItem("t")) { sessionStorage.setItem("t", 1); localStorage.setItem("autoAna", "0"); localStorage.setItem("autoBg", "0"); }
  }, akku);
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", e => { if (!/Failed to fetch/.test(e.message)) errors.push(e.message); });
  page.on("console", m => { if (m.type() === "error" && !/chess\.com|Failed to load resource|net::|Failed to fetch/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://localhost:${server.address().port}/index.html`);
  await page.waitForFunction(() => window.BACKEND, null, { timeout: 60000 });
  const bullet = { ...base("bullet-0", 999, SHORT[0], 1), time_class: "bullet" }, bullet2 = { ...bullet, id: "bullet-1", end_time: bullet.end_time + 1 }, lang = base("lang-0", 0, src[0].moves, 1);
  await page.evaluate(async ([a, b]) => {
    await BACKEND.store.putMany("games", [...a, ...b].map(g => [g.id, { ...g, analysis: undefined }]));
    for (const g of a) await BACKEND.store.put("analysis", g.id, g.analysis, { sync: null });
    window.ORDER = []; const put = BACKEND.store.put.bind(BACKEND.store);
    BACKEND.store.put = (t, k, ...r) => { if (t === "analysis" && /^(offen|bullet|lang)/.test(k)) ORDER.push(k); return put(t, k, ...r); };
    BACKEND.bump();
  }, [done, [...open, bullet, bullet2, lang]]);
  const total = done.length + 15;   // Bullet zählt nicht mit
  await page.waitForTimeout(6000);
  let s = await st(page);
  ok(s.auto.state === "off" && s.auto.done === done.length && s.auto.total === total, `${name}: ausgeschaltet läuft nichts (${s.auto.done} von ${s.auto.total})`);
  // Reiter Partien: Filter „Ohne Bullet“
  await page.click("#tab-games"); await page.waitForSelector("#f-tc");
  const count = async v => { await page.selectOption("#f-tc", v); return parseInt(await page.textContent("#panel .listhead h2")); };
  const [alle, nurB, ohneB] = [await count(""), await count("bullet"), await count("nobullet")];
  ok(nurB === 2 && ohneB === alle - 2 && await page.inputValue("#f-tc") === "nobullet", `${name}: Filter „Ohne Bullet“ zeigt ${ohneB} von ${alle} Partien`);
  await shot(page, name + "-ohne-bullet"); await count("");
  await page.click("#tab-set"); await page.waitForSelector("#s-auto");
  ok(!(await page.isChecked("#s-auto")), `${name}: Schalter in den Einstellungen ist aus`);
  // verdeckt einschalten: wartet
  await setHidden(page, true);
  await page.click("#s-auto");
  await page.waitForTimeout(1500);
  s = await st(page);
  ok(s.auto.state === "hidden" && !s.current && !(await doneIds(page)).length, `${name}: bei verdeckter App wird nicht gerechnet`);
  // Schalter „Auch im Hintergrund rechnen“: verdeckt wird weitergerechnet (echtes Minimieren: tests/hintergrund-browser.mjs)
  ok(!(await page.isChecked("#s-autobg")), `${name}: Schalter Hintergrund ist aus`);
  await page.click("#s-autobg");
  if (akku) { await page.waitForTimeout(1000); ok((await st(page)).auto.state === "battery", `${name}: Akku-Regel gilt auch im Hintergrund`); }
  else { await page.waitForFunction(() => ORDER.length >= 1, null, { timeout: 60000 }); ok(await page.evaluate(() => document.hidden), `${name}: mit Schalter läuft es verdeckt weiter`); }
  await setHidden(page, false);
  if (akku) {
    await page.waitForTimeout(2000);
    s = await st(page);
    ok(s.auto.state === "battery" && !(await doneIds(page)).length, `${name}: Akku 20 %: Pause`);
    await page.click("#tab-stand"); await page.click('#subnav [data-sub="weak"]'); await page.waitForSelector("#more-box");
    ok(/Pause: Akku bei 20 %/.test(await page.textContent("#more-box")), `${name}: Kasten nennt den Akku`);
    await page.$eval("#more-box", e => e.scrollIntoView()); await shot(page, name + "-akku");
    await page.evaluate(() => { BAT.charging = true; BAT.dispatchEvent(new Event("chargingchange")); });
  }
  await page.waitForFunction(() => ORDER.length >= 2, null, { timeout: 120000 });
  // Anhalten über den Kasten, Fortsetzen
  await page.click("#tab-today"); await page.waitForSelector("#more-box [data-auto='0']", { timeout: 30000 });
  await page.waitForFunction(() => /Noch \d+ auszuwerten/.test(document.querySelector("#ana").textContent), null, { timeout: 15000 });
  await page.click("#ana"); await page.waitForTimeout(300);
  ok(/\d+ von 23 Partien ausgewertet/.test(await page.textContent("#ana-pop")), `${name}: Anzeige oben „${await page.textContent("#ana")}“, Klick zeigt Einzelheiten`);
  ok(await page.evaluate(() => { const r = document.querySelector("#ana-pop").getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && r.left >= 0 && r.right <= innerWidth; }), `${name}: Kopfzeile und Einzelheiten passen in die Breite`);
  const hh = await page.evaluate(() => document.querySelector("header").offsetHeight);
  if (viewport.width > 960) ok(hh < 130, `${name}: Kopfzeile bleibt auch bei langer Meldung flach (${hh} px)`);
  await page.evaluate(() => scrollTo(0, 0)); await shot(page, name + "-oben");
  await page.keyboard.press("Escape"); ok(await page.isHidden("#ana-pop"), `${name}: Esc schließt die Einzelheiten`);
  await page.$eval("#more-box", e => e.scrollIntoView()); await shot(page, name + "-laeuft");
  await page.evaluate(() => document.querySelector("#more-box [data-auto='0']").click());
  await page.waitForTimeout(1500);
  const n1 = (await doneIds(page)).length; await page.waitForTimeout(3000);
  ok((await doneIds(page)).length === n1 && n1 < 16 && (await st(page)).auto.state === "off", `${name}: Anhalten stoppt (${n1} fertig)`);
  await page.waitForSelector("#more-box [data-auto='1']");
  await page.click("#more-box [data-auto='1']");
  // lange Partie (älteste) läuft als letzte: währenddessen andere Engine frei, Geöffnetes geht vor
  await page.waitForFunction(() => BACKEND.current === "lang-0" && BACKEND.auto, null, { timeout: 180000 });
  const ms = await page.evaluate(async () => { const t = performance.now(); await BACKEND.engine.analyse("startpos", [], { nodes: 20000 }); return performance.now() - t; });
  ok(ms < 1500, `${name}: Aufgaben-Engine antwortet während der Automatik (${Math.round(ms)} ms)`);
  await page.evaluate(() => { BACKEND.enqueue("bullet-0", true); });
  await page.waitForFunction(() => ORDER.includes("bullet-0") || ORDER.includes("lang-0"), null, { timeout: 60000 });
  const o = await page.evaluate(() => ORDER);
  ok(o.includes("bullet-0") && !o.includes("lang-0"), `${name}: Angefordertes geht vor, automatische Partie wird unterbrochen`);
  ok(JSON.stringify(o.slice(0, 14)) === JSON.stringify(open.map(g => g.id).reverse()), `${name}: Reihenfolge neueste zuerst`);
  // gerade automatisch laufende Partie öffnen: wird sichtbar gemacht statt neu gestartet
  await page.waitForFunction(() => BACKEND.current === "lang-0" && BACKEND.auto, null, { timeout: 30000 });
  await page.evaluate(() => openGame("lang-0"));
  await page.waitForFunction(() => BACKEND.status().current === "lang-0", null, { timeout: 5000 });
  await page.waitForFunction(() => view === "review" && review.id === "lang-0" && review.analysis, null, { timeout: 180000 });
  ok(true, `${name}: geöffnete Partie zeigt die Analyse, sobald sie fertig ist`);
  await page.waitForTimeout(1500);
  s = await st(page);
  await page.waitForFunction(() => document.querySelector("#ana").textContent === "✓ Alle ausgewertet", null, { timeout: 15000 });
  ok(s.auto.done === s.auto.total, `${name}: alles fertig (${s.auto.done} von ${s.auto.total}), oben steht „✓ Alle ausgewertet“`);
  await page.click("#ana"); await shot(page, name + "-fertig"); await page.click("#ana");
  const waiting = await page.evaluate(() => [...BACKEND.store.m.outbox.keys()].filter(k => /^analysis\|(offen|lang|bullet)/.test(k)).length);
  ok(waiting === 16, `${name}: alle ${waiting} neuen Analysen für den Abgleich vorgemerkt`);
  ok(!(await doneIds(page)).includes("bullet-1") && s.auto.total === total, `${name}: Bullet wird nicht automatisch ausgewertet und nicht mitgezählt`);
  await page.click("#tab-today"); await page.waitForTimeout(1500);
  ok(!(await page.$("#more-box")), `${name}: Kasten weg, wenn alles ausgewertet ist`);
  // Später kommen neue Partien dazu: Anzeige zählt wieder
  await page.evaluate(async g => { BACKEND.autoSet(false); await BACKEND.store.putMany("games", [0, 1, 2].map(k => ["neu-" + k, { ...g, id: "neu-" + k, end_time: g.end_time + 5000 + k }])); BACKEND.bump(); }, open[0]);
  await page.waitForFunction(() => /Noch 3 auszuwerten/.test(document.querySelector("#ana").textContent), null, { timeout: 15000 });
  await page.evaluate(() => BACKEND.autoSet(true));
  await page.waitForFunction(() => document.querySelector("#ana").textContent === "✓ Alle ausgewertet", null, { timeout: 60000 });
  ok(true, `${name}: 3 neue Partien: „Noch 3 auszuwerten“, danach wieder „Alle ausgewertet“`);
  ok(!errors.length, `${name}: keine Fehler in der Konsole ${errors.slice(0, 3).join(" | ")}`);
  await ctx.close();
}
await run({ width: 1280, height: 900 }, "pc", false);
await run({ width: 390, height: 844 }, "handy", true);
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "alle Tests ok");
process.exit(fail ? 1 : 0);
