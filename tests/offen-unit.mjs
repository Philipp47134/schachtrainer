// Tests fuer die letzten offenen Punkte (D3 Aufgaben-Details, D5 Fehler in Lektionsschritten, E6 Schwerpunkt der
// Trainingspartie, A1 Abgleich von Lektionen/Begruendungen zwischen zwei Geraeten).
// Aufruf: node tests/offen-unit.mjs   (ohne Engine, ohne Browser)
import assert from "assert/strict";

const mem = new Map();
globalThis.localStorage = { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
globalThis.addEventListener = () => {}; globalThis.document = { addEventListener() {} };
const regeln = await import("../js/regeln.js");
const konto = await import("../js/konto.js");
const heute = await import("../js/heute.js");
const weakness = await import("../js/weakness.js");
const { Store, TABLES } = await import("../js/store.js");
const { Sync } = await import("../js/sync.js");

let ok = 0, bad = 0;
async function test(name, fn) { try { await fn(); ok++; } catch (e) { bad++; console.log("FEHLER:", name, "\n ", e.message); } }

// ---------- D3 ----------
await test("D3: Zug, Zeit, Tipp, Loesung gezeigt", () => {
  assert.deepEqual(regeln.puzzleDetail({ uci: "e2e4", sec: 12.6, hint: true, shown: false }), { uci: "e2e4", sec: 13, hint: 1 });
  assert.deepEqual(regeln.puzzleDetail({ uci: "e7e8q", sec: 99999, shown: true }), { uci: "e7e8q", sec: regeln.PUZZLE_SEC_MAX, shown: 1 });
  assert.deepEqual(regeln.puzzleDetail({ uci: "<script>", sec: -3 }), {});
  assert.deepEqual(regeln.puzzleDetail(undefined), {});
  assert.deepEqual(regeln.puzzleDetail({ uci: null, sec: "x" }), {});
});
await test("D3: Lernkonto zeigt Tipps und typische Zeit", () => {
  const pz = [{ ok: true, sec: 30 }, { ok: true, sec: 10, hint: true }, { ok: false }, { ok: true, sec: 20, hint: true }];
  assert.deepEqual(konto.puzzleDetails(pz), { hint: 2, sec: 20 });
  assert.deepEqual(konto.puzzleDetails([{ ok: true }]), { hint: 0 });   // alte Eintraege ohne Details
});

// ---------- D5 ----------
await test("D5: Durchgang mit Fehlern je Schritt", () => {
  const r = regeln.lessonRun("fork-1", [0, 2, 0, 1], [1, 1, 3, 9, -1, "x"], 1000, "u1");
  assert.deepEqual(r, { id: "u1", lid: "fork-1", ts: 1000, steps: [0, 2, 0, 1], errors: 3, hints: [1, 3] });
  assert.equal(regeln.lessonRun("x", [], [], 1, "u"), null);
  assert.equal(regeln.lessonRun("x", null, null, 1, "u"), null);
  assert.deepEqual(regeln.lessonRun("x", [-4, 1000, "a"], null, 1, "u").steps, [0, 99, 0]);
});
const themen = { fork: ["Gabeln zugelassen", "Tipp"], hang: ["Figuren eingestellt", "Tipp"] };
const games = Array.from({ length: 10 }, (_, i) => ({ gid: "g" + i, t: 100 + i, opp: "x", errors: i % 2 ? [{ ply: 20, themes: ["fork"], loss: 0.3 }] : [] }));
const inp = { partien: games, aufgaben: [], tests: [], gruende: [], themen,
  lektionen: [{ id: "f1", title: "Gabel 1", ts: 50, themes: ["fork"], errors: 2, runs: 3 }, { id: "h1", title: "Hängt 1", ts: 60, themes: ["hang"] }] };
await test("D5: Lektionsfehler kommen im Lernkonto an", () => {
  const k = konto.account(inp), fork = k.themes.find(t => t.id === "fork"), hang = k.themes.find(t => t.id === "hang");
  assert.deepEqual(fork.sources.lessons, [{ id: "f1", title: "Gabel 1", ts: 50, errors: 2, runs: 3 }]);
  assert.deepEqual(hang.sources.lessons, [{ id: "h1", title: "Hängt 1", ts: 60 }]);
});

// ---------- E6 ----------
await test("E6: Themen des Bots = Gewichte des Trainers", () => {
  const w = weakness.weights({ themes: [] });
  assert.deepEqual([...heute.BOT_THEMES].sort(), Object.keys(w).sort());
});
await test("E6: Schwerpunkt der Trainingspartie aus dem Lernkonto", () => {
  const k = konto.account(inp);
  const base = { konto: k, due: 0, reps: 0, avail: { fork: 10 }, done: { puzzles: 0, ok: 0, by: {}, bot: 0, conv: 0, lessons: [] }, lessons: [], lessonsDone: [], level: 1000 };
  const p = heute.plan(base), bot = p.items.find(i => i.kind === "bot");
  assert.equal(bot.theme, "fork"); assert.equal(bot.themeName, "Gabeln zugelassen");
  assert.match(bot.text, /Schwerpunkt: Gabeln zugelassen/);
  // nur Themen, die der Bot nicht testen kann (z. B. Zeitnot): kein Schwerpunkt
  const k2 = { themes: [{ id: "time", name: "Zeitnot", recurring: true, score: 20, level: "schwach" }, { id: "fork", name: "Gabeln", recurring: false, score: 90, level: "gefestigt" }] };
  const b2 = heute.plan({ ...base, konto: k2 }).items.find(i => i.kind === "bot");
  assert.equal(b2.theme, undefined); assert.doesNotMatch(b2.text, /Schwerpunkt/);
  // nicht wiederkehrend, aber schwach und testbar
  assert.equal(heute.botTheme({ themes: [{ id: "time", score: 10, level: "schwach" }, { id: "pin", score: 40, level: "schwach" }] }, []).id, "pin");
});
await test("E6: Trainer testet den Schwerpunkt haeufiger", () => {
  const w = weakness.weights({ themes: [] }), f = weakness.focusWeights(w, "pin");
  assert.equal(f.pin, w.pin + weakness.FOCUS_BOOST); assert.equal(f.fork, w.fork);
  assert.equal(weakness.focusWeights(w, "time"), w); assert.equal(weakness.focusWeights(w, null), w);
  assert.equal(w.pin, 0.8);   // Ausgang unveraendert
});

// ---------- A1: zwei Geraete ueber einen (nachgestellten) Server ----------
function device() {
  const s = Object.create(Store.prototype);
  s.m = Object.fromEntries(TABLES.map(t => [t, new Map()])); s.listeners = [];
  s.db = { transaction: () => { const tx = { objectStore: () => ({ put() {}, delete() {} }), abort() {} }; setTimeout(() => tx.oncomplete && tx.oncomplete(), 0); return tx; } };
  return s;
}
function syncer(store, server) {
  const y = Object.create(Sync.prototype);
  Object.assign(y, { store, b: { bump() {}, fresh() {} }, token: async () => ({ user: "u" }) });
  let tick = 0;
  y.rest = async (m, q, body) => {
    if (m === "POST") { for (const r of body) { const i = server.findIndex(x => x.kind === r.kind && x.id === r.id); const row = { ...r, updated_at: String(1000 + ++tick + server.length) }; if (i >= 0) server[i] = row; else server.push(row); } return null; }
    if (m === "GET") return server.slice();
    return null;
  };
  return y;
}
await test("A1: Lektion, Durchgang, Begruendung, Aufgabe gehen von Geraet A nach B", async () => {
  const server = [], A = device(), B = device();
  await A.put("meta", "lesson|fork-1", { ts: 5 }, { sync: "lesson" });
  await A.put("meta", "lessonrun|r1", { id: "r1", lid: "fork-1", ts: 5, steps: [0, 1], errors: 1, hints: [] }, { sync: "lessonrun" });
  await A.put("meta", "why|g1", { r: "time", ts: 6 }, { sync: "why" });
  await A.put("meta", "convrev|c1", { ts: 7, cid: "c", tags: ["x"] }, { sync: "convrev" });
  await A.put("puzzle_log", "p1", { id: "p1", pid: "g:3", ts: 8, ok: 1, uci: "e2e4", sec: 12, hint: 1 });
  assert.deepEqual([...A.m.outbox.keys()].sort(), ["convrev|c1", "lesson|fork-1", "lessonrun|r1", "puzzle_log|p1", "why|g1"].sort());
  const n = await syncer(A, server).push();
  assert.equal(n, 5); assert.equal(A.m.outbox.size, 0);
  assert.deepEqual(server.map(r => r.kind + "|" + r.id).sort(), ["convrev|c1", "lesson|fork-1", "lessonrun|r1", "puzzle_log|p1", "why|g1"].sort());
  mem.clear();
  await syncer(B, server).pull();
  assert.deepEqual(B.meta("lesson|fork-1"), { ts: 5 });
  assert.equal(B.meta("lessonrun|r1").errors, 1);
  assert.equal(B.meta("why|g1").r, "time");
  assert.deepEqual(B.meta("convrev|c1").tags, ["x"]);
  assert.equal(B.get("puzzle_log", "p1").uci, "e2e4");
  assert.equal(B.m.outbox.size, 0);   // nichts zurueckschicken
});
await test("A1: alte Warteschlange mit doppelter Art wird noch hochgeladen", async () => {
  const server = [], A = device();
  A.m.meta.set("lesson|alt", { ts: 1 }); A.m.outbox.set("lesson|lesson|alt", 1);
  A.m.meta.set("why|g9", { r: "x", ts: 1 }); A.m.outbox.set("why|why|g9", 1);
  assert.equal(await syncer(A, server).push(), 2);
  assert.deepEqual(server.map(r => r.kind + "|" + r.id).sort(), ["lesson|alt", "why|g9"]);
});

console.log(`${ok} ok, ${bad} Fehler`);
if (bad) process.exit(1);
