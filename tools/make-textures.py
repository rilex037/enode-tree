"""Regenerates the default textures in src/assets/textures (tileable bark / branch, cut end, fruit, leaves, normal maps).
Replace any of the PNGs with your own and keep the names from manifest.json, or edit the manifest."""
import json, math, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'assets', 'textures')
os.makedirs(OUT, exist_ok=True)


def field(n, sx, sy, seed):
    """tileable noise: white noise filtered in Fourier space (sx, sy = feature size in px, anisotropic)"""
    rng = np.random.default_rng(seed)
    f = np.fft.fft2(rng.standard_normal((n, n)))
    fy = np.fft.fftfreq(n)[:, None]
    fx = np.fft.fftfreq(n)[None, :]
    g = np.exp(-((fx * sx) ** 2 + (fy * sy) ** 2) * 2 * math.pi ** 2 * 0.25)
    a = np.real(np.fft.ifft2(f * g))
    a -= a.min()
    return a / a.max()


def ramp(h, stops):
    xs = [s[0] for s in stops]
    out = np.zeros(h.shape + (3,))
    for c in range(3):
        out[..., c] = np.interp(h, xs, [s[1][c] for s in stops])
    return out


def normal_of(h, slope, directx=True):
    """tangent-space normal map from a height field, scaled so the mean slope is `slope` (0.9 = clearly visible).
    directx=True: green points down (DirectX / Vulkan), the app's default; False: OpenGL / glTF."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1))
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0))
    k = slope / max(np.hypot(dx, dy).mean(), 1e-9)
    dx, dy = dx * k, dy * k
    n = np.stack([-dx, -dy if directx else dy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return ((n * 0.5 + 0.5) * 255).astype(np.uint8)


def save(a, name):
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(os.path.join(OUT, name), optimize=True)


def bark(n, seed, dark, light, fine, slope, name):
    ridges = field(n, 7, 80, seed)              # long vertical furrows (coarse enough to survive mip-mapping)
    mid = field(n, 14, 30, seed + 1)
    grain = field(n, 3, 7, seed + 2)
    h = ridges * 0.6 + mid * 0.28 + grain * fine
    h = (h - h.min()) / (h.max() - h.min())
    col = ramp(h, [(0, dark), (0.45, [(d + l) / 2 for d, l in zip(dark, light)]), (1, light)])
    save(col, name + '.png')
    save(normal_of(h, slope), name + '_n.png')


bark(512, 3, (28, 20, 14), (112, 86, 60), 0.18, 0.9, 'bark')
bark(512, 9, (74, 56, 38), (176, 138, 96), 0.12, 0.7, 'branch')

# cut end: growth rings, radial cracks, dark bark rim
n = 512
yy, xx = np.mgrid[0:n, 0:n]
r = np.hypot(xx - n / 2, yy - n / 2) / (n / 2)
wob = field(n, 60, 60, 4) * 0.04
rings = 0.5 + 0.5 * np.sin((r + wob) * 70 + field(n, 30, 30, 5) * 3)
h = rings * 0.5 + field(n, 2, 2, 6) * 0.15
col = ramp(h, [(0, (150, 112, 70)), (1, (222, 192, 146))])
rim = np.clip((r - 0.9) / 0.1, 0, 1)[..., None]
col = col * (1 - rim) + np.array([60, 46, 34]) * rim
img = Image.fromarray(col.astype(np.uint8))
d = ImageDraw.Draw(img)
rng = np.random.default_rng(8)
for _ in range(7):
    a = rng.uniform(0, 6.283); l = rng.uniform(60, 200)
    d.line([(n / 2 + math.cos(a) * 14, n / 2 + math.sin(a) * 14), (n / 2 + math.cos(a + 0.08) * l, n / 2 + math.sin(a + 0.08) * l)], fill=(80, 54, 30), width=2)
img.save(os.path.join(OUT, 'cut.png'), optimize=True)

# fruit: warm vertical gradient (image top = stem end), repeats around
n = 256
g = np.linspace(0, 1, n)[:, None] * np.ones((1, n))
col = ramp(g, [(0, (90, 74, 34)), (0.07, (201, 176, 74)), (0.2, (198, 58, 44)), (0.55, (176, 42, 36)), (0.85, (200, 64, 46)), (0.96, (217, 164, 76)), (1, (107, 74, 34))])
streak = field(n, 2, 30, 12)
col *= (0.85 + streak[..., None] * 0.3)
save(col, 'fruit.png')


def leaf(name, top, bot, w, vein):
    s = 4                                   # supersample for clean alpha edges
    N = 256 * s
    im = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    mask = Image.new('L', (N, N), 0)
    md = ImageDraw.Draw(mask)
    pts = []
    for t in np.linspace(0, 1, 80):
        y = 14 + t * 212
        half = w * math.sin(math.pi * t ** 0.85) * 0.95
        pts.append((128 - half, y))
    pts += [(128 + (128 - x), y) for x, y in reversed(pts)]
    md.polygon([(x * s, y * s) for x, y in pts], fill=255)
    gr = np.linspace(0, 1, N)[:, None, None]
    top_a, bot_a = np.array(top), np.array(bot)
    col = (top_a * (1 - gr) + bot_a * gr) * np.ones((1, N, 1))
    noise = np.array(Image.fromarray((field(256, 4, 4, 33) * 255).astype(np.uint8)).resize((N, N), Image.BICUBIC)) / 255
    col *= (0.9 + noise[..., None] * 0.2)
    im = Image.fromarray(np.dstack([np.clip(col, 0, 255).astype(np.uint8), np.array(mask)]))
    d = ImageDraw.Draw(im)
    d.line([(128 * s, 20 * s), (128 * s, 232 * s)], fill=vein + (200,), width=2 * s)
    for y in range(40, 205, 21):
        ln = w * 0.8 * (1 - abs(y - 120) / 150)
        for sg in (1, -1):
            d.line([(128 * s, y * s), ((128 + sg * ln) * s, (y - 22) * s)], fill=vein + (120,), width=s)
    d.line([(128 * s, 222 * s), (128 * s, 250 * s)], fill=(90, 107, 42, 255), width=5 * s)
    im.resize((256, 256), Image.LANCZOS).save(os.path.join(OUT, name), optimize=True)


leaf('leaf_a.png', (166, 214, 90), (63, 106, 31), 76, (40, 70, 20))
leaf('leaf_b.png', (201, 220, 106), (106, 143, 42), 100, (50, 80, 25))

json.dump({
    'wood': {
        'b': {'color': 'bark.png', 'normal': 'bark_n.png'},
        'r': {'color': 'branch.png', 'normal': 'branch_n.png'},
        'c': {'color': 'cut.png'},
        'f': {'color': 'fruit.png'},
    },
    'leaves': [{'name': 'Leaf A', 'file': 'leaf_a.png'}, {'name': 'Leaf B', 'file': 'leaf_b.png'}],
}, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=2)
print(sorted(os.listdir(OUT)))
