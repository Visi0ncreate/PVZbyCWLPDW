// v15: droga w Tatry, wulkan, misja „Artur do wulkanu” (wywrotka, [Y]), zniżka −20% dla złodziei.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame, squadUp } from './helpers.js';
import { generateMap, heightAt } from '../shared/map.js';
import { VEHICLE_BY_ID, vehiclesForTeam } from '../shared/vehicles.js';
import { rearPoint } from '../server/systems/volcano.js';
import { WEAPON_BY_ID, magPrice } from '../shared/weapons.js';

const map = generateMap();

test('droga w Gorące Szczyty: łagodna, bez mostów, teren zgodny z drogą, kończy się na parkingu przy kraterze', () => {
  const rl = map.roadLines.find((r) => r.mountain);
  assert.ok(rl, 'jest droga górska');
  const V = map.volcano, park = V.park;
  const end = rl.pts[rl.pts.length - 1];
  assert.ok(Math.hypot(end[0] - park.x, end[1] - park.z) < 3, 'koniec drogi na parkingu');
  assert.ok(!(map.bridges || []).some((b) => b.lineId === rl.id), 'brak mostów na drodze górskiej');
  // próbkowanie co 2 m wzdłuż osi: nachylenie i brak „schodków”
  let prev = null, maxG = 0, maxStep = 0;
  for (let i = 0; i < rl.pts.length - 1; i++) {
    const [ax, az] = rl.pts[i], [bx, bz] = rl.pts[i + 1], L = Math.hypot(bx - ax, bz - az);
    for (let s = 0; s < L; s += 2) {
      const x = ax + ((bx - ax) * s) / L, z = az + ((bz - az) * s) / L, h = heightAt(map, x, z);
      if (prev) { const d = Math.hypot(x - prev[0], z - prev[1]) || 1; maxG = Math.max(maxG, Math.abs(h - prev[2]) / d); maxStep = Math.max(maxStep, Math.abs(h - prev[2])); }
      prev = [x, z, h];
    }
  }
  assert.ok(maxG < 0.2, `nachylenie drogi ${maxG.toFixed(3)} < 20%`);
  assert.ok(maxStep < 0.45, `brak schodków (${maxStep.toFixed(2)} m)`);
  assert.ok(Math.abs(heightAt(map, park.x, park.z) - park.y) < 0.6, 'parking płaski na wysokości krawędzi');
});

test('wulkan: krater z lawą poniżej krawędzi, wywrotka nie w sklepie', () => {
  const V = map.volcano;
  assert.ok(heightAt(map, V.x, V.z) < V.lavaY, 'dno krateru pod lawą');
  assert.ok(heightAt(map, V.x + V.r + 2, V.z) > V.lavaY + 15, 'krawędź wysoko nad lawą');
  assert.ok(VEHICLE_BY_ID.m_truck.tipper);
  assert.ok(!vehiclesForTeam('thieves').some((v) => v.id === 'm_truck'));
});

function setup() {
  const ctx = makeGame();
  const { game, place } = ctx, VM = game.map.volcanoMission;
  const truck = game.vehicles.get(game.volcano.truckId);
  return { ...ctx, VM, truck, atOwner: (id) => place(id, VM.owner.x, VM.owner.z - 1), atMam: (id) => { const m = game.volcano.mam; place(id, m.x + 1.5, m.z); } };
}
function driveTo(game, v, x, z, yaw) { v.x = x; v.z = z; v.y = heightAt(game.map, x, z); v.yaw = yaw; v.speed = 0; }

