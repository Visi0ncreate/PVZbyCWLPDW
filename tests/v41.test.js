// v41: realistyczne postacie (policjant, złodziej, Artur) – kontrola plików z tools/characters/real.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { splitLods } from '../client/js/assets.js';

const TYPE = { 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array, 5120: Int8Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function glb(name) {
  const b = fs.readFileSync(new URL(`../client/models/${name}.glb`, import.meta.url)), n = b.readUInt32LE(12), J = JSON.parse(b.toString('utf8', 20, 20 + n)), bin = b.subarray(28 + n);
  const get = (k) => {
    const a = J.accessors[k], v = J.bufferViews[a.bufferView], T = TYPE[a.componentType], c = SIZE[a.type], bpe = T.BYTES_PER_ELEMENT, step = v.byteStride || c * bpe, off = (v.byteOffset || 0) + (a.byteOffset || 0), out = new Float64Array(a.count * c);
    const div = a.normalized ? { 5121: 255, 5123: 65535, 5120: 127, 5122: 32767 }[a.componentType] : 1;
    for (let i = 0; i < a.count; i++) { const o = bin.byteOffset + off + i * step, t = new T(bin.buffer.slice(o, o + c * bpe)); for (let q = 0; q < c; q++) out[i * c + q] = t[q] / div; }
    return out;
  };
  return { J, get, size: b.length, lods: ['LOD0', 'LOD1'].map((l) => J.meshes[J.nodes.find((o) => o.name === l).mesh].primitives) };
}
const CLIPS = ['Idle', 'Walk', 'Run', 'Jump', 'Crouch_Idle', 'Crouch_Walk', 'Weapon_Idle', 'Weapon_Walk', 'Weapon_Run', 'Weapon_Crouch_Idle', 'Weapon_Crouch_Walk', 'Sit', 'Downed', 'Reload', 'Melee', 'Cuffed'];
const MAX = { LOD0: 20000, LOD1: 7500 };

for (const name of ['police', 'thief', 'thief_skory', 'thief_dresy', 'artur']) test(`${name}.glb: dwa poziomy szczegółów, poprawna siatka, budżet`, () => {
  const { J, get, size, lods } = glb(name);
  assert.ok(size < 1.3e6, `${size} B`); assert.equal(J.images.length, 3); assert.ok(J.images.every((i) => i.mimeType === 'image/webp' && i.bufferView != null), 'tekstury są w pliku');
  lods.forEach((prims, l) => {
    assert.equal(prims.length, 1, 'jedno wywołanie rysowania na postać');
    const { attributes: A, indices } = prims[0], pos = get(A.POSITION), idx = get(indices), n = pos.length / 3;
    assert.ok(idx.length / 3 < MAX[`LOD${l}`], `${idx.length / 3} trójkątów`); assert.ok(idx.every((i) => i < n));
    for (const k of ['POSITION', 'NORMAL', 'TEXCOORD_0', 'COLOR_0', '_SKIN']) assert.ok(get(A[k]).every(Number.isFinite), k);
    let lo = Infinity, hi = -Infinity; for (let i = 1; i < pos.length; i += 3) { lo = Math.min(lo, pos[i]); hi = Math.max(hi, pos[i]); }
    assert.ok(Math.abs(lo) < 0.03 * hi, `stopy na ziemi: ${lo}`);
    if (name === 'artur') return;
    assert.ok(hi > 1.8 && hi < 2.05, `wzrost ${hi}`); assert.ok(get(A._SKIN).some((v) => v > 0.5), 'skóra – odcień per gracz');
    const w = get(A.WEIGHTS_0), j = get(A.JOINTS_0), bones = J.skins[0].joints.length;
    for (let i = 0; i < n; i++) assert.ok(Math.abs(w[i * 4] + w[i * 4 + 1] + w[i * 4 + 2] + w[i * 4 + 3] - 1) < 0.01, `wagi ${i}`);
    assert.ok(j.every((i) => i < bones));
  });
});

test('policjant i złodziej: komplet kości i animacji używanych przez client/js/rig.js', () => {
  for (const name of ['police', 'thief']) {
    const { J, get } = glb(name), nodes = new Set(J.nodes.map((n) => n.name)), anims = new Map(J.animations.map((a) => [a.name, a]));
    for (const b of ['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'Weapon_R', ...['L', 'R'].flatMap((s) => ['UpperArm_', 'LowerArm_', 'Hand_', 'UpperLeg_', 'LowerLeg_', 'Foot_'].map((k) => k + s))]) assert.ok(nodes.has(b), `${name}: ${b}`);
    for (const c of [...CLIPS, ...(name === 'police' ? ['Salute'] : [])]) assert.ok(anims.has(c), `${name}: ${c}`);
    for (const a of J.animations) for (const s of a.samplers) assert.ok(get(s.output).every(Number.isFinite), `${name}: ${a.name}`);
  }
});

test('LOD: z bliska pełna siatka, z daleka prostsza', () => {
  const scene = new THREE.Group(); for (const n of ['LOD0', 'LOD1']) { const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()); m.name = n; scene.add(m); }
  const lod = splitLods(scene, 15), cam = new THREE.PerspectiveCamera(), seen = (z) => { cam.position.z = z; cam.updateMatrixWorld(); lod.update(cam); return lod.levels.filter((l) => l.object.visible).map((l) => l.object.name).join(); };
  scene.updateMatrixWorld(true); assert.equal(seen(3), 'LOD0'); assert.equal(seen(40), 'LOD1'); assert.equal(seen(5), 'LOD0');
});
