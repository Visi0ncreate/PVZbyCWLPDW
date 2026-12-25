// v53: ruch postaci (client/js/gait.js, rig.js) – postać się nie kręci, broń patrzy przed siebie, stopy się nie ślizgają
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { ASSETS } from '../client/js/assets.js';
import { WEAPON_GRIPS } from '../client/js/weapons.js';
import { buildRigCharacter, animateRig, setRigWeapon } from '../client/js/rig.js';
import { CIVIL_BONES, makeSkeleton, newGait, solveGait } from '../client/js/gait.js';

function load(name) { // sam szkielet i klipy z pliku .glb (bez siatek i tekstur)
  const b = readFileSync(new URL(`../client/models/${name}.glb`, import.meta.url)), n = b.readUInt32LE(12), J = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n);
  const arr = (i) => { const a = J.accessors[i], v = J.bufferViews[a.bufferView], k = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type], o = (v.byteOffset || 0) + (a.byteOffset || 0), out = new Float32Array(a.count * k); for (let j = 0; j < out.length; j++) out[j] = bin.readFloatLE(o + (v.byteStride ? Math.floor(j / k) * v.byteStride + (j % k) * 4 : j * 4)); return out; };
  const nodes = J.nodes.map((x) => { const o = new THREE.Bone(); o.name = x.name || ''; if (x.translation) o.position.fromArray(x.translation); if (x.rotation) o.quaternion.fromArray(x.rotation); return o; });
  J.nodes.forEach((x, i) => (x.children || []).forEach((c) => nodes[i].add(nodes[c])));
  const scene = new THREE.Group(); for (const i of J.scenes[0].nodes) scene.add(nodes[i]);
  const clips = {}; for (const a of J.animations) { const tr = (arms) => a.channels.filter((c) => arms == null || /Arm_|Hand_|Weapon_R/.test(J.nodes[c.target.node].name) === arms).map((c) => { const s = a.samplers[c.sampler], rot = c.target.path === 'rotation'; return new (rot ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack)(`${J.nodes[c.target.node].name}.${rot ? 'quaternion' : 'position'}`, arr(s.input), arr(s.output)); }); clips[a.name] = new THREE.AnimationClip(a.name, -1, tr()); clips[a.name + ':arms'] = new THREE.AnimationClip(a.name + ':arms', -1, tr(true)); clips[a.name + ':lower'] = new THREE.AnimationClip(a.name + ':lower', -1, tr(false)); }
  return { scene, clips, top: 1.9 };
}
const TEAMS = ['police', 'thief', 'thief_skory', 'thief_dresy']; for (const t of TEAMS) ASSETS.chars[t] = load(t);
const make = (t, gun) => { const c = buildRigCharacter(t), root = new THREE.Group(); root.add(c); if (gun) setRigWeapon(c, gun, () => new THREE.Group()); return c; };
const _q = new THREE.Quaternion(), fwd = (o, c) => { c.updateMatrixWorld(true); const v = new THREE.Vector3(0, 0, 1).applyQuaternion(o.getWorldQuaternion(_q)).applyQuaternion(c.getWorldQuaternion(new THREE.Quaternion()).invert()); return Math.atan2(v.x, v.z); };
const base = { speed: 0, reload: -1, melee: 0, turn: 0, pitch: 0 }, bone = (c, n) => c.getObjectByName(n);
const MOVES = [0, 1.6, 2.9, 5.2, 8.3].flatMap((speed) => [0, 0.8, 1.57, 2.4, 3.14, -1.57].map((turn) => ({ speed, turn })));

test('postać się nie kręci: tułów i głowa patrzą przed siebie przy każdym ruchu, z bronią i bez', () => {
  for (const t of TEAMS) for (const gun of [null, 'rifle', 'pistol', 'baton']) {
    const c = make(t, gun);
    for (const m of MOVES) for (const extra of [{}, { crouch: true }, { aim: true, pitch: 0.5 }, { air: true }, { jailed: true }]) for (let i = 0; i < 40; i++) {
      animateRig(c, 1 / 30, { ...base, ...m, ...extra });
      const w = `${t} ${gun} ${JSON.stringify({ ...m, ...extra })}`;
      assert.ok(Math.abs(fwd(bone(c, 'Chest'), c)) < 0.27, `klatka ${w}: ${fwd(bone(c, 'Chest'), c)}`);
      assert.ok(Math.abs(fwd(bone(c, 'Head'), c)) < 0.16, `głowa ${w}`);
      assert.ok(Math.abs(fwd(bone(c, 'Hips'), c)) < 0.85, `biodra ${w}`);
    }
  }
});

