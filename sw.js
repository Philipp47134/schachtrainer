// Offline-Fähigkeit: App-Dateien werden zwischengespeichert. chess.com und Supabase gehen immer ins Netz.
const VERSION = "v30";
const CACHE = "schach-" + VERSION;
const CORE = ["./", "index.html", "style.css", "app.js", "manifest.webmanifest", "icons/icon-192.png",
  "js/main.js", "js/backend.js", "js/pc.js", "js/engine.js", "js/analysis.js", "js/explain.js", "js/befund.js", "js/endgame.js", "js/strategie.js", "js/motive.js", "js/regeln.js", "js/weakness.js", "js/tactics.js",
  "js/collapse.js", "js/conv.js", "js/whylost.js", "js/konto.js", "js/heute.js", "js/lessons.js", "js/bots.js", "js/trainer.js", "js/store.js", "js/sync.js", "js/kompakt.js", "js/conv_import.json",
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
  // Netz zuerst (damit Updates sofort ankommen), offline aus dem Zwischenspeicher
  // cache "no-cache": immer beim Server nachfragen, sonst liefert der Browser-Cache nach einem Update
  // bis zu 10 Minuten alte Dateien (z. B. neues index.html mit altem app.js)
  e.respondWith(fetch(e.request.mode === "navigate" ? e.request.url : e.request, { cache: "no-cache" }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
