import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { KMH } from '../shared/vehicles.js';
import { heightAt } from '../shared/map.js';

const firstTarget = (game, type) => game.map.targets.find((t) => t.type === type);

test('napad: 20 s, alarm po 5 s, łup i cooldown', () => {
  const { game, advance, place, evs, P } = makeGame();
  const t = firstTarget(game, 'pawn');
  place('t0', t.x, t.z);
  game.handle('t0', { t: 'interact' });
  assert.ok(game.heists.has(t.id));
  advance(4.9);
  assert.equal(evs('c0', 'heistAlert').length, 0, 'alarm za wcześnie');
  advance(0.3);
  const alert = evs('c0', 'heistAlert');
  assert.equal(alert.length, 1);
  assert.equal(alert[0].tg, t.id);
  assert.equal(evs('t1', 'heistAlert').length, 0, 'złodzieje nie dostają alarmu');
  advance(14.6);
  assert.equal(P('t0').money, 0, 'łup przed czasem');
  advance(0.3);
  assert.ok(P('t0').money >= 6000 && P('t0').money <= 9000, `łup lombardu: ${P('t0').money}`);
  assert.equal(game.stats.heists, 1);
  assert.equal(P('t0').stolen, P('t0').money);
  // cooldown
  game.handle('t0', { t: 'interact' });
  assert.equal(game.heists.has(t.id), false);
  advance(game.cfg.heistCooldownSec + 0.1, 0.5);
  place('t0', t.x, t.z);
  game.handle('t0', { t: 'interact' });
  assert.ok(game.heists.has(t.id));
});

test('napad przerwany po wyjściu ze strefy – bez nagrody', () => {
  const { game, advance, place, P } = makeGame();
  const t = firstTarget(game, 'shop');
  place('t0', t.x, t.z);
  game.handle('t0', { t: 'interact' });
  advance(10);
  place('t0', t.x + 20, t.z);
  advance(0.1);
  assert.equal(game.heists.size, 0);
  advance(15);
  assert.equal(P('t0').money, 0);
  assert.equal(game.stats.heistsFailed, 1);
});

test('napad wymaga łomu w ręku', () => {
  const { game, place, P } = makeGame();
  const t = firstTarget(game, 'shop');
  P('t0').weapons.revolver = { mag: 6, reserve: 24 }; P('t0').cur = 'revolver';
  place('t0', t.x, t.z);
  game.handle('t0', { t: 'interact' });
  assert.equal(game.heists.size, 0);
});

function aimAt(shooter, target) {
  const ox = shooter.x, oy = shooter.y + 1.4, oz = shooter.z;
  return { t: 'shoot', ox, oy, oz, dx: target.x - ox, dy: target.y + 1.0 - oy, dz: target.z - oz };
}

test('walka: powalenie, a strzał w powalonego = zatrzymanie, nagroda zależy od gotówki', () => {
  const { game, advance, place, P } = makeGame();
  const cop = place('c0', 0, 0), th = place('t0', 0, 10);
  // odsuń się od budynków – sprawdź, że pole jest puste
  th.money = 4000; th.stolen = 4000;
  let shots = 0;
  while (th.state === 'alive' && shots < 20) { game.handle('c0', aimAt(cop, th)); advance(0.25); shots++; if (P('c0').weapons.glock.mag === 0) { game.handle('c0', { t: 'reload' }); advance(2); } }
  assert.equal(th.state, 'downed', `stan po ${shots} strzałach: ${th.state}, hp ${th.hp}`);
  assert.ok(shots >= 5 && shots <= 7, `Glock 18 dmg -> 6 trafień, było ${shots}`);
  advance(0.3);
  game.handle('c0', aimAt(cop, th));
  assert.equal(th.state, 'jailed');
  assert.equal(th.money, 0);
  assert.equal(cop.money, game.cfg.arrestBaseReward + 2000);
  assert.equal(cop.arrests, 1);
  const j = game.map.bases.police.jail;
  assert.ok(Math.abs(th.x - j.x) < j.w / 2 && Math.abs(th.z - j.z) < j.d / 2, 'złodziej w celi');
});

test('kajdanki: każdy policjant skuwa osłabionego złodzieja (HP ≤ 40)', () => {
  const { game, place } = makeGame();
  const cop = place('c0', 0, 0), th = place('t0', 0, 2);
  assert.ok(cop.weapons.glock && cop.weapons.taser, 'policja startuje z Glockiem i taserem');
  th.hp = 80;
  game.handle('c0', { t: 'interact' });
  assert.equal(th.state, 'alive', 'zdrowego nie skuwa');
  th.hp = 35;
  game.handle('c0', { t: 'interact' });
  assert.equal(th.state, 'jailed');
});

