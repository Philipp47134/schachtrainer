// Browser-Test Koordinaten-Training: Sprechen (Spracherkennung nachgestellt), Tippen, Tasten-Feld, Klicken,
// Weiß/Schwarz-Sicht, Verlauf + schwache Felder, Abgleich-Liste, Mikrofon aus beim Verlassen.
// Aufruf: node tests/koordinaten-browser.mjs [--shots Ordner]. Braucht Playwright + Chromium.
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
const MIME = { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json", ".svg": "image/svg+xml", ".webmanifest": "application/json", ".png": "image/png" };
const server = await new Promise(res => {
  const s = http.createServer((q, r) => {
    const f = path.join(ROOT, decodeURIComponent(new URL(q.url, "http://x").pathname));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r);
  });
  s.listen(0, () => res(s));
});
// nachgestellte Spracherkennung: __say(text, final) schickt ein Ergebnis an die laufende Erkennung
const FAKE_SR = () => {
  window.__recs = [];
  window.SpeechRecognition = window.webkitSpeechRecognition = class {
    constructor() { this.results = []; window.__recs.push(this); this.on = false; }
    start() { this.on = true; window.__rec = this; setTimeout(() => this.onstart && this.onstart(), 10); }
    abort() { this.on = false; }
    stop() { this.on = false; setTimeout(() => this.onend && this.onend(), 5); }
  };
  window.__say = (text, final = true, alts = []) => {
    const r = window.__rec; if (!r || !r.on) return false;
    const res = [{ transcript: text }, ...alts.map(t => ({ transcript: t }))];
    res.isFinal = final;
    if (r.continuous) { const i = r.results.length; r.results.push(res); r.onresult({ resultIndex: i, results: r.results }); if (!final) r.results.pop(); }
    else { r.onresult({ resultIndex: 0, results: [res] }); if (final) { r.on = false; setTimeout(() => r.onend && r.onend(), 5); } }
    return true;
  };
};
const browser = await chromium.launch();
async function run(viewport, name, ua) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, ...(ua ? { userAgent: ua, hasTouch: true } : {}) });
  await ctx.route("https://api.chess.com/**", r => r.abort());
  await ctx.addInitScript(FAKE_SR);
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", e => { if (!/Failed to fetch/.test(e.message)) errors.push(e.message); });
  page.on("console", m => { if (m.type() === "error" && !/chess\.com|Failed to load resource|net::|Failed to fetch/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://localhost:${server.address().port}/index.html`);
  await page.waitForFunction(() => window.BACKEND && typeof coordPanel === "function" && typeof setView === "function", null, { timeout: 60000 });
  await page.waitForTimeout(500);
  // Über Üben -> Unterknopf Koordinaten
  await page.click("#tab-train"); await page.waitForTimeout(300);
  await page.click('#subnav [data-sub="coord"]'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => view === "coord" && !!document.querySelector("#co-start")), `${name}: Ansicht Koordinaten offen`);
  ok(await page.evaluate(() => document.querySelector('#subnav [data-sub="coord"]').classList.contains("on")), `${name}: Unterknopf markiert`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-start-leer.png`) });

  // --- Sprechen, 10 Felder, Sicht zufällig ---
  await page.selectOption("#co-len", "10"); await page.selectOption("#co-mode", "say"); await page.selectOption("#co-side", "mix");
  await page.click("#co-start"); await page.waitForTimeout(200);
  ok(await page.evaluate(() => !document.querySelector("#board .coord") && !!document.querySelector("#board .target")), `${name}: Beschriftung aus, Feld markiert`);
  ok(await page.evaluate(() => window.__rec && window.__rec.lang === "de-DE" && window.__rec.on), `${name}: Erkennung läuft auf Deutsch`);
  ok(await page.evaluate(() => window.__rec.continuous === !/Android/.test(navigator.userAgent)), `${name}: continuous passend zum Gerät`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-sprechen.png`) });
  // Markiertes Feld muss zur Sicht passen: Bildschirmposition des .target = Feld laut xy()
  ok(await page.evaluate(() => { const t = document.querySelector("#board .target"), [x, y] = xy(co.sq);
    return t.style.left === x * 12.5 + "%" && t.style.top === y * 12.5 + "%"; }), `${name}: Markierung an richtiger Stelle`);
  const sides = new Set(), WORDS = { a: "ah", b: "be", c: "zeh", d: "de", e: "e", f: "eff", g: "ge", h: "ha" }, NUM = ["", "eins", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht"];
  let wrongDone = false;
  for (let i = 0; i < 10; i++) {
    await page.waitForFunction(() => co && !co.wait && window.__rec && window.__rec.on, null, { timeout: 5000 });
    const { sq, cur, flip } = await page.evaluate(() => ({ sq: co.sq, cur: co.cur, flip: board.flip }));
    sides.add(cur);
    ok(flip === (cur === "b"), `${name}: Brett gedreht passend zur Sicht (${cur})`);
    if (i === 3 && !wrongDone) {
      const wrong = (sq[0] === "a" ? "b" : "a") + sq[1];
      await page.evaluate(w => window.__say(w[0] + " " + w[1], false), wrong);   // falsches Zwischenergebnis zählt noch nicht
      ok(await page.evaluate(() => !co.wait), `${name}: falsches Zwischenergebnis wartet aufs Endergebnis`);
      await page.evaluate(w => window.__say(w.toUpperCase(), true), wrong);
      await page.waitForTimeout(100);
      ok(await page.evaluate(() => co.tries.at(-1).ok === false && document.querySelector("#board .target.bad") && !!document.querySelector("#board .coord")), `${name}: falsche Antwort rot, Beschriftung kurz sichtbar`);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-falsch.png`) });
      wrongDone = true;
      await page.waitForTimeout(1500);
      continue;
    }
    // gesprochen als Zwischenergebnis ("ehe vier"), richtig -> sofort weiter
    await page.evaluate(t => window.__say(t, false), WORDS[sq[0]] + " " + NUM[+sq[1]]);
    await page.waitForTimeout(80);
    ok(await page.evaluate(s => co && co.tries.at(-1) && co.tries.at(-1).sq === s && co.tries.at(-1).ok, sq) || await page.evaluate(() => !co), `${name}: ${sq} gesprochen erkannt`);
    // Endergebnis desselben Satzes (wie in Chrome) darf nicht fürs nächste Feld zählen
    await page.evaluate(t => window.__say(t, true), i === 0 ? "a1" : WORDS[sq[0]] + " " + NUM[+sq[1]]);
    await page.waitForTimeout(450);
  }
  await page.waitForFunction(() => !co, null, { timeout: 5000 });
  const res = await page.evaluate(() => ({ log: JSON.parse(localStorage.getItem("coordLog")), txt: document.querySelector(".co-result")?.textContent || "" }));
  ok(res.log.length === 1 && res.log[0].split("|")[1] === "s" && res.log[0].split("|")[2].split(",").length === 10, `${name}: Runde gespeichert ${res.log[0]?.slice(0, 60)}`);
  ok(/9 von 10/.test(res.txt), `${name}: Ergebnis 9 von 10 (${res.txt.slice(0, 80)})`);
  ok(sides.size === 2, `${name}: beide Sichten kamen vor`);
  ok(await page.evaluate(() => !window.__rec.on || !coRec), `${name}: Mikrofon nach der Runde aus`);
  ok(await page.evaluate(() => document.querySelectorAll("#board .paint").length > 0), `${name}: Farbkarte gezeichnet`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-ergebnis.png`), fullPage: true });

  // --- Tippen + Tasten-Feld, nur Schwarz ---
  await page.selectOption("#co-mode", "type"); await page.selectOption("#co-side", "b"); await page.selectOption("#co-len", "10");
  await page.click("#co-start"); await page.waitForTimeout(150);
  for (let i = 0; i < 10; i++) {
    await page.waitForFunction(() => co && !co.wait, null, { timeout: 5000 });
    const sq = await page.evaluate(() => co.sq);
    ok(await page.evaluate(() => co.cur === "b" && board.flip), `${name}: nur Schwarz-Sicht`);
    if (i % 2) { await page.click(`[data-pad="${sq[0]}"]`); await page.click(`[data-pad="${sq[1]}"]`); }
    else { await page.fill("#co-in", ""); await page.type("#co-in", sq); }
    await page.waitForTimeout(450);
  }
  await page.waitForFunction(() => !co, null, { timeout: 5000 });
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem("coordLog")).length === 2 && /10 von 10/.test(document.querySelector(".co-result").textContent)), `${name}: Tippen 10 von 10`);

  // --- Klicken, 1 Minute (abbrechen nach 3) ---
  await page.selectOption("#co-mode", "click"); await page.selectOption("#co-side", "w"); await page.selectOption("#co-len", "t60");
  await page.click("#co-start"); await page.waitForTimeout(150);
  ok(await page.evaluate(() => !document.querySelector("#board .target") && /Klicke auf/.test(document.querySelector("#panel h2").textContent)), `${name}: Klick-Modus zeigt Namen statt Markierung`);
  for (let i = 0; i < 3; i++) {
    await page.waitForFunction(() => co && !co.wait, null, { timeout: 5000 });
    const sq = await page.evaluate(() => co.sq), box = await page.locator("#board").boundingBox(), q = box.width / 8;
    const [x, y] = [sq.charCodeAt(0) - 97, 8 - +sq[1]];
    await page.mouse.click(box.x + (x + .5) * q, box.y + (y + .5) * q);
    await page.waitForTimeout(450);
  }
  ok(await page.evaluate(() => co.tries.length === 3 && co.tries.every(t => t.ok)), `${name}: 3 Felder richtig angeklickt`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-klicken.png`) });
  await page.click("#co-stop"); await page.waitForTimeout(200);
  const st = await page.evaluate(() => ({ n: JSON.parse(localStorage.getItem("coordLog")).length, weak: document.querySelectorAll(".co-weak span").length, rows: document.querySelectorAll(".co-runs tr").length }));
  ok(st.n === 3 && st.rows === 4, `${name}: 3 Runden im Verlauf ${JSON.stringify(st)}`);

  // --- Abgleich: coordLog ist Einstellung + Liste wird vereinigt ---
  ok(await page.evaluate(() => SYNC.settingsRow().v.coordLog && JSON.parse(SYNC.settingsRow().v.coordLog).length === 3), `${name}: Verlauf geht mit den Einstellungen mit`);
  const merged = await page.evaluate(async () => {
    const other = ["1700000000000|t|e4w1500,d5b2500x"];
    await SYNC.merge("settings", "settings", { ts: 1, v: { coordLog: JSON.stringify(other) } });
    return JSON.parse(localStorage.getItem("coordLog")).length;
  });
  ok(merged === 4, `${name}: Verlauf vom anderen Gerät dazugenommen (${merged})`);

  // --- Mikrofon aus beim Verlassen ---
  await page.selectOption("#co-mode", "say"); await page.click("#co-start"); await page.waitForTimeout(150);
  ok(await page.evaluate(() => window.__rec.on), `${name}: Mikrofon an`);
  await page.click("#tab-games"); await page.waitForTimeout(200);
  ok(await page.evaluate(() => !coRec && !co && view === "games"), `${name}: Wechsel des Reiters beendet Runde und Mikrofon`);
  await page.click("#tab-train"); await page.waitForTimeout(300);
  ok(await page.evaluate(() => view === "coord"), `${name}: Üben öffnet wieder Koordinaten`);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}-stand.png`), fullPage: true });
  ok(!errors.length, `${name}: keine Fehler in der Konsole ${errors.slice(0, 3).join(" | ")}`);
  await ctx.close();
}
await run({ width: 1280, height: 900 }, "pc");
await run({ width: 390, height: 844 }, "handy", "Mozilla/5.0 (Linux; Android 14; Xiaomi) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36");
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "alle Tests ok");
process.exit(fail ? 1 : 0);
