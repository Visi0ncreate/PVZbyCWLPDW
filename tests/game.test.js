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

test('walka: powalenie, a strzał w powalonego = eliminacja, policjant dostaje 30% gotówki', () => {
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
  assert.equal(th.state, 'alive', 'wyeliminowany złodziej odradza się');
  assert.equal(th.money, 0, 'gotówka przy sobie przepada');
  assert.equal(cop.money, 1200, '30% z $4000');
  assert.equal(cop.arrests, 0);
  assert.equal(game.stats.eliminations, 1);
  const inBase = game.map.thiefBases.some((b) => Math.hypot(th.x - b.spawn.x, th.z - b.spawn.z) < 10);
  assert.ok(inBase, 'odrodzenie w kryjówce złodziei');
});

test('wykrwawienie: 30% dla policjanta, który powalił złodzieja; bez podwójnej nagrody', () => {
  const { game, advance, place, P } = makeGame();
  const cop = place('c0', 0, 0), th = place('t0', 0, 10);
  th.money = 5000;
  while (th.state === 'alive') { game.handle('c0', aimAt(cop, th)); advance(0.3); if (cop.weapons.glock.mag === 0) { game.handle('c0', { t: 'reload' }); advance(2); } }
  assert.equal(th.downedBy, 'c0');
  advance(game.cfg.thiefDownedSec + 0.5, 0.25);
  assert.equal(th.state, 'alive');
  assert.equal(cop.money, 1500);
  // drugie rozliczenie tego samego "życia" nic nie daje
  const r = game._arrests.settle(game, th, cop, 0.3);
  assert.ok(r, 'nowe życie po odrodzeniu');
  assert.equal(r.seized, 0);
  assert.equal(game._arrests.settle(game, th, cop, 0.3), null, 'to samo życie nie jest rozliczane dwa razy');
  assert.equal(cop.money, 1500);
});

test('zatrzymanie: 60% gotówki dla policjanta, cela, odsiadka z licznikiem, wyjście do kryjówki', () => {
  const { game, advance, place, P, evs } = makeGame({ config: { jailUnlimited: false, bailOfThreshold: 0 } }); // stary tryb (odsiadka, kaucja od łupu) – nadal dostępny w config
  const cop = place('c0', 0, 0), th = place('t0', 0, 2);
  th.money = 10000; th.hp = 30;
  game.handle('c0', { t: 'interact' });
  assert.equal(th.state, 'jailed');
  assert.equal(th.money, 0);
  assert.equal(cop.money, 6000, '60% z $10000');
  assert.equal(cop.arrests, 1);
  // drugi policjant w tym samym miejscu nic już nie dostaje
  const cop2 = place('c1', 0, 1);
  game._arrests.arrest(game, th, cop2);
  assert.equal(cop2.money, 0);
  const j = game.map.bases.police.jail;
  assert.ok(Math.abs(th.x - j.x) < j.w / 2 && Math.abs(th.z - j.z) < j.d / 2, 'złodziej w celi');
  const sentence = game.cfg.jailBaseSec + 10 * game.cfg.jailPerThousandSec;
  assert.equal(Math.round(th.jailUntil - game.now), sentence);
  game.broadcastSnapshots();
  advance(1);
  assert.ok(evs('t1', 'arrest').some((e) => /Kaucja/.test(e.text)));
  advance(sentence - 2, 0.5);
  assert.equal(th.state, 'jailed');
  advance(2, 0.5);
  assert.equal(th.state, 'alive', 'po odsiadce wychodzi');
  const home = game.map.thiefBases[th.homeBase];
  assert.ok(Math.hypot(th.x - home.spawn.x, th.z - home.spawn.z) < 10, 'wraca do swojej kryjówki');
  // maksymalna odsiadka
  assert.equal(game._arrests.sentenceFor(game, 1e9), game.cfg.jailMaxSec);
});

test('odbijanie z aresztu: kolega stoi 12 s przy drzwiach, policja dostaje alarm', () => {
  const { game, advance, place, P, evs } = makeGame();
  const th = P('t0'), mate = P('t1');
  game._arrests.arrest(game, th, P('c0'));
  const d = game.map.bases.police.jailDoor;
  place('t1', d.x, d.z);
  game.handle('t1', { t: 'interact' });
  assert.ok(game.breakout, 'odbijanie trwa');
  assert.ok(evs('c1', 'heistAlert').some((e) => /odbić/.test(e.text)), 'alarm dla policji');
  advance(5);
  place('t1', d.x + 20, d.z);
  advance(0.1);
  assert.equal(game.breakout, null, 'przerwane po odejściu');
  assert.equal(th.state, 'jailed');
  place('t1', d.x, d.z);
  game.handle('t1', { t: 'interact' });
  advance(game.cfg.breakoutSec + 0.2);
  assert.equal(th.state, 'alive', 'odbity');
  assert.ok(Math.hypot(th.x - d.x, th.z - d.z) < 6, 'stoi przed drzwiami aresztu');
  assert.equal(game.stats.breakouts, 1);
});

