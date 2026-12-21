// Browser-Test KI-Erklärungen per Claude-API (Haiku 5.5) mit nachgebauter API (kein echter Schlüssel nötig):
// Hinweis ohne Schlüssel, Schlüssel in den Einstellungen speichern, Text beim Fehler, Zwischenspeicher (kein zweiter Aufruf),
// Kosten je Partie, Prüfschritt verwirft falsche Texte (Rückfall Regeltext), API-Fehler 401 (Rückfall Regeltext).
// Aufruf: node tests/ki-api-browser.mjs <import_analysis*.json ...>
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
import { fakten, pruefe } from "../js/ki.js";
const { chromium } = createRequire(import.meta.url)("playwright");
const here = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(here, "..");
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log("FEHLER:", m); } else console.log("ok:", m); };
const all = {};
for (const f of process.argv.slice(2)) Object.assign(all, JSON.parse(fs.readFileSync(f, "utf8")));
// Partie mit mindestens zwei eigenen Fehlern, die nicht in Satz A ist (dort gäbe es Testtexte)
const A = new Set(JSON.parse(fs.readFileSync(path.join(here, "pruefung-100.json"), "utf8")).map(x => x.gid));
const rel = r => r && ["mistake", "blunder", "miss"].includes(r.cls) && r.best;
let gid = null, me = 1, idx = [];
for (const [id, an] of Object.entries(all)) {
  if (A.has(id) || !an.moves || !an.pos) continue;
  for (const w of [1, 0]) { const ii = an.moves.map((m, i) => i).filter(i => (i % 2 === 0) === !!w && rel(an.moves[i])); if (ii.length >= 2) { gid = id; me = w; idx = ii; break; } }
  if (gid) break;
}
if (!gid) { console.log("FEHLER: keine passende Partie (Aufruf mit den import_analysis*.json)"); process.exit(1); }
const an = JSON.parse(JSON.stringify(all[gid])); an.dv = 2; an.zv = 1; an.moves.forEach(m => { if (m.deep) m.deep.zv = 1; });
const ucis = an.moves.map(m => m.uci);
const game = { id: gid, source: "chess.com", end_time: 1765000000, time_class: "rapid", white: me ? "Ich" : "Gegner", black: me ? "Gegner" : "Ich", white_elo: 800, black_elo: 800,
  result: "1/2-1/2", me_white: me, opening: "", moves: ucis, pgn: "", url: "" };
