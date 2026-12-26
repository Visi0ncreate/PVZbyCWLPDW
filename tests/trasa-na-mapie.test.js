// Trasa po kliknięciu na mapie: po drogach, bez skrótów przez wodę; kliknięcie stawia punkt, przeciągnięcie nie.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMap } from '../shared/map.js';
import { findRoute, roadGraph, distText } from '../client/js/route.js';
import { MapRoute } from '../client/js/mapRoute.js';
import { MapView } from '../client/js/mapView.js';

const map = generateMap(), G = roadGraph(map);
const toRoad = (x, z) => Math.min(...G.segs.map((s) => { const vx = s.b.x - s.a.x, vz = s.b.z - s.a.z, u = Math.max(0, Math.min(1, ((x - s.a.x) * vx + (z - s.a.z) * vz) / (vx * vx + vz * vz))); return Math.hypot(x - s.a.x - vx * u, z - s.a.z - vz * u); }));
const spots = () => [...map.towns.map((t) => [(t.minX + t.maxX) / 2, (t.minZ + t.maxZ) / 2]), ...map.allBases.map((b) => [b.x, b.z]), [map.lysy.npc.x, map.lysy.npc.z], ...map.targets.map((t) => [t.x, t.z])];

test('trasa: sieć dróg jest spójna, z bazami i drogą do Łysego', () => {
  const seen = new Set([G.nodes[0]]), q = [G.nodes[0]]; while (q.length) for (const [, o] of q.pop().arms) if (!seen.has(o)) { seen.add(o); q.push(o); }
  assert.equal(seen.size, G.nodes.length);
});
test('trasa: między miastami, bazami i napadami prowadzi po drogach', () => {
  const S = spots();
  for (const a of S.slice(0, 10)) for (const b of S) {
    if (a === b || Math.hypot(a[0] - b[0], a[1] - b[1]) < 200) continue;
    const r = findRoute(map, ...a, ...b); assert.deepEqual(r.pts[0], a); assert.deepEqual(r.pts.at(-1), b); assert.notEqual(r.i0, null, `${a} → ${b}: na przełaj`);
    for (let i = r.i0 + 1; i <= r.i1; i++) for (const f of [0, 0.25, 0.5, 0.75]) { const p = r.pts[i - 1], q = r.pts[i], d = toRoad(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f); assert.ok(d < 14, `${a} → ${b}: ${d.toFixed(1)} m od drogi`); }
    assert.ok(r.len >= Math.hypot(a[0] - b[0], a[1] - b[1]) - 1);
  }
});
test('trasa: przez rondo wokół wyspy, a krótki kawałek pola w linii prostej', () => {
  for (const q of map.roundabouts) { const n = G.nodes.find((v) => v.round && Math.hypot(v.x - q.x, v.z - q.z) < 3), [A, B] = n.arms.map(([s, o]) => [n.x + (o.x - n.x) * 0.9, n.z + (o.z - n.z) * 0.9]);
    const r = findRoute(map, ...A, ...B); for (let i = 1; i < r.pts.length; i++) for (let f = 0; f < 1; f += 0.1) { const p = r.pts[i - 1], w = r.pts[i]; assert.ok(Math.hypot(p[0] + (w[0] - p[0]) * f - q.x, p[1] + (w[1] - p[1]) * f - q.z) > q.r, 'przez wyspę'); } }
  const f = map.fields[0], r = findRoute(map, f.x, f.z, f.x + 6, f.z + 4); assert.equal(r.i0, null); assert.equal(r.pts.length, 2);
});
test('trasa: skraca się w drodze, znika u celu, w powietrzu jest prosta', () => {
  const [a, b] = spots(), m = new MapRoute(map), me = { x: a[0], z: a[1] }; m.set(...b, me); m.update(0.02, me, false); const L = m.route.len;
  const p = m.route.pts[3]; me.x = p[0]; me.z = p[1]; m.update(0.3, me, false); assert.ok(m.route.len < L);
  m.update(0.3, me, true); assert.equal(m.route.pts.length, 2);
  me.x = b[0] + 5; me.z = b[1]; m.update(0.02, me, false); assert.equal(m.dest, null);
  assert.deepEqual([34, 994, 1249].map(distText), ['30 m', '990 m', '1,2 km']);
});
test('trasa: obliczenie jest szybkie', () => { const S = spots(), t = performance.now(); for (let i = 0; i < 200; i++) findRoute(map, ...S[i % 9], ...S[(i * 7 + 3) % S.length]); assert.ok((performance.now() - t) / 200 < 8, `${(performance.now() - t) / 200} ms`); });
test('mapa: klik stawia punkt, klik w punkt go usuwa, w pinezkę wybiera jej miejsce, podwójny klik nic nie zmienia', async () => {
  const { BigMap } = await import('../client/js/bigMap.js');
  const view = new MapView({ x0: -1200, x1: 1200, z0: -900, z1: 900 }, 900, 600), route = new MapRoute(map), g = { me: { x: 0, z: 0 } };
  const m = Object.assign(Object.create(BigMap.prototype), { view, dpr: 2, pins: [], g, hud: { route } }), at = () => view.toScreen(route.dest.x, route.dest.z).map(Math.round);
  m.click(300, 200, false); assert.deepEqual(at(), [300, 200]);
  m.click(600, 400, false); m.click(600, 400, true); assert.deepEqual(at(), [300, 200], 'podwójny klik');
  m.click(302, 190, false); assert.equal(route.dest, null, 'usunięty');
  m.pins = [[1000, 800, 80, 0]]; m.click(505, 380, false); assert.deepEqual(at(), [500, 400], 'pinezka');
});
