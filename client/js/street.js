// v31: wyposażenie ulic – oznakowanie poziome (osie jezdni, pasy dla pieszych), latarnie, ławki, kosze, hydranty,
// słupki, stojaki, paczkomaty, pojemniki i słupki prowadzące przy szosach (światła, znaki, przystanki i reklamy: roadside.js). Wyłącznie wygląd – miejsca i hitboxy
// dla pieszych: shared/street.js. Co auto rozbija: shared/smash.js, wygląd rozbitych: breakables.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Geo, WHITE, Z4 } from './geo.js';
import { lam } from './materials.js';
import { streetClearance, trafficOf, armAt } from '/shared/traffic.js';
import { streetPropsOf, TREE_BOX } from '/shared/street.js';
import { leafGeo, flowerGeo, leafMaterial } from './shrubs.js';
import { buildRoadside } from './roadside.js';
import { SURF, surfOf, dress, surfaceMaterial } from './surfaces.js';
import { decalUV, decalTexture, WHITE_UV } from './streetDecals.js';

const C = (h) => new THREE.Color(h);
// v52: LOW – ten sam model w wersji z daleka: bez części mniejszych niż 13 cm i z mniejszą liczbą ścianek
let LOW = false;
function coarse(geo) {
  const p = geo.parameters, T = geo.type; if (!p) return geo;
  if (p.openEnded) return geo;
  if (p.round) return new THREE.BoxGeometry(p.width, p.height, p.depth);
  if (T === 'CylinderGeometry') return new THREE.CylinderGeometry(p.radiusTop, p.radiusBottom, p.height, Math.min(5, p.radialSegments));
  if (T === 'ConeGeometry') return new THREE.ConeGeometry(p.radius, p.height, Math.min(5, p.radialSegments));
  if (T === 'SphereGeometry') return new THREE.SphereGeometry(p.radius, 5, 3, p.phiStart, p.phiLength, p.thetaStart, p.thetaLength);
  if (T === 'IcosahedronGeometry') return new THREE.OctahedronGeometry(p.radius, 0);
  if (T === 'TorusGeometry') return new THREE.TorusGeometry(p.radius, p.tube, 3, 8);
  return geo;
}
// v81: każda część ma fakturę (surfaces.js): z koloru albo o.s; o.f – nadruki na ścianach prostopadłościanu { x, y, z } (streetDecals.js), o.wrap – nadruk dookoła walca
function P(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, o = {}) {
  if (LOW) { geo.computeBoundingBox(); const s = geo.boundingBox.getSize(new THREE.Vector3()); if (Math.max(s.x, s.y, s.z) < 0.13) return null; geo = coarse(geo); }
  const c = C(color), seg = geo.parameters?.radialSegments, g = dress(geo, o.s ? SURF[o.s] : surfOf(c)).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
  const n = g.attributes.position.count, a = new Float32Array(n * 3), uv = g.attributes.uv; for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  const old = uv.array.slice(); for (let i = 0; i < n; i++) uv.setXY(i, ...WHITE_UV);
  const print = (from, to, cell) => { const [u0, v0, u1, v1] = decalUV(cell); for (let i = from; i < to; i++) { uv.setXY(i, u0 + (u1 - u0) * old[i * 2], v0 + (v1 - v0) * old[i * 2 + 1]); if (!o.tint) a.set([1, 1, 1], i * 3); g.attributes.surf.array[i] = o.s ? SURF[o.s] : SURF.none; } };
  if (o.cell) print(0, n, o.cell); if (o.wrap) print(0, seg * 6, o.wrap); // ścianka boczna walca jest pierwsza
  for (const [k, cell] of Object.entries(o.f || {})) { const i = { x: 0, X: 1, y: 2, Y: 3, z: 4, Z: 5 }[k]; print(i * 6, i * 6 + 6, cell); } // małe litery: ściany w stronę +X, +Y, +Z
  return g;
}
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d), Cy = (a, b, h, s = 8) => new THREE.CylinderGeometry(a, b, h, s), M = (l) => mergeGeometries(l.filter(Boolean), false);
// prostopadłościan o ściętych krawędziach i nadruk (prostokąt) o środku w punkcie; o.tint – mnoży kolor
const Rb = (w, h, d, r = 0.03) => { const g = new RoundedBoxGeometry(w, h, d, 1, r); g.parameters = { width: w, height: h, depth: d, round: true }; return g; };
const D = (cell, w, h, x, y, z, rx = 0, ry = 0, rz = 0, o = {}) => P(new THREE.PlaneGeometry(w, h), o.color ?? 0xffffff, x, y, z, rx, ry, rz, { cell, ...o });
const ring = (n, r, fn, a0 = 0) => Array.from({ length: n }, (_, k) => { const a = a0 + k / n * Math.PI * 2; return fn(Math.cos(a) * r, Math.sin(a) * r, a); });
const IRON = 0x343a41, STEEL = 0x8b9299, LIT = 0xfff2cf;
// Latarnia (v76: okrągła): słup, gięta rura wysięgnika i spłaszczona kopuła z okrągłym kloszem (przód = +Z)
class ArmCurve extends THREE.Curve { constructor(h, arm) { super(); this.h = h; this.arm = arm; } getPoint(t, o = new THREE.Vector3()) { return o.set(0, this.h - 0.55 + 1.05 * Math.sin(t * Math.PI / 2), this.arm * (1 - Math.cos(t * Math.PI / 2))); } }
export function lampParts(h = 7, arm = 1.9) {
  const y = h + 0.5, z = arm + 0.22, dome = new THREE.SphereGeometry(0.3, 20, 7, 0, Math.PI * 2, 0, Math.PI / 2), lens = new THREE.SphereGeometry(0.235, 18, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  if (LOW) return M([P(Cy(0.055, 0.1, h - 0.5), IRON, 0, h / 2 - 0.25, 0), P(new THREE.TubeGeometry(new ArmCurve(h, arm), 5, 0.045, 5), IRON), P(new THREE.CylinderGeometry(0.16, 0.3, 0.14, 8), IRON, 0, y + 0.02, z), P(Cy(0.235, 0.16, 0.06, 8), LIT, 0, y - 0.08, z)]);
  return M([P(Cy(0.15, 0.19, 0.7, 14), IRON, 0, 0.35, 0), P(Cy(0.115, 0.15, 0.1, 14), IRON, 0, 0.75, 0), P(Cy(0.055, 0.1, h - 0.5, 12), IRON, 0, h / 2 - 0.25, 0), P(Cy(0.075, 0.075, 0.12, 12), IRON, 0, h - 0.56, 0),
    P(new THREE.TubeGeometry(new ArmCurve(h, arm), 14, 0.045, 10), IRON), P(Cy(0.06, 0.06, 0.14, 12), IRON, 0, y, arm - 0.06, Math.PI / 2),
    P(dome.scale(1, 0.5, 1), IRON, 0, y - 0.02, z), P(Cy(0.3, 0.3, 0.05, 20), IRON, 0, y - 0.045, z), P(lens.scale(1, 0.3, 1), LIT, 0, y - 0.07, z)]);
}
function signalParts(arm) {
  const head = (x, y) => [P(B(0.36, 1.02, 0.22), 0x15181b, x, y, 0.16), P(B(0.5, 1.16, 0.02), 0x0d0f11, x, y, 0.05), ...[0.3, 0, -0.3].flatMap((d) => [P(B(0.27, 0.025, 0.17), 0x15181b, x, y + d + 0.135, 0.35), ...[-0.135, 0.135].map((q) => P(B(0.02, 0.16, 0.12), 0x15181b, x + q, y + d + 0.05, 0.32))])];
  return M([P(Cy(0.08, 0.12, 5.9, 8), STEEL, 0, 2.95, 0), P(Cy(0.17, 0.2, 0.35, 8), IRON, 0, 0.17, 0), P(B(arm + 0.2, 0.1, 0.1), STEEL, -arm / 2, 5.75, 0), ...head(0, 2.75), ...head(-arm, 5.35), P(B(0.16, 0.24, 0.1), 0xf2c230, 0, 1.15, 0.12)]);
}
// szafka elektryczna o froncie w z = fz: cokół, korpus z nadrukiem drzwi, daszek ze spadkiem, klamka i tabliczka ostrzegawcza
const cabinet = (x, z, fz, extra = []) => M([P(B(1.06, 0.1, 0.42), 0x98948a, x, 0.05, z, 0, 0, 0, { s: 'concrete' }), P(B(1, 1.12, 0.36), 0xb9bdb8, x, 0.65, z, 0, 0, 0, { f: { z: 'cabinet', x: 'cabinetSide', X: 'cabinetSide' }, s: 'metal' }), P(Rb(1.08, 0.06, 0.46, 0.02), 0xa3a8a2, x, 1.235, z + 0.01, 0.06), P(B(0.035, 0.12, 0.03), 0x33383b, x + 0.07, 0.66, z + fz + 0.012), D('volt', 0.21, 0.21, x - 0.25, 0.9, z + fz + 0.004), ...extra]);
const P2 = (geo, cell, y) => P(geo, 0xffffff, 0, y, 0, 0, 0, 0, { cell, s: 'none' });
const MODELS = {
  lamp: () => lampParts(6.4, 1.7),
  bench: () => M([...[-0.18, 0, 0.18].map((z) => P(Rb(1.7, 0.05, 0.14, 0.012), 0x9a6a3e, 0, 0.45, z)), ...[0.62, 0.8].map((y) => P(Rb(1.7, 0.13, 0.04, 0.012), 0x9a6a3e, 0, y, -0.27 - (y - 0.6) * 0.2, -0.15)), ...[-0.7, 0.7].flatMap((x) => [P(B(0.06, 0.45, 0.44), IRON, x, 0.22, 0, 0, 0, 0, { s: 'metal' }), P(B(0.06, 0.5, 0.06), IRON, x, 0.68, -0.29, -0.15, 0, 0, { s: 'metal' }), P(B(0.12, 0.03, 0.5), IRON, x, 0.015, 0), ...[-0.18, 0, 0.18].map((z) => P(Cy(0.014, 0.014, 0.012, 6), STEEL, x, 0.48, z))])]),
  bin: () => M([P(Cy(0.24, 0.2, 0.75, 16), 0x3d6350, 0, 0.42, 0, 0, 0, 0, { wrap: 'bin', tint: true, s: 'metal' }), P(Cy(0.21, 0.23, 0.05, 16), IRON, 0, 0.025, 0), P(Cy(0.255, 0.275, 0.05, 16), IRON, 0, 0.81, 0), P(Cy(0.17, 0.25, 0.05, 16), IRON, 0, 0.86, 0), P(Cy(0.125, 0.125, 0.012, 14), 0x0c0d0e, 0, 0.887, 0), P(new THREE.TorusGeometry(0.135, 0.014, 6, 16), STEEL, 0, 0.887, 0, 1.57)]),
  hydrant: () => M([ // stopa ze śrubami, korpus z kołnierzami, kopuła, dwie nasady z łańcuszkami i zawór od frontu
    P(Cy(0.185, 0.195, 0.05, 18), 0x8d1d16, 0, 0.025, 0, 0, 0, 0, { s: 'metal' }), ...ring(6, 0.158, (x, z) => P(Cy(0.016, 0.016, 0.03, 6), STEEL, x, 0.062, z)), P(Cy(0.115, 0.135, 0.42, 18), 0xc02a20, 0, 0.26, 0), P(Cy(0.152, 0.152, 0.035, 18), 0xa8241b, 0, 0.17, 0), P(Cy(0.155, 0.155, 0.04, 18), 0xa8241b, 0, 0.49, 0), ...ring(8, 0.137, (x, z) => P(Cy(0.012, 0.012, 0.06, 6), STEEL, x, 0.49, z)),
    P(new THREE.SphereGeometry(0.135, 18, 7, 0, Math.PI * 2, 0, Math.PI / 2), 0xc02a20, 0, 0.51, 0), P(Cy(0.05, 0.06, 0.05, 12), 0xa8241b, 0, 0.655, 0), P(Cy(0.028, 0.032, 0.05, 5), 0xd8b23a, 0, 0.695, 0, 0, 0, 0, { s: 'metal' }), ...ring(4, 0.108, (x, z, a) => P(B(0.05, 0.09, 0.016), 0xa8241b, x, 0.565, z, 0, -a, 0.5)),
    ...[-1, 1].flatMap((s) => [P(Cy(0.062, 0.07, 0.08, 14), 0xa8241b, s * 0.145, 0.4, 0, 0, 0, 1.57), P(Cy(0.075, 0.075, 0.045, 14), 0xc9ced2, s * 0.195, 0.4, 0, 0, 0, 1.57), P(Cy(0.024, 0.028, 0.03, 5), 0xaeb4b9, s * 0.23, 0.4, 0, 0, 0, 1.57), P(new THREE.TorusGeometry(0.055, 0.007, 4, 10, Math.PI), STEEL, s * 0.15, 0.33, 0.05, 0, 0, Math.PI)]),
    P(Cy(0.085, 0.09, 0.07, 16), 0xa8241b, 0, 0.37, 0.13, 1.57), P(Cy(0.092, 0.092, 0.035, 16), 0xc9ced2, 0, 0.37, 0.175, 1.57), P(Cy(0.03, 0.034, 0.03, 5), 0xaeb4b9, 0, 0.37, 0.205, 1.57), D('plate', 0.09, 0.06, 0, 0.232, 0.139, -0.05)]),
  bollard: () => M([P(Cy(0.105, 0.115, 0.06, 14), IRON, 0, 0.03, 0), P(Cy(0.07, 0.08, 0.9, 14), IRON, 0, 0.45, 0, 0, 0, 0, { s: 'metal' }), P(Cy(0.077, 0.077, 0.1, 14), 0xe8e8e8, 0, 0.74, 0, 0, 0, 0, { s: 'plastic' }), P(Cy(0.084, 0.084, 0.025, 14), IRON, 0, 0.85, 0), P(new THREE.SphereGeometry(0.08, 14, 8), IRON, 0, 0.92, 0, 0, 0, 0, { s: 'metal' })]),
  planter: () => M([P(Rb(1.5, 0.44, 0.6, 0.02), 0x9b968b, 0, 0.25, 0, 0, 0, 0, { s: 'concrete' }), P(B(1.36, 0.06, 0.46), 0x7f7b71, 0, 0.03, 0, 0, 0, 0, { s: 'concrete' }), ...[-0.27, 0.27].map((z) => P(Rb(1.56, 0.08, 0.1, 0.015), 0xb3aea2, 0, 0.47, z, 0, 0, 0, { s: 'concrete' })), ...[-0.73, 0.73].map((x) => P(Rb(0.1, 0.08, 0.46, 0.015), 0xb3aea2, x, 0.47, 0, 0, 0, 0, { s: 'concrete' })), P(B(1.36, 0.06, 0.46), 0x4a3726, 0, 0.45, 0, 0, 0, 0, { s: 'concrete' })]),
  // v72: kamienna skrzynia pod drzewem na bruku: cokół, ściany, jaśniejszy wieniec, ziemia
  treeBox: () => { const w = TREE_BOX.w, h = TREE_BOX.h, e = w / 2 - 0.12, ring = (y, t, d, c) => [[0, e, w, d], [0, -e, w, d], [e, 0, d, w - d], [-e, 0, d, w - d]].map(([x, z, a, b]) => P(B(a, t, b), c, x, y, z, 0, 0, 0, { s: 'concrete' })); return M([...ring(0.05, 0.1, 0.24, 0x6f6b63), ...ring(h / 2, h - 0.08, 0.18, 0x9a958c), ...ring(h - 0.05, 0.1, 0.24, 0xbdb8ad), P(B(w - 0.3, 0.05, w - 0.3), 0x4a3726, 0, TREE_BOX.soil, 0, 0, 0, 0, { s: 'concrete' })]); },
  // sygnalizator: słup z głowicą i wysięgnik z drugą głowicą nad pasem (soczewki: roadside.js), przód = +Z, jezdnia po stronie −X
  signal: () => signalParts(3.35), signalHw: () => signalParts(4.9),
  post: () => M([P(Cy(0.035, 0.035, 3, 6), STEEL, 0, 1.5, 0)]),
  boardPosts: () => M([...[-1.2, 1.2].map((x) => P(Cy(0.05, 0.05, 3.4, 6), STEEL, x, 1.7, 0)), P(B(3.36, 1.3, 0.05), 0x8b9299, 0, 2.75, 0.05)]),
  billboard: () => M([...[-2.6, 2.6].map((x) => P(B(0.26, 4.3, 0.26), IRON, x, 2.15, 0)), P(B(8.1, 3.5, 0.34), 0x23282e, 0, 5.6, 0), P(B(8.3, 0.12, 0.9), STEEL, 0, 3.8, 0), ...[-2.6, 0, 2.6].flatMap((x) => [1, -1].flatMap((k) => [P(B(0.05, 0.05, 0.9), IRON, x, 3.8, k * 0.75), P(B(0.4, 0.1, 0.16), LIT, x, 3.86, k * 1.2)]))]),
  roofBoard: () => M([P(B(8.1, 3.5, 0.34), 0x23282e, 0, 3.05, 0), ...[-3.2, -1.1, 1.1, 3.2].flatMap((x) => [P(B(0.12, 1.5, 0.12), IRON, x, 0.7, 0), P(B(0.09, 3.9, 0.09), IRON, x, 1.7, -0.95, 0.5)])]),
  // przystanek: szklana wiata, dach, ławka, gablota z plakatem po prawej (+X)
  stop: () => M([...[-1.65, 0, 1.65].flatMap((x) => [P(B(0.08, 2.45, 0.08), IRON, x, 1.22, -0.6, 0, 0, 0, { s: 'metal' }), P(B(0.2, 0.02, 0.2), STEEL, x, 0.01, -0.6)]), P(B(3.7, 0.1, 1.6), IRON, 0, 2.5, 0, 0, 0, 0, { s: 'metal' }), P(B(3.5, 0.05, 1.45), 0xc9ced3, 0, 2.57, 0), ...[-1.4, -0.7, 0, 0.7, 1.4].map((x) => P(B(0.05, 0.035, 1.45), 0xaab1b7, x, 2.61, 0)), P(B(3.7, 0.22, 0.05), 0x0b57a4, 0, 2.5, 0.81, 0, 0, 0, { f: { z: 'fascia' } }),
    ...[0.52, 2.28].flatMap((y) => [...[-0.83, 0.83].map((x) => P(B(1.58, 0.05, 0.05), IRON, x, y, -0.6)), P(B(0.05, 0.05, 1.0), IRON, -1.65, y, -0.1)]), P(B(0.05, 1.8, 0.05), IRON, -1.65, 1.4, 0.39), ...[-1.1, 1.1].map((x) => P(B(0.5, 0.03, 0.12), LIT, x, 2.44, 0.1, 0, 0, 0, { s: 'none' })),
    ...[-0.13, 0, 0.13].map((z) => P(Rb(2.3, 0.05, 0.11, 0.012), 0x9a6a3e, -0.3, 0.47, -0.32 + z)), ...[0.77, 0.93].map((y) => P(Rb(2.3, 0.13, 0.04, 0.012), 0x9a6a3e, -0.3, y, -0.52)), ...[-1.2, 0.6].flatMap((x) => [P(B(0.06, 0.46, 0.32), IRON, x, 0.23, -0.32, 0, 0, 0, { s: 'metal' }), P(B(0.05, 0.6, 0.03), IRON, x, 0.72, -0.55)]),
    P(B(0.12, 2.1, 1.2), IRON, 1.68, 1.25, 0, 0, 0, 0, { s: 'metal' }), P(B(0.16, 0.2, 1.1), 0x4b5158, 1.68, 0.1, 0), P(B(0.44, 0.6, 0.04), IRON, 0.95, 1.6, -0.555, 0, 0, 0, { f: { z: 'timetable' } })]),
  citylight: () => M([P(Rb(1.34, 1.95, 0.16, 0.03), IRON, 0, 1.55, 0, 0, 0, 0, { s: 'metal' }), P(B(0.5, 0.6, 0.12), 0x4b5158, 0, 0.3, 0, 0, 0, 0, { f: { z: 'hatch', Z: 'hatch' }, tint: true, s: 'metal' }), P(Rb(0.9, 0.05, 0.4, 0.015), IRON, 0, 0.03, 0, 0, 0, 0, { s: 'metal' }), ...[-0.38, 0.38].flatMap((x) => [-0.14, 0.14].map((z) => P(Cy(0.02, 0.02, 0.02, 6), STEEL, x, 0.062, z)))]),
  column: () => M([P(Cy(0.62, 0.66, 0.4, 24), 0x7d766a, 0, 0.2, 0, 0, 0, 0, { s: 'concrete' }), P(Cy(0.59, 0.62, 0.06, 24), 0x9a9487, 0, 0.42, 0, 0, 0, 0, { s: 'concrete' }), P(Cy(0.56, 0.56, 2.3, 24), 0xd8d2c2, 0, 1.5, 0, 0, 0, 0, { s: 'concrete' }), P(Cy(0.68, 0.68, 0.1, 24), 0x33513f, 0, 2.7, 0), P(Cy(0.6, 0.66, 0.06, 24), 0x26402f, 0, 2.62, 0), P(new THREE.ConeGeometry(0.66, 0.5, 24), 0x33513f, 0, 3, 0), P(new THREE.SphereGeometry(0.07, 12, 8), 0xc79a3a, 0, 3.27, 0, 0, 0, 0, { s: 'metal' }),
    ...Array.from({ length: 10 }, (_, k) => { const q = new THREE.CylinderGeometry(0.566, 0.566, k % 2 ? 0.92 : 0.86, LOW ? 2 : 5, 1, true, k * 0.6283 - 0.27, 0.54); return k % 2 ? [P2(q, 'post' + (k % 5), 1.02 + (k % 3) * 0.05)] : [P2(q, 'post' + ((k + 2) % 5), 2.03 - (k % 3) * 0.03)]; }).flat()]),
  recycle: () => M(['plastic', 'paper', 'glass'].flatMap((cell, k) => { const c = [0xeab91f, 0x1f6fb5, 0x2f8f4e][k], x = (k - 1) * 1.25; return [P(Rb(1.05, 1.05, 0.85, 0.05), c, x, 0.62, 0, 0, 0, 0, { s: 'plastic' }), D(cell, 0.95, 0.95, x, 0.62, 0.429), ...[-1, 1].map((d) => D('lid', 0.72, 0.9, x + d * 0.529, 0.62, 0, 0, d * Math.PI / 2, 0, { color: c, tint: true, s: 'plastic' })),
    P(Rb(1.13, 0.13, 0.93, 0.04), 0x343a40, x, 1.195, 0, 0, 0, 0, { s: 'plastic' }), D('lid', 0.98, 0.78, x, 1.263, 0, -Math.PI / 2, 0, 0, { color: 0x4a5158, tint: true, s: 'plastic' }), P(B(0.34, 0.03, 0.05), 0x15181b, x, 1.17, 0.48), ...[-0.42, 0.42].map((d) => P(Cy(0.03, 0.03, 0.14, 8), STEEL, x + d, 1.13, -0.46, 0, 0, 1.57)), ...[-0.42, 0.42].flatMap((d) => [-0.3, 0.3].flatMap((z) => [P(Cy(0.09, 0.09, 0.06, 14), 0x15181b, x + d, 0.09, z, 0, 0, 1.57), P(Cy(0.04, 0.04, 0.066, 10), STEEL, x + d, 0.09, z, 0, 0, 1.57)]))]; })),
  wheelie: () => M([[-0.36, 0x3b6350], [0.36, 0x4b525a]].flatMap(([x, c]) => [P(Rb(0.56, 0.9, 0.6, 0.04), c, x, 0.55, 0, 0, 0, 0, { s: 'plastic' }), D('wheelie', 0.49, 0.82, x, 0.55, 0.304, 0, 0, 0, { color: c, tint: true, s: 'plastic' }), D('tag', 0.25, 0.12, x, 0.52, 0.308), P(Rb(0.6, 0.08, 0.68, 0.025), c, x, 1.04, 0.02, 0, 0, 0, { s: 'plastic' }), D('lid', 0.5, 0.56, x, 1.084, 0.02, -Math.PI / 2, 0, 0, { color: c, tint: true, s: 'plastic' }), P(Cy(0.022, 0.022, 0.46, 8), 0x15181b, x, 0.98, -0.37, 0, 0, 1.57), ...[-0.2, 0.2].map((d) => P(B(0.04, 0.05, 0.1), 0x15181b, x + d, 0.97, -0.33)), ...[-0.25, 0.25].flatMap((d) => [P(Cy(0.1, 0.1, 0.06, 16), 0x15181b, x + d, 0.1, -0.24, 0, 0, 1.57), P(Cy(0.045, 0.045, 0.066, 10), STEEL, x + d, 0.1, -0.24, 0, 0, 1.57)])])),
  parcel: () => M([P(B(3, 2.1, 0.62), 0xf2b61f, 0, 1.1, 0, 0, 0, 0, { f: { z: 'parcel', x: 'parcelSide', X: 'parcelSide' }, s: 'none' }), P(B(3.04, 0.08, 0.66), 0x4a4f54, 0, 0.04, 0, 0, 0, 0, { s: 'concrete' }), P(Rb(3.1, 0.12, 0.9, 0.025), 0x343a41, 0, 2.22, 0.1, 0, 0, 0, { s: 'metal' }), ...[-1, 0, 1].map((x) => P(B(0.6, 0.02, 0.1), LIT, x, 2.153, 0.42, 0, 0, 0, { s: 'none' })), P(B(0.68, 0.04, 0.09), 0x343a41, 0, 1.872, 0.345), ...[-0.345, 0.345].map((x) => P(B(0.03, 2.0, 0.03), 0x343a41, x, 1.12, 0.318)), P(B(0.56, 0.05, 0.1), 0x59616a, 0, 0.84, 0.35)]),
  bikes: () => M([...[-0.8, 0, 0.8].flatMap((x) => [P(B(0.05, 0.8, 0.05), STEEL, x, 0.4, -0.3), P(B(0.05, 0.8, 0.05), STEEL, x, 0.4, 0.3), P(B(0.05, 0.05, 0.65), STEEL, x, 0.8, 0)]), ...[[-0.62, 0xc0392b], [0.18, 0x1f6fb5]].flatMap(([x, c]) => [...[-0.52, 0.52].map((z) => P(new THREE.TorusGeometry(0.32, 0.025, 5, 18), 0x15181b, x, 0.34, z, 0, 1.57)), P(B(0.035, 0.035, 0.62), c, x, 0.8, 0.02), P(B(0.035, 0.6, 0.035), c, x, 0.6, -0.2, -0.25), P(B(0.035, 0.7, 0.035), c, x, 0.62, 0.08, 0.62), P(B(0.035, 0.7, 0.035), c, x, 0.64, 0.42, -0.25), P(B(0.12, 0.05, 0.24), 0x15181b, x, 0.93, -0.3), P(B(0.5, 0.035, 0.035), 0x15181b, x, 0.99, 0.33)])]),
  cabinet: () => cabinet(0, 0, 0.18),
  delineator: () => M([P(Rb(0.12, 0.95, 0.09, 0.02), 0xf2f2ee, 0, 0.47, 0, 0, 0, 0, { s: 'plastic' }), P(B(0.125, 0.2, 0.095), 0x1b1b1b, 0, 0.78, 0, 0, 0, 0, { s: 'plastic' }), P(B(0.07, 0.13, 0.1), 0xd9391f, 0, 0.78, 0, 0, 0, 0, { f: { z: 'reflector', Z: 'reflector' } })]),
};

// v45: elementy przy latarniach. Pierwsza grupa wisi na słupie (przód = +Z, oś słupa w zerze), druga stoi obok niego na poboczu
// (ulica po stronie +Z, więc wszystko jest z boku albo z tyłu). Hitboxy: shared/street.js.
const tuft = (x, z, k = 1) => [0, 1, 2, 3, 4].map((i) => P(new THREE.ConeGeometry(0.035 * k, (0.35 + (i % 3) * 0.12) * k, 4), [0x6f8f3f, 0x86a04c, 0x5c7d35][i % 3], x + Math.cos(i * 2.4) * 0.11 * k, 0.18 * k, z + Math.sin(i * 2.4) * 0.11 * k, Math.sin(i * 3) * 0.3, 0, Math.cos(i * 3) * 0.3));
const basket = (x) => [P(B(0.6, 0.04, 0.04), IRON, x / 2, 3.35, 0), P(new THREE.SphereGeometry(0.27, 7, 3, 0, 6.3, 1.5, 1.6), 0x6b4a30, x, 2.98, 0, 0, 0, 0, { s: 'wood' })];
const banner = (c) => M([P(Cy(0.02, 0.02, 0.84, 8), IRON, 0.42, 4.85, 0, 0, 0, 1.57), P(Cy(0.02, 0.02, 0.84, 8), IRON, 0.42, 3.35, 0, 0, 0, 1.57), ...[4.85, 3.35].map((y) => P(new THREE.SphereGeometry(0.035, 10, 6), 0xc79a3a, 0.85, y, 0, 0, 0, 0, { s: 'metal' })), P(B(0.66, 1.46, 0.02), c, 0.46, 4.1, 0, 0, 0, 0, { f: { z: 'cloth', Z: 'cloth' }, tint: true }), ...[1, -1].map((k) => D('crest', 0.4, 0.4, 0.46, 4.12, k * 0.016, 0, k > 0 ? 0 : Math.PI))]);
const notice = (y, a, k, w = 0.24, h = 0.32) => { const r = 0.112; return [P(B(w, h, 0.01), 0xf5f2e8, Math.sin(a) * r, y, Math.cos(a) * r, 0, a, 0, { f: { z: 'note' + k }, s: 'none' })]; };
Object.assign(MODELS, {
  poleBaskets: () => M([...basket(0.5), ...basket(-0.5)]), poleBannerR: () => banner(0xb3261e), poleBannerB: () => banner(0x1f5fa8), poleBannerG: () => banner(0x2f7a45),
  poleNotices: () => M([...notice(1.55, 0.2, 0), ...notice(1.2, 0.9, 1), ...notice(1.62, 1.9, 3, 0.2, 0.26), ...notice(1.3, -1.2, 2), ...notice(1.68, -2.3, 0, 0.2, 0.28), P(Cy(0.1, 0.1, 0.03, 8), STEEL, 0, 1.86, 0)]),
  poleBin: () => M([P(Cy(0.19, 0.16, 0.55, 14), 0x3f7a52, 0.3, 0.95, 0, 0, 0, 0, { wrap: 'bin', tint: true, s: 'metal' }), P(Cy(0.17, 0.21, 0.06, 14), IRON, 0.3, 1.25, 0), P(Cy(0.1, 0.1, 0.012, 12), 0x0c0d0e, 0.3, 1.284, 0), P(B(0.16, 0.06, 0.06), IRON, 0.12, 1.05, 0), P(B(0.16, 0.04, 0.06), IRON, 0.12, 0.8, 0)]),
  poleFlowers: () => M([P(Cy(0.55, 0.6, 0.34, 12), 0x9a958c, 0, 0.17, 0), P(Cy(0.48, 0.48, 0.05, 12), 0x4a3726, 0, 0.34, 0, 0, 0, 0, { s: 'concrete' })]),
  roadFoot: () => M([P(B(0.62, 0.3, 0.62), 0xa5a197, 0, 0.02, 0), P(B(0.15, 0.36, 0.02), 0x59616a, 0, 0.98, 0.09, 0, 0, 0, { f: { z: 'hatch' }, tint: true, s: 'metal' }), ...tuft(0.45, 0.2), ...tuft(-0.42, -0.3, 1.2), ...tuft(0.2, -0.5)]),
  roadBench: () => M([...[-0.18, 0, 0.18].map((z) => P(Rb(1.7, 0.05, 0.14, 0.012), 0x9a6a3e, 1.7, 0.45, z - 0.5)), ...[0.62, 0.8].map((y) => P(B(1.7, 0.13, 0.04), 0x8a5a34, 1.7, y, -0.78)), ...[1, 2.4].flatMap((x) => [P(B(0.07, 0.9, 0.07), IRON, x, 0.42, -0.76), P(B(0.07, 0.45, 0.07), IRON, x, 0.2, -0.32)]), P(B(2.3, 0.05, 1.2), 0xa5a197, 1.7, 0.02, -0.5), P(Cy(0.22, 0.18, 0.7, 16), 0x3d6350, 3.05, 0.35, -0.5, 0, 0, 0, { wrap: 'bin', tint: true, s: 'metal' }), P(Cy(0.24, 0.24, 0.06, 16), IRON, 3.05, 0.73, -0.5), ...tuft(0.6, -1.1, 1.2), ...tuft(3.4, -0.9)]),
  roadBushes: () => M(tuft(-0.6, -1.3, 1.4)),
  // przydrożna kapliczka: murowany słup z wnęką, daszek z krzyżem, kwiaty i płotek
  roadShrine: () => M([P(B(0.95, 0.3, 0.95), 0x9a958c, 2, 0.15, -1), P(B(0.7, 1.5, 0.7), 0xf1ece0, 2, 1.0, -1, 0, 0, 0, { s: 'concrete' }), P(B(0.42, 0.62, 0.03), 0x2b4a66, 2, 1.32, -0.64, 0, 0, 0, { f: { z: 'shrine' } }), P(Cy(0.05, 0.12, 0.42, 8), 0x7fb2d9, 2, 1.26, -0.6), P(new THREE.SphereGeometry(0.06, 8, 6), 0xf1c7a5, 2, 1.52, -0.6), P(B(0.86, 0.08, 0.86), 0xd8d2c2, 2, 1.78, -1), P(new THREE.ConeGeometry(0.66, 0.5, 4), 0x9c3b27, 2, 2.07, -1, 0, 0.785), P(B(0.05, 0.48, 0.05), IRON, 2, 2.5, -1), P(B(0.28, 0.05, 0.05), IRON, 2, 2.58, -1), ...[-0.3, 0, 0.3].flatMap((x, i) => [P(Cy(0.07, 0.05, 0.16, 8), 0xb5533a, 2 + x, 0.38, -0.6), P(new THREE.OctahedronGeometry(0.11, 0), [0xd9485f, 0xf2efe6, 0xf0c23c][i], 2 + x, 0.53, -0.6)]), ...[1.1, 1.4, 2.6, 2.9].map((x) => P(B(0.07, 0.6, 0.04), 0xf2f2ee, x, 0.3, -0.35)), ...[1.25, 2.75].map((x) => P(B(0.45, 0.05, 0.04), 0xf2f2ee, x, 0.42, -0.36)), ...tuft(0.8, -1)]),
  roadCabinet: () => cabinet(1.3, -0.5, 0.18, [P(Cy(0.035, 0.035, 1.6, 8), IRON, 0.62, 0.7, -0.5), P(B(0.6, 0.05, 0.05), IRON, 0.35, 1.45, -0.3, 0, 0.7), ...tuft(1.95, -0.5, 1.3), ...tuft(0.4, -0.8)]),
  // roboty przy słupie: pachołki, zapora, hałda ziemi, łopata
  roadWorks: () => M([...[[1, -0.2], [1.9, -0.1], [-1, -0.3]].flatMap(([x, z]) => [P(B(0.36, 0.04, 0.36), 0x15181b, x, 0.03, z), P(Cy(0.03, 0.14, 0.58, 10), 0xe8622c, x, 0.33, z), P(Cy(0.075, 0.1, 0.12, 10), 0xf2f2ee, x, 0.38, z)]), ...[0.9, 2.3].map((x) => P(B(0.06, 1, 0.3), STEEL, x, 0.5, -0.7)), P(B(1.72, 0.3, 0.05), 0xf2f2ee, 1.6, 0.85, -0.7, 0, 0, 0, { f: { z: 'barrier', Z: 'barrier' } }), P(new THREE.IcosahedronGeometry(0.75, 1), 0x7a5b3f, 1.6, 0.05, -1.7, 0, 0, 0, { s: 'concrete' }), P(new THREE.IcosahedronGeometry(0.42, 1), 0x866548, 2.3, 0.02, -1.5, 0, 0, 0, { s: 'concrete' }), P(Cy(0.025, 0.025, 1.3, 6), 0x8a5a34, 1.6, 0.95, -1.6, 0.35), P(B(0.24, 0.3, 0.03), STEEL, 1.6, 0.42, -1.78, 0.35)]),
  // postój: głaz z kamieniem kilometrowym i zostawiony rower
  roadStone: () => M([P(B(0.36, 0.75, 0.22), 0xe8e5db, 1.0, 0.36, -0.2, 0, 0, 0, { f: { z: 'stone', Z: 'stone' }, s: 'concrete' }), ...[[1.9, -0.9, 0.42], [2.5, -0.6, 0.27], [-0.9, -0.8, 0.34]].map(([x, z, r]) => P(new THREE.IcosahedronGeometry(r, 0), 0x8d8a84, x, r * 0.35, z, r * 3, r * 9)), ...tuft(1.5, -0.5, 1.3), ...tuft(2.2, -1.2), ...tuft(-0.5, -0.9, 1.2)]),
  roadBike: () => M([...[-0.52, 0.52].map((x) => P(new THREE.TorusGeometry(0.33, 0.025, 5, 18), 0x15181b, x, 0.34, -0.22, -0.2)), P(B(0.62, 0.035, 0.035), 0xc0392b, 0.02, 0.78, -0.13), P(B(0.035, 0.6, 0.035), 0xc0392b, -0.22, 0.6, -0.17, -0.2, 0, 0.25), P(B(0.035, 0.72, 0.035), 0xc0392b, 0.08, 0.58, -0.17, -0.2, 0, -0.62), P(B(0.035, 0.7, 0.035), 0xc0392b, 0.42, 0.64, -0.16, -0.2, 0, 0.25), P(B(0.24, 0.05, 0.12), 0x15181b, -0.3, 0.92, -0.1), P(B(0.035, 0.035, 0.5), 0x15181b, 0.33, 0.98, -0.1), ...tuft(0.9, -0.5, 1.2), ...tuft(-0.9, -0.4)]),
});

// v64: rośliny z liśćmi jak na drzewach (shrubs.js) – osobna siatka obok donicy, kosza i słupa; low – wersja z daleka.
const PETAL = [0xd9485f, 0xf0c23c, 0xf2efe6, 0xb75bd0];
const LEAFY = {
  planter: (low) => [[-0.42, 0.27, 0x5f8a3c], [0.36, 0.31, 0x4f7a34]].flatMap(([x, r, c], i) => leafGeo(r, c, x, 0.7, 0, { seed: i + 1, low })).concat([[-0.6, 0.16], [-0.32, -0.2], [-0.02, 0.13], [0.2, -0.2], [0.6, 0.17]].flatMap(([x, z], i) => flowerGeo(0.075, PETAL[i % 3], x, i === 2 ? 0.72 : 0.8, z, { seed: i, low }))),
  poleBaskets: (low) => [0.5, -0.5].flatMap((x) => leafGeo(0.27, 0x55803a, x, 3.08, 0, { sy: 0.7, seed: x + 2, low }).concat([0, 1, 2, 3].flatMap((i) => flowerGeo(0.075, PETAL[(i + (x > 0)) % 4], x + Math.cos(i * 1.7) * 0.22, 3.2, Math.sin(i * 1.7) * 0.22, { seed: i, low })))),
  poleFlowers: (low) => [0, 1, 2].flatMap((i) => leafGeo(0.2, 0x55803a, Math.cos(i * 2.1) * 0.33, 0.45, Math.sin(i * 2.1) * 0.33, { sy: 0.8, seed: i + 3, low })).concat([0, 1, 2, 3, 4].flatMap((i) => flowerGeo(0.07, PETAL[i % 3], Math.cos(i * 1.26 + 0.6) * 0.37, 0.56, Math.sin(i * 1.26 + 0.6) * 0.37, { seed: i, low }))),
  roadBushes: (low) => [[1.45, -0.8, 0.62, 0x5c7a3c], [-1.2, -0.8, 0.5, 0x6b8a48], [0.45, -1.5, 0.4, 0x4f6d33]].flatMap(([x, z, r, c], i) => leafGeo(r, c, x, r * 0.72, z, { seed: i + 5, low }).concat([0, 1, 2].flatMap((k) => flowerGeo(0.07, [0xf2efe6, 0xe58aa8][i % 2], x + Math.cos(k * 2.1 + i) * r * 0.75, r * 1.2, z + Math.sin(k * 2.1 + i) * r * 0.75, { seed: k, low })))),
};

// v81: szyby wiaty – przezroczyste, w osobnej siatce
let GLASS = null; const glassMaterial = () => (GLASS ||= Object.assign(new THREE.MeshLambertMaterial({ vertexColors: true, map: decalTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide }), { userData: { glass: true } }));
const PANES = { stop: () => [...[-0.83, 0.83].map((x) => D('pane', 1.56, 1.72, x, 1.4, -0.6)), D('pane', 0.96, 1.72, -1.65, 1.4, -0.1, 0, Math.PI / 2)] };

export function buildStreets(root, map) {
  const { put: placed, ads, ids: smashIds } = streetPropsOf(map), put = Object.fromEntries(Object.entries(placed).map(([k, a]) => [k, a.slice()])), ids = Object.fromEntries(Object.entries(smashIds).map(([k, a]) => [k, a.slice()])); const add = (k, x, y, z, yaw = 0, id = null) => { (put[k] ||= []).push(x, y, z, yaw); if (id != null) (ids[k] ||= []).push(id); };
  // v90: oś jezdni, pasy i linie zatrzymania wzdłuż ulic pod dowolnym kątem. Skrzyżowanie to węzeł z trzema i więcej ulicami;
  // na zakręcie ulicy oś biegnie dalej, bez pasów.
  const marks = new Geo(), W = C(0xe6e4dc), T = trafficOf(map), { nearHwy } = streetClearance(map);
  for (const e of T.edges) {
    if (!e.street) continue;
    const y = map.towns[e.town].plateau + 0.055, nx = -e.dz, nz = e.dx, at = (d, o) => [e.a.x + e.dx * d + nx * o, y, e.a.z + e.dz * d + nz * o];
    const bar = (d0, d1, o0, o1) => marks.quad(at(d0, o0), at(d1, o0), at(d1, o1), at(d0, o1), [0, 1, 0], Z4, W), clear = (d) => { const [x, , z] = at(d, 0); return !nearHwy(x, z); };
    const ends = [e.a, e.b].map((n) => { const arm = armAt(n, e); return n.arms.length >= 3 ? { zebra: Math.max(6.7, arm.T - 2.4) } : { zebra: 0 }; }), room = e.len - ends[0].zebra - ends[1].zebra;
    const from = ends[0].zebra ? ends[0].zebra + 5.4 : 0, to = e.len - (ends[1].zebra ? ends[1].zebra + 5.4 : 0);
    for (let d = from; d < to - 1.5; d += 6) if (clear(d + 1.5)) bar(d, Math.min(d + 3, to), 0.07, -0.07);
    ends.forEach(({ zebra }, k) => {
      if (!zebra || room < 14) return;
      const D = (d) => (k ? e.len - d : d), strip = (a, b, o0, o1) => { const [p, q] = [D(a), D(b)].sort((u, v) => u - v); bar(p, q, o1, o0); }; if (!clear(D(zebra + 1.5))) return;
      for (let o = -4.9; o < 4.9; o += 1.05) strip(zebra, zebra + 3, o, o + 0.52);
      strip(zebra + 3.9, zebra + 4.25, ...(k ? [0.2, 5.1] : [-5.1, -0.2])); // linia zatrzymania na pasie dojeżdżających
    });
  }
  buildRoadside(root, map, add, ads);
  if (!marks.empty) { const mm = new THREE.Mesh(marks.build(), lam({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })); mm.receiveShadow = true; mm.userData.noAO = true; root.add(mm); }
  MODELS.roadLamp = () => lampParts(7.6, 2.2);
  const mtl = surfaceMaterial({ map: decalTexture(), ground: true }), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
  for (const [k, a, extra, em] of Object.entries(put).flatMap(([k, a]) => [[k, a], ...(LEAFY[k] ? [[k, a, LEAFY[k], leafMaterial()]] : []), ...(PANES[k] ? [[k, a, PANES[k], glassMaterial()]] : [])])) {
    const glass = em && em === GLASS; LOW = true; const far = extra ? M(extra(true)) : MODELS[k](); LOW = false;
    const im = new THREE.InstancedMesh(extra ? M(extra(false)) : MODELS[k](), em || mtl, a.length / 4); im.userData.far = far; im.userData.farShadow = !glass && /lamp|signal|stop|column|parcel|billboard/i.test(k);
    for (let i = 0; i < a.length / 4; i++) im.setMatrixAt(i, m4.compose(v.set(a[i * 4], a[i * 4 + 1], a[i * 4 + 2]), q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, a[i * 4 + 3]), one));
    if (glass) { im.userData.noAO = true; im.renderOrder = 1; } im.name = 'street:' + k; im.castShadow = !glass && !/^pole(Not|Flo|Bin)|^roadFoot/.test(k); im.receiveShadow = true; im.userData.cull = /board|treeBox/i.test(k) ? 'prop' : 'detail'; if (ids[k]) im.userData.ids = ids[k]; im.computeBoundingSphere(); root.add(im);
  }
  void WHITE;
}
