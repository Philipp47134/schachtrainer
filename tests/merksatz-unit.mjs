// Merksätze (js/merksatz.js, Tagesplan in heute.js, Abgleich in sync.js): node tests/merksatz-unit.mjs
import assert from "node:assert/strict";
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
const M = await import("../js/merksatz.js"), { plan } = await import("../js/heute.js"), { Sync } = await import("../js/sync.js");
let ok = 0, bad = 0;
const test = async (n, f) => { try { await f(); ok++; console.log("ok:", n); } catch (e) { bad++; console.log("FEHLER:", n, "\n ", e.message); } };
const T = Math.floor(new Date(2026, 11, 28, 15, 0).getTime() / 1000), DAY = 86400;
const g = (gid, ply = 21) => ({ gid, ply, san: "Lxe4" });

await test("anlegen: morgen früh fällig, Text aufgeräumt", () => {
  const r = M.create("a", "  Erst  Schachs\nprüfen ", "fork", g("p1"), T);
  assert.equal(r.text, "Erst Schachs prüfen"); assert.equal(r.due, new Date(2026, 11, 29).getTime() / 1000);
  assert.throws(() => M.create("a", " x ", "fork", g("p1"), T)); assert.equal(M.create("a", "Satz eins", "quatsch", g("p"), T).theme, "");
});
await test("Abfrage: Abstände wachsen, Nicht gewusst beginnt von vorn", () => {
  let r = M.create("a", "Satz eins", "fork", g("p1"), T); const days = [];
  for (let i = 0; i < 6; i++) { const x = M.rate(r, true, T); r = x.rule; days.push(x.days); }
  assert.deepEqual(days, [3, 7, 16, 35, 90, 90]);
  const x = M.rate(r, false, T); assert.equal(x.days, 1); assert.equal(x.rule.streak, 0);
});
await test("passt wieder: Partie dazu, keine doppelt; letzte Partie weg = gelöscht", () => {
  let r = M.create("a", "Satz eins", "fork", g("p1"), T);
  r = M.addGame({ ...r, streak: 3 }, g("p2"), T + 5); r = M.addGame(r, g("p2"), T + 6);
  assert.equal(r.games.length, 2); assert.equal(r.streak, 0); assert.equal(M.ruleOf([r], "p2").id, "a"); assert.equal(M.ruleOf([r], "p3"), null);
  r = M.dropGame(r, "p1", T + 7); assert.ok(!r.del); assert.ok(M.dropGame(r, "p2", T + 8).del);
});
await test("Wirkung zählt nur spätere Partien, Muster nach Partien", () => {
  const r = M.create("a", "Satz eins", "fork", g("p1"), T);
  assert.deepEqual(M.since(r, [{ t: T - 1, themes: ["fork"] }, { t: T + 1, themes: ["fork"] }, { t: T + 2, themes: new Set(["pin"]) }]), { n: 2, hits: 1 });
  assert.equal(M.topPattern([M.create("b", "Satz zwei", "pin", g("x"), T + 9), M.addGame(r, g("p2"), T)]).theme, "fork");
  assert.equal(M.topPattern([]), null); assert.deepEqual(M.sortThemes(["opening", "hang", "threat"]), ["threat", "hang", "opening"]);
});
const base = { konto: { themes: [] }, due: 0, reps: 0, availAll: 0, done: { puzzles: 0, ok: 0, by: {}, bot: 0, conv: 0, lessons: [] }, lessons: [], lessonsDone: [] };
await test("Tagesplan: höchstens 3 Hauptfehler und 5 Abfragen, Erledigtes zählt", () => {
  const p = plan({ ...base, main: { open: 9, done: 1, gid: "p1" }, rules: { due: 9, done: 2 } });
  assert.deepEqual(p.items.map(i => [i.kind, i.n, i.of]), [["main", 1, 3], ["rule", 2, 5]]); assert.equal(p.progress.of, 8);
  assert.equal(plan({ ...base, main: { open: 0, done: 0 }, rules: { due: 0, done: 0 } }).items.length, 0);
  assert.equal(plan({ ...base, main: { open: 0, done: 5 }, rules: { due: 0, done: 0 } }).progress.all, true);
});
await test("Abgleich: Merksatz wird gesendet, Neueres gewinnt, Löschung kommt an", async () => {
  const meta = new Map(), s = Object.create(Sync.prototype);
  s.store = { meta: k => meta.get(k), put: async (t, k, v) => { meta.set(k, v); } };
  const r = M.create("a", "Satz eins", "fork", g("p1"), T);
  assert.equal(await s.merge("rule", "a", r), true); assert.deepEqual(s.rowFor("rule", "a"), r);
  assert.equal(await s.merge("rule", "a", { ...r, text: "alt", ts: T - 1 }), false);
  assert.equal(await s.merge("rule", "a", { ...r, del: 1, ts: T + 1 }), true); assert.equal(meta.get("rule|a").del, 1);
});
console.log(`${ok} ok, ${bad} Fehler`); process.exit(bad ? 1 : 0);
