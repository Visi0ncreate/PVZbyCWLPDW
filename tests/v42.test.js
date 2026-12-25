// v42: szklane gabloty u jubilera (łom 3×, [E] zbiera biżuterię, stosy w ekwipunku, sprzedaż w lombardzie)
// i T. Fnęg odsunięty od drzwi windy towarowej.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import * as JW from '../shared/jeweler.js';
import { HOTBAR } from '../shared/items.js';
import { NPC_R, SPOT_R } from '../shared/rotex.js';
import { resolveCircle, heightAt } from '../shared/map.js';

function setup(o) {
  const ctx = makeGame({ thieves: 2, police: 1, ...o }), { game } = ctx, J = game.map.jeweler, jw = game._jeweler;
  const go = (id, c, side = 1) => { const p = ctx.P(id); game.teleport(p, c.x, J.levels[c.f], c.z + side * 1.4, 0); p.lastMoveAt = game.now; return p; };
  const smash = (id, c, n = 3) => { const p = ctx.P(id); for (let k = 0; k < n; k++) { ctx.advance(0.75); game.handle(id, { t: 'shoot', ox: p.x, oy: p.y + 1.4, oz: p.z, dx: c.x - p.x, dy: -0.25, dz: c.z - p.z }); } };
  const take = (id) => game.handle(id, { t: 'jw', a: 'take' });
  const val = (id) => jw.jewelValue(game, ctx.P(id));
  return { ...ctx, J, jw, go, smash, take, val };
}

test('v42: zawartość każdej gabloty jest warta dokładnie $1000', () => {
  for (const k of JW.CRATE_KINDS) assert.equal(k.qty * JW.jewelPrice(k.id, 1000), 1000, k.id);
});

test('v42: [E] zbiera łup dopiero po 3 uderzeniach i tylko raz', () => {
  const { game, J, P, go, smash, take, val } = setup(), c = J.crates[0], p = go('t0', c);
  smash('t0', c, 2); take('t0'); assert.equal(val('t0'), 0, 'szyba jeszcze cała');
  smash('t0', c, 1); assert.equal(val('t0'), 0, 'samo rozbicie nie daje łupu');
  take('t0'); assert.equal(val('t0'), 1000); assert.equal(p.money, 0);
  go('t1', c); take('t1'); take('t0');
  assert.equal(val('t1'), 0, 'pusta gablota'); assert.equal(val('t0'), 1000);
  assert.equal(game.jeweler.hits[c.i], 4);
  assert.equal(P('t0').jwLoot, 1000);
});

test('v42: ten sam łup układa się w jeden stos w plecaku, nie na pasku', () => {
  const { J, go, smash, take } = setup(), same = J.crates.filter((c) => c.kind === J.crates[0].kind);
  assert.ok(same.length >= 3);
  let p; for (const c of same) { p = go('t0', c); smash('t0', c); take('t0'); }
  const slots = p.inv.map((e, i) => (e && e.id === same[0].kind ? i : -1)).filter((i) => i >= 0);
  assert.equal(slots.length, 1); assert.ok(slots[0] >= HOTBAR);
  assert.equal(p.inv[slots[0]].qty, same.length * JW.KIND_BY_ID[same[0].kind].qty);
});

test('v42: pełny ekwipunek – łup zostaje w gablocie', () => {
  const { game, J, go, smash, take, val } = setup(), c = J.crates[0], p = go('t0', c); smash('t0', c);
  const saved = p.inv; p.inv = saved.map((e) => e || { id: 'carKey', qty: 1 });
  take('t0'); assert.equal(val('t0'), 0); assert.equal(game.jeweler.hits[c.i], 3);
  p.inv = saved; take('t0'); assert.equal(val('t0'), 1000);
});

test('v42: lombard kupuje biżuterię za gotówkę; bez łupu [E] dalej zaczyna napad', () => {
  const { game, P, place, val } = setup(), pawns = game.map.targets.filter((t) => t.type === 'pawn'), shop = game.map.targets.find((t) => t.type === 'shop');
  assert.ok(pawns.length >= 2);
  const p = P('t0'); game._inventory.addItem(p, 'rings', 16); game._inventory.addItem(p, 'gold', 5);
  place('t0', shop.x, shop.z); game.handle('t0', { t: 'pawn' }); assert.equal(p.money, 0, 'zwykły sklep nie skupuje');
  place('t0', pawns[0].x, pawns[0].z); game.handle('t0', { t: 'interact' });
  assert.equal(p.money, 3000); assert.equal(val('t0'), 0); assert.equal(p.stolen, 3000); assert.equal(game.heists.size, 0);
  game.handle('t0', { t: 'interact' }); assert.equal(game.heists.size, 1, 'zwykły napad na lombard');
  const q = P('t1'); game._inventory.addItem(q, 'gold', 5); place('t1', pawns[0].x, pawns[0].z);
  game.handle('t1', { t: 'pawn' }); assert.equal(q.money, 0, 'w trakcie napadu lombard nie kupuje');
});

test('v42: biżuteria przepada przy śmierci, a policja zabezpiecza ją z ziemi', () => {
  const { game, P, val, place } = setup(), p = P('t0');
  game._inventory.addItem(p, 'pearls', 8); game._combat.accidentDeath(game, p, 'fall'); assert.equal(val('t0'), 0);
  game._inventory.addItem(p, 'pearls', 8); game.handle('t0', { t: 'drop', slot: p.inv.findIndex((e) => e?.id === 'pearls') });
  const gi = [...game.groundItems.values()][0]; place('c0', gi.x, gi.z); P('c0').y = p.y;
  game.handle('c0', { t: 'pickup', id: gi.id });
  assert.equal(game.groundItems.size, 0); assert.ok(!P('c0').inv.some((e) => e?.id === 'pearls'));
});

test('v42: Właściciel sklepu stoi 2 m dalej od windy towarowej i nie przechwytuje jej [E]', () => {
  const { game } = setup(), R = game.map.rotex, d = Math.hypot(R.fneg.x - R.liftTop.x, R.fneg.z - R.liftTop.z);
  assert.ok(d > NPC_R + 1.5, `${d}`); assert.ok(d < NPC_R + SPOT_R + 1);
  assert.ok(!resolveCircle(game.map, R.fneg.x, R.fneg.z, 0.45, R.y + 0.5).hit);
  assert.ok(Math.abs(heightAt(game.map, R.fneg.x, R.fneg.z) - R.y) < 0.3);
});
