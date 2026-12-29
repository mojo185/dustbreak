#!/usr/bin/env python3
"""Haalt gefotografeerde bladeren van Poly Haven (CC0) en legt ze op een plaat voor het oerwoud. Nodig: pip install pillow numpy.

  textures/planten.webp    kleur; buiten het blad loopt de bladkleur door, anders krijgt het blad verderop een rand
  textures/planten_a.webp  rood = waar het blad is

De plaat is 16 x 16 vakjes. Waar elke plant ligt staat in CELLS, src/flora.js (CELL) gebruikt dezelfde vakken.
Losse bladeren liggen met de steel links. Kruinen, struiken en lianen zijn van losse bladeren gelegd: onderop donker, bovenop licht."""
import io, json, math, os, random, urllib.request
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
U = 128; N = 16 * U
CELLS = {'tros': (0, 0, 6, 6), 'veer': (6, 0, 12, 6), 'tak': (12, 0, 16, 3), 'blad': (12, 3, 16, 6), 'varen': (0, 6, 8, 8), 'varen2': (8, 6, 16, 8), 'boomvaren': (0, 8, 6, 11), 'banaan': (0, 11, 6, 13),
         'hart': (6, 8, 8, 10), 'lans': (6, 10, 8, 12), 'struik': (8, 8, 12, 12), 'struik2': (12, 8, 16, 12), 'schors': (0, 13, 3, 16), 'mos': (3, 13, 6, 16), 'bloem': (6, 12, 8, 14), 'liaan': (8, 12, 12, 16), 'gras': (12, 12, 16, 16)}
here = os.path.dirname(os.path.abspath(__file__)); out = os.path.join(here, '..', 'textures')
R = random.Random(515)

CACHE = os.environ.get('BEWAAR')  # map om foto's in te bewaren tijdens het proberen
def get(url):
    p = CACHE and os.path.join(CACHE, url.replace('/', '_'))
    if p and os.path.exists(p): return open(p, 'rb').read()
    b = fetch(url)
    if p: open(p, 'wb').write(b)
    return b
def fetch(url): return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'texture-fetch/1.0'}), timeout=300).read()
def files(name): return json.loads(get('https://api.polyhaven.com/files/' + name))
def image(f, kind, mode): e = f[kind]['2k']; return Image.open(io.BytesIO(get((e.get('png') or e.get('jpg'))['url']))).convert(mode).resize((2048, 2048), Image.LANCZOS)
def sheet(name, diff='Diffuse', alpha='Alpha'):
    f = files(name); im = image(f, diff, 'RGB'); im.putalpha(image(f, alpha, 'L')); return im
