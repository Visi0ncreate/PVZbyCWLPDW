// v36: własne auta w garażach miejskich (bez tuningu na miejscu) i deszcz co 10 minut na 2 minuty.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { generateMap, heightAt, resolveCircle } from '../shared/map.js';
import { VEHICLES, VEHICLE_BY_ID, freeVehicleFor, vehicleRadius } from '../shared/vehicles.js';
import { stepVehicle } from '../shared/physics.js';
import { rainAt } from '../shared/weather.js';

const M = generateMap();
const atGarage = (ctx, id, i = 0) => { const c = ctx.game.map.cityGarages[i]; return ctx.place(id, c.zone.x, c.zone.z); };

test('garaż miejski: wydaje kupione auto, a nie wydaje niekupionego, cudzego ani helikoptera', () => {
  const ctx = makeGame(), { game, P, evs, advance } = ctx, p = atGarage(ctx, 't0');
  game.handle('t0', { t: 'cityCar', id: 't_lancer' }); game.handle('t0', { t: 'cityCar', id: 't_shadow' });
  assert.equal(p.activeVehicle, null, 'niekupione – nic');
  assert.ok(evs('t0', 'error').length);
  p.garage.add('t_shadow'); p.garage.add('p_lancer');
  game.handle('t0', { t: 'cityCar', id: 'p_lancer' });
  assert.equal(p.activeVehicle, null, 'model drugiej drużyny – nic');
  const heli = VEHICLES.find((v) => v.team === 'thieves' && v.kind === 'heli'); p.garage.add(heli.id);
  game.handle('t0', { t: 'cityCar', id: heli.id });
  assert.equal(p.activeVehicle, null, 'helikopter tylko w bazie');
  game.handle('t0', { t: 'cityCar', id: 't_shadow' });
  const v = game.vehicles.get(P('t0').activeVehicle);
  assert.equal(v.def, 't_shadow'); assert.equal(v.owner, 't0');
  // zamiana na inne auto w innym mieście: poprzednie wraca do garażu
  advance(4); atGarage(ctx, 't0', 2);
  game.handle('t0', { t: 'cityCar', id: freeVehicleFor('thieves').id });
  assert.ok(!game.vehicles.has(v.id));
  assert.equal(game.vehicles.get(p.activeVehicle).def, freeVehicleFor('thieves').id);
});

test('garaż miejski: tuning z bazy zostaje, ale na miejscu nie da się tuningować', () => {
  const ctx = makeGame(), { game } = ctx, p = atGarage(ctx, 'c0', 1);
  p.garage.add('p_lancer'); p.tuning.p_lancer = { e: 2, a: 3, c: 4 }; p.money = 1e6;
  game.handle('c0', { t: 'tune', id: 'p_lancer', part: 'e' }); game.handle('c0', { t: 'tune', id: 'p_lancer', part: 'c', v: 2 });
  assert.deepEqual(p.tuning.p_lancer, { e: 2, a: 3, c: 4 }); assert.equal(p.money, 1e6);
  game.handle('c0', { t: 'cityCar', id: 'p_lancer' });
  const v = game.vehicles.get(p.activeVehicle);
  assert.deepEqual({ ...v.tune }, { e: 2, a: 3, c: 4 });
  assert.ok(v.hp > VEHICLE_BY_ID.p_lancer.hp, 'pancerz działa');
});

test('garaż miejski: po wybuchu kupione auto trzeba odczekać, darmowe jest od razu', () => {
  const ctx = makeGame(), { game } = ctx, p = atGarage(ctx, 't0');
  p.garage.add('t_shadow'); p.vehicleReadyAt = game.now + 15;
  game.handle('t0', { t: 'cityCar', id: 't_shadow' }); assert.equal(p.activeVehicle, null);
  game.handle('t0', { t: 'cityCar' }); assert.ok(p.activeVehicle);
});

test('garaż miejski: każde auto (także największe) mieści się przed bramą', () => {
  const R = Math.max(...VEHICLES.filter((v) => v.kind === 'car').map(vehicleRadius)) * 0.85;
  for (const c of M.cityGarages) assert.ok(!resolveCircle(M, c.car.x, c.car.z, R, heightAt(M, c.car.x, c.car.z) + 0.5).hit, c.town);
});

test('deszcz: 10:00–12:00 i 20:00–22:00 rundy, wszyscy dostają komunikat', () => {
  for (const [t, on] of [[0, 0], [599, 0], [601, 1], [660, 1], [719, 1], [721, 0], [1199, 0], [1260, 1], [1321, 0]]) assert.equal(rainAt(t).k > 0 ? 1 : 0, on, `${t} s`);
  assert.equal(rainAt(660).k, 1); assert.equal(Math.round(rainAt(660).left), 60);
  assert.equal(rainAt(900, 0).k, 0, 'wyłączony');
  const ctx = makeGame({ config: { rainEverySec: 10, rainDurationSec: 4 } });
  ctx.advance(9); assert.equal(ctx.evs('t0', 'info').filter((e) => /pada/.test(e.text)).length, 0);
  ctx.advance(2); assert.match(ctx.evs('t0', 'info').at(-1).text, /Zaczyna padać/);
  ctx.advance(4); assert.match(ctx.evs('c0', 'info').at(-1).text, /Przestało padać/);
  assert.equal(ctx.game.publicSetup().rainEverySec, 10);
});

test('mokra droga: dłuższe hamowanie, auto wynosi z zakrętu, a na wprost jedzie prosto', () => {
  const flat = { x: M.bases.police.x, z: M.bases.police.z }; // środek placu – auto wraca tam co klatkę, liczy się sama jazda
  for (const id of ['t_shadow', 'p_lancer', 't_phantom', freeVehicleFor('police').id]) {
    const def = VEHICLE_BY_ID[id];
    const run = (wet, fn) => { const s = { x: flat.x, z: flat.z, yaw: 0, speed: 20 }; let t = 0, d = 0, drift = 0; for (; t < 6; t += 1 / 60) { const inp = fn(s, t); if (!inp) break; const x = s.x, z = s.z; stepVehicle(s, def, { ...inp, wet }, 1 / 60, M); d += Math.hypot(s.x - x, s.z - z); drift = Math.max(drift, Math.abs(s.vRight || 0)); s.x = flat.x; s.z = flat.z; } return { t, d, drift, s }; };
    const stop = (s) => (Math.abs(s.speed) > 0.5 ? { throttle: -1, steer: 0 } : null);
    const dry = run(0, stop), wet = run(1, stop);
    assert.ok(wet.d > dry.d * 1.3 && wet.d < dry.d * 2.2, `${id}: droga hamowania ${dry.d.toFixed(1)} → ${wet.d.toFixed(1)} m`);
    const turn = (s, t) => (t < 1.5 ? { throttle: 1, steer: 1 } : null);
    const td = run(0, turn), tw = run(1, turn);
    assert.ok(tw.drift > td.drift + 1, `${id}: poślizg w zakręcie ${td.drift.toFixed(1)} → ${tw.drift.toFixed(1)} m/s`);
    assert.ok(tw.drift < 12, `${id}: da się opanować (${tw.drift.toFixed(1)})`);
    const st = run(1, (s, t) => (t < 2 ? { throttle: 1, steer: 0 } : null));
    assert.ok(Math.abs(st.s.yaw) < 0.01, `${id}: na wprost nie skręca`);
  }
});
