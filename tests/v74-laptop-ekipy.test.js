// v74: laptop złodziei – ekipy, zaproszenia, dostęp do zleceń, mnożnik łupu i koło wokół szefa
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame, squadUp } from './helpers.js';
import { circleR, jobOk, jobSpot, MISSIONS } from '../shared/squads.js';

const sq = (c, id, a, o = {}) => c.game.handle(id, { t: 'sq', a, ...o });
const S = (c, id) => c.game._squads.of(c.game, c.P(id));
const errs = (c, id) => c.evs(id, 'error').map((e) => e.text);
const shop = (c) => c.game.map.targets.find((t) => t.type === 'shop');
function rob(c, id, t) { c.place(id, t.x, t.z); c.P(id).cur = 'crowbar'; c.game._heists.tryStart(c.game, c.P(id)); }
function owner(c, id) { const o = c.game.map.volcanoMission.owner; c.place(id, o.x, o.z - 1); }
const take = (c, id, job, ...ids) => { const n = jobSpot(c.game.map, job), p = c.place(id, n.x, n.z) || c.P(id); if (n.y != null) p.y = n.y; c.game.handle(id, { t: job, a: 'accept' }); squadUp(c, id, ...ids); };
const plan = (c, boss, job, ...ids) => { sq(c, boss, 'plan', { job }); squadUp(c, boss, ...ids); };

test('każde zlecenie z laptopa istnieje na mapie', () => {
  const { map } = makeGame().game;
  for (const q of MISSIONS) { assert.ok(jobOk(map, q.id), q.id); assert.ok(Number.isFinite(jobSpot(map, q.id).x), q.id); }
  assert.ok(jobOk(map, 't0')); assert.ok(jobOk(map, 'jeweler'));
  for (const bad of ['t999', 'constructor', '__proto__', 'x', 5, null, {}, 't-1']) assert.ok(!jobOk(map, bad), String(bad));
});

test('misja: dostęp mają tylko zaproszeni, reszta drużyny i policja nic nie zmienia', () => {
  const c = makeGame({ thieves: 3 });
  sq(c, 't0', 'plan', { job: 'volcano' }); assert.equal(S(c, 't0'), null, 'z laptopa misji się nie weźmie'); assert.match(errs(c, 't0').at(-1), /u zleceniodawcy/);
  take(c, 't0', 'volcano');
  assert.equal(c.game.volcano.state, 'active'); assert.ok(S(c, 't0').on); assert.equal(S(c, 't0').boss, 't0', 'misja sama jest w laptopie');
  assert.ok(c.evs('t0', 'squad').some((e) => /Możesz zaprosić/.test(e.text)));
  squadUp(c, 't0', 't1'); assert.deepEqual([...S(c, 't0').m], ['t0', 't1']);
  owner(c, 't2'); c.game.handle('t2', { t: 'volcano', a: 'accept' }); assert.match(errs(c, 't2').at(-1), /innej ekipy \(Zbir0, Zbir1\)/);
  const m = c.game.volcano.mam; c.place('t2', m.x + 1.5, m.z); c.game.handle('t2', { t: 'volcano', a: 'take' });
  assert.notEqual(m.at, 'carried');
  const truck = c.game.vehicles.get(c.game.volcano.truckId); c.place('t2', truck.x + 2, truck.z); c.game.handle('t2', { t: 'enter', id: truck.id });
  assert.equal(c.P('t2').vehicleId, null, 'obcy nie wsiądzie do wywrotki');
  sq(c, 'c0', 'plan', { job: 'lysy' }); assert.equal(c.P('c0').squad ?? null, null);
});

test('zaproszenie: tylko szef, tylko do swoich, wygasa, można odrzucić; najwyżej 5 osób', () => {
  const c = makeGame({ thieves: 7 });
  sq(c, 't0', 'invite', { to: 't1' }); assert.equal(S(c, 't0'), null);
  plan(c, 't0', 't' + shop(c).id, 't1');
  sq(c, 't1', 'invite', { to: 't2' }); assert.equal(S(c, 't0').inv.size, 0, 'nie szef');
  sq(c, 't0', 'invite', { to: 'c0' }); assert.equal(S(c, 't0').inv.size, 0, 'nie policja');
  sq(c, 't0', 'invite', { to: 't2' }); sq(c, 't2', 'decline', { id: S(c, 't0').id }); assert.equal(S(c, 't0').inv.size, 0);
  sq(c, 't2', 'accept', { id: S(c, 't0').id }); assert.equal(S(c, 't2'), null, 'bez zaproszenia nie wejdzie');
  sq(c, 't0', 'invite', { to: 't2' }); c.advance(c.game.cfg.squadInviteSec + 1, 0.5); sq(c, 't2', 'accept', { id: S(c, 't0').id }); assert.equal(S(c, 't2'), null, 'wygasło');
  squadUp(c, 't0', 't2', 't3', 't4', 't5'); assert.equal(S(c, 't0').m.size, 5); assert.equal(S(c, 't5'), null);
  sq(c, 't0', 'kick', { to: 't4' }); assert.equal(S(c, 't4'), null); assert.equal(S(c, 't0').m.size, 4);
  sq(c, 't0', 'leave'); assert.equal(S(c, 't1').boss, 't1', 'szef wyszedł – rządzi następny');
});

