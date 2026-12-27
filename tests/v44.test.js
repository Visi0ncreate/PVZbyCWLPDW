// v44: misja „Skok na domek” (Kombajn, rynek w Szerzynach).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame, squadUp } from './helpers.js';
import { gameMap, generateMap, resolveCircle, heightAt, townAt } from '../shared/map.js';
import * as K from '../shared/kombajn.js';
import { NpcSim } from '../shared/npcsim.js';
import { MISSION_PICKUP } from '../shared/vehicles.js';

const M = gameMap(), I = Object.fromEntries(K.ITEMS.map((q, i) => [q.id, i]));

test('20 przedmiotów po 1000 $, razem dokładnie 20 000 $', () => {
  assert.equal(K.N_ITEMS, 20); assert.equal(K.TOTAL, 20000);
  assert.ok(K.ITEMS.every((i) => i.v === 1000));
  for (const n of ['Telewizor', 'Lodówka', 'Gotówka']) assert.ok(K.ITEMS.some((i) => i.name === n), n);
  assert.equal(K.ALERT_AT, 15);
  for (const it of K.ITEMS) if (it.big) assert.ok(K.SLOTS[it.id], it.id);
});

test('Włamywacz, stragany i pick-up z przyczepką mieszczą się na rynku w Cichych Wzgórzach', () => {
  const k = M.kombajn;
  assert.equal(townAt(M, k.npc.x, k.npc.z).name, 'Ciche Wzgórza');
  const tr = K.stepTrailer({ x: 1e6, z: 1e6, yaw: 0 }, k.pickup);
  for (const [x, z, r] of [[k.npc.x, k.npc.z, 0.6], [k.pickup.x + 1.6, k.pickup.z, 1], [k.pickup.x - 1.6, k.pickup.z, 1], [tr.x, tr.z, 1.2]]) {
    assert.equal(resolveCircle(M, x, z, r).hit, false); assert.equal(heightAt(M, x, z), k.y);
  }
});

test('każdy domek z puli: do wszystkich rzeczy i schowków da się dojść od drzwi, nic nie wystaje za ściany', () => {
  const ids = K.housesFor(M);
  assert.ok(ids.length > 100); assert.equal(new Set(ids.map((id) => M.buildings.find((b) => b.id === id).townId)).size, 5, 'domki we wszystkich miejscowościach');
  for (const id of ids) {
    const H = M.home = K.buildHome(M.buildings.find((b) => b.id === id)), st = K.toLocal(H.F, H.inside.x, H.inside.z), S = 0.15, seen = new Map(), Q = [[0, 0]];
    const ok = (i, j) => { const q = K.toWorld(H.F, st.u + i * S, st.v + j * S); return !resolveCircle(M, q.x, q.z, 0.45, H.y + 0.5).hit && q; };
    assert.ok(ok(0, 0), `${id}: wejście wolne`);
    seen.set('0,0', ok(0, 0));
    while (Q.length) { const [i, j] = Q.pop(); for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = `${i + a},${j + c}`; if (seen.has(k)) continue; const q = ok(i + a, j + c); if (q && K.inHome(H, q.x, q.z)) { seen.set(k, q); Q.push([i + a, j + c]); } } }
    const pts = [...seen.values()];
    assert.equal(H.items.filter(Boolean).length, K.N_OBJ); assert.equal(H.search.filter(Boolean).length, 10);
    [...H.items, ...H.search].forEach((o, n) => { if (!o) return; assert.ok(Math.abs(o.u) < H.F.hw && Math.abs(o.v) < H.F.hd, `${id}: ${n} w środku`); assert.ok(pts.filter((q) => K.canReach(H, q.x, q.z, o)).length > 3, `${id}: ${n} (${K.ITEMS[n]?.name}) w zasięgu`); });
  }
  M.home = null;
});

test('okradany domek jednej gry nie zmienia wspólnej mapy ani drugiej gry', () => {
  const a = gameMap(), b = gameMap(), h = a.buildings.find((q) => q.id === K.housesFor(a)[0]);
  a.home = K.buildHome(h); const p = a.home.inside;
  assert.equal(resolveCircle(a, p.x, p.z, 0.45).hit, false);
  assert.equal(resolveCircle(b, p.x, p.z, 0.45).hit, true); assert.equal(resolveCircle(generateMap(), p.x, p.z, 0.45).hit, true);
});

