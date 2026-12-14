import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, adjacency, isOnRoad, resolveCircle, isDeepWater, baseAt, heightAt } from '../shared/map.js';
import { VEHICLES, vehiclesForTeam, freeVehicleFor } from '../shared/vehicles.js';
import { WEAPONS, weaponsForTeam, starterWeaponFor, starterWeaponsFor } from '../shared/weapons.js';

// Mapa v3 jest STAŁA (shared/island.js) – bez ziarna i bez losowania.
const M = generateMap();

test('mapa: stała, identyczna przy każdym wywołaniu i bez parametrów losowych', () => {
  assert.equal(generateMap(), M, 'wynik jest zapamiętany (ta sama mapa dla wszystkich)');
  // wygenerowanie od zera daje dokładnie to samo
  const fresh = generateMap({ fresh: true });
  assert.deepEqual(fresh.buildings.slice(0, 50), M.buildings.slice(0, 50));
  assert.deepEqual(fresh.targets, M.targets);
  assert.deepEqual(fresh.trees.length, M.trees.length);
});

test('mapa: wszystkie lokacje z obrazka', () => {
  const names = M.towns.map((t) => t.name);
  for (const n of ['Sunrise City', 'Oakridge City', 'Maplewood Town', 'Riverview Town']) assert.ok(names.includes(n), n);
  assert.equal(M.towns.filter((t) => t.size === 'city').length, 3, 'trzy duże strefy miejskie');
  const areas = M.areas.map((a) => a.name);
  for (const n of ['Police Headquarters', 'Thief Base #1', 'Thief Base #2', 'Thief Base #3', 'Fuel Stop', 'General Store',
    'Greenfield Farm', 'Misty Swamp', 'Pinewood Forest', 'Rocky Ridge Mountains']) assert.ok(areas.includes(n), n);
  assert.ok(M.pois.lighthouse, 'latarnia');
  assert.ok(M.rivers.length >= 2, 'rzeki');
  assert.ok(M.bridges.length >= 5, `mosty: ${M.bridges.length}`);
  let top = -Infinity;
  for (let x = -M.half; x <= M.half; x += 20) for (let z = -M.half; z <= M.half; z += 20) top = Math.max(top, heightAt(M, x, z));
  assert.ok(top > 150, `wysokie góry (max ${top.toFixed(0)} m)`);
});

test('mapa: drogi tworzą jedną spójną sieć i dochodzą do miast, baz i napadów', () => {
  const adj = adjacency(M);
  const start = adj.keys().next().value;
  const seen = new Set([start]); const q = [start];
  while (q.length) for (const nb of adj.get(q.shift())) if (!seen.has(nb)) { seen.add(nb); q.push(nb); }
  assert.equal(seen.size, adj.size, 'graf dróg niespójny');
  for (const t of M.towns) assert.ok(isOnRoad(M, t.x, t.z), `${t.name} bez drogi`);
  for (const b of M.allBases) assert.ok(isOnRoad(M, b.spawn.x, b.spawn.z), `${b.name} bez drogi`);
  assert.ok(M.cameras.length >= 1 && M.cameras.length <= 5);
  for (const c of M.cameras) assert.equal(M.roads[c.roadId].kind, 'highway');
});

test('mapa: cele napadów (lombardy, sklepy, Fuel Stop, General Store)', () => {
  for (const t of M.towns) {
    const tg = t.targets.map((id) => M.targets[id]);
    assert.equal(tg.filter((x) => x.type === 'pawn').length, 1, t.name);
    assert.ok(tg.filter((x) => x.type === 'shop').length >= 1, t.name);
  }
  assert.equal(M.targets.filter((t) => t.type === 'fuel').length, 1);
  assert.equal(M.targets.filter((t) => t.type === 'store').length, 1);
  for (const x of M.targets) {
    assert.equal(resolveCircle(M, x.x, x.z, 0.5).hit, false, `strefa ${x.name} w ścianie`);
    assert.equal(isDeepWater(M, x.x, x.z), false, `strefa ${x.name} w wodzie`);
  }
});

test('mapa: komenda policji i 3 kryjówki złodziei z kompletnym wyposażeniem', () => {
  assert.equal(M.thiefBases.length, 3);
  assert.equal(M.bases.thieves, M.thiefBases[0]);
  for (const b of M.allBases) {
    for (const k of ['spawn', 'garage', 'vehicleShop', 'helipad', 'npc', 'pads']) assert.ok(b[k], `${b.name}.${k}`);
    assert.equal(baseAt(M, b.team, b.spawn.x, b.spawn.z), b);
    assert.equal(resolveCircle(M, b.npc.x, b.npc.z, 0.4).hit, false, `${b.name}: NPC w ścianie`);
    assert.equal(isDeepWater(M, b.x, b.z), false);
  }
  for (const b of M.thiefBases) {
    assert.ok(b.safe && b.safe.zone, `${b.name}: sejf`);
    assert.equal(resolveCircle(M, b.safe.zone.x, b.safe.zone.z, 0.4).hit, false, `${b.name}: strefa sejfu w ścianie`);
  }
  const P = M.bases.police;
  assert.ok(P.jail && P.jailDoor);
  assert.equal(resolveCircle(M, P.jailDoor.x, P.jailDoor.z, 0.4).hit, false, 'drzwi aresztu dostępne');
  // kryjówki są daleko od siebie
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
    const a = M.thiefBases[i], b = M.thiefBases[j];
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 500);
  }
});

test('pojazdy: 6 motocykli, 6 aut, 1 helikopter na drużynę, darmowe najtańsze auto', () => {
  assert.equal(VEHICLES.length, 26);
  for (const team of ['police', 'thieves']) {
    const v = vehiclesForTeam(team);
    assert.equal(v.filter((x) => x.kind === 'moto').length, 6);
    assert.equal(v.filter((x) => x.kind === 'car').length, 6);
    assert.equal(v.filter((x) => x.kind === 'heli').length, 1);
    const free = freeVehicleFor(team);
    assert.equal(free.kind, 'car');
    assert.equal(free.price, Math.min(...v.filter((x) => x.kind === 'car').map((x) => x.price)));
    for (const x of v) for (const k of ['name', 'price', 'maxSpeed', 'accel', 'handling', 'hp', 'seats']) assert.ok(x[k] !== undefined, `${x.id}.${k}`);
    // balans: najdroższe auto nie jest najlepsze we wszystkim
    const cars = v.filter((x) => x.kind === 'car');
    const top = cars.reduce((a, b) => (b.price > a.price ? b : a));
    assert.ok(cars.some((c) => c.hp > top.hp) && cars.some((c) => c.seats > top.seats));
  }
});

test('bronie: 6 policji (w tym darmowy taser), 5 złodziei, startowe darmowe', () => {
  assert.equal(WEAPONS.length, 11);
  assert.deepEqual(starterWeaponsFor('police').map((w) => w.id), ['glock', 'taser']);
  assert.ok(WEAPONS.find((w) => w.id === 'glock').price === 0);
  for (const team of ['police', 'thieves']) {
    const w = weaponsForTeam(team);
    assert.equal(w.length, team === 'police' ? 6 : 5);
    for (const s of starterWeaponsFor(team)) assert.equal(s.price, 0);
    assert.equal(starterWeaponFor(team).price, 0);
    for (const x of w) for (const k of ['name', 'price', 'damage', 'fireInterval', 'range', 'mag', 'reload']) assert.ok(x[k] !== undefined);
  }
  assert.equal(starterWeaponFor('police').id, 'glock');
  assert.equal(starterWeaponFor('thieves').id, 'crowbar');
});
