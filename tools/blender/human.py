# Blender 5.x (bpy) – generuje model człowieka low-poly z animacjami i eksportuje do glTF (.glb).
# Uruchomienie:  python tools/blender/human.py  (z zainstalowanym modułem bpy)
# albo:          blender -b -P tools/blender/human.py
#
# Postać powstaje z "szkieletu" (wierzchołki + krawędzie) i modyfikatora Skin, który
# obudowuje go ciągłą siatką. Ten sam modyfikator tworzy armaturę z wagami, a potem
# skrypt ustawia klucze animacji (idle, walk, run, aim, reload, melee, sit).
import bpy, math, os, sys
from mathutils import Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'client', 'models', 'human.glb')

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 24

# --- punkty szkieletu (Blender: Z w górę, przód = -Y) ---
J = {
    'pelvis': (0, 0, 0.98), 'spine': (0, 0.0, 1.16), 'chest': (0, 0.0, 1.36), 'neck': (0, 0, 1.52),
    'head': (0, -0.01, 1.64), 'headtop': (0, 0.0, 1.78),
    'shoulderL': (0.17, 0, 1.44), 'elbowL': (0.27, 0.02, 1.17), 'wristL': (0.33, -0.02, 0.93), 'handL': (0.35, -0.03, 0.84),
    'hipL': (0.095, 0, 0.94), 'kneeL': (0.105, -0.01, 0.52), 'ankleL': (0.11, 0.02, 0.1), 'toeL': (0.11, -0.13, 0.04),
}
for k in list(J):
    if k.endswith('L'):
        x, y, z = J[k]; J[k[:-1] + 'R'] = (-x, y, z)
EDGES = [('pelvis', 'spine'), ('spine', 'chest'), ('chest', 'neck'), ('neck', 'head'), ('head', 'headtop')]
for s in 'LR':
    EDGES += [('chest', 'shoulder' + s), ('shoulder' + s, 'elbow' + s), ('elbow' + s, 'wrist' + s), ('wrist' + s, 'hand' + s),
              ('pelvis', 'hip' + s), ('hip' + s, 'knee' + s), ('knee' + s, 'ankle' + s), ('ankle' + s, 'toe' + s)]
RAD = {
    'pelvis': (0.15, 0.11), 'spine': (0.135, 0.095), 'chest': (0.17, 0.11), 'neck': (0.05, 0.05), 'head': (0.093, 0.105), 'headtop': (0.07, 0.08),
    'shoulder': (0.06, 0.06), 'elbow': (0.043, 0.043), 'wrist': (0.033, 0.03), 'hand': (0.042, 0.02),
    'hip': (0.083, 0.085), 'knee': (0.058, 0.058), 'ankle': (0.042, 0.045), 'toe': (0.04, 0.05),
}
names = list(J)
mesh = bpy.data.meshes.new('HumanMesh')
mesh.from_pydata([J[n] for n in names], [(names.index(a), names.index(b)) for a, b in EDGES], [])
obj = bpy.data.objects.new('Human', mesh)
scene.collection.objects.link(obj)
bpy.context.view_layer.objects.active = obj
obj.select_set(True)
skin = obj.modifiers.new('Skin', 'SKIN')
skin.use_smooth_shade = True
sv = mesh.skin_vertices[0].data
for i, n in enumerate(names):
    key = n if n in RAD else n[:-1]
    sv[i].radius = RAD[key]
    sv[i].use_root = (n == 'pelvis')

# --- armatura z modyfikatora Skin ---
bpy.ops.object.skin_armature_create(modifier='Skin')
arm = [o for o in scene.objects if o.type == 'ARMATURE'][0]
arm.name = 'Rig'
# nazwy kości wg punktu końcowego (tail)
TAILNAME = {'spine': 'spine', 'chest': 'chest', 'neck': 'neck', 'head': 'head', 'headtop': 'headtop'}
for s in 'LR':
    TAILNAME.update({'shoulder' + s: 'clav' + s, 'elbow' + s: 'upperarm' + s, 'wrist' + s: 'forearm' + s, 'hand' + s: 'hand' + s,
                     'hip' + s: 'hip' + s, 'knee' + s: 'thigh' + s, 'ankle' + s: 'shin' + s, 'toe' + s: 'foot' + s})
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='EDIT')
rename = {}
for b in arm.data.edit_bones:
    tail = Vector(b.tail)
    best = min(J, key=lambda n: (Vector(J[n]) - tail).length)
    if (Vector(J[best]) - tail).length < 0.02 and best in TAILNAME:
        rename[b.name] = TAILNAME[best]
