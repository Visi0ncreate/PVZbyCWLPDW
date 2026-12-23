// v52: optymalizacja – mniej drobiazgów w miastach, uproszczone modele z daleka, scena rysowana raz na klatkę.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { makeGame } from './helpers.js';
import { streetPropsOf, KEEP } from '../shared/street.js';
import { lodReady, simplify, isFar, VIEW } from '../client/js/lod.js';

test('miasta: znika ok. 20% rekwizytów, a wszystkie, na których się staje lub za którymi chowa, zostają', () => {
  const map = makeGame().game.map, put = streetPropsOf(map).put, town = (x, z) => map.towns.some((t) => x > t.minX - 12 && x < t.maxX + 12 && z > t.minZ - 12 && z < t.maxZ + 12);
  let left = 0, gone = 0;
  for (const [k, a] of Object.entries(put)) { let n = 0; for (let i = 0; i < a.length; i += 4) if (town(a[i], a[i + 2])) n++; left += n; if (KEEP[k]) gone += n / KEEP[k] - n; }
  const cut = gone / (left + gone); assert.ok(cut > 0.15 && cut <= 0.2, `usunięte ${(cut * 100).toFixed(1)}%`);
  for (const k of ['bench', 'planter', 'cabinet', 'recycle', 'parcel', 'stop', 'lamp', 'column', 'bikes', 'hydrant']) assert.ok(!KEEP[k] && put[k].length, k);
});

test('model z daleka: mniej trójkątów, ten sam kształt i te same wierzchołki', async () => {
  await lodReady;
  const g = new THREE.SphereGeometry(1, 64, 48), n = g.index.count / 3, f = simplify(g, 400, 0.05, false);
  assert.ok(f.index.count / 3 < n / 4 && f.index.count > 0); assert.equal(f.attributes.position, g.attributes.position);
  const p = f.attributes.position, box = new THREE.Box3(); for (const i of f.index.array) box.expandByPoint(new THREE.Vector3().fromBufferAttribute(p, i));
  assert.ok(box.getSize(new THREE.Vector3()).toArray().every((s) => s > 1.8 && s < 2.05));
});

test('próg odległości: luneta przybliża, więc przez nią widać pełny model; histereza na granicy', () => {
  VIEW.k = 1; assert.ok(isFar(false, 60, 55)); assert.ok(!isFar(false, 53, 55)); assert.ok(isFar(true, 53, 55));
  VIEW.k = 5; assert.ok(!isFar(false, 200, 55)); VIEW.k = 1;
});
