# Sprachmodell für den Koordinaten-Trainer verkleinern: python3 vosk-modell.py <Ordner vosk-model-small-de-0.15> <Ziel.tar.gz>
# Vosk baut die Feldnamen-Grammatik selbst aus HCLr.fst. Aus Gr.fst (großes Sprachmodell, 29 MB) braucht es dann nur
# die Wortliste, davon nur die Wörter aus js/ui/koord-sprache.js. Neue Wörter dort -> WORTE ergänzen und neu bauen.
import gzip, io, os, struct, sys, tarfile
WORTE = "a anton b berta c cäsar d dora e emil f friedrich g gustav h heinrich eins zwei drei vier fünf sechs sieben acht [unk] <eps> !SIL".split()
src, dst = sys.argv[1:3]
b, p = open(os.path.join(src, "graph/Gr.fst"), "rb").read(), 0
def num(f):
    global p
    v = struct.unpack_from("<" + f, b, p)[0]; p += struct.calcsize(f); return v
def text():
    global p
    n = num("i"); v = b[p:p + n]; p += n; return v.decode()
num("i"); text(); text(); num("i"); flags = num("i"); [num("q") for _ in range(4)]
assert flags & 1, "Gr.fst ohne Wortliste"
num("i"); name = text(); avail, size = num("q"), num("q")
ids = {}
for _ in range(size):
    w = text(); ids[w] = num("q")
missing = [w for w in WORTE if w not in ids]
assert not missing, f"nicht im Modell: {missing}"
s = lambda t: struct.pack("<i", len(t.encode())) + t.encode()
table = struct.pack("<i", 2125658996) + s(name) + struct.pack("<qq", avail, len(WORTE)) + b"".join(s(w) + struct.pack("<q", ids[w]) for w in WORTE)
gr = struct.pack("<i", 2125659606) + s("vector") + s("standard") + struct.pack("<iiQqqq", 2, 3, 3, 0, 1, 0) + table * 2 + struct.pack("<fq", 0.0, 0)
files = {}
for d, _, fs in os.walk(src):
    for f in fs:
        path = os.path.join(d, f); files[os.path.relpath(path, src)] = open(path, "rb").read()
files["graph/Gr.fst"] = gr
with open(dst, "wb") as out, gzip.GzipFile("", "wb", 9, out, mtime=0) as z, tarfile.open(fileobj=z, mode="w", format=tarfile.USTAR_FORMAT) as t:
    for d in ["", "am", "conf", "graph", "graph/phones", "ivector"]:   # ohne Ordner-Einträge kann Vosk im Browser nicht speichern
        i = tarfile.TarInfo(("modell/" + d).rstrip("/")); i.type, i.mode, i.mtime = tarfile.DIRTYPE, 0o755, 1600000000; t.addfile(i)
    for n in sorted(files):
        i = tarfile.TarInfo("modell/" + n); i.size, i.mtime = len(files[n]), 1600000000; t.addfile(i, io.BytesIO(files[n]))
print(dst, round(os.path.getsize(dst) / 1e6, 1), "MB")
