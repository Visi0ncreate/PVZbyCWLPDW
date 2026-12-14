# Blender 5.x (bpy) – generuje pojazdy low-poly (auta, motocykle, helikopter) i eksportuje każdy do .glb.
# Uruchomienie: python tools/blender/vehicles.py   (moduł bpy)  albo  blender -b -P tools/blender/vehicles.py
#
# Konwencje dla gry (client/js/models.js):
#  - przód pojazdu w -Y Blendera (= +Z w glTF/Three.js), środek przy ziemi,
#  - materiały: Paint (kolor nadwozia, zmieniany w grze), Glass, Tire, Rim, Chrome, Dark, HeadLight, TailLight,
#    Livery (pasy policyjne – widoczne tylko w pojazdach policji), LightRed / LightBlue (koguty),
#  - obiekty kół: Wheel_*, wirniki: Rotor, TailRotor, koguty: Lightbar* (ukrywane u złodziei).
import bpy, bmesh, math, os
from mathutils import Vector, Matrix

OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'client', 'models')
os.makedirs(OUT_DIR, exist_ok=True)

MATS = {}
def mat(name, rgb, rough=0.5, metal=0.0, emit=None, alpha=1.0):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name)
    bsdf = m.node_tree.nodes.get('Principled BSDF') if m.node_tree else None
    if bsdf is None:
        m.use_nodes = True; bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if emit:
        bsdf.inputs['Emission Color'].default_value = (*emit, 1); bsdf.inputs['Emission Strength'].default_value = 1.0
    if alpha < 1:
        bsdf.inputs['Alpha'].default_value = alpha
    MATS[name] = m
    return m

def materials():
    mat('Paint', (0.8, 0.8, 0.8), 0.35, 0.3)
    mat('Glass', (0.12, 0.18, 0.24), 0.05, 0.6)
    mat('Tire', (0.03, 0.03, 0.03), 0.9)
    mat('Rim', (0.65, 0.66, 0.7), 0.3, 0.9)
    mat('Chrome', (0.8, 0.8, 0.82), 0.2, 1.0)
    mat('Dark', (0.06, 0.06, 0.07), 0.7)
    mat('HeadLight', (1, 0.97, 0.85), 0.2, 0, emit=(1, 0.95, 0.8))
    mat('TailLight', (0.7, 0.02, 0.02), 0.3, 0, emit=(0.6, 0, 0))
    mat('Livery', (0.08, 0.25, 0.75), 0.4)
    mat('LightRed', (0.9, 0.05, 0.05), 0.3, 0, emit=(0.5, 0, 0))
    mat('LightBlue', (0.05, 0.2, 0.95), 0.3, 0, emit=(0, 0.1, 0.5))
    mat('Interior', (0.1, 0.1, 0.11), 0.9)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear(); materials()

def obj_from_bm(name, bm, material, parent=None):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    me.materials.append(MATS[material])
    if parent: o.parent = parent
    return o

def shade(o, smooth=True, bevel=0.0, seg=2):
    if bevel > 0:
        b = o.modifiers.new('Bevel', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'
    for p in o.data.polygons: p.use_smooth = smooth
    return o

def box(name, size, loc, material, parent=None, bevel=0.0):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(loc), verts=bm.verts)
    o = obj_from_bm(name, bm, material, parent)
    return shade(o, smooth=bevel > 0, bevel=bevel)

