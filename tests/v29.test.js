// v29: misja „Dostawa z Rotexu” zamiast napadu na Rotex.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { generateMap, heightAt, resolveCircle, townAt } from '../shared/map.js';
import { guardPose, guardSees, rearPoint, PALLETS, PALLET_SPEED, palletSpots } from '../shared/rotex.js';
import { stepFoot, FOOT_SPEED } from '../shared/physics.js';

const map = generateMap();
const R = map.rotex, SPOTS = palletSpots(R, 1);

// gracz w konkretnym miejscu i na konkretnej wysokości (piwnica jest pod terenem)
function put(game, pid, x, y, z, yaw = 0) { const p = game.players.get(pid); Object.assign(p, { x, y, z, yaw }); return p; }
const quiet = { rotexDetectSec: 1e9 }; // ochroniarz „ślepy” – test drogi bez alarmu

test('mapa: Cichy Sklep nie jest celem napadu, ma piwnicę pod sklepem i zaplecze', () => {
  assert.ok(!map.targets.some((t) => t.name === 'Cichy Sklep'));
  const P = SPOTS[0];
  assert.equal(heightAt(map, P.x, P.z, R.cy + 0.1), R.cy, 'w piwnicy podłoga piwnicy');
  assert.equal(heightAt(map, P.x, P.z, R.y), R.y, 'w sklepie posadzka sklepu');
  assert.equal(heightAt(map, P.x, P.z), R.y, 'bez podpowiedzi – teren');
  for (const [k, s] of Object.entries({ stairsTop: R.stairsTop, stairsBottom: R.stairsBottom, liftTop: R.liftTop, liftBottom: R.liftBottom, fneg: R.fneg }))
    assert.equal(resolveCircle(map, s.x, s.z, 0.45, s.y + 0.5).hit, false, `${k} w ścianie`);
  SPOTS.forEach((q, i) => assert.equal(resolveCircle(map, q.x, q.z, 0.45, q.y + 0.5).hit, false, `paleta ${i}`));
  // kolizje sklepu nie blokują piwnicy i odwrotnie
  assert.equal(resolveCircle(map, R.b.x - 3, R.b.z + 1.6, 0.45, R.cy + 0.5).hit, false, 'regał sklepu nie blokuje piwnicy');
  assert.equal(resolveCircle(map, R.b.x - 3, R.b.z, 0.45, R.y + 0.5).hit, false, 'regał piwnicy nie blokuje sklepu');
  assert.equal(resolveCircle(map, R.b.x - 3, R.b.z, 0.45, R.cy + 0.5).hit, true, 'regał w piwnicy');
});

test('mapa: ochroniarz cały czas w piwnicy, widoczny, nie wchodzi w ściany', () => {
  let store = 0, cellar = 0;
  for (let t = 0; t < R.guard.period; t += 0.25) {
    const p = guardPose(R, t);
    assert.ok(!p.hidden, `t=${t}`);
    if (p.l) cellar++; else store++;
    assert.equal(resolveCircle(map, p.x, p.z, 0.35, p.y + 0.5).hit, false, `t=${t}`);
  }
  assert.ok(store === 0 && cellar > 100, `${store} / ${cellar}`);
});

test('mapa: trasa dostawy biegnie przez Zielone Pola i kończy się u Kierownika Sprzedaży w Strefie Przemysłowej', () => {
  const pts = R.route.route;
  assert.ok(pts.some(([x, z]) => townAt(map, x, z)?.name === 'Zielone Pola'));
  assert.equal(townAt(map, R.drop.x, R.drop.z)?.name, 'Strefa Przemysłowa');
  const end = pts[pts.length - 1];
  assert.ok(Math.hypot(end[0] - R.drop.x, end[1] - R.drop.z) < 1);
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 3);
    for (let k = 0; k <= n; k++) { const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n; assert.equal(resolveCircle(map, x, z, 1.2).hit, false, `trasa w budynku ${x.toFixed(0)},${z.toFixed(0)}`); }
  }
});

