// v31: nowa oprawa graficzna – kontrola modeli NPC, broni i pojazdów (kompletność, poprawne przypięcie do kości, budżet).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { personMesh, HAIR_STYLES, OUTFITS } from '../client/js/people.js';
import { lodReady } from '../client/js/lod.js';
import { weaponMesh, WEAPON_MODELS } from '../client/js/weapons.js';
import { WEAPONS } from '../shared/weapons.js';

const BONES = ['Bone', 'spine', 'chest', 'head', ...['L', 'R'].flatMap((s) => ['thigh', 'shin', 'foot', 'upperarm', 'forearm', 'hand'].map((b) => b + s))];
const rig = () => { const g = new THREE.Group(); for (const n of BONES) { const b = new THREE.Bone(); b.name = n; g.add(b); } return g; };
const finite = (a) => a.array.every(Number.isFinite);

test('NPC: każdy wariant ma poprawną siatkę przypiętą do istniejących kości i mieści się w budżecie', async () => {
  await lodReady;
  for (const sex of ['m', 'f']) for (const outfit of new Set(OUTFITS[sex])) for (const hair of new Set(HAIR_STYLES[sex])) {
    const [m, far] = personMesh(rig(), { sex, outfit, hair, beard: sex === 'm' ? 'full' : '', glasses: 1, pack: 1 }, { Skin: 0xe9c1a0 }), g = m.geometry, id = `${sex}/${outfit}/${hair}`;
    assert.ok(finite(g.attributes.position) && finite(g.attributes.normal) && finite(g.attributes.color), id);
    const w = g.attributes.skinWeight; for (let i = 0; i < w.count; i++) assert.ok(Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) < 1e-3, id);
    assert.ok(g.attributes.skinIndex.array.every((i) => i < BONES.length), id);
    assert.ok(g.index.count / 3 < 9000, `${id}: ${g.index.count / 3} trójkątów`);
    assert.ok(far.geometry.index.count < g.index.count / 2 && far.geometry.attributes.skinIndex === g.attributes.skinIndex, `${id}: wersja z daleka`);
    g.computeBoundingBox(); assert.ok(g.boundingBox.min.y > -0.01 && g.boundingBox.max.y < 1.9, id);
  }
});

test('broń: każdy model z shared/weapons.js ma siatkę, lufa patrzy w +Z', () => {
  for (const w of Object.values(WEAPONS)) if (w.model) assert.ok(WEAPON_MODELS.includes(w.model), w.model);
  for (const k of WEAPON_MODELS) {
    const g = weaponMesh(k).geometry; g.computeBoundingBox();
    assert.ok(finite(g.attributes.position) && finite(g.attributes.normal), k); assert.ok(g.attributes.position.count / 3 < 4000, k);
    if (['pistol', 'rifle', 'sniper', 'shotgun', 'smg'].includes(k)) assert.ok(g.boundingBox.max.z > 0.1 && g.boundingBox.max.z > g.boundingBox.max.x, k);
  }
});

test('pojazdy: wszystkie pliki modeli są w repozytorium i mają rozsądny rozmiar', () => {
  const dir = new URL('../client/models/', import.meta.url), src = fs.readFileSync(new URL('../client/js/assets.js', import.meta.url), 'utf8');
  const cars = ['hatch', 'sedan', 'coupe', 'suv', 'van', 'super', 'muscle', 'armored', 'lancer', 'fiesta'].map((n) => `car_${n}.glb`), motos = ['small', 'road', 'sport', 'tour', 'dirt', 'chopper'].map((n) => `moto_${n}.glb`);
  for (const f of [...cars, ...motos, 'heli.glb', 'speedboat.glb', 'plane.glb']) { const b = fs.readFileSync(new URL(f, dir)); assert.equal(b.toString('latin1', 0, 4), 'glTF', f); assert.ok(b.length < 1.5e6, `${f}: ${b.length}`); }
  assert.match(src, /speedboat/);
});
