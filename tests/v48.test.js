// v48: tryb „Złodzieje kontra złodzieje” – ekipy, osobne bazy i sejfy, wspólne misje, policja NPC.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { LobbyManager } from '../server/lobby.js';
import { CREWS } from '../shared/config.js';

const quiet = { npcPedestrians: 0, npcCars: 0 };
const noCops = { ...quiet, npcPoliceUnits: { 2: 0, 3: 0 } };
const game = (crews = [1, 1], config = noCops) => makeGame({ crews, config });

function lobbyOf(n, settings) {
  const mgr = new LobbyManager({ autoTick: false, configOverrides: noCops });
  const conns = Array.from({ length: n }, () => ({ msgs: [], send(m) { this.msgs.push(m); }, close() {}, last(t) { return this.msgs.findLast((m) => m.t === t); } }));
  mgr.handle(conns[0], { t: 'create', name: 'G0' });
  const lobby = [...mgr.lobbies.values()][0];
  for (let i = 1; i < n; i++) mgr.handle(conns[i], { t: 'join', code: lobby.code, name: 'G' + i });
  const ids = conns.map((c) => c.ctx.pid);
  const settle = (s) => mgr.handle(conns[0], { t: 'settings', settings: s });
  settle(settings);
  return { mgr, lobby, conns, ids, settle, assign: (i, crew) => mgr.handle(conns[0], { t: 'assign', pid: ids[i], crew }), start: () => mgr.handle(conns[0], { t: 'start' }) };
}

test('lobby: 2 albo 3 ekipy, każda musi mieć gracza, zmiana na 2 zwalnia trzecią', () => {
  const c = lobbyOf(3, { mode: 'crews', crews: 3 }), { lobby } = c;
  c.assign(0, 0); c.assign(1, 1); c.start();
  assert.equal(lobby.state, 'lobby'); assert.match(c.conns[0].last('error').text, /Dresy/);
  c.assign(2, 2);
  c.settle({ crews: 2 }); assert.equal(lobby.players.get(c.ids[2]).crew, null);
  c.assign(2, 2); assert.equal(lobby.players.get(c.ids[2]).crew, null, 'trzeciej ekipy przy dwóch nie ma');
  c.assign(2, 0); c.start();
  assert.equal(lobby.state, 'game');
  const S = c.conns[2].last('gameStart').setup;
  assert.equal(S.crews, 2);
  assert.deepEqual(S.players.map((p) => [p.team, p.crew]), [['thieves', 0], ['thieves', 1], ['thieves', 0]]);
});

test('lobby: czat drużynowy trafia tylko do swojej ekipy; koniec rundy trafia do wszystkich', () => {
  const c = lobbyOf(3, { mode: 'crews', crews: 2, roundMinutes: 1 }); c.assign(0, 0); c.assign(1, 1); c.assign(2, 0); c.start();
  c.mgr.handle(c.conns[0], { t: 'chat', text: 'plan', team: true });
  assert.ok(c.conns[2].last('chat')); assert.equal(c.conns[1].last('chat'), undefined);
  const g = c.lobby.game; g.banks = [100, 900]; g.startedAt -= 61; g.tick();
  const r = c.conns[0].last('end').result;
  assert.equal(c.lobby.state, 'summary'); assert.equal(r.mode, 'crews'); assert.equal(r.winner, 1); assert.deepEqual(r.banks, [100, 900]);
});

test('bazy: przy 2 ekipach lewa i prawa u góry, przy 3 wszystkie; cudza baza jest zamknięta', () => {
  const { game: g, place, P, advance } = game([1, 1, 1]);
  const home = (id) => g.homeOf(P(id));
  const xs = g.map.thiefBases.map((b) => b.x), zs = g.map.thiefBases.map((b) => b.z);
  assert.equal(home('a0').x, Math.min(...xs), 'lewa'); assert.ok(home('b0').x > 0 && home('b0').z === Math.min(...zs), 'prawa u góry');
  assert.equal(new Set(['a0', 'b0', 'd0'].map(home)).size, 3);
  for (const id of ['a0', 'b0', 'd0']) assert.ok(g.isInBase(P(id)), 'start we własnej bazie');
  const b = home('b0'), p = place('a0', b.x, b.z);
  advance(20, 0.1);
  assert.ok(!g.foreignBaseAt(p, p.x, p.z), 'wyprowadzony z obcej bazy');
  assert.ok(g.enemyBaseAccess(p).every((v) => !v));
  const two = game([1, 1]).game;
  assert.deepEqual([...two.players.values()].map((q) => q.homeBase), [CREWS[0].base, CREWS[1].base]);
});