def prism(name, profile, width, material, parent=None, x0=0.0, bevel=0.0, seg=2):
    """Bryła z profilu bocznego (lista (y,z), przód w -y), wyciągnięta na szerokość w osi X."""
    bm = bmesh.new()
    left = [bm.verts.new((x0 - width / 2, y, z)) for y, z in profile]
    right = [bm.verts.new((x0 + width / 2, y, z)) for y, z in profile]
    bm.faces.new(left[::-1]); bm.faces.new(right)
    n = len(profile)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((left[i], left[j], right[j], right[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = obj_from_bm(name, bm, material, parent)
    return shade(o, smooth=False, bevel=bevel, seg=seg)

def cylinder(name, r, depth, loc, material, parent=None, axis='X', verts=16):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=r, radius2=r, depth=depth)
    rot = {'X': Matrix.Rotation(math.pi / 2, 3, 'Y'), 'Y': Matrix.Rotation(math.pi / 2, 3, 'X'), 'Z': Matrix.Identity(3)}[axis]
    bmesh.ops.rotate(bm, verts=bm.verts, matrix=rot)
    bmesh.ops.translate(bm, vec=Vector(loc), verts=bm.verts)
    o = obj_from_bm(name, bm, material, parent)
    return shade(o, smooth=True)

def beam(name, p1, p2, r, material, parent=None, verts=8):
    p1, p2 = Vector(p1), Vector(p2)
    d = p2 - p1
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=r, radius2=r, depth=d.length)
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    bmesh.ops.rotate(bm, verts=bm.verts, matrix=q.to_matrix())
    bmesh.ops.translate(bm, vec=(p1 + p2) / 2, verts=bm.verts)
    return shade(obj_from_bm(name, bm, material, parent))

def wheel(name, r, w, loc, parent, rim_scale=0.62, spokes=5):
    wh = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(wh)
    wh.location = loc; wh.parent = parent
    t = cylinder(name + '_tire', r, w, (0, 0, 0), 'Tire', wh, verts=18)
    side = 1 if loc[0] >= 0 else -1
    rim = cylinder(name + '_rim', r * rim_scale, w * 1.04, (0, 0, 0), 'Rim', wh, verts=12)
    for k in range(spokes):  # szprychy/ramiona felgi – widać obrót koła
        a = k / spokes * math.pi * 2
        s = box(name + f'_sp{k}', (w * 1.08, r * 0.16, r * rim_scale * 1.9), (0, 0, 0), 'Chrome', wh)
        s.rotation_euler = (a, 0, 0)
    return wh

def export(path, root):
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.context.scene.objects: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True)
    print('saved', os.path.basename(path), os.path.getsize(path))

# ------------------------------------------------------------------ AUTA
# L długość, W szerokość, H wysokość progu+nadwozia, hood/trunk długości, cab wysokość kabiny, wr promień koła.
CARS = {
    'hatch':   dict(L=3.9, W=1.74, body=0.72, clear=0.22, wr=0.33, hood=0.95, trunk=0.25, cab=0.62, rake=0.55, rrake=0.25, roofLen=1.45),
    'sedan':   dict(L=4.7, W=1.82, body=0.7, clear=0.2, wr=0.34, hood=1.25, trunk=0.95, cab=0.6, rake=0.65, rrake=0.55, roofLen=1.55),
    'coupe':   dict(L=4.5, W=1.86, body=0.62, clear=0.16, wr=0.35, hood=1.45, trunk=0.85, cab=0.5, rake=0.8, rrake=0.7, roofLen=1.1),
    'suv':     dict(L=4.85, W=1.98, body=0.92, clear=0.32, wr=0.42, hood=1.15, trunk=0.2, cab=0.72, rake=0.45, rrake=0.15, roofLen=2.4),
    'van':     dict(L=5.3, W=2.0, body=1.05, clear=0.25, wr=0.38, hood=0.6, trunk=0.0, cab=1.0, rake=0.5, rrake=0.02, roofLen=3.9),
    'super':   dict(L=4.55, W=1.98, body=0.5, clear=0.12, wr=0.36, hood=1.35, trunk=1.0, cab=0.48, rake=0.95, rrake=0.85, roofLen=0.6),
    'muscle':  dict(L=4.95, W=1.95, body=0.68, clear=0.18, wr=0.38, hood=1.7, trunk=1.05, cab=0.52, rake=0.6, rrake=0.55, roofLen=1.05),
    'armored': dict(L=5.1, W=2.15, body=1.05, clear=0.35, wr=0.46, hood=1.0, trunk=0.05, cab=0.85, rake=0.3, rrake=0.05, roofLen=3.6),
}

