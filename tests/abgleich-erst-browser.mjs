// Browser-Test: fest eingebautes Supabase, erster Login laedt ALLE lokalen Daten hoch (nichts wird geloescht),
// Cloud-Anzeige oben, Hinweis wenn nicht angemeldet, verstaendliche Meldung bei 403. Nachgebauter Supabase-Server.
// Aufruf: node tests/abgleich-erst-browser.mjs   (Playwright + Chromium, Daten: tests/kompakt-partien.json)
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");

const here = path.dirname(fileURLToPath(import.meta.url)), NEW = path.join(here, "..");
const data = JSON.parse(fs.readFileSync(path.join(here, "kompakt-partien.json"), "utf8")).slice(0, 3);
const games = data.map((g, k) => ({ id: g.id, source: "chess.com", end_time: 1765000000 + k, time_class: "rapid", white: "A", black: "B",
  white_elo: 800, black_elo: 800, result: "1-0", me_white: g.me_white, opening: "", moves: g.moves, pgn: "", url: "" }));
const MIME = { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json", ".svg": "image/svg+xml", ".webmanifest": "application/json" };
function serve(root) {
  return new Promise(res => {
    const s = http.createServer((q, r) => {
      const f = path.join(root, decodeURIComponent(new URL(q.url, "http://x").pathname));
      if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r);
    });
    s.listen(0, () => res(s));
  });
}
const URL_ = "https://semaenxhrwepixpetixq.supabase.co";
const table = new Map(), deletes = [];
let clock = 0, deny = false, keySeen = "";
const stamp = () => new Date(Date.UTC(2026, 11, 20, 8, 0, 0) + clock++).toISOString().replace("Z", "000+00:00");
const quoted = s => [...s.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(m => m[1].replace(/\\(.)/g, "$1"));
const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
// Am Server liegt schon etwas von einem anderen Geraet: darf nicht verschwinden
table.set("puzzle_log|fremd", { kind: "puzzle_log", id: "fremd", data: { pid: "x:1", ok: 1, ts: 1 }, updated_at: stamp() });
async function supabase(route) {
  const req = route.request(), u = new URL(req.url()), p = u.searchParams, m = req.method();
  keySeen = req.headers()["apikey"] || keySeen;
  if (u.pathname.startsWith("/auth/v1/token"))
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ access_token: "t", refresh_token: "r", expires_in: 3600, user: { id: "00000000-0000-0000-0000-000000000001", email: "test@example.org" } }) });
  if (!u.pathname.startsWith("/rest/v1/items")) return route.fulfill({ status: 404, body: "{}" });
  if (deny && m !== "GET") return route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ code: "42501", message: "permission denied for table items" }) });
  if (m === "POST") { const t = stamp(); for (const r of JSON.parse(req.postData())) table.set(r.kind + "|" + r.id, { kind: r.kind, id: r.id, data: r.data, updated_at: t }); return route.fulfill({ status: 201, body: "" }); }
  if (m === "DELETE") { const kind = p.get("kind").slice(3); for (const id of quoted(p.get("id"))) { deletes.push(kind + "|" + id); table.delete(kind + "|" + id); } return route.fulfill({ status: 204, body: "" }); }
  let rows = [...table.values()].sort((a, b) => cmp(a.updated_at, b.updated_at) || cmp(a.kind, b.kind) || cmp(a.id, b.id));
  if (p.get("or")) { const [t, , k, , , i] = quoted(p.get("or")); rows = rows.filter(r => cmp(r.updated_at, t) > 0 || (r.updated_at === t && (cmp(r.kind, k) > 0 || (r.kind === k && cmp(r.id, i) > 0)))); }
  else if (p.get("updated_at")) rows = rows.filter(r => r.updated_at >= p.get("updated_at").slice(4));
  return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rows.slice(0, +(p.get("limit") || 1e9))) });
}

const browser = await chromium.launch(), server = await serve(NEW);
let fail = 0;
const ok = (c, msg) => { console.log((c ? "ok    " : "FEHLER ") + msg); if (!c) fail++; };
const ctx = await browser.newContext({ serviceWorkers: "block" });
await ctx.route(URL_ + "/**", supabase);
await ctx.route("https://api.chess.com/**", r => r.abort());
await ctx.addInitScript(() => { if (!localStorage.getItem("chesscomUser")) localStorage.setItem("chesscomUser", "A"); });
const page = await ctx.newPage(), errors = [];
page.on("pageerror", e => errors.push(e.message));
await page.goto(`http://localhost:${server.address().port}/index.html`);
await page.waitForFunction(() => window.BACKEND && window.SYNC && typeof setView === "function", null, { timeout: 60000 });
const run = (f, a) => page.evaluate(f, a);
const badge = () => run(() => document.querySelector("#cloud")?.textContent || "");

ok(await run(() => SYNC.config().url.includes("semaenxhrwepixpetixq") && SYNC.config().key.startsWith("sb_publishable_") && !SYNC.custom()), "URL und Publishable Key sind fest eingebaut");
await page.waitForTimeout(300);
ok(/Nicht angemeldet/.test(await badge()), "oben steht „Nicht angemeldet“: " + await badge());
await run(() => setView("set")); await page.waitForSelector("#sb-mail");
ok(await run(() => !document.querySelector("#sb-url") && /nicht gesichert/.test(document.querySelector("#syncbox").innerText)), "Einstellungen: gleich Anmeldung (keine URL-Eingabe) und Hinweis, dass nichts gesichert wird");

