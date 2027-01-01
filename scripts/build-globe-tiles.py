"""
The sharp pieces of the satellite globe, loaded only when someone zooms in (see src/utils/globeDetail.js):
  public/data/globe/{photo,relief}/{row}-{col}.webp — 4 rows × 8 columns of 45°, 30 px per degree, 2 px of overlap

Every tile keeps the colours of the picture the whole globe already uses (earth-photo-2.jpg, relief/base-4k.jpg) and
gets its fine detail from sharper public-domain maps. There is no sea on the tiles: the land colour runs past the
coast, because the coast itself is cut from the country outlines when the globe is drawn.

  python3 scripts/build-globe-tiles.py --albedo=albedo.jpg --shade=shadedrelief.jpg
  albedo.jpg        NASA Blue Marble, land surface, ocean colour and sea ice, 8192 px (visibleearth.nasa.gov/images/57730)
  shadedrelief.jpg  Natural Earth shaded relief, 10800 px (public domain; in the PyPI package "basemap-data")
  needs: pip install opencv-python-headless numpy
"""
import json, os, sys
import cv2
import numpy as np

args = dict(a[2:].split('=', 1) for a in sys.argv[1:] if a.startswith('--'))
W, H, TILE, PAD = 10800, 5400, 1350, 2
LAKE = (0xBE, 0x7C, 0x3A)                      # BGR, the sea's blue


def load(path):
    im = cv2.imread(path)
    assert im is not None, path
    return im if im.shape[1] == W else cv2.resize(im, (W, H), interpolation=cv2.INTER_CUBIC)


