// Phase J3: Mechanismus belegen, wenn die Erklärung nur das Ergebnis nennt ("Nach Lf5 verlierst du den Springer d6").
// Sucht in der Engine-Variante (Widerlegung bzw. beste Variante) das taktische Muster, das den Verlust/Gewinn erzeugt:
//   doppelangriff  – ein Zug greift zwei (oder mehr) Steine gleichzeitig an, auch durch König oder Bauer
//   gefangen       – ein angegriffener Stein hat kein sicheres Feld mehr
// Beleg: Einer der genannten Steine geht in derselben Variante wirklich netto verloren (Liste lost aus der Bilanz).
// Reine Logik auf Brett und Variante, ohne Engine.
import { Move, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, sqName, attacksOn, attackersOn } from "./pc.js";
import { VAL, see, san_de } from "./analysis.js";
import { gAfter, lineTactic } from "./motive.js";
import { ACC, NOM, list } from "./texte.js";

const nomL = t => NOM[t].replace(/^D/, "d");
const at = (t, s) => `${ACC[t]} auf ${sqName(s)}`;
const v = t => t === KING ? 99 : VAL[t];

// Stein auf sq ist "in Gefahr", wenn er ungedeckt angegriffen oder von einem billigeren Stein angegriffen wird
function enPrise(g, sq) {
  const pc = g[sq];
  if (!pc || pc.type === KING) return false;
  const atk = attackersOn(g, !pc.color, sq);
  if (!atk.length) return false;
  if (!attackersOn(g, pc.color, sq).length) return true;
  return Math.min(...atk.map(s => v(g[s].type))) < VAL[pc.type];
}

// Variante abspielen -> [{i, b (Brett vor dem Zug), m, side, san}]
function walk(b, pv, max) {
  const c = b.copy(false), out = [];
  for (let i = 0; i < Math.min(max, (pv || []).length); i++) {
    const m = Move.from_uci(pv[i]);
    if (!c.is_legal(m)) break;
    out.push({ i, b: c.copy(false), m, side: c.turn, san: san_de(c, m) });
    c.push(m);
  }
  return out;
}

// Welcher Stein (Herkunftsfeld in b0 bzw. Feld nach dem ersten Zug) wird bis Halbzug maxI geschlagen?
// lost: Liste [Typ, Feld, Halbzug, Herkunft] aus der Bilanz (netto). Steine verfolgen wir über ihr Feld in der Variante.
// stay: Der Stein muss auf seinem Feld geschlagen werden (Doppelangriff); sonst darf er vorher noch ziehen (gefangene Figur).
// Der Schlag muss bald folgen (höchstens 3 Halbzüge nach dem Angriff), sonst ist es eine spätere Folge.
function fallsLater(st, j, sq, type, lost, stay) {
  let cur = sq;
  for (let k = j + 1; k < st.length && k <= j + 3; k++) {
    const x = st[k];
    if (x.m.to_square === cur && x.side === st[j].side) return lost.some(([t, , i2]) => t === type && i2 === x.i) ? x : null;
    if (x.m.from_square === cur) { if (stay) return null; cur = x.m.to_square; }   // Stein weicht aus
  }
  return null;
}
// Ist der Stein auf sq an den eigenen König gefesselt? (Dann ist es eine Fesselung, keine gefangene Figur)
function pinned(g, sq) {
  const pc = g[sq], n = g.slice(); n[sq] = null;
  let k = -1; for (let s = 0; s < 64; s++) if (n[s] && n[s].type === KING && n[s].color === pc.color) k = s;
  return k >= 0 && attackersOn(n, !pc.color, k).length > 0 && attackersOn(g, !pc.color, k).length === 0;
}

