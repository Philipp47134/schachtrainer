// "Warum verloren?" – kurze Stichpunkte nach einer Niederlage, nur aus Regeln (kein Sprachmodell).
// Bei Sieg und Remis "Warum Patzer?" / "Warum Fehler?" zum groessten eigenen Fehler (whyError).
// Baut auf der Analyse (Fehlerliste, Erklaerungen aus explain.js), dem Schwaechenprofil (weakness.game_themes)
// und den Uhrzeiten aus dem PGN auf.
import { Board, sqIdx } from "./pc.js";
import { win, san_de } from "./analysis.js";
import { THEMES, CONTEXT } from "./weakness.js";
import { isError, phase, clockData, lowTime, tooFast, turningPoint, WINNING, PHASE_NAME } from "./regeln.js";

export const WHY_VERSION = 2;   // 2: Phase C (gemeinsamer Wendepunkt, Fehler, Zeitnot aus regeln.js)
// Eigene Gruende (optional, pro Partie fuer den Wendepunkt)
export const REASONS = [["seen", "Übersehen"], ["time", "Zeitnot"], ["plan", "Plan fehlte"], ["logic", "Nicht logisch für mich"], ["calc", "Rechenfehler"]];
// Genauer: was wurde uebersehen? (optional, nur bei "seen"); bei "cap" zusaetzlich welche Figur welche schlaegt
export const DETAILS = [["cap", "Gegner kann schlagen"], ["threat", "Drohung des Gegners"], ["fork", "Gabel / Doppelangriff"], ["mate", "Matt"], ["own", "Eigene Chance"]];
export const PIECES = [["p", "Bauer"], ["n", "Springer"], ["b", "Läufer"], ["r", "Turm"], ["q", "Dame"], ["k", "König"]];
const PN = Object.fromEntries(PIECES), DN = Object.fromEntries(DETAILS);
// d: { k, by?, of? } -> Anzeigename, z. B. "Läufer schlägt Turm"; null bei ungueltig
export function detailName(d) {
  if (!d || !DN[d.k]) return null;
  if (d.k === "cap" && (PN[d.by] || PN[d.of])) return `${PN[d.by] || "Figur"} schlägt ${PN[d.of] && d.of !== "k" ? PN[d.of] : "Figur"}`;
  return DN[d.k];
}
export function cleanDetail(d) {
  if (!d || typeof d !== "object" || !DN[d.k]) return null;
  const o = { k: d.k };
  if (d.k === "cap") { if (PN[d.by]) o.by = d.by; if (PN[d.of] && d.of !== "k") o.of = d.of; }
  return o;
}
const PHASE = { open: "in der " + PHASE_NAME.open, mid: "im " + PHASE_NAME.mid, end: "im " + PHASE_NAME.end };
const pct = x => Math.round(x * 100) + " %";
const moveNo = ply => `${Math.ceil(ply / 2)}.${ply % 2 ? "" : ".."}`;
const times = (n, one, many) => n === 1 ? `1 ${one}` : `${n} ${many}`;

// Stichpunkte zur Partie: Niederlage -> whyLost, Sieg/Remis mit Patzer oder Fehler -> whyError, sonst null
export const whyGame = (g, a, th) => lost(g) ? whyLost(g, a, th) : whyError(g, a);

export function lost(g) { return g.result !== "1/2-1/2" && (g.result === "1-0") !== !!g.me_white; }

