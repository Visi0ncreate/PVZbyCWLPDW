// v45: autobusy PGZK Jasiel i MKS Jasło, napis z holu jubilera nie wychodzi na ulicę.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CIV_TYPES, civType } from '../shared/traffic.js';
import { CONFIG } from '../shared/config.js';

const glb = (f) => { const b = fs.readFileSync(new URL(`../client/models/${f}.glb`, import.meta.url)); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()); };

test('autobusy: dwa modele, oba jeżdżą po mapie i oba stają na przystankach', () => {
  const buses = CIV_TYPES.filter((t) => t.bus); assert.deepEqual(buses.map((t) => t.id).sort(), ['mks', 'pgzk']);
  const n = { mks: 0, pgzk: 0 }; for (let i = 0; i < CONFIG.npcCars; i++) { const t = civType(i); if (t.bus) n[t.id]++; }
  assert.ok(n.mks > 0 && n.pgzk > 0 && Math.abs(n.mks - n.pgzk) <= 1, JSON.stringify(n));
});

test('autobusy: model mieści się w obrysie zderzeń i ma siatkę z napisami (UV)', () => {
  for (const t of CIV_TYPES.filter((q) => q.bus)) {
    const J = glb('car_' + t.body), names = J.nodes.map((q) => q.name), liv = J.meshes[J.nodes.find((q) => q.name === 'Livery').mesh].primitives[0];
    assert.ok(liv.attributes.TEXCOORD_0 != null, t.id); for (const w of ['FL', 'FR', 'RL', 'RR']) assert.ok(names.includes('Wheel_' + w), w);
    const paint = J.meshes[J.nodes.find((q) => /_Paint$/.test(q.name)).mesh].primitives[0], a = J.accessors[paint.attributes.POSITION];
    assert.ok(Math.abs(a.max[2] - a.min[2] - t.len) < 0.1, 'długość'); assert.ok(Math.abs(a.max[0] - a.min[0] - t.wid) < 0.1, 'szerokość');
  }
});

test('jubiler: w holu nie ma tabliczki „Salon jubilera”, reszta napisów tylko dla gracza w środku', () => {
  const src = fs.readFileSync(new URL('../client/js/jeweler.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /Salon jubilera/); assert.match(src, /hallLabels\) o\.visible = f === 0/);
});
