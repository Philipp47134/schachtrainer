// Stockfish (WASM) ueber UCI. Eine Instanz arbeitet ihre Auftraege nacheinander ab.
export const MATE = 10000;

// Zeitgrenzen: Ein Befehl, der so lange keine Antwort bringt, gilt als haengend. Bei "go" wird zuerst "stop" geschickt
// (dann kommt normalerweise sofort bestmove), erst danach wird die Engine neu gestartet.
export const TIMEOUT = { cmd: 60000, go: 120000, stop: 5000 };

export class Engine {
  // transport: { send(cmd), onLine(f), onError?(f), restart?() } ; im Browser Worker, im Test Node-Modul
  // restart (nur Browser): alten Worker beenden, neuen starten -> Engine kann sich nach Absturz/Haenger selbst erholen
  constructor(transport) {
    this.t = transport;
    this.queue = Promise.resolve();
    this.listener = null; this.pending = null;
    this.onTrouble = null;   // Meldung an die Oberflaeche (main.js)
    this.t.onLine(line => this.listener && this.listener(line));
    if (this.t.onError) this.t.onError(msg => this._fail(new Error("Engine abgestürzt: " + msg)));
    this.opts = {};
    this.ready = this._run(() => this._init());
  }
  static browser(url) {
    let w = null, line = null, err = null;
    const t = {
      send: c => w.postMessage(c),
      onLine: f => { line = f; },
      onError: f => { err = f; },
      quit() { if (w) w.terminate(); w = null; },
      restart() {
        if (w) w.terminate();
        w = new Worker(url);
        w.onmessage = e => line && line(String(e.data));
        w.onerror = e => { if (e.preventDefault) e.preventDefault(); if (err) err(e.message || "Worker-Fehler"); };
      },
    };
    t.restart();
    return new Engine(t);
  }
  async _init() {
    await this._cmd("uci", l => l === "uciok");
    this.t.send("setoption name Hash value 32");
    await this._cmd("isready", l => l === "readyok");
  }
  _run(fn) { const p = this.queue.then(fn, fn); this.queue = p.catch(() => {}); return p; }
  _cmd(cmd, done, each, ms = TIMEOUT.cmd) {
    return new Promise((res, rej) => {
      let timer = null;
      const listener = l => { if (each) each(l); if (done(l)) { finish(); res(l); } };
      const pending = e => { finish(); rej(e); };
      const finish = () => { clearTimeout(timer); if (this.pending === pending) { this.listener = null; this.pending = null; } };
      this.listener = listener; this.pending = pending;
      timer = setTimeout(() => {
        if (!cmd.startsWith("go")) return this._fail(new Error(`Engine antwortet nicht (${cmd})`));
        this.t.send("stop");   // Suche abbrechen, das Ergebnis bis hierher reicht
        timer = setTimeout(() => this._fail(new Error("Engine antwortet nicht (go)")), TIMEOUT.stop);
      }, ms);
      this.t.send(cmd);
    });
  }
  // laufenden Befehl mit Fehler beenden und (wenn moeglich) die Engine neu starten
  _fail(e) {
    console.error(e);
    const p = this.pending;
    this.listener = null; this.pending = null;
    const now = Date.now();
    this.restarts = (this.restarts || []).filter(t => now - t < 300000);
    if (this.t.restart && this.restarts.length < 3) {
      this.restarts.push(now);
      this.t.restart();
      this.opts = {};
      this.ready = this._init();   // nicht ueber die Warteschlange: die naechsten Auftraege warten auf ready
      this.ready.catch(err => console.error("Engine-Neustart fehlgeschlagen", err));
      if (this.onTrouble) try { this.onTrouble(e.message + " – wurde neu gestartet."); } catch { /* Anzeige */ }
    } else if (this.onTrouble) try { this.onTrouble(e.message); } catch { /* Anzeige */ }
    if (p) p(e);
  }
  _setopts(o) {
    for (const [k, v] of Object.entries(o)) {
      if (this.opts[k] === v) continue;
      this.opts[k] = v;
      this.t.send(`setoption name ${k} value ${v}`);
    }
  }
  // limit: {depth}|{nodes}|{movetime}; moves: UCI-Liste ab fen; searchmoves: Liste
  // -> Liste nach multipv sortiert: {cp, mate, pv, score} Sicht der Seite am Zug, score = cp mit Matt als +-MATE
  analyse(fen, moves = [], limit = { depth: 10 }, multipv = 1, searchmoves = null, opts = {}) {
    return this._run(async () => {
      await this.ready;
      this._setopts({ MultiPV: multipv, UCI_LimitStrength: false, ...opts });
      this.t.send(`position ${fen === "startpos" ? "startpos" : "fen " + fen}${moves.length ? " moves " + moves.join(" ") : ""}`);
      const lim = limit.depth ? `depth ${limit.depth}` : limit.nodes ? `nodes ${limit.nodes}` : `movetime ${limit.movetime}`;
      const lines = {};
      const best = await this._cmd(`go ${lim}${searchmoves && searchmoves.length ? " searchmoves " + searchmoves.join(" ") : ""}`,
        l => l.startsWith("bestmove"), l => {
          if (!l.startsWith("info") || !l.includes(" pv ") || l.includes("lowerbound") || l.includes("upperbound")) return;
          const k = +(l.match(/ multipv (\d+)/) || [0, 1])[1];
          const cp = l.match(/ score cp (-?\d+)/), mt = l.match(/ score mate (-?\d+)/);
          const pv = l.split(" pv ")[1].trim().split(/\s+/);
          const mate = mt ? +mt[1] : null;
          lines[k] = { cp: cp ? +cp[1] : null, mate, pv, depth: +(l.match(/ depth (\d+)/) || [0, 0])[1],
            score: mate !== null ? (mate > 0 ? MATE - mate : -MATE - mate) : +cp[1] };
        }, TIMEOUT.go);
      const out = Object.keys(lines).sort((a, b) => a - b).map(k => lines[k]);
      if (!out.length) {
        const bm = best.split(" ")[1];
        if (bm && bm !== "(none)") out.push({ cp: 0, mate: null, pv: [bm], score: 0, depth: 0 });
      }
      return out;
    });
  }
  // Zug mit begrenzter Spielstaerke (UCI_Elo)
  play(fen, moves, movetime, elo) {
    return this._run(async () => {
      await this.ready;
      this._setopts({ MultiPV: 1, UCI_LimitStrength: !!elo, ...(elo ? { UCI_Elo: elo } : {}) });
      this.t.send(`position ${fen === "startpos" ? "startpos" : "fen " + fen}${moves.length ? " moves " + moves.join(" ") : ""}`);
      const best = await this._cmd(`go movetime ${movetime}`, l => l.startsWith("bestmove"), null, TIMEOUT.go + movetime);
      return best.split(" ")[1];
    });
  }
  // Worker beenden (nur Browser); offene Aufträge scheitern
  quit() { if (this.t.quit) this.t.quit(); if (this.pending) { const p = this.pending; this.listener = null; this.pending = null; p(new Error("Engine beendet")); } }
  newgame() { return this._run(async () => { this.t.send("ucinewgame"); await this._cmd("isready", l => l === "readyok"); }); }
}
