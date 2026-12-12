# Unabhaengiges "Orakel": leitet die erwartete Fehlerursache aus tiefer Stockfish-Analyse ab
# (Materialfolge bis zu einer ruhigen Stellung, Matt, Umwandlung). Nutzt python-chess, NICHT explain.js.
import json, math, chess, random
VAL = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 0}
DE = {chess.PAWN: 'Bauer', chess.KNIGHT: 'Springer', chess.BISHOP: 'Läufer', chess.ROOK: 'Turm', chess.QUEEN: 'Dame', chess.KING: 'König'}
def W(cp, mate):
    if mate is not None: return 1.0 if mate > 0 else 0.0
    cp = max(-1000, min(1000, cp)); return 1 / (1 + math.exp(-0.00368208 * cp))
def mat(b, side):
    return sum(VAL[p.piece_type] * (1 if p.color == side else -1) for p in b.piece_map().values())
def de_san(b, m):
    return b.san(m).translate(str.maketrans('KQRBN', 'KDTLS'))
def walk(b0, pv, side, plies=20):
    """Spielt die Variante; liefert Materialbilanz (Sicht side) an der letzten ruhigen Stelle + Schlagliste."""
    b = b0.copy(); base = mat(b, side); settled = (0, 0); caps = []; promos = []; checks = 0
    for i, u in enumerate(pv[:plies]):
        m = chess.Move.from_uci(u)
        if m not in b.legal_moves: break
        mover = b.turn
        if b.is_capture(m):
            sq = m.to_square if not b.is_en_passant(m) else m.to_square + (-8 if mover else 8)
            pt = b.piece_type_at(sq) or chess.PAWN
            caps.append({'ply': i, 'by': 'me' if mover == side else 'opp', 'type': DE[pt], 'sq': chess.square_name(sq), 'val': VAL[pt]})
        if m.promotion: promos.append({'ply': i, 'by': 'me' if mover == side else 'opp', 'sq': chess.square_name(m.to_square)})
        cap = b.is_capture(m) or bool(m.promotion)
        b.push(m)
        if b.is_check() and mover != side: checks += 1
        # ruhig: letzter Zug kein Schlag/Umwandlung, kein Schach, und keine lohnende Schlagmoeglichkeit fuer die Seite am Zug
        if not cap and not b.is_check():
            settled = (i + 1, mat(b, side) - base)
        if b.is_checkmate(): settled = (i + 1, mat(b, side) - base); break
    caps = [c for c in caps if c['ply'] < settled[0]]
    promos = [p for p in promos if p['ply'] < settled[0]]
    return {'net': settled[1], 'plies': settled[0], 'caps': caps, 'promos': promos, 'checks': checks}