test('przyczepka: jedzie za autem, w zakręcie ścina, przy cofaniu się nie składa', () => {
  const v = { x: 0, z: 0, yaw: 0 }, tr = K.stepTrailer({ x: 1e6, z: 0, yaw: 0 }, v);
  const go = (d, yaw, n) => { for (let i = 0; i < n; i++) { v.yaw += yaw; v.x += Math.sin(v.yaw) * d; v.z += Math.cos(v.yaw) * d; K.stepTrailer(tr, v); } };
  go(0.5, 0.03, 60); const bend = v.yaw - Math.atan2(Math.sin(tr.yaw), Math.cos(tr.yaw)); assert.ok(bend > 0.1 && bend < 1.05, `ugięcie ${bend}`);
  go(0.5, 0, 80); assert.ok(Math.abs(Math.sin(v.yaw - tr.yaw)) < 0.02, 'na prostej prosto');
  go(-0.3, 0.01, 200); assert.ok(Math.abs(Math.sin(v.yaw - tr.yaw)) < 0.9 && Math.cos(v.yaw - tr.yaw) > 0.4, 'cofanie');
});

// ---------------------------------------------------------------- przebieg
function start(opts) {
  const c = makeGame(opts), { game: g, place, P } = c, n = g.map.kombajn.npc, t = P('t0');
  g.npcs = new NpcSim(g.map, { pedestrians: 0, cars: 0 });
  place('t0', n.x, n.z + 1.5); g.handle('t0', { t: 'kombajn', a: 'accept' });
  assert.equal(g.kombajn.state, 'active');
  const H = g.map.home, truck = () => g.vehicles.get(g.kombajn.vid);
  const door = (pid = 't0') => { const p = P(pid), s = K.inHome(H, p.x, p.z) ? H.inside : H.outside; p.x = s.x; p.z = s.z; p.y = H.y; g.handle(pid, { t: 'kombajn', a: 'door' }); p.crouch = true; };
  const by = (o) => { // wolne miejsce, z którego sięga się do rzeczy
    for (let r = 0.5; r < 1.5; r += 0.1) for (let a = 0; a < 6.28; a += 0.2) { const x = o.x + Math.sin(a) * r, z = o.z + Math.cos(a) * r; if (K.inHome(H, x, z) && !resolveCircle(g.map, x, z, 0.45, H.y + 0.5).hit && K.canReach(H, x, z, o)) return { x, z }; }
    throw new Error('brak miejsca');
  };
  const take = (k, i, pid = 't0') => { const p = P(pid), q = by(k === 's' ? H.search[i] : H.items[i]); p.x = q.x; p.z = q.z; p.speed = 0; p.crouch = true; g.handle(pid, { t: 'kombajn', a: 'take', k, i }); c.advance(5); };
  const stow = (pid = 't0') => { const p = P(pid), b = K.bedPoint(truck()); p.x = b.x + 1.5; p.z = b.z; p.y = truck().y; g.handle(pid, { t: 'kombajn', a: 'load' }); };
  const park = (x, z) => { const v = truck(); v.x = x; v.z = z; v.y = heightAt(g.map, x, z); c.advance(0.1); };
  park(H.outside.x + g.map.buildings.find((b) => b.id === H.id).facing[0] * 6, H.outside.z + H.b.facing[1] * 6);
  return { ...c, g, H, t, truck, door, take, stow, park };
}

