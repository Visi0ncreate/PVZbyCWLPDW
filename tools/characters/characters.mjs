// Procedural low-poly skinned characters (Y up, meters, facing +Z).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const V = (a) => new THREE.Vector3(...a);
const UP = new THREE.Vector3(0, 1, 0);
const P8 = Math.PI / 8;
const lerp3 = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const clamp01 = (x) => Math.min(1, Math.max(0, x));

// Rotation taking the frame (primary a0, secondary b0) onto (a1, b1).
function basis(a, b) {
  const y = a.clone().normalize();
  const x = b.clone().sub(y.clone().multiplyScalar(b.dot(y))).normalize();
  const z = new THREE.Vector3().crossVectors(x, y);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
export function quatFromAxes(a0, b0, a1, b1) {
  return basis(V(a1), V(b1)).multiply(basis(V(a0), V(b0)).invert());
}

// World-space hand orientation while holding a weapon (finger direction, palm normal).
export const HOLD = {
  R: { finger: [0, -0.2, 1], palm: [1, 0, 0] },
  L: { finger: [-0.45, 0, 1], palm: [0, 1, 0] },
};

class Builder {
  constructor(name, joints) {
    this.name = name;
    this.joints = joints;
    this.names = Object.keys(joints);
    this.index = Object.fromEntries(this.names.map((n, i) => [n, i]));
    this.parts = new Map();
    this.bone = 'Hips';
  }
  on(bone) { this.bone = bone; return this; }

  add(geom, mat, { pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], quat = null } = {}, w = null) {
    const q = quat ?? new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot));
    const m = new THREE.Matrix4().compose(V(pos), q, V(scale));
    const g = geom.index ? geom.toNonIndexed() : geom.clone();
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    g.applyMatrix4(m);
    const weights = w ?? this.bone;
    const n = g.attributes.position.count;
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    const p = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(g.attributes.position, i);
      const list = typeof weights === 'string' ? [[weights, 1]] : weights(p);
      list.forEach(([bone, wt], k) => {
        if (!(bone in this.index)) throw new Error(`unknown bone ${bone}`);
        si[i * 4 + k] = this.index[bone];
        sw[i * 4 + k] = wt;
      });
    }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    if (!this.parts.has(mat.name)) this.parts.set(mat.name, { mat, geoms: [] });
    this.parts.get(mat.name).geoms.push(g);
  }

  box(size, mat, opts, w) { this.add(new THREE.BoxGeometry(...size), mat, opts, w); }
  cyl(rTop, rBot, h, seg, mat, opts, thetaStart = P8, thetaLen = Math.PI * 2, open = false, w = null) {
    this.add(new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open, thetaStart, thetaLen), mat, opts, w);
  }
  ball(p, r, mat, scale = [1, 1, 1], w = null) {
    this.add(new THREE.SphereGeometry(r, 6, 4), mat, { pos: p, scale }, w);
  }
  limb(a, b, r1, r2, mat, seg = 6, sz = 1, w = null) {
    const A = V(a), B = V(b);
    const d = B.clone().sub(A);
    const len = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, d.normalize());
    this.add(new THREE.CylinderGeometry(r2, r1, len, seg), mat,
      { pos: A.add(B).multiplyScalar(0.5).toArray(), quat: q, scale: [1, 1, sz] }, w);
  }
  // two collinear prisms a->j->b sharing the ring at j, which is skinned 50/50 to both bones
  limbJ(a, j, b, ra, rj, rb, mat, boneA, boneB, seg = 6) {
    const J = V(j);
    const near = (v) => v.distanceTo(J) <= rj * 1.02 + 1e-4;
    const mix = [[boneA, 0.5], [boneB, 0.5]];
    this.limb(a, j, ra, rj, mat, seg, 1, (v) => (near(v) ? mix : [[boneA, 1]]));
    this.limb(j, b, rj, rb, mat, seg, 1, (v) => (near(v) ? mix : [[boneB, 1]]));
  }
  orientedBox(center, size, dir, side, mat, w) {
    const y = V(dir).normalize();
    const x = V(side).sub(y.clone().multiplyScalar(V(side).dot(y))).normalize();
    const z = new THREE.Vector3().crossVectors(x, y);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    this.add(new THREE.BoxGeometry(...size), mat, { pos: center, quat: q }, w);
  }

  build() {
    const group = new THREE.Group();
    group.name = this.name;
    const bones = {};
    for (const n of this.names) { bones[n] = new THREE.Bone(); bones[n].name = n; }
    for (const n of this.names) {
      const j = this.joints[n];
      const pp = j.parent ? this.joints[j.parent].pos : [0, 0, 0];
      bones[n].position.set(j.pos[0] - pp[0], j.pos[1] - pp[1], j.pos[2] - pp[2]);
      if (j.quat) bones[n].quaternion.copy(j.quat);
      if (j.parent) bones[j.parent].add(bones[n]);
    }
    group.add(bones.Hips);
    group.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(this.names.map((n) => bones[n]));
    for (const [name, { mat, geoms }] of this.parts) {
      const g = mergeGeometries(geoms);
      g.computeVertexNormals(); // non-indexed -> flat (faceted) normals
      const material = new THREE.MeshStandardMaterial({
        name, color: mat.color, roughness: mat.rough ?? 0.8, metalness: mat.metal ?? 0,
        side: mat.double ? THREE.DoubleSide : THREE.FrontSide, flatShading: true,
      });
      const mesh = new THREE.SkinnedMesh(g, material);
      mesh.name = `${this.name}_${name}`;
      group.add(mesh);
      mesh.bind(skeleton, new THREE.Matrix4());
    }
    return { group, bones, joints: this.joints };
  }
}

