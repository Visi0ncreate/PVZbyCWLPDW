// v55: wejście do łodzi z wody, łódki dla każdego, animacja wspinania (chwyty na prawdziwych szczeblach).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { heightAt, DEEP_WATER, resolveCircle } from '../shared/map.js';
import { SWIM_Y, isSwimming, stepBoat, stepFoot } from '../shared/physics.js';
import { FREE_BOAT, VEHICLE_BY_ID } from '../shared/vehicles.js';
import { holdsLadder } from '../shared/ladders.js';

const boatOf = (g, i) => g.vehicles.get(g.boats[i].vid);
// pływak przy burcie (5 m od środka łodzi), w głębokiej wodzie
function swimmer(ctx, pid, v) {
  const M = ctx.game.map, p = ctx.P(pid);
  for (let a = 0; a < 6.28; a += 0.2) for (const r of [5, 4]) {
    const x = v.x + Math.sin(a) * r, z = v.z + Math.cos(a) * r;
    if (heightAt(M, x, z) < DEEP_WATER - 0.6) { Object.assign(p, { x, z, y: SWIM_Y }); assert.ok(isSwimming(M, p)); return p; }
  }
  assert.fail('brak wody przy łodzi');
}

test('łódki stoją na wodzie, w wolnym miejscu', () => {
  const { game } = makeGame(), M = game.map; assert.equal(game.boats.length, 3);
  for (const b of M.freeBoats) for (const f of [-3, 0, 4]) for (const l of [-1.2, 1.2]) {
    const x = b.x + Math.sin(b.yaw) * f + Math.cos(b.yaw) * l, z = b.z + Math.cos(b.yaw) * f - Math.sin(b.yaw) * l;
    assert.ok(heightAt(M, x, z) < DEEP_WATER, `woda pod łodzią ${b.x},${b.z}`); assert.ok(!resolveCircle(M, x, z, 0.4, 0.6).hit);
  }
});

test('pływak podpływa do łódki, wsiada i odpływa; obie drużyny', () => {
  for (const pid of ['t0', 'c0']) for (let i = 0; i < 3; i++) {
    const ctx = makeGame(), { game } = ctx, v = boatOf(game, i), p = swimmer(ctx, pid, v);
    const s = { x: p.x, y: p.y, z: p.z }, yaw = Math.atan2(v.x - p.x, v.z - p.z), seq = p.tpSeq;
    for (let k = 0; k < 10; k++) { stepFoot(s, { f: 1, r: 0, yaw }, 0.05, game.map); ctx.clock.t += 0.05; game.handle(pid, { t: 'st', seq: p.tpSeq, x: s.x, y: s.y, z: s.z, yaw, speed: s.speed, jh: 0 }); }
    assert.ok(s.swim); assert.equal(p.tpSeq, seq);
    game.handle(pid, { t: 'enter', id: v.id });
    assert.equal(p.vehicleId, v.id); assert.equal(v.driver, pid);
    const L = { x: v.x, z: v.z, yaw: v.yaw, speed: 0 }; let far = 0;
    for (const thr of [1, -1]) for (let k = 0; k < 80; k++) { stepBoat(L, FREE_BOAT, { throttle: thr }, 0.05, game.map); far = Math.max(far, Math.hypot(L.x - v.x, L.z - v.z)); }
    assert.ok(far > 5, `łódź ${i} odpływa (${far.toFixed(1)} m)`);
  }
});

test('do łodzi z przeciwnikiem w środku się nie wsiada; kolega może', () => {
  const ctx = makeGame(), { game, P } = ctx, v = boatOf(game, 0);
  for (const q of ['t0', 'c0', 't1']) { swimmer(ctx, q, v); game.handle(q, { t: 'enter', id: v.id }); }
  assert.equal(P('t0').vehicleId, v.id); assert.equal(P('c0').vehicleId, null); assert.equal(P('t1').vehicleId, v.id);
});

test('kłódkę łodzi Ślusarza da się rozbić łomem z wody; innej broni w wodzie nie ma', () => {
  const ctx = makeGame(), { game } = ctx, M = game.mission, at = game.map.mission.boat;
  const v = { id: 900, def: 'm_boat', team: 'thieves', owner: null, mission: true, x: at.x, y: 0, z: at.z, yaw: at.yaw, speed: 0, hp: 260, driver: null, occupants: [null, null, null, null], locked: true, lockHits: 0 };
  game.vehicles.set(900, v); Object.assign(M, { state: 'active', stage: 'sea', boatId: 900, by: 't0' });
  const p = ctx.P('t0'); Object.assign(p, { x: at.x, z: at.z - 2.6, y: SWIM_Y }); assert.ok(isSwimming(game.map, p));
  game.handle('t0', { t: 'enter', id: 900 }); assert.equal(p.vehicleId, null, 'zamknięta');
  const hit = () => { ctx.clock.t += 1.5; game.handle('t0', { t: 'shoot', ox: p.x, oy: p.y + 1.4, oz: p.z, dx: 0, dy: -0.1, dz: 1 }); };
  p.weapons.pistol = { mag: 5, reserve: 5 }; p.cur = 'pistol'; hit(); assert.equal(p.weapons.pistol.mag, 5); assert.equal(v.lockHits, 0);
  p.weapons.crowbar ||= { mag: 1, reserve: 0 }; p.cur = 'crowbar'; hit(); hit(); hit();
  assert.ok(!v.locked, `kłódka: ${v.lockHits}`);
  const q = ctx.P('c0'), hp = q.hp; Object.assign(q, { x: p.x, z: p.z + 1, y: SWIM_Y }); hit(); assert.equal(q.hp, hp, 'łom w wodzie nie bije ludzi');
  game.handle('t0', { t: 'enter', id: 900 }); assert.equal(p.vehicleId, 900);
});

test('zniszczona łódka wraca, porzucona daleko – też', () => {
  const ctx = makeGame(), { game } = ctx; const v = boatOf(game, 0), id = v.id;
  game._vehicles.destroy(game, v, null); ctx.advance(30, 0.25); assert.ok(!boatOf(game, 0)); ctx.advance(40, 0.25); assert.ok(boatOf(game, 0) && boatOf(game, 0).id !== id);
  const w = boatOf(game, 0), S = game.boats[0].spot; w.x += 60; ctx.advance(130, 0.25);
  assert.ok(!game.vehicles.has(w.id)); assert.equal(boatOf(game, 0).x, S.x);
});

test('drabiny mają opis szczebli, a gracz na drabinie jest rozpoznawany tylko na niej', () => {
  const M = makeGame().game.map;
  for (const L of M.ladders) {
    assert.ok(L.d > 0.3 && L.d < 0.5 && L.r0 > 0.2 && L.rs >= 0.3 && L.rs <= 0.4 && L.rail > 0, L.name);
    assert.equal(holdsLadder(M, L.x, L.y0 + 1, L.z), L); assert.equal(holdsLadder(M, L.x, L.y0, L.z), null); assert.equal(holdsLadder(M, L.top.x, L.y1, L.top.z), null);
  }
  assert.equal(VEHICLE_BY_ID.w_boat, FREE_BOAT);
});