def blur(img, s):
    """Gaussian blur at a quarter size: plenty for the wide ones here."""
    h, w = img.shape[:2]
    small = cv2.resize(img, (w // 4, h // 4), interpolation=cv2.INTER_AREA)
    return cv2.resize(cv2.GaussianBlur(small, (0, 0), s / 4), (w, h), interpolation=cv2.INTER_LINEAR)


def land_mean(img, land, s=10):
    """Local average over the land alone, so the sea's colour never bleeds in."""
    m = land.astype(np.float32)
    weight = np.maximum(blur(m, s), 1e-3)
    return blur(img * (m[..., None] if img.ndim == 3 else m), s) / (weight[..., None] if img.ndim == 3 else weight)


albedo, shade = load(args['albedo']), cv2.cvtColor(load(args['shade']), cv2.COLOR_BGR2GRAY)

# land as the site draws it
countries = json.load(open(args.get('countries', 'public/data/ne_50m_admin_0_countries.geojson')))['features']
inside = np.zeros((H, W), np.uint8)
for f in countries:
    g = f['geometry']
    for poly in ([g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']):
        cv2.fillPoly(inside, [np.array([((x + 180) * 30, (90 - y) * 30) for x, y in r]).round().astype(np.int32) for r in poly], 1)

# water in the photo: lakes stay (painted in the sea's blue), the sea itself is filled with the nearest land
b, g, r = cv2.split(albedo)
rg = cv2.max(r, g)
water = ((b > rg.astype(np.float32) * 1.12) & (cv2.add(rg, b) < 235)).astype(np.uint8)
# shallow turquoise water, only near the coast (green land has far less blue)
coast = cv2.dilate(1 - inside, np.ones((25, 25), np.uint8))
rf = r.astype(np.float32)
water |= ((coast > 0) & (b > rf * 1.15) & (b > g * 0.8) & (rg < 215)).astype(np.uint8)
del b, g, r, rg, rf, coast
water[inside == 0] = 1
_, lab = cv2.connectedComponents(water, connectivity=4)
far = cv2.erode(1 - inside, np.ones((31, 31), np.uint8))
sea = np.zeros(lab.max() + 1, np.uint8)
sea[np.unique(lab[far > 0])] = 1
sea[0] = 0
lakes = cv2.morphologyEx(water & (1 - sea[lab]), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
del lab, far
land_all = (cv2.dilate(water, np.ones((5, 5), np.uint8)) == 0)                     # shore pixels are half sea


def build(name, base_path, photo, k_shade, quality, islet):
    base = load(base_path)
    out = f'public/data/globe/{name}'
    os.makedirs(out, exist_ok=True)
    total, M, X = 0, 100, 100                                                       # margins, multiples of 4
    for y in range(H // TILE):
        top, bot = max(0, y * TILE - M), min(H, (y + 1) * TILE + M)
        rows = slice(top, bot)
        wide = lambda a: cv2.copyMakeBorder(a[rows], 0, 0, X, X, cv2.BORDER_WRAP)
        land = wide(land_all.astype(np.uint8)) > 0
        # local colour of the base, from its land pixels only: near the coast they are smeared with sea blue
        flat = wide(base)
        bb, gg, rr = cv2.split(flat.astype(np.float32))
        dry = land & (bb < 1.02 * np.maximum(rr, gg) + 4)
        dry |= land & (rr > 185)                                                    # snow and ice
        weight = blur(dry.astype(np.float32), 12)
        img = land_mean(flat.astype(np.float32), dry, 12)
        if photo:
            a = wide(albedo).astype(np.float32)
            low = land_mean(a, land)
            # small islands have no clean land in the base: the sharp photo, graded like the rest of the world
            m = np.zeros_like(land); m[::9, ::9] = (land & (weight > 0.9))[::9, ::9]
            q = np.c_[low[m], np.ones(m.sum())]
            fit = np.linalg.lstsq(q, img[m], rcond=None)[0]
            graded = np.clip(low @ fit[:3].astype(np.float32) + fit[3].astype(np.float32), 0, 255)
            k = np.clip((weight - 0.04) / 0.25, 0, 1)[..., None]
            img = img * k + graded * (1 - k) + (a - low) * photo
            del a, low, graded, k
        else:
            k = np.clip((weight - 0.04) / 0.25, 0, 1)[..., None]
            img = img * k + np.array((0xb9, 0xdc, 0xe9), np.float32) * (1 - k)      # parchment
        s = wide(shade).astype(np.float32)
        img *= (np.clip(s / np.maximum(land_mean(s, land), 1), 0.55, 1.5) ** k_shade)[..., None]
        img = np.clip(img, 0, 255).astype(np.uint8)
        dist, near = cv2.distanceTransformWithLabels((~land).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
        ys, xs = np.nonzero(land)
        where = np.zeros(near.max() + 1, np.int64)
        where[near[ys, xs]] = ys * land.shape[1] + xs
        img = img.reshape(-1, 3)[where[near]]                                       # past the coast: the nearest land
        soft = cv2.GaussianBlur(img, (0, 0), 2)
        img[~land] = soft[~land]
        lk = cv2.GaussianBlur(wide(lakes).astype(np.float32), (0, 0), 0.7)[..., None]
        img = (img * (1 - lk) + np.array(LAKE, np.float32) * lk).astype(np.uint8)
        # open sea is never shown, but an islet too small for the photo can sit in it: one plain colour, green below the snow
        img[dist > 40] = islet
        img = cv2.copyMakeBorder(img, PAD, PAD, 0, 0, cv2.BORDER_REPLICATE)
        for x in range(W // TILE):
            y0, x0 = y * TILE - top, x * TILE + X - PAD
            f = f'{out}/{y}-{x}.webp'
            cv2.imwrite(f, img[y0:y0 + TILE + 2 * PAD, x0:x0 + TILE + 2 * PAD], [cv2.IMWRITE_WEBP_QUALITY, quality])
            total += os.path.getsize(f)
    print(name, round(total / 1e6, 1), 'MB')


build('photo', 'public/data/earth-photo-2.jpg', 0.8, 0.45, 86, (58, 98, 92))
build('relief', 'public/data/relief/base-4k.jpg', 0, 0.9, 76, (0xb9, 0xdc, 0xe9))
