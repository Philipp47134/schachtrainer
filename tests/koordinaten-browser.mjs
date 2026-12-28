// Browser-Test: Üben → Koordinaten (js/ui/koordinaten.js) mit nachgestellter Spracherkennung.
// Aufruf: node tests/koordinaten-browser.mjs [--shots Ordner]
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const si = process.argv.indexOf("--shots"), SHOTS = si >= 0 ? process.argv[si + 1] : null;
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
const browser = await chromium.launch();
// sr: "ok" = Attrappe, "denied" = Mikrofon verboten, "none" = Browser ohne Spracherkennung
async function open(viewport, sr) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await ctx.route(/chess\.com|supabase/, r => r.abort());
  await ctx.addInitScript(sr => {
    if (sr === "none") { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined }); return; }
    window.SpeechRecognition = class {
      constructor() { window.rec = this; this.res = []; }
      start() { setTimeout(() => sr === "denied" ? this.onerror({ error: "not-allowed" }) : this.onstart(), 300); }
      abort() { this.dead = true; }
      // Satz i sagen: Zwischenergebnis oder Endergebnis
      say(i, t, isFinal) { if (this.dead) return; this.res[i] = Object.assign([{ transcript: t }], { isFinal }); this.onresult({ resultIndex: i, results: this.res }); }
    };
  }, sr);
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", e => { if (!/Failed to fetch/.test(e.message)) errors.push(e.message); });
  await page.goto(`http://localhost:${server.address().port}/index.html`);
  await page.waitForFunction(() => typeof koordPanel === "function" && typeof poll === "function", null, { timeout: 60000 });
  await page.click("#tab-train"); await page.click('[data-sub="koord"]');
  return { ctx, page, errors };
}
const st = page => page.evaluate(() => ({ t: ko && ko.target, phase: ko && ko.phase, r: koRes.r, f: koRes.f, time: document.querySelector("#ko-time").textContent, msg: document.querySelector("#ko-msg").textContent, flip: board.flip }));
const NUM = ["", "eins", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht"], LET = { a: "ah", b: "beh", c: "zeh", d: "de", e: "eh", f: "eff", g: "ge", h: "ha" };
const spoken = s => LET[s[0]] + " " + NUM[s[1]];
const other = s => (s[0] === "a" ? "h" : "a") + s[1];
const wait = (page, ms) => page.waitForTimeout(ms);
const shot = async (page, n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + ".png") }); };

