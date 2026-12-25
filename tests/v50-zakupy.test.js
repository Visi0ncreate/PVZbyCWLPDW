// v50: cena zakupów w salonie i sklepie z bronią liczy się do zarobionych pieniędzy, ale nie da się jej wydać drugi raz.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { LobbyManager } from '../server/lobby.js';
import { VEHICLES } from '../shared/vehicles.js';
import { WEAPON_BY_ID, magPrice } from '../shared/weapons.js';
import { GUN_SHOP_STOCK, ITEM_BY_ID } from '../shared/items.js';

const quiet = { npcPedestrians: 0, npcCars: 0, npcPoliceUnits: { 2: 0, 3: 0 } };
const car = VEHICLES.filter((v) => v.team === 'thieves' && v.price > 0 && !v.limited && !v.mission).sort((a, b) => a.price - b.price)[0];
const gun = GUN_SHOP_STOCK.thieves.map((id) => ITEM_BY_ID[id]).find((d) => d.kind === 'weapon' && d.price > 0 && !WEAPON_BY_ID[d.id].melee);
const at = (c, pid, kind) => { const n = c.game.map.cityShops[kind].npc; return c.place(pid, n.x, n.z); };
const atSafe = (c, pid) => { const p = c.P(pid), z = c.game.map.thiefBases[p.homeBase].safe.zone; return c.place(pid, z.x, z.z); };
const timeUp = (g) => { g.startedAt -= g.cfg.roundDurationSec; g.tick(); };

test('salon: pieniądze znikają z kieszeni, a cena zostaje w zarobionych', () => {
  const c = makeGame({ config: quiet }), g = c.game, p = at(c, 't0', 'vehicles');
  p.money = car.price + 10;
  g.handle('t0', { t: 'buyVehicle', id: car.id });
  assert.ok(p.garage.has(car.id)); assert.equal(p.money, 10);
  assert.equal(g.teamBank, 0, 'do sejfu nic nie wraca – nie ma czego wypłacić'); assert.equal(g.teamEarned, car.price);
  g.handle('t0', { t: 'buyVehicle', id: car.id });
  assert.equal(g.teamEarned, car.price, 'odmowa drugiego zakupu nic nie dolicza');
});

test('sklep z bronią: broń i magazynki liczą się tyle, ile naprawdę zapłacono (zniżka); brak gotówki – nic', () => {
  const c = makeGame({ config: quiet }), g = c.game, p = at(c, 't0', 'weapons');
  g.handle('t0', { t: 'buyItem', id: gun.id }); assert.equal(g.teamEarned, 0);
  g.thiefDiscount = 0.2; p.money = 1e6;
  g.handle('t0', { t: 'buyItem', id: gun.id });
  const paid = Math.round(gun.price * 0.8);
  assert.equal(1e6 - p.money, paid); assert.equal(g.teamEarned, paid);
  atSafe(c, 't0'); const b = g.map.thiefBases[p.homeBase]; c.place('t0', b.npc.x, b.npc.z);
  g.handle('t0', { t: 'issue', id: gun.id }); at(c, 't0', 'weapons');
  g.handle('t0', { t: 'buyAmmo', id: gun.id, n: 1 });
  assert.ok(1e6 - p.money > paid); assert.equal(g.teamEarned, 1e6 - p.money);
  assert.equal(g.teamEarned, paid + Math.round(magPrice(WEAPON_BY_ID[gun.id]) * 0.8));
});

test('wypłata z sejfu na zakupy nie zmienia wyniku, a kwota nie liczy się dwa razy', () => {
  const c = makeGame({ config: quiet }), g = c.game, p = atSafe(c, 't0');
  g.teamBank = car.price;
  g.handle('t0', { t: 'withdraw', amount: 'all' }); at(c, 't0', 'vehicles');
  g.handle('t0', { t: 'buyVehicle', id: car.id });
  assert.equal(p.money, 0); assert.equal(g.teamBank, 0); assert.equal(g.teamEarned, car.price);
  atSafe(c, 't0');
  g.handle('t0', { t: 'withdraw', amount: 'all' }); g.handle('t0', { t: 'deposit', amount: 'all' });
  assert.equal(p.money, 0); assert.equal(g.teamEarned, car.price);
});

