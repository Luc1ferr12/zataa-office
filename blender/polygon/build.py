# Gedung kantor Zaa Office low-poly: 4 lantai bertumpuk, dinding penuh, tangga, plafon, atap, halaman depan.
# Denah ditentukan Owner 29 Nov 2026 (lihat ROOMS di bawah) — SATU-SATUNYA sumber denah untuk Blender & mode jalan.
#   Headless : blender -b --factory-startup -P blender/polygon/build.py -- [--render] [--cam=lt2,luar] [--scale=60]
#   Di Blender yang kebuka: jalankan main() — dibuat di scene "Zaa Office Gedung", scene lain tidak disentuh.
import bpy, os, sys, re, importlib, random
from math import radians, sin, cos, atan2, pi

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import kit
importlib.reload(kit)
from kit import C, mat, B3, rgb, shade, PAL, inst, static, coll, text_obj, screen_ui

SCENE_NAME = 'Zaa Office Gedung'
OUT = kit.OUT
ROOT = kit.ROOT

# ------------------------------------------------------------------ ukuran gedung (meter; x kanan, y atas, z depan)
FH = 3.6                       # tinggi satu lantai
CH = 3.32                      # tinggi ruangan (sampai plafon)
LY = [0.0, 3.6, 7.2, 10.8]
ROOF = 14.4
X0, X1, ZB, ZF = -24.0, 24.0, -24.0, 0.0
CB, CF = -13.5, -10.5          # tepi belakang & depan koridor
SX = 3.0                       # setengah lebar ruang tangga
HOLE_Z = -16.0                 # lubang tangga: x −3..3, z ZB..HOLE_Z
POOL = (8.0, 20.0, 8.0, 16.0)  # x0, x1, z0, z1 (genap supaya pas dengan grid rumput)
GAZEBO = (-14.0, 13.0, 6.0)    # x, z, sisi

TEAMS = {   # id tim (docs/js/schedule.js) → nama, warna sekat, warna karpet
    'trd': ('Trading', '#2f4a86', '#3c5063'), 'mkt': ('About Esports', '#6a52c8', '#5a5478'), 'clip': ('Zaa Clips', '#1f8a80', '#3c5f63'),
    'st': ('Zaa Story', '#4b2c82', '#4a3868'), 'yt': ('Zaa History', '#a8443c', '#6e4a48'), 'mv': ('Marvel Talk', '#c0322f', '#6a4048'),
    'cb': ('Cowo Bingung', '#d0508c', '#6a4660'),
}
MANAGERS = {'trd': 'tdir', 'mkt': 'dir', 'clip': 'cdir', 'st': 'sdir', 'yt': 'ydir', 'mv': 'vdir', 'cb': 'bdir'}


def R(id, L, x0, x1, band, name, kind, door=None, team=None, n=0, wall='glass', dw=1.4, out=0.0, skin='window'):
    """out = ruang menjorok keluar dari garis gedung (m) → bentuk gedung bertingkat-tingkat, bukan kotak.
    skin = kulit fasad sisi luar ruang: window · blind · curtain (kaca penuh) · louver (sirip) · perf (panel berlubang) · dark."""
    z0, z1 = {'B': (ZB - out, CB), 'F': (CF, ZF + out)}[band]
    return dict(id=id, L=L, x0=x0, x1=x1, z0=z0, z1=z1, band=band, name=name, kind=kind,
                door=x0 + 1.15 if door is None else door, team=team, n=n, wall=wall, dw=dw, skin=skin)


ROOMS = [
    # Lantai 1: taman & gazebo + kolam (halaman), santai, cafetaria & pantry, musola & wudhu, gudang
    R('musola', 1, -24, -9, 'B', 'Musola', 'musola', door=-10.5, wall='solid'),
    R('wudhu', 1, -9, -3, 'B', 'Tempat Wudhu', 'wudhu', door=-6.0, wall='solid', skin='blind'),
    R('gudang', 1, 3, 10, 'B', 'Gudang', 'gudang', door=6.5, wall='solid', skin='blind'),
    R('dapur', 1, 10, 24, 'B', 'Pantry', 'dapur', door=12.0, dw=1.8, out=1.5),
    R('santai', 1, -24, -3, 'F', 'Ruang Santai', 'santai', door=-6.0, dw=2.4, skin='curtain'),
    R('lobby', 1, -3, 3, 'F', 'Lobi', 'lobby', door=0.0),
    R('cafe', 1, 3, 24, 'F', 'Cafetaria', 'cafe', door=6.0, dw=2.4, skin='curtain'),
    # Lantai 2: bilik trading 6, about esports 8, zaa clips 8; 3 manajer (+ mini golf); pantry; billiard 4 meja
    R('mgr_trd', 2, -24, -17, 'B', 'R. Manajer Trading', 'manager', team='trd', out=1.0),
    R('mgr_mkt', 2, -17, -10, 'B', 'R. Manajer About Esports', 'manager', team='mkt'),
    R('mgr_clip', 2, -10, -3, 'B', 'R. Manajer Zaa Clips', 'manager', team='clip', out=1.0),
    R('billiard', 2, 3, 24, 'B', 'Ruang Billiard', 'billiard', door=4.4, dw=1.8, out=2.0, skin='louver'),
    R('trd', 2, -24, -12, 'F', 'Bilik Trading', 'bilik', team='trd', n=6, out=2.5, skin='perf'),
    R('mkt', 2, -12, 2, 'F', 'Bilik About Esports', 'bilik', team='mkt', n=8),
    R('clip', 2, 2, 16, 'F', 'Bilik Zaa Clips', 'bilik', team='clip', n=8, skin='louver'),
    R('pantry2', 2, 16, 24, 'F', 'Pantry', 'pantry', door=18.0, dw=1.8, out=2.5, skin='perf'),
    # Lantai 3: bilik story 6, history 6, marvel 8, cowo bingung 6; bioskop mini 60 kursi; ruang server; studio rekaman; pantry
    R('st', 3, -24, -13.5, 'B', 'Bilik Zaa Story', 'bilik', team='st', n=6, out=1.5),
    R('yt', 3, -13.5, -3, 'B', 'Bilik Zaa History', 'bilik', team='yt', n=6),
    R('bioskop', 3, 3, 17, 'B', 'Bioskop Mini', 'bioskop', door=5.0, wall='solid', dw=1.8, skin='dark'),
    R('server', 3, 17, 24, 'B', 'Ruang Server', 'server', door=18.4, out=1.0, skin='dark'),
    R('mv', 3, -24, -10, 'F', 'Bilik Marvel Talk', 'bilik', team='mv', n=8, out=1.0),
    R('cb', 3, -10, 4, 'F', 'Bilik Cowo Bingung', 'bilik', team='cb', n=6, out=2.0, skin='louver'),
    R('studio', 3, 4, 17, 'F', 'Studio Rekaman', 'studio', door=5.6, wall='solid', dw=1.6, skin='dark'),
    R('pantry3', 3, 17, 24, 'F', 'Pantry', 'pantry', door=18.6, dw=1.6, out=1.0),
    # Lantai 4: bos (+ mini golf, kaca penuh menjorok 3 m), sekretaris, 7 ruang meeting, pantry
    R('meet_trd', 4, -24, -17, 'B', 'Meeting Trading', 'meeting', team='trd'),
    R('meet_mkt', 4, -17, -10, 'B', 'Meeting About Esports', 'meeting', team='mkt', out=1.5, skin='louver'),
    R('meet_clip', 4, -10, -3, 'B', 'Meeting Zaa Clips', 'meeting', team='clip'),
    R('meet_st', 4, 3, 10, 'B', 'Meeting Zaa Story', 'meeting', team='st', out=1.5, skin='louver'),
    R('meet_yt', 4, 10, 17, 'B', 'Meeting Zaa History', 'meeting', team='yt'),
    R('meet_mv', 4, 17, 24, 'B', 'Meeting Marvel Talk', 'meeting', team='mv', out=1.5, skin='louver'),
    R('meet_cb', 4, -24, -14, 'F', 'Meeting Cowo Bingung', 'meeting', team='cb', door=-15.4),
    R('pantry4', 4, -14, -4, 'F', 'Pantry', 'pantry', door=-12.4, dw=1.8),
    R('sekretaris', 4, -4, 6, 'F', 'Ruang Sekretaris', 'sekretaris', door=-1.0, out=1.5),
    R('bos', 4, 6, 24, 'F', 'Ruang Bos', 'bos', door=8.0, dw=1.8, out=3.0, skin='curtain'),
]
BAY = 3.0          # lobi kaca setengah lingkaran di depan pintu masuk (jari-jari, pusat x=0 z=ZF)


# ------------------------------------------------------------------ denah gedung = gabungan kotak per lantai
def foot(L):
    """Tapak lantai L: semua ruang + koridor + ruang tangga. Lantai di luar 1..4 = kosong."""
    if not 1 <= L <= 4:
        return []
    return [(r['x0'], r['x1'], r['z0'], r['z1']) for r in ROOMS if r['L'] == L] + [(X0, X1, CB, CF), (-SX, SX, ZB, CB)]


def inside(rects, x, z, e=0.0):
    return any(a - e < x < b + e and c - e < z < d + e for a, b, c, d in rects)


