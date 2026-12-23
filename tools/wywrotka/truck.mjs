// Low-poly dump truck ("wywrotka") with a tipping bed, telescopic hoist and swinging tailgate.
// Y up, meters, truck faces +Z. Animated parts are separate nodes so a game can drive them too.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const V = (a) => new THREE.Vector3(...a);
const UP = new THREE.Vector3(0, 1, 0);
const DEG = Math.PI / 180;
const HALF_PI = Math.PI / 2;

// ---------------------------------------------------------------- materials
const MAT_DEFS = {
  Paint: { color: 0xf2b705, rough: 0.55 },
  PaintDark: { color: 0xcf9300, rough: 0.6 },
  Chassis: { color: 0x2b2c30, rough: 0.75 },
  Black: { color: 0x151517, rough: 0.8, double: true },
  Tire: { color: 0x1a1a1c, rough: 0.95 },
  Hub: { color: 0xb8bcc2, rough: 0.35, metal: 0.6 },
  Chrome: { color: 0xd5d8dc, rough: 0.25, metal: 0.8 },
  Glass: { color: 0x22313f, rough: 0.15 },
  Grill: { color: 0x55585e, rough: 0.5, metal: 0.3 },
  Headlight: { color: 0xfff6dc, emissive: 0xfff0c0, ei: 0.6 },
  Taillight: { color: 0xc81616, emissive: 0x900000, ei: 0.5 },
  Amber: { color: 0xff9a00, emissive: 0xff7a00, ei: 0.7 },
  Hydraulic: { color: 0x3a3d44, rough: 0.5, metal: 0.4 },
  Load: { color: 0x8a7b66, rough: 1 },
};
const materials = {};
function material(name) {
  if (!materials[name]) {
    const d = MAT_DEFS[name];
    materials[name] = new THREE.MeshStandardMaterial({
      name, color: d.color, roughness: d.rough ?? 0.7, metalness: d.metal ?? 0,
      emissive: d.emissive ?? 0x000000, emissiveIntensity: d.ei ?? 1,
      side: d.double ? THREE.DoubleSide : THREE.FrontSide, flatShading: true,
    });
  }
  return materials[name];
}

// ---------------------------------------------------------------- part builder
class Part {
  constructor(name, pos = [0, 0, 0]) {
    this.node = new THREE.Group();
    this.node.name = name;
    this.node.position.set(...pos);
    this.geoms = new Map();
  }
  add(geom, mat, { pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], quat = null } = {}) {
    const q = quat ?? new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot));
    const g = geom.index ? geom.toNonIndexed() : geom.clone();
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    g.applyMatrix4(new THREE.Matrix4().compose(V(pos), q, V(scale)));
    if (!this.geoms.has(mat)) this.geoms.set(mat, []);
    this.geoms.get(mat).push(g);
    return this;
  }
  box(size, mat, o) { return this.add(new THREE.BoxGeometry(...size), mat, o); }
  cyl(rt, rb, h, seg, mat, o, ts = 0, tl = Math.PI * 2, open = false) {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open, ts, tl), mat, o);
  }
  // cylinder along X (axles, wheels, hinge pins)
  cylX(r, w, seg, mat, pos, ts = 0, tl = Math.PI * 2, open = false) {
    return this.cyl(r, r, w, seg, mat, { pos, rot: [0, 0, HALF_PI] }, ts, tl, open);
  }
  between(a, b, r1, r2, mat, seg = 8) {
    const A = V(a), B = V(b), d = B.clone().sub(A);
    const q = new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize());
    return this.add(new THREE.CylinderGeometry(r2, r1, d.length(), seg), mat, { pos: A.add(B).multiplyScalar(0.5).toArray(), quat: q });
  }
  // side profile [[z, y], ...] extruded across X (width centered on xc)
  profile(points, width, mat, xc = 0) {
    const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
    // shape (sx, sy, sz) -> world (x = -sz, y = sy, z = sx), then center in X
    return this.add(g, mat, { pos: [xc + width / 2, 0, 0], rot: [0, -HALF_PI, 0] });
  }
  finish() {
    for (const [mat, list] of this.geoms) {
      const g = mergeGeometries(list);
      g.computeVertexNormals(); // non-indexed -> flat facets
      const mesh = new THREE.Mesh(g, material(mat));
      mesh.name = `${this.node.name}_${mat}`;
      this.node.add(mesh);
    }
    return this.node;
  }
}

