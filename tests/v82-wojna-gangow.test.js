// v82: wojna gangów – plakaty Łysego w trybie z ekipami (server/systems/turf.js) i nowe plakaty w zamianie stron.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeGame, climbUp } from './helpers.js';
import { gameMap, heightAt } from '../shared/map.js';
import { boardWorld, BOARD_W, BOARD_H, SEE_R } from '../shared/lysy.js';
import { CREWS } from '../shared/config.js';
import { rate, canSee } from '../server/systems/turf.js';

const B = gameMap().lysy.boards, NPC = gameMap().lysy.npc;
const war = (crews = [1, 1]) => makeGame({ crews, config: { testMode: true, roundDurationSec: 7200, npcPoliceUnits: { 2: 0, 3: 0 }, npcPedestrians: 0, npcCars: 0 } });
const talk = (c, id) => { const p = c.place(id, NPC.x, NPC.z + 1); if (NPC.y != null) p.y = NPC.y; c.game.handle(id, { t: 'lysy', a: 'accept' }); };
const ly = (c, id) => c.game.snapshotFor(c.P(id), c.game.snapshotCommon()).ly;
const jump = (c, sec) => { c.clock.t += sec; c.game.tick(); };
// szybkie powieszenie: gracz od razu na pomoście
const post = (c, id, i) => { const b = B[i], q = boardWorld(b, 0, 0.9), p = c.place(id, q.x, q.z); p.perch = i; c.game.handle(id, { t: 'lysy', a: 'hang' }); jump(c, c.game.cfg.lysyHangSec + 0.1); p.perch = null; c.place(id, 0, 0); };
const front = (c, id, i, v = 20) => { const q = boardWorld(B[i], 0, v), p = c.place(id, q.x, q.z); p.y = heightAt(c.game.map, q.x, q.z); return p; };
const last = (c, id, kind) => c.evs(id, kind).at(-1)?.text || '';

