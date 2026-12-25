// v31: nowa oprawa graficzna – kontrola modeli broni i pojazdów (kompletność, poprawne przypięcie do kości, budżet).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { weaponMesh, WEAPON_MODELS } from '../client/js/weapons.js';
import { WEAPONS } from '../shared/weapons.js';

const finite = (a) => a.array.every(Number.isFinite);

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