def build_car(kind, c):
    reset()
    root = bpy.data.objects.new('Vehicle', None); bpy.context.scene.collection.objects.link(root)
    L, W, wr = c['L'], c['W'], c['wr']
    y0, y1 = -L / 2, L / 2                 # przód (-y) … tył (+y)
    zb, zt = c['clear'], c['clear'] + c['body']
    # dolna bryła: lekko pochylona maska i klapa, zaokrąglone krawędzie
    nose = 0.12
    prof = [(y0 + 0.05, zb + 0.05), (y1 - 0.05, zb + 0.05), (y1, zb + 0.25), (y1, zt - 0.08), (y1 - 0.12, zt),
            (y0 + c['hood'] * 0.15, zt - 0.02), (y0 + nose * 0.3, zt - 0.14), (y0, zt - 0.28), (y0, zb + 0.2)]
    body = prism('Body', prof, W, 'Paint', root, bevel=0.06, seg=3)
    # kabina (szyby) – trapez
    cf = y0 + c['hood']; cb = y1 - c['trunk']
    zc = zt + c['cab']
    rf = cf + c['rake']; rb = cb - c['rrake']
    if c['roofLen'] > 0 and rb - rf < c['roofLen'] * 0.6: rb = rf + c['roofLen'] * 0.6
    cab_prof = [(cf, zt - 0.01), (cb, zt - 0.01), (rb, zc), (rf, zc)]
    prism('Cabin', cab_prof, W * 0.86, 'Glass', root, bevel=0.03)
    prism('Roof', [(rf - 0.02, zc - 0.03), (rb + 0.02, zc - 0.03), (rb + 0.01, zc + 0.03), (rf, zc + 0.03)], W * 0.87, 'Paint', root, bevel=0.03)
    # słupki (A, B, C) w kolorze nadwozia
    for s in (-1, 1):
        x = s * W * 0.432
        for (ya, yb) in [(cf, rf), (cb, rb)]:
            p = box(f'Pillar{s}{ya:.1f}', (0.06, 0.08, ((yb - ya) ** 2 + c['cab'] ** 2) ** 0.5), (0, 0, 0), 'Paint', root)
            p.location = (x, (ya + yb) / 2, (zt + zc) / 2)
            p.rotation_euler = (math.atan2(yb - ya, c['cab']) * -1, 0, 0)
        if rb - rf > 1.0:
            box(f'PillarB{s}', (0.06, 0.12, c['cab']), (x, (rf + rb) / 2, (zt + zc) / 2), 'Paint', root)
        # lusterka
        box(f'Mirror{s}', (0.18, 0.1, 0.1), (s * (W / 2 + 0.07), cf + 0.15, zt + 0.08), 'Paint', root, bevel=0.02)
        # klamki / linia drzwi
        box(f'DoorLine{s}', (0.01, 0.015, c['body'] * 0.75), (s * (W / 2 + 0.005), (cf + cb) / 2, (zb + zt) / 2 + 0.05), 'Dark', root)
        # nadkola
        for wy in (y0 + 0.8 + wr * 0.3, y1 - 0.8 - wr * 0.3):
            cylinder(f'Arch{s}{wy:.1f}', wr * 1.12, 0.04, (s * (W / 2 - 0.0), wy, zb + wr * 0.35), 'Dark', root, verts=16)
        # pas policyjny (Livery)
        box(f'Livery{s}', (0.012, (cb - cf) * 1.05, 0.22), (s * (W / 2 + 0.008), (cf + cb) / 2, (zb + zt) / 2), 'Livery', root)
    # przód: reflektory, grill, zderzak; tył: lampy, zderzak
    for s in (-1, 1):
        box(f'Head{s}', (0.36, 0.05, 0.12), (s * (W / 2 - 0.3), y0 - 0.005, zt - 0.22), 'HeadLight', root, bevel=0.015)
        box(f'Tail{s}', (0.34, 0.05, 0.1), (s * (W / 2 - 0.28), y1 + 0.005, zt - 0.2), 'TailLight', root, bevel=0.015)
    box('Grille', (W * 0.4, 0.05, 0.16), (0, y0 - 0.01, zt - 0.27), 'Dark', root, bevel=0.01)
    box('BumperF', (W * 1.0, 0.14, 0.16), (0, y0 - 0.02, zb + 0.14), 'Dark', root, bevel=0.04)
    box('BumperR', (W * 1.0, 0.14, 0.16), (0, y1 + 0.02, zb + 0.14), 'Dark', root, bevel=0.04)
    box('Plate', (0.42, 0.02, 0.1), (0, y1 + 0.1, zb + 0.32), 'Chrome', root)
    box('Interior', (W * 0.8, (cb - cf) * 0.8, 0.5), (0, (cf + cb) / 2, zt - 0.1), 'Interior', root)
    if kind == 'super':
        box('Spoiler', (W * 0.95, 0.28, 0.05), (0, y1 - 0.15, zt + 0.32), 'Dark', root, bevel=0.01)
        for s in (-1, 1): box(f'SpoilerLeg{s}', (0.05, 0.08, 0.3), (s * 0.6, y1 - 0.15, zt + 0.15), 'Dark', root)
        for s in (-1, 1): box(f'Intake{s}', (0.04, 0.6, 0.2), (s * (W / 2 + 0.01), y1 - 1.3, zt - 0.25), 'Dark', root)
    if kind == 'muscle':
        box('Scoop', (0.6, 0.7, 0.14), (0, y0 + 0.85, zt + 0.03), 'Dark', root, bevel=0.03)
        for s in (-1, 1): box(f'Stripe{s}', (0.16, L * 0.9, 0.012), (s * 0.13, 0, zt + 0.005), 'Chrome', root)
        for s in (-1, 1): cylinder(f'Exhaust{s}', 0.05, 0.25, (s * 0.5, y1 + 0.1, zb + 0.08), 'Chrome', root, axis='Y', verts=10)
    if kind in ('suv', 'armored'):
        box('RoofRack', (W * 0.75, c['roofLen'] * 0.7, 0.05), (0, (rf + rb) / 2, zc + 0.12), 'Dark', root)
        box('BullBar', (W * 0.7, 0.08, 0.35), (0, y0 - 0.12, zb + 0.3), 'Dark', root, bevel=0.02)
    if kind == 'armored':
        for s in (-1, 1): box(f'Plate{s}', (0.06, L * 0.7, c['body'] * 0.6), (s * (W / 2 + 0.03), 0.1, (zb + zt) / 2), 'Dark', root, bevel=0.02)
        box('Slit', (W * 0.7, 0.04, 0.1), (0, cf + 0.02, zt + c['cab'] * 0.6), 'Dark', root)
    if kind == 'van':
        for s in (-1, 1): box(f'SlideRail{s}', (0.02, 1.6, 0.04), (s * (W / 2 + 0.01), 0.6, zc - 0.25), 'Dark', root)
    # koguty
    lz = zc + 0.04
    lb = box('LightbarBase', (W * 0.62, 0.26, 0.06), (0, rf + 0.35, lz + 0.03), 'Dark', bevel=0.01, parent=root)
    box('LightbarRed', (W * 0.29, 0.22, 0.1), (-W * 0.155, rf + 0.35, lz + 0.11), 'LightRed', root, bevel=0.02)
    box('LightbarBlue', (W * 0.29, 0.22, 0.1), (W * 0.155, rf + 0.35, lz + 0.11), 'LightBlue', root, bevel=0.02)
    # koła
    wz = wr
    for name, x, y in [('Wheel_FL', -W / 2 + 0.14, y0 + 0.8 + wr * 0.3), ('Wheel_FR', W / 2 - 0.14, y0 + 0.8 + wr * 0.3),
                       ('Wheel_RL', -W / 2 + 0.14, y1 - 0.8 - wr * 0.3), ('Wheel_RR', W / 2 - 0.14, y1 - 0.8 - wr * 0.3)]:
        wheel(name, wr, 0.24, (x, y, wz), root)
    export(os.path.join(OUT_DIR, f'car_{kind}.glb'), root)

