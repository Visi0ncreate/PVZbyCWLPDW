// v17: misja „Na kopaninach” – willa Łysego, billboardy w 5 miastach, drabina, wieszanie, cynki, traktor.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { generateMap, heightAt, townAt, isOnRoad, resolveCircle } from '../shared/map.js';
import { VEHICLE_BY_ID, vehiclesForTeam } from '../shared/vehicles.js';
import { footPoint, topPoint, platY, boardWorld, CLIMB_SEC, PLAT_U, PLAT_V1 } from '../shared/lysy.js';
import { stepFoot } from '../shared/physics.js';

const map = generateMap();
const LY = map.lysy;

test('mapa: willa w gąszczu Kopanin, błotna droga, billboardy na placach 5 miast', () => {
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
  assert.deepEqual(LY.boards.map((b) => b.town).sort(), ['Gamrat', 'Jasło', 'Skołyszyn', 'Szerzyny', 'Święcany']);
  for (const b of LY.boards) {
    assert.equal(townAt(map, b.x, b.z)?.name, b.town);
    const f = footPoint(b);
    assert.ok(!resolveCircle(map, f.x, f.z, 0.45).hit, `${b.town}: przy drabinie nic nie stoi`);
    assert.ok(!map.buildings.some((q) => Math.abs(q.x - b.x) < q.w / 2 + 5 && Math.abs(q.z - b.z) < q.d / 2 + 5), `${b.town}: plac wolny od budynków`);
  }
});

test('traktor: limitowany, 140 km/h (teren 130), nie do kupienia w salonie', () => {
  const t = VEHICLE_BY_ID.l_ursus;
  assert.equal(t.maxSpeed, 140);
  assert.equal(Math.round(t.maxSpeed * t.offroad), 130);
  assert.ok(t.limited && t.price == null);
  assert.ok(!vehiclesForTeam('thieves').some((v) => v.id === 'l_ursus'));
});

function climbUp(ctx, pid, b) {
  const { game, place, advance, P } = ctx;
  const f = footPoint(b); place(pid, f.x, f.z);
  game.handle(pid, { t: 'lysy', a: 'climb' });
  assert.ok(P(pid).climb, 'wchodzi po drabinie');
  advance(CLIMB_SEC + 0.1);
  assert.equal(P(pid).perch, b.i, 'stoi na pomoście');
  assert.ok(Math.abs(P(pid).y - platY(b)) < 0.01);
  // przejdź pod środek plakatu (ruch klienta)
  const p = P(pid), c = boardWorld(b, 0, 0.9);
  for (let k = 0; k < 20; k++) { game.clock.t += 0.05; game.handle(pid, { t: 'st', seq: p.tpSeq, x: p.x + (c.x - p.x) * 0.3, y: p.y, z: p.z + (c.z - p.z) * 0.3, yaw: 0 }); }
}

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
    game.handle('t0', { t: 'lysy', a: 'climb' }); advance(CLIMB_SEC + 0.1);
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
  const s = { x: topPoint(b).x, z: topPoint(b).z, y: platY(b), perch: b };
  for (let i = 0; i < 60; i++) stepFoot(s, { f: 1, r: 1, yaw: Math.atan2(b.fx, b.fz) }, 0.05, map); // pod prąd: w stronę widza i w bok
  const lu = (s.x - b.x) * b.tx + (s.z - b.z) * b.tz, lv = (s.x - b.x) * b.fx + (s.z - b.z) * b.fz;
  assert.ok(Math.abs(lu) <= PLAT_U && lv <= PLAT_V1, 'nie schodzi z pomostu');
  assert.equal(s.y, platY(b));
});