// Doppelangriff durch die Seite att in Variante st (bis Zug j <= maxJ): Der gezogene Stein greift mindestens zwei
// gegnerische Steine (Wert >= 3, oder König = Schach) an, mindestens einer davon ist in Gefahr, der Angreifer
// selbst kann nicht mit Gewinn geschlagen werden, und einer der Steine fällt danach netto (lost).
export function doubleAttack(st, att, lost, maxJ = 4) {
  for (const x of st) {
    if (x.i > maxJ || x.side !== att) continue;
    const g = x.b.grid(), n = gAfter(g, x.m), to = x.m.to_square, mover = n[to];
    if (!mover || see(n, to, !att) >= 2) continue;
    const tg = attacksOn(n, to).filter(s => n[s] && n[s].color !== att && (n[s].type === KING || VAL[n[s].type] >= 3));
    if (tg.length < 2 || !tg.some(s => enPrise(n, s))) continue;
    // neu: mindestens ein Ziel war vor dem Zug nicht schon von diesem Stein angegriffen
    const before = g[x.m.from_square] ? attacksOn(g, x.m.from_square) : [];
    if (tg.every(s => before.includes(s))) continue;
    for (const s of tg) {
      if (n[s].type === KING) continue;
      const hit = fallsLater(st, x.i, s, n[s].type, lost, true);
      if (hit) return { j: x.i, san: x.san, by: mover.type, sq: to, targets: tg.map(s2 => [n[s2].type, s2]), fallen: [n[s].type, s], capSan: hit.san, capI: hit.i };
    }
  }
  return null;
}

// Gefangene Figur: Nach einem Zug der Seite att steht ein gegnerischer Stein (keine Bauern, kein König) angegriffen
// und hat kein Feld, auf dem er nicht mindestens zwei Bauern Wert verliert; danach fällt er netto.
export function trappedIn(st, att, lost, maxJ = 4) {
  for (const x of st) {
    if (x.i > maxJ || x.side !== att) continue;
    const c = x.b.copy(false); c.push(x.m);
    if (c.is_check()) continue;
    const g = c.grid();
    for (let s = 0; s < 64; s++) {
      const pc = g[s];
      if (!pc || pc.color === att || pc.type === PAWN || pc.type === KING) continue;
      if (see(g, s, att) < 2 || pinned(g, s)) continue;
      // war vorher nicht schon verloren (sonst ist es kein Einsperren, sondern eine hängende Figur)
      const g0 = x.b.grid();
      if (g0[s] && g0[s].color === pc.color && g0[s].type === pc.type && see(g0, s, att) >= 2) continue;
      // Rettung: irgendein Zug (Wegziehen, Dazwischenstellen, Angreifer schlagen, Decken), nach dem der Stein
      // weniger als zwei Bauern Wert verliert
      let escape = false;
      for (const mv of c.legal_moves()) {
        const after = gAfter(g, mv), pos = mv.from_square === s ? mv.to_square : s, cap = g[mv.to_square] ? VAL[g[mv.to_square].type] : 0;
        if (see(after, pos, att) - cap < 2) { escape = true; break; }
      }
      if (escape) continue;
      const hit = fallsLater(st, x.i, s, pc.type, lost, false);
      if (hit) return { j: x.i, san: x.san, sq: s, type: pc.type, capSan: hit.san, capI: hit.i };
    }
  }
  return null;
}

