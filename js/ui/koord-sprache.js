"use strict";
// Spracherkennung ohne Internet-Dienst für Browser wie Opera (js/ui/koordinaten.js nutzt sie statt der eingebauten).
// Vosk (WebAssembly, lib/vosk.js) hört nur auf Feldnamen, alles rechnet auf dem Gerät, kein Ton wird verschickt.
// Das Sprachmodell wird einmal geladen, danach liegt es in der IndexedDB von Vosk ("/vosk").
// KoOffline hat dieselben Knöpfe wie die SpeechRecognition des Browsers: start, abort, onstart, onresult, onerror, dazu onload (Text zum Ladestand).
const KO_MODELL = "lib/vosk-modell-de.tar.gz", KO_MODELL_MB = 31;
// Neue Wörter gehören auch in die Wortliste des Modells: tests/werkzeuge/vosk-modell.py
const KO_SPRICH = { a: ["a", "anton"], b: ["b", "berta"], c: ["c", "cäsar"], d: ["d", "dora"], e: ["e", "emil"], f: ["f", "friedrich"], g: ["g", "gustav"], h: ["h", "heinrich"] };
const KO_ZAHL = ["eins", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht"];
const koGrammar = () => JSON.stringify([...Object.values(KO_SPRICH).flat().flatMap(l => KO_ZAHL.map(z => l + " " + z)), "[unk]"]);
const koModellDa = () => localStorage.getItem("koordModell") === KO_MODELL;
let koModell = null;   // Promise auf das geladene Modell

// Modell mit Ladestand holen und dem Service Worker hinlegen (sw.js liefert es daraus an Vosk aus)
async function koModellHolen(onload) {
  const r = await fetch(KO_MODELL);
  if (!r.ok) throw new Error("Sprachmodell nicht gefunden");
  const all = +r.headers.get("Content-Length") || KO_MODELL_MB * 1e6, parts = [], rd = r.body.getReader();
  for (let n = 0; ;) {
    const { done, value } = await rd.read();
    if (done) break;
    parts.push(value); n += value.length;
    onload(`Sprachmodell lädt … ${Math.min(99, Math.floor(n / all * 100))} % von ${KO_MODELL_MB} MB (nur beim ersten Mal)`);
  }
  if (window.caches) await (await caches.open("schach-sprache")).put(KO_MODELL, new Response(new Blob(parts)));
}
function koModellLaden(onload) {
  return koModell || (koModell = (async () => {
    if (!window.Vosk) await new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = "lib/vosk.js"; s.onload = res; s.onerror = () => { s.remove(); rej(new Error("Datei fehlt")); };
      document.head.append(s);
    });
    if (!koModellDa()) await koModellHolen(onload);
    onload("Spracherkennung startet …");
    // Vosk meldet manche Fehler nicht (z. B. Speicher voll), deshalb die Zeitgrenze
    const m = await Promise.race([Vosk.createModel(new URL(KO_MODELL, document.baseURI).href, -2),
      new Promise((_, rej) => setTimeout(() => rej(new Error("zu langsam oder Speicher voll")), 90000))]);
    localStorage.setItem("koordModell", KO_MODELL);
    if (window.caches) {
      caches.delete("schach-sprache");
      // für offline: beim allerersten Besuch hört der Service Worker noch nicht mit
      caches.match("lib/vosk.js").then(async c => { if (!c) await (await caches.open("schach-app")).add("lib/vosk.js"); }).catch(() => {});
    }
    return m;
  })().catch(e => { koModell = null; throw e; }));
}
// Speicher freigeben, wenn der Bereich verlassen wird
function koModellWeg() {
  const p = koModell;
  koModell = null;
  if (p) p.then(m => m.terminate(), () => {});
}

class KoOffline {
  async start() {
    const fail = (error, message) => { if (!this.dead) { this.abort(); this.onerror({ error, message }); } };
    try {   // erst das Mikrofon: ohne Erlaubnis wird nichts geladen
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) { return fail(e.name === "NotAllowedError" || e.name === "SecurityError" ? "not-allowed" : "audio-capture", e.message); }
    if (this.dead) return this.free();
    let m;
    try { m = await koModellLaden(t => { if (!this.dead && this.onload) this.onload(t); }); } catch (e) { return fail("modell", e.message); }
    if (this.dead) return;
    try {
      this.ctx = new AudioContext({ sampleRate: 16000 });
      await this.ctx.resume();
      if (this.dead) return this.free();
      const rec = this.rec = new m.KaldiRecognizer(16000, koGrammar()), res = [];
      let last = "";
      const say = (text, isFinal) => {
        const t = (text || "").replace(/\[unk\]/g, "…").trim(), i = res.length;
        if (!isFinal && t === last) return;
        last = isFinal ? "" : t;
        if (this.dead || !/[^\s…]/.test(t)) return;
        const all = [...res, Object.assign([{ transcript: t }], { isFinal })];
        if (isFinal) res.push(all[i]);
        this.onresult({ resultIndex: i, results: all });
      };
      rec.on("partialresult", e => say(e.result.partial, false));
      rec.on("result", e => say(e.result.text, true));
      this.node = this.ctx.createScriptProcessor(2048, 1, 1);
      this.node.onaudioprocess = e => rec.acceptWaveform(e.inputBuffer);
      this.ctx.createMediaStreamSource(this.stream).connect(this.node);
      this.node.connect(this.ctx.destination);   // ohne Ausgang läuft der Knoten nicht; er gibt nur Stille aus
    } catch (e) { return fail("audio-capture", e.message); }
    this.onstart();
  }
  abort() { this.dead = true; this.free(); }
  free() {
    if (this.node) { this.node.onaudioprocess = null; this.node.disconnect(); }
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    if (this.ctx && this.ctx.state !== "closed") this.ctx.close();
    if (this.rec) this.rec.remove();
    this.node = this.stream = this.ctx = this.rec = null;
  }
}