test('kajdanki: potrzebny przedmiot "Kajdanki"; skuwa osłabionego złodzieja (HP ≤ 40)', () => {
  const { game, place, evs } = makeGame();
  const cop = place('c0', 0, 0), th = place('t0', 0, 2);
  assert.ok(cop.weapons.glock && cop.weapons.taser, 'policja startuje z Glockiem i taserem');
  assert.deepEqual(cop.inv.slice(0, 3).map((e) => e.id), ['glock', 'taser', 'cuffs']);
  th.hp = 80;
  game.handle('c0', { t: 'interact' });
  assert.equal(th.state, 'alive', 'zdrowego nie skuwa');
  th.hp = 35;
  // bez kajdanek – nie da się
  const saved = cop.inv[2]; cop.inv[2] = null;
  game.handle('c0', { t: 'interact' });
  assert.equal(th.state, 'alive');
  assert.ok(evs('c0', 'error').some((e) => /kajdanek/.test(e.text)));
  cop.inv[2] = saved;
  game.handle('c0', { t: 'interact' });
  assert.equal(th.state, 'jailed');
});

test('kaucja: 50% ukradzionej kwoty, płaci kolega, wraca do bazy', () => {
  const { game, place, P } = makeGame({ config: { jailUnlimited: false, bailOfThreshold: 0 } }); // stary tryb (odsiadka, kaucja od łupu) – nadal dostępny w config
  const th = P('t0'), mate = P('t1'), cop = P('c0');
  th.stolen = 10000; th.money = 0;
  game._arrests.arrest(game, th, cop);
  assert.equal(th.state, 'jailed');
  mate.money = 4000;
  game.handle('t1', { t: 'bail', target: 't0' });
  assert.equal(th.state, 'jailed', 'za mało pieniędzy');
  mate.money = 6000;
  game.handle('t1', { t: 'bail', target: 't0' });
  assert.equal(th.state, 'alive');
  assert.equal(mate.money, 1000);
  const b = game.map.thiefBases[th.homeBase];
  assert.ok(Math.hypot(th.x - b.spawn.x, th.z - b.spawn.z) < 10);
  // kaucja z sejfu drużyny (może zapłacić nawet sam więzień)
  game._arrests.arrest(game, th, cop);
  game.teamBank = 4000;
  game.handle('t0', { t: 'bail', target: 't0', source: 'bank' });
  assert.equal(th.state, 'jailed', 'w sejfie za mało');
  game.teamBank = 7000;
  game.handle('t0', { t: 'bail', target: 't0', source: 'bank' });
  assert.equal(th.state, 'alive');
  assert.equal(game.teamBank, 2000);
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
  assert.equal(game.ended, false, 'v66: najpierw gra zwalnia');
  advance(game.cfg.endSlowSec);
  assert.equal(game.ended, true);
  assert.equal(game.result.winner, 'police');
  assert.equal(game.result.reason, 'all_jailed');
  assert.equal(game.result.arrests, 2);
  assert.ok(msgs('t0', 'end').length === 1);
});

