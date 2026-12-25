// v17: misja „Na kopaninach” – willa Łysego, billboardy w 5 miastach, drabina, wieszanie, cynki, traktor.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame, walk, climbUp, toBoard, fromBoard } from './helpers.js';
import { generateMap, heightAt, townAt, isOnRoad, resolveCircle, slopeAt } from '../shared/map.js';
import { VEHICLE_BY_ID, vehiclesForTeam } from '../shared/vehicles.js';
import { footPoint, topPoint, platY, boardWorld, PLAT_U, PLAT_V1 } from '../shared/lysy.js';
import { stepFoot, stepGround, maxPlausibleSpeed } from '../shared/physics.js';

const map = generateMap();
const LY = map.lysy;

test('mapa: willa w gąszczu Cichej Kniei, błotna droga, billboardy na placach 5 miast', () => {
  assert.ok(LY, 'jest misja Łysego');
  const V = LY.villa;
  assert.equal(townAt(map, V.x, V.z), null);
  assert.ok(map.areas.some((a) => a.kind === 'forest'));
  // w obrębie podwórka nie ma drzew, a gąszcz dookoła jest gęstszy niż zwykły las
  assert.ok(!map.trees.some((t) => Math.abs(t.x - V.x) < V.wx && Math.abs(t.z - V.z) < V.wz), 'podwórko bez drzew');
  const ring = map.trees.filter((t) => { const d = Math.hypot(t.x - V.x, t.z - V.z); return d > 60 && d < 140; }).length;
  assert.ok(ring > 300, `gęsty las wokół willi (${ring} drzew)`);
  // droga błotna wolna od drzew, plakaty na drzewach i tabliczki
  for (let i = 0; i < LY.mud.length - 1; i++) {
    const [ax, az] = LY.mud[i], [bx, bz] = LY.mud[i + 1];
    for (let s = 0; s <= 1; s += 0.1) { const x = ax + (bx - ax) * s, z = az + (bz - az) * s; assert.ok(!resolveCircle(map, x, z, 1.2).hit, `droga przejezdna (${x.toFixed(0)}, ${z.toFixed(0)})`); }
  }
  assert.ok(LY.treePosters.length >= 8 && LY.signs.length >= 5);
  assert.ok(isOnRoad(map, V.x, V.z + 10), 'podjazd utwardzony');
  // billboardy
  assert.deepEqual(LY.boards.map((b) => b.town).sort(), ['Ciche Wzgórza', 'Jastrzębie Miasto', 'Strefa Przemysłowa', 'Słoneczna Dolina', 'Zielone Pola']);
  for (const b of LY.boards) {
    assert.equal(townAt(map, b.x, b.z)?.name, b.town);
    const f = footPoint(b);
    assert.ok(!resolveCircle(map, f.x, f.z, 0.45).hit, `${b.town}: przy drabinie nic nie stoi`);
    assert.ok(!map.buildings.some((q) => Math.abs(q.x - b.x) < q.w / 2 + 5 && Math.abs(q.z - b.z) < q.d / 2 + 5), `${b.town}: plac wolny od budynków`);
  }
});

test('traktor: limitowany, 120 km/h na drodze, 145 w terenie, nie do kupienia w salonie', () => {
  const t = VEHICLE_BY_ID.l_ursus;
  const flat = (road) => { // równe, puste miejsce na drodze albo w polu
    for (let x = -1500; x < 1500; x += 25) for (let z = -1500; z < 1500; z += 25) {
      const s = slopeAt(map, x, z, 2);
      if (heightAt(map, x, z) > 2 && isOnRoad(map, x, z) === road && Math.hypot(s.dx, s.dz) < 0.002 && !resolveCircle(map, x, z, 4).hit) return { x, z };
    }
    throw new Error('brak miejsca');
  };
  for (const id of ['l_ursus', 'l_ursus_p']) { // pełny gaz na płaskim: tyle naprawdę jedzie i tyle przepuszcza serwer
    const d = VEHICLE_BY_ID[id];
    for (const [road, kmh] of [[true, 120], [false, 145]]) {
      const o = flat(road), s = { ...o, yaw: 0, speed: 0 };
      for (let i = 0; i < 60 * 50; i++) { stepGround(s, d, { throttle: 1 }, 1 / 60, map); Object.assign(s, o); }
      assert.ok(Math.abs(s.speed * 3.6 - kmh) < 3, `${id} ${road ? 'droga' : 'ziemia'}: ${s.speed * 3.6}`);
      assert.ok(maxPlausibleSpeed(d) * 3.6 > kmh);
    }
  }
  assert.ok(t.limited && t.price == null);
  assert.ok(!vehiclesForTeam('thieves').some((v) => v.id === 'l_ursus'));
});

