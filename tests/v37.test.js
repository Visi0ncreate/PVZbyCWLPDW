// v37: „Dostawa z Rotexu” – 2× większa piwnica, 10 losowo ustawionych palet, kółko wokół dostawczaka w Gamracie.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame, squadUp } from './helpers.js';
import { generateMap, resolveCircle, terrainAt } from '../shared/map.js';
import { palletSpots, rearPoint, guardPose, PALLETS, PALLET_LOOKS, SPOT_R } from '../shared/rotex.js';

const map = generateMap(), R = map.rotex, C = R.cellar;

// siatka co 0,25 m: gdzie da się dojść pieszo od windy
function reachable() {
  const S = 0.25, nx = Math.floor((C.maxX - C.minX) / S), nz = Math.floor((C.maxZ - C.minZ) / S), seen = new Set(), pos = (i, j) => [C.minX + i * S, C.minZ + j * S];
  const q = [[Math.round((R.liftBottom.x - C.minX) / S), Math.round((R.liftBottom.z - C.minZ) / S)]]; seen.add(q[0].join());
  while (q.length) { const [i, j] = q.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = [i + a, j + b], [x, z] = pos(...k); if (k[0] < 0 || k[1] < 0 || k[0] > nx || k[1] > nz || seen.has(k.join()) || resolveCircle(map, x, z, 0.45, R.cy + 0.5).hit) continue; seen.add(k.join()); q.push(k); } }
  return [...seen].map((s) => pos(...s.split(',').map(Number)));
}

test('piwnica: 2× większa powierzchnia, cała pod ziemią', () => {
  const area = (C.maxX - C.minX) * (C.maxZ - C.minZ);
  assert.ok(Math.abs(area / (22.8 * 12.8) - 2) < 0.02, `${area}`);
  for (let x = C.minX; x <= C.maxX; x += 1) for (let z = C.minZ; z <= C.maxZ; z += 1) assert.ok(terrainAt(map, x, z) > C.ceil, 'strop wystaje z ziemi');
});

test('palety: 10 sztuk, losowo, dostępne z wózkiem, nie w regałach ani na trasie ochroniarza', () => {
  assert.equal(PALLETS, 10); assert.equal(PALLET_LOOKS.length, 10);
  const free = reachable();
  const path = []; for (let t = 0; t < R.guard.period; t += 0.2) path.push(guardPose(R, t));
  for (let seed = 1; seed <= 60; seed++) {
    const S = palletSpots(R, seed * 7919);
    assert.equal(S.length, 10);
    assert.deepEqual(S, palletSpots(R, seed * 7919), 'serwer i klient liczą to samo');
    S.forEach((p, i) => {
      assert.equal(resolveCircle(map, p.x, p.z, 0.8, p.y + 0.5).hit, false, `ziarno ${seed}, paleta ${i} w regale`);
      assert.ok(free.some(([x, z]) => Math.hypot(x - p.x, z - p.z) < SPOT_R - 0.5), `ziarno ${seed}, paleta ${i} niedostępna`);
      assert.ok(path.every((g) => Math.hypot(g.x - p.x, g.z - p.z) > 1), 'na trasie ochroniarza');
      S.forEach((q, j) => { if (j > i) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) >= 1.7); });
    });
  }
  assert.notDeepEqual(palletSpots(R, 1), palletSpots(R, 2));
});

// dostawczak z kompletem palet, po Święcanach, zatrzymany przed Simonem; za kierownicą t0
function parked(opts) {
  const ctx = makeGame({ config: { rotexDetectSec: 1e9 }, ...opts }), { game, advance, P } = ctx, M = game.rotex;
  Object.assign(P('t0'), { x: R.fneg.x + 1, y: R.y, z: R.fneg.z }); game.handle('t0', { t: 'rotex', a: 'accept' });
  const v = game.vehicles.get(M.vanId);
  Object.assign(P('t0'), { x: v.x + 1.5, z: v.z }); game.handle('t0', { t: 'enter', id: v.id });
  M.loaded = PALLETS; M.via = true; M.alerted = true;
  Object.assign(v, { x: R.drop.x, z: R.drop.z, speed: 0 }); advance(0.1);
  assert.ok(M.un, 'kółko jest');
  return { ...ctx, M, v, inside: (id, d = 5) => ctx.place(id, v.x + d, v.z) };
}

test('kółko: policjant stoi 15 s → złodzieje przegrywają, policja dostaje 15k', () => {
  const { game, advance, P, M, inside } = parked(), a = P('c0').money, b = P('c1').money;
  inside('c0'); advance(14);
  assert.equal(M.state, 'active'); assert.equal(M.un.n, 0);
  advance(1.5);
  assert.equal(M.state, 'idle'); assert.equal(M.un, null);
  assert.equal(P('c0').money - a, 15000); assert.equal(P('c1').money, b);
  assert.ok(M.readyAt > game.now); assert.equal(P('t0').vehicleId, null);
});

