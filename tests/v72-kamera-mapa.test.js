// v72: niebieska mapa w drugiej rundzie, drzwi bazy w wybraną stronę, płynna kamera i cienie, pistolet w obu rękach.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { makeGame } from './helpers.js';
import { BigMap } from '../client/js/bigMap.js';
import { MapView } from '../client/js/mapView.js';
import { armLimits, rayBox, shoulderRoom, snapToTexels, stepCut } from '../client/js/cameraArm.js';

test('nowa runda na tym samym płótnie: mapa dostaje rozmiar i skalę', () => {
  globalThis.window ??= { devicePixelRatio: 1 };
  const cv = { clientWidth: 900, clientHeight: 600, width: 900, height: 600 }; // rozmiar po poprzedniej rundzie
  const m = Object.assign(Object.create(BigMap.prototype), { cv, view: new MapView({ x0: -1200, x1: 1200, z0: -900, z1: 900 }) });
  m.size();
  assert.equal(m.view.w, 900); assert.equal(m.view.h, 600); assert.ok(m.dpr > 0, 'skala płótna');
  m.dirty = false; m.size(); assert.equal(m.dirty, false, 'bez zmian nic nie liczy od nowa');
});

test('drzwi bazy: drugie „wyjdź” nie cofa do środka', () => {
  const ctx = makeGame({ thieves: 1, police: 1 }), { game, P } = ctx, p = P('t0'), b = game.map.thiefBases[p.homeBase], D = b.door;
  Object.assign(p, { x: D.in.x, z: D.in.z, y: D.y });
  const out = () => Math.hypot(p.x - D.out.x, p.z - D.out.z) < 0.01;
  game.handle('t0', { t: 'door', out: 1 }); assert.ok(out());
  ctx.clock.t += 1; game.handle('t0', { t: 'door', out: 1 }); assert.ok(out(), 'zostaje na zewnątrz');
  ctx.clock.t += 1; game.handle('t0', { t: 'door', out: 0 }); assert.ok(!out(), 'wejście dalej działa');
});

const wall = { minX: -5, maxX: 5, minZ: -3.5, maxZ: -3, y0: 0, h: 4 }, back = [0, 0, -1], eye = [0, 1.65, 0];
test('kamera nie wchodzi w ścianę, słupek jej nie zatrzymuje, a powrót jest płynny', () => {
  const L = armLimits([wall], eye, back, 5.2); assert.ok(L.hard < 3 - 0.25 && L.hard > 2.4);
  assert.equal(armLimits([{ minX: -0.15, maxX: 0.15, minZ: -2.15, maxZ: -1.85, y0: 0, h: 6 }], eye, back, 5.2).hard, 5.2);
  let cut = stepCut(null, 5.2, L, 1 / 60), prev = 5.2 - cut; assert.ok(prev <= L.hard + 1e-9);
  for (let i = 0; i < 90; i++) { cut = stepCut(cut, 5.2, armLimits([], eye, back, 5.2), 1 / 60); const a = 5.2 - cut; assert.ok(a >= prev && a - prev < 0.25, `krok ${a - prev}`); prev = a; }
  assert.ok(prev > 5.1);
});
test('róg budynku: ramię zaczyna się skracać, zanim promień trafi w ścianę', () => {
  const side = { ...wall, minX: 0.6 }, L = armLimits([side], eye, back, 5.2); assert.equal(L.hard, 5.2); assert.ok(L.soft < 5);
  assert.equal(rayBox([0, 1, -3.2], back, wall, 0.25), Infinity, 'punkt w środku pudełka nie liczy się jako trafienie');
  assert.ok(shoulderRoom([{ minX: -2, maxX: -0.5, minZ: -5, maxZ: 5, y0: 0, h: 4 }], eye, [-1, 0, 0], 0.7) < 0.25, 'ramię chowa się przy ścianie');
});

test('cienie: środek mapy cieni skacze tylko o całe piksele', () => {
  const d = new THREE.Vector3(0.5, 0.7, 0.3).normalize(), size = 180 / 2048, X = new THREE.Vector3(0, 1, 0).cross(d).normalize(), Y = d.clone().cross(X), a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < 200; i++) {
    b.set(300 + i * 0.137, 12 - i * 0.021, -80 + i * 0.093); const raw = b.clone(); snapToTexels(b, d, size);
    assert.ok(b.distanceTo(raw) < size); if (i) for (const A of [X, Y]) { const q = (b.dot(A) - a.dot(A)) / size; assert.ok(Math.abs(q - Math.round(q)) < 1e-3, `${q}`); }
    a.copy(b);
  }
});
