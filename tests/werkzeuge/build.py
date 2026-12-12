import json, random, collections, sys
sys.path.insert(0, '.')
from hand import H
d = json.load(open('labeled.json'))
def hkey(c):
    for (f, san, v, note, acc) in H:
        if c['fen'].startswith(f) and c['san'] == san: return (v, note, acc)
    return None
random.seed(42)
want = {'MATT_ZUGELASSEN': 99, 'MATT_VERPASST': 99, 'REMIS_ZUGELASSEN': 99, 'POSITIONELL': 60, 'GEWINN_VERPASST': 63}
hand = [c for c in d if hkey(c)]
rest = [c for c in d if not hkey(c)]
cnt = collections.Counter(c['expected']['main'] for c in hand)
by = collections.defaultdict(list)
for c in rest: by[c['expected']['main']].append(c)
out = list(hand)
for k, v in by.items():
    random.shuffle(v)
    if k != 'MATERIAL_VERLOREN': out += v[:max(0, want[k] - cnt[k])]
out += by['MATERIAL_VERLOREN'][:250 - len(out)]
out.sort(key=lambda c: (c['gid'], c['ply']))
gold = []
for i, c in enumerate(out):
    E = c['expected']; h = hkey(c)
    g = {'id': i + 1, 'game': c['gid'], 'ply': c['ply'], 'fen': c['fen'], 'uci': c['uci'], 'san': c['san'], 'cls': c['cls'],
         'p': c['p'], 'q': c['q'], 'checked': 'hand' if h else 'auto', 'expected': E}
    if h:
        v, note, acc = h
        g['note'] = note
        if v == 'unklar': g['unclear'] = True
        if acc and acc not in E['accept']: E['accept'].append(acc)
    gold.append(g)
print(len(gold), collections.Counter(g['expected']['main'] for g in gold), sum(g['checked'] == 'hand' for g in gold))
json.dump(gold, open('/home/user/schachtrainer/tests/gold.json', 'w'), ensure_ascii=False, indent=1)
