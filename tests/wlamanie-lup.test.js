// Misja „Skok na domek”: lekkie rzeczy w ekwipunku, ciężkie na pace, za każdą da się dostać pieniądze; kółko zamiast procentów.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeGame, squadUp } from './helpers.js';
import * as K from '../shared/kombajn.js';
import { ITEM_BY_ID } from '../shared/items.js';
import { LIGHT_LOOT, lootId } from '../shared/houseLoot.js';
import { NpcSim } from '../shared/npcsim.js';

const I = Object.fromEntries(K.ITEMS.map((q, i) => [q.id, i])), src = (f) => readFileSync(new URL('../client/' + f, import.meta.url), 'utf8');

function start(opts) {
  const c = makeGame(opts), { game: g, P } = c, n = g.map.kombajn.npc, t = P('t0');
  g.npcs = new NpcSim(g.map, { pedestrians: 0, cars: 0 });
  c.place('t0', n.x, n.z + 1.5); g.handle('t0', { t: 'kombajn', a: 'accept' });
  const H = g.map.home, M = g.kombajn, send = (a, o, pid = 't0') => g.handle(pid, { t: 'kombajn', a, ...o });
  const goIn = (p = t) => Object.assign(p, { x: H.inside.x, z: H.inside.z, y: H.y, crouch: true, speed: 0 });
  const grab = (k, i, pid = 't0') => { const p = P(pid), s = k === 's' ? H.search[i] : H.items[i]; Object.assign(p, { x: s.x, z: s.z, y: H.y, crouch: true, speed: 0 }); send('take', { k, i }, pid); c.advance(5); };
  const goOut = (pid = 't0') => { goIn(P(pid)); send('door', {}, pid); assert.ok(!K.inHome(H, P(pid).x, P(pid).z)); };
  const pawn = g.map.targets.find((q) => q.type === 'pawn'), atPawn = (pid = 't0') => c.place(pid, pawn.x, pawn.z);
  const truckTo = (x, z) => { const v = g.vehicles.get(M.vid); Object.assign(v, { x, z, y: g.map ? P('t0').y : 0 }); c.advance(0.1); };
  const count = (p) => p.inv.filter((e) => e?.id.startsWith('h_')).reduce((s, e) => s + e.qty, 0);
  return { ...c, g, H, M, t, send, goIn, grab, goOut, atPawn, truckTo, count, pawn };
}

test('telewizor, komputer i lodówka są ciężkie, a wszystko z szafek lekkie; każda lekka rzecz ma przedmiot w ekwipunku', () => {
  for (const id of ['tv', 'pc', 'fridge']) assert.ok(K.ITEMS[I[id]].big, id);
  assert.equal(K.ITEMS.filter((i) => i.hid).length, K.SEARCH.length); assert.ok(K.ITEMS.filter((i) => i.hid).every((i) => !i.big));
  for (const i of K.ITEMS) if (!i.big && !i.cash) assert.equal(ITEM_BY_ID[lootId(i.id)].name, i.name);
  assert.equal(LIGHT_LOOT.length, 7);
});

test('każda szafka coś daje: rzecz do ekwipunku albo gotówkę od razu', () => {
  const c = start(), { M, t } = c;
  c.goIn();
  for (let i = 0; i < 10; i++) { const n = c.count(t), m = t.money; c.grab('s', i); assert.equal((c.count(t) - n) * 1000 + t.money - m, 1000, K.SEARCH[i].name); }
  assert.equal(c.count(t), 6); assert.equal(M.searched.size, 10);
  assert.deepEqual(c.g.snapshotFor(t, c.g.snapshotCommon()).me.inv.filter(Boolean).filter(([id]) => id.startsWith('h_')).length, 6, 'widać je w ekwipunku');
});

