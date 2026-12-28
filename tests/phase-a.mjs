// Tests fuer Phase A (technische Grundlage): Engine-Zeitgrenze/Neustart, Abgleich (Lektionen, Zeitstempelgrenze).
// Aufruf: node tests/phase-a.mjs   (ohne Engine, ohne Browser; Speicherfehler werden im Browser getestet)
import assert from "assert/strict";

// --- Browser-Ersatz fuer sync.js ---
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
const { Engine, TIMEOUT } = await import("../js/engine.js");
const { Sync, SETTING_KEYS, unionList, mergeKoord } = await import("../js/sync.js");

let ok = 0, bad = 0;
console.error = () => {};   // erwartete Fehlermeldungen der Engine nicht ausgeben
async function test(name, fn) {
  try { await fn(); ok++; } catch (e) { bad++; console.log("FEHLER:", name, "\n ", e.message); }
}

// Engine-Ersatz: antwortet auf uci/isready, auf "go" je nach Modus
function fakeTransport(mode) {
  const t = { sent: [], restarts: 0, line: null, err: null, mode };
  t.send = c => {
    t.sent.push(c);
    const say = l => setTimeout(() => t.line && t.line(l), 1);
    if (c === "uci") say("uciok");
    else if (c === "isready") say("readyok");
    else if (c.startsWith("go")) {
      if (t.mode === "ok") { say("info depth 5 multipv 1 score cp 33 nodes 10 pv e2e4 e7e5"); say("bestmove e2e4"); }
      else if (t.mode === "crash") setTimeout(() => t.err && t.err("RuntimeError: unreachable"), 2);
      // "hang": keine Antwort, auch nicht auf stop; "slow": Antwort erst auf stop
    } else if (c === "stop" && t.mode === "slow") { say("info depth 3 multipv 1 score cp 10 nodes 5 pv d2d4"); say("bestmove d2d4"); }
  };
  t.onLine = f => { t.line = f; };
  t.onError = f => { t.err = f; };
  t.restart = () => { t.restarts++; t.mode = "ok"; };
  return t;
}
const old = { ...TIMEOUT };
Object.assign(TIMEOUT, { cmd: 50, go: 50, stop: 30 });

await test("Engine normal", async () => {
  const e = new Engine(fakeTransport("ok"));
  const r = await e.analyse("startpos", [], { nodes: 10 });
  assert.equal(r[0].pv[0], "e2e4"); assert.equal(r[0].score, 33);
});
await test("Engine langsam: stop liefert Ergebnis, kein Neustart", async () => {
  const t = fakeTransport("slow"), e = new Engine(t);
  const r = await e.analyse("startpos", [], { nodes: 10 });
  assert.equal(r[0].pv[0], "d2d4"); assert.equal(t.restarts, 0); assert.ok(t.sent.includes("stop"));
});
await test("Engine haengt: Fehler, Neustart, naechster Auftrag klappt", async () => {
  const t = fakeTransport("hang"), e = new Engine(t), msgs = [];
  e.onTrouble = m => msgs.push(m);
  await assert.rejects(e.analyse("startpos", [], { nodes: 10 }), /antwortet nicht/);
  assert.equal(t.restarts, 1); assert.equal(msgs.length, 1);
  const r = await e.analyse("startpos", ["e2e4"], { nodes: 10 });
  assert.equal(r[0].pv[0], "e2e4");
  assert.ok(t.sent.includes("position startpos moves e2e4"));
});
await test("Engine-Absturz: laufender Auftrag scheitert, Warteschlange laeuft weiter", async () => {
  const t = fakeTransport("crash"), e = new Engine(t);
  const p1 = e.analyse("startpos", [], { nodes: 10 }), p2 = e.analyse("startpos", [], { nodes: 10 });
  await assert.rejects(p1, /abgestürzt/);
  assert.equal((await p2)[0].pv[0], "e2e4"); assert.equal(t.restarts, 1);
});
await test("Engine: hoechstens 3 Neustarts in 5 Minuten", async () => {
  const t = fakeTransport("crash"), e = new Engine(t);
  t.restart = () => { t.restarts++; };   // bleibt kaputt
  for (let i = 0; i < 5; i++) await e.analyse("startpos", [], { nodes: 10 }).catch(() => {});
  assert.equal(t.restarts, 3);
});
await test("Engine ohne restart (Node): nur Fehler", async () => {
  const t = fakeTransport("hang"); delete t.restart;
  const e = new Engine(t);
  await assert.rejects(e.analyse("startpos", [], { nodes: 10 }), /antwortet nicht/);
});
Object.assign(TIMEOUT, old);