test('snapshot: ekipa, zaproszenie i zajęte zlecenia tylko dla złodziei', () => {
  const c = makeGame({ thieves: 3 }), me = (id) => c.game.snapshotFor(c.P(id), c.game.snapshotCommon()).me;
  sq(c, 't0', 'plan', { job: 't0' }); sq(c, 't0', 'invite', { to: 't1' });
  assert.equal(me('t0').sq.s.j, 't0'); assert.equal(me('t1').sq.iv[0].b, 't0'); assert.deepEqual(me('t2').sq, { jb: { t0: ['t0'] } }); assert.equal(me('c0').sq, undefined);
});

for (const [n, mul] of [[1, 1], [2, 1.15], [3, 1.25], [4, 1.4], [5, 1.5]]) test(`napad w ${n}: łup ×${mul}, po równo, potem ekipa się rozpada`, () => {
  const c = makeGame({ thieves: 6 }), t = shop(c), ids = ['t0', 't1', 't2', 't3', 't4'].slice(0, n);
  plan(c, 't0', 't' + t.id, ...ids.slice(1));
  for (const id of ids) c.place(id, t.x + 6, t.z);
  rob(c, 't5', t); assert.equal(c.game.heists.size, 0, 'obcy nie obrobi zajętego sklepu');
  rob(c, 't0', t); const base = c.game.heists.get(t.id).loot;
  c.advance(c.game.cfg.heistDurationSec + 0.5);
  const got = ids.map((id) => c.P(id).stolen), total = Math.round(base * mul);
  assert.equal(got.reduce((a, b) => a + b, 0), total);
  assert.ok(Math.max(...got) - Math.min(...got) < n);
  assert.equal(c.game.squads.size, 0); assert.equal(c.P('t0').squad, null);
});

test('napad: liczą się tylko ci w kole; w trakcie nikogo się nie dobierze; przerwany można powtórzyć', () => {
  const c = makeGame({ thieves: 4 }), t = shop(c); c.game.cfg.heistAlertAfterSec = 999;
  plan(c, 't0', 't' + t.id, 't1', 't2');
  c.place('t1', t.x + 5, t.z); c.place('t2', t.x + 5, t.z);
  rob(c, 't0', t); sq(c, 't0', 'invite', { to: 't3' }); assert.equal(S(c, 't0').inv.size, 0);
  c.P('t0').cur = 'fists'; c.advance(0.1); assert.equal(S(c, 't0').on, false); assert.equal(S(c, 't0').m.size, 3);
  rob(c, 't0', t); const base = c.game.heists.get(t.id).loot;
  c.place('t2', t.x + c.game.cfg.squadRadius + 60, t.z); c.advance(c.game.cfg.heistDurationSec + 0.5);
  assert.equal(c.P('t2').stolen, 0); assert.equal(c.P('t0').stolen + c.P('t1').stolen, Math.round(base * 1.15));
});

test('koło: 15 s na powrót, potem wypada; powrót kasuje licznik; w misji jest większe niż przy napadzie', () => {
  const c = makeGame({ thieves: 2 }), R = circleR(c.game.cfg, 'volcano'); assert.equal(R, 250); assert.equal(circleR(c.game.cfg, 't0'), 120); assert.equal(circleR(c.game.cfg, 'jeweler'), 120); owner(c, 't0'); const b = c.P('t0'); c.place('t1', b.x + 5, b.z); take(c, 't0', 'volcano', 't1');
  c.advance(0.2); assert.equal(c.game._squads.outLeft(c.game, c.P('t1')), undefined);
  c.place('t1', b.x + R + 20, b.z); c.advance(0.1); assert.equal(c.game._squads.outLeft(c.game, c.P('t1')), 15); assert.ok(c.evs('t1', 'warn').some((e) => /poza kołem szefa/.test(e.text)), 'powiadomienie');
  c.advance(10); c.place('t1', b.x + R - 5, b.z); c.advance(0.1); assert.equal(c.game._squads.outLeft(c.game, c.P('t1')), undefined);
  c.place('t1', b.x + R + 20, b.z); c.advance(14.5); assert.equal(S(c, 't1'), S(c, 't0'));
  c.advance(1); assert.equal(S(c, 't1'), null); assert.ok(S(c, 't0')); assert.equal(c.game.volcano.state, 'active');
});

test('koło: kto dołącza z daleka, ma minutę na dojazd; ginący szef oddaje dowodzenie', () => {
  const c = makeGame({ thieves: 2 }), g = c.game; owner(c, 't0'); g.handle('t0', { t: 'volcano', a: 'accept' });
  assert.equal(S(c, 't0').m.size, 1, 'samotny wykonawca też ma ekipę');
  c.place('t1', c.P('t0').x + 400, c.P('t0').z); squadUp(c, 't0', 't1'); c.advance(0.1);
  assert.ok(g._squads.outLeft(g, c.P('t1')) > 50); assert.ok(c.evs('t1', 'warn').some((e) => /Szef jest daleko/.test(e.text)));
  c.P('t0').life++; c.advance(0.1); assert.equal(S(c, 't1').boss, 't1'); assert.ok(g._squads.outLeft(g, c.P('t0')) <= 60);
});