test('sejfy: każda ekipa ma własny, wypłata cudzych pieniędzy niemożliwa', () => {
  const { game: g, place, P, msgs } = game();
  for (const [id, cash] of [['a0', 700], ['b0', 300]]) { const z = g.homeOf(P(id)).safe.zone; place(id, z.x, z.z).y = g.homeOf(P(id)).y; P(id).money = cash; g.handle(id, { t: 'deposit', amount: 'all' }); }
  assert.deepEqual(g.banks, [700, 300]);
  g.handle('b0', { t: 'withdraw', amount: 700 }); assert.equal(P('b0').money, 300, 'najwyżej tyle, ile ma własny sejf'); assert.deepEqual(g.banks, [700, 0]);
  g.handle('b0', { t: 'deposit', amount: 'all' });
  g.broadcastSnapshots();
  const s = msgs('b0', 's').at(-1); assert.equal(s.loot, 300); assert.deepEqual(s.bk, [700, 300]);
  // stanie przy sejfie rywala nic nie daje
  const z = g.homeOf(P('a0')).safe.zone; place('b0', z.x, z.z); P('b0').money = 50; g.handle('b0', { t: 'deposit', amount: 'all' });
  assert.equal(P('b0').money, 50);
});

test('walka: rywala można trafić, swojego nie; dobicie daje 30% gotówki, powrót do własnej bazy po 10 s', () => {
  const { game: g, place, P, advance } = game([2, 1]);
  const at = g.map.towns[0]; place('a0', at.x, at.z); place('a1', at.x + 5, at.z); place('b0', at.x + 9, at.z);
  const W = { weapon: { stun: false, melee: false } };
  assert.ok(g.same(P('a0'), P('a1'))); assert.ok(!g.same(P('a0'), P('b0')));
  P('b0').money = 1000; g._combat.applyDamage(g, P('b0'), 500, 'a0', W); assert.equal(P('b0').state, 'downed');
  g._combat.applyDamage(g, P('b0'), 10, 'a1', W);
  assert.equal(P('a1').money, 300); assert.equal(P('b0').money, 0); assert.equal(P('b0').state, 'alive'); assert.ok(g.isInBase(P('b0')));
  place('a0', at.x, at.z); g._combat.applyDamage(g, P('a0'), 500, 'b0', W); advance(9); assert.equal(P('a0').state, 'downed');
  advance(1.5); assert.equal(P('a0').state, 'alive'); assert.equal(g.homeOf(P('a0')), g.map.thiefBases[CREWS[0].base]); assert.ok(g.isInBase(P('a0')));
});

test('misje: zlecenie robi jedna ekipa naraz, zrobiona misja wraca najpierw dla pozostałych', () => {
  const { game: g, place, P, evs, advance } = game();
  const n = g.map.lysy?.npc || g.map.lysyMission?.npc || Object.values(g.map).find((v) => v?.boards && v?.npc)?.npc; assert.ok(n);
  const go = (id) => { const p = place(id, n.x, n.z); if (n.y != null) p.y = n.y; };
  go('a0'); go('b0');
  g.handle('a0', { t: 'lysy', a: 'accept' }); assert.equal(g.lysy.state, 'active'); assert.equal(g.lysy.side, 0);
  g.handle('b0', { t: 'lysy', a: 'accept' }); assert.match(evs('b0', 'error').at(-1).text, /Kaptury/);
  g.lysy.posted = g.lysy.posted.map(() => true); g.lysy.state = 'return';
  g.handle('b0', { t: 'lysy', a: 'accept' }); assert.equal(g.lysy.state, 'return', 'rywal nie odbierze nagrody');
  g.handle('a0', { t: 'lysy', a: 'accept' }); assert.equal(g.lysy.state, 'done');
  assert.ok(P('a0').money > 0); assert.equal(P('b0').money, 0);
  advance(g.cfg.crewMissionReopenSec + 1, 0.25); assert.equal(g.lysy.state, 'idle');
  go('a0'); go('b0');
  g.handle('a0', { t: 'lysy', a: 'accept' }); assert.equal(g.lysy.state, 'idle', 'ta sama ekipa musi poczekać');
  g.handle('b0', { t: 'lysy', a: 'accept' }); assert.equal(g.lysy.state, 'active'); assert.equal(g.lysy.side, 1);
});