test('po 5 minutach chodzenia z celowaniem poza jest ta sama co na początku (nic się nie sumuje)', () => {
  const run = (sec) => { const c = make('police', 'rifle'); for (let i = 0; i < sec * 30; i++) animateRig(c, 1 / 30, { ...base, speed: i % 60 < 40 ? 5.2 : 0, turn: i % 200 < 100 ? 1.57 : -2.5, aim: true, pitch: 0.4 }); for (let i = 0; i < 90; i++) animateRig(c, 1 / 30, { ...base, aim: true }); return c; };
  const a = run(1), b = run(300);
  for (const n of ['Hips', 'Spine', 'Chest', 'Head', 'Hand_R', 'Hand_L', 'UpperLeg_L']) { a.updateMatrixWorld(true); b.updateMatrixWorld(true); assert.ok(bone(a, n).getWorldQuaternion(new THREE.Quaternion()).angleTo(bone(b, n).getWorldQuaternion(new THREE.Quaternion())) < 0.1, n); }
});

test('przy celowaniu lufa patrzy tam gdzie kamera, także w biegu w bok i w tył', () => {
  for (const t of TEAMS) for (const gun of ['rifle', 'pistol']) for (const m of MOVES) {
    const c = make(t, gun);
    for (let i = 0; i < 50; i++) { animateRig(c, 1 / 30, { ...base, ...m, aim: true, pitch: -0.3 }); if (i < 25) continue; c.updateMatrixWorld(true); const v = new THREE.Vector3(0, 0, 1).applyQuaternion(c.userData.weapon.getWorldQuaternion(_q)); assert.ok(v.angleTo(new THREE.Vector3(0, Math.sin(0.3), Math.cos(0.3))) < 0.12, `${t} ${gun} ${JSON.stringify(m)} ${v.toArray()}`); }
  }
});

test('obrót w miejscu: stopy dostawiają się krokami, tułów cały czas przodem', () => {
  const c = make('police', 'rifle'); let lifted = 0;
  for (let i = 0; i < 300; i++) { c.rotation.y = i < 200 ? i * 0.05 : 10; animateRig(c, 1 / 30, { ...base }); assert.ok(Math.abs(fwd(bone(c, 'Chest'), c)) < 0.27); assert.ok(Math.abs(fwd(bone(c, 'Foot_L'), c)) < 1.25); lifted = Math.max(lifted, bone(c, 'Foot_L').getWorldPosition(new THREE.Vector3()).y); }
  assert.ok(lifted > 0.1); assert.ok(Math.abs(fwd(bone(c, 'Foot_L'), c) - 0.16) < 0.1, 'po obrocie stopy znów prosto');
});

test('stopy nie ślizgają się ani nie wchodzą w ziemię; ruch bez szarpnięć', () => {
  for (const t of ['police', 'thief']) for (const speed of [1.6, 5.2, 8.3]) for (const turn of [0, 1.57, 3.14]) {
    const c = make(t), dt = 1 / 60, ball = () => { c.updateMatrixWorld(true); const f = bone(c, 'Foot_L'); return f.localToWorld(new THREE.Vector3(0, -c.userData.skel.ankle, 0.125)); }; let prev = null, slip = 0, n = 0, pq = null;
    for (let i = 0; i < 240; i++) {
      animateRig(c, dt, { ...base, speed, turn }); const p = ball(); p.x += Math.sin(turn) * speed * dt * i; p.z += Math.cos(turn) * speed * dt * i;
      if (i < 90) continue; assert.ok(p.y > -0.03, `pod ziemią ${p.y}`);
      if (prev && p.y < 0.012 && prev.y < 0.012) { slip += Math.hypot(p.x - prev.x, p.z - prev.z) / dt; n++; } prev = p;
      const qs = c.userData.skel.bones.map((b) => b.quaternion.clone()); if (pq) qs.forEach((q, k) => assert.ok(q.angleTo(pq[k]) / dt < 36, `szarpnięcie ${c.userData.skel.bones[k].name} ${speed} ${turn} ${q.angleTo(pq[k]) / dt}`)); pq = qs;
    }
    assert.ok(n > 5, `${speed} ${turn}: stopa dotyka ziemi`); assert.ok(slip / n < speed * 0.12, `${t} ${speed} ${turn}: poślizg ${slip / n}`);
  }
});