# ------------------------------------------------------------------ MOTOCYKLE
MOTOS = {
    'moto_small':   dict(L=1.75, wr=0.29, tank=0.3, fair=False, high=0.0, chop=False, bags=False, wheel_w=0.1),
    'moto_road':    dict(L=2.05, wr=0.32, tank=0.36, fair=False, high=0.0, chop=False, bags=False, wheel_w=0.12),
    'moto_sport':   dict(L=2.05, wr=0.32, tank=0.4, fair=True, high=0.0, chop=False, bags=False, wheel_w=0.16),
    'moto_tour':    dict(L=2.3, wr=0.34, tank=0.45, fair=True, high=0.05, chop=False, bags=True, wheel_w=0.15),
    'moto_dirt':    dict(L=2.05, wr=0.38, tank=0.3, fair=False, high=0.25, chop=False, bags=False, wheel_w=0.1),
    'moto_chopper': dict(L=2.5, wr=0.35, tank=0.34, fair=False, high=-0.05, chop=True, bags=True, wheel_w=0.17),
}

def build_moto(kind, c):
    reset()
    root = bpy.data.objects.new('Vehicle', None); bpy.context.scene.collection.objects.link(root)
    L, wr = c['L'], c['wr']
    fy, ry = -L / 2 + wr, L / 2 - wr
    if c['chop']: fy -= 0.15
    z = wr + 0.22 + c['high']
    wheel('Wheel_F', wr, c['wheel_w'], (0, fy, wr), root, rim_scale=0.75, spokes=8)
    wheel('Wheel_R', wr, c['wheel_w'] * 1.2, (0, ry, wr), root, rim_scale=0.75, spokes=8)
    # rama / silnik
    box('Engine', (0.26, 0.5, 0.32), (0, 0.05, z - 0.08), 'Chrome' if c['chop'] else 'Dark', root, bevel=0.04)
    box('Frame', (0.07, L * 0.55, 0.06), (0, 0.05, z + 0.12), 'Dark', root)
    prism('Tank', [(-0.35, z + 0.05), (0.1, z + 0.05), (0.08, z + c['tank']), (-0.25, z + c['tank'] * 0.9)], 0.3, 'Paint', root, bevel=0.06, seg=3)
    prism('Seat', [(0.05, z + 0.12), (0.62, z + 0.1), (0.6, z + 0.22), (0.08, z + 0.24)], 0.27, 'Dark', root, bevel=0.04)
    prism('Tail', [(0.4, z + 0.05), (0.85, z + 0.15), (0.83, z + 0.24), (0.5, z + 0.15)], 0.2, 'Paint', root, bevel=0.03)
    # widelec i kierownica
    ang = 0.9 if c['chop'] else 0.35
    fork_len = (z + 0.35 - wr) / math.cos(ang)
    hy = fy + math.sin(ang) * fork_len; hz = wr + math.cos(ang) * fork_len
    for s in (-1, 1):
        beam(f'Fork{s}', (s * 0.09, fy, wr), (s * 0.09, hy, hz), 0.025, 'Chrome', root)
    cylinder('Handlebar', 0.02, 0.72 if not c['chop'] else 0.85, (0, hy, hz + (0.15 if c['chop'] else 0.02)), 'Chrome', root, axis='X', verts=8)
    box('HeadLight', (0.14, 0.06, 0.12), (0, hy - 0.08, hz - 0.12), 'HeadLight', root, bevel=0.03)
    box('TailLight', (0.12, 0.04, 0.05), (0, 0.86, z + 0.2), 'TailLight', root)
    if c['fair']:
        prism('Fairing', [(hy - 0.2, hz - 0.35), (hy + 0.25, hz - 0.3), (hy + 0.1, hz + 0.15), (hy - 0.12, hz + 0.05)], 0.42, 'Paint', root, bevel=0.05, seg=3)
        prism('Screen', [(hy - 0.1, hz + 0.05), (hy - 0.04, hz + 0.05), (hy + 0.08, hz + 0.24), (hy + 0.02, hz + 0.24)], 0.3, 'Glass', root)
    # wydech
    cylinder('Exhaust', 0.05, 0.75, (0.16, 0.45, z - 0.22), 'Chrome', root, axis='Y', verts=10)
    # błotniki
    box('FenderF', (0.14, 0.5, 0.03), (0, fy, wr * 2 + 0.04), 'Paint', root, bevel=0.01)
    if c['bags']:
        for s in (-1, 1): box(f'Bag{s}', (0.18, 0.45, 0.3), (s * 0.24, ry - 0.05, z - 0.02), 'Paint', root, bevel=0.04)
    for s in (-1, 1): box(f'Livery{s}', (0.01, 0.35, 0.08), (s * 0.152, -0.12, z + c['tank'] * 0.55), 'Livery', root)
    # policyjne światła na tyle
    box('LightbarPole', (0.03, 0.03, 0.45), (0, ry - 0.1, z + 0.45), 'Dark', root)
    box('LightbarRed', (0.09, 0.09, 0.09), (-0.08, ry - 0.1, z + 0.7), 'LightRed', root, bevel=0.02)
    box('LightbarBlue', (0.09, 0.09, 0.09), (0.08, ry - 0.1, z + 0.7), 'LightBlue', root, bevel=0.02)
    seat = bpy.data.objects.new('SeatPoint', None); seat.location = (0, 0.3, z + 0.24); seat.parent = root
    bpy.context.scene.collection.objects.link(seat)
    export(os.path.join(OUT_DIR, f'{kind}.glb'), root)

