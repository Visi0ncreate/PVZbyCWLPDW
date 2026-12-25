// v11: port rybacki, misja „Przewóz tajnego towaru”, losowa kryjówka startowa złodziei.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { heightAt, PORT } from '../shared/map.js';
import { VEHICLES, VEHICLE_BY_ID, vehiclesForTeam } from '../shared/vehicles.js';

function atNpc(game, p) {
  const n = game.map.mission.npc;
  p.x = n.x + 1; p.z = n.z; p.y = heightAt(game.map, p.x, p.z);
}
function startMission(ctx, id = 't0') {
  const { game, P } = ctx; const p = P(id);
  atNpc(game, p);
  game.handle(id, { t: 'mission', a: 'start' });
  return game.mission.state === 'active' ? game.vehicles.get(game.mission.vanId) : null;
}
function board(ctx, v, id = 't0') {
  const { game, P } = ctx; const p = P(id);
  p.x = v.x + 1; p.z = v.z; p.y = heightAt(game.map, p.x, p.z);
  game.handle(id, { t: 'enter', id: v.id });
  assert.equal(v.driver, id);
}
// przesuwa bus po trasie do danego ułamka długości (krokami po 15 m, z tickami serwera)
function driveTo(ctx, v, frac) {
  const { game, advance } = ctx, M = game.map.mission;
  const target = M.length * frac;
  for (let s = game.mission.s; ; s += 15) {
    const sc = Math.min(s, target);
    let i = 0; while (i < M.cum.length - 2 && M.cum[i + 1] < sc) i++;
    const t = (sc - M.cum[i]) / (M.cum[i + 1] - M.cum[i]);
    v.x = M.route[i][0] + (M.route[i + 1][0] - M.route[i][0]) * t; v.z = M.route[i][1] + (M.route[i + 1][1] - M.route[i][1]) * t;
    v.speed = 20;
    advance(0.05);
    if (sc >= target) break;
  }
  v.speed = 0;
}

test('port: nabrzeże, kładka nad wodą, hangar i trasa do latarni są na mapie', () => {
  const { game } = makeGame({ thieves: 1, police: 1 });
  const m = game.map;
  assert.ok(Math.abs(heightAt(m, PORT.cx, PORT.cz) - PORT.y) < 0.01, 'plac portu płaski');
  assert.ok(heightAt(m, PORT.pier.x, PORT.pier.z1 - 2) > 1.5, 'kładka jest nad wodą i da się po niej chodzić');
  assert.ok(heightAt(m, PORT.boat.x, PORT.boat.z) < -1, 'kuter stoi na wodzie');
  assert.ok(m.mission.length > 2500, 'trasa prowadzi dookoła przez zachód');
  // trasa przechodzi obok Bazy #2 (zachód) i kończy się przy latarni
  const b2 = m.thiefBases[1];
  assert.ok(m.mission.route.some(([x, z]) => Math.hypot(x - b2.x, z - b2.z) < 160));
  const L = m.pois.lighthouse, d = m.mission.drop;
  assert.ok(Math.hypot(d.x - L.x, d.z - L.z) < 40);
  // bus z misji nie jest w sklepie
  assert.equal(VEHICLES.length, 30); // v59: bez Heist Vana i Lancera, + Wicher; v58: + Taran 4x4 w obu drużynach; v28: + Lancer i Fiesta w policji, Fiesta u złodziei
  assert.ok(!vehiclesForTeam('thieves').some((v) => v.mission));
  assert.equal(VEHICLE_BY_ID.m_van.maxSpeed, 90);
});

test('misja: start tylko dla złodzieja przy rybaku; bus pojawia się w hangarze; jedna misja naraz', () => {
  const ctx = makeGame({ thieves: 2, police: 1 });
  const { game, P } = ctx;
  atNpc(game, P('c0')); game.handle('c0', { t: 'mission', a: 'start' });
  assert.equal(game.mission.state, 'idle');
  game.handle('t0', { t: 'mission', a: 'start' }); // daleko od rybaka
  assert.equal(game.mission.state, 'idle');
  const v = startMission(ctx);
  assert.ok(v && v.def === 'm_van');
  const H = PORT.hangar;
  assert.ok(Math.abs(v.x - H.x) < H.w / 2 && Math.abs(v.z - H.z) < H.d / 2, 'bus stoi w hangarze');
  atNpc(game, P('t1')); game.handle('t1', { t: 'mission', a: 'start' });
  assert.equal([...game.vehicles.values()].filter((q) => q.def === 'm_van').length, 1);
  // policja nie wsiądzie do busa
  const c = P('c0'); c.x = v.x + 1; c.z = v.z; game.handle('c0', { t: 'enter', id: v.id });
  assert.equal(c.vehicleId, null);
});