const mat = (name, color, extra = {}) => ({ name, color, ...extra });

// Skeleton layout from a few body measurements.
function makeJoints({ hips, spine, chest, neck, head, shoulder, wrist, hip, knee, ankle }) {
  const J = {
    Hips: { pos: [0, hips, 0] },
    Spine: { parent: 'Hips', pos: [0, spine, 0] },
    Chest: { parent: 'Spine', pos: [0, chest, 0] },
    Neck: { parent: 'Chest', pos: [0, neck, 0] },
    Head: { parent: 'Neck', pos: [0, head, 0] },
  };
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const S = [s * shoulder[0], shoulder[1], 0], W = [s * wrist[0], wrist[1], 0];
    J[`UpperArm_${side}`] = { parent: 'Chest', pos: S };
    J[`LowerArm_${side}`] = { parent: `UpperArm_${side}`, pos: lerp3(S, W, 0.51) };
    J[`Hand_${side}`] = { parent: `LowerArm_${side}`, pos: W };
    J[`UpperLeg_${side}`] = { parent: 'Hips', pos: [s * hip[0], hip[1], 0] };
    J[`LowerLeg_${side}`] = { parent: `UpperLeg_${side}`, pos: [s * hip[0], knee, 0] };
    J[`Foot_${side}`] = { parent: `LowerLeg_${side}`, pos: [s * hip[0], ankle, 0] };
  }
  // weapon socket in the right palm: its world frame is (+Z barrel, +Y up) when the
  // hand is in the HOLD orientation
  const fR = V(J.Hand_R.pos).sub(V(J.LowerArm_R.pos)).normalize();
  const holdQ = quatFromAxes(fR, [1, 0, 0], HOLD.R.finger, HOLD.R.palm);
  J.Weapon_R = {
    parent: 'Hand_R',
    pos: V(J.Hand_R.pos).add(fR.clone().multiplyScalar(0.06)).toArray(),
    quat: holdQ.clone().invert(),
  };
  return J;
}

const handDir = (J, side) => V(J[`Hand_${side}`].pos).sub(V(J[`LowerArm_${side}`].pos)).normalize();
const torsoW = (v) => { const t = clamp01((v.y - 1.05) / 0.4); return [['Spine', 1 - t], ['Chest', t]]; };

