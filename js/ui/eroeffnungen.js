"use strict";
// Mein Stand > Eröffnungen (Phase I): Statistik je Eröffnung, typische Fehler, Vorschläge fürs Repertoire.
// Rechnet js/eroeffnung.js (über backend.openings). Normales Skript (kein Modul): teilt sich die globalen Namen mit js/ui/*.js.
// Ladereihenfolge steht in js/main.js (UI_FILES).
let openData = null, openTc = localStorage.getItem("openTc") || "", openFam = null, openAll = false;
const OPEN_TCS = [["", "Ohne Bullet"], ["rapid", "Rapid"], ["blitz", "Blitz"], ["daily", "Täglich"], ["bullet", "Bullet"]];
const COLOR_NAME = { w: "Weiß", b: "Schwarz" };
const pctOf = v => v == null ? "–" : Math.round(v * 100) + " %";

async function loadOpenings() {
  if (!openData) $("#panel").innerHTML = "<h2>Eröffnungen</h2><p>Deine Eröffnungen werden ausgewertet.</p>";
  try { openData = await api("openings?tc=" + openTc); } catch { if (view === "open") $("#panel").innerHTML = `<p>${OFFLINE}</p>`; return; }
  if (view !== "open") return;
  if (openData.loading) { $("#panel").innerHTML = "<h2>Eröffnungen</h2><p>Die Eröffnungsliste wird geladen ...</p>"; setTimeout(() => view === "open" && loadOpenings(), 1000); return; }
  openFam && openData.families.some(f => f.color === openFam.color && f.name === openFam.name) ? openFamPanel() : (openFam = null, openPanel());
}
function openTip(t) {
  const col = COLOR_NAME[t.color], btn = (t.puzzle ? `<button type="button" data-opz="${esc(t.puzzle)}">Üben</button>` : "") + (t.game ? `<button type="button" class="quiet" data-ogame="${esc(t.game)}" data-oply="${t.ply}">Ansehen</button>` : "");
  if (t.kind === "repeat") return `<div class="weak"><h3>Gleicher Fehler ${t.n}-mal (${esc(t.family)}, ${col})</h3>
    <p>Nach <b>${esc(t.line)}</b> spielst du <b>${esc(t.san)}</b>${t.seen > t.n ? ` (${t.n} von ${t.seen} Mal)` : ""}. Das kostet im Schnitt ${Math.round(t.loss * 100)} % Gewinnchance.${t.best ? ` Besser: <b>${esc(t.best)}</b>.` : ""}</p>
    <div class="actions" style="margin:8px 0 0">${btn}</div></div>`;
  if (t.kind === "weak") return `<div class="weak"><h3>Schwache Eröffnung: ${esc(t.family)} (${col})</h3>
    <p>Hier holst du ${pctOf(t.score)} der Punkte, sonst mit ${col} ${pctOf(t.avg)} (${t.n} Partien).${t.firstErr ? ` Dein erster Fehler kommt meist in Zug ${t.firstErr}.` : ""} Schau dir die typischen Fehler und Abweichungen dieser Eröffnung an.</p>
    <div class="actions" style="margin:8px 0 0"><button type="button" data-ofam="${t.color}|${esc(t.family)}">Details</button></div></div>`;
  if (t.kind === "answer") return `<div class="weak"><h3>Antwort lernen (${esc(t.family)}, ${col})</h3>
    <p>Nach <b>${esc(t.line)}</b> verlässt dein Gegner mit <b>${esc(t.san)}</b> das Buch. Danach machst du in den nächsten Zügen oft einen Fehler (${t.n} Partien). Überleg dir hier einen festen Plan.</p>
    <div class="actions" style="margin:8px 0 0">${btn}</div></div>`;
  if (t.kind === "first") return `<div class="weak"><h3>Dein bester erster Zug mit Weiß</h3>
    <p>Mit <b>${esc(t.line)}</b> holst du ${pctOf(t.score)} der Punkte (${t.n} Partien, dein Schnitt mit Weiß ${pctOf(t.avg)}).</p></div>`;
  return "";
}
function openTable(color) {
  const D = openData, list = D.families.filter(f => f.color === color), shown = openAll ? list : list.filter(f => f.enough), rest = list.length - shown.length;
  if (!list.length) return "";
  return `<h2 style="margin-top:18px">Mit ${COLOR_NAME[color]} <span class="dim">(${D.n[color]} Partien, ${pctOf(D.avg[color])} der Punkte)</span></h2>
    <table class="otab"><tr><th>Eröffnung</th><th>Partien</th><th>Punkte</th><th class="opt" title="Gewonnen / Remis / Verloren">G / R / V</th><th class="opt" title="Wie viele Züge die Partie im Durchschnitt im Eröffnungsbuch blieb">Buch</th><th title="Fehler in den ersten 12 Zügen je ausgewertete Partie">Fehler bis Zug 12</th><th title="Deine Gewinnchance nach Zug 12 (ausgewertete Partien)">Chance nach Zug 12</th></tr>
    ${shown.map(f => `<tr class="click" data-ofam="${f.color}|${esc(f.name)}"><td>${esc(f.name)}</td><td>${f.n}</td>
      <td class="${f.enough && D.avg[color] != null ? (f.score >= D.avg[color] + .1 ? "good-text" : f.score <= D.avg[color] - .1 ? "bad-text" : "") : ""}">${pctOf(f.score)}</td>
      <td class="opt">${f.w} / ${f.d} / ${f.l}</td><td class="opt">${num(f.book, 1)}</td><td>${f.errs == null ? "–" : num(f.errs, 1)}</td><td>${pctOf(f.chance)}</td></tr>`).join("")}</table>
    ${rest ? `<p class="dim">${rest} weitere Eröffnungen mit weniger als 5 Partien. <button type="button" class="quiet" id="o-all">Alle zeigen</button></p>` : ""}`;
}
function openPanel() {
  const D = openData, top = $("#panel").scrollTop;
  const opt = (v, t) => `<option value="${v}"${v === openTc ? " selected" : ""}>${t}</option>`;
  let h = `<h2>Deine Eröffnungen</h2>
    <div class="filters"><select id="o-tc" aria-label="Spielart">${OPEN_TCS.map(([v, t]) => opt(v, t)).join("")}</select></div>
    <p class="dim">${D.games} Partien von chess.com, ${D.analysed} davon mit Stockfish ausgewertet. Erkannt wird die Eröffnung an der Stellung, auch nach Zugumstellung (Liste: Lichess chess-openings). Fehler und Gewinnchance zählen nur ausgewertete Partien.${D.pending ? ` ${D.pending} Partien werden noch erkannt.` : ""}</p>`;
  const tips = D.tips.map(openTip).join("");
  h += `<h2 style="margin-top:14px">Vorschläge für dein Repertoire</h2>` + (tips || `<p class="dim">Noch keine klaren Muster. Je mehr Partien ausgewertet sind, desto genauer wird das.</p>`);
  h += openTable("w") + openTable("b");
  const fl = (list, color) => list.length ? `<table><tr><th>${color === "w" ? "Erster Zug" : "Antwort"}</th><th>Partien</th><th>Punkte</th></tr>${list.slice(0, 6).map(x => `<tr><td>${esc(x.line)}</td><td>${x.n}</td><td>${pctOf(x.score)}</td></tr>`).join("")}</table>` : "";
  if (D.first.w.length || D.first.b.length) h += `<h2 style="margin-top:18px">Erste Züge</h2>${fl(D.first.w, "w")}${fl(D.first.b, "b")}`;
  if (D.typical.length) h += `<h2 style="margin-top:18px">Typische Fehler in der Eröffnung</h2><p class="dim">Gleiche Stellung, gleicher falscher Zug, mindestens zweimal.</p>${D.typical.map(openTip).join("")}`;
  if (!D.games) h += `<p class="dim">Noch keine Partien von chess.com geladen.</p>`;
  $("#panel").innerHTML = h;
  $("#panel").scrollTop = top;
  $("#o-tc").onchange = e => { openTc = e.target.value; localStorage.setItem("openTc", openTc); openData = null; loadOpenings(); };
  if ($("#o-all")) $("#o-all").onclick = () => { openAll = true; openPanel(); };
  bindOpen();
}
function openFamPanel() {
  const D = openData, f = D.families.find(x => x.color === openFam.color && x.name === openFam.name);
  const typ = D.typical.filter(e => e.family === f.name && e.color === f.color);
  const byId = new Map(games.map(g => [g.id, g]));
  let h = `<button type="button" class="quiet" id="o-back">← Alle Eröffnungen</button>
    <h2 style="margin-top:12px">${esc(f.name)} <span class="dim">mit ${COLOR_NAME[f.color]}</span></h2>
    <p>${f.n} Partien: ${f.w} gewonnen, ${f.d} remis, ${f.l} verloren (${pctOf(f.score)} der Punkte, dein Schnitt mit ${COLOR_NAME[f.color]} ${pctOf(D.avg[f.color])}).</p>
    <p class="dim">Im Buch im Schnitt ${num(f.book, 1)} Züge. Abgewichen bist ${f.devMe === 1 ? "du 1-mal" : `du ${f.devMe}-mal`}, dein Gegner ${f.devOpp}-mal.${f.firstErr ? ` Erster Fehler meist in Zug ${f.firstErr}.` : ""}${f.analysed < f.n ? ` ${f.analysed} von ${f.n} Partien ausgewertet.` : ""}</p>`;
  if (f.n >= 2 && f.name !== "Unbekannt") h += `<div class="actions" style="margin:8px 0 12px"><button type="button" class="primary" data-olesson="${f.color}|${esc(f.name)}">Lektion zu dieser Eröffnung</button></div>`;
  if (f.themes.length) h += `<p>Häufigste Fehlerthemen bis Zug 12: ${f.themes.map(t => `${esc(t.name)} (${t.n})`).join(", ")}.</p>`;
  h += `<table><tr><th>Variante</th><th>Partien</th><th>Punkte</th></tr>${f.vars.map(v => `<tr><td>${esc(v.name)} <span class="dim">${esc(v.eco)}</span></td><td>${v.n}</td><td>${pctOf(v.score)}</td></tr>`).join("")}</table>`;
  if (typ.length) h += `<h2 style="margin-top:18px">Typische Fehler</h2>${typ.map(openTip).join("")}`;
  const gs = f.games.map(id => byId.get(id)).filter(Boolean).slice(0, 15);
  if (gs.length) h += `<h2 style="margin-top:18px">Letzte Partien</h2>` + gs.map(g => {
    const [opp, elo, acc] = g.me_white ? [g.black, g.black_elo, g.aw] : [g.white, g.white_elo, g.ab], o = outcomeOf(g);
    return `<button type="button" class="row" data-ogame="${esc(g.id)}" data-oply="0"><i class="${o}"></i><span>${esc(opp)} ${elo ? `<span class="dim">${elo}</span>` : ""}<small>${esc(g.opening)}</small></span><span class="acc">${acc != null ? num(acc) + " %" : '<span class="dim">offen</span>'}</span></button>`;
  }).join("");
  $("#panel").innerHTML = h;
  $("#panel").scrollTop = 0;
  $("#o-back").onclick = () => { openFam = null; openPanel(); };
  bindOpen();
}
function bindOpen() {
  document.querySelectorAll("#panel [data-ofam]").forEach(b => b.onclick = () => { const [color, ...n] = b.dataset.ofam.split("|"); openFam = { color, name: n.join("|") }; openFamPanel(); });
  document.querySelectorAll("#panel [data-opz]").forEach(b => b.onclick = () => openPuzzle("id=" + encodeURIComponent(b.dataset.opz)));
  document.querySelectorAll("#panel [data-olesson]").forEach(b => b.onclick = () => { const [c, ...n] = b.dataset.olesson.split("|"); openMyLesson(c, n.join("|")); });
  document.querySelectorAll("#panel [data-ogame]").forEach(b => b.onclick = () => openGame(b.dataset.ogame, +b.dataset.oply));
}
