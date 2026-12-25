// Pomosty: wolne przejście z kładki na pomost, barierka nie do przejścia; nazwa farmy; kładka na Mokradłach nad ziemią.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, resolveCircle, heightAt, terrainAt } from '../shared/map.js';
import { pierLayout } from '../shared/pier.js';

const map = generateMap(), piers = map.props.filter((p) => p.type === 'pier');
function walk(x, z, dx, dz, n) {
  let y = heightAt(map, x, z, 2);
  for (let i = 0; i < n; i++) { const q = resolveCircle(map, x + dx * 0.1, z + dz * 0.1, 0.4, y + 0.5); x = q.x; z = q.z; y = heightAt(map, x, z, y); }
  return { x, z, y };
}

test('z kładki na pomost wchodzi się bez przeszkód, także przy krawędzi', () => {
  assert.equal(piers.length, 2);
  for (const p of piers) {
    const L = pierLayout(p), toEnd = p.head.z > (p.z0 + p.z1) / 2 ? 1 : -1, from = toEnd > 0 ? p.z0 + 1 : p.z1 - 1;
    for (const off of [-1.3, 0, 1.3]) {
      const e = walk(p.x + off, from, 0, toEnd, Math.round(Math.abs(p.head.z - from) * 10));
      assert.ok(Math.abs(e.z - p.head.z) < 0.3 && Math.abs(e.x - p.x - off) < 0.05, `x ${off}: ${JSON.stringify(e)}`);
      assert.ok(Math.abs(e.y - p.y) < 0.05, 'stoi na deskach');
    }
    for (const q of L.posts) assert.ok(Math.abs(q.x - p.x) > p.w / 2 || (Math.abs(q.z - p.head.z) > p.head.d / 2 && Math.sign(q.z - p.head.z) === toEnd), 'słup w przejściu');
  }
});

test('przez barierkę pomostu nie da się przejść', () => {
  for (const p of piers) for (const r of pierLayout(p).rails) {
    const e = walk((r.x0 + r.x1) / 2 + 0.7, p.head.z, 0, 1, 60);
    assert.ok(e.z < r.z - 0.3 && e.y > 1, JSON.stringify(e));
  }
});

test('kładka na Mokradłach leży nad ziemią i da się na nią wejść od chaty', () => {
  const p = map.props.find((q) => q.type === 'boardwalk');
  for (let d = -p.w / 2; d <= p.w / 2; d += 1) assert.ok(p.y + 0.73 > terrainAt(map, p.x + d, p.z) + 0.03);
  const e = walk(p.x - p.w / 2 - 2, p.z, 1, 0, 60);
  assert.ok(e.x > p.x - p.w / 2 + 2 && Math.abs(e.y - p.y - 0.73) < 0.02, JSON.stringify(e));
});

test('farma nazywa się Spokojna Farma', () => assert.equal(map.farms[0].name, 'Spokojna Farma'));
