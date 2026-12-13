import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, adjacency, isOnRoad, resolveCircle } from '../shared/map.js';
import { VEHICLES, vehiclesForTeam, freeVehicleFor } from '../shared/vehicles.js';
import { WEAPONS, weaponsForTeam, starterWeaponFor, starterWeaponsFor } from '../shared/weapons.js';

for (const n of [5, 6, 7, 8]) {
  for (const seed of [1337, 1, 2, 3, 42]) {
    test(`mapa: ${n} miasteczek, seed ${seed}`, () => {
      const m = generateMap({ seed, townCount: n });
      assert.equal(m.towns.length, n);
      const adj = adjacency(m);
      // każde miasteczko co najmniej 2 połączenia
      for (const t of m.towns) assert.ok(adj.get(t.id).size >= 2, `${t.name} ma ${adj.get(t.id).size} połączeń`);
      // obie bazy podłączone
      assert.ok(adj.get('thieves').size >= 2);
      assert.ok(adj.get('police').size >= 2);
      // spójność grafu (BFS z bazy złodziei)
      const seen = new Set(['thieves']); const q = ['thieves'];
      while (q.length) for (const nb of adj.get(q.shift())) if (!seen.has(nb)) { seen.add(nb); q.push(nb); }
      assert.equal(seen.size, n + 2, 'graf dróg niespójny');
      // fotoradary
      assert.ok(m.cameras.length <= 5 && m.cameras.length >= 1);
      for (const c of m.cameras) { const r = m.roads[c.roadId]; assert.equal(r.kind, 'highway'); assert.equal(typeof r.from, 'number'); assert.equal(typeof r.to, 'number'); }
      // miasteczka: lombard + 1..3 sklepy, unikalne nazwy
      assert.equal(new Set(m.towns.map((t) => t.name)).size, n);
      for (const t of m.towns) {
        const tg = t.targets.map((id) => m.targets[id]);
        assert.equal(tg.filter((x) => x.type === 'pawn').length, 1);
        const shops = tg.filter((x) => x.type === 'shop').length;
        assert.ok(shops >= 1 && shops <= 3, `${t.name}: ${shops} sklepów`);
        // strefa napadu nie jest w środku budynku
        for (const x of tg) assert.equal(resolveCircle(m, x.x, x.z, 0.5).hit, false, `strefa ${x.name} w ścianie`);
      }
      // bazy po przeciwnych stronach i z kompletnym wyposażeniem
      assert.ok(m.bases.thieves.z < -800 && m.bases.police.z > 800);
      for (const b of [m.bases.thieves, m.bases.police]) for (const k of ['spawn', 'garage', 'weaponShop', 'vehicleShop', 'helipad']) assert.ok(b[k], k);
      assert.ok(m.bases.police.jail);
      assert.ok(isOnRoad(m, m.towns[0].x, m.towns[0].z));
    });
  }
}

test('mapa jest deterministyczna', () => {
  const a = generateMap({ seed: 5, townCount: 6 }), b = generateMap({ seed: 5, townCount: 6 });
  assert.deepEqual(a.buildings, b.buildings);
  assert.deepEqual(a.targets, b.targets);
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
