// v69: obława – pasek 0–5 każdego złodzieja, mapa policji (tryb 1), policja NPC (tryb 2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { level, wantedList, add } from '../server/systems/heat.js';
import { CONFIG } from '../shared/config.js';

const quiet = { npcPedestrians: 0, npcCars: 0 };
const duel = (config = {}) => { // policja daleko od złodziei
  const c = makeGame({ thieves: 2, police: 1, config: { ...quiet, ...config } }), t = c.game.map.targets.find((q) => q.type === 'shop');
  const b = c.game.map.bases.police; c.place('c0', b.x, b.z); return { ...c, t };
};
const wl = (g, id = 'c0') => g.snapshotFor(g.players.get(id), g.snapshotCommon()).me.wl;

test('napad: pasek ładuje się płynnie, ma go tylko sprawca, a po ucieczce maleje do zera', () => {
  const { game: g, P, place, advance, t } = duel(), p = place('t0', t.x, t.z);
  place('t1', t.x + 300, t.z);
  p.cur = 'crowbar'; g.handle('t0', { t: 'interact' }); assert.equal(g.heists.size, 1);
  advance(g.cfg.heistAlertAfterSec - 0.5); assert.equal(level(p), 0, 'przed alarmem nic');
  let last = 0, max = 0, top = 0;
  for (let s = 0; s < 40; s += 0.05) { advance(0.05); max = Math.max(max, Math.abs(p.heat - last)); last = p.heat; top = Math.max(top, p.heat); }
  assert.equal(p.heistsDone, 1);
  assert.ok(max > 0 && max <= g.cfg.heatFillPerSec * 0.05 + 1e-9, `skok ${max}`);
  assert.ok(Math.abs(top - 1) < 0.02, `cały mały napad = 1 poziom, jest ${top}`);
  assert.equal(P('t1').heat, 0, 'kolega ma swój pasek');
  advance(g.cfg.heatDecaySec + 30, 0.25); assert.equal(p.heat, 0);
});

test('w pościgu pasek nie maleje, po zgubieniu policji maleje', () => {
  const { game: g, place, advance, t } = duel(), p = place('t0', t.x, t.z); p.heat = 3;
  place('c0', t.x + 30, t.z); advance(30, 0.1); assert.equal(p.heat, 3);
  const b = g.map.bases.police; place('c0', b.x, b.z); advance(24, 0.1);
  assert.ok(p.heat < 2.7 && p.heat > 2.3, String(p.heat));
});

test('zabójstwa: policjant, rywal z innej ekipy, przechodzień; areszt i eliminacja zerują obławę', () => {
  const { game: g, P, place, advance, t } = duel(), W = { weapon: { stun: false, melee: false } };
  place('t0', t.x, t.z); g._combat.applyDamage(g, P('c0'), 500, 't0', W); advance(8);
  assert.ok(Math.abs(P('t0').heat - (CONFIG.heat.copKill + CONFIG.heat.copHurt)) < 0.02);
  g._arrests.arrest(g, P('t0'), P('c0')); assert.equal(P('t0').heat, 0); assert.equal(level(P('t0')), 0);
  add(g, P('t1'), 2); P('t1').state = 'downed'; g._arrests.eliminate(g, P('t1'), P('c0'), 'shot'); assert.equal(level(P('t1')), 0);
  const c = makeGame({ crews: [2, 1], config: { ...quiet, npcPoliceUnits: { 2: 0 } } });
  c.game._combat.applyDamage(c.game, c.P('b0'), 500, 'a0', W); assert.equal(c.P('a0').heatIn, CONFIG.heat.rivalKill); assert.equal(c.P('a1').heatIn, 0);
  const d = makeGame({ thieves: 1, police: 1, config: { npcPedestrians: 5, npcCars: 0 } }), ped = d.game.npcs.peds[0], car = { id: 77, def: 't_rat', x: 0, y: 0, z: 0, yaw: 0, speed: 20, occupants: ['t0'], driver: 't0', hp: 100 };
  const [x, z] = d.game.npcs.pedPos ? d.game.npcs.pedPos(ped) : [ped.x, ped.z]; ped.x = x; ped.z = z; car.x = x; car.z = z;
  d.game.vehicles.set(77, car); d.P('t0').vehicleId = 77; d.game.handle('t0', { t: 'npcHit', k: 'p', i: 0 });
  assert.equal(d.P('t0').heatIn, CONFIG.heat.pedHit);
  d.game.handle('t0', { t: 'npcHit', k: 'p', i: 0 }); assert.equal(d.P('t0').heatIn, CONFIG.heat.pedHit, 'leżącego nie liczy drugi raz');
});

