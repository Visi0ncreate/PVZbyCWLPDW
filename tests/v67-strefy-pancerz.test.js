// v67: obrażenia zależne od miejsca trafienia i pancerz +50 HP w bazie (v78: dwa naraz, głowa ×3)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { makeGame } from './helpers.js';
import { heightAt } from '../shared/map.js';
import { ASSETS } from '../client/js/assets.js';
import { buildRigCharacter, animateRig, setRigWeapon } from '../client/js/rig.js';
import { bodyAt, riderAt, HEAD_R } from '../shared/hitzones.js';
import { WEAPON_BY_ID as W } from '../shared/weapons.js';
import { ITEM_BY_ID } from '../shared/items.js';

function field(map) {
  for (let x = -1000; x < 1000; x += 23) for (let z = -700; z < 700; z += 23) {
    const h = heightAt(map, x, z);
    if (h > 1 && !map.colliders.some((c) => c.maxX > x - 14 && c.minX < x + 14 && c.maxZ > z - 14 && c.minZ < z + 14) && [[10, 0], [0, 10], [-10, 0], [0, -10]].every(([a, b]) => Math.abs(heightAt(map, x + a, z + b) - h) < 0.4)) return { x, z };
  }
  throw new Error('brak pola');
}
// c0 strzela z 8 m w punkt (bok, wysokość) na ciele t0, który stoi do niego przodem
function hit(ctx, side, up, { w = 'glock', crouch = false, vt, from = 'c0', to = 't0' } = {}) {
  const { game, P } = ctx, s = ctx.spot ||= field(game.map), a = P(from), b = P(to), y = heightAt(game.map, s.x, s.z);
  Object.assign(a, { x: s.x, z: s.z + 8, y, cur: w, lastShot: -99, reloadUntil: 0 }); a.weapons[w] = { mag: 9, reserve: 0 };
  if (vt === undefined) Object.assign(b, { x: s.x, z: s.z, y, yaw: 0 }); b.crouch = crouch;
  const o = [a.x, y + 1.4, a.z], d = [s.x + side - o[0], y + up - o[1], s.z - o[2]], l = Math.hypot(...d), all = b.hp + (b.armor || 0), rnd = game.random; game.random = () => 0.5; // bez rozrzutu
  game.handle(from, { t: 'shoot', ox: o[0], oy: o[1], oz: o[2], dx: d[0] / l, dy: d[1] / l, dz: d[2] / l, vt });
  game.random = rnd; return all - b.hp - b.armor;
}
const fresh = (cfg) => makeGame({ thieves: 1, police: 1, config: cfg });

test('głowa ×3, tułów ×1, ręce i nogi ×0,5', () => {
  const g = () => fresh();
  assert.equal(hit(g(), 0, 1.75), 54); assert.equal(hit(g(), 0, 1.2), 18);
  for (const [x, y] of [[0.1, 0.5], [-0.12, 0.2], [0.3, 1.2], [-0.32, 1.0]]) assert.equal(hit(g(), x, y), 9, `${x},${y}`);
  assert.equal(hit(g(), 0, 1.25, { crouch: true }), 54); assert.equal(hit(g(), 0, 0.75, { crouch: true }), 18);
  const s = g(); s.P('c0').owned.add('sniper'); s.game._inventory.addItem(s.P('c0'), 'sniper');
  hit(s, 0, 1.75, { w: 'sniper' }); assert.equal(s.P('t0').state, 'downed', 'snajperka w głowę powala od razu');
  assert.deepEqual(s.msgs('c0', 'hit').at(-1).z, 'head');
});

test('cios łomem i pałką zawsze liczy się jak w tułów', () => {
  const c = fresh(), a = c.P('t0'), b = c.P('c0'), s = field(c.game.map), y = heightAt(c.game.map, s.x, s.z);
  Object.assign(a, { x: s.x, z: s.z, y, cur: 'crowbar', lastShot: -99 }); Object.assign(b, { x: s.x + 0.6, z: s.z + 1.2, y });
  c.game.handle('t0', { t: 'shoot', ox: a.x, oy: y + 1.4, oz: a.z, dx: 0, dy: -0.1, dz: 1 }); assert.equal(b.hp, 100 - W.crowbar.damage);
});

