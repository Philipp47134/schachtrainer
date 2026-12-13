"use strict";
// Schwächen, Lernkonto je Thema, Taktiken, Gewinn verspielt.
// Normales Skript (kein Modul): alle Dateien unter js/ui/ und app.js teilen sich die globalen Namen.
// Ladereihenfolge steht in js/main.js (UI_FILES).
// ---------- Schwaechen ----------
async function loadProfile() {
  if (!profile) $("#panel").innerHTML = "<h2>Schwächen</h2><p>Deine Partien werden ausgewertet.</p>";
  try { [profile, collapseData, whyStats, konto] = await Promise.all([api("profile"), api("collapse"), api("why_stats"), api("konto").catch(e => { console.error("Lernkonto", e); return null; })]); } catch { if (view === "weak") $("#panel").innerHTML = `<p>${OFFLINE}</p>`; return; }
  if (view === "weak") (weakSub === "collapse" ? collapsePanel : weakSub === "tactics" ? () => tacticsPanel(true) : weakSub === "konto" ? kontoPanel : weakPanel)();
}
function weakPanel() {
  const p = profile, pct = ([n, b]) => n ? Math.round(b / n * 100) + " %" : "–", top = $("#panel").scrollTop;
  const max = Math.max(.1, ...p.themes.map(t => Math.max(t.me, t.opp)));
  const bar = (l, v, c) => `<span>${l}</span><div class="${c}" style="width:${v / max * 100}%"></div><span>${num(v, 2)}</span>`;
  let h = `<h2>Deine Schwächen aus ${p.games} Partien</h2>
    <p class="dim">Fehler pro Partie, ohne Bullet. Oben steht, was dich am meisten Gewinnchancen kostet. Ein Fehler kann bei mehreren Themen zählen.${p.games < 30 ? " Unter 30 Partien ist das noch ungenau." : ""}</p>`;
  h += kontoCard();
  const c = collapseData;
  if (c && c.winning) h += `<div class="weak"><h3>Gewinnstellung verspielt</h3><p>In ${c.winning} Partien standest du klar auf Gewinn. ${c.thrown} davon hast du nicht gewonnen (${Math.round(c.thrown / c.winning * 100)} %). Deine Gegner: ${c.opp_winning ? Math.round(c.opp_thrown / c.opp_winning * 100) : 0} %.</p>
    <div class="actions" style="margin:8px 0 0"><button type="button" id="col-open">Details</button><button type="button" data-train="collapse"${c.turns ? "" : " disabled"}>Wendepunkte üben</button></div></div>`;
  if (whyStats && whyStats.n) h += `<div class="weak"><h3>Deine eigenen Gründe bei Niederlagen</h3><p class="dim">Was du nach verlorenen Partien beim Wendepunkt angeklickt hast (${whyStats.n} Partien).</p><table>${whyStats.list.filter(x => x.count).sort((a, b) => b.count - a.count).map(x => `<tr><td>${x.name}</td><td>${x.count}</td></tr>`).join("")}</table></div>`;
  h += `<div class="weak"><h3>Taktiken</h3><p>Wie oft du Matts, freie Figuren, Opfer, Gabeln, Fesselungen, gefangene Figuren und Abzüge findest und zulässt, im Vergleich zu deinen Gegnern.</p><div class="actions" style="margin:8px 0 0"><button type="button" id="tac-open">Details</button></div></div>`;
  if (p.open) h += `<div class="actions"><button type="button" id="more-ana"${lastStatus.queue ? " disabled" : ""}>${lastStatus.queue ? "Analyse läuft ..." : "50 weitere Partien auswerten"}</button></div>`;
  let ctx = false;
  for (const t of p.themes) {
    const s = t.tests, n = s.pass + s.fail;
    if (t.context && !ctx) { ctx = true; h += `<h2 style="margin-top:18px">Wann und wo du Fehler machst</h2>`; }
    h += `<div class="weak"><h3>${t.name}</h3><div class="cmp">${bar("Du", t.me, "me")}${bar("Gegner", t.opp, "")}</div>`;
    if (t.id === "king" && t.count >= 5) h += `<p>Bei ${Math.round(t.attack * 100)} % dieser Fehler warst du gerade selbst am Angreifen oder Schlagen.</p>`;
    if (t.recent != null && t.count >= 10 && Math.abs(t.recent - t.older) > .2 * t.older) h += `<p class="${t.recent < t.older ? "good-text" : "bad-text"}">Zuletzt ${t.recent < t.older ? "besser" : "schlechter"}: ${num(t.recent, 2)} statt ${num(t.older, 2)} pro Partie.</p>`;
    if (t.kinds && t.kinds.length) h += `<p>Welche: ${esc(t.kinds.map(x => `${x.tag} ${x.n}-mal`).join(", "))}.</p>`;
    if (n) h += `<p>Vom Bot getestet: ${s.pass} von ${n} gesehen.</p>`;
    h += `<p class="dim">${t.tip}</p>`;
    if (t.count) h += `<div class="actions" style="margin:8px 0 0"><button type="button" data-train="${t.id}">Dazu üben</button>${t.examples.slice(0, 2).map((e, i) => `<button type="button" class="quiet" data-ex="${esc(e.id)}" data-at="${e.ply}">Beispiel ${i + 1}</button>`).join("")}</div>`;
    h += "</div>";
  }
  h += `<div class="weak"><h3>Wann passieren die Fehler?</h3><table><tr><th>Phase</th><th>Fehler pro Zug</th></tr><tr><td>Eröffnung</td><td>${pct(p.phases.open)}</td></tr><tr><td>Mittelspiel</td><td>${pct(p.phases.mid)}</td></tr><tr><td>Endspiel</td><td>${pct(p.phases.end)}</td></tr></table>
    <table><tr><th>Tempo in Rapid, ab Zug 9</th><th>Fehler pro Zug</th></tr><tr><td>Bis 3 Sekunden überlegt</td><td>${pct(p.speed.fast)}</td></tr><tr><td>Länger überlegt</td><td>${pct(p.speed.slow)}</td></tr></table></div>`;
  $("#panel").innerHTML = h;
  $("#panel").scrollTop = top;
  if ($("#more-ana")) $("#more-ana").onclick = async () => { $("#more-ana").disabled = true; await api("more", { n: 50 }).catch(() => {}); poll(); };
  if ($("#col-open")) $("#col-open").onclick = () => { weakSub = "collapse"; $("#panel").scrollTop = 0; collapsePanel(); };
  if ($("#tac-open")) $("#tac-open").onclick = () => { weakSub = "tactics"; $("#panel").scrollTop = 0; tacticsPanel(true); };
  bindKonto();
  document.querySelectorAll("[data-train]").forEach(b => b.onclick = () => { trainTheme = b.dataset.train; openPuzzle(); });
  document.querySelectorAll("[data-ex]").forEach(b => b.onclick = () => openGame(b.dataset.ex, +b.dataset.at));
}

