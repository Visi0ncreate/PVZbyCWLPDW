// Nitro w tuningu: kupno, 3 s szybszej jazdy, powrót do prędkości maksymalnej, przerwa i zgoda serwera na większą prędkość.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { VEHICLES, VEHICLE_BY_ID, KMH, freeVehicleFor } from '../shared/vehicles.js';
import { NITRO, PAINT_PRICE, canNitro, tunedDef, unpackTune, packTune } from '../shared/tuning.js';
import { stepGround } from '../shared/physics.js';

const garageOf = (g, p) => (p.team === 'police' ? g.map.bases.police : g.map.thiefBases[p.homeBase]).garage.zone;
const setup = () => {
  const ctx = makeGame({ thieves: 1, police: 1 }), p = ctx.P('t0'), id = freeVehicleFor('thieves').id, z = garageOf(ctx.game, p);
  p.money = 50000; ctx.place('t0', z.x, z.z); return { ...ctx, ctx, p, id, z };
};

test('nitro: kosztuje 4000, kupuje się raz i zostaje w modelu po wyjęciu auta z garażu', () => {
  const { game, ctx, p, id } = setup();
  game.handle('t0', { t: 'tune', id, part: 'n' });
  assert.equal(p.money, 46000); assert.equal(p.tuning[id].n, 1); assert.equal(NITRO.price, 4000);
  game.handle('t0', { t: 'tune', id, part: 'n' });
  assert.equal(p.money, 46000); assert.ok(ctx.evs('t0', 'error').some((e) => /ma już nitro/.test(e.text)));
  game.handle('t0', { t: 'tune', id, part: 'c', v: 2 });
  assert.equal(p.money, 46000 - PAINT_PRICE); assert.equal(p.tuning[id].n, 1, 'lakier nie zdejmuje nitra');
  game.handle('t0', { t: 'spawnVehicle', id });
  assert.equal(game.vehicles.get(p.activeVehicle).tune.n, 1);
  assert.deepEqual(unpackTune(packTune({ e: 1, a: 0, c: 2, n: 1 })), { e: 1, a: 0, c: 2, n: 1 });
});

test('nitro: tylko auta i motocykle z garażu', () => {
  for (const v of VEHICLES) assert.equal(canNitro(v), !v.mission && ['car', 'moto'].includes(v.kind), v.id);
  const { game, p } = setup(); p.garage.add('t_heli'); p.money = 1e6;
  game.handle('t0', { t: 'tune', id: 't_heli', part: 'n' });
  assert.equal(p.money, 1e6);
});

test('nitro: odpala tylko kierowca, trzyma przerwę także po wyjęciu auta od nowa', () => {
  const { game, ctx, p, id } = setup();
  game.handle('t0', { t: 'spawnVehicle', id }); let v = game.vehicles.get(p.activeVehicle);
  v.driver = v.occupants[0] = 't0'; p.vehicleId = v.id;
  game.handle('t0', { t: 'nitro' }); assert.equal(v.nitroUntil, undefined, 'bez nitra nic');
  game._vehicles.tune(game, p, id, 'n'); assert.equal(v.tune.n, 1, 'auto na mapie dostaje je od razu');
  v.driver = null; game.handle('t0', { t: 'nitro' }); assert.equal(v.nitroUntil, undefined, 'pasażer nie odpala');
  v.driver = 't0'; game.handle('t0', { t: 'nitro' });
  const t0 = game.now, end = v.nitroUntil; assert.ok(Math.abs(end - t0 - 3) < 1e-6);
  const s = game.snapshotFor(p, game.snapshotCommon());
  assert.equal(s.v.find((q) => q.id === v.id).nt, 1); assert.equal(s.me.nr, NITRO.sec + NITRO.cooldown);
  ctx.advance(10); game.handle('t0', { t: 'nitro' }); assert.equal(v.nitroUntil, end, 'przerwa');
  assert.ok(game._vehicles.nitroWait(game, { ...v, nitroReady: 0 }) > 5, 'nowe auto tego samego modelu też czeka');
  ctx.advance(14); v.driver = v.occupants[0] = 't0'; p.vehicleId = v.id; p.state = 'alive'; game.handle('t0', { t: 'nitro' }); assert.ok(v.nitroUntil > end, 'po przerwie znowu działa');
});

