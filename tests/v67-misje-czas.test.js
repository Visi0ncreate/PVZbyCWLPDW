// v67: każda misja wraca 15 min po sukcesie i 7 min po porażce.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { CONFIG, fmtWait } from '../shared/config.js';
import { rearPoint } from '../shared/rotex.js';

const OK = 900, BAD = 420;
const last = (c, id, kind = 'error') => c.evs(id, kind).at(-1)?.text || '';
// długie czekanie: skok zegara (bez liczenia każdego ticku), potem dwa zwykłe ticki
const jump = (c, sec) => { c.clock.t += sec; c.advance(0.1); };
const at = (c, id, n, dx = 1) => { const p = c.place(id, n.x + dx, n.z); if (n.y != null) p.y = n.y; };
const JOBS = {
  volcano: { npc: (g) => g.map.volcanoMission.owner, win(g) { // Artur zsuwa się do krateru
    const v = g.vehicles.get(g.volcano.truckId), { park: k, crater: q } = g.map.volcanoMission;
    Object.assign(v, { x: k.x, z: k.z, yaw: Math.atan2(k.x - q.x, k.z - q.z), tip: 1, tipTarget: 1 }); g.volcano.mam.at = 'bed';
  }, lose(g) { g._vehicles.despawn(g, g.volcano.truckId); } },
  rotex: { npc: (g) => { const R = g.map.rotex; return { ...R.fneg, y: R.y }; }, win(g) { // wszystkie palety rozpakowane oprócz ostatniej
    const v = g.vehicles.get(g.rotex.vanId);
    g.rotex.un = { x: v.x, z: v.z, n: 9, work: new Map(), cap: 0, st: 0, warnAt: 0 };
    const p = g.players.get('t0'), r = rearPoint(v); Object.assign(p, { x: r.x, y: v.y, z: r.z });
    g.rotex.un.work.set('t0', g.cfg.rotexUnpackSec);
  }, lose(g) { g._vehicles.despawn(g, g.rotex.vanId); } },
};

test('czasy: 15 min po sukcesie, 7 min po porażce, czytelny zapis', () => {
  assert.equal(CONFIG.missionCooldownSec, OK); assert.equal(CONFIG.missionFailSec, BAD);
  assert.deepEqual([45, 60, 420, 873, 0.2].map(fmtWait), ['45 s', '1 min', '7 min', '14 min 33 s', '1 s']);
});

for (const [key, J] of Object.entries(JOBS)) test(`${key}: po sukcesie wraca po 15 min, po porażce po 7`, () => {
  const c = makeGame({ config: { roundDurationSec: 7200 } }), g = c.game;
  const ask = () => { at(c, 't0', J.npc(g)); g.handle('t0', { t: key, a: 'accept' }); };
  ask(); assert.equal(g[key].state, 'active');
  J.win(g); c.advance(0.1); assert.equal(g[key].state, 'done');
  assert.ok(g.players.get('t0').money > 0);
  jump(c, OK - 5); ask(); assert.equal(g[key].state, 'done'); assert.match(last(c, 't0'), /\d s/);
  assert.ok(g.snapshotFor(g.players.get('t0'), g.snapshotCommon()).me[key === 'volcano' ? 'vm' : 'rx'].cd > 0);
  jump(c, 6); assert.equal(g[key].state, 'idle');
  const id = key === 'volcano' ? g.volcano.truckId : g.rotex.vanId, defs = [...g.vehicles.values()].filter((v) => v.def === g.vehicles.get(id).def);
  assert.equal(defs.length, 1, 'jeden pojazd misji'); assert.ok(defs[0].locked);
  ask(); assert.equal(g[key].state, 'active'); assert.equal(g[key].no, 2);
  J.lose(g); c.advance(0.1); assert.equal(g[key].state, 'idle');
  jump(c, BAD - 5); ask(); assert.equal(g[key].state, 'idle');
  jump(c, 6); ask(); assert.equal(g[key].state, 'active');
});

