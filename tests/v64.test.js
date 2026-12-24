// v64: kursor na starcie, pojedynczy cios, TEST2 z najdroższym autem
import { LobbyManager } from '../server/lobby.js';
import { topCarFor } from '../shared/vehicles.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { ASSETS } from '../client/js/assets.js';
import { buildRigCharacter, animateRig, setRigWeapon } from '../client/js/rig.js';

function load(name) { // sam szkielet i klipy z pliku .glb (bez siatek i tekstur)
  const b = readFileSync(new URL(`../client/models/${name}.glb`, import.meta.url)), n = b.readUInt32LE(12), J = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n);
  const arr = (i) => { const a = J.accessors[i], v = J.bufferViews[a.bufferView], k = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type], o = (v.byteOffset || 0) + (a.byteOffset || 0), out = new Float32Array(a.count * k); for (let j = 0; j < out.length; j++) out[j] = bin.readFloatLE(o + (v.byteStride ? Math.floor(j / k) * v.byteStride + (j % k) * 4 : j * 4)); return out; };
  const nodes = J.nodes.map((x) => { const o = new THREE.Bone(); o.name = x.name || ''; if (x.translation) o.position.fromArray(x.translation); if (x.rotation) o.quaternion.fromArray(x.rotation); return o; });
  J.nodes.forEach((x, i) => (x.children || []).forEach((c) => nodes[i].add(nodes[c])));
  const scene = new THREE.Group(); for (const i of J.scenes[0].nodes) scene.add(nodes[i]);
  const clips = {}; for (const a of J.animations) { const tr = (arms) => a.channels.filter((c) => arms == null || /Arm_|Hand_|Weapon_R/.test(J.nodes[c.target.node].name) === arms).map((c) => { const s = a.samplers[c.sampler], rot = c.target.path === 'rotation'; return new (rot ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack)(`${J.nodes[c.target.node].name}.${rot ? 'quaternion' : 'position'}`, arr(s.input), arr(s.output)); }); clips[a.name] = new THREE.AnimationClip(a.name, -1, tr()); clips[a.name + ':arms'] = new THREE.AnimationClip(a.name + ':arms', -1, tr(true)); clips[a.name + ':lower'] = new THREE.AnimationClip(a.name + ':lower', -1, tr(false)); }
  return { scene, clips, top: 1.9 };
}
for (const t of ['police', 'thief']) ASSETS.chars[t] = load(t);
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('jeden cios w ruchu: ręka idzie w górę raz, a po ciosie nie wylatuje znowu do przodu', () => {
  for (const [t, gun] of [['police', 'baton'], ['thief', 'crowbar']]) for (const speed of [0, 1.6, 2.9]) for (let ph = 0; ph < 10; ph++) {
    const c = buildRigCharacter(t); setRigWeapon(c, gun, () => new THREE.Group());
    const a = { speed, reload: -1, melee: 0, turn: 0, pitch: 0 }, ys = [];
    for (let i = 0; i < 60 + ph * 5; i++) animateRig(c, 1 / 60, a);
    for (let i = 0, m = 1; i < 42; i++) { m = Math.max(0, m - 3 / 60); animateRig(c, 1 / 60, { ...a, melee: m }); c.updateMatrixWorld(true); ys.push(c.getObjectByName('Hand_R').getWorldPosition(new THREE.Vector3()).y); }
    assert.ok(Math.max(...ys.slice(0, 12)) > 1.6, 'zamach');
    const after = ys.slice(14, 36); assert.ok(Math.max(...after) < 1.16, `${t} v=${speed} faza ${ph}: ${Math.max(...after)}`);
  }
});

test('echo własnego ciosu z serwera nie zaczyna animacji od nowa', () => {
  const src = read('client/js/game.js'), on = src.slice(src.indexOf('  onShot(m) {'), src.indexOf('  solidAt('));
  assert.match(on, /if \(p && m\.by !== this\.myId\) \{ if \(w\.melee\) p\.melee = 1/);
});

test('TEST2: najdroższe auto drużyny jest w garażu od startu; TEST1 i zwykła gra bez zmian', () => {
  assert.equal(topCarFor('police').id, 'p_wicher'); assert.equal(topCarFor('thieves').id, 't_wicher');
  for (const [code, n] of [['TEST1', 1], ['TEST2', 2]]) for (const team of ['police', 'thieves']) {
    const lm = new LobbyManager({ autoTick: false }), msgs = [], c = { ctx: null, send: (m) => msgs.push(m), close() {} };
    lm.handle(c, { t: 'join', code, name: 'Tester' });
    const w = msgs.find((m) => m.t === 'welcome'), lobby = lm.lobbies.get(w.code);
    lm.handle(c, { t: 'assign', pid: w.pid, team }); lm.handle(c, { t: 'start' });
    const p = lobby.game.players.get(w.pid);
    assert.equal(p.garage.size, n); assert.equal(p.garage.has(topCarFor(team).id), n === 2);
    assert.equal(lobby.game.teamSpent, 0);
    lm.destroy(lobby);
  }
});

test('kursor schowany, gdy gra trwa bez przechwyconej myszy; wraca po rundzie', () => {
  const src = read('client/js/game.js');
  assert.match(src, /toggle\('no-cursor', this\.freeLook && !locked && !this\.menuOpen\(\) && !settingsOpen\(\)\)/);
  assert.match(src.slice(src.indexOf('  dispose() {')), /classList\.remove\('no-cursor'\)/);
  assert.match(read('client/style.css'), /body\.no-cursor \* \{ cursor: none !important; \}/);
});