test('kółko: dwóch policjantów dzieli 15k; strzał w auto wcześniej nie daje drugiej nagrody', () => {
  const { game, advance, P, inside, v } = parked(), a = P('c0').money, b = P('c1').money;
  game._vehicles.damageVehicle(game, v, 20, 'c0');
  inside('c0'); inside('c1', -5); advance(15.5);
  assert.deepEqual([P('c0').money - a, P('c1').money - b], [7500, 7500]);
});

test('kółko: wyjście zeruje licznik, w radiowozie i poza kółkiem się nie liczy', () => {
  const { advance, M, inside, P } = parked();
  inside('c0'); advance(10); inside('c0', 12); advance(0.3);
  assert.equal(M.un.cap, 0);
  inside('c0'); advance(10); assert.equal(M.state, 'active');
  P('c0').state = 'downed'; advance(0.2); assert.equal(M.un.cap, 0, 'powalony nie przejmuje');
});

// t (gracz) staje przy tylnych drzwiach i zaczyna rozpakowywać
function atRear(c, id) { const r = rearPoint(c.v); if (c.P(id).vehicleId) c.game._vehicles.exit(c.game, c.P(id), true); Object.assign(c.P(id), { x: r.x, y: c.v.y, z: r.z }); c.game.handle(id, { t: 'rotex', a: 'unpack' }); }

test('rozpakowywanie: samo czekanie nic nie daje; 10 palet [E] = wygrana i kasa dla szefa misji', () => {
  const c = parked(), { game, advance, M, P } = c, cash = P('t0').money;
  advance(100); assert.equal(M.state, 'active'); assert.equal(M.un.n, 0);
  for (let i = 1; i <= PALLETS; i++) {
    atRear(c, 't0'); advance(game.cfg.rotexUnpackSec + 0.1);
    if (i < PALLETS) { assert.equal(M.un.n, i); assert.equal(M.pallets.filter((p) => p.at === 'out').length, i); }
  }
  assert.equal(M.state, 'done'); assert.ok(P('t0').money > cash); assert.equal(game.teamBank, 0);
});

test('rozpakowywanie: we dwóch naraz szybciej; policjant ani ktoś z dala od drzwi nie rozpakuje', () => {
  const c = parked(), { game, advance, M, P, v } = c;
  squadUp(c, 't0', 't1'); // v74
  atRear(c, 't0'); atRear(c, 't1'); game.handle('t0', { t: 'rotex', a: 'unpack' });
  assert.equal(M.un.work.size, 2); advance(4.2); assert.equal(M.un.n, 2);
  atRear(c, 't0'); advance(2); Object.assign(P('t0'), { x: v.x + 7 }); advance(3);
  assert.equal(M.un.n, 2, 'odszedł w połowie'); game.handle('t0', { t: 'rotex', a: 'unpack' }); assert.equal(M.un.work.size, 0);
  atRear(c, 'c0'); assert.equal(M.un.work.size, 0);
});

test('rozpakowywanie: policjant w kółku wstrzymuje, odjazd zaczyna od nowa', () => {
  const c = parked(), { advance, M, v, inside } = c;
  atRear(c, 't0'); advance(4.2); assert.equal(M.un.n, 1);
  atRear(c, 't0'); inside('c0'); advance(6); assert.equal(M.un.n, 1);
  inside('c0', 20); advance(4.2); assert.equal(M.un.n, 2, 'po wygonieniu idzie dalej');
  v.x += 30; advance(0.1); assert.equal(M.un, null); assert.ok(M.pallets.every((p) => p.at !== 'out'));
});

test('przegrana: złapana cała ekipa (jeden z dwóch jeszcze nie) i nagroda dla policjanta', () => {
  const { game, P, M } = parked({ thieves: 3 }), cop = P('c0'), a = cop.money;
  M.crew.add('t1');
  game._arrests.arrest(game, P('t0'), cop); assert.equal(M.state, 'active');
  game._arrests.arrest(game, P('t2'), cop); assert.equal(M.state, 'active', 't2 nie był w ekipie');
  game._arrests.arrest(game, P('t1'), cop); assert.equal(M.state, 'idle');
  assert.ok(cop.money - a >= 15000);
});

test('przegrana: zniszczony dostawczak podczas rozpakowywania', () => {
  const { game, advance, M, v } = parked();
  game._vehicles.damageVehicle(game, v, 10000, 'c0'); advance(0.1);
  assert.equal(M.state, 'idle'); assert.equal(M.un, null);
});
