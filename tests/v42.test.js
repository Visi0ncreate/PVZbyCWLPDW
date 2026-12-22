// v42: ochroniarz w Rotexie, zasięg garażu w bazie (drabiny: v17.test.js; obroty postaci i dźwięk deszczu sprawdza przeglądarka).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame, walk } from './helpers.js';
import { generateMap, heightAt, resolveCircle } from '../shared/map.js';
import { stepFoot } from '../shared/physics.js';
import { GUARD_SPEED, PALLET_SPEED } from '../shared/rotex.js';
import { GARAGE_R } from '../shared/bases.js';

test('garaż w bazie nie sięga drzwi, a przy kręgu dalej wydaje auta', () => {
  const map = generateMap();
  for (const b of map.allBases) for (const q of [b.door.out, b.door.in]) {
    const d = Math.hypot(q.x - b.garage.zone.x, q.z - b.garage.zone.z);
    assert.ok(d > GARAGE_R + 1.5 + 3, `${b.name}: ${d.toFixed(1)} m od drzwi do garażu`);
  }
  const { game, P, place } = makeGame(), b = game.map.bases.police, car = [...P('c0').garage][0];
  place('c0', b.door.out.x, b.door.out.z); game.handle('c0', { t: 'spawnVehicle', id: car });
  assert.ok(!P('c0').activeVehicle, 'spod drzwi garaż nie działa');
  place('c0', b.garage.zone.x, b.garage.zone.z); game.handle('c0', { t: 'spawnVehicle', id: car });
  assert.ok(P('c0').activeVehicle, 'przy kręgu działa');
});

test('ochroniarz szybszy niż dawniej, ale wolniejszy od gracza z wózkiem', () => {
  assert.ok(GUARD_SPEED > 1.45 && GUARD_SPEED < PALLET_SPEED * 0.75);
});

const at = (L) => ({ f: 1, r: 0, yaw: Math.atan2(-L.fx, -L.fz) }), away = (L) => ({ f: 1, r: 0, yaw: Math.atan2(L.fx, L.fz) });

test('każda drabina: wejście z dołu i zejście z góry samym chodzeniem, serwer nic nie poprawia', () => {
  const ctx = makeGame(), { game, P, place } = ctx, M = game.map;
  assert.equal(M.ladders.length, 5 + 3 * 3, '5 billboardów, w każdej kryjówce schody pożarowe (2) i wieżyczka');
  for (const L of M.ladders) {
    const sx = L.foot.x + L.fx * 0.2, sz = L.foot.z + L.fz * 0.2, p = place('t0', sx, sz); p.y = L.y0; p.perch = null; p.climb = null;
    assert.ok(Math.abs(heightAt(M, L.foot.x, L.foot.z, L.y0) - L.y0) < 0.05, `${L.name}: podłoże u stóp`);
    assert.ok(!resolveCircle(M, L.x, L.z, 0.4, L.y0 + 0.5).hit, `${L.name}: nic nie zasłania drabiny`);
    const s = { x: sx, y: L.y0, z: sz }, seq = p.tpSeq;
    walk(ctx, 't0', s, at(L), 1 + (L.y1 - L.y0) / 2.2);
    assert.ok(!s.ladder && Math.abs(P('t0').y - L.y1) < 0.05, `${L.name}: na górze (${P('t0').y.toFixed(2)} / ${L.y1.toFixed(2)})`);
    assert.ok(!!s.perch === !!L.board);
    walk(ctx, 't0', s, { f: 0, r: 0, yaw: 0 }, 0.5); assert.ok(Math.abs(P('t0').y - L.y1) < 0.05, `${L.name}: stoi na górze`);
    s.x = P('t0').x = L.top.x; s.z = P('t0').z = L.top.z; s.vx = s.vz = 0;
    for (let k = 0; k < 40 && !s.ladder; k++) walk(ctx, 't0', s, away(L), 0.05);
    assert.ok(s.ladder === L, `${L.name}: wejście z góry`);
    walk(ctx, 't0', s, away(L), 0.3 + (L.y1 - L.y0) / 2.2);
    assert.ok(!s.ladder && Math.abs(P('t0').y - L.y0) < 0.05, `${L.name}: na dole`);
    assert.equal(P('t0').tpSeq, seq, `${L.name}: bez poprawek serwera`);
  }
});

test('z dachu, podestu i wieżyczki nie spada się przez krawędź; podesty nie zmieniają parteru i piętra', () => {
  const M = generateMap();
  for (const q of M.platforms) for (let a = 0; a < 6.28; a += 0.4) {
    const s = { x: (q.minX + q.maxX) / 2, z: (q.minZ + q.maxZ) / 2, y: q.y };
    const c = resolveCircle(M, s.x, s.z, 0.45, q.y + 0.5); s.x = c.x; s.z = c.z;
    for (let k = 0; k < 120 && !s.ladder; k++) stepFoot(s, { f: 1, r: 0, yaw: a, sprint: true }, 0.05, M);
    assert.ok(s.ladder || Math.abs(s.y - q.y) < 0.05, `podest ${q.y.toFixed(1)}: ${s.y.toFixed(2)}`);
  }
  for (const b of M.thiefBases) { const c = b.pv(3, 12), F = b.y + b.plan.F; assert.equal(heightAt(M, c.x, c.z, b.y), b.y); assert.equal(heightAt(M, c.x, c.z, F + 1.3), F); }
});