// ---------- Lernkonto je Thema ----------
const LEVEL = { schwach: ["Schwäche", "lv-bad"], unsicher: ["Unsicher", "lv-mid"], gefestigt: ["Gefestigt", "lv-good"], unbekannt: ["Zu wenig Daten", "lv-none"] };
const TREND = { 1: ['<span class="good-text" title="besser geworden">▲</span>'], "-1": ['<span class="bad-text" title="schlechter geworden">▼</span>'], 0: [""] };
function kontoRow(t) {
  const [lv, cls] = LEVEL[t.level];
  const tag = t.recurring ? '<b class="rec">wiederkehrend</b>' : t.once ? '<span class="dim">einmaliger Fehler</span>' : "";
  return `<button type="button" class="krow" data-konto="${t.id}"><span class="kname">${esc(t.name)} ${TREND[t.trend][0]}<small>${tag}</small></span>
    <span class="kbar"><i class="${cls}" style="width:${t.score == null ? 0 : t.score}%"></i></span><span class="kval">${t.score == null ? "–" : t.score}</span><span class="klv ${cls}">${lv}</span></button>`;
}
function kontoCard() {
  if (!konto) return "";
  const list = konto.themes.filter(t => t.score != null).slice(0, 5);
  if (!list.length) return `<div class="weak"><h3>Lernkonto</h3><p class="dim">Noch zu wenig ausgewertete Partien. Ab 5 Partien steht hier, wie sicher du jedes Thema beherrschst.</p></div>`;
  return `<div class="weak"><h3>Lernkonto: deine wichtigsten Baustellen</h3><p class="dim">Beherrschung 0–100 aus Partien, Aufgaben und Bot-Tests. „Wiederkehrend“ heißt: passiert immer wieder, nicht nur einmal.</p>
    <div class="klist">${list.map(kontoRow).join("")}</div><div class="actions" style="margin:8px 0 0"><button type="button" id="konto-open">Ganzes Lernkonto</button></div></div>`;
}
function bindKonto() {
  if ($("#konto-open")) $("#konto-open").onclick = () => { weakSub = "konto"; kontoTheme = ""; $("#panel").scrollTop = 0; kontoPanel(); };
  document.querySelectorAll("[data-konto]").forEach(b => b.onclick = () => { weakSub = "konto"; kontoTheme = b.dataset.konto; $("#panel").scrollTop = 0; kontoPanel(); });
}
function kontoPanel() {
  if (!konto) { $("#panel").innerHTML = `<h2>Lernkonto</h2><p>Das Lernkonto konnte nicht berechnet werden. Lade die App neu (am PC Strg+F5).</p><div class="actions"><button type="button" id="k-back">Zurück</button></div>`; $("#k-back").onclick = () => { weakSub = ""; weakPanel(); }; return; }
  if (kontoTheme) return kontoDetail(konto.themes.find(t => t.id === kontoTheme));
  const known = konto.themes.filter(t => t.score != null), unk = konto.themes.filter(t => t.score == null);
  const n = k => known.filter(t => t.level === k).length;
  let h = `<h2>Lernkonto je Thema</h2><div class="actions"><button type="button" id="k-back">Zurück</button></div>
    <p class="dim">Aus ${konto.games} ausgewerteten Partien (ohne Bullet), deinen Aufgaben, Bot-Tests, Lektionen und Konvertieren-Übungen. Klick auf ein Thema zeigt Verlauf, Wirkung deines Trainings und Tipps aus deinen eigenen Fehlern.</p>
    <div class="tiles"><div class="tile"><span>Schwächen</span><b>${n("schwach")}</b><span>davon wiederkehrend: ${known.filter(t => t.level === "schwach" && t.recurring).length}</span></div>
    <div class="tile"><span>Unsicher</span><b>${n("unsicher")}</b></div><div class="tile"><span>Gefestigt</span><b>${n("gefestigt")}</b></div></div>
    <div class="klist">${known.map(kontoRow).join("")}</div>`;
  if (unk.length) h += `<h3 style="margin-top:14px">Noch zu wenig Daten</h3><div class="klist">${unk.map(kontoRow).join("")}</div>`;
  h += `<p class="dim">So wird gerechnet: Partien zählen 60 % (in wie vielen der letzten 20 Partien das Thema als Fehler vorkam), Aufgaben 25 % (letzte 20 Versuche), Bot-Tests 15 %. Unter 50 Schwäche, ab 75 gefestigt. Wiederkehrend: in 3 der letzten 20 oder 2 der letzten 10 Partien.</p>`;
  $("#panel").innerHTML = h;
  $("#k-back").onclick = () => { weakSub = ""; $("#panel").scrollTop = 0; weakPanel(); };
  bindKonto();
}
function kontoDetail(t) {
  if (!t) { kontoTheme = ""; return kontoPanel(); }
  const s = t.sources, [lv, cls] = LEVEL[t.level], g = s.games;
  const src = [];
  src.push(`<tr><td>${g.winning ? "Partien mit Gewinnstellung" : "Eigene Partien"}</td><td>${g.window ? `${g.winning ? "nicht gewonnen" : "Fehler"} in ${g.hits} von ${g.window}` : "–"}</td><td>${g.score ?? "–"}</td></tr>`);
  src.push(`<tr><td>${s.puzzles.conv ? "Konvertieren-Übungen" : "Aufgaben"}</td><td>${s.puzzles.recent ? `${s.puzzles.ok} von ${s.puzzles.recent} ${s.puzzles.conv ? "gewonnen" : "richtig"}` : "noch keine"}</td><td>${s.puzzles.score ?? "–"}</td></tr>`);
  if (!s.puzzles.conv) src.push(`<tr><td>Bot-Tests</td><td>${s.tests.n ? `${s.tests.pass} von ${s.tests.n} gesehen` : "noch keine"}</td><td>${s.tests.score ?? "–"}</td></tr>`);
  src.push(`<tr><td>Lektionen</td><td colspan="2">${s.lessons.length ? s.lessons.map(l => esc(l.title) + (l.ts ? ` (${fmtDate(l.ts)})` : "")).join(", ") : "keine erledigt"}</td></tr>`);
  if (s.reasons) src.push(`<tr><td>Eigene Gründe</td><td colspan="2">${s.reasons} Niederlagen mit diesem Fehler begründet</td></tr>`);
  if (s.convErrors) src.push(`<tr><td>Fehler beim Verwerten</td><td colspan="2">${s.convErrors} aus Übungen gespeichert</td></tr>`);
  const kind = t.recurring ? `<p class="bad-text">Wiederkehrende Schwäche: kam in ${g.hits} der letzten ${g.window} Partien vor.</p>`
    : t.once ? `<p>Einmaliger Fehler: nur in 1 der letzten ${g.window} Partien. Kein Grund zur Sorge, solange es so bleibt.</p>`
    : g.window && !g.hits ? `<p class="good-text">In den letzten ${g.window} Partien kein Fehler zu diesem Thema.</p>` : "";
  const trend = t.trend === 1 ? '<p class="good-text">Trend: besser als in den 10 Partien davor.</p>' : t.trend === -1 ? '<p class="bad-text">Trend: schlechter als in den 10 Partien davor.</p>' : "";
  const blocks = t.blocks.length ? `<table><tr><th>Block</th><th>Training</th><th>Fehler pro Partie vorher → nachher</th></tr>${t.blocks.slice(-5).reverse().map(b => `<tr><td>${fmtDate(b.start)}${b.end - b.start > DAY_S ? "–" + fmtDate(b.end) : ""}</td>
      <td>${[b.puzzles ? `${b.puzzles} ${s.puzzles.conv ? "Übungen" : "Aufgaben"}` : "", b.lessons ? `${b.lessons} Lektion` : "", b.tests ? `${b.tests} Bot-Tests` : ""].filter(Boolean).join(", ")}</td>
      <td>${b.before == null ? "–" : num(b.before, 2)} → ${b.after == null ? "–" : num(b.after, 2)}<br><small class="${b.verdict === "weniger Fehler" ? "good-text" : b.verdict === "mehr Fehler" ? "bad-text" : "dim"}">${b.verdict}</small></td></tr>`).join("")}</table>`
    : `<p class="dim">Noch kein Trainingsblock. Ein Block sind mindestens 8 Aufgaben (oder eine Lektion oder 2 Bot-Tests) zu diesem Thema innerhalb weniger Tage. Danach vergleicht das Lernkonto deine Fehler in 10 Partien davor und danach.</p>`;
  const tips = t.tips.map(x => `<li>${esc(x.text)}${x.gid ? ` <button type="button" class="quiet" data-ex="${esc(x.gid)}" data-at="${x.ply}">Ansehen</button>` : ""}</li>`).join("");
  const train = t.id === "conv" ? `<button type="button" id="k-conv">Konvertieren üben</button>` : `<button type="button" data-train="${t.id}"${g.errors ? "" : " disabled"}>Dazu üben</button>`;
  const L = (window.LESSONS || []).find(x => x.weak.includes(t.id) || (t.id === "conv" && x.weak.includes("collapse")));
  $("#panel").innerHTML = `<h2>${esc(t.name)}</h2><div class="actions"><button type="button" id="k-back">Zurück</button>${train}${L ? `<button type="button" class="quiet" data-lesson="${L.id}">Lektion: ${esc(L.title)}</button>` : ""}</div>
    <div class="tiles"><div class="tile"><span>Beherrschung</span><b>${t.score ?? "–"}</b><span class="${cls}">${lv}</span></div><div class="tile"><span>Belege</span><b>${t.evidence}</b><span>Fehler, Aufgaben, Tests</span></div></div>
    ${kind}${trend}
    <div class="weak"><h3>Tipps aus deinen eigenen Partien</h3>${tips ? `<ul class="ktips">${tips}</ul>` : ""}<p class="dim">${esc(t.tip)}</p></div>
    ${opTable(t.openings)}
    <div class="weak"><h3>Verlauf</h3><p class="dim">Beherrschung aus Partien, je 10 Partien zusammengefasst.</p>${t.history.length >= 2 ? chart([{ color: "#e0b252", pts: t.history }], { yMin: 0, yMax: 100, label: "Verlauf der Beherrschung" }) : '<p class="dim">Ab 15 ausgewerteten Partien gibt es hier einen Verlauf.</p>'}</div>
    <div class="weak"><h3>Wirkt dein Training?</h3>${blocks}</div>
    <div class="weak"><h3>Woher die Zahl kommt</h3><table><tr><th>Quelle</th><th>Stand</th><th>Wert</th></tr>${src.join("")}</table></div>`;
  $("#k-back").onclick = () => { kontoTheme = ""; $("#panel").scrollTop = 0; kontoPanel(); };
  if ($("#k-conv")) $("#k-conv").onclick = () => openConv();
  document.querySelectorAll("#panel [data-lesson]").forEach(b => b.onclick = () => { setView("learn"); openLesson(b.dataset.lesson); });
  document.querySelectorAll("#panel [data-train]").forEach(b => b.onclick = () => { trainTheme = b.dataset.train; openPuzzle(); });
  document.querySelectorAll("#panel [data-ex]").forEach(b => b.onclick = () => openGame(b.dataset.ex, +b.dataset.at));
  if ($("#k-open")) $("#k-open").onclick = () => setView("open");
}
// I7: eigene Eroeffnungsfehler je Eroeffnung (nur beim Thema "Fehler in der Eroeffnung")
function opTable(list) {
  if (!list || !list.length) return "";
  const rows = list.map(o => `<tr><td>${esc(o.family)}</td><td>${o.color === "w" ? "Weiß" : "Schwarz"}</td><td>${o.errs} in ${o.games}</td>
    <td>${num(o.perGame, 1)}</td><td>${o.repeated ? `${o.repeated}×` : "–"}</td></tr>`).join("");
  return `<div class="weak"><h3>Fehler je Eröffnung</h3><p class="dim">Deine Fehler bis Zug 12 in ausgewerteten chess.com-Partien (ohne Bullet). „Wiederholt“: wie viele Fehler du in dieser Eröffnung mindestens zweimal gleich gemacht hast.</p>
    <table class="kopen"><tr><th>Eröffnung</th><th>Farbe</th><th>Fehler in Partien</th><th>je Partie</th><th>Wiederholt</th></tr>${rows}</table>
    <div class="actions"><button type="button" class="quiet" id="k-open">Zur Eröffnungsstatistik</button></div></div>`;
}


