// v25: tuning pojazdów w garażach baz i ranking po rundzie.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeGame } from './helpers.js';
import { VEHICLE_BY_ID, freeVehicleFor } from '../shared/vehicles.js';
import { tunedDef, ENGINE_LEVELS, ARMOR_LEVELS, PAINT_PRICE, PAINTS, unpackTune, packTune } from '../shared/tuning.js';
import { awardsFor } from '../server/game.js';

const garageOf = (game, p) => (p.team === 'police' ? game.map.bases.police : game.map.thiefBases[p.homeBase]).garage.zone;

test('tuning: tylko w garażu bazy, kolejne poziomy, płaci gotówką, max 3', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const { game } = ctx;
  const p = ctx.P('c0'), id = freeVehicleFor('police').id;
  p.money = 100000;
  // z daleka – nic
  ctx.place('c0', 0, 0);
  game.handle('c0', { t: 'tune', id, part: 'e' });
  assert.equal(p.money, 100000);
  assert.ok(ctx.evs('c0', 'error').some((e) => /garażu swojej bazy/.test(e.text)));
  const z = garageOf(game, p);
  ctx.place('c0', z.x, z.z);
  game.handle('c0', { t: 'tune', id, part: 'e' });
  game.handle('c0', { t: 'tune', id, part: 'e' });
  assert.equal(p.tuning[id].e, 2);
  assert.equal(p.money, 100000 - ENGINE_LEVELS[0].price - ENGINE_LEVELS[1].price);
  game.handle('c0', { t: 'tune', id, part: 'e' });
  const m = p.money;
  game.handle('c0', { t: 'tune', id, part: 'e' }); // ponad max
  assert.equal(p.tuning[id].e, 3); assert.equal(p.money, m);
  // pojazd spoza garażu gracza / obcej drużyny – nie
  game.handle('c0', { t: 'tune', id: 'p_gt', part: 'a' });
  game.handle('c0', { t: 'tune', id: freeVehicleFor('thieves').id, part: 'a' });
  assert.equal(p.money, m);
  // brak gotówki
  p.money = 10;
  game.handle('c0', { t: 'tune', id, part: 'a' });
  assert.equal(p.tuning[id].a, 0);
});

test('tuning: wyjęty pojazd ma szybszy silnik, więcej HP, lakier, mniej obrażeń od kul', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const { game } = ctx;
  const p = ctx.P('t0'), id = freeVehicleFor('thieves').id, base = VEHICLE_BY_ID[id];
  p.money = 200000;
  const z = garageOf(game, p);
  ctx.place('t0', z.x, z.z);
  game.handle('t0', { t: 'spawnVehicle', id });
  const v = game.vehicles.get(p.activeVehicle);
  assert.equal(v.hp, base.hp);
  v.hp = base.hp - 50;
  game.handle('t0', { t: 'tune', id, part: 'a' }); // od razu na aucie: maksimum rośnie, uszkodzenie zostaje
  const t1 = tunedDef(base, p.tuning[id]);
  assert.equal(t1.hp, Math.round(base.hp * ARMOR_LEVELS[0].hp));
  assert.equal(v.hp, t1.hp - 50);
  game.handle('t0', { t: 'tune', id, part: 'e' });
  game.handle('t0', { t: 'tune', id, part: 'c', v: 3 });
  assert.equal(p.money, 200000 - ARMOR_LEVELS[0].price - ENGINE_LEVELS[0].price - PAINT_PRICE);
  // snapshot: pojazd z tuningiem, me.tune
  game.broadcastSnapshots();
  const s = ctx.msgs('t0', 's').at(-1);
  const sv = s.v.find((q) => q.id === v.id);
  assert.deepEqual(sv.tn, [1, 1, 3]);
  assert.deepEqual(unpackTune(sv.tn), { e: 1, a: 1, c: 3 });
  assert.deepEqual(s.me.tune[id], { e: 1, a: 1, c: 3 });
  const td = tunedDef(base, unpackTune(sv.tn));
  assert.ok(td.maxSpeed > base.maxSpeed && td.accel > base.accel);
  assert.equal(td.paint, PAINTS[3].hex);
  assert.equal(td.id, base.id, 'to samo id – modele i ikony');
  // serwer akceptuje szybszą jazdę (wiarygodna prędkość z tuningiem)
  assert.ok(game._vehicles.defOf(v).maxSpeed === td.maxSpeed);
  // nowy egzemplarz z garażu też ma tuning
  ctx.advance(1);
  game.handle('t0', { t: 'spawnVehicle', id });
  const v2 = game.vehicles.get(p.activeVehicle);
  assert.notEqual(v2.id, v.id);
  assert.equal(v2.hp, td.hp);
  // lakier fabryczny – za darmo
  const mm = p.money;
  game.handle('t0', { t: 'tune', id, part: 'c', v: 0 });
  assert.equal(p.money, mm); assert.equal(p.tuning[id].c, 0);
  assert.equal(packTune({ e: 0, a: 0, c: 0 }), undefined);
});

