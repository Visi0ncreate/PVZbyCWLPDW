// v33: skrzyżowania bez progów i podwójnych łat, koła bez chwiania przy skręcie.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Euler, Vector3 } from 'three';
import { generateMap, heightAt, ROAD_WIDTH } from '../shared/map.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const src = read('../client/js/world.js');
const body = src.slice(src.indexOf('export function roadNetwork'), src.indexOf('function buildRoads('));
const roadNetwork = new Function(body.replace('export ', '') + '; return roadNetwork;')();
const map = generateMap();

test('drogi schodzą się na skrzyżowaniu na tej samej wysokości, bez progu na jezdni', () => {
  const at = new Map();
  for (const l of map.roadLines) l.pts.forEach((p, i) => { const k = p.map(Math.round).join(); if (!at.has(k)) at.set(k, []); at.get(k).push(l.profileAt(l.cum[i])); });
  for (const [k, v] of at) assert.ok(Math.max(...v) - Math.min(...v) < 0.05, `próg na skrzyżowaniu ${k}: ${v}`);
  for (const [k, v] of at) if (v.length > 1) { // próg = nachylenie ponad 45% na 2 m w obrębie skrzyżowania
    const [x, z] = k.split(',').map(Number);
    for (let a = 0; a < 6.28; a += 0.4) for (const d of [0, 2, 4]) { const c = Math.cos(a), s = Math.sin(a), h = Math.abs(heightAt(map, x + c * (d + 2), z + s * (d + 2)) - heightAt(map, x + c * d, z + s * d)); assert.ok(h < 0.9, `uskok ${h} przy ${k}`); }
  }
});

test('skrzyżowanie to co najmniej 3 ramiona, a wjazd do bazy nie tworzy osobnych łat', () => {
  const lines = map.roadLines.map((rl) => ({ pts: rl.pts.map((p) => [...p]), w: ROAD_WIDTH, hwy: true }));
  for (const r of map.roads) if (r.kind === 'base') lines.push({ pts: [[r.ax, r.az], [r.bx, r.bz]], w: r.w, hwy: false });
  const { junctions } = roadNetwork(lines);
  for (const j of junctions) assert.ok(j.arms.length >= 3, `łata na zwykłym zakręcie ${Math.round(j.x)},${Math.round(j.z)}`);
  for (const a of junctions) for (const b of junctions) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 20, 'dwie łaty obok siebie');
});

test('skręcone koło toczy się bez chwiania: oś obrotu zostaje pozioma', () => {
  assert.match(read('../client/js/models.js'), /frontWheels\.push\(o\); o\.rotation\.order = 'YXZ'/);
  for (let spin = 0; spin < 6.3; spin += 0.3) {
    const axle = new Vector3(1, 0, 0).applyEuler(new Euler(spin, 0.5, 0, 'YXZ'));
    assert.ok(Math.abs(axle.y) < 1e-9);
  }
});