{ // --- PC, Feld nennen ---
  const { ctx, page, errors } = await open({ width: 1300, height: 850 }, "ok");
  await shot(page, "pc-start");
  const words = await page.evaluate(() => ["e4", "E vier.", "zeh 3", "Heinrich acht", "e drei, vier", "das ist gut", "b7 dann c 2", "die drei", "g die fünf", "D4, 5.", "i6."].map(t => koFields(t).map(x => x.sq).join(",")));
  ok(JSON.stringify(words) === JSON.stringify(["e4", "e4", "c3", "h8", "e4", "", "b7,c2", "?3", "g5", "d5", "e6"]), "Sprache erkannt: " + words.join(" | "));
  await page.click("#ko-go");
  ok((await st(page)).phase === "wait", "Uhr wartet auf das Mikrofon");
  await page.waitForFunction(() => ko && ko.phase === "run");
  let a = await st(page);
  ok(await page.locator("#board .target").count() === 1 && await page.locator("#board .coord").count() === 0, "ein Feld leuchtet, keine Beschriftung");
  await shot(page, "pc-sag");
  // Zwischenergebnis richtig: sofort gewertet; das Endergebnis desselben Satzes zählt nicht fürs nächste Feld
  await page.evaluate(t => rec.say(0, t, false), spoken(a.t));
  ok((await st(page)).r === 1, "richtiges Zwischenergebnis zählt sofort");
  await wait(page, 450);
  await page.evaluate(t => rec.say(0, t, true), spoken(a.t));
  let b = await st(page);
  ok(b.t !== a.t && b.r === 1 && b.f === 0, "Endergebnis desselben Satzes zählt nicht doppelt");
  // im selben Satz weitersprechen
  await page.evaluate(t => rec.say(1, t, false), spoken(b.t)); await wait(page, 450);
  let c = await st(page);
  await page.evaluate(t => rec.say(1, t, false), spoken(b.t) + " " + spoken(c.t));
  ok((await st(page)).r === 3, "nächstes Feld im selben Satz zählt");
  await wait(page, 450);
  // falsches Zwischenergebnis: erst nach 0,7 s
  c = await st(page);
  const wrong = spoken(other(c.t));
  await page.evaluate(t => rec.say(2, t, false), wrong);
  ok((await st(page)).f === 0, "falsches Zwischenergebnis zählt nicht sofort");
  await wait(page, 800); await page.evaluate(t => rec.say(2, t, false), wrong);
  ok((await st(page)).f === 1 && await page.locator("#board .paint.bad").textContent() === c.t, "stehendes falsches Ergebnis zählt, Lösung steht am Feld");
  await shot(page, "pc-falsch");
  const t1 = (await st(page)).time; await wait(page, 800);
  ok((await st(page)).time === t1, "Uhr steht, solange die Lösung gezeigt wird");
  await wait(page, 500);
  await page.evaluate(() => { document.querySelectorAll("#panel details").forEach(d => { d.open = true; }); });
  await page.click('#ko-log [data-i="0"]');
  a = await st(page);
  ok(a.r === 4 && a.f === 0, "Protokoll: „Doch richtig“ wertet um");
  await page.evaluate(() => { ko.end = Date.now() - 1; ko.partial = 0; });
  await page.waitForFunction(() => !ko);
  a = await st(page);
  ok(/4 Punkte.*Neuer Rekord/.test(a.msg) && await page.textContent("#ko-best") === "4", "Rundenende mit Rekord: " + a.msg);
  ok(await page.evaluate(() => rec.dead && !koMic && JSON.parse(localStorage.koordStand).best.sag_w === 4), "Mikrofon aus, Stand für den Abgleich gespeichert");
  await page.click('#ko-log [data-i="0"]');
  ok(await page.textContent("#ko-best") === "2", "Rekord zieht beim Umwerten mit");
  // Schwarz, Beschriftung, Farbkarte
  await page.click('#ko-orient [data-v="b"]'); await page.check('[data-ko="lbl"]'); await page.check('[data-ko="heat"]');
  ok(await page.evaluate(() => board.flip && document.querySelectorAll("#board .paint").length === 64 && document.querySelectorAll("#board .coord").length === 16), "Schwarz unten, Beschriftung, Farbkarte");
  await page.click('#ko-orient [data-v="w"]'); await shot(page, "pc-farbkarte");
  // Reiter wechseln bricht ab, andere Bretter bleiben normal
  await page.click("#ko-go"); await page.waitForFunction(() => ko && ko.phase === "run");
  await page.click('[data-sub="learn"]');
  ok(await page.evaluate(() => !ko && !koMic && !board.paint && !board.noCoord && document.querySelectorAll("#board .pc").length === 32), "Wechsel bricht die Runde ab, Brett wieder normal");
  await page.click("#tab-today"); await page.click("#tab-train");
  ok(await page.evaluate(() => view) === "learn", "Üben merkt sich den Bereich");
  await page.click('[data-sub="koord"]');
  // Daten aus dem Artefakt
  const imp = async t => { await page.evaluate(() => { document.querySelector("#panel details").open = true; }); await page.fill("#ko-data", t); await page.click("#ko-imp button"); return page.textContent("#ko-impmsg"); };
  ok(/keine Trainer-Daten/.test(await imp("quatsch")), "falscher Text wird abgelehnt");
  const old = JSON.stringify({ sq: { we4: { e: 0.1, t: 900.4, n: 50 }, bh8: { e: 1, t: 0, n: 2 }, xx: { n: 1 } }, best: { sag: 0, tipp: 0, sag_w: 21, tipp_b: 7 }, log: [{ t: "<b>e4", n: "e4", z: "e4", ok: true, k: "we4", rid: 3, v: "E", ms: 900 }] });
  const n0 = await page.evaluate(() => koSt.log.length);
  const m1 = await imp(old); await imp(old);
  ok(/52 Antworten zu 2 Feldern, 2 Rekorde/.test(m1) && await page.evaluate(n => koSt.sq.we4.n === 50 && koSt.sq.bh8.n === 2 && koSt.best.sag_w === 21 && koSt.log.length === n + 1 && JSON.parse(localStorage.koordStand).sq.we4.n === 50, n0)
    && await page.textContent("#ko-best") === "21", "Artefakt-Daten übernommen, doppelt schadet nicht: " + m1);
  // Export der ersten Artefakt-Fassung: Rekorde ohne Ansicht, Protokoll ohne Wertung
  await page.evaluate(() => { koSt.log = []; koSt.best = {}; koSave(); koShare(); });
  const m2 = await imp('{"sq":{"wa4":{"e":0,"t":2301.4609999999993,"n":4},"wb5":{"e":1,"t":0,"n":2}},"best":{"sag":12,"tipp":11},"log":[{"t":"Hallo?","n":"","z":"f4"},{"t":"Die Fünf.","n":"d5","z":"c5"}]}');
  ok(/6 Antworten zu 2 Feldern, 2 Rekorde/.test(m2) && await page.evaluate(() => koSt.best.sag_w === 12 && koSt.best.tipp_w === 11 && koSt.log.length === 2) && /„Hallo\?“ → nicht erkannt \(gesucht: f4\) – nicht gewertet/.test(await page.textContent("#ko-log")), "alter Export übernommen: " + m2);
  // Fälle aus dem Protokoll: gehört, gesucht -> richtig gewertet
  const cases = await page.evaluate(() => [["Die Fünf.", "c5"], ["Die Drei.", "e3"], ["D4, 5.", "d5"], ["B4, 5.", "b5"], ["i6.", "e6"], ["Hallo?", "f4"]].map(([t, z]) => {
    koRes = { r: 0, f: 0 }; ko = { phase: "run", target: z, prev: "a1", shown: Date.now(), partial: 0 };
    koHeard(t, true); const x = koRes.r + "/" + koRes.f; ko = null; return x; }));
  ok(cases.join() === "1/0,1/0,1/0,1/0,1/0,0/0", "Protokoll-Fälle: " + cases.join(" "));
  await page.evaluate(() => { koUi(); koSt.best = { sag_w: 2 }; koSave(); koShare(); });
  // Zurücksetzen
  await page.evaluate(() => { document.querySelector("#panel details").open = true; });
  await page.click("#ko-reset"); await page.click("#ko-reset");
  ok(await page.evaluate(() => !Object.keys(koSt.sq).length && !Object.keys(JSON.parse(localStorage.koordStand).sq).length), "Lernstand zurückgesetzt");
  await page.reload(); await page.waitForFunction(() => typeof koordPanel === "function" && typeof poll === "function");
  await page.click("#tab-train");
  ok(await page.evaluate(() => view === "koord" && koSt.best.sag_w === 2 && koSt.heat && !Object.keys(koSt.sq).length), "nach dem Neuladen alles da");
  ok(!errors.length, "keine Fehler " + errors.join(" | "));
  await ctx.close();
}
{ // --- Handy, Feld finden, Wechselnd ---
  const { ctx, page, errors } = await open({ width: 360, height: 740 }, "ok");
  await page.click('[data-v="tipp"]'); await page.click('[data-v="x"]');
  await shot(page, "handy-start");
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll("#subnav button")].every(b => b.getBoundingClientRect().right <= innerWidth && b.scrollWidth <= b.clientWidth + 1)), "Handy: nichts ragt über den Rand");
  await page.click("#ko-go");
  let a = await st(page);
  ok(a.phase === "run" && await page.textContent("#board .big") === a.t, "Koordinate steht groß über dem Brett");
  await shot(page, "handy-tipp");
  const tap = async s => { const b = await page.locator("#board").boundingBox(), { flip } = await st(page), f = s.charCodeAt(0) - 97, r = +s[1] - 1, q = b.width / 8;
    await page.mouse.click(b.x + ((flip ? 7 - f : f) + .5) * q, b.y + ((flip ? r : 7 - r) + .5) * q); };
  const sides = new Set();
  for (let i = 0; i < 10; i++) { a = await st(page); sides.add(a.flip); await tap(a.t); await wait(page, 420); }
  a = await st(page);
  ok(a.r === 10 && a.f === 0 && sides.size === 2, `10 Felder richtig, beide Ansichten kamen vor (${a.r}/${a.f})`);
  await tap(other(a.t));
  ok((await st(page)).f === 1 && await page.locator("#board .paint.bad").count() === 2, "falsch getippt: beide Felder rot");
  await page.click("#ko-cancel");
  a = await st(page);
  ok(!a.phase && /abgebrochen/.test(a.msg) && a.time === "30 s" && await page.textContent("#ko-best") === "0", "Abbrechen zählt nicht");
  ok(!errors.length, "Handy: keine Fehler " + errors.join(" | "));
  await ctx.close();
}
for (const sr of ["denied", "none"]) { // --- ohne Mikrofon: eintippen ---
  const { ctx, page, errors } = await open({ width: 1000, height: 800 }, sr);
  await page.click("#ko-go"); await page.waitForFunction(() => ko && ko.phase === "run");
  const a = await st(page);
  ok(/Tipp die Koordinate ein/.test(a.msg), `${sr}: Hinweis „${a.msg}“`);
  await page.fill("#ko-in", a.t); await page.press("#ko-in", "Enter");
  ok((await st(page)).r === 1, `${sr}: Eintippen zählt`);
  await shot(page, "ohne-mikro-" + sr);
  ok(!errors.length, `${sr}: keine Fehler ` + errors.join(" | "));
  await ctx.close();
}
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "Alles ok");
process.exit(fail ? 1 : 0);