// Netto-Verluste der Seite victim entlang der Variante (gleichartige Abtausche nach zeitlicher Nähe verrechnet, wie netOf)
function netLost(st, victim) {
  const lost = [], won = [];
  for (const x of st) {
    const g = x.b.grid(), t = g[x.m.to_square];
    const ep = !t && g[x.m.from_square] && g[x.m.from_square].type === PAWN && (x.m.from_square & 7) !== (x.m.to_square & 7);
    if (!t && !ep) continue;
    const typ = t ? t.type : PAWN;
    (x.side === victim ? won : lost).push([typ, x.m.to_square, x.i]);
  }
  const L = lost.slice();
  for (const w of won) {
    let k = -1;
    for (let z = 0; z < L.length; z++) if (L[z][0] === w[0] && (k < 0 || Math.abs(L[z][2] - w[2]) < Math.abs(L[k][2] - w[2]))) k = z;
    if (k >= 0) L.splice(k, 1);
  }
  return L;
}
// Text für den Zug des Gegners (Widerlegung) bzw. den eigenen besseren Zug
function seqTo(st, j) { return st.slice(0, j + 1).map(x => x.san).join(" "); }
export function mechanism(b, pv, att, opts = {}) {
  const st = walk(b, pv, opts.plies ?? 12);
  if (!st.length) return null;
  const lost = netLost(st, !att);
  const own = opts.own !== false;
  const da = doubleAttack(st, att, lost, opts.maxJ ?? 4);
  const tr = trappedIn(st, att, lost, opts.maxJ ?? 4);
  const pick = da && (!tr || da.j <= tr.j) ? "da" : tr ? "tr" : null;
  if (!pick) return null;
  if (pick === "da") {
    const by = da.by === KING ? "Der König" : da.by === PAWN ? "Der Bauer" : NOM[da.by];
    const tgs = da.targets.filter(([t]) => t !== KING), chk = da.targets.some(([t]) => t === KING);
    const ziele = list([...(chk ? ["den König (Schach)"] : []), ...tgs.map(([t, s]) => at(t, s))]);
    const wer = da.j === 0 ? `${da.san}` : `Nach ${seqTo(st, da.j)}`;
    const nicht = da.targets.length > 2 ? "Nicht alles ist zu retten" : "Beides ist nicht zu retten";
    return { kind: "doppelangriff", j: da.j, pieces: [da.fallen], san: da.san,
      text: `${wer}: ${by} auf ${sqName(da.sq)} greift ${ziele} gleichzeitig an (Doppelangriff). ${nicht}, ${da.capSan} holt ${ACC[da.fallen[0]]}` };
  }
  const wer = `Nach ${seqTo(st, tr.j)}`;
  return { kind: "gefangen", j: tr.j, pieces: [[tr.type, tr.sq]], san: tr.san,
    text: `${wer} sitzt ${nomL(tr.type)} auf ${sqName(tr.sq)} in der Falle: Er ist angegriffen, und jedes Feld, auf das er ziehen kann, ist ebenfalls gedeckt. ${tr.capSan} holt ihn`.replace(/Er ist|er ziehen|holt ihn/g, w => tr.type === QUEEN ? { "Er ist": "Sie ist", "er ziehen": "sie ziehen", "holt ihn": "holt sie" }[w] : w) };
}