test('ochroniarz: widzi w stożku latarki, nie widzi za regałem ani na innym piętrze, kucanie skraca zasięg', () => {
  const pose = { x: 0, y: 0, z: 0, yaw: 0 }; // patrzy na +z
  assert.ok(guardSees(pose, 0, 0, 8, false, []) > 0);
  assert.equal(guardSees(pose, 0, 0, 8, true, []), -1, 'na kucaka z 8 m nie widzi');
  assert.equal(guardSees(pose, 0, 0, -6, false, []), -1, 'za plecami');
  assert.ok(guardSees(pose, 0, 0, -1, false, []) > 0, 'tuż za plecami słyszy');
  assert.equal(guardSees(pose, 0, -4, 6, false, []), -1, 'inny poziom');
  const rack = { minX: -2, maxX: 2, minZ: 3, maxZ: 3.8, y0: 0, h: 2.6 };
  assert.equal(guardSees(pose, 0, 0, 6, false, [rack]), -1, 'za regałem');
  const counter = { minX: -2, maxX: 2, minZ: 3, maxZ: 3.8, y0: 0, h: 1.05 };
  assert.ok(guardSees(pose, 0, 0, 5, false, [counter]) > 0, 'nad ladą widać stojącego');
  assert.equal(guardSees(pose, 0, 0, 5, true, [counter]), -1, 'za ladą na kucaka nie');
});

test('wózek paletowy: wolniej, bez skoku i kucania', () => {
  const s = { x: R.liftBottom.x - 1, y: R.cy, z: R.liftBottom.z + 2, pallet: true };
  for (let i = 0; i < 40; i++) stepFoot(s, { f: 1, r: 0, yaw: Math.PI / 2, sprint: true, jump: i === 0, crouch: true }, 0.05, map);
  assert.ok(s.speed <= PALLET_SPEED + 0.01 && s.speed < FOOT_SPEED, `${s.speed}`);
  assert.equal(s.jh || 0, 0); assert.equal(s.crouch, false);
});

function loadAll(ctx, pid = 't0') {
  const { game, advance, P } = ctx;
  for (let i = 0; i < PALLETS; i++) {
    const q = game.rotex.pallets[i];
    put(game, pid, q.x, R.cy, q.z + (q.z < R.b.z ? 1.2 : -1.2));
    game.handle(pid, { t: 'rotex', a: 'grab', i });
    assert.equal(P(pid).pallet, i, `paleta ${i}`);
    put(game, pid, R.liftBottom.x, R.cy, R.liftBottom.z);
    game.handle(pid, { t: 'rotex', a: 'lift' });
    assert.ok(Math.abs(P(pid).y - R.y) < 0.01, 'winda wywozi na rampę');
    const v = game.vehicles.get(game.rotex.vanId), r = rearPoint(v);
    put(game, pid, r.x, R.y, r.z);
    game.handle(pid, { t: 'rotex', a: 'load' });
    assert.equal(P(pid).pallet, null);
    assert.equal(game.rotex.loaded, i + 1);
    put(game, pid, R.liftTop.x, R.y, R.liftTop.z);
    game.handle(pid, { t: 'rotex', a: 'lift' });
    advance(0.1);
  }
}

// v37: w Gamracie złodziej wysiada i rozpakowuje palety przy tylnych drzwiach
function unpackAll({ game, advance, P }) {
  const v = game.vehicles.get(game.rotex.vanId), r = rearPoint(v);
  game._vehicles.exit(game, P('t0'), true);
  put(game, 't0', r.x, v.y, r.z);
  for (let i = 0; i < PALLETS; i++) { game.handle('t0', { t: 'rotex', a: 'unpack' }); advance(game.cfg.rotexUnpackSec + 0.2); }
}