def label(c):
    B = chess.Board(c['fen']); me = B.turn; m = chess.Move.from_uci(c['uci'])
    A = B.copy(); A.push(m)
    if not c['deepA']:
        return None
    b0, a0 = c['deepB'][0], c['deepA'][0]
    wB = W(b0['cp'], b0['mate']); wA = 1 - W(a0['cp'], a0['mate'])
    loss = wB - wA
    E = {'deep_loss': round(loss, 3), 'deep_eval_before': b0['mate'] and f"M{b0['mate']}" or b0['cp'],
         'deep_eval_after': (a0['mate'] and f"M{-a0['mate']}") or (-a0['cp'])}
    if loss < 0.08:
        E['main'] = 'KEIN_FEHLER'; return E
    sec = []
    ref = a0['pv'][0] if a0['pv'] else None
    E['refutation_uci'] = ref
    E['refutation'] = (lambda: (lambda x: ' '.join(x))([]))()
    # Widerlegung in deutscher Notation
    t = A.copy(); out = []
    for u in a0['pv'][:8]:
        mm = chess.Move.from_uci(u)
        if mm not in t.legal_moves: break
        out.append(de_san(t, mm)); t.push(mm)
    E['refutation'] = ' '.join(out)
    t = B.copy(); out = []
    for u in b0['pv'][:8]:
        mm = chess.Move.from_uci(u)
        if mm not in t.legal_moves: break
        out.append(de_san(t, mm)); t.push(mm)
    E['best_line'] = ' '.join(out); E['best_uci'] = b0['pv'][0]
    # gleichwertige Widerlegungen (fuer den Vergleich): Zuege mit fast gleicher Bewertung
    def near(lines, top):
        ok = []
        for l in lines:
            if not l['pv']: continue
            if top['mate'] is not None and top['mate'] > 0:
                if l['mate'] is not None and l['mate'] > 0: ok.append(l['pv'][0])
            elif l['cp'] is not None and top['cp'] is not None and top['cp'] - l['cp'] <= 50: ok.append(l['pv'][0])
        return ok
    E['ok_refutations'] = near(c['deepA'], a0); E['ok_best'] = near(c['deepB'], b0)
    # Matt
    # Matt nur, wenn es kurz ist (<= 5 Zuege); laengere Mattfuehrungen sind eher Material/Technik
    if a0['mate'] is not None and 0 < a0['mate'] <= 5 and not (b0['mate'] is not None and b0['mate'] < 0):
        E['main'] = 'MATT_ZUGELASSEN'; E['detail'] = f"Matt in {a0['mate']}"
        if not B.is_check():
            n = B.copy(); n.push(chess.Move.null())
            for mm in list(n.legal_moves):
                n.push(mm); mt = n.is_checkmate(); n.pop()
                if mt and mm in A.legal_moves:
                    a2 = A.copy(); a2.push(mm)
                    if a2.is_checkmate(): sec.append('Mattdrohung bestand schon vorher (' + de_san(n, mm) + ')'); break
        E['key_squares'] = [chess.square_name(chess.Move.from_uci(a0['pv'][0]).to_square)]
        E['secondary'] = sec; E['hints'] = []; E['accept'] = []; return E
    if b0['mate'] is not None and 0 < b0['mate'] <= 5 and not (a0['mate'] is not None and a0['mate'] < 0):
        E['main'] = 'MATT_VERPASST'; E['detail'] = f"Matt in {b0['mate']} mit {E['best_line'].split(' ')[0]}"
        E['key_squares'] = [chess.square_name(chess.Move.from_uci(b0['pv'][0]).to_square)]
        E['secondary'] = sec; E['hints'] = []; E['accept'] = []; return E
    # Dauerschach / Remis zugelassen: vorher klar besser, danach 0 und die Variante wiederholt Stellungen
    if a0['mate'] is None and abs(a0['cp']) <= 20 and (wB >= 0.75):
        t = A.copy(); seen = {}; rep_ = False
        for u in a0['pv'][:16]:
            mm = chess.Move.from_uci(u)
            if mm not in t.legal_moves: break
            t.push(mm); k = t.board_fen() + str(t.turn); seen[k] = seen.get(k, 0) + 1
            if seen[k] >= 2 or t.is_repetition(2): rep_ = True; break
        if rep_:
            E['main'] = 'REMIS_ZUGELASSEN'; E['detail'] = 'Dauerschach/Wiederholung'; E['key_squares'] = []
            E['secondary'] = sec; E['hints'] = []; E['accept'] = []; return E
    # Material
    wa = walk(A, a0['pv'], me); wb = walk(B, b0['pv'], me)
    # Zug selbst mitzaehlen: Material nach Partiezug relativ zu B
    dm = mat(A, me) - mat(B, me)
    lostv = -(wa['net'] + dm); gotb = wb['net']
    lost = max(0, lostv); missed = max(0, gotb)
    diff = gotb - (wa['net'] + dm)
    E['material'] = {'played_line': wa['net'] + dm, 'best_line': gotb, 'diff': diff}
    opp_caps = [x for x in wa['caps'] if x['by'] == 'opp']
    my_caps_best = [x for x in wb['caps'] if x['by'] == 'me']
    if dm < 0 and B.is_capture(m) is False:
        pass
    # Figur, die der Partiezug selbst opfert (wird geschlagen)
    promo_opp = [p for p in wa['promos'] if p['by'] == 'opp']
    def netlist(caps, who):
        # gleichwertige Abtausche herausrechnen -> was bleibt netto verloren (who='opp' schlaegt meine Steine)
        # Gleichwertiger Rueckgewinn hebt den SPAETESTEN passenden Schlag auf; der erste Verlust bleibt stehen
        mine = [x for x in caps if x['by'] == who]; theirs = [x for x in caps if x['by'] != who]
        for y in theirs:
            j = next((k for k in range(len(mine) - 1, -1, -1) if mine[k]['val'] == y['val']), None)
            if j is not None: mine.pop(j)
        return sorted(mine, key=lambda x: (-x['val'], x['ply']))
    net_lost = netlist(wa['caps'], 'opp')
    # Partiezug selbst als Schlag: zaehlt als eigener Gewinn
    if B.is_capture(m):
        pt = B.piece_type_at(m.to_square) or chess.PAWN
        v = VAL[pt]
        j = next((k for k in range(len(net_lost) - 1, -1, -1) if net_lost[k]['val'] == v), None)
        if j is not None: net_lost.pop(j)
    net_won_best = netlist(wb['caps'], 'me')
    def subof(lst):
        # nur Bauer gegen mehr als einen Bauern unterscheiden
        return 'FIGUR' if lst and lst[0]['val'] >= 3 else 'BAUER'
    E['accept'] = []
    if diff >= 1 and (lost >= 1 or promo_opp) and lost >= missed:
        E['main'] = 'MATERIAL_VERLOREN'
        E['sub'] = 'UMWANDLUNG' if promo_opp else subof(net_lost)
        E['lost'] = [f"{x['type']} {x['sq']}" for x in net_lost]
        E['key_squares'] = sorted(set([x['sq'] for x in net_lost[:2]] + [p['sq'] for p in promo_opp]))
        if missed >= 1: sec.append(f'Außerdem Materialgewinn verpasst ({missed})'); E['accept'].append('GEWINN_VERPASST')
        if wa['checks'] >= 2: sec.append('Gegner kommt mit Schachs an den König')
    elif diff >= 1 and missed >= 1:
        E['main'] = 'GEWINN_VERPASST'
        E['sub'] = subof(net_won_best)
        E['won'] = [f"{x['type']} {x['sq']}" for x in net_won_best]
        E['key_squares'] = sorted(set(x['sq'] for x in net_won_best[:2]))
        if lost >= 1 or (net_lost and net_lost[0]['val'] >= 3):
            sec.append('Außerdem Material verloren: ' + ', '.join(f"{x['type']} {x['sq']}" for x in net_lost)); E['accept'].append('MATERIAL_VERLOREN')
    else:
        E['main'] = 'POSITIONELL'
        if wa['checks'] >= 2: sec.append('Gegner kommt mit Schachs an den König')
        if B.fullmove_number <= 12: sec.append('Eröffnungsphase')
    # Mechanismus-Hinweise (automatisch, nicht bewertet)
    hints = []
    if ref:
        r = chess.Move.from_uci(ref)
        if r in A.legal_moves:
            if A.is_capture(r) and not A.is_en_passant(r):
                tsq = r.to_square
                if not A.attackers(me, tsq): hints.append(f'{DE[A.piece_type_at(tsq)]} auf {chess.square_name(tsq)} ungedeckt')
                else: hints.append(f'{DE[A.piece_type_at(tsq)]} auf {chess.square_name(tsq)} geschlagen (gedeckt)')
            A2 = A.copy(); A2.push(r)
            tg = [s for s in A2.attacks(r.to_square) if A2.piece_at(s) and A2.piece_at(s).color == me and (VAL[A2.piece_type_at(s)] >= 3 or A2.piece_type_at(s) == chess.KING)]
            if len(tg) >= 2: hints.append('Doppelangriff/Gabel auf ' + ', '.join(f'{DE[A2.piece_type_at(s)]} {chess.square_name(s)}' for s in tg))
            for s in chess.SquareSet(A2.occupied_co[me]):
                if A2.piece_type_at(s) in (chess.QUEEN, chess.ROOK, chess.BISHOP, chess.KNIGHT) and A2.is_pinned(me, s) and not A.is_pinned(me, s):
                    hints.append(f'{DE[A2.piece_type_at(s)]} {chess.square_name(s)} an König gefesselt')
            # Drohung schon vor dem Zug?
            if not B.is_check():
                n = B.copy(); n.push(chess.Move.null())
                if r in n.legal_moves and n.is_capture(r) and E['main'] == 'MATERIAL_VERLOREN':
                    hints.append('Schlag war schon vor dem Zug möglich (Drohung übersehen?)')
    if promo_opp: hints.append('Gegner wandelt um auf ' + ', '.join(p['sq'] for p in promo_opp))
    E['hints'] = hints
    E['secondary'] = sec
    return E

if __name__ == '__main__':
    deep = json.load(open('deep.json'))
    res = []
    for c in deep:
        E = label(c)
        if E is None or E['main'] == 'KEIN_FEHLER': continue
        c['expected'] = E; res.append(c)
    import collections
    print(len(res), collections.Counter(c['expected']['main'] for c in res))
    json.dump(res, open('labeled.json', 'w'), ensure_ascii=False)
