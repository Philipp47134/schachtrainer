// Browser-Test des Abgleichs mit dem kompakten Analyse-Format: mehrere "Geraete" (eigene Browser-Profile) gegen einen
// nachgebauten Supabase-Server (nur im Test, im Speicher). Misst die Speichergroesse am Server vorher (alte App) und nachher.
// Aufruf: node tests/kompakt-browser.mjs [Ordner der alten App-Version, z. B. ein git worktree von main]
// Braucht Playwright + Chromium. Daten: tests/kompakt-partien.json.
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");

const here = path.dirname(fileURLToPath(import.meta.url)), NEW = path.join(here, ".."), OLD = process.argv[2] || null;
const data = JSON.parse(fs.readFileSync(path.join(here, "kompakt-partien.json"), "utf8"));
const games = data.map((g, k) => ({ id: g.id, source: "chess.com", end_time: 1765000000 + k, time_class: "rapid", white: "A", black: "B",
  white_elo: 800, black_elo: 800, result: "1-0", me_white: g.me_white, opening: "", moves: g.moves, pgn: "", url: "" }));
const MIME = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json", ".svg": "image/svg+xml", ".webmanifest": "application/json" };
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

// --- nachgebauter Supabase-Server (Tabelle items) ---
const table = new Map();
let clock = 0;
const stamp = () => new Date(Date.UTC(2026, 11, 13, 8, 0, 0) + clock++).toISOString().replace("Z", "000+00:00");
const quoted = s => [...s.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(m => m[1].replace(/\\(.)/g, "$1"));
const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
async function supabase(route) {
  const req = route.request(), u = new URL(req.url()), p = u.searchParams, m = req.method();
  if (!u.pathname.startsWith("/rest/v1/items")) return route.fulfill({ status: 404, body: "{}" });
  if (m === "POST") {
    const t = stamp();
    for (const r of JSON.parse(req.postData())) table.set(r.kind + "|" + r.id, { kind: r.kind, id: r.id, data: r.data, updated_at: t });
    return route.fulfill({ status: 201, body: "" });
  }
  if (m === "DELETE") {
    const kind = p.get("kind").slice(3), ids = quoted(p.get("id"));
    for (const id of ids) table.delete(kind + "|" + id);
    return route.fulfill({ status: 204, body: "" });
  }
  let rows = [...table.values()].sort((a, b) => cmp(a.updated_at, b.updated_at) || cmp(a.kind, b.kind) || cmp(a.id, b.id));
  if (p.get("or")) {
    const [t, , k, , , i] = quoted(p.get("or"));
    rows = rows.filter(r => cmp(r.updated_at, t) > 0 || (r.updated_at === t && (cmp(r.kind, k) > 0 || (r.kind === k && cmp(r.id, i) > 0))));
  } else if (p.get("updated_at")) rows = rows.filter(r => r.updated_at >= p.get("updated_at").slice(4));
  const off = +(p.get("offset") || 0), lim = +(p.get("limit") || 1e9);
  return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rows.slice(off, off + lim)) });
}
const serverSize = () => {
  const by = {};
  for (const r of table.values()) if (r.kind.startsWith("analysis")) { by[r.kind] = by[r.kind] || { n: 0, bytes: 0 }; by[r.kind].n++; by[r.kind].bytes += JSON.stringify(r.data).length; }
  return by;
};

const browser = await chromium.launch();
const servers = { new: await serve(NEW) };
if (OLD) servers.old = await serve(path.resolve(OLD));
let fail = 0;
const ok = (c, msg) => { console.log((c ? "ok    " : "FEHLER ") + msg); if (!c) fail++; };