test('kaucja: 50% ukradzionej kwoty, płaci kolega, wraca do bazy', () => {
  const { game, place, P } = makeGame();
  const th = P('t0'), mate = P('t1'), cop = P('c0');
  th.stolen = 10000; th.money = 0;
  game._arrests.arrest(game, th, cop);
  assert.equal(th.state, 'jailed');
  mate.bank = 4000;
  game.handle('t1', { t: 'bail', target: 't0' });
  assert.equal(th.state, 'jailed', 'za mało pieniędzy');
  mate.bank = 6000;
  game.handle('t1', { t: 'bail', target: 't0' });
  assert.equal(th.state, 'alive');
  assert.equal(mate.bank, 1000);
  const b = game.map.bases.thieves;
  assert.ok(Math.abs(th.z - b.spawn.z) < 10);
  // minimalna kaucja
  const fresh = P('t1'); fresh.stolen = 0;
  game._arrests.arrest(game, fresh, cop);
  assert.equal(game._arrests.bailAmount(game, fresh), game.cfg.bailMin);
});

test('koniec gry: wszyscy złodzieje w areszcie jednocześnie -> wygrywa policja', () => {
  const { game, P, advance, msgs } = makeGame();
  game._arrests.arrest(game, P('t0'), P('c0'));
  advance(0.1);
  assert.equal(game.ended, false);
  game._arrests.arrest(game, P('t1'), P('c1'));
  advance(0.1);
  assert.equal(game.ended, true);
  assert.equal(game.result.winner, 'police');
  assert.equal(game.result.reason, 'all_jailed');
  assert.equal(game.result.arrests, 2);
  assert.ok(msgs('t0', 'end').length === 1);
});

test('koniec gry po czasie: próg łupu decyduje', () => {
  const a = makeGame({ config: { roundDurationSec: 60 } });
  a.game.stats.totalLoot = 100000;
  a.advance(61, 0.5);
  assert.equal(a.game.result.winner, 'thieves');
  const b = makeGame({ config: { roundDurationSec: 60 } });
  b.game.stats.totalLoot = 99999;
  b.advance(61, 0.5);
  assert.equal(b.game.result.winner, 'police');
  assert.equal(b.game.result.reason, 'time');
  assert.ok(b.game.result.best);
});

test('fotoradar: zgłasza szybkiego złodzieja, ignoruje policję, ma cooldown', () => {
  const { game, advance, evs, P } = makeGame();
  const cam = game.map.cameras[0];
  // radiowóz policji pędzi przez radar
  const cop = P('c0');
  const pv = { id: 900, def: 'p_gt', team: 'police', owner: 'c0', x: cam.rx, y: 0, z: cam.rz, yaw: 0, speed: 50, hp: 200, driver: 'c0', occupants: ['c0', null], siren: false };
  game.vehicles.set(pv.id, pv); cop.vehicleId = pv.id;
  advance(0.1);
  assert.equal(evs('c1', 'camera').length, 0);
  game.vehicles.delete(pv.id); cop.vehicleId = null;
  // złodziej poniżej limitu
  const tv = { id: 901, def: 't_shadow', team: 'thieves', owner: 't0', x: cam.rx, y: 0, z: cam.rz, yaw: 0, speed: 70 * KMH, hp: 180, driver: 't0', occupants: ['t0', null], siren: false };
  game.vehicles.set(tv.id, tv); P('t0').vehicleId = tv.id;
  advance(0.1);
  assert.equal(evs('c1', 'camera').length, 0);
  tv.speed = 130 * KMH;
  advance(0.1);
  const e = evs('c1', 'camera');
  assert.equal(e.length, 1);
  assert.match(e[0].text, /130 km\/h/);
  assert.ok(e[0].dir);
  advance(1);
  assert.equal(evs('c1', 'camera').length, 1, 'cooldown');
  assert.equal(evs('t0', 'camera').length, 0);
});

test('walidacja ruchu: teleport odrzucony, normalny krok przyjęty', () => {
  const { game, advance, P, msgs } = makeGame();
  const p = P('t0');
  const x0 = p.x, z0 = p.z;
  advance(0.1);
  game.handle('t0', { t: 'st', seq: p.tpSeq, x: x0 + 300, y: 0, z: z0, yaw: 0 });
  assert.equal(p.x, x0);
  assert.equal(msgs('t0', 'tp').length, 1);
  advance(0.1);
  game.handle('t0', { t: 'st', seq: p.tpSeq, x: x0 + 0.8, y: 0, z: z0, yaw: 0 });
  assert.equal(p.x, x0 + 0.8);
});

