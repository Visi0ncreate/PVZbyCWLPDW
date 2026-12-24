// v45: otoczenie latarni morskiej (rozmieszczenie i kolizje: shared/lightyard.js) – kotwica, łódź na stojaku, sieci, beczki, boje, luneta…
import * as THREE from 'three';
import { shrub, blossom } from './shrubs.js';
import { LIGHT_PATHS } from '/shared/lightyard.js';
import { box, cyl, mat, bake } from './models.js';

const WOOD = 0x8a5a34, DARK = 0x2b3036, STEEL = 0x8b9299, WHITE = 0xf2f2ee, RED = 0xc8281e;
const rot = (m, x = 0, y = 0, z = 0) => { m.rotation.set(x, y, z); return m; };
const ball = (r, c, x, y, z, k = 1) => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, k), mat(c)); m.position.set(x, y, z); return m; };
const M = {
  anchor: () => [cyl(1.25, 1.35, 0.35, 0x9a958c, 0, 0.17, 0, 14), rot(cyl(0.09, 0.09, 1.9, DARK, 0, 1.25, 0, 8), 0.18), rot(cyl(0.06, 0.06, 1.1, DARK, 0, 1.85, 0.1, 8), 0, 0, Math.PI / 2),
    rot(at(new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.09, 6, 16, Math.PI), mat(DARK)), 0, 1.0, -0.05), 0, 0, Math.PI), at(new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.03, 6, 12), mat(STEEL)), 0, 2.3, 0.2), box(0.7, 0.3, 0.04, 0xb9903a, 0, 0.25, 1.3)],
  rowboat: () => { const l = [box(1.7, 0.16, 0.25, WOOD, 0, 0.12, -1.3), box(1.7, 0.16, 0.25, WOOD, 0, 0.12, 1.3)]; // łódź dnem do góry na legarach
    const s = new THREE.Shape(); s.moveTo(-0.85, 0); s.quadraticCurveTo(-0.75, 0.62, 0, 0.72); s.quadraticCurveTo(0.75, 0.62, 0.85, 0); const g = new THREE.ExtrudeGeometry(s, { depth: 3.4, bevelEnabled: false, curveSegments: 6 }); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const t = p.getZ(i) / 3.4, k = 1 - 0.75 * Math.max(0, t - 0.45) ** 2 / 0.3; p.setXYZ(i, p.getX(i) * k, p.getY(i) * (0.7 + 0.3 * k), p.getZ(i) * 1.32 - 2.2); } g.computeVertexNormals();
    const h = new THREE.Mesh(g, mat(0x1f6fb5)); h.position.y = 0.22; l.push(h, box(0.07, 0.1, 4.1, WHITE, 0, 0.92, -0.2), rot(cyl(0.03, 0.03, 2.4, WOOD, 1.0, 0.25, 0.2, 6), Math.PI / 2)); return l; },
  nets: () => [...[-0.8, 0.8].map((x) => box(0.09, 1.3, 0.09, WOOD, x, 0.65, 0)), box(1.9, 0.07, 0.07, WOOD, 0, 1.28, 0), ...[-0.7, -0.35, 0, 0.35, 0.7].map((x, i) => rot(box(0.3, 1.05 - (i % 2) * 0.2, 0.05, [0x3f7a6a, 0x4d8c7a][i % 2], x, 0.72, 0.06), 0.12)), ...[-0.5, 0, 0.5].map((x) => ball(0.1, 0xe8762c, x, 1.12, 0.14)), box(1.1, 0.35, 0.6, WOOD, -0.6, 0.18, 0.55), box(0.95, 0.12, 0.45, 0x3f7a6a, -0.6, 0.38, 0.55)],
  barrels: () => [[-0.45, 0, 0x2f5d8a], [0.4, -0.35, RED], [0.35, 0.45, 0x2f5d8a]].flatMap(([x, z, c]) => [cyl(0.34, 0.34, 0.95, c, x, 0.48, z, 12), cyl(0.36, 0.36, 0.05, DARK, x, 0.3, z, 12), cyl(0.36, 0.36, 0.05, DARK, x, 0.66, z, 12)]),
  buoys: () => [[-0.55, 0, RED, 1], [0.55, 0.2, 0xe9b41c, 0.8]].flatMap(([x, z, c, k]) => [cyl(0.45 * k, 0.35 * k, 0.55 * k, c, x, 0.28 * k, z, 12), cyl(0.08, 0.4 * k, 0.7 * k, c, x, 0.88 * k, z, 12), cyl(0.41 * k, 0.43 * k, 0.12, WHITE, x, 0.42 * k, z, 12), ball(0.1, WHITE, x, 1.3 * k, z)]),
  picnic: () => [box(1.9, 0.07, 0.8, WOOD, 0, 0.76, 0), ...[-0.72, 0.72].map((z) => box(1.9, 0.06, 0.28, WOOD, 0, 0.46, z)), ...[-0.7, 0.7].flatMap((x) => [box(0.09, 0.74, 0.09, DARK, x, 0.37, 0), box(0.09, 0.07, 1.6, DARK, x, 0.4, 0)]), box(0.34, 0.2, 0.26, 0xb9824a, 0.4, 0.9, 0.05), cyl(0.05, 0.05, 0.22, 0x2f8f4e, -0.3, 0.9, 0.1, 8)],
  flag: () => [cyl(0.35, 0.42, 0.25, 0x9a958c, 0, 0.12, 0, 10), cyl(0.04, 0.07, 9, WHITE, 0, 4.5, 0, 8), ball(0.1, 0xd9b13b, 0, 9.05, 0), rot(box(1.9, 0.6, 0.03, WHITE, 0.98, 8.5, 0), 0, 0.08), rot(box(1.9, 0.6, 0.03, RED, 0.98, 7.9, 0), 0, 0.08)],
  board: () => [...[-0.85, 0.85].map((x) => box(0.1, 2.1, 0.1, WOOD, x, 1.05, 0)), box(1.7, 1.05, 0.07, 0x1f5f78, 0, 1.4, 0), box(1.5, 0.16, 0.02, WHITE, 0, 1.75, 0.045), box(0.6, 0.55, 0.02, 0xbfe0ea, -0.42, 1.32, 0.045), cyl(0.05, 0.08, 0.42, RED, -0.42, 1.3, 0.05, 6), ...[0, 1, 2, 3].map((i) => box(0.62, 0.05, 0.02, WHITE, 0.4, 1.52 - i * 0.13, 0.045)), box(2.0, 0.08, 0.4, WOOD, 0, 2.12, 0)],
  bench: () => [...[-0.16, 0.02, 0.2].map((z) => box(1.8, 0.05, 0.15, WOOD, 0, 0.46, z)), ...[0.66, 0.84].map((y) => box(1.8, 0.13, 0.04, WOOD, 0, y, -0.28)), ...[-0.75, 0.75].map((x) => box(0.07, 0.9, 0.5, DARK, x, 0.45, -0.05))],
  scope: () => [cyl(0.2, 0.26, 0.12, DARK, 0, 0.06, 0, 10), cyl(0.06, 0.08, 1.1, STEEL, 0, 0.6, 0, 8), rot(cyl(0.11, 0.09, 0.62, 0x1f5f78, 0, 1.28, 0.08, 10), Math.PI / 2 - 0.12), box(0.2, 0.16, 0.16, STEEL, 0, 1.24, -0.18)],
  flowers: () => [cyl(1.2, 1.25, 0.22, 0xb8b2a6, 0, 0.11, 0, 14), cyl(1.05, 1.05, 0.06, 0x3b2b1e, 0, 0.23, 0, 14), ...[0, 1, 2, 3, 4].flatMap((i) => shrub(0.3, i % 2 ? 0x4f7a34 : 0x5c863c, i ? Math.cos(i * 1.57) * 0.62 : 0, 0.42, i ? Math.sin(i * 1.57) * 0.62 : 0, { seed: i + 1 })), ...Array.from({ length: 9 }, (_, i) => blossom(0.1, [RED, 0xf0c23c, WHITE][i % 3], Math.cos(i * 2.4) * Math.sqrt(i / 9) * 0.9, 0.62, Math.sin(i * 2.4) * Math.sqrt(i / 9) * 0.9, { seed: i })).flat()],
  lantern: () => [cyl(0.14, 0.18, 0.5, DARK, 0, 0.25, 0, 8), cyl(0.05, 0.07, 3, DARK, 0, 1.5, 0, 8), box(0.3, 0.42, 0.3, 0xfff2cf, 0, 3.15, 0), box(0.4, 0.08, 0.4, DARK, 0, 3.4, 0), box(0.36, 0.06, 0.36, DARK, 0, 2.93, 0)],
  rocks: () => [ball(0.9, 0x8d8a84, 0, 0.25, 0), ball(0.55, 0x7d7a74, 0.8, 0.15, 0.5), ball(0.45, 0x97948d, -0.6, 0.12, 0.7), ...[0, 1, 2].map((i) => rot(cyl(0.01, 0.05, 0.7, 0x7f9c48, -0.95 + i * 0.12, 0.35, -0.4 + i * 0.1, 4), 0.2 * i, 0, 0.2))],
};
function at(m, x, y, z) { m.position.set(x, y, z); return m; }

