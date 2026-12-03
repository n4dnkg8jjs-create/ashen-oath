"""Everything together, for judging scale and style: the ground tiles running from living grass through dirt to decay, a raised grass
plateau with its cliff face, trees, tufts and rocks in the state that fits each ground, the props, the knight with each of his weapons,
the demon, the ram-headed boss and the monolith. Built from the finished sheets (nature/, props/, boss/) and the painters, drawn 3x."""
import math, os, json, random
from PIL import Image
import make_knight as K, make_demon as D, make_monolith as M

HERE = os.path.dirname(os.path.abspath(__file__))
Z = 3
TW, TH, T = 12, 8, 32                                                     # the map in 32 px tiles
GW, GH = TW * T, TH * T
NJ = json.load(open(os.path.join(HERE, 'nature', 'nature.json')))
PJ = json.load(open(os.path.join(HERE, 'props', 'props.json')))
BJ = json.load(open(os.path.join(HERE, 'boss', 'boss_sheet.json')))
img = lambda *p: Image.open(os.path.join(HERE, *p)).convert('RGBA')


def frame(sheet, fw, fh, col, row=0):
    return sheet.crop((col * fw, row * fh, col * fw + fw, row * fh + fh))


# ---- the ground: corner materials (0 grass, 1 dirt, 2 decay), a dirt band always between grass and decay
rnd = random.Random(5)
corner = [[0] * (TW + 1) for _ in range(TH + 1)]
for r in range(TH + 1):
    g_edge = 4 + (1 if r in (2, 3, 6) else 0) - (1 if r in (0, 7) else 0)
    d_edge = 8 + (1 if r in (1, 5, 6) else 0) - (1 if r == 3 else 0)
    for c in range(TW + 1):
        corner[r][c] = 0 if c < g_edge else 2 if c > d_edge else 1
