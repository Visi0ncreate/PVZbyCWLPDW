// Taniec pod B: klawisz, widoczność u innych graczy i sama animacja.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { makeGame } from './helpers.js';
import { ACTIONS, actionsOf, bindsOf, keyText, resetBinds } from '../client/js/keys.js';
import { setSetting } from '../client/js/settings.js';
import { bodyAt, HEAD_R } from '../shared/hitzones.js';
import { TEAM_BONES, makeSkeleton, newGait, solveDance } from '../client/js/gait.js';

test('taniec jest pod B, a kaucja pod N', () => {
  resetBinds(); assert.deepEqual(actionsOf('KeyB'), ['dance']); assert.deepEqual(actionsOf('KeyN'), ['bail']);
  for (const f of ['client/js/game.js', 'client/js/hud.js', 'client/js/shop.js', 'server/systems/arrests.js']) assert.ok(!readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').includes('[B]'), `${f}: podpowiedź kaucji ze starym klawiszem`);
  assert.equal(ACTIONS.get('dance').ctx, 'f', 'tylko pieszo');
});

test('klawisz wybrany wcześniej przez gracza nie robi po aktualizacji dwóch rzeczy', () => {
  try {
    setSetting('binds', { map: ['KeyN', null], horn: ['KeyB', null] });
    assert.deepEqual(actionsOf('KeyN'), ['map']); assert.deepEqual(bindsOf('bail'), [null, null]); assert.equal(keyText('[N] Kaucja'), '[—] Kaucja');
    assert.deepEqual(actionsOf('KeyB').sort(), ['dance', 'horn'], 'klakson w aucie i taniec pieszo mogą mieć wspólny klawisz');
  } finally { resetBinds(); }
});

test('serwer: taniec widzą inni, a kończy go ruch, strzał, paraliż, auto i powalenie', () => {
  const { game, clock, place } = makeGame({ thieves: 1, police: 1 }), c = game.players.get('c0'); place('c0', c.x, c.z);
  const st = (o) => { clock.t += 0.1; game.handle('c0', { t: 'st', seq: c.tpSeq, x: c.x, y: c.y, z: c.z, yaw: 0, speed: 0, jh: 0, ...o }); }, dn = () => game.snapshotCommon().p.find((p) => p.id === 'c0').dn;
  st({}); assert.equal(dn(), undefined); st({ dn: 1 }); assert.equal(dn(), 1); st({}); assert.equal(dn(), undefined);
  for (const o of [{ speed: 4 }, { jh: 0.5 }, { cr: 1 }]) { st({ dn: 1, ...o }); assert.equal(dn(), undefined, JSON.stringify(o)); }
  st({ dn: 1 }); game.handle('c0', { t: 'shoot', ox: c.x, oy: c.y + 1.4, oz: c.z, dx: 0, dy: 0, dz: 1 }); assert.equal(dn(), undefined);
  st({ dn: 1 }); c.stunnedUntil = clock.t + 5; assert.equal(dn(), undefined); c.stunnedUntil = 0; assert.equal(dn(), 1);
  c.vehicleId = 1; assert.equal(dn(), undefined); c.vehicleId = null; c.state = 'downed'; assert.equal(dn(), undefined);
});

const load = (name) => {
  const b = readFileSync(new URL(`../client/models/${name}.glb`, import.meta.url)), J = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)));
  const nodes = J.nodes.map((x) => { const o = new THREE.Bone(); o.name = x.name || ''; if (x.translation) o.position.fromArray(x.translation); if (x.rotation) o.quaternion.fromArray(x.rotation); return o; });
  J.nodes.forEach((x, i) => (x.children || []).forEach((c) => nodes[i].add(nodes[c]))); const g = new THREE.Group(); for (const i of J.scenes[0].nodes) g.add(nodes[i]); return g;
};
test('animacja: płynna także na styku pętli, stopy na ziemi, głowa w strefie trafień', () => {
  const up = new THREE.Vector3(0, 0.1, 0.02), head = new THREE.Vector3(...bodyAt('stand', { x: 0, y: 0, z: 0, yaw: 0 }).h), dt = 1 / 60;
  for (const name of ['police', 'thief', 'thief_skory', 'thief_dresy']) {
    const m = load(name), S = makeSkeleton(m, TEAM_BONES), G = newGait(1), at = (n) => m.getObjectByName(n).getWorldPosition(new THREE.Vector3()); let prev = null, far = 0, high = 0, low = 9;
    for (let t = 0; t < 17; t += dt) {
      solveDance(S, G, dt, t); m.updateMatrixWorld(true);
      const q = S.bones.map((b) => b.quaternion.clone()); if (prev) q.forEach((a, k) => assert.ok(a.angleTo(prev[k]) / dt < 25, `szarpnięcie ${name} ${TEAM_BONES[k]} w ${t.toFixed(2)} s: ${a.angleTo(prev[k]) / dt}`)); prev = q;
      const f = [at('Foot_L').y, at('Foot_R').y]; assert.ok(Math.min(...f) > S.ankle - 0.02 && Math.min(...f) < S.ankle + 0.03, `${name}: stopy ${f}`);
      far = Math.max(far, m.getObjectByName('Head').localToWorld(up.clone()).distanceTo(head)); high = Math.max(high, at('Hand_L').y); low = Math.min(low, at('Hand_L').y);
    }
    assert.ok(far < HEAD_R * 0.8, `${name}: głowa ${far.toFixed(3)} m od środka strefy`); assert.ok(high - low > 0.6, `${name}: ręce naprawdę tańczą (${low.toFixed(2)}–${high.toFixed(2)} m)`);
  }
});