// --- Abgleich ---
const fakeSync = rows => {
  const s = Object.create(Sync.prototype);
  s.store = { has: () => false, meta: () => null, put: async () => true };
  s.b = { bump() {} }; s.calls = []; s.changed = 0;
  s.settingsChanged = () => { s.changed++; };
  s.rest = async (m, q) => {
    s.calls.push(q);
    // wie PostgREST: sortiert nach (updated_at, kind, id), Filter updated_at=gte. oder or=(...) nach der letzten Zeile
    const p = new URLSearchParams(q.slice(1)), lim = +p.get("limit"), cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
    let r = [...rows].sort((a, b) => cmp(a.updated_at, b.updated_at) || cmp(a.kind, b.kind) || cmp(a.id, b.id));
    if (p.get("or")) {
      const [t, , k, , , i] = [...p.get("or").matchAll(/"([^"]*)"/g)].map(m => m[1]);
      r = r.filter(x => x.updated_at > t || (x.updated_at === t && (x.kind > k || (x.kind === k && x.id > i))));
    } else if (p.get("updated_at")) r = r.filter(x => x.updated_at >= p.get("updated_at").slice(4));
    const page = r.slice(0, lim);
    if (s.onPage) s.onPage();
    return page;
  };
  return s;
};
await test("lessonsDone wird abgeglichen", () => { assert.ok(SETTING_KEYS.includes("lessonsDone")); });
await test("Lektionen werden vereinigt, nicht ueberschrieben", async () => {
  mem.clear(); localStorage.setItem("lessonsDone", '["a","b"]'); localStorage.setItem("settingsTs", "100");
  const s = fakeSync([]);
  assert.equal(await s.merge("settings", "x", { ts: 200, v: { lessonsDone: '["c"]', sound: "0" } }), true);
  assert.deepEqual(JSON.parse(localStorage.getItem("lessonsDone")), ["a", "b", "c"]);
  assert.equal(localStorage.getItem("sound"), "0"); assert.equal(s.changed, 1);   // a, b fehlen am Server -> zurueckschicken
  // aelterer Stand vom Server: Einstellungen bleiben, Lektionen kommen trotzdem dazu
  assert.equal(await s.merge("settings", "x", { ts: 50, v: { lessonsDone: '["d"]', sound: "1" } }), false);
  assert.deepEqual(JSON.parse(localStorage.getItem("lessonsDone")), ["a", "b", "c", "d"]);
  assert.equal(localStorage.getItem("sound"), "0");
  // Server hat schon alles: nichts zurueckschicken
  const n = s.changed;
  await s.merge("settings", "x", { ts: 300, v: { lessonsDone: '["a","b","c","d"]' } });
  assert.equal(s.changed, n);
  assert.deepEqual(unionList("kaputt", '["x"]'), ["x"]);
});
await test("Koordinaten: Lernstand zweier Geräte wird vereinigt", async () => {
  mem.clear(); localStorage.setItem("settingsTs", "100");
  const A = JSON.stringify({ sq: { we4: { n: 5, e: 0, t: 900, u: 10 }, wa1: { n: 1, e: 1, t: 0, u: 5 } }, best: { sag_w: 12 }, rs: 0 });
  const B = JSON.stringify({ sq: { we4: { n: 3, e: 1, t: 2000, u: 20 }, bh8: { n: 2, e: 0, t: 700, u: 8 } }, best: { sag_w: 9, tipp_b: 4 }, rs: 0 });
  localStorage.setItem("koordStand", A);
  const s = fakeSync([]);
  await s.merge("settings", "x", { ts: 200, v: { koordStand: B } });
  const m = JSON.parse(localStorage.getItem("koordStand"));
  assert.deepEqual(Object.keys(m.sq), ["bh8", "wa1", "we4"]); assert.equal(m.sq.we4.n, 5); assert.deepEqual(m.best, { sag_w: 12, tipp_b: 4 });
  assert.equal(s.changed, 1);                                                            // Server fehlt etwas -> zurueckschicken
  await s.merge("settings", "x", { ts: 300, v: { koordStand: JSON.stringify(m) } }); assert.equal(s.changed, 1);   // jetzt gleich -> Ruhe
  assert.equal(JSON.stringify(mergeKoord(A, B)), JSON.stringify(mergeKoord(B, A)));
  assert.deepEqual(Object.keys(mergeKoord(A, JSON.stringify({ sq: {}, best: {}, rs: 9 })).sq), ["we4"]);   // zurueckgesetzt: Aelteres faellt weg
});
await test("Abgleich: 600 Zeilen mit gleichem Zeitstempel gehen nicht verloren", async () => {
  mem.clear();
  const rows = [];
  for (let i = 0; i < 600; i++) rows.push({ kind: "analysis", id: String(i).padStart(4, "0"), data: { i }, updated_at: i < 450 ? "2026-12-12T10:00:00.1+00:00" : "2026-12-12T10:00:00.2+00:00" });
  const s = fakeSync(rows), seen = [];
  s.merge = async (k, id) => { seen.push(id); return true; };
  assert.equal(await s.pull(), 600);
  assert.equal(new Set(seen).size, 600);
  // naechster Abgleich holt nichts doppelt, neue Zeile mit spaeterem Zeitstempel kommt an
  seen.length = 0;
  rows.push({ kind: "analysis", id: "neu", data: {}, updated_at: "2026-12-12T10:00:01+00:00" });
  await s.pull();
  assert.deepEqual(seen, ["neu"]);
  seen.length = 0; await s.pull(); assert.deepEqual(seen, []);
});
await test("Abgleich: ein anderes Geraet loescht waehrend des Abholens Zeilen, nichts geht verloren", async () => {
  mem.clear();
  const rows = [];
  for (let i = 0; i < 1200; i++) rows.push({ kind: i % 2 ? "analysis" : "puzzles", id: String(i).padStart(4, "0"), data: {}, updated_at: "2026-12-12T10:00:00.1+00:00" });
  const s = fakeSync(rows), seen = [];
  s.merge = async (k, id) => { seen.push(id); return true; };
  // nach der ersten Seite: 300 alte Analyse-Zeilen werden geloescht (wie bei der Umstellung aufs kompakte Format)
  let pages = 0;
  s.onPage = () => { if (pages++ === 1) for (let j = rows.length - 1, n = 0; j >= 0 && n < 300; j--) if (rows[j].kind === "analysis" && !seen.includes(rows[j].id)) { rows.splice(j, 1); n++; } };
  await s.pull();
  const left = rows.filter(r => r.kind === "puzzles").map(r => r.id);
  assert.ok(left.every(id => seen.includes(id)), "alle nicht geloeschten Zeilen abgeholt");
});

console.log(`${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
