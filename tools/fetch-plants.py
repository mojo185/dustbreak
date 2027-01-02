#!/usr/bin/env python3
"""Maakt de planten en bomen van het oerwoud uit 3D-scans van Poly Haven (CC0). Nodig: pip install pillow numpy, en voor het tekenen van de scans node met playwright, three en meshoptimizer.

  textures/planten.webp    kleur; buiten het blad loopt de bladkleur door, anders krijgt het blad verderop een rand
  textures/planten_a.webp  waar het blad is
  textures/planten_n.webp  rood/groen = helling naar rechts en omlaag, blauw = hoeveel licht er tussen de bladeren komt (halve maat)
  textures/bomen*.webp     hele bomen voor in de verte: een rij per soort, acht aanzichten rondom
  textures/wild*, wildbomen*  hetzelfde voor de andere banen: sparren, struiken, kokerbomen, gras en verkoolde bomen; textures/palm* = veren en schors van de kokospalm
  textures/planten.bin     u32 lengte, json (vakken, bomen, planten), daarna de vormen: per punt plaats 3 x i16, normaal 3 x i8 + 1, uv 2 x u16; dan de indices u16

Gebruik: SCANS=/tmp/scans MODS=/tmp/node_modules NODE_PATH=... python3 tools/fetch-plants.py
Takken, struiken en hele bomen tekent tools/bake-plants.cjs; losse varenveren, lianen, klimop en graspollen worden hier van gefotografeerde bladeren gelegd."""
import io, json, math, os, random, subprocess, urllib.request
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
N = 2048; here = os.path.dirname(os.path.abspath(__file__)); out = os.path.join(here, '..', 'textures'); R = random.Random(515)
SCANS = os.environ.get('SCANS', '/tmp/scans'); MODS = os.environ.get('MODS', '/tmp/node_modules'); BAKED = os.environ.get('GEBAKKEN', '/tmp/gebakken')
NEED = {'jacaranda_tree': 'leaves_alpha', 'tree_small_02': 'leaves_alpha', 'island_tree_01': 'leaves_alpha', 'pachira_aquatica_01': 'leaves_alpha', 'periwinkle_plant': 'opacity', 'anthurium_botany_01': 'Alpha', 'calathea_orbifolia_01': 'Alpha', 'fern_02': 'Alpha', 'nettle_plant': 'Alpha', 'weed_plant_02': 'Alpha', 'shrub_sorrel_01': 'Alpha', 'grass_medium_02': 'Alpha', 'shrub_03': 'Alpha',
        'fir_sapling_medium': 'twigs_alpha', 'wild_rooibos_bush': 'Alpha', 'searsia_lucida': 'Alpha', 'othonna_cerarioides': 'Alpha', 'grass_medium_01': 'Alpha', 'quiver_tree_01': None, 'quiver_tree_02': None}

def fetch(url, p):
    if not os.path.exists(p): os.makedirs(os.path.dirname(p), exist_ok=True); open(p, 'wb').write(urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'texture-fetch/1.0'}), timeout=300).read())
    return p
def scan(name, al):
    d = os.path.join(SCANS, name); f = json.load(open(fetch('https://api.polyhaven.com/files/' + name, d + '/files.json'))); g = f['gltf']['1k']['gltf']; fetch(g['url'], d + '/m.gltf')
    for k, v in g['include'].items(): fetch(v['url'], os.path.join(d, k))
    if not al: return
    a = f[al]['1k']; fetch((a.get('jpg') or a.get('png'))['url'], d + '/alpha.img')
for n, a in NEED.items(): scan(n, a)
if not os.path.isdir(BAKED): subprocess.run(['node', os.path.join(here, 'bake-plants.cjs'), SCANS, MODS, BAKED], check=True)