test('cichy skok: rzeczy na pick-upa, po 3/4 zgłoszenie bez blokady, sprzedaż w lombardzie = równo 20 000 $', () => {
  const c = start(), { g, H, t, door, take, stow, park, evs } = c, money = t.money;
  assert.equal(c.truck().def, MISSION_PICKUP.id); assert.equal(c.truck().locked, false);
  assert.equal(evs('c0', 'missionAlert').length, 0);
  assert.equal(g.snapshotFor(c.P('c0'), g.snapshotCommon()).me.kb.h, undefined, 'policja nie zna domku przed zgłoszeniem');
  door(); assert.ok(K.inHome(H, t.x, t.z));
  for (let i = 0; i < 10; i++) take('s', i); // w każdej szafce coś jest: 6 lekkich rzeczy i 4 razy gotówka
  assert.equal(g.kombajn.items.filter((o) => o.at === 'bag').length, 6); assert.equal(t.money - money, 4000, 'znaleziona gotówka od razu');
  door();
  const objs = K.ITEMS.map((_, i) => i).filter((i) => !K.ITEMS[i].hid); let alertedAt = 0;
  for (const i of objs) {
    door(); take('i', i); assert.equal(t.haul ?? null, K.ITEMS[i].big ? i : null, K.ITEMS[i].name);
    if (K.ITEMS[i].big) { g.handle('t0', { t: 'enter', id: c.truck().id }); assert.equal(t.vehicleId, null, 'z łupem w rękach nie wsiada'); }
    door(); assert.ok(!K.inHome(H, t.x, t.z), 'drzwi otwarte'); if (!alertedAt && g.kombajn.alerted) alertedAt = g.kombajn.out.size;
    stow(); assert.equal(g.kombajn.items[i].at, K.ITEMS[i].big ? 'truck' : 'bag');
  }
  assert.equal(alertedAt, 15); assert.equal(g.kombajn.awake, false); assert.equal(evs('c0', 'missionAlert').length, 1);
  const pawn = g.map.targets.find((q) => q.type === 'pawn');
  c.place('t0', pawn.x, pawn.z); g.handle('t0', { t: 'kombajn', a: 'sell' }); assert.equal(g.kombajn.state, 'active', 'łup z paki dalej czeka'); assert.equal(t.money - money, 11000, 'rzeczy z ekwipunku sprzedane bez pick-upa');
  park(pawn.x + 12, pawn.z); g.handle('t0', { t: 'kombajn', a: 'sell' });
  assert.equal(t.money - money, 20000); assert.equal(g.kombajn.state, 'idle'); assert.equal(g.map.home, null); assert.equal(g.stats.missions, 1);
  c.advance(g.cfg.missionCooldownSec + 1); // pick-up wraca na rynek, zlecenie można wziąć znowu
  const n = g.map.kombajn.npc; c.place('t0', n.x, n.z + 1); g.handle('t0', { t: 'kombajn', a: 'accept' }); assert.equal(g.kombajn.state, 'active');
});

test('hałas: na kucaka cicho, chodzenie i bieg budzą domownika', () => {
  const c = start(), { g, H, t, door } = c, move = (sp, cr, sec) => { t.speed = sp; t.crouch = cr; c.advance(sec); };
  door(); move(2.1, true, 20); assert.equal(g.kombajn.awake, false); assert.ok(g.kombajn.noise < 5);
  move(5.2, false, 0.5); const n = g.kombajn.noise; assert.ok(n > 5 && n < 40, `chwila chodu ${n}`);
  move(0, true, 8); assert.equal(g.kombajn.noise, 0, 'hałas opada');
  move(8.3, false, 5); assert.equal(g.kombajn.awake, true);
});

test('pobudka: policja od razu dostaje cynk, drzwi blokują się na 25 s, potem można wyjść z tym, co się ma', () => {
  const c = start(), { g, H, t, door, take, stow, evs } = c;
  door(); take('i', I.laptop); g._kombajn.noteShot(g, t, { melee: false });
  assert.equal(g.kombajn.awake, true); assert.equal(evs('c0', 'missionAlert').length, 1);
  assert.equal(g.snapshotFor(c.P('c0'), g.snapshotCommon()).me.kb.h, H.id);
  door(); assert.ok(K.inHome(H, t.x, t.z), 'zablokowany');
  take('i', I.tv); assert.equal(g.kombajn.items[I.tv].at, 'house', 'nic więcej nie weźmie');
  c.place('c0', H.outside.x, H.outside.z); g.handle('c0', { t: 'kombajn', a: 'door' }); assert.ok(K.inHome(H, c.P('c0').x, c.P('c0').z), 'policja wchodzi');
  g.kombajn.lockUntil = g.now + 1; c.advance(0.5); door(); assert.ok(K.inHome(H, t.x, t.z)); c.advance(0.6);
  door(); assert.ok(!K.inHome(H, t.x, t.z)); assert.equal(g.kombajn.items[I.laptop].at, 'bag'); assert.ok(t.inv.some((e) => e?.id === 'h_laptop'));
  assert.equal(g.publicSetup().kombajnLockSec, 25);
});