# ------------------------------------------------------------------ HELIKOPTER
def build_heli():
    reset()
    root = bpy.data.objects.new('Vehicle', None); bpy.context.scene.collection.objects.link(root)
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=1.0)
    bmesh.ops.scale(bm, vec=(1.05, 2.0, 0.95), verts=bm.verts); bmesh.ops.translate(bm, vec=(0, -0.3, 1.55), verts=bm.verts)
    body = shade(obj_from_bm('Body', bm, 'Paint', root))
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=8, radius=0.8)
    bmesh.ops.scale(bm, vec=(1.15, 1.0, 0.85), verts=bm.verts); bmesh.ops.translate(bm, vec=(0, -1.35, 1.62), verts=bm.verts)
    shade(obj_from_bm('Canopy', bm, 'Glass', root))
    prism('Boom', [(1.2, 1.45), (5.6, 1.85), (5.6, 2.1), (1.2, 2.05)], 0.45, 'Paint', root, bevel=0.05)
    prism('Fin', [(5.0, 1.95), (5.8, 1.95), (5.9, 3.0), (5.55, 3.0)], 0.1, 'Livery', root)
    box('Stab', (1.4, 0.4, 0.06), (0, 4.9, 1.95), 'Paint', root, bevel=0.01)
    box('Mast', (0.25, 0.25, 0.45), (0, -0.2, 2.6), 'Dark', root)
    box('Engine', (0.9, 1.3, 0.45), (0, 0.4, 2.45), 'Paint', root, bevel=0.1)
    for s in (-1, 1):
        cylinder(f'Skid{s}', 0.05, 3.4, (s * 0.95, -0.3, 0.05), 'Dark', root, axis='Y', verts=8)
        for yy in (-1.2, 0.6):
            st = box(f'Strut{s}{yy}', (0.06, 0.06, 0.75), (0, 0, 0), 'Dark', root); st.location = (s * 0.85, yy, 0.42); st.rotation_euler = (0, s * 0.25, 0)
        box(f'Livery{s}', (0.02, 2.4, 0.3), (s * 1.01, -0.2, 1.3), 'Livery', root)
        box(f'Door{s}', (0.02, 0.9, 0.9), (s * 1.02, -0.4, 1.7), 'Glass', root)
    rotor = bpy.data.objects.new('Rotor', None); bpy.context.scene.collection.objects.link(rotor)
    rotor.location = (0, -0.2, 2.9); rotor.parent = root
    cylinder('Hub', 0.2, 0.18, (0, 0, 0), 'Dark', rotor, axis='Z', verts=10)
    for k in range(4):
        b = box(f'Blade{k}', (0.28, 4.8, 0.04), (0, 2.45, 0), 'Dark', None)
        piv = bpy.data.objects.new(f'BladePivot{k}', None); bpy.context.scene.collection.objects.link(piv)
        piv.parent = rotor; piv.rotation_euler = (0, 0, k * math.pi / 2); b.parent = piv
    tail = bpy.data.objects.new('TailRotor', None); bpy.context.scene.collection.objects.link(tail)
    tail.location = (0.3, 5.7, 2.4); tail.parent = root
    for k in range(2):
        b = box(f'TBlade{k}', (0.04, 0.16, 1.3), (0, 0, 0), 'Dark', tail); b.rotation_euler = (k * math.pi / 2, 0, 0)
    box('LightbarRed', (0.2, 0.2, 0.1), (-0.35, 0.9, 2.72), 'LightRed', root)
    box('LightbarBlue', (0.2, 0.2, 0.1), (0.35, 0.9, 2.72), 'LightBlue', root)
    cylinder('Spotlight', 0.2, 0.25, (0, -2.0, 0.65), 'HeadLight', root, axis='Z', verts=10)
    export(os.path.join(OUT_DIR, 'heli.glb'), root)

for k, c in CARS.items(): build_car(k, c)
for k, c in MOTOS.items(): build_moto(k, c)
build_heli()