// g: Partie (mit pgn, falls vorhanden, und term bei Bot-Partien), a: Analyse, th: game_themes oder null
export function whyLost(g, a, th) {
  if (!a || !a.pos || !a.moves || !lost(g)) return null;
  const me = !!g.me_white, sign = me ? 1 : -1, n = g.moves.length;
  const w = a.pos.map(p => win(p.cp * sign));
  const cd = clockData(g.pgn, n);
  const low = i => !!cd.before && lowTime(cd.before[i], cd.base);
  const b = new Board(), mine = [];
  for (let i = 0; i < n; i++) {
    if (b.turn === me) mine.push({ i, ply: i + 1, before: w[i], after: w[i + 1], phase: phase(b), ...a.moves[i] });
    b.push_uci(g.moves[i]);
  }
  const bad = mine.filter(isError);
  const drop = m => Math.max(0, m.before - m.after);
  // Wendepunkt: gemeinsame Definition (regeln.turningPoint), dieselbe wie bei den verspielten Gewinnen
  const tp = turningPoint(mine, w);
  const pts = [];

  if (tp) {
    const why = tp.text || tp.tag || "Die Stellung wurde deutlich schlechter.";
    pts.push(`<b>Wendepunkt ${moveNo(tp.ply)} ${tp.san}</b>: Gewinnchance ${pct(tp.before)} → ${pct(tp.after)}. ${why}${tp.best_san && !/Besser war/.test(why) ? ` Besser war <b>${tp.best_san}</b>.` : ""}`);
  }
  // Verspielte Gewinnstellung
  const peakI = w.reduce((k, x, i) => x > w[k] ? i : k, 0);
  if (w[peakI] >= WINNING) pts.push(`Du standest auf Gewinn (${pct(w[peakI])} nach Zug ${Math.ceil(Math.max(1, peakI) / 2)}) und hast den Vorteil wieder hergegeben.`);
  // Verpasste Taktik: Gegner hatte gepatzt, du hast es nicht ausgenutzt
  const miss = mine.filter(m => m.cls === "miss");
  if (miss.length) {
    const m = miss[0];
    pts.push(`Verpasste Chance ${moveNo(m.ply)}: Der Gegner hatte gerade einen Fehler gemacht, ${m.best_san ? `mit <b>${m.best_san}</b>` : "mit dem besten Zug"} hättest du ihn bestraft.${miss.length > 1 ? ` Das passierte ${miss.length}-mal.` : ""}`);
  }
  // Fehlerzahl und Wiederholung
  const nb = mine.filter(m => m.cls === "blunder").length, nm = mine.filter(m => m.cls === "mistake").length;
  if (nb + nm) {
    const tags = {};
    for (const m of bad) if (m.tag) tags[m.tag] = (tags[m.tag] || 0) + 1;
    const rep = Object.entries(tags).filter(([, k]) => k >= 2).sort((x, y) => y[1] - x[1])[0];
    pts.push(`${[nb && times(nb, "grober Patzer", "grobe Patzer"), nm && times(nm, "Fehler", "Fehler")].filter(Boolean).join(" und ")} in der Partie.${rep ? ` Zweimal oder öfter: ${rep[0]} (${rep[1]}×).` : ""}`);
  }
  // Wo ging die Partie verloren?
  const byPhase = {};
  for (const m of mine) byPhase[m.phase] = (byPhase[m.phase] || 0) + drop(m);
  const ph = Object.entries(byPhase).sort((x, y) => y[1] - x[1])[0];
  if (ph && ph[1] >= 0.25 && bad.length >= 2) pts.push(`Die meiste Gewinnchance hast du ${PHASE[ph[0]]} verloren.`);
  // Zeit
  const term = (g.term || cd.term || "").toLowerCase();
  if (/time|zeit/.test(term) && !/drawn/.test(term)) pts.push("Du hast auf Zeit verloren.");
  else if (cd.before) {
    const lowBad = bad.filter(m => low(m.i)).length;
    if (lowBad && lowBad * 2 >= bad.length) pts.push(`Zeitnot: ${lowBad} von ${bad.length} Fehlern mit weniger als 10 % Restzeit.`);
    else if (cd.spent) {
      const fast = bad.filter(m => tooFast(cd.spent[m.i], cd.base, m.i)).length;
      if (fast && fast * 2 >= bad.length) pts.push(`Zu schnell: ${fast} von ${bad.length} Fehlern in 3 Sekunden oder weniger gezogen.`);
    }
  }
  // Muster aus dem Schwaechenprofil
  let tip = null;
  if (th && th.errors) {
    const c = {};
    for (const e of th.errors) if (e.me && isError(e)) for (const t of e.themes) if (!CONTEXT.has(t) && THEMES[t]) c[t] = (c[t] || 0) + 1;
    const top = Object.entries(c).sort((x, y) => y[1] - x[1])[0];
    if (top) { pts.push(`Muster: ${THEMES[top[0]][0]}${top[1] > 1 ? ` (${top[1]}×)` : ""}.`); tip = THEMES[top[0]][1]; }
  }
  // Keine groben Fehler: Gegner war einfach genauer
  if (!bad.length) {
    const acc = me ? a.acc_white : a.acc_black, opp = me ? a.acc_black : a.acc_white;
    pts.push(`Kein grober Fehler von dir. Der Gegner hat genauer gespielt${acc != null && opp != null ? ` (${String(opp).replace(".", ",")} % gegen deine ${String(acc).replace(".", ",")} %)` : ""} und dich mit kleinen Vorteilen überspielt.`);
  }
  return { v: WHY_VERSION, title: "Warum verloren?", go: "Zum Wendepunkt", points: pts.slice(0, 5), tip, turn: tp ? { ply: tp.ply, san: tp.san, cap: replyCapture(g, a, tp) } : null };
}

