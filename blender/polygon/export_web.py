# Gedung kantor low-poly → data ringan untuk versi jalan-jalan di web (docs/jalan/).
#   blender -b --factory-startup --python-exit-code 1 -P blender/polygon/export_web.py
# Hasil: docs/jalan/data/office.bin (posisi int16 + warna + indeks) dan office.json (daftar mesh, instance,
# penghalang/pijakan, ruangan, pegawai). Perabot berulang disimpan sekali lalu di-instance; sisanya digabung per
# kelompok (lantai 1–4 / luar) dan jenis material supaya draw call sedikit & lantai jauh bisa disembunyikan.
import bpy, json, os, sys, struct
from mathutils import Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build as B

OUT = os.path.join(B.ROOT, 'docs', 'jalan', 'data')
INSTANCE_MIN = 3      # mesh dipakai ≥ segini (di kelompok yang sama) → instance


def srgb(c):
    return max(0, min(255, round(255 * (c * 12.92 if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055))))


def mat_info(m):
    """(kelas, rgb, alpha) — kelas: o padat · e menyala · g kaca tipis · t tembus sebagian."""
    b = m.node_tree.nodes['Principled BSDF']
    col = b.inputs['Base Color'].default_value
    rgb = tuple(srgb(col[i]) for i in range(3))
    emit = b.inputs['Emission Strength'].default_value
    alpha = b.inputs['Alpha'].default_value
    if alpha < 0.5:
        return 'g', rgb, 255
    if alpha < 0.99:
        return 't', rgb, round(alpha * 255)
    if emit >= 0.5:
        return 'e', rgb, 255
    return 'o', rgb, 255


class Soup:
    def __init__(self):
        self.v, self.c, self.i, self.map = [], [], [], {}

    def add(self, co, rgba):
        key = (round(co[0], 3), round(co[1], 3), round(co[2], 3), rgba)
        k = self.map.get(key)
        if k is None:
            k = self.map[key] = len(self.v)
            self.v.append(co)
            self.c.append(rgba)
        self.i.append(k)


# Suasana malam: permukaan di dalam gedung dapat cahaya lampu hangat, di luar gelap kebiruan.
# Dihitung per segitiga dari titik tengahnya (dinding luar: muka dalam hangat, muka luar gelap).
WARM, NIGHT = (1.0, 0.93, 0.8), (0.27, 0.32, 0.5)
FEET = {L: B.foot(L) for L in range(1, 5)}


