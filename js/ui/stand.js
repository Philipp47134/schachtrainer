"use strict";
// Fortschritt, Heute (Startseite), Elo-Ziel.
// Normales Skript (kein Modul): alle Dateien unter js/ui/ und app.js teilen sich die globalen Namen.
// Ladereihenfolge steht in js/main.js (UI_FILES).
// ---------- Fortschritt ----------
let progress = null;
const progOpt = { tc: "nobullet", theme: "all", avg: 10, shown: 30 };
const TC_COL = { rapid: "#338ced", blitz: "#e76624", bullet: "#00a888", daily: "#d28e05" };
const DAY_S = 86400;
const fmtDate = t => new Date(t * 1000).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit" });
const fmtNum = v => Number.isInteger(v) ? String(v) : num(v, Math.abs(v) < 10 ? 1 : 0);
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
function niceStep(x) { const p = 10 ** Math.floor(Math.log10(x)), f = x / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; }
function smooth(pts, k) {   // gleitender Schnitt ueber die letzten k Punkte
  return pts.map((p, i) => [p[0], mean(pts.slice(Math.max(0, i - k + 1), i + 1).map(q => q[1]))]);
}
async function loadProgress() {
  if (!progress) $("#panel").innerHTML = "<h2>Fortschritt</h2><p>Wird geladen ...</p>";
  try { progress = await api("progress"); } catch { if (view === "prog") $("#panel").innerHTML = `<p>${OFFLINE}</p>`; return; }
  if (view === "prog") progPanel();
}
function chart(series, o = {}) {
  // series: [{name, color, pts: [[zeit, wert]], dots, line}]; o: {yMin, yMax, unit, label}
  const all = series.flatMap(s => s.pts);
  if (!all.length) return `<p class="dim">Noch keine Daten.</p>`;
  const W = 640, H = 220, L = 46, R = 14, T = 10, B = 26, unit = o.unit || "";
  const day = x => fmtDate(o.dates ? o.dates[Math.round(x)] : x);   // o.dates: x ist die Partie-Nummer
  let x0 = Math.min(...all.map(p => p[0])), x1 = Math.max(...all.map(p => p[0]));
  if (x1 === x0) { x0 -= o.dates ? 1 : DAY_S; x1 += o.dates ? 1 : DAY_S; }
  let y0 = o.yMin ?? Math.min(...all.map(p => p[1])), y1 = o.yMax ?? Math.max(...all.map(p => p[1]));
  if (y1 === y0) { y0 -= 1; y1 += 1; }
  const step = niceStep((y1 - y0) / 4);
  y0 = Math.floor(y0 / step) * step; y1 = Math.ceil(y1 / step) * step;
  const X = t => (L + (t - x0) / (x1 - x0) * (W - L - R)).toFixed(1), Y = v => (T + (1 - (v - y0) / (y1 - y0)) * (H - T - B)).toFixed(1);
  let g = "";
  for (let v = y0; v <= y1 + step / 1e6; v += step)
    g += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${L - 6}" y="${+Y(v) + 4}" text-anchor="end">${fmtNum(+v.toFixed(6))}${unit}</text>`;
  for (let i = 0; i <= 3; i++) {
    const t = x0 + (x1 - x0) * i / 3;
    g += `<text x="${X(t)}" y="${H - 6}" text-anchor="${["start", "middle", "middle", "end"][i]}">${day(t)}</text>`;
  }
  for (const s of series) {
    if (s.line !== false && s.pts.length > 1) g += `<polyline points="${s.pts.map(p => X(p[0]) + "," + Y(p[1])).join(" ")}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round"/>`;
    g += s.pts.map(p => `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="${s.dots ? 3.5 : 6}" fill="${s.dots ? s.color : "transparent"}"${s.dots ? ` stroke="#242c33" stroke-width="1" opacity="${s.op || 1}"` : ""}><title>${s.name ? esc(s.name) + ", " : ""}${day(p[0])}: ${fmtNum(+p[1].toFixed(1))}${unit}</title></circle>`).join("");
  }
  const named = series.filter(s => s.name);
  const legend = named.length > 1 ? `<div class="legend">${named.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join("")}</div>` : "";
  return legend + `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label || "")}">${g}</svg>`;
}
function progPanel() {
  const P = progress, top = $("#panel").scrollTop, o = progOpt;
  const tcs = o.tc === "nobullet" ? ["rapid", "blitz", "daily"] : o.tc === "all" ? ["rapid", "blitz", "bullet", "daily"] : [o.tc];
  const gs = P.games.filter(g => tcs.includes(g.tc)), now = Date.now() / 1000;
  const opt = (v, t, cur) => `<option value="${v}"${v === cur ? " selected" : ""}>${t}</option>`;
  // Kennzahlen
  const tiles = [];
  for (const tc of tcs) {
    const r = P.games.filter(g => g.tc === tc && g.elo);
    if (!r.length) continue;
    const cur = r.at(-1).elo, old = r.filter(g => g.t <= now - 30 * DAY_S).at(-1), d = old ? cur - old.elo : null;
    tiles.push(`<div class="tile"><span>${TC[tc]}-Rating</span><b>${cur}</b><span>${d == null ? "" : `${d >= 0 ? "+" : "−"}${Math.abs(d)} in 30 Tagen`}</span></div>`);
  }
  const accs = gs.filter(g => g.acc != null).map(g => g.acc);
  if (accs.length >= 4) {
    const k = Math.min(10, Math.floor(accs.length / 2)), a = mean(accs.slice(-k)), b = mean(accs.slice(-2 * k, -k));
    tiles.push(`<div class="tile"><span>Genauigkeit, letzte ${k}</span><b>${num(a, 1)} %</b><span>${a >= b ? "+" : "−"}${num(Math.abs(a - b), 1)} zu den ${k} davor</span></div>`);
  }
  const ana = gs.filter(g => g.err);
  if (ana.length >= 4) {
    const k = Math.min(10, Math.floor(ana.length / 2)), e = ana.map(g => g.err.all), a = mean(e.slice(-k)), b = mean(e.slice(-2 * k, -k));
    tiles.push(`<div class="tile"><span>Fehler pro Partie, letzte ${k}</span><b>${num(a, 1)}</b><span>${a <= b ? "weniger" : "mehr"} als davor (${num(b, 1)})</span></div>`);
  }
  // Rating: letzter Stand pro Tag
  const rating = tcs.map(tc => {
    const m = new Map();
    for (const g of P.games) if (g.tc === tc && g.elo) m.set(Math.floor(g.t / DAY_S), [g.t, g.elo]);
    return { name: TC[tc], color: TC_COL[tc], pts: [...m.values()] };
  }).filter(s => s.pts.length);
  const accG = gs.filter(g => g.acc != null), acc = accG.map((g, i) => [i, g.acc]);
  const err = ana.map((g, i) => [i, g.err[o.theme] || 0]);
  const months = new Map();
  for (const g of gs) {
    const d = new Date(g.t * 1000), key = d.getFullYear() * 12 + d.getMonth();
    const m = months.get(key) || [Date.UTC(d.getFullYear(), d.getMonth(), 1) / 1000, 0, 0];
    m[1] += g.res; m[2]++; months.set(key, m);
  }
  const winrate = [...months.values()].filter(m => m[2] >= 5).map(m => [m[0], m[1] / m[2] * 100]);
  let solved = 0;
  const puz = P.log.map(([t, ok]) => [t, solved += ok]);
  const today = P.log.filter(([t]) => t >= now - DAY_S).length, week = P.log.filter(([t]) => t >= now - 7 * DAY_S).length;
  const theme = o.theme === "all" ? "alle Fehler" : P.themes[o.theme];
  let h = `<h2>Dein Fortschritt</h2>
    <div class="actions"><select id="pg-tc" aria-label="Zeitformat">${opt("nobullet", "Ohne Bullet", o.tc)}${opt("rapid", "Rapid", o.tc)}${opt("blitz", "Blitz", o.tc)}${opt("bullet", "Bullet", o.tc)}${opt("daily", "Täglich", o.tc)}${opt("all", "Alle", o.tc)}</select></div>
    <div class="tiles">${tiles.join("")}</div>${moreBox(P.open)}
    <div class="weak"><h3>Rating</h3>${chart(rating, { label: "Ratingverlauf" })}</div>
    <div class="weak"><h3>Genauigkeit pro Partie</h3><p class="dim">Punkte: einzelne Partien, in Spielreihenfolge. Linie: Schnitt der letzten 10. ${acc.length} ausgewertete Partien.</p>
      ${chart([{ color: "#338ced", pts: acc, dots: true, line: false, op: .45 }, { color: "#338ced", pts: smooth(acc, 10) }], { unit: " %", label: "Genauigkeit", dates: accG.map(g => g.t) })}</div>
    <div class="weak"><h3>Fehler pro Partie: ${esc(theme)}</h3>
      <div class="actions"><select id="pg-theme" aria-label="Thema">${opt("all", "Alle Fehler", o.theme)}${Object.entries(P.themes).map(([k, v]) => opt(k, v, o.theme)).join("")}</select>
      <select id="pg-avg" aria-label="Schnitt über">${[5, 10, 25, 50].map(k => opt(k, `Schnitt über ${k} Partien`, o.avg)).join("")}</select></div>
      <p class="dim">Punkte: jede ausgewertete Partie einzeln, in Spielreihenfolge. Linie: gleitender Schnitt über ${o.avg} Partien. Unten ist besser. ${ana.length} ausgewertete Partien.</p>
      ${chart([{ color: "#e76624", pts: err, dots: true, line: false, op: .45 }, { color: "#e76624", pts: smooth(err, o.avg) }], { yMin: 0, label: "Fehler pro Partie", dates: ana.map(g => g.t) })}</div>
    <div class="weak"><h3>Alle Partien: ${esc(theme)}</h3><p class="dim">Neueste zuerst. Klick öffnet die Partie in der Analyse.</p>
      ${ana.length ? `<table class="errlist"><tr><th>Datum</th><th>Gegner</th><th>Format</th><th>Genauigkeit</th><th>Fehler</th></tr>${ana.slice().reverse().slice(0, o.shown).map(g => {
        const r = g.res === 1 ? "win" : g.res === 0 ? "loss" : "draw";
        return `<tr data-gid="${esc(g.id)}"><td><i class="${r}" title="${{ win: "Gewonnen", loss: "Verloren", draw: "Remis" }[r]}"></i>${fmtDate(g.t)}</td><td>${esc(g.opp || "")}</td><td>${TC[g.tc] || esc(g.tc)}</td><td>${g.acc != null ? num(g.acc, 1) + " %" : "–"}</td><td><b>${g.err[o.theme] || 0}</b></td></tr>`;
      }).join("")}</table>${ana.length > o.shown ? `<div class="actions"><button type="button" id="pg-list-more">Mehr anzeigen (${ana.length - o.shown} weitere)</button></div>` : ""}` : '<p class="dim">Noch keine ausgewerteten Partien.</p>'}</div>
    <div class="weak"><h3>Punkte pro Monat</h3><p class="dim">Sieg 1, Remis ½. Nur Monate mit mindestens 5 Partien.</p>
      ${chart([{ color: "#00a888", pts: winrate, dots: true }], { yMin: 0, yMax: 100, unit: " %", label: "Punkte pro Monat" })}</div>
    <div class="weak"><h3>Üben</h3><p>Aufgaben heute: ${today}, letzte 7 Tage: ${week}. Insgesamt ${P.tries} Versuche, ${P.solved} Aufgaben zuletzt richtig gelöst.</p>
      ${P.log.length > 1 ? chart([{ color: "#d28e05", pts: puz }], { yMin: 0, label: "Gelöste Aufgaben" }) : '<p class="dim">Der Verlauf wird ab jetzt aufgezeichnet.</p>'}</div>`;
  $("#panel").innerHTML = h;
  $("#panel").scrollTop = top;
  $("#pg-tc").onchange = e => { o.tc = e.target.value; progPanel(); };
  $("#pg-theme").onchange = e => { o.theme = e.target.value; progPanel(); };
  $("#pg-avg").onchange = e => { o.avg = +e.target.value; progPanel(); };
  if ($("#pg-list-more")) $("#pg-list-more").onclick = () => { o.shown += 50; progPanel(); };
  document.querySelectorAll(".errlist tr[data-gid]").forEach(tr => tr.onclick = () => openGame(tr.dataset.gid));
  bindMore();
}

