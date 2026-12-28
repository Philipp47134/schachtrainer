"use strict";
// Merksätze: ein Hauptfehler pro Partie in eigenen Worten, spätere Abfrage, gezieltes Motiv-Training, Checkliste vor dem Zug.
// Regeln in js/merksatz.js, Speicher in js/backend.js (rule_*).
// Normales Skript (kein Modul): alle Dateien unter js/ui/ und app.js teilen sich die globalen Namen.

// ---------- Partieanalyse: der Hauptfehler dieser Partie ----------
let ruleDraft = null;   // { gid, text, theme }: angefangener Satz, übersteht ein Neuzeichnen (z. B. wenn die Nachanalyse fertig ist)
const ruleSample = { hang: "Vor jedem Abtausch prüfen, ob mein Läufer danach ungedeckt hängt.", king: "Bevor ich angreife, zuerst die Schachs des Gegners anschauen.",
  threat: "Nach jedem Gegnerzug zuerst fragen: Was will er schlagen?", fork: "Vor jedem Zug die Springerfelder des Gegners prüfen." };
function ruleInner(g) {
  const m = g.main, d = ruleDraft && ruleDraft.gid === g.id ? ruleDraft : null;
  const theme = d ? d.theme : g.rule ? g.rule.theme : m.themes.length ? m.themes[0].id : "";
  const name = m.themes.length ? m.themes.map(t => t.name).join(", ") : "";
  let h = `<h3>Dein Hauptfehler: Zug ${Math.ceil(m.ply / 2)}, ${esc(m.san)}</h3>`;
  if (g.rule && !d) return h + `<p class="rule-text">„${esc(g.rule.text)}“</p>
    <p class="dim">Gespeichert${g.rule.n > 1 ? `, gilt schon für ${g.rule.n} Partien` : ""}. Mehr musst du dir aus dieser Partie nicht merken. Ab morgen fragt „Heute“ den Satz ab.</p>
    <div class="actions"><button type="button" class="primary" data-rule-done>Fertig, zur Partienliste</button><button type="button" data-rule-go>Zum Zug</button><button type="button" class="quiet" data-rule-edit>Ändern</button></div>`;
  h += `<p class="dim">Nur dieser eine zählt. ${name ? `Muster: ${esc(name)}. ` : ""}Welche Regel hätte ihn verhindert?</p>`;
  if (!g.rule && m.same.length) h += `<div class="whyr"><span class="dim">Derselbe Fehler wie früher? Dann passt vielleicht dein alter Satz:</span>${m.same.map(r => `<button type="button" class="chip" data-rule-same="${esc(r.id)}">${esc(r.text)} (${r.n}×)</button>`).join("")}</div>`;
  if (m.themes.length > 1) h += `<div class="whyr"><span class="dim">Worum ging es vor allem?</span>${m.themes.map(t => `<button type="button" class="chip" data-rule-theme="${t.id}" aria-pressed="${t.id === theme}">${esc(t.name)}</button>`).join("")}</div>`;
  return h + `<textarea id="rule-text" rows="2" maxlength="200" aria-label="Dein Merksatz" placeholder="In eigenen Worten, z. B.: ${esc(ruleSample[theme] || ruleSample.hang)}">${esc(d ? d.text : g.rule ? g.rule.text : "")}</textarea>
    <p class="bad-text" id="rule-err" role="alert" hidden></p>
    ${g.rule && g.rule.n > 1 ? `<p class="dim">Der Satz gilt für ${g.rule.n} Partien und ändert sich überall.</p>` : ""}
    <div class="actions"><button type="button" class="primary" data-rule-save>Merksatz speichern</button><button type="button" data-rule-go>Zum Zug</button>${g.rule ? '<button type="button" class="quiet" data-rule-cancel>Abbrechen</button>' : ""}</div>`;
}
const ruleBox = g => g && g.main ? `<div class="why rulebox" id="rule">${ruleInner(g)}</div>` : "";
function bindRule(g, jump) {
  const box = $("#rule");
  if (!box) return;
  const on = (sel, f) => box.querySelectorAll(sel).forEach(b => b.onclick = () => f(b));
  const redraw = () => { if (!box.isConnected) return; box.innerHTML = ruleInner(g); bindRule(g, jump); };
  const ta = $("#rule-text"), cur = [...box.querySelectorAll("[data-rule-theme]")].find(b => b.getAttribute("aria-pressed") === "true");
  const theme = cur ? cur.dataset.ruleTheme : ruleDraft && ruleDraft.gid === g.id ? ruleDraft.theme : g.rule ? g.rule.theme : g.main.themes.length ? g.main.themes[0].id : "";
  const send = async (path, body) => {
    box.querySelectorAll("button").forEach(b => b.disabled = true);
    try { Object.assign(g, await api(path, { id: g.id, ...body })); ruleDraft = null; redraw(); }
    catch (e) {
      box.querySelectorAll("button").forEach(b => b.disabled = false);
      const p = $("#rule-err");
      if (p) { p.textContent = e.message || String(e); p.hidden = false; }
    }
  };
  if (ta) {
    ta.oninput = () => { ruleDraft = { gid: g.id, text: ta.value, theme }; };
    ta.onkeydown = e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send("rule_save", { text: ta.value, theme }); } };
  }
  on("[data-rule-save]", () => send("rule_save", { text: ta.value, theme }));
  on("[data-rule-same]", b => send("rule_same", { rule: b.dataset.ruleSame }));
  on("[data-rule-theme]", b => { ruleDraft = { gid: g.id, text: ta.value, theme: b.dataset.ruleTheme }; redraw(); });
  on("[data-rule-edit]", () => { ruleDraft = { gid: g.id, text: g.rule.text, theme: g.rule.theme }; redraw(); $("#rule-text").focus(); });
  on("[data-rule-cancel]", () => { ruleDraft = null; redraw(); });
  on("[data-rule-done]", () => setView("games"));
  on("[data-rule-go]", () => jump ? jump() : openGame(g.id, g.main.ply));
}

