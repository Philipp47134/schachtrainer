// Merksaetze: genau EIN Hauptfehler pro Partie (derselbe Wendepunkt wie bei "Warum verloren?"/"Warum Patzer?", whylost.js),
// vom Spieler in einem Satz festgehalten und spaeter ueber alle Partien hinweg wieder abgefragt.
// Reine Funktionen ohne Browser und Speicher (node tests/merksatz-unit.mjs).
//
// Merksatz (meta "rule|<id>", abgeglichen, Neueres gewinnt):
//   { id, text, theme, games: [{ gid, ply, san, ts }], t0, ts, due, streak, last?, del? }
//   Eine Regel gilt fuer mehrere Partien ("passt wieder"): so sieht man, welches Muster sich wiederholt.
//   t0 = angelegt, ts = zuletzt geaendert, last = zuletzt abgefragt (alles Sekunden), del = geloescht (Marke fuer den Abgleich)
import { THEMES } from "./weakness.js";

export const TEXT_MAX = 200, TEXT_MIN = 5;
export const RULE_STEPS = [3, 7, 16, 35, 90];   // Tage bis zur naechsten Abfrage nach "Gewusst"; sonst wieder morgen
export const ASK_MAX = 5, MAIN_MAX = 3;         // pro Tag: hoechstens so viele Abfragen bzw. neue Hauptfehler im Tagesplan

// Hat ein Fehler mehrere Themen, zaehlt das aussagekraeftigste zuerst (Phase und Zeit nur, wenn sonst nichts da ist)
const ORDER = ["mymate", "threat", "fork", "pin", "recap", "myfork", "mypin", "diag", "king", "hang", "free", "strat", "time", "opening", "endgame"];
export const sortThemes = ids => ORDER.filter(t => ids.includes(t));
export const themeName = t => THEMES[t] ? THEMES[t][0] : "Ohne Thema";

// Tagesbeginn (lokale Zeit) n Tage nach ts: Abfragen sind ab frueh faellig, nicht erst zur Uhrzeit des Anlegens
export function dayStart(ts, n = 0) { const d = new Date(ts * 1000); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return Math.floor(d.getTime() / 1000); }

export function cleanText(s) {
  const t = String(s ?? "").replace(/\s+/g, " ").trim().slice(0, TEXT_MAX);
  if (t.length < TEXT_MIN) throw new Error("Schreib einen kurzen Satz.");
  return t;
}
const cleanTheme = t => THEMES[t] ? t : "";
export function create(id, text, theme, game, ts) {
  return { id, text: cleanText(text), theme: cleanTheme(theme), games: [{ ...game, ts }], t0: ts, ts, due: dayStart(ts, 1), streak: 0 };
}
export const edit = (r, text, theme, ts) => ({ ...r, text: cleanText(text), theme: cleanTheme(theme), ts });
// Derselbe Fehler noch einmal: Partie dazu, Abfrage beginnt von vorn
export function addGame(r, game, ts) {
  return { ...r, games: [...r.games.filter(g => g.gid !== game.gid), { ...game, ts }], ts, due: dayStart(ts, 1), streak: 0 };
}
export function dropGame(r, gid, ts) {
  const games = r.games.filter(g => g.gid !== gid);
  return { ...r, games, ts, ...(games.length ? {} : { del: 1 }) };
}
export function rate(r, ok, ts) {
  const streak = ok ? r.streak + 1 : 0, days = ok ? RULE_STEPS[Math.min(streak, RULE_STEPS.length) - 1] : 1;
  return { rule: { ...r, streak, due: dayStart(ts, days), last: ts, ts }, days };
}

export const ruleOf = (rules, gid) => rules.filter(r => r.games.some(g => g.gid === gid)).sort((a, b) => b.ts - a.ts)[0] || null;

// Hat der Merksatz gewirkt? Partien nach dem Anlegen und wie viele davon wieder einen eigenen Fehler zum Thema hatten
// games: [{ t: Partieende, themes: Set oder Array der eigenen Fehlerthemen }]
export function since(r, games) {
  if (!r.theme) return { n: 0, hits: 0 };
  const later = games.filter(g => g.t > r.t0);
  return { n: later.length, hits: later.filter(g => [...g.themes].includes(r.theme)).length };
}
// Haeufigstes Fehlermuster unter den Hauptfehlern (Partien je Thema; Gleichstand: das zuletzt passierte)
export function topPattern(rules) {
  const c = {};
  for (const r of rules) if (r.theme) {
    const x = c[r.theme] = c[r.theme] || { theme: r.theme, n: 0, last: 0 };
    x.n += r.games.length;
    for (const g of r.games) x.last = Math.max(x.last, g.ts);
  }
  return Object.values(c).sort((a, b) => b.n - a.n || b.last - a.last)[0] || null;
}