// Sieg oder Remis: der groesste eigene Patzer, ohne Patzer der groesste Fehler ("Verpasst" zaehlt hier nicht).
// Anders als beim Wendepunkt zaehlt die ganze Partie, auch vor einer Gewinnstellung.
export function whyError(g, a) {
  if (!a || !a.pos || !a.moves || lost(g)) return null;
  const me = !!g.me_white, sign = me ? 1 : -1;
  const mine = a.moves.map((m, i) => ({ ...m, ply: i + 1 })).filter(m => (m.ply % 2 === 1) === me);
  const of = cls => mine.filter(m => m.cls === cls).sort((x, y) => y.loss - x.loss || x.ply - y.ply);
  const blunders = of("blunder"), mistakes = of("mistake"), top = blunders[0] || mistakes[0];
  if (!top) return null;
  const word = blunders.length ? "Patzer" : "Fehler", chance = i => pct(win(a.pos[i].cp * sign));
  const why = top.text || top.tag || "Die Stellung wurde deutlich schlechter.";
  const pts = [`<b>Größter ${word} ${moveNo(top.ply)} ${top.san}</b>: Gewinnchance ${chance(top.ply - 1)} → ${chance(top.ply)}. ${why}${top.best_san && !/Besser war/.test(why) ? ` Besser war <b>${top.best_san}</b>.` : ""}`];
  if (blunders.length + mistakes.length > 1) pts.push(`${[blunders.length && times(blunders.length, "grober Patzer", "grobe Patzer"), mistakes.length && times(mistakes.length, "Fehler", "Fehler")].filter(Boolean).join(" und ")} in der Partie.`);
  return { v: WHY_VERSION, title: `Warum ${word}?`, go: `Zum ${word}`, points: pts, tip: top.tip || null, turn: { ply: top.ply, san: top.san, cap: replyCapture(g, a, top) } };
}

// Erster Zug der Widerlegung nach dem Wendepunkt, wenn er etwas schlaegt: { san, by, of } (Vorschlag "Laeufer schlaegt Turm")
function replyCapture(g, a, tp) {
  try {
    const q = tp.deep && tp.deep.q, p = a.pos[tp.ply];
    const u = (q && q.pv && q.pv[0]) || (p && p.pv && p.pv[0]);
    if (!u) return null;
    const b = new Board();
    for (let i = 0; i < tp.ply; i++) b.push_uci(g.moves[i]);
    const from = b.piece_at(sqIdx(u.slice(0, 2))), to = b.piece_at(sqIdx(u.slice(2, 4)));
    if (!from || !to || to.color === from.color || to.type === 6) return null;
    return { san: san_de(b, u), by: "pnbrqk"[from.type - 1], of: "pnbrqk"[to.type - 1] };
  } catch { return null; }
}
const sqOf = n => (n.charCodeAt(0) - 97) + 8 * (+n[1] - 1);
