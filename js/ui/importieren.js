"use strict";
// Partien importieren (PGN-Text, PGN-Datei, Lichess nach Benutzername) und als PGN speichern (Phase G3).
// Nichts passiert automatisch: Lichess wird nur nach Klick auf „Von Lichess holen“ abgefragt.
let importSide = "";
function downloadText(name, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/x-chess-pgn" }));
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function importResult(r) {
  const parts = [r.added === 1 ? "1 Partie importiert" : `${r.added} Partien importiert`];
  if (r.dup) parts.push(r.dup === 1 ? "1 war schon da" : `${r.dup} waren schon da`);
  const errs = (r.errors || []).map(e => `<li>${e.n ? `Partie ${e.n}: ` : ""}${esc(e.text)}</li>`).join("") + (r.more_errors ? `<li>… und ${r.more_errors} weitere</li>` : "");
  return `<p class="${r.added ? "good-text" : ""}">${parts.join(", ")}.${r.added ? " Stockfish analysiert eine Partie, sobald du sie öffnest." : ""}</p>${r.added || r.dup ? '<div class="actions"><button type="button" class="primary" data-showimp>Importierte Partien zeigen</button></div>' : ""}${errs ? `<p class="dim">Nicht übernommen:</p><ul class="dim">${errs}</ul>` : ""}`;
}
function importPanel() {
  const opt = (v, t) => `<option value="${v}"${v === importSide ? " selected" : ""}>${t}</option>`;
  const li = localStorage.getItem("lichessUser") || "";
  $("#panel").innerHTML = `<button type="button" class="quiet" id="imp-back">← Alle Partien</button>
    <h2 style="margin-top:12px">PGN einfügen</h2>
    <p class="dim">Eine oder mehrere Partien im PGN-Format, z. B. aus Lichess, einer Schach-Datenbank oder einem Buch. Varianten und Kommentare werden ignoriert. Partien, die nicht in der Grundstellung beginnen, werden nicht übernommen. Du kannst PGN-Dateien auch einfach ins App-Fenster ziehen.</p>
    <div class="syncform"><textarea id="imp-text" rows="8" spellcheck="false" placeholder='[White "…"]&#10;[Black "…"]&#10;&#10;1. e4 e5 2. Nf3 …'></textarea>
    <label>Ich hatte<select id="imp-side">${opt("", "Automatisch (nach Namen)")}${opt("w", "Weiß")}${opt("b", "Schwarz")}</select></label>
    <div class="actions"><button type="button" id="imp-go" class="primary">Importieren</button>
    <label class="filebtn"><input type="file" id="imp-file" accept=".pgn,.txt,application/x-chess-pgn,text/plain" hidden><span>PGN-Datei wählen</span></label></div></div>
    <div id="imp-msg" aria-live="polite"></div>
    <h2>Von Lichess holen</h2>
    <p class="dim">Holt deine letzten beendeten Partien über die öffentliche Lichess-Schnittstelle. Nur wenn du auf den Knopf drückst, nie automatisch. Varianten wie Chess960 werden übersprungen.</p>
    <div class="syncform"><label>Lichess-Name<input id="li-user" value="${esc(li)}" autocomplete="off"></label>
    <label>Anzahl<select id="li-max">${[10, 20, 50, 100].map(n => `<option value="${n}"${n === 20 ? " selected" : ""}>${n} Partien</option>`).join("")}</select></label>
    <div class="actions"><button type="button" id="li-go" class="primary">Von Lichess holen</button></div></div>
    <div id="li-msg" aria-live="polite"></div>
    <h2>Als PGN speichern</h2>
    <p class="dim">Speichert Partien als PGN-Datei, die jedes Schachprogramm öffnen kann. Eine einzelne Partie kannst du auch in ihrer Analyse speichern.</p>
    <div class="actions"><button type="button" id="exp-all">Alle Partien (${games.length})</button>
    <button type="button" id="exp-imp">Nur importierte (${games.filter(g => g.source === "pgn" || g.source === "lichess").length})</button></div>
    <div id="exp-msg" class="dim" aria-live="polite"></div>`;
  $("#panel").scrollTop = 0;
  $("#imp-back").onclick = () => setView("games");
  $("#imp-side").onchange = e => { importSide = e.target.value; };
  const run = async (btn, out, fn) => {
    btn.disabled = true; const old = btn.textContent; btn.textContent = "Bitte warten …"; out.innerHTML = "";
    try { const r = await fn(); out.innerHTML = importResult(r); bindShowImp(out); if (r.added) await loadGames(); }
    catch (e) { out.innerHTML = `<p class="bad-text">${esc(e.message || e)}</p>`; }
    btn.disabled = false; btn.textContent = old;
  };
  $("#imp-go").onclick = () => {
    const t = $("#imp-text").value;
    if (!t.trim()) { $("#imp-msg").innerHTML = '<p class="dim">Füge zuerst eine Partie ein.</p>'; return; }
    run($("#imp-go"), $("#imp-msg"), () => api("import_pgn", { text: t, side: importSide }));
  };
  $("#imp-file").onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 5e6) { $("#imp-msg").innerHTML = '<p class="bad-text">Datei zu groß (höchstens 5 MB).</p>'; return; }
    const t = await f.text();
    e.target.value = "";
    run($("#imp-go"), $("#imp-msg"), () => api("import_pgn", { text: t, side: importSide }));
  };
  $("#li-go").onclick = () => {
    const u = $("#li-user").value.trim();
    if (!u) { $("#li-msg").innerHTML = '<p class="dim">Trag deinen Lichess-Namen ein.</p>'; return; }
    run($("#li-go"), $("#li-msg"), () => api("import_lichess", { user: u, max: +$("#li-max").value }));
  };
  const exp = async (ids, name) => {
    const r = await api("export_pgn", { ids });
    if (!r.n) { $("#exp-msg").textContent = "Keine Partien zum Speichern."; return; }
    downloadText(name, r.text);
    $("#exp-msg").textContent = r.n === 1 ? "1 Partie gespeichert." : `${r.n} Partien gespeichert.`;
  };
  $("#exp-all").onclick = () => exp(null, "schachtrainer-partien.pgn");
  $("#exp-imp").onclick = () => exp(games.filter(g => g.source === "pgn" || g.source === "lichess").map(g => g.id), "schachtrainer-importiert.pgn");
}
// Nach dem Import direkt die importierten Partien zeigen (sonst stehen sie nach Datum irgendwo weiter unten)
function showImported() { filter = { tc: "", res: "", src: "imp" }; shown = 60; setView("games"); }
function bindShowImp(el) { const b = el.querySelector("[data-showimp]"); if (b) b.onclick = showImported; }
// PGN-Dateien einfach ins App-Fenster ziehen (überall): werden wie „PGN-Datei wählen“ importiert
const isFileDrag = e => e.dataTransfer && [...(e.dataTransfer.types || [])].includes("Files");
addEventListener("dragover", e => { if (isFileDrag(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; document.body.classList.add("dropping"); } });
addEventListener("dragleave", e => { if (!e.relatedTarget) document.body.classList.remove("dropping"); });
addEventListener("drop", async e => {
  if (!isFileDrag(e)) return;
  e.preventDefault(); document.body.classList.remove("dropping");
  const files = [...e.dataTransfer.files].filter(f => /\.(pgn|txt)$/i.test(f.name) || /pgn|text\/plain/.test(f.type));
  if (view !== "import") setView("import");
  const out = $("#imp-msg");
  if (!files.length) { out.innerHTML = '<p class="bad-text">Bitte eine PGN-Datei (.pgn) hierher ziehen.</p>'; return; }
  if (files.some(f => f.size > 5e6)) { out.innerHTML = '<p class="bad-text">Datei zu groß (höchstens 5 MB).</p>'; return; }
  out.innerHTML = '<p class="dim">Wird importiert …</p>';
  try {
    const text = (await Promise.all(files.map(f => f.text()))).join("\n\n");
    const r = await api("import_pgn", { text, side: importSide });
    out.innerHTML = importResult(r); bindShowImp(out);
    if (r.added) await loadGames();
  } catch (err) { out.innerHTML = `<p class="bad-text">${esc(err.message || err)}</p>`; }
});

async function exportOne(g) {
  const r = await api("export_pgn", { ids: [g.id] });
  const d = new Date(g.end_time * 1000).toISOString().slice(0, 10);
  const clean = s => String(s || "").replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 30);
  if (r.n) downloadText(`${d}_${clean(g.white)}_${clean(g.black)}.pgn`, r.text);
}
