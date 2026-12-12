import json, chess, chess.engine, sys
cand = json.load(open('cand.json'))
eng = chess.engine.SimpleEngine.popen_uci('/usr/games/stockfish')
eng.configure({'Threads': 4, 'Hash': 256})
def info2(i, b):
    sc = i['score'].pov(b.turn)
    return {'cp': sc.score(mate_score=100000) if not sc.is_mate() else None, 'mate': sc.mate(), 'pv': [m.uci() for m in i.get('pv', [])], 'depth': i.get('depth')}
out = []
for k, c in enumerate(cand):
    b = chess.Board(c['fen'])
    lim = chess.engine.Limit(depth=22, time=1.5)
    ib = eng.analyse(b, lim, multipv=3)
    a = b.copy(); a.push_uci(c['uci'])
    if a.is_game_over():
        ia = []
    else:
        ia = eng.analyse(a, lim, multipv=3)
    c['deepB'] = [info2(i, b) for i in ib]   # Sicht Seite am Zug in B (Ziehender)
    c['deepA'] = [info2(i, a) for i in ia]   # Sicht Gegner (am Zug in A)
    out.append(c)
    if k % 20 == 0: print(k, flush=True)
eng.quit()
json.dump(out, open('deep.json', 'w'))
print('fertig')
