// v92: policja wyjeżdża z komendy dopiero po 45 s, a w tablecie [X] ma zgłoszenia, wezwanie wsparcia i ostatnie miejsca złodziei
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { CONFIG } from '../shared/config.js';
import { CALLS, callOf, holdSec, inRect, placeOf } from '../shared/dispatch.js';
import { readFileSync, existsSync } from 'node:fs';

const hold = (o = {}) => makeGame({ thieves: 1, police: 2, ...o, config: { policeStartSec: CONFIG.policeStartSec, ...o.config } });
const dp = (c, id, m) => c.game.handle(id, { t: 'dp', ...m });
const calls = (c, id = 'c0') => c.game.snapshotFor(c.P(id), c.game.snapshotCommon()).me.dp.c;
const open = (c, id) => calls(c, id).filter((q) => q.e == null);
const step = (c, id, x, z) => { const p = c.P(id); c.clock.t += 0.05; c.game.handle(id, { t: 'st', seq: p.tpSeq, x, y: p.y, z, yaw: 0, speed: 3 }); };
const edge = (c) => { const b = c.game.map.bases.police, ox = b.gateOut.x - b.x, oz = b.gateOut.z - b.z, k = Math.abs(ox) > Math.abs(oz) ? [Math.sign(ox), 0, b.halfW] : [0, Math.sign(oz), b.halfD]; return { in: [b.x + k[0] * (k[2] - 0.2), b.z + k[1] * (k[2] - 0.2)], out: [b.x + k[0] * (k[2] + 0.2), b.z + k[1] * (k[2] + 0.2)], b }; };
const heist = (c, id = 't0') => { const g = c.game, t = g.map.targets.find((q) => q.type === 'shop'); c.place(id, t.x, t.z); g.handle(id, { t: 'interact' }); assert.equal(g.heists.size, 1); return t; };

test('blokada: 45 s, w każdej połowie od nowa, w bardzo krótkiej grze najwyżej połowa czasu, bez policji graczy brak', () => {
  assert.equal(CONFIG.policeStartSec, 45);
  assert.equal(holdSec({ policeStartSec: 45, roundDurationSec: 900 }), 45); assert.equal(holdSec({ policeStartSec: 45, roundDurationSec: 30 }), 15); assert.equal(holdSec({ policeStartSec: 45, roundDurationSec: 900, crews: 2 }), 0);
  const c = hold({ config: { half: { n: 2, target: 0 } } }); assert.equal(c.game.publicSetup().policeStartSec, 45);
});

test('blokada pieszo: przez bramę dopiero po 45 s, złodzieje chodzą od razu', () => {
  const c = hold(), g = c.game, e = edge(c); c.place('c0', ...e.in); c.P('c0').moveBank = undefined;
  step(c, 'c0', ...e.out); assert.ok(inRect(e.b, c.P('c0').x, c.P('c0').z)); assert.match(c.evs('c0', 'error').at(-1).text, /dopiero za \d+ s/);
  const t = c.P('t0'), tx = t.x; step(c, 't0', t.x + 0.3, t.z); assert.notEqual(t.x, tx);
  c.advance(43); c.place('c0', ...e.in); step(c, 'c0', ...e.out); assert.ok(inRect(e.b, c.P('c0').x, c.P('c0').z));
  c.advance(2.2); assert.equal(c.evs('c0', 'info').filter((q) => /Brama otwarta/.test(q.text)).length, 1); assert.ok(c.evs('t0', 'warn').some((q) => /wyjeżdża z komendy/.test(q.text)));
  c.place('c0', ...e.in); step(c, 'c0', ...e.out); assert.ok(!inRect(e.b, c.P('c0').x, c.P('c0').z)); c.advance(1); assert.ok(!inRect(e.b, c.P('c0').x, c.P('c0').z));
  assert.equal(c.evs('c0', 'info').filter((q) => /Brama otwarta/.test(q.text)).length, 1); assert.ok(g);
});

test('blokada autem: auto staje przy bramie; kto znajdzie się za płotem inną drogą, wraca do komendy', () => {
  const c = hold(), g = c.game, e = edge(c), gz = e.b.garage.zone, p = c.place('c0', gz.x, gz.z);
  const v = g._vehicles.spawnFromGarage(g, p, [...p.garage][0]); assert.ok(v, 'w czasie blokady da się wziąć auto');
  Object.assign(v, { x: e.in[0], z: e.in[1] }); c.place('c0', ...e.in); g._vehicles.enter(g, p, v.id); assert.equal(v.driver, 'c0');
  step(c, 'c0', ...e.out); assert.ok(inRect(e.b, p.x, p.z)); assert.ok(inRect(e.b, v.x, v.z)); assert.equal(v.speed, 0); assert.equal(v.driver, 'c0'); g._vehicles.exit(g, p, true);
  c.place('c0', e.b.x + e.b.halfW + 40, e.b.z); c.advance(0.1); assert.ok(inRect(e.b, p.x, p.z));
});

test('zgłoszenie z alarmu: przyjęcie, zmiana, rezygnacja i koniec napadu', () => {
  const c = makeGame({ thieves: 1, police: 2 }), t = heist(c); c.advance(6);
  const [q] = open(c); assert.equal(q.k, 'heist'); assert.equal(q.key, 'h' + t.id); assert.deepEqual([q.x, q.z], [Math.round(t.x), Math.round(t.z)]);
  dp(c, 'c1', { a: 'take', id: q.id }); assert.deepEqual(open(c)[0].u, ['c1'], 'kolega widzi, kto jedzie');
  dp(c, 'c1', { a: 'drop' }); assert.equal(open(c)[0].u, undefined);
  dp(c, 'c0', { a: 'take', id: q.id }); c.place('t0', t.x + 200, t.z); c.advance(1); assert.equal(open(c).length, 0); assert.match(calls(c)[0].n, /przerwany/);
  dp(c, 'c0', { a: 'take', id: q.id }); assert.match(c.evs('c0', 'error').at(-1).text, /zamknięte/);
});

