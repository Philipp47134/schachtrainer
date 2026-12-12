import json, random, collections
rows = json.load(open('/home/user/t/rows.json'))
data = {}
for f in ['import_analysis.json','import_analysis2.json','import_analysis3.json']:
    data.update(json.load(open('/mnt/project-files/schach-v4/data/'+f)))
random.seed(20261212)
cand = [r for r in rows if r['cls'] in ('mistake','blunder')]
by = collections.defaultdict(list)
for r in cand: by[r['tag']].append(r)
for v in by.values(): random.shuffle(v)
# Quote je Tag: proportional, aber min 4 und max 30
total = 330; out = []; pergame = collections.Counter()
quota = {t: max(4, min(30, round(total*len(v)/len(cand)))) for t, v in by.items()}
for t, v in by.items():
    n = 0
    for r in v:
        if n >= quota[t]: break
        if pergame[r['gid']] >= 2: continue
        g = data[r['gid']]
        out.append({'gid': r['gid'], 'ply': r['ply'], 'fen': r['fen'], 'uci': r['uci'], 'san': r['san'], 'cls': r['cls'], 'old_tag': r['tag'],
                    'p': g['pos'][r['ply']], 'q': g['pos'][r['ply']+1]})
        pergame[r['gid']] += 1; n += 1
print(len(out), len(set(o['gid'] for o in out)))
json.dump(out, open('cand.json','w'))