test('zakupy policji, tuning, przelewy i kaucja nie podnoszą zarobionych pieniędzy złodziei', () => {
  const c = makeGame({ config: { ...quiet, allowMoneyTransfer: true } }), g = c.game;
  const pc = VEHICLES.find((v) => v.team === 'police' && v.price > 0 && !v.limited && !v.mission);
  const cop = at(c, 'c0', 'vehicles'); cop.money = 1e6;
  g.handle('c0', { t: 'buyVehicle', id: pc.id }); assert.ok(cop.garage.has(pc.id));
  const t = c.P('t0'); t.money = 1e5;
  g.handle('t0', { t: 'transfer', to: 't1', amount: 1000 });
  c.P('t1').state = 'jailed'; g.handle('t0', { t: 'bail', target: 't1' }); assert.equal(c.P('t1').state, 'alive');
  const own = [...t.garage][0], z = g.map.thiefBases[t.homeBase]; c.place('t0', z.garage.zone.x, z.garage.zone.z);
  g.handle('t0', { t: 'tune', id: own, part: 'e' }); assert.ok(t.tuneSpent > 0);
  assert.equal(g.teamEarned, 0);
});

test('pojedyncza runda (bez lobby): sejf + zakupy ≥ próg = wygrana złodziei; o dolara mniej = policja', () => {
  for (const [miss, winner] of [[0, 'thieves'], [1, 'police']]) {
    const c = makeGame({ config: quiet }), g = c.game, p = at(c, 't0', 'vehicles');
    p.money = car.price; g.handle('t0', { t: 'buyVehicle', id: car.id });
    g.teamBank = g.cfg.lootThreshold - car.price - miss; timeUp(g);
    assert.equal(g.result.winner, winner);
    assert.equal(g.result.earned, g.cfg.lootThreshold - miss); assert.equal(g.result.spent, car.price);
  }
});

test('tryb z ekipami: zakup liczy się tylko swojej ekipie i rozstrzyga rundę; snapshot niesie wynik', () => {
  const c = makeGame({ crews: [1, 1], config: quiet }), g = c.game, p = at(c, 'a0', 'vehicles');
  p.money = car.price; g.handle('a0', { t: 'buyVehicle', id: car.id });
  g.banks = [100, car.price];
  const s = g.snapshotFor(p, g.snapshotCommon());
  assert.equal(s.loot, 100); assert.equal(s.ern, car.price + 100); assert.deepEqual(s.bk, [car.price + 100, car.price]);
  timeUp(g);
  assert.equal(g.result.winner, 0); assert.deepEqual(g.result.earnedBy, [car.price + 100, car.price]); assert.deepEqual(g.result.spentBy, [car.price, 0]);
});

test('zamiana stron: zakupy z pierwszej połowy wchodzą do wyniku i kwoty do pobicia, druga zaczyna od zera', () => {
  const mgr = new LobbyManager({ autoTick: false, configOverrides: { ...quiet, halfBreakSec: 0.01 } });
  const conns = [0, 1].map(() => ({ msgs: [], send(m) { this.msgs.push(m); }, close() {} }));
  mgr.handle(conns[0], { t: 'create', name: 'A' });
  const lobby = [...mgr.lobbies.values()][0];
  mgr.handle(conns[1], { t: 'join', code: lobby.code, name: 'B' });
  mgr.handle(conns[0], { t: 'settings', settings: { mode: 'halves' } });
  const ids = conns.map((k) => k.ctx.pid);
  mgr.handle(conns[0], { t: 'assign', pid: ids[0], team: 'thieves' }); mgr.handle(conns[0], { t: 'assign', pid: ids[1], team: 'police' });
  mgr.handle(conns[0], { t: 'start' });
  const g = lobby.game, n = g.map.cityShops.vehicles.npc, p = g.players.get(ids[0]);
  Object.assign(p, { x: n.x, z: n.z, money: car.price }); g.handle(ids[0], { t: 'buyVehicle', id: car.id });
  g.teamBank = 500; timeUp(g);
  assert.equal(lobby.match.halves[0].bank, car.price + 500); assert.equal(lobby.match.halves[0].spent, car.price);
  clearTimeout(lobby.breakTimer); mgr.startHalf(lobby);
  assert.equal(lobby.game.cfg.half.target, car.price + 500); assert.equal(lobby.game.teamEarned, 0);
  lobby.game.teamBank = car.price + 499; timeUp(lobby.game);
  assert.equal(lobby.lastResult.winner, 'A');
});
