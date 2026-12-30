// Offline-Fähigkeit: App-Dateien werden zwischengespeichert. chess.com und Supabase gehen immer ins Netz.
// Die Version muss nicht mehr hochgezählt werden: Dateien kommen immer zuerst aus dem Netz (siehe fetch unten),
// jede Antwort erneuert den Zwischenspeicher. CORE ist nur die Vorab-Liste für offline; eine fehlende Datei
// wird beim ersten Abruf trotzdem gespeichert. Alte Speicher (schach-v1 ... v29) werden beim Aktivieren gelöscht.
const CACHE = "schach-app";
const CORE = ["./", "index.html", "style.css", "app.js", "js/ui/brett.js", "js/ui/partien.js", "js/ui/brillant.js", "js/ui/animation.js", "js/ui/spielen.js", "js/ui/schwaechen.js", "js/ui/merksaetze.js", "js/ui/ueben.js", "js/ui/blaettern.js", "js/ui/stand.js", "js/ui/eroeffnungen.js", "js/ui/mehr.js", "js/ui/importieren.js", "js/ui/koordinaten.js", "js/ui/koord-sprache.js", "manifest.webmanifest", "icons/icon-192.png",
  "js/main.js", "js/backend.js", "js/pc.js", "js/engine.js", "js/analysis.js", "js/explain.js", "js/gut.js", "js/texte.js", "js/befund.js", "js/mechanik.js", "js/ereignis.js", "js/endgame.js", "js/strategie.js", "js/motive.js", "js/regeln.js", "js/weakness.js", "js/tactics.js",
  "js/collapse.js", "js/conv.js", "js/whylost.js", "js/merksatz.js", "js/konto.js", "js/heute.js", "js/lessons.js", "js/bots.js", "js/trainer.js", "js/store.js", "js/sync.js", "js/kompakt.js", "js/eroeffnung.js", "js/pgn.js", "js/ki-texte.js", "js/ki.js", "js/conv_import.json", "lib/eroeffnungen.json",
  "lib/chess.js", "lib/stockfish-19-lite-single.js", "lib/stockfish-19-lite-single.wasm"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  // Sprachmodell (js/ui/koord-sprache.js): die Seite hat es gerade geladen, Vosk speichert es selbst; nicht doppelt ablegen
  if (u.pathname.endsWith("/lib/vosk-modell-de.tar.gz")) {
    e.respondWith(caches.match(e.request, { cacheName: "schach-sprache" }).then(r => r || fetch(e.request)));
    return;
  }
  // Netz zuerst (damit Updates sofort ankommen), offline aus dem Zwischenspeicher
  // cache "no-cache": immer beim Server nachfragen, sonst liefert der Browser-Cache nach einem Update
  // bis zu 10 Minuten alte Dateien (z. B. neues index.html mit altem app.js)
  e.respondWith(fetch(e.request.mode === "navigate" ? e.request.url : e.request, { cache: "no-cache" }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
