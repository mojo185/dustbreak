#!/usr/bin/env python3
"""Haalt de fototexturen van Poly Haven (CC0) en maakt er de bestanden in textures/ van. Nodig: pip install pillow numpy.

Per materiaal twee webp's van 1024 x 1024:
  <naam>.webp   gedeeld door het gemiddelde (0,5 lineair = gewoon): de shader kiest de kleur, de foto geeft de variatie.
                Bij de wand in kleur, bij de rest alleen de helderheid, bewaard als wortel.
  <naam>_n.webp  rood en groen = helling, blauw = hoogte
Grote lichte en donkere plekken gaan er deels uit, anders zie je de herhaling."""
import io, json, os, sys, urllib.request
import numpy as np
from PIL import Image, ImageFilter
N = 1024
# naam in het spel: (naam bij Poly Haven, hoeveel van de grote vlekken eruit gaat)
SETS = {'wand': ('cliff_side', 0.25), 'rots': ('rock_face_03', 0.6), 'zand': ('sandy_gravel_02', 0.8), 'aarde': ('red_laterite_soil_stones', 0.8), 'grind': ('terrain_red_01', 0.8), 'modder': ('brown_mud_03', 0.6),
        'zoutwand': ('marble_cliff_06', 0.5), 'zout': ('mud_cracked_dry_03', 0.8), 'zoutweg': ('mud_cracked_dry_riverbed_002', 0.8),
        'mosrots': ('mossy_rock', 0.5), 'bladeren': ('forest_leaves_03', 0.8), 'bosgrond': ('forest_ground_04', 0.8),
        'bergwand': ('marble_cliff_02', 0.5), 'sneeuw': ('snow_02', 0.9),
        'lavawand': ('dark_rock_02', 0.6),
        'strand': ('aerial_beach_01', 0.9)}
COLOR = {'wand', 'zoutwand', 'mosrots', 'bergwand', 'lavawand'}  # de grote wanden houden hun kleur
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'textures')

def get(url): return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'texture-fetch/1.0'}), timeout=120).read()
def image(files, kind, mode): return Image.open(io.BytesIO(get(files[kind]['1k']['jpg']['url']))).convert(mode).resize((N, N), Image.LANCZOS)
def lin(a): return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
def srgb(a): return np.where(a <= 0.0031308, a * 12.92, 1.055 * np.maximum(a, 0) ** (1 / 2.4) - 0.055)
def blur(a, r):  # naadloos: de rand loopt door aan de overkant
    f = np.fft.fft2(a); y = np.fft.fftfreq(N)[:, None]; x = np.fft.fftfreq(N)[None]
    return np.real(np.fft.ifft2(f * np.exp(-2 * (np.pi * r) ** 2 * (x * x + y * y))))

os.makedirs(out, exist_ok=True)
for name, (src, flat) in SETS.items():
    if len(sys.argv) > 1 and name not in sys.argv[1:]: continue  # alleen de genoemde
    files = json.loads(get('https://api.polyhaven.com/files/' + src))
    c = lin(np.asarray(image(files, 'Diffuse', 'RGB'), np.float32) / 255); lum = c @ np.array([0.30, 0.55, 0.15], np.float32)
    c /= (np.maximum(blur(lum, N / 10), 1e-3) / lum.mean())[..., None] ** flat
    c = c / c.mean((0, 1)) * 0.5
    c = srgb(c) if name in COLOR else np.sqrt(np.clip(c @ np.array([0.30, 0.55, 0.15], np.float32), 0, 1))
    Image.fromarray((np.clip(c, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(out, name + '.webp'), quality=78, method=6)
    n = np.asarray(image(files, 'nor_gl', 'RGB'), np.float32); h = np.asarray(image(files, 'Displacement', 'L'), np.float32) / 255
    h = h - blur(h, N / 8); h = np.clip(0.5 + h / (h.std() * 5), 0, 1)
    Image.fromarray(np.dstack([n[..., 0], n[..., 1], h * 255]).astype(np.uint8)).save(os.path.join(out, name + '_n.webp'), quality=80, method=6)
    print(name, src, *(os.path.getsize(os.path.join(out, name + s)) // 1024 for s in ('.webp', '_n.webp')), 'kB', file=sys.stderr)