// deterministic pseudo random for the gravel pile
function rng(seed) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

// ---------------------------------------------------------------- layout
export const RIG = {
  hinge: [0, 1.15, -3.2],        // bed hinge (rear), world
  hoistBase: [0, 0.8, 1.6],      // hoist lower pivot, world
  hoistAttach: [0, 1.2, 4.8],    // hoist upper pivot, in bed space
  stageLen: 1.55,
  stages: 4,
  maxTilt: 50 * DEG,
  wheelRadius: 0.52,
  wheels: [
    ['Wheel_FL', [1.05, 0.52, 2.55], 'single'],
    ['Wheel_FR', [-1.05, 0.52, 2.55], 'single'],
    ['Wheel_RL1', [0.95, 0.52, -1.35], 'dual'],
    ['Wheel_RR1', [-0.95, 0.52, -1.35], 'dual'],
    ['Wheel_RL2', [0.95, 0.52, -2.6], 'dual'],
    ['Wheel_RR2', [-0.95, 0.52, -2.6], 'dual'],
  ],
};

// v50: cab door on its front hinge – the game swings it open when someone gets in
function buildDoor(s) {
  const d = new Part(s > 0 ? 'Door_L' : 'Door_R', [s * 1.2, 0, 3.13]);
  d.box([0.05, 0.8, 1.13], 'Paint', { pos: [s * -0.025, 1.8, -0.565] });
  d.box([0.02, 0.6, 1.13], 'Glass', { pos: [s * -0.015, 2.5, -0.565] });
  d.box([0.03, 0.04, 0.18], 'Chrome', { pos: [s * 0.015, 1.95, -0.88] });
  return d.finish();
}

