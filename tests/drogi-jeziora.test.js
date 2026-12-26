// v65: wjazdy na mosty bez progu, jeziora, stok pod Szerzynami, góry za Rotexem, zakończenia dróg
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, heightAt, terrainAt, lakeDist, isSea, isDeepWater, pointInPoly } from '../shared/map.js';
import { roadsideOf } from '../shared/roadside.js';
import { pavedAreas, roundedOutline, roadEnd } from '../client/js/roadEnds.js';

const map = generateMap();
const along = (rl, s, o = 0) => { let i = 0; while (i < rl.segs.length - 1 && rl.cum[i + 1] < s) i++; const r = rl.segs[i], L = Math.hypot(r.bx - r.ax, r.bz - r.az), ux = (r.bx - r.ax) / L, uz = (r.bz - r.az) / L, d = s - rl.cum[i]; return [r.ax + ux * d - uz * o, r.az + uz * d + ux * o]; };

test('przed mostem i na moście jezdnia nie ma progu na żadnej szosie', () => {
  for (const rl of map.roadLines) for (const o of [-3, 0, 3]) {
    let prev = null, px = 0, pz = 0;
    for (let s = 1; s < rl.total - 1; s += 0.5) {
      const [x, z] = along(rl, s, o);
      if (!map.bridges.some((b) => b.walk && x > b.minX - 12 && x < b.maxX + 12 && z > b.minZ - 12 && z < b.maxZ + 12)) { prev = null; continue; }
      const h = heightAt(map, x, z);
      if (prev != null && Math.hypot(x - px, z - pz) < 1) assert.ok(Math.abs(h - prev) < 0.2, `próg ${(h - prev).toFixed(2)} m w ${x.toFixed(0)}, ${z.toFixed(0)}`);
      prev = h; px = x; pz = z;
    }
  }
});

test('oba jeziora mają głęboką wodę, suchy brzeg i nie są morzem', () => {
  assert.equal(map.lakes.length, 2);
  for (const q of map.lakes) {
    assert.ok(isDeepWater(map, q.x, q.z)); assert.equal(isSea(map, q.x, q.z), false);
    for (let a = 0; a < 6.28; a += 0.1) {
      let r = 5; while (lakeDist(q, q.x + Math.cos(a) * r, q.z + Math.sin(a) * r) < 12) r += 1;
      const x = q.x + Math.cos(a) * r, z = q.z + Math.sin(a) * r;
      const river = map.rivers.some((v) => v.pts.some((p, i) => { const e = v.pts[i + 1]; if (!e) return false; const L2 = (e[0] - p[0]) ** 2 + (e[1] - p[1]) ** 2, t = Math.max(0, Math.min(1, ((x - p[0]) * (e[0] - p[0]) + (z - p[1]) * (e[1] - p[1])) / L2)); return Math.hypot(x - p[0] - (e[0] - p[0]) * t, z - p[1] - (e[1] - p[1]) * t) < v.w / 2 + 12; }));
      if (!river) assert.ok(terrainAt(map, x, z) > 0.8, `woda się wylewa w ${x.toFixed(0)}, ${z.toFixed(0)}`);
    }
  }
  const [rx, rz] = map.rivers[1].pts.at(-1); assert.ok(lakeDist(map.lakes[0], rx, rz) < 0); // rzeka zaczyna się w jeziorze
});

test('między Cichymi Wzgórzami a jeziorem jest zwykły stok, bez skarpy', () => {
  for (let x = -350; x < -110; x += 4) for (let z = -400; z < -235; z += 4) {
    const g = Math.hypot(terrainAt(map, x + 4, z) - terrainAt(map, x, z), terrainAt(map, x, z + 4) - terrainAt(map, x, z)) / 4;
    assert.ok(g < 0.55, `nachylenie ${g.toFixed(2)} w ${x}, ${z}`);
  }
});

test('za Cichym Sklepem są góry niższe od Gorących Szczytów, bez pionowych ścian', () => {
  let top = 0;
  for (let x = -560; x < 110; x += 4) for (let z = 410; z < 760; z += 4) {
    const h = terrainAt(map, x, z); top = Math.max(top, h);
    assert.ok(Math.hypot(terrainAt(map, x + 4, z) - h, terrainAt(map, x, z + 4) - h) / 4 < 1.8);
  }
  assert.ok(top > 70 && top < 140, `szczyt ${top}`);
});

test('koniec drogi: łuki przy placu, półkole na ślepym końcu, znaki poza asfaltem', () => {
  const rects = [{ x0: 0, x1: 100, z0: -50, z1: 50, y: 0, r: 8 }], road = (x1) => Array.from({ length: 21 }, (_, i) => ({ x: -100 + (x1 + 100) * i / 20, z: 0, s: (x1 + 100) * i / 20, nx: 0, nz: 1 }));
  const e = roadEnd(road(10), 6, 1, rects), zs = e.patch.ring.map((p) => p[1]);
  assert.ok(e.cut > 80 && e.cut < 100); assert.ok(Math.max(...zs) > 14 && Math.min(...zs) < -14);
  for (const a of e.patch.arcs) for (const [x, z, nx, nz] of a) assert.ok(!pointInPoly(x + nx, z + nz, e.patch.ring)); // pobocze po zewnętrznej
  const d = roadEnd(road(-20), 6, 1, rects); assert.ok(Math.abs(Math.max(...d.patch.ring.map((p) => p[0])) + 20) < 0.1);
  for (const q of pavedAreas(map)) assert.ok(roundedOutline(q, [q]).length === (q.poly ? q.poly.length * 7 : 36));
  // sygnalizatory przy wjazdach nie stoją na jezdni szosy
  for (const q of roadsideOf(map).items) for (const [x, z] of q.legs) for (const r of map.roads) if (r.kind === 'highway') { const L2 = (r.bx - r.ax) ** 2 + (r.bz - r.az) ** 2, t = Math.max(0, Math.min(1, ((x - r.ax) * (r.bx - r.ax) + (z - r.az) * (r.bz - r.az)) / L2)); assert.ok(Math.hypot(x - r.ax - (r.bx - r.ax) * t, z - r.az - (r.bz - r.az) * t) > 6); }
});