const ROAD = { x: -190, z: -94, yaw: 1.5714 }; // prosta, prawie płaska droga przez ok. 870 m
test('nitro: +20% ponad prędkość maksymalną, a po 3 s powrót do niej i dalsza jazda', () => {
  const M0 = makeGame().game.map, M = { ...M0, colliders: [], grid: { ...M0.grid, cols: new Map() } }; // sama droga, bez przeszkód
  for (const def of [VEHICLE_BY_ID.t_rusty, tunedDef(VEHICLE_BY_ID.t_wicher, { e: 3, a: 0, c: 0, n: 1 }), VEHICLE_BY_ID.t_phantom]) {
    const max = def.maxSpeed * KMH, s = { ...ROAD, speed: max }, at = {}, run = (from, to) => { let top = 0; for (let t = from; t < to; t += 1 / 60) { stepGround(s, def, { throttle: 1, nitro: t < NITRO.sec }, 1 / 60, M); top = Math.max(top, s.speed); } return top / max; };
    at.top = run(0, 1.5); assert.ok(at.top > 1.19 && at.top < 1.21, `${def.id}: ${at.top}`);
    run(1.5, 3); assert.ok(s.speed / max > 1.19, `${def.id} trzyma do końca: ${s.speed / max}`);
    run(3, 7); assert.ok(s.speed / max > 0.97 && s.speed / max < 1.02, `${def.id} po nitrze: ${s.speed / max}`);
    const slow = { ...ROAD, speed: max * 0.4 }; for (let t = 0; t < 3; t += 1 / 60) stepGround(slow, def, { throttle: 1, nitro: true }, 1 / 60, M);
    const v3 = slow.speed; for (let t = 0; t < 1; t += 1 / 60) stepGround(slow, def, { throttle: 1 }, 1 / 60, M);
    assert.ok(slow.speed > Math.min(v3, max) - 0.5, `${def.id}: nie traci prędkości poniżej maksimum`);
  }
});

test('nitro: serwer nie cofa kierowcy także na złym łączu, a bez nitra taka prędkość nie przechodzi', () => {
  const run = (nitro, lagAt, k = 1) => {
    const ctx = makeGame(), { game, P, clock } = ctx, p = P('t0'), def = tunedDef(VEHICLE_BY_ID.t_wicher, { e: 3, a: 0, c: 0, n: 1 }), max = def.maxSpeed * KMH;
    ctx.place('t0', ROAD.x, ROAD.z);
    const v = { id: 'vx', def: def.id, owner: 't0', x: p.x, y: p.y, z: p.z, yaw: ROAD.yaw, speed: 0, hp: 1e9, occupants: ['t0', null], driver: 't0', team: 'thieves', tune: { e: 3, a: 0, c: 0, ...(nitro ? { n: 1 } : {}) } };
    game.vehicles.set('vx', v); p.vehicleId = 'vx'; p.state = 'alive';
    const M = game.map = { ...game.map, colliders: [], grid: { ...game.map.grid, cols: new Map() } }, s = { ...ROAD, speed: max }, Q = []; let back = 0, last = -1, t0 = clock.t;
    game.teleport = () => { back++; };
    for (let t = 0; t < 8; t += 1 / 60) {
      if (t >= 0.5 && t < 0.5 + 1 / 60) Q.push({ t: 'nitro' });
      stepGround(s, def, { throttle: 1, nitro: t >= 0.5 && t < 3.5 }, 1 / 60, M);
      if (t - last >= 0.05) { last = t; Q.push({ t: 'st', seq: p.tpSeq, x: ROAD.x + (s.x - ROAD.x) * k, y: s.y, z: s.z, yaw: s.yaw, speed: s.speed }); }
      if (t >= lagAt && t < lagAt + 3.5) continue; // łącze stoi, potem wszystko przychodzi naraz
      clock.t = t0 + t; for (const m of Q.splice(0)) game.handle('t0', m);
    }
    return back;
  };
  for (const lagAt of [99, 0.3, 0.6, 2, 3.4, 4]) assert.equal(run(true, lagAt), 0, `przestój od ${lagAt} s`);
  assert.ok(run(false, 99, 1.35) > 0, 'oszust: 35% szybciej i bez nitra');
});