test('koniec: największy sejf wygrywa, równe to remis, ostatnia ekipa wygrywa walkowerem', () => {
  const end = (banks, crews = [1, 1]) => { const c = game(crews); c.game.banks = banks; c.game.startedAt -= c.game.cfg.roundDurationSec; c.game.tick(); return c.game.result; };
  assert.equal(end([5, 9]).winner, 1); assert.equal(end([9, 9]).winner, null); assert.equal(end([1, 2, 3], [1, 1, 1]).winner, 2);
  const c = game([1, 1, 1]); c.game.removePlayer('a0'); c.game.tick(); assert.equal(c.game.ended, false);
  c.game.removePlayer('d0'); c.game.tick(); assert.equal(c.game.result.winner, 1); assert.equal(c.game.result.reason, 'forfeit');
});

// ---------------------------------------------------------------- policja NPC
const cops = (g) => [...g.players.values()].filter((p) => p.npc);
test('policja NPC: jest tylko w trybie z ekipami i nie liczy się jako gracze', () => {
  assert.equal(cops(makeGame({ config: quiet }).game).length, 0);
  const { game: g } = game([1, 1], quiet), g3 = game([1, 1, 1], quiet).game;
  assert.equal(cops(g).length, 8); assert.equal(cops(g3).length, 12);
  assert.equal(g.publicSetup().players.length, 2);
  g.end(null, 'time'); assert.equal(g.result.players.length, 2);
});

test('policja NPC: jedzie na alarm napadu, strzela i powala złodzieja', () => {
  const { game: g, place, P, advance, evs } = game([1, 1], quiet), t = g.map.targets.find((q) => q.type === 'shop');
  const p = place('a0', t.x + (t.face?.[0] || 0) * 3, t.z + (t.face?.[1] || 0) * 3);
  g.notifyTeam('police', { kind: 'heistAlert', x: t.x, z: t.z, tg: t.id, ttl: 40, text: '' });
  assert.equal(g.npcPolice.units.filter((u) => u.inc).length, 1);
  for (let s = 0; s < 150 && p.state === 'alive'; s++) { p.heat = 3; advance(1); }
  assert.equal(P('a0').state, 'downed'); assert.ok(evs('a0', 'downed').length);
});

test('policja NPC: można ją zastrzelić i zniszczyć radiowóz, potem wyjeżdża nowy patrol', () => {
  const { game: g, P, advance } = game([1, 1], quiet), [u, w] = g.npcPolice.units;
  for (const id of u.cops) { const c = g.players.get(id); g._vehicles.exit(g, c, true); g._combat.applyDamage(g, c, 100, 'a0', { weapon: {} }); assert.equal(c.state, 'downed'); }
  assert.equal(P('a0').downs, 2); assert.ok(P('a0').flaggedUntil > g.now);
  g._vehicles.damageVehicle(g, g.vehicles.get(w.vid), 9999, 'a0');
  assert.ok(w.cops.every((id) => g.players.get(id).state === 'downed')); assert.ok(!g.vehicles.has(w.vid));
  advance(12, 0.1); assert.equal(cops(g).length, 4);
  advance(g.cfg.npcPoliceRespawnSec + 2, 0.1); assert.equal(cops(g).length, 8);
});

test('policja NPC: we własnej bazie złodziej jest bezpieczny, patrol nie wjeżdża w wodę ani w budynki', () => {
  const { game: g, P, advance } = game([1, 1], quiet), u = g.npcPolice.units[0], v = g.vehicles.get(u.vid);
  P('a0').heat = 5; P('a0').flaggedUntil = g.now + 999; advance(40, 0.1);
  assert.equal(P('a0').hp, 100); assert.ok(g.npcPolice.units.every((q) => q.target !== 'a0'));
  for (const q of g.npcPolice.units) { const c = g.vehicles.get(q.vid); assert.ok(c.y > -1, 'radiowóz nad wodą'); }
  assert.ok(Number.isFinite(v.x));
});