test('sprzedaż z ekwipunku bez pick-upa nie kasuje łupu na pace ani w domku', () => {
  const c = start(), { g, M, t } = c;
  c.goIn(); c.grab('i', I.tv); c.goOut();
  const v = g.vehicles.get(M.vid), b = K.bedPoint(v); c.place('t0', b.x + 1.5, b.z); t.y = v.y; c.send('load'); assert.equal(M.items[I.tv].at, 'truck');
  c.goIn(); c.grab('i', I.laptop); assert.equal(t.haul ?? null, null, 'laptop nie zajmuje rąk'); c.goOut();
  const m = t.money; c.atPawn(); c.send('sell'); assert.equal(t.money - m, 1000); assert.equal(M.state, 'active'); assert.equal(M.items[I.tv].at, 'truck');
  assert.equal(M.items[I.laptop].at, 'done'); assert.equal(c.count(t), 0);
  c.truckTo(c.pawn.x + 10, c.pawn.z); c.send('sell'); assert.equal(t.money - m, 2000); assert.equal(M.state, 'idle');
});

test('po zakończonym albo nieudanym zleceniu rzeczy z ekwipunku dalej da się sprzedać', () => {
  const c = start(), { g, M, t } = c;
  c.goIn(); c.grab('i', I.laptop); c.goOut(); g._kombajn.fail(g, 'test'); assert.equal(M.state, 'idle'); assert.equal(c.count(t), 1);
  const m = t.money, n = g.stats.missions; c.atPawn(); c.send('sell'); assert.equal(t.money - m, 1000); assert.equal(c.count(t), 0); assert.equal(g.stats.missions, n);
  c.send('sell'); assert.equal(t.money - m, 1000, 'drugi raz nic');
});

test('kolega sprzedaje z ekwipunku w trakcie zlecenia – pieniądze ma szef misji', () => {
  const c = start(), { g, t, P } = c; squadUp({ game: g, P }, 't0', 't1');
  c.goIn(P('t1')); c.grab('i', I.laptop, 't1'); c.goOut('t1');
  const a = t.money, b = P('t1').money; c.atPawn('t1'); c.send('sell', {}, 't1'); assert.equal(t.money - a, 1000); assert.equal(P('t1').money, b);
});

test('rzecz niesiona w rękach przez kolegę przy pick-upie też się sprzedaje', () => {
  const c = start(), { g, M, t, P } = c; squadUp({ game: g, P }, 't0', 't1');
  c.goIn(P('t1')); c.grab('i', I.pc, 't1'); c.goOut('t1'); M.items[I.tv] = { at: 'truck' };
  c.atPawn(); c.place('t1', c.pawn.x + 3, c.pawn.z); c.truckTo(c.pawn.x + 10, c.pawn.z);
  const m = t.money; c.send('sell'); assert.equal(t.money - m, 2000); assert.equal(P('t1').haul, null);
});

test('pełny ekwipunek: rzecz zostaje w domku, a nie przepada', () => {
  const c = start(), { M, t } = c; c.goIn();
  t.inv = t.inv.map((e) => e || { id: 'medkit', qty: 3 });
  c.grab('i', I.laptop); assert.equal(M.items[I.laptop].at, 'house'); c.grab('s', 0); assert.ok(!M.searched.has(0));
  t.inv[19] = null; c.grab('i', I.laptop); assert.equal(M.items[I.laptop].at, 'bag');
});

test('domownik obudzony, a wszystko sprzedane: zlecenie kończy się zarobkiem, nie porażką', () => {
  const c = start(), { g, M } = c; c.goIn(); c.grab('i', I.laptop); g._kombajn.noteShot(g, c.t, { melee: false }); assert.equal(M.awake, true);
  M.lockUntil = g.now; c.goOut(); c.advance(0.2); assert.equal(M.state, 'active', 'laptop w ekwipunku trzyma zlecenie');
  c.atPawn(); c.send('sell'); assert.equal(M.state, 'idle'); assert.equal(g.stats.missionsFailed, 0); assert.equal(g.stats.missions, 1);
});

test('kółko: bez procentów w podpowiedzi, z elementem na ekranie', () => {
  const k = src('js/kombajn.js'); assert.ok(!/Math\.round\(pr \* 100\)/.test(k)); assert.ok(!k.includes('100%')); assert.match(k, /takeRing/); assert.match(src('index.html'), /id="takeRing"/); assert.match(src('style.css'), /#takeRing \.fg/);
});
