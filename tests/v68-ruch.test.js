// v68: stamina, przewrót pod Q, pływanie i kucanie
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { makeGame } from './helpers.js';
import { heightAt } from '../shared/map.js';
import { stepFoot, SPRINT_SPEED, FOOT_SPEED } from '../shared/physics.js';
import { stepStamina, STAMINA, ROLL_SEC } from '../shared/stamina.js';
import { TEAM_BONES, makeSkeleton, newGait, solveGait, solveSwim, solveRoll } from '../client/js/gait.js';

const { map } = makeGame().game;
const spot = () => { for (let x = -600; x < 600; x += 23) for (let z = -600; z < 600; z += 23) { const y = heightAt(map, x, z); if (y < 1 || ![0, 6, 12, 20].every((d) => Math.abs(heightAt(map, x, z + d) - y) < 0.4)) continue; const s = { x, y, z }; for (let i = 0; i < 60; i++) stepFoot(s, { f: 1, r: 0, yaw: 0 }, 1 / 30, map); if (s.z - z > 9) return { x, y, z }; } assert.fail('brak miejsca'); };
const go = (s, inp, dt = 1 / 30) => { const i = { f: 0, r: 0, yaw: 0, ...inp }; stepStamina(s, i, dt); stepFoot(s, i, dt, map); return i; };

test('sprint zużywa staminę, po wyczerpaniu biegnie się zwykłym tempem, a odpoczynek ją odnawia', () => {
  const s = { sta: STAMINA.max }, dt = 0.1; let t = 0;
  while (!s.tired && t < 60) { stepStamina(s, { f: 1, sprint: true }, dt); t += dt; }
  assert.ok(t > 10 && t < 15, `pełny pasek starcza na ${t} s`);
  const i = { f: 1, sprint: true }; stepStamina(s, i, dt); assert.equal(i.sprint, false);
  for (t = 0; t < 8; t += dt) stepStamina(s, {}, dt); assert.equal(s.sta, STAMINA.max); assert.equal(s.tired, false);
  const j = { f: 1, sprint: true }; stepStamina(s, j, dt); assert.equal(j.sprint, true);
  s.sta = 10; for (t = 0; t < 3; t += dt) stepStamina(s, { f: 1, sprint: true }, dt, true); assert.ok(s.sta > 50, 'w pojeździe się odpoczywa');
});

test('przewrót: w stronę ruchu, z niską sylwetką, kosztuje staminę, bez niej się nie uda', () => {
  for (const [f, r, dx, dz] of [[1, 0, 0, 1], [-1, 0, 0, -1], [0, 1, -1, 0], [0, 0, 0, 1]]) {
    const s = { ...spot(), sta: 100 }, x = s.x, z = s.z; go(s, { f, r, roll: true }); assert.ok(s.tumble); assert.ok(s.sta < 80); let n = 1;
    while (s.tumble && n < 60) { go(s, { roll: true, jump: true }); assert.equal(s.jh || 0, 0); n++; }
    assert.ok(Math.abs(n / 30 - ROLL_SEC) < 0.08); const d = (s.x - x) * dx + (s.z - z) * dz; if (dz === 1) assert.ok(d > 3 && d < 6, `${f},${r}: ${d} m`);
  }
  const s = { ...spot(), sta: 5 }; go(s, { f: 1, roll: true }); assert.ok(!s.tumble); assert.ok(s.noSta);
  for (const st of [{ pallet: true }, { haul: true }, { jh: 0.5, vy: 1 }]) { const q = { ...spot(), sta: 100, ...st }; go(q, { f: 1, roll: true }); assert.ok(!q.tumble, JSON.stringify(st)); }
  assert.ok(SPRINT_SPEED > FOOT_SPEED);
});