test('koniec misji rozwiązuje ekipę', () => {
  const c = makeGame({ thieves: 2 }), g = c.game; owner(c, 't0'); g.handle('t0', { t: 'volcano', a: 'accept' }); squadUp(c, 't0', 't1');
  g.volcano.state = 'idle'; c.advance(0.1);
  assert.equal(g.squads.size, 0); assert.ok(c.evs('t1', 'squad').some((e) => /rozchodzi/.test(e.text)));
});

test('nagrodę za misję dostaje tylko szef: Łysy płaci i daje traktor jemu, kolega nie odbierze', () => {
  const c = makeGame({ thieves: 3 }), g = c.game; take(c, 't0', 'lysy', 't1');
  g.lysy.posted = g.lysy.posted.map(() => true); g.lysy.state = 'return';
  const n = jobSpot(g.map, 'lysy'), t1 = c.place('t1', n.x, n.z) || c.P('t1'); if (n.y != null) t1.y = n.y;
  g.handle('t1', { t: 'lysy', a: 'accept' }); assert.equal(g.lysy.state, 'return'); assert.match(errs(c, 't1').at(-1), /szef misji: Zbir0/);
  g.handle('t0', { t: 'lysy', a: 'accept' }); assert.equal(g.lysy.state, 'done');
  assert.deepEqual(['t0', 't1', 't2'].map((id) => c.P(id).money), [20000, 0, 0]); assert.equal(g.teamBank, 0);
  assert.ok(c.P('t0').garage.has('l_ursus')); assert.ok(!c.P('t1').garage.has('l_ursus'));
});

test('nagroda idzie za szefostwem: przekazane albo po areszcie; bez ekipy dostaje ten, kto kończy', () => {
  const c = makeGame({ thieves: 3 }), g = c.game, Q = g._squads; take(c, 't0', 'volcano', 't1');
  assert.equal(Q.bossOf(g, 'volcano').id, 't0');
  sq(c, 't0', 'boss', { to: 't1' }); assert.equal(Q.payBoss(g, 'volcano', 700).id, 't1'); assert.deepEqual([c.P('t0').money, c.P('t1').money, c.P('t1').stolen], [0, 700, 700]);
  c.P('t1').state = 'jailed'; assert.equal(Q.bossOf(g, 'volcano').id, 't0'); c.P('t1').state = 'alive';
  g.squads.clear(); assert.equal(Q.bossOf(g, 'volcano', c.P('t2')).id, 't2'); assert.equal(Q.bossOf(g, 'volcano').id, 't0');
});

test('szef z zaplanowanym napadem może wziąć misję: ekipa idzie z nim, zwykły członek nie może', () => {
  const c = makeGame({ thieves: 3 }), g = c.game; plan(c, 't0', 't' + shop(c).id, 't1');
  take(c, 't1', 'volcano'); assert.equal(g.volcano.state, 'idle'); assert.match(errs(c, 't1').at(-1), /inne zlecenie/);
  take(c, 't0', 'volcano'); assert.equal(g.volcano.state, 'active'); assert.equal(S(c, 't1').job, 'volcano'); assert.equal(S(c, 't1').boss, 't0');
});

test('jubiler: premia za ekipę płacona w lombardzie', () => {
  const c = makeGame({ thieves: 3 }), g = c.game, J = g.map.jeweler; plan(c, 't0', 'jeweler', 't1');
  c.place('t0', J.x, J.z); c.place('t1', J.x + 2, J.z);
  assert.equal(g._squads.jewelMul(g, c.P('t0')), 1.15); assert.ok(g._squads.denied(g, c.P('t2'), 'jeweler'));
  const p = c.P('t0'), id = 'ring'; const pawn = g.map.targets.find((t) => t.type === 'pawn');
  const kind = ['gold', 'watch', 'diamond', id].find((k) => g._inventory.addItem(p, k, 1)); assert.ok(kind);
  const v = g._jeweler.jewelValue(g, p); assert.ok(v > 0); p.jwBase = v; p.jwExtra = v * 0.15; c.place('t0', pawn.x, pawn.z);
  const m = p.money; g._jeweler.sell(g, p); assert.equal(p.money - m, v + Math.round(v * 0.15)); assert.equal(p.jwExtra, 0);
});

test('tryb 2: dwie ekipy mogą planować to samo, nie zapraszają się nawzajem', () => {
  const c = makeGame({ crews: [2, 2] });
  sq(c, 'a0', 'plan', { job: 't0' }); sq(c, 'b0', 'plan', { job: 't0' }); assert.ok(S(c, 'a0') && S(c, 'b0'));
  sq(c, 'a0', 'invite', { to: 'b1' }); assert.equal(S(c, 'a0').inv.size, 0);
});
