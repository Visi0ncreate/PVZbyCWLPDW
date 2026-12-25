// v50: nowy salon samochodowy w Jaśle, wskakiwanie na rzeczy i hitboxy drobnych elementów otoczenia.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { generateMap, heightAt, groundAt, resolveCircle, STAND_MAX } from '../shared/map.js';
import { stepFoot, PLAYER_RADIUS, MAX_JUMP_H } from '../shared/physics.js';
import { footObstacles } from '../shared/street.js';

const M = generateMap(), S = M.salon;
const start = (x, z) => ({ x, z, y: heightAt(M, x, z), vx: 0, vz: 0, jh: 0, vy: 0 });
const go = (s, tx, tz, n, jumpAt = -1, stop = 0.15) => { for (let i = 0; i < n; i++) { const d = Math.hypot(tx - s.x, tz - s.z); stepFoot(s, { f: d > stop ? 1 : 0, r: 0, yaw: Math.atan2(tx - s.x, tz - s.z), jump: i === jumpAt }, 1 / 60, M); } return s; };
const lot = () => M.colliders.filter((c) => c.kind === 'autoLot');

test('salon: stoi w Jastrzębim Mieście, sprzedaje auta, a pracownik i podesty są dostępne', () => {
  const shop = M.cityShops.vehicles, b = M.buildings[S.buildingId], j = M.towns.find((t) => t.name === 'Jastrzębie Miasto');
  assert.equal(shop.buildingId, S.buildingId); assert.equal(shop.displays.length, 2);
  assert.ok(b.x > j.minX && b.x < j.maxX && b.z > j.minZ && b.z < j.maxZ);
  assert.ok(!resolveCircle(M, shop.zone.x, shop.zone.z, PLAYER_RADIUS, shop.zone.y).hit);
  assert.ok(lot().length >= 8, 'auta na placu');
});

test('salon: z ulicy da się wejść drzwiami do lady', () => {
  const b = M.buildings[S.buildingId], z = M.cityShops.vehicles.zone, inn = M.buildings.length && b.enter; assert.ok(inn);
  const f = S.face, s = start(b.x + f[0] * (Math.max(b.w, b.d) / 2 + 6), b.z + f[1] * (Math.max(b.w, b.d) / 2 + 6));
  assert.ok(!resolveCircle(M, s.x, s.z, PLAYER_RADIUS, s.y).hit); assert.ok(Math.hypot(z.x - b.x, z.z - b.z) < Math.max(b.w, b.d) / 2);
});

test('wskakiwanie: bez skoku auto na placu zatrzymuje, ze skokiem stoi się na masce, a potem schodzi na ziemię', () => {
  const y0 = S.y; let ok = 0;
  for (const c of lot().filter((q) => q.h < 1.4)) {
    const cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2, long = c.maxX - c.minX > c.maxZ - c.minZ;
    for (const k of [-1, 1]) {
      const px = long ? (k < 0 ? c.minX - 1.1 : c.maxX + 1.1) : cx, pz = long ? cz : (k < 0 ? c.minZ - 1.1 : c.maxZ + 1.1);
      if (resolveCircle(M, px, pz, PLAYER_RADIUS, y0).hit) continue;
      const tx = long ? (k < 0 ? c.minX + 0.45 : c.maxX - 0.45) : cx, tz = long ? cz : (k < 0 ? c.minZ + 0.45 : c.maxZ - 0.45);
      const w = go(start(px, pz), tx, tz, 90); assert.ok(w.y - y0 < 0.1, 'pieszo się nie wchodzi'); assert.ok(Math.hypot(w.x - tx, w.z - tz) > 0.6);
      const s = go(start(px, pz), tx, tz, 120, 5); if (s.y - y0 < 0.8) continue; ok++;
      assert.equal(s.jh, 0); assert.ok(Math.abs(s.y - (c.y0 + c.h)) < 0.02, `stoi na wierzchu: ${s.y - y0}`);
      go(s, px, pz, 120); assert.ok(Math.abs(s.y - groundAt(M, s.x, s.z, s.y)) < 0.02 && s.jh === 0, 'zeszło na ziemię');
    }
  }
  assert.ok(ok >= 3, `udane skoki: ${ok}`);
});

test('hitboxy: w żaden element małej architektury nie da się wejść, a na niski da się wskoczyć', () => {
  const O = footObstacles(M).list; assert.ok(O.length > 4000); let walls = 0, jumps = 0, tried = 0;
  for (let i = 0; i < O.length; i += 7) {
    const o = O[i], r = o.hd + 1, sx = o.x + o.s * r, sz = o.z + o.c * r, y = heightAt(M, sx, sz);
    if (Math.abs(y - o.y0) > 0.3 || resolveCircle(M, sx, sz, PLAYER_RADIUS, y).hit || o.top - y < 0.55 && o.stand) continue;
    const s = go(start(sx, sz), o.x, o.z, 50); const dx = s.x - o.x, dz = s.z - o.z, u = Math.abs(dx * o.c - dz * o.s), v = Math.abs(dx * o.s + dz * o.c);
    assert.ok(u > o.hw || v > o.hd, `wszedł w przeszkodę ${i}`); walls++;
    if (o.stand && Math.min(o.hw, o.hd) > 0.3) { tried++; const q = start(sx, sz); for (let k = 0; k < 90 && !(k > 5 && !q.jh && Math.abs(q.y - o.top) < 0.05); k++) go(q, o.x, o.z, 1, k === 5 ? 0 : -1, 0.3); go(q, q.x, q.z, 20); if (Math.abs(q.y - o.top) < 0.05) jumps++; }
  }
  assert.ok(walls > 300, `sprawdzone ${walls}`); assert.ok(tried > 20 && jumps / tried > 0.8, `skoki ${jumps}/${tried}`);
});

test('serwer: gracz na aucie ma wysokość auta, a klient nie może jej zmyślić', () => {
  const { game, advance, place, P } = makeGame({ thieves: 1, police: 1 });
  const c = lot().find((q) => q.h < 1.4), x = (c.minX + c.maxX) / 2, z = (c.minZ + c.maxZ) / 2, free = S.at(0, 19), g = S.y;
  const t = place('t0', x, z); advance(0.2);
  const st = (o) => game.handle('t0', { t: 'st', seq: t.tpSeq, x: t.x, z: t.z, y: t.y, yaw: 0, speed: 0, jh: 0, ...o });
  st({ x, z, y: c.y0 + c.h }); const top = t.y; assert.ok(top - g > 0.8 && top - g < STAND_MAX, `na aucie ${top - g}`);
  advance(0.1); st({ x, z, y: g + 50, jh: 50 }); assert.ok(t.jh <= MAX_JUMP_H + 1e-9);
  const { game: g2, advance: a2, place: p2 } = makeGame({ thieves: 1, police: 1 }), q = p2('t0', free.x, free.z); a2(0.2);
  g2.handle('t0', { t: 'st', seq: q.tpSeq, x: free.x, z: free.z, y: g + 2, yaw: 0, speed: 0, jh: 0 }); assert.ok(q.y - g < 0.3, 'na pustym placu stoi się na ziemi');
});