export function buildLightYardProps(root, map, lightTower) {
  const g = new THREE.Group();
  for (const p of map.props) if (p.type === 'lightYard') { const o = new THREE.Group(); o.add(...M[p.kind]()); o.position.set(p.x, p.y, p.z); o.rotation.y = p.rot || 0; g.add(o); }
  // latarnia: cokół, drzwi, okna, balustrada galerii; ścieżka z płyt od drogi, wzdłuż domku do ławek nad morzem
  const L = lightTower, add = (...o) => { for (const m of o) { m.position.x += L.x; m.position.y += L.y; m.position.z += L.z; g.add(m); } };
  add(cyl(3.7, 3.9, 0.3, 0xa9a59b, 0, 0.15, 0, 20), box(1.5, 2.5, 0.3, 0x5a3d26, 0, 1.5, 3.1), box(1.8, 0.2, 0.7, 0xa9a59b, 0, 2.85, 3.2), box(2, 0.2, 1, 0xa9a59b, 0, 0.1, 4), box(0.1, 0.1, 0.08, 0xd9b13b, 0.5, 1.4, 3.28));
  for (const y of [6.5, 12, 17.5, 23]) add(box(0.7, 1.1, 0.3, 0x24333d, 0, y, 3.14 - y * 0.05), box(0.95, 0.12, 0.4, 0xf2f2ee, 0, y - 0.62, 3.2 - y * 0.05));
  for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; add(cyl(0.035, 0.035, 1, DARK, Math.cos(a) * 2.2, L.h + 0.9, Math.sin(a) * 2.2, 5)); }
  for (const y of [0.9, 1.4]) add(rot(at(new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.035, 5, 24), mat(DARK)), 0, L.h + y, 0), Math.PI / 2));
  let n = 0; for (const line of LIGHT_PATHS) for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], len = Math.hypot(bx - ax, bz - az), k = Math.max(1, Math.round(len / 0.95)), yaw = Math.atan2(bx - ax, bz - az);
    for (let q = 0; q < k; q++, n++) for (const d of [-0.52, 0.52]) { const t = (q + 0.5) / k; add(rot(box(0.98, 0.09, 0.88, [0xb5b1a7, 0xa5a197, 0xbdb8ac][(n + (d > 0 ? 1 : 0)) % 3], ax + (bx - ax) * t + Math.cos(yaw) * d, 0.04, az + (bz - az) * t - Math.sin(yaw) * d), 0, yaw)); }
  }
  const b = bake(g); b.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.cull = 'prop'; } }); root.add(b);
}
