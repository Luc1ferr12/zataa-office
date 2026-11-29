# Kit low-poly Zaa Office: warna & material polos, pembangun mesh (bidang datar, sudut dipapas), perabot, karakter.
# Semua koordinat "web": x kanan, y atas, z depan. Dipakai build.py.
#   Di Blender yang kebuka: jalankan main() — dibuat di scene baru "Zaa Office", scene lain tidak disentuh.
import bpy, json, math, os, random, sys
from math import radians, sin, cos, pi
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, 'blender', 'out', 'polygon')


def B3(x, y, z):    # dunia web (x kanan, y atas, z depan) → Blender (Z atas)
    return Vector((x, -z, y))


# ------------------------------------------------------------------ warna & material
def lin(c):
    return ((c / 12.92) if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)


def rgb(h):
    h = h.lstrip('#')
    return tuple(lin(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)) + (1.0,)


def shade(h, k):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) for i in (0, 2, 4)]
    t, a = ((18, 12, 30) if k < 0 else (255, 250, 238)), abs(k)
    return '#%02x%02x%02x' % tuple(round(v + (t[i] - v) * a) for i, v in enumerate(c))


# palet "polygon": warna polos hangat
PAL = {
    'grass': '#7fb84e', 'trunk': '#7a5339', 'palmTrunk': '#a07a52', 'soil': '#4a3426',
    'walnut': '#8a5a3a', 'oak': '#c9965f', 'furn': '#8d5f3d', 'lightwood': '#d7ab76', 'slat': '#bb8152', 'slatdark': '#553a2c', 'deck': '#bd8456',
    'dark': '#37333f', 'black': '#1f1d26', 'steel': '#9a9fac', 'chrome': '#cdd2dc', 'leather': '#33303c', 'brass': '#c9a24a', 'gold': '#d4a73a',
    'white': '#f2efe8', 'marble': '#e9e3d8', 'glass': '#bfe6f5', 'water': '#3fc4df', 'pot': '#c46a45', 'potLight': '#e4ddd0',
    'sofa': '#5f55a0', 'navy': '#34457a', 'lampWarm': '#ffd38a', 'lampPurple': '#b07bff', 'bulb': '#fff1c4',
    'racks': '#161a24',
}
for _i, _c in enumerate(['#7c3aed', '#0891b2', '#db2777', '#65a30d', '#d97706', '#2563eb', '#e11d48', '#0d9488', '#ea580c', '#9333ea']):
    PAL[f'acc{_i}'] = PAL[f'rgb{_i}'] = _c
GLASS = {'glass': 0.07, 'glassRail': 0.07}
EMIT = ('lamp', 'bulb', 'sign', 'candle', 'rgb', 'tv', 'scr', 'ticker', 'cinema', 'racks')
_mats = {}


def mat(name, color=None, emit=0.0, alpha=1.0, rough=0.78, metal=0.0):
    """Material polos; nama unik per warna. `name` = kunci PAL; material jadi dikembalikan apa adanya."""
    if not isinstance(name, str):
        return name
    if color is None:
        color = PAL.get(name, '#ff00ff')
        if name in GLASS:
            alpha, rough = GLASS[name], 0.08
        if name.startswith(('scr', 'tv')) or name in ('ticker', 'cinema'):
            color, emit, rough = '#1a2350', 0.9, 0.3
        elif name == 'racks':
            color, emit = '#161a24', 0.3
        elif name == 'water':
            color, alpha, rough = '#3fc4df', 0.72, 0.05
        elif name.startswith(EMIT):
            emit = 2.2 if not name.startswith('sign') else 1.3
        if name in ('chrome', 'steel', 'brass', 'gold', 'copper'):
            metal, rough = 0.55, 0.38
    key = (name, color, round(emit, 2), round(alpha, 2))
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new(f'zaa_{name}')
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    col = rgb(color)
    b.inputs['Base Color'].default_value = col
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if 'Specular IOR Level' in b.inputs:
        b.inputs['Specular IOR Level'].default_value = 0.3
    if emit:
        b.inputs['Emission Color'].default_value = col
        b.inputs['Emission Strength'].default_value = emit
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        if hasattr(m, 'surface_render_method'):
            m.surface_render_method = 'BLENDED'
        m.use_backface_culling = False
    m.diffuse_color = (col[0], col[1], col[2], alpha)   # tampilan Solid view
    _mats[key] = m
    return m


def C(color, emit=0.0, alpha=1.0, **kw):   # material langsung dari warna hex
    return mat('c' + color.lstrip('#'), color, emit, alpha, **kw)