test('tryb 1: poziom 0 – policja nic nie wie, 1–4 koło wokół złodzieja co jakiś czas, 5 cały czas', () => {
  const { game: g, place, P, advance, t } = duel({ heatDecaySec: 1e9 }), p = place('t0', t.x, t.z);
  advance(1); assert.deepEqual(wl(g), []);
  let prev = null;
  for (const lv of [1, 2, 3, 4]) {
    p.heat = lv; const M = g.cfg.heatMap[lv]; advance(0.1);
    const w = wl(g)[0]; assert.equal(w.lv, lv); assert.equal(w.r, M.r);
    assert.ok(Math.hypot(w.x - p.x, w.z - p.z) <= M.r, 'złodziej jest w kole');
    if (prev) { assert.ok(M.r < prev.r && M.every < prev.every); }
    prev = M; p.x += 5;
    advance(M.every - 1, 0.25); assert.equal(wl(g)[0].n, w.n, 'do następnego meldunku nic nowego');
    advance(1.5, 0.25); assert.equal(wl(g)[0].n, w.n + 1);
  }
  p.heat = 5; advance(0.1); assert.deepEqual(wl(g), [{ id: 't0', lv: 5 }]);
  const s = g.snapshotFor(P('t0'), g.snapshotCommon()).me; assert.equal(s.ht, 5); assert.equal(s.wl, undefined, 'złodziej nie dostaje listy policji');
  p.heat = 0; advance(0.1); assert.deepEqual(wantedList(g), []);
});

test('tryb 2: policja NPC zostawia czystego w spokoju, a im wyższa obława, tym więcej patroli', () => {
  const hunted = (heat, sec) => { // stoi obok pierwszego radiowozu, nieśmiertelny
    const { game: g, advance } = makeGame({ crews: [1, 1], config: { ...quiet, heatDecaySec: 1e9 } }), p = g.players.get('a0'), NP = g.npcPolice.units, v = g.vehicles.get(NP[0].vid);
    const at = { x: v.x + 6, z: v.z + 6, y: v.y }; let max = 0;
    for (let s = 0; s < sec; s++) { Object.assign(p, at, { hp: 100, state: 'alive', heat }); advance(1, 0.1); max = Math.max(max, NP.filter((u) => u.target === 'a0' || u.inc?.who === 'a0').length); }
    return max;
  };
  assert.equal(hunted(0, 20), 0); assert.equal(hunted(1, 60), 1); 
  const mid = hunted(3, 60); assert.ok(mid >= 2 && mid <= CONFIG.heatPolice[3].units, `po radiu dojeżdżają patrole z okolicy: ${mid}`); // ile zdąży, zależy od tego, gdzie akurat krążą
  assert.equal(hunted(5, 60), 4, 'na poziomie 5 jadą wszystkie patrole');
});

test('tryb 2: czysty złodziej, który strzeli do patrolu, od razu ma obławę i patrol odpowiada', () => {
  const { game: g, P } = makeGame({ crews: [1, 1], config: quiet }), u = g.npcPolice.units[0];
  g._combat.applyDamage(g, P(u.cops[0]), 20, 'a0', { weapon: {} });
  assert.equal(level(P('a0')), 1); assert.equal(u.target, 'a0');
});