// ---------- Ursache in der Widerlegung (J3): Warum fällt der Stein? ----------
// b: Stellung vor dem eigenen Zug m, pv: Widerlegung (ab der Stellung nach m). Sucht den ersten eigenen Stein, den der Gegner
// in seinen ersten drei Zügen netto schlägt, und den Grund dafür:
//   deckung   – der gezogene Stein hat ihn vorher gedeckt und deckt ihn jetzt nicht mehr
//   linie     – der gezogene Stein hat die Linie des schlagenden Langschrittlers versperrt
//   verteidiger – der Gegner schlägt zuerst den Verteidiger (oder lenkt ihn ab), dann den Stein
//   doppelangriff / gefangen – siehe oben
// -> { kind, text, pieces, j } | null
const PRON = t => t === QUEEN ? "sie" : "ihn";
export function refuteCause(b, m, pv, opts = {}) {
  const me = b.turn, a = b.copy(false); a.push(m);
  const st = walk(a, pv, opts.plies ?? 12);
  if (!st.length) return null;
  const lost = netLost(st, me);
  const g0 = b.grid(), g1 = a.grid(), san = san_de(b, m);
  const Opp = opts.opp || "Der Gegner";
  const found = [];
  // Nur der erste eigene Stein, der netto fällt, wird erklärt (fällt zuerst der gezogene Stein selbst, ist das der Grund)
  const first = lost.length ? Math.min(...lost.map(l => l[2])) : 99;
  for (const x of st) {
    if (x.i > 2 || x.side === me || x.i !== first) continue;   // erster oder zweiter Zug des Gegners
    const g = x.b.grid(), P = g[x.m.to_square];
    if (!P || P.color !== me || P.type === KING) continue;
    if (!lost.some(([t, , i2]) => t === P.type && i2 === x.i)) continue;
    const X = x.m.to_square;
    // Stein stand schon vor dem eigenen Zug dort (sonst ist es der gezogene Stein selbst)
    const before = g0[X] && g0[X].color === me && g0[X].type === P.type && X !== m.to_square;
    const pre = x.i === 0 ? "" : `${Opp} spielt ${st.slice(0, x.i).map(y => y.san).join(" ")}, dann `;
    // 1. Deckung aufgegeben
    if (before && attacksOn(g0, m.from_square).includes(X) && !(g1[m.to_square] && attacksOn(g1, m.to_square).includes(X)))
      found.push({ j: -1, kind: "deckung", pieces: [[P.type, X]], immediate: x.i === 0 && !(st[1] && st[1].m.to_square === X && st[1].side === me),
        text: `${NOM[g0[m.from_square].type]} auf ${sqName(m.from_square)} hat ${at(P.type, X)} gedeckt. Nach ${san} fehlt diese Deckung: ${pre ? Cap1(pre) : ""}${pre ? "schlägt " : ""}${x.san}${pre ? "" : " schlägt zu"}` });
    // 2. Linie geöffnet: Der schlagende Langschrittler sah X vorher nicht, weil der gezogene Stein dazwischen stand
    const S = x.m.from_square, slider = g[S];
    if (before && slider && [BISHOP, ROOK, QUEEN].includes(slider.type) && between(S, X).includes(m.from_square)
      && g0[S] && g0[S].type === slider.type && !attacksOn(g0, S).includes(X) && attacksOn(g1, S).includes(X))
      found.push({ j: -1, kind: "linie", pieces: [[P.type, X]],
        text: `${san} öffnet die Linie ${slider.type === QUEEN ? "der Dame" : slider.type === ROOK ? "des Turms" : "des Läufers"} auf ${sqName(S)}: Jetzt ist ${nomL(P.type)} auf ${sqName(X)} angegriffen, und ${x.san} schlägt zu` });
    // 4. Überzahl am Feld: Vor dem Schlag greift der Gegner X öfter an, als es gedeckt ist (oder ein billigerer Stein greift an).
    //    Hat ein früherer Zug des Gegners einen weiteren Angreifer dazugebracht, wird dieser genannt.
    // Kein Fall für Überzahl: Der Stein hat gerade selbst auf X geschlagen (Zurückschlagen = Tausch, kein schwacher Stein)
    const justTook = x.i === 0 ? !!g0[X] && m.to_square === X : st[x.i - 1].m.to_square === X && !!st[x.i - 1].b.grid()[X];
    if (!justTook) {
      const atk = attackersOn(g, !me, X), def = attackersOn(g, me, X);
      const cheap = atk.some(s2 => v(g[s2].type) < VAL[P.type]);
      if (atk.length > def.length || cheap) {
        let add = null;
        for (const y of st) {
          if (y.i >= x.i || y.side === me) continue;
          const gy = y.b.grid(), ny = gAfter(gy, y.m);
          if (attackersOn(ny, !me, X).length > attackersOn(gy, !me, X).length && ny[X] && ny[X].color === me) add = y;
        }
        const zahl = n => ["keinmal", "einmal", "zweimal", "dreimal", "viermal"][n] || `${n}-mal`;
        const DAT = { [PAWN]: "einem Bauern", [KNIGHT]: "einem Springer", [BISHOP]: "einem Läufer", [ROOK]: "einem Turm", [QUEEN]: "der Dame", [KING]: "dem König" };
        const lage = def.length === 0 ? "ungedeckt" : cheap && atk.length <= def.length ? `von ${DAT[g[atk.find(s2 => v(g[s2].type) < VAL[P.type])].type]} angegriffen, ${P.type === QUEEN ? "die" : "der"} mehr wert ist als der Angreifer` : `${zahl(atk.length)} angegriffen und nur ${zahl(def.length)} gedeckt`;
        const wer = add ? `${add.i === 0 ? `${Opp} antwortet ${add.san}` : `Nach ${st.slice(0, add.i + 1).map(z => z.san).join(" ")}`} und greift ${at(P.type, X)} ${def.length ? "noch einmal " : ""}an` : `Nach ${san}${x.i ? " " + st.slice(0, x.i).map(z => z.san).join(" ") : ""} steht ${nomL(P.type)} auf ${sqName(X)}`;
        // Der Stein kam erst in der Variante auf X (eigener Zug in der Widerlegung): nicht die Ursache
        const arrived = st.some(z => z.i < x.i && z.side === me && z.m.to_square === X);
        if (!arrived) found.push({ j: add ? add.i : x.i, kind: "ueberzahl", pieces: [[P.type, X]], weak: !add,
          immediate: x.i === 0 && !(st[1] && st[1].m.to_square === X && st[1].side === me),
          text: add ? `${wer}: Jetzt ist ${nomL(P.type)} ${lage}, und ${x.san} gewinnt ${PRON(P.type)}` : `${wer} ${lage}: ${x.san} gewinnt ${PRON(P.type)}` });
      }
    }
    // 3. Verteidiger beseitigt: Ein früherer Schlag des Gegners nahm einen Stein, der X deckte
    for (const y of st) {
      if (y.i >= x.i || y.side === me) continue;
      const gy = y.b.grid(), D = gy[y.m.to_square];
      if (!D || D.color !== me || !attacksOn(gy, y.m.to_square).includes(X) || !gy[X] || gy[X].color !== me) continue;
      if (y.i === 0 && y.m.to_square === m.to_square) continue;   // nur das Zurückschlagen nach dem eigenen Schlag: ein Tausch, kein Trick
      const rel = D.type === QUEEN ? "die" : "der";
      const back = st[y.i + 1] && st[y.i + 1].m.to_square === y.m.to_square && st[y.i + 1].side === me;
      const vor = y.i === 0 ? "" : `Nach ${st.slice(0, y.i).map(z => z.san).join(" ")} `;
      found.push({ j: y.i, kind: "verteidiger", pieces: [[P.type, X]],
        text: back
          ? `${vor ? vor + "tauscht" : `${Opp} tauscht mit`} ${y.san} ${st[y.i + 1].san} ${ACC[D.type]} auf ${sqName(y.m.to_square)} ab, ${rel} ${at(P.type, X)} gedeckt hat. Danach holt ${x.san} ${ACC[P.type]}`
          : `${vor ? vor + "schlägt" : `${Opp} schlägt mit`} ${y.san} ${at(D.type, y.m.to_square)}, ${rel} ${at(P.type, X)} gedeckt hat. Danach holt ${x.san} ${ACC[P.type]}` });
      break;
    }
  }
  const lostFirst = lost.filter(l => l[2] === first);
  const da0 = doubleAttack(st, !me, lostFirst, 2), tr0 = trappedIn(st, !me, lostFirst, 2);
  const da = da0, tr = tr0;
  if (da) {
    const by = da.by === KING ? "Der König" : da.by === PAWN ? "Der Bauer" : NOM[da.by];
    const tgs = da.targets.filter(([t]) => t !== KING), chk = da.targets.some(([t]) => t === KING);
    const ziele = list([...(chk ? ["den König (Schach)"] : []), ...tgs.map(([t, s]) => at(t, s))]);
    found.push({ j: da.j, kind: "doppelangriff", pieces: [da.fallen],
      text: `${da.j === 0 ? `${Opp} antwortet ${da.san}` : `Nach ${st.slice(0, da.j + 1).map(z => z.san).join(" ")}`}: ${by} auf ${sqName(da.sq)} greift ${ziele} gleichzeitig an (Doppelangriff). ${da.targets.length > 2 ? "Nicht alles ist" : "Beides ist nicht"} zu retten, ${da.capSan} holt ${ACC[da.fallen[0]]}` });
  }
  if (tr) found.push({ j: tr.j, kind: "gefangen", pieces: [[tr.type, tr.sq]],
    text: `Nach ${st.slice(0, tr.j + 1).map(z => z.san).join(" ")} sitzt ${nomL(tr.type)} auf ${sqName(tr.sq)} in der Falle: ${tr.type === QUEEN ? "Sie" : "Er"} ist angegriffen und hat kein sicheres Feld mehr${tr.capI > tr.j + 1 ? ` (${st.slice(tr.j + 1, tr.capI + 1).map(z => z.san).join(" ")})` : `, ${tr.capSan} holt ${PRON(tr.type)}`}` });
  if (!found.length) return null;
  const ORDER = { deckung: 0, linie: 1, doppelangriff: 2, gefangen: 3, verteidiger: 4, ueberzahl: 5 };
  found.sort((x, y) => x.j - y.j || ORDER[x.kind] - ORDER[y.kind]);
  return { ...found[0], lostSum: lost.reduce((s, [t]) => s + VAL[t], 0) };
}
const Cap1 = x => x[0].toUpperCase() + x.slice(1);
// Felder zwischen zwei Feldern auf einer Linie/Diagonale (ohne Endpunkte)
function between(s1, s2) {
  const f1 = s1 & 7, r1 = s1 >> 3, f2 = s2 & 7, r2 = s2 >> 3, df = Math.sign(f2 - f1), dr = Math.sign(r2 - r1);
  if (!(f1 === f2 || r1 === r2 || Math.abs(f1 - f2) === Math.abs(r1 - r2))) return [];
  const out = [];
  for (let f = f1 + df, r = r1 + dr; f !== f2 || r !== r2; f += df, r += dr) out.push(r * 8 + f);
  return out;
}