// ---------------------------------------------------------------- police
export function buildPolice() {
  const M = {
    shirt: mat('Shirt', 0x3a6fb5),
    pants: mat('Pants', 0x2c4f86),
    cap: mat('Cap', 0x355f9e),
    navy: mat('Navy', 0x1d2c47),
    black: mat('Black', 0x161616),
    gold: mat('Gold', 0xe6b43c, { rough: 0.45, metal: 0.3 }),
    skin: mat('Skin', 0xe9b58f),
    hair: mat('Hair', 0x6b3d24),
    glass: mat('Sunglasses', 0x1b1d22, { rough: 0.25 }),
  };
  const J = makeJoints({
    hips: 0.95, spine: 1.02, chest: 1.3, neck: 1.52, head: 1.64,
    shoulder: [0.25, 1.46], wrist: [0.32, 0.92], hip: [0.1, 0.92], knee: 0.5, ankle: 0.08,
  });
  const b = new Builder('Police', J);

  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const x = s * 0.1;
    b.on(`Foot_${side}`).box([0.13, 0.08, 0.27], M.black, { pos: [x, 0.04, 0.035] });
    b.limbJ([x, 0.92, 0], [x, 0.5, 0], [x, 0.07, 0], 0.1, 0.078, 0.068, M.pants, `UpperLeg_${side}`, `LowerLeg_${side}`);
    b.on(`UpperLeg_${side}`).ball([x, 0.92, 0], 0.095, M.pants);
  }
  b.on('Hips');
  b.cyl(0.19, 0.17, 0.16, 8, M.pants, { pos: [0, 0.9, 0], scale: [1, 1, 0.7] });
  b.cyl(0.205, 0.2, 0.07, 8, M.black, { pos: [0, 0.99, 0], scale: [1, 1, 0.73] });
  b.box([0.085, 0.052, 0.02], M.gold, { pos: [0, 0.99, 0.142] });
  for (const s of [-1, 1]) b.box([0.07, 0.08, 0.06], M.black, { pos: [s * 0.165, 0.975, 0.07], rot: [0, s * 0.5, 0] });
  b.box([0.065, 0.15, 0.09], M.black, { pos: [-0.21, 0.94, -0.03] });
  b.box([0.05, 0.07, 0.05], M.black, { pos: [0.2, 0.96, -0.06] });

  // torso (blended Spine -> Chest)
  b.cyl(0.23, 0.19, 0.5, 8, M.shirt, { pos: [0, 1.27, 0], scale: [1, 1, 0.62] }, P8, Math.PI * 2, false, torsoW);
  b.on('Chest').cyl(0.12, 0.23, 0.08, 8, M.shirt, { pos: [0, 1.56, 0], scale: [1, 1, 0.62] });
  for (const s of [-1, 1]) {
    b.box([0.1, 0.018, 0.075], M.navy, { pos: [s * 0.19, 1.555, 0], rot: [0, 0, s * -0.45] });
    b.box([0.075, 0.055, 0.02], M.shirt, { pos: [s * 0.045, 1.55, 0.112], rot: [-0.35, 0, s * 0.55] });
    b.box([0.02, 0.02, 0.006], M.gold, { pos: [s * 0.06, 1.545, 0.124], rot: [-0.35, 0, s * 0.55] });
  }
  b.box([0.045, 0.04, 0.03], M.black, { pos: [0, 1.525, 0.13] });
  b.limb([0, 1.51, 0.147], [0, 1.24, 0.13], 0.026, 0.036, M.black, 4, 0.3, torsoW);
  b.add(new THREE.ConeGeometry(0.036, 0.055, 4), M.black, { pos: [0, 1.213, 0.13], rot: [Math.PI, 0, 0], scale: [1, 1, 0.3] }, torsoW);
  b.box([0.06, 0.07, 0.014], M.gold, { pos: [0.1, 1.4, 0.135], rot: [0, 0.3, 0] });
  b.add(new THREE.ConeGeometry(0.03, 0.03, 4, 1, false, Math.PI / 4), M.gold, { pos: [0.1, 1.351, 0.135], rot: [Math.PI, -0.3, 0], scale: [1.4, 1, 0.33] });
  b.box([0.032, 0.035, 0.016], M.navy, { pos: [0.1, 1.405, 0.138], rot: [0, 0.3, 0] });
  b.box([0.065, 0.016, 0.012], M.gold, { pos: [-0.1, 1.41, 0.137], rot: [0, -0.3, 0] });

  // arms (rest: hanging)
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const S = J[`UpperArm_${side}`].pos, E = J[`LowerArm_${side}`].pos, W = J[`Hand_${side}`].pos;
    b.limbJ(S, E, W, 0.07, 0.06, 0.05, M.shirt, `UpperArm_${side}`, `LowerArm_${side}`);
    b.on(`UpperArm_${side}`).ball(S, 0.08, M.shirt);
    b.box([0.035, 0.07, 0.035], M.navy, { pos: [s * 0.265, 1.36, 0], rot: [0, 0, s * 0.13] });
    const dir = handDir(J, side);
    b.on(`Hand_${side}`);
    b.orientedBox(V(W).addScaledVector(dir, 0.06).toArray(), [0.045, 0.11, 0.08], dir.toArray(), [1, 0, 0], M.skin);
    b.orientedBox(V(W).addScaledVector(dir, 0.045).add(V([-s * 0.012, 0, 0.045])).toArray(),
      [0.025, 0.06, 0.025], dir.toArray(), [1, 0, 0], M.skin);
  }

  // neck + head
  b.on('Neck').limb([0, 1.5, 0], [0, 1.64, 0], 0.056, 0.056, M.skin);
  b.on('Head');
  b.cyl(0.105, 0.085, 0.07, 8, M.skin, { pos: [0, 1.605, 0.0], scale: [1, 1, 1.05] });
  b.cyl(0.1, 0.105, 0.2, 8, M.skin, { pos: [0, 1.74, 0], scale: [1, 1, 1.05] });
  b.box([0.03, 0.05, 0.035], M.skin, { pos: [0, 1.715, 0.112], rot: [0.25, 0, 0] });
  for (const s of [-1, 1]) {
    b.box([0.02, 0.05, 0.035], M.skin, { pos: [s * 0.105, 1.72, -0.005] });
    b.box([0.02, 0.075, 0.04], M.hair, { pos: [s * 0.1, 1.765, 0.035] });
    b.box([0.062, 0.04, 0.016], M.glass, { pos: [s * 0.044, 1.758, 0.104], rot: [0, s * 0.3, 0] });
    b.box([0.008, 0.012, 0.12], M.glass, { pos: [s * 0.1, 1.768, 0.045] });
    b.box([0.024, 0.055, 0.022], M.hair, { pos: [s * 0.045, 1.655, 0.1], rot: [0, s * 0.3, s * 0.15] });
  }
  b.box([0.03, 0.01, 0.012], M.glass, { pos: [0, 1.768, 0.112] });
  b.box([0.1, 0.028, 0.022], M.hair, { pos: [0, 1.685, 0.104] });
  b.box([0.19, 0.06, 0.05], M.hair, { pos: [0, 1.79, -0.085] });
  b.cyl(0.118, 0.112, 0.045, 8, M.navy, { pos: [0, 1.83, 0], scale: [1, 1, 1.05] });
  b.cyl(0.152, 0.12, 0.075, 8, M.cap, { pos: [0, 1.888, 0.01], rot: [0.1, 0, 0], scale: [1, 1, 1.07] });
  b.cyl(0.13, 0.13, 0.012, 4, M.black, { pos: [0, 1.812, 0.04], rot: [0.28, 0, 0], scale: [1, 1, 1.1] }, -Math.PI / 2, Math.PI);
  b.box([0.045, 0.038, 0.012], M.gold, { pos: [0, 1.885, 0.145], rot: [-0.25, 0, 0] });

  return b.build();
}