def cut(im, box, turn=0):
    """Knipt een blad uit (vak in delen van de foto), draait het met de steel naar links en snijdt de lege rand weg."""
    x, y, a, b = [round(v * 2048) for v in box]; c = im.crop((x, y, a, b)); A = np.asarray(c)[..., 3] > 100
    # alleen het grootste stuk houden: buren op de foto steken soms het vak in
    lab = np.zeros(A.shape, int); n = 0; best = (0, 0); H, W = A.shape; small = Image.fromarray((A * 255).astype('u1')).resize((W // 4, H // 4), Image.BOX); S = np.asarray(small) > 90; seen = np.zeros(S.shape, bool)
    for j, i in zip(*np.nonzero(S)):
        if seen[j, i]: continue
        n += 1; st = [(j, i)]; seen[j, i] = True; k = []
        while st:
            q = st.pop(); k.append(q)
            for dj in (-1, 0, 1):
                for di in (-1, 0, 1):
                    v, u = q[0] + dj, q[1] + di
                    if 0 <= v < S.shape[0] and 0 <= u < S.shape[1] and S[v, u] and not seen[v, u]: seen[v, u] = True; st.append((v, u))
        if len(k) > best[0]: best = (len(k), k)
    M = np.zeros(S.shape, 'u1')
    for v, u in best[1]: M[v, u] = 255
    M = Image.fromarray(M).filter(ImageFilter.MaxFilter(5)).resize((W, H), Image.BILINEAR); arr = np.asarray(c).copy(); arr[..., 3] = arr[..., 3] * (np.asarray(M) > 60)
    c = bleed(Image.fromarray(arr)).rotate(turn, expand=True, resample=Image.BICUBIC); return c.crop(Image.fromarray(((np.asarray(c)[..., 3] > 60) * 255).astype('u1')).getbbox())
def bleed(im):
    """Laat de kleur van het blad doorlopen in het lege deel."""
    a = np.asarray(im, np.float64); h, w = a.shape[:2]; n = 1 << (max(h, w) - 1).bit_length(); q = np.zeros((n, n, 4)); q[:h, :w] = a; k = (q[..., 3] / 255) ** 2; lv = [(q[..., :3] * k[..., None], k)]
    while len(lv[-1][1]) > 1: c, t = lv[-1]; m = len(t) // 2; lv.append((c.reshape(m, 2, m, 2, 3).sum((1, 3)), t.reshape(m, 2, m, 2).sum((1, 3))))
    up = lv[-1][0] / np.maximum(lv[-1][1], 1e-9)[..., None]
    for c, t in lv[-2::-1]: up = np.where(t[..., None] > 1e-3, c / np.maximum(t, 1e-9)[..., None], up.repeat(2, 0).repeat(2, 1))
    o = a.copy(); o[..., :3] = np.where(a[..., 3:] > 250, a[..., :3], up[:h, :w]); return Image.fromarray(np.clip(o, 0, 255).astype('u1'), 'RGBA')
def tone(im, light=1.0, sat=1.0, tint=(1, 1, 1)):
    a = np.asarray(im, np.float32).copy(); c = a[..., :3]; g = c @ np.array([0.3, 0.59, 0.11], 'f4'); a[..., :3] = np.clip((g[..., None] + (c - g[..., None]) * sat) * light * np.array(tint, 'f4'), 0, 255); return Image.fromarray(a.astype('u1'), 'RGBA')

plate = Image.new('RGBA', (N, N), (0, 0, 0, 0))
def lay(cell, im, bg=None):
    x, y, a, b = [v * U for v in CELLS[cell]]; im = bleed(im); plate.paste(im, (x, y))
def leafin(cell, im, pad=0.03):  # blad vult het vak, steel tegen de linkerrand
    x, y, a, b = [v * U for v in CELLS[cell]]; w, h = a - x, b - y; c = Image.new('RGBA', (w, h)); p = round(h * pad); c.paste(im.resize((w - p, h - 2 * p), Image.LANCZOS), (0, p)); lay(cell, c)
def put(c, leaf, x, y, size, ang):
    """Legt een blad met de steel op (x, y), lengte size, hoek ang (graden, 0 = naar rechts, 90 = omhoog)."""
    s = size / leaf.width; l = leaf.resize((max(2, round(leaf.width * s)), max(2, round(leaf.height * s))), Image.LANCZOS); W = l.width * 2 + 8; k = Image.new('RGBA', (W, W)); k.paste(l, (W // 2, W // 2 - l.height // 2)); k = k.rotate(ang, resample=Image.BICUBIC); paste(c, k, round(x - W / 2), round(y - W / 2))
def paste(c, k, x, y):
    x0, y0 = max(0, x), max(0, y); x1, y1 = min(c.width, x + k.width), min(c.height, y + k.height)
    if x1 > x0 and y1 > y0: c.alpha_composite(k.crop((x0 - x, y0 - y, x1 - x, y1 - y)), (x0, y0))
def pile(cell, leaves, n, size, rx, ry, dark=0.30, spray=1.0):
    """Bladertros: van donker binnenin naar lichte bladeren bovenop, met een grillige rand."""
    x, y, a, b = [v * U for v in CELLS[cell]]; w, h = a - x, b - y; c = Image.new('RGBA', (w, h))
    leaves = [l.resize((max(8, round(size * w * 1.5)), max(8, round(l.height / l.width * size * w * 1.5))), Image.LANCZOS) for l in leaves]
    for i in range(n):
        f = i / n; t = R.random() * math.tau; q = math.sqrt(R.random()) * (1 - 0.30 * f) * (0.80 + 0.20 * math.sin(t * 5 + 1)); px, py = w / 2 + math.cos(t) * q * rx * w, h / 2 + math.sin(t) * q * ry * h; s = size * w * (0.7 + 0.6 * R.random()) * (1.15 - 0.3 * f); an = -math.degrees(t) + (R.random() - 0.5) * 110 * spray
        k = dark + (1.12 - dark) * f ** 1.1 + (R.random() - 0.5) * 0.18; put(c, tone(R.choice(leaves), k, 0.95 + 0.2 * f, (1 + 0.06 * f, 1, 1 - 0.12 * f)), px - math.cos(t) * s * 0.35, py - math.sin(t) * s * 0.35, s, an)
    lay(cell, edge(c))
def edge(c):  # niets mag tegen de rand van het vak komen
    a = np.asarray(c).copy(); a[:3] = a[-3:] = 0; a[:, :3] = a[:, -3:] = 0; return Image.fromarray(a, 'RGBA')

fern = sheet('fern_02'); jac = sheet('jacaranda_tree', 'leaves_diff', 'leaves_alpha'); pach = sheet('pachira_aquatica_01', 'leaves_diff', 'leaves_alpha'); anth = sheet('anthurium_botany_01'); cal = sheet('calathea_orbifolia_01'); heart = sheet('shrub_03'); lance = sheet('shrub_02'); per = sheet('periwinkle_plant', 'Diffuse', 'opacity')
if os.environ.get('KIJK'): [im.save(f'/tmp/ph/v_{k}.png') for k, im in dict(fern=fern, jac=jac, pach=pach, anth=anth, cal=cal, heart=heart, lance=lance, per=per).items()]
f1 = tone(cut(fern, (0.08, 0.08, 0.24, 0.93), -90), 1.25, 1.1); f2 = tone(cut(fern, (0.32, 0.02, 0.45, 0.80), -90), 1.25, 1.1)
j1 = cut(jac, (0.15, 0.0, 1, 0.48)); j2 = cut(jac, (0.24, 0.55, 1, 1), 180); j3 = cut(jac, (0, 0.30, 0.45, 0.62)); J = [tone(j, 0.80, 1.0, (0.84, 1.0, 0.92)) for j in (j1, j2, j3)]
p1 = tone(cut(pach, (0.03, 0.03, 0.50, 0.53), 45), 1.35, 1.0); p2 = tone(cut(pach, (0.50, 0.02, 0.93, 0.46), 0), 1.35, 1.0); P = [p1, p2]
a1 = cut(anth, (0.0, 0.735, 0.80, 1.0), 0); a2 = cut(anth, (0.03, 0.42, 0.68, 0.68), 180); A = [tone(a, 1.5, 1.05) for a in (a1, a2)]
c1 = tone(cut(cal, (0.0, 0.0, 0.45, 0.47), -90), 1.35, 1.1); h1 = tone(cut(heart, (0.02, 0.30, 0.33, 0.68), -90), 0.72, 0.85, (0.72, 0.98, 0.75)); l1 = tone(cut(lance, (0.465, 0.30, 0.625, 0.845), -90), 0.9, 1.5, (0.85, 1.05, 0.7))
e1 = cut(per, (0.30, 0.80, 0.64, 1.0), 0); e2 = cut(per, (0.62, 0.80, 0.93, 1.0), 0); E = [tone(e, 0.80, 0.9, (0.9, 1, 0.9)) for e in (e1, e2)]; fl = cut(per, (0.27, 0.22, 0.52, 0.50))
if os.environ.get('KIJK'):
    S = Image.new('RGB', (1500, 1500), (120, 60, 120))
    for i, im in enumerate([f1, f2, *J, *P, *A, c1, h1, l1, *E, fl]): im = im.copy(); im.thumbnail((360, 290)); S.paste(im, (i % 4 * 370, i // 4 * 300), im)
    S.save('/tmp/ph/leaves.png')
leafin('varen', f1); leafin('varen2', f2); leafin('tak', J[0]); leafin('blad', c1); leafin('banaan', A[0]); leafin('hart', h1); leafin('lans', l1); leafin('bloem', fl)
def frond(cell):  # boomvaren: een nerf met varenblaadjes aan weerszijden
    x, y, a, b = [v * U for v in CELLS[cell]]; w, h = a - x, b - y; c = Image.new('RGBA', (w, h)); n = 26
    for i in range(n):
        t = 0.05 + 0.93 * i / n; k = math.sin(math.pi * min(1, t * 0.86 + 0.14)) ** 0.8
        for s in (-1, 1): put(c, tone(f1 if i % 2 else f2, 0.86 + 0.25 * R.random(), 1.05), w * t * 0.97, h / 2, h * 0.52 * k * (0.92 + 0.14 * R.random()), s * (72 - 34 * t) + (R.random() - 0.5) * 7)
    px = np.asarray(c).copy(); m = h // 2; px[m - 3:m + 3, : int(w * 0.93)] = (74, 62, 30, 255); lay(cell, edge(Image.fromarray(px, 'RGBA')))
frond('boomvaren')
def twigs(cell, leaves, arms, size, step, reach, wide):
    """Bebladerde takken vanuit het midden, met gaten ertussen: in een kruin lees je dan takken en geen ronde schijven."""
    x, y, a, b = [v * U for v in CELLS[cell]]; w = a - x; c = Image.new('RGBA', (w, w)); d = ImageDraw.Draw(c); L = []
    leaves = [l.resize((max(8, round(size * w * 1.4)), max(8, round(l.height / l.width * size * w * 1.4))), Image.LANCZOS) for l in leaves]
    def twig(px, py, t, l, main):
        n = max(3, round(l / step)); q = [(px, py)]
        for i in range(n):
            t += (R.random() - 0.5) * 0.28; px += math.cos(t) * l / n * w; py += math.sin(t) * l / n * w; q.append((px, py)); f = (i + 1) / n
            for s in (-1, 1): L.append((px, py, t + s * (0.95 - 0.35 * f) + (R.random() - 0.5) * 0.5, R.random()))
            if main and i in (n // 4, n // 2, n * 3 // 4): twig(px, py, t + (1 if i % 2 else -1) * (0.7 + 0.4 * R.random()), l * wide * (1 - 0.5 * f), False)
        L.append((px, py, t, R.random())); d.line(q, fill=(66, 54, 34, 255), width=5 if main else 3)
    for i in range(arms): twig(w / 2, w / 2, (i + (R.random() - 0.5) * 0.6) / arms * math.tau, reach * (0.72 + 0.28 * R.random()), True)
    L += [(w / 2, w / 2, R.random() * math.tau, R.random()) for _ in range(arms)]; R.shuffle(L)
    for i, (px, py, t, k) in enumerate(L): f = i / len(L); put(c, tone(R.choice(leaves), 0.66 + 0.36 * f + 0.16 * (k - 0.5), 0.95 + 0.15 * f), px, py, size * w * (0.75 + 0.5 * k), -math.degrees(t))
    lay(cell, edge(c))
twigs('tros', [*E, *E, p1, p2, l1], 8, 0.088, 0.042, 0.41, 0.55); twigs('veer', J, 7, 0.20, 0.13, 0.30, 0.5); pile('struik2', P, 90, 0.36, 0.26, 0.26, 0.6)
def bush(cell):  # rechtop: bladeren waaieren uit de grond
    x, y, a, b = [v * U for v in CELLS[cell]]; w, h = a - x, b - y; c = Image.new('RGBA', (w, h))
    for i in range(150):
        f = i / 150; px = w * (0.5 + (R.random() - 0.5) * 0.56); py = h * (0.93 - 0.68 * R.random() * (1 - abs(px / w - 0.5) * 1.1)); an = 90 - (px / w - 0.5) * 130 + (R.random() - 0.5) * 80; put(c, tone(R.choice([h1, h1, l1, *E]), 0.85 + 0.6 * f + 0.1 * R.random(), 1), px, py, w * (0.15 + 0.08 * R.random()), an)
    lay(cell, edge(c))
bush('struik')
def vine(cell):
    x, y, a, b = [v * U for v in CELLS[cell]]; w, h = a - x, b - y; c = Image.new('RGBA', (w, h)); d = ImageDraw.Draw(c)
    for i in range(13):
        px = w * (0.08 + 0.84 * (i + R.random()) / 13); l = h * (0.45 + 0.53 * R.random()); pts = [(px + math.sin(q * 5 + i) * 9 * q, l * q) for q in [k / 14 for k in range(15)]]; d.line(pts, fill=(52, 42, 24, 255), width=R.choice([4, 5, 7]))
        for k in range(int(l / h * 34)): q = R.random(); put(c, tone(R.choice([h1, h1, *E, l1]), 0.42 + 0.6 * R.random(), 1), px + math.sin(q * 5 + i) * 9 * q, l * q, w * (0.055 + 0.05 * R.random()), -90 + (R.random() - 0.5) * 130)
    lay(cell, edge(c))
vine('liaan')
def grass(cell):
    x, y, a, b = [v * U for v in CELLS[cell]]; w, h = a - x, b - y; c = Image.new('RGBA', (w, h)); g = tone(l1, 1, 1.2, (0.9, 1.05, 0.8)).resize((l1.width, max(6, l1.height // 4)), Image.LANCZOS)
    for i in range(130): f = i / 130; px = w * (0.5 + (R.random() - 0.5) * 0.7); put(c, tone(g, 0.4 + 0.75 * f, 1), px, h * 0.995, h * (0.35 + 0.6 * R.random()), 90 - (px / w - 0.5) * 60 + (R.random() - 0.5) * 34)
    lay(cell, edge(c))
grass('gras')
def full(cell, name, box=None):
    x, y, a, b = [v * U for v in CELLS[cell]]; f = files(name); im = image(f, 'Diffuse' if 'Diffuse' in f else 'diffuse', 'RGB'); im = im.crop(box) if box else im; plate.paste(tone(im.resize((a - x, b - y), Image.LANCZOS).convert('RGBA'), 0.9, 0.9), (x, y))
full('schors', 'bark_brown_02'); full('mos', 'mossy_rock')
a = np.asarray(plate); rgb = Image.fromarray(a[..., :3]); rgb.save(os.path.join(out, 'planten.webp'), quality=82, method=6); al = Image.fromarray(a[..., 3]); Image.merge('RGB', (al, al, al)).save(os.path.join(out, 'planten_a.webp'), quality=60, method=6)
if os.environ.get('KIJK'): S = Image.new('RGBA', (N, N), (150, 90, 150, 255)); S.alpha_composite(plate); S.convert('RGB').resize((1400, 1400)).save('/tmp/ph/plaat.png')
print(*(f'{n} {os.path.getsize(os.path.join(out, n)) // 1024} kB' for n in ('planten.webp', 'planten_a.webp')))
