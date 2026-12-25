// v66: przechodnie z client/models/civ.glb – komplet części, poprawne kości, budżet trójkątów, spoglądanie na gracza.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { prepareCiv, personMesh, partList, PARTS, HAIR_STYLES, OUTFITS, glance } from '../client/js/people.js';
import { CIVIL_BONES } from '../client/js/gait.js';

// minimalny odczyt GLB (bez tekstur – w Node nie ma obrazków)
function readCiv() {
  const b = fs.readFileSync(new URL('../client/models/civ.glb', import.meta.url)), n = b.readUInt32LE(12), j = JSON.parse(b.toString('utf8', 20, 20 + n)), bin = b.subarray(28 + n), scene = new THREE.Group(); scene.userData = j.scenes[0].extras;
  const T = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array }, K = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const acc = (i) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], A = T[a.componentType], k = K[a.type], st = (v.byteStride || k * A.BYTES_PER_ELEMENT) / A.BYTES_PER_ELEMENT, o = (v.byteOffset || 0), src = new A(bin.buffer.slice(bin.byteOffset + o, bin.byteOffset + o + v.byteLength)), out = new A(a.count * k); for (let q = 0; q < a.count; q++) for (let c = 0; c < k; c++) out[q * k + c] = src[q * st + c]; return new THREE.BufferAttribute(out, k); };
  const names = { POSITION: 'position', NORMAL: 'normal', TEXCOORD_0: 'uv', _AP: '_ap', JOINTS_0: 'skinIndex', WEIGHTS_0: 'skinWeight' };
  for (const nd of j.nodes) { const g = new THREE.Group(); g.userData = nd.extras; for (const p of j.meshes[nd.mesh].primitives) { const geo = new THREE.BufferGeometry(); for (const [k, i] of Object.entries(p.attributes)) geo.setAttribute(names[k], acc(i)); geo.setIndex(acc(p.indices)); g.add(new THREE.Mesh(geo)); } scene.add(g); }
  return { scene, size: b.length };
}
const { scene, size } = readCiv(), LIB = prepareCiv({ scene });
const rig = () => { const g = new THREE.Group(); for (const n of CIVIL_BONES) { const b = new THREE.Bone(); b.name = n; g.add(b); } return g; };

test('przechodnie: każda sylwetka, ubranie i fryzura składa się w poprawną siatkę w budżecie', () => {
  assert.ok(size < 4.5e6, `civ.glb: ${size}`);
  let max = 0;
  for (const body of ['m1', 'm2', 'f1', 'f2']) for (const outfit of new Set(OUTFITS[body[0]])) for (const hair of new Set([...HAIR_STYLES[body[0]], 'cap', 'beanie'])) {
    const spec = { body, sex: body[0], outfit, hair, beard: body[0] === 'm' ? 'full' : '', glasses: 1, pack: 1 }, id = partList(spec).join(' ');
    const [near, far] = personMesh(rig(), spec, { Skin: 0xe9c1a0, Hair: 0x3a2617 }), g = near.geometry, p = g.attributes.position, w = g.attributes.skinWeight;
    assert.ok(p.array.every(Number.isFinite), id); assert.ok(g.attributes.skinIndex.array.every((i) => i < LIB.bones.length), id);
    for (let i = 0; i < w.count; i++) assert.ok(Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) < 1e-3, id);
    max = Math.max(max, g.index.count / 3); assert.ok(g.index.count / 3 < 9000 && far.geometry.index.count / 3 < 1700, `${id}: ${g.index.count / 3} / ${far.geometry.index.count / 3}`);
    assert.equal(far.geometry.attributes.position, p); assert.ok(near.visible && !far.visible);
    g.computeBoundingBox(); assert.ok(g.boundingBox.min.y > -0.03 && g.boundingBox.min.y < 0.03 && g.boundingBox.max.y > 1.5 && g.boundingBox.max.y < 1.95, `${id}: ${g.boundingBox.min.y}…${g.boundingBox.max.y}`);
  }
  console.log('najwięcej trójkątów z bliska:', max);
});

test('przechodnie: kolor ubrania i skóry trafia tylko na swoje części', () => {
  const spec = { body: 'm1', sex: 'm', outfit: 'tee', hair: 'short' }, col = (o) => personMesh(rig(), spec, { Skin: 0xe2b592, Hair: 0, Shirt: 0, Pants: 0, Shoes: 0, ...o })[0].geometry.attributes.color;
  const a = col({}), b = col({ Shirt: 0xff0000 }); let changed = 0; for (let i = 0; i < a.count; i++) if (a.getX(i) !== b.getX(i)) changed++;
  assert.ok(changed > 300 && changed < a.count / 2, `${changed} z ${a.count}`); assert.equal(PARTS.length, 8);
});

test('przechodnie: patrzą na gracza w pobliżu, ale nie za siebie i nie z daleka', () => {
  const p = { i: 0, x: 0, z: 0, yaw: 0 };
  assert.ok(Math.abs(glance(p, { x: 3, z: 3 }) - Math.PI / 4) < 1e-9); assert.equal(glance(p, { x: 0, z: -3 }), 0); assert.equal(glance(p, { x: 20, z: 5 }), 0); assert.equal(glance({ ...p, i: 3 }, { x: 3, z: 3 }), 0); assert.equal(glance(p, null), 0);
});

test('postacie z misji i sklepów używają tylko istniejących ubrań i fryzur', () => {
  for (const f of fs.readdirSync(new URL('../client/js/', import.meta.url))) for (const m of fs.readFileSync(new URL('../client/js/' + f, import.meta.url), 'utf8').matchAll(/(?:spec|staff): \{([^}]*)\}/g)) {
    const v = (k) => m[1].match(new RegExp(`\\b${k}: '([^']*)'`))?.[1], sx = v('sex') || 'm', o = v('outfit'), h = v('hair'); if (!o && !h) continue;
    for (const b of [sx + 1, sx + 2]) { for (const n of partList({ body: b, sex: sx, outfit: o || 'tee', hair: h || 'bald', beard: v('beard') })) assert.ok(LIB.parts[n], `${f}: ${n}`); }
  }
});
