// v38: przyjemniejsza jazda, skoki aut i motocykli ze wzniesień, tańszy tuning.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { heightAt, isOnRoad, DEEP_WATER } from '../shared/map.js';
import { stepGround, CAR_AIR_MAX } from '../shared/physics.js';
import { VEHICLE_BY_ID } from '../shared/vehicles.js';
import { tunePrice, PAINT_PRICE } from '../shared/tuning.js';

const M = makeGame().game.map;
const HILL = { x: -695.3, z: -138.2, yaw: 1.587 }; // droga pod Jasłem ze wzniesieniem ok. 80 m dalej
const LANCER = VEHICLE_BY_ID.t_shadow;

function drive(def, start, input, sec, dt = 1 / 60) {
  const s = { ...start }, log = { air: 0, maxH: 0, land: 0, vF0: null, yaw0: null, dv: 0, airEnd: null };
  for (let t = 0; t < sec; t += dt) {
    const was = s.air, vx = s.vx, vz = s.vz;
    stepGround(s, def, typeof input === 'function' ? input(s, t) : input, dt, M);
    if (s.air) { log.air += dt; log.maxH = Math.max(log.maxH, s.y - heightAt(M, s.x, s.z)); if (was && s.y - heightAt(M, s.x, s.z) > 0.6) log.dv = Math.max(log.dv, Math.hypot(s.vx - vx, s.vz - vz)); }
    log.land = Math.max(log.land, s.land);
  }
  return { s, log };
}

test('szybkie auto wyskakuje ze wzniesienia na drodze i ląduje, wolne trzyma się drogi', () => {
  const fast = drive(LANCER, { ...HILL, speed: 55 }, { throttle: 1 }, 4);
  assert.ok(fast.log.maxH > 1.5 && fast.log.maxH < 6, `wysokość ${fast.log.maxH}`);
  assert.ok(fast.log.land > 2, 'lądowanie zgłoszone');
  assert.equal(fast.s.air, false); assert.ok(isOnRoad(M, fast.s.x, fast.s.z), 'ląduje na drodze');
  const slow = drive(LANCER, { ...HILL, speed: 11 }, (s) => ({ throttle: s.speed < 11 ? 0.4 : 0 }), 12);
  assert.ok(slow.log.maxH < 0.15, `wolno: ${slow.log.maxH}`);
});

test('w locie gaz, hamulec i skręt nie zmieniają toru', () => {
  for (const inp of [{ throttle: 1, steer: 1 }, { throttle: -1, steer: -1, brake: true }]) {
    const r = drive(LANCER, { ...HILL, speed: 55 }, (s) => (s.air ? inp : { throttle: 1 }), 3);
    assert.ok(r.log.maxH > 1); assert.ok(r.log.dv < 1e-6, `zmiana prędkości ${r.log.dv}`);
  }
});

test('skok wychodzi podobnie przy 20 i 144 FPS', () => {
  const h = [1 / 20, 1 / 60, 1 / 144].map((dt) => drive(LANCER, { ...HILL, speed: 55 }, { throttle: 1 }, 4, dt).log.maxH);
  assert.ok(Math.max(...h) - Math.min(...h) < 0.6, h.join(' / '));
});

test('otarcie o ścianę nie zatrzymuje auta, a czołowe uderzenie tak', () => {
  // długi mur wzdłuż osi Z w pustym, płaskim świecie (plac komendy, bez innych przeszkód)
  const at = { x: M.bases.police.x, z: M.bases.police.z };
  const run = (yaw) => {
    const map = { ...M, colliders: [], grid: null };
    const wall = { minX: at.x + 3, maxX: at.x + 5, minZ: at.z - 200, maxZ: at.z + 200, h: 1e3, top: 1e4 };
    const cells = new Map(); for (let i = 0; i < 100; i++) for (let j = 0; j < 100; j++) cells.set(i * 1000 + j, [wall]);
    map.colliders = [wall]; map.grid = { ...M.grid, cols: cells };
    const s = { ...at, yaw, speed: 25 }; let imp = 0;
    for (let t = 0; t < 0.7; t += 1 / 60) imp = Math.max(imp, stepGround(s, LANCER, { throttle: 1 }, 1 / 60, map));
    return { s, imp };
  };
  const graze = run(0.15), head = run(Math.PI / 2);
  assert.ok(graze.imp > 1, 'dotknęło ściany'); assert.ok(graze.s.speed > 20, `po otarciu ${graze.s.speed}`);
  assert.ok(head.imp > 20); assert.ok(Math.abs(head.s.speed) < 8, `po czołowym ${head.s.speed}`);
});