test('przechodnie używają tego samego chodu i też się nie kręcą', () => {
  const m = load('human').scene; new THREE.Group().add(m); const S = makeSkeleton(m, CIVIL_BONES), G = newGait(3);
  const r0 = new THREE.Quaternion(); m.updateMatrixWorld(true); const chest = m.getObjectByName('chest'); chest.getWorldQuaternion(r0);
  for (const speed of [0, 1.4, 4.6]) for (let i = 0; i < 200; i++) { solveGait(S, G, 1 / 30, { speed }, null, 0); m.updateMatrixWorld(true); assert.ok(chest.getWorldQuaternion(new THREE.Quaternion()).angleTo(r0) < 0.35); const f = m.getObjectByName('footL').getWorldPosition(new THREE.Vector3()); assert.ok(f.y > 0.02 && f.y < 0.9 && Math.abs(f.x) < 0.3, f.toArray().join()); }
});

test('v70: broń leży w dłoniach, lekka broń w obu wyciągniętych rękach, ciężka blisko ciała', () => {
  const at = (o) => o.getWorldPosition(new THREE.Vector3());
  for (const t of TEAMS) for (const gun of ['pistol', 'revolver', 'taser', 'rifle', 'shotgun', 'smg', 'sniper']) {
    const c = make(t, gun); for (let i = 0; i < 60; i++) animateRig(c, 1 / 30, { ...base }); c.updateMatrixWorld(true);
    const W = c.userData.weapon, d = at(bone(c, 'Hand_R')).sub(at(bone(c, 'UpperArm_R'))), small = ['pistol', 'revolver', 'taser'].includes(gun);
    assert.ok(at(W).distanceTo(at(bone(c, 'Grip_Gun'))) < 0.2, `${t} ${gun}: broń przy prawej dłoni`);
    assert.ok(small ? d.z > 0.38 : d.z < 0.45, `${t} ${gun}: dłoń ${d.z} m przed barkiem`);
    if (small) assert.ok(at(bone(c, 'Hand_L')).distanceTo(at(bone(c, 'Hand_R'))) < 0.2, `${t} ${gun}: dłonie ${at(bone(c, 'Hand_L')).distanceTo(at(bone(c, 'Hand_R')))} m od siebie`);
    { const L = W.localToWorld(new THREE.Vector3(...WEAPON_GRIPS[gun].left)); assert.ok(L.distanceTo(at(bone(c, 'Grip_L'))) < 0.05, `${t} ${gun}: lewa dłoń ${L.distanceTo(at(bone(c, 'Grip_L')))}`); }
  }
});

test('v70: powalony pada w stronę ciosu, nie wpada pod ziemię i leży nieruchomo', () => {
  for (const t of TEAMS) for (const dir of [0, 0.8, 1.57, 2.4, 3.14, -1.57]) for (const shot of [true, false]) for (const seed of [0, 1, 6]) {
    const c = make(t, 'rifle'); for (let i = 0; i < 20; i++) animateRig(c, 1 / 60, { ...base });
    const w = `${t} ${dir} ${shot} ${seed}`; let pq = null;
    for (let i = 0; i < 110; i++) {
      animateRig(c, 1 / 60, { ...base, downed: true, fall: { t: i / 60, dir, shot, seed } }); c.updateMatrixWorld(true);
      const B = c.userData.skel.bones; for (const b of B) { const y = b.getWorldPosition(new THREE.Vector3()).y; assert.ok(y > -0.01, `${w} ${b.name} ${y}`); }
      const qs = B.map((b) => b.quaternion.clone()); if (pq && i > 8) qs.forEach((q, k) => assert.ok(q.angleTo(pq[k]) * 60 < 36, `${w} szarpnięcie ${B[k].name}`)); if (i > 90) qs.forEach((q, k) => assert.ok(q.angleTo(pq[k]) < 0.02, `${w} drga`)); pq = qs;
    }
    const h = bone(c, 'Head').getWorldPosition(new THREE.Vector3()); assert.ok(h.y < 0.35, `${w}: głowa ${h.y}`);
    assert.ok(Math.cos(Math.atan2(h.x, h.z) - dir) > 0.9, `${w}: kierunek`);
  }
});