def bleed(im):
    """Laat de kleur van het blad doorlopen in het lege deel."""
    a = np.asarray(im, np.float64); h, w = a.shape[:2]; n = 1 << (max(h, w) - 1).bit_length(); q = np.zeros((n, n, 4)); q[:h, :w] = a; k = (q[..., 3] / 255) ** 2; lv = [(q[..., :3] * k[..., None], k)]
    while len(lv[-1][1]) > 1: c, t = lv[-1]; m = len(t) // 2; lv.append((c.reshape(m, 2, m, 2, 3).sum((1, 3)), t.reshape(m, 2, m, 2).sum((1, 3))))
    up = lv[-1][0] / np.maximum(lv[-1][1], 1e-9)[..., None]
    for c, t in lv[-2::-1]: up = np.where(t[..., None] > 1e-3, c / np.maximum(t, 1e-9)[..., None], up.repeat(2, 0).repeat(2, 1))
    o = a.copy(); o[..., :3] = np.where(a[..., 3:] > 250, a[..., :3], up[:h, :w]); return Image.fromarray(np.clip(o, 0, 255).astype('u1'), 'RGBA')
def tone(im, light=1.0, sat=1.0, tint=(1, 1, 1)):
    a = np.asarray(im, np.float32).copy(); c = a[..., :3]; g = c @ np.array([0.3, 0.59, 0.11], 'f4'); a[..., :3] = np.clip((g[..., None] + (c - g[..., None]) * sat) * light * np.array(tint, 'f4'), 0, 255); return Image.fromarray(a.astype('u1'), 'RGBA')
def blur(x, r):  # drie keer een vlak gemiddelde lijkt genoeg op een klok
    r = max(1, round(r)); x = x.astype('f8')
    for ax in (0, 1, 0, 1, 0, 1): c = np.cumsum(np.pad(x, [(r + 1, r) if a == ax else (0, 0) for a in (0, 1)], 'edge'), ax); m = 2 * r + 1; x = (np.take(c, range(m, c.shape[ax]), ax) - np.take(c, range(0, c.shape[ax] - m), ax)) / m
    return x
def photo(name, part=''):  # kleur met doorzichtigheid, en de normaal ernaast (groen omlaag, blauw = open of beschut)
    d = os.path.join(SCANS, name, 'textures'); f = lambda k: next(os.path.join(d, x) for x in sorted(os.listdir(d)) if k in x and part in x)
    c = Image.open(f('_diff_')).convert('RGB'); al = os.path.join(SCANS, name, 'alpha.img'); a = Image.open(al).convert('L').resize(c.size) if part in ('', 'leaves') and os.path.exists(al) else Image.new('L', c.size, 255); c.putalpha(a)
    n = np.asarray(Image.open(f('_nor_gl_')).convert('RGB')).copy(); n[..., 1] = 255 - n[..., 1]; n[..., 2] = np.asarray(Image.open(f('_arm_')).convert('RGB').resize(c.size))[..., 0]; return c, Image.fromarray(n)
def baked(name):
    c = Image.open(os.path.join(BAKED, name + '.png')).convert('RGBA'); n = np.asarray(Image.open(os.path.join(BAKED, name + '_n.png')).convert('RGBA'), np.float32); a = n[..., 3] / 255; d = n[..., 2] / 255
    # wat dieper tussen de bladeren ligt dan zijn omgeving krijgt minder licht
    s = c.width * 0.05; G = lambda x: blur(x, s); mean = G(d * a) / np.maximum(G(a), 1e-3); o = np.clip(1 - 3.2 * np.maximum(0, d - mean + 0.02), 0.30, 1) * 255
    m = np.dstack([n[..., 0], n[..., 1], o]).clip(0, 255).astype('u1'); return c, Image.fromarray(m)
TILES = {}
def tile(name, two, w, h=None, **t): c, n = two; TILES[name] = (tone(c, **t), n, w, h or round(w * c.height / c.width))
flat = lambda c: (c, Image.fromarray(np.dstack([np.full((c.height, c.width), 128, 'u1')] * 2 + [np.full((c.height, c.width), 255, 'u1')])))