function buildBody() {
  const b = new Part('Body');
  // chassis
  for (const s of [-1, 1]) b.box([0.16, 0.26, 6.9], 'Chassis', { pos: [s * 0.42, 0.85, 0.05] });
  for (const z of [-3.3, -2.0, -0.7, 0.6, 1.9, 3.2]) b.box([0.84, 0.12, 0.12], 'Chassis', { pos: [0, 0.85, z] });
  for (const z of [2.55, -1.35, -2.6]) b.cylX(0.07, 1.9, 8, 'Chassis', [0, 0.52, z]);
  for (const z of [-1.35, -2.6]) b.add(new THREE.SphereGeometry(0.2, 8, 6), 'Chassis', { pos: [0, 0.52, z], scale: [1, 0.9, 0.8] });
  for (const s of [-1, 1]) b.box([0.12, 0.3, 0.3], 'Chassis', { pos: [s * 0.45, 1.03, -3.2] });
  b.cylX(0.06, 1.1, 8, 'Chrome', RIG.hinge);
  b.box([0.5, 0.16, 0.4], 'Chassis', { pos: [0, 0.75, 1.6] });
  b.box([1.0, 0.1, 0.1], 'Chassis', { pos: [0, 0.78, 1.6] });

  // cab (v50): the same outline as before, but hollow – floor block, walls, pillars and roof, with an interior
  b.profile([[1.75, 1.1], [3.62, 1.1], [3.62, 1.4], [1.75, 1.4]], 2.4, 'Paint');
  b.box([2.4, 0.64, 0.05], 'Paint', { pos: [0, 1.72, 3.595] });
  b.profile([[1.75, 2.9], [3.3167, 2.9], [3.3, 2.95], [1.75, 2.95]], 2.4, 'Paint');
  b.box([2.4, 0.92, 0.05], 'Paint', { pos: [0, 1.86, 1.775] });
  b.box([2.4, 0.13, 0.05], 'Paint', { pos: [0, 2.84, 1.775] });
  for (const s of [-1, 1]) {
    const side = (pts, mat = 'Paint', w = 0.05, x = 1.175) => b.profile(pts, w, mat, s * x);
    side([[3.13, 1.4], [3.62, 1.4], [3.62, 2.0], [3.5526, 2.2], [3.13, 2.2]]);
    side([[1.75, 1.4], [2.0, 1.4], [2.0, 2.9], [1.75, 2.9]]);
    side([[2.0, 2.8], [3.3505, 2.8], [3.3167, 2.9], [2.0, 2.9]]);
    side([[3.62, 2.0], [3.3167, 2.9], [3.2, 2.9], [3.5, 2.0]], 'Paint', 0.14, 1.13);
    side([[3.13, 2.2], [3.18, 2.2], [3.18, 2.8], [3.13, 2.8]], 'Black');
    side([[3.18, 2.2], [3.44, 2.2], [3.24, 2.8], [3.18, 2.8]], 'Glass', 0.02, 1.185);
    b.box([0.5, 0.92, 0.05], 'Paint', { pos: [s * 0.95, 2.4, 1.775] });
    // seats
    b.box([0.56, 0.16, 0.52], 'Black', { pos: [s * 0.55, 1.62, 2.42] });
    b.box([0.3, 0.16, 0.36], 'Chassis', { pos: [s * 0.55, 1.47, 2.4] });
    b.box([0.54, 0.74, 0.12], 'Black', { pos: [s * 0.55, 2.0, 2.08], rot: [-0.12, 0, 0] });
    b.box([0.28, 0.2, 0.1], 'Black', { pos: [s * 0.55, 2.5, 2.02] });
  }
  b.box([2.3, 0.02, 1.8], 'Chassis', { pos: [0, 1.41, 2.68] });
  b.box([2.28, 0.34, 0.36], 'Black', { pos: [0, 1.88, 3.38] });
  b.between([0.55, 1.6, 3.2], [0.55, 2.0, 2.98], 0.03, 0.03, 'Chassis', 6);
  b.add(new THREE.TorusGeometry(0.22, 0.02, 6, 18), 'Black', { pos: [0.55, 2.02, 2.96], rot: [0.95, 0, 0] });
  b.box([0.4, 0.03, 0.03], 'Black', { pos: [0.55, 2.02, 2.96] });
  b.box([2.3, 0.05, 1.45], 'PaintDark', { pos: [0, 2.975, 2.5] });
  // windshield on the slope (3.62,2.0)->(3.3,2.95)
  b.box([2.1, 0.86, 0.02], 'Glass', { pos: [0, 2.48, 3.472], rot: [-0.326, 0, 0] });
  b.box([2.36, 0.06, 0.28], 'Black', { pos: [0, 2.97, 3.36], rot: [0.15, 0, 0] });
  for (const s of [-1, 1]) {
    for (const z of [1.99, 3.14]) b.box([0.012, 1.05, 0.02], 'Black', { pos: [s * 1.202, 1.675, z] });
    // mirror
    b.between([s * 1.2, 2.45, 3.3], [s * 1.46, 2.58, 3.36], 0.02, 0.02, 'Black', 6);
    b.box([0.07, 0.42, 0.2], 'Black', { pos: [s * 1.48, 2.42, 3.36] });
    // step + front fender
    b.box([0.32, 0.05, 0.5], 'Chrome', { pos: [s * 1.12, 0.72, 3.05] });
    b.box([0.05, 0.4, 0.05], 'Chassis', { pos: [s * 1.0, 0.9, 3.05] });
    b.cyl(0.66, 0.66, 0.44, 10, 'Black', { pos: [s * 1.05, 0.52, 2.55], rot: [0, 0, HALF_PI] }, 0, Math.PI, true);
    // headlight + indicator
    b.box([0.42, 0.2, 0.04], 'Headlight', { pos: [s * 0.9, 1.42, 3.635] });
    b.box([0.14, 0.12, 0.04], 'Amber', { pos: [s * 1.16, 1.42, 3.635] });
  }
  b.box([1.4, 0.45, 0.02], 'Glass', { pos: [0, 2.55, 1.745] });
  // grill + bumper
  b.box([1.3, 0.62, 0.04], 'Grill', { pos: [0, 1.75, 3.635] });
  for (let i = 0; i < 5; i++) b.box([1.2, 0.05, 0.02], 'Black', { pos: [0, 1.52 + 0.11 * i, 3.66] });
  b.box([2.5, 0.3, 0.25], 'Chassis', { pos: [0, 0.92, 3.72] });
  b.box([0.8, 0.12, 0.03], 'Black', { pos: [0, 0.92, 3.85] });
  // roof beacons
  b.box([1.0, 0.08, 0.3], 'Chassis', { pos: [0, 3.04, 2.9] });
  for (const s of [-1, 1]) b.cyl(0.08, 0.09, 0.13, 8, 'Amber', { pos: [s * 0.35, 3.145, 2.9] });
  // exhaust stack, fuel tank, battery box
  b.cyl(0.08, 0.08, 2.15, 8, 'Chrome', { pos: [1.1, 2.0, 1.62] });
  b.cyl(0.1, 0.1, 0.6, 8, 'Chassis', { pos: [1.1, 2.2, 1.62] });
  b.cyl(0.3, 0.3, 0.9, 10, 'Chrome', { pos: [-0.95, 0.82, 1.1], rot: [HALF_PI, 0, 0] });
  b.box([0.4, 0.4, 0.6], 'Chassis', { pos: [0.85, 0.82, 1.1] });
  // rear mudguards, lights, underride bar
  for (const s of [-1, 1]) {
    b.box([0.8, 0.05, 2.35], 'Black', { pos: [s * 0.95, 1.12, -1.97] });
    b.box([0.8, 0.45, 0.04], 'Black', { pos: [s * 0.95, 0.88, -3.17] });
    b.box([0.28, 0.12, 0.03], 'Taillight', { pos: [s * 0.9, 0.75, -3.52] });
    b.box([0.08, 0.35, 0.08], 'Chassis', { pos: [s * 0.6, 0.55, -3.45] });
  }
  b.box([2.3, 0.15, 0.1], 'Chassis', { pos: [0, 0.75, -3.46] });
  b.box([2.0, 0.12, 0.12], 'Chassis', { pos: [0, 0.4, -3.45] });
  return b.finish();
}

