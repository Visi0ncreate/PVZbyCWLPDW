// v59: porządek w autach (życzenie Patryka): bez Heist Vana i osobnego Lancera, Wicher najdroższy, ceny rosną razem z możliwościami.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { VEHICLES, VEHICLE_BY_ID as V, vehiclesForTeam, seatPos, cabinOf } from '../shared/vehicles.js';
import { LOT_CARS, INSIDE_CAR, LIFT_CAR } from '../shared/salon.js';

const cars = (t) => vehiclesForTeam(t).filter((v) => v.kind === 'car');

test('Heist Van i osobny Lancer zniknęły, a ich modele trafiły tam, gdzie trzeba', () => {
  for (const id of ['t_heist', 't_shadow', 'p_lancer']) assert.equal(V[id], undefined, id);
  assert.equal(V.t_getaway.body, 'lancer'); assert.equal(V.t_rusty.body, 'astra'); assert.equal(V.t_fiesta.body, 'fiesta'); assert.equal(V.t_muscle.body, 'muscle');
  assert.ok(V.t_getaway.price < V.t_fiesta.price && V.t_fiesta.price < V.t_muscle.price && V.t_muscle.price < V.t_wicher.price);
  for (const c of [...LOT_CARS, INSIDE_CAR, LIFT_CAR]) for (const t of ['police', 'thieves']) assert.equal(V[c.vid[t]]?.team, t, c.vid[t]);
});

test('Wicher: najdroższe i najszybsze auto w obu drużynach', () => {
  for (const t of ['police', 'thieves']) { const l = cars(t), w = l.at(-1); assert.equal(w.name, 'Wicher'); for (const c of l) if (c !== w) assert.ok(c.price < w.price && c.maxSpeed < w.maxSpeed && c.accel < w.accel, c.id); }
});

test('balans: ceny rosną w sklepie, a żadne auto nie jest lepsze od droższego we wszystkim', () => {
  const K = ['maxSpeed', 'accel', 'handling', 'hp', 'seats', 'offroad'];
  for (const t of ['police', 'thieves']) { const l = cars(t);
    for (let i = 1; i < l.length; i++) { assert.ok(l[i].price > l[i - 1].price, l[i].id); for (let j = 0; j < i; j++) assert.ok(K.some((k) => l[i][k] > l[j][k]), `${l[i].id} droższy od ${l[j].id}, a w niczym nie lepszy`); } }
});

test('każde auto ma plik modelu i widoczne miejsca z przodu', () => {
  for (const v of VEHICLES) if (v.kind === 'car') { assert.ok(fs.existsSync(new URL(`../client/models/car_${v.body}.glb`, import.meta.url)), v.body); assert.ok(cabinOf(v), v.id); for (const s of [0, 1]) assert.ok(seatPos(v, s), v.id); }
});
