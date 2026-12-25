// v19: Ślusarz (dawny rybak), wieżowce w Jaśle, łódź przy latarni, samolot z pasa na morzu,
// lądowanie na dachu wieżowca (35% celu + paralotnia), rozbicie = wybuch i odrodzenie w losowej kryjówce.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame, squadUp } from './helpers.js';
import { heightAt, deckAt, generateMap, SEA_RUNWAY } from '../shared/map.js';
import { VEHICLE_BY_ID } from '../shared/vehicles.js';
import { stepPlane, stepBoat, stepFoot, PLANE_CRASH } from '../shared/physics.js';

const map = generateMap();
const PLANE = VEHICLE_BY_ID.m_plane, BOAT = VEHICLE_BY_ID.m_boat;

test('mapa: dwa najwyższe wieżowce w Jastrzębim Mieście z dachami do lądowania, pomost przy latarni, pas startowy na morzu', () => {
  const jaslo = map.towns.find((t) => t.name === 'Jastrzębie Miasto');
  assert.equal(map.towers.length, 2);
  const others = map.buildings.filter((b) => b.kind !== 'tower').map((b) => b.h);
  for (const t of map.towers) {
    const b = map.buildings[t.buildingId];
    assert.equal(b.townId, jaslo.id, `${t.name} stoi w Jastrzębim Mieście`);
    assert.ok(b.h > Math.max(...others) * 2, `${t.name} (${b.h} m) jest dużo wyższa od reszty`);
    assert.ok(b.w >= 30 && b.d >= 30, 'duża podstawa');
    assert.equal(heightAt(map, t.x, t.z), t.y, 'dach to podłoże (deck)');
    assert.equal(deckAt(map, t.x, t.z).kind, 'roof');
    assert.ok(heightAt(map, t.x + t.s / 2 + 3, t.z) < t.y - 50, 'obok wieży jest ulica, nie dach');
  }
  const R = SEA_RUNWAY;
  assert.equal(heightAt(map, (R.x0 + R.x1) / 2, R.z), R.y);
  assert.ok(heightAt(map, (R.x0 + R.x1) / 2, R.z + R.w) < -5, 'wokół pasa jest morze');
  assert.ok(R.x1 - R.x0 >= 400, 'pas jest długi');
  const M = map.mission;
  assert.equal(M.name, 'Robota dla Rybaka');
  assert.ok(heightAt(map, M.boat.x, M.boat.z) < -1.5, 'łódź na wodzie');
  assert.ok(heightAt(map, M.jetty.x, M.jetty.head.z) > 1, 'po pomoście da się chodzić');
  assert.ok(Math.hypot(M.boat.x - map.pois.lighthouse.x, M.boat.z - map.pois.lighthouse.z) < 120, 'łódź przy latarni');
  assert.equal(deckAt(map, M.plane.x, M.plane.z).kind, 'runway');
});

test('fizyka: łódź pływa tylko po wodzie; samolot startuje z pasa dopiero po rozpędzeniu', () => {
  const M = map.mission;
  // łódź płynie na południe, na wysepkę – staje na brzegu
  const b = { x: M.boat.x + 30, z: M.boat.z - 40, y: 0, yaw: Math.PI, speed: 0 };
  for (let i = 0; i < 600; i++) stepBoat(b, BOAT, { throttle: 1 }, 0.05, map);
  assert.ok(heightAt(map, b.x, b.z) < -0.5, 'łódź nie wjechała na ląd');
  // samolot na pasie: bez gazu nie wzlatuje, z gazem i Spacją – tak
  const s = { x: M.plane.x, z: M.plane.z, y: M.plane.y, yaw: M.plane.yaw, speed: 0 };
  for (let i = 0; i < 20; i++) stepPlane(s, PLANE, { throttle: 0, up: 1 }, 0.05, map);
  assert.equal(s.y, M.plane.y);
  let crashed = false;
  for (let i = 0; i < 400; i++) if (stepPlane(s, PLANE, { throttle: 1, up: 1 }, 0.05, map) === PLANE_CRASH) crashed = true;
  assert.ok(!crashed, 'start bez rozbicia');
  assert.ok(s.y > M.plane.y + 30, `samolot wzleciał (${s.y.toFixed(1)} m)`);
});