test('misja: Łysy → 5 plakatów (10 s, cynki dla policji) → nagroda 20% celu + traktor', () => {
  const ctx = makeGame();
  const { game, P, evs, advance, place } = ctx;
  place('c0', LY.npc.x, LY.npc.z + 1); game.handle('c0', { t: 'lysy', a: 'accept' });
  assert.equal(game.lysy.state, 'idle', 'policja nie przyjmie zlecenia');
  // wieszanie bez zlecenia – nie
  climbUp(ctx, 't1', LY.boards[0]);
  game.handle('t1', { t: 'lysy', a: 'hang' });
  assert.equal(game.lysy.hangs.size, 0);
  place('t0', LY.npc.x, LY.npc.z + 1); game.handle('t0', { t: 'lysy', a: 'accept' });
  assert.equal(game.lysy.state, 'active');
  const bank0 = game.teamBank;
  for (const b of LY.boards) {
    const alerts0 = evs('c0', 'missionAlert').length;
    // wjazd do miasta = cynk (raz)
    place('t0', b.x + b.fx * 12, b.z + b.fz * 12); advance(0.1);
    assert.equal(evs('c0', 'missionAlert').length, alerts0 + 1, `${b.town}: cynk po wjeździe`);
    advance(0.5);
    assert.equal(evs('c0', 'missionAlert').length, alerts0 + 1, 'tylko raz');
    climbUp(ctx, 't0', b);
    game.handle('t0', { t: 'lysy', a: 'hang' });
    assert.equal(evs('c0', 'missionAlert').length, alerts0 + 2, `${b.town}: cynk przy wieszaniu`);
    advance(game.cfg.lysyHangSec - 1);
    assert.ok(!game.lysy.posted[b.i], 'jeszcze wisi niecały');
    advance(1.2);
    assert.ok(game.lysy.posted[b.i], `${b.town}: plakat wisi`);
    // zejście po drabinie
    const t = topPoint(b); P('t0').x = t.x; P('t0').z = t.z;
    walk(ctx, 't0', { x: t.x, y: platY(b), z: t.z, perch: b }, fromBoard(b), 2.5);
    assert.equal(P('t0').perch, null);
    assert.ok(Math.abs(P('t0').y - heightAt(game.map, P('t0').x, P('t0').z)) < 0.01, 'na ziemi');
  }
  assert.equal(game.lysy.state, 'return');
  place('t0', LY.npc.x, LY.npc.z + 1); game.handle('t0', { t: 'lysy', a: 'accept' });
  assert.equal(game.lysy.state, 'done');
  assert.equal(game.teamBank - bank0, 20000);
  assert.ok(P('t0').garage.has('l_ursus'), 'traktor w garażu');
  const tr = [...game.vehicles.values()].find((v) => v.def === 'l_ursus');
  assert.ok(tr && tr.owner === 't0' && Math.hypot(tr.x - LY.tractor.x, tr.z - LY.tractor.z) < 1, 'traktor stoi przed willą');
});