base = img('nature', 'tiles_base.png'); gd = img('nature', 'tiles_grass_dirt.png'); dd = img('nature', 'tiles_dirt_decay.png')
ground = Image.new('RGBA', (GW, GH))
for r in range(TH):
    for c in range(TW):
        q = (corner[r][c], corner[r][c + 1], corner[r + 1][c], corner[r + 1][c + 1])
        v = rnd.randrange(2)
        if len(set(q)) == 1:
            t = frame(base, T, T, rnd.randrange(4), q[0])
        else:
            lo = min(q); sheet = gd if lo == 0 else dd
            i = sum((1 << k) for k, m in enumerate(q) if m > lo)
            t = frame(sheet, T, T, v * 4 + i % 4, i // 4)
        ground.paste(t, (c * T, r * T))
# a raised grass plateau in the grass (corner heights), its cliff face hanging below its south edge (see nature.json: placing_cliffs)
hgt = [[0] * (TW + 1) for _ in range(TH + 1)]
for r in (1, 2, 3):
    for c in (1, 2, 3): hgt[r][c] = 1
hgt[1][1] = 0                                                             # a corner off, so it is not a plain box
cliff = img('nature', 'tiles_cliff_rock.png')                              # the rocky cliff: grass over its lip, moss at its foot
hidx = lambda r, c: 0 if r < 0 else hgt[r][c] * 1 + hgt[r][c + 1] * 2 + hgt[r + 1][c] * 4 + hgt[r + 1][c + 1] * 8
for r in range(TH):
    for c in range(TW):
        v = c % 2
        fi = hidx(r - 1, c)
        if fi: ground.alpha_composite(frame(cliff, T, T, v * 4 + fi % 4, 4 + fi // 4), (c * T, r * T))
        ti = hidx(r, c)
        if ti: ground.alpha_composite(frame(cliff, T, T, v * 4 + ti % 4, ti // 4), (c * T, r * T))
ground = ground.resize((GW * Z, GH * Z), Image.NEAREST)


def mat_at(x, y):
    c, r = min(TW, max(0, round(x / T))), min(TH, max(0, round(y / T)))
    return corner[r][c]


# ---- the still things: trees, tufts and rocks in the state of the ground they stand on, props
trees = img('nature', 'trees.png'); tufts = img('nature', 'grass_tufts.png'); rocks = img('nature', 'rocks.png')
chest = img('props', 'chest.png'); torch = img('props', 'torch_stand.png'); bones_s = img('props', 'bones_small.png'); bones_l = img('props', 'bones_large.png')
statics = []                                                              # (feet y, x, image, anchor)
on_plateau = lambda x, y: 30 <= x <= 100 and 20 <= y <= 132              # the plateau and its face: nothing low-ground stands there
for x, y in ((66, 76), (24, 220), (150, 30), (252, 236), (338, 44), (362, 228)):
    m = mat_at(x, y); statics.append((y, x, frame(trees, 96, 104, m), (48, 96)))
for _ in range(90):
    x, y = rnd.randrange(8, GW - 8), rnd.randrange(14, GH - 4)
    m = mat_at(x, y)
    if on_plateau(x, y) or (m == 1 and rnd.random() < 0.85): continue      # bare dirt mostly
    statics.append((y, x, frame(tufts, 24, 20, rnd.randrange(4), 0 if m == 0 else 1), (12, 16)))
for x, y, k in ((120, 150, 0), (210, 60, 1), (60, 236, 3), (275, 160, 2)):
    statics.append((y, x, frame(rocks, 32, 28, k), (16, 21)))
statics.append((150, 175, frame(chest, 48, 48, 9, 0), (24, 38)))          # an open chest on the path
# decor: flowers and mushrooms in the grass, pebbles, leaves and a branch on the path, a stump, a log and bushes about
decor = img('nature', 'decor.png'); DORD = NJ['decor']['order']; DFLAT = set(NJ['decor']['flat'])
def dec(name): i = DORD.index(name); return frame(decor, 24, 24, i % 8, i // 8)
for name, x, y in (('flowers_yellow', 20, 150), ('flowers_pink', 104, 236), ('flowers_white', 60, 186), ('mushrooms_red', 112, 160),
                   ('bush_berries', 14, 196), ('stump', 108, 230), ('pebbles', 170, 214), ('leaves', 160, 92), ('branch', 214, 228),
                   ('pebbles2', 244, 60), ('log', 140, 248), ('bush_dead', 262, 136), ('mushrooms_brown', 86, 96), ('bush', 40, 128)):
    if on_plateau(x, y) and name not in ('mushrooms_brown',): continue
    statics.append((y - (40 if name in DFLAT else 0), x, dec(name), (12, 20)))     # (flat pieces lie under whatever stands there)
statics.append((236, 318, bones_l, (32, 29))); statics.append((128, 330, bones_s, (20, 19))); statics.append((180, 262, bones_s, (20, 19)))

# ---- the moving things
mono = M.simulate('idle', 16)
boss = img('boss', 'boss_sheet.png'); boss_sh = img('boss', 'boss_shadow.png')
bw, bh = BJ['frame']['w'], BJ['frame']['h']; bfx, bfy = BJ['feet']['x'], BJ['feet']['y']
BROWS = BJ['rows']; BA = BJ['animations']
kn_sh = K.shadow_img().resize((K.W * Z, K.H * Z), Image.NEAREST)
dm_sh = D.shadow_img().resize((D.W * Z, D.H * Z), Image.NEAREST)
KN = [('sword', 118, 204, 'E', 'run'), ('halberd', 200, 176, 'NE', 'idle'), ('spear', 126, 100, 'E', 'attack'), ('flail', 222, 110, 'E', 'attack')]
kcache = {}


def knight(weapon, d, kind, i):
    key = (weapon, d, kind, i)
    if key not in kcache: kcache[key] = K.compose(K.paint(math.radians(K.DIRS[d]), i, kind, weapon), Z)
    return kcache[key]


frames = []
NF = 24
for f in range(NF):
    im = ground.copy()
    items = []
    for (y, x, sp, (ax, ay)) in statics:
        items.append((y, lambda im, x=x, y=y, sp=sp, ax=ax, ay=ay: im.alpha_composite(sp.resize((sp.width * Z, sp.height * Z), Image.NEAREST), ((x - ax) * Z, (y - ay) * Z))))
    for tx, ty in ((156, 136), (196, 132)):                               # two torches by the chest
        fr_ = frame(torch, 32, 64, f % 8)
        items.append((ty, lambda im, fr_=fr_, tx=tx, ty=ty: im.alpha_composite(fr_.resize((32 * Z, 64 * Z), Image.NEAREST), ((tx - 16) * Z, (ty - 60) * Z))))
    mx, my = 352, 168
    items.append((my, lambda im, f=f: im.alpha_composite(mono[f % 16].resize((M.W * Z, M.H * Z), Image.NEAREST), ((mx - M.FX) * Z, (my - M.FY) * Z))))
    bx, by = 296, 104                                                     # the boss in the decay, roaring at the knights
    col = BA['roar']['from'] + (f // 2) % BA['roar']['frames'] if f >= 12 else BA['idle']['from'] + (f // 2) % BA['idle']['frames']
    bfr = frame(boss, bw, bh, col, BROWS.index('W'))
    def drawboss(im, bfr=bfr):
        im.alpha_composite(boss_sh.resize((boss_sh.width * Z, boss_sh.height * Z), Image.NEAREST), ((bx - bfx) * Z, (by - bfy) * Z))
        im.alpha_composite(bfr.resize((bw * Z, bh * Z), Image.NEAREST), ((bx - bfx) * Z, (by - bfy) * Z))
    items.append((by, drawboss))
    dx, dy = 284, 200                                                     # the demon prowling
    dfr = D.paint(math.radians(-90), (f // 2) % 4, 'idle').resize((D.W * Z, D.H * Z), Image.NEAREST)
    items.append((dy, lambda im, dfr=dfr: (im.alpha_composite(dm_sh, ((dx - D.FX) * Z, (dy - D.FY) * Z)), im.alpha_composite(dfr, ((dx - D.FX) * Z, (dy - D.FY) * Z)))))
    for weapon, kx, ky, d, kind in KN:
        i = (f // 2) % 6 if kind == 'idle' else f % 8 if kind == 'run' else min(5, (f % 12) // 2)
        kf = knight(weapon, d, kind, i)
        if kind == 'run': kx = kx + f * 6                                  # running along the path
        items.append((ky, lambda im, kf=kf, kx=kx, ky=ky: (im.alpha_composite(kn_sh, ((kx - K.FX) * Z, (ky - K.FY) * Z)), im.alpha_composite(kf, ((kx - K.FX) * Z, (ky - K.FY) * Z)))))
    for _, draw in sorted(items, key=lambda t: t[0]):
        draw(im)
    frames.append(im)
frames[16].save(os.path.join(HERE, 'preview_scene.png'))
pal = [fr.convert('P', palette=Image.ADAPTIVE, colors=200) for fr in frames]
pal[0].save(os.path.join(HERE, 'preview_scene.gif'), save_all=True, append_images=pal[1:], duration=100, loop=0, disposal=2)
print('written scene')