// ---------- Üben → Merksätze: Liste und Abfrage ----------
let rulesData = null, ruleQuiz = null;   // ruleQuiz: { list, i, shown, known }
async function loadRules() {
  try { rulesData = await api("rules"); } catch (e) { console.error("Merksätze", e); if (view === "rules") $("#panel").innerHTML = `<p>${OFFLINE}</p>`; return; }
  if (view === "rules" && !ruleQuiz) rulesPanel();
}
// Rätsel mit neuen, fremden Stellungen zum selben Motiv (Themen von lichess.org/training/themes); ohne passendes Thema kein Link
const LICHESS_THEME = { fork: "fork", myfork: "fork", hang: "hangingPiece", free: "hangingPiece", pin: "pin", mypin: "pin", mymate: "mate", king: "exposedKing",
  threat: "defensiveMove", recap: "intermezzo", opening: "opening", endgame: "endgame" };
const lichessLink = t => LICHESS_THEME[t] ? `<a class="lilink" href="https://lichess.org/training/${LICHESS_THEME[t]}" target="_blank" rel="noopener">Neue Stellungen auf Lichess (gratis)</a>` : "";
function rulesPanel() {
  const { list, top } = rulesData, due = list.filter(r => r.due), scroll = $("#panel").scrollTop;
  let h = `<h2>Deine Merksätze</h2><p class="dim">Ein Satz pro Partie, in deinen Worten. Hier siehst du, ob er wirkt.</p>`;
  if (!list.length) h += `<p>Noch keiner da. Öffne eine ausgewertete Partie: Unter „Warum verloren?“ bzw. „Warum Patzer?“ steht dein Hauptfehler, dort schreibst du den Satz dazu.</p><div class="actions"><button type="button" class="primary" id="r-games">Zu den Partien</button></div>`;
  else h += `<div class="actions"><button type="button" class="primary" id="r-ask">${due.length ? `${due.length} fällige abfragen` : "Alle abfragen"}</button></div>`;
  if (top) h += `<div class="weak"><h3>Dein häufigstes Muster: ${esc(top.name)}</h3><p>${top.n === 1 ? "Hauptfehler in 1 Partie" : `Hauptfehler in ${top.n} Partien`}. Übe jetzt nur dieses Motiv, bis es sitzt.</p>
    <div class="actions"><button type="button" data-motif="${top.theme}" data-name="${esc(top.name)}">10 Minuten gezielt üben</button>${lichessLink(top.theme)}</div></div>`;
  h += list.map(r => `<div class="weak rule"><p class="rule-text">„${esc(r.text)}“</p>
    <p class="dim">${esc(r.name)} · Hauptfehler in ${r.n} ${r.n === 1 ? "Partie" : "Partien"} · nächste Abfrage ${r.due ? "heute" : "am " + fmtDate(r.next)}</p>
    ${r.theme && r.since.n ? `<p class="${r.since.hits * 2 > r.since.n ? "bad-text" : r.since.hits ? "" : "good-text"}">Seit dem ${fmtDate(r.t0)}: Muster in ${r.since.hits} von ${r.since.n} Partien wieder passiert.</p>` : ""}
    <div class="actions">${r.pos ? `<button type="button" class="quiet" data-ex="${esc(r.pos.gid)}" data-at="${r.pos.ply}">Partie ansehen</button>` : ""}${r.theme ? `<button type="button" class="quiet" data-motif="${r.theme}" data-name="${esc(r.name)}">Dazu üben</button>` : ""}<button type="button" class="quiet" data-rdel="${esc(r.id)}">Löschen</button></div></div>`).join("");
  $("#panel").innerHTML = h;
  $("#panel").scrollTop = scroll;
  if ($("#r-games")) $("#r-games").onclick = () => setView("games");
  if ($("#r-ask")) $("#r-ask").onclick = () => startRuleQuiz(due.length ? due : list);
  document.querySelectorAll("#panel [data-motif]").forEach(b => b.onclick = () => startMotif(b.dataset.motif, b.dataset.name));
  document.querySelectorAll("#panel [data-ex]").forEach(b => b.onclick = () => openGame(b.dataset.ex, +b.dataset.at));
  document.querySelectorAll("#panel [data-rdel]").forEach(b => b.onclick = async () => {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = "Wirklich löschen?"; return; }
    try { await api("rule_del", { rule: b.dataset.rdel }); } catch (e) { console.error("Merksatz löschen", e); }
    loadRules();
  });
}
// Aus „Heute“: gleich mit den fälligen anfangen
async function openRuleQuiz() {
  setView("rules");
  await loadRules();
  const due = rulesData ? rulesData.list.filter(r => r.due) : [];
  if (view === "rules" && due.length) startRuleQuiz(due.slice(0, 5));
}
function startRuleQuiz(list) { ruleQuiz = { list, i: 0, shown: false, known: 0 }; ruleQuizShow(); }
function endRuleQuiz() { ruleQuiz = null; $("main").classList.add("noboard"); loadRules(); }
async function ruleQuizShow() {
  const Q = ruleQuiz, r = Q.list[Q.i], p = r.pos;
  let pos = null;
  if (p) try { pos = await api("position", { moves: p.moves }); } catch { /* dann ohne Brett */ }
  if (ruleQuiz !== Q || view !== "rules" || Q.list[Q.i] !== r) return;
  $("main").classList.toggle("noboard", !pos);
  if (pos) {
    board.flip = p.color === "b";
    Object.assign(board, { fen: pos.fen, last: p.moves.at(-1) || null, check: pos.check ? pos.turn : null, side: null, legal: [], dots: null, sel: null, mark: null, arrow: Q.shown ? p.best : null, bad: Q.shown ? p.uci : null });
    draw();
  }
  $("#panel").innerHTML = `<p class="dim">Merksatz ${Q.i + 1} von ${Q.list.length}</p><h2>Welche Regel hast du dir hier gemerkt?</h2>
    ${pos ? `<p class="dim">Deine Partie gegen ${esc(p.opponent)}, Zug ${Math.ceil(p.ply / 2)}. Hier kam dein Hauptfehler.</p>` : ""}
    ${Q.shown ? `<p class="rule-text">„${esc(r.text)}“</p><p class="dim">Muster: ${esc(r.name)}.${p ? ` Gespielt: ${esc(p.san)}.${p.best_san ? ` Besser: ${esc(p.best_san)}.` : ""}` : ""}</p><p>Wusstest du die Regel?</p>
      <div class="actions"><button type="button" class="primary" data-rate="1">Gewusst</button><button type="button" data-rate="0">Nicht gewusst</button></div>`
      : `<p>Sag sie dir laut oder im Kopf vor. Erst dann aufdecken.</p><div class="actions"><button type="button" class="primary" id="q-show">Aufdecken</button><button type="button" class="quiet" id="q-stop">Beenden</button></div>`}`;
  if ($("#q-show")) $("#q-show").onclick = () => { Q.shown = true; ruleQuizShow(); };
  if ($("#q-stop")) $("#q-stop").onclick = endRuleQuiz;
  document.querySelectorAll("#panel [data-rate]").forEach(b => b.onclick = async () => {
    const ok = b.dataset.rate === "1";
    document.querySelectorAll("#panel [data-rate]").forEach(x => x.disabled = true);
    try { await api("rule_rate", { rule: r.id, ok }); } catch (e) { console.error("Merksatz bewerten", e); }
    if (ruleQuiz !== Q || view !== "rules") return;
    if (ok) Q.known++;
    Q.i++; Q.shown = false;
    Q.i < Q.list.length ? ruleQuizShow() : ruleQuizEnd(Q, r);
  });
}
function ruleQuizEnd(Q, last) {
  $("main").classList.add("noboard");
  const r = Q.list.find(x => x.theme) || last;
  $("#panel").innerHTML = `<h2>${Q.known} von ${Q.list.length} gewusst</h2><p>${r.theme ? `Wende es gleich an: Aufgaben zu „${esc(r.name)}“ aus deinen Partien.` : "Morgen geht es weiter."}</p>
    <div class="actions">${r.theme ? `<button type="button" class="primary" id="q-train">10 Minuten gezielt üben</button>` : ""}<button type="button" id="q-today">Zum Tagesplan</button><button type="button" class="quiet" id="q-list">Alle Merksätze</button></div>`;
  if ($("#q-train")) $("#q-train").onclick = () => startMotif(r.theme, r.name);
  $("#q-today").onclick = () => setView("today");
  $("#q-list").onclick = endRuleQuiz;
}

