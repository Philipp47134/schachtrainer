"use strict";
// Partien → Brillante Züge und Mein Stand → Brillante Züge (dieselbe Liste): alle eigenen !!-Züge aus allen ausgewerteten Partien (backend.brilliants).
// Antippen öffnet die Partie genau an diesem Zug, „← Brillante Züge“ führt an dieselbe Stelle der Liste zurück.
// Normales Skript (kein Modul): alle Dateien unter js/ui/ und app.js teilen sich die globalen Namen.
const BRI_PAGE = 24;
let briData = null, briTc = localStorage.getItem("briTc") ?? "nobullet", briShown = BRI_PAGE, briPos = null;   // briPos: Scrollstand beim Öffnen einer Partie

async function loadBrilliants() {
  if (!briData) $("#panel").innerHTML = "<h2>Brillante Züge</h2><p>Wird geladen ...</p>";
  try { briData = await api("brilliants"); } catch (e) { console.error("Brillante Züge", e); if (view === "brilliant") $("#panel").innerHTML = `<p>${OFFLINE}</p>`; return; }
  if (view === "brilliant") briPanel();
}
// Kleines Brett ohne Bedienung: Stellung nach dem Zug, Zugfelder markiert, !! am Zielfeld
function miniBoard(x) {
  const at = sq => { const f = sq.charCodeAt(0) - 97, r = +sq[1] - 1; return `left:${(x.me_white ? f : 7 - f) * 12.5}%;top:${(x.me_white ? 7 - r : r) * 12.5}%`; };
  const from = x.uci.slice(0, 2), to = x.uci.slice(2, 4);
  return `<span class="mini" aria-hidden="true">${[from, to].map(s => `<i class="mhl" style="${at(s)}"></i>`).join("")}${Object.entries(parseFen(x.fen)).map(([s, p]) => `<i style="${at(s)};background-image:url(&quot;${pieceUrl(p)}&quot;)"></i>`).join("")}<i class="mbad" style="${at(to)}">${badge("brilliant")}</i></span>`;
}
function briPanel() {
  const all = briData.list, f = all.filter(x => !briTc || (briTc === "nobullet" ? x.time_class !== "bullet" : x.time_class === briTc));
  const top = $("#panel").scrollTop, opt = (v, t) => `<option value="${v}"${v === briTc ? " selected" : ""}>${t}</option>`;
  $("#panel").innerHTML = `<h2>${f.length} ${f.length === 1 ? "brillanter Zug" : "brillante Züge"}</h2>
    <p class="dim">Alle deine !!-Züge aus ${briData.games} ausgewerteten Partien, neueste zuerst. Tippe auf einen Zug, um ihn in der Partie anzusehen.</p>
    <div class="filters"><select id="bri-tc" aria-label="Spielart">${opt("nobullet", "Ohne Bullet")}${opt("", "Alle Spielarten")}${Object.entries(TC).map(([k, t]) => opt(k, t)).join("")}</select></div>
    <div class="brigrid">${f.slice(0, briShown).map(x => {
      const o = outcomeOf(x), d = new Date(x.end_time * 1000);
      return `<button type="button" class="bri" data-bri="${esc(x.id)}" data-at="${x.ply}">${miniBoard(x)}<span class="brit"><b>${Math.ceil(x.ply / 2)}${x.ply % 2 ? "." : "…"} ${esc(x.san)}</b>
        <small>gegen ${esc(x.opponent)}${x.elo ? ` (${x.elo})` : ""}</small><small><i class="${o}"></i>${{ win: "Gewonnen", loss: "Verloren", draw: "Remis" }[o]}, ${TC[x.time_class] || esc(x.time_class)}</small><small>${d.toLocaleDateString("de-AT", { day: "numeric", month: "short", year: "numeric" })}</small></span></button>`;
    }).join("")}</div>
    ${f.length > briShown ? '<div class="actions"><button type="button" id="bri-more">Mehr anzeigen</button></div>' : ""}
    ${f.length ? "" : `<p class="dim">${all.length ? "Kein brillanter Zug passt zu diesem Filter." : "Noch keiner gefunden. Sobald mehr Partien ausgewertet sind, erscheinen deine !!-Züge hier von selbst."}</p>`}`;
  $("#panel").scrollTop = top;
  $("#bri-tc").onchange = e => { briTc = e.target.value; localStorage.setItem("briTc", briTc); briShown = BRI_PAGE; briPanel(); };
  if ($("#bri-more")) $("#bri-more").onclick = () => { briShown += BRI_PAGE; briPanel(); };
  document.querySelectorAll("#panel [data-bri]").forEach(b => b.onclick = async () => {
    const pos = [$("#panel").scrollTop, scrollY];
    await openGame(b.dataset.bri, +b.dataset.at, null, "brilliant");
    briPos = pos;
    scrollTo(0, 0);   // Handy: das Brett steht oben, die Liste war evtl. weit nach unten geblättert
  });
}
// Nach „← Brillante Züge“: erst am Ende von setView, wenn das Brett ausgeblendet ist (sonst stimmt die Höhe nicht)
function briRestore() {
  if (briPos && briData) { $("#panel").scrollTop = briPos[0]; scrollTo(0, briPos[1]); }
  briPos = null;
}
