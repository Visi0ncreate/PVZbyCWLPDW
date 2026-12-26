// v70: przechodnia można powalić łomem i bronią, upadki idą w stronę ciosu, broń leży w dłoni.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { CONFIG } from '../shared/config.js';
import { insetPoly } from '../shared/townPlan.js';
import { resolveCircle } from '../shared/map.js';
import { PED, PED_RISE, packPed, unpackPed, rayPed } from '../shared/npcsim.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ≈ ${b}`);
function spot(map, q) { // v90: kwartały mają różne kształty – stawiamy przechodnia przy pierwszej krawędzi, która biegnie wzdłuż osi x i ma wolne miejsce od strony ulicy
  const s = map.sidewalks.find((k) => k.rect && k.x1 - k.x0 > 30 && !resolveCircle(map, k.x0 + 7.4, k.z0, 0.6, k.y + 0.7).hit), P = insetPoly(s.poly, 1.4), cum = [0]; P.push(P.shift()); // teraz P[0] → P[1] to krawędź północna
  P.forEach((a, i) => { const b = P[(i + 1) % P.length]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); });
  q.rect = { P, cum, y: s.y + 0.17 }; q.per = cum[P.length]; return [P[0][0] + 6, P[0][1]];
}
function setup(id = 't0', cur = 'crowbar') { // gracz stoi 1,4 m przed przechodniem i patrzy na niego (+z)
  const quiet = { npcPedestrians: 1, npcCars: 0 }, c = id === 'a0' ? makeGame({ crews: [1, 1], config: { ...quiet, npcPoliceUnits: { 2: 0 } } }) : makeGame({ thieves: 1, police: 1, config: quiet }), g = c.game, p = c.P(id), b = c.P({ a0: 'b0', t0: 'c0', c0: 't0' }[id]), q = g.npcs.peds[0], [x, z] = spot(g.map, q);
  b.x = b.z = 1300;
  Object.assign(q, { d: 6, dir: 1, x, z, yaw: 0, st: PED.STAND, vx: 0, vz: 0 });
  Object.assign(p, { x, z: z - 1.4, y: q.rect.y, cur });
  p.weapons[cur] ||= { mag: 5, reserve: 9 };
  const hit = (dy = -0.1) => { p.lastShot = -9; p.cur !== 'crowbar' && (p.weapons[p.cur].mag = 5); g.handle(id, { t: 'shoot', ox: p.x, oy: p.y + 1.4, oz: p.z, dx: 0, dy, dz: 1 }); };
  return { g, p, q, b, hit, msgs: c.msgs };
}

test('łom przewraca przechodnia, ten wstaje i ucieka; obława rośnie raz', () => {
  const { g, p, q, hit, msgs } = setup('a0');
  hit();
  assert.ok(q.fallUntil > g.now); assert.ok(!q.deadUntil); near(q.fallDir, 0); near(p.heatIn, CONFIG.heat.pedHit);
  assert.ok(msgs('a0', 'hit').some((m) => m.ped === 0));
  g.npcs.step(0.05, g.now); assert.equal(q.st, PED.DOWN);
  hit(); near(p.heatIn, CONFIG.heat.pedHit);
  g.npcs.step(0.05, q.fallUntil + 0.1); assert.equal(q.st, PED.STAND, 'najpierw się podnosi');
  g.npcs.step(0.05, q.fallUntil + PED_RISE + 0.1); assert.equal(q.st, PED.RUN);
});

test('kula powala na dobre, a po chwili ktoś inny pojawia się z dala od graczy', () => {
  const { g, p, q, hit } = setup('a0', 'revolver');
  hit(); assert.ok(q.deadUntil > g.now); assert.ok(q.fallShot); near(p.heatIn, CONFIG.heat.pedKill);
  hit(-0.6); near(p.heatIn, CONFIG.heat.pedKill);
  const v = [{ x: q.x, z: q.z }];
  g.npcs.step(0.05, q.deadUntil + 1, [], { viewers: v }); assert.equal(q.st, PED.DOWN, 'nie znika przy graczu');
  g.npcs.step(0.05, q.deadUntil + 26, [], { viewers: v }); assert.ok(!q.deadUntil && q.st !== PED.DOWN); assert.ok(Math.hypot(q.x - v[0].x, q.z - v[0].z) > 60);
});

test('leżącego od łomu kula dobija, a obława nie liczy się podwójnie', () => {
  const { g, p, q, hit } = setup('a0');
  hit(); g.npcs.step(0.05, g.now); p.cur = 'revolver'; p.weapons.revolver = { mag: 5, reserve: 5 };
  hit(-0.75); assert.ok(q.deadUntil, 'trafiony leżący'); near(p.heatIn, CONFIG.heat.pedKill);
});

test('policjant też może trafić przechodnia, ale nie ma paska obławy', () => {
  const { p, q, hit } = setup('c0', 'baton'); hit(); assert.ok(q.fallUntil); assert.ok(!(p.heatIn > 0));
});

test('ściana zasłania przechodnia, a cios nie trafia nikogo za plecami', () => {
  for (const cur of ['crowbar', 'revolver']) {
    const { g, p, q, hit } = setup('t0', cur), m = g.map, k = m._key(m._cellOf(q.x), m._cellOf(q.z - 0.7)), old = m.grid.cols.get(k);
    m.grid.cols.set(k, [...(old || []), { minX: q.x - 2, maxX: q.x + 2, minZ: q.z - 0.75, maxZ: q.z - 0.65, y0: p.y - 1, h: 4 }]);
    hit(); assert.ok(!q.fallUntil, cur + ' przez ścianę');
    if (old) m.grid.cols.set(k, old); else m.grid.cols.delete(k);
    p.z = q.z + 1.4; hit(); assert.ok(!q.fallUntil, cur + ' za plecami');
    p.z = q.z - 1.4; hit(); assert.ok(q.fallUntil, cur + ' bez ściany');
  }
});

test('stan leżącego w snapshocie niesie kierunek upadku', () => {
  for (const dir of [0, 1.2, -2, 3.1]) for (const shot of [true, false]) {
    const u = unpackPed(packPed({ st: PED.DOWN, yaw: 0.7, fallDir: 0.7 + dir, fallShot: shot, fallCar: !shot }));
    assert.equal(u.st, PED.DOWN); assert.equal(u.shot, shot); assert.equal(u.car, !shot); assert.ok(Math.abs(Math.atan2(Math.sin(u.dir - dir), Math.cos(u.dir - dir))) < 0.2);
  }
  assert.equal(packPed({ st: PED.RUN, yaw: 0 }), PED.RUN);
  assert.ok(rayPed(0, 0, 3, false, 0, 0, 1.4, 0, 0, 0, 1) > 2); assert.equal(rayPed(0, 0, 3, true, 0, 0, 1.4, 0, 0, 0, 1), -1);
});

test('powalony gracz pada w stronę, w którą pchnął go strzał', () => {
  const { g, p, b } = setup('t0', 'revolver');
  Object.assign(b, { x: p.x + 5, z: p.z, y: p.y, hp: 5, armor: 0, state: 'alive' });
  g._combat.applyDamage(g, b, 50, 't0', { weapon: { id: 'revolver' } });
  near(b.fallDir, Math.PI / 2); const s = g.snapshotCommon().p.find((q) => q.id === 'c0'); near(s.fd, 1.57, 0.01); assert.equal(s.fs, 1);
});