bpy.ops.object.mode_set(mode='OBJECT')
for old, new in rename.items():
    arm.data.bones[old].name = new   # vertex groups są przemianowywane automatycznie
print('bones:', [b.name for b in arm.data.bones])

# --- zastosuj Skin + lekkie wygładzenie ---
bpy.context.view_layer.objects.active = obj
obj.select_set(True)
while obj.modifiers[0].name != 'Skin':
    bpy.ops.object.modifier_move_up(modifier='Skin')
bpy.ops.object.modifier_apply(modifier='Skin')
sub = obj.modifiers.new('Sub', 'SUBSURF'); sub.levels = 1; sub.render_levels = 1
bpy.ops.object.modifier_apply(modifier='Sub')
# armature modifier musi być ostatni – przenieś na koniec
for m in obj.modifiers:
    if m.type == 'ARMATURE':
        m.object = arm
obj.parent = arm

# --- materiały wg części ciała ---
def mat(name, rgb):
    m = bpy.data.materials.new(name)
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*rgb, 1); bsdf.inputs['Roughness'].default_value = 0.8
    return m
mats = {n: mat(n, c) for n, c in [('Skin', (0.85, 0.6, 0.45)), ('Hair', (0.12, 0.08, 0.05)), ('Shirt', (0.2, 0.3, 0.6)), ('Pants', (0.12, 0.12, 0.16)), ('Shoes', (0.05, 0.05, 0.05))]}
order = ['Skin', 'Hair', 'Shirt', 'Pants', 'Shoes']
for n in order: obj.data.materials.append(mats[n])
for p in obj.data.polygons:
    c = obj.matrix_world @ p.center
    x, y, z = abs(c.x), c.y, c.z
    if z > 1.49 and x < 0.085:
        m = 'Hair' if (z > 1.69 or (z > 1.6 and y > 0.03)) else 'Skin'
    elif z > 1.49: m = 'Shirt'                      # barki (bez "łat" skóry)
    elif x > 0.29 and z < 1.0: m = 'Skin'          # dłonie
    elif z < 0.13: m = 'Shoes'
    elif z < 0.96: m = 'Pants'
    else: m = 'Shirt'
    p.material_index = order.index(m)

# --- animacje ---
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='POSE')
pb = arm.pose.bones
for b in pb: b.rotation_mode = 'XYZ'

# Ustal, która oś lokalna i znak obracają kość "do przodu" (koniec kości idzie w -Y).
def forward_axis(bone_name):
    b = pb[bone_name]
    best = None
    for axis in range(3):
        for sign in (1, -1):
            b.rotation_euler = (0, 0, 0)
            e = [0, 0, 0]; e[axis] = 0.4 * sign
            b.rotation_euler = e
            bpy.context.view_layer.update()
            tail = arm.matrix_world @ b.tail
            score = -tail.y  # im bardziej w -Y tym lepiej
            if best is None or score > best[0]: best = (score, axis, sign)
    b.rotation_euler = (0, 0, 0)
    bpy.context.view_layer.update()
    return best[1], best[2]

FWD = {n: forward_axis(n) for n in ['thighL', 'thighR', 'shinL', 'shinR', 'upperarmL', 'upperarmR', 'forearmL', 'forearmR', 'spine', 'chest', 'head', 'footL', 'footR']}
print('forward axes:', FWD)

def setrot(name, ang, frame, extra=None):
    """ang: kąt (rad) 'do przodu' (dodatni = koniec kości do przodu)."""
    axis, sign = FWD[name]
    e = [0, 0, 0]; e[axis] = ang * sign
    if extra:
        for a, v in extra.items(): e[a] += v
    pb[name].rotation_euler = e
    pb[name].keyframe_insert('rotation_euler', frame=frame)

ALL = list(FWD)

