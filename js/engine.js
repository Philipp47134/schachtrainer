// Stockfish (WASM) ueber UCI. Eine Instanz arbeitet ihre Auftraege nacheinander ab.
export const MATE = 10000;

export class Engine {
  // transport: { send(cmd), onLine: setter } ; im Browser Worker, im Test Node-Modul
  constructor(transport) {
    this.t = transport;
    this.queue = Promise.resolve();
    this.listener = null;
    this.t.onLine(line => this.listener && this.listener(line));
    this.ready = this._run(async () => {
      await this._cmd("uci", l => l === "uciok");
      this.t.send("setoption name Hash value 32");
      await this._cmd("isready", l => l === "readyok");
    });
    this.opts = {};
  }
  static browser(url) {
    const w = new Worker(url);
    return new Engine({ send: c => w.postMessage(c), onLine: f => { w.onmessage = e => f(String(e.data)); } });
  }
  _run(fn) { const p = this.queue.then(fn, fn); this.queue = p.catch(() => {}); return p; }
  _cmd(cmd, done, each) {
    return new Promise(res => {
      this.listener = l => { if (each) each(l); if (done(l)) { this.listener = null; res(l); } };
      this.t.send(cmd);
    });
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
        });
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
      const best = await this._cmd(`go movetime ${movetime}`, l => l.startsWith("bestmove"));
      return best.split(" ")[1];
    });
  }
  newgame() { return this._run(async () => { this.t.send("ucinewgame"); await this._cmd("isready", l => l === "readyok"); }); }
}