// ---------- Taktiken wie chess.com Insights (TAKTIK-PATCH) ----------
let tacData = null, tacMode = "found", tacTc = "", tacOpen = "";
async function tacticsPanel(reload) {
  if (!tacData || reload) {
    if (!tacData) $("#panel").innerHTML = "<h2>Taktiken</h2><p>Deine Partien werden ausgewertet ...</p>";
    try { tacData = await api("tactics" + (tacTc ? "?tc=" + tacTc : "")); } catch { $("#panel").innerHTML = `<p>${OFFLINE}</p>`; return; }
    if (view !== "weak" || weakSub !== "tactics") return;
  }
  const d = tacData, top = $("#panel").scrollTop, pc = ([n, k]) => n ? Math.round(k / n * 100) : null;
  const per10 = n => d.games ? (n / d.games * 10).toFixed(1).replace(".", ",") : "–";
  // Note: Vergleich mit deinen Gegnern aus denselben Partien (wie "Peers" bei chess.com)
  const grade = (mine, theirs, n, lowGood) => {
    if (n < 8 || mine == null || theirs == null) return 0;
    const diff = lowGood ? theirs - mine : mine - theirs, rel = theirs ? diff / theirs : diff;
    return lowGood ? (rel >= .2 ? 4 : rel >= 0 ? 3 : rel >= -.2 ? 2 : 1) : (diff >= 8 ? 4 : diff >= 0 ? 3 : diff >= -8 ? 2 : 1);
  };
  const SYM = ["·", "!", "?", "✓", "★"], TIP = ["Zu wenig Fälle", "Deutlich schlechter als deine Gegner", "Etwas schlechter als deine Gegner", "So gut wie oder besser als deine Gegner", "Deutlich besser als deine Gegner"];
  const ex = (list, label) => list.map((e, i) => `<button type="button" class="quiet" data-ex="${esc(e.id)}" data-at="${e.ply}">${label} ${i + 1}</button>`).join("");
  let rows = "";
  for (const t of d.types) {
    let mine, theirs, n, g, a, b;
    if (tacMode === "found") {
      mine = pc(t.me); theirs = pc(t.opp); n = t.me[0]; g = grade(mine, theirs, Math.min(t.me[0], t.opp[0]));
      a = mine == null ? "–" : mine + " %"; b = theirs == null ? "–" : theirs + " %";
    } else {
      mine = t.allowed[0] / Math.max(1, d.games) * 10; theirs = t.opp_allowed[0] / Math.max(1, d.games) * 10; n = t.allowed[0] + t.opp_allowed[0];
      g = grade(mine, theirs, n, true); a = per10(t.allowed[0]); b = per10(t.opp_allowed[0]);
    }
    rows += `<tr class="r" data-t="${t.id}"><td>${esc(t.name)}</td><td><span class="grade g${g}" title="${TIP[g]}">${SYM[g]}</span></td><td class="v${g}">${a}</td><td>${b}</td><td>${tacOpen === t.id ? "▴" : "▾"}</td></tr>`;
    if (tacOpen === t.id) {
      let det = tacMode === "found"
        ? `Gelegenheiten: ${t.me[0]}, davon gefunden ${t.me[1]}, verpasst ${t.me[0] - t.me[1]}. Deine Gegner: ${t.opp[1]} von ${t.opp[0]} gefunden.`
        : `Du hast diese Taktik ${t.allowed[0]}-mal zugelassen (${per10(t.allowed[0])} pro 10 Partien). Deine Gegner haben davon ${t.allowed[1]} genutzt${t.allowed[0] ? ` (${pc(t.allowed)} %)` : ""}. Umgekehrt haben dir deine Gegner ${t.opp_allowed[0]}-mal so eine Chance gegeben, du hast ${t.opp_allowed[1]} genutzt.`;
      const btn = (tacMode === "found" ? ex(t.missed_ex, "Verpasst") + ex(t.found_ex, "Gefunden") : ex(t.allowed_ex, "Zugelassen"))
        + (t.train && tacMode === "found" ? `<button type="button" data-train="${t.train}">Dazu üben</button>` : "");
      rows += `<tr class="det"><td colspan="5">${det}<br>${esc(t.tip)}${btn ? `<div class="actions">${btn}</div>` : ""}</td></tr>`;
    }
  }
  const tcs = [["", "Alle"], ["rapid", "Rapid"], ["blitz", "Blitz"], ["daily", "Daily"]];
  $("#panel").innerHTML = `<h2>Taktiken</h2>
    <p class="dim">${d.games} ausgewertete Partien ohne Bullet. Verglichen wird mit deinen Gegnern in denselben Partien. Als Taktik zählt ein Zug, der Matt in höchstens 5 Zügen oder mindestens 2 Bauern Material gewinnt und klar besser ist als jeder andere Zug.${d.games < 100 ? " Unter 100 Partien ist das noch ungenau." : ""}</p>
    <div class="actions"><button type="button" id="tac-back">Zurück</button>${d.open ? `<button type="button" id="tac-more"${lastStatus.queue ? " disabled" : ""}>${lastStatus.queue ? "Analyse läuft ..." : "50 weitere Partien auswerten"}</button>` : ""}</div>
    <div><span class="seg">${tcs.map(([k, l]) => `<button type="button" data-tc="${k}" class="${tacTc === k ? "on" : ""}">${l}</button>`).join("")}</span>
    <span class="seg"><button type="button" data-mode="found" class="${tacMode === "found" ? "on" : ""}">Gefunden</button><button type="button" data-mode="allowed" class="${tacMode === "allowed" ? "on" : ""}">Zugelassen</button></span></div>
    <table class="tac"><tr><th>Taktik</th><th>Note</th><th>${tacMode === "found" ? "Du" : "Du lässt zu"}</th><th>${tacMode === "found" ? "Gegner" : "Gegner lassen zu"}</th><th></th></tr>${rows}</table>
    <p class="dim">${tacMode === "found" ? "Prozent: Wie oft die Taktik gefunden wurde, wenn sie auf dem Brett war." : "Zahl: Wie oft pro 10 Partien jemand dem anderen so eine Taktik geschenkt hat. Weniger ist besser."} Note: ★ deutlich besser als deine Gegner, ✓ gleich gut oder besser, ? etwas schlechter, ! deutlich schlechter, · zu wenig Fälle. Klick auf eine Zeile zeigt Beispiele.</p>`;
  $("#panel").scrollTop = top;
  $("#tac-back").onclick = () => { weakSub = ""; $("#panel").scrollTop = 0; weakPanel(); };
  if ($("#tac-more")) $("#tac-more").onclick = async () => { $("#tac-more").disabled = true; await api("more", { n: 50 }).catch(() => {}); poll(); };
  document.querySelectorAll("[data-tc]").forEach(b => b.onclick = () => { tacTc = b.dataset.tc; tacticsPanel(true); });
  document.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => { tacMode = b.dataset.mode; tacticsPanel(); });
  document.querySelectorAll(".tac tr.r").forEach(r => r.onclick = () => { tacOpen = tacOpen === r.dataset.t ? "" : r.dataset.t; tacticsPanel(); });
  document.querySelectorAll("[data-train]").forEach(b => b.onclick = () => { trainTheme = b.dataset.train; openPuzzle(); });
  document.querySelectorAll("[data-ex]").forEach(b => b.onclick = () => openGame(b.dataset.ex, +b.dataset.at));
}

