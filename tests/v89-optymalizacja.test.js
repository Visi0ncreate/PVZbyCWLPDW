// v89: optymalizacja – karta graficzna nie liczy tego, czego nie widać, a obraz zostaje ten sam.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { makeGame } from './helpers.js';
import { cctvOf } from '../shared/cctv.js';
import { groundLast, shadowReaches, tileSpans, cullShadowCasters, optimizeWorld } from '../client/js/perf.js';

const camera = (yaw = 0) => { const c = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 2600); c.position.set(0, 2, 0); c.lookAt(Math.sin(yaw) * 10, 2, Math.cos(yaw) * 10); c.updateMatrixWorld(); return c; };
const frustum = (c) => new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));

test('kolejność: grupy i renderOrder jak dotąd, potem ziemia po wszystkim, reszta wg materiału i od najbliższych', () => {
  const o = (id, renderOrder, mat, z, drawLast) => ({ groupOrder: 0, renderOrder, z, id, material: { id: mat }, object: { drawLast } });
  const L = [o(1, 0, 1, 0.1, 2), o(2, 20, 1, 0.1), o(3, 0, 5, 0.9), o(4, 0, 5, 0.2), o(5, 0, 1, 0.1, 1), o(6, 0, 3, 0.99, 0)].sort(groundLast);
  assert.deepEqual(L.map((q) => q.id), [6, 4, 3, 5, 1, 2]);
});

test('cień: liczy się to, co widać, i to, czego cień dochodzi do kadru; reszta odpada', () => {
  const f = frustum(camera()), S = (x, y, z) => new THREE.Sphere(new THREE.Vector3(x, y, z), 2), back = new THREE.Vector3(0, -0.5, 0.86).normalize(), away = new THREE.Vector3(0, -0.5, -0.86).normalize();
  assert.ok(shadowReaches(f, S(0, 2, 30), away), 'w kadrze');
  assert.ok(shadowReaches(f, S(0, 12, -10), back), 'za plecami, ale cień pada do przodu');
  assert.ok(!shadowReaches(f, S(0, 12, -10), away), 'za plecami, cień pada do tyłu');
  assert.ok(!shadowReaches(f, S(0, 12, -500), back), 'cień za krótki');
});

test('trawa: pola pokrywają dokładnie te miejsca, w których shader stawia kępki', () => {
  const R = 84, K = 4, size = R / K;
  for (let k = 0; k < 4000; k++) {
    const a = (k * 0.6180339) % 1 * R, cam = Math.sin(k) * 1400, wp = a + Math.floor((cam - a) / R + 0.5) * R, tile = Math.min(K - 1, Math.floor(a / size)) * size;
    assert.ok(tileSpans(tile, size, R, cam).some(([x0, x1]) => wp >= x0 - 1e-6 && wp <= x1 + 1e-6), `kępka ${a}, kamera ${cam}`);
  }
});

test('drzewa: do rysowania idą te z kadru i z zasięgu, od najbliższych; cień osobno', () => {
  const root = new THREE.Group(), spots = [[0, 40], [0, 20], [0, -20], [0, 2000]], src = new THREE.InstancedMesh(new THREE.BoxGeometry(2, 6, 2), new THREE.MeshLambertMaterial(), spots.length);
  spots.forEach(([x, z], i) => { src.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 3, z)); src.setColorAt(i, new THREE.Color(i / 10, 0, 0)); }); src.castShadow = true; src.userData.cull = 'tree'; root.add(src);
  const pos = { value: new THREE.Vector3(0, 2, 0) }; optimizeWorld(root, { trees: [{ value: 120 }, pos] });
  const main = root.children.find((q) => !q.castShadow), cast = root.children.find((q) => q.castShadow), z = (q) => Array.from({ length: q.count }, (_, i) => q.instanceMatrix.array[i * 16 + 14]);
  const c = camera(), view = frustum(c); assert.ok(root.children.indexOf(main) < root.children.indexOf(cast));
  assert.ok(main.intersectsFrustum(view)); assert.ok(!cast.intersectsFrustum(view), 'siatka cieni nie trafia na ekran');
  assert.deepEqual(z(main), [20, 40]); assert.ok(Math.abs(main.instanceColor.array[0] - 0.1) < 1e-6, 'kolor idzie za drzewem');
  const sun = new THREE.DirectionalLight(); sun.position.set(0, 15, -100); sun.updateMatrixWorld(); sun.target.updateMatrixWorld(); Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 1, far: 600 }); sun.shadow.camera.updateProjectionMatrix();
  cullShadowCasters(sun, c); sun.shadow.updateMatrices(sun); assert.ok(cast.intersectsFrustum(sun.shadow.getFrustum(0)));
  assert.deepEqual(z(cast).sort((p, q) => p - q), [-20, 20, 40], 'drzewo za plecami rzuca cień w kadr');
});

test('kamery miejskie: każde miasto ma maszt, a szukanie miejsca nie trwa już sekund', () => {
  const map = makeGame().game.map, { cams } = cctvOf({ ...map, root: null }); assert.equal(cams.length, map.towns.length);
  const t = performance.now(); cctvOf({ ...map, root: null }); assert.ok(performance.now() - t < 1000);
});
