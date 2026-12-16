// v12: kluczyki i zamykanie aut [U], wsiadanie do otwartych aut innych graczy, magazynki bez limitu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { WEAPON_BY_ID, magPrice, maxReserve } from '../shared/weapons.js';

const hasKey = (p) => p.inv.some((e) => e && e.id === 'carKey');

function spawnCar(ctx, id, def) {
  const { game, place, P } = ctx; const p = P(id);
  const b = p.team === 'police' ? game.map.bases.police : game.map.thiefBases[p.homeBase];
  place(id, b.garage.zone.x, b.garage.zone.z);
  game.handle(id, { t: 'spawnVehicle', id: def });
  return game.vehicles.get(p.activeVehicle);
}
const near = (ctx, id, v) => ctx.place(id, v.x + 2, v.z);

test('kluczyki: przy zakupie auta i przy wyjęciu z garażu; nie da się ich wyrzucić', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const { game, place, P } = ctx;
  const cop = P('c0'), b = game.map.bases.police;
  assert.ok(!hasKey(cop));
  place('c0', game.map.cityShops.vehicles.zone.x, game.map.cityShops.vehicles.zone.z); cop.money = 5000;
  game.handle('c0', { t: 'buyVehicle', id: 'p_scout' });
  assert.ok(hasKey(cop), 'kluczyki po zakupie');
  const th = P('t0');
  assert.ok(!hasKey(th));
  const v = spawnCar(ctx, 't0', 't_rusty');
  assert.ok(v && hasKey(th), 'kluczyki po wyjęciu z garażu');
  const slot = th.inv.findIndex((e) => e && e.id === 'carKey');
  game.handle('t0', { t: 'drop', slot });
  assert.ok(hasKey(th), 'kluczyków nie da się wyrzucić');
  assert.equal(game.snapshotCommon().v.find((q) => q.id === v.id).lk, 0);
});

test('[U] zamyka i otwiera; do zamkniętego nikt nie wsiądzie, ale można z niego wysiąść', () => {
  const ctx = makeGame({ thieves: 2, police: 1 });
  const { game, P } = ctx;
  const v = spawnCar(ctx, 't0', 't_rusty');
  near(ctx, 't0', v); game.handle('t0', { t: 'enter', id: v.id });
  assert.equal(P('t0').vehicleId, v.id);
  game.handle('t0', { t: 'lock' });
  assert.equal(v.locked, true);
  near(ctx, 't1', v); game.handle('t1', { t: 'enter', id: v.id });
  assert.equal(P('t1').vehicleId, null, 'kolega nie wsiądzie do zamkniętego');
  game.handle('t0', { t: 'exit' });
  assert.equal(P('t0').vehicleId, null, 'z zamkniętego da się wysiąść');
  near(ctx, 't0', v); game.handle('t0', { t: 'enter', id: v.id });
  assert.equal(P('t0').vehicleId, null, 'właściciel też musi najpierw otworzyć');
  game.handle('t0', { t: 'lock' });
  assert.equal(v.locked, false);
  game.handle('t1', { t: 'enter', id: v.id });
  assert.equal(P('t1').vehicleId, v.id);
  // pilot działa do 40 m
  game.handle('t1', { t: 'exit' });
  ctx.place('t0', v.x + 60, v.z);
  game.handle('t0', { t: 'lock' });
  assert.equal(v.locked, false, 'za daleko');
  // kolega bez kluczyków nie zamknie
  game.handle('t1', { t: 'lock' });
  assert.equal(v.locked, false);
});

test('otwarte auto innego gracza (także drugiej drużyny) można ukraść; zamkniętego nie; aut NPC i busa misji nie', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const { game, P } = ctx;
  const pv = spawnCar(ctx, 'c0', 'p_compact');
  near(ctx, 't0', pv); game.handle('t0', { t: 'enter', id: pv.id });
  assert.equal(P('t0').vehicleId, pv.id, 'złodziej wsiada do otwartego radiowozu');
  assert.equal(pv.driver, 't0');
  // policja może teraz strzelać do radiowozu prowadzonego przez złodzieja
  assert.equal(game._vehicles.vehTeam(game, pv), 'thieves');
  game.handle('t0', { t: 'exit' });
  near(ctx, 'c0', pv); game.handle('c0', { t: 'lock' });
  near(ctx, 't0', pv); game.handle('t0', { t: 'enter', id: pv.id });
  assert.equal(P('t0').vehicleId, null, 'zamknięty radiowóz – nie');
  // bus misji: tylko złodzieje
  const n = game.map.mission.npc; ctx.place('t0', n.x + 1, n.z);
  game.handle('t0', { t: 'mission', a: 'start' });
  const van = game.vehicles.get(game.mission.vanId);
  near(ctx, 'c0', van); game.handle('c0', { t: 'enter', id: van.id });
  assert.equal(P('c0').vehicleId, null);
  // nie siada się razem z przeciwnikiem
  game.handle('c0', { t: 'lock' }); // otwórz radiowóz
  near(ctx, 'c0', pv); game.handle('c0', { t: 'enter', id: pv.id });
  near(ctx, 't0', pv); game.handle('t0', { t: 'enter', id: pv.id });
  assert.equal(P('t0').vehicleId, null);
});

test('magazynki: kupowane bez limitu, każdy dodaje pełny magazynek; zapas nie przepada', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const { game, place, P } = ctx;
  const th = P('t0'), b = game.map.thiefBases[th.homeBase];
  place('t0', game.map.cityShops.weapons.zone.x, game.map.cityShops.weapons.zone.z); th.money = 100000;
  game.handle('t0', { t: 'buyItem', id: 'smg' });
  place('t0', b.npc.x, b.npc.z);
  game.handle('t0', { t: 'issue', id: 'smg' });
  const w = WEAPON_BY_ID.smg, a = th.weapons.smg;
  assert.equal(a.reserve, maxReserve(w));
  const m0 = th.money;
  for (let k = 0; k < 6; k++) game.handle('t0', { t: 'buyAmmo', id: 'smg' });
  game.handle('t0', { t: 'buyAmmo', id: 'smg', n: 5 });
  assert.equal(a.reserve, maxReserve(w) + 11 * w.mag, 'ponad dawny limit');
  assert.equal(th.money, m0 - 11 * magPrice(w));
  game._combat.refillAll(th);
  assert.equal(a.reserve, maxReserve(w) + 11 * w.mag);
  th.money = 0; game.handle('t0', { t: 'buyAmmo', id: 'smg' });
  assert.equal(a.reserve, maxReserve(w) + 11 * w.mag, 'bez pieniędzy nic');
});
