#!/usr/bin/env python3
"""Haalt gescande rotsen van Poly Haven (CC0) en maakt er lichte versies van voor in het spel.
Nodig: pip install pillow numpy, npm install --no-save meshoptimizer.

  textures/<set>.bin        de vormen, per rots drie niveaus (zie src/scan.js voor de indeling)
  textures/<set>_<n>.webp   kleur, gedeeld door het gemiddelde (0,5 lineair = gewoon), met de hoeken van de scan donkerder
  textures/<set>_<n>_n.webp de normaal van de volle scan, in de ruimte van de rots. Zo houdt de lichte vorm elke barst en is er geen raaklijn nodig.

De rotsen staan rechtop met de grond op y = 0 en passen om de bol waar wagens tegen botsen: ongeveer 1 breed en 1 hoog."""
import io, json, os, struct, subprocess, sys, tempfile, urllib.request
import numpy as np
from PIL import Image
N, LEVELS = 1024, (2400, 1000, 220)
# naam bij Poly Haven en hoeveel van de hoogte onder de grond gaat, zodat hij niet op zijn smalle onderkant balanceert
SETS = {'keien': {'namaqualand_boulder_03': 0.12, 'namaqualand_boulder_04': 0.05, 'namaqualand_boulder_02': 0.05, 'namaqualand_boulder_06': 0.18, 'namaqualand_boulder_05': 0.32}}
here = os.path.dirname(os.path.abspath(__file__)); out = os.path.join(here, '..', 'textures')

def get(url): return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'texture-fetch/1.0'}), timeout=120).read()
def lin(a): return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
def srgb(a): return np.where(a <= 0.0031308, a * 12.92, 1.055 * np.maximum(a, 0) ** (1 / 2.4) - 0.055)
def unit(a): return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)

def load(name):
    f = json.loads(get('https://api.polyhaven.com/files/' + name))['gltf']['1k']['gltf']; g = json.loads(get(f['url'])); inc = {os.path.basename(k): v['url'] for k, v in f['include'].items()}
    b = get(next(u for k, u in inc.items() if k.endswith('.bin'))); prim = g['meshes'][0]['primitives'][0]
    def acc(i):
        a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]; t = {5123: np.uint16, 5125: np.uint32, 5126: np.float32}[a['componentType']]
        return np.frombuffer(b, t, a['count'] * k, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, k)
    A = prim['attributes']; img = {k: Image.open(io.BytesIO(get(next(u for n, u in inc.items() if k in n)))).convert('RGB').resize((N, N), Image.LANCZOS) for k in ('diff', 'arm', 'nor_gl')}
    return acc(A['POSITION']).astype(np.float64), acc(A['NORMAL']).astype(np.float64), acc(A['TEXCOORD_0']).astype(np.float64), acc(prim['indices']).reshape(-1, 3).astype(np.int64), {k: np.asarray(v, np.float32) / 255 for k, v in img.items()}

def fit(p, n, cut):
    """Zet de rots op maat. Een lange rots wordt iets ronder, want de botsing is een bol."""
    p = p - [0, p[:, 1].min() + cut * np.ptp(p[:, 1]), 0]; top = p[:, 1].max(); body = p[(p[:, 1] > 0) & (p[:, 1] < top * 0.6)]; lo, hi = np.percentile(body[:, [0, 2]], [1, 99], axis=0); mid, half = (lo + hi) / 2, (hi - lo) / 2; mean = np.sqrt(half[0] * half[1])
    s = np.array([(mean / half[0]) ** 0.6 / mean, 1 / top, (mean / half[1]) ** 0.6 / mean]); q = p.copy(); q[:, 0] -= mid[0]; q[:, 2] -= mid[1]; q *= s; return q, unit(n / s)

