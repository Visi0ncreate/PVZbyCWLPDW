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
  for (const n of ['Słoneczna Dolina', 'Jastrzębie Miasto', 'Ciche Wzgórza', 'Zielone Pola']) assert.ok(names.includes(n), n);
  assert.equal(M.towns.filter((t) => t.size === 'city').length, 3, 'trzy duże strefy miejskie');
  const areas = M.areas.map((a) => a.name);
  for (const n of ['Policja', 'Baza #1', 'Baza #2', 'Baza #3', 'Stacja Paliw', 'Cichy Sklep',
    'Spokojna Farma', 'Mokradła', 'Cicha Knieja', 'Gorące Szczyty']) assert.ok(areas.includes(n), n);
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

test('mapa: cele napadów (lombardy, sklepy, Stacja Paliw; v29: Cichy Sklep już nie)', () => {
  for (const t of M.towns) {
    const tg = t.targets.map((id) => M.targets[id]);
    assert.equal(tg.filter((x) => x.type === 'pawn').length, 1, t.name);
    assert.ok(tg.filter((x) => x.type === 'shop').length >= 1, t.name);
  }
  assert.equal(M.targets.filter((t) => t.type === 'fuel').length, 1);
  assert.equal(M.targets.filter((t) => t.type === 'store').length, 0);
  for (const x of M.targets) {
    assert.equal(resolveCircle(M, x.x, x.z, 0.5).hit, false, `strefa ${x.name} w ścianie`);
    assert.equal(isDeepWater(M, x.x, x.z), false, `strefa ${x.name} w wodzie`);
  }
});

test('mapa: komenda policji i 3 kryjówki złodziei z kompletnym wyposażeniem', () => {
  assert.equal(M.thiefBases.length, 3);
  assert.equal(M.bases.thieves, M.thiefBases[0]);
  for (const b of M.allBases) {
    for (const k of ['spawn', 'garage', 'helipad', 'npc', 'pads']) assert.ok(b[k], `${b.name}.${k}`);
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

test('pojazdy: 6 motocykli, 9/7 aut, 1 helikopter na drużynę, darmowe najtańsze auto', () => {
  assert.equal(VEHICLES.length, 30); // v59: bez Heist Vana i Lancera, + Wicher; v58: + Taran 4x4 w obu drużynach; v28: + Lancer i Fiesta w policji, Fiesta u złodziei
  for (const team of ['police', 'thieves']) {
    const v = vehiclesForTeam(team);
    assert.equal(v.filter((x) => x.kind === 'moto').length, 6);
    assert.equal(v.filter((x) => x.kind === 'car').length, team === 'police' ? 9 : 7);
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
  assert.deepEqual(starterWeaponsFor('police').map((w) => w.id), ['glock', 'taser', 'baton']);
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

// v4: budynki z wnętrzem – do celów napadów i do baz da się wejść przez drzwi.
function reachable(map, a, b, R = 90) {
  const st = 0.5, key = (i, j) => i + ',' + j, seen = new Set([key(0, 0)]), q = [[0, 0]];
  while (q.length) {
    const [i, j] = q.shift(); const x = a.x + i * st, z = a.z + j * st;
    if (Math.hypot(x - b.x, z - b.z) < 1) return true;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di, nj = j + dj, k = key(ni, nj); if (seen.has(k)) continue; seen.add(k);
      const nx = a.x + ni * st, nz = a.z + nj * st; if (Math.hypot(nx - a.x, nz - a.z) > R) continue;
      if (resolveCircle(map, nx, nz, 0.45).hit) continue; q.push([ni, nj]);
    }
  }
  return false;
}
test('cele napadów są w środku budynków i da się do nich wejść', () => {
  for (const t of M.targets) {
    const b = M.buildings[t.buildingId];
    assert.ok(b.enter && t.inside, `${t.name}: brak wnętrza`);
    assert.ok(Math.abs(t.x - b.x) < b.w / 2 && Math.abs(t.z - b.z) < b.d / 2, `${t.name}: punkt poza budynkiem`);
    const out = { x: b.x + t.face[0] * (b.w / 2 + 3), z: b.z + t.face[1] * (b.d / 2 + 3) };
    assert.ok(reachable(M, out, t, 30), `${t.name}: nie da się wejść`);
  }
});
test('bazy: z budynku da się wyjść do bramy, areszt jest w komendzie', () => {
  for (const b of M.allBases) {
    const main = M.buildings[b.mainId];
    assert.ok(main.enter, `${b.name}: budynek bez wnętrza`);
    assert.ok(Math.abs(b.npc.x - main.x) < main.w / 2 && Math.abs(b.npc.z - main.z) < main.d / 2, `${b.name}: NPC poza budynkiem`);
    // v35: drzwi są zamknięte – pokonuje się je klawiszem [E] (door.in ↔ door.out)
    assert.ok(!reachable(M, b.spawn, b.door.out, 60), `${b.name}: przez zamknięte drzwi nie da się przejść`);
    assert.ok(reachable(M, b.spawn, b.door.in), `${b.name}: dojście do drzwi od środka`);
    assert.ok(reachable(M, b.door.out, b.gateOut), `${b.name}: brak wyjścia`);
    assert.ok(reachable(M, b.door.out, b.garage.zone), `${b.name}: garaż`);
    if (b.safe) assert.ok(reachable(M, b.spawn, b.safe.zone), `${b.name}: sejf`);
  }
  const P = M.bases.police, hq = M.buildings[P.mainId];
  assert.ok(Math.abs(P.jail.x - hq.x) < hq.w / 2 && Math.abs(P.jail.z - hq.z) < hq.d / 2, 'cela w budynku komendy');
  assert.ok(reachable(M, P.door.in, P.jailDoor), 'drzwi aresztu osiągalne po wejściu do komendy');
  assert.ok(!reachable(M, { x: P.jail.x, z: P.jail.z }, P.jailDoor, 30), 'z celi nie da się wyjść');
});