// ---------- Gewinn verspielt ----------
function collapsePanel() {
  const c = collapseData, pc = (a, b) => b ? Math.round(a / b * 100) + " %" : "–", top = $("#panel").scrollTop;
  const rate = ([n, b]) => pc(b, n), clock = s => s == null ? "–" : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const rows = o => Object.entries(o).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v}</td></tr>`).join("");
  const med = a => a.length ? a[Math.floor(a.length / 2)] : 0;
  let h = `<h2>Gewinnstellung verspielt</h2>
    <p class="dim">Gezählt sind alle ausgewerteten Partien ohne Bullet (${c.games}). „Klar auf Gewinn“ heißt: Gewinnchance mindestens einmal über 75 %. Der Wendepunkt ist dein Zug, der danach aus noch guter Stellung (über 60 %) am meisten gekostet hat.${c.games < 100 ? " Unter 100 Partien ist das noch ungenau." : ""}</p>
    <div class="actions"><button type="button" class="primary" data-train="collapse"${c.turns ? "" : " disabled"}>Wendepunkte üben (${c.turns})</button><button type="button" id="col-back">Zurück</button>${c.open ? `<button type="button" id="col-more"${lastStatus.queue ? " disabled" : ""}>${lastStatus.queue ? "Analyse läuft ..." : "50 weitere Partien auswerten"}</button>` : ""}</div>
    <div class="weak"><h3>Wie oft?</h3><table><tr><th></th><th>Du</th><th>Gegner</th></tr>
    <tr><td>Klar auf Gewinn (über 75 %)</td><td>${c.winning}</td><td>${c.opp_winning}</td></tr>
    <tr><td>Davon nicht gewonnen</td><td>${c.thrown} (${pc(c.thrown, c.winning)})</td><td>${c.opp_thrown} (${pc(c.opp_thrown, c.opp_winning)})</td></tr>
    <tr><td>Völlig gewonnen (über 90 %)</td><td>${c.winning90}</td><td>${c.opp_winning90}</td></tr>
    <tr><td>Davon nicht gewonnen</td><td>${c.thrown90} (${pc(c.thrown90, c.winning90)})</td><td>${c.opp_thrown90} (${pc(c.opp_thrown90, c.opp_winning90)})</td></tr></table>
    <p>Von deinen ${c.thrown} verspielten Partien: ${c.lost} verloren, ${c.draw} remis.</p></div>
    <div class="weak"><h3>Nach Zeitformat</h3><table><tr><th>Format</th><th>Du verspielst</th><th>Gegner verspielen</th></tr>
    ${Object.entries(c.by_tc).filter(([, v]) => v.winning || v.opp_winning).map(([k, v]) => `<tr><td>${TC[k]}</td><td>${v.thrown} von ${v.winning} (${pc(v.thrown, v.winning)})</td><td>${v.opp_thrown} von ${v.opp_winning} (${pc(v.opp_thrown, v.opp_winning)})</td></tr>`).join("")}</table></div>`;
  if (c.turns) h += `<div class="weak"><h3>Der Wendepunkt</h3><table><tr><th>Phase</th><th>Partien</th></tr>${rows(c.phase)}</table>
    <table><tr><th>Fehlertyp</th><th>Partien</th></tr>${rows(c.tag)}</table>
    <p>Wenig Restzeit (unter 10 %): ${c.low_time} von ${c.with_clock}. In 3 Sekunden oder schneller gezogen: ${c.fast}. Angriffszug (Schach, Schlagen, Vorstoß): ${c.attack} von ${c.turns}.</p>
    <p>Bis zum Wendepunkt hattest du im Mittel ${med(c.lead_moves)} Züge lang klaren Vorteil.</p>
    <p>Ende der verspielten Partien: ${Object.entries(c.reasons).map(([k, v]) => `${esc(k)} ${v}`).join(", ")}.</p></div>
    <div class="weak"><h3>Fehlerquote pro Zug</h3><table><tr><th>Lage</th><th>Fehler pro Zug</th></tr>
    <tr><td>Du stehst auf Gewinn</td><td>${rate(c.err.winning)}</td></tr><tr><td>Ausgeglichen</td><td>${rate(c.err.even)}</td></tr>
    <tr><td>Auf Gewinn, Angriffszug</td><td>${rate(c.err.attack)}</td></tr><tr><td>Auf Gewinn, ruhiger Zug</td><td>${rate(c.err.quiet)}</td></tr>
    <tr><td>Auf Gewinn, wenig Restzeit</td><td>${rate(c.err.winning_low)}</td></tr></table></div>`;
  h += `<h2 style="margin-top:18px">Die Partien</h2>${c.list.map(g => {
    const d = new Date(g.t * 1000).toLocaleDateString("de-AT", { day: "numeric", month: "short", year: "2-digit" });
    return `<button type="button" class="row" data-ex="${esc(g.id)}" data-at="${g.ply || 0}"><i class="${g.res ? "draw" : "loss"}"></i>
      <span>${esc(g.opp)} <span class="dim">${TC[g.tc] || ""}, ${d}</span><small>${g.ply ? `Zug ${Math.ceil(g.ply / 2)}: ${esc(g.san)}, ${pc(g.before, 1)} → ${pc(g.after, 1)}, ${esc(g.tag || "Bessere Fortsetzung verpasst")}, ${g.phase}, Restzeit ${clock(g.clock)}${g.low ? " (knapp)" : ""}` : "Kein einzelner Wendepunkt"} · ${esc(g.reason)}</small></span>
      <span class="acc">${pc(g.peak, 1)}</span></button>`;
  }).join("")}`;
  $("#panel").innerHTML = h;
  $("#panel").scrollTop = top;
  $("#col-back").onclick = () => { weakSub = ""; $("#panel").scrollTop = 0; weakPanel(); };
  if ($("#col-more")) $("#col-more").onclick = async () => { $("#col-more").disabled = true; await api("more", { n: 50 }).catch(() => {}); poll(); };
  document.querySelectorAll("[data-train]").forEach(b => b.onclick = () => { trainTheme = b.dataset.train; openPuzzle(); });
  document.querySelectorAll("[data-ex]").forEach(b => b.onclick = () => openGame(b.dataset.ex, +b.dataset.at));
}

