// v91: auta NPC jadą po asfalcie (nie po trawie ani chodniku), a droga na placu bazy ma zaokrąglone narożniki.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateMap, pointInPoly } from '../shared/map.js';
import { inTown, onBlock, polyDist } from '../shared/townPlan.js';
import { trafficOf, laneOf, laneExits, turnOf, turnPose } from '../shared/traffic.js';
import { roadLift } from '../shared/surface.js';
import { pavedAreas, roundedOutline, roadEnd, yardPatch } from '../client/js/roadEnds.js';

const M = generateMap();
// narysowany asfalt: te same funkcje co w client/js/world.js (plik importuje three, więc wycinamy z niego czyste funkcje)
const src = readFileSync(new URL('../client/js/world.js', import.meta.url), 'utf8');
const { filletPath, roadNetwork } = new Function(src.slice(src.indexOf('export function filletPath'), src.indexOf('// Płaski wielokąt (także')).replaceAll('export ', '') + '; return { filletPath, roadNetwork };')();
function drawnAsphalt() {
  const lines = M.roadLines.map((l) => ({ pts: l.pts.map((p) => [...p]), w: 12, hwy: true })), rects = pavedAreas(M), polys = [], outside = (p) => !M.towns.some((t) => inTown(t, p.x, p.z, -2));
  for (const r of M.roads) if (r.kind === 'base') lines.push({ pts: [[r.ax, r.az], [r.bx, r.bz]], w: r.w, hwy: false });
  const { pieces, junctions } = roadNetwork(lines, M.roundabouts);
  for (const j of junctions) if (outside(j)) polys.push(j.ring);
  for (const l of pieces) {
    const path = filletPath(l.pts, 16.8, 4), total = path.at(-1).s; let lo = l.trimA, hi = total - l.trimB;
    for (const dir of [-1, 1]) { const e = (dir < 0 ? l.trimA : l.trimB) ? null : roadEnd(path, 6, dir, rects); if (!e) continue; if (dir < 0) lo = e.cut; else hi = e.cut; polys.push(e.patch.ring); }
    for (let i = 1; i < path.length; i++) { const [a, b] = [path[i - 1], path[i]]; if (b.s < lo || a.s > hi || !outside(a) || !outside(b)) continue; polys.push([[a.x - a.nx * 6, a.z - a.nz * 6], [a.x + a.nx * 6, a.z + a.nz * 6], [b.x + b.nx * 6, b.z + b.nz * 6], [b.x - b.nx * 6, b.z - b.nz * 6]]); }
  }
  for (const q of rects) polys.push(roundedOutline(q, rects));
  const boxed = polys.map((p) => [Math.min(...p.map((q) => q[0])), Math.max(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[1])), p]);
  return (x, z) => boxed.some(([x0, x1, z0, z1, p]) => x > x0 && x < x1 && z > z0 && z < z1 && pointInPoly(x, z, p));
}

test('tory aut NPC: koła nie wjeżdżają na trawę ani na chodnik', () => {
  const T = trafficOf(M), road = drawnAsphalt(), cross = (s) => M.roads.some((r) => { if (r.kind !== 'highway') return false; for (let k = 0; k <= 40; k++) if (onBlock(s, r.ax + (r.bx - r.ax) * k / 40, r.az + (r.bz - r.az) * k / 40, 1 - r.w / 2)) return true; return false; });
  const walks = M.sidewalks.filter((s) => !cross(s)), wheels = [[0.8, 1.4], [-0.8, 1.4], [0.8, -1.4], [-0.8, -1.4]];
  const off = (p) => wheels.some(([a, b]) => { const s = Math.sin(p.yaw), c = Math.cos(p.yaw), x = p.x + c * a + s * b, z = p.z - s * a + c * b; return !road(x, z) || walks.some((w) => onBlock(w, x, z)); });
  const run = (len, at, what) => { let n = 0; for (let s = 0; s <= len; s++) { const p = at(s); if (off(p)) n++; if (n > 2) assert.fail(`${what} zjeżdża z jezdni w ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`); } }; // 2 m: kant łagodnego zakrętu
  for (const e of T.edges) for (const fwd of [true, false]) {
    const l = laneOf(T, e, fwd), ex = laneExits(T, l);
    run(l.len, (s) => ({ x: l.x0 + l.dx * s, z: l.z0 + l.dz * s, yaw: l.yaw }), 'pas');
    for (const n of ex.length ? ex : [laneOf(T, e, !fwd)]) { const t = turnOf(l, n); run(t.len, (s) => turnPose(t, s), 'skręt'); }
  }
});

test('plac bazy: jezdnia ma zaokrąglone narożniki i obejmuje parking, a na placu nic na niej nie stoi', () => {
  for (const b of M.allBases) {
    const P = b.yardRoad, turn = P.slice(1, -1).map((p, i) => { const a = P[i], c = P[i + 2], d = Math.atan2(c[1] - p[1], c[0] - p[0]) - Math.atan2(p[1] - a[1], p[0] - a[0]); return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); });
    assert.equal(turn.filter((a) => a > 0.5).length, 2, `${b.name}: ostre zostają tylko dwa narożniki pod bramą garażu`);
    for (const p of b.pads) for (const [x, z] of [[2.8, 3], [-2.8, 3], [2.8, -3], [-2.8, -3]]) { const c = Math.cos(b.rot), s = Math.sin(b.rot); assert.ok(polyDist(p.x + c * x + s * z, p.z - s * x + c * z, P) > 0, `${b.name}: miejsce postojowe`); }
    for (const q of b.yard) { const p = b.local(q.lx, q.lz); assert.ok(polyDist(p.x, p.z, P) < 0, `${b.name}: ${q.kind} na jezdni`); }
    for (const [x, z, nx, nz] of yardPatch(b).arcs[0]) assert.ok(polyDist(x + nx * 0.2, z + nz * 0.2, P) < 0, `${b.name}: krawężnik po zewnętrznej`);
    assert.equal(roadLift(M, b.pads[0].x, b.pads[0].z), 0.135);
  }
});