# --- bomen en planten uit de scans ---
GREEN = {'jacaranda': dict(light=1.20, sat=1.05, tint=(0.84, 1.07, 0.78)), 'slank': dict(light=0.95, sat=1.0, tint=(1.0, 1.0, 0.72)), 'eiland': dict(light=1.10, sat=0.95, tint=(0.82, 1.06, 0.85)), 'pachira': dict(light=1.35, sat=1.0, tint=(0.95, 1.0, 0.85))}
info = {f[:-5]: json.load(open(os.path.join(BAKED, f))) for f in sorted(os.listdir(BAKED)) if f.endswith('.json')}
for n, g in GREEN.items():
    for i in range(4): tile(f'{n}_tros{i}', baked(f'{n}_tros{i}'), 256, **g)
    tile(f'{n}_stam', photo(info[n]['scan'], {'jacaranda': 'trunk', 'slank': 'tree_small_02_', 'eiland': 'island_tree_01_', 'pachira': 'bark'}[n]), 224 if n != 'pachira' else 128, light=0.9, sat=0.8)
PT = {'lepel': dict(light=1.5, tint=(0.95, 1.05, 0.8)), 'streep': dict(light=1.35), 'varen': dict(light=1.12, sat=0.95), 'netel': dict(light=1.3, tint=(0.95, 1, 0.9)), 'kruid': dict(light=1.25, sat=0.9), 'klaver': dict(light=0.95, sat=0.9), 'bloem': dict(light=0.95, sat=0.85), 'struik': dict(light=1.35, tint=(0.95, 1, 0.85))}
PT['lepel2'] = PT['lepel']; PT['varen2'] = PT['varen']; PW = {'lepel': 384, 'streep': 320, 'varen': 384, 'netel': 224, 'kruid': 224, 'klaver': 224, 'bloem': 256, 'struik': 320}
SAME = {'lepel2': 'lepel', 'varen2': 'varen'}; plants = [n for n in PT]
for n in plants:
    if n in PW: tile(n, photo(info[n]['scan'], 'leaves' if n == 'struik' else ''), PW[n], **PT[n])
    for i in range(2): c, m = baked(f'{n}_zij{i}'); k = 208 / max(c.size); tile(f'{n}_zij{i}', (c, m), round(c.width * k), round(c.height * k), **PT[n])