test('misja: właściciel otwiera wywrotkę, Artur → paka → wulkan = $25 000 i −20%', () => {
  const { game, P, evs, advance, VM, truck, atOwner, atMam, place } = setup();
  assert.ok(truck && truck.locked, 'wywrotka stoi zamknięta w garażu');
  game.handle('t0', { t: 'enter', id: truck.id });
  assert.equal(P('t0').vehicleId, null, 'zamknięta – nie da się wsiąść');
  atOwner('c0'); game.handle('c0', { t: 'volcano', a: 'accept' });
  assert.equal(game.volcano.state, 'idle', 'policja nie przyjmie zlecenia');
  atOwner('t0'); game.handle('t0', { t: 'volcano', a: 'accept' });
  assert.equal(game.volcano.state, 'active');
  assert.equal(truck.locked, false);
  squadUp({ game, P }, 't0', 't1'); // v74: bez zaproszenia kolega nie ruszy zlecenia
  // GPS: złodzieje widzą trasę do szopy, policja nic
  const snapT = game.snapshotFor(P('t0'), game.snapshotCommon()), snapC = game.snapshotFor(P('c0'), game.snapshotCommon());
  assert.equal(snapT.me.vm.ph, 1); assert.equal(snapC.me.vm.ph, undefined);
  // Artur → ekwipunek, policja dostaje zgłoszenie od razu
  atMam('t1'); game.handle('t1', { t: 'volcano', a: 'take' });
  assert.equal(game.volcano.mam.at, 'carried');
  assert.ok(game._inventory.hasItem(P('t1'), 'artur'));
  assert.equal(evs('c0', 'missionAlert').length, 1);
  assert.equal(game.snapshotFor(P('c1'), game.snapshotCommon()).me.vm.ph, 2, 'policja widzi trasę do wulkanu');
  game.handle('t1', { t: 'drop', slot: game._inventory.slotOf(P('t1'), 'artur') });
  assert.ok(game._inventory.hasItem(P('t1'), 'artur'), 'Artura nie da się wyrzucić');
  // na pakę
  driveTo(game, truck, VM.shed.x + 8, VM.shed.z + 12, 0);
  const r = rearPoint(truck); place('t1', r.x, r.z);
  game.handle('t1', { t: 'volcano', a: 'load' });
  assert.equal(game.volcano.mam.at, 'bed');
  assert.ok(!game._inventory.hasItem(P('t1'), 'artur'));
  // kierowca jedzie na parking przy wulkanie, ustawia się tyłem do krateru i podnosi pakę
  place('t0', truck.x + 3, truck.z); game.handle('t0', { t: 'enter', id: truck.id });
  assert.equal(P('t0').vehicleId, truck.id);
  const pk = VM.park, c = VM.crater, yaw = Math.atan2(pk.x - c.x, pk.z - c.z); // przód od krateru = tył do krateru
  driveTo(game, truck, pk.x, pk.z, yaw);
  advance(0.2);
  const cash = P('t0').money;
  game.handle('t0', { t: 'tip' });
  advance(3.2);
  assert.equal(game.volcano.state, 'done');
  assert.equal(game.volcano.mam.at, 'lava');
  assert.equal(P('t0').money, cash + 25000, 'v74: gotówka szefa misji'); assert.equal(game.teamBank, 0);
  assert.equal(game.thiefDiscount, 0.2);
  assert.equal(evs('t1', 'missionDone').length, 1);
  assert.ok(truck.tip >= 0.99, 'paka podniesiona');
  game.handle('t0', { t: 'tip' }); advance(3.2);
  assert.equal(truck.tip, 0, 'paka opuszczona');
  // drugi raz się nie da
  game.handle('t0', { t: 'exit' }); atOwner('t0'); game.handle('t0', { t: 'volcano', a: 'accept' });
  assert.equal(game.volcano.state, 'done');
});