function buildWheel([name, pos, type]) {
  const w = new Part(name, pos);
  const r = RIG.wheelRadius;
  const out = Math.sign(pos[0]);
  const tires = type === 'dual' ? [[-0.17, 0.32], [0.17, 0.32]] : [[0, 0.38]];
  for (const [x, width] of tires) {
    w.cylX(r, width, 12, 'Tire', [x, 0, 0]);
    w.cylX(r * 0.6, width + 0.02, 12, 'Hub', [x, 0, 0]);
  }
  // hub cap + wheel nuts on the outer tire
  const capX = (type === 'dual' ? 0.17 : 0) * out;
  const capW = (type === 'dual' ? 0.32 : 0.38);
  w.cylX(0.13, capW + 0.06, 8, 'Chrome', [capX, 0, 0]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    w.cylX(0.025, capW + 0.04, 6, 'Chassis', [capX, Math.cos(a) * 0.2, Math.sin(a) * 0.2]);
  }
  return w.finish();
}

function buildBed() {
  const bed = new Part('Bed', RIG.hinge);
  // floor + sub-frame
  bed.box([2.4, 0.12, 4.7], 'Paint', { pos: [0, 0.16, 2.3] });
  for (const s of [-1, 1]) bed.box([0.14, 0.27, 4.6], 'Chassis', { pos: [s * 0.45, -0.035, 2.3] });
  for (const z of [0.4, 1.5, 2.6, 3.7]) bed.box([2.3, 0.1, 0.1], 'Chassis', { pos: [0, 0.05, z] });
  bed.cylX(0.09, 1.0, 8, 'Chassis', [0, 0, 0]);
  // side walls with vertical ribs
  for (const s of [-1, 1]) {
    bed.box([0.08, 1.1, 4.7], 'Paint', { pos: [s * 1.16, 0.77, 2.3] });
    bed.box([0.14, 0.1, 4.75], 'PaintDark', { pos: [s * 1.17, 1.35, 2.3] });
    bed.box([0.12, 0.1, 4.75], 'PaintDark', { pos: [s * 1.18, 0.24, 2.3] });
    for (const z of [0.45, 1.35, 2.25, 3.15, 4.05]) bed.box([0.06, 1.05, 0.1], 'PaintDark', { pos: [s * 1.215, 0.78, z] });
  }
  // headboard (front wall) + hoist bracket
  bed.box([2.4, 1.55, 0.1], 'Paint', { pos: [0, 0.97, 4.6] });
  bed.box([2.45, 0.1, 0.16], 'PaintDark', { pos: [0, 1.75, 4.6] });
  for (const y of [0.6, 1.15]) bed.box([2.3, 0.08, 0.06], 'PaintDark', { pos: [0, y, 4.67] });
  bed.box([0.36, 0.3, 0.25], 'Chassis', { pos: [0, 1.2, 4.75] });
  const node = bed.finish();

  // tailgate, hinged on top of the rear opening
  const tg = new Part('Tailgate', [0, 1.32, -0.05]);
  tg.box([2.3, 1.1, 0.08], 'Paint', { pos: [0, -0.55, -0.04] });
  for (const y of [-0.25, -0.65, -1.0]) tg.box([2.3, 0.08, 0.05], 'PaintDark', { pos: [0, y, -0.1] });
  tg.cylX(0.05, 2.5, 8, 'Chassis', [0, 0, 0]);
  node.add(tg.finish());

  // gravel load (separate node, can be hidden or animated by the game)
  const load = new Part('Load', [0, 0.22, 2.3]);
  load.add(snapJitter(rng(7)), 'Load', { pos: [0, 0.34, 0], scale: [1.0, 0.62, 1.95] });
  node.add(load.finish());
  return node;
}

