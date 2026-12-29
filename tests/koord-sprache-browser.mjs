// Browser-Test: eigene Spracherkennung (js/ui/koord-sprache.js) mit echten, vom Computer gesprochenen Feldern.
// Braucht pico2wave und ffmpeg. Aufruf: node tests/koord-sprache-browser.mjs [--shots Ordner]
import fs from "fs";
import http from "http";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const si = process.argv.indexOf("--shots"), SHOTS = si >= 0 ? process.argv[si + 1] : null;
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log("FEHLER:", m); } else console.log("ok:", m); };
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "koord-"));
const NUM = ["", "eins", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht"];
const wav = sq => {
  const f = path.join(TMP, sq + ".wav");
  if (!fs.existsSync(f)) execFileSync("pico2wave", ["-l", "de-DE", "-w", f, `${sq[0].toUpperCase()} ${NUM[sq[1]]}.`]);
  return fs.readFileSync(f).toString("base64");
};
const MIME = { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json", ".svg": "image/svg+xml", ".webmanifest": "application/json", ".png": "image/png" };
let loads = 0;
const server = await new Promise(res => {
  const s = http.createServer((q, r) => {
    const f = path.join(ROOT, decodeURIComponent(new URL(q.url, "http://x").pathname.replace(/^\/$/, "/index.html")));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    if (f.endsWith("vosk-modell-de.tar.gz")) loads++;
    r.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream", "Content-Length": fs.statSync(f).size }); fs.createReadStream(f).pipe(r);
  });
  s.listen(0, () => res(s));
});
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";
async function open({ ua = UA, mic = true, sr = "network" }) {
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 850 }, userAgent: ua });
  await ctx.route(/chess\.com|supabase/, r => r.abort());
  await ctx.addInitScript(({ mic, sr }) => {
    window.srUsed = 0;
    const SR = class { start() { window.srUsed++; setTimeout(() => { this.onstart(); if (sr) setTimeout(() => this.onerror({ error: sr }), 200); }, 100); } abort() {} };
    window.SpeechRecognition = SR; window.webkitSpeechRecognition = SR;
    // Mikrofon = Lautsprecher des Tests
    navigator.mediaDevices.getUserMedia = async () => {
      if (!mic) throw new DOMException("nein", "NotAllowedError");
      const c = window.tc = new AudioContext(), d = window.td = c.createMediaStreamDestination();
      return d.stream;
    };
    window.speak = async b64 => {
      const b = await tc.decodeAudioData(Uint8Array.from(atob(b64), x => x.charCodeAt(0)).buffer), s = tc.createBufferSource();
      s.buffer = b; s.connect(td); s.start();
    };
  }, { mic, sr });
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", e => { if (!/Failed to fetch/.test(e.message)) errors.push(e.message); });
  await start(page);
  return { ctx, page, errors };
}
async function start(page) {
  await page.goto(`http://localhost:${server.address().port}/index.html`);
  await page.waitForFunction(() => typeof koordPanel === "function" && typeof poll === "function", null, { timeout: 60000 });
  // die App meldet den Service Worker nur unter https an
  await page.evaluate(async () => { await navigator.serviceWorker.register("sw.js"); while (!navigator.serviceWorker.controller) await new Promise(r => setTimeout(r, 100)); });
  await page.click("#tab-train"); await page.click('[data-sub="koord"]');
}
const shot = async (page, n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + ".png") }); };
const running = page => page.waitForFunction(() => ko && ko.phase === "run" && koMic, null, { timeout: 40000 });
// Runde mit festen Feldern: sagt jedes Feld und wartet auf die Wertung
async function round(page, list) {
  await page.evaluate(l => { window.list = [...l]; koPick = () => list.shift() || "a1"; }, list);
  await page.click("#ko-go"); await running(page);
  await page.evaluate(() => { ko.end += 6e5; });
  const res = [];
  for (const sq of list) {
    await page.waitForFunction(s => ko && ko.target === s && !ko.lock, sq, { timeout: 10000 });
    const before = await page.evaluate(() => koRes.r + koRes.f), t = Date.now();
    await page.evaluate(b => speak(b), wav(sq));
    const done = await page.waitForFunction(n => koRes.r + koRes.f > n, before, { timeout: 6000 }).then(() => true, () => false);
    const e = await page.evaluate(() => ({ t: koSt.log[0] && koSt.log[0].t, ok: koSt.log[0] && koSt.log[0].ok }));
    res.push({ sq, ok: done && e.ok, t: done ? e.t : "(nichts)", ms: Date.now() - t });
    if (!done) { await page.evaluate(s => koAnswer(s), sq); }
    await page.waitForTimeout(700);
  }
  return res;
}
const show = r => r.map(x => `${x.sq}${x.ok ? "" : "✗ „" + x.t + "“"}`).join(" ");

