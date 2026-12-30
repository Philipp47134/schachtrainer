"use strict";
// Automatische Analyse aller Partien: Kasten mit Fortschritt und Anhalten/Fortsetzen (Schwächen, Taktiken, Verspielt,
// Fortschritt, Heute, Ziel, Einstellungen) und feste Anzeige oben (#ana, immer sichtbar). Gerechnet wird in backend.js (autoNext).
// Normales Skript (kein Modul): alle Dateien unter js/ui/ und app.js teilen sich die globalen Namen.
function autoTime(n, sec) {
  const m = Math.max(1, Math.round(n * sec / 60)), h = Math.round(m / 60);
  return m === 1 ? "etwa 1 Minute" : m < 90 ? `etwa ${m} Minuten` : `etwa ${h} Stunden`;
}
const autoOpen = a => a ? a.total - a.done - a.bad : 0;
// Kurztext für die Einstellungen, z. B. „1800 von 2070 ausgewertet“; leer, wenn alles fertig ist
function autoLine(a) {
  if (!a || !autoOpen(a)) return "";
  if (a.loading) return `${a.done} von ${a.total} geladen, der Abgleich läuft noch`;
  const why = { off: " (angehalten)", battery: " (Pause: Akku)" }[a.state] || "";
  return `${a.done} von ${a.total} ausgewertet${why}`;
}
function autoInner() {
  const s = lastStatus || {}, a = s.auto, left = autoOpen(a), on = a.state !== "off", sec = s.sec || 90;
  if (!left) return `<p><b>Alle ${a.total - a.bad} Partien sind ausgewertet.</b>${a.bad ? ` ${a.bad} nicht lesbar.` : ""}</p><p class="dim">${on ? "Neue Partien kommen von selbst dran, hier siehst du dann, wie viele noch fehlen." : "Die Automatik für ältere Partien ist aus (⚙ → Analyse)."} Bullet zählt nicht mit.</p>`;
  if (a.loading) return `<p><b>Auswertungen werden aus der Cloud geladen.</b> Bisher sind ${a.done} von ${a.total} auf diesem Gerät.</p>
    <div class="goalbar" role="img" aria-label="${a.done} von ${a.total} Partien geladen"><div style="width:${Math.round(100 * a.done / a.total)}%"></div></div>
    <p class="dim">Was ein anderes Gerät schon ausgewertet hat, wird hier nicht neu gerechnet. Lass die App kurz offen.</p>`;
  const txt = a.state === "off" ? "Angehalten. Neue Partien von chess.com werden weiter ausgewertet, ältere nicht."
    : a.state === "battery" ? `Pause: Akku bei ${a.battery} % und nicht am Laden. Ab 30 % oder am Ladekabel geht es von selbst weiter.`
    : `Läuft im Hintergrund, neueste zuerst, ohne Bullet. Noch ${autoTime(left, sec)}, ${a.bg ? "auch bei minimiertem Fenster, solange die App offen bleibt" : "solange die App offen und sichtbar ist"}.`;
  return `<p><b>${a.done} von ${a.total}</b> Partien ausgewertet${a.bad ? ` (${a.bad} nicht lesbar)` : ""}.</p>
    <div class="goalbar" role="img" aria-label="${a.done} von ${a.total} Partien ausgewertet"><div style="width:${Math.round(100 * a.done / a.total)}%"></div></div>
    ${a.now === null ? "" : `<p class="dim">Aktuelle Partie: ${a.now} %</p>`}
    <p class="${a.state === "battery" ? "more-warn" : "dim"}">${txt}</p>
    <div class="actions"><button type="button" data-auto="${on ? 0 : 1}"${on ? "" : ' class="primary"'}>${on ? "Anhalten" : "Fortsetzen"}</button></div>`;
}
// open: Anzahl noch nicht ausgewerteter Partien; o.title: eigene Überschrift
function moreBox(open, o = {}) {
  const a = (lastStatus || {}).auto;
  if (!a || !autoOpen(a)) return "";
  return `<div class="weak more-box" id="more-box"><h3>${o.title || "Alle Partien auswerten"}</h3><div id="more-in">${autoInner()}</div></div>`;
}
function bindMore() {
  document.querySelectorAll("#panel [data-auto], #ana-pop [data-auto]").forEach(btn => btn.onclick = () => autoSwitch(btn.dataset.auto === "1"));
}
async function autoBgSwitch(on) {
  try { lastStatus = { ...lastStatus, ...await api("auto_bg", { on }) }; } catch { /* poll zeigt den Fehler */ }
  updateMore();
}
async function autoSwitch(on) {
  try { lastStatus = { ...lastStatus, ...await api("auto", { on }) }; } catch { /* poll zeigt den Fehler */ }
  updateMore();
}
// Nur den Kasten und den Schalter auffrischen (Aufruf aus poll), nicht die ganze Seite
function updateMore() {
  anaBadge();
  const a = (lastStatus || {}).auto, box = $("#more-box"), sw = $("#s-auto"), info = $("#s-autoinfo");
  if (sw) sw.checked = a.state !== "off";
  if ($("#s-autobg")) $("#s-autobg").checked = a.bg;
  if (info) info.textContent = autoOpen(a) ? autoLine(a) : `Alle ${a.total} Partien sind ausgewertet.`;
  if (!box) return;
  if (!autoOpen(a)) return box.remove();
  const html = autoInner();
  if (box.dataset.h !== html) { box.dataset.h = html; $("#more-in").innerHTML = html; bindMore(); }
}
// Feste Anzeige oben: „Noch 3 auszuwerten“ oder „✓ Alle ausgewertet“, auf jeder Seite. Klick öffnet Einzelheiten.
function anaBadge() {
  const a = (lastStatus || {}).auto, b = $("#ana"), left = autoOpen(a);
  if (!a) return;
  b.hidden = !a.total;
  b.textContent = left && a.loading ? `Lade Auswertungen … ${a.done}/${a.total}` : left ? `${{ off: "⏸ ", battery: "⏸ " }[a.state] || ""}Noch ${left} auszuwerten` : "✓ Alle ausgewertet";
  b.title = `${a.done} von ${a.total} Partien ausgewertet (ohne Bullet)`;
  const p = $("#ana-pop");
  if (p && !p.hidden) anaPop();
}
function anaPop() {
  let p = $("#ana-pop");
  if (!p) { p = document.createElement("div"); p.id = "ana-pop"; p.setAttribute("role", "status"); p.hidden = true; document.body.append(p); }
  const html = autoInner(), r = $("#ana").getBoundingClientRect();
  if (p.dataset.h !== html) { p.dataset.h = html; p.innerHTML = html; bindMore(); }
  p.style.top = (r.bottom + scrollY + 6) + "px";
  const w = document.documentElement.clientWidth;
  p.style.right = Math.max(8, Math.min(w - r.right, w - 308)) + "px";   // 300 px breit, nie links aus dem Bild
  return p;
}
function anaToggle(open) { const p = anaPop(); p.hidden = !open; $("#ana").setAttribute("aria-expanded", String(open)); }
$("#ana").onclick = () => anaToggle(!$("#ana-pop") || $("#ana-pop").hidden);
document.addEventListener("click", e => { const p = $("#ana-pop"); if (p && !p.hidden && e.target !== $("#ana") && !e.composedPath().includes(p)) anaToggle(false); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && $("#ana-pop") && !$("#ana-pop").hidden) anaToggle(false); });