test('fizyka: uderzenie samolotu w wieżowiec = rozbicie; łagodne przyziemienie na dachu = lądowanie', () => {
  const t = map.towers[0];
  // lot na ścianę wieży poniżej dachu
  const a = { x: t.x, z: t.z - 120, y: t.y - 30, yaw: 0, speed: 40, vy: 0 };
  let hit = 0;
  for (let i = 0; i < 200 && !hit; i++) hit = stepPlane(a, PLANE, { throttle: 0.5 }, 0.05, map);
  assert.equal(hit, PLANE_CRASH);
  assert.ok(a.crashed);
  // lądowanie: nad dachem, powoli opada i hamuje
  const s = { x: t.x, z: t.z - t.s / 2 + 2, y: t.y + 1.2, yaw: 0, speed: 19, vy: -1 };
  let crash = false;
  for (let i = 0; i < 120; i++) if (stepPlane(s, PLANE, { throttle: -1 }, 0.05, map) === PLANE_CRASH) crash = true;
  assert.ok(!crash, 'miękkie lądowanie');
  assert.equal(s.y, t.y);
  assert.ok(s.speed < 0.5 && deckAt(map, s.x, s.z)?.kind === 'roof', 'stoi na dachu');
  // twarde przyziemienie (spadanie > 4.5 m/s) = rozbicie
  const h = { x: t.x, z: t.z, y: t.y + 3, yaw: 0, speed: 25, vy: -9 };
  let hard = 0;
  for (let i = 0; i < 40 && !hard; i++) hard = stepPlane(h, PLANE, { throttle: 0, up: -1 }, 0.05, map);
  assert.equal(hard, PLANE_CRASH);
});

test('fizyka: z dachu schodzi się tylko z paralotnią – leci powoli w dół i ląduje (v20: bez niej – spada)', () => {
  const t = map.towers[1];
  const edge = { x: t.x, z: t.z + t.s / 2 - 0.6, y: t.y, yaw: 0, vx: 0, vz: 0 };
  const fall = { ...edge };
  for (let i = 0; i < 400 && !fall.landed; i++) stepFoot(fall, { f: 1, r: 0, yaw: 0 }, 0.05, map);
  assert.ok(fall.landed && fall.fellH > 50, `v20: bez paralotni spada z dachu (${fall.fellH})`);
  const g = { ...edge, canGlide: true };
  for (let i = 0; i < 10; i++) stepFoot(g, { f: 1, r: 0, yaw: 0 }, 0.05, map);
  assert.ok(g.glide, 'paralotnia się otworzyła');
  let n = 0;
  while (g.glide && n++ < 4000) stepFoot(g, { f: 0, r: 0, yaw: 0 }, 0.05, map);
  assert.ok(!g.glide, 'wylądował');
  assert.ok(n * 0.05 > (t.y - 10) / 3.2, 'lot trwał – opadanie jest powolne');
  assert.ok(Math.abs(g.y - heightAt(map, g.x, g.z)) < 0.01, 'stoi na ziemi');
});

// ---------------------------------------------------------------- serwer
function startAndDeliver(ctx) {
  const { game, P, advance } = ctx, M = game.map.mission, p = P('t0');
  p.x = M.npc.x + 1; p.z = M.npc.z; p.y = heightAt(game.map, p.x, p.z);
  game.handle('t0', { t: 'mission', a: 'start' });
  // skrót testowy: trasa przejechana, bus na znaczniku
  const van = game.vehicles.get(game.mission.vanId);
  p.x = van.x + 1; p.z = van.z; game.handle('t0', { t: 'enter', id: van.id });
  van.x = M.drop.x; van.z = M.drop.z; van.speed = 0; game.mission.s = M.length;
  game.handle('t0', { t: 'mission', a: 'deliver' });
  advance(0.1);
  assert.equal(game.mission.stage, 'sea');
  return { boat: game.vehicles.get(game.mission.boatId), plane: game.vehicles.get(game.mission.planeId) };
}
function swing(ctx, id, v) {
  const { game, P, advance } = ctx, p = P(id);
  p.cur = 'crowbar';
  const ox = p.x, oy = p.y + 1.4, oz = p.z;
  const dx = v.x - ox, dy = v.y + 1 - oy, dz = v.z - oz, l = Math.hypot(dx, dy, dz);
  game.handle(id, { t: 'shoot', ox, oy, oz, dx: dx / l, dy: dy / l, dz: dz / l });
  advance(0.75);
}
const stand = (ctx, id, x, z) => { const p = ctx.P(id); p.x = x; p.z = z; p.y = heightAt(ctx.game.map, x, z); return p; };

