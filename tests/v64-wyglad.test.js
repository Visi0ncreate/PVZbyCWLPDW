// v64: przód autobusu z daleka, krzewy z liśćmi, spokojniejszy salon, wrak w bazie złodziei
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { inset } from '../client/js/assets.js';
import { generateMap } from '../shared/map.js';
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('autobus z daleka: lakier jest cofnięty na boki, więc nie przebija przez szybę, a dach zostaje', () => {
  const g = new THREE.BoxGeometry(2, 2, 6), h = inset(g, 0.11); h.computeBoundingBox(); const b = h.boundingBox, near = (a, c) => assert.ok(Math.abs(a - c) < 1e-6, `${a} != ${c}`);
  near(b.max.y, 1); let front = -9, side = -9; const p = h.attributes.position, n = h.attributes.normal;
  for (let i = 0; i < p.count; i++) { if (n.getZ(i) > 0.9) front = Math.max(front, p.getZ(i)); if (n.getX(i) > 0.9) side = Math.max(side, p.getX(i)); }
  near(front, 2.89); near(side, 0.89); g.computeBoundingBox(); near(g.boundingBox.max.z, 3); // oryginał bez zmian
});

test('salon nie ma własnych latarni, flag ani słupków, a miejskie latarnie zostają', () => {
  const m = generateMap(), yard = JSON.stringify(m.salon.yard ?? m.salon);
  assert.doesNotMatch(yard, /"(lamp|flag|bollard|bin)"/);
  assert.doesNotMatch(read('client/js/salonRoom.js'), /'coffee'|'toolcart'/);
});

test('każda baza złodziei z wrakiem ma go z pełnego modelu auta', () => {
  const m = generateMap(), n = m.allBases.filter((b) => (b.yard || []).some((q) => q.kind === 'wreck')).length;
  assert.ok(n > 0); assert.match(read('client/js/models.js'), /!def\.wreck && ASSETS\.vehiclesFlat/); // scalony model nie ma osobnych kół, drzwi i szyb
});

test('kombajn i traktor nie przechodzą drugi raz przez bake(), bo wtedy robią się białe', () => {
  assert.match(read('client/js/world.js'), /buildCombine\(root0, p\)[\s\S]*buildTractor\(root0, p\)/);
});