test('policja zrywa plakat, przerwane wieszanie, spadnięcie z pomostu po powaleniu', () => {
  const ctx = makeGame();
  const { game, P, advance, place } = ctx;
  place('t0', LY.npc.x, LY.npc.z + 1); game.handle('t0', { t: 'lysy', a: 'accept' });
  const b = LY.boards[1];
  climbUp(ctx, 't0', b);
  game.handle('t0', { t: 'lysy', a: 'hang' }); advance(3);
  // zejście w trakcie = przerwanie
  Object.assign(P('t0'), { hp: 0, state: 'downed', downedAt: game.now }); advance(0.1);
  assert.equal(P('t0').perch, null, 'powalony spada z pomostu');
  assert.equal(game.lysy.hangs.size, 0, 'wieszanie przerwane');
  assert.ok(!game.lysy.posted[b.i]);
  P('t0').state = 'alive'; P('t0').hp = 100;
  climbUp(ctx, 't0', b); game.handle('t0', { t: 'lysy', a: 'hang' }); advance(game.cfg.lysyHangSec + 0.2);
  assert.ok(game.lysy.posted[b.i]);
  climbUp(ctx, 'c0', b);
  game.handle('c0', { t: 'lysy', a: 'hang' }); advance(game.cfg.lysyTearSec + 0.2);
  assert.ok(!game.lysy.posted[b.i], 'policjant zerwał plakat');
});

test('pomost: ruch tylko po pomoście (fizyka i serwer)', () => {
  const b = LY.boards[2];
  const m = boardWorld(b, 0, 0.9), s = { x: m.x, z: m.z, y: platY(b), perch: b };
  for (let i = 0; i < 60; i++) stepFoot(s, { f: 1, r: 1, yaw: Math.atan2(b.fx, b.fz) }, 0.05, map); // pod prąd: w stronę widza i w bok
  const lu = (s.x - b.x) * b.tx + (s.z - b.z) * b.tz, lv = (s.x - b.x) * b.fx + (s.z - b.z) * b.fz;
  assert.ok(Math.abs(lu) <= PLAT_U && lv <= PLAT_V1, 'nie schodzi z pomostu');
  assert.equal(s.y, platY(b));
});

test('drabina: w dół i w górę tyłem, zeskok, bez oszustw (v42)', () => {
  const ctx = makeGame(), { game, P, place } = ctx, b = LY.boards[0];
  // samo stanie albo przejście obok nie wciąga na drabinę
  const f = footPoint(b), s = { x: f.x, y: heightAt(map, f.x, f.z), z: f.z };
  stepFoot(s, { f: 0, r: 0, yaw: 0 }, 0.05, map); assert.ok(!s.ladder);
  stepFoot(s, fromBoard(b), 0.05, map); assert.ok(!s.ladder);
  place('t0', f.x, f.z);
  Object.assign(s, { x: f.x, z: f.z, vx: 0, vz: 0 });
  walk(ctx, 't0', s, toBoard(b), 0.8);
  assert.ok(P('t0').climb && P('t0').y > b.y + 1 && P('t0').y < platY(b), 'w połowie drabiny');
  walk(ctx, 't0', s, { f: 0, r: 0, yaw: 0 }, 0.5); assert.ok(s.ladder && P('t0').climb, 'puszczone klawisze – wisi w miejscu');
  walk(ctx, 't0', s, { ...toBoard(b), f: 0, jump: true }, 0.05); walk(ctx, 't0', s, { f: 0, r: 0, yaw: 0 }, 1.5);
  assert.ok(!P('t0').climb && P('t0').state === 'alive' && Math.abs(P('t0').y - b.y) < 0.3, 'zeskok: cały i na ziemi');
  // klient nie przeniesie się od razu na pomost ani na daleki billboard
  place('t0', f.x, f.z); let q = P('t0').tpSeq;
  game.handle('t0', { t: 'st', seq: q, x: topPoint(b).x, y: platY(b), z: topPoint(b).z, yaw: 0, pc: b.i });
  assert.equal(P('t0').perch ?? null, null); assert.equal(P('t0').tpSeq, q + 1);
  q++; const c = LY.boards[1];
  game.handle('t0', { t: 'st', seq: q, x: c.x, y: c.y + 1, z: c.z, yaw: 0, ld: c.i });
  assert.ok(!P('t0').climb); assert.equal(P('t0').tpSeq, q + 1);
});