test('serwer: przewrót widzą inni, trwa określony czas i nie da się w nim strzelać', () => {
  const { game, clock, place, P } = makeGame({ thieves: 1, police: 1 }), q = spot(), c = place('c0', q.x, q.z);
  c.cur = 'glock'; c.weapons.glock = { mag: 5, reserve: 0 }; c.lastShot = -99;
  const st = (o) => game.handle('c0', { t: 'st', seq: c.tpSeq, x: c.x, y: c.y, z: c.z, yaw: 0, speed: 5, jh: 0, ...o }), snap = () => game.snapshotCommon().p.find((p) => p.id === 'c0'), shot = () => game.handle('c0', { t: 'shoot', ox: c.x, oy: c.y + 1.4, oz: c.z, dx: 0, dy: 0, dz: 1 });
  clock.t += 0.1; st({ cr: 1, ro: 1.5 }); assert.equal(snap().ro, 1.5); assert.equal(snap().cr, 1); shot(); assert.equal(c.weapons.glock.mag, 5);
  clock.t += 0.4; st({ ro: 2 }); assert.equal(snap().ro, 1.5, 'trwającego przewrotu się nie przedłuża');
  clock.t += 0.4; st({}); assert.equal(snap().ro, undefined); assert.equal(c.crouch, false); shot(); assert.equal(c.weapons.glock.mag, 4);
  assert.equal(P('t0').rollUntil, 0);
});

const load = (name) => { const b = readFileSync(new URL(`../client/models/${name}.glb`, import.meta.url)), J = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))), nodes = J.nodes.map((x) => { const o = new THREE.Bone(); o.name = x.name || ''; if (x.translation) o.position.fromArray(x.translation); if (x.rotation) o.quaternion.fromArray(x.rotation); return o; }); J.nodes.forEach((x, i) => (x.children || []).forEach((c) => nodes[i].add(nodes[c]))); const g = new THREE.Group(); for (const i of J.scenes[0].nodes) g.add(nodes[i]); return g; };
const wp = (m, n) => m.getObjectByName(n).getWorldPosition(new THREE.Vector3());

test('przewrót toczy się po ziemi (nic pod nią) i kończy na nogach; pływanie bez szarpnięć', () => {
  for (const name of ['police', 'thief', 'thief_skory', 'thief_dresy']) {
    const m = load(name), S = makeSkeleton(m, TEAM_BONES), G = newGait(1), dt = 1 / 60;
    for (const turn of [0, 1.57, -1.57, 3.1]) { let min = 9, head = 9; for (let u = 0; u <= 1.001; u += dt / ROLL_SEC) { solveRoll(S, G, dt, u, turn); m.updateMatrixWorld(true); for (const n of TEAM_BONES) { const y = wp(m, n).y; assert.ok(Number.isFinite(y)); min = Math.min(min, y); } head = Math.min(head, wp(m, 'Head').y); } assert.ok(min > 0.02, `${name} ${turn}: ${min}`); assert.ok(head < 0.35, `głowa nisko ${head}`); assert.ok(wp(m, 'Head').y > 1.05); }
    let prev = null; const G2 = newGait(2);
    for (let i = 0; i < 900; i++) {
      solveSwim(S, G2, dt, i < 200 ? 0 : i < 500 ? 2.4 : i < 800 ? 3.8 : 0); m.updateMatrixWorld(true); assert.ok(wp(m, 'Head').y > 1.05, 'głowa nad wodą');
      const q = S.bones.map((b) => b.quaternion.clone()); if (prev) q.forEach((a, k) => assert.ok(a.angleTo(prev[k]) / dt < 40, `szarpnięcie ${name} ${TEAM_BONES[k]} klatka ${i}: ${a.angleTo(prev[k]) / dt}`)); prev = q;
    }
    const G3 = newGait(3); for (let i = 0; i < 90; i++) solveGait(S, G3, dt, { speed: 0, crouch: true }, null, 0); m.updateMatrixWorld(true); assert.ok(wp(m, 'Head').y < 1.25 && wp(m, 'Hips').y > 0.35, 'kucanie naprawdę nisko'); for (const n of ['LowerLeg_R', 'LowerLeg_L', 'Foot_R']) assert.ok(wp(m, n).y > 0.05, `${n} ${wp(m, n).y}`);
  }
});
