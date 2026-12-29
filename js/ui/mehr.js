"use strict";
// Automatische Analyse aller Partien: Kasten mit Fortschritt und Anhalten/Fortsetzen (Schwächen, Taktiken, Verspielt,
// Fortschritt, Heute, Ziel, Einstellungen) und Kurztext für die Statuszeile. Gerechnet wird in backend.js (autoNext).
// Normales Skript (kein Modul): alle Dateien unter js/ui/ und app.js teilen sich die globalen Namen.
function autoTime(n, sec) {
  const m = Math.max(1, Math.round(n * sec / 60)), h = Math.round(m / 60);
  return m === 1 ? "etwa 1 Minute" : m < 90 ? `etwa ${m} Minuten` : `etwa ${h} Stunden`;
}
const autoOpen = a => a ? a.total - a.done - a.bad : 0;
// Kurz für die Statuszeile oben, z. B. „1800 von 2070 ausgewertet“; leer, wenn alles fertig ist
function autoLine(a) {
  if (!a || !autoOpen(a)) return "";
  const why = { off: " (angehalten)", battery: " (Pause: Akku)" }[a.state] || "";
  return `${a.done} von ${a.total} ausgewertet${why}`;
}
function autoInner() {
  const s = lastStatus || {}, a = s.auto, left = autoOpen(a), on = a.state !== "off", sec = s.sec || 90;
  const txt = a.state === "off" ? "Angehalten. Neue Partien von chess.com werden weiter ausgewertet, ältere nicht."
    : a.state === "battery" ? `Pause: Akku bei ${a.battery} % und nicht am Laden. Ab 30 % oder am Ladekabel geht es von selbst weiter.`
    : `Läuft im Hintergrund, neueste zuerst, Bullet am Schluss. Noch ${autoTime(left, sec)}, solange die App offen ist.`;
  return `<p><b>${a.done} von ${a.total}</b> Partien ausgewertet${a.bad ? ` (${a.bad} nicht lesbar)` : ""}.</p>
    <div class="goalbar" role="img" aria-label="${a.done} von ${a.total} Partien ausgewertet"><div style="width:${Math.round(100 * a.done / a.total)}%"></div></div>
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
  document.querySelectorAll("#panel [data-auto]").forEach(btn => btn.onclick = () => autoSwitch(btn.dataset.auto === "1"));
}
async function autoSwitch(on) {
  try { lastStatus = { ...lastStatus, ...await api("auto", { on }) }; } catch { /* poll zeigt den Fehler */ }
  updateMore();
}
// Nur den Kasten und den Schalter auffrischen (Aufruf aus poll), nicht die ganze Seite
function updateMore() {
  const a = (lastStatus || {}).auto, box = $("#more-box"), sw = $("#s-auto"), info = $("#s-autoinfo");
  if (sw) sw.checked = a.state !== "off";
  if (info) info.textContent = autoOpen(a) ? autoLine(a) : `Alle ${a.total} Partien sind ausgewertet.`;
  if (!box) return;
  if (!autoOpen(a)) return box.remove();
  const html = autoInner();
  if (box.dataset.h !== html) { box.dataset.h = html; $("#more-in").innerHTML = html; bindMore(); }
}
