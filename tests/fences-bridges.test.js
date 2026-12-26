// v45: ogrodzenia z kolizjami i furtkami, chodniki i barierki na mostach, pola z dala od szos, otoczenie latarni.
import { test } from 'node:test';
import { pointSegDist, boxHit } from '../shared/geom.js';
import { obstacleBox } from '../shared/collide.js';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { generateMap, heightAt, resolveCircle, terrainAt, collidersInBox, ROAD_WIDTH, BRIDGE_W, BRIDGE_RAIL, WALK_LIFT } from '../shared/map.js';
import { stepFoot, PLAYER_RADIUS } from '../shared/physics.js';
import { housesFor, buildHome } from '../shared/kombajn.js';
import { doorOf } from '../shared/fences.js';

const M = generateMap();
const walk = (x, z, dx, dz, n, input = {}) => { // idzie w stronę (dx, dz) przez n kroków
  const s = { x, z, y: heightAt(M, x, z), vx: 0, vz: 0, jh: 0, vy: 0 };
  for (let i = 0; i < n; i++) stepFoot(s, { f: 1, r: 0, yaw: Math.atan2(dx, dz), sprint: true, ...input, jump: input.jump && i === input.jump }, 1 / 60, M);
  return s;
};

test('v45: przez żaden płot nie da się przejść', () => {
  assert.ok(M.fenceSegs.length > 500);
  let checked = 0;
  for (const s of M.fenceSegs) {
    const len = Math.hypot(s.x1 - s.x0, s.z1 - s.z0); if (len < 3) continue;
    const mx = (s.x0 + s.x1) / 2, mz = (s.z0 + s.z1) / 2, [nx, nz] = [Math.abs(s.z1 - s.z0) / len, -(s.x1 - s.x0) * Math.sign(s.z1 - s.z0 || -1) / len];
    for (const k of [1, -1]) {
      const x = mx + nx * k * 1.1, z = mz + nz * k * 1.1; if (resolveCircle(M, x, z, PLAYER_RADIUS, heightAt(M, x, z) + 0.5).hit) continue;
      const e = walk(x, z, -nx * k, -nz * k, 60); checked++;
      assert.ok(((e.x - mx) * nx + (e.z - mz) * nz) * k > 0.4, `płot ${mx.toFixed(0)}, ${mz.toFixed(0)}`);
    }
  }
  assert.ok(checked > 1000, `sprawdzone: ${checked}`);
});

test('v45: płot można przeskoczyć, a kule przez niego przelatują', () => {
  const s = M.fenceSegs.find((q) => q.z0 === q.z1 && q.x1 - q.x0 > 8 && [-2, -1, 1, 2, 3].every((d) => !resolveCircle(M, (q.x0 + q.x1) / 2, q.z0 + d, 0.5, q.y + 0.5).hit));
  const x = (s.x0 + s.x1) / 2, e = walk(x, s.z0 - 2, 0, 1, 50, { jump: 1 });
  assert.ok(e.z > s.z0 + 0.4, 'skok nad płotem');
  const { game, P } = makeGame({ thieves: 1, police: 1 }), c = P('c0'), t = P('t0');
  game.teleport(c, x, s.y, s.z0 - 1.5, 0); game.teleport(t, x, s.y, s.z0 + 1.5, 0);
  const hp = t.hp; c.lastMoveAt = t.lastMoveAt = game.now;
  game.handle('c0', { t: 'shoot', ox: x, oy: s.y + 1.1, oz: s.z0 - 1.5, dx: 0, dy: 0, dz: 1 });
  assert.ok(t.hp < hp, 'strzał przez płot');
});

test('v45: do każdego ogrodzonego domu prowadzi furtka na wprost drzwi', () => {
  const list = M.fences.filter((f) => f.b != null).map((f) => M.buildings[f.b]).filter((b) => !b.enter && b.kind === 'house'); assert.ok(list.length > 150);
  for (const b of list) {
    for (let v = 0.6; v < 6; v += 0.2) { const q = doorOf(b, v); assert.ok(!resolveCircle(M, q.x, q.z, PLAYER_RADIUS, b.y0 + 0.5).hit, `dom ${b.id}, ${v.toFixed(1)} m od drzwi`); }
  }
  assert.ok(housesFor(M).length > 100, 'domki do okradzenia z v44 dalej są dostępne');
  buildHome(M.buildings[housesFor(M)[0]]);
});

