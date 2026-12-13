"use strict";
// „Mehr Partien analysieren“: ein Kasten für alle Seiten (Schwächen, Taktiken, Verspielt, Fortschritt, Heute, Ziel).
// Läuft nur auf Klick, immer ein kleines Häppchen (MORE_N Partien), nur solange die App offen ist. Nie automatisch.
// Normales Skript (kein Modul): alle Dateien unter js/ui/ und app.js teilen sich die globalen Namen.
const MORE_N = 10;
let battery = null;   // { level, charging } falls der Browser es verrät (Chrome/Android), sonst null
if (navigator.getBattery) navigator.getBattery().then(b => {
  const upd = () => { battery = { level: b.level, charging: b.charging }; };
  upd(); b.addEventListener("levelchange", upd); b.addEventListener("chargingchange", upd);
}).catch(() => {});

function moreMinutes(n, sec) { const m = Math.max(1, Math.round(n * sec / 60)); return m === 1 ? "etwa 1 Minute" : `etwa ${m} Minuten`; }

// open: Anzahl noch nicht ausgewerteter Partien; o.title: eigene Überschrift; o.compact: ohne Rahmen
function moreBox(open, o = {}) {
  const s = lastStatus || {}, b = s.batch, sec = s.sec || 90;
  if (!open && !b) return "";
  let h = `<div class="weak more-box" id="more-box"><h3>${o.title || "Mehr Partien analysieren"}</h3>`;
  if (b) {
    const left = b.total - b.done;
    h += `<p>${b.paused ? "Angehalten, solange die App nicht offen ist." : `Analyse läuft: ${b.done} von ${b.total} Partien fertig.`} Noch ${moreMinutes(left, sec)}.</p>
      <p class="dim">Die Ergebnisse erscheinen nach jeder Partie. Wenn du die App schließt oder wechselst, wartet die Analyse.</p>
      <div class="actions"><button type="button" data-more-stop>Anhalten</button></div>`;
  } else {
    const n = Math.min(MORE_N, open), low = battery && !battery.charging && battery.level < 0.3;
    h += `<p>${open} ${open === 1 ? "Partie ist" : "Partien sind"} noch nicht ausgewertet. Ein Klick wertet die nächsten ${n === 1 ? "Partie" : n + " Partien"} aus (Rapid zuerst, neueste zuerst), ${moreMinutes(n, sec)}.</p>
      <p class="dim">Die Analyse läuft nur, wenn du hier klickst, und nur solange die App offen ist. Sie braucht viel Rechenzeit und Akku: Am Handy am besten am Ladekabel. Du kannst jederzeit anhalten.</p>
      ${low ? `<p class="more-warn">Akku bei ${Math.round(battery.level * 100)} % und nicht am Laden: lieber später oder am Ladekabel.</p>` : ""}
      <div class="actions"><button type="button" class="primary" data-more="${n}">Mehr Partien analysieren (${n})</button></div>`;
  }
  return h + "</div>";
}

// Knöpfe im aktuellen Panel verbinden; after(): Seite neu zeichnen
function bindMore(after) {
  document.querySelectorAll("#panel [data-more]").forEach(btn => btn.onclick = async () => {
    btn.disabled = true;
    try { lastStatus = await api("more", { n: +btn.dataset.more }); } catch { /* poll zeigt den Fehler */ }
    if (after) after();
    poll();
  });
  document.querySelectorAll("#panel [data-more-stop]").forEach(btn => btn.onclick = async () => {
    btn.disabled = true;
    try { lastStatus = await api("more_stop", {}); } catch { /* poll zeigt den Fehler */ }
    if (after) after();
    poll();
  });
}
