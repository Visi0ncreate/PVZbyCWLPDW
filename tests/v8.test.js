// v8: nowe modele postaci (police.glb, thief.glb z animacjami), skakanie i kucanie.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeGame } from './helpers.js';
import { generateMap, heightAt } from '../shared/map.js';
import { stepFoot, FOOT_SPEED, CROUCH_SPEED, MAX_JUMP_H } from '../shared/physics.js';
import { raycast } from '../server/systems/combat.js';

const map = generateMap();

function glbInfo(file) {
  const b = readFileSync(new URL(`../client/models/${file}.glb`, import.meta.url));
  assert.equal(b.toString('ascii', 0, 4), 'glTF');
  const j = JSON.parse(b.slice(20, 20 + b.readUInt32LE(12)).toString());
  return { nodes: j.nodes.map((n) => n.name), anims: j.animations.map((a) => a.name) };
}

test('modele policjanta i złodzieja: szkielet i komplet animacji (z pliku + dorobione)', () => {
  const need = ['Idle', 'Walk', 'Run', 'Jump', 'Crouch_Idle', 'Crouch_Walk', 'Weapon_Idle', 'Weapon_Walk', 'Weapon_Run',
    'Weapon_Crouch_Idle', 'Weapon_Crouch_Walk', 'Sit', 'Downed', 'Reload', 'Melee', 'Cuffed'];
  for (const f of ['police', 'thief']) {
    const { nodes, anims } = glbInfo(f);
    for (const b of ['Hips', 'Chest', 'Head', 'Hand_R', 'Weapon_R', 'Foot_L']) assert.ok(nodes.includes(b), `${f}: kość ${b}`);
    for (const a of need) assert.ok(anims.includes(a), `${f}: animacja ${a}`);
  }
  assert.ok(glbInfo('police').anims.includes('Salute'));
});

function flatSpot() {
  // płaski kawałek terenu w mieście, bez kolizji wokół
  const t = map.towns[0];
  for (let x = t.minX + 5; x < t.maxX - 5; x += 3) for (let z = t.minZ + 5; z < t.maxZ - 5; z += 3) {
    const s = { x, z, y: heightAt(map, x, z) };
    const probe = { ...s };
    stepFoot(probe, { f: 0, r: 0, yaw: 0 }, 0.05, map);
    if (Math.abs(heightAt(map, x + 4, z) - s.y) < 0.05 && probe.x === x && probe.z === z) return s;
  }
  throw new Error('brak płaskiego miejsca');
}

test('skok: wybicie, ~1.1 m w górę, lądowanie po < 1 s; nie da się skakać w powietrzu', () => {
  const s = flatSpot(), g0 = s.y;
  stepFoot(s, { f: 0, r: 0, yaw: 0, jump: true }, 1 / 60, map);
  let maxH = 0, t = 0, doubleTried = false;
  while (t < 2) {
    const inAir = s.jh > 0;
    stepFoot(s, { f: 0, r: 0, yaw: 0, jump: !doubleTried && t > 0.2 }, 1 / 60, map);
    if (t > 0.2) doubleTried = true;
    t += 1 / 60; maxH = Math.max(maxH, s.jh);
    if (!inAir && s.jh === 0 && t > 0.1) break;
  }
  assert.ok(maxH > 0.9 && maxH <= MAX_JUMP_H, `wysokość skoku ${maxH}`);
  assert.ok(t > 0.6 && t < 1.0, `czas w powietrzu ${t}`);
  assert.equal(s.jh, 0); assert.ok(Math.abs(s.y - heightAt(map, s.x, s.z)) < 1e-6);
  assert.ok(Math.abs(s.y - g0) < 0.5);
});

test('kucanie: wolniejszy ruch, bez sprintu i bez skoku', () => {
  const a = flatSpot(), b = { ...a };
  for (let i = 0; i < 30; i++) {
    stepFoot(a, { f: 1, r: 0, yaw: 0, sprint: true, crouch: true, jump: true }, 1 / 30, map);
    stepFoot(b, { f: 1, r: 0, yaw: 0 }, 1 / 30, map);
  }
  assert.ok(a.crouch); assert.equal(a.jh, 0);
  assert.ok(Math.abs(a.speed - CROUCH_SPEED) < 0.2, `prędkość kucania ${a.speed}`);
  assert.ok(Math.abs(b.speed - FOOT_SPEED) < 0.3);
});

test('serwer: przyjmuje wysokość skoku (z limitem) i kucanie, wysyła je innym; kucający to mniejszy cel', () => {
  const { game, advance, place, P } = makeGame({ thieves: 1, police: 1 });
  const t = map.towns[1];
  const cx = (t.minX + t.maxX) / 2, cz = (t.minZ + t.maxZ) / 2;
  const th = place('t0', cx, cz), cop = place('c0', cx, cz + 12);
  advance(0.2);
  const g = heightAt(game.map, cx, cz);
  game.handle('t0', { t: 'st', seq: th.tpSeq, x: cx, y: g + 5, z: cz, yaw: 0, speed: 0, jh: 5 });
  assert.equal(th.jh, MAX_JUMP_H); assert.ok(Math.abs(th.y - (g + MAX_JUMP_H)) < 1e-6);
  advance(0.1);
  game.handle('t0', { t: 'st', seq: th.tpSeq, x: cx, y: g, z: cz, yaw: 0, speed: 0, jh: 0, cr: 1 });
  assert.equal(th.crouch, true); assert.equal(th.y, g);
  game.broadcastSnapshots();
  // strzał na wysokości klatki piersiowej stojącego trafia ponad kucającego
  const oy = cop.y + 1.4;
  const dy = (g + 1.55) - oy, dz = cz - cop.z;
  const L = Math.hypot(dy, dz);
  const hitCrouch = raycast(game, P('c0'), cx, oy, cop.z, 0, dy / L, dz / L, 40);
  assert.ok(!hitCrouch || !hitCrouch.player, 'nad głową kucającego');
  th.crouch = false;
  const hitStand = raycast(game, P('c0'), cx, oy, cop.z, 0, dy / L, dz / L, 40);
  assert.equal(hitStand?.player?.id, 't0', 'stojącego trafia');
});
