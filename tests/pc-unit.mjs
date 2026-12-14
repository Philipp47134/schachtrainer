// Tests fuer js/pc.js (schnelle Zugausfuehrung ohne SAN/FEN je Zug): Ergebnis muss genau wie chess.js sein.
// Aufruf: node tests/pc-unit.mjs
import assert from "assert/strict";
import fs from "fs";
import { Chess } from "../lib/chess.js";
import { Board, Move } from "../js/pc.js";
let ok = 0, bad = 0;
const test = (n, f) => { try { f(); ok++; } catch (e) { bad++; console.log("FEHLER:", n, "\n ", e.message); } };
const uci = m => m.from + m.to + (m.promotion || "");
// Spielt Zugfolgen mit beiden nach und vergleicht SAN, FEN, legale Zuege und is_legal
function same(moves) {
  const b = new Board(), c = new Chess();
  for (const u of moves) {
    const ref = c.moves({ verbose: true }).map(uci).sort();
    assert.deepEqual(b.legal_moves().map(m => m.uci()).sort(), ref, "legale Züge " + c.fen());
    for (const r of ref.slice(0, 6)) assert.ok(b.is_legal(r), "legal " + r);
    for (const x of ["a1a1", "a1h8", "e1g1", "e7e8q"]) assert.equal(b.is_legal(x), ref.includes(x), "is_legal " + x);
    const r = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    b.push_uci(u);
    assert.equal(b.last_san, r.san); assert.equal(b.fen(), c.fen());
  }
  // zuruecknehmen
  for (let i = 0; i < Math.min(6, moves.length); i++) { b.pop(); c.undo(); assert.equal(b.fen(), c.fen()); }
  assert.equal(b.c.isThreefoldRepetition(), c.isThreefoldRepetition());
}
test("Rochade, en passant, Umwandlung mit Schlagen, Schach", () => same(["e2e4", "d7d5", "e4e5", "f7f5", "e5f6", "g8h6", "f6g7", "e8f7", "g7h8q", "d8e8", "g1f3", "c8g4", "f1c4", "b8c6", "e1g1"]));
test("Unterverwandlung und Mehrdeutigkeit (Nbd2/Nfd2)", () => same(["a2a4", "b7b5", "a4b5", "a7a6", "b5a6", "c8b7", "a6b7", "b8c6", "b7a8n", "e7e6", "g1f3", "f8e7", "b1c3", "g8f6", "c3e4", "e8g8", "e4d6", "e7d6", "d2d3", "d6e7", "f3d2"]));
test("Stellungswiederholung zaehlt weiter", () => same(["g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8"]));
test("Umwandlung ohne Figur ist illegal", () => {
  const b = new Board("8/P7/8/8/8/8/8/k6K w - - 0 1");
  assert.ok(!b.is_legal(new Move(48, 56)) && b.is_legal("a7a8q") && b.is_legal("a7a8n"));
  assert.throws(() => b.push(new Move(48, 56)));
});
test("Nullzug und SAN danach", () => {
  const b = new Board(); b.push_uci("e2e4"); b.push({ null: true });
  assert.equal(b.turn, true); b.push_uci("d2d4"); assert.equal(b.last_san, "d4");
});
test("echte Partien: SAN und FEN wie chess.js", () => {
  const f = "/mnt/project-files/schach-v4/data/import_analysis.json";
  if (!fs.existsSync(f)) return;
  for (const a of Object.values(JSON.parse(fs.readFileSync(f, "utf8"))).slice(0, 15)) same(a.moves.map(m => m.uci));
});
console.log(`${ok} ok, ${bad} Fehler`);
if (bad) process.exit(1);