// ---------- Heute (Startseite) ----------
// Tagesplan aus dem Lernkonto: fällige Wiederholungen, wichtigste Schwäche, passende Lektion und Aufgaben, optional eine Partie.
let todayData = null;
// Abgleich-Zeile aktuell halten; kam etwas vom anderen Geraet, den Plan gleich neu laden (nicht erst beim naechsten Statusabruf)
if (window.SYNC) window.SYNC.onChange = () => { if (view === "today" && todayData && $("#panel .plan")) { if (window.SYNC.lastGot) { window.SYNC.lastGot = 0; loadToday(); } else todayPanel(); } };
async function loadToday() {
  if (!todayData) {
    $("#panel").innerHTML = '<h2>Heute</h2><p id="today-load">Wird geladen ...</p>';
    // Nach dem ersten Laden aus der Cloud: einmalige Vorbereitung im Hintergrund, Fortschritt zeigen
    const t = setInterval(() => {
      const el = $("#today-load"), p = window.BACKEND.prep;
      if (!el) return clearInterval(t);
      if (p.total > 20) el.textContent = `Deine Auswertungen werden einmalig vorbereitet: ${p.done} von ${p.total}. Partien, Spielen und Koordinaten gehen schon.`;
    }, 300);
    await new Promise(r => setTimeout(r, 30));   // erst Brett und Reiter zeichnen, dann rechnen
  }
  try { todayData = await api(`today?target=${+localStorage.getItem("eloGoal") || 1000}&done=${encodeURIComponent(lessonsDone().join(","))}`); }
  catch (e) {
    console.error("Heute", e);
    if (view === "today") $("#panel").innerHTML = `<h2>Heute</h2><p>Der Tagesplan konnte nicht berechnet werden. Lade die App neu (am PC Strg+F5).</p><p class="dim">${esc(e && e.message || e)}</p>`;
    return;
  }
  if (view === "today") todayPanel();
}
// Abgleich zwischen Geraeten: auf der Startseite sichtbar, ob dieses Geraet die Erledigungen der anderen bekommt
function syncHint() {
  const S = window.SYNC;
  if (!S || !S.configured()) return "";
  const last = +localStorage.getItem("syncLast") || 0, at = last ? new Date(last) : null;
  const when = at ? (at.toDateString() === new Date().toDateString() ? at.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : at.toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })) : "noch nie";
  if (!S.session()) return `<div class="weak synchint"><p class="bad-text">Abgleich ist aus: dieses Gerät ist nicht angemeldet. Was du auf anderen Geräten erledigst, fehlt hier.</p>
    <div class="actions"><button type="button" class="primary" data-sync="login">Anmelden</button></div></div>`;
  if (S.state === "error") return `<div class="weak synchint"><p class="bad-text">${esc(S.text)}</p><p class="dim">Zuletzt abgeglichen: ${when}</p>
    <div class="actions"><button type="button" data-sync="now">Erneut abgleichen</button></div></div>`;
  return `<p class="dim synchint">${S.state === "running" ? "Gleiche gerade ab ..." : `Mit deinen anderen Geräten abgeglichen: ${when}`} <button type="button" class="quiet" data-sync="now">Jetzt abgleichen</button></p>`;
}
function bindSyncHint(again) {
  document.querySelectorAll("#panel [data-sync]").forEach(b => b.onclick = async () => {
    if (b.dataset.sync === "login") return setView("set");
    b.disabled = true; b.textContent = "Gleiche ab ...";
    await window.SYNC.run();
    again();
  });
}
function todayPanel() {
  const T = todayData, P = T.progress, top = $("#panel").scrollTop, f = T.focus;
  const date = new Date().toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
  const sh = syncHint(), warn = sh.includes("bad-text");   // Warnung oben, sonst unten nur der Zeitpunkt
  let h = `<h2>Heute <span class="dim today-date">${esc(date)}</span></h2>${warn ? sh : ""}`;
  // Fortschritt des Tages
  h += `<div class="goalbar" role="img" aria-label="Tagesplan ${P.pct} % erledigt"><div style="width:${P.pct}%"></div><span>${P.all ? "Alles geschafft!" : `${P.n} von ${P.of} erledigt`}</span><span>${P.pct} %</span></div>`;
  const D = T.today;
  h += `<div class="tiles"><div class="tile"><span>Aufgaben heute</span><b>${D.puzzles}</b><span>${D.puzzles ? `${Math.round(100 * D.ok / D.puzzles)} % richtig` : "noch keine"}</span></div>
    <div class="tile"><span>Wiederholungen</span><b>${D.reps}</b><span>${T.items.some(i => i.kind === "rep") ? "heute fällig" : "keine fällig"}</span></div>
    <div class="tile"><span>Lektionen</span><b>${D.lessons}</b><span>heute</span></div>
    <div class="tile"><span>Partien</span><b>${D.bot}</b><span>gegen Bots</span></div></div>`;
  // Wichtigste Schwäche
  if (f) {
    const lv = LEVEL[f.level][0], tip = f.tips && f.tips.length ? f.tips[0].text : f.tip;
    h += `<div class="weak"><h3>Deine wichtigste Schwäche</h3>
      <div class="klist">${kontoRow(f)}</div>
      <p>${esc(tip)}</p>${f.tips && f.tips.length && tip !== f.tip ? `<p class="dim">${esc(f.tip)}</p>` : ""}
      <p class="dim">${f.recurring ? "Kommt in deinen Partien immer wieder vor." : "Noch keine wiederkehrende Schwäche: das ist dein schwächstes Thema."} Beherrschung ${f.score} von 100 (${lv}).</p></div>`;
  } else h += `<div class="weak"><h3>Deine wichtigste Schwäche</h3><p class="dim">${T.games < 5 ? `Noch zu wenig ausgewertete Partien (${T.games}). Ab 5 Partien zeigt das Lernkonto deine Schwächen.` : "Keine Schwäche erkannt. Weiter so: spielen, auswerten, Aufgaben lösen."}</p></div>`;
  // Tagesplan
  const btn = i => i.kind === "main" ? (i.game ? `<button type="button" data-tgo="main" data-id="${esc(i.game)}">Öffnen</button>` : "<span></span>")
    : i.kind === "rule" ? `<button type="button" data-tgo="rule">Abfragen</button>`
    : i.kind === "rep" ? `<button type="button" data-tgo="rep">Wiederholen</button>`
    : i.kind === "lesson" ? `<button type="button" data-tgo="lesson" data-id="${i.lesson}">Öffnen</button>`
    : i.kind === "puzzles" ? `<button type="button" data-tgo="puzzles" data-id="${i.theme}">Üben</button>`
    : i.kind === "conv" ? `<button type="button" data-tgo="conv">Konvertieren</button>`
    : i.kind === "opening" ? `<button type="button" data-tgo="opening" data-id="${esc(i.puzzle)}">Üben</button>`
    : `<button type="button" data-tgo="bot" data-id="${i.level}" data-theme="${esc(i.theme || "")}" data-tname="${esc(i.themeName || "")}">Spielen</button>`;
  h += `<div class="weak"><h3>Dein Plan für heute${P.all ? ' <span class="good-text">– alles geschafft!</span>' : ""}</h3><ul class="plan">${T.items.map(i =>
    `<li class="${i.n >= i.of ? "done" : ""}"><span class="tick">${i.n >= i.of ? "✓" : `${i.n}/${i.of}`}</span><span>${esc(i.text)}${i.optional ? ' <small class="dim">(freiwillig)</small>' : ""}</span>${btn(i)}</li>`).join("")}</ul>
    <p class="dim">Der Plan kommt aus deinem Lernkonto: die Themen, die in deinen Partien immer wieder schiefgehen, zuerst. Die Aufgaben stammen aus deinen eigenen Partien. Nach jeder neuen Partie rechnet die App neu.</p></div>${warn ? "" : sh}${moreBox(T.open)}`;
  $("#panel").innerHTML = h;
  $("#panel").scrollTop = top;
  document.querySelectorAll("#panel [data-konto]").forEach(b => b.onclick = () => { weakSub = "konto"; kontoTheme = b.dataset.konto; setView("weak"); });
  document.querySelectorAll("#panel [data-tgo]").forEach(b => b.onclick = () => {
    const k = b.dataset.tgo, id = b.dataset.id;
    if (k === "main") openGame(id, 0, "why");
    else if (k === "rule") openRuleQuiz();
    else if (k === "rep") { trainTheme = ""; openPuzzle(); }
    else if (k === "puzzles") { trainTheme = id; openPuzzle(); }
    else if (k === "lesson") { setView("learn"); openLesson(id); }
    else if (k === "conv") openConv();
    else if (k === "opening") openPuzzle("id=" + encodeURIComponent(id));
    else { setup.level = +id; setup.trainer = true; setup.focus = b.dataset.theme || ""; setup.focusName = b.dataset.tname || ""; if (play && play.over) play = null; setView("play"); }
  });
  bindSyncHint(loadToday);
  bindMore();
}