// ---------- Gewinn in der besten Variante (J5): Warum gewinnt der bessere Zug Material? ----------
// b: Stellung vor dem Zug, pv: beste Variante ab b (erster Zug = bester Zug). Erster gegnerischer Stein, den man in den
// ersten beiden eigenen Zügen netto gewinnt, und der Grund: Doppelangriff, Fesselung/Spieß, gefangene Figur,
// Verteidiger geschlagen, ungedeckt/zu schwach gedeckt. -> { kind, text, pieces, j, wonSum } | null
const DAT = { [PAWN]: "einem Bauern", [KNIGHT]: "einem Springer", [BISHOP]: "einem Läufer", [ROOK]: "einem Turm", [QUEEN]: "der Dame", [KING]: "dem König" };
export function bestCause(b, pv, opts = {}) {
  const me = b.turn, st = walk(b, pv, opts.plies ?? 12);
  if (st.length < 1) return null;
  const won = netLost(st, !me);   // Steine des Gegners, netto
  if (!won.length) return null;
  const first = Math.min(...won.map(l => l[2]));
  if (first > 4) return null;
  const x = st[first], g = x.b.grid(), P = g[x.m.to_square], X = x.m.to_square;
  if (!P || P.color === me || P.type === KING) return null;
  const wonSum = won.reduce((a, [t]) => a + VAL[t], 0);
  // "Lc5 fesselt ..." bzw. "Nach Td2 Txe3 fesselt Lc5 ..."
  const lead = j => j === 0 ? `${st[0].san}` : `${st.slice(0, j + 1).map(z => z.san).join(" ")}`;
  const subj = (j, verb) => j === 0 ? `${st[0].san} ${verb}` : `Nach ${st.slice(0, j).map(z => z.san).join(" ")} ${verb} ${st[j].san}`;
  const found = [];
  const wonFirst = won.filter(l => l[2] === first);
  const da = doubleAttack(st, me, wonFirst, 2);
  if (da) {
    const by = da.by === KING ? "der König" : da.by === PAWN ? "der Bauer" : nomL(da.by);
    const tgs = da.targets.filter(([t]) => t !== KING), chk = da.targets.some(([t]) => t === KING);
    found.push({ j: da.j, kind: "doppelangriff", pieces: [da.fallen],
      text: `Nach ${lead(da.j)} greift ${by} auf ${sqName(da.sq)} ${list([...(chk ? ["den König (Schach)"] : []), ...tgs.map(([t, s2]) => at(t, s2))])} gleichzeitig an (Doppelangriff), und ${da.capSan} holt ${ACC[da.fallen[0]]}` });
  }
  const tr = trappedIn(st, me, wonFirst, 2);
  if (tr) found.push({ j: tr.j, kind: "gefangen", pieces: [[tr.type, tr.sq]],
    text: `${subj(tr.j, "fängt")} ${ACC[tr.type]} auf ${sqName(tr.sq)}: ${tr.type === QUEEN ? "Sie" : "Er"} ist angegriffen und hat kein sicheres Feld mehr, ${tr.capSan} holt ${PRON(tr.type)}` });
  // Fesselung/Spieß durch einen eigenen Zug in den ersten beiden Zügen, die den gefallenen Stein betrifft
  for (const y of st) {
    if (y.i > 2 || y.side !== me) continue;
    const n = gAfter(y.b.grid(), y.m), lt = lineTactic(n, y.m.to_square);
    if (!lt) continue;
    const [ft, fs] = lt.front, [bt, bs] = lt.back;
    if (!(fs === X || bs === X) || (fs === X ? ft : bt) !== P.type) continue;
    found.push({ j: y.i, kind: lt.kind, pieces: [[P.type, X]],
      text: lt.kind === "pin"
        ? `${subj(y.i, "fesselt")} ${at(ft, fs)} an ${bt === KING ? "den König" : at(bt, bs)}${bt === KING ? ": Er darf nicht wegziehen" : ""}, und ${x.san} gewinnt ${ACC[P.type]}`
        : `${subj(y.i, "greift")} ${at(ft, fs)} an, dahinter steht ${at(bt, bs)} (Spieß), und ${x.san} gewinnt ${ACC[P.type]}` });
    break;
  }
  // Verteidiger zuerst geschlagen
  for (const y of st) {
    if (y.i >= first || y.side !== me) continue;
    const gy = y.b.grid(), D = gy[y.m.to_square];
    if (!D || D.color === me || !attacksOn(gy, y.m.to_square).includes(X) || !gy[X] || gy[X].color === me) continue;
    found.push({ j: y.i, kind: "verteidiger", pieces: [[P.type, X]],
      text: `${subj(y.i, "schlägt")} ${at(D.type, y.m.to_square)}, ${D.type === QUEEN ? "die" : "der"} ${at(P.type, X)} gedeckt hat, danach holt ${x.san} ${ACC[P.type]}` });
    break;
  }
  // ungedeckt / zu schwach gedeckt (der Stein hat nicht gerade selbst geschlagen)
  const justTook = first > 0 && st[first - 1].m.to_square === X && !!st[first - 1].b.grid()[X];
  if (!justTook && VAL[P.type] >= 3) {
    const atk = attackersOn(g, me, X), def = attackersOn(g, !me, X), cheap = atk.some(s2 => v(g[s2].type) < VAL[P.type]);
    if (atk.length > def.length || cheap) {
      const zahl = n => ["keinmal", "einmal", "zweimal", "dreimal", "viermal"][n] || `${n}-mal`;
      const lage = def.length === 0 ? "ungedeckt" : cheap && atk.length <= def.length ? `von ${DAT[g[atk.find(s2 => v(g[s2].type) < VAL[P.type])].type]} angegriffen, ${P.type === QUEEN ? "die" : "der"} mehr wert ist als der Angreifer` : `${zahl(atk.length)} angegriffen und nur ${zahl(def.length)} gedeckt`;
      found.push({ j: first, kind: "ueberzahl", pieces: [[P.type, X]], weak: true,
        text: first === 0 ? `${x.san} schlägt ${at(P.type, X)}, ${P.type === QUEEN ? "die" : "der"} ${lage} ist` : `Nach ${lead(first - 1)} ist ${nomL(P.type)} auf ${sqName(X)} ${lage}, und ${x.san} gewinnt ${PRON(P.type)}` });
    }
  }
  if (!found.length) return null;
  const ORDER = { doppelangriff: 0, pin: 1, skewer: 1, gefangen: 2, verteidiger: 3, ueberzahl: 4 };
  found.sort((p1, p2) => p1.j - p2.j || ORDER[p1.kind] - ORDER[p2.kind]);
  return { ...found[0], wonSum };
}

// Geht der Stein, der jetzt (in b) auf sq steht, in der Variante pv netto verloren? (Stein wird über seine Züge verfolgt;
// ein gleichartiger Rückgewinn kurz danach hebt den Verlust auf, wie in netLost)
export function capturedIn(b, pv, sq, plies = 12) {
  const st = walk(b, pv, plies), victim = b.piece_at(sq) ? b.color_at(sq) : b.turn;
  let cur = sq, hit = null;
  for (const x of st) {
    if (hit === null && x.m.to_square === cur && x.b.grid()[cur] && x.b.grid()[cur].color !== x.side) hit = x;
    if (hit === null && x.m.from_square === cur) cur = x.m.to_square;
  }
  if (!hit) return false;
  const typ = hit.b.grid()[cur].type;
  return netLost(st, victim).some(([t, , i]) => t === typ && i === hit.i);
}