def action(name, frames, keys):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data_create()
    arm.animation_data.action = act
    for b in pb: b.rotation_euler = (0, 0, 0)
    for f, pose in keys:
        for bn in pose: setrot(bn, pose[bn], f)
    # zapętlenie: interpolacja liniowa nie jest potrzebna, Bezier OK
    return act

D = math.radians
def walk_pose(phase, amp_leg, amp_arm, knee, lean=0, elbow=10):
    s = math.sin(phase)
    return {
        'thighL': D(amp_leg) * s, 'thighR': -D(amp_leg) * s,
        'shinL': -D(knee) * max(0, -math.sin(phase + 0.6)), 'shinR': -D(knee) * max(0, math.sin(phase + 0.6)),
        'upperarmL': -D(amp_arm) * s, 'upperarmR': D(amp_arm) * s,
        'forearmL': D(elbow), 'forearmR': D(elbow),
        'spine': D(lean), 'chest': 0, 'head': -D(lean) * 0.5, 'footL': 0, 'footR': 0,
    }

acts = []
acts.append(action('idle', 48, [(1, {**walk_pose(0, 0, 0, 0), 'chest': D(1)}), (25, {**walk_pose(0, 0, 0, 0), 'chest': D(-1)}), (49, {**walk_pose(0, 0, 0, 0), 'chest': D(1)})]))
acts.append(action('walk', 24, [(1 + i * 4, walk_pose(i / 6 * 2 * math.pi, 28, 22, 40)) for i in range(7)]))
acts.append(action('run', 16, [(1 + i * 2, walk_pose(i / 8 * 2 * math.pi, 50, 45, 85, lean=12, elbow=80)) for i in range(9)]))
# Ręce: celowanie (prawa ręka poziomo do przodu, lewa podtrzymuje)
AIM = {'upperarmR': D(85), 'forearmR': D(5), 'upperarmL': D(70), 'forearmL': D(35)}
acts.append(action('aim', 2, [(1, AIM), (3, AIM)]))
acts.append(action('reload', 24, [(1, AIM), (6, {'upperarmR': D(45), 'forearmR': D(40), 'upperarmL': D(20), 'forearmL': D(60)}),
                                   (13, {'upperarmR': D(40), 'forearmR': D(45), 'upperarmL': D(45), 'forearmL': D(90)}),
                                   (19, {'upperarmR': D(50), 'forearmR': D(35), 'upperarmL': D(30), 'forearmL': D(60)}), (25, AIM)]))
acts.append(action('melee', 12, [(1, {'upperarmR': D(150), 'forearmR': D(40)}), (5, {'upperarmR': D(160), 'forearmR': D(60)}), (9, {'upperarmR': D(40), 'forearmR': D(5)}), (13, {'upperarmR': D(85), 'forearmR': D(5)})]))
acts.append(action('sit', 2, [(1, {'thighL': D(85), 'thighR': D(85), 'shinL': D(-85), 'shinR': D(-85), 'upperarmL': D(45), 'upperarmR': D(45), 'forearmL': D(30), 'forearmR': D(30)}), (3, {'thighL': D(85), 'thighR': D(85), 'shinL': D(-85), 'shinR': D(-85), 'upperarmL': D(45), 'upperarmR': D(45), 'forearmL': D(30), 'forearmR': D(30)})]))
acts.append(action('wave', 24, [(1, {'upperarmR': D(10)}), (8, {'upperarmR': D(160), 'forearmR': D(20)}), (14, {'upperarmR': D(160), 'forearmR': D(-20)}), (20, {'upperarmR': D(160), 'forearmR': D(20)}), (25, {'upperarmR': D(10)})]))

arm.animation_data.action = None
for b in pb: b.rotation_euler = (0, 0, 0)
bpy.ops.object.mode_set(mode='OBJECT')
# NLA: każda akcja jako ścieżka, żeby eksporter wziął wszystkie
for a in acts:
    tr = arm.animation_data.nla_tracks.new(); tr.name = a.name
    st = tr.strips.new(a.name, 1, a); st.mute = False

bpy.ops.object.select_all(action='SELECT')
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animations=True,
                          export_animation_mode='NLA_TRACKS', export_apply=False, export_yup=True)
print('saved', OUT, os.path.getsize(OUT), 'bytes; tris ~', sum(len(p.vertices) - 2 for p in obj.data.polygons))
