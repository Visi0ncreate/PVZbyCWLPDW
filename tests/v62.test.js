// v62: stopy postaci stoją na narysowanej nawierzchni (chodnik, asfalt), a nie w niej.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { generateMap, heightAt } from '../shared/map.js';
import { DrawnGround, easeLift } from '../client/js/drawnGround.js';

const M = generateMap(), s = M.sidewalks.find((q) => Math.abs(heightAt(M, q.x0 + 2, q.z0 + 2) - q.y) < 0.01), X = s.x0 + 2, Z = s.z0 + 2;
const plate = (y, w = 4) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial()); m.position.set(X, y, Z); return m; };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-3, `${a} ≠ ${b}`);

test('v62: postać stoi na najwyższej widocznej nawierzchni', () => {
  const root = new THREE.Group(); root.add(plate(s.y + 0.04, 8), plate(s.y + 0.16));
  const g = new DrawnGround(M, root);
  near(g.lift(X, s.y, Z), 0.16);
  near(g.lift(X + 3, s.y, Z), 0.04); // obok chodnika – jezdnia
  near(g.lift(X, s.y + 1, Z), 0.16); // w skoku tyle samo, więc lądowanie nie szarpie
  assert.equal(g.lift(X, s.y + 30, Z), 0); // wysoko w powietrzu
  assert.equal(g.lift(X + 40, s.y, Z + 40), 0); // nic tu nie narysowano
});

test('v62: sufity, półki, szyby i drobiazgi nie są nawierzchnią', () => {
  const glass = plate(s.y + 0.2); glass.material.transparent = true;
  const down = plate(s.y + 0.2); down.rotation.x = Math.PI;
  const root = new THREE.Group(); root.add(plate(s.y + 0.8), glass, down, plate(s.y + 0.15, 0.2));
  assert.equal(new DrawnGround(M, root).lift(X, s.y, Z), 0);
});

test('v62: wejście na krawężnik jest płynne', () => {
  const p = {}; assert.equal(easeLift(p, 0.04, 0.016), 0.04);
  const a = easeLift(p, 0.16, 0.016); assert.ok(a > 0.04 && a < 0.12);
  for (let i = 0; i < 30; i++) easeLift(p, 0.16, 0.016);
  near(p.footLift, 0.16);
});