// gravel pile: icosahedron with per-vertex jitter that stays watertight
function snapJitter(rand) {
  const base = new THREE.IcosahedronGeometry(1, 1);
  const merged = mergeVertices(base);
  const p = merged.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i).multiplyScalar(1 + (rand() - 0.5) * 0.28);
    p.setXYZ(i, v.x, Math.max(v.y, -0.55), v.z);
  }
  return merged;
}
function mergeVertices(geom) {
  const g = geom.clone();
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  const pos = g.attributes.position;
  const map = new Map(), verts = [], index = [];
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
    if (!map.has(key)) { map.set(key, verts.length / 3); verts.push(pos.getX(i), pos.getY(i), pos.getZ(i)); }
    index.push(map.get(key));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  out.setIndex(index);
  return out;
}

function buildHoist() {
  const root = new THREE.Group();
  root.name = 'Hoist';
  root.position.set(...RIG.hoistBase);
  const radii = [0.13, 0.11, 0.09, 0.07];
  for (let k = 0; k < RIG.stages; k++) {
    const st = new Part(`Hoist_Stage${k}`);
    const L = RIG.stageLen;
    st.cyl(radii[k], radii[k], L, 10, k === RIG.stages - 1 ? 'Chrome' : 'Hydraulic', { pos: [0, L / 2, 0] });
    if (k < RIG.stages - 1) st.cyl(radii[k] + 0.015, radii[k] + 0.015, 0.06, 10, 'Chassis', { pos: [0, L - 0.03, 0] });
    if (k === 0) st.cylX(0.06, 0.45, 8, 'Chrome', [0, 0, 0]);
    if (k === RIG.stages - 1) { st.box([0.12, 0.12, 0.14], 'Chassis', { pos: [0, L, 0] }); st.cylX(0.04, 0.4, 8, 'Chrome', [0, L, 0]); }
    root.add(st.finish());
  }
  return root;
}

export function buildTruck() {
  const truck = new THREE.Group();
  truck.name = 'Wywrotka';
  truck.add(buildBody(), buildDoor(1), buildDoor(-1));
  const cabin = new THREE.Group(); cabin.name = 'Cabin'; cabin.position.set(0.55, 1.72, 2.4); truck.add(cabin); // driver's hips: the game sees that the cab has an interior
  for (const w of RIG.wheels) truck.add(buildWheel(w));
  truck.add(buildBed());
  truck.add(buildHoist());
  return truck;
}