{ // --- Opera: gleich die eigene Erkennung ---
  const { ctx, page, errors } = await open({ ua: UA + " OPR/126.0.0.0" });
  ok(/einmalig ein Sprachmodell \(31 MB/.test(await page.textContent("#panel")), "Hinweis auf die Größe vor dem ersten Laden");
  await shot(page, "opera-start");
  await page.evaluate(() => { window.notes = []; const o = koUi; koUi = () => { o(); notes.push(koNote); }; });
  const list = ["e4", "b3", "c5", "d2", "f7", "g1", "h6", "a2", "b8", "d5", "g4", "e1"];
  const r = await round(page, list);
  ok(await page.evaluate(() => srUsed === 0), "eingebaute Erkennung wird in Opera nicht gefragt");
  ok(await page.evaluate(() => notes.some(n => /lädt … \d+ %/.test(n))), "Ladestand wird angezeigt");
  ok(r.filter(x => x.ok).length >= list.length - 1, `gesprochene Felder erkannt: ${r.filter(x => x.ok).length}/${list.length}: ${show(r)}`);
  console.log("   Zeit vom Sprechbeginn bis zur Wertung (Median):", r.map(x => x.ms).sort((a, b) => a - b)[6], "ms");
  await shot(page, "opera-runde");
  // absichtlich falsch: gesucht h1, gesagt d5
  await page.evaluate(() => { list.push("h1"); koNext(); }); await page.waitForTimeout(700);
  const f0 = await page.evaluate(() => koRes.f);
  await page.evaluate(b => speak(b), wav("d5"));
  await page.waitForFunction(n => koRes.f > n, f0, { timeout: 6000 }).catch(() => {});
  ok(await page.evaluate(n => koRes.f === n + 1, f0), "falsches Feld zählt als falsch");
  await page.click("#ko-cancel");
  ok(await page.evaluate(() => !koMic && td.stream.getTracks().every(t => t.readyState === "ended")), "Mikrofon nach der Runde aus");
  await page.click('[data-sub="learn"]');
  ok(await page.evaluate(() => koModell === null), "Speicher beim Verlassen frei");
  const n = loads;
  await start(page);
  ok(!/einmalig/.test(await page.textContent("#panel")), "Hinweis kommt nur einmal");
  await ctx.setOffline(true);
  const r2 = await round(page, ["e4", "g5"]);
  ok(loads === n && r2.every(x => x.ok), `zweiter Start offline, ohne neues Laden (${loads} Abrufe, ${show(r2)})`);
  ok(await page.evaluate(async () => !(await caches.has("schach-sprache"))), "Zwischenlager wieder leer");
  ok(!errors.length, "keine Fehler " + errors.join(" | "));
  await ctx.close();
}
{ // --- Chrome ---
  const a = await open({ sr: null });
  await a.page.click("#ko-go"); await running(a.page);
  ok(await a.page.evaluate(() => srUsed === 1 && !koOff), "Chrome nutzt weiter die eingebaute Erkennung");
  await a.ctx.close();
  const b = await open({ sr: "network" });
  await b.page.click("#ko-go");
  await b.page.waitForFunction(() => koOff && ko && ko.phase === "run" && koMic, null, { timeout: 40000 });
  ok(true, "Dienst nicht erreichbar: steigt auf die eigene um");
  ok(!b.errors.length, "keine Fehler " + b.errors.join(" | "));
  await b.ctx.close();
}
{ // --- Opera ohne Erlaubnis ---
  const n = loads, { ctx, page } = await open({ ua: UA + " OPR/126.0.0.0", mic: false });
  await page.click("#ko-go"); await page.waitForFunction(() => ko && ko.phase === "run");
  ok(/nicht erlaubt.*Tipp die Koordinate ein/.test(await page.textContent("#ko-msg")) && loads === n, "Mikrofon verboten: eintippen, nichts geladen");
  await ctx.close();
}
await browser.close(); server.close(); fs.rmSync(TMP, { recursive: true });
console.log(fail ? `${fail} Fehler` : "Alles ok");
process.exit(fail ? 1 : 0);