// ---------- Motiv-Training: 10 Minuten nur ein Thema ----------
const MOTIF_MS = 10 * 60 * 1000;
let motif = null;   // { theme, name, end, n, ok }
function startMotif(theme, name) {
  motif = { theme, name, end: Date.now() + MOTIF_MS, n: 0, ok: 0 };
  trainTheme = theme;
  openPuzzle();
}
const motifLeft = () => { const s = Math.max(0, Math.ceil((motif.end - Date.now()) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const motifLine = () => motif ? `<p class="motif"><b>${esc(motif.name)}</b> · noch <span id="motif-left">${motifLeft()}</span> · ${motif.ok} von ${motif.n} richtig</p>` : "";
setInterval(() => { if (motif && $("#motif-left")) $("#motif-left").textContent = motifLeft(); }, 1000);
// Runde zu Ende (Zeit um oder keine Aufgabe mehr): Ergebnis statt der nächsten Aufgabe
function motifEnd(empty) {
  const m = motif;
  motif = null; puzzle = null;
  $("main").classList.add("noboard");
  $("#panel").innerHTML = `<h2>${empty ? "Alle Aufgaben zu diesem Motiv gelöst" : "Zeit um, gut gemacht"}</h2><p>${esc(m.name)}: ${m.ok} von ${m.n} richtig.</p>
    <p class="dim">${empty ? "Aus deinen Partien gibt es gerade keine weitere. " : ""}${LICHESS_THEME[m.theme] ? "Mit fremden Stellungen prüfst du, ob du das Muster wirklich erkennst." : ""}</p>
    <div class="actions"><button type="button" class="primary" id="m-today">Zum Tagesplan</button>${empty ? "" : '<button type="button" id="m-again">Nochmal 10 Minuten</button>'}${lichessLink(m.theme)}</div>`;
  $("#m-today").onclick = () => setView("today");
  if ($("#m-again")) $("#m-again").onclick = () => startMotif(m.theme, m.name);
}

// ---------- Checkliste vor dem Zug (Spielen gegen den Bot) ----------
const CHECKLIST = ["Was droht mein Gegner?", "Welche Schachs, Schlagzüge und Angriffe habe ich?", "Steht meine Figur auf dem Zielfeld sicher?"];
setup.check = localStorage.getItem("checkOn") !== "0";
const setCheck = on => { setup.check = on; localStorage.setItem("checkOn", on ? "1" : "0"); };
const checkBox = p => setup.check ? `<div class="checklist"><b>Vor jedem Zug</b><ol>${CHECKLIST.map(q => `<li>${q}</li>`).join("")}</ol>${p.rule ? `<p>Dein Merksatz: „${esc(p.rule)}“</p>` : ""}</div>` : "";
// Merksatz zum häufigsten Muster in der Partie zeigen
async function loadPlayRule(p) {
  try { const d = await api("rules"), r = d.list.find(x => d.top && x.theme === d.top.theme) || d.list[0]; if (r) { p.rule = r.text; if (play === p) refresh(); } } catch { /* nur eine Erinnerung */ }
}