test('dostawa: zlecenie od właściciela sklepu, piwnica, 10 palet windą do dostawczaka, przez Zielone Pola do Kierownika Sprzedaży – cicho = +50%', () => {
  const ctx = makeGame({ config: quiet });
  const { game, advance, evs, P } = ctx;
  const v0 = game.vehicles.get(game.rotex.vanId);
  assert.ok(v0 && v0.locked, 'dostawczak zamknięty przed zleceniem');
  // policja nie dostaje zlecenia, złodziej tak
  put(game, 'c0', R.fneg.x + 1, R.y, R.fneg.z); game.handle('c0', { t: 'rotex', a: 'accept' });
  assert.equal(game.rotex.state, 'idle');
  // drzwi do piwnicy zamknięte przed zleceniem
  put(game, 't0', R.stairsTop.x, R.y, R.stairsTop.z); game.handle('t0', { t: 'rotex', a: 'stairs' });
  assert.ok(Math.abs(P('t0').y - R.y) < 0.01, 'zamknięte');
  put(game, 't0', R.fneg.x + 1, R.y, R.fneg.z); game.handle('t0', { t: 'rotex', a: 'accept' });
  assert.equal(game.rotex.state, 'active');
  assert.equal(v0.locked, false);
  // schodami do piwnicy
  put(game, 't0', R.stairsTop.x, R.y, R.stairsTop.z); game.handle('t0', { t: 'rotex', a: 'stairs' });
  assert.ok(Math.abs(P('t0').y - R.cy) < 0.01, 'w piwnicy');
  // z paletą po schodach się nie da, broni też nie
  const q = { ...game.rotex.pallets[0] }; put(game, 't0', q.x, R.cy, q.z + 1.2); game.handle('t0', { t: 'rotex', a: 'grab', i: 0 });
  put(game, 't0', R.stairsBottom.x, R.cy, R.stairsBottom.z); game.handle('t0', { t: 'rotex', a: 'stairs' });
  assert.ok(Math.abs(P('t0').y - R.cy) < 0.01, 'z paletą nie po schodach');
  const shots = ctx.msgs('t0', 'shot').length; P('t0').cur = P('t0').inv.find((e) => e && e.id === 'pistol')?.id || P('t0').cur;
  game.handle('t0', { t: 'shoot', ox: P('t0').x, oy: P('t0').y + 1.4, oz: P('t0').z, dx: 0, dy: 0, dz: 1 });
  assert.equal(ctx.msgs('t0', 'shot').length, shots, 'z wózkiem bez strzelania');
  put(game, 't0', q.x, R.cy, q.z + 1.2); game.handle('t0', { t: 'rotex', a: 'load' }); // odstawia
  assert.equal(game.rotex.pallets[0].at, 'ground');
  assert.equal(evs('c0', 'missionAlert').length, 0, 'bez alarmu policja jeszcze nic nie wie');
  loadAll(ctx);
  assert.ok(evs('c0', 'missionAlert').length >= 1, 'po ostatniej palecie policja dostaje zgłoszenie');
  // za kierownicę i prosto do Simona – bez Święcan nie przyjmie
  const v = game.vehicles.get(game.rotex.vanId);
  put(game, 't0', v.x + 1.5, R.y, v.z); game.handle('t0', { t: 'enter', id: v.id });
  assert.equal(P('t0').vehicleId, v.id);
  Object.assign(v, { x: R.drop.x, z: R.drop.z, speed: 0 }); advance(0.2);
  assert.equal(game.rotex.state, 'active', 'bez przejazdu przez Zielone Pola nie ma odbioru');
  const sw = map.towns.find((t) => t.name === 'Zielone Pola');
  Object.assign(v, { x: (sw.minX + sw.maxX) / 2, z: (sw.minZ + sw.maxZ) / 2 }); advance(0.2);
  assert.equal(game.rotex.via, true);
  const cash0 = game.players.get('t0').money;
  Object.assign(v, { x: R.drop.x, z: R.drop.z, speed: 0 }); advance(0.2);
  assert.equal(game.rotex.state, 'active', 'v37: najpierw rozpakowanie'); unpackAll(ctx);
  assert.equal(game.rotex.state, 'done');
  assert.equal(game.players.get('t0').money - cash0, Math.round(game.cfg.lootThreshold * game.cfg.rotexRewardShare * 1.5));
  assert.ok(!game.vehicles.has(v.id), 'dostawczak oddany');
});

