// v56: nowe nadwozia aut (bez wystającego dachu), drzwi z szybą i ramką, graffiti rysowane ponownie w tym samym miejscu.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const load = async (n) => { const b = fs.readFileSync(new URL(`../client/models/car_${n}.glb`, import.meta.url)), { scene } = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), ''); scene.updateMatrixWorld(true); return scene; };
const CARS = ['hatch', 'sedan', 'coupe', 'suv', 'van', 'super', 'muscle', 'armored', 'kombi', 'mikro', 'pickup', 'kontener', 'lancer', 'fiesta', 'taran'];

test('auta: rozsądna liczba trójkątów (v60: wypukłe lampy i grille), skończone współrzędne, obie połówki takie same', async () => {
  for (const n of CARS) {
    const s = await load(n); let t = 0; const box = new THREE.Box3();
    s.traverse((o) => { if (!o.isMesh) return; t += o.geometry.index.count / 3; assert.ok(o.geometry.attributes.position.array.every(Number.isFinite), n); if (/Paint/.test(o.material.name)) box.expandByObject(o); });
    assert.ok(t < 20500, `${n}: ${t}`); assert.ok(Math.abs(box.min.x + box.max.x) < 0.02, n);
  }
});

test('drzwi: każde mają blachę, szybę, ramkę i tapicerkę', async () => {
  for (const n of CARS) { const s = await load(n); for (const k of ['Door_L', 'Door_R']) { const m = new Set(); s.getObjectByName(k).traverse((o) => { if (o.isMesh) m.add(o.material.name); }); for (const q of ['Paint', 'Glass', 'Dark', 'Interior']) assert.ok(m.has(q), `${n} ${k}: ${q}`); } }
  assert.match(fs.readFileSync(new URL('../client/js/assets.js', import.meta.url), 'utf8'), /name: 'CarGlass'[^\n]*DoubleSide/); // szyba widoczna też od środka
});

test('dach nie wystaje poza boki: nad szybą boczną blacha schodzi do środka', async () => {
  for (const n of ['hatch', 'sedan', 'suv', 'kombi', 'coupe', 'muscle', 'super']) {
    const s = await load(n), skin = []; s.traverse((o) => { if (o.isMesh && /Paint|Glass|Dark/.test(o.material.name) && !/Light/.test(o.name + o.parent.name)) { o.material.side = THREE.DoubleSide; skin.push(o); } });
    const at = (y) => new THREE.Raycaster(new THREE.Vector3(3, y, -0.2), new THREE.Vector3(-1, 0, 0)).intersectObjects(skin, false)[0]?.point.x;
    let last = 9; for (let y = 1.0; y < 2; y += 0.04) { const x = at(y); if (x === undefined) break; if (last < 9 && y > 1.2) assert.ok(x < last + 0.012, `${n}: na wysokości ${y.toFixed(2)} wystaje ${(x - last).toFixed(3)}`); last = x; }
  }
});

test('ponowne rysowanie tekstury (po wczytaniu czcionki) nie przesuwa napisu', async () => {
  let depth = 0, tx = 0; const seen = [], stack = [];
  const ctx = { save: () => { depth++; stack.push(tx); }, restore: () => { depth--; tx = stack.pop(); }, clearRect() {}, translate: (x) => { tx += x; } };
  let ready; globalThis.document = { createElement: () => ({ getContext: () => ctx }), fonts: { check: () => false, load: () => new Promise((r) => { ready = r; }) } };
  const src = fs.readFileSync(new URL('../client/js/interiorTextures.js', import.meta.url), 'utf8'), a = src.indexOf('export function canvasTexture'), fn = src.slice(a, src.indexOf('\n}', a) + 2).replace('export ', '');
  const canvasTexture = new Function('THREE', 'cache', `const lang = () => 'pl'; let seed; ${fn}; return canvasTexture;`)({ CanvasTexture: class {}, SRGBColorSpace: 1 }, new Map());
  canvasTexture('graf', 768, 320, (x, w) => { x.translate(w / 2); seen.push(tx); }); ready(); await new Promise((r) => setTimeout(r)); delete globalThis.document;
  assert.deepEqual(seen, [384, 384]); assert.equal(depth, 0);
});