test('wojna gangów: obie ekipy mają misję naraz, plakat wisi po prawdziwym wejściu na billboard', () => {
  const c = war(), T = c.game.turf; talk(c, 'a0'); talk(c, 'b0');
  assert.deepEqual(T.joined, [true, true]);
  climbUp(c, 'a0', B[0]); c.game.handle('a0', { t: 'lysy', a: 'hang' });
  c.advance(c.game.cfg.lysyHangSec - 1); assert.equal(T.owner[0], -1); c.advance(1.2); assert.equal(T.owner[0], 0);
  assert.equal(c.game.lysy.state, 'idle'); assert.equal(c.P('a0').squad ?? null, null, 'zlecenie nie zajmuje ekipy z laptopa');
});
test('wojna gangów: bez plakatów od Łysego nie da się wieszać, zejście przerywa', () => {
  const c = war(), T = c.game.turf; post(c, 'a0', 0); assert.equal(T.owner[0], -1); assert.match(last(c, 'a0', 'error'), /Najpierw weź plakaty/);
  talk(c, 'a0'); const q = boardWorld(B[0], 0, 0.9), p = c.place('a0', q.x, q.z); p.perch = 0; c.game.handle('a0', { t: 'lysy', a: 'hang' }); jump(c, 3); p.perch = null; jump(c, 9);
  assert.equal(T.owner[0], -1); assert.equal(T.hangs.size, 0);
});
test('wojna gangów: 500 $ co 2 minuty od powieszenia, dla każdego z ekipy', () => {
  const c = war([2, 2]); talk(c, 'a0'); post(c, 'a0', 0);
  jump(c, 119); assert.equal(c.P('a0').money, 0); jump(c, 1.1);
  assert.equal(c.P('a0').money, 500); assert.equal(c.P('a1').money, 500); assert.equal(c.P('b0').money, 0);
  post(c, 'a0', 1); jump(c, 120); jump(c, 1); assert.equal(c.P('a1').money, 500 * 3, 'dwa plakaty: dwie wypłaty');
});
test('wojna gangów: mniejsza ekipa dostaje na osobę tyle więcej, że plakat daje ekipom tyle samo', () => {
  const c = war([3, 2, 1]), g = c.game; assert.deepEqual([0, 1, 2].map((k) => rate(g, k)), [500, 750, 1500]);
  g.setDisconnected('a0', true); assert.deepEqual([0, 1, 2].map((k) => rate(g, k)), [500, 500, 1000]);
  g.setDisconnected('d0', true); assert.equal(rate(g, 2), 0);
});
test('wojna gangów: zaklejanie – ostrzeżenie, ochrona 60 s, koniec wypłat dla poprzedniej ekipy', () => {
  const c = war(), T = c.game.turf; talk(c, 'a0'); talk(c, 'b0'); post(c, 'a0', 0);
  post(c, 'b0', 0); assert.equal(T.owner[0], 0); assert.match(last(c, 'b0', 'error'), /zakleisz za/);
  jump(c, 50); { const q = boardWorld(B[0], 0, 0.9); c.place('b0', q.x, q.z).perch = 0; } c.game.handle('b0', { t: 'lysy', a: 'hang' }); assert.match(last(c, 'a0', 'warn'), /Ktoś zakleja wasz plakat/); assert.doesNotMatch(last(c, 'a0', 'warn'), /Skóry/);
  jump(c, 10.1); assert.equal(T.owner[0], 1); assert.match(last(c, 'a0', 'warn'), /Straciliście plakat/);
  c.P('b0').perch = null; jump(c, 121); assert.equal(c.P('a0').money, 0); assert.equal(c.P('b0').money, 500);
});
test('wojna gangów: rywal nie dostaje żadnej informacji o plakacie, dopóki go nie zobaczy, potem wie cała jego ekipa', () => {
  const c = war([1, 2]); talk(c, 'a0'); const n = c.evs('b0').length; post(c, 'a0', 0);
  assert.equal(c.evs('b0').length, n); assert.ok(!c.msgs('b0', 'fx').some((m) => m.k === 'poster'));
  c.place('b0', B[0].x + 1500, B[0].z); assert.deepEqual([ly(c, 'b0').k[0], ly(c, 'b0').t[0]], [-1, null]); assert.deepEqual(ly(c, 'b0').hg, []);
  c.game.handle('b0', { t: 'lysy', a: 'seen', b: 0 }); assert.equal(ly(c, 'b0').k[0], -1, 'z daleka nie widać');
  front(c, 'b0', 0, -20); c.game.handle('b0', { t: 'lysy', a: 'seen', b: 0 }); assert.equal(ly(c, 'b0').k[0], -1, 'od tyłu nie widać');
  front(c, 'b0', 0); assert.equal(ly(c, 'b0').t[0], 0); c.game.handle('b0', { t: 'lysy', a: 'seen', b: 0 });
  assert.equal(ly(c, 'b1').k[0], 0); assert.match(last(c, 'b1', 'info'), /B0 widzi plakat ekipy Kaptury/);
  const m = c.evs('b1').length; c.game.handle('b0', { t: 'lysy', a: 'seen', b: 0 }); assert.equal(c.evs('b1').length, m, 'raz');
  for (const bad of [undefined, 9, -1, 'x', 0.5, null]) c.game.handle('b0', { t: 'lysy', a: 'seen', b: bad });
});
test('wojna gangów: na mapie zostaje to, co ekipa widziała ostatnio', () => {
  const c = war([1, 1, 1]); for (const id of ['a0', 'b0', 'd0']) talk(c, id);
  post(c, 'a0', 0); front(c, 'b0', 0); c.game.handle('b0', { t: 'lysy', a: 'seen', b: 0 }); c.place('b0', 0, 0);
  jump(c, 61); post(c, 'd0', 0); assert.deepEqual(['a0', 'b0', 'd0'].map((id) => ly(c, id).k[0]), [-1, 0, 2]);
});
test('wojna gangów: z placu przed każdym billboardem widać plakat, ściana go zasłania', () => {
  const c = war(); for (const b of B) { front(c, 'a0', b.i, 12); assert.ok(canSee(c.game, c.P('a0'), b), b.town); }
  let hidden = 0; for (const b of B) for (let u = -80; u <= 80; u += 10) for (let v = 20; v <= 90; v += 10) { const q = boardWorld(b, u, v), p = c.place('a0', q.x, q.z); if (Math.hypot(u, v) < SEE_R && !canSee(c.game, p, b)) hidden++; }
  assert.ok(hidden > 20);
});
test('wojna gangów: 5 miast naraz – raz na rundę 20 000 $ do podziału i traktor dla każdego, także po stracie plakatu', () => {
  const c = war([2, 1]), T = c.game.turf; talk(c, 'a0'); talk(c, 'b0');
  for (let i = 0; i < 4; i++) post(c, 'a0', i); assert.equal(T.prize[0], 0); post(c, 'a0', 4); assert.equal(T.prize[0], 1);
  jump(c, 61); post(c, 'b0', 0); assert.equal(T.owner[0], 1);
  const m = c.P('a1').money; talk(c, 'a1'); assert.equal(T.prize[0], 2); assert.equal(c.P('a1').money - m, 10000);
  assert.ok(c.P('a0').garage.has('l_ursus') && c.P('a1').garage.has('l_ursus') && !c.P('b0').garage.has('l_ursus'));
  const n = c.P('a1').money; talk(c, 'a1'); assert.equal(c.P('a1').money, n);
});
test('plakaty: obrazek dla każdej ekipy, billboard w jego proporcjach, zamiana stron bez zmian w mechanice', () => {
  for (const q of CREWS) assert.ok(fs.existsSync(new URL(`../client/img/plakaty/${q.id}.jpg`, import.meta.url)), q.id);
  assert.ok(Math.abs(BOARD_W / BOARD_H - 1086 / 1448) < 0.001);
  const c = makeGame(); talk(c, 't0'); assert.equal(c.game.lysy.state, 'active'); assert.equal(c.game.turf, undefined); assert.equal(ly(c, 't0').b, '00000');
});
test('policja NPC: policjanci, którzy wysiedli, wracają do radiowozu (wcześniej wyjątek zatrzymywał pętlę gry)', () => {
  const c = makeGame({ crews: [1, 1], config: { testMode: true, npcPedestrians: 0, npcCars: 0 } }), g = c.game;
  const v = [...g.vehicles.values()].find((q) => q.npc), cops = v.occupants.filter(Boolean).map((id) => g.players.get(id)); assert.ok(cops.length);
  for (const [i, p] of cops.entries()) { p.vehicleId = null; p.seat = -1; p.x = v.x + 6; p.z = v.z + i; } v.occupants.fill(null); v.driver = null; v.speed = 0;
  c.advance(8); assert.ok(cops.some((p) => p.vehicleId === v.id));
});