test('koniec gry po czasie: próg łupu decyduje', () => {
  const a = makeGame({ config: { roundDurationSec: 60 } });
  a.game.teamBank = 100000;
  a.advance(61, 0.5);
  assert.equal(a.game.result.winner, 'thieves');
  const b = makeGame({ config: { roundDurationSec: 60 } });
  b.game.teamBank = 99999;
  b.game.players.get('t0').money = 50000; // gotówka przy sobie się nie liczy – tylko sejf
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
  const tv = { id: 901, def: 't_wicher', team: 'thieves', owner: 't0', x: cam.rx, y: 0, z: cam.rz, yaw: 0, speed: 70 * KMH, hp: 180, driver: 't0', occupants: ['t0', null], siren: false };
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

test('sklepy: zakup tylko u NPC i za własne pieniądze; darmowe auto w garażu', () => {
  const { game, place, P } = makeGame();
  const cop = P('c0');
  assert.ok(cop.garage.has('p_compact'));
  const b = game.map.bases.police;
  cop.money = 8500;
  place('c0', 0, 0);
  game.handle('c0', { t: 'buyWeapon', id: 'shotgun' });
  assert.equal(cop.weapons.shotgun, undefined, 'poza sklepem');
  place('c0', b.npc.x, b.npc.z + 1.5);
  game.handle('c0', { t: 'buyWeapon', id: 'shotgun' });
  assert.ok(!cop.owned.has('shotgun'), 'v13: w bazie nie ma sklepu');
  const gs = game.map.cityShops.weapons;
  place('c0', gs.zone.x, gs.zone.z);
  game.handle('c0', { t: 'buyWeapon', id: 'sniper' });
  assert.ok(!cop.owned.has('sniper'), 'za drogo');
  game.handle('c0', { t: 'buyWeapon', id: 'rifle' });
  assert.ok(!cop.owned.has('rifle'), 'broń złodziei');
  game.handle('c0', { t: 'buyWeapon', id: 'shotgun' });
  assert.ok(cop.owned.has('shotgun'));
  assert.equal(cop.weapons.shotgun, undefined, 'broń odbiera się w bazie');
  assert.equal(cop.money, 4000);
  // pojazdy: salon w Jaśle, wyjęcie w garażu bazy
  place('c0', b.garage.zone.x, b.garage.zone.z);
  cop.money = 4000;
  game.handle('c0', { t: 'buyVehicle', id: 'p_scout' });
  assert.ok(!cop.garage.has('p_scout'), 'v13: w bazie nie ma salonu');
  const vs = game.map.cityShops.vehicles;
  place('c0', vs.zone.x, vs.zone.z);
  game.handle('c0', { t: 'buyVehicle', id: 't_rat' });
  assert.ok(!cop.garage.has('t_rat'), 'model złodziei');
  game.handle('c0', { t: 'buyVehicle', id: 'p_scout' });
  assert.ok(cop.garage.has('p_scout'));
  assert.equal(cop.money, 1000);
  game.handle('c0', { t: 'spawnVehicle', id: 'p_scout' });
  assert.equal(cop.activeVehicle, null, 'z salonu nie wyjmuje się pojazdu');
  place('c0', b.garage.zone.x, b.garage.zone.z);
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

test('pensja policji co 2 minuty', () => {
  const { game, advance, P } = makeGame();
  advance(game.cfg.policeSalaryIntervalSec + 0.1, 0.5);
  assert.equal(P('c0').money, game.cfg.policeSalary);
  assert.equal(P('t0').money, 0);
});

test('sejf drużyny: wpłata w dowolnej z 3 kryjówek, wspólne konto, wypłata, tylko przy sejfie', () => {
  const { game, advance, P, place } = makeGame();
  const a = P('t0'), b = P('t1');
  a.money = 3000;
  const [b1, b2, b3] = game.map.thiefBases;
  place('t0', b1.spawn.x, b1.spawn.z);
  advance(0.2);
  assert.equal(a.money, 3000, 'brak automatycznej wpłaty');
  game.handle('t0', { t: 'deposit', amount: 'all' });
  assert.equal(a.money, 3000, 'za daleko od sejfu');
  place('t0', b1.safe.zone.x, b1.safe.zone.z);
  game.handle('t0', { t: 'deposit', amount: 1000 });
  game.handle('t0', { t: 'deposit', amount: 'all' });
  game.handle('t0', { t: 'deposit', amount: 'all' });
  assert.equal(a.money, 0);
  assert.equal(game.teamBank, 3000, 'bez podwójnych wpłat');
  game.handle('t0', { t: 'deposit', amount: -500 });
  assert.equal(game.teamBank, 3000);
  // kolega wypłaca w innej kryjówce
  place('t1', b3.safe.zone.x, b3.safe.zone.z);
  game.handle('t1', { t: 'withdraw', amount: 5000 });
  assert.equal(b.money, 3000, 'wypłata nie większa niż stan sejfu');
  assert.equal(game.teamBank, 0);
  // pieniądze w sejfie są bezpieczne przy zatrzymaniu
  place('t1', b2.safe.zone.x, b2.safe.zone.z);
  game.handle('t1', { t: 'deposit', amount: 2000 });
  game._arrests.arrest(game, b, P('c0'));
  assert.equal(game.teamBank, 2000);
  assert.equal(P('c0').money, 600, '60% z $1000 przy sobie');
  // policja nie ma dostępu do sejfu
  place('c0', b1.safe.zone.x, b1.safe.zone.z);
  game.handle('c0', { t: 'withdraw', amount: 'all' });
  assert.equal(game.teamBank, 2000);
});

test('NPC: kwatermistrz wydaje darmowy sprzęt, sklep z bronią sprzedaje apteczki i wytrychy', () => {
  const { game, place, P } = makeGame();
  const cop = P('c0'), hq = game.map.bases.police;
  game.handle('c0', { t: 'claimGear', id: 'medkit' });
  assert.equal(game._inventory.countItem(cop, 'medkit'), 0, 'daleko od kwatermistrza');
  place('c0', hq.npc.x, hq.npc.z + 1.5);
  game.handle('c0', { t: 'claimGear', id: 'medkit' });
  game.handle('c0', { t: 'claimGear', id: 'medkit' });
  assert.equal(game._inventory.countItem(cop, 'medkit'), 1, 'darmowy przydział tylko raz');
  // utracone kajdanki można odebrać ponownie
  game._inventory.takeFromSlot(cop, game._inventory.slotOf(cop, 'cuffs'));
  game.handle('c0', { t: 'claimGear', id: 'cuffs' });
  assert.ok(game._inventory.hasItem(cop, 'cuffs'));
  game.handle('c0', { t: 'claimGear', id: 'lockpick' });
  assert.equal(game._inventory.hasItem(cop, 'lockpick'), false);
  const th = P('t0');
  place('t0', game.map.thiefBases[0].npc.x, game.map.thiefBases[0].npc.z + 1.5);
  th.money = 2500;
  game.handle('t0', { t: 'buyItem', id: 'medkit' });
  assert.equal(th.money, 2500, 'v13: magazynier nie sprzedaje');
  const gs = game.map.cityShops.weapons;
  place('t0', gs.zone.x, gs.zone.z);
  for (let k = 0; k < 3; k++) { th.money = 2500; game.handle('t0', { t: 'buyItem', id: 'medkit' }); assert.equal(th.money, 1900); }
  assert.equal(game._inventory.countItem(th, 'medkit'), 3);
  game.handle('t0', { t: 'buyItem', id: 'shotgun' });
  assert.equal(game._inventory.hasItem(th, 'shotgun'), false, 'broń policji');
  game.handle('t0', { t: 'buyItem', id: 'lockpick' });
  assert.equal(game._inventory.hasItem(th, 'lockpick'), false, 'za mało gotówki');
  th.money = 2500;
  game.handle('t0', { t: 'buyItem', id: 'lockpick' });
  assert.ok(game._inventory.hasItem(th, 'lockpick'));
  assert.equal(th.money, 0);
  // wytrych skraca napad
  const t = game.map.targets.find((x) => x.type === 'fuel');
  place('t0', t.x, t.z);
  game.handle('t0', { t: 'interact' });
  assert.equal(game.heists.get(t.id).dur, game.cfg.heistDurationSec * game.cfg.lockpickFactor);
});

test('ekwipunek: pasek 1–5, przesuwanie, wyrzucanie, podnoszenie, wyścig o przedmiot', () => {
  const { game, place, P, evs } = makeGame();
  const cop = P('c0'), cop2 = P('c1'), th = P('t0');
  // wybór slotu
  game.handle('c0', { t: 'select', slot: 1 });
  assert.equal(cop.cur, 'taser');
  game.handle('c0', { t: 'select', slot: 4 });
  assert.equal(cop.cur, null, 'pusty slot = puste ręce');
  // przesunięcie: taser do plecaka, kajdanki na 2
  game.handle('c0', { t: 'invMove', from: 1, to: 10 });
  assert.equal(cop.inv[10].id, 'taser');
  assert.equal(cop.inv[1], null);
  game.handle('c0', { t: 'invMove', from: 2, to: 1 });
  assert.equal(cop.inv[1].id, 'cuffs');
  // zamiana miejsc
  game.handle('c0', { t: 'invMove', from: 0, to: 1 });
  assert.equal(cop.inv[0].id, 'cuffs'); assert.equal(cop.inv[1].id, 'glock');
  assert.equal(cop.prefSlots.glock, 1);
  // zapamiętany układ z przeglądarki
  game.handle('c1', { t: 'invLayout', layout: { cuffs: 0, glock: 4, hack: 3, taser: 99 } });
  assert.equal(cop2.inv[0].id, 'cuffs'); assert.equal(cop2.inv[4].id, 'glock');
  // wyrzucenie
  place('c0', 0, 0); place('c1', 1, 0); place('t0', 0, 1);
  cop.weapons.glock.mag = 3;
  game.handle('c0', { t: 'drop', slot: 1 });
  assert.equal(game._inventory.hasItem(cop, 'glock'), false);
  assert.equal(cop.weapons.glock, undefined);
  assert.equal(game.groundItems.size, 1);
  const gi = [...game.groundItems.values()][0];
  assert.equal(gi.item, 'glock');
  // dwóch graczy naraz – tylko pierwszy dostaje przedmiot
  game.handle('t0', { t: 'pickup', id: gi.id });
  game.handle('c1', { t: 'pickup', id: gi.id });
  assert.ok(game._inventory.hasItem(th, 'glock'), 'złodziej był pierwszy');
  assert.equal(th.weapons.glock.mag, 3, 'amunicja zostaje z bronią');
  assert.equal(game.groundItems.size, 0);
  assert.ok(evs('c1', 'error').some((e) => /szybszy/.test(e.text)));
  // pieniędzy nie da się wyrzucić (nie są przedmiotem), za daleko = brak podniesienia
  th.money = 500;
  game.handle('t0', { t: 'drop', slot: game._inventory.slotOf(th, 'glock') });
  const g2 = [...game.groundItems.values()][0];
  place('c1', 50, 50);
  game.handle('c1', { t: 'pickup', id: g2.id });
  assert.equal(game.groundItems.size, 1);
  assert.equal(th.money, 500);
  // przedmioty znikają po czasie
  advanceBy(game, 301);
  assert.equal(game.groundItems.size, 0);
});

function advanceBy(game, sec) { const c = game.clock; const t0 = c(); game.clock = () => t0 + sec; game.tick(); }

test('apteczka leczy 50 HP i znika z ekwipunku', () => {
  const { game, place, P } = makeGame();
  const th = P('t0'), gs = game.map.cityShops.weapons;
  place('t0', gs.zone.x, gs.zone.z); th.money = 600;
  game.handle('t0', { t: 'buyItem', id: 'medkit' });
  const slot = game._inventory.slotOf(th, 'medkit');
  assert.ok(slot >= 0 && slot < 5, 'trafia na pasek');
  th.hp = 30;
  game.handle('t0', { t: 'select', slot });
  game.handle('t0', { t: 'shoot', ox: th.x, oy: th.y + 1.4, oz: th.z, dx: 0, dy: 0, dz: 1 });
  assert.equal(th.hp, 80);
  assert.equal(game._inventory.hasItem(th, 'medkit'), false);
});

test('napad na Stację Paliw daje łup z jego zakresu (v29: Cichy Sklep to już misja, nie napad)', () => {
  const { game, advance, place, P } = makeGame();
  assert.equal(game.map.targets.some((x) => x.type === 'store'), false);
  for (const [type, range] of [['fuel', game.cfg.lootFuel]]) {
    const t = game.map.targets.find((x) => x.type === type);
    const th = P('t0'); th.money = 0;
    place('t0', t.x, t.z);
    game.handle('t0', { t: 'interact' });
    assert.ok(game.heists.has(t.id), type);
    advance(game.cfg.heistDurationSec + 0.2);
    assert.ok(th.money >= range[0] && th.money <= range[1], `${type}: ${th.money}`);
  }
});

test('rozłączenie całej drużyny kończy grę walkowerem (po czasie na powrót)', () => {
  const { game, advance } = makeGame({ police: 1, thieves: 1 });
  game.setDisconnected('c0', true);
  advance(0.1);
  assert.equal(game.ended, false, 'odświeżenie strony nie kończy od razu rundy');
  advance(game.cfg.forfeitGraceSec);
  assert.equal(game.result.winner, 'thieves');
  assert.equal(game.result.reason, 'forfeit');
});

test('powrót przed upływem czasu – runda trwa dalej', () => {
  const { game, advance } = makeGame({ police: 1, thieves: 1 });
  game.setDisconnected('c0', true);
  advance(5);
  game.setDisconnected('c0', false);
  advance(game.cfg.forfeitGraceSec + 1);
  assert.equal(game.ended, false);
});

test('wyjście z gry (usunięcie z lobby) – walkower od razu', () => {
  const { game, advance } = makeGame({ police: 1, thieves: 1 });
  game.removePlayer('c0');
  advance(0.1);
  assert.equal(game.result.winner, 'thieves');
  assert.equal(game.result.reason, 'forfeit');
});

test('przelewy domyślnie wyłączone', () => {
  const { game, P } = makeGame();
  P('t0').money = 1000;
  game.handle('t0', { t: 'transfer', to: 't1', amount: 500 });
  assert.equal(P('t1').money, 0);
  game.cfg.allowMoneyTransfer = true;
  game.handle('t0', { t: 'transfer', to: 't1', amount: 500 });
  assert.equal(P('t1').money, 500);
  assert.equal(P('t0').money, 500);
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