test('misja: łódź – kłódka na 3 uderzenia łomem; z łodzi wysiada się na pas startowy', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const { game, P } = ctx;
  const { boat } = startAndDeliver(ctx);
  const J = game.map.mission.jetty;
  stand(ctx, 't0', boat.x, J.head.z - J.head.d / 2 + 0.4);
  game.handle('t0', { t: 'exit' });
  game.handle('t0', { t: 'enter', id: boat.id });
  assert.equal(P('t0').vehicleId, null, 'zamknięta łódź');
  swing(ctx, 't0', boat); swing(ctx, 't0', boat);
  assert.ok(boat.locked, 'po 2 uderzeniach jeszcze zamknięta');
  swing(ctx, 't0', boat);
  assert.ok(!boat.locked, 'po 3 uderzeniach otwarta');
  game.handle('t0', { t: 'enter', id: boat.id });
  assert.equal(P('t0').vehicleId, boat.id);
  // na środku morza nie da się wysiąść
  boat.x = 600; boat.z = -1000; game.handle('t0', { t: 'exit' });
  assert.equal(P('t0').vehicleId, boat.id);
  // przy pasie startowym – wysiada na pas
  const R = SEA_RUNWAY;
  boat.x = 100; boat.z = R.z + R.w / 2 + 4; P('t0').x = boat.x; P('t0').z = boat.z;
  game.handle('t0', { t: 'exit' });
  const p = P('t0');
  assert.equal(p.vehicleId, null);
  assert.equal(deckAt(game.map, p.x, p.z)?.kind, 'runway');
  assert.equal(p.y, R.y);
  // v30: stanowisko cumowania – łódź cumuje, a gracz stoi na pasie obok samolotu
  const D = game.map.mission.dock;
  assert.ok(heightAt(game.map, D.x, D.z) < -1.5, 'stanowisko na głębokiej wodzie');
  p.vehicleId = boat.id; p.seat = 0; boat.occupants[0] = p.id; boat.driver = p.id;
  boat.x = D.x + D.r - 1; boat.z = D.z + 2;
  game.handle('t0', { t: 'exit' });
  assert.equal(p.vehicleId, null);
  assert.deepEqual([p.x, p.y, p.z], [D.out.x, R.y, D.out.z]);
  assert.deepEqual([boat.x, boat.z], [D.x, D.z]);
  assert.equal(deckAt(game.map, p.x, p.z)?.kind, 'runway');
});

test('misja: samolot – 10 uderzeń łomem, zgłoszenie dla policji, lądowanie na wieżowcu = 35% celu + paralotnia', () => {
  const ctx = makeGame({ thieves: 2, police: 1 });
  const { game, P, evs, advance } = ctx;
  const { plane } = startAndDeliver(ctx);
  squadUp(ctx, 't0', 't1'); // v74
  stand(ctx, 't0', plane.x - 5.5, plane.z);
  for (let i = 0; i < 9; i++) swing(ctx, 't0', plane);
  assert.ok(plane.locked);
  assert.equal(evs('c0', 'missionAlert').length, 0);
  swing(ctx, 't0', plane);
  assert.ok(!plane.locked);
  assert.equal(game.mission.stage, 'plane');
  assert.equal(evs('c0', 'missionAlert').length, 1, 'policja wie o kradzieży samolotu');
  assert.equal(game.snapshotFor(P('c0'), game.snapshotCommon()).me.ms.pid, plane.id, 'policja widzi samolot');
  game.handle('t0', { t: 'enter', id: plane.id });
  stand(ctx, 't1', plane.x - 5.5, plane.z); game.handle('t1', { t: 'enter', id: plane.id });
  assert.equal(plane.driver, 't0');
  // lot (pozycje od klienta): najpierw postój na NIŻSZEJ Wieży Wschodniej – nie liczy się
  const send = (x, y, z, speed) => { advance(0.2); game.handle('t0', { t: 'st', seq: P('t0').tpSeq, x, y, z, yaw: 0, speed }); };
  const low = game.map.towers[1];
  assert.equal(game.map.mission.target, 0, 'cel = wyższa wieża');
  assert.ok(game.map.towers[0].h > low.h);
  plane.x = low.x; plane.z = low.z - 5; P('t0').x = plane.x; P('t0').z = plane.z; P('t0').y = low.y + 20; plane.y = low.y + 20;
  send(low.x, low.y + 10, low.z - 3, 20);
  send(low.x, low.y, low.z, 0);
  advance(0.1);
  assert.equal(game.mission.state, 'active', 'niższa wieża nie daje nagrody');
  assert.ok(evs('t0', 'warn').some((e) => /niższy wieżowiec/.test(e.text)), 'podpowiedź: leć na wyższą');
  // a teraz Wieża Zachodnia (wyższa)
  const t = game.map.towers[0];
  game.teleport(P('t0'), t.x, t.y + 20, t.z - 38, 0); plane.x = t.x; plane.z = t.z - 38; plane.y = t.y + 20;
  const crew = plane.occupants.filter(Boolean).map((id) => P(id)), m0 = crew.map((q) => q.money);
  advance(0.1);
  assert.equal(game.mission.state, 'active', 'obok wieży jeszcze nic');
  send(t.x, t.y + 10, t.z - 25, 60);
  // v30: sam przelot nad dachem (60 m/s, 10 m wyżej) wystarcza – samolot parkuje automatycznie
  advance(0.1);
  assert.equal(game.mission.state, 'idle');
  // v24: 35% celu jako gotówka załogi (po równo), sejf bez zmian
  assert.equal(game.teamBank, 0);
  assert.equal(crew.reduce((a, q, i) => a + q.money - m0[i], 0), Math.round(game.cfg.lootThreshold * 0.35));
  for (const [i, q] of crew.entries()) assert.equal(q.money - m0[i], Math.floor(35000 / crew.length));
  assert.ok(!game.vehicles.has(plane.id));
  for (const id of ['t0', 't1']) {
    const p = P(id);
    assert.ok(p.inv.some((e) => e && e.id === 'paraglider'), `${id}: paralotnia w ekwipunku`);
    assert.equal(deckAt(game.map, p.x, p.z)?.kind, 'roof', `${id}: stoi na dachu`);
    assert.equal(p.y, t.y);
  }
  assert.equal(evs('t0', 'missionDone').length, 1);
});