def indoors(x, y, z):
    """x, y, z = koordinat web (y atas)."""
    if y > B.ROOF + 0.02:
        return False
    if y < B.FH and z > B.ZF and x * x + (z - B.ZF) ** 2 < B.BAY ** 2:      # lobi kaca
        return True
    L = max(1, min(4, int((y + 0.02) // B.FH) + 1))
    return B.inside(FEET[L], x, z)


def tint(rgb, k):
    return tuple(max(0, min(255, round(c * f))) for c, f in zip(rgb, k))


def feed(soups, me, mx, group, ceiling=False, night=True):
    me.calc_loop_triangles()
    infos = [mat_info(m) for m in me.materials]
    world = [mx @ v.co for v in me.vertices]
    for t in me.loop_triangles:
        cls, rgb, a = infos[t.material_index]
        if ceiling and cls == 'o':
            cls = 'c'                       # plafon: tanpa pencahayaan arah (menghadap bawah jadi terlalu gelap)
        pts = [world[vi] for vi in t.vertices]
        if night and cls in ('o', 'c', 't'):
            cx, cy, cz = (sum(p.x for p in pts) / 3, sum(p.z for p in pts) / 3, sum(-p.y for p in pts) / 3)
            rgb = tint(rgb, WARM if indoors(cx, cy, cz) else NIGHT)
        s = soups.setdefault((group, cls), Soup())
        for p in pts:
            s.add((p.x, p.z, -p.y), rgb + (a,))     # Blender → web (y atas)


def write(blob, soup):
    lo = [min(v[k] for v in soup.v) for k in range(3)]
    hi = [max(v[k] for v in soup.v) for k in range(3)]
    mid = [(a + b) / 2 for a, b in zip(lo, hi)]
    half = [max((b - a) / 2, 1e-4) for a, b in zip(lo, hi)]
    rec = {'nv': len(soup.v), 'ni': len(soup.i), 'mid': [round(v, 5) for v in mid], 'half': [round(v, 5) for v in half]}

    def pad():
        while len(blob) % 4:
            blob.append(0)
    pad()
    rec['pos'] = len(blob)
    blob.extend(struct.pack(f'<{len(soup.v) * 3}h', *[round((v[k] - mid[k]) / half[k] * 32767) for v in soup.v for k in range(3)]))
    pad()
    rec['col'] = len(blob)
    blob.extend(bytes(x for c in soup.c for x in c))
    pad()
    rec['idx'] = len(blob)
    wide = len(soup.v) > 65535
    rec['wide'] = wide
    blob.extend(struct.pack(f'<{len(soup.i)}{"I" if wide else "H"}', *soup.i))
    return rec


def write_rig(blob, person):
    """Satu pegawai: bagian per tulang digabung jadi satu mesh + indeks tulang per titik (skinning kaku)."""
    rig = person['rig']
    joints, parts = B.kit.person_rig(person['color'], rig['female'], rig['hijab'], rig['seed'])
    soup, bones = Soup(), []
    for bone, part in enumerate(parts):
        me = part.mesh('rig')
        local = {}
        feed(local, me, Matrix.Identity(4), 'x', night=False)
        for s in local.values():
            base = len(soup.v)
            soup.v += s.v
            soup.c += [c[:3] + (255,) for c in s.c]
            soup.i += [base + k for k in s.i]
            bones += [bone] * len(s.v)
        bpy.data.meshes.remove(me)
    rec = write(blob, soup)
    while len(blob) % 4:
        blob.append(0)
    rec['bone'] = len(blob)
    blob.extend(bytes(bones))
    rec['joints'] = [[parent, [round(v, 3) for v in at]] for parent, at in joints]
    return rec


def main():
    info = B.main()
    os.makedirs(OUT, exist_ok=True)
    sc = bpy.data.scenes[B.SCENE_NAME]
    paths = {c: p for p, c in B.kit._colls.items()}
    objs = [o for o in sc.collection.all_objects if o.type == 'MESH' and '/Pegawai' not in paths[o.users_collection[0]]]

    def place(o):
        """(kelompok tampil, plafon?) — 'luar' selalu tampil, 'f1'…'f4' isi lantai."""
        path = paths[o.users_collection[0]]
        top = path.split('/')[0]
        if top == 'Plafon':
            return 'f' + path[-1], True
        if top.startswith('Lantai') and not o.name.startswith('Fasad'):
            return 'f' + top[-1], False
        return 'luar', False
    where = {o: place(o) for o in objs}
    uses = {}
    for o in objs:
        k = (o.data, where[o][0])
        uses[k] = uses.get(k, 0) + 1
    soups, inst, logos = {}, {}, []
    for o in objs:
        me = o.data
        group, ceil = where[o]
        mx = Matrix.LocRotScale(o.location, o.rotation_euler, o.scale)
        if o.name.startswith('Logo '):
            pts = [mx @ v.co for v in me.vertices]
            logos.append({'group': group, 'p': [[round(p.x, 3), round(p.z, 3), round(-p.y, 3)] for p in pts]})
        elif uses[(me, group)] >= INSTANCE_MIN:
            x, y, z = o.location.x, o.location.z, -o.location.y
            inst.setdefault((me, group), []).append([round(x, 3), round(y, 3), round(z, 3), round(o.rotation_euler.z, 4), round(o.scale.x, 4),
                                                     1 if indoors(x, y + 0.3, z) else 0])    # 1 = kena lampu dalam
        else:
            feed(soups, me, mx, group, ceil)
    blob = bytearray()
    meshes = [{**write(blob, s), 'group': group, 'cls': cls} for (group, cls), s in soups.items()]
    cache = {}                                  # geometri instance sama antar lantai disimpan sekali
    for (me, group), list_ in inst.items():
        if me not in cache:
            local = {}
            feed(local, me, Matrix.Identity(4), 'x', night=False)
            cache[me] = [{**write(blob, s), 'cls': cls} for (_, cls), s in local.items()]
        meshes.extend({**rec, 'group': group, 'at': list_} for rec in cache[me])
    W = B.W
    people = [{**p, 'rig': write_rig(blob, p)} for p in W['people']]
    rects = [r for L in range(1, 5) for r in FEET[L]]
    data = {
        'meta': {'LY': B.LY, 'x0': min(r[0] for r in rects), 'x1': max(r[1] for r in rects), 'zb': min(r[2] for r in rects),
                 'zf': max(r[3] for r in rects), 'sb': B.ZB, 'cb': B.CB, 'cf': B.CF, 'sx': B.SX, 'ch': B.CH,
                 'pool': B.POOL, 'gazebo': B.GAZEBO, 'bay': B.BAY, 'foot': [FEET[L] for L in range(1, 5)], 'lamps': W['lamps'],
                 'warm': WARM, 'night': NIGHT},
        'rooms': [{k: r[k] for k in ('id', 'L', 'x0', 'x1', 'z0', 'z1', 'name', 'band', 'door', 'kind')} for r in B.ROOMS],
        'boxes': W['boxes'], 'circles': W['circles'], 'surfaces': W['surfaces'], 'ramps': W['ramps'],
        'people': people, 'acts': W['acts'], 'logos': logos, 'meshes': meshes,
    }
    open(os.path.join(OUT, 'office.bin'), 'wb').write(bytes(blob))
    json.dump(data, open(os.path.join(OUT, 'office.json'), 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
    tris = sum(m['ni'] // 3 * len(m.get('at', [0])) for m in meshes)
    print('WEB', json.dumps({'info': info, 'mesh': len(meshes), 'segitiga_tampil': tris, 'bin_kb': len(blob) // 1024,
                             'json_kb': os.path.getsize(os.path.join(OUT, 'office.json')) // 1024, 'logo': len(logos),
                             'pegawai_rig': len(people), 'titik_kegiatan': len(W['acts'])}))


main()