test('tuning: pancerz zmniejsza obrażenia od kul', async () => {
  const combat = readFileSync(new URL('../server/systems/combat.js', import.meta.url), 'utf8');
  assert.match(combat, /bulletFactor\(hit\.vehicle\.tune\)/);
  const { bulletFactor } = await import('../shared/tuning.js');
  assert.equal(bulletFactor(undefined), 1);
  assert.equal(bulletFactor({ e: 0, a: 3, c: 0 }), ARMOR_LEVELS[2].bullet);
});

test('klient i serwer mają te same pola delta w me (tune)', () => {
  const get = (file) => readFileSync(new URL(file, import.meta.url), 'utf8').match(/DELTA_ME = \[([^\]]*)\]/)[1].replace(/\s/g, '');
  assert.equal(get('../client/js/game.js'), get('../server/game.js'));
  assert.match(get('../server/game.js'), /'tune'/);
});

test('ranking: miejsca, MVP drużyn i wyróżnienia na koniec rundy', () => {
  const ctx = makeGame({ thieves: 2, police: 2 });
  const { game } = ctx;
  Object.assign(ctx.P('t0'), { stolen: 30000, deposited: 20000, heistsDone: 3 });
  Object.assign(ctx.P('t1'), { stolen: 5000, missions: 1, breakouts: 1 });
  Object.assign(ctx.P('c0'), { arrests: 2, seized: 8000, downs: 4 });
  Object.assign(ctx.P('c1'), { tuneSpent: 6000 });
  game.end('thieves', 'time');
  const r = game.result;
  assert.equal(r.players[0].place, 1);
  assert.deepEqual(r.players.map((q) => q.place), [1, 2, 3, 4]);
  assert.equal(r.best.id, r.players[0].id);
  assert.equal(r.mvp.thieves, 't0');
  assert.equal(r.mvp.police, 'c0');
  const aw = Object.fromEntries(r.awards.map((a) => [a.id, a.pid]));
  assert.equal(aw.loot, 't0'); assert.equal(aw.heists, 't0'); assert.equal(aw.missions, 't1'); assert.equal(aw.breakouts, 't1');
  assert.equal(aw.arrests, 'c0'); assert.equal(aw.seized, 'c0'); assert.equal(aw.downs, 'c0'); assert.equal(aw.tuning, 'c1');
  assert.ok(!aw.stops, 'bez udaremnionych misji – brak wyróżnienia');
  // remis punktowy = to samo miejsce
  const tie = [{ score: 5 }, { score: 5 }, { score: 1 }];
  tie.forEach((q, i) => { q.place = i > 0 && tie[i - 1].score === q.score ? tie[i - 1].place : i + 1; });
  assert.deepEqual(tie.map((q) => q.place), [1, 1, 3]);
  assert.deepEqual(awardsFor([]), []);
});
