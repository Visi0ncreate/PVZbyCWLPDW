// v81: faktury dodatków mapy – każda część ma swoją fakturę, a pola atlasu nadruków nie zachodzą na siebie.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { SURF, surfOf, dress } from '../client/js/surfaces.js';
import { DECAL, decalUV } from '../client/js/streetDecals.js';

test('faktura dobrana z koloru: drewno, beton, plastik, blacha, rośliny bez faktury', () => {
  for (const [c, k] of [[0x8a5a34, 'wood'], [0xa07c55, 'wood'], [0x9a958c, 'concrete'], [0xa9a59b, 'concrete'], [0x15181b, 'plastic'], [0x8b9299, 'metal'], [0xc8281e, 'metal'], [0xf2f2ee, 'metal'], [0x6f8f3f, 'none']]) assert.equal(surfOf(c), SURF[k], c.toString(16));
});

test('dress: słoje biegną wzdłuż deski, a skala bryły nie rozciąga faktury', () => {
  const span = (g, a) => { const p = g.attributes.duv.array; let lo = 1e9, hi = -1e9; for (let i = a; i < p.length; i += 2) { lo = Math.min(lo, p[i]); hi = Math.max(hi, p[i]); } return hi - lo; };
  for (const g of [dress(new THREE.BoxGeometry(0.1, 3, 0.1), SURF.wood), dress(new THREE.BoxGeometry(0.1, 1, 0.1), SURF.wood, new THREE.Vector3(1, 3, 1)), dress(new THREE.CylinderGeometry(0.05, 0.05, 3, 8), SURF.wood)]) {
    assert.equal(g.index, null); assert.equal(g.attributes.surf.count, g.attributes.position.count); assert.ok(Math.abs(span(g, 0) - 2) < 0.05, `wzdłuż ${span(g, 0)}`); assert.ok(span(g, 1) < 0.25, `w poprzek ${span(g, 1)}`);
  }
});

test('pola atlasu mieszczą się w nim i nie nachodzą na siebie; każdy nadruk użyty w street.js istnieje', () => {
  const L = Object.entries(DECAL);
  for (const [k, [x, y, w, h]] of L) { assert.ok(x >= 0 && y >= 0 && x + w <= 2048 && y + h <= 2048, k); for (const [q, [a, b, c, d]] of L) assert.ok(k === q || x + w <= a || a + c <= x || y + h <= b || b + d <= y, `${k} / ${q}`); assert.ok(decalUV(k).every((v) => v >= 0 && v <= 1)); }
  const src = readFileSync(new URL('../client/js/street.js', import.meta.url), 'utf8');
  for (const m of src.matchAll(/(?:\bD\(|wrap: |\b[xXzZ]: )'(\w+)'(?! \+)/g)) assert.ok(DECAL[m[1]], m[1]);
});
