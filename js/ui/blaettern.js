"use strict";
// Zurückblättern auf den Übungsbrettern (Aufgaben, Konvertieren, Lektionen) mit den Knöpfen unter dem Brett und den Pfeiltasten.
// Spielen (play.at, spielen.js) und Partieanalyse (go, partien.js) haben ihr eigenes Blättern; nav() in app.js verteilt.
// Normales Skript (kein Modul): alle Dateien unter js/ui/ und app.js teilen sich die globalen Namen.
// look: null = aktuelle Stellung, sonst { z, kind, items, home, at, snap }
//   items = [{ fen, last, check }], home = Index der aktuellen Stellung (null beim Vorspielen der Lösung),
//   snap = Brettzustand der aktuellen Stellung (legale Züge, Pfeile ...), wird beim Zurückkehren wieder eingesetzt.
let look = null;
const LOOK_FIELDS = ["fen", "last", "check", "side", "legal", "dots", "arrow", "bad", "mark"];
const lookOwner = () => view === "learn" ? lesson : view === "train" ? (trainMode === "conv" ? cv : puzzle) : null;
// Stellungen nach jedem Zug ab der Grundstellung
const lookItems = moves => window.positionsOf(moves).map((p, i) => ({ fen: p.fen, last: moves[i - 1] || null, check: p.check ? p.turn : null }));

// Zugfolge zum gerade gezeigten Brett: { kind, items, home, at }, oder null, wenn es nichts zu blättern gibt
function lookLine() {
  const z = lookOwner();
  if (!z) return null;
  if (view === "learn") {
    if (!z.hist || z.state === "wait" || z.state === "wrong") return null;   // Zug läuft gerade, gleich geht es weiter
    return { kind: "lesson", items: z.hist, home: z.hist.length - 1, at: z.hist.length - 1 };
  }
  if (trainMode === "conv") {
    if (sol && sol.z === z) {   // Lösung wird vorgespielt: anhalten und selbst durchblättern
      if (sol.i == null) return null;
      return { kind: "sol", items: lookItems([...z.moves.slice(0, z.start), ...sol.line]), home: null, at: z.start + 1 + sol.i };
    }
    const err = z.over && z.review && z.pick != null ? z.review[z.pick] : null, home = err && err.pos ? err.ply : z.moves.length;
    return { kind: "conv", items: lookItems(z.moves), home, at: home };
  }
  if (z.state === "wait") return null;
  const n = z.moves.length;
  if (z.state === "done" && z.after) {   // nach der Lösung geht es vorwärts mit der Idee weiter
    return { kind: "task", items: lookItems([...z.moves, z.mine, ...(z.pv || [])]), home: n + 1, at: n + 1 + (idea && idea.i != null ? idea.i + 1 : 0) };
  }
  if (z.state === "wrong" && z.miss) return { kind: "task", items: lookItems([...z.moves, z.tried, z.miss.reply]), home: n + 2, at: n + 2 };
  return { kind: "task", items: lookItems(z.moves), home: n, at: n };
}
function lookNav(k) {
  if (look && look.z !== lookOwner()) look = null;
  const L = look || lookLine();
  if (!L) return;
  const end = L.items.length - 1, home = L.home ?? end;
  // ⏭ springt erst zur aktuellen Stellung, von dort ans Ende der Fortsetzung
  lookAt(Math.max(0, Math.min(end, { first: 0, prev: L.at - 1, next: L.at + 1, last: L.at < home ? home : end }[k])), L);
}
function lookAt(n, L = look || lookLine()) {
  if (!L) return;
  if (!look) {
    if (n === L.at) return;
    if (L.kind === "sol") lookHoldSolution();
    if (idea) stopIdea();   // zeichnet die Stellung nach deinem Zug neu
    look = { ...L, z: lookOwner(), snap: Object.fromEntries(LOOK_FIELDS.map(f => [f, board[f]])) };
  }
  if (n === look.home) return lookHome();
  look.at = n;
  lookShow();
}
function lookShow() {
  const { items, at, kind, z, home } = look;
  Object.assign(board, { side: null, legal: [], dots: null, arrow: null, bad: null, mark: null, sel: null }, items[at]);
  draw();
  if (kind === "conv") markMove(at);
  if (kind === "sol") return document.querySelectorAll("[data-si]").forEach(e => e.classList.toggle("now", +e.dataset.si === at - z.start - 1));
  let el = $("#looknote");
  if (!el) { el = document.createElement("p"); el.id = "looknote"; el.className = "dim"; $("#panel").prepend(el); }
  const what = kind === "lesson" && !z.fromStart ? `eine frühere Stellung (${at + 1} von ${items.length})`
    : kind === "task" && at > home ? "die Fortsetzung nach deinem Zug" : plyName(at);
  el.innerHTML = `Du siehst gerade ${what}. <button type="button" class="quiet" id="look-live">Zur aktuellen Stellung</button>`;
  $("#look-live").onclick = lookHome;
}
// "Zug 5 (Schwarz)" = Stellung nach diesem Halbzug
function plyName(n) { return n ? `Zug ${Math.ceil(n / 2)}${n % 2 ? "" : " (Schwarz)"}` : "die Ausgangsstellung"; }
// Zurück zur aktuellen Stellung, danach kann wieder gezogen werden
function lookHome() {
  if (!look || look.home == null) return;
  const L = look;
  look = null;
  Object.assign(board, L.snap, { sel: null });
  draw();
  if (L.kind === "conv") markMove(L.z.pick != null ? L.home + 1 : L.home);
  if ($("#looknote")) $("#looknote").remove();
}
// Konvertieren zeichnet neu, während du zurückblätterst (z. B. der Bot hat gezogen): alte Stellung stehen lassen
function lookKeep(z) {
  const at = look && look.z === z && look.kind === "conv" && z.pick == null ? look.at : null;
  look = null;
  return () => { if (at != null && at < z.moves.length) lookAt(at); };
}
// Vorspielen der Lösung anhalten; "Zurück" führt wie sonst zum Partieende
function lookHoldSolution() {
  sol = { ...sol, done: true };
  const b = $("#sol-stop");
  if (b && b.textContent === "Stopp") b.textContent = "Zurück";
}