test('biegnący cel: liczy się miejsce, w którym widział go strzelający', () => {
  const c = fresh(), { game, P, clock } = c, s = c.spot = field(game.map), b = P('t0'), y = heightAt(game.map, s.x, s.z);
  let seen; for (let i = 0; i <= 6; i++) { Object.assign(b, { x: s.x + (i - 3) * 0.4, y, z: s.z, yaw: Math.PI / 2 }); clock.t += 1 / 15; if (i === 3) seen = clock.t; game.broadcastSnapshots(); }
  assert.equal(hit(c, 0.09, 1.75, { vt: seen }), 54, 'głowa tam, gdzie była na ekranie');
  assert.equal(hit(c, 0, 1.2, { vt: null }), 0, 'bez czasu z klienta cel jest już 1,2 m dalej');
  assert.deepEqual(game.whereWas(b, null), b);
});

test('strefy zgadzają się z modelami postaci', () => {
  const load = (name) => { const b = readFileSync(new URL(`../client/models/${name}.glb`, import.meta.url)), n = b.readUInt32LE(12), J = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n); const arr = (i) => { const a = J.accessors[i], v = J.bufferViews[a.bufferView], k = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type], o = (v.byteOffset || 0) + (a.byteOffset || 0), out = new Float32Array(a.count * k); for (let j = 0; j < out.length; j++) out[j] = bin.readFloatLE(o + (v.byteStride ? Math.floor(j / k) * v.byteStride + (j % k) * 4 : j * 4)); return out; };
    const nodes = J.nodes.map((x) => { const o = new THREE.Bone(); o.name = x.name || ''; if (x.translation) o.position.fromArray(x.translation); if (x.rotation) o.quaternion.fromArray(x.rotation); return o; }); J.nodes.forEach((x, i) => (x.children || []).forEach((k) => nodes[i].add(nodes[k]))); const scene = new THREE.Group(); for (const i of J.scenes[0].nodes) scene.add(nodes[i]);
    const clips = {}; for (const a of J.animations) for (const [suf, arms] of [['', null], [':arms', true], [':lower', false]]) clips[a.name + suf] = new THREE.AnimationClip(a.name + suf, -1, a.channels.filter((c) => arms == null || /Arm_|Hand_|Weapon_R/.test(J.nodes[c.target.node].name) === arms).map((c) => { const s = a.samplers[c.sampler], rot = c.target.path === 'rotation'; return new (rot ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack)(`${J.nodes[c.target.node].name}.${rot ? 'quaternion' : 'position'}`, arr(s.input), arr(s.output)); })); return { scene, clips, top: 1.9 }; };
  const up = new THREE.Vector3(0, 0.1, 0.02); // środek czaszki nad kością głowy
  for (const [t, f] of [['police', 'police'], ['thief', 'thief']]) { ASSETS.chars[t] = load(f); for (const [pose, a] of [['stand', {}], ['stand', { speed: 2.9 }], ['stand', { speed: 6 }], ['stand', { aim: true }], ['crouch', { crouch: true }], ['crouch', { crouch: true, speed: 2.1 }], ['frog', { fly: 'swim', speed: 2.4 }], ['swim', { fly: 'swim', speed: 3.8 }], ['tread', { fly: 'swim', speed: 0 }], ['hang', { fly: 'hang' }], ['para', { fly: 'para' }]]) {
    const c = buildRigCharacter(t); setRigWeapon(c, 'pistol', () => new THREE.Group()); const B = bodyAt(pose, { x: 0, y: 0, z: 0, yaw: 0 }), max = { h: 0, b: 0 };
    for (let i = 0; i < 460; i++) { animateRig(c, 1 / 60, { speed: 0, reload: -1, melee: 0, turn: 0, pitch: 0, ...a }); if (i < 100) continue; c.updateMatrixWorld(true); const h = c.getObjectByName('Head').localToWorld(up.clone()), n = c.getObjectByName('Neck').getWorldPosition(new THREE.Vector3()); max.h = Math.max(max.h, h.distanceTo(new THREE.Vector3(...B.h))); max.b = Math.max(max.b, n.distanceTo(new THREE.Vector3(...B.b))); }
    assert.ok(max.h < HEAD_R * 0.8, `${t} ${pose} ${JSON.stringify(a)}: głowa ${max.h.toFixed(2)} m od środka strefy`); assert.ok(max.b < 0.32, `${t} ${pose}: szyja ${max.b.toFixed(2)}`);
  }
    // motocyklista w złożeniu – tak samo sadza go klient (HUMAN_SIT_PELVIS = 0,62, siodło 0,78)
    const c = buildRigCharacter(t); for (let i = 0; i < 60; i++) animateRig(c, 1 / 60, { speed: 0, reload: -1, melee: 0, turn: 0, pitch: 0, seated: true, driver: true });
    c.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.7).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.4)); c.position.set(0, 0.78 - 0.62, -0.28).applyQuaternion(c.quaternion); c.updateMatrixWorld(true);
    const h = c.getObjectByName('Head').localToWorld(up.clone()), B = riderAt({ kind: 'moto', body: 'moto_road' }, { x: 0, y: 0, z: 0, yaw: 0.7, lean: 0.4 }, 0); assert.ok(h.distanceTo(new THREE.Vector3(...B.h)) < HEAD_R * 0.8, `${t} motocykl ${h.toArray().map((x) => x.toFixed(2))} / ${B.h.map((x) => x.toFixed(2))}: ${h.distanceTo(new THREE.Vector3(...B.h)).toFixed(2)}`);
  }
});