test('v45: płoty nie stoją na szosach, ulicach ani w innych kolizjach', () => {
  for (const s of M.fenceSegs) {
    for (const r of M.roads) for (let i = 0; i <= 40; i++) {
      const x = r.ax + (r.bx - r.ax) * i / 40, z = r.az + (r.bz - r.az) * i / 40, d = pointSegDist(x, z, s.x0, s.z0, s.x1, s.z1);
      assert.ok(d > r.w / 2, `płot na drodze ${r.id}`);
    }
    const L = Math.hypot(s.x1 - s.x0, s.z1 - s.z0), wall = { x: (s.x0 + s.x1) / 2, z: (s.z0 + s.z1) / 2, yaw: Math.atan2(s.z0 - s.z1, s.x1 - s.x0), hw: L / 2, hl: 0.01 };
    for (const c of collidersInBox(M, Math.min(s.x0, s.x1), Math.min(s.z0, s.z1), Math.max(s.x0, s.x1), Math.max(s.z0, s.z1))) if (!c.fence) assert.ok(!boxHit(wall, c.o ? obstacleBox(c.o) : { x: (c.minX + c.maxX) / 2, z: (c.minZ + c.maxZ) / 2, yaw: 0, hw: (c.maxX - c.minX) / 2, hl: (c.maxZ - c.minZ) / 2 }), `płot w kolizji ${c.kind || c.id}`);
  }
});

const spans = M.bridges.filter((b) => b.walk);
const across = (b, t, o) => { const ux = (b.bx - b.ax) / b.len, uz = (b.bz - b.az) / b.len; return [b.ax + (b.bx - b.ax) * t - uz * o, b.az + (b.bz - b.az) * t + ux * o, ux, uz]; };
test('v45: chodnik na moście jest pod nogami aż do barierki', () => {
  assert.ok(spans.length >= 10);
  for (const b of spans) for (const t of [0.05, 0.3, 0.5, 0.7, 0.95]) for (const s of [1, -1]) for (const o of [ROAD_WIDTH / 2 + 0.6, 8, BRIDGE_W / 2 - BRIDGE_RAIL - 0.1]) {
    const [x, z] = across(b, t, o * s), y = b.y0 + (b.y1 - b.y0) * t;
    if (spans.some((q) => q !== b && pointSegDist(x, z, q.ax, q.az, q.bx, q.bz) <= ROAD_WIDTH / 2)) continue; // v65: na zakręcie mostu to już jezdnia drugiego przęsła
    assert.ok(heightAt(M, x, z) >= y + WALK_LIFT - 0.02, `most ${b.roadId}: ${(heightAt(M, x, z) - y).toFixed(2)}`);
  }
});

test('v45: barierka mostu zatrzymuje pieszego i auto, także w skoku', () => {
  for (const b of spans) for (const s of [1, -1]) {
    const [x, z, ux, uz] = across(b, 0.5, 8 * s); if (heightAt(M, x, z) - terrainAt(M, x, z) < 1) continue;
    for (const jump of [undefined, 8]) { const e = walk(x, z, -uz * s, ux * s, 90, { jump }), o = Math.abs((e.z - b.az) * ux - (e.x - b.ax) * uz); assert.ok(o < BRIDGE_W / 2 && e.y > heightAt(M, x, z) - 1, `most ${b.roadId}: ${o.toFixed(2)}`); }
    const [cx, cz] = across(b, 0.5, (BRIDGE_W / 2 - 1) * s), r = resolveCircle(M, cx, cz, 1.8, heightAt(M, cx, cz) + 0.5); assert.ok(r.hit);
  }
});

test('v45: przez most da się przejść chodnikiem i przejechać jezdnią', () => {
  for (const b of spans) for (let t = 0; t <= 1; t += 0.02) {
    for (const [o, r] of [[7.4, PLAYER_RADIUS], [-7.4, PLAYER_RADIUS], [3.5, 2], [-3.5, 2]]) { const [x, z] = across(b, t, o); if (spans.some((q) => q !== b && Math.hypot(q.ax - b.bx, q.az - b.bz) < 25 && t > 0.7 || q !== b && Math.hypot(q.bx - b.ax, q.bz - b.az) < 25 && t < 0.3) && r < 1) continue; assert.ok(!resolveCircle(M, x, z, r, heightAt(M, x, z) + 0.5).hit, `most ${b.roadId} t=${t.toFixed(2)} o=${o}`); }
  }
});

test('v45: żadne pole nie wchodzi na drogę', () => {
  for (const f of M.fields) for (const r of M.roads) for (let i = 0; i <= 100; i++) {
    const x = r.ax + (r.bx - r.ax) * i / 100, z = r.az + (r.bz - r.az) * i / 100;
    assert.ok(Math.hypot(Math.max(0, Math.abs(x - f.x) - f.w / 2), Math.max(0, Math.abs(z - f.z) - f.d / 2)) - r.w / 2 > 3, `pole ${f.crop} przy drodze ${r.id}`);
  }
});

test('v45: przy latarni morskiej wolny zostaje punkt dostawy i dojście do pomostu', () => {
  const d = M.mission.drop, L = M.pois.lighthouse;
  assert.ok(!resolveCircle(M, d.x, d.z, 3, heightAt(M, d.x, d.z) + 0.5).hit);
  for (let k = 0; k <= 20; k++) assert.ok(!resolveCircle(M, L.x - 6, L.z - 6 - k * 2, 1, heightAt(M, L.x - 6, L.z - 6 - k * 2) + 0.5).hit);
});
