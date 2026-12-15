"use strict";
// Animation in der Partieanalyse: Bei einem eigenen Fehler spielt das Brett die Widerlegung (oder die bessere Variante)
// Zug für Zug ab. Gedacht vor allem für Fehler, deren Grund erst nach mehreren Zügen sichtbar wird.
// Gelber Pfeil = der nächste Zug der Variante, rot markiertes Feld = hier geht Material verloren (oder Matt).
// Daten: row.deep.q.pv (Nachanalyse, bis 20 Halbzüge) bzw. analysis.pos[ply].pv (8 Halbzüge); bessere Variante row.deep.p.pv / pos[ply-1].pv.
const ANIM_STEP = 1300, ANIM_KEY = 2400, ANIM_MAX = 14;
const ANIM_VAL = { P: 1, N: 3, B: 3, R: 5, Q: 9 };
const PIECE_NAME = { P: "Bauer", N: "Springer", B: "Läufer", R: "Turm", Q: "Dame" };
let anim = null;            // { g, ply, kind, base, steps, info, i, playing, timer }
let animPending = null;     // neu geladene Partie (Nachanalyse fertig), wird nach der Animation übernommen
const animCache = new Map();

// Variante zu einem Fehler: kind "q" = Widerlegung (nach deinem Zug), "p" = bessere Variante (statt deines Zugs)
function animLine(g, at, kind) {
  const a = g.analysis, m = a && a.moves[at - 1];
  if (!m) return null;
  const d = m.deep && m.deep[kind] && m.deep[kind].pv && m.deep[kind].pv.length ? m.deep[kind].pv : null;
  if (kind === "q") return d || (a.pos[at] && a.pos[at].pv) || null;
  const pv = d || (a.pos[at - 1] && a.pos[at - 1].pv) || null;
  return pv && m.best && pv[0] === m.best ? pv : m.best ? [m.best] : null;
}
// Materialdifferenz aus Sicht von c ("w"/"b")
function matDiff(fen, c) {
  let s = 0;
  for (const p of Object.values(parseFen(fen))) if (ANIM_VAL[p[1]]) s += p[0] === c ? ANIM_VAL[p[1]] : -ANIM_VAL[p[1]];
  return s;
}
// Schlüsselmoment: Matt, oder erster Zug, ab dem die Materialbilanz bis zum Variantenende um mind. 2 schlechter (q)
// bzw. besser (p) bleibt als am Anfang. Sonst null (dann zählt die Bewertung am Ende).
function animKey(steps, startFen, me, kind) {
  const mate = steps.findIndex(s => s.over && /matt/i.test(s.over.reason));
  if (mate >= 0) return { i: mate, mate: true };
  const sg = kind === "q" ? -1 : 1, base = matDiff(startFen, me);
  const ds = steps.map(s => (matDiff(s.fen, me) - base) * sg);
  if (!ds.length || ds.at(-1) < 2) return null;
  let k = ds.length - 1;
  while (k > 0 && ds[k - 1] >= 2) k--;
  // gewonnenes/verlorenes Stück: was stand vorher auf dem Zielfeld?
  const before = k ? steps[k - 1].fen : startFen, sq = steps[k].uci.slice(2, 4), victim = parseFen(before)[sq];
  const want = kind === "q" ? me : me === "w" ? "b" : "w";   // q: eigener Stein fällt, p: gegnerischer Stein fällt
  return { i: k, sq, n: ds.at(-1), victim: victim && victim[0] === want && PIECE_NAME[victim[1]] ? victim : null };
}
async function animPrepare(g, at, kind) {
  const m = g.analysis && g.analysis.moves[at - 1];
  const id = g.id + ":" + at + ":" + kind + (m && m.deep ? ":d" : "");
  if (animCache.has(id)) return animCache.get(id);
  const line = animLine(g, at, kind);
  if (!line || !line.length) return null;
  const base = g.moves.slice(0, kind === "q" ? at : at - 1);
  let steps;
  try { steps = await api("line", { moves: base, line }); } catch { return null; }
  if (!steps.length) return null;
  const me = g.me_white ? "w" : "b", startFen = g.fens[base.length];
  const key = animKey(steps, startFen, me, kind);
  // Länge: bis zum Schlüsselmoment (plus Antwortzug, wenn die Bilanz danach gleich bleibt), sonst bis ANIM_MAX
  const end = key ? Math.min(steps.length, key.i + 1) : Math.min(steps.length, ANIM_MAX);
  const r = { base, startFen, steps: steps.slice(0, end), key, kind, late: kind === "q" && (!key || key.i >= 2) };
  animCache.set(id, r);
  return r;
}
// Knöpfe unter der Erklärung; der Hinweis "zeigt sich erst nach N Zügen" kommt nach, sobald die Variante berechnet ist.
function animButtons(g, at) {
  const q = animLine(g, at, "q"), p = animLine(g, at, "p");
  if (!q && !p) return "";
  return `<div class="anim-hint dim" id="anim-hint" hidden></div><div class="actions anim-btns" style="margin-bottom:0">${q ? '<button type="button" id="anim-q" class="primary">Animation ansehen</button>' : ""}${p ? '<button type="button" id="anim-p">Besseren Zug abspielen</button>' : ""}</div>`;
}
function bindAnimButtons(g, at) {
  if ($("#anim-q")) $("#anim-q").onclick = () => startAnim(g, at, "q");
  if ($("#anim-p")) $("#anim-p").onclick = () => startAnim(g, at, "p");
  if (!$("#anim-q")) return;
  animPrepare(g, at, "q").then(r => {
    const el = $("#anim-hint");
    if (!r || !el || review !== g || ply !== at || anim) return;
    const moves = Math.ceil((r.key ? r.key.i + 1 : r.steps.length) / 2);
    if (r.late && r.key) el.textContent = `Der Grund zeigt sich erst nach ${moves} Zügen${r.key.mate ? " (Matt)" : ""}. Die Animation spielt es dir vor.`;
    else if (r.late) el.textContent = "Hier geht nicht sofort Material verloren, die Stellung wird erst nach und nach schlechter. Die Animation zeigt, wie.";
    else return;
    el.hidden = false;
  });
}
async function startAnim(g, at, kind) {
  stopAnim(false);
  const me = anim = { g, ply: at, kind, i: -1, playing: true, timer: null, info: null };
  renderAnim("<p class=\"dim\">Variante wird vorbereitet ...</p>");
  const info = await animPrepare(g, at, kind);
  if (anim !== me) return;
  if (!info) { renderAnim("<p class=\"dim\">Für diesen Zug gibt es keine Variante.</p>"); return; }
  me.info = info;
  animShow(-1);
  animSchedule(900);
}
function animSchedule(ms) {
  const me = anim;
  clearTimeout(me.timer);
  if (!me.playing) return;
  me.timer = setTimeout(() => {
    if (anim !== me || !me.playing) return;
    if (me.i >= me.info.steps.length - 1) { me.playing = false; animShow(me.i); return; }
    animShow(me.i + 1, true);
    const keyNow = me.info.key && me.i === me.info.key.i;
    animSchedule(keyNow ? ANIM_KEY : ANIM_STEP);
  }, ms);
}
// Stellung i der Variante zeigen (-1 = Ausgangsstellung)
function animShow(i, slide = false) {
  const z = anim, info = z.info, steps = info.steps, prev = i > 0 ? steps[i - 1].fen : info.startFen;
  z.i = i;
  const s = i >= 0 ? steps[i] : null, next = steps[i + 1], key = info.key;
  const atKey = key && i === key.i;
  board.fen = s ? s.fen : info.startFen;
  board.last = s ? s.uci : info.kind === "q" ? z.g.moves[z.ply - 1] : null;
  board.check = s && s.check ? s.turn : null;
  board.arrow = next ? next.uci : null;          // gelb: der nächste Zug
  board.mark = null; board.bad = null;
  board.hot = atKey ? [key.sq || s.uci.slice(2, 4)] : null;
  draw();
  if (slide && s) slidePiece(s.uci);
  if (slide && s) moveSound(prev, s);
  renderAnim();
}
// Figur gleitet vom Start- zum Zielfeld (nur Optik, das Brett ist schon neu gezeichnet)
function slidePiece(uci) {
  const to = uci.slice(2, 4), el = document.querySelector(`#board .pc[data-sq="${to}"]`);
  if (!el || !el.animate) return;
  const [x0, y0] = xy(uci.slice(0, 2)), [x1, y1] = xy(to);
  el.animate([{ transform: `translate(${(x0 - x1) * 100}%, ${(y0 - y1) * 100}%)` }, { transform: "none" }], { duration: 280, easing: "ease-out" });
}
function animCaption() {
  const z = anim, info = z.info, key = info.key, opp = z.g.me_white ? "Schwarz" : "Weiß";
  if (z.i < 0) return info.kind === "q" ? "Ausgangsstellung nach deinem Zug. Der gelbe Pfeil zeigt die beste Antwort." : "Stellung vor deinem Zug. Der gelbe Pfeil zeigt den besseren Zug.";
  if (key && z.i === key.i) {
    if (key.mate) return info.kind === "q" ? "Matt. Deshalb war dein Zug schlecht." : "Matt. Das hättest du erreichen können.";
    const what = key.victim ? `${info.kind === "q" ? "Dein" : "Der"} ${PIECE_NAME[key.victim[1]]} auf ${key.sq} fällt` : `Ab hier kippt die Materialbilanz`;
    return info.kind === "q" ? `${what}. Danach fehlen dir ${key.n} Bauerneinheiten.` : `${what}. Danach hättest du ${key.n} Bauerneinheiten mehr.`;
  }
  if (z.i === info.steps.length - 1 && !key) {
    const m = z.g.analysis.moves[z.ply - 1], dp = m.deep && m.deep[info.kind], ev = dp ? { cp: dp.cp, mate: dp.mate } : z.g.analysis.pos[info.kind === "q" ? z.ply : z.ply - 1];
    return `Ende der Variante. Bewertung: ${ev ? evalText(ev.cp, ev.mate) : "–"}${info.kind === "q" ? `, ${opp} steht besser.` : "."}`;
  }
  return "";
}
function renderAnim(msg) {
  const z = anim;
  if (!z) return;
  let box = $("#anim");
  if (!box) {
    const ex = $("#explain");
    if (!ex) return;
    box = document.createElement("div"); box.id = "anim"; box.className = "anim";
    ex.append(box);
    // PC: Panel neben dem Brett so scrollen, dass die Steuerung sichtbar ist. Handy: Brett bleibt oben,
    // die Knöpfe unter dem Brett (◀ ▶) steuern die Animation.
    if (innerWidth > 960) setTimeout(() => box.scrollIntoView({ block: "nearest", behavior: "smooth" }), 0);
  }
  if (msg) { box.innerHTML = msg; return; }
  const { info } = z, n0 = info.base.length;
  const num = k => (n0 + k) % 2 === 0 ? `${(n0 + k) / 2 + 1}. ` : k === 0 ? `${(n0 + 1) / 2}... ` : "";
  const keyI = info.key ? info.key.i : -1;
  box.innerHTML = `<div class="head">${info.kind === "q" ? "Widerlegung" : "Besser war"} (Animation)</div>
    <p class="sol-line">${info.steps.map((s, k) => `<span data-ai="${k}" class="${k === z.i ? "now" : ""}${k === keyI ? " key" : ""}">${num(k)}${esc(s.san)}</span>`).join(" ")}</p>
    <p class="anim-cap" aria-live="polite">${esc(animCaption())}</p>
    <div class="anim-ctl"><button type="button" data-anim="first" title="Anfang">⏮</button><button type="button" data-anim="prev" title="Zurück (←)">◀</button>
    <button type="button" data-anim="play" class="primary">${z.playing ? "Pause" : z.i >= info.steps.length - 1 ? "Nochmal" : "Abspielen"}</button>
    <button type="button" data-anim="next" title="Vor (→)">▶</button><button type="button" data-anim="stop">Zurück zur Partie</button></div>`;
  box.querySelectorAll("[data-anim]").forEach(b => b.onclick = () => animCtl(b.dataset.anim));
  box.querySelectorAll("[data-ai]").forEach(b => b.onclick = () => { z.playing = false; clearTimeout(z.timer); animShow(+b.dataset.ai); });
}
function animCtl(k) {
  const z = anim;
  if (!z || !z.info) return;
  const last = z.info.steps.length - 1;
  if (k === "stop") return stopAnim(true);
  if (k === "play") {
    if (z.playing) { z.playing = false; clearTimeout(z.timer); return renderAnim(); }
    z.playing = true;
    if (z.i >= last) { animShow(-1); return animSchedule(700); }
    renderAnim(); return animSchedule(300);
  }
  z.playing = false; clearTimeout(z.timer);
  const to = { first: -1, prev: z.i - 1, next: z.i + 1, last }[k];
  animShow(Math.max(-1, Math.min(last, to)), k === "next");
}
// Animation beenden; back = Brett wieder auf die Partiestellung
function stopAnim(back) {
  if (!anim) return;
  clearTimeout(anim.timer);
  const z = anim;
  anim = null;
  board.hot = null;
  const d = animPending;
  animPending = null;
  if (d && view === "review" && review === z.g && d.id === z.g.id) { review = d; reviewPanel(); if (!back) return; go(z.ply); return; }
  if (back && view === "review" && review === z.g) go(z.ply);
}