def cells(rects, minus=()):
    """Daerah `rects` dikurangi `minus`, dipecah jadi kotak-kotak (baris per baris, digabung ke samping)."""
    allr = list(rects) + list(minus)
    xs = sorted({v for r in allr for v in r[:2]})
    zs = sorted({v for r in allr for v in r[2:]})
    out = []
    for j in range(len(zs) - 1):
        run = None
        for i in range(len(xs) - 1):
            cx, cz = (xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2
            if inside(rects, cx, cz) and not inside(minus, cx, cz):
                if run and abs(run[1] - xs[i]) < 1e-6:
                    run[1] = xs[i + 1]
                else:
                    run = [xs[i], xs[i + 1], zs[j], zs[j + 1]]
                    out.append(run)
            else:
                run = None
    return [tuple(r) for r in out]


def outline(rects, extra=()):
    """Tepi luar gabungan kotak → [(axis, c, a0, a1, outward)]; axis 'x' = dinding sejajar x di z=c.
    Dipotong juga di batas kotak `extra` (lantai atasnya) supaya tiap potongan seragam."""
    allr = list(rects) + list(extra)
    xs = sorted({v for r in allr for v in r[:2]})
    zs = sorted({v for r in allr for v in r[2:]})
    segs = []
    for x0, x1, z0, z1 in rects:
        for axis, c, a0, a1, out in (('x', z0, x0, x1, -1), ('x', z1, x0, x1, 1), ('z', x0, z0, z1, -1), ('z', x1, z0, z1, 1)):
            brk = [a0] + [v for v in (xs if axis == 'x' else zs) if a0 + 1e-6 < v < a1 - 1e-6] + [a1]
            for u0, u1 in zip(brk, brk[1:]):
                m = (u0 + u1) / 2
                px, pz = (m, c + out * 0.02) if axis == 'x' else (c + out * 0.02, m)
                if not inside(rects, px, pz):
                    segs.append((axis, c, u0, u1, out))
    return segs


def room_at(L, x, z):
    return next((r for r in ROOMS if r['L'] == L and r['x0'] < x < r['x1'] and r['z0'] < z < r['z1']), None)

W = {}          # data jalan kaki (dipakai export_web.py)
SPOTS = {}      # tempat tiap pegawai: id → (x, y, z, ry, duduk)
RND = random.Random(3)


def rot(dx, dz, ry):
    return (dx * cos(ry) + dz * sin(ry), -dx * sin(ry) + dz * cos(ry))


def r3(*v):
    return [round(float(a), 3) for a in v]


# ------------------------------------------------------------------ penghalang & pijakan
def blk(x0, x1, z0, z1, y0, y1):
    W['boxes'].append(r3((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, 0, y0, y1))


def oblk(x, z, w, d, ry, y0, y1):
    W['boxes'].append(r3(x, z, w, d, ry, y0, y1))


def cir(x, z, r, y0, y1):
    W['circles'].append(r3(x, z, r, y0, y1))


def surf(x0, x1, z0, z1, y):
    W['surfaces'].append(r3(x0, x1, z0, z1, y))


def act(kind, label, L, x, y, z, ry, pose, approach=None, via=(), hip=None, gender=None, group=None):
    """Titik kegiatan pegawai (mode jalan). approach = titik lantai yang dicapai jalan kaki (x, z); via = langkah menuju kursi."""
    ax, az = approach or (x, z)
    W['acts'].append(dict(kind=kind, label=label, L=L, p=r3(x, y, z), ry=round(ry, 4), pose=pose, a=r3(ax, az),
                          via=[r3(*v) for v in via], hip=hip, gender=gender, group=group))


def level(y):
    return max(1, min(4, int((y + 0.3) // FH) + 1))


# ------------------------------------------------------------------ bentuk dasar
def box(path, x0, x1, y0, y1, z0, z1, m, kind='Bangunan', bev=0, solid=False):
    static(path, kind).box(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1 - x0, y1 - y0, z1 - z0), m, bev=bev)
    if solid:
        blk(x0, x1, z0, z1, y0, y1)


def bx(path, c, s, m, ry=0.0, kind='Perabot', bev=None, rx=0.0):
    static(path, kind).box(c, s, m, ry=ry, bev=bev, rx=rx)


def obox(path, x, y, z, ry, lx, ly, lz, s, m, kind='Perabot', bev=None):
    """Kotak di koordinat lokal (lx, ly, lz) benda yang berpusat di (x,y,z) dan diputar ry."""
    dx, dz = rot(lx, lz, ry)
    static(path, kind).box((x + dx, y + ly, z + dz), s, m, ry=ry, bev=bev)


def floor(path, x0, x1, z0, z1, y, style, color, seed=1):
    m = static(path, 'Lantai')
    rn = random.Random(seed)

    def q(a, b, c, d, yy, mm):
        m.face([(a, yy, d), (b, yy, d), (b, yy, c), (a, yy, c)], mm)
    if style == 'wood':
        tones = [C(shade(color, k)) for k in (-0.08, -0.03, 0.02, 0.07)]
        q(x0, x1, z0, z1, y + 0.002, C(shade(color, -0.35)))
        rows = max(1, round((z1 - z0) / 0.38))
        w = (z1 - z0) / rows
        for r in range(rows):
            a = x0
            first = rn.uniform(0.4, 2.2)
            while a < x1 - 0.01:
                e = min(x1, a + (first if a == x0 else rn.uniform(1.4, 2.6)))
                q(a + 0.006, e - 0.006, z0 + r * w + 0.008, z0 + (r + 1) * w - 0.008, y + 0.005, rn.choice(tones))
                a = e
        return
    step, gap = {'carpet': (0.9, 0.0), 'tile': (0.6, 0.012), 'stone': (1.0, 0.014), 'stripe': (1.1, 0.0)}[style]
    tones = [C(color), C(shade(color, -0.06 if style in ('carpet', 'stripe') else -0.045))]
    if gap:
        q(x0, x1, z0, z1, y + 0.002, C(shade(color, -0.28)))
    nx, nz = max(1, round((x1 - x0) / step)), max(1, round((z1 - z0) / step))
    for i in range(nx):
        for j in range(nz):
            k = j % 2 if style == 'stripe' else (i + j) % 2
            q(x0 + (x1 - x0) * i / nx + gap, x0 + (x1 - x0) * (i + 1) / nx - gap,
              z0 + (z1 - z0) * j / nz + gap, z0 + (z1 - z0) * (j + 1) / nz - gap, y + 0.005, tones[k])


def quad_screen(path, x, y, z, ry, w, h, name):
    """Layar menghadap +z lokal (diputar ry), tengah di (x,y,z)."""
    pts = []
    for sx_, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        dx, dz = rot(sx_ * w / 2, 0, ry)
        pts.append((x + dx, y + sy * h / 2, z + dz))
    static(path, 'Layar').face(pts, C('#17204a', 0.9))
    screen_ui(pts, name, path)


def wall_tv(path, x, y, z, ry, w, h, name='bars'):
    obox(path, x, y, z, ry, 0, 0, 0.0, (w + 0.14, h + 0.14, 0.07), C('#15141b'))
    dx, dz = rot(0, 0.045, ry)
    quad_screen(path, x + dx, y, z + dz, ry, w, h, name)


def sign(path, body, x, y, z, ry, w, color='#f4eeff', bg='#2a2343', h=0.34, glow='#a97cff'):
    obox(path, x, y, z, ry, 0, 0, 0, (w, h, 0.06), C(bg), 'Papan')
    obox(path, x, y, z, ry, 0, -h / 2 - 0.02, 0.0, (w, 0.03, 0.065), C(glow, 1.4), 'Papan', 0)
    dx, dz = rot(0, 0.045, ry)
    text_obj(body, x + dx, y, z + dz, h * 0.6, w * 0.88, C(color, 0.8), path, f'Tulisan {body}', ry=ry)


# ------------------------------------------------------------------ perabot + penghalangnya
def chair(path, x, y, z, ry, fab='#4a4668', scale=1.0):
    inst(('Kursi kantor', fab), kit.m_office_chair(C(fab)), x, y, z, ry, path=path, scale=scale)
    cir(x, z, 0.2, y, y + 1.0)


def stool(path, x, y, z, fab='#b8733e'):
    inst(('Bangku', fab), kit.m_stool(C(fab)), x, y, z, path=path)
    cir(x, z, 0.19, y, y + 0.55)


def sofa(path, x, y, z, ry, w, fab, seats):
    inst(('Sofa', w, fab, seats), kit.m_sofa(w, fab, seats, False), x, y, z, ry, path=path)
    oblk(x, z, w, 0.95, ry, y, y + 0.95)


def plant(path, x, y, z, h=1.2, light=False):
    v = int(abs(x * 3 + z)) % 3
    inst(('Tanaman', h, light, v), kit.m_plant(h, light, v + 5), x, y, z, v * 1.7, path=path)
    cir(x, z, 0.24, y, y + 1.4)


def shelf(path, x, y, z, ry, w, h=2.0):
    v = int(abs(x * 5 + z)) % 4
    inst(('Rak buku', w, h, v), kit.m_bookshelf(w, h, v + 30), x, y, z, ry, path=path)
    oblk(x, z, w, 0.45, ry, y, y + h)


def table(path, x, y, z, w, d, h=0.76, top='#8d5f3d', leg='#4a4552', ry=0.0):
    obox(path, x, y, z, ry, 0, h - 0.035, 0, (w, 0.07, d), C(top))
    for a in (-1, 1):
        for b in (-1, 1):
            obox(path, x, y, z, ry, a * (w / 2 - 0.12), (h - 0.07) / 2, b * (d / 2 - 0.12), (0.08, h - 0.07, 0.08), C(leg))
    oblk(x, z, w, d, ry, y, y + h)


def round_table(path, x, y, z, r=0.55, h=0.75):
    m = static(path, 'Perabot')
    m.cyl((x, y + h, z), r, r, 0.06, C('#e9e3d8'), 10)
    m.cyl((x, y + h / 2, z), 0.06, 0.05, h, C('#4a4552'), 6)
    m.cyl((x, y + 0.03, z), r * 0.55, r * 0.5, 0.05, C('#4a4552'), 8)
    cir(x, z, r, y, y + h)


def item(key, build, x, y, z, ry=0.0, path=None, name=None, scale=1.0):
    return inst(key, build, x, y, z, ry, path=path, name=name or key[0], scale=scale)


def mug(path, x, y, z, i):
    c = ['#d8503f', '#3f8fd8', '#e0ac3f', '#4fa35f', '#8a5ac0', '#f2f0ea'][i % 6]
    item(('Mug', c), kit.m_mug(c), x, y, z, i * 1.3, path)


def desk(path, x, y, z, ry, i, monitors=2, top='#2b2935', chair_kind='gaming', w=1.9, fab=None):
    """Meja kerja. Lokal: orangnya di sisi +z menghadap −z (monitor di belakang). Kembalikan tempat duduk."""
    acc = f'rgb{i % 10}'

    def at(lx, lz):
        dx, dz = rot(lx, lz, ry)
        return x + dx, z + dz
    obox(path, x, y, z, ry, 0, 0.75, 0, (w, 0.06, 0.85), C(top))
    for s in (-1, 1):
        obox(path, x, y, z, ry, s * (w / 2 - 0.06), 0.36, 0, (0.07, 0.72, 0.72), C('#8b909c'))
    obox(path, x, y, z, ry, 0, 0.72, 0.43, (w, 0.035, 0.03), mat(acc), 'Perabot', 0)
    mons = [(-0.72, 0.32), (0, 0), (0.72, -0.32)] if monitors == 3 else [(-0.42, 0.14), (0.42, -0.14)]
    for lx, tilt in mons:
        mw, mh = (0.68, 0.42) if monitors == 3 else (0.78, 0.47)
        mx, mz = at(lx, -0.24)
        obox(path, mx, y, mz, ry + tilt, 0, 1.2, 0, (mw + 0.05, mh + 0.05, 0.045), C('#17161d'))
        dx, dz = rot(0, 0.028, ry + tilt)
        quad_screen(path, mx + dx, y + 1.2, mz + dz, ry + tilt, mw, mh, 'trade' if monitors == 3 else RND.choice(['bars', 'doc', 'video']))
        obox(path, mx, y, mz, ry + tilt, 0, 0.92, -0.05, (0.07, 0.3, 0.05), C('#9a9fac'))
    kx, kz = at(0, 0.15)
    obox(path, kx, y, kz, ry, 0, 0.795, 0, (0.5, 0.025, 0.17), C('#232129'))
    obox(path, kx, y, kz, ry, 0.38, 0.783, 0, (0.24, 0.006, 0.22), C('#3a3548'), 'Perabot', 0)
    obox(path, kx, y, kz, ry, 0.38, 0.8, 0, (0.07, 0.034, 0.11), C('#26242e'))
    side = 1 if i % 2 else -1
    px, pz = at(side * (w / 2 - 0.15), -0.14)
    item(('PC tower', i % 10), kit.m_tower(mat(acc)), px, y + 0.78, pz, ry - side * 0.15, path)
    mx, mz = at(-side * (w / 2 - 0.34), 0.22)
    mug(path, mx, y + 0.78, mz, i)
    ex, ez = at(-side * (w / 2 - 0.16), -0.1)
    k = i % 4
    if k == 0:
        item(('Kertas', i % 5), kit.m_papers(i % 5), ex, y + 0.78, ez, ry + 0.2, path)
    elif k == 1:
        item(('Buku', i % 5), kit.m_books(i % 5), ex, y + 0.78, ez, ry - 0.2, path)
    elif k == 2:
        col = ['#d8503f', '#3f8fd8', '#e0ac3f', '#4fa35f'][i // 4 % 4]
        item(('Lampu meja', col), kit.m_desk_lamp(col), ex, y + 0.78, ez, ry, path)
    else:
        item(('Tanaman meja',), kit.m_plant(0.35, True, 3), ex, y + 0.78, ez, i, path, scale=0.34)
    clutter(path, x, y, z, ry, i, w, mons, monitors)
    oblk(x, z, w, 0.85, ry, y, y + 1.4)
    cx, cz = at(0, 0.95)
    if chair_kind == 'gaming':
        inst(('Kursi gaming', i % 10), kit.m_gaming_chair(f'acc{i % 10}'), cx, y, cz, ry + pi, path=path)
        cir(cx, cz, 0.2, y, y + 1.0)
    else:
        chair(path, cx, y, cz, ry + pi, fab or '#3a3648', 1.1)
    sx_, sz_ = at(0, 0.93)
    return (sx_, y, sz_, ry + pi, True)


def clutter(path, x, y, z, ry, i, w, mons, monitors):
    """Meja yang 'hidup': kabel, sticky note, gelas kopi, kaleng, bungkus snack, kertas remas, tas di lantai."""
    rn = random.Random(i * 31 + 7)
    m = static(path, 'Perabot')

    def at(lx, lz):
        dx, dz = rot(lx, lz, ry)
        return x + dx, z + dz
    top = y + 0.78
    # kabel monitor menjuntai lewat belakang meja ke stop kontak di lantai
    plug = at(rn.uniform(-0.4, 0.4), -0.32)
    for lx, _ in mons:
        a = at(lx, -0.3)
        mid = at(lx * 0.7, -0.4)
        col = C(rn.choice(['#1d1c24', '#2c2a34', '#3a3846']))
        m.beam((a[0], y + 0.98, a[1]), (mid[0], y + 0.4, mid[1]), 0.011, 0.011, col, 4)
        m.beam((mid[0], y + 0.4, mid[1]), (plug[0], y + 0.04, plug[1]), 0.011, 0.011, col, 4)
    m.box((plug[0], y + 0.03, plug[1]), (0.34, 0.05, 0.08), C('#e9e6df'), ry=ry)
    m.box((plug[0], y + 0.058, plug[1]), (0.05, 0.008, 0.03), C('#ff5a4a', 2.0), ry=ry, bev=0)
    # sticky note di pinggir monitor
    mw, mh = (0.68, 0.42) if monitors == 3 else (0.78, 0.47)
    for lx, tilt in mons:
        if rn.random() < 0.55:
            mx, mz = at(lx, -0.24)
            for k in range(rn.randint(1, 3)):
                side = rn.choice((-1, 1))
                obox(path, mx, y, mz, ry + tilt, side * (mw / 2 + 0.01), 1.2 + mh / 2 - 0.06 - k * 0.09, 0.03, (0.07, 0.07, 0.004),
                     C(rn.choice(['#f8e27a', '#ff9ec4', '#9ff0a6', '#8fd3ff'])), bev=0)
    # barang-barang di atas meja (hindari keyboard di tengah)
    spots = [(-w / 2 + 0.22, 0.25), (w / 2 - 0.22, 0.25), (-w / 2 + 0.45, 0.05), (w / 2 - 0.45, 0.05), (-0.42, 0.3), (0.42, 0.3)]
    rn.shuffle(spots)
    for lx, lz in spots[:rn.randint(2, 4)]:
        px, pz = at(lx, lz)
        kind = rn.choice(['cup', 'can', 'snack', 'ball', 'phone', 'pens', 'cup'])
        if kind == 'cup':                  # gelas kopi take-away
            m.cyl((px, top + 0.07, pz), 0.035, 0.045, 0.14, C('#f2efe8'), 8)
            m.cyl((px, top + 0.15, pz), 0.048, 0.048, 0.02, C('#5a3a2a'), 8)
            m.cyl((px, top + 0.07, pz), 0.046, 0.046, 0.04, C('#8a5a3a'), 8)
        elif kind == 'can':
            m.cyl((px, top + 0.06, pz), 0.033, 0.033, 0.12, C(rn.choice(['#2f6fd8', '#e0503f', '#4fd86a', '#1d1c24'])), 8)
            m.cyl((px, top + 0.122, pz), 0.028, 0.028, 0.006, C('#cdd2dc'), 8)
        elif kind == 'snack':
            m.box((px, top + 0.025, pz), (0.16, 0.05, 0.22), C(rn.choice(['#f5c451', '#e0503f', '#3f8fd8'])), ry=ry + rn.uniform(-0.6, 0.6))
        elif kind == 'ball':               # kertas diremas
            for k in range(rn.randint(1, 3)):
                m.blob((px + rn.uniform(-0.06, 0.06), top + 0.04, pz + rn.uniform(-0.06, 0.06)), (0.04,) * 3, C('#f4f1ea'), 0.3, 0, i + k)
        elif kind == 'phone':
            m.box((px, top + 0.006, pz), (0.08, 0.012, 0.16), C('#1d1c24'), ry=ry + rn.uniform(-0.4, 0.4), bev=0)
            m.box((px, top + 0.013, pz), (0.07, 0.002, 0.14), C('#4fa8ff', 1.2), ry=ry, bev=0)
        else:                              # tempat pensil
            m.cyl((px, top + 0.06, pz), 0.04, 0.04, 0.12, C('#3a3846'), 8)
            for k in range(3):
                m.beam((px + (k - 1) * 0.015, top + 0.08, pz), (px + (k - 1) * 0.03, top + 0.2, pz + 0.02), 0.006, 0.006,
                       C(['#e0503f', '#3f8fd8', '#f5c451'][k]), 4)
    # tas / kardus di lantai
    if rn.random() < 0.45:
        bx_, bz_ = at(rn.choice((-1, 1)) * (w / 2 - 0.25), 0.62)
        m.blob((bx_, y + 0.2, bz_), (0.17, 0.21, 0.12), C(rn.choice(['#2f3a5a', '#4a2c2c', '#2c4a3a', '#33303c'])), 0.12, 1, i)
    elif rn.random() < 0.5:
        bx_, bz_ = at(rn.uniform(-0.5, 0.5), -0.1)
        m.box((bx_, y + 0.14, bz_), (0.42, 0.28, 0.32), C('#c9a06a'), ry=ry + 0.3)


# ------------------------------------------------------------------ dinding
def wall(path, axis, c, a0, a1, y, openings=(), style='solid', color='#ece4d4', t=0.14, swing=1):
    """Dinding dalam sejajar `axis` ('x' atau 'z') di koordinat c, dari a0 sampai a1. openings: [(dari, sampai)] = pintu."""
    def seg(u0, u1, v0, v1, m, kind='Dinding', th=t):
        if u1 - u0 < 0.01:
            return
        if axis == 'x':
            box(path, u0, u1, y + v0, y + v1, c - th / 2, c + th / 2, m, kind)
        else:
            box(path, c - th / 2, c + th / 2, y + v0, y + v1, u0, u1, m, kind)

    def solid(u0, u1):
        if axis == 'x':
            blk(u0, u1, c - t / 2, c + t / 2, y, y + CH)
        else:
            blk(c - t / 2, c + t / 2, u0, u1, y, y + CH)
    cur, segs = a0, []
    for g0, g1 in sorted(openings):
        segs.append((cur, g0))
        cur = g1
    segs.append((cur, a1))
    frame = C('#3f3a4e')
    for u0, u1 in segs:
        if u1 - u0 < 0.05:
            continue
        solid(u0, u1)
        if style == 'solid':
            seg(u0, u1, 0, CH, C(color))
            seg(u0, u1, 0, 0.1, C('#8a6a4c'), th=t + 0.02)
        else:
            seg(u0, u1, 0, 0.14, frame)
            seg(u0, u1, 0.14, 1.0, C('#bfe6f5', alpha=0.12), 'Kaca', 0.03)
            seg(u0, u1, 1.0, 1.42, C('#e8f2f8', alpha=0.62), 'Kaca', 0.032)      # stiker buram setinggi mata duduk
            seg(u0, u1, 1.42, 2.6, C('#bfe6f5', alpha=0.12), 'Kaca', 0.03)
            seg(u0, u1, 2.6, 2.7, frame)
            seg(u0, u1, 2.7, CH, C(color))
            n = max(1, round((u1 - u0) / 1.4))
            for i in range(n + 1):
                u = u0 + (u1 - u0) * i / n
                seg(max(u0, u - 0.03), min(u1, u + 0.03), 0.14, 2.6, frame, th=0.08)
    for g0, g1 in openings:
        seg(g0, g1, 2.45, CH, C(color))
        seg(g0 - 0.06, g0, 0, 2.5, frame, th=t + 0.04)
        seg(g1, g1 + 0.06, 0, 2.5, frame, th=t + 0.04)
        seg(g0, g1, 2.4, 2.46, frame, th=t + 0.04)
        double = g1 - g0 > 1.6
        leaf_w = (g1 - g0) / (2 if double else 1) - 0.04
        hinges = [g0 + 0.035, g1 - 0.035] if double else [g0 + 0.035]
        for hinge in hinges:      # daun pintu terbuka ke dalam ruangan (hiasan, tidak menghalangi)
            m = C('#bfe6f5', alpha=0.22) if style == 'glass' else C('#9a6b45')
            kind = 'Kaca' if style == 'glass' else 'Pintu'
            mid = c + swing * (t / 2 + leaf_w / 2)
            knob = mid + swing * (leaf_w / 2 - 0.14)
            def part(u, v0, v1, w0, w1, pm, pk, u_half=0.025):      # u = tebal daun, w = lebar daun
                if axis == 'x':
                    box(path, u - u_half, u + u_half, y + v0, y + v1, w0, w1, pm, pk)
                else:
                    box(path, w0, w1, y + v0, y + v1, u - u_half, u + u_half, pm, pk)
            w0, w1 = mid - leaf_w / 2, mid + leaf_w / 2
            part(hinge, 0.03, 2.38, w0, w1, m, kind)
            if style == 'glass':                                    # rangka daun pintu kaca
                for v0, v1, a, b in ((0.03, 0.16, w0, w1), (2.28, 2.38, w0, w1), (0.03, 2.38, w0, w0 + 0.07), (0.03, 2.38, w1 - 0.07, w1)):
                    part(hinge, v0, v1, a, b, frame, 'Pintu', 0.03)
            part(hinge, 1.0, 1.08, knob - 0.06, knob + 0.06, C('#c9a24a'), 'Pintu', 0.05)


WARM_GLASS = '#ffd9a2'     # kaca luar: lampu dalam yang hangat kelihatan dari luar (suasana malam)


def facade(path, axis, c, a0, a1, y, outward, blind=(), entrance=None, skin='window'):
    """Dinding luar setinggi satu lantai penuh. outward = arah luar (+1/−1) di sumbu seberang.
    skin: window (jendela biasa) · blind · curtain (kaca penuh) · louver (sirip tegak) · perf (panel berlubang) · dark."""
    cream, frame, band = C('#e6dfd2'), C('#3d3a4a'), C('#5b45a8')

    def seg(u0, u1, v0, v1, m, kind='Fasad', th=0.3, off=0.0):
        if u1 - u0 < 0.01 or v1 - v0 < 0.005:
            return
        if axis == 'x':
            box(path, u0, u1, y + v0, y + v1, c + off - th / 2, c + off + th / 2, m, kind)
        else:
            box(path, c + off - th / 2, c + off + th / 2, y + v0, y + v1, u0, u1, m, kind)

    def solid(u0, u1):
        if axis == 'x':
            blk(u0, u1, c - 0.15, c + 0.15, y, y + FH)
        else:
            blk(c - 0.15, c + 0.15, u0, u1, y, y + FH)
    length = a1 - a0
    if skin == 'curtain' and length >= 1.2 and not entrance:      # dinding kaca penuh (rangka gelap, kaca kebiruan)
        dk = C('#2b3346')
        solid(a0, a1)
        seg(a0, a1, 0, 0.12, dk)
        seg(a0, a1, 3.28, FH, dk)
        seg(a0, a1, 0.12, 3.28, C('#a9cdf5', alpha=0.28), 'Kaca', 0.04)
        n = max(1, round(length / 1.5))
        for i in range(n + 1):
            u = a0 + length * i / n
            seg(max(a0, u - 0.04), min(a1, u + 0.04), 0.12, 3.28, dk, th=0.16)
        for v in (1.15, 2.3):
            seg(a0, a1, v - 0.025, v + 0.025, dk, th=0.12)
        seg(a0, a1, 3.38, FH, band, th=0.08, off=outward * 0.17)
        return
    if skin == 'dark' and not entrance:                           # panel gelap + celah jendela tegak yang menyala
        dk, joint = C('#2a2833'), C('#3a3846')
        solid(a0, a1)
        n = max(1, round(length / 1.6))
        w = length / n
        for i in range(n):
            u0, u1 = a0 + i * w, a0 + (i + 1) * w
            mid = (u0 + u1) / 2
            seg(u0, mid - 0.13, 0, FH, dk)
            seg(mid + 0.13, u1, 0, FH, dk)
            seg(mid - 0.13, mid + 0.13, 0, 0.5, dk)
            seg(mid - 0.13, mid + 0.13, 2.95, FH, dk)
            seg(mid - 0.12, mid + 0.12, 0.5, 2.95, C('#ffcf8a', 1.1), 'Fasad', 0.06)
            seg(u0, u0 + 0.03, 0, FH, joint, th=0.32)
        seg(a0, a1, 1.78, 1.81, joint, th=0.32)
        seg(a0, a1, 3.48, FH, C('#a97cff', 1.4), th=0.08, off=outward * 0.17)
        return
    facade_windows(seg, solid, a0, a1, blind if skin != 'blind' else [(a0, a1)], entrance, cream, frame)
    seg(a0, a1, 3.38, FH, band, th=0.08, off=outward * 0.17)
    if skin == 'louver' and length >= 1.2:                        # sirip tegak di depan jendela
        fin = C('#cfc6b6')
        n = max(2, round(length / 0.55))
        for i in range(n + 1):
            u = a0 + 0.1 + (length - 0.2) * i / n
            seg(u - 0.035, u + 0.035, 0.1, FH - 0.04, fin, th=0.5, off=outward * 0.42)
        seg(a0, a1, FH - 0.08, FH - 0.02, fin, th=0.6, off=outward * 0.42)
    elif skin == 'perf' and length >= 1.2:                        # panel aluminium berlubang (kisi rapat) agak jauh dari kaca
        al = C('#c3c8d1')
        u = a0 + 0.12
        while u < a1 - 0.1:
            seg(u - 0.02, u + 0.02, 0.15, FH - 0.08, al, th=0.04, off=outward * 0.4)
            u += 0.3
        v = 0.15
        while v < FH - 0.1:
            seg(a0 + 0.1, a1 - 0.1, v - 0.02, v + 0.02, al, th=0.04, off=outward * 0.4)
            v += 0.3
        for u0, u1 in ((a0, a0 + 0.1), (a1 - 0.1, a1)):
            seg(u0, u1, 0, FH, al, th=0.5, off=outward * 0.3)


def facade_windows(seg, solid, a0, a1, blind, entrance, cream, frame):
    n = max(1, round((a1 - a0) / 3.0))
    w = (a1 - a0) / n
    for i in range(n):
        u0, u1 = a0 + i * w, a0 + (i + 1) * w
        mid = (u0 + u1) / 2
        if entrance and u1 > entrance[0] + 0.01 and u0 < entrance[1] - 0.01:
            for a, b in ((u0, min(u1, entrance[0])), (max(u0, entrance[1]), u1)):
                if b - a > 0.02:
                    seg(a, b, 0, FH, cream)
                    solid(a, b)
            seg(max(u0, entrance[0]), min(u1, entrance[1]), 2.7, FH, cream)
            continue
        solid(u0, u1)
        if any(a - 0.01 <= mid <= b + 0.01 for a, b in blind):
            seg(u0, u1, 0, FH, cream)
        else:
            g0, g1 = u0 + 0.28, u1 - 0.28
            seg(u0, g0, 0, FH, cream)
            seg(g1, u1, 0, FH, cream)
            seg(g0, g1, 0, 0.85, cream)
            seg(g0, g1, 2.75, FH, cream)
            seg(g0, g1, 0.85, 2.75, C(WARM_GLASS, alpha=0.3), 'Kaca', 0.04)
            for a, b, v0, v1 in ((g0, g0 + 0.06, 0.85, 2.75), (g1 - 0.06, g1, 0.85, 2.75), (mid - 0.025, mid + 0.025, 0.85, 2.75),
                                 (g0, g1, 0.85, 0.92), (g0, g1, 2.68, 2.75), (g0, g1, 2.15, 2.19)):
                seg(a, b, v0, v1, frame, th=0.16)


def parapet(path, axis, c, a0, a1, y, h=0.6):
    """Dinding pembatas di tepi atap / teras terbuka."""
    for v0, v1, m, th in ((0, h, C('#e6dfd2'), 0.3), (h, h + 0.1, C('#5b45a8'), 0.38)):
        if axis == 'x':
            box(path, a0 - 0.15, a1 + 0.15, y + v0, y + v1, c - th / 2, c + th / 2, m, 'Atap')
        else:
            box(path, c - th / 2, c + th / 2, y + v0, y + v1, a0 - 0.15, a1 + 0.15, m, 'Atap')


# ------------------------------------------------------------------ struktur
def structure():
    surf(-45, 45, -39, 36, 0.0)
    hole = (-SX, SX, ZB, HOLE_Z)
    for L in range(1, 5):
        y = LY[L - 1]
        P = f'Lantai {L}/Struktur Lt{L}'
        fp, up = foot(L), foot(L + 1)
        if L > 1:       # pelat lantai (bolong di tangga)
            for a0, a1, b0, b1 in cells(fp, [hole]):
                box(P, a0, a1, y - 0.24, y - 0.002, b0, b1, C('#bfb7aa'), 'Pelat')
                surf(a0, a1, b0, b1, y)
        else:
            for a0, a1, b0, b1 in fp:
                box(P, a0 - 0.15, a1 + 0.15, -0.2, -0.004, b0 - 0.15, b1 + 0.15, C('#9a948c'), 'Pelat')
        # atap datar di bagian lantai ini yang nggak ketutup lantai atasnya (teras / atap utama)
        top = ROOF if L == 4 else y + FH
        for a0, a1, b0, b1 in cells(fp, up):
            box('Atap', a0, a1, top - 0.24, top + (0.06 if L == 4 else 0.0), b0, b1, C('#8f8a90'), 'Atap')
        # dinding luar mengikuti tapak yang berliku; kulitnya ikut ruang di baliknya
        F = f'Lantai {L}/Fasad Lt{L}'
        for axis, c, a0, a1, out in outline(fp, up):
            mid = (a0 + a1) / 2
            ix, iz = (mid, c - out * 0.3) if axis == 'x' else (c - out * 0.3, mid)
            r = room_at(L, ix, iz)
            skin = 'dark' if (abs(ix) < SX and iz < CB) else (r['skin'] if r else 'window')
            ent = (-2.6, 2.6) if L == 1 and r and r['kind'] == 'lobby' and axis == 'x' and out > 0 else None
            facade(F, axis, c, a0, a1, y, out, skin='blind' if a1 - a0 < 1.6 and skin in ('window', 'louver', 'perf') else skin,
                   entrance=ent)
            if not inside(up, ix, iz):
                parapet('Atap', axis, c, a0, a1, top + (0.06 if L == 4 else 0.0), 0.85 if L == 4 else 0.55)
        # koridor
        K = f'Lantai {L}/Koridor Lt{L}'
        floor(K, X0, X1, CB, CF, y, 'stone', '#d3cab8', L)
        floor(f'Lantai {L}/Tangga Lt{L}', -SX, SX, HOLE_Z, CB, y, 'stone', '#c4bba9', L + 9)
        for x in (X0 + 0.2, X1 - 0.2):
            sign(K, f'LANTAI {L}', x, y + 2.95, (CB + CF) / 2, pi / 2 if x < 0 else -pi / 2, 1.8, bg='#33304a')
    # dinding pemisah antar ruang + dinding koridor & papan nama pintu
    for L in range(1, 5):
        y = LY[L - 1]
        for band in ('B', 'F'):
            rooms = sorted((r for r in ROOMS if r['L'] == L and r['band'] == band), key=lambda r: r['x0'])
            for a, b in zip(rooms, rooms[1:]):
                if abs(a['x1'] - b['x0']) > 0.01:
                    continue                      # sela = ruang tangga (dindingnya sendiri)
                x, P = a['x1'], f"Lantai {L}/{a['name']}"
                ids = (a['id'], b['id'])
                zlo, zhi = max(a['z0'], b['z0']), min(a['z1'], b['z1'])     # sisa yang menjorok = fasad luar
                if ids == ('musola', 'wudhu'):
                    wall(P, 'z', x, zlo, zhi, y, [(-16.0, -14.6)], swing=-1)
                elif ids == ('sekretaris', 'bos'):
                    wall(P, 'z', x, zlo, zhi, y, [(-5.8, -4.2)], color='#d9c3a5')
                elif 'lobby' in ids:
                    wall(P, 'z', x, zlo, zhi, y, [(-3.2, -1.6)], 'glass', swing=1 if x > 0 else -1)
                else:      # dinding kaca antar ruang kerja: kegiatan tiap ruang kelihatan
                    glass = a['wall'] == 'glass' and b['wall'] == 'glass' and 'pantry' not in (a['kind'], b['kind'])
                    wall(P, 'z', x, zlo, zhi, y, [], 'glass' if glass else 'solid')
        for r in (r for r in ROOMS if r['L'] == L and r['kind'] != 'lobby'):
            P = f"Lantai {L}/{r['name']}"
            c = CB if r['band'] == 'B' else CF
            swing = -1 if r['band'] == 'B' else 1
            gap = (r['door'] - r['dw'] / 2, r['door'] + r['dw'] / 2)
            wall(P, 'x', c, r['x0'], r['x1'], y, [gap], r['wall'], '#4a3a62' if r['kind'] == 'bioskop' else '#ece4d4', swing=swing)
            face, ry = (c + 0.1, 0.0) if r['band'] == 'B' else (c - 0.1, pi)
            label = r['name'].replace('R. ', '').upper()
            width = min(r['x1'] - r['x0'] - 0.4, 0.15 * len(label) + 0.35)
            xs = max(r['x0'] + width / 2 + 0.15, min(r['x1'] - width / 2 - 0.15, r['door']))
            sign(P, label, xs, y + 2.9, face, ry, width)


def stairs():
    wood, dark = C('#b07c50'), C('#33303c')
    for L in range(1, 5):
        y = LY[L - 1]
        P = f'Lantai {L}/Tangga Lt{L}'
        for s in (-1, 1):     # dinding ruang tangga
            wall(P, 'z', s * SX, ZB, CB, y)
        sign(P, 'TANGGA', 0, y + 2.95, CB - 0.05, 0, 1.4)
        if L < 4:
            for i in range(10):
                z1 = HOLE_Z - i * 0.5
                top = y + (i + 1) * 0.18
                box(P, -2.85, -0.1, top - 0.12, top, z1 - 0.52, z1, wood, 'Tangga')
                box(P, -2.85, -0.1, top - 0.18, top - 0.12, z1 - 0.06, z1, dark, 'Tangga')
                z0 = -21.0 + i * 0.5
                top = y + 1.8 + (i + 1) * 0.18
                box(P, 0.1, 2.85, top - 0.12, top, z0, z0 + 0.52, wood, 'Tangga')
                box(P, 0.1, 2.85, top - 0.18, top - 0.12, z0, z0 + 0.06, dark, 'Tangga')
            m = static(P, 'Tangga')
            for xx in (-2.8, -0.2):
                m.beam((xx, y - 0.1, HOLE_Z), (xx, y + 1.6, -21.0), 0.09, 0.09, dark, 4)
            for xx in (0.2, 2.8):
                m.beam((xx, y + 1.6, -21.0), (xx, y + 3.4, HOLE_Z), 0.09, 0.09, dark, 4)
            box(P, -2.93, 2.93, y + 1.66, y + 1.8, ZB + 0.15, -21.0, C('#c4bba9'), 'Tangga')
            surf(-SX, SX, ZB, -21.0, y + 1.8)
            W['ramps'].append(r3(-SX, -0.09, HOLE_Z, y, -21.0, y + 1.8))
            W['ramps'].append(r3(0.09, SX, -21.0, y + 1.8, HOLE_Z, y + 3.6))
            for xx, za, ya, zb, yb in ((-0.22, HOLE_Z, y + 1.0, -21.0, y + 2.8), (0.22, -21.0, y + 2.8, HOLE_Z, y + 4.6)):
                m.beam((xx, ya, za), (xx, yb, zb), 0.035, 0.035, C('#cdd2dc'), 6)     # pegangan
        else:                  # lantai teratas: pagar di atas lubang tangga sisi kiri
            box(P, -2.93, -0.09, y + 1.02, y + 1.1, HOLE_Z - 0.06, HOLE_Z + 0.02, C('#cdd2dc'), 'Tangga')
            box(P, -2.93, -0.09, y + 0.05, y + 1.0, HOLE_Z - 0.03, HOLE_Z - 0.01, C('#bfe6f5', alpha=0.2), 'Kaca')
            blk(-SX, -0.09, HOLE_Z - 0.08, HOLE_Z + 0.02, y, y + 1.1)
        plant(P, -2.5, y, CB - 0.45, 1.0, True)
    # dinding tengah pemisah dua lintasan, menerus sampai lantai atas
    for L in range(1, 5):
        h = FH if L < 4 else 1.1
        box(f'Lantai {L}/Tangga Lt{L}', -0.09, 0.09, LY[L - 1], LY[L - 1] + h, -21.0, HOLE_Z, C('#e1d8c6'), 'Tangga')
    blk(-0.09, 0.09, -21.0, HOLE_Z, 0, LY[3] + 1.1)
    # kolong lintasan kanan di Lt.1 ditutup lemari panel
    box('Lantai 1/Tangga Lt1', 0.09, 2.93, 0, 3.2, HOLE_Z - 0.1, HOLE_Z - 0.02, C('#a9835c'), 'Tangga')
    blk(0.09, SX, HOLE_Z - 0.12, HOLE_Z, 0, 3.2)
    for k in range(3):
        box('Lantai 1/Tangga Lt1', 0.55 + k * 0.8, 0.62 + k * 0.8, 1.0, 1.35, HOLE_Z - 0.02, HOLE_Z + 0.02, C('#c9a24a'), 'Tangga')


def ceilings():
    for L in range(1, 5):
        y = LY[L - 1]
        P = f'Plafon/Plafon Lt{L}'
        rects = [(r['x0'], r['x1'], r['z0'], r['z1'], r['kind'] == 'bioskop') for r in ROOMS if r['L'] == L]
        rects.append((X0, X1, CB, CF, False))
        rects.append((-SX, SX, ZB if L == 4 else HOLE_Z, CB, False))
        for x0, x1, z0, z1, dark in rects:
            box(P, x0, x1, y + CH, y + CH + 0.03, z0, z1, C('#2a2238' if dark else '#ece7dc'), 'Plafon')
            nx, nz = max(1, round((x1 - x0) / 3.6)), max(1, round((z1 - z0) / 4.0))
            for i in range(nx):
                for j in range(nz):
                    cx, cz = x0 + (x1 - x0) * (i + 0.5) / nx, z0 + (z1 - z0) * (j + 0.5) / nz
                    if dark:
                        box(P, cx - 0.07, cx + 0.07, y + CH - 0.02, y + CH, cz - 0.07, cz + 0.07, C('#b07bff', 1.6), 'Plafon')
                        continue
                    box(P, cx - 0.62, cx + 0.62, y + CH - 0.025, y + CH, cz - 0.34, cz + 0.34, C('#8c8894'), 'Plafon')
                    box(P, cx - 0.55, cx + 0.55, y + CH - 0.035, y + CH - 0.02, cz - 0.28, cz + 0.28, C('#fff4d8', 1.8), 'Plafon')


def cantilever():
    """Lantai 2 yang menjorok melewati lantai 1: tiang bulat di bawahnya + lampu sorot di plafon luar (seperti teras)."""
    P = 'Halaman'
    low, y = foot(1), LY[1] - 0.24
    m = static(P, 'Kanopi')
    for a0, a1, b0, b1 in cells(foot(2), low):
        ni, nj = max(1, round((a1 - a0) / 2.4)), max(1, round((b1 - b0) / 2.4))
        for i in range(ni):
            for j in range(nj):
                cx, cz = a0 + (a1 - a0) * (i + 0.5) / ni, b0 + (b1 - b0) * (j + 0.5) / nj
                m.box((cx, y - 0.012, cz), (0.34, 0.024, 0.34), C('#ffe2a8', 2.0), bev=0)
        # sisi yang nempel gedung → tiang di sisi seberangnya (hanya kalau jorokannya dalam)
        for axis, c, out, u0, u1, far in (('x', b0, -1, a0, a1, b1), ('x', b1, 1, a0, a1, b0),
                                          ('z', a0, -1, b0, b1, a1), ('z', a1, 1, b0, b1, a0)):
            px, pz = ((u0 + u1) / 2, c + out * 0.05) if axis == 'x' else (c + out * 0.05, (u0 + u1) / 2)
            if not inside(low, px, pz) or abs(far - c) < 2.0:
                continue
            inset = far + (0.35 if c > far else -0.35)
            n = max(1, int((u1 - u0) / 6.0))
            for k in range(n + 1):
                u = u0 + 0.35 + (u1 - u0 - 0.7) * k / n
                x, z = (u, inset) if axis == 'x' else (inset, u)
                if abs(x) < 2.4:
                    continue
                m.cyl((x, y / 2, z), 0.17, 0.17, y, C('#3d3a4a'), 10)
                m.cyl((x, 0.05, z), 0.26, 0.26, 0.1, C('#5b45a8'), 10)
                cir(x, z, 0.2, 0, y)


def bay():
    """Lobi kaca setengah lingkaran di depan pintu masuk (ganti kanopi kotak)."""
    P = 'Halaman/Lobi kaca'
    m = static(P, 'Lobi kaca')
    n, gap = 14, 0.42                       # celah pintu = sudut ±gap dari depan
    pts = [(BAY * cos(pi * i / n), BAY * sin(pi * i / n)) for i in range(n + 1)]
    fan = [(x, ZF + z) for x, z in pts]
    m.face([(x, 0.008, z) for x, z in reversed(fan)], C('#d8d0c0'))                     # lantai batu
    m.face([(x, 0.012, z) for x, z in reversed([(x * 0.6, ZF + (z - ZF) * 0.6) for x, z in fan])], C('#3a2f60'))
    ring = lambda r, yy: [(x * r / BAY, yy, ZF + (z - ZF) * r / BAY) for x, z in fan]
    m.hull([ring(BAY + 0.35, 3.05), ring(BAY + 0.35, 3.3)], C('#3d3a4a'))               # atap bundar
    m.hull([ring(BAY + 0.4, 2.98), ring(BAY + 0.4, 3.05)], C('#a97cff', 1.6), cap_bottom=False, cap_top=False)
    for i in range(n):
        (xa, za), (xb, zb) = fan[i], fan[i + 1]
        ang = pi * (i + 0.5) / n
        mx, mz = (xa + xb) / 2, (za + zb) / 2
        L_ = ((xb - xa) ** 2 + (zb - za) ** 2) ** 0.5
        ry = atan2(-(zb - za), xb - xa)
        m.box((xa, 1.5, za), (0.08, 3.0, 0.08), C('#2b3346'))
        if abs(ang - pi / 2) < gap:          # pintu geser terbuka
            continue
        m.box((mx, 1.55, mz), (L_ + 0.01, 2.9, 0.035), C('#ffd9a2', alpha=0.22), ry=ry, bev=0)
        m.box((mx, 0.06, mz), (L_, 0.12, 0.1), C('#2b3346'), ry=ry)
        oblk(mx, mz, L_ + 0.05, 0.12, ry, 0, 3.0)
    m.box((fan[-1][0], 1.5, fan[-1][1]), (0.08, 3.0, 0.08), C('#2b3346'))
    for k in range(6):                      # lampu sorot di plafon lobi kaca
        a = pi * (k + 0.5) / 6
        m.box((cos(a) * BAY * 0.62, 3.03, ZF + sin(a) * BAY * 0.62), (0.22, 0.02, 0.22), C('#fff1c4', 2.2), bev=0)
    text_obj('LOBI', 0, 3.17, ZF + BAY + 0.38, 0.2, 2.0, C('#f4eeff', 0.9), P, 'Tulisan lobi')


def roof():
    P = 'Atap'
    cream, cap = C('#e6dfd2'), C('#5b45a8')
    m = static(P, 'Atap')
    for x, z in ((-20, -20), (-17, -20), (-14, -20), (-20, -16), (-17, -16)):      # unit AC luar
        m.box((x, ROOF + 0.55, z), (2.0, 0.95, 1.3), C('#d5d8de'), bev=0.08)
        for s in (-0.45, 0.45):
            m.cyl((x + s, ROOF + 1.06, z), 0.38, 0.38, 0.08, C('#3a3e4a'), 10)
    for x in (13.0, 17.6):                                                          # toren air
        for dx, dz in ((-0.8, -0.8), (0.8, -0.8), (-0.8, 0.8), (0.8, 0.8)):
            m.box((x + dx, ROOF + 0.6, -19 + dz), (0.14, 1.1, 0.14), C('#4a4552'))
        m.cyl((x, ROOF + 2.1, -19), 1.35, 1.35, 1.9, C('#e0913f'), 12)
        m.cyl((x, ROOF + 3.2, -19), 1.38, 0.35, 0.35, C('#c87a2c'), 12)
    for row in range(3):                                                            # panel surya
        for k in range(9):
            x, z = -8.5 + k * 2.3, -8.5 + row * 2.6
            m.box((x, ROOF + 0.55, z), (2.05, 0.08, 1.35), C('#23386e'), rx=0.38, bev=0)
            m.box((x, ROOF + 0.575, z), (0.04, 0.085, 1.37), C('#9fb4e0'), rx=0.38, bev=0)
            m.box((x, ROOF + 0.28, z - 0.35), (0.08, 0.5, 0.08), C('#8b909c'))
    m.box((0, ROOF + 1.15, -19.5), (5.2, 2.2, 6.0), cream, bev=0.1)                  # kepala ruang tangga
    m.box((0, ROOF + 2.35, -19.5), (5.6, 0.22, 6.4), cap, bev=0.05)
    m.cyl((5.2, ROOF + 2.0, -22), 0.05, 0.03, 4.0, C('#9a9fac'), 6)
    for k in range(3):
        m.box((5.2, ROOF + 2.6 + k * 0.5, -22), (1.0 - k * 0.25, 0.04, 0.04), C('#9a9fac'))
    # papan nama gedung di atas ruang Bos yang menjorok paling depan
    bos = next(r for r in ROOMS if r['id'] == 'bos')
    zf, cx = bos['z1'], (bos['x0'] + bos['x1']) / 2
    box(P, cx - 6.4, cx + 6.4, ROOF + 0.3, ROOF + 2.55, zf + 0.22, zf + 0.44, C('#221d33'), 'Atap')
    box(P, cx - 6.4, cx + 6.4, ROOF + 0.25, ROOF + 0.33, zf + 0.24, zf + 0.48, C('#a97cff', 1.6), 'Atap')
    for s in (-4.5, 4.5):
        m.box((cx + s, ROOF + 0.4, zf - 0.1), (0.14, 0.7, 0.6), C('#3d3a4a'))
    text_obj('ZAA OFFICE', cx + 1.1, ROOF + 1.42, zf + 0.49, 1.25, 9.0, C('#f6f0ff', 1.2), P, 'Tulisan atap', depth=0.04)
    logo('Logo atap', cx - 4.9, ROOF + 1.42, zf + 0.47, 1.8, P)
    # tulisan tegak di panel gelap studio (dilihat dari halaman)
    st = next(r for r in ROOMS if r['id'] == 'studio')
    text_obj('STUDIO', (st['x0'] + st['x1']) / 2, LY[2] + 2.45, st['z1'] + 0.2, 0.5, 4.5, C('#ffcf8a', 1.3), P, 'Tulisan studio', depth=0.03)


_logo_mat = None


def logo(name, x, y, z, s, path, ry=0.0):
    global _logo_mat
    file = os.path.join(ROOT, 'docs', 'assets', 'logo.png')
    if not os.path.exists(file):
        return
    if _logo_mat is None:
        img = bpy.data.images.load(file, check_existing=True)
        img.pack()
        _logo_mat = bpy.data.materials.new('zaa_logo')
        _logo_mat.use_nodes = True
        nt = _logo_mat.node_tree
        b = nt.nodes['Principled BSDF']
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = img
        for out, sock in (('Color', 'Base Color'), ('Color', 'Emission Color'), ('Alpha', 'Alpha')):
            nt.links.new(t.outputs[out], b.inputs[sock])
        b.inputs['Emission Strength'].default_value = 0.8
    pts = []
    for a, b_ in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        dx, dz = rot(a * s / 2, 0, ry)
        pts.append(tuple(B3(x + dx, y + b_ * s / 2, z + dz)))
    me = bpy.data.meshes.new(name)
    me.from_pydata(pts, [], [[0, 1, 2, 3]])
    uv = me.uv_layers.new()
    for i, c in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        uv.data[i].uv = c
    me.materials.append(_logo_mat)
    coll(path).objects.link(bpy.data.objects.new(name, me))


# ------------------------------------------------------------------ isi tiap jenis ruangan
def fill_bilik(r, P, y, staff_ids):
    name, panel, carpet = TEAMS[r['team']]
    x0, x1, z0 = r['x0'], r['x1'], r['z0']
    floor(P, x0, x1, z0, r['z1'], y, 'carpet', carpet, int(x0 * 7))
    cx = (x0 + x1) / 2 + 0.35
    cols = r['n'] // 2
    back = r['band'] == 'B'
    rows = (z0 + 2.3, z0 + 6.0) if back else (z0 + 2.9, z0 + 6.6)
    mons = 3 if r['team'] == 'trd' else 2
    base = list(TEAMS).index(r['team']) * 8
    k = 0
    for z in rows:
        for c in range(cols):
            x = cx + (c - (cols - 1) / 2) * 2.5
            spot = desk(P, x, y, z, 0.0, base + k, mons)
            if k < len(staff_ids):
                SPOTS[staff_ids[k]] = spot
            for s in (-1, 1):
                box(P, x + s * 1.2 - 0.03, x + s * 1.2 + 0.03, y, y + 1.3, z - 0.55, z + 0.75, C(panel), 'Sekat', solid=True)
            k += 1
        box(P, cx - cols * 1.25 + 0.02, cx + cols * 1.25 - 0.02, y, y + 1.3, z - 0.6, z - 0.54, C(panel), 'Sekat', solid=True)
    zc = (z0 + r['z1']) / 2
    # dinding kanan: papan nama tim (+ layar harga untuk trading); dinding kiri: papan tulis & gabus
    sign(P, name.upper(), x1 - 0.12, y + 2.72, zc, -pi / 2, 0.22 * len(name) + 0.8, h=0.5, bg='#1f1b30', glow=panel)
    if r['team'] == 'trd':
        wall_tv(P, x1 - 0.14, y + 1.65, zc, -pi / 2, 3.6, 1.15, 'trade')
        for k2, zz in enumerate((z0 + 0.8, z0 + 1.85)):
            box(P, x1 - 1.0, x1 - 0.2, y, y + 2.1, zz - 0.45, zz + 0.45, C('#1d1b24'), 'Perabot', solid=True)
            for j in range(9):
                box(P, x1 - 1.02, x1 - 1.0, y + 0.2 + j * 0.2, y + 0.24 + j * 0.2, zz - 0.35, zz + 0.35,
                    C('#4fe08a' if (j + k2) % 3 else '#4fd8ff', 1.8), 'Perabot')
    item(('Papan tulis', r['id']), kit.m_whiteboard(int(x0) % 20 + 3, 2.2, 1.2), x0 + 0.12, y + 1.65, zc + 1.3, pi / 2, P)
    item(('Papan gabus', r['id']), kit.m_cork(int(x1) % 20 + 3, 1.4, 0.95), x0 + 0.12, y + 1.65, zc - 1.2, pi / 2, P)
    item(('Jam',), kit.m_clock, x0 + 0.11, y + 2.7, zc, pi / 2, P)
    far = r['z1'] - 0.55 if not back else z0 + 0.55
    plant(P, x0 + 0.55, y, far, 1.4)
    plant(P, x1 - 0.55, y, far, 1.4, True)
    nz = r['z1'] - 0.75 if back else z0 + 0.75
    px = x1 - (2.3 if r['team'] == 'trd' else 1.5)
    item(('Printer',), kit.m_printer, px, y, nz, pi if back else 0, P)
    oblk(px, nz, 0.75, 0.55, 0, y, y + 1.1)
    item(('Tempat sampah',), kit.m_bin, x1 - 0.4, y, r['z1'] - 2.0 if back else z0 + 2.9, 0, P)


def fill_manager(r, P, y, staff_ids):
    name, panel, carpet = TEAMS[r['team']]
    x0, x1, z0 = r['x0'], r['x1'], r['z0']
    cx = (x0 + x1) / 2
    floor(P, x0, x1, z0, r['z1'], y, 'wood', '#8a5a3a', int(x0 * 3))
    box(P, cx - 1.8, cx + 1.8, y + 0.006, y + 0.012, z0 + 1.2, z0 + 4.8, C(shade(panel, 0.15)), 'Lantai')
    spot = desk(P, cx, y, z0 + 3.3, pi, int(abs(x0)) % 10, 2, '#7a4f33', chair_kind='office', w=2.3, fab=panel)
    for sid in staff_ids:
        SPOTS[sid] = spot
    box(P, cx - 1.15, cx + 1.15, y + 0.08, y + 0.72, z0 + 3.72, z0 + 3.76, C('#6a4430'), 'Perabot')
    for s in (-1, 1):
        chair(P, cx + s * 0.7, y, z0 + 4.55, pi, panel)
        act('lapor', f'Diskusi sama manajer {name}', r['L'], cx + s * 0.7, y, z0 + 4.55, pi, 'meet', (cx + s * 0.7, z0 + 5.25), group=r['team'])
    sofa(P, x0 + 0.65, y, z0 + 7.2, -pi / 2, 2.4, panel, 2)
    table(P, x0 + 1.85, y, z0 + 7.2, 0.7, 1.2, 0.42, '#e9e3d8')
    shelf(P, x1 - 0.32, y, z0 + 2.6, -pi / 2, 2.0, 2.1)
    shelf(P, x1 - 0.32, y, z0 + 4.8, -pi / 2, 1.6, 2.1)
    wall_tv(P, x0 + 0.13, y + 1.7, z0 + 3.2, pi / 2, 1.9, 1.05)
    sign(P, name.upper(), x0 + 0.12, y + 2.65, z0 + 3.2, pi / 2, 0.19 * len(name) + 0.6, glow=panel)
    item(('Lukisan', r['id']), kit.m_frame(1.2, 0.85, [C(panel), C('#e0ac3f'), C('#3fbfb0')]), x0 + 0.1, y + 1.75, z0 + 7.2, pi / 2, P)
    plant(P, x1 - 0.55, y, z0 + 0.6, 1.5, True)
    plant(P, x0 + 0.55, y, z0 + 0.6, 1.2)
    item(('AC',), kit.m_aircon, x1 - 0.2, y + 2.85, z0 + 7.6, -pi / 2, P)
    mini_golf(P, y, x0 + 2.6, x1 - 0.55, z0 + 5.7, r['z1'] - 0.75, int(abs(x0)))


def mini_golf(P, y, x0, x1, z0, z1, seed):
    """Lapangan putting mini (fasilitas manajer): rumput sintetis, lubang + bendera, bola, stik."""
    rn = random.Random(seed)
    m = static(P, 'Perabot')
    m.box(((x0 + x1) / 2, y + 0.012, (z0 + z1) / 2), (x1 - x0, 0.024, z1 - z0), C('#2f6b3a'), bev=0)
    m.box(((x0 + x1) / 2, y + 0.03, (z0 + z1) / 2), (x1 - x0 - 0.16, 0.02, z1 - z0 - 0.16), C('#4fae4f'), bev=0)
    long_x = x1 - x0 >= z1 - z0
    holes = [(x1 - 0.55, (z0 + z1) / 2)] if long_x else [((x0 + x1) / 2, z0 + 0.55)]
    if max(x1 - x0, z1 - z0) > 7:
        holes.append((x0 + (x1 - x0) * 0.42, z1 - 0.5) if long_x else (x0 + 0.5, z0 + (z1 - z0) * 0.55))
    tee = (x0 + 0.5, (z0 + z1) / 2) if long_x else ((x0 + x1) / 2, z1 - 0.5)
    m.box((tee[0], y + 0.045, tee[1]), (0.5, 0.01, 0.5), C('#8fd47a'), bev=0)
    for k, (hx, hz) in enumerate(holes):
        m.cyl((hx, y + 0.041, hz), 0.08, 0.08, 0.004, C('#101010'), 10)
        m.cyl((hx, y + 0.65, hz), 0.012, 0.012, 1.25, C('#e9e6df'), 5)
        m.face([(hx, y + 1.25, hz), (hx + 0.34, y + 1.16, hz), (hx, y + 1.06, hz)], C('#e0302f' if k == 0 else '#f5c451'))
        m.face([(hx, y + 1.06, hz), (hx + 0.34, y + 1.16, hz), (hx, y + 1.25, hz)], C('#e0302f' if k == 0 else '#f5c451'))
    if max(x1 - x0, z1 - z0) > 6:                                      # gundukan kecil di tengah
        m.blob(((x0 + x1) / 2, y + 0.03, (z0 + z1) / 2), (0.55, 0.07, 0.45), C('#58b856'), 0.05, 1, seed)
    for k in range(4):
        m.blob((rn.uniform(x0 + 0.4, x1 - 0.4), y + 0.075, rn.uniform(z0 + 0.3, z1 - 0.3)), (0.025,) * 3, C('#f6f4ee'), 0, 0)
    px_, pz_ = (x0 + 0.12, z0 + 0.25)
    m.beam((px_ + 0.3, y + 0.05, pz_ + 0.1), (px_, y + 0.92, pz_), 0.012, 0.012, C('#9a9fac'), 5)
    m.box((px_ + 0.33, y + 0.05, pz_ + 0.1), (0.11, 0.04, 0.03), C('#3a3e4a'))
    m.blob((px_, y + 0.93, pz_), (0.025, 0.06, 0.025), C('#1d1c24'), 0, 0)


def fill_meeting(r, P, y, staff_ids):
    name, panel, carpet = TEAMS[r['team']]
    x0, x1, z0, z1 = r['x0'], r['x1'], r['z0'], r['z1']
    floor(P, x0, x1, z0, z1, y, 'carpet', carpet, int(x0 * 5))
    length = 5.0
    if r['band'] == 'B':       # meja memanjang ke dalam, TV di dinding belakang
        cx, cz, ry = (x0 + x1) / 2, z0 + 4.9, 0.0
        tv = (cx, y + 1.9, z0 + 0.22, 0.0)
        board = (x1 - 0.12, y + 1.6, cz, -pi / 2)
    else:                      # ruang depan: meja melintang, TV di dinding kiri
        cx, cz, ry = (x0 + x1) / 2 + 0.4, z0 + 5.4, pi / 2
        tv = (x0 + 0.22, y + 1.9, cz, pi / 2)
        board = (x1 - 0.12, y + 1.6, cz + 2.4, -pi / 2)

    def at(lx, lz):
        dx, dz = rot(lx, lz, ry)
        return cx + dx, cz + dz
    table(P, cx, y, cz, 1.5, length, 0.76, '#a9734a', '#3a3640', ry)
    for k in range(4):
        for s in (-1, 1):
            x, z = at(s * 1.15, -length / 2 + 0.65 + k * (length - 1.3) / 3)
            chair(P, x, y, z, ry - s * pi / 2, panel)
            act('meeting', f'Meeting {name}', r['L'], x, y, z, ry - s * pi / 2, 'meet',
                at(s * 1.75, -length / 2 + 0.65 + k * (length - 1.3) / 3), group=r['team'])
    hx, hz = at(0, -length / 2 - 0.55)
    chair(P, hx, y, hz, ry, '#2f2c38', 1.1)
    for sid in staff_ids:                     # manajer tim tanpa ruang sendiri duduk di kepala meja
        SPOTS[sid] = (hx, y, hz, ry, True)
    if not staff_ids:
        act('pimpin', f'Mimpin meeting {name}', r['L'], hx, y, hz, ry, 'meet', at(0, -length / 2 - 1.15), group=r['team'])
    for k in range(6):
        x, z = at((-1) ** k * 0.4, -1.8 + k * 0.72)
        item(('Kertas', k % 5), kit.m_papers(k % 5), x, y + 0.76, z, ry + k, P)
        mug(P, x + 0.2, y + 0.76, z + 0.15, k)
    static(P, 'Perabot').cyl((cx, y + 0.89, cz), 0.07, 0.05, 0.26, C('#7cc9ee', alpha=0.7), 8)
    wall_tv(P, tv[0], tv[1], tv[2], tv[3], 2.8, 1.45)
    sign(P, name.upper(), tv[0], y + 2.92, tv[2], tv[3], 0.17 * len(name) + 0.6, h=0.28, glow=panel)
    item(('Papan tulis', r['id']), kit.m_whiteboard(len(r['id']) + int(abs(x0)) % 7, 2.4, 1.25), board[0], board[1], board[2], board[3], P)
    plant(P, x1 - 0.55, y, z0 + 0.6, 1.4)
    if r['band'] == 'F':
        plant(P, x0 + 0.55, y, z1 - 0.55, 1.4, True)


def pantry_set(P, y, xw, s, z_from, length):
    """Dapur kecil menempel dinding tegak di x = xw; s = arah ke dalam ruang (+1/−1)."""
    face = pi / 2 if s > 0 else -pi / 2
    cab, top = C('#6f6a86'), C('#e9e3d8')
    x_a, x_b = sorted((xw + s * 0.08, xw + s * 0.72))
    box(P, x_a, x_b, y, y + 0.88, z_from, z_from + length, cab, 'Perabot', 0.02, solid=True)
    box(P, x_a - 0.03, x_b + 0.03, y + 0.88, y + 0.94, z_from - 0.03, z_from + length + 0.03, top, 'Perabot', 0.01)
    ua, ub = sorted((xw + s * 0.08, xw + s * 0.44))
    box(P, ua, ub, y + 1.75, y + 2.45, z_from, z_from + length - 1.2, cab, 'Perabot', 0.02)
    for k in range(int(length / 0.7)):
        z = z_from + 0.35 + k * 0.7
        box(P, xw + s * 0.73 - 0.01, xw + s * 0.73 + 0.01, y + 0.55, y + 0.75, z - 0.015, z + 0.015, C('#cdd2dc'), 'Perabot')
    xm = xw + s * 0.4
    box(P, xm - 0.22, xm + 0.22, y + 0.945, y + 0.96, z_from + 0.5, z_from + 1.2, C('#8b909c'), 'Perabot')      # bak cuci
    bx(P, (xw + s * 0.2, y + 1.12, z_from + 0.85), (0.05, 0.34, 0.05), C('#cdd2dc'))
    bx(P, (xm, y + 1.18, z_from + 1.85), (0.36, 0.46, 0.4), C('#2b2935'))                                        # mesin kopi
    bx(P, (xm + s * 0.19, y + 1.28, z_from + 1.85), (0.02, 0.07, 0.18), C('#4fe0a0', 1.5))
    bx(P, (xm, y + 1.11, z_from + 2.75), (0.42, 0.32, 0.6), C('#d5d8de'))                                        # microwave
    bx(P, (xm + s * 0.215, y + 1.11, z_from + 2.65), (0.015, 0.22, 0.34), C('#1d1c24'))
    for k in range(4):
        mug(P, xm, y + 0.94, z_from + 3.35 + k * 0.17, k)
    fz = z_from + length + 0.55
    fa, fb = sorted((xw + s * 0.08, xw + s * 0.8))
    box(P, fa, fb, y, y + 1.95, fz - 0.42, fz + 0.42, C('#e4e7ec'), 'Perabot', 0.04, solid=True)
    bx(P, (xw + s * 0.82, y + 1.25, fz - 0.28), (0.03, 0.55, 0.04), C('#8b909c'))
    item(('Dispenser',), kit.m_cooler, xw + s * 0.4, y, z_from - 0.5, face, P)
    cir(xw + s * 0.4, z_from - 0.5, 0.24, y, y + 1.5)


def fill_pantry(r, P, y):
    x0, x1, z0, z1 = r['x0'], r['x1'], r['z0'], r['z1']
    floor(P, x0, x1, z0, z1, y, 'tile', '#dfe4e2', int(x0))
    pantry_set(P, y, x1 - 0.1, -1, z0 + 2.2, 5.0)
    for dz_ in (1.85, 3.5):
        act('kopi', 'Bikin kopi', r['L'], x1 - 1.3, y, z0 + 2.2 + dz_, pi / 2, 'make')
    n = 2 if x1 - x0 < 11 else 3
    for k in range(n):
        tx = x0 + 1.9 + k * 3.0
        if tx > x1 - 3.0:
            break
        tz = z0 + (7.3 if k % 2 else 4.8)
        round_table(P, tx, y, tz)
        for dx, dz in ((-0.9, 0), (0.9, 0), (0, -0.9), (0, 0.9)):
            stool(P, tx + dx, y, tz + dz)
            act('pantry', 'Ngemil di pantry', r['L'], tx + dx, y, tz + dz, atan2(-dx, -dz), 'drink', (tx + dx * 1.6, tz + dz * 1.6), hip=0.57)
        mug(P, tx + 0.15, y + 0.78, tz - 0.1, k)
    plant(P, x0 + 0.55, y, z1 - 0.55, 1.4)
    item(('Tempat sampah',), kit.m_bin, x1 - 0.45, y, z0 + 0.6, 0, P)
    item(('Papan gabus', r['id']), kit.m_cork(r['L'] + 11, 1.4, 0.9), x0 + 0.12, y + 1.65, z0 + 6.0, pi / 2, P)


def m_billiard(m):
    wood, felt = C('#6e4430'), C('#2f8a57')
    for a in (-1, 1):
        for b in (-1, 1):
            m.beam((a * 1.18, 0, b * 0.58), (a * 1.14, 0.68, b * 0.55), 0.07, 0.1, wood, 6)
    m.box((0, 0.74, 0), (2.8, 0.2, 1.55), wood, bev=0.05)
    m.box((0, 0.85, 0), (2.52, 0.03, 1.27), felt, bev=0)
    for s in (-1, 1):
        m.box((0, 0.875, s * 0.69), (2.62, 0.07, 0.12), wood, bev=0.02)
        m.box((s * 1.32, 0.875, 0), (0.13, 0.07, 1.4), wood, bev=0.02)
    for px in (-1.24, 0, 1.24):
        for pz in (-0.62, 0.62):
            m.cyl((px, 0.868, pz), 0.085, 0.085, 0.012, C('#0f0e12'), 8)
    cols = ['#e0b02f', '#2f5fb0', '#c0322f', '#6a3a9a', '#e06a2f', '#1f6b45', '#7a1f2f', '#17151b']
    k = 0
    for row in range(3):
        for i in range(row + 1):
            m.blob((0.55 + row * 0.095, 0.91, (i - row / 2) * 0.105), (0.048,) * 3, C(cols[k % 8]), 0, 1)
            k += 1
    m.blob((-0.65, 0.91, 0.1), (0.048,) * 3, C('#f4f1ea'), 0, 1)
    m.beam((-1.55, 0.96, 0.32), (-0.75, 0.925, 0.13), 0.022, 0.009, C('#d7ab76'), 6)


def fill_billiard(r, P, y):
    x0, x1, z0, z1 = r['x0'], r['x1'], r['z0'], r['z1']
    floor(P, x0, x1, z0, z1, y, 'wood', '#6e4a38', 21)
    n = 0
    for tx in (x0 + 5.0, x0 + 12.0):
        for tz in (z0 + 2.9, z0 + 7.5):
            box(P, tx - 2.1, tx + 2.1, y + 0.006, y + 0.012, tz - 1.45, tz + 1.45, C('#33544a'), 'Lantai')
            item(('Meja billiard',), m_billiard, tx, y, tz, 0, P)
            oblk(tx, tz, 2.8, 1.55, 0, y, y + 0.95)
            for s_ in (-1, 1):
                act('billiard', 'Main billiard', r['L'], tx + s_ * 1.85, y, tz, -s_ * pi / 2, 'cue', group=f'meja{n}')
            bx(P, (tx, y + 2.35, tz), (1.9, 0.12, 0.36), C('#1d1c24'))
            bx(P, (tx, y + 2.28, tz), (1.7, 0.03, 0.26), C('#ffd38a', 1.8))
            for s in (-0.8, 0.8):
                static(P, 'Perabot').cyl((tx + s, y + 2.86, tz), 0.012, 0.012, 0.92, C('#9a9fac'), 5)
            n += 1
    W['meja_billiard'] = n
    for zz in (z0 + 2.4, z0 + 7.8):       # rak stik
        bx(P, (x1 - 0.18, y + 1.15, zz), (0.1, 1.7, 1.3), C('#6e4430'))
        for k in range(6):
            static(P, 'Perabot').beam((x1 - 0.3, y + 0.35, zz - 0.5 + k * 0.2), (x1 - 0.28, y + 1.9, zz - 0.5 + k * 0.2), 0.025, 0.01,
                                      C('#d7ab76'), 5)
    sofa(P, x1 - 0.75, y, z0 + 5.1, pi / 2, 3.0, '#33303c', 3)
    sign(P, 'BILLIARD', (x0 + x1) / 2, y + 2.8, z0 + 0.22, 0, 2.6, h=0.5, bg='#1d1a28', glow='#f5c451')
    item(('Dispenser',), kit.m_cooler, x1 - 0.55, y, z1 - 0.7, -pi / 2, P)
    cir(x1 - 0.55, z1 - 0.7, 0.24, y, y + 1.5)
    plant(P, x1 - 0.65, y, z0 + 0.6, 1.4)
    plant(P, x0 + 0.6, y, z0 + 0.6, 1.4, True)


def m_cine_seat(m):
    red, dk = C('#a82a3c'), C('#25202e')
    m.box((0, 0.24, 0.0), (0.62, 0.3, 0.5), dk, bev=0.04)
    m.box((0, 0.44, -0.02), (0.58, 0.14, 0.5), red, bev=0.05)
    m.box((0, 0.78, 0.27), (0.62, 0.7, 0.17), red, rx=0.12, bev=0.07)
    for s in (-1, 1):
        m.box((s * 0.35, 0.56, 0.02), (0.09, 0.2, 0.52), dk, bev=0.03)


def fill_bioskop(r, P, y):
    x0, x1, z0, z1 = r['x0'], r['x1'], r['z0'], r['z1']
    cx = (x0 + x1) / 2
    floor(P, x0, x1, z0, z1, y, 'carpet', '#3a2a50', 31)
    liner = C('#2e2142')
    box(P, x0 + 0.08, x1 - 0.16, y, y + CH, z0 + 0.15, z0 + 0.19, liner, 'Dinding')
    for xa in (x0 + 0.08, x1 - 0.2):
        box(P, xa, xa + 0.04, y, y + CH, z0 + 0.19, z1 - 0.08, liner, 'Dinding')
        for k in range(4):
            z = z0 + 2.0 + k * 2.3
            box(P, xa - 0.02, xa + 0.06, y + 1.7, y + 2.15, z - 0.07, z + 0.07, C('#b07bff', 1.7), 'Dinding')
    bx(P, (cx, y + 1.9, z0 + 0.24), (11.2, 2.5, 0.08), C('#121118'))
    quad_screen(P, cx, y + 1.9, z0 + 0.29, 0.0, 10.8, 2.2, 'cinema')
    for s in (-1, 1):
        box(P, cx + s * 6.4 - 0.4, cx + s * 6.4 + 0.4, y, y + 2.5, z0 + 0.22, z0 + 0.75, C('#18151f'), 'Perabot', 0.04, solid=True)
    seats = {-1: 0, 1: 0}
    for row in range(6):                       # 6 baris × (5 kiri + 5 kanan) = 60 kursi
        z = z0 + 3.3 + row * 1.15
        h = row * 0.16
        if h:
            box(P, cx - 4.9, cx + 4.9, y, y + h, z - 0.55, z + 0.6, C('#33254a'), 'Lantai', solid=True)
            surf(cx - 4.9, cx + 4.9, z - 0.55, z + 0.6, y + h)
            box(P, cx - 0.5, cx + 0.5, y + h - 0.02, y + h + 0.008, z - 0.55, z - 0.5, C('#ffd38a', 1.6), 'Lantai')
        for side in (-1, 1):
            for k in range(5):
                x = cx + side * (0.9 + k * 0.78)
                item(('Kursi bioskop',), m_cine_seat, x, y + h, z, 0, P)
                oblk(x, z + 0.04, 0.78, 0.5, 0, y + h, y + h + 1.1)
                act('bioskop', 'Nonton di bioskop', r['L'], x, y + h, z + 0.02, pi, 'relax', (cx + side * 5.45, z - 0.55),
                    via=[(cx + side * 4.7, y + h, z - 0.55), (x, y + h, z - 0.55)], hip=0.55)
                seats[side] += 1
    W['kursi_bioskop'] = {'kiri': seats[-1], 'kanan': seats[1]}
    bx(P, (cx, y + 3.05, z1 - 0.7), (0.5, 0.28, 0.62), C('#1d1b24'))
    bx(P, (cx, y + 3.05, z1 - 1.02), (0.14, 0.14, 0.03), C('#bfe6ff', 2.5))
    box(P, x1 - 2.4, x1 - 0.7, y, y + 1.0, z1 - 1.6, z1 - 0.9, C('#7a2438'), 'Perabot', 0.04, solid=True)          # popcorn
    box(P, x1 - 2.45, x1 - 0.65, y + 1.0, y + 1.06, z1 - 1.65, z1 - 0.85, C('#e9e3d8'), 'Perabot', 0.02)
    box(P, x1 - 2.1, x1 - 1.5, y + 1.06, y + 1.66, z1 - 1.5, z1 - 1.0, C('#ffe9a8', alpha=0.5), 'Kaca')
    static(P, 'Perabot').blob((x1 - 1.8, y + 1.2, z1 - 1.25), (0.24, 0.14, 0.2), C('#f6d66a'), 0.25, 1, 5)
    sign(P, 'NOW SHOWING', x0 + 0.24, y + 2.4, z0 + 5.0, pi / 2, 2.4, bg='#18121f', glow='#ff5a6a')


def fill_bos(r, P, y, staff_ids):
    x0, x1, z0, z1 = r['x0'], r['x1'], r['z0'], r['z1']
    floor(P, x0, x1, z0, z1, y, 'wood', '#7a4a30', 41)
    dx_, dz_ = x1 - 4.0, z0 + 5.2
    box(P, dx_ - 2.2, dx_ + 1.8, y + 0.006, y + 0.012, dz_ - 2.4, dz_ + 2.4, C('#7a2a3a'), 'Lantai')
    spot = desk(P, dx_, y, dz_, pi / 2, 3, 2, '#4a2c1e', chair_kind='office', w=2.8, fab='#201d27')
    for sid in staff_ids:
        SPOTS[sid] = spot
    box(P, dx_ - 0.46, dx_ - 0.42, y + 0.08, y + 0.72, dz_ - 1.4, dz_ + 1.4, C('#3a2218'), 'Perabot')
    for s in (-0.8, 0.8):
        chair(P, dx_ - 1.5, y, dz_ + s, pi / 2, '#5a3a2a')
        act('lapor_bos', 'Lapor ke Bos', r['L'], dx_ - 1.5, y, dz_ + s, pi / 2, 'meet', (dx_ - 2.2, dz_ + s))
    for off in (-0.907, 0.0, 0.907):
        act('tamu', 'Ngobrol di ruang Bos', r['L'], x0 + 4.5 + off, y, z0 + 8.22, pi, 'relax', (x0 + 4.5 + off, z0 + 7.35), hip=0.58)
        act('tamu', 'Ngobrol di ruang Bos', r['L'], x0 + 4.5 + off, y, z0 + 4.28, 0.0, 'relax', (x0 + 4.5 + off, z0 + 5.15), hip=0.58)
    box(P, x0 + 1.6, x0 + 7.4, y + 0.006, y + 0.012, z0 + 3.6, z0 + 8.8, C('#37405e'), 'Lantai')    # ruang tamu
    sofa(P, x0 + 4.5, y, z0 + 8.3, 0.0, 3.2, '#3a2a24', 3)
    sofa(P, x0 + 4.5, y, z0 + 4.2, pi, 3.2, '#3a2a24', 3)
    table(P, x0 + 4.5, y, z0 + 6.25, 2.0, 1.0, 0.42, '#e9e3d8')
    plant(P, x0 + 7.9, y, z1 - 0.6, 1.5)
    wall_tv(P, x1 - 0.22, y + 1.9, dz_, -pi / 2, 3.0, 1.5)
    sign(P, 'ZAA OFFICE', x1 - 0.22, y + 3.0, dz_, -pi / 2, 2.4, h=0.3, bg='#1d1a28')
    logo('Logo ruang Bos', x0 + 0.09, y + 1.95, z0 + 3.0, 1.5, P, pi / 2)
    for k in range(3):
        shelf(P, x0 + 10.0 + k * 2.1, y, z0 + 0.32, 0.0, 1.9, 2.2)
    for k in range(7):
        static(P, 'Perabot').cyl((x0 + 9.5 + k * 0.9, y + 2.35, z0 + 0.35), 0.09, 0.14, 0.28, C('#d4a73a', metal=0.6), 7)
    plant(P, x1 - 0.6, y, z0 + 0.7, 1.7, True)
    plant(P, x1 - 0.6, y, z1 - 0.6, 1.7)
    item(('AC',), kit.m_aircon, x0 + 4.5, y + 2.9, z0 + 0.2, 0, P)
    if z1 - z0 > 12:                         # bagian yang menjorok: lapangan mini golf menghadap kaca
        mini_golf(P, y, x0 + 2.6, x1 - 1.6, z0 + 9.9, z1 - 1.2, 99)


def fill_server(r, P, y):
    x0, x1, z0, z1 = r['x0'], r['x1'], r['z0'], r['z1']
    floor(P, x0, x1, z0, z1, y, 'tile', '#9aa0ab', 131)
    m = static(P, 'Perabot')
    rn = random.Random(17)
    leds = ['#4fe08a', '#4fd8ff', '#4fe08a', '#ffb347', '#4fd8ff']
    rows = ((x0 + 2.45, 1), (x1 - 1.45, -1))          # (x tengah baris, arah muka rak)
    zr0, zr1 = z0 + 1.0, z0 + 8.2
    for rx, face in rows:
        n = int((zr1 - zr0) / 0.66)
        for k in range(n):
            z = zr0 + 0.33 + k * 0.66
            m.box((rx, y + 1.05, z), (0.8, 2.1, 0.62), C('#17161d'), bev=0.02)
            fx = rx + face * 0.405
            m.box((fx, y + 1.05, z), (0.01, 1.95, 0.5), C('#24232c'), bev=0)
            for j in range(9):                             # unit server + lampu kedip
                yy = y + 0.25 + j * 0.2
                m.box((fx + face * 0.006, yy, z), (0.008, 0.012, 0.46), C('#3a3846'), bev=0)
                for q in range(rn.randint(1, 4)):
                    m.box((fx + face * 0.012, yy + 0.06, z - 0.18 + q * 0.07), (0.006, 0.025, 0.025), C(rn.choice(leds), 2.4), bev=0)
        blk(rx - 0.4, rx + 0.4, zr0, zr0 + n * 0.66, y, y + 2.1)
        # rak kabel di atas baris + kabel turun ke tiap rak
        for s in (-0.22, 0.22):
            m.box((rx + s, y + 2.48, (zr0 + zr1) / 2), (0.04, 0.06, zr1 - zr0), C('#e0b02f'), bev=0)
        for k in range(int((zr1 - zr0) / 0.5)):
            m.box((rx, y + 2.46, zr0 + 0.25 + k * 0.5), (0.48, 0.02, 0.04), C('#e0b02f'), bev=0)
        for k in range(5):
            col = rn.choice(['#3f8fd8', '#e0503f', '#f2f0ea', '#4fa35f', '#8a5ac0'])
            off = -0.15 + k * 0.075
            m.box((rx + off, y + 2.53, (zr0 + zr1) / 2), (0.05, 0.05, zr1 - zr0 - 0.2), C(col), bev=0)
            zz = zr0 + 0.5 + k * 1.3
            m.beam((rx + off, y + 2.5, zz), (rx + off * 0.5, y + 2.1, zz + 0.1), 0.018, 0.018, C(col), 4)
        static(P, 'Perabot').cyl((rx, y + 2.9, (zr0 + zr1) / 2), 0.01, 0.01, 0.8, C('#9a9fac'), 4)
    # lorong dingin: strip lampu biru di lantai
    ax = (rows[0][0] + rows[1][0]) / 2
    m.box((ax, y + 0.015, (zr0 + zr1) / 2), (0.12, 0.02, zr1 - zr0), C('#4fb8ff', 2.0), bev=0)
    # AC presisi + kabinet UPS
    box(P, x1 - 0.95, x1 - 0.12, y, y + 2.2, z1 - 3.4, z1 - 2.2, C('#d5d8de'), 'Perabot', 0.03, solid=True)
    for j in range(6):
        bx(P, (x1 - 0.97, y + 0.5 + j * 0.25, z1 - 2.8), (0.01, 0.12, 1.0), C('#8a8f96'))
    bx(P, (x1 - 0.97, y + 2.0, z1 - 2.8), (0.01, 0.12, 0.3), C('#4fe0a0', 2.0))
    box(P, x0 + 0.12, x0 + 0.85, y, y + 1.4, z0 + 0.3, z0 + 1.6, C('#2b2935'), 'Perabot', 0.03, solid=True)
    bx(P, (x0 + 0.86, y + 1.2, z0 + 0.95), (0.01, 0.1, 0.4), C('#ffb347', 2.0))
    # meja operator (menghadap rak) + kursi
    spot = desk(P, ax + 0.2, y, z1 - 2.85, 0.0, 77, 2, '#2b2935', chair_kind='office', w=1.6, fab='#33303c')
    act('server', 'Cek server', r['L'], spot[0], y, spot[2], spot[3], 'type', (spot[0], spot[2] + 0.7), hip=0.56)
    act('server', 'Cek rak server', r['L'], ax, y, z0 + 4.2, -pi / 2, 'make')
    item(('Pemadam',), lambda mm: (mm.cyl((0, 0.32, 0), 0.11, 0.11, 0.62, C('#d8302f'), 9), mm.cyl((0, 0.68, 0), 0.04, 0.03, 0.12, C('#33303c'), 7)),
         x0 + 0.35, y, z1 - 0.5, 0, P)
    sign(P, 'SERVER', ax, y + 2.95, z0 + 0.22, 0, 1.6, bg='#141824', glow='#4fd8ff', color='#cfe9ff')


def fill_studio(r, P, y):
    x0, x1, z0, z1 = r['x0'], r['x1'], r['z0'], r['z1']
    floor(P, x0, x1, z0, z1, y, 'wood', '#5a4636', 141)
    green, gd = C('#2fbf4a'), C('#24a03c')
    gx0, gx1 = x0 + 3.2, x1 - 1.6
    cx = (gx0 + gx1) / 2
    # green screen: dinding + lantai + lengkung di sudutnya
    box(P, gx0, gx1, y, y + 3.2, z1 - 0.4, z1 - 0.22, green, 'Perabot', solid=True)
    box(P, gx0, gx1, y + 0.004, y + 0.02, z1 - 4.0, z1 - 0.6, green, 'Lantai')
    for k, (dz, dy, rx) in enumerate(((-0.58, 0.08, 0.35), (-0.47, 0.24, 0.8), (-0.41, 0.44, 1.2))):
        bx(P, (cx, y + dy, z1 + dz), (gx1 - gx0, 0.04, 0.26), gd if k % 2 else green, rx=rx)
    for s in (gx0, gx1):
        bx(P, (s, y + 1.6, z1 - 0.31), (0.06, 3.2, 0.22), C('#1d1c24'))
    # lampu: 2 softbox + lampu cincin + rangka lampu di plafon
    m = static(P, 'Perabot')
    for sx_, ang in ((gx0 + 0.9, 0.55), (gx1 - 0.9, -0.55)):
        sz_ = z1 - 4.8
        for a in range(3):
            t = a * 2 * pi / 3
            m.beam((sx_, y + 0.9, sz_), (sx_ + cos(t) * 0.38, y + 0.02, sz_ + sin(t) * 0.38), 0.014, 0.014, C('#2c2a34'), 4)
        m.beam((sx_, y + 0.9, sz_), (sx_, y + 2.0, sz_), 0.02, 0.02, C('#2c2a34'), 5)
        m.box((sx_, y + 2.15, sz_ + 0.1), (0.7, 0.55, 0.3), C('#1d1c24'), ry=ang)
        dx, dz = rot(0, 0.16, ang)
        m.box((sx_ + dx, y + 2.15, sz_ + 0.1 + dz), (0.64, 0.5, 0.01), C('#fff4e0', 2.2), ry=ang, bev=0)
        cir(sx_, sz_, 0.3, y, y + 2.3)
    rx_, rz_ = cx + 1.3, z1 - 5.6
    m.beam((rx_, y, rz_), (rx_, y + 1.45, rz_), 0.02, 0.02, C('#2c2a34'), 5)
    for k in range(12):
        a, b = k * 2 * pi / 12, (k + 1) * 2 * pi / 12
        m.beam((rx_ + cos(a) * 0.28, y + 1.62 + sin(a) * 0.28, rz_), (rx_ + cos(b) * 0.28, y + 1.62 + sin(b) * 0.28, rz_), 0.03, 0.03,
               C('#fff8ea', 2.4), 4)
    cir(rx_, rz_, 0.15, y, y + 1.9)
    for k in range(2):
        tz = z1 - 3.6 + k * 1.6
        m.box((cx, y + 3.05, tz), (gx1 - gx0 - 0.6, 0.05, 0.05), C('#3a3846'), bev=0)
        for j in range(4):
            lx = gx0 + 0.8 + j * (gx1 - gx0 - 1.6) / 3
            m.cyl((lx, y + 2.9, tz), 0.09, 0.12, 0.24, C('#1d1c24'), 7)
            m.cyl((lx, y + 2.77, tz), 0.1, 0.1, 0.01, C('#ffe9b8', 2.4), 7)
    # kamera di tripod menghadap green screen
    kx, kz = cx - 0.2, z1 - 6.3
    for a in range(3):
        t = a * 2 * pi / 3 + 0.3
        m.beam((kx, y + 1.2, kz), (kx + cos(t) * 0.4, y + 0.02, kz + sin(t) * 0.4), 0.016, 0.016, C('#2c2a34'), 4)
    m.box((kx, y + 1.36, kz), (0.22, 0.24, 0.38), C('#1d1c24'))
    m.cyl((kx, y + 1.38, kz + 0.27), 0.07, 0.08, 0.16, C('#33303c'), 8)
    m.box((kx + 0.15, y + 1.42, kz - 0.06), (0.01, 0.12, 0.16), C('#4fd8ff', 1.6), bev=0)
    m.box((kx - 0.07, y + 1.53, kz - 0.05), (0.03, 0.03, 0.03), C('#ff3b3b', 2.6), bev=0)
    cir(kx, kz, 0.32, y, y + 1.5)
    # mic boom + kursi narasumber
    m.beam((gx1 - 1.5, y, z1 - 2.6), (gx1 - 1.5, y + 2.2, z1 - 2.6), 0.02, 0.02, C('#2c2a34'), 5)
    m.beam((gx1 - 1.5, y + 2.2, z1 - 2.6), (cx + 0.6, y + 2.0, z1 - 2.3), 0.015, 0.015, C('#2c2a34'), 5)
    m.blob((cx + 0.6, y + 1.92, z1 - 2.3), (0.05, 0.11, 0.05), C('#1d1c24'), 0, 0)
    cir(gx1 - 1.5, z1 - 2.6, 0.12, y, y + 2.2)
    for k, sx_ in enumerate((cx - 0.75, cx + 0.75)):
        stool(P, sx_, y, z1 - 2.2, '#33303c')
        act('studio', 'Rekaman di studio', r['L'], sx_, y, z1 - 2.2, pi, 'relax', (sx_, z1 - 3.0), hip=0.62)
    act('studio', 'Jaga kamera di studio', r['L'], kx, y, kz - 0.75, 0.0, 'make')
    # meja kontrol dekat pintu
    spot = desk(P, x1 - 2.4, y, z0 + 2.3, pi, 88, 3, '#2b2935', chair_kind='office', w=2.1, fab='#33303c')
    act('studio', 'Ngedit di studio', r['L'], spot[0], y, spot[2], spot[3], 'type', (spot[0], spot[2] - 0.7), hip=0.56)
    # panel peredam di dinding samping
    for wx, s in ((x0 + 0.1, 1), (x1 - 0.1, -1)):
        for j in range(3):
            for k in range(5):
                zz = z0 + 2.4 + k * 1.1
                if wx > x0 + 1 and zz < z0 + 3.6:
                    continue
                bx(P, (wx + s * 0.04, y + 0.8 + j * 0.75, zz), (0.07, 0.68, 0.98), C(['#3a2a50', '#4a3466', '#2e2142'][(j + k) % 3]))
    sign(P, 'ON AIR', r['door'] + 2.1, y + 2.55, CF - 0.1, pi, 1.1, h=0.3, bg='#2a0f12', glow='#ff3b3b', color='#ff6a6a')
    sign(P, 'STUDIO', x0 + 0.24, y + 2.6, z0 + 4.0, pi / 2, 1.8, bg='#18121f', glow='#ff5a6a')


def fill_sekretaris(r, P, y, staff_ids):
    x0, x1, z0, z1 = r['x0'], r['x1'], r['z0'], r['z1']
    floor(P, x0, x1, z0, z1, y, 'wood', '#a9784e', 51)
    spot = desk(P, x1 - 3.0, y, z0 + 5.4, pi / 2, 6, 2, '#d7ab76', chair_kind='office', w=2.0, fab='#d0508c')
    for sid in staff_ids:
        SPOTS[sid] = spot
    sofa(P, x0 + 0.65, y, z0 + 5.2, -pi / 2, 3.0, '#5f55a0', 3)
    table(P, x0 + 1.9, y, z0 + 5.2, 0.8, 1.4, 0.42, '#e9e3d8')
    for off in (-0.84, 0.0, 0.84):
        act('tunggu_bos', 'Nunggu ketemu Bos', r['L'], x0 + 0.73, y, z0 + 5.2 + off, pi / 2, 'relax', (x0 + 1.3, z0 + 7.3),
            via=[(x0 + 1.3, y, z0 + 5.2 + off)], hip=0.58)
    for k in range(5):                                           # lemari arsip
        xx = x0 + 3.0 + k * 0.62
        box(P, xx, xx + 0.58, y, y + 1.35, z1 - 0.72, z1 - 0.2, C('#8b909c'), 'Perabot', 0.02, solid=True)
        for j in range(3):
            bx(P, (xx + 0.29, y + 0.3 + j * 0.42, z1 - 0.735), (0.2, 0.04, 0.02), C('#33303c'))
    item(('Papan gabus', r['id']), kit.m_cork(77, 1.8, 1.05), x0 + 0.12, y + 1.75, z0 + 8.0, pi / 2, P)
    item(('Jam',), kit.m_clock, x0 + 0.11, y + 2.5, z0 + 2.6, pi / 2, P)
    plant(P, x1 - 0.55, y, z1 - 0.55, 1.4)
    plant(P, x0 + 0.55, y, z1 - 0.55, 1.4, True)
    plant(P, x1 - 0.55, y, z0 + 0.6, 1.2, True)


def fill_musola(r, P, y):
    x0, x1, z0, z1 = r['x0'], r['x1'], r['z0'], r['z1']
    floor(P, x0, x1, z0, z1, y, 'stripe', '#3f8a63', 61)
    mx = (x0 + x1) / 2 - 0.8
    box(P, mx - 3.2, mx + 3.2, y, y + CH, z0 + 0.15, z0 + 0.19, C('#a9734a'), 'Dinding')
    m = static(P, 'Perabot')
    m.box((mx, y + 1.35, z0 + 0.25), (2.2, 2.7, 0.1), C('#1f5f45'), bev=0.02)
    ring = lambda hw, yy: [(mx - hw, yy, z0 + 0.3), (mx + hw, yy, z0 + 0.3), (mx + hw, yy, z0 + 0.2), (mx - hw, yy, z0 + 0.2)]
    m.hull([ring(1.1, y + 2.68), ring(0.8, y + 3.05), ring(0.06, y + 3.28)], C('#1f5f45'))
    for s in (-1.18, 1.18):
        m.box((mx + s, y + 1.4, z0 + 0.34), (0.12, 2.8, 0.12), C('#c9a24a'))
    m.box((mx, y + 2.25, z0 + 0.31), (0.9, 0.5, 0.03), C('#f5c451', 0.7))
    mimbar = x0 + 11.2
    for k, d in enumerate((1.2, 0.85, 0.55)):
        box(P, mimbar - 0.55, mimbar + 0.55, y + k * 0.3, y + (k + 1) * 0.3, z0 + 0.2, z0 + 0.2 + d, C('#c89e6e'), 'Perabot')
    blk(mimbar - 0.6, mimbar + 0.6, z0, z0 + 1.45, y, y + 1.4)
    for s in (-0.58, 0.58):
        box(P, mimbar + s - 0.04, mimbar + s + 0.04, y + 0.3, y + 1.35, z0 + 0.2, z0 + 1.4, C('#c9a24a'), 'Perabot')

    def saj(x, z, col):
        box(P, x - 0.3, x + 0.3, y + 0.008, y + 0.016, z - 0.58, z + 0.58, C(col), 'Sajadah')
        for dz_, w_ in ((-0.46, 0.5), (0.46, 0.5), (-0.26, 0.22)):
            box(P, x - w_ / 2, x + w_ / 2, y + 0.016, y + 0.019, z + dz_ - 0.025, z + dz_ + 0.025, C('#e0b86a'), 'Sajadah')
    saj(mx, z0 + 1.7, '#9b2d3a')
    for zz, col in ((z0 + 3.2, '#9b2d3a'), (z0 + 4.5, '#9b2d3a'), (z0 + 6.5, '#235a8a'), (z0 + 7.8, '#235a8a')):
        for k in range(14):
            saj(x0 + 0.9 + k * 0.72, zz, col)
            act('sholat', 'Sholat', r['L'], x0 + 0.9 + k * 0.72, y, zz + 0.15, pi, 'pray', gender='m' if col == '#9b2d3a' else 'f')
    tz = z0 + 5.5                                     # tabir, celah di sisi kanan
    box(P, x0 + 0.2, x1 - 2.6, y + 0.1, y + 1.45, tz - 0.04, tz + 0.04, C('#e8dccb'), 'Perabot', solid=True)
    for k in range(5):
        xx = x0 + 0.2 + k * (x1 - 2.8 - x0) / 4
        box(P, xx - 0.05, xx + 0.05, y, y + 1.55, tz - 0.06, tz + 0.06, C('#c9a24a'), 'Perabot')
    shelf(P, x0 + 0.38, y, z0 + 1.6, pi / 2, 1.8, 1.4)
    for k in range(2):                                # rak sajadah & mukena
        xx = x0 + 1.4 + k * 2.4
        box(P, xx, xx + 2.0, y, y + 0.9, z1 - 0.75, z1 - 0.2, C('#c89e6e'), 'Perabot', 0.02, solid=True)
        for j in range(5):
            box(P, xx + 0.1 + j * 0.37, xx + 0.4 + j * 0.37, y + 0.9, y + 1.02, z1 - 0.68, z1 - 0.28,
                C(['#f2efe8', '#235a8a', '#9b2d3a'][(j + k) % 3]), 'Perabot', 0.02)
    sign(P, 'MUSOLA', x0 + 0.24, y + 2.4, z0 + 5.5, pi / 2, 1.8, bg='#14402f', glow='#f5c451', color='#ffe9b0')
    item(('Jam',), kit.m_clock, mx + 3.8, y + 2.5, z0 + 0.2, 0, P)


def fill_wudhu(r, P, y):
    x0, x1, z0, z1 = r['x0'], r['x1'], r['z0'], r['z1']
    floor(P, x0, x1, z0, z1, y, 'tile', '#b9d9e2', 71)
    box(P, x0 + 0.2, x1 - 0.2, y + 0.006, y + 0.03, z0 + 0.7, z0 + 1.1, C('#5f8a9a'), 'Lantai')
    box(P, x0 + 0.1, x1 - 0.1, y, y + 1.0, z0 + 0.15, z0 + 0.55, C('#e9e3d8'), 'Perabot', 0.02, solid=True)
    box(P, x0 + 0.1, x1 - 0.1, y + 1.55, y + 1.62, z0 + 0.15, z0 + 0.22, C('#5fe3ff', 1.4), 'Perabot')
    for k in range(5):
        x = x0 + 0.7 + k * 1.15
        bx(P, (x, y + 1.25, z0 + 0.24), (0.08, 0.3, 0.08), C('#cdd2dc'))
        bx(P, (x, y + 1.4, z0 + 0.4), (0.06, 0.06, 0.3), C('#cdd2dc'))
        stool(P, x, y, z0 + 1.7, '#c89e6e')
        act('wudhu', 'Wudhu', r['L'], x, y, z0 + 1.7, pi, 'wash', (x, z0 + 2.4), hip=0.57)
    for j in range(3):                       # rak sandal di dinding kanan
        box(P, x1 - 0.5, x1 - 0.12, y + 0.1 + j * 0.28, y + 0.14 + j * 0.28, z0 + 4.0, z0 + 7.0, C('#8d5f3d'), 'Perabot')
        for k in range(6):
            bx(P, (x1 - 0.3, y + 0.18 + j * 0.28, z0 + 4.3 + k * 0.48), (0.24, 0.07, 0.3),
               C(['#33303c', '#7a3b3b', '#2f5fb0', '#4a7a4a'][(j + k) % 4]))
    blk(x1 - 0.5, x1, z0 + 4.0, z0 + 7.0, y, y + 0.9)
    sign(P, 'WUDHU', (x0 + x1) / 2, y + 2.4, z0 + 0.22, 0, 1.6, bg='#16404a', glow='#5fe3ff')


def fill_gudang(r, P, y, staff_ids):
    x0, x1, z0, z1 = r['x0'], r['x1'], r['z0'], r['z1']
    floor(P, x0, x1, z0, z1, y, 'tile', '#c4bcaf', 81)

    def rack(xa, xb, za, zb, seed):
        rn = random.Random(seed)
        for xx in (xa + 0.04, xb - 0.04):
            for zz in (za + 0.04, zb - 0.04):
                bx(P, (xx, y + 1.15, zz), (0.07, 2.3, 0.07), C('#8b909c'))
        along_x = xb - xa > zb - za
        length = (xb - xa) if along_x else (zb - za)
        for k in range(4):
            yy = y + 0.2 + k * 0.62
            box(P, xa, xb, yy, yy + 0.05, za, zb, C('#6b707e'), 'Perabot')
            pos = 0.35
            while pos < length - 0.2:
                px = xa + pos if along_x else (xa + xb) / 2
                pz = (za + zb) / 2 if along_x else za + pos
                if rn.random() < 0.6:
                    v = rn.randint(0, 3)
                    item(('Kardus', v), kit.m_box(v), px, yy + 0.05, pz, 0 if along_x else pi / 2, P, scale=0.78)
                else:
                    for j in range(3):
                        col = rn.choice(['#3f8fd8', '#4fa35f', '#d8503f', '#e0ac3f', '#f2f0ea'])
                        off = (j - 1) * 0.13
                        static(P, 'Perabot').cyl((px + (off if along_x else 0), yy + 0.2, pz + (0 if along_x else off)),
                                                 0.055, 0.04, 0.3, C(col), 7)
                pos += 0.62
        blk(xa, xb, za, zb, y, y + 2.4)
    rack(x0 + 0.15, x0 + 0.85, z0 + 1.2, z0 + 7.5, 1)
    rack(x1 - 0.85, x1 - 0.15, z0 + 1.2, z0 + 6.0, 2)
    rack(x0 + 1.2, x1 - 1.2, z0 + 0.2, z0 + 0.9, 3)
    m = static(P, 'Perabot')
    tx, tz = x1 - 1.4, z0 + 7.8                      # troli kebersihan
    for k in range(3):
        m.box((tx, y + 0.3 + k * 0.36, tz), (0.9, 0.05, 0.55), C('#59606e'))
    for a in (-0.42, 0.42):
        for b in (-0.24, 0.24):
            m.box((tx + a, y + 0.55, tz + b), (0.05, 0.95, 0.05), C('#cdd2dc'))
            m.cyl((tx + a, y + 0.06, tz + b), 0.06, 0.06, 0.06, C('#17161d'), 8)
    m.cyl((tx - 0.2, y + 1.22, tz), 0.16, 0.2, 0.34, C('#e0ac3f'), 9)
    m.cyl((tx + 0.2, y + 1.2, tz), 0.08, 0.06, 0.3, C('#3fbfb0'), 7)
    blk(tx - 0.5, tx + 0.5, tz - 0.3, tz + 0.3, y, y + 1.4)
    for k, col in enumerate(('#2f6fd8', '#d8503f')):  # ember & pel
        ex, ez = x0 + 1.0 + k * 0.6, z0 + 8.4
        m.cyl((ex, y + 0.18, ez), 0.18, 0.24, 0.36, C(col), 10, top=C('#7cc9ee'))
        m.beam((ex, y + 0.2, ez), (ex - 0.25, y + 1.5, ez + 0.2), 0.022, 0.022, C('#d7ab76'), 6)
        cir(ex, ez, 0.25, y, y + 0.9)
    for k in range(3):                                # sapu
        sx_, sz_ = x0 + 1.15 + k * 0.28, z0 + 1.15
        m.beam((sx_, y + 0.25, sz_ + 0.15), (sx_, y + 1.65, sz_ - 0.05), 0.02, 0.02, C('#c89e6e'), 6)
        m.box((sx_, y + 0.14, sz_ + 0.18), (0.24, 0.26, 0.1), C('#e0913f'), rx=-0.1)
    vx, vz = x1 - 1.4, z0 + 1.5                       # vacuum
    m.blob((vx, y + 0.28, vz), (0.28, 0.26, 0.32), C('#c0322f'), 0.04, 1)
    m.beam((vx, y + 0.4, vz + 0.1), (vx - 0.3, y + 1.1, vz + 0.35), 0.03, 0.03, C('#33303c'), 6)
    cir(vx, vz, 0.3, y, y + 0.8)
    for sid in staff_ids:
        SPOTS[sid] = ((x0 + x1) / 2 + 0.6, y, z0 + 4.4, 0.3, False)


def fill_dapur(r, P, y):
    x0, x1, z0, z1 = r['x0'], r['x1'], r['z0'], r['z1']
    floor(P, x0, x1, z0, z1, y, 'tile', '#e3e0d6', 91)
    steel, top = C('#9a9fac', metal=0.4), C('#e9e3d8')
    box(P, x0 + 1.0, x1 - 2.4, y, y + 0.9, z0 + 0.18, z0 + 0.9, steel, 'Perabot', 0.02, solid=True)
    box(P, x0 + 0.95, x1 - 2.35, y + 0.9, y + 0.96, z0 + 0.15, z0 + 0.93, top, 'Perabot', 0.01)
    m = static(P, 'Perabot')
    for cx_ in (x0 + 3.0, x0 + 4.3):
        m.box((cx_, y + 0.975, z0 + 0.54), (0.95, 0.03, 0.55), C('#1d1c24'))
        for dx_ in (-0.24, 0.24):
            m.cyl((cx_ + dx_, y + 1.0, z0 + 0.54), 0.14, 0.14, 0.02, C('#4a4552'), 10)
        m.cyl((cx_ - 0.24, y + 1.1, z0 + 0.54), 0.15, 0.17, 0.18, C('#33303c'), 10)
    m.box((x0 + 3.65, y + 2.3, z0 + 0.5), (2.6, 0.35, 0.65), steel, bev=0.08)
    m.box((x0 + 3.65, y + 2.85, z0 + 0.36), (0.7, 0.85, 0.35), steel)
    m.box((x0 + 7.2, y + 0.97, z0 + 0.5), (0.9, 0.03, 0.5), C('#8b909c'))
    for k in range(5):
        bx(P, (x0 + 8.6 + k * 0.42, y + 1.12, z0 + 0.45), (0.28, 0.3, 0.28), C(['#d8503f', '#e0ac3f', '#4fa35f', '#3f8fd8', '#8a5ac0'][k]))
    for k in range(2):
        xx = x1 - 1.95 + k * 0.9
        box(P, xx, xx + 0.82, y, y + 2.05, z0 + 0.18, z0 + 0.95, C('#e4e7ec'), 'Perabot', 0.04, solid=True)
        bx(P, (xx + 0.12, y + 1.3, z0 + 0.97), (0.04, 0.6, 0.03), C('#8b909c'))
    box(P, x0 + 4.0, x0 + 9.5, y, y + 0.92, z0 + 3.9, z0 + 5.1, steel, 'Perabot', 0.02, solid=True)
    box(P, x0 + 3.95, x0 + 9.55, y + 0.92, y + 0.98, z0 + 3.85, z0 + 5.15, top, 'Perabot', 0.01)
    for k in range(4):
        m.cyl((x0 + 4.7 + k * 1.4, y + 1.01, z0 + 4.4), 0.19, 0.22, 0.05, C('#f2efe8'), 10)
        m.blob((x0 + 4.7 + k * 1.4, y + 1.08, z0 + 4.4), (0.12, 0.08, 0.12),
               C(['#e0913f', '#4fa35f', '#d8503f', '#f6d66a'][k]), 0.2, 1, k)
    pantry_set(P, y, x1 - 0.1, -1, z0 + 3.0, 4.6)
    act('kopi', 'Bikin kopi', r['L'], x1 - 1.3, y, z0 + 4.85, pi / 2, 'make')
    for xx in (x0 + 3.0, x0 + 7.2):
        act('masak', 'Masak di pantry', r['L'], xx, y, z0 + 1.45, pi, 'make')
    sign(P, 'PANTRY', x0 + 0.24, y + 2.4, z0 + 5.0, pi / 2, 1.8, glow='#f5c451')


def fill_cafe(r, P, y):
    x0, x1, z0, z1 = r['x0'], r['x1'], r['z0'], r['z1']
    floor(P, x0, x1, z0, z1, y, 'wood', '#c9965f', 101)
    n = 0
    for tx in (x0 + 4.6, x0 + 8.2, x0 + 11.8, x0 + 15.4):
        for tz in (z0 + 3.2, z0 + 7.2):
            round_table(P, tx, y, tz, 0.62)
            for k, (dx_, dz_) in enumerate(((-0.98, 0), (0.98, 0), (0, -0.98), (0, 0.98))):
                chair(P, tx + dx_, y, tz + dz_, (pi / 2, -pi / 2, 0, pi)[k], '#c0584a' if n % 2 else '#3f8a8a', 0.9)
                act('cafe', 'Makan di cafetaria', r['L'], tx + dx_, y, tz + dz_, (pi / 2, -pi / 2, 0, pi)[k], 'drink',
                    (tx + dx_ * 1.62, tz + dz_ * 1.62), hip=0.52)
            mug(P, tx - 0.2, y + 0.78, tz + 0.15, n)
            item(('Tanaman meja',), kit.m_plant(0.35, True, 3), tx + 0.12, y + 0.78, tz - 0.1, n, P, scale=0.34)
            bx(P, (tx, y + 2.6, tz), (0.5, 0.2, 0.5), C('#ffe2a8', 1.6), bev=0.09)
            static(P, 'Perabot').cyl((tx, y + 3.0, tz), 0.012, 0.012, 0.62, C('#33303c'), 5)
            n += 1
    box(P, x1 - 2.3, x1 - 1.55, y, y + 1.08, z0 + 1.2, z1 - 2.2, C('#553a2c'), 'Perabot', 0.03, solid=True)     # meja saji
    box(P, x1 - 2.45, x1 - 1.45, y + 1.08, y + 1.15, z0 + 1.15, z1 - 2.15, C('#e9e3d8'), 'Perabot', 0.01)
    m = static(P, 'Perabot')
    m.box((x1 - 1.9, y + 1.42, z0 + 2.0), (0.5, 0.52, 0.55), C('#cdd2dc', metal=0.5), bev=0.06)
    m.box((x1 - 1.9, y + 1.36, z0 + 2.8), (0.45, 0.4, 0.45), C('#7c3aed'), bev=0.05)
    m.box((x1 - 1.9, y + 1.35, z0 + 4.4), (0.55, 0.38, 1.1), C('#bfe6f5', alpha=0.3), bev=0)
    for k in range(4):
        m.blob((x1 - 1.9, y + 1.24, z0 + 4.0 + k * 0.27), (0.12, 0.08, 0.11), C(['#e0a050', '#c97a3a', '#f2d38a', '#e9b7c8'][k]), 0.2, 1, k)
    for k in range(3):
        box(P, x1 - 0.5, x1 - 0.16, y + 1.35 + k * 0.5, y + 1.4 + k * 0.5, z0 + 1.2, z1 - 2.8, C('#8d5f3d'), 'Perabot')
        for j in range(14):
            m.cyl((x1 - 0.33, y + 1.56 + k * 0.5, z0 + 1.45 + j * 0.44), 0.07, 0.045, 0.3,
                  C(['#7a2f2f', '#2f6b4a', '#c79a3a', '#3a4a8a'][(j + k) % 4]), 7)
    sign(P, 'CAFETARIA', x1 - 0.22, y + 2.98, (z0 + z1) / 2 - 0.8, -pi / 2, 3.2, h=0.4, bg='#2a1c14', glow='#f5c451', color='#ffe0a0')
    for zz in (z0 + 2.0, z0 + 3.2, z0 + 4.4, z0 + 5.6):
        stool(P, x1 - 3.0, y, zz)
    plant(P, x0 + 0.6, y, z1 - 0.6, 1.6)
    plant(P, x1 - 0.65, y, z1 - 0.7, 1.6, True)
    item(('Tempat sampah',), kit.m_bin, x1 - 0.55, y, z0 + 0.6, 0, P)


def fill_santai(r, P, y):
    x0, x1, z0, z1 = r['x0'], r['x1'], r['z0'], r['z1']
    floor(P, x0, x1, z0, z1, y, 'wood', '#8a5a3a', 111)
    zc = z0 + 5.4
    box(P, x0 + 0.15, x0 + 0.32, y, y + 3.0, zc - 3.0, zc + 3.0, C('#553a2c'), 'Dinding')
    wall_tv(P, x0 + 0.36, y + 1.75, zc, pi / 2, 3.4, 1.8, 'video')
    box(P, x0 + 0.35, x0 + 0.85, y, y + 0.42, zc - 1.6, zc + 1.6, C('#8d5f3d'), 'Perabot', 0.03, solid=True)
    box(P, x0 + 1.6, x0 + 6.4, y + 0.006, y + 0.012, zc - 2.6, zc + 2.6, C('#3a3270'), 'Lantai')
    sofa(P, x0 + 5.6, y, zc, pi / 2, 4.0, '#5f55a0', 4)
    sofa(P, x0 + 3.4, y, zc - 3.0, pi, 2.6, '#5f55a0', 2)
    table(P, x0 + 3.5, y, zc, 1.1, 1.8, 0.42, '#d7ab76')
    for off in (-1.32, -0.44, 0.44, 1.32):
        act('santai', 'Santai nonton TV', r['L'], x0 + 5.52, y, zc - off, -pi / 2, 'relax', (x0 + 4.6, zc - off), hip=0.58)
    for off in (-0.53, 0.53):
        act('santai', 'Santai di sofa', r['L'], x0 + 3.4 - off, y, zc - 2.92, 0.0, 'relax', (x0 + 3.4 - off, zc - 2.1), hip=0.58)
    act('baca', 'Baca buku', r['L'], x0 + 15.0, y, z0 + 1.1, pi, 'make')
    for k, (bxx, bz, col) in enumerate(((x0 + 2.4, zc + 3.1, '#e0a640'), (x0 + 4.3, zc + 3.3, '#0d9488'), (x0 + 7.4, zc + 2.8, '#8b45f0'))):
        m = static(P, 'Perabot')
        m.blob((bxx, y + 0.26, bz), (0.6, 0.34, 0.6), C(col), 0.1, 1, k)
        m.blob((bxx - 0.1, y + 0.5, bz + 0.12), (0.34, 0.24, 0.3), C(shade(col, 0.15)), 0.1, 1, k + 3)
        cir(bxx, bz, 0.5, y, y + 0.65)
        act('santai', 'Rebahan di beanbag', r['L'], bxx, y, bz, -pi / 2, 'relax', (bxx + 0.95, bz), hip=0.55)
    for k, col in enumerate(('#2563eb', '#65a30d', '#db2777')):          # arcade
        ax = x0 + 9.0 + k * 1.15
        box(P, ax - 0.4, ax + 0.4, y, y + 1.0, z0 + 0.15, z0 + 0.9, C('#1d1b27'), 'Perabot', 0.04, solid=True)
        box(P, ax - 0.4, ax + 0.4, y + 1.0, y + 1.95, z0 + 0.15, z0 + 0.62, C('#1d1b27'), 'Perabot', 0.04)
        quad_screen(P, ax, y + 1.4, z0 + 0.63, 0.0, 0.6, 0.5, 'video')
        bx(P, (ax, y + 1.04, z0 + 0.78), (0.72, 0.07, 0.26), C(col))
        bx(P, (ax, y + 1.85, z0 + 0.64), (0.7, 0.14, 0.02), C(col, 1.6))
        act('arcade', 'Main arcade', r['L'], ax, y, z0 + 1.35, pi, 'play')
    px, pz = x1 - 5.2, z0 + 5.6                                          # pingpong
    m = static(P, 'Perabot')
    m.box((px, y + 0.76, pz), (2.74, 0.06, 1.52), C('#2f6fb0'))
    m.box((px, y + 0.9, pz), (0.03, 0.18, 1.62), C('#f2efe8', alpha=0.7))
    m.box((px, y + 0.795, pz), (2.74, 0.006, 0.025), C('#f2efe8'))
    for a in (-1.2, 1.2):
        for b in (-0.62, 0.62):
            m.box((px + a, y + 0.37, pz + b), (0.08, 0.72, 0.08), C('#8b909c'))
    oblk(px, pz, 2.74, 1.52, 0, y, y + 0.9)
    for s_ in (-1, 1):
        act('pingpong', 'Main pingpong', r['L'], px + s_ * 1.85, y, pz, -s_ * pi / 2, 'play', group='pingpong')
    shelf(P, x0 + 15.0, y, z0 + 0.32, 0.0, 2.2, 2.1)
    plant(P, x0 + 0.65, y, z1 - 0.65, 1.7)
    plant(P, x0 + 0.65, y, z0 + 0.65, 1.5, True)
    plant(P, x1 - 0.65, y, z1 - 0.65, 1.7, True)
    sign(P, 'RUANG SANTAI', x0 + 0.37, y + 2.95, zc, pi / 2, 2.8, h=0.32)


def fill_lobby(r, P, y):
    z0, z1 = r['z0'], r['z1']
    floor(P, r['x0'], r['x1'], z0, z1, y, 'stone', '#d8d0c0', 121)
    box(P, -1.5, 1.5, y + 0.006, y + 0.014, z1 - 1.7, z1 - 0.3, C('#3a2f60'), 'Lantai')
    plant(P, 2.5, y, z1 - 0.65, 1.6, True)
    plant(P, -2.5, y, z1 - 0.65, 1.6)
    # bangku tunggu (kanan)
    bx(P, (2.55, y + 0.45, z0 + 3.0), (0.55, 0.1, 2.4), C('#8d5f3d'))
    for k in (-1.0, 1.0):
        bx(P, (2.55, y + 0.2, z0 + 3.0 + k), (0.45, 0.4, 0.08), C('#33303c'))
    blk(2.25, 2.85, z0 + 1.8, z0 + 4.2, y, y + 0.55)
    # meja resepsionis (kiri) + dinding kayu berlogo di belakangnya
    rz0, rz1 = z0 + 2.6, z0 + 5.8
    box(P, -2.93, -2.86, y, y + 3.1, z0 + 1.6, z0 + 6.6, C('#8a5a3a'), 'Dinding')
    for k in range(8):
        zz = z0 + 1.75 + k * 0.65
        box(P, -2.87, -2.82, y + 0.1, y + 3.05, zz - 0.06, zz + 0.06, C('#6e4430'), 'Dinding')
    box(P, -1.75, -1.4, y, y + 1.1, rz0, rz1, C('#c9965f'), 'Perabot', 0.02, solid=True)
    box(P, -2.2, -1.38, y + 1.1, y + 1.16, rz0 - 0.05, rz1 + 0.05, C('#efe9df'), 'Perabot', 0.01)
    box(P, -2.3, -1.75, y, y + 0.76, rz0, rz0 + 0.12, C('#a8754a'), 'Perabot', solid=True)
    box(P, -1.41, -1.38, y + 0.15, y + 0.95, rz0 + 0.3, rz1 - 0.3, C('#ffcf8a', 1.4), 'Perabot')        # lampu strip depan meja
    sign(P, 'RESEPSIONIS', -1.37, y + 0.62, (rz0 + rz1) / 2, pi / 2, 1.5, h=0.26, bg='#2a1c14', glow='#f5c451', color='#ffe0a0')
    mx_, mz_ = -2.1, (rz0 + rz1) / 2
    obox(P, mx_, y, mz_, pi / 2, 0, 1.38, 0, (0.62, 0.4, 0.04), C('#17161d'))
    quad_screen(P, mx_ + 0.03, y + 1.38, mz_, pi / 2, 0.56, 0.34, 'doc')
    jar = static(P, 'Perabot')
    for k, (rx_, rz_, col) in enumerate(((0.04, 0.02, '#e0503f'), (-0.05, 0.03, '#f5c451'), (0.0, -0.05, '#4fa35f'), (0.05, -0.03, '#3f8fd8'))):
        jar.blob((-1.6 + rx_, y + 1.24 + k * 0.05, rz1 - 0.35 + rz_), (0.035,) * 3, C(col), 0, 0)
    jar.cyl((-1.6, y + 1.31, rz1 - 0.35), 0.13, 0.13, 0.3, C('#cfe8f5', alpha=0.45))
    chair(P, -2.45, y, mz_ + 0.6, -pi / 2, '#33303c')
    logo('Logo lobi', -2.8, y + 2.25, z0 + 4.2, 1.1, P, pi / 2)
    sign(P, 'ZAA OFFICE', -2.8, y + 2.95, z0 + 4.2, pi / 2, 2.2, h=0.3, bg='#2a1c14', glow='#f5c451', color='#ffe0a0')


def corridors():
    for L in range(1, 5):
        y = LY[L - 1]
        P = f'Lantai {L}/Koridor Lt{L}'
        taken = [(r['door'], r['band']) for r in ROOMS if r['L'] == L]
        for x, side in ((-21.0, 'B'), (-13.5, 'F'), (13.6, 'B'), (20.5, 'F'), (-7.8, 'B'), (21.4, 'B'), (-20.0, 'F')):
            if any(b == side and abs(x - d) < 1.7 for d, b in taken):
                continue
            plant(P, x, y, CB + 0.4 if side == 'B' else CF - 0.4, 1.0, int(x) % 2 == 0)
        for x in (X0 + 0.55, X1 - 0.55):
            item(('Dispenser',), kit.m_cooler, x, y, CF - 0.4, pi, P)
            cir(x, CF - 0.4, 0.24, y, y + 1.5)
        for x in (-3.6, 3.6):          # alat pemadam
            m = static(P, 'Perabot')
            m.cyl((x, y + 0.75, CB + 0.2), 0.1, 0.1, 0.46, C('#d8302f'), 9)
            m.cyl((x, y + 1.03, CB + 0.2), 0.04, 0.03, 0.12, C('#33303c'), 7)


def furnish(staff):
    team_desk = {t: [p['id'] for p in sorted((p for p in staff if p['team'] == t and p['desk'] is not None), key=lambda p: p['desk'])]
                 for t in TEAMS}
    ids = {p['id'] for p in staff}
    own_room = {r['team'] for r in ROOMS if r['kind'] == 'manager'}
    for r in ROOMS:
        y = LY[r['L'] - 1]
        P = f"Lantai {r['L']}/{r['name']}"
        k = r['kind']
        if k == 'bilik':
            fill_bilik(r, P, y, team_desk[r['team']])
        elif k == 'manager':
            fill_manager(r, P, y, [i for i in [MANAGERS[r['team']]] if i in ids])
        elif k == 'meeting':
            head = [] if r['team'] in own_room else [i for i in [MANAGERS[r['team']]] if i in ids]
            fill_meeting(r, P, y, head)
        elif k == 'pantry':
            fill_pantry(r, P, y)
        elif k == 'bos':
            fill_bos(r, P, y, [p['id'] for p in staff if p['boss']])
        elif k == 'sekretaris':
            fill_sekretaris(r, P, y, [p['id'] for p in staff if p['sec']])
        elif k == 'gudang':
            fill_gudang(r, P, y, [p['id'] for p in staff if p['ob']])
        else:
            {'billiard': fill_billiard, 'bioskop': fill_bioskop, 'musola': fill_musola, 'wudhu': fill_wudhu,
             'dapur': fill_dapur, 'cafe': fill_cafe, 'santai': fill_santai, 'lobby': fill_lobby,
             'server': fill_server, 'studio': fill_studio}[k](r, P, y)
    corridors()
    for r in ROOMS:                      # tempat Mbak Sari nyapu
        if r['kind'] in ('musola', 'bioskop', 'wudhu'):
            continue
        z = r['z1'] - 1.35 if r['band'] == 'B' else r['z0'] + 1.35
        x = max(r['x0'] + 1.0, min(r['x1'] - 1.0, r['door'] + (0.9 if r['kind'] != 'lobby' else 0)))
        act('sapu', f"Bersih-bersih {r['name']}", r['L'], x, LY[r['L'] - 1], z, 0.0, 'sweep')
    for L in range(1, 5):
        for x in (-17.0, -6.0, 8.0, 17.0):
            act('sapu', f'Ngepel koridor Lt.{L}', L, x, LY[L - 1], (CB + CF) / 2, pi / 2, 'sweep')


# ------------------------------------------------------------------ pegawai
def read_staff():
    staff = []
    for line in open(os.path.join(ROOT, 'docs', 'js', 'schedule.js'), encoding='utf-8'):
        m = re.match(r"\s*\{ id: '(\w+)',\s*name: '([^']+)'", line)
        if not m:
            continue

        def pick(k):
            got = re.search(rf"\b{k}: '([^']*)'", line)
            return got[1] if got else None
        desk_ = re.search(r'\bdesk: (\d+)', line)
        staff.append(dict(id=m[1], name=m[2], title=pick('title'), color=pick('avatar'), gender=pick('gender'), team=pick('team'),
                          desk=int(desk_[1]) if desk_ else None, boss=bool(re.search(r'\bboss: true', line)),
                          sec=bool(re.search(r'\bsec: true', line)), ob=bool(re.search(r'\bob: true', line))))
    return staff


def people(staff):
    missing = []
    for n, p in enumerate(staff):
        if p['id'] not in SPOTS:
            missing.append(p['id'])
            continue
        x, y, z, ry, seated = SPOTS[p['id']]
        female = p['gender'] == 'f'
        L = level(y)
        o = inst(('Pegawai', p['id']), kit.m_person(p['color'] or '#6b4fd8', female, female and n % 2 == 0, seated, n * 7 + 3), x, y, z, ry,
                 name=p['id'], path=f'Lantai {L}/Pegawai Lt{L}')
        o.name = f"{p['name']} · {p['id']}"
        back = 0.65 if seated else 0.0
        W['people'].append({
            'id': p['id'], 'name': p['name'], 'title': p['title'], 'color': p['color'] or '#6b4fd8', 'gender': p['gender'],
            'team': p['team'], 'boss': p['boss'], 'sec': p['sec'], 'ob': p['ob'],
            'rig': {'female': female, 'hijab': female and n % 2 == 0, 'seed': n * 7 + 3},
            'home': {'L': L, 'p': r3(x, y, z), 'ry': round(ry, 4), 'seated': seated,
                     'a': r3(x - sin(ry) * back, y, z - cos(ry) * back)}})
    return missing


# ------------------------------------------------------------------ halaman depan
def m_pine(h, seed):
    def f(m):
        rn = random.Random(seed)
        m.cyl((0, h * 0.12, 0), h * 0.035, h * 0.025, h * 0.26, mat('trunk'), 6)
        cols = ['#1f4a32', '#27583a', '#2f6a42', '#1b3f2e']
        for k in range(4):
            y0, r = h * (0.17 + k * 0.18), h * (0.3 - k * 0.062)
            rot0 = rn.random()
            m.hull([m.ring(0, y0, 0, r, r, 7, rot0), m.ring(0, y0 + h * 0.3, 0, r * 0.06, r * 0.06, 7, rot0)], C(cols[(k + seed) % 4]))
    return f


def m_street_lamp(m):
    dk = C('#26242c')
    m.cyl((0, 0.08, 0), 0.16, 0.2, 0.16, dk, 8)
    m.cyl((0, 1.78, 0), 0.055, 0.04, 3.3, dk, 7)
    m.box((0, 3.45, 0), (0.36, 0.06, 0.36), dk, bev=0)
    m.box((0, 3.62, 0), (0.28, 0.3, 0.28), C('#ffe2a8', 2.6), bev=0)
    for sx_ in (-1, 1):
        for sz_ in (-1, 1):
            m.box((sx_ * 0.155, 3.62, sz_ * 0.155), (0.035, 0.32, 0.035), dk, bev=0)
    m.hull([m.ring(0, 3.78, 0, 0.3, 0.3, 4, pi / 4), m.ring(0, 3.98, 0, 0.03, 0.03, 4, pi / 4)], dk)


def yard():
    P = 'Halaman'
    rn = random.Random(5)
    px0, px1, pz0, pz1 = POOL
    ground = foot(1)
    m = static(P, 'Tanah')
    tones = [C(shade(PAL['grass'], k)) for k in (-0.05, -0.025, 0.0, 0.025, 0.055)]
    step, nx, nz = 2.0, 46, 40
    pts = {}
    for i in range(nx + 1):
        for j in range(nz + 1):
            x, z = -46 + i * step, -40 + j * step
            near_pool = px0 - 3 < x < px1 + 3 and pz0 - 3 < z < pz1 + 3
            near_bld = inside(ground, x, z, 3)
            r2 = random.Random(i * 977 + j * 131)
            jit = 0 if near_pool or near_bld or i in (0, nx) or j in (0, nz) else 0.5
            pts[i, j] = (x + r2.uniform(-jit, jit), -0.03, z + r2.uniform(-jit, jit))
    for i in range(nx):
        for j in range(nz):
            a, b, c, d = pts[i, j + 1], pts[i + 1, j + 1], pts[i + 1, j], pts[i, j]
            mx_, mz_ = (a[0] + c[0]) / 2, (a[2] + c[2]) / 2
            if (px0 < mx_ < px1 and pz0 < mz_ < pz1) or inside(ground, mx_, mz_):
                continue
            m.face([a, b, c], rn.choice(tones))
            m.face([a, c, d], rn.choice(tones))
    # dek kayu keliling kolam
    floor(P, px0 - 2.0, px1 + 2.6, pz1 + 0.3, pz1 + 4.6, 0.0, 'wood', PAL['deck'], 7)
    floor(P, px0 - 2.0, px1 + 2.6, pz0 - 2.0, pz0 - 0.3, 0.0, 'wood', PAL['deck'], 8)
    floor(P, px0 - 2.0, px0 - 0.3, pz0 - 0.3, pz1 + 0.3, 0.0, 'wood', PAL['deck'], 9)
    floor(P, px1 + 0.3, px1 + 2.6, pz0 - 0.3, pz1 + 0.3, 0.0, 'wood', PAL['deck'], 10)
    # kolam
    box(P, px0, px1, -1.45, -1.35, pz0, pz1, C('#35bcd0'), 'Kolam')
    for a0, a1, b0, b1 in ((px0 - 0.1, px0, pz0, pz1), (px1, px1 + 0.1, pz0, pz1), (px0 - 0.1, px1 + 0.1, pz0 - 0.1, pz0),
                           (px0 - 0.1, px1 + 0.1, pz1, pz1 + 0.1)):
        box(P, a0, a1, -1.45, -0.02, b0, b1, C('#2fa8c4'), 'Kolam')
    for k in range(1, 4):
        zz = pz0 + k * (pz1 - pz0) / 4
        box(P, px0, px1, -1.35, -1.34, zz - 0.1, zz + 0.1, C('#1d7f9a'), 'Kolam')
    static(P, 'Air').face([(px0, -0.12, pz1), (px1, -0.12, pz1), (px1, -0.12, pz0), (px0, -0.12, pz0)], mat('water'))
    for a0, a1, b0, b1 in ((px0 - 0.4, px1 + 0.4, pz0 - 0.4, pz0), (px0 - 0.4, px1 + 0.4, pz1, pz1 + 0.4),
                           (px0 - 0.4, px0, pz0, pz1), (px1, px1 + 0.4, pz0, pz1)):
        box(P, a0, a1, -0.02, 0.09, b0, b1, C('#f1eee6'), 'Kolam')
    blk(px0 - 0.05, px1 + 0.05, pz0 - 0.05, pz1 + 0.05, -3, 2)
    for s in (px0 + 0.25, px0 + 0.85):
        bx(P, (s, 0.45, pz0 + 0.1), (0.06, 0.95, 0.06), C('#cdd2dc'))
        bx(P, (s, 0.92, pz0 + 0.3), (0.06, 0.06, 0.45), C('#cdd2dc'))
    m = static(P, 'Perabot')
    for k in range(4):                          # kursi berjemur
        x, z = px0 + 1.5 + k * 2.1, pz1 + 2.6
        m.box((x, 0.32, z), (0.76, 0.09, 1.7), C('#d7ab76'))
        m.box((x, 0.42, z - 0.25), (0.66, 0.09, 1.1), C('#f2efe8'))
        m.box((x, 0.62, z + 0.88), (0.66, 0.09, 0.78), C('#f2efe8'), rx=0.75)
        for dz_ in (-0.7, 0.7):
            m.box((x, 0.14, z + dz_), (0.7, 0.28, 0.06), C('#8b909c'))
        blk(x - 0.4, x + 0.4, z - 0.9, z + 1.2, 0, 0.8)
        act('kolam', 'Santai di pinggir kolam', 1, x, 0, z - 0.2, pi, 'relax', (x + 0.8, z - 0.2), via=[(x + 0.4, 0, z - 0.2)], hip=0.55)
    for x, z in ((px0 + 2.55, pz1 + 2.9), (px0 + 6.75, pz1 + 2.9), (px1 + 1.6, (pz0 + pz1) / 2)):     # payung
        m.cyl((x, 1.25, z), 0.04, 0.04, 2.5, C('#8b909c'), 6)
        for i in range(8):
            a, b = i * 2 * pi / 8, (i + 1) * 2 * pi / 8
            m.face([(x, 2.75, z), (x + cos(b) * 1.35, 2.3, z - sin(b) * 1.35), (x + cos(a) * 1.35, 2.3, z - sin(a) * 1.35)],
                   C('#7c3aed' if i % 2 else '#f4f0e6'))
        cir(x, z, 0.12, 0, 2.2)
    # jalan setapak: gerbang → lobi kaca, cabang ke gazebo & kolam, selasar di bawah lantai 2 yang menjorok
    floor(P, -1.7, 1.7, ZF + BAY - 0.2, 30.0, 0.0, 'stone', '#cfc6b4', 3)
    floor(P, GAZEBO[0] + 3.3, -1.7, GAZEBO[1] - 0.8, GAZEBO[1] + 0.8, 0.0, 'stone', '#cfc6b4', 4)
    floor(P, 1.7, px0 - 2.0, GAZEBO[1] - 0.8, GAZEBO[1] + 0.8, 0.0, 'stone', '#cfc6b4', 5)
    floor(P, X0 + 2, -BAY + 0.1, 1.2, 2.6, 0.0, 'stone', '#cfc6b4', 6)
    floor(P, BAY - 0.1, X1 - 2, 1.2, 2.6, 0.0, 'stone', '#cfc6b4', 11)
    # gazebo
    gx, gz, s = GAZEBO
    h = s / 2
    box(P, gx - h - 0.3, gx + h + 0.3, -0.02, 0.28, gz - h - 0.3, gz + h + 0.3, C('#bd8456'), 'Gazebo', 0.04)
    surf(gx - h - 0.3, gx + h + 0.3, gz - h - 0.3, gz + h + 0.3, 0.28)
    m = static(P, 'Gazebo')
    for a in (-h, h):
        for b in (-h, h):
            m.box((gx + a, 1.65, gz + b), (0.22, 2.75, 0.22), C('#8a5a3a'))
            m.box((gx + a, 2.75, gz + b), (0.3, 0.2, 0.3), C('#ffd38a', 1.4))
            cir(gx + a, gz + b, 0.16, 0, 3.0)
    ring = lambda r, yy: [(gx - r, yy, gz + r), (gx + r, yy, gz + r), (gx + r, yy, gz - r), (gx - r, yy, gz - r)]
    m.hull([ring(h + 0.9, 3.0), ring(h + 0.9, 3.18), ring(h * 0.55, 3.95), ring(h * 0.55, 4.05), ring(0.12, 4.75)], C('#553a2c'))
    m.blob((gx, 4.88, gz), (0.2, 0.25, 0.2), C('#c9a24a'), 0.05, 0)
    table(P, gx, 0.28, gz, 2.2, 1.2, 0.74, '#8a5a3a')
    for dz_ in (-1.3, 1.3):
        m.box((gx, 0.72, gz + dz_), (2.6, 0.09, 0.45), C('#8a5a3a'))
        for a in (-1.1, 1.1):
            m.box((gx + a, 0.49, gz + dz_), (0.1, 0.42, 0.4), C('#33303c'))
        blk(gx - 1.3, gx + 1.3, gz + dz_ - 0.23, gz + dz_ + 0.23, 0.28, 0.78)
    mug(P, gx - 0.4, 1.02, gz, 2)
    for a in (-0.7, 0.7):
        for b in (-1, 1):
            act('gazebo', 'Nongkrong di gazebo', 1, gx + a, 0.28, gz + b * 1.3, pi if b > 0 else 0.0, 'drink', (gx + a, gz + b * 2.05), hip=0.54)

    def tree(x, z, h_, dark=False):
        v = int(abs(x * 7 + z * 3)) % 4
        inst(('Pohon', dark, v), kit.m_tree(4.0, dark, 11 + v), x, 0, z, (x * 2.3) % 6.28, path=P, scale=h_ / 4.0)
        cir(x, z, 0.28, 0, 3.0)
    for x, z, h_ in ((-24, 6, 4.5), (-27, 13, 5.5), (-22, 21, 5.0), (-9, 22, 4.5), (-29, 26, 4.5), (-6, 7, 4.0), (28, 7, 5.0),
                     (29, 19, 4.5), (6, 26, 4.5), (22, 27, 5.0), (-16, 26.5, 4.0), (13, 27, 4.0)):
        tree(x, z, h_, int(x) % 3 == 0)
    # 187 pohon pinus mengelilingi kompleks (di luar pagar & di belakang gedung)
    rp, pines = random.Random(187), []
    while len(pines) < 187:
        x, z = rp.uniform(-45, 45), rp.uniform(-39.5, 39.5)
        if abs(x) <= 34.5 and -29.5 < z < 32.5:
            continue
        if all((x - a) ** 2 + (z - b) ** 2 > 2.4 ** 2 for a, b, _ in pines):
            pines.append((x, z, rp.uniform(5.5, 9.5)))
    for x, z, h_ in pines:
        v = int(abs(x * 13 + z * 7)) % 4
        inst(('Pinus', v), m_pine(7.0, 40 + v), x, 0, z, (x * 1.7 + z) % 6.28, path=P, scale=h_ / 7.0)
        cir(x, z, 0.3, 0, 4.0)
    W['pinus'] = len(pines)
    # lampu jalan (titiknya juga dipakai web untuk genangan cahaya di tanah)
    lamps = [(s * 2.75, z) for z in (5.2, 11.0, 18.2, 24.4) for s in (-1, 1)]
    lamps += [(s * x, 3.9) for x in (9.8, 16.6, 23.5) for s in (-1, 1)]
    lamps += [(px0 - 1.3, pz0 - 1.1), (px1 + 1.4, pz1 + 3.6), (-4.4, 29.0), (4.4, 29.0), (-27.0, -12.0), (27.0, -12.0),
              (-27.5, -28.0), (27.5, -28.0), (-12.0, -29.0), (12.0, -29.0), (-21.0, 13.0), (-9.0, 20.0)]
    for x, z in lamps:
        inst(('Lampu jalan',), m_street_lamp, x, 0, z, 0, path=P)
        cir(x, z, 0.16, 0, 3.6)
        W['lamps'].append(r3(x, z))
    for x in (-27.0, -20.0, -13.0, -6.5, 6.5, 13.0, 20.0, 27.0):      # bedeng bunga
        m = static(P, 'Taman')
        m.box((x, 0.15, 3.9), (3.0, 0.3, 1.0), C('#4a3426'))
        for k in range(5):
            m.blob((x - 1.15 + k * 0.58, 0.42, 3.9), (0.3, 0.24, 0.34), C('#e27aa0' if k % 2 else '#f2c94c'), 0.2, 0, k)
        blk(x - 1.5, x + 1.5, 3.4, 4.4, 0, 0.65)
    for x, z in ((-7.0, 17.0), (-21.0, 7.0), (-7.0, 27.0)):          # bangku taman
        m = static(P, 'Taman')
        m.box((x, 0.45, z), (1.9, 0.09, 0.5), C('#bd8456'))
        m.box((x, 0.78, z + 0.3), (1.9, 0.45, 0.07), C('#bd8456'), rx=-0.08)
        for a in (-0.8, 0.8):
            m.box((x + a, 0.22, z + 0.05), (0.09, 0.44, 0.44), C('#33303c'))
        blk(x - 0.95, x + 0.95, z - 0.25, z + 0.38, 0, 0.95)
        for a in (-0.45, 0.45):
            act('taman', 'Cari angin di taman', 1, x + a, 0, z, pi, 'relax', (x + a, z - 0.75), hip=0.54)
    for x, z in ((-2.4, 8), (2.4, 8), (-2.4, 15.5), (2.4, 15.5), (-2.4, 21), (2.4, 21), (-8, 11.6), (5, 11.6), (-2.4, 28), (2.4, 28)):
        m = static(P, 'Taman')
        m.box((x, 0.36, z), (0.15, 0.72, 0.15), C('#33303c'))
        m.box((x, 0.78, z), (0.18, 0.14, 0.18), C('#ffd38a', 1.8))
        cir(x, z, 0.12, 0, 0.9)

    def hedge(x_a, z_a, x_b, z_b):
        n = max(1, round(((x_b - x_a) ** 2 + (z_b - z_a) ** 2) ** 0.5 / 0.75))
        for k in range(n + 1):
            t = k / n
            x, z = x_a + (x_b - x_a) * t, z_a + (z_b - z_a) * t
            static(P, 'Taman').blob((x, 0.45, z), (0.5, 0.55, 0.5), C('#417f3c' if k % 2 else '#4f9a45'), 0.2, 0, k)
            cir(x, z, 0.45, 0, 1.0)
    hedge(-33, 30.5, -3.2, 30.5)
    hedge(3.2, 30.5, 33, 30.5)
    hedge(-33, 2.0, -33, 30)
    hedge(33, 2.0, 33, 30)
    for s in (-2.4, 2.4):
        box(P, s - 0.35, s + 0.35, 0, 2.7, 30.15, 30.85, C('#37333f'), 'Gerbang', 0.04, solid=True)
    box(P, -2.75, 2.75, 2.7, 3.35, 30.2, 30.8, C('#37333f'), 'Gerbang', 0.04)
    text_obj('ZAA OFFICE', 0, 3.02, 30.84, 0.38, 4.6, C('#d9ccff', 1.1), P, 'Tulisan gerbang')
    box(P, -12.6, -5.4, 0, 0.5, 24.0, 25.2, C('#a59b8c'), 'Taman', 0.08, solid=True)       # monumen nama
    box(P, -12.3, -5.7, 0.5, 2.2, 24.4, 24.75, C('#221d33'), 'Taman', 0.05)
    text_obj('ZAA OFFICE', -8.3, 1.35, 24.82, 0.75, 4.6, C('#f6f0ff', 1.0), P, 'Tulisan monumen', depth=0.03)
    logo('Logo taman', -11.35, 1.35, 24.8, 1.35, P)


# ------------------------------------------------------------------ lampu, kamera, render
def lighting():
    sc = bpy.context.scene
    w = bpy.data.worlds.new('Zaa langit')
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = rgb('#121a36')        # malam (sama dengan versi web)
    bg.inputs['Strength'].default_value = 0.35
    sun = bpy.data.lights.new('Bulan', 'SUN')
    sun.energy, sun.color, sun.angle = 0.35, (0.62, 0.72, 1.0), radians(3)
    o = bpy.data.objects.new('Matahari', sun)
    o.rotation_euler = (radians(44), radians(6), radians(28))
    coll('Lampu & Kamera').objects.link(o)
    halls = [dict(name=f'Koridor Lt{L}', L=L, x0=X0, x1=X1, z0=CB, z1=CF, kind='koridor') for L in range(1, 5)]
    for r in ROOMS + halls:
        w_, d = r['x1'] - r['x0'], r['z1'] - r['z0']
        n = 3 if w_ > 30 else 1
        for i in range(n):
            la = bpy.data.lights.new(f"Lampu {r['name']}", 'AREA')
            la.shape, la.size, la.size_y = 'RECTANGLE', w_ / n * 0.7, d * 0.6
            la.energy, la.color = w_ / n * d * 1.7, (1.0, 0.88, 0.72)
            if r['kind'] == 'bioskop':
                la.energy, la.color = w_ * d * 0.55, (0.75, 0.6, 1.0)
            la.use_shadow = False        # puluhan lampu berbayangan bikin buffer bayangan EEVEE penuh
            lo = bpy.data.objects.new(la.name, la)
            lo.location = B3(r['x0'] + w_ * (i + 0.5) / n, LY[r['L'] - 1] + CH - 0.08, (r['z0'] + r['z1']) / 2)
            coll(f"Lampu & Kamera/Lampu Lt{r['L']}").objects.link(lo)


def camera(name, pos, target, lens=35, ortho=None):
    cam = bpy.data.cameras.new(name)
    cam.lens = lens
    cam.clip_end = 500
    if ortho:
        cam.type, cam.ortho_scale = 'ORTHO', ortho
    o = bpy.data.objects.new(name, cam)
    o.location = B3(*pos)
    o.rotation_euler = (B3(*target) - B3(*pos)).to_track_quat('-Z', 'Y').to_euler()
    coll('Lampu & Kamera').objects.link(o)
    return o


def cameras():
    main_cam = camera('Cam luar · gedung', (46, 33, 62), (-1, 5.5, -2), lens=42)
    camera('Cam lt1 · denah', (0, 74, 37), (0, 0, -1.0), ortho=82)
    for L in range(2, 5):
        y = LY[L - 1]
        camera(f'Cam lt{L} · denah', (0, y + 62, 24), (0, y, -11.8), ortho=52)
    camera('Cam bilik · dalam', (1.4, LY[1] + 2.6, -9.9), (-7.5, LY[1] + 0.9, -4.0), lens=20)
    camera('Cam bioskop · dalam', (4.2, LY[2] + 2.9, -14.0), (15.0, LY[2] + 1.0, -22.5), lens=19)
    camera('Cam jalan · gerbang (Shift+`)', (0.0, 1.65, 29.0), (0.0, 4.5, 0), lens=22)
    bpy.context.scene.camera = main_cam


def setup_render(res=(1920, 1200)):
    sc = bpy.context.scene
    engines = [e.identifier for e in sc.render.bl_rna.properties['engine'].enum_items]
    sc.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in engines else 'BLENDER_EEVEE_NEXT'
    for k, v in (('taa_render_samples', 32), ('use_raytracing', False), ('use_shadows', True)):
        if hasattr(sc.eevee, k):
            setattr(sc.eevee, k, v)
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.view_settings.view_transform = 'AgX'
    try:
        sc.view_settings.look = 'AgX - Medium High Contrast'
    except TypeError:
        pass
    sc.view_settings.exposure = 0.1


# ------------------------------------------------------------------ utama
def remove_scene(name):
    sc = bpy.data.scenes.get(name)
    if not sc:
        return
    objs = list(sc.collection.all_objects)
    kids = []

    def walk(c):
        for k in c.children:
            walk(k)
            kids.append(k)
    walk(sc.collection)
    if len(bpy.data.scenes) == 1:
        bpy.data.scenes.new('Sementara')
    bpy.data.scenes.remove(sc)
    datas = []
    for o in objs:
        if o.users == 0 or not o.users_scene:
            datas.append(o.data)
            bpy.data.objects.remove(o)
    for c in kids:
        bpy.data.collections.remove(c)
    for d in set(datas):
        if d is None or d.users:
            continue
        if isinstance(d, bpy.types.Mesh):
            bpy.data.meshes.remove(d)
        elif isinstance(d, bpy.types.Light):
            bpy.data.lights.remove(d)
        elif isinstance(d, bpy.types.Camera):
            bpy.data.cameras.remove(d)


def main():
    global _logo_mat
    _logo_mat = None
    for cache in (kit._mats, kit._colls, kit._static, kit._cache, kit._count):
        cache.clear()
    SPOTS.clear()
    W.clear()
    W.update(boxes=[], circles=[], surfaces=[], ramps=[], people=[], acts=[], lamps=[])
    remove_scene(SCENE_NAME)
    scene = bpy.data.scenes.new(SCENE_NAME)
    if bpy.context.window:
        bpy.context.window.scene = scene
    if bpy.data.scenes.get('Sementara'):
        bpy.data.scenes.remove(bpy.data.scenes['Sementara'])
    for L in range(1, 5):
        coll(f'Lantai {L}')
    for name in ('Plafon', 'Atap', 'Halaman', 'Lampu & Kamera'):
        coll(name)
    staff = read_staff()
    structure()
    stairs()
    furnish(staff)
    missing = people(staff)
    ceilings()
    roof()
    cantilever()
    bay()
    yard()
    kit.flush_static()
    lighting()
    cameras()
    setup_render()
    tris = sum(len(p.vertices) - 2 for o in scene.collection.all_objects if o.type == 'MESH' for p in o.data.polygons)
    return {'scene': scene.name, 'objects': len(scene.collection.all_objects), 'triangles': tris, 'pegawai': len(W['people']),
            'tanpa_tempat': missing, 'kursi_bioskop': W.get('kursi_bioskop'), 'meja_billiard': W.get('meja_billiard'),
            'meja_bilik': {r['id']: r['n'] for r in ROOMS if r['kind'] == 'bilik'}}


def show_floor(L):
    """L = 1..4: potongan lantai itu (lantai di atasnya, plafonnya, dan atap disembunyikan); 0 = gedung utuh."""
    for k in range(1, 5):
        kit._colls[f'Lantai {k}'].hide_render = bool(L) and k > L
        kit._colls[f'Plafon/Plafon Lt{k}'].hide_render = bool(L) and k >= L
    kit._colls['Atap'].hide_render = bool(L)


if __name__ == '__main__' and bpy.app.background:
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    print('HASIL', main())
    sc = bpy.data.scenes[SCENE_NAME]
    for s in list(bpy.data.scenes):
        if s != sc:
            bpy.data.scenes.remove(s)
    for o in list(bpy.data.objects):
        if not o.users_scene:
            bpy.data.objects.remove(o)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'zaa-office-gedung.blend'))
    if '--render' in args:
        only = next((a.split('=', 1)[1].split(',') for a in args if a.startswith('--cam=')), None)
        sc.render.resolution_percentage = next((int(a.split('=', 1)[1]) for a in args if a.startswith('--scale=')), 100)
        for o in sorted((o for o in sc.collection.all_objects if o.type == 'CAMERA'), key=lambda o: o.name):
            tag = o.name.split(' ·')[0].replace('Cam ', '')
            if only and tag not in only:
                continue
            show_floor(int(tag[2]) if tag.startswith('lt') else 0)
            sc.camera = o
            sc.render.filepath = os.path.join(OUT, f'gedung-{tag}.png')
            bpy.ops.render.render(write_still=True, scene=sc.name)
            print('RENDER', sc.render.filepath)