test('sklepy: zakup tylko w sklepie i za własne pieniądze; darmowe auto w garażu', () => {
  const { game, place, P } = makeGame();
  const cop = P('c0');
  assert.ok(cop.garage.has('p_compact'));
  const b = game.map.bases.police;
  cop.money = 8500;
  place('c0', 0, 0);
  game.handle('c0', { t: 'buyWeapon', id: 'shotgun' });
  assert.equal(cop.weapons.shotgun, undefined, 'poza sklepem');
  place('c0', b.weaponShop.zone.x, b.weaponShop.zone.z);
  game.handle('c0', { t: 'buyWeapon', id: 'sniper' });
  assert.equal(cop.weapons.sniper, undefined, 'za drogo');
  game.handle('c0', { t: 'buyWeapon', id: 'rifle' });
  assert.equal(cop.weapons.rifle, undefined, 'broń złodziei');
  game.handle('c0', { t: 'buyWeapon', id: 'shotgun' });
  assert.ok(cop.weapons.shotgun);
  assert.equal(cop.money, 1000);
  // pojazdy
  place('c0', b.vehicleShop.zone.x, b.vehicleShop.zone.z);
  cop.money = 4000;
  game.handle('c0', { t: 'buyVehicle', id: 'p_scout' });
  assert.ok(cop.garage.has('p_scout'));
  game.handle('c0', { t: 'spawnVehicle', id: 'p_scout' });
  assert.ok(cop.activeVehicle);
  const v = game.vehicles.get(cop.activeVehicle);
  game.handle('c0', { t: 'enter', id: v.id });
  assert.equal(cop.vehicleId, null, 'za daleko od pojazdu');
  place('c0', v.x + 2, v.z);
  game.handle('c0', { t: 'enter', id: v.id });
  assert.equal(cop.vehicleId, v.id);
  assert.equal(v.driver, 'c0');
});

test('pensja policji co 2 minuty, złodziej chowa łup w bazie', () => {
  const { game, advance, P, place } = makeGame();
  advance(game.cfg.policeSalaryIntervalSec + 0.1, 0.5);
  assert.equal(P('c0').money, game.cfg.policeSalary);
  assert.equal(P('t0').money, 0);
  const th = P('t0'); th.money = 3000;
  const b = game.map.bases.thieves;
  place('t0', b.spawn.x, b.spawn.z);
  advance(0.1);
  assert.equal(th.money, 0);
  assert.equal(th.bank, 3000);
});

test('rozłączenie całej drużyny kończy grę walkowerem', () => {
  const { game, advance } = makeGame({ police: 1, thieves: 1 });
  game.setDisconnected('c0', true);
  advance(0.1);
  assert.equal(game.result.winner, 'thieves');
  assert.equal(game.result.reason, 'forfeit');
});

test('przelewy domyślnie wyłączone', () => {
  const { game, P } = makeGame();
  P('t0').bank = 1000;
  game.handle('t0', { t: 'transfer', to: 't1', amount: 500 });
  assert.equal(P('t1').bank, 0);
  game.cfg.allowMoneyTransfer = true;
  game.handle('t0', { t: 'transfer', to: 't1', amount: 500 });
  assert.equal(P('t1').bank, 500);
});

test('reflektor helikoptera podświetla złodzieja', () => {
  const { game, advance, P, evs } = makeGame();
  const th = P('t0'); th.x = 300; th.z = 0;
  game.vehicles.set(950, { id: 950, def: 'p_heli', team: 'police', owner: 'c0', x: 305, y: heightAt(game.map, 305, 0) + 30, z: 0, yaw: 0, speed: 0, hp: 200, driver: 'c0', occupants: ['c0', null], siren: false });
  advance(0.1);
  assert.ok(th.spottedUntil > game.now);
  assert.equal(evs('c1', 'spot').length, 1);
});

test('taser: paraliżuje złodzieja, który nie może strzelać ani się ruszać, i pozwala go skuć', () => {
  const { game, place, advance } = makeGame();
  const cop = place('c0', 0, 0), th = place('t0', 0, 6);
  cop.cur = 'taser';
  const hp0 = th.hp;
  game.handle('c0', { t: 'shoot', ox: cop.x, oy: cop.y + 1.4, oz: cop.z, dx: 0, dy: (th.y - cop.y - 0.4) / 6, dz: 1 });
  assert.ok(th.stunnedUntil > game.now, 'złodziej sparaliżowany');
  assert.ok(th.hp >= hp0 - 10, 'taser nie zabija');
  game.handle('t0', { t: 'shoot', ox: th.x, oy: th.y + 1.5, oz: th.z, dx: 0, dy: 0, dz: -1 });
  assert.equal(th.lastShot, -99, 'nie strzela');
  place('c0', 0, 4.5);
  game.handle('c0', { t: 'interact' });
  assert.equal(th.state, 'jailed', 'sparaliżowanego można skuć');
  assert.equal(th.stunnedUntil, 0);
});