// ---------------------------------------------------------------- thief
export function buildThief() {
  const M = {
    hoodie: mat('Hoodie', 0x2e2e30),
    rib: mat('HoodieRib', 0x232325),
    hood: mat('Hood', 0x2e2e30, { double: true }),
    zip: mat('Zipper', 0x8c8c8c, { rough: 0.4, metal: 0.4 }),
    pants: mat('Pants', 0x3d5a2b),
    shoe: mat('Shoe', 0x1d1d1f),
    sole: mat('Sole', 0x9a9a9a),
    white: mat('White', 0xf0f0f0),
    mask: mat('Mask', 0x141416),
    skin: mat('Skin', 0xd9a882),
    pupil: mat('Pupil', 0x1a1410),
  };
  const J = makeJoints({
    hips: 0.96, spine: 1.02, chest: 1.3, neck: 1.55, head: 1.66,
    shoulder: [0.255, 1.455], wrist: [0.325, 0.92], hip: [0.105, 0.93], knee: 0.52, ankle: 0.1,
  });
  const b = new Builder('Thief', J);

  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const x = s * 0.105;
    b.on(`Foot_${side}`);
    b.box([0.14, 0.09, 0.28], M.shoe, { pos: [x, 0.065, 0.035] });
    b.box([0.15, 0.03, 0.29], M.sole, { pos: [x, 0.015, 0.035] });
    for (const z of [0.09, 0.125]) b.box([0.115, 0.012, 0.022], M.white, { pos: [x, 0.112, z] });
    b.limbJ([x, 0.93, 0], [x, 0.52, 0], [x, 0.1, 0], 0.102, 0.084, 0.08, M.pants, `UpperLeg_${side}`, `LowerLeg_${side}`);
    b.on(`UpperLeg_${side}`).ball([x, 0.93, 0], 0.097, M.pants);
  }
  b.on('Hips').cyl(0.2, 0.18, 0.16, 8, M.pants, { pos: [0, 0.91, 0], scale: [1, 1, 0.7] });

  b.on('Spine').cyl(0.228, 0.228, 0.075, 8, M.rib, { pos: [0, 0.985, 0], scale: [1, 1, 0.69] });
  b.cyl(0.24, 0.225, 0.5, 8, M.hoodie, { pos: [0, 1.27, 0], scale: [1, 1, 0.66] }, P8, Math.PI * 2, false, torsoW);
  b.limb([0, 0.95, 0.15], [0, 1.535, 0.15], 0.008, 0.008, M.zip, 4, 1, torsoW);
  b.on('Chest');
  b.cyl(0.13, 0.24, 0.08, 8, M.hoodie, { pos: [0, 1.56, 0], scale: [1, 1, 0.66] });
  b.cyl(0.11, 0.165, 0.11, 8, M.hoodie, { pos: [0, 1.6, -0.005], scale: [1, 1, 0.9] });

  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const S = J[`UpperArm_${side}`].pos, E = J[`LowerArm_${side}`].pos, W = J[`Hand_${side}`].pos;
    const dir = handDir(J, side);
    const cuffStart = V(W).addScaledVector(dir, -0.05).toArray();
    b.on(`UpperArm_${side}`).ball(S, 0.088, M.hoodie, [1, 0.9, 0.9]);
    b.limbJ(S, E, cuffStart, 0.088, 0.078, 0.07, M.hoodie, `UpperArm_${side}`, `LowerArm_${side}`);
    b.on(`LowerArm_${side}`).limb(cuffStart, W, 0.066, 0.066, M.rib);
    b.on(`Hand_${side}`);
    const at = (d) => V(W).addScaledVector(dir, d).toArray();
    b.orientedBox(at(0.045), [0.06, 0.08, 0.09], dir.toArray(), [1, 0, 0], M.mask);
    b.orientedBox(at(0.105), [0.065, 0.045, 0.085], dir.toArray(), [1, 0, 0], M.skin);
    b.orientedBox(V(at(0.07)).add(V([-s * 0.01, 0, 0.05])).toArray(), [0.03, 0.05, 0.025], dir.toArray(), [1, 0, 0], M.skin);
  }

  b.on('Neck').limb([0, 1.55, 0], [0, 1.66, 0], 0.06, 0.06, M.mask);
  b.on('Head');
  b.cyl(0.1, 0.105, 0.21, 8, M.mask, { pos: [0, 1.74, 0], scale: [1, 1, 1.05] });
  b.box([0.032, 0.045, 0.03], M.mask, { pos: [0, 1.715, 0.106], rot: [0.2, 0, 0] });
  b.cyl(0.1045, 0.1045, 0.055, 3, M.skin, { pos: [0, 1.768, 0], scale: [1, 1, 1.05] }, -3 * P8, 6 * P8);
  for (const s of [-1, 1]) {
    b.box([0.036, 0.024, 0.01], M.white, { pos: [s * 0.036, 1.765, 0.1], rot: [0, s * 0.45, 0] });
    b.box([0.015, 0.018, 0.01], M.pupil, { pos: [s * 0.031, 1.764, 0.104], rot: [0, s * 0.45, 0] });
    b.box([0.045, 0.011, 0.012], M.pupil, { pos: [s * 0.038, 1.789, 0.101], rot: [0, s * 0.45, s * 0.3] });
  }
  const rings = [[1.6, 0.135], [1.79, 0.148], [1.9, 0.112]];
  const HZ = 1.1, HOFF = -0.012;
  for (let i = 0; i < rings.length - 1; i++) {
    const [y0, r0] = rings[i], [y1, r1] = rings[i + 1];
    b.cyl(r1, r0, y1 - y0, 6, M.hood, { pos: [0, (y0 + y1) / 2, HOFF], scale: [1, 1, HZ] }, Math.PI / 4, Math.PI * 1.5, true);
  }
  b.add(new THREE.ConeGeometry(0.112, 0.08, 8, 1, false, P8), M.hood, { pos: [0, 1.94, HOFF - 0.01], rot: [-0.12, 0, 0], scale: [1, 1, HZ] });
  const edge = ([y, r], s) => [s * r * Math.SQRT1_2, y, r * Math.SQRT1_2 * HZ + HOFF];
  for (const s of [-1, 1]) {
    const pts = [...rings.map((rg) => edge(rg, s)), [0, 1.925, 0.095]];
    for (let i = 0; i < pts.length - 1; i++) {
      b.limb(pts[i], pts[i + 1], 0.024, 0.024, M.hoodie, 6);
      b.ball(pts[i + 1], 0.024, M.hoodie);
    }
  }

  return b.build();
}
