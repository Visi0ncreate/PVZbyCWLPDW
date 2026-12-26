// v9: wstęp do baz przeciwnika tylko w pościgu, areszt bez limitu, kaucja 30% progu, odporniejsze auta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { heightAt } from '../shared/map.js';

// krok z zewnątrz bazy (przy krawędzi) do środka; do komendy przez bramę, bo reszta to mur (v88: serwer nie przepuszcza przez mury)
function stepInto(game, p, b) {
  if (b === game.map.bases.police) {
    p.x = b.gate.x - 1; p.z = b.gate.z; p.y = heightAt(game.map, p.x, p.z); p.lastMoveAt = game.now - 0.1;
    game.handle(p.id, { t: 'st', seq: p.tpSeq, x: b.gate.x + 1, y: p.y, z: p.z, yaw: 0, speed: 3 });
    return p.x > b.gate.x;
  }
  const outZ = b.z + b.halfD + 1, inZ = b.z + b.halfD - 1;
  p.x = b.x; p.z = outZ; p.y = heightAt(game.map, b.x, outZ); p.lastMoveAt = game.now - 0.1;
  game.handle(p.id, { t: 'st', seq: p.tpSeq, x: b.x, y: 0, z: inZ, yaw: 0, speed: 3 });
  return Math.abs(p.z - inZ) < 0.01;
}

test('policja: do kryjówki złodziei tylko w pościgu za złodziejem w pobliżu tej kryjówki', () => {
  const { game, advance, P } = makeGame({ thieves: 1, police: 1 });
  advance(0.1);
  const cop = P('c0'), th = P('t0'), b = game.map.thiefBases[0];
  // złodziej daleko, bez pościgu
  th.x = game.map.bases.police.x; th.z = game.map.bases.police.z + 400; th.chaseUntil = 0; th.flaggedUntil = 0; th.spottedUntil = 0;
  assert.equal(stepInto(game, cop, b), false, 'bez pościgu ruch cofnięty');
  assert.ok(Math.abs(cop.z - (b.z + b.halfD + 1)) < 0.01);
  assert.deepEqual(game.snapshotFor(cop, game.snapshotCommon()).me.eb, [0, 0, 0]);
  // pościg: złodziej ucieka do tej kryjówki
  th.x = b.x; th.z = b.z; th.chaseUntil = game.now + 5;
  assert.equal(stepInto(game, cop, b), true, 'w pościgu może wejść');
  assert.equal(game.snapshotFor(cop, game.snapshotCommon()).me.eb[0], 1);
});

test('złodziej: do komendy tylko w pościgu albo gdy kolega siedzi w areszcie', () => {
  const { game, advance, P } = makeGame({ thieves: 2, police: 1 });
  advance(0.1);
  const th = P('t0'), mate = P('t1'), hq = game.map.bases.police;
  for (const c of game.players.values()) if (c.team === 'police') { c.x = hq.x + 1000; c.z = hq.z; }
  th.chaseUntil = 0; th.flaggedUntil = 0; th.spottedUntil = 0;
  assert.equal(stepInto(game, th, hq), false);
  th.chaseUntil = game.now + 5;
  assert.equal(stepInto(game, th, hq), true, 'w pościgu wolno');
  th.chaseUntil = 0;
  game._arrests.arrest(game, mate, P('c0'));
  assert.equal(stepInto(game, th, hq), true, 'kolega w areszcie – można iść go odbić');
});

test('kto zostanie w obcej bazie po końcu pościgu, po chwili ląduje za bramą', () => {
  const { game, advance, P } = makeGame({ thieves: 1, police: 1 });
  advance(0.1);
  const cop = P('c0'), th = P('t0'), b = game.map.thiefBases[1];
  th.x = b.x + 2000; th.z = b.z; th.flaggedUntil = 0; th.spottedUntil = 0; th.chaseUntil = 0;
  cop.x = b.x; cop.z = b.z; cop.y = heightAt(game.map, b.x, b.z);
  advance(game.cfg.baseEntryGraceSec - 1);
  assert.ok(Math.abs(cop.x - b.x) < 1 && Math.abs(cop.z - b.z) < 1, 'jeszcze w środku');
  advance(2);
  assert.ok(!(Math.abs(cop.x - b.x) < b.halfW && Math.abs(cop.z - b.z) < b.halfD), 'wyprowadzony za bramę');
});

test('areszt bez limitu czasu; kaucja = 30% progu łupu', () => {
  const { game, advance, P } = makeGame({ thieves: 2, police: 1 });
  const th = P('t0'), mate = P('t1');
  th.stolen = 0;
  game._arrests.arrest(game, th, P('c0'));
  assert.equal(game._arrests.bailAmount(game, th), Math.round(game.cfg.lootThreshold * 0.3));
  advance(1000, 1);
  assert.equal(th.state, 'jailed', 'po 1000 s nadal siedzi');
  assert.equal(game.snapshotFor(th, game.snapshotCommon()).me.jl, -1);
  mate.money = game.cfg.lootThreshold * 0.3;
  game.handle('t1', { t: 'bail', target: 't0' });
  assert.equal(th.state, 'alive');
  assert.equal(mate.money, 0);
});

test('auta: strzał zadaje 30% obrażeń broni (było 80%)', () => {
  const { game, P } = makeGame({ thieves: 1, police: 1 });
  const hits = [];
  game._vehicles = { ...game._vehicles, damageVehicle: (g, v, dmg) => hits.push(dmg) };
  const cop = P('c0'), th = P('t0');
  cop.x = 0; cop.z = 0; cop.y = heightAt(game.map, 0, 0);
  const v = { id: 77, def: 't_rat', team: 'thieves', owner: th.id, x: 0, y: cop.y, z: 8, yaw: 0, speed: 0, hp: 100, driver: null, occupants: [null], siren: false };
  game.vehicles.set(v.id, v);
  cop.cur = 'glock'; cop.lastShot = -99;
  game.handle('c0', { t: 'shoot', ox: 0, oy: cop.y + 1.0, oz: 0, dx: 0, dy: 0, dz: 1 });
  assert.equal(hits.length, 1);
  assert.ok(Math.abs(hits[0] - 0.3 * 18) < 0.01, `obrażenia ${hits[0]}`); // Glock: 18
});