async function device(which, name) {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  await ctx.route("https://test.supabase.co/**", supabase);
  await ctx.route("https://api.chess.com/**", r => r.abort());
  await ctx.addInitScript(() => {
    if (localStorage.getItem("syncConfig")) return;
    localStorage.setItem("syncConfig", JSON.stringify({ url: "https://test.supabase.co", key: "k".repeat(40) }));
    localStorage.setItem("syncSession", JSON.stringify({ access: "t", refresh: "r", exp: 9e9, user: "00000000-0000-0000-0000-000000000001", email: "test@example.org" }));
    localStorage.setItem("chesscomUser", "A");
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(`http://localhost:${servers[which].address().port}/index.html`);
  await page.waitForFunction(() => window.BACKEND && window.SYNC, null, { timeout: 60000 });
  const d = { page, errors, name, ctx };
  d.run = (f, arg) => page.evaluate(f, arg);
  d.sync = () => page.evaluate(async () => {
    for (let k = 0; k < 4; k++) {   // auch die einmalige Umstellung abwarten
      while (SYNC.busy) await new Promise(r => setTimeout(r, 100));
      await SYNC.run();
      if (!BACKEND.store.m.outbox.size) break;
    }
    return SYNC.state + " " + SYNC.text;
  });
  return d;
}
const putGames = (d, withAnalysis, fixture) => d.run(async ([gs, fx, wa]) => {
  await BACKEND.store.putMany("games", gs.map(g => [g.id, g]));
  if (wa) for (const g of fx) await BACKEND.store.put("analysis", g.id, JSON.parse(JSON.stringify(g.analysis)));
  BACKEND.bump();
}, [games, fixture, withAnalysis]);
// Was das Geraet anzeigt: Analyse inkl. Erklaerungen, wie BACKEND.game() sie liefert
const shown = d => d.run(ids => ids.map(id => { const a = BACKEND.game(id).analysis; return a ? { dv: a.dv, aw: a.acc_white, moves: a.moves.map(m => [m.uci, m.san, m.cls, m.loss, m.best, m.best_san, m.line, m.tag, m.text, m.tip, !!m.deep]) } : null; }), games.map(g => g.id));

// 1) Vorher: alte App laedt die Analysen hoch
let before = null, oldRows = null;
if (OLD) {
  const o = await device("old", "alte App");
  await putGames(o, true, data);
  console.log("Abgleich alte App:", await o.sync());
  before = serverSize();
  oldRows = new Map(table);
  console.log("Server mit alter App:", JSON.stringify(before));
  await o.ctx.close();
}

// 2) Geraet A (neue App) hat die Analysen und laedt sie hoch
table.clear();
const A = await device("new", "Gerät A");
await putGames(A, true, data);
console.log("Abgleich A:", await A.sync());
const after = serverSize();
console.log("Server mit neuer App:", JSON.stringify(after));
ok(!after.analysis && after.analysis2 && after.analysis2.n === data.length, "alle Analysen kompakt am Server, keine alten Zeilen");
const shownA = await shown(A);

// 3) Geraet B (neue App): hat die Partien, fuer Partie 1 eine eigene Analyse OHNE Nachanalyse (dv 0)
const B = await device("new", "Gerät B");
const noDeep = data.map(g => ({ ...g, analysis: { ...g.analysis, dv: 0, moves: g.analysis.moves.map(({ deep, ...m }) => m) } }));
await putGames(B, false, []);
await B.run(async a => { await BACKEND.store.put("analysis", a.id, a.analysis, { sync: null }); }, noDeep[0]);
console.log("Abgleich B:", await B.sync());
const shownB = await shown(B);
ok(shownB.every(Boolean), "B hat alle Analysen");
ok(shownB[0] && shownB[0].dv === 1 && shownB[0].moves.some(m => m[10]), "B übernimmt die Nachanalyse von A (früherer Fehler)");
ok(JSON.stringify(shownA) === JSON.stringify(shownB), "B zeigt genau dasselbe wie A (Züge, Klassen, Erklärungen, Lerntipps)");
const storedEq = await B.run(fx => fx.every(g => { const a = BACKEND.store.get("analysis", g.id); return a && a.pos.length === g.analysis.pos.length && JSON.stringify(a.pos) === JSON.stringify(g.analysis.pos); }), data);
ok(storedEq, "Bewertungen und Varianten auf B identisch");
ok(!serverSize().analysis, "keine doppelten Zeilen am Server nach B");

// 4) Altbestand: Server hat nur Zeilen der alten App -> neue App liest sie und stellt sie einmalig um
if (OLD) {
  table.clear(); for (const [k, v] of oldRows) table.set(k, v);
  const C = await device("new", "Gerät C (Altbestand)");
  await putGames(C, false, []);
  console.log("Abgleich C:", await C.sync());
  const shownC = await shown(C);
  ok(JSON.stringify(shownA) === JSON.stringify(shownC), "alte Zeilen werden gelesen, C zeigt dasselbe wie A");
  const mig = serverSize();
  console.log("Server nach Umstellung:", JSON.stringify(mig));
  ok(!mig.analysis && mig.analysis2 && mig.analysis2.n === data.length, "Umstellung: alte Zeilen ersetzt");
  // 5) Alte App auf einem Geraet, das noch nicht aktualisiert ist: darf an den neuen Zeilen nicht kaputtgehen
  const D = await device("old", "alte App, Gerät D");
  await putGames(D, false, []);
  console.log("Abgleich D:", await D.sync());
  const nD = await D.run(() => BACKEND.store.count("analysis"));
  ok(nD === 0 && !D.errors.length, "alte App ignoriert die neuen Zeilen (keine kaputten Analysen, keine Fehler)");
  const kb = x => (x / 1024).toFixed(1) + " KB";
  console.log(`\nSpeicher am Server für ${data.length} Analysen: vorher ${kb(before.analysis.bytes)}, nachher ${kb(after.analysis2.bytes)} ` +
    `(${Math.round((1 - after.analysis2.bytes / before.analysis.bytes) * 100)} % weniger)`);
}
for (const d of [A, B]) ok(!d.errors.length, `${d.name}: keine Fehler im Browser ${d.errors.join(" | ")}`);
await browser.close();
for (const s of Object.values(servers)) s.close();
console.log(fail ? `${fail} Fehler` : "Alles richtig.");
process.exit(fail ? 1 : 0);