// ---------------------------------------------------------------- animation
const FPS = 30;
const smooth = (t) => t * t * (3 - 2 * t);
function keys(t, k) {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i][0]) {
      const [t0, v0] = k[i - 1], [t1, v1] = k[i];
      return v0 + (v1 - v0) * smooth((t - t0) / (t1 - t0));
    }
  }
  return k[k.length - 1][1];
}

// Rig state for a bed tilt angle: bed + hoist orientation + telescope stage offsets.
export function solveRig(tilt) {
  const bedQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -tilt);
  const attach = V(RIG.hoistAttach).applyQuaternion(bedQ).add(V(RIG.hinge));
  const dir = attach.sub(V(RIG.hoistBase));
  const L = dir.length();
  const hoistQ = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
  const n = RIG.stages - 1;
  const stageY = Array.from({ length: n }, (_, i) => ((L - RIG.stageLen) * (i + 1)) / n);
  return { bedQ, hoistQ, stageY, length: L };
}

function sampleClip(name, T, at) {
  const n = Math.round(T * FPS);
  const tracks = new Map(); // "node.prop" -> {type, times, values}
  const push = (path, type, value) => {
    if (!tracks.has(path)) tracks.set(path, { type, values: [] });
    tracks.get(path).values.push(...value);
  };
  const times = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * T;
    times.push(t);
    for (const [path, type, value] of at(t)) push(path, type, value);
  }
  const out = [];
  for (const [path, { type, values }] of tracks) {
    if (type === 'q') {
      for (let i = 4; i < values.length; i += 4) { // keep quaternion signs continuous
        const d = values[i] * values[i - 4] + values[i + 1] * values[i - 3] + values[i + 2] * values[i - 2] + values[i + 3] * values[i - 1];
        if (d < 0) for (let k = 0; k < 4; k++) values[i + k] *= -1;
      }
      out.push(new THREE.QuaternionKeyframeTrack(path, times, values));
    } else {
      out.push(new THREE.VectorKeyframeTrack(path, times, values));
    }
  }
  return new THREE.AnimationClip(name, T, out);
}

function rigTracks(tilt, tailgateExtra = 0) {
  const r = solveRig(tilt);
  const tg = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tilt + tailgateExtra);
  const list = [
    ['Bed.quaternion', 'q', r.bedQ.toArray()],
    ['Hoist.quaternion', 'q', r.hoistQ.toArray()],
    ['Tailgate.quaternion', 'q', tg.toArray()],
  ];
  r.stageY.forEach((y, i) => list.push([`Hoist_Stage${i + 1}.position`, 'v', [0, y, 0]]));
  return list;
}

export function makeClips() {
  const max = RIG.maxTilt;
  const dump = sampleClip('Dump', 8, (t) => {
    const tilt = keys(t, [[0, 0], [0.4, 0], [3.0, max], [5.4, max], [8, 0]]);
    const gate = keys(t, [[0, 0], [2.2, 0], [3.0, 0.4], [4.8, 0.4], [5.6, 0]]);
    const z = keys(t, [[0, 0], [2.0, 0], [4.8, -3.6]]);
    const y = keys(t, [[0, 0], [3.4, 0], [4.8, -0.35]]);
    const s = keys(t, [[0, 1], [3.2, 1], [4.8, 0.001]]);
    return [
      ...rigTracks(tilt, gate),
      ['Load.position', 'v', [0, 0.22 + y, 2.3 + z]],
      ['Load.scale', 'v', [s, s, s]],
    ];
  });
  const raise = sampleClip('Bed_Raise', 3, (t) => rigTracks(keys(t, [[0, 0], [3, max]])));
  const lower = sampleClip('Bed_Lower', 3, (t) => rigTracks(keys(t, [[0, max], [3, 0]])));
  const drive = sampleClip('Drive', 1, (t) => {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (t / 1) * Math.PI * 2).toArray();
    return RIG.wheels.map(([name]) => [`${name}.quaternion`, 'q', q]);
  });
  return [dump, raise, lower, drive];
}