test('pancerz: kupno u NPC w bazie, obie drużyny, +50 HP, drugi do 100, dokupowanie i utrata', () => {
  const { game, P } = fresh(), V = ITEM_BY_ID.vest;
  for (const [id, base] of [['c0', game.map.bases.police], ['t0', game.map.thiefBases[P('t0').homeBase]]]) {
    const p = P(id); p.money = 9000; Object.assign(p, { x: base.x + 60, z: base.z + 60 });
    game.handle(id, { t: 'buyItem', id: 'vest' }); assert.deepEqual([p.armor, p.money], [0, 9000], 'z daleka się nie da');
    Object.assign(p, { x: base.npc.x, z: base.npc.z, y: base.y });
    game.handle(id, { t: 'buyItem', id: 'vest' }); assert.deepEqual([p.armor, p.money], [50, 9000 - V.price]);
    game.handle(id, { t: 'buyItem', id: 'vest' }); assert.deepEqual([p.armor, p.money], [100, 9000 - 2 * V.price], 'drugi pancerz');
    game.handle(id, { t: 'buyItem', id: 'vest' }); assert.deepEqual([p.armor, p.money], [100, 9000 - 2 * V.price], 'trzeciego się nie dokupi');
    game._combat.applyDamage(game, p, 50, null);
    game._combat.applyDamage(game, p, 30, null); assert.deepEqual([p.hp, p.armor], [100, 20]);
    game._combat.applyDamage(game, p, 30, null); assert.deepEqual([p.hp, p.armor], [90, 0]);
    game.handle(id, { t: 'buyItem', id: 'vest' }); assert.deepEqual([p.hp, p.armor, p.money], [90, 50, 9000 - 3 * V.price]);
    assert.equal(game.snapshotFor(p, game.snapshotCommon()).me.ar, 50);
  }
  assert.equal(game.teamSpent, 3 * V.price, 'zakup złodzieja liczy się do zarobionych');
  game._combat.applyDamage(game, P('t0'), 200, 'c0'); assert.deepEqual([P('t0').state, P('t0').armor], ['downed', 0]);
  game._combat.respawnAtBase(game, P('c0')); assert.equal(P('c0').armor, 0);
  P('t0').money = 0;
});
