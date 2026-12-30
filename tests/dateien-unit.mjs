// Prüft die Dateilisten (30.12.): alles, was beim Start gebraucht wird, steht in index.html als Vorab-Laden und in sw.js (CORE, offline).
// Aufruf: node tests/dateien-unit.mjs
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), read = f => fs.readFileSync(path.join(root, f), "utf8");
let fail = 0;
const ok = (c, msg) => { console.log((c ? "ok    " : "FEHLER ") + msg); if (!c) fail++; };
const graph = (f, seen = new Set()) => {
  if (seen.has(f)) return seen;
  seen.add(f);
  for (const m of read(f).matchAll(/^(?:import|export)[^;]*?from "(\.[^"]+)"/gm)) graph(path.posix.join(path.posix.dirname(f), m[1]), seen);
  return seen;
};
const html = read("index.html"), list = re => [...html.matchAll(re)].map(m => m[1]).sort().join(" ");
const ui = [...read("js/main.js").match(/UI_FILES = \[(.*?)\]/)[1].matchAll(/"([^"]+)"/g)].map(m => m[1]), mods = [...graph("js/main.js")];
ok(list(/rel="modulepreload" href="([^"]+)"/g) === [...mods].sort().join(" "), "index.html: alle Module vorab");
ok(list(/rel="preload" as="script" href="([^"]+)"/g) === [...ui].sort().join(" "), "index.html: alle Oberflächen-Dateien vorab");
const core = read("sw.js").match(/CORE = \[([\s\S]*?)\];/)[1], miss = [...new Set([...mods, ...ui, ...graph("js/vorrechnen-worker.js")])].filter(f => !core.includes(`"${f}"`));
ok(!miss.length, "sw.js CORE vollständig " + miss.join(" "));
for (const f of [...core.matchAll(/"([^"]+)"/g)].map(m => m[1])) if (f !== "./" && !fs.existsSync(path.join(root, f))) ok(false, "fehlt: " + f);
process.exit(fail ? 1 : 0);