function putInCar(ctx, x, z) {
  const { game } = ctx, p = ctx.place('t0', x, z);
  const v = { id: 'vx', def: 't_rusty', team: 'thieves', owner: 't0', x, y: p.y, z, yaw: 0, speed: 0, lean: 0, pitch: 0, roll: 0, hp: 150, driver: 't0', occupants: ['t0', null], locked: false };
  game.vehicles.set('vx', v); p.vehicleId = 'vx'; p.seat = 0; p.lastMoveAt = game.now;
  return { p, v };
}
const st = (p, o) => ({ t: 'st', seq: p.tpSeq, x: p.x, y: p.y, z: p.z, yaw: 0, speed: 20, ...o });

test('serwer: przyjmuje wysokość w skoku, ale nie pozwala wisieć ani latać', () => {
  const ctx = makeGame(); const { p, v } = putInCar(ctx, HILL.x, HILL.z), g0 = v.y;
  ctx.advance(0.1); ctx.game.handle('t0', st(p, { y: g0 + 2 }));
  assert.ok(Math.abs(v.y - g0 - 2) < 0.01, 'skok widać u innych');
  for (let i = 0; i < 40; i++) { ctx.advance(0.05); ctx.game.handle('t0', st(p, { y: g0 + 500 })); assert.ok(v.y <= g0 + CAR_AIR_MAX + 0.01); }
  for (let i = 0; i < 160; i++) { ctx.advance(0.05); ctx.game.handle('t0', st(p, { y: g0 + 10 })); }
  assert.ok(v.y - g0 < 0.01, 'po 8 s wraca na ziemię');
});

test('serwer: auto, które wpadło do wody, wraca na brzeg z uszkodzeniem', () => {
  // znajdź brzeg: suchy punkt i głęboka woda do 20 m od niego
  let dry, wet;
  for (const [x, z] of M.coast) { for (let a = 0; a < 6.28 && !wet; a += 0.4) { const d = { x: x + Math.cos(a) * 12, z: z + Math.sin(a) * 12 }, w = { x: x - Math.cos(a) * 12, z: z - Math.sin(a) * 12 }; if (heightAt(M, d.x, d.z) > 0.5 && heightAt(M, w.x, w.z) < DEEP_WATER - 0.5) { dry = d; wet = w; } } if (wet) break; }
  const ctx = makeGame(); const { p, v } = putInCar(ctx, dry.x, dry.z);
  ctx.advance(0.1); ctx.game.handle('t0', st(p, {}));
  ctx.advance(1); ctx.game.handle('t0', st(p, { x: wet.x, z: wet.z, y: 3 }));
  assert.ok(Math.hypot(v.x - wet.x, v.z - wet.z) < 0.1, 'lot nad wodą jest dozwolony');
  ctx.advance(0.1); ctx.game.handle('t0', st(p, { x: wet.x, z: wet.z, y: -0.6 }));
  assert.ok(Math.hypot(v.x - dry.x, v.z - dry.z) < 0.1, 'wrócił na brzeg'); assert.ok(Math.hypot(p.x - dry.x, p.z - dry.z) < 0.1);
  assert.ok(v.hp < 150 && v.hp > 100, `hp ${v.hp}`); assert.equal(p.vehicleId, 'vx');
});

test('serwer: auto bez kierowcy w powietrzu opada', () => {
  const ctx = makeGame(); const { p, v } = putInCar(ctx, HILL.x, HILL.z), g0 = v.y;
  v.y = g0 + 3; v.driver = null; v.occupants[0] = null; p.vehicleId = null;
  ctx.advance(2); assert.ok(Math.abs(v.y - g0) < 0.05);
});

test('tuning jest o połowę tańszy', () => {
  assert.deepEqual([0, 1, 2].map((e) => tunePrice({ e }, 'e')), [3000, 6000, 11000]);
  assert.deepEqual([0, 1, 2].map((a) => tunePrice({ a }, 'a')), [2500, 5000, 9000]);
  assert.equal(PAINT_PRICE, 500);
});