// Lokale Daten von vor dem Login, Warteschlange leer (wie bei Philipp: Daten da, aber nie hochgeladen)
await run(async ([gs, fx]) => {
  const S = BACKEND.store;
  await S.putMany("games", gs.map(g => [g.id, g]));
  for (const g of fx) await S.put("analysis", g.id, g.analysis, { sync: null });
  BACKEND.autoSet(false);   // Automatik aus: hier zählt nur der Abgleich
  await S.put("games", "bot1", { id: "bot1", source: "bot", end_time: 1765000100, time_class: "bot", white: "A", black: "Bot", result: "1-0", me_white: 1, moves: ["e2e4"], pgn: "", url: "" }, { sync: null });
  await S.put("puzzles", "p1", { id: "p1", ts: 5 }, { sync: null });
  await S.put("puzzle_log", "l1", { pid: "p1", ok: 1, ts: 5 }, { sync: null });
  await S.put("meta", "why|" + gs[0].id, { r: "seen", ts: 5 }, { sync: null });
  await S.put("meta", "lesson|dev1", { ts: 5 }, { sync: null });
  for (const k of [...S.m.outbox.keys()]) await S.del("outbox", k);
  BACKEND.bump();
}, [games, data]);
ok(await run(() => BACKEND.store.m.outbox.size === 0), "vorher: Warteschlange leer");

await page.fill("#sb-mail", "test@example.org"); await page.fill("#sb-pw", "geheim123");
await page.click("#sb-login");
await page.waitForFunction(() => SYNC.state === "ok" && !SYNC.busy && !BACKEND.store.m.outbox.size, null, { timeout: 30000 });
const kinds = {}; for (const r of table.values()) kinds[r.kind] = (kinds[r.kind] || 0) + 1;
ok(keySeen.startsWith("sb_publishable_"), "Anfragen nutzen den Publishable Key");
ok(kinds.analysis2 === data.length, `alle ${data.length} Analysen hochgeladen ` + JSON.stringify(kinds));
ok(table.has("botgames|bot1") && !table.has("botgames|" + games[0].id) && games.every(g => table.has("ccgames|" + g.id)), "Bot-Partie hoch, chess.com-Partien als eigene Art (ccgames) hoch");
ok(["puzzles|p1", "puzzle_log|l1", "why|" + games[0].id, "lesson|dev1"].every(k => table.has(k)) && kinds.settings === 1, "Aufgaben, Protokoll, Gründe, Lektion, Einstellungen hochgeladen");
ok(table.has("puzzle_log|fremd") && deletes.every(k => k.startsWith("analysis|")), "nichts gelöscht (nur alte, volle Analyse-Zeilen nach kompaktem Upload), fremde Zeile noch da " + deletes.length);
ok(!kinds.conv, "unberührte Konvertieren-Startstellungen nicht hochgeladen");
ok(await run(() => BACKEND.store.has("puzzle_log", "fremd")), "Zeile vom anderen Gerät wurde geholt");
ok(await run(() => !!localStorage.getItem("syncFull|00000000-0000-0000-0000-000000000001")), "Komplett-Upload für dieses Konto vermerkt");
await page.waitForTimeout(300);
ok(/☁ \d\d:\d\d/.test(await badge()), "oben: zuletzt abgeglichen mit Uhrzeit: " + await badge());
ok(await run(() => /Zuletzt abgeglichen: \d\d:\d\d · alles gesichert/.test(document.querySelector("#sb-state")?.textContent || "")), "Einstellungen: „Zuletzt abgeglichen … alles gesichert“");

// Neuer Eintrag nach dem Login geht automatisch hoch (ohne Knopf)
const n0 = table.size;
await run(() => BACKEND.store.put("puzzle_log", "l2", { pid: "p1", ok: 0, ts: 6 }));
await page.waitForFunction(() => !BACKEND.store.m.outbox.size && SYNC.state === "ok" && !SYNC.busy, null, { timeout: 15000 });
ok(table.has("puzzle_log|l2") && table.size === n0 + 1, "neuer Eintrag automatisch hochgeladen, kein zweiter Komplett-Upload");

// Supabase verweigert (fehlende Rechte): klare Meldung, Fehler oben sichtbar, Daten bleiben in der Warteschlange
deny = true;
await run(() => BACKEND.store.put("puzzle_log", "l3", { pid: "p1", ok: 1, ts: 7 }));
await run(() => SYNC.run());
ok(await run(() => SYNC.state === "error" && /403/.test(SYNC.text) && BACKEND.store.m.outbox.size === 1), "403: Fehlermeldung, Eintrag wartet weiter");
await page.waitForTimeout(200);
ok(/Fehler/.test(await badge()), "oben: ☁ Fehler");
deny = false;
await run(() => SYNC.run());
ok(table.has("puzzle_log|l3"), "nach Freigabe wird nachgeholt");
ok(!errors.length, "keine Fehler im Browser " + errors.join(" | "));
await page.screenshot({ path: "/tmp/abgleich-erst.png" });
await browser.close(); server.close();
console.log(fail ? `${fail} Fehler` : "Alles richtig.");
process.exit(fail ? 1 : 0);
