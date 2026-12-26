// v76: wypukłe okna i drzwi (client/js/relief.js), szyby bez pokoi, okrągłe lampy uliczne.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { windowsOf, reliefModel, cellsOf, Reliefs, ReliefField, RELIEF, DOOR_COLORS } from '../client/js/relief.js';

const KEYS = [...['brick', 'plaster', 'wood', 'stone', 'blok'].flatMap((s) => [0, 1, 2, 3].map((v) => `${s}:${v}`)), 'office:0', 'office:1', 'office:2', 'industrial:0', ...['lobby', 'shop0', 'shop1', 'shop2', 'pawn', 'shop'].map((k) => 'g:' + k), ...DOOR_COLORS.map((_, i) => 'door:' + i)];
const src = (f) => readFileSync(new URL('../client/js/' + f, import.meta.url), 'utf8');

test('okna i drzwi wystają ze ściany, mieszczą się w kaflu, a z daleka są lekkie', () => {
  for (const k of KEYS) {
    const g = reliefModel(k, false), far = reliefModel(k, true), p = g.attributes.position; g.computeBoundingBox(); const b = g.boundingBox;
    assert.ok([...p.array, ...g.attributes.normal.array].every(Number.isFinite), k);
    assert.ok(b.max.z >= 0.03 && b.max.z <= 0.33 && b.min.z >= 0, `${k} głębokość ${b.max.z}`);
    assert.ok(b.min.x > -0.06 && b.max.x < 1.06 && b.min.y > -0.06 && b.max.y < 1.06, `${k} wychodzi poza kafel`);
    assert.ok(p.count / 3 <= 520, `${k}: ${p.count / 3} trójkątów`); assert.ok(far.attributes.position.count / 3 <= 110 && far.attributes.position.count < p.count, k);
    for (let i = 0; i < far.attributes.normal.count; i++) assert.ok(far.attributes.normal.getZ(i) > 0.5, `${k}: ścianka tyłem do ulicy`);
  }
  assert.equal(windowsOf('gable-brick').length + windowsOf('wall').length + windowsOf('industrial', 1).length, 0);
});

test('kafle okien: tylko całe w poziomie; okno na granicy ścian przypada jednej z nich', () => {
  assert.deepEqual(cellsOf(0, 3, -0.02, 2), [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1]]);
  assert.deepEqual(cellsOf(0.4, 2.3, 0, 1), [[1, 0]]);
  assert.deepEqual([...cellsOf(0, 1, -0.1, 1.3), ...cellsOf(0, 1, 1.3, 4)].map((c) => c[1]), [0, 1, 2, 3]);
});

test('rysowane są tylko okna wokół kamery, a schowany budynek ich nie pokazuje', () => {
  const R = new Reliefs(), owner = { id: 7, visible: true }, root = { add() {} }, tile = { w: 4, h: 3.2 };
  for (let k = 0; k < 40; k++) R.wall('brick:0', k * 20, 0, k * 20 + 8, 0, 0, 6.4, { tile }, k === 0 ? owner : null);
  assert.equal(R.count, 160); const F = new ReliefField(root, R.sets.get('brick:0'), 'brick:0', null), n = () => F.lods.map((q) => q.m.count);
  F.update({ x: 0, y: 2, z: 5 }, { detailDist: 330 }); const [a, b] = n(); assert.ok(a >= 8 && b >= 8 && a + b < 40 * 4 * (RELIEF.far + 40) / 800, `${a} ${b}`);
  owner.visible = false; F.update({ x: 0, y: 2, z: 5 }, { detailDist: 330 }); assert.equal(n()[0], a - 4);
  F.update({ x: 0, y: 2, z: 900 }, { detailDist: 330 }); assert.deepEqual(n(), [0, 0]);
  // normalna ściany z +Z na zewnątrz: rama stoi przed ścianą
  const m = R.sets.get('brick:0')[0].m; assert.ok(m[10] > 0.99);
});

test('za szybami nie ma pokoi ani półek; głowica latarni jest okrągła', () => {
  assert.doesNotMatch(src('materials.js'), /roomGlow|roomDim/); assert.doesNotMatch(src('textures.js'), /hsl\(\$\{RI\(0, 360\)/);
  const lamp = src('street.js').match(/export function lampParts[\s\S]*?\n}/)[0]; assert.match(lamp, /SphereGeometry/); assert.doesNotMatch(lamp, /\bB\(/);
});
