// v51: duża mapa pod M – kadr (przybliżanie, przesuwanie) i linia brzegowa z siatki wysokości.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { generateMap, terrainAt, pointInPoly } from '../shared/map.js';
import { MapView, MAX_ZOOM, niceScale } from '../client/js/mapView.js';
import { contourLoops, waterDistance, islandBounds } from '../client/js/mapBase.js';

const map = generateMap(), near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const view = () => new MapView(islandBounds(map), 1500, 900);

test('v51: na starcie widać całą wyspę razem z pasem startowym', () => {
  const v = view(), b = islandBounds(map);
  for (const [x, z] of [[b.x0, b.z0], [b.x1, b.z1]]) { const [px, py] = v.toScreen(x, z); assert.ok(px >= 0 && px <= 1500 && py >= 0 && py <= 900); }
});
test('v51: przy przybliżaniu punkt pod kursorem zostaje w miejscu', () => {
  const v = view(), p = v.toWorld(700, 420);
  for (let i = 0; i < 6; i++) { v.zoomAt(1.4, 700, 420); const q = v.toWorld(700, 420); near(p[0], q[0], 1e-6); near(p[1], q[1], 1e-6); }
});
test('v51: przybliżenie ma granice, a przesuwanie nie wyjeżdża poza wyspę', () => {
  const v = view(); v.zoomAt(1000); assert.equal(v.s, MAX_ZOOM);
  v.pan(-1e6, -1e6); assert.ok(v.x < v.b.x1 + 61 && v.z < v.b.z1 + 61);
  const x = v.x; v.pan(120, 0); near(v.x, x - 120 / v.s);
  v.zoomAt(1e-6); near(v.s, v.fit); v.pan(500, 500); near(v.x, (v.b.x0 + v.b.x1) / 2, 61);
});
test('v51: zmiana rozmiaru okna przy całej wyspie dalej pokazuje całą wyspę', () => { const v = view(); v.resize(900, 600); near(v.s, v.fit); });
test('v51: podziałka ma okrągłe wartości', () => { assert.deepEqual([320, 99, 210, 7].map(niceScale), [200, 50, 200, 5]); });
test('v51: linia brzegowa jest zamknięta i oddziela ląd od wody', () => {
  const loops = contourLoops(map.hgrid, map.half, 0), cell = (map.half * 2) / (map.hgrid.n - 1);
  for (const l of loops) for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length]; assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < cell * 1.5, 'przerwa w pętli'); }
  const land = (x, z) => loops.reduce((n, l) => n + pointInPoly(x, z, l), 0) % 2 === 1;
  let seen = 0;
  for (let x = -1400; x <= 1400; x += 87) for (let z = -1400; z <= 1400; z += 87) { const h = terrainAt(map, x, z); if (Math.abs(h) < 0.6) continue; seen++; assert.equal(land(x, z), h > 0, `${x}, ${z}: ${h}`); }
  assert.ok(seen > 500);
});
test('v51: odległość od brzegu ma dobry znak', () => {
  const g = map.hgrid, d = waterDistance(g, 4); let bad = 0;
  for (let k = 0; k < d.length; k++) if (d[k] > 0 !== g.data[k] >= 0) bad++;
  assert.equal(bad, 0);
});
test('v51: elementy okna mapy są na stronie, a ikony legendy w repozytorium', () => {
  const root = new URL('../client/', import.meta.url), html = fs.readFileSync(new URL('index.html', root), 'utf8'), js = fs.readFileSync(new URL('js/bigMap.js', root), 'utf8');
  for (const [, id] of js.matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes(`id="${id}"`), id);
  for (const [, n] of js.matchAll(/\['([a-z-]+)', '[A-ZŁŚŻ]/g)) assert.ok(fs.existsSync(new URL(`img/map/${n}.png`, root)), n);
});