// Texte für die nachgebaute API: guter Text (nennt gespielten und besten Zug), falscher Text (fällt im Prüfschritt durch)
const F1 = fakten(ucis, idx[0], an.moves[idx[0]], an.pos), F2 = fakten(ucis, idx[1], an.moves[idx[1]], an.pos);
const good = f => `${f.f.zug} verschlechtert deine Stellung von ${f.f.bew_vorher} auf ${f.f.bew_nachher}. Besser war ${f.f.bester.split(" ")[1]}. Merke: Vor jedem Zug prüfen, was der Gegner danach kann.`;
ok(!pruefe(good(F1), F1.check).length, "guter Text besteht den Prüfschritt: " + pruefe(good(F1), F1.check).join("; "));
const wrongCand = ["a1", "h8", "a8", "h1", "d5", "e4"].map(s => `Dein Springer auf ${s} hängt. Merke: Figuren decken.`).find(t => pruefe(t, F2.check).length);
ok(!!wrongCand, "falscher Text fällt im Prüfschritt durch");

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
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
await ctx.route("https://api.chess.com/**", r => r.abort());
const calls = [];
let mode = "good";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, OPTIONS" };
await ctx.route("https://api.anthropic.com/**", async r => {
  const q = r.request();
  if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: CORS });
  const body = JSON.parse(q.postData() || "{}"), h = q.headers();
  calls.push({ key: h["x-api-key"], browser: h["anthropic-dangerous-direct-browser-access"], model: body.model, user: body.messages[0].content });
  if (h["x-api-key"] !== "sk-ant-test") return r.fulfill({ status: 401, headers: { ...CORS, "content-type": "application/json" }, body: JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }) });
  const text = body.system.startsWith("Antworte nur") ? "OK" : mode === "wrong" ? wrongCand : good(body.messages[0].content.includes(F1.f.fen) ? F1 : F2);
  return r.fulfill({ status: 200, headers: { ...CORS, "content-type": "application/json" },
    body: JSON.stringify({ id: "msg_1", type: "message", role: "assistant", model: body.model, content: [{ type: "text", text }], stop_reason: "end_turn", usage: { input_tokens: 900, output_tokens: 400 } }) });
});
const page = await ctx.newPage(), errors = [];
page.on("pageerror", e => { if (!/Failed to fetch/.test(e.message)) errors.push(e.message); });
page.on("console", m => { if (m.type() === "error" && !/chess\.com|Failed to load resource|net::|Failed to fetch/.test(m.text())) errors.push(m.text()); });
await page.goto(`http://localhost:${server.address().port}/index.html`);
await page.waitForFunction(() => window.BACKEND, null, { timeout: 60000 });
await page.evaluate(async ([g, a]) => { await BACKEND.store.putMany("games", [[g.id, g]]); await BACKEND.store.put("analysis", g.id, a, { sync: null }); BACKEND.bump(); }, [game, an]);
const open = async i => {
  await page.evaluate(([g, n]) => openGame(g, n), [gid, i + 1]);
  await page.waitForFunction(() => view === "review" && review && review.analysis, null, { timeout: 30000 });
  await page.evaluate(n => go(n), i + 1);
  await page.waitForTimeout(400);
};
// 1. ohne Schlüssel
await open(idx[0]);
ok(/Einstellungen/.test(await page.textContent("#kibox")), "ohne Schlüssel: Hinweis auf die Einstellungen");
ok(await page.isVisible("#ruletext"), "ohne Schlüssel: Regeltext sichtbar");
// 2. falscher Schlüssel wird nicht gespeichert, richtiger schon
await page.evaluate(() => setView("set"));
await page.fill("#s-kikey", "sk-ant-falsch"); await page.click("#s-kisave");
await page.waitForFunction(() => /nicht gespeichert/.test(document.querySelector("#s-kimsg").textContent));
ok(!(await page.evaluate(() => localStorage.getItem("kiKey"))), "ungültiger Schlüssel nicht gespeichert");
await page.fill("#s-kikey", "sk-ant-test"); await page.click("#s-kisave");
await page.waitForFunction(() => /gespeichert/.test(document.querySelector("#s-kimsg").textContent) && !/nicht/.test(document.querySelector("#s-kimsg").textContent));
ok(await page.evaluate(() => localStorage.getItem("kiKey")) === "sk-ant-test", "Schlüssel gespeichert");
ok(!(await page.evaluate(() => SYNC && JSON.stringify(SYNC.settings ? SYNC.settings() : "").includes("sk-ant"))), "Schlüssel nicht im Abgleich");
await page.screenshot({ path: "/tmp/ki-api-einstellungen.png" });
// 3. Fehler öffnen: Text wird geschrieben, Regeltext eingeklappt, Kosten angezeigt
const n0 = calls.length;
await open(idx[0]);
await page.waitForFunction(() => /Merke/.test((document.querySelector("#kibox") || {}).textContent || ""), null, { timeout: 10000 });
const t1 = await page.textContent("#kibox");
ok(t1.includes(F1.f.zug) && /KI-Kosten dieser Partie/.test(t1) && /1 von \d+ Fehlern/.test(t1), "KI-Text und Kosten: " + t1.slice(0, 160));
ok(!(await page.isVisible("#ruletext")), "Regeltext eingeklappt");
ok(calls.length === n0 + 1 && calls.at(-1).model === "claude-haiku-5-5" && calls.at(-1).browser === "true", `ein Aufruf mit Haiku 5.5 (${calls.length - n0})`);
await page.screenshot({ path: "/tmp/ki-api-text.png" });
// 4. nochmal öffnen: aus dem Zwischenspeicher, kein neuer Aufruf
await open(idx[0] - 1); await open(idx[0]);
await page.waitForFunction(() => /Merke/.test((document.querySelector("#kibox") || {}).textContent || ""));
ok(calls.length === n0 + 1, "Zwischenspeicher: kein zweiter Aufruf");
// 5. Prüfschritt: falscher Text zweimal -> Regeltext bleibt
mode = "wrong";
await open(idx[1]);
await page.waitForFunction(() => /Prüfung/.test((document.querySelector("#kibox") || {}).textContent || ""), null, { timeout: 10000 });
ok(calls.length === n0 + 3, `falscher Text: ein neuer Versuch, dann Schluss (${calls.length - n0 - 1} Aufrufe)`);
ok(/falschen Angaben/.test(calls.at(-1).user), "zweiter Versuch nennt die falschen Angaben");
ok(await page.isVisible("#ruletext"), "nach verworfenem Text: Regeltext sichtbar");
// 6. API-Fehler (Schlüssel ungültig) -> Meldung, Regeltext
await page.evaluate(() => localStorage.setItem("kiKey", "sk-ant-abgelaufen"));
mode = "good";
await page.click("#ki-retry");

await page.waitForFunction(() => /Nicht möglich/.test((document.querySelector("#kibox") || {}).textContent || ""), null, { timeout: 10000 });
ok(/Schlüssel ungültig/.test(await page.textContent("#kibox")) && await page.isVisible("#ruletext"), "401: Meldung und Regeltext");
// 7. wieder gültig: "Nochmal versuchen" schreibt den Text, Kosten zählen beide Fehler
await page.evaluate(() => localStorage.setItem("kiKey", "sk-ant-test"));
await page.click("#ki-retry");
await page.waitForFunction(() => /Merke/.test((document.querySelector("#kibox") || {}).textContent || ""), null, { timeout: 10000 });
const cost = await page.evaluate(id => BACKEND.kiGame(id), gid);
ok(cost.done === 2 && cost.cost > 0, `Kosten der Partie ${(cost.cost * 100).toFixed(3)} Cent, ${cost.done} Texte`);
ok(!errors.length, "keine Fehler in der Konsole " + errors.slice(0, 3).join(" | "));
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "alle Tests ok");
process.exitCode = fail ? 1 : 0;
