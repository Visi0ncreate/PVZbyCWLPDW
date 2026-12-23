// v60: lampy, grille, wloty i listwy aut mają głębokość (wystają z blachy albo są w nią wpuszczone), a szyby boczne nie mają dziur.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const CARS = fs.readdirSync(new URL('../client/models/', import.meta.url)).map((f) => /^car_(\w+)\.glb$/.exec(f)?.[1]).filter((n) => n && !['mks', 'pgzk'].includes(n));
const cache = new Map();
// wszystkie trójkąty auta w układzie świata: [a, b, c, materiał]
async function tris(n) {
  if (cache.has(n)) return cache.get(n);
  const b = fs.readFileSync(new URL(`../client/models/car_${n}.glb`, import.meta.url)), { scene } = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), ''), out = []; scene.updateMatrixWorld(true);
  scene.traverse((o) => { if (!o.isMesh) return; const p = o.geometry.attributes.position, ix = o.geometry.index.array, V = Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld)); for (let i = 0; i < ix.length; i += 3) out.push([V[ix[i]], V[ix[i + 1]], V[ix[i + 2]], o.material.name]); });
  cache.set(n, out); return out;
}
const N = ([a, b, c]) => b.clone().sub(a).cross(c.clone().sub(a));

test('są wszystkie nadwozia i mieszczą się w limicie trójkątów', async () => {
  assert.ok(CARS.length >= 17); for (const n of CARS) { const t = (await tris(n)).length; assert.ok(t < 20500, `${n}: ${t}`); }
});

test('żarówki reflektorów są bryłami zwróconymi na zewnątrz (widać je też w autach NPC, rysowanych jednostronnie)', async () => {
  for (const n of CARS) {
    const L = (await tris(n)).filter((t) => t[3] === 'HeadLight'); assert.ok(L.length, n);
    for (const s of [1, -1]) { let front = 0, all = 0; for (const t of L) { if (t[0].x * s <= 0) continue; const v = N(t); all += v.length(); front += v.z; } assert.ok(all > 0 && front / all > 0.1, `${n} ${s}: ${(front / all).toFixed(2)}`); }
  }
});

test('grille i lampy mają ścianki boczne: część trójkątów stoi bokiem do kierunku patrzenia', async () => {
  for (const n of CARS) for (const [mat, ax] of [['TailLight', 'z'], ['Grille', 'z']]) {
    const L = (await tris(n)).filter((t) => t[3] === mat); if (!L.length) continue;
    let side = 0, all = 0; for (const t of L) { const v = N(t), l = v.length(); all += l; if (Math.abs(v[ax]) < l * 0.45) side += l; } assert.ok(side / all > 0.03, `${n} ${mat}: ${(side / all).toFixed(3)}`);
  }
});

test('szyby boczne nie mają dziur (przy słupku ginął trójkąt)', async () => {
  const ray = new THREE.Ray(), h = new THREE.Vector3();
  for (const n of ['hatch', 'sedan', 'kombi', 'mikro', 'astra', 'fiesta', 'lancer']) { const T = await tris(n);
    for (const s of [1, -1]) for (let z = -1; z < 0.2; z += 0.02) { const C = T.filter((t) => Math.min(t[0].z, t[1].z, t[2].z) <= z && Math.max(t[0].z, t[1].z, t[2].z) >= z); let run = 0;
      for (let y = 1; y < 1.28; y += 0.013) { ray.origin.set(9 * s, y, z); ray.direction.set(-s, 0, 0); const near = C.some((t) => ray.intersectTriangle(t[0], t[1], t[2], true, h) && h.x * s > 0); run = near ? 0 : run + 1; assert.ok(run < 2, `${n} ${s}: dziura ${z.toFixed(2)} / ${y.toFixed(2)}`); } } }
});
