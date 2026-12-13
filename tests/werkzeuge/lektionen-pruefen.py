# Aufruf: python3 tests/werkzeuge/lektionen-pruefen.py [lektions-id ...]  (braucht python-chess und /usr/games/stockfish)
# Prueft Lektionen mit Stockfish: ok-Zuege nahe am besten, bad-Zuege deutlich schlechter
import json, subprocess, sys, math, chess, chess.engine
import os
LES = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../js/lessons.js"))
data = json.loads(subprocess.check_output(["node", "-e", f"import('{LES}').then(m=>console.log(JSON.stringify(m.LESSONS)))"]))
only = set(sys.argv[1:])
eng = chess.engine.SimpleEngine.popen_uci("/usr/games/stockfish"); eng.configure({"Threads": 4, "Hash": 256})
LIM = chess.engine.Limit(depth=20)
def wp(sc):
    if sc == chess.engine.MateGiven: return 1.0
    if sc.is_mate(): return (1.0 - 0.001 * sc.mate()) if sc.mate() > 0 else 0.0
    return 1 / (1 + math.exp(-0.00368208 * sc.score()))
def val(b, u):
    c = b.copy(); c.push_uci(u); i = eng.analyse(c, LIM); s = i["score"].pov(b.turn); return s, wp(s)
probs = 0
for L in data:
    if only and L["id"] not in only: continue
    fen = None
    for k, s in enumerate(L["steps"]):
        fen = s.get("fen") or fen
        b = chess.Board(fen)
        if not b.is_valid(): print(L["id"], k, "UNGUELTIGE FEN", fen); probs += 1; continue
        legal = {m.uci() for m in b.legal_moves}
        info = eng.analyse(b, LIM, multipv=3); best = info[0]["pv"][0].uci(); bw = wp(info[0]["score"].pov(b.turn))
        line = [f"{L['id']}#{k} best {b.san(chess.Move.from_uci(best))} {info[0]['score'].pov(b.turn)}"]
        for grp in ("ok", "also", "bad"):
            mv = s.get(grp) or ([] if grp == "ok" else {})
            for u in (mv if isinstance(mv, list) else mv.keys()):
                if u not in legal: line.append(f"  !! {grp} {u} ILLEGAL"); probs += 1; continue
                sc, w = val(b, u); drop = bw - w
                flag = ""
                if grp == "ok" and drop > 0.06: flag = "  <-- ok zu schlecht"
                if grp == "bad" and drop < 0.10: flag = "  <-- bad nicht schlecht"
                if flag: probs += 1
                line.append(f"  {grp} {b.san(chess.Move.from_uci(u))} {sc} drop {drop:.2f}{flag}")
        allg = set(s["ok"]) | set((s.get("also") or {}).keys())
        if best not in allg:
            sc, w = val(b, best)
            okw = max((val(b, u)[1] for u in s["ok"] if u in legal), default=0)
            if w - okw > 0.03: line.append(f"  <-- bester Zug {b.san(chess.Move.from_uci(best))} fehlt in ok/also (+{w-okw:.2f})"); probs += 1
        if s.get("reply"):
            c = b.copy(); c.push_uci(s["ok"][0])
            if s["reply"] not in {m.uci() for m in c.legal_moves}: line.append("  !! reply ILLEGAL"); probs += 1
            else:
                r = eng.analyse(c, LIM)["pv"][0].uci()
                line.append(f"  reply {c.san(chess.Move.from_uci(s['reply']))} (Engine: {c.san(chess.Move.from_uci(r))})")
                c.push_uci(s["reply"]); fen = c.fen()
        else:
            c = b.copy(); c.push_uci(s["ok"][0]); fen = c.fen()
        print("\n".join(line))
print("Probleme:", probs); eng.quit()