// ---------- Elo-Ziel ----------
// Ziel-Rating + Format. Zeigt, welche Fehler dich vom Ziel trennen (Vergleich mit Gegnern auf Ziel-Niveau),
// und einen Tagesplan mit Aufgaben genau zu diesen Fehlern.
const goalOpt = { target: +localStorage.getItem("eloGoal") || 0, tc: localStorage.getItem("eloGoalTc") || "rapid",
  start: +localStorage.getItem("eloGoalStart") || 0, since: +localStorage.getItem("eloGoalSince") || 0, edit: false };
let goalData = null;
async function loadGoal() {
  if (!goalData) $("#panel").innerHTML = "<h2>Elo-Ziel</h2><p>Wird geladen ...</p>";
  const o = goalOpt;
  if (!o.edit && localStorage.getItem("eloGoal")) Object.assign(o, { target: +localStorage.getItem("eloGoal"), tc: localStorage.getItem("eloGoalTc") || "rapid",
    start: +localStorage.getItem("eloGoalStart") || 0 });   // kann von einem anderen Gerät kommen
  try { goalData = await api(`goal?target=${o.target || 1000}&tc=${o.tc}`); }
  catch (e) {
    console.error("Ziel", e);
    if (view === "goal") $("#panel").innerHTML = `<h2>Elo-Ziel</h2><p>Das Ziel konnte nicht berechnet werden. Lade die App neu (am PC Strg+F5).</p><p class="dim">${esc(e && e.message || e)}</p>`;
    return;
  }
  if (!o.target) {   // erstes Öffnen: nächster sinnvoller Schritt, z. B. 800 -> 1000
    o.target = goalData.current ? Math.ceil((goalData.current + 150) / 100) * 100 : 1000;
    o.edit = true;
    goalData = await api(`goal?target=${o.target}&tc=${o.tc}`).catch(() => goalData);
  }
  if (view === "goal") goalPanel();
}
function saveGoal(target, tc) {
  const o = goalOpt, changed = target !== +localStorage.getItem("eloGoal") || tc !== localStorage.getItem("eloGoalTc");
  Object.assign(o, { target, tc, edit: false });
  localStorage.setItem("eloGoal", target); localStorage.setItem("eloGoalTc", tc);
  if (changed) { o.start = 0; o.since = Math.floor(Date.now() / 1000); localStorage.setItem("eloGoalSince", o.since); localStorage.removeItem("eloGoalStart"); }
  goalData = null;
  loadGoal();
}
function goalPanel() {
  const G = goalData, o = goalOpt, top = $("#panel").scrollTop, cur = G.current;
  if (cur && !o.start && localStorage.getItem("eloGoal")) { o.start = cur; localStorage.setItem("eloGoalStart", cur); }
  const opt = (v, t, c) => `<option value="${v}"${v === c ? " selected" : ""}>${t}</option>`;
  const tcName = { rapid: "Rapid", blitz: "Blitz", daily: "Täglich", all: "alle Formate" }[G.tc];
  let h = `<h2>Dein Weg zu ${G.target}</h2>`;
  if (o.edit) h += `<div class="actions goalset"><label>Ziel <input type="text" inputmode="numeric" id="g-target" maxlength="5" value="${G.target}" aria-label="Ziel-Rating"></label>
    <select id="g-tc" aria-label="Format">${opt("rapid", "Rapid", o.tc)}${opt("blitz", "Blitz", o.tc)}${opt("daily", "Täglich", o.tc)}</select>
    <button type="button" class="primary" id="g-save">Ziel speichern</button></div><p id="g-msg" class="bad-text" role="alert"></p>`;
  if (!o.edit) h += `<div class="actions"><button type="button" class="quiet" id="g-edit">Ziel ändern (${G.target}, ${tcName})</button></div>`;
  // Fortschritt Richtung Ziel
  let ratingChart = "";
  if (cur) {
    const start = Math.min(o.start || cur, cur, G.target - 1), pct = Math.max(0, Math.min(100, (cur - start) / (G.target - start) * 100));
    const left = G.target - cur;
    h += `<div class="tiles"><div class="tile"><span>${tcName}-Rating jetzt</span><b>${cur}</b><span>${G.month != null ? `${cur - G.month >= 0 ? "+" : "−"}${Math.abs(cur - G.month)} in 30 Tagen` : ""}</span></div>
      <div class="tile"><span>Ziel</span><b>${G.target}</b><span>${left > 0 ? `noch ${left} Punkte` : "erreicht!"}</span></div>
      ${G.me.all != null ? `<div class="tile"><span>Fehler pro Partie</span><b>${num(G.me.all, 1)}</b><span>${G.bench ? `Ziel-Niveau: ${num(G.bench.all, 1)}` : ""}</span></div>` : ""}</div>
      <div class="goalbar" role="img" aria-label="Fortschritt ${Math.round(pct)} %"><div style="width:${pct}%"></div><span>${start}</span><span>${G.target}</span></div>`;
    if (left <= 0) h += `<p class="good-text">Ziel erreicht. Setz dir das nächste: ${Math.ceil((cur + 150) / 100) * 100}?</p>`;
    const since = G.ratings.filter(r => r[0] >= Date.now() / 1000 - 90 * DAY_S), pts = (since.length >= 2 ? since : G.ratings.slice(-30));
    if (pts.length >= 2) ratingChart = `<div class="weak"><h3>Rating, letzte Zeit</h3>${chart([{ name: tcName, color: "#338ced", pts }, { name: "Ziel " + G.target, color: "#5c8f2e", pts: [[pts[0][0], G.target], [pts.at(-1)[0], G.target]] }], { label: "Rating und Ziel" })}</div>`;
  } else h += `<p class="dim">Noch keine gewertete ${tcName}-Partie gefunden. Drück oben auf Aktualisieren.</p>`;
  // Was trennt dich vom Ziel?
  const head = h;
  h = "";
  const T = Object.fromEntries(G.themes.map(t => [t.id, t]));
  if (G.games < 5) {
    h += `<div class="weak"><h3>Zu wenig ausgewertete Partien</h3><p>Für den Vergleich brauche ich mindestens 5 ausgewertete Partien, besser 20.</p></div>${moreBox(G.open, { title: "Partien analysieren" })}`;
  } else {
    const B = G.bench;
    h += `<div class="weak"><h3>Was dich von ${G.target} trennt</h3>
      <p class="dim">Deine letzten ${G.games} ausgewerteten Partien im Vergleich mit ${B ? (B.how === "near" ? `${B.n} Gegnern mit Rating ${B.lo}–${B.hi}` : `einer Schätzung aus ${B.n} Gegnern (Rating ${B.lo}–${B.hi})`) : "deinen Gegnern"}. Das sind die Fehler, die Spieler auf ${G.target} schon seltener machen.</p>`;
    if (B) h += `<p>Fehler pro Partie: du <b>${num(G.me.all, 1)}</b>, Ziel-Niveau <b>${num(B.all, 1)}</b>. Grobe Patzer (−20 % und mehr): du <b>${num(G.me.big, 1)}</b>, Ziel-Niveau <b>${num(B.big, 1)}</b>.${G.me.acc != null && B.acc != null ? ` Genauigkeit: du ${num(G.me.acc, 1)} %, Ziel-Niveau ${num(B.acc, 1)} %.` : ""}</p>`;
    if (!G.focus.length) h += `<p class="good-text">Bei keinem Thema machst du deutlich mehr Fehler als Spieler auf ${G.target}. Jetzt zählt vor allem: mehr Partien spielen und auswerten.</p>`;
    const rows = G.themes.filter(t => t.me >= 0.05 || G.focus.includes(t.id)).slice(0, 9);
    h += `<table class="goaltab"><tr><th>Fehler</th><th>Du</th><th>Ziel</th><th>Letzte 10</th><th></th></tr>${rows.map(t => {
      const f = G.focus.includes(t.id), ok = t.bench != null && t.last10 <= t.bench;
      return `<tr class="${f ? "focus" : ""}"><td>${esc(t.name)}</td><td>${num(t.me, 2)}</td><td>${t.bench == null ? "–" : num(t.bench, 2)}</td>
        <td class="${ok ? "good-text" : t.bench != null && t.last10 > t.me ? "bad-text" : ""}">${num(t.last10, 2)}${ok ? " ✓" : ""}</td>
        <td><button type="button" class="${f ? "" : "quiet"}" data-train="${t.id}">Üben</button></td></tr>`;
    }).join("")}</table><p class="dim">Fehler pro Partie. „Ziel“ = so oft machen Spieler auf ${G.target} diesen Fehler. ✓ = in deinen letzten 10 Partien schon auf Ziel-Niveau.</p></div>`;
    // Die 3 wichtigsten Fehler mit Tipp
    if (G.focus.length) {
      const save = G.focus.reduce((s, id) => s + Math.max(0, T[id].gap), 0);
      h += `<div class="weak"><h3>Deine ${G.focus.length === 1 ? "wichtigste Baustelle" : `${G.focus.length} wichtigsten Baustellen`}</h3>
        <p>Wenn du diese Fehler auf Ziel-Niveau senkst, sind das etwa <b>${num(save, 1)} Fehler weniger pro Partie</b>. Genau das bringt die Punkte.</p>
        ${G.focus.map((id, i) => {
          const t = T[id], trend = t.older != null && t.newer != null && Math.abs(t.newer - t.older) > .15 * Math.max(t.older, .1)
            ? `<span class="${t.newer < t.older ? "good-text" : "bad-text"}">${t.newer < t.older ? "Wird besser" : "Zuletzt öfter"}: ${num(t.older, 2)} → ${num(t.newer, 2)}</span>` : "";
          return `<div class="goalfocus"><b>${i + 1}. ${esc(t.name)}</b> <span class="dim">${num(t.me, 2)} statt ${num(t.bench ?? 0, 2)} pro Partie</span> ${trend}<p class="dim">${esc(t.tip)}</p></div>`;
        }).join("")}</div>`;
    }
  }
  // Der Tagesplan steht auf der Startseite "Heute" (aus dem Lernkonto), hier nur der Verweis
  const gap = h;
  h = `<div class="weak"><h3>Heute</h3><p>Dein Tagesplan (Wiederholungen, wichtigste Schwäche, Lektion, Aufgaben) steht jetzt auf der Startseite „Heute“. Er kommt aus deinem Lernkonto.</p>
    <div class="actions"><button type="button" id="g-today">Zum Tagesplan</button></div></div>`;
  $("#panel").innerHTML = head + h + gap + ratingChart;   // Tagesplan oben, dann Vergleich, dann Verlauf
  $("#panel").scrollTop = top;
  if ($("#g-edit")) $("#g-edit").onclick = () => { o.edit = true; goalPanel(); };
  if ($("#g-save")) $("#g-save").onclick = () => {
    // "1.000", "1000 Elo" usw. akzeptieren; ein ungültiges Zahlenfeld liefert value "" -> Hinweis statt nichts
    const raw = String($("#g-target").value || $("#g-target").getAttribute("value") || "").replace(/[^0-9]/g, "");
    const t = Math.round(+raw / 50) * 50;
    if (!(t >= 400 && t <= 3000)) { $("#g-msg").textContent = "Bitte eine Zahl zwischen 400 und 3000 eingeben, z. B. 1000."; $("#g-target").focus(); return; }
    $("#g-save").disabled = true; $("#g-save").textContent = "Wird gespeichert ...";
    try { saveGoal(t, $("#g-tc").value); } catch (e) { console.error(e); $("#g-msg").textContent = "Speichern hat nicht geklappt: " + (e.message || e); $("#g-save").disabled = false; }
  };
  if ($("#g-target")) $("#g-target").onkeydown = e => { if (e.key === "Enter") $("#g-save").click(); };
  if ($("#g-tc")) $("#g-tc").onchange = e => { o.tc = e.target.value; goalData = null; loadGoal(); };
  document.querySelectorAll("#panel [data-train]").forEach(b => b.onclick = () => { trainTheme = b.dataset.train; openPuzzle(); });
  if ($("#g-today")) $("#g-today").onclick = () => setView("today");
  bindMore();
}

