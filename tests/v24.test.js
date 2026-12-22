// v24: darmowe garaże miejskie (po jednym w każdym mieście, obie drużyny), ponowna synchronizacja snapshotu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { generateMap, heightAt, resolveCircle } from '../shared/map.js';
import { freeVehicleFor } from '../shared/vehicles.js';

const map = generateMap();

test('mapa: jeden garaż miejski w każdym mieście, wolne miejsce na auto przed bramą', () => {
  assert.equal(map.cityGarages.length, map.towns.length);
  for (const t of map.towns) assert.equal(map.cityGarages.filter((c) => c.townId === t.id).length, 1, t.name);
  for (const c of map.cityGarages) {
    assert.equal(map.buildings[c.buildingId].kind, 'cityGarage');
    assert.ok(!resolveCircle(map, c.car.x, c.car.z, 1.4, heightAt(map, c.car.x, c.car.z) + 0.5).hit, `${c.town}: auto nie stoi w ścianie`);
    assert.ok(!resolveCircle(map, c.zone.x, c.zone.z, 0.5, heightAt(map, c.zone.x, c.zone.z) + 0.5).hit, `${c.town}: strefa przed bramą wolna`);
  }
});

test('garaż miejski: obie drużyny biorą darmowe auto od razu, poprzednie znika', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const { game } = ctx;
  for (const id of ['t0', 'c0']) {
    const cg = game.map.cityGarages[id === 't0' ? 0 : 2];
    const p = ctx.place(id, cg.zone.x, cg.zone.z);
    game.handle(id, { t: 'cityCar' });
    const v = game.vehicles.get(p.activeVehicle);
    assert.ok(v, 'auto wydane');
    assert.equal(v.def, freeVehicleFor(p.team).id);
    assert.equal(v.owner, id);
    assert.ok(game._inventory.hasItem(p, 'carKey'), 'kluczyki');
    // drugi raz (po chwili, bez czekania na odnowienie) – stare auto znika, jest nowe
    p.vehicleReadyAt = game.now + 999; // nawet po zniszczonym aucie
    ctx.advance(3.5);
    game.handle(id, { t: 'cityCar' });
    assert.ok(!game.vehicles.has(v.id), 'poprzednie odstawione');
    assert.ok(game.vehicles.get(p.activeVehicle), 'nowe auto');
  }
  // z daleka – nic
  const p = ctx.P('t0'), before = p.activeVehicle;
  ctx.place('t0', game.map.cityGarages[0].zone.x + 40, game.map.cityGarages[0].zone.z);
  ctx.advance(3.5);
  game.handle('t0', { t: 'cityCar' });
  assert.equal(p.activeVehicle, before);
});

test('resync: klient bez poprzedniego snapshotu dostaje pełny stan', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const { game } = ctx;
  game.players.get('t0').connected = true;
  const last = () => ctx.msgs('t0', 's').at(-1);
  game.broadcastSnapshots(); game.broadcastSnapshots();
  assert.ok(!('h' in last()), 'normalnie tylko zmiany');
  game.handle('t0', { t: 'resync' });
  game.broadcastSnapshots();
  const s = last();
  for (const k of ['gi', 'cd', 'h']) assert.ok(k in s, `pełny snapshot: ${k}`);
  for (const k of ['garage', 'inv']) assert.ok(k in s.me, `pełny snapshot: me.${k}`);
});

test('Ślusarz: policjant, który zniszczył bus misji, dostaje $15 000; zwykła porażka bez policji – nikt', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const { game, P, advance } = ctx, M = game.map.mission, p = P('t0');
  const start = () => { p.x = M.npc.x + 1; p.z = M.npc.z; p.y = heightAt(game.map, p.x, p.z); game.mission.readyAt = 0; game.handle('t0', { t: 'mission', a: 'start' }); return game.vehicles.get(game.mission.vanId); };
  const cop = P('c0'), m0 = cop.money;
  let van = start();
  game._vehicles.damageVehicle(game, van, 9999, 'c0');
  advance(0.1);
  assert.equal(game.mission.state, 'idle');
  assert.equal(cop.money - m0, 15000);
  // bus zniszczony bez udziału policji – brak nagrody
  van = start();
  game._vehicles.damageVehicle(game, van, 9999, null);
  advance(0.1);
  assert.equal(game.mission.state, 'idle');
  assert.equal(cop.money - m0, 15000);
});

test('Łysy 20% i Artur 25% celu do sejfu (setup dla klienta)', () => {
  const { game } = makeGame({ thieves: 1, police: 1 });
  const S = game.publicSetup();
  assert.equal(S.lysyReward, 20000);
  assert.equal(S.volcanoReward, 25000);
  assert.equal(S.missionStopReward, 15000);
});

test('jubiler: lądowanie na lotni kończy napad z tym, co złodziej zebrał (bez wszystkich 24 gablot)', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const { game, P } = ctx;
  const t = game.map.towers[game.map.jeweler.tower], p = P('t0');
  game.teleport(p, t.x, t.y, t.z + t.s / 2 - 1, 0); p.lastMoveAt = game.now;
  game._inventory.addItem(p, 'gold', 15); p.jwLoot = 3000; // 3 gabloty
  game._inventory.addItem(p, 'hangglider', 1);
  const step = (x, z, extra) => { ctx.advance(0.1); game.handle('t0', { t: 'st', seq: p.tpSeq, x, y: extra.y, z, yaw: 0, speed: 3, ...extra }); };
  step(t.x, t.z + t.s / 2 + 1, { y: t.y - 0.3, gl: 1 });
  assert.ok(p.glide);
  for (let y = t.y - 2; p.glide && y > heightAt(game.map, t.x, p.z + 0.5) + 1; y -= 0.4) step(t.x, p.z + 0.5, { y, gl: 1 });
  step(t.x, p.z + 0.5, { y: heightAt(game.map, t.x, p.z + 0.5) });
  assert.equal(p.state, 'alive');
  assert.equal(game._jeweler.jewelValue(game, p), 3000, 'zostaje z zebraną biżuterią');
  assert.equal(p.jwLoot, 0, 'napad zakończony');
  assert.ok(ctx.evs('t0').some((e) => /Napad na jubilera zakończony/.test(e.text)));
});