test('zahaczenie niesioną rzeczą i cios łomem robią hałas, strzelać z łupem w rękach się nie da', () => {
  const c = start(), { g, H, t, door, take } = c;
  door(); take('i', I.tv); c.advance(3); g.kombajn.noise = 0;
  t.yaw = 0; const q = K.toWorld(H.F, -0.2, (H.vm + H.F.hd) / 2); t.x = q.x; t.z = q.z; c.advance(0.2); assert.equal(g.kombajn.noise, 0);
  const s = K.toWorld(H.F, -0.2, H.F.hd - 0.5); t.x = s.x; t.z = s.z; t.yaw = H.F.yaw; c.advance(0.1); const n = g.kombajn.noise; assert.ok(n > 8, `uderzenie o ścianę ${n}`);
  c.advance(1.5); assert.ok(g.kombajn.noise < n, 'stanie przy ścianie nie hałasuje dalej');
  g._kombajn.noteShot(g, t, { melee: true }); assert.ok(g.kombajn.noise > 40);
});

test('porażki: zniszczony pick-up, zabezpieczenie przez policję, areszt całej ekipy; łup z ekwipunku zabiera policja', () => {
  let c = start(), { g } = c;
  g._vehicles.despawn(g, g.kombajn.vid); c.advance(0.1); assert.equal(g.kombajn.state, 'idle'); assert.ok(g.kombajn.readyAt > g.now); assert.equal(g.map.home, null);
  c.advance(g.cfg.missionFailSec + 1); assert.ok(c.truck(), 'nowy pick-up na rynku');

  c = start(); g = c.g; c.door(); c.take('i', I.tv); c.door(); c.stow();
  const cop = c.P('c0'), b = K.bedPoint(c.truck()), m0 = cop.money; c.place('c0', b.x, b.z);
  g.handle('c0', { t: 'kombajn', a: 'seize' }); assert.equal(g.kombajn.state, 'active', 'złodziej za blisko');
  c.place('t0', b.x + 60, b.z); g.handle('c0', { t: 'kombajn', a: 'seize' }); assert.equal(g.kombajn.state, 'idle'); assert.equal(cop.money - m0, g.cfg.missionStopReward);

  c = start({ thieves: 1 }); g = c.g; c.door(); c.take('i', I.laptop); c.take('i', I.tv);
  g._arrests.arrest(g, c.t, c.P('c0')); assert.ok(!c.t.inv.some((e) => e?.id === 'h_laptop')); assert.equal(g.kombajn.state, 'idle'); assert.equal(c.t.haul, null); assert.equal(c.t.state, 'jailed');
});

test('powalony złodziej upuszcza rzecz, kolega może ją podnieść; pieniądze za łup dostaje szef misji', () => {
  const c = start(), { g, t, door, take, stow, park } = c;
  squadUp({ game: g, P: c.P }, 't0', 't1'); // v74
  door(); take('i', I.fridge); door(); t.state = 'downed'; t.downedAt = g.now; c.advance(0.1);
  assert.equal(g.kombajn.items[I.fridge].at, 'ground'); assert.equal(t.haul, null);
  t.state = 'alive';
  const o = g.kombajn.items[I.fridge]; c.place('t1', o.x, o.z + 0.5); g.handle('t1', { t: 'kombajn', a: 'take', k: 'i', i: I.fridge }); assert.equal(c.P('t1').haul, I.fridge); stow('t1');
  const pawn = g.map.targets.find((q) => q.type === 'pawn'), a = t.money, b = c.P('t1').money; park(pawn.x + 10, pawn.z); c.place('t1', pawn.x, pawn.z);
  g.handle('t1', { t: 'kombajn', a: 'sell' }); assert.equal(t.money - a, 1000); assert.equal(c.P('t1').money - b, 0);
});
