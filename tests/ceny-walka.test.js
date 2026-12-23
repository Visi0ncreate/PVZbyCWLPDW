// v63: ceny i osiągi zatwierdzone przez Patryka, darmowa pałka, walka pałką i łomem z bliska.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { WEAPON_BY_ID as W } from '../shared/weapons.js';
import { VEHICLE_BY_ID as V } from '../shared/vehicles.js';
import { GUN_SHOP_STOCK } from '../shared/items.js';
import { ENGINE_LEVELS } from '../shared/tuning.js';
import { heightAt } from '../shared/map.js';

test('v63: ceny, tuning i motocykle z tabeli', () => {
  assert.deepEqual(['smg', 'rifle', 'carbine', 'sniper', 'shotgun', 'baton'].map((id) => W[id].price), [13000, 18000, 16000, 18000, 4500, 0]);
  assert.equal(W.carbine.damage, 15);
  assert.equal(ENGINE_LEVELS.at(-1).speed, 1.15);
  for (const id of ['p_scout', 't_rat']) assert.deepEqual([V[id].price, V[id].maxSpeed], [3000, 125]);
  assert.equal(V.t_chopper.price, 13000);
});

test('v63: policjant ma pałkę od startu, a sklep już jej nie sprzedaje', () => {
  const { P, game } = makeGame({ thieves: 1, police: 1 });
  assert.equal(P('c0').inv[3].id, 'baton');
  assert.ok(P('c0').owned.has('baton'), 'po zgubieniu wyda ją kwatermistrz');
  assert.ok(!GUN_SHOP_STOCK.police.includes('baton'));
  assert.ok(!game._inventory.hasItem(P('t0'), 'baton'));
});

// otwarte, płaskie miejsce bez kolizji
function field(map) {
  for (let x = -1000; x < 1000; x += 23) for (let z = -700; z < 700; z += 23) {
    const h = heightAt(map, x, z);
    if (h > 1 && !map.colliders.some((c) => c.maxX > x - 9 && c.minX < x + 9 && c.maxZ > z - 9 && c.minZ < z + 9) && [[4, 0], [0, 4], [-4, 0], [0, -4]].every(([a, b]) => Math.abs(heightAt(map, x + a, z + b) - h) < 0.3)) return { x, z };
  }
  throw new Error('brak pola');
}
// cios jak z klienta: poziomo za kamerą, lekko w dół
function swing(ctx, by, vic, weapon, { d = 1.5, deg = 0, dy = 0, crouch = false } = {}) {
  const { game, P } = ctx, a = P(by), b = P(vic), s = ctx.spot ||= field(game.map), y = heightAt(game.map, s.x, s.z), r = deg * Math.PI / 180;
  Object.assign(a, { x: s.x, z: s.z, y, cur: weapon, lastShot: -99 });
  Object.assign(b, { x: s.x + Math.sin(r) * d, z: s.z + Math.cos(r) * d, y: y + dy, crouch });
  const hp = b.hp; game.handle(by, { t: 'shoot', ox: a.x, oy: y + 1.4, oz: a.z, dx: 0, dy: -0.1, dz: 1 });
  return hp - b.hp;
}

test('v63: łom powala w 5 ciosach, pałka w 4, a po 3 ciosach pałką można skuć', () => {
  const a = makeGame({ thieves: 1, police: 1 });
  for (let i = 0; i < 4; i++) assert.equal(swing(a, 't0', 'c0', 'crowbar'), 20);
  assert.equal(a.P('c0').state, 'alive'); swing(a, 't0', 'c0', 'crowbar'); assert.equal(a.P('c0').state, 'downed');
  const b = makeGame({ thieves: 1, police: 1 });
  for (let i = 0; i < 3; i++) assert.equal(swing(b, 'c0', 't0', 'baton'), 25);
  assert.ok(b.P('t0').hp <= b.game.cfg.cuffHpThreshold); swing(b, 'c0', 't0', 'baton'); assert.equal(b.P('t0').state, 'downed');
  swing(b, 'c0', 't0', 'baton'); assert.equal(b.P('t0').state, 'downed', 'pałka nie dobija');
});

test('v63: cios trafia przeciwnika przed graczem – z boku, na stoku i kucającego, ale nie za plecami ani z daleka', () => {
  const ctx = makeGame({ thieves: 1, police: 1 }), hit = (o) => { ctx.P('c0').hp = 100; return swing(ctx, 't0', 'c0', 'crowbar', o); };
  for (const o of [{ d: 0.6 }, { d: 2.5, deg: 45 }, { d: 2.5, deg: -45 }, { d: 2, dy: 1.2 }, { d: 2, dy: -1.2 }, { d: 2, crouch: true }]) assert.equal(hit(o), 20, JSON.stringify(o));
  for (const o of [{ d: 2, deg: 180 }, { d: 2.5, deg: 90 }, { d: 5 }]) assert.equal(hit(o), 0, JSON.stringify(o));
});

test('v63: ściana zatrzymuje cios, a swojego się nie trafia', () => {
  const ctx = makeGame({ thieves: 2, police: 1 }), { game, P } = ctx, map = game.map;
  assert.equal(swing(ctx, 't0', 'c0', 'crowbar', { d: 2 }), 20);
  const s = ctx.spot, y = heightAt(map, s.x, s.z);
  // ściana wstawiona w środek bloku siatki, na chwilę (mapa jest wspólna dla testów)
  const wall = { minX: s.x - 3, maxX: s.x + 3, minZ: s.z + 0.8, maxZ: s.z + 1, y0: y - 1, y1: y + 4, h: 5 }, touched = [];
  for (const k of new Set([-3, 0, 3].flatMap((a) => [0, 1].map((b) => map._cellKey(s.x + a, s.z + b))))) { const old = map.grid.cols.get(k); touched.push([k, old]); map.grid.cols.set(k, [...(old || []), wall]); }
  try { assert.equal(swing(ctx, 't0', 'c0', 'crowbar', { d: 2 }), 0, 'przez ścianę'); }
  finally { for (const [k, old] of touched) old ? map.grid.cols.set(k, old) : map.grid.cols.delete(k); }
  assert.equal(swing(ctx, 't0', 'c0', 'crowbar', { d: 2 }), 20, 'bez ściany znowu trafia');
  P('c0').x += 500;
  assert.equal(swing(ctx, 't0', 't1', 'crowbar', { d: 1.5 }), 0, 'swój');
});