def bake(p, n, uv, ix, nor):
    """Rekent de normaal van de volle scan uit voor elk beeldpunt van de foto."""
    P, M, T = p[ix], n[ix], uv[ix] * N; e1, e2, d1, d2 = P[:, 1] - P[:, 0], P[:, 2] - P[:, 0], T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]
    det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]; ok = np.abs(det) > 1e-9; det = np.where(ok, det, 1)[:, None]
    tu, tv = unit((e1 * d2[:, 1:] - e2 * d1[:, 1:]) / det), -unit((e2 * d1[:, :1] - e1 * d2[:, :1]) / det)
    # driehoeken dwars over de hele foto zijn foutjes in de scan
    size = np.ceil(np.maximum.reduce([np.linalg.norm(d1, axis=1), np.linalg.norm(d2, axis=1), np.linalg.norm(d1 - d2, axis=1)]) * 1.6).clip(1, 65).astype(int); ok &= size < 65; acc = np.zeros((N * N, 3)); cnt = np.zeros(N * N)
    for k in np.unique(size[ok]):
        t = np.nonzero(ok & (size == k))[0]; a, b = np.meshgrid(np.arange(k + 1), np.arange(k + 1)); a, b = a[a + b <= k] / k, b[a + b <= k] / k; w = np.stack([1 - a - b, a, b], 1)
        for c in np.array_split(t, max(1, len(t) * len(w) // 2000000 + 1)):
            q = np.einsum('sk,tkc->tsc', w, T[c]).reshape(-1, 2); x, y = (np.floor(q).astype(int) % N).T; m = unit(np.einsum('sk,tkc->tsc', w, M[c])).reshape(-1, 3); f = np.repeat(c, len(w)); s = nor[y, x] * 2 - 1
            a3 = unit(tu[f] - m * (tu[f] * m).sum(1, keepdims=True)); b3 = unit(tv[f] - m * (tv[f] * m).sum(1, keepdims=True)); r = unit(a3 * s[:, :1] + b3 * s[:, 1:2] + m * s[:, 2:]); i = y * N + x
            for j in range(3): acc[:, j] += np.bincount(i, r[:, j], N * N)
            cnt += np.bincount(i, minlength=N * N)
    return acc.reshape(N, N, 3), cnt.reshape(N, N)

def fill(a, has):
    """Vult de lege plekken tussen de stukken foto met de kleur ernaast, anders zie je verderop randen."""
    lv = [(a * has[..., None], has.astype(np.float64))]
    while lv[-1][1].shape[0] > 1: c, w = lv[-1]; h = len(w) // 2; lv.append((c.reshape(h, 2, h, 2, -1).sum((1, 3)), w.reshape(h, 2, h, 2).sum((1, 3))))
    up = lv[-1][0] / lv[-1][1][..., None]
    for c, w in lv[-2::-1]: up = np.where(w[..., None] > 0, c / np.maximum(w, 1e-9)[..., None], up.repeat(2, 0).repeat(2, 1))
    return up

def save(a, name, q):
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(out, name + '.webp'), quality=q, method=6)

for name, srcs in SETS.items():
    if len(sys.argv) > 1 and name not in sys.argv[1:]: continue
    blob = [struct.pack('<2H', len(srcs), len(LEVELS))]
    for k, (src, cut) in enumerate(srcs.items()):  # de kleur gaat voor 45% naar grijs, anders wordt grijze steen blauw en korstmos fel oranje
        p, n, uv, ix, img = load(src); p, n = fit(p, n, cut); uv = uv % 1.0 if uv.min() < 0 or uv.max() > 1 else uv
        m, cnt = bake(p, n, uv, ix, img['nor_gl']); has = cnt > 0; c = lin(img['diff']); c = c / c[has].mean(0) * 0.5; c += (c @ np.array([0.30, 0.55, 0.15]))[..., None] * 0.45 - c * 0.45; ao = img['arm'][..., :1]
        save(srgb(fill(c * (0.8 + 0.2 * ao / ao[has].mean()), has)), f'{name}_{k}', 80); save(unit(fill(unit(m), has)) * 0.5 + 0.5, f'{name}_{k}_n', 86)
        with tempfile.TemporaryDirectory() as d:
            a, b = os.path.join(d, 'a'), os.path.join(d, 'b'); open(a, 'wb').write(struct.pack('<2I', len(p), ix.size) + np.hstack([p, n, uv]).astype('<f4').tobytes() + ix.astype('<u4').tobytes())
            subprocess.run(['node', os.path.join(here, 'simplify.mjs'), a, b, *map(str, LEVELS)], check=True); r = np.fromfile(b, '<u4')
        for _ in LEVELS:
            t, r = r[1:1 + r[0]], r[1 + r[0]:]; use, new = np.unique(t, return_inverse=True); q = p[use].copy(); deep = p[:, 1].min(); q[q[:, 1] < deep + 0.06, 1] -= max(0, 0.4 + deep)  # de onderkant steekt diep genoeg de grond in, ook op een helling
            blob += [struct.pack('<2H', len(use), len(t)), np.round(q * 8192).astype('<i2').tobytes(), np.round(uv[use] * 65535).astype('<u2').tobytes(), np.round(n[use] * 127).astype('i1').tobytes(), b'\0' * (len(use) % 2), new.astype('<u2').tobytes()]
        print(name, k, src, 'maat', np.ptp(p, 0).round(2), *(os.path.getsize(os.path.join(out, f'{name}_{k}{s}.webp')) // 1024 for s in ('', '_n')), 'kB', file=sys.stderr)
    open(os.path.join(out, name + '.bin'), 'wb').write(b''.join(blob)); print(name, sum(map(len, blob)) // 1024, 'kB vorm', file=sys.stderr)
