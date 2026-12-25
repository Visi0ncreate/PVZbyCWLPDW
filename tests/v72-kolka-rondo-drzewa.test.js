// v72: kółka napadów mieszczą się w budynkach, zjazd z ronda do Słonecznej Doliny, drzewa na bruku tylko w skrzyniach.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gameMap, heightAt, resolveCircle, pavedBlock } from '../shared/map.js';
import { SLONECZNA_RONDO, px } from '../shared/island.js';
import { trafficOf, laneOf, laneExits } from '../shared/traffic.js';
import { streetPropsOf, footObstacles } from '../shared/street.js';
import { roadsideOf } from '../shared/roadside.js';
import { targetNear } from '../server/systems/heists.js';
import { roadEnd, pavedRects } from '../client/js/roadEnds.js';

const map = gameMap();
const inRing = (r, x, z) => r.reduce((c, [ax, az], i) => { const [bx, bz] = r[(i + 1) % r.length]; return (az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax ? !c : c; }, false);

test('v72: kółko każdego napadu mieści się w budynku i da się w nim stanąć', () => {
  assert.equal(map.targets.length, 17);
  for (const t of map.targets) {
    const b = map.buildings[t.buildingId];
    assert.ok(Math.abs(t.x - b.x) + t.r < b.w / 2 && Math.abs(t.z - b.z) + t.r < b.d / 2, `${t.name}: kółko wychodzi za ścianę`);
    assert.ok(t.r > 3.3, `${t.name}: r = ${t.r}`);
    let free = 0; for (let x = -t.r; x <= t.r; x += 0.4) for (let z = -t.r; z <= t.r; z += 0.4) if (Math.hypot(x, z) < t.r && !resolveCircle(map, t.x + x, t.z + z, 0.4, t.y).hit) free++;
    assert.ok(free * 0.16 > 5, `${t.name}: za mało miejsca (${free})`);
  }
});

test('v72: napad zaczyna się w środku, a nie na chodniku przed sklepem', () => {
  for (const t of map.targets) {
    const b = map.buildings[t.buildingId], [fx, fz] = t.face, at = (d) => targetNear({ map }, { x: b.x + fx * (b.w / 2 + d), z: b.z + fz * (b.d / 2 + d) });
    assert.equal(at(1), null, t.name); assert.equal(targetNear({ map }, t), t);
  }
});

test('v72: droga z ronda dochodzi do ulicy Słonecznej Doliny i auta NPC nią jeżdżą', () => {
  const t = map.towns.find((q) => q.name === 'Słoneczna Dolina'), [a, b] = SLONECZNA_RONDO.map((p) => px(...p)), q = map.roundabouts.find((o) => o.deco === 'loot');
  assert.ok(Math.hypot(a[0] - q.x, a[1] - q.z) < 0.5); assert.ok(Math.abs(b[1] - t.maxZ) < 0.5);
  assert.ok(map.roads.some((r) => r.kind === 'street' && r.town === t.id && Math.abs(r.ax - b[0]) < 0.5 && Math.abs(r.bx - b[0]) < 0.5 && Math.max(r.az, r.bz) === t.maxZ), 'na wprost ulicy');
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), path = Array.from({ length: 11 }, (_, k) => ({ s: L * k / 10, x: a[0] + (b[0] - a[0]) * k / 10, z: a[1] + (b[1] - a[1]) * k / 10, nx: 1, nz: 0 }));
  const e = roadEnd(path, 5.5, 1, pavedRects(map)); assert.ok(e && Math.min(...e.patch.ring.map((p) => p[1])) < t.maxZ + 6, 'asfalt drogi styka się z asfaltem miasta');
  for (let z = a[1] - q.r - 1; z > b[1]; z -= 0.5) { assert.ok(!resolveCircle(map, a[0], z, 1.2, heightAt(map, a[0], z)).hit, `przeszkoda na ${z}`); assert.ok(Math.abs(heightAt(map, a[0], z) - heightAt(map, a[0], z - 0.5)) < 0.12, 'próg'); }
  for (const o of roadsideOf(map).items) if (o.x > a[0] - 14 && o.x < a[0] + 14 && o.z < a[1] - q.r && o.z > t.maxZ + 6) for (const [x, z] of o.legs) assert.ok(!inRing(e.patch.ring, x, z), `znak na jezdni: ${o.kind}`);
  const T = trafficOf(map), n = T.nodes.find((o) => o.round && Math.hypot(o.x - q.x, o.z - q.z) < 3), arm = n.arms.find((o) => o.dz < -0.9), l = laneOf(T, arm.e, arm.out);
  assert.equal(n.arms.length, 3); assert.equal(laneExits(T, l).filter((o) => o.e.street).length, 3, 'z ronda można wjechać w trzy ulice');
});

test('v72: na bruku drzewa rosną tylko w skrzyniach, rzadko i z miejscem na przejście', () => {
  const paved = map.trees.filter((t) => pavedBlock(map, t.x, t.z)), boxes = map.trees.filter((t) => t.box);
  assert.deepEqual(paved, boxes); assert.ok(boxes.length >= 10 && boxes.length <= 30, `w skrzyniach: ${boxes.length}`);
  assert.equal(new Set(boxes.map((t) => pavedBlock(map, t.x, t.z))).size, boxes.length, 'najwyżej jedno na kwartał');
  assert.equal(streetPropsOf(map).put.treeBox.length / 4, boxes.length);
  assert.equal(map.colliders.filter((c) => c.tree).length, map.trees.length, 'nie zostały niewidzialne pnie');
  for (const t of boxes) {
    assert.ok(resolveCircle(map, t.x + 1.1, t.z, 0.4, t.y - 0.3).hit, 'skrzynia zatrzymuje pieszego');
    for (const o of footObstacles(map).list) assert.ok(Math.hypot(o.x - t.x, o.z - t.z) < 0.01 || Math.hypot(o.x - t.x, o.z - t.z) > 1.4, 'rekwizyt w skrzyni');
  }
});