test('Artur: po odnowieniu siedzi w szopie, a zniżka się nie sumuje', () => {
  const c = makeGame({ config: { roundDurationSec: 7200 } }), g = c.game;
  for (let i = 0; i < 2; i++) {
    at(c, 't0', g.map.volcanoMission.owner); g.handle('t0', { t: 'volcano', a: 'accept' });
    JOBS.volcano.win(g); c.advance(0.1); assert.equal(g.volcano.state, 'done');
    jump(c, OK + 1); assert.equal(g.volcano.mam.at, 'shed'); assert.equal(g.thiefDiscount, 0.2);
  }
});

test('Łysy: po 15 min tablice są puste, a policjant drugi raz traktora nie dostaje', () => {
  const c = makeGame({ config: { roundDurationSec: 7200 } }), g = c.game, n = g.map.lysy.npc;
  const ask = () => { at(c, 't0', n); g.handle('t0', { t: 'lysy', a: 'accept' }); };
  ask(); g.lysy.copGift.add('c0'); g.lysy.stoppers.add('c1');
  g.lysy.posted = g.lysy.posted.map(() => true); g.lysy.state = 'return';
  ask(); assert.equal(g.lysy.state, 'done');
  jump(c, OK - 5); ask(); assert.equal(g.lysy.state, 'done'); assert.ok(g.snapshotCommon().ly.cd > 0);
  jump(c, 6); assert.equal(g.lysy.state, 'idle'); assert.ok(g.lysy.posted.every((x) => !x));
  assert.ok(g.lysy.copGift.has('c0') && g.lysy.stoppers.has('c1'));
  ask(); assert.equal(g.lysy.state, 'active');
});

test('Rybak: 7 min po porażce, 15 po sukcesie', () => {
  const c = makeGame({ config: { roundDurationSec: 7200 } }), g = c.game, M = g.mission;
  const n = g.map.mission.npc, ask = () => { at(c, 't0', n); g.handle('t0', { t: 'mission', a: 'start' }); g.handle('t0', { t: 'mission', a: 'accept' }); };
  ask(); assert.equal(M.state, 'active');
  g._vehicles.despawn(g, M.vanId); c.advance(0.1); assert.equal(M.state, 'idle');
  assert.ok(Math.abs(M.readyAt - g.now - BAD) < 1);
  jump(c, BAD + 1); ask(); assert.equal(M.state, 'active');
});

test('ekipy: swoja czeka 15 min, inna 30 s, a po porażce wszystkie 7 min', () => {
  const c = makeGame({ crews: [1, 1], config: { testMode: true, roundDurationSec: 7200 } }), g = c.game, n = g.map.volcanoMission.owner;
  const ask = (id) => { at(c, id, n); g.handle(id, { t: 'volcano', a: 'accept' }); };
  const win = (id) => { ask(id); assert.equal(g.volcano.side, id === 'a0' ? 0 : 1); JOBS.volcano.win(g); c.advance(0.1); assert.equal(g.volcano.state, 'done'); };
  win('a0'); jump(c, 31); assert.equal(g.volcano.state, 'idle');
  ask('a0'); assert.equal(g.volcano.state, 'idle'); assert.match(last(c, 'a0'), /Następne za 14 min/);
  assert.ok(g.snapshotFor(g.players.get('a0'), g.snapshotCommon()).me.mb.volcano < -800);
  win('b0'); jump(c, 840); // ekipa A już może, B jeszcze nie
  ask('b0'); assert.equal(g.volcano.state, 'idle');
  jump(c, 30); ask('a0'); assert.equal(g.volcano.state, 'active'); assert.equal(g.volcano.side, 0);
  JOBS.volcano.lose(g); c.advance(0.1); assert.equal(g.volcano.state, 'idle');
  jump(c, 60); ask('b0'); assert.equal(g.volcano.state, 'idle'); jump(c, BAD + 1); ask('b0'); assert.equal(g.volcano.state, 'active');
});