test('jeden policjant ma jedno zgłoszenie; powalony je traci', () => {
  const c = makeGame({ thieves: 1, police: 2 }), g = c.game; heist(c); c.advance(6); const a = open(c)[0].id;
  g.notifyTeam('police', { kind: 'camera', cam: 3, x: 10, z: 20, text: 'FOTORADAR' }); const b = open(c).find((q) => q.k === 'camera').id;
  dp(c, 'c0', { a: 'take', id: a }); dp(c, 'c0', { a: 'take', id: b }); assert.deepEqual(open(c).map((q) => q.u), [undefined, ['c0']]);
  c.P('c0').state = 'downed'; c.P('c0').downedAt = g.now; c.advance(0.6); assert.ok(open(c).every((q) => !q.u));
  c.advance(46); assert.ok(!open(c).some((q) => q.k === 'camera'), 'fotoradar wygasa');
});

test('wsparcie: widzą je koledzy, punkt idzie za policjantem, da się odwołać, kolejne dopiero po chwili', () => {
  const c = makeGame({ thieves: 1, police: 2 }), p = c.place('c0', 0, 0); dp(c, 'c0', { a: 'help' });
  const [q] = open(c, 'c1'); assert.equal(q.k, 'help'); assert.equal(q.pid, 'c0'); assert.match(c.evs('c1', 'missionAlert').at(-1).text, /WSPARCIE! Glina0/); assert.equal(c.evs('t0', 'missionAlert').length, 0);
  dp(c, 'c1', { a: 'take', id: q.id }); assert.match(c.evs('c0', 'dispatch').at(-1).text, /Glina1 jedzie/);
  c.place('c0', 60, 0); c.advance(0.6); assert.equal(open(c)[0].x, 60);
  dp(c, 'c0', { a: 'help' }); assert.equal(open(c).length, 0); assert.equal(c.evs('c1', 'missionEnd').at(-1).end, 'help:c0');
  dp(c, 'c0', { a: 'help' }); assert.equal(open(c).length, 0); assert.ok(p.helpAt > c.game.now); c.advance(31); dp(c, 'c0', { a: 'help' }); assert.equal(open(c).length, 1);
  c.advance(91); assert.equal(open(c).length, 0);
});

test('powalony złodziej i odbicie więźniów zamykają się same', () => {
  const c = makeGame({ thieves: 2, police: 1 }), g = c.game; c.place('t0', 0, 0);
  g._combat.applyDamage(g, c.P('t0'), 500, 'c0', {}); assert.equal(c.P('t0').state, 'downed'); assert.equal(open(c)[0]?.k, 'downed');
  c.P('t0').state = 'jailed'; c.advance(0.6); assert.equal(open(c).length, 0); assert.match(calls(c)[0].n, /zatrzymany/);
  const d = g.map.bases.police.jailDoor; g.breakout = { by: 't1', startedAt: g.now }; g.notifyTeam('police', { kind: 'heistAlert', src: 'breakout', text: 'ALARM', x: d.x, z: d.z }); assert.equal(open(c)[0].k, 'breakout');
  g.breakout = null; c.advance(0.6); assert.equal(open(c).length, 0);
});

test('poszukiwani: miejsce tylko wtedy, gdy ktoś widział złodzieja; złodziej i policja NPC nie dostają tabletu', () => {
  const c = makeGame({ thieves: 1, police: 1 }), s = () => c.game.snapshotFor(c.P('c0'), c.game.snapshotCommon()).me.dp.s;
  c.place('c0', 0, 0); c.place('t0', 300, 0); c.advance(0.6); assert.deepEqual(s(), []);
  c.place('t0', 40, 0); c.advance(0.6); assert.deepEqual(s()[0].slice(0, 3), ['t0', 40, 0]);
  c.place('t0', 400, 0); c.advance(3); assert.equal(s()[0][1], 40, 'zostaje ostatnie znane miejsce');
  assert.equal(c.game.snapshotFor(c.P('t0'), c.game.snapshotCommon()).me.dp, undefined); dp(c, 't0', { a: 'help' }); assert.equal(open(c).length, 0);
  const k = makeGame({ crews: [1, 1] }); k.game.notifyTeam('police', { kind: 'camera', cam: 1, x: 0, z: 0, text: 'x' }); assert.equal(k.game.dsp.calls.length, 0);
});

test('śmieci z sieci nie psują tabletu', () => {
  const c = makeGame({ thieves: 1, police: 1 });
  for (const m of [{}, { a: 'take' }, { a: 'take', id: 'x' }, { a: 'take', id: {} }, { a: '__proto__' }, { a: 'take', id: 1e9 }]) dp(c, 'c0', m);
  assert.equal(callOf({ kind: 'missionAlert', src: 'constructor', x: 1, z: 1 }), null); assert.equal(open(c).length, 0);
});

test('każde zgłoszenie ma obrazek i nazwę miejsca, a strona ładuje tablet', () => {
  for (const [k, T] of Object.entries(CALLS)) assert.ok(existsSync(new URL(`../client/img/${T.img}.png`, import.meta.url)), k);
  const { map } = makeGame().game; assert.equal(placeOf(map, map.bases.police.x, map.bases.police.z), 'Komenda policji'); assert.equal(placeOf(map, map.towns[0].x, map.towns[0].z), map.towns[0].name);
  const html = readFileSync(new URL('../client/index.html', import.meta.url), 'utf8'); for (const s of ['tablet.css', '/js/tablet.js', 'id="tablet"']) assert.ok(html.includes(s), s);
});