# ------------------------------------------------------------------ pembangun mesh (koordinat lokal = sumbu web)
class Mesh:
    def __init__(self):
        self.v, self.f, self.m, self.mats = [], [], [], []

    def mi(self, m):
        if isinstance(m, str):
            m = mat(m)
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def face(self, pts, m):
        n = len(self.v)
        self.v.extend((p[0], -p[2], p[1]) for p in pts)
        self.f.append(list(range(n, n + len(pts))))
        self.m.append(self.mi(m))

    def hull(self, rings, m, cap_bottom=True, cap_top=True, top=None):
        """Sambung beberapa cincin titik (jumlah sama, urutan berlawanan jarum jam dilihat dari atas)."""
        for a, b in zip(rings, rings[1:]):
            n = len(a)
            for i in range(n):
                j = (i + 1) % n
                self.face([a[i], a[j], b[j], b[i]], m)
        if cap_bottom:
            self.face(list(reversed(rings[0])), m)
        if cap_top:
            self.face(rings[-1], top or m)

    def box(self, c, s, m, ry=0.0, rx=0.0, bev=None, top=None, front=None, side=None):
        """Kotak dipapas (chamfer 1 segmen). c = pusat, s = (lebar x, tinggi y, tebal z)."""
        w, h, d = s
        if bev is None:
            bev = min(0.035, min(s) * 0.22)
        if min(s) < 0.045:
            bev = 0.0
        cy, sy, cx, sx = cos(ry), sin(ry), cos(rx), sin(rx)

        def T(px, py, pz):
            py2, pz2 = py * cx - pz * sx, py * sx + pz * cx
            return (c[0] + px * cy + pz2 * sy, c[1] + py2, c[2] - px * sy + pz2 * cy)
        H = (w / 2, h / 2, d / 2)
        mm = {(0, 1): side or m, (0, -1): side or m, (1, 1): top or m, (1, -1): m, (2, 1): front or m, (2, -1): m}

        def vert(sg, axis):      # titik sudut milik muka sumbu `axis`
            p = [sg[k] * (H[k] - (bev if k != axis else 0)) for k in range(3)]
            return T(*p)
        order = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        for axis in range(3):
            u, v = (axis + 1) % 3, (axis + 2) % 3
            for s_ in (1, -1):
                pts = []
                for a, b in (order if s_ > 0 else order[::-1]):
                    sg = [0, 0, 0]
                    sg[axis], sg[u], sg[v] = s_, a, b
                    pts.append(vert(sg, axis))
                self.face(pts, mm[(axis, s_)])
        if bev <= 0:
            return
        for axis in range(3):       # 12 rusuk papasan (sejajar sumbu `axis`)
            u, v = (axis + 1) % 3, (axis + 2) % 3
            for a in (-1, 1):
                for b in (-1, 1):
                    def at(t, face_axis):
                        sg = [0, 0, 0]
                        sg[axis], sg[u], sg[v] = t, a, b
                        return vert(sg, face_axis)
                    q = [at(-1, u), at(1, u), at(1, v), at(-1, v)]
                    if a * b < 0:
                        q = q[::-1]
                    self.face(q, (top or m) if (u == 1 and a > 0) or (v == 1 and b > 0) else m)
        for a in (-1, 1):           # 8 sudut
            for b in (-1, 1):
                for e in (-1, 1):
                    q = [vert((a, b, e), 0), vert((a, b, e), 1), vert((a, b, e), 2)]
                    if a * b * e < 0:
                        q = q[::-1]
                    self.face(q, (top or m) if b > 0 else m)

    def ring(self, cx, y, cz, rx, rz, n, rot=0.0):
        return [(cx + cos(rot + i * 2 * pi / n) * rx, y, cz - sin(rot + i * 2 * pi / n) * rz) for i in range(n)]

    def cyl(self, c, r0, r1, h, m, n=8, top=None, rot=0.0):
        x, y, z = c
        self.hull([self.ring(x, y - h / 2, z, r0, r0, n, rot), self.ring(x, y + h / 2, z, r1, r1, n, rot)], m, top=top)

    def beam(self, a, b, r0, r1, m, n=6):
        a, b = Vector(a), Vector(b)
        d = (b - a).normalized()
        u = d.orthogonal().normalized()
        v = d.cross(u)
        ring = lambda p, r: [tuple(p + (u * cos(i * 2 * pi / n) + v * sin(i * 2 * pi / n)) * r) for i in range(n)]
        self.hull([ring(a, r0), ring(b, r1)], m)

    def blob(self, c, r, m, jit=0.14, sub=1, seed=0):
        """Bola low-poly tak rata (icosphere diacak)."""
        t = (1 + 5 ** 0.5) / 2
        V = [Vector(p).normalized() for p in ((-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t),
                                              (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1))]
        F = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
             (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
        for _ in range(sub):
            mid, F2 = {}, []

            def half(i, j):
                k = (min(i, j), max(i, j))
                if k not in mid:
                    V.append((V[i] + V[j]).normalized())
                    mid[k] = len(V) - 1
                return mid[k]
            for a, b, e in F:
                ab, be, ea = half(a, b), half(b, e), half(e, a)
                F2 += [(a, ab, ea), (b, be, ab), (e, ea, be), (ab, be, ea)]
            F = F2
        rn = random.Random(seed)
        P = []
        for v in V:
            k = 1 + rn.uniform(-jit, jit)
            P.append((c[0] + v.x * r[0] * k, c[1] + v.y * r[1] * k, c[2] + v.z * r[2] * k))
        for f in F:
            self.face([P[i] for i in f], m)

    def mesh(self, name):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        for m in self.mats:
            me.materials.append(m)
        me.polygons.foreach_set('material_index', self.m)
        me.update()
        return me


# ------------------------------------------------------------------ koleksi & objek
_colls, _static, _cache, _count = {}, {}, {}, {}
CTX = {'path': 'Lain-lain'}    # koleksi tujuan benda baru


def coll(path):
    """'Lantai 2/Bilik Trading' → koleksi bertingkat di bawah scene."""
    if path in _colls:
        return _colls[path]
    parent_path, _, name = path.rpartition('/')
    parent = coll(parent_path) if parent_path else bpy.context.scene.collection
    c = bpy.data.collections.new(name)
    parent.children.link(c)
    _colls[path] = c
    return c


def static(path, kind='Bangunan'):
    key = (path, kind)
    if key not in _static:
        _static[key] = Mesh()
    return _static[key]


def flush_static():
    for (path, kind), m in _static.items():
        if m.f:
            short = path.split('/')[-1]
            o = bpy.data.objects.new(f'{kind} · {short}', m.mesh(f'{kind}_{short}'))
            coll(path).objects.link(o)
    _static.clear()


def inst(key, build, x, y, z, ry=0.0, name=None, path=None, scale=1.0):
    """Objek perabot: mesh dibuat sekali per `key`, dipakai bareng (ubah 1 mesh = semua ikut)."""
    if key not in _cache:
        m = Mesh()
        build(m)
        _cache[key] = m.mesh(str(key[0]) if isinstance(key, tuple) else str(key))
    base = name or (key[0] if isinstance(key, tuple) else key)
    _count[base] = _count.get(base, 0) + 1
    o = bpy.data.objects.new(f'{base} {_count[base]:02d}', _cache[key])
    o.location = B3(x, y, z)
    o.rotation_euler.z = ry
    o.scale = (scale,) * 3
    coll(path or CTX['path']).objects.link(o)
    return o


# ------------------------------------------------------------------ perabot (pivot di lantai, hadap +z)
def m_office_chair(fab):
    def f(m):
        dk = C('#2c2a34')
        for i in range(5):
            a = i * 2 * pi / 5
            tip = (cos(a) * 0.3, 0.07, sin(a) * 0.3)
            m.beam((0, 0.11, 0), tip, 0.035, 0.022, dk, 5)
            m.blob((tip[0], 0.045, tip[2]), (0.045, 0.045, 0.045), C('#16151b'), 0, 0)
        m.cyl((0, 0.27, 0), 0.045, 0.03, 0.32, 'chrome', 6)
        m.box((0, 0.46, 0.01), (0.52, 0.1, 0.5), fab, bev=0.04)
        m.box((0, 0.62, -0.25), (0.08, 0.28, 0.05), dk, rx=0.1)
        m.hull([[(-0.22, 0.66, -0.23), (0.22, 0.66, -0.23), (0.22, 0.66, -0.30), (-0.22, 0.66, -0.30)],
                [(-0.25, 0.9, -0.25), (0.25, 0.9, -0.25), (0.25, 0.9, -0.34), (-0.25, 0.9, -0.34)],
                [(-0.17, 1.12, -0.29), (0.17, 1.12, -0.29), (0.17, 1.12, -0.35), (-0.17, 1.12, -0.35)]], mat(fab))
        for s in (-1, 1):
            m.box((s * 0.29, 0.58, -0.08), (0.04, 0.2, 0.05), dk)
            m.box((s * 0.29, 0.69, 0.0), (0.075, 0.045, 0.3), dk)
    return f


def m_gaming_chair(acc):
    def f(m):
        dk, body = C('#2a2833'), C('#35323f')
        for i in range(5):
            a = i * 2 * pi / 5 + 0.3
            tip = (cos(a) * 0.34, 0.07, sin(a) * 0.34)
            m.beam((0, 0.12, 0), tip, 0.045, 0.025, dk, 5)
            m.blob((tip[0], 0.05, tip[2]), (0.05, 0.05, 0.05), C('#15141a'), 0, 0)
        m.cyl((0, 0.28, 0), 0.055, 0.04, 0.3, 'chrome', 6)
        m.box((0, 0.47, 0.02), (0.56, 0.13, 0.54), body, bev=0.045)
        for s in (-1, 1):
            m.box((s * 0.25, 0.53, 0.02), (0.09, 0.08, 0.5), acc)
            m.box((s * 0.33, 0.6, -0.1), (0.05, 0.2, 0.06), dk)
            m.box((s * 0.33, 0.72, -0.02), (0.09, 0.05, 0.32), dk)

        def slab(y0, w0, z0, y1, w1, z1, mm):
            m.hull([[(-w0, y0, z0), (w0, y0, z0), (w0, y0, z0 - 0.1), (-w0, y0, z0 - 0.1)],
                    [(-w1, y1, z1), (w1, y1, z1), (w1, y1, z1 - 0.1), (-w1, y1, z1 - 0.1)]], mm)
        slab(0.53, 0.22, -0.2, 0.9, 0.29, -0.25, body)
        slab(0.9, 0.29, -0.25, 1.2, 0.25, -0.3, body)
        slab(1.2, 0.25, -0.3, 1.42, 0.14, -0.33, body)
        m.box((0, 0.94, -0.235), (0.16, 0.62, 0.02), acc, rx=-0.13)
        m.box((0, 1.24, -0.285), (0.26, 0.14, 0.07), C('#1c1b22'), rx=-0.13)
    return f


def m_stool(fab):
    def f(m):
        for sx in (-1, 1):
            for sz in (-1, 1):
                m.beam((sx * 0.17, 0, sz * 0.17), (sx * 0.08, 0.45, sz * 0.08), 0.022, 0.028, C('#4a4552'), 5)
        m.cyl((0, 0.2, 0), 0.15, 0.15, 0.025, 'steel', 8)
        m.cyl((0, 0.47, 0), 0.2, 0.23, 0.07, fab, 9)
        m.cyl((0, 0.515, 0), 0.22, 0.17, 0.035, fab, 9)
    return f


def m_sofa(w, fab, seats, face_up):
    def f(m):
        base = PAL.get(fab, fab if fab.startswith('#') else '#5f55a0')
        a, b, c = C(base), C(shade(base, -0.18)), C(shade(base, 0.12))
        s = -1 if face_up else 1                     # sisi sandaran
        for sx in (-1, 1):
            for sz in (-1, 1):
                m.cyl((sx * (w / 2 - 0.14), 0.05, sz * 0.36), 0.03, 0.045, 0.1, C('#3a2a1e'), 6)
        m.box((0, 0.25, 0), (w, 0.3, 0.96), b, bev=0.05)
        m.box((0, 0.65, s * 0.38), (w - 0.1, 0.55, 0.22), a, rx=s * 0.1, bev=0.08)
        for sx in (-1, 1):
            m.box((sx * (w / 2 - 0.12), 0.52, 0), (0.24, 0.34, 0.98), a, bev=0.08)
        sw = (w - 0.48) / seats
        for i in range(seats):
            x = -w / 2 + 0.24 + sw * (i + 0.5)
            m.box((x, 0.47, -s * 0.08), (sw - 0.035, 0.17, 0.72), c, bev=0.06)
            m.box((x, 0.73, s * 0.24), (sw - 0.08, 0.34, 0.14), c, rx=s * 0.18, bev=0.06)
        m.box((-w / 2 + 0.45, 0.7, s * 0.1), (0.3, 0.3, 0.12), C('#e8b552'), ry=0.35, rx=s * 0.3, bev=0.05)
    return f


def leaf(m, base, ang, length, rise, width, mm):
    """Daun lipat: dua segitiga naik lalu turun."""
    dx, dz = cos(ang), sin(ang)
    px, pz = -dz * width, dx * width
    a = Vector(base)
    mid = a + Vector((dx * length * 0.55, rise, dz * length * 0.55))
    tip = a + Vector((dx * length, rise * 0.55, dz * length))
    l = mid + Vector((px, -0.025, pz))
    r = mid - Vector((px, 0.025, pz))
    for tri in ((a, l, mid), (a, mid, r), (l, tip, mid), (mid, tip, r)):
        m.face([tuple(p) for p in tri], mm)


def m_plant(h, light, seed):
    def f(m):
        rn = random.Random(seed)
        pot = C('#e4ddd0' if light else '#c46a45')
        m.cyl((0, 0.22, 0), 0.17, 0.25, 0.44, pot, 8)
        m.cyl((0, 0.455, 0), 0.275, 0.275, 0.06, pot, 8)
        m.cyl((0, 0.49, 0), 0.23, 0.23, 0.012, 'soil', 8)
        greens = [C('#4f9a45'), C('#6fb84c'), C('#34743c')]
        m.beam((0, 0.45, 0), (0.02, 0.5 + h * 0.5, 0), 0.025, 0.012, C('#5d7a38'), 5)
        n = int(10 + h * 6)
        for i in range(n):
            t = i / n
            leaf(m, (0, 0.5 + t * h * 0.55, 0), i * 2.4 + rn.random(), 0.28 + (1 - t) * 0.25 + rn.random() * 0.1,
                 0.14 + t * 0.25 + rn.random() * 0.1, 0.09 + rn.random() * 0.04, greens[i % 3])
    return f


def m_tree(h, dark, seed):
    def f(m):
        rn = random.Random(seed)
        tr = mat('trunk')
        m.beam((0, 0, 0), (0.06, h * 0.55, 0.02), h * 0.065, h * 0.032, tr, 6)
        for k in range(3):
            a = k * 2.2 + rn.random()
            m.beam((0.03, h * 0.35 + k * h * 0.05, 0), (cos(a) * h * 0.2, h * 0.62, sin(a) * h * 0.2), h * 0.025, h * 0.01, tr, 5)
        cols = ['#356f3d', '#4f9a45', '#2f6436'] if dark else ['#4f9a45', '#7cbc52', '#418a3f']
        blobs = [(0, 0.72, 0, 0.27), (-0.18, 0.62, 0.08, 0.18), (0.2, 0.64, -0.05, 0.2), (0.02, 0.9, 0.02, 0.17), (0.05, 0.62, 0.18, 0.17)]
        for i, (x, y, z, r) in enumerate(blobs):
            m.blob((x * h, y * h, z * h), (r * h, r * h * 0.85, r * h), C(cols[i % 3]), 0.2, 0 if i else 1, seed + i)
    return f


def m_palm(h, seed):
    def f(m):
        rn = random.Random(seed)
        tr = mat('palmTrunk')
        n = 6
        for k in range(n):
            a = (0.3 * (k / n) ** 1.6, h * k / n, 0)
            b = (0.3 * ((k + 1) / n) ** 1.6, h * (k + 1) / n, 0)
            r = 0.17 - 0.012 * k
            m.beam(a, b, r, r * 0.78, tr, 7)
        top = (0.3, h, 0)
        for i in range(9):
            a = i * 2 * pi / 9 + rn.random() * 0.3
            leaf(m, top, a, 1.5 + rn.random() * 0.4, 0.45 if i % 2 else 0.05, 0.28, C('#5aa843' if i % 2 else '#7cc24e'))
        for i in range(3):
            m.blob((0.3 + cos(i * 2.1) * 0.13, h - 0.08, sin(i * 2.1) * 0.13), (0.11, 0.12, 0.11), C('#8a5a2c'), 0.05, 0, i)
    return f


def m_bush(r, col, seed):
    def f(m):
        rn = random.Random(seed)
        m.blob((0, r * 0.55, 0), (r, r * 0.72, r), C(col), 0.2, 1, seed)
        for i in range(2):
            a = rn.random() * 6.28
            m.blob((cos(a) * r * 0.65, r * 0.38, sin(a) * r * 0.65), (r * 0.55,) * 3, C(shade(col, 0.1)), 0.22, 0, seed + i + 1)
    return f


def m_frame(w, h, pal):
    def f(m):
        m.box((0, 0, 0), (w + 0.12, h + 0.12, 0.05), C('#3a2a22'))
        m.box((0, 0, 0.02), (w, h, 0.03), 'white', bev=0)
        m.face([(-w * 0.45, -h * 0.4, 0.04), (-w * 0.05, h * 0.18, 0.04), (w * 0.3, -h * 0.4, 0.04)], pal[0])
        m.face([(-w * 0.05, -h * 0.4, 0.045), (w * 0.22, h * 0.0, 0.045), (w * 0.45, -h * 0.4, 0.045)], pal[1])
        m.face([(cos(i * pi / 4) * h * 0.13 + w * 0.22, sin(i * pi / 4) * h * 0.13 + h * 0.22, 0.046) for i in range(8)], pal[2])
    return f


def m_bookshelf(w, h, seed):
    def f(m):
        rn = random.Random(seed)
        wd, dk = mat('furn'), C('#5c3d28')
        for sx in (-1, 1):
            m.box((sx * (w / 2 - 0.03), h / 2, 0), (0.06, h, 0.42), wd)
        m.box((0, h / 2, -0.19), (w - 0.1, h, 0.03), dk)
        rows = max(1, int(h / 0.48))
        for k in range(rows + 1):
            y = 0.05 + k * (h - 0.08) / rows
            m.box((0, y, 0), (w - 0.08, 0.05, 0.4), wd)
        cols = ['#c2483f', '#3f7fc0', '#e0ac3f', '#4f9a5f', '#8a5ac0', '#e9e2d4', '#d9773a']
        for k in range(rows):
            y = 0.075 + k * (h - 0.08) / rows
            x = -w / 2 + 0.1
            while x < w / 2 - 0.14:
                if rn.random() < 0.14:
                    if rn.random() < 0.5:
                        m.blob((x + 0.1, y + 0.1, 0.02), (0.09, 0.09, 0.09), C(rn.choice(cols)), 0.1, 0, int(x * 99))
                    x += 0.22
                    continue
                bw, bh = rn.uniform(0.045, 0.085), rn.uniform(0.2, min(0.36, (h - 0.1) / rows - 0.07))
                m.box((x + bw / 2, y + bh / 2, 0.04), (bw - 0.008, bh, 0.24), C(rn.choice(cols)), bev=0.008)
                x += bw
    return f


# ------------------------------------------------------------------ benda meja & dekorasi (nuansa polygon office)
def m_mug(col):
    def f(m):
        m.cyl((0, 0.055, 0), 0.04, 0.047, 0.11, C(col), 8, top=C('#4a2c1c'))
        m.box((0.062, 0.058, 0), (0.03, 0.06, 0.018), C(col), bev=0)
    return f


def m_papers(seed):
    def f(m):
        rn = random.Random(seed)
        y = 0.0
        for i in range(rn.randint(3, 6)):
            m.box((rn.uniform(-0.015, 0.015), y + 0.007, rn.uniform(-0.015, 0.015)), (0.21, 0.012, 0.29),
                  C(rn.choice(['#f4f1e8', '#f4f1e8', '#e8e2d0', '#f2d777'])), ry=rn.uniform(-0.3, 0.3), bev=0)
            y += 0.013
        m.box((0.03, y + 0.008, 0.02), (0.018, 0.016, 0.15), C('#2f5fb0'), ry=0.6, bev=0)
    return f


def m_books(seed):
    def f(m):
        rn = random.Random(seed)
        y = 0.0
        for i in range(rn.randint(2, 4)):
            h = rn.uniform(0.03, 0.055)
            m.box((0, y + h / 2, 0), (rn.uniform(0.18, 0.24), h - 0.004, rn.uniform(0.24, 0.3)),
                  C(rn.choice(['#c2483f', '#3f7fc0', '#e0ac3f', '#4f9a5f', '#8a5ac0'])), ry=rn.uniform(-0.25, 0.25), bev=0.006)
            y += h
    return f


def m_tower(acc):
    def f(m):
        m.box((0, 0.24, 0), (0.2, 0.46, 0.44), C('#2b2935'), bev=0.02)
        m.box((0, 0.24, 0.225), (0.15, 0.4, 0.012), C('#17161d'), bev=0)
        for k in range(3):
            m.box((0, 0.12 + k * 0.12, 0.235), (0.1, 0.014, 0.006), acc, bev=0)
        m.box((0.104, 0.26, 0.0), (0.006, 0.28, 0.28), C('#4a6a86', alpha=0.6), bev=0)
    return f


def m_desk_lamp(col):
    def f(m):
        c, dk = C(col), C('#2c2a34')
        m.cyl((0, 0.015, 0), 0.09, 0.075, 0.03, dk, 8)
        m.beam((0, 0.02, 0), (-0.08, 0.28, 0), 0.012, 0.012, dk, 5)
        m.beam((-0.08, 0.28, 0), (0.09, 0.42, 0), 0.012, 0.012, dk, 5)
        m.cyl((0.12, 0.39, 0), 0.1, 0.045, 0.1, c, 8)
        m.cyl((0.12, 0.337, 0), 0.07, 0.07, 0.006, C('#fff2c2', 2.5), 8)
    return f


def m_box(seed):
    def f(m):
        rn = random.Random(seed)
        card, tape = C('#c99a62'), C('#a9794a')
        w, h, d = rn.uniform(0.4, 0.62), rn.uniform(0.28, 0.45), rn.uniform(0.34, 0.5)
        m.box((0, h / 2, 0), (w, h, d), card, bev=0.015)
        m.box((0, h + 0.004, 0), (w * 0.98, 0.006, 0.09), tape, bev=0)
        m.box((0, h * 0.55, d / 2 + 0.003), (0.09, h * 0.9, 0.005), tape, bev=0)
        if rn.random() < 0.6:
            m.box((0.04, h + 0.14, -0.02), (w * 0.7, 0.26, d * 0.72), C('#d6aa72'), ry=rn.uniform(-0.4, 0.4), bev=0.015)
    return f


def m_cooler(m):
    w = C('#e9ecf0')
    m.box((0, 0.5, 0), (0.38, 1.0, 0.38), w, bev=0.04)
    m.box((0, 0.74, 0.19), (0.24, 0.2, 0.02), C('#3a3f4c'))
    for s, c in ((-1, '#3f8fd8'), (1, '#d8503f')):
        m.box((s * 0.05, 0.78, 0.215), (0.035, 0.05, 0.035), C(c))
    water = C('#7cc9ee', alpha=0.65)
    m.cyl((0, 1.07, 0), 0.07, 0.15, 0.1, water, 9)
    m.cyl((0, 1.31, 0), 0.17, 0.17, 0.38, water, 9)
    m.cyl((0, 1.52, 0), 0.17, 0.08, 0.05, water, 9)


def m_bin(m):
    m.cyl((0, 0.18, 0), 0.12, 0.165, 0.36, C('#59606e'), 8, top=C('#262a33'))
    m.blob((0.03, 0.37, 0.02), (0.08, 0.06, 0.08), C('#f0ede4'), 0.3, 0, 3)


def m_cork(seed, w=1.5, h=0.95):
    def f(m):
        rn = random.Random(seed)
        m.box((0, 0, 0), (w + 0.1, h + 0.1, 0.05), C('#6e4a30'))
        m.box((0, 0, 0.02), (w, h, 0.02), C('#c6935a'), bev=0)
        for gx in range(4):
            for gy in range(2):
                if rn.random() < 0.18:
                    continue
                x = -w / 2 + w * (gx + 0.5) / 4 + rn.uniform(-0.06, 0.06)
                y = -h / 2 + h * (gy + 0.5) / 2 + rn.uniform(-0.05, 0.05)
                pw, ph = rn.uniform(0.17, 0.27), rn.uniform(0.19, 0.3)
                z = 0.034 + rn.random() * 0.004
                m.box((x, y, z), (pw, ph, 0.004), C(rn.choice(['#f6f2e6', '#f6f2e6', '#f7dc5a', '#f6a0b4', '#9ad8c0', '#a8cdf2'])),
                      bev=0)
                for k in range(rn.randint(1, 3)):
                    m.box((x - pw * 0.08, y + ph * 0.18 - k * 0.055, z + 0.004), (pw * rn.uniform(0.45, 0.7), 0.012, 0.002), C('#6a6a78'), bev=0)
                m.blob((x, y + ph / 2 - 0.025, z + 0.012), (0.018,) * 3, C(rn.choice(['#d8433f', '#3f6fd8', '#3fa35a'])), 0, 0)
    return f


def m_whiteboard(seed, w=2.0, h=1.15):
    def f(m):
        rn = random.Random(seed)
        m.box((0, 0, 0), (w + 0.08, h + 0.08, 0.05), 'chrome')
        m.box((0, 0, 0.02), (w, h, 0.02), C('#fbfbf8', rough=0.35), bev=0)
        x = -w * 0.38
        for k in range(5):
            bh = rn.uniform(0.15, 0.55)
            m.box((x + k * 0.14, -h * 0.34 + bh / 2, 0.033), (0.09, bh, 0.004), C(['#3f7fd8', '#e0603f', '#3fa35a', '#e0ac3f', '#8a5ac0'][k]), bev=0)
        for k in range(4):
            lw = rn.uniform(0.3, 0.7)
            m.box((w * 0.12 + lw / 2 - 0.05, h * 0.25 - k * 0.14, 0.033), (lw, 0.018, 0.004), C('#3a3f55'), bev=0)
        m.box((0, -h / 2 - 0.06, 0.07), (w * 0.8, 0.03, 0.1), 'chrome')
        for k, c in enumerate(['#d8433f', '#2f5fb0', '#2f2f36']):
            m.box((-0.3 + k * 0.2, -h / 2 - 0.03, 0.08), (0.13, 0.028, 0.028), C(c), bev=0.008)
    return f


def m_clock(m):
    m.face([(cos(i * pi / 6) * 0.24, sin(i * pi / 6) * 0.24, 0.045) for i in range(12)], C('#f7f5ee'))
    rim = lambda r, z: [(cos(i * pi / 6) * r, sin(i * pi / 6) * r, z) for i in range(12)]
    a, b = rim(0.28, 0.0), rim(0.28, 0.05)
    for i in range(12):
        j = (i + 1) % 12
        m.face([a[i], a[j], b[j], b[i]], C('#33303c'))
        m.face([b[i], b[j], rim(0.235, 0.05)[j], rim(0.235, 0.05)[i]], C('#33303c'))
    m.box((0.0, 0.07, 0.055), (0.022, 0.16, 0.008), C('#23212a'), bev=0)
    m.box((0.05, 0.0, 0.06), (0.12, 0.016, 0.008), C('#d8433f'), bev=0)


def m_window(w=1.5, h=1.25):
    def f(m):
        fr = C('#5c5866')
        m.box((0, 0, 0), (w, h, 0.03), C('#bfe4f6', 0.7), bev=0)
        for y in (-h / 2, h / 2):
            m.box((0, y, 0.025), (w + 0.1, 0.07, 0.07), fr)
        for x in (-w / 2, 0, w / 2):
            m.box((x, 0, 0.025), (0.06, h, 0.06), fr)
        k = h / 2 - 0.1
        while k > -h / 2 + 0.25:
            m.box((0, k, 0.06), (w - 0.06, 0.035, 0.05), C('#e9e4d8'), rx=0.45, bev=0)
            k -= 0.085
    return f


def m_printer(m):
    m.box((0, 0.36, 0), (0.75, 0.72, 0.55), C('#8a8f9c'), bev=0.03)
    m.box((0, 0.16, 0.28), (0.62, 0.2, 0.015), C('#6b707e'), bev=0)
    m.box((0, 0.9, 0), (0.68, 0.34, 0.5), C('#e4e6ea'), bev=0.05)
    m.box((0, 1.09, -0.03), (0.6, 0.05, 0.4), C('#3a3e4a'))
    m.box((0, 0.84, 0.28), (0.44, 0.03, 0.14), C('#f4f1e8'), rx=0.15, bev=0)
    m.box((0.22, 0.99, 0.255), (0.14, 0.08, 0.012), C('#4fd8a0', 1.5), bev=0)


def m_aircon(m):
    m.box((0, 0, 0), (1.2, 0.32, 0.24), C('#eef0ee'), bev=0.07)
    m.box((0, -0.1, 0.12), (1.0, 0.035, 0.02), C('#8a8f96'), bev=0)
    m.box((0.46, 0.04, 0.125), (0.06, 0.025, 0.006), C('#4fe0a0', 2.0), bev=0)


# ------------------------------------------------------------------ karakter low-poly
SKINS = ['#e8b48a', '#d99a6c', '#f0c4a0', '#c4845a']
HAIRS = ['#2a1c14', '#1c1a1e', '#4a2c18', '#6a3a1c', '#1c1a1e']


def m_person(color, female, hijab, seated, seed):
    def f(m):
        rn = random.Random(seed)
        skin, shirt = C(SKINS[seed % len(SKINS)]), C(color)
        pants = C(rn.choice(['#33405c', '#2f2d38', '#5a4a3c', '#46586e']))
        shoe, hair = C('#231f26'), C(HAIRS[seed % len(HAIRS)])
        hip = 0.56 if seated else 0.9
        for s in (-1, 1):
            x = s * 0.11
            if seated:      # paha ke depan, betis turun
                m.beam((x, hip, -0.02), (x, hip + 0.01, 0.38), 0.095, 0.078, pants, 6)
                m.beam((x, hip + 0.02, 0.38), (x, 0.1, 0.4), 0.072, 0.052, pants, 6)
                m.box((x, 0.05, 0.45), (0.12, 0.1, 0.24), shoe, bev=0.03)
            else:
                m.beam((x, hip, 0), (x, 0.5, 0.01), 0.095, 0.075, pants, 6)
                m.beam((x, 0.52, 0.01), (x, 0.09, 0), 0.073, 0.052, pants, 6)
                m.box((x, 0.05, 0.05), (0.12, 0.1, 0.24), shoe, bev=0.03)

        def quad(y, w, d, z=0.0):
            c = 0.45
            return [(-w, y, z + d * c), (-w * c, y, z + d), (w * c, y, z + d), (w, y, z + d * c),
                    (w, y, z - d * c), (w * c, y, z - d), (-w * c, y, z - d), (-w, y, z - d * c)]
        waist = 0.15 if female else 0.17
        m.hull([quad(hip - 0.06, 0.18, 0.13), quad(hip + 0.07, 0.18, 0.125)], pants)
        m.hull([quad(hip + 0.07, waist, 0.115), quad(hip + 0.36, 0.2 if female else 0.23, 0.14, 0.01),
                quad(hip + 0.53, 0.2 if female else 0.24, 0.1)], shirt)
        m.cyl((0, hip + 0.57, 0), 0.062, 0.055, 0.09, skin, 6)
        sh = hip + 0.48
        for s in (-1, 1):
            x = s * (0.23 if female else 0.265)
            if seated:      # lengan ke keyboard
                elbow, hand = (x * 1.08, sh - 0.25, 0.1), (s * 0.12, hip + 0.28, 0.43)
            else:
                elbow, hand = (x * 1.14, sh - 0.28, 0.0), (x * 1.16, sh - 0.55, 0.05)
            m.beam((x, sh, 0), elbow, 0.072, 0.052, shirt, 6)
            m.beam(elbow, hand, 0.048, 0.035, skin, 6)
            m.blob(hand, (0.045, 0.04, 0.055), skin, 0.05, 0)
        hy = hip + 0.76
        m.blob((0, hy, 0.005), (0.135, 0.165, 0.14), skin, 0.03, 1, 1)
        for s in (-1, 1):
            m.box((s * 0.048, hy + 0.012, 0.136), (0.026, 0.028, 0.012), C('#1c1a22'), bev=0)
        m.box((0, hy - 0.035, 0.145), (0.028, 0.04, 0.025), skin, bev=0.008)
        if hijab:
            cloth = C(shade(color, 0.28))
            m.blob((0, hy + 0.045, -0.035), (0.17, 0.18, 0.15), cloth, 0.05, 1, seed)
            for s in (-1, 1):
                m.blob((s * 0.12, hy - 0.04, 0.025), (0.06, 0.15, 0.09), cloth, 0.05, 0, seed)
            m.hull([quad(hip + 0.4, 0.2, 0.135, 0.015), quad(hy - 0.12, 0.1, 0.1, 0.0)], cloth)
        else:
            m.blob((0, hy + 0.085, -0.025), (0.155, 0.12, 0.16), hair, 0.12, 1, seed)
            if female:
                m.blob((0, hy - 0.02, -0.095), (0.14, 0.19, 0.09), hair, 0.12, 1, seed + 1)
                if seed % 3 == 0:
                    m.blob((0, hy + 0.17, -0.1), (0.075,) * 3, hair, 0.1, 0, seed)
            else:
                m.blob((0.04, hy + 0.13, 0.07), (0.1, 0.06, 0.08), hair, 0.15, 0, seed + 2)
                if seed % 4 == 1:
                    for s in (-1, 1):
                        m.box((s * 0.05, hy + 0.012, 0.15), (0.075, 0.055, 0.012), C('#2a2a33', alpha=0.45), bev=0)
    return f


def person_rig(color, female, hijab, seed):
    """Orang yang sama dengan m_person, dipotong per tulang untuk dianimasikan di web (pose berdiri, kaki di y=0).
    Kembalikan (sendi, mesh): sendi = [(induk, pivot)], mesh[i] = bagian yang ikut tulang i.
    Tulang: 0 badan · 1 paha kiri · 2 betis kiri · 3 paha kanan · 4 betis kanan · 5 lengan kiri · 6 lengan bawah kiri
    · 7 lengan kanan · 8 lengan bawah kanan  (kiri = x negatif)."""
    rn = random.Random(seed)
    skin, shirt = C(SKINS[seed % len(SKINS)]), C(color)
    pants = C(rn.choice(['#33405c', '#2f2d38', '#5a4a3c', '#46586e']))
    shoe, hair = C('#231f26'), C(HAIRS[seed % len(HAIRS)])
    hip = 0.9
    P = [Mesh() for _ in range(9)]
    joints = [(-1, (0, hip, 0))]
    for k, s in enumerate((-1, 1)):
        x = s * 0.11
        thigh, shin = P[1 + k * 2], P[2 + k * 2]
        thigh.beam((x, hip, 0), (x, 0.5, 0.01), 0.095, 0.075, pants, 6)
        shin.beam((x, 0.52, 0.01), (x, 0.09, 0), 0.073, 0.052, pants, 6)
        shin.box((x, 0.05, 0.05), (0.12, 0.1, 0.24), shoe, bev=0.03)
        joints += [(0, (x, hip, 0)), (1 + k * 2, (x, 0.51, 0.01))]
    sh = hip + 0.48
    for k, s in enumerate((-1, 1)):
        x = s * (0.23 if female else 0.265)
        elbow, hand = (x * 1.14, sh - 0.28, 0.0), (x * 1.16, sh - 0.55, 0.03)
        upper, fore = P[5 + k * 2], P[6 + k * 2]
        upper.beam((x, sh, 0), elbow, 0.072, 0.052, shirt, 6)
        fore.beam(elbow, hand, 0.048, 0.035, skin, 6)
        fore.blob(hand, (0.045, 0.04, 0.055), skin, 0.05, 0)
        joints += [(0, (x, sh, 0)), (5 + k * 2, elbow)]
    m = P[0]

    def quad(y, w, d, z=0.0):
        c = 0.45
        return [(-w, y, z + d * c), (-w * c, y, z + d), (w * c, y, z + d), (w, y, z + d * c),
                (w, y, z - d * c), (w * c, y, z - d), (-w * c, y, z - d), (-w, y, z - d * c)]
    waist = 0.15 if female else 0.17
    m.hull([quad(hip - 0.06, 0.18, 0.13), quad(hip + 0.07, 0.18, 0.125)], pants)
    m.hull([quad(hip + 0.07, waist, 0.115), quad(hip + 0.36, 0.2 if female else 0.23, 0.14, 0.01),
            quad(hip + 0.53, 0.2 if female else 0.24, 0.1)], shirt)
    m.cyl((0, hip + 0.57, 0), 0.062, 0.055, 0.09, skin, 6)
    hy = hip + 0.76
    m.blob((0, hy, 0.005), (0.135, 0.165, 0.14), skin, 0.03, 1, 1)
    for s in (-1, 1):
        m.box((s * 0.048, hy + 0.012, 0.136), (0.026, 0.028, 0.012), C('#1c1a22'), bev=0)
    m.box((0, hy - 0.035, 0.145), (0.028, 0.04, 0.025), skin, bev=0.008)
    if hijab:
        cloth = C(shade(color, 0.28))
        m.blob((0, hy + 0.045, -0.035), (0.17, 0.18, 0.15), cloth, 0.05, 1, seed)
        for s in (-1, 1):
            m.blob((s * 0.12, hy - 0.04, 0.025), (0.06, 0.15, 0.09), cloth, 0.05, 0, seed)
        m.hull([quad(hip + 0.4, 0.2, 0.135, 0.015), quad(hy - 0.12, 0.1, 0.1, 0.0)], cloth)
    else:
        m.blob((0, hy + 0.085, -0.025), (0.155, 0.12, 0.16), hair, 0.12, 1, seed)
        if female:
            m.blob((0, hy - 0.02, -0.095), (0.14, 0.19, 0.09), hair, 0.12, 1, seed + 1)
            if seed % 3 == 0:
                m.blob((0, hy + 0.17, -0.1), (0.075,) * 3, hair, 0.1, 0, seed)
        else:
            m.blob((0.04, hy + 0.13, 0.07), (0.1, 0.06, 0.08), hair, 0.15, 0, seed + 2)
            if seed % 4 == 1:                  # bingkai kacamata
                for s in (-1, 1):
                    for dy in (-0.028, 0.028):
                        m.box((s * 0.05, hy + 0.012 + dy, 0.152), (0.078, 0.008, 0.008), C('#2a2a33'), bev=0)
                    for dx in (-0.038, 0.038):
                        m.box((s * 0.05 + dx, hy + 0.012, 0.152), (0.008, 0.06, 0.008), C('#2a2a33'), bev=0)
    return joints, P


def screen_ui(P, name, path):
    """Isi layar: grafik / jendela aplikasi di atas bidang layar."""
    P = [Vector(v) for v in P]
    o, u, v = P[0], P[1] - P[0], P[3] - P[0]
    w, h = u.length, v.length
    n = u.cross(v).normalized()
    rn = random.Random(hash_name(name) + int(o.x * 10))
    m = static(path, 'Layar')

    def rect(a, b, c, d, col, lift=1, emit=1.6):
        pts = [o + u * s + v * t + n * 0.003 * lift for s, t in ((a, c), (b, c), (b, d), (a, d))]
        m.face([tuple(q) for q in pts], C(col, emit))
    accent = ['#4fd8ff', '#ffcf4a', '#ff6a8a', '#6ae08a', '#b58cff']
    rect(0.03, 0.97, 0.86, 0.95, '#3a4a8a')
    for k in range(3):
        rect(0.05 + k * 0.045, 0.075 + k * 0.045, 0.885, 0.925, accent[k], 2)
    style = name if name in ('trade', 'cinema') else rn.choice(['bars', 'doc', 'video'])
    if style == 'trade':
        k, price = 0.05, 0.4
        step = 0.035 if w > 2 else 0.08
        while k < 0.94:
            d = rn.uniform(-0.12, 0.13)
            a, b = price, max(0.12, min(0.72, price + d))
            col = '#3fe08a' if b >= a else '#ff5566'
            rect(k + step * 0.4, k + step * 0.5, max(0.05, min(a, b) - 0.06), min(0.82, max(a, b) + 0.06), col, 1)
            rect(k + step * 0.15, k + step * 0.75, min(a, b), max(a, b) + 0.025, col, 2)
            price, k = b, k + step
    elif style == 'cinema':
        rect(0.02, 0.98, 0.03, 0.83, '#27407a', 1, 1.0)
        for pts, col in ((((0.05, 0.05), (0.3, 0.55), (0.55, 0.05)), '#3a2a5a'), (((0.35, 0.05), (0.68, 0.7), (0.97, 0.05)), '#4f3a78')):
            m.face([tuple(o + u * s + v * t + n * 0.008) for s, t in pts], C(col, 1.0))
        rect(0.74, 0.84, 0.6, 0.76, '#ffd77a', 4)
    elif style == 'bars':
        for k in range(6):
            rect(0.09 + k * 0.14, 0.18 + k * 0.14, 0.1, 0.1 + rn.uniform(0.15, 0.65), accent[k % 5])
    elif style == 'doc':
        rect(0.05, 0.3, 0.08, 0.8, '#2c3a70')
        for k in range(6):
            rect(0.36, 0.36 + rn.uniform(0.25, 0.58), 0.7 - k * 0.11, 0.75 - k * 0.11, '#dfe8ff' if k else '#ffcf4a')
    else:
        rect(0.05, 0.66, 0.3, 0.8, rn.choice(['#b0486a', '#3f8a9a', '#7a52b8']))
        rect(0.7, 0.95, 0.3, 0.8, '#2c3a70')
        for k in range(8):
            rect(0.05 + k * 0.11, 0.14 + k * 0.11, 0.08, 0.2, accent[k % 5], 2)


def hash_name(s):
    return sum((i + 1) * ord(c) for i, c in enumerate(s))


# ------------------------------------------------------------------ tulisan
_font = None


def font():
    global _font
    if _font is None:
        for f in (r'C:\Windows\Fonts\ARLRDBD.TTF', r'C:\Windows\Fonts\arialbd.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'):
            if os.path.exists(f):
                _font = bpy.data.fonts.load(f, check_existing=True)
                break
        else:
            _font = bpy.data.fonts.get('Bfont') or False
    return _font


def text_obj(body, x, y, z, height, max_w, material, path, name, depth=0.012, ry=0.0):
    cu = bpy.data.curves.new(name, 'FONT')
    cu.body, cu.align_x, cu.align_y = body, 'CENTER', 'CENTER'
    cu.size, cu.extrude, cu.resolution_u = height, depth, 2
    if font():
        cu.font = font()
    o = bpy.data.objects.new(name, cu)
    c = coll(path)
    c.objects.link(o)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(o)
    bpy.data.curves.remove(cu)
    xs = [v.co.x for v in me.vertices] or [0]
    wd = max(xs) - min(xs)
    me.materials.clear()
    me.materials.append(material)
    o = bpy.data.objects.new(name, me)
    o.location = B3(x, y, z)
    o.rotation_euler = (pi / 2, 0, ry)
    if wd > max_w:
        o.scale = (max_w / wd,) * 3
    c.objects.link(o)
    return o
