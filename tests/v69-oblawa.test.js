// v69: obława – pasek 0–5 każdego złodzieja, policja NPC. Tylko tryb 2; w trybie 1 obławy nie ma (v77).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { level, add } from '../server/systems/heat.js';
import { CONFIG } from '../shared/config.js';
import { VEHICLE_BY_ID } from '../shared/vehicles.js';

const quiet = { npcPedestrians: 0, npcCars: 0 };
const shopOf = (g) => g.map.targets.find((q) => q.type === 'shop');
const duel = (config = {}) => { // dwie ekipy, bez patroli NPC
  const c = makeGame({ crews: [2, 1], config: { ...quiet, npcPoliceUnits: { 2: 0 }, ...config } }); return { ...c, t: shopOf(c.game) };
};

test('napad: pasek ładuje się płynnie, ma go tylko sprawca, a po ucieczce maleje do zera', () => {
  const { game: g, P, place, advance, t } = duel(), p = place('a0', t.x, t.z);
  place('a1', t.x + 300, t.z);
  p.cur = 'crowbar'; g.handle('a0', { t: 'interact' }); assert.equal(g.heists.size, 1);
  advance(g.cfg.heistAlertAfterSec - 0.5); assert.equal(level(p), 0, 'przed alarmem nic');
  let last = 0, max = 0, top = 0;
  for (let s = 0; s < 40; s += 0.05) { advance(0.05); max = Math.max(max, Math.abs(p.heat - last)); last = p.heat; top = Math.max(top, p.heat); }
  assert.equal(p.heistsDone, 1);
  assert.ok(max > 0 && max <= g.cfg.heatFillPerSec * 0.05 + 1e-9, `skok ${max}`);
  assert.ok(Math.abs(top - 1) < 0.02, `cały mały napad = 1 poziom, jest ${top}`);
  assert.equal(P('a1').heat, 0, 'kolega ma swój pasek');
  advance(g.cfg.heatDecaySec + 30, 0.25); assert.equal(p.heat, 0);
});

test('w pościgu pasek nie maleje, po zgubieniu policji maleje', () => {
  const { game: g, place, advance, t } = duel(), p = place('a0', t.x, t.z); p.heat = 3;
  p.flaggedUntil = g.now + 29; advance(30, 0.1); assert.equal(p.heat, 3);
  advance(24, 0.1);
  assert.ok(p.heat < 2.7 && p.heat > 2.3, String(p.heat));
});

test('zabójstwa: policjant, rywal z innej ekipy, przechodzień; dobicie zeruje obławę', () => {
  const W = { weapon: { stun: false, melee: false } }, e = makeGame({ crews: [2, 1], config: quiet }), g = e.game;
  g._combat.applyDamage(g, e.P(g.npcPolice.units[0].cops[0]), 500, 'a0', W);
  assert.ok(Math.abs(e.P('a0').heatIn - (CONFIG.heat.copKill + CONFIG.heat.copHurt)) < 0.02);
  add(g, e.P('a1'), 2); for (const id of ['a0', 'a1']) { e.P(id).state = 'downed'; g._arrests.eliminate(g, e.P(id), e.P('b0'), 'shot'); assert.equal(level(e.P(id)), 0); }
  const c = makeGame({ crews: [2, 1], config: { ...quiet, npcPoliceUnits: { 2: 0 } } });
  c.game._combat.applyDamage(c.game, c.P('b0'), 500, 'a0', W); assert.equal(c.P('a0').heatIn, CONFIG.heat.rivalKill); assert.equal(c.P('a1').heatIn, 0);
  const d = makeGame({ crews: [1, 1], config: { npcPedestrians: 5, npcCars: 0, npcPoliceUnits: { 2: 0 } } }), ped = d.game.npcs.peds[0], car = { id: 77, def: 't_rat', x: 0, y: 0, z: 0, yaw: 0, speed: 20, occupants: ['a0'], driver: 'a0', hp: 100 };
  const [x, z] = d.game.npcs.pedPos ? d.game.npcs.pedPos(ped) : [ped.x, ped.z]; ped.x = x; ped.z = z; car.x = x; car.z = z;
  d.game.vehicles.set(77, car); d.P('a0').vehicleId = 77; d.game.handle('a0', { t: 'npcHit', k: 'p', i: 0 });
  assert.equal(d.P('a0').heatIn, CONFIG.heat.pedHit);
  d.game.handle('a0', { t: 'npcHit', k: 'p', i: 0 }); assert.equal(d.P('a0').heatIn, CONFIG.heat.pedHit, 'leżącego nie liczy drugi raz');
});

test('tryb 1: obławy nie ma – napad i zabójstwo nic nie dodają, nie ma paska ani listy poszukiwanych', () => {
  const c = makeGame({ thieves: 2, police: 1, config: quiet }), g = c.game, t = shopOf(g), p = c.place('t0', t.x, t.z), b = g.map.bases.police, me = (id) => g.snapshotFor(c.P(id), g.snapshotCommon()).me;
  c.place('c0', b.x, b.z); p.cur = 'crowbar'; g.handle('t0', { t: 'interact' }); c.advance(g.cfg.heistDurationSec + 1); assert.equal(p.heistsDone, 1);
  g._combat.applyDamage(g, c.P('c0'), 500, 't0', { weapon: { stun: false, melee: false } }); c.advance(3);
  assert.equal(p.heat, 0); assert.equal(p.heatIn, 0); assert.equal(level(p), 0);
  assert.equal(me('t0').ht, undefined); assert.equal(me('c0').wl, undefined);
});

test('tryb 1: powalony złodziej i złodziej w reflektorze mają dla policji miejsce na mapie', () => {
  const c = makeGame({ thieves: 2, police: 1, config: quiet }), g = c.game, p = c.P('t0');
  g._combat.applyDamage(g, p, 500, null, {}); const e = c.evs('c0', 'downed').at(-1); assert.equal(e.x, p.x); assert.equal(e.z, p.z);
  const q = c.P('t1'), def = Object.values(VEHICLE_BY_ID).find((d) => d.spotlight), v = { id: 901, def: def.id, x: q.x, z: q.z, y: q.y + 20, yaw: 0, speed: 0, driver: 'c0', occupants: ['c0'], hp: 100 };
  g.vehicles.set(901, v); g._arrests.update(g, g.now);
  const s = c.evs('c0', 'spot').at(-1); assert.equal(s.pid, 't1'); assert.equal(s.x, q.x); assert.equal(g.snapshotCommon().p.find((o) => o.id === 't1').sp, 1);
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
