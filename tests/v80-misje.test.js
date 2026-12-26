// v80: okradanie domu z przytrzymanym [E], 30 000 $ za misję z samolotem, wieża na mapie tylko w trakcie tej misji.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeGame } from './helpers.js';
import { resolveCircle } from '../shared/map.js';
import * as K from '../shared/kombajn.js';
import { NpcSim } from '../shared/npcsim.js';

test('okradanie domu: puszczenie [E] przerywa, a pełne przytrzymanie trwa tyle co dawniej', () => {
  const c = makeGame(), { game: g, place, P, advance } = c, n = g.map.kombajn.npc, t = P('t0'), send = (a, o) => g.handle('t0', { t: 'kombajn', a, ...o });
  g.npcs = new NpcSim(g.map, { pedestrians: 0, cars: 0 });
  place('t0', n.x, n.z + 1.5); send('accept');
  const H = g.map.home, near = (o) => {
    for (let r = 0.5; r < 1.5; r += 0.1) for (let a = 0; a < 6.28; a += 0.2) { const x = o.x + Math.sin(a) * r, z = o.z + Math.cos(a) * r; if (K.inHome(H, x, z) && !resolveCircle(g.map, x, z, 0.45, H.y + 0.5).hit && K.canReach(H, x, z, o)) return { x, z }; }
  };
  const tv = K.ITEMS.findIndex((i) => i.id === 'tv'), dur = K.ITEMS[tv].s;
  Object.assign(t, near(H.items[tv]), { y: H.y, speed: 0, crouch: true });
  send('take', { k: 'i', i: tv }); advance(dur - 0.3); assert.ok(g.kombajn.work.has('t0'));
  send('stop'); advance(1); assert.equal(g.kombajn.items[tv].at, 'house', 'puszczone za wcześnie');
  send('take', { k: 'i', i: tv }); advance(dur - 0.3); assert.equal(g.kombajn.items[tv].at, 'house', 'liczy od nowa');
  advance(0.5); assert.equal(g.kombajn.items[tv].at, 'hands'); assert.equal(t.haul, tv);
  send('stop'); advance(0.1); assert.equal(t.haul, tv, 'puszczenie po zabraniu nic nie psuje');

  Object.assign(t, near(H.search[0]), { haul: null }); g.kombajn.items[tv] = { at: 'done' };
  send('take', { k: 's', i: 0 }); advance(0.5); send('stop'); advance(5); assert.ok(!g.kombajn.searched.has(0));
  send('take', { k: 's', i: 0 }); advance(5); assert.ok(g.kombajn.searched.has(0));
});

test('misja z samolotem: 30 000 $, wieża na mapie tylko w jej trakcie', () => {
  const { game: g } = makeGame();
  assert.equal(g.publicSetup().missionReward, 30000);
  assert.match(readFileSync(new URL('../client/js/hud.js', import.meta.url), 'utf8'), /MS\.towers && team === 'thieves' && ms && ms\.st\)/);
});
