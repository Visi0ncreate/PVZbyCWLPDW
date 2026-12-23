// v57: gra do 120 minut, autobusy NPC się nie psują.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LobbyManager } from '../server/lobby.js';
import { CONFIG } from '../shared/config.js';
import { NpcSim } from '../shared/npcsim.js';
import { generateMap } from '../shared/map.js';

test('lobby: czas gry od 1 do 120 minut we wszystkich trybach', () => {
  for (const mode of ['classic', 'halves', 'crews']) {
    const mgr = new LobbyManager({ autoTick: false, configOverrides: { npcPedestrians: 0, npcCars: 0 } }), msgs = [];
    const conn = { send: (m) => msgs.push(m), close() {} }, lobby = mgr.create(conn, 'Host', 'TEST1');
    const set = (roundMinutes) => { mgr.handle(conn, { t: 'settings', settings: { mode, roundMinutes } }); return lobby.settings.roundMinutes; };
    assert.equal(lobby.settings.roundMinutes, 30, 'domyślnie bez zmian');
    assert.equal(set(500), 120); assert.equal(set(-5), 1); assert.equal(set('abc'), 30); assert.equal(set(45), 45); assert.equal(set(120), 120);
    mgr.handle(conn, { t: 'assign', pid: conn.ctx.pid, team: 'thieves', crew: 0 }); mgr.handle(conn, { t: 'start' });
    const sec = mode === 'halves' ? 3600 : 7200, g = lobby.game;
    assert.equal(msgs.find((m) => m.t === 'gameStart').setup.roundDurationSec, sec, mode);
    g.startedAt -= sec - 60; g.tick(); assert.ok(!g.ended, 'minutę przed końcem gra trwa');
    g.startedAt -= 61; g.tick(); assert.ok(g.ended || lobby.state !== 'game', 'po czasie koniec');
    mgr.destroy(lobby);
  }
  const html = fs.readFileSync(new URL('../client/index.html', import.meta.url), 'utf8');
  assert.equal(+html.match(/id="setMin"[^>]*max="(\d+)"/)[1], CONFIG.maxRoundMinutes, 'pole w lobby ma ten sam limit');
});

test('autobus po wielu mocnych zderzeniach nie dymi, nie wybucha i jedzie dalej; zwykłe auto dalej się psuje', () => {
  const sim = new NpcSim(generateMap(), { pedestrians: 0, cars: CONFIG.npcCars });
  const buses = sim.cars.filter((c) => c.type.bus), other = sim.cars.find((c) => !c.type.bus);
  assert.ok(buses.length);
  for (const b of buses) for (let k = 0; k < 20; k++) assert.equal(sim.hitCar(b.i, 0, 25, 40, 1).wrecked, false);
  let wrecked = false; for (let k = 0; k < 20 && !wrecked; k++) wrecked = sim.hitCar(other.i, 0, 25, 40, 1).wrecked;
  assert.ok(wrecked);
  const moved = new Set();
  for (let t = 1; t < 90; t += 0.05) { sim.step(0.05, t); for (const b of buses) { assert.equal(b.wreckUntil, 0); if (b.speed > 3) moved.add(b.i); } }
  assert.equal(moved.size, buses.length, 'wszystkie ruszyły');
  for (const b of buses) { const c = sim.snapshot(b.x, b.z).c, k = c.findIndex((v, i) => i % 6 === 0 && v === b.i); assert.equal(c[k + 5], 0, 'bez awaryjnych i dymu'); }
});