test('misja: policja dostaje zgłoszenie dopiero po 30% trasy i tylko raz; potem widzi trasę', () => {
  const ctx = makeGame({ thieves: 1, police: 2 });
  const { game, evs } = ctx;
  const v = startMission(ctx); board(ctx, v);
  driveTo(ctx, v, 0.28);
  assert.equal(evs('c0', 'missionAlert').length, 0);
  assert.equal(game.snapshotFor(ctx.P('c0'), game.snapshotCommon()).me.ms.pr, undefined, 'przed zgłoszeniem policja nie zna trasy');
  driveTo(ctx, v, 0.6);
  assert.equal(evs('c0', 'missionAlert').length, 1);
  assert.equal(evs('c1', 'missionAlert').length, 1);
  const ms = game.snapshotFor(ctx.P('c0'), game.snapshotCommon()).me.ms;
  assert.equal(ms.al, 1); assert.ok(ms.pr >= 0.55);
});

test('misja: oddanie busa przy latarni (v19: bez nagrody – dalej łódź i samolot); skrót nie działa; przerwa po porażce', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const { game, advance, P } = ctx;
  const v = startMission(ctx); board(ctx, v);
  // teleport busa prosto do latarni – bez przejechania trasy
  const d = game.map.mission.drop;
  v.x = d.x; v.z = d.z; v.speed = 0; advance(0.1);
  game.handle('t0', { t: 'mission', a: 'deliver' });
  assert.equal(game.mission.stage, 'van');
  assert.ok(game.mission.s < game.map.mission.length * 0.1, 'skok poza trasę nie zwiększa postępu');
  // właściwa jazda
  v.x = game.map.mission.van.x; v.z = game.map.mission.van.z;
  driveTo(ctx, v, 1);
  game.handle('t0', { t: 'mission', a: 'deliver' });
  assert.equal(game.teamBank, 0, 'za sam bus nie ma już nagrody');
  assert.equal(game.mission.state, 'active');
  assert.equal(game.mission.stage, 'sea');
  assert.ok(!game.vehicles.has(v.id), 'bus usunięty po oddaniu');
  assert.equal(P('t0').vehicleId, null);
  assert.equal(game.vehicles.get(game.mission.boatId).def, 'm_boat');
  assert.equal(game.vehicles.get(game.mission.planeId).def, 'm_plane');
  // porzucone łódź i samolot → porażka i przerwa 200 s
  P('t0').x = 0; P('t0').z = 0;
  advance(game.cfg.missionSeaAbandonSec + 1, 0.5);
  assert.equal(game.mission.state, 'idle');
  advance(game.cfg.missionFailSec - 2, 0.5);
  assert.equal(startMission(ctx), null);
  advance(3, 0.5);
  assert.ok(startMission(ctx));
});

test('misja: zniszczony bus = porażka i przerwa', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const { game, advance } = ctx;
  const v = startMission(ctx);
  game._vehicles.damageVehicle(game, v, 9999, 'c0');
  advance(0.1);
  assert.equal(game.mission.state, 'idle');
  assert.equal(game.teamBank, 0);
  assert.ok(game.mission.readyAt > game.now + game.cfg.missionFailSec - 10);
});

test('złodzieje startują w losowych kryjówkach (nie zawsze #1)', () => {
  const { game } = makeGame({ thieves: 8, police: 1 });
  const homes = [...game.players.values()].filter((p) => p.team === 'thieves').map((p) => p.homeBase);
  assert.ok(new Set(homes).size >= 2, `kryjówki: ${homes}`);
  for (const p of game.players.values()) if (p.team === 'thieves') {
    const b = game.map.thiefBases[p.homeBase];
    assert.ok(Math.hypot(p.x - b.spawn.x, p.z - b.spawn.z) < 15, 'gracz stoi w swojej kryjówce');
  }
});