test('misja: rozbicie samolotu – wybuch, złodziej ginie i odradza się w kryjówce, misja bez nagrody', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const { game, P, advance } = ctx;
  const { plane } = startAndDeliver(ctx);
  plane.locked = false; game.mission.stage = 'plane';
  stand(ctx, 't0', plane.x - 5, plane.z); game.handle('t0', { t: 'enter', id: plane.id });
  const p = P('t0'); p.money = 4000;
  game.handle('t0', { t: 'crash', impact: PLANE_CRASH });
  advance(0.1);
  assert.ok(!game.vehicles.has(plane.id), 'samolot wybuchł');
  assert.equal(p.vehicleId, null);
  assert.equal(p.state, 'alive'); assert.equal(p.hp, game.cfg.playerHp);
  assert.ok(game.map.thiefBases.some((b) => Math.hypot(p.x - b.spawn.x, p.z - b.spawn.z) < 10), 'odrodzony w kryjówce');
  assert.equal(p.money, 4000, 'gotówka nie przepada (to nie policja)');
  assert.equal(game.mission.state, 'idle');
  assert.equal(game.teamBank, 0, 'bez odszkodowania (planeCrashShare = 0)');
});

test('dach: bez paralotni nie ma zejścia (v20); serwer nie pozwala „wznosić się” na paralotni', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const { game, P, advance } = ctx;
  const t = game.map.towers[0];
  const p = stand(ctx, 't0', t.x, t.z);
  assert.equal(p.y, t.y);
  game.handle('t0', { t: 'mission', a: 'roofExit' });
  assert.equal(p.y, t.y, 'v20: klatki schodowej już nie ma');
  // paralotnia: wysokość od klienta tylko w dół
  game._inventory.addItem(p, 'paraglider', 1);
  const q = stand(ctx, 't0', t.x + t.s / 2 + 3, t.z);
  q.y = 60; advance(0.1);
  game.handle('t0', { t: 'st', seq: q.tpSeq, x: q.x + 1, y: 90, z: q.z, yaw: 0, speed: 9, gl: 1 });
  assert.ok(q.y <= 60.5, `nie wzlatuje (${q.y})`);
  assert.equal(q.glide, true);
});

test('misja: pilot wysiadł na dachu, zanim samolot się zatrzymał – nagroda i tak jest', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const { game, P, advance } = ctx;
  const { plane } = startAndDeliver(ctx);
  plane.locked = false; game.mission.stage = 'plane';
  stand(ctx, 't0', plane.x - 5, plane.z); game.handle('t0', { t: 'enter', id: plane.id });
  const t = game.map.towers[game.map.mission.target];
  const p = P('t0');
  game.teleport(p, t.x, t.y, t.z, 0); plane.x = t.x; plane.z = t.z; plane.y = t.y; plane.speed = 6; p.speed = 6;
  const money0 = p.money;
  // v30: wysiada przed tickiem serwera (z kierowcą w środku samolot zaparkowałby sam)
  game.handle('t0', { t: 'exit' });
  advance(0.2);
  assert.equal(game.mission.state, 'idle');
  assert.equal(p.money - money0, 35000, 'v24: gotówka dla pilota');
  assert.ok(p.inv.some((e) => e && e.id === 'paraglider'), 'paralotnia dla pilota, który już wysiadł');
});