# --- losse bladeren, gelegd tot veren, lianen en klimop ---
def cut(im, box, turn=0):
    w, h = im.size; c = im.crop(tuple(round(v * s) for v, s in zip(box, (w, h, w, h)))); a = np.asarray(c)[..., 3] > 100; small = np.asarray(Image.fromarray((a * 255).astype('u1')).resize((max(1, c.width // 4), max(1, c.height // 4)), Image.BOX)) > 90; seen = np.zeros(small.shape, bool); best = []
    for j, i in zip(*np.nonzero(small)):  # alleen het grootste stuk houden: buren op de foto steken soms het vak in
        if seen[j, i]: continue
        st = [(j, i)]; seen[j, i] = True; k = []
        while st:
            q = st.pop(); k.append(q)
            for v in range(max(0, q[0] - 1), min(small.shape[0], q[0] + 2)):
                for u in range(max(0, q[1] - 1), min(small.shape[1], q[1] + 2)):
                    if small[v, u] and not seen[v, u]: seen[v, u] = True; st.append((v, u))
        if len(k) > len(best): best = k
    M = np.zeros(small.shape, 'u1')
    for v, u in best: M[v, u] = 255
    M = Image.fromarray(M).filter(ImageFilter.MaxFilter(5)).resize(c.size, Image.BILINEAR); arr = np.asarray(c).copy(); arr[..., 3] = arr[..., 3] * (np.asarray(M) > 60)
    c = bleed(Image.fromarray(arr)).rotate(turn, expand=True, resample=Image.BICUBIC); return c.crop(Image.fromarray(((np.asarray(c)[..., 3] > 60) * 255).astype('u1')).getbbox())
def put(c, leaf, x, y, size, ang):
    """Legt een blad met de steel op (x, y), lengte size, hoek ang (graden, 0 = naar rechts, 90 = omhoog)."""
    s = size / leaf.width; l = leaf.resize((max(2, round(leaf.width * s)), max(2, round(leaf.height * s))), Image.LANCZOS); W = l.width * 2 + 8; k = Image.new('RGBA', (W, W)); k.paste(l, (W // 2, W // 2 - l.height // 2)); k = k.rotate(ang, resample=Image.BICUBIC); x, y = round(x - W / 2), round(y - W / 2)
    x0, y0 = max(0, x), max(0, y); x1, y1 = min(c.width, x + W), min(c.height, y + W)
    if x1 > x0 and y1 > y0: c.alpha_composite(k.crop((x0 - x, y0 - y, x1 - x, y1 - y)), (x0, y0))
def relief(c, k=2.2):  # helling en diepte uit de helderheid, voor gelegde bladeren
    a = np.asarray(c, np.float32); l = blur(a[..., :3].mean(2) * a[..., 3] / 255, 1) / 255; gy, gx = np.gradient(l); return c, Image.fromarray(np.dstack([128 - gx * k * 255, 128 - gy * k * 255, np.clip(120 + l * 420, 90, 255)]).clip(0, 255).astype('u1'))
fern = photo('fern_02')[0]; f1 = cut(fern, (0.08, 0.08, 0.24, 0.93), -90); f2 = cut(fern, (0.32, 0.02, 0.45, 0.80), -90); h1 = tone(cut(photo('shrub_03')[0], (0.02, 0.30, 0.33, 0.68), -90), 0.72, 0.8, (0.78, 0.98, 0.72)); per = photo('periwinkle_plant')[0]; E = [tone(cut(per, b), 0.72, 0.85, (0.92, 1, 0.85)) for b in ((0.30, 0.80, 0.64, 1.0), (0.62, 0.80, 0.93, 1.0))]
tile('veer', relief(tone(f1, 1.1, 0.9)), 384, 120)
def frond(w=1152, h=576, n=30):  # boomvaren: een nerf met varenblaadjes aan weerszijden
    c = Image.new('RGBA', (w, h)); d = ImageDraw.Draw(c)
    for i in range(n):
        t = 0.05 + 0.93 * i / n; k = math.sin(math.pi * min(1, t * 0.86 + 0.14)) ** 0.8
        for s in (-1, 1):
            if R.random() < 0.05: continue
            put(c, tone(f1 if i % 2 else f2, 0.80 + 0.28 * R.random() + 0.12 * t, 0.9, (0.9 + 0.1 * R.random(), 1, 0.85)), w * t * 0.97, h / 2, h * 0.50 * k * (0.84 + 0.2 * R.random()), s * (70 - 34 * t) + (R.random() - 0.5) * 12)
    d.line([(0, h // 2), (int(w * 0.95), h // 2)], fill=(70, 58, 34, 255), width=7); return c
tile('boomvaren', relief(frond()), 512)
def vine(w, h, n, lo, hi, size):  # slierten beginnen en eindigen op eigen hoogte; achter donker, voor licht
    c = Image.new('RGBA', (w, h)); d = ImageDraw.Draw(c)
    for i in range(n):
        f = i / n; px = w * (0.06 + 0.88 * R.random()); mid = 1 - abs(px / w - 0.5) * 1.3; y0 = h * 0.16 * R.random() ** 2; l = h * (lo + (hi - lo) * R.random() * mid); ph = R.random() * 6; am = 5 + 9 * R.random(); X = lambda q: px + math.sin(q * 6 + ph) * am * q; d.line([(X(k / 20), y0 + l * k / 20) for k in range(21)], fill=(46, 38, 24, 255), width=R.choice([2, 3, 4]))
        for k in range(int(l / h * (20 + 34 * R.random()))): q = 1 - R.random() ** 1.25; put(c, tone(R.choice([h1, *E, *E]), (0.34 + 0.72 * f) * (0.8 + 0.4 * R.random()), 0.95), X(q), y0 + l * q, size * (0.55 + 0.75 * R.random()) * (1.1 - 0.5 * q), -90 + (R.random() - 0.5) * 150)
    return c
tile('liaan', relief(vine(640, 896, 26, 0.25, 0.80, 44)), 288); tile('liaan2', relief(vine(448, 896, 7, 0.40, 0.84, 34)), 176)
def climb(w=768, n=900):  # klimop plat op de rots: dicht in het midden, uitlopers naar buiten
    c = Image.new('RGBA', (w, w)); d = ImageDraw.Draw(c); L = []
    for a in range(15):
        t = a / 15 * math.tau + R.random() * 0.4; x = y = w / 2
        for k in range(int(14 + 15 * R.random())): t += (R.random() - 0.5) * 0.55; q = (x + math.cos(t) * 13, y + math.sin(t) * 13 + 2); d.line([(x, y), q], fill=(52, 44, 28, 255), width=3); x, y = q; L += [(x + R.gauss(0, 15), y + R.gauss(0, 15), R.random()) for _ in range(3)]
    R.shuffle(L)
    for i, (x, y, k) in enumerate(L): f = i / len(L); put(c, tone(R.choice([h1, h1, *E]), 0.45 + 0.60 * f + 0.15 * k, 0.9), x, y, 26 + 26 * k, -90 + (R.random() - 0.5) * 170)
    return c
tile('klimop', relief(climb()), 288)
def tuft():  # graspol: een paar gescande halmen door elkaar
    c = Image.new('RGBA', (900, 620)); L = [Image.open(os.path.join(BAKED, f'{n}_zij{i}.png')).convert('RGBA') for n in ('halm', 'halm2') for i in (0, 1)]
    for i in range(22): k = tone(L[i % 4], 0.75 + 0.5 * i / 22, 1.5, (0.80, 1.08, 0.72)); s = (0.42 + 0.30 * R.random()) * 620 / k.height * (1.25 if i % 4 < 2 else 1); k = k.resize((round(k.width * s), round(k.height * s)), Image.LANCZOS); k = k.transpose(Image.FLIP_LEFT_RIGHT) if R.random() < 0.5 else k; c.alpha_composite(k, (round(max(0, min(900 - k.width, 450 + R.gauss(0, 130) - k.width / 2))), 620 - k.height))
    return c
tile('gras', relief(tuft()), 288)

# --- alles op een plaat ---
def plaat(naam, ver, kleur, plants, rijen):  # kleur: toon per boomsoort; rijen: welke bomen een rij krijgen in de plaat voor de verte
    def pack(k):
        at = {}; x = y = row = 0
        for n in sorted(TILES, key=lambda n: -TILES[n][3]):
            w, h = [math.ceil(v * k / 4) * 4 + 8 for v in TILES[n][2:]]
            if x + w > N: x = 0; y += row; row = 0
            if y + h > N: return None
            at[n] = (x + 4, y + 4, w - 8, h - 8); x += w; row = max(row, h)
        return at, y + row
    k = 1.6
    while not pack(k): k -= 0.01
    at, high = pack(k); print(f'maat x{k:.2f}, {high} van {N} hoog'); col = np.zeros((N, N, 4), 'u1'); nor = np.full((N, N, 3), 128, 'u1'); nor[..., 2] = 255
    for n, (x, y, w, h) in at.items():
        c, m, *_ = TILES[n]; c = bleed(c); p = np.asarray(c, np.float32) / 255; q = np.dstack([p[..., :3], p[..., 3]]); s = Image.fromarray((np.clip(q, 0, 1) * 255).astype('u1'), 'RGBA'); rgb = s.convert('RGB').resize((w, h), Image.BOX if w < c.width else Image.LANCZOS); al = np.asarray(s.getchannel('A').resize((w, h), Image.BOX), np.float32) * 1.3; M = np.asarray(m.convert('RGB')).copy(); M[np.asarray(c.resize(m.size))[..., 3] < 90] = (128, 128, 190)
        tl = np.dstack([np.asarray(rgb), al.clip(0, 255).astype('u1')]); tn = np.asarray(Image.fromarray(M).resize((w, h), Image.BOX)); col[y - 4:y + h + 4, x - 4:x + w + 4] = np.pad(tl, ((4, 4), (4, 4), (0, 0)), 'edge'); nor[y - 4:y + h + 4, x - 4:x + w + 4] = np.pad(tn, ((4, 4), (4, 4), (0, 0)), 'edge')
        if '_stam' not in n: z = col[..., 3]; z[y - 4:y + 1, x - 4:x + w + 4] = z[y + h - 1:y + h + 4, x - 4:x + w + 4] = 0; z[y - 4:y + h + 4, x - 4:x + 1] = z[y - 4:y + h + 4, x + w - 1:x + w + 4] = 0
        elif True: col[y - 4:y + h + 4, x - 4:x + w + 4, 3] = 255
    Image.fromarray(col[..., :3]).save(f'{out}/{naam}.webp', quality=82, method=6); a = Image.fromarray(col[..., 3]); Image.merge('RGB', (a, a, a)).save(f'{out}/{naam}_a.webp', quality=60, method=6); Image.fromarray(nor).resize((N // 2, N // 2), Image.BOX).save(f'{out}/{naam}_n.webp', quality=80, method=6)

    # hele bomen voor in de verte: een rij per soort, acht aanzichten naast elkaar
    F = Image.new('RGBA', (2048, 1024)); G = Image.new('RGB', (2048, 1024), (128, 128, 255))
    for j, n in enumerate(rijen):
        g = kleur[n]
        for i in range(8): c, m = baked(f'{n}_rond{i}'); c = bleed(tone(c, **g)); al = np.asarray(c.getchannel('A').resize((256, 256), Image.BOX), np.float32) * 1.35; rgb = np.asarray(c.convert('RGB').resize((256, 256), Image.BOX)); al[:2] = al[:, :3] = al[:, -3:] = 0; M = np.asarray(m).copy(); M[np.asarray(c)[..., 3] < 90] = (128, 128, 190); F.paste(Image.fromarray(np.dstack([rgb, al.clip(0, 255).astype('u1')])), (i * 256, j * 256)); G.paste(Image.fromarray(M).resize((256, 256), Image.BOX), (i * 256, j * 256))
    F.convert('RGB').save(f'{out}/{ver}.webp', quality=80, method=6); b = F.getchannel('A'); Image.merge('RGB', (b, b, b)).save(f'{out}/{ver}_a.webp', quality=60, method=6); G.resize((1024, 512), Image.BOX).save(f'{out}/{ver}_n.webp', quality=80, method=6)

    # --- vormen ---
    blob = bytearray(); cells = {n: [round(v / N, 5) for v in (x, y, x + w, y + h)] for n, (x, y, w, h) in at.items()}
    def mesh(m, cell):
        x0, y0, x1, y1 = cells[cell]; p = np.array(m['p']).reshape(-1, 3); n = np.array(m['n']).reshape(-1, 3); u = np.array(m['u']).reshape(-1, 2); u = (1 - np.abs(u % 2 - 1) if u.max() > 1.01 or u.min() < -0.01 else u).clip(0.002, 0.998); s = float(np.abs(p).max()); v = np.zeros(len(p), np.dtype([('p', '<i2', 3), ('n', 'i1', 4), ('u', '<u2', 2), ('x', 'u1', 2)])); n /= np.maximum(np.linalg.norm(n, axis=1), 1e-6)[:, None]
        v['p'] = np.round(p / s * 32767); v['n'][:, :3] = np.round(n * 127); v['u'] = np.round(np.stack([x0 + u[:, 0] * (x1 - x0), y0 + u[:, 1] * (y1 - y0)], 1) * 65535); o = len(blob); blob.extend(v.tobytes()); i = np.array(m['i'], '<u2'); blob.extend(i.tobytes() + b'\0' * (len(i) % 2 * 2)); return {'o': o, 'v': len(p), 'i': len(i), 's': round(s, 5)}
    head = {'far': ver, 'rows': rijen, 'cells': cells, 'trees': {n: {'trunk': mesh(info[n]['trunk'], (n if n + '_stam' in cells else SAME[n]) + '_stam'), 'cards': info[n]['cards'], 'view': [round(v, 3) for v in info[n]['view']], 'top': round(info[n]['top'], 3), 'mid': [round(v, 3) for v in info[n]['mid']]} for n in kleur},
            'plants': {n: {'mesh': [mesh(m, SAME.get(n, n) if m['kind'] == 'blad' else (n + '_stam' if n + '_stam' in cells else 'pachira_stam')) for m in info[n]['mesh']], 'half': [round(v, 4) for v in info[n]['half']]} for n in plants}}
    j = json.dumps(head, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); open(f'{out}/{naam}.bin', 'wb').write(len(j).to_bytes(4, 'little') + j + bytes(blob))
    if os.environ.get('KIJK'): S = Image.new('RGB', (N, N), (150, 160, 190)); S.paste(Image.fromarray(col[..., :3]), (0, 0), a); S.resize((1500, 1500)).save(os.environ['KIJK'].replace('.', f'_{naam}.'))
    print(*(f'{n} {os.path.getsize(os.path.join(out, n)) // 1024} kB' for n in (f'{naam}.webp', f'{naam}_a.webp', f'{naam}_n.webp', f'{naam}.bin', f'{ver}.webp', f'{ver}_a.webp', f'{ver}_n.webp')))
if os.environ.get('PLAAT', 'planten') == 'planten': plaat('planten', 'bomen', GREEN, plants, list(GREEN))

# --- de andere banen: sparren, verkoolde bomen, struiken, kokerbomen en gras ---
TILES.clear()
WILD = {'spar': dict(light=1.25, sat=0.7, tint=(0.84, 1.0, 1.06)), 'kaal': dict(light=0.30, sat=0.35), 'kaal2': dict(light=0.42, sat=0.25), 'rooi': dict(light=1.75, sat=0.6, tint=(0.95, 1.0, 1.05)), 'sears': dict(light=1.12, sat=0.68, tint=(0.97, 1.0, 1.0))}
WILD.update(spar2=WILD['spar'], rooi2=WILD['rooi'], sears2=WILD['sears']); SAME.update(spar2='spar', rooi2='rooi', sears2='sears'); BARK = {'spar': 'branches', 'kaal': 'tree_small_02_', 'kaal2': 'trunk'}
for n, g in WILD.items():
    for i in range(4): tile(f'{n}_tros{i}', baked(f'{n}_tros{i}'), 240 if n[:4] in ('spar', 'kaal') else 176, **g)
    if n not in SAME: tile(f'{n}_stam', photo(info[n]['scan'], BARK.get(n, '')), 160, **{**dict(light=1.1, sat=0.9), **(g if n[:4] == 'kaal' else {})})
    if n[:4] in ('rooi', 'sear'):
        for i in range(2): c, m = baked(f'{n}_rond{i * 2}'); k = 224 / max(c.size); tile(f'{n}_zij{i}', (c, m), round(c.width * k), round(c.height * k), **g)
DROOG = {'koker': dict(light=1.15, sat=0.9), 'koker2': dict(light=1.1, sat=0.85), 'vetblad': dict(light=1.05, sat=0.75)}
for n, g in DROOG.items():
    tile(n, photo(info[n]['scan'], 'leaf' if n == 'koker' else ''), 288, **g)
    for i in range(2): c, m = baked(f'{n}_zij{i}'); k = 224 / max(c.size); tile(f'{n}_zij{i}', (c, m), round(c.width * k), round(c.height * k), **g)
tile('koker_stam', photo('quiver_tree_01', 'trunk'), 192, light=1.15, sat=0.9)
def pol(n, hoog, tone_, seed):  # graspol van gescande pollen met losse halmen erin
    r = random.Random(seed); c = Image.new('RGBA', (900, 620)); P = [Image.open(os.path.join(BAKED, f'pol{k}_zij{i}.png')).convert('RGBA') for k in ('', '2') for i in (0, 1)]; A = [Image.open(os.path.join(BAKED, f'aar{k}_zij{i}.png')).convert('RGBA') for k in ('', '2') for i in (0, 1)]
    for i in range(n):
        k = A[i % 4] if r.random() < hoog else P[i % 4]; s = (0.62 + 0.36 * r.random()) * 620 / k.height if k in A else (0.26 + 0.22 * r.random()) * 900 / k.width; k = tone(k, 0.70 + 0.55 * i / n + 0.15 * r.random(), 1, (1, 1, 1)); a = np.asarray(k, np.float32).copy(); g = a[..., :3].mean(2); a[..., :3] = np.clip(g[..., None] * np.array(tone_, 'f4'), 0, 255); k = Image.fromarray(a.astype('u1'), 'RGBA').resize((round(k.width * s), round(k.height * s)), Image.LANCZOS); k = k.transpose(Image.FLIP_LEFT_RIGHT) if r.random() < 0.5 else k
        c.alpha_composite(k, (round(max(0, min(900 - k.width, 450 + r.gauss(0, 190) - k.width / 2))), 620 - k.height))
    return c
tile('droog', relief(pol(17, 0.72, (2.15, 1.90, 1.42), 3)), 320); tile('helm', relief(pol(18, 0.74, (1.75, 1.95, 1.25), 4)), 320); tile('alp', relief(pol(15, 0.50, (1.62, 1.60, 0.95), 5)), 288)
if os.environ.get('PLAAT', 'wild') == 'wild': plaat('wild', 'wildbomen', WILD, list(DROOG), ['spar', 'spar2', 'kaal', 'kaal2'])

# --- kokospalm: veren van smalle stroken uit een echt blad, schors van een echte stam ---
def palm(k=1024):
    c = Image.new('RGBA', (k, k))
    def veer(w, h, toon, dor):
        v = Image.new('RGBA', (w * 2, h * 2)); W, H = v.size; d = ImageDraw.Draw(v); lap = photo('calathea_orbifolia_01')[0]; s = lap.crop((round(lap.width * 0.07), round(lap.height * 0.06), round(lap.width * 0.40), round(lap.height * 0.38))).convert('RGB')
        for i in range(64):
            t = 0.06 + 0.91 * i / 64; q = math.sin(math.pi * min(1, t * 0.84 + 0.16)) ** 0.6
            for z in (-1, 1):
                if R.random() < (0.16 if dor else 0.04): continue
                l = H * 0.49 * q * (0.82 + 0.22 * R.random()) * (0.55 if R.random() < 0.06 else 1); b = W * 0.0092; lean = W * (0.05 + 0.10 * t) * (0.8 + 0.4 * R.random()); o = (W * t * 0.98, H / 2); n = 9; L = []; M = []
                for a in range(n + 1): f = a / n; x = o[0] + lean * f ** 1.5; y = o[1] + z * l * f; wb = b * (1 - f ** 2.2) * (0.55 + 0.45 * min(1, f * 5)); L.append((x - wb, y)); M.append((x + wb, y))
                px = s.getpixel((R.randrange(s.width), R.randrange(s.height))); lum = (0.62 + 0.55 * R.random()) * (1.12 if z > 0 else 0.9); col = [min(255, int(g * lum * (0.8 + 0.4 * sum(px) / 3 / 70))) for g in toon]
                d.polygon(L + M[::-1], fill=(*col, 255)); half_ = [((p[0] + r_[0]) / 2, p[1]) for p, r_ in zip(L, M)]; d.polygon(half_ + M[::-1], fill=(*[int(x * 0.78) for x in col], 255)); d.line(half_, fill=(*[min(255, int(x * 1.22)) for x in col], 255), width=2)
        d.line([(0, H / 2), (W * 0.97, H / 2)], fill=(*[int(x * 1.3) for x in toon], 255), width=max(3, H // 46)); return v.resize((w, h), Image.LANCZOS)
    c.alpha_composite(veer(k, k // 2, (78, 96, 40), False), (0, 0)); c.alpha_composite(veer(k // 2, k // 2, (128, 98, 62), True), (0, k // 2))
    st = tone(photo('quiver_tree_01', 'trunk')[0].crop((20, 380, 360, 960)).resize((k // 2, k // 2)), 1.0, 0.45); a = np.asarray(st, np.float32).copy(); y = np.arange(k // 2) / (k // 2) * 14; gr = y % 1; ring = 1 - 0.55 * np.exp(-((gr - 0.06) / 0.07) ** 2) + 0.16 * np.exp(-((gr - 0.24) / 0.1) ** 2); a[..., :3] = np.clip(a[..., :3] * ring[:, None, None], 0, 255); a[..., 3] = 255; c.paste(Image.fromarray(a.astype('u1'), 'RGBA'), (k // 2, k // 2)); return c
c = bleed(palm()); c.convert('RGB').save(out + '/palm.webp', quality=80, method=6); b = c.getchannel('A'); Image.merge('RGB', (b, b, b)).save(out + '/palm_a.webp', quality=60, method=6)