test('dostawa: im więcej szkód na aucie, tym mniej kasy; alarm zabiera premię', () => {
  const ctx = makeGame({ config: quiet });
  const { game, advance } = ctx;
  put(game, 't0', R.fneg.x + 1, R.y, R.fneg.z); game.handle('t0', { t: 'rotex', a: 'accept' });
  loadAll(ctx);
  game.rotex.alarm = true;
  const v = game.vehicles.get(game.rotex.vanId);
  v.hp = v.hp / 2;
  put(game, 't0', v.x + 1.5, R.y, v.z); game.handle('t0', { t: 'enter', id: v.id });
  const sw = map.towns.find((t) => t.name === 'Zielone Pola');
  Object.assign(v, { x: (sw.minX + sw.maxX) / 2, z: (sw.minZ + sw.maxZ) / 2 }); advance(0.2);
  const cash0 = game.players.get('t0').money;
  Object.assign(v, { x: R.drop.x, z: R.drop.z, speed: 0 }); advance(0.2);
  assert.equal(game.rotex.state, 'active', 'v37: najpierw rozpakowanie'); unpackAll(ctx);
  assert.equal(game.players.get('t0').money - cash0, Math.round(game.cfg.lootThreshold * game.cfg.rotexRewardShare * 0.5));
});

test('ochroniarz: złodziej w świetle latarki włącza alarm – policja od razu wie', () => {
  const ctx = makeGame();
  const { game, advance, evs } = ctx;
  put(game, 't0', R.fneg.x + 1, R.y, R.fneg.z); game.handle('t0', { t: 'rotex', a: 'accept' });
  // stań tuż przed ochroniarzem (w jego kierunku patrzenia), na tym samym poziomie
  for (let k = 0; k < 30 && !game.rotex.alarm; k++) {
    const pose = guardPose(R, game.now - game.rotex.t0);
    if (!pose.hidden) put(game, 't0', pose.x + Math.sin(pose.yaw) * 2.5, pose.y, pose.z + Math.cos(pose.yaw) * 2.5);
    advance(0.1);
  }
  assert.equal(game.rotex.alarm, true);
  assert.ok(evs('c0', 'missionAlert').some((e) => /ALARM W CICHYM SKLEPIE/.test(e.text)));
});

test('porażka: policjant zabezpiecza odstawioną paletę → nagroda za udaremnienie; zniszczony dostawczak – koniec zlecenia', () => {
  const ctx = makeGame({ config: quiet });
  const { game, advance, P } = ctx;
  put(game, 't0', R.fneg.x + 1, R.y, R.fneg.z); game.handle('t0', { t: 'rotex', a: 'accept' });
  const q = { ...game.rotex.pallets[0] };
  put(game, 't0', q.x, R.cy, q.z + 1.2); game.handle('t0', { t: 'rotex', a: 'grab', i: 0 });
  put(game, 't0', R.liftBottom.x, R.cy, R.liftBottom.z); game.handle('t0', { t: 'rotex', a: 'lift' });
  put(game, 't0', R.liftTop.x + 3, R.y, R.liftTop.z + 3); game.handle('t0', { t: 'rotex', a: 'load' }); // odstawia na rampie
  const P0 = game.rotex.pallets[0];
  assert.equal(P0.at, 'ground');
  const cash = P('c0').money;
  put(game, 'c0', P0.x + 1, P0.y, P0.z); game.handle('c0', { t: 'rotex', a: 'grab', i: 0 });
  assert.equal(game.rotex.state, 'idle');
  assert.equal(P('c0').money - cash, game.cfg.missionStopReward);
  assert.equal(game.rotex.pallets[0].at, 'cellar', 'palety wracają do piwnicy');
  // po przerwie nowe zlecenie; zniszczony dostawczak = porażka
  advance(game.cfg.missionFailSec + 1);
  put(game, 't0', R.fneg.x + 1, R.y, R.fneg.z); game.handle('t0', { t: 'rotex', a: 'accept' });
  assert.equal(game.rotex.state, 'active');
  game._vehicles.damageVehicle(game, game.vehicles.get(game.rotex.vanId), 10000, 'c1');
  advance(0.1);
  assert.equal(game.rotex.state, 'idle');
});
