// v58: auta z ostrymi krawędziami i bez znaczków, nowe nazwy, terenówka Taran szybsza po ziemi niż na ulicy.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VEHICLES, VEHICLE_BY_ID, vehiclesForTeam, seatPos } from '../shared/vehicles.js';
import { LOT_CARS } from '../shared/salon.js';

const load = async (n) => { const b = fs.readFileSync(new URL(`../client/models/car_${n}.glb`, import.meta.url)), { scene } = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), ''); scene.updateMatrixWorld(true); return scene; };

test('nazwy i opisy aut są bez prawdziwych marek', () => {
  for (const v of VEHICLES) assert.doesNotMatch(v.name + ' ' + v.desc, /lancer|fiesta|mitsubishi|ford|jeep|wrangler|bmw|opel|astra/i, v.id);
  for (const t of ['police', 'thieves']) { const n = vehiclesForTeam(t).map((v) => v.name); for (const q of ['Wicher', 'Iskra', 'Taran 4x4']) assert.ok(n.includes(q), `${t}: ${q}`); }
});

test('Taran: ta sama terenówka w obu drużynach, stoi na placu salonu, jedzie szybciej po ziemi niż po ulicy', () => {
  const P = VEHICLE_BY_ID.p_taran, T = VEHICLE_BY_ID.t_taran;
  for (const k of ['price', 'maxSpeed', 'accel', 'handling', 'hp', 'seats', 'mass', 'onroad', 'offroad', 'body']) assert.equal(P[k], T[k], k);
  assert.ok(LOT_CARS.some((c) => c.vid.police === 'p_taran' && c.vid.thieves === 't_taran'));
  assert.ok(P.offroad > P.onroad); assert.equal(Math.round(P.maxSpeed * P.onroad), 130);
  for (let i = 0; i < 4; i++) assert.ok(seatPos(P, i), `miejsce ${i}`);
});

test('karoseria ma ostre przetłoczenia: w wielu miejscach blachy sąsiednie panele mają różne normalne', async () => {
  for (const n of ['hatch', 'sedan', 'coupe', 'suv', 'super', 'muscle', 'kombi', 'mikro', 'lancer', 'fiesta', 'taran', 'wicher', 'astra']) {
    const s = await load(n), at = new Map(); let hard = 0;
    s.traverse((o) => { if (!o.isMesh || o.material.name !== 'Paint' || !/_Paint$/.test(o.name)) return; const p = o.geometry.attributes.position, q = o.geometry.attributes.normal;
      for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 500)).join(), v = new THREE.Vector3().fromBufferAttribute(q, i); for (const w of at.get(k) || []) if (v.dot(w) < Math.cos(0.17)) { hard++; break; } at.set(k, [...(at.get(k) || []), v]); } });
    assert.ok(hard > 150, `${n}: ${hard} ostrych punktów`);
  }
});
