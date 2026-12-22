// v46: pływanie, auto z zalanym silnikiem, wysokość jezdni pod kołami.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { heightAt, terrainAt, DEEP_WATER } from '../shared/map.js';
import { stepFoot, stepGround, SWIM_Y, CAR_WATER_Y, isSwimming } from '../shared/physics.js';
import { VEHICLE_BY_ID } from '../shared/vehicles.js';
import { roadLift } from '../shared/surface.js';

const M = makeGame().game.map, dry = (x, z) => heightAt(M, x, z) > 0.5, wet = (x, z) => heightAt(M, x, z) < DEEP_WATER - 0.4;
// brzeg: suchy punkt i głęboka woda po drugiej stronie, bez przeszkód (pieszy naprawdę tam dochodzi)
function shore(pts, r) {
  for (const [x, z] of pts) for (let a = 0; a < 6.28; a += 0.3) {
    const s = Math.sin(a), c = Math.cos(a), d = { x: x - s * r, z: z - c * r, yaw: a };
    if (!dry(d.x, d.z) || !wet(x + s * r * 0.3, z + c * r * 0.3) || !wet(x + s * r * 0.6, z + c * r * 0.6)) continue;
    const q = { ...d, y: heightAt(M, d.x, d.z) }; for (let i = 0; i < 400; i++) stepFoot(q, { f: 1, r: 0, yaw: a }, 0.05, M);
    if (Math.hypot(q.x - d.x, q.z - d.z) > r) return d;
  }
}
const river = M.rivers[0].pts.slice(1, 9).flatMap(([x, z], i, P) => (P[i + 1] ? [0, 0.3, 0.6].map((t) => [x + (P[i + 1][0] - x) * t, z + (P[i + 1][1] - z) * t]) : []));
const SHORES = { morze: shore(M.coast, 25), rzeka: shore(river, 22) };

for (const [name, S] of Object.entries(SHORES)) {
  test(`${name}: pieszy wpływa, pływa na powierzchni i wychodzi z powrotem na brzeg`, () => {
    assert.ok(S, 'jest brzeg');
    const ctx = makeGame(), p = ctx.place('t0', S.x, S.z), s = { x: S.x, z: S.z, y: p.y }; p.money = 500;
    const go = (yaw, stop) => { for (let i = 0; i < 700 && !stop(); i++) { stepFoot(s, { f: 1, r: 0, yaw, sprint: true, jump: true }, 0.05, M); ctx.clock.t += 0.05; ctx.game.handle('t0', { t: 'st', seq: p.tpSeq, x: s.x, y: s.y, z: s.z, yaw, speed: s.speed, jh: s.jh || 0 }); } };
    let n = 0; const seq = p.tpSeq;
    go(S.yaw, () => s.swim && ++n > 20);
    assert.ok(s.swim); assert.ok(isSwimming(M, p)); assert.ok(p.y >= SWIM_Y - 0.01 && p.y < 0, `y ${p.y}`);
    assert.ok(s.speed < 4.5 && s.speed > 1, `v ${s.speed}`);
    ctx.advance(3); assert.equal(p.state, 'alive'); assert.equal(p.money, 500);
    go(S.yaw + Math.PI, () => dry(s.x, s.z));
    assert.ok(!s.swim && dry(p.x, p.z), 'wyszedł na brzeg'); assert.equal(p.tpSeq, seq, 'serwer niczego nie poprawiał'); assert.equal(p.state, 'alive');
  });

  test(`${name}: auto wjeżdża do wody, gaśnie na dobre i nie wybucha`, () => {
    const def = VEHICLE_BY_ID.t_rusty, ctx = makeGame(), { game } = ctx, p = ctx.place('t0', S.x, S.z);
    const v = { id: 'vx', def: def.id, team: 'thieves', owner: 't0', x: S.x, y: p.y, z: S.z, yaw: S.yaw, speed: 0, hp: 150, driver: 't0', occupants: ['t0', null], locked: false };
    game.vehicles.set('vx', v); p.vehicleId = 'vx'; p.seat = 0;
    const s = { x: S.x, z: S.z, yaw: S.yaw, speed: 9 };
    const send = () => { ctx.clock.t += 0.05; game.handle('t0', { t: 'st', seq: p.tpSeq, x: s.x, y: s.y, z: s.z, yaw: s.yaw, speed: s.speed }); game.tick(); };
    for (let i = 0; i < 300 && !v.flooded; i++) { stepGround(s, def, { throttle: 1 }, 0.05, M); send(); }
    assert.ok(v.flooded, 'silnik zalany');
    for (let i = 0; i < 100; i++) { stepGround(s, def, { throttle: 1, dead: true }, 0.05, M); send(); }
    assert.ok(Math.abs(s.speed) < 0.3, `stoi: ${s.speed}`); assert.ok(v.y >= CAR_WATER_Y - 0.01, 'nie idzie na dno');
    assert.ok(game.vehicles.has('vx') && v.hp === 150, 'cały'); assert.equal(game.snapshotCommon().v.find((q) => q.id === 'vx').fl, 1);
    game.handle('t0', { t: 'exit' });
    assert.equal(p.vehicleId, null); assert.ok(p.y >= SWIM_Y - 0.01);
    game.handle('t0', { t: 'enter', id: 'vx' }); assert.equal(p.vehicleId, null, 'do zalanego nie da się wsiąść');
  });
}

test('pod wysokim mostem przepływa się, zamiast wskakiwać na jezdnię', () => {
  const b = M.bridges.map((q) => ({ x: (q.ax + q.bx) / 2, z: (q.az + q.bz) / 2 })).find((q) => heightAt(M, q.x, q.z) > 3 && terrainAt(M, q.x, q.z) < DEEP_WATER);
  if (!b) return;
  assert.ok(heightAt(M, b.x, b.z, SWIM_Y) < DEEP_WATER); assert.ok(heightAt(M, b.x, b.z) > 3);
});

test('pływając nie da się strzelać', () => {
  const S = SHORES.morze, ctx = makeGame(), p = ctx.place('c0', S.x + Math.sin(S.yaw) * 40, S.z + Math.cos(S.yaw) * 40); p.y = SWIM_Y;
  if (!isSwimming(M, p)) return assert.fail('punkt nie w wodzie');
  p.cur = 'pistol'; p.weapons.pistol = { mag: 5, reserve: 5 };
  ctx.game.handle('c0', { t: 'shoot', ox: p.x, oy: 0.2, oz: p.z, dx: 1, dy: 0, dz: 0 });
  assert.equal(p.weapons.pistol.mag, 5);
});

test('auta rysują się na asfalcie, nie w nim: szosa leży 12–13 cm nad terenem', () => {
  const r = M.roads.find((q) => q.kind === 'highway'), x = (r.ax + r.bx) / 2, z = (r.az + r.bz) / 2;
  assert.ok(roadLift(M, x, z) >= 0.12 && roadLift(M, x, z) < 0.16);
  const t = M.towns[0], sw = M.sidewalks[0]; assert.ok(t && roadLift(M, (sw.x0 + sw.x1) / 2, (sw.z0 + sw.z1) / 2) >= 0.16);
});
