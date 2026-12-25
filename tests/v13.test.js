// v13: sklep z bronią w Skołyszynie, salon pojazdów w Jaśle; w bazach tylko garaż i NPC wydający broń.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VEHICLE_BY_ID } from '../shared/vehicles.js';
import { generateMap, resolveCircle, townAt } from '../shared/map.js';
import { WEAPON_BY_ID, maxReserve } from '../shared/weapons.js';
import { makeGame } from './helpers.js';

const M = generateMap();

function reachable(map, a, b, R = 40) {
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

test('mapa v13: sklep z bronią w Słonecznej Dolinie, salon pojazdów w Jastrzębim Mieście, da się wejść do lady', () => {
  const { weapons, vehicles } = M.cityShops;
  assert.equal(weapons.town, 'Słoneczna Dolina');
  assert.equal(vehicles.town, 'Jastrzębie Miasto');
  for (const s of [weapons, vehicles]) {
    const b = M.buildings[s.buildingId];
    assert.ok(b.enter, `${s.name}: budynek bez wnętrza`);
    assert.equal(townAt(M, s.x, s.z)?.name, s.town, `${s.name}: poza miastem`);
    assert.ok(Math.abs(s.npc.x - b.x) < b.w / 2 && Math.abs(s.npc.z - b.z) < b.d / 2, `${s.name}: NPC poza budynkiem`);
    assert.equal(resolveCircle(M, s.npc.x, s.npc.z, 0.4).hit, false, `${s.name}: NPC w ścianie / meblu`);
    assert.ok(reachable(M, s.door, s.zone), `${s.name}: nie da się podejść do lady`);
    assert.ok(!M.targets.some((t) => t.buildingId === s.buildingId), `${s.name}: to też cel napadu`);
  }
  assert.ok(vehicles.displays.length >= 1, 'auto wystawowe w salonie');
  for (const b of M.allBases) assert.equal(b.vehicleShop, undefined, `${b.name}: w bazie nie ma już salonu`);
  assert.ok(!M.buildings.some((b) => b.kind === 'vehicleShop'));
});

test('broń: kupiona w Słonecznej Dolinie, odbierana w bazie; po zgubieniu i śmierci nadal do odebrania', () => {
  const { game, place, P } = makeGame({ thieves: 1, police: 1 });
  const th = P('t0'), gs = game.map.cityShops.weapons, home = game.map.thiefBases[th.homeBase];
  th.money = 30000;
  place('t0', home.npc.x, home.npc.z);
  game.handle('t0', { t: 'buyItem', id: 'smg' });
  assert.ok(!th.owned.has('smg'), 'magazynier nie sprzedaje broni');
  place('t0', gs.zone.x, gs.zone.z);
  game.handle('t0', { t: 'buyItem', id: 'smg' });
  assert.ok(th.owned.has('smg'));
  assert.equal(th.money, 30000 - WEAPON_BY_ID.smg.price);
  assert.ok(!game._inventory.hasItem(th, 'smg'), 'broń czeka w bazie');
  game.handle('t0', { t: 'buyItem', id: 'smg' });
  assert.equal(th.money, 30000 - WEAPON_BY_ID.smg.price, 'drugi raz tej samej broni się nie kupuje');
  game.handle('t0', { t: 'issue', id: 'smg' });
  assert.ok(!game._inventory.hasItem(th, 'smg'), 'w sklepie się nie odbiera');
  // odbiór w DOWOLNEJ kryjówce
  const other = game.map.thiefBases[(th.homeBase + 1) % 3];
  place('t0', other.npc.x, other.npc.z);
  game.handle('t0', { t: 'issue', id: 'smg' });
  assert.ok(game._inventory.hasItem(th, 'smg'));
  assert.equal(th.weapons.smg.reserve, maxReserve(WEAPON_BY_ID.smg), 'pierwsze wydanie: standardowy zapas');
  game.handle('t0', { t: 'issue', id: 'rifle' });
  assert.ok(!game._inventory.hasItem(th, 'rifle'), 'nie kupiona – nie wydaje');
  // zgubienie (wyrzucenie) i śmierć – broń dalej zapisana na rundę
  game.handle('t0', { t: 'drop', slot: game._inventory.slotOf(th, 'smg') });
  assert.ok(!game._inventory.hasItem(th, 'smg'));
  game._combat.respawnAtBase(game, th, 'test');
  assert.ok(th.owned.has('smg'));
  place('t0', other.npc.x, other.npc.z);
  game.handle('t0', { t: 'issue', id: 'smg' });
  assert.ok(game._inventory.hasItem(th, 'smg'));
  assert.equal(th.weapons.smg.mag, WEAPON_BY_ID.smg.mag);
  assert.equal(th.weapons.smg.reserve, 0, 'ponowne wydanie: tylko pełny magazynek');
  // broń startowa też jest „posiadana” – łom można odebrać ponownie
  game.handle('t0', { t: 'drop', slot: game._inventory.slotOf(th, 'crowbar') });
  game.handle('t0', { t: 'issue', id: 'crowbar' });
  assert.ok(game._inventory.hasItem(th, 'crowbar'));
  // policja: Glock i taser wydaje kwatermistrz
  const cop = P('c0'), hq = game.map.bases.police;
  game._inventory.takeFromSlot(cop, game._inventory.slotOf(cop, 'taser'));
  place('c0', hq.npc.x, hq.npc.z + 1.5);
  game.handle('c0', { t: 'issue', id: 'taser' });
  assert.ok(game._inventory.hasItem(cop, 'taser'));
  assert.equal(game.snapshotFor(th, game.snapshotCommon()).me.own.includes('smg'), true, 'klient zna posiadaną broń');
});

test('salon pojazdów: wspólny dla drużyn, każda kupuje tylko swoje modele; auto trafia do garażu bazy', () => {
  const { game, place, P } = makeGame({ thieves: 1, police: 1 });
  const th = P('t0'), cop = P('c0'), vs = game.map.cityShops.vehicles;
  place('t0', vs.zone.x, vs.zone.z); place('c0', vs.zone.x + 1, vs.zone.z);
  th.money = cop.money = 50000;
  game.handle('t0', { t: 'buyVehicle', id: 'p_sedan' });
  game.handle('c0', { t: 'buyVehicle', id: 't_getaway' });
  assert.ok(!th.garage.has('p_sedan') && !cop.garage.has('t_getaway'), 'cudze modele');
  game.handle('t0', { t: 'buyVehicle', id: 't_getaway' });
  game.handle('c0', { t: 'buyVehicle', id: 'p_sedan' });
  assert.ok(th.garage.has('t_getaway') && cop.garage.has('p_sedan'));
  assert.equal(th.money, 50000 - VEHICLE_BY_ID.t_getaway.price);
  const b = game.map.thiefBases[0];
  place('t0', b.garage.zone.x, b.garage.zone.z);
  game.handle('t0', { t: 'spawnVehicle', id: 't_getaway' });
  assert.ok(th.activeVehicle);
});