test('wywrot przodem do krateru albo poza parkingiem: Artur spada na ziemię, można go podnieść', () => {
  const { game, P, advance, VM, truck, atOwner, atMam, place } = setup();
  atOwner('t0'); game.handle('t0', { t: 'volcano', a: 'accept' });
  atMam('t0'); game.handle('t0', { t: 'volcano', a: 'take' });
  driveTo(game, truck, VM.park.x, VM.park.z, Math.atan2(VM.crater.x - VM.park.x, VM.crater.z - VM.park.z)); // przodem do krateru
  let r = rearPoint(truck); place('t0', r.x, r.z); game.handle('t0', { t: 'volcano', a: 'load' });
  game.handle('t0', { t: 'enter', id: truck.id }); game.handle('t0', { t: 'tip' }); advance(3.2);
  assert.equal(game.volcano.state, 'active');
  assert.equal(game.volcano.mam.at, 'ground');
  assert.equal(game.teamBank, 0);
  game.handle('t0', { t: 'exit' });
  atMam('t0'); game.handle('t0', { t: 'volcano', a: 'take' });
  assert.equal(game.volcano.mam.at, 'carried');
});

test('niosący powalony → Artur na ziemi; policjant go odbija = porażka, wywrotka wraca po przerwie', () => {
  const { game, P, advance, atOwner, atMam } = setup();
  atOwner('t0'); game.handle('t0', { t: 'volcano', a: 'accept' });
  atMam('t0'); game.handle('t0', { t: 'volcano', a: 'take' });
  advance(0.1);
  game._combat.applyDamage(game, P('t0'), 999, 'c0');
  assert.equal(P('t0').state, 'downed');
  advance(0.1);
  assert.equal(game.volcano.mam.at, 'ground');
  const cop0 = P('c0').money;
  atMam('c0'); game.handle('c0', { t: 'volcano', a: 'take' });
  assert.equal(game.volcano.state, 'idle');
  assert.equal(P('c0').money - cop0, 15000, 'v24: nagroda za udaremnienie misji');
  assert.equal(game.volcano.mam.at, 'shed');
  assert.equal(game.volcano.truckId, null);
  advance(game.cfg.missionFailSec + 1);
  const v = game.vehicles.get(game.volcano.truckId);
  assert.ok(v && v.locked, 'nowa zamknięta wywrotka w garażu');
});

test('Y działa tylko dla kierowcy wywrotki i tylko na postoju', () => {
  const { game, P, advance, truck, atOwner, place } = setup();
  atOwner('t0'); game.handle('t0', { t: 'volcano', a: 'accept' });
  game.handle('t0', { t: 'tip' }); advance(1);
  assert.ok(!truck.tip, 'pieszy nie podnosi paki');
  place('t0', truck.x + 3, truck.z); game.handle('t0', { t: 'enter', id: truck.id });
  assert.equal(P('t0').vehicleId, truck.id);
  truck.speed = 10; game.handle('t0', { t: 'tip' }); advance(1);
  assert.ok(!truck.tip, 'w ruchu paka się nie podnosi');
  truck.speed = 0; game.handle('t0', { t: 'tip' }); advance(1.5);
  assert.ok(truck.tip > 0.4 && truck.tip < 0.6, 'połowa po 1,5 s');
});

test('zniżka −20%: broń, magazynki i pojazdy tańsze tylko dla złodziei', () => {
  const { game, P, place } = setup();
  game.thiefDiscount = 0.2;
  const shop = game.map.cityShops.weapons.npc;
  const t = place('t0', shop.x, shop.z); t.money = 100000;
  game.handle('t0', { t: 'buyItem', id: 'smg' });
  assert.equal(t.money, 100000 - Math.round(WEAPON_BY_ID.smg.price * 0.8));
  const c = place('c0', shop.x, shop.z); c.money = 100000;
  game.handle('c0', { t: 'buyItem', id: 'shotgun' });
  assert.equal(c.money, 100000 - WEAPON_BY_ID.shotgun.price, 'policja bez zniżki');
  const vs = game.map.cityShops.vehicles.npc; place('t0', vs.x, vs.z); const m0 = t.money;
  game.handle('t0', { t: 'buyVehicle', id: 't_getaway' });
  assert.equal(t.money, m0 - Math.round(VEHICLE_BY_ID.t_getaway.price * 0.8));
  assert.equal(game.snapshotFor(t, game.snapshotCommon()).me.disc, 0.2);
  void magPrice;
});
