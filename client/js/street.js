// v31: wyposażenie ulic – oznakowanie poziome (osie jezdni, pasy dla pieszych), latarnie, ławki, kosze, hydranty,
// słupki, stojaki, paczkomaty, pojemniki i słupki prowadzące przy szosach (światła, znaki, przystanki i reklamy: roadside.js). Wyłącznie wygląd: rekwizyty stoją na
// skraju chodnika i nie mają kolizji (tak jak dotychczasowe latarnie); auta przewracają tylko znaki i sygnalizatory (breakables.js).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { heightAt } from '/shared/map.js';
import { Geo, WHITE, Z4, hb } from './geo.js';
import { lam } from './materials.js';
import { streetClearance, trafficOf } from '/shared/traffic.js';
import { buildRoadside } from './roadside.js';
import { roadsideOf } from '/shared/roadside.js';

const C = (h) => new THREE.Color(h);
function P(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = (geo.index ? geo.toNonIndexed() : geo).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)); g.deleteAttribute('uv');
  const c = C(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d), Cy = (a, b, h, s = 8) => new THREE.CylinderGeometry(a, b, h, s), M = (l) => mergeGeometries(l, false);
const IRON = 0x2b3036, STEEL = 0x8b9299, LIT = 0xfff2cf;
// Latarnia: smukły słup z wysięgnikiem i oprawą LED (przód = +Z)
export function lampParts(h = 7, arm = 1.9) {
  const l = [P(Cy(0.15, 0.19, 0.7), IRON, 0, 0.35, 0), P(Cy(0.055, 0.1, h), IRON, 0, h / 2, 0)];
  for (let k = 0; k < 4; k++) { const a = k / 4, b = (k + 1) / 4, y = (t) => h + Math.sin(t * 1.35) * 0.5, z = (t) => t * arm; const len = Math.hypot(z(b) - z(a), y(b) - y(a)); l.push(P(B(0.075, 0.075, len + 0.03), IRON, 0, (y(a) + y(b)) / 2, (z(a) + z(b)) / 2, -Math.atan2(y(b) - y(a), z(b) - z(a)))); }
  l.push(P(B(0.3, 0.09, 0.8), IRON, 0, h + 0.5, arm + 0.25), P(B(0.24, 0.03, 0.66), LIT, 0, h + 0.445, arm + 0.25)); return M(l);
}
function signalParts(arm) {
  const head = (x, y) => [P(B(0.36, 1.02, 0.22), 0x15181b, x, y, 0.16), P(B(0.5, 1.16, 0.02), 0x0d0f11, x, y, 0.05), ...[0.3, 0, -0.3].flatMap((d) => [P(B(0.27, 0.025, 0.17), 0x15181b, x, y + d + 0.135, 0.35), ...[-0.135, 0.135].map((q) => P(B(0.02, 0.16, 0.12), 0x15181b, x + q, y + d + 0.05, 0.32))])];
  return M([P(Cy(0.08, 0.12, 5.9, 8), STEEL, 0, 2.95, 0), P(Cy(0.17, 0.2, 0.35, 8), IRON, 0, 0.17, 0), P(B(arm + 0.2, 0.1, 0.1), STEEL, -arm / 2, 5.75, 0), ...head(0, 2.75), ...head(-arm, 5.35), P(B(0.16, 0.24, 0.1), 0xf2c230, 0, 1.15, 0.12)]);
}
const MODELS = {
  lamp: () => lampParts(6.4, 1.7),
  bench: () => M([...[-0.18, 0, 0.18].map((z) => P(B(1.7, 0.05, 0.14), 0x8a5a34, 0, 0.45, z)), ...[0.62, 0.8].map((y) => P(B(1.7, 0.13, 0.04), 0x8a5a34, 0, y, -0.27 - (y - 0.6) * 0.2, -0.15)), ...[-0.7, 0.7].flatMap((x) => [P(B(0.06, 0.45, 0.44), IRON, x, 0.22, 0), P(B(0.06, 0.5, 0.06), IRON, x, 0.68, -0.29, -0.15)])]),
  bin: () => M([P(Cy(0.24, 0.2, 0.75, 10), 0x2f4a3d, 0, 0.42, 0), P(Cy(0.27, 0.27, 0.08, 10), IRON, 0, 0.83, 0), P(Cy(0.12, 0.12, 0.05, 8), 0x111111, 0, 0.88, 0)]),
  hydrant: () => M([P(Cy(0.13, 0.15, 0.6, 9), 0xb3261e, 0, 0.3, 0), P(new THREE.SphereGeometry(0.14, 9, 5, 0, 6.3, 0, 1.6), 0xb3261e, 0, 0.6, 0), P(Cy(0.06, 0.06, 0.42, 7), 0xd9d9d9, 0, 0.42, 0, 0, 0, 1.57), P(Cy(0.18, 0.18, 0.06, 9), 0x7d1a14, 0, 0.03, 0)]),
  bollard: () => M([P(Cy(0.07, 0.08, 0.9, 8), IRON, 0, 0.45, 0), P(Cy(0.075, 0.075, 0.1, 8), 0xe8e8e8, 0, 0.74, 0), P(new THREE.SphereGeometry(0.08, 8, 5), IRON, 0, 0.92, 0)]),
  planter: () => M([P(B(1.5, 0.5, 0.6), 0x8f8a80, 0, 0.25, 0), P(B(1.36, 0.06, 0.46), 0x3b2b1e, 0, 0.5, 0), ...[-0.5, -0.17, 0.17, 0.5].map((x, i) => P(new THREE.IcosahedronGeometry(0.24, 1), [0x4f7a34, 0x5f8a3c, 0x46702f, 0x5a8238][i], x, 0.66, 0)), ...[-0.55, -0.3, 0, 0.28, 0.52].map((x, i) => P(new THREE.IcosahedronGeometry(0.07, 0), [0xd9485f, 0xf0c23c, 0xd9485f, 0xf2efe6, 0xf0c23c][i], x, 0.88, (i % 2) * 0.16 - 0.08))]),
  // sygnalizator: słup z głowicą i wysięgnik z drugą głowicą nad pasem (soczewki: roadside.js), przód = +Z, jezdnia po stronie −X
  signal: () => signalParts(3.35), signalHw: () => signalParts(4.9),
  post: () => M([P(Cy(0.035, 0.035, 3, 6), STEEL, 0, 1.5, 0)]),
  boardPosts: () => M([...[-1.2, 1.2].map((x) => P(Cy(0.05, 0.05, 3.4, 6), STEEL, x, 1.7, 0)), P(B(3.36, 1.3, 0.05), 0x8b9299, 0, 2.75, 0.05)]),
  billboard: () => M([...[-2.6, 2.6].map((x) => P(B(0.26, 4.3, 0.26), IRON, x, 2.15, 0)), P(B(8.1, 3.5, 0.34), 0x23282e, 0, 5.6, 0), P(B(8.3, 0.12, 0.9), STEEL, 0, 3.8, 0), ...[-2.6, 0, 2.6].flatMap((x) => [1, -1].flatMap((k) => [P(B(0.05, 0.05, 0.9), IRON, x, 3.8, k * 0.75), P(B(0.4, 0.1, 0.16), LIT, x, 3.86, k * 1.2)]))]),
  roofBoard: () => M([P(B(8.1, 3.5, 0.34), 0x23282e, 0, 3.05, 0), ...[-3.2, -1.1, 1.1, 3.2].flatMap((x) => [P(B(0.12, 1.5, 0.12), IRON, x, 0.7, 0), P(B(0.09, 3.9, 0.09), IRON, x, 1.7, -0.95, 0.5)])]),
  // przystanek: szklana wiata, dach, ławka, gablota z plakatem po prawej (+X)
  stop: () => M([...[-1.65, 0, 1.65].map((x) => P(B(0.08, 2.45, 0.08), IRON, x, 1.22, -0.6)), P(B(3.7, 0.1, 1.6), IRON, 0, 2.5, 0), P(B(3.5, 0.05, 1.45), 0xc9ced3, 0, 2.57, 0), P(B(3.7, 0.22, 0.05), 0x0b57a4, 0, 2.5, 0.81), ...[-0.83, 0.83].map((x) => P(B(1.5, 1.7, 0.03), 0xa9c0cc, x, 1.4, -0.6)), P(B(0.04, 1.7, 0.95), 0xa9c0cc, -1.65, 1.4, -0.1), P(B(2.3, 0.06, 0.38), 0x8a5a34, -0.3, 0.47, -0.32), P(B(2.3, 0.3, 0.04), 0x8a5a34, -0.3, 0.85, -0.52), ...[-1.2, 0.6].map((x) => P(B(0.06, 0.46, 0.32), IRON, x, 0.23, -0.32)), P(B(0.12, 2.1, 1.2), IRON, 1.68, 1.25, 0), P(B(0.4, 0.55, 0.05), 0xf2f2ee, 0.95, 1.6, -0.56)]),
  citylight: () => M([P(B(1.34, 1.95, 0.16), IRON, 0, 1.55, 0), P(B(0.5, 0.6, 0.12), 0x4b5158, 0, 0.3, 0), P(B(0.9, 0.05, 0.4), IRON, 0, 0.03, 0)]),
  column: () => M([P(Cy(0.62, 0.66, 0.4, 16), 0x6b6459, 0, 0.2, 0), P(Cy(0.56, 0.56, 2.3, 16), 0xd8d2c2, 0, 1.5, 0), P(Cy(0.68, 0.68, 0.1, 16), 0x2f4a3d, 0, 2.7, 0), P(new THREE.ConeGeometry(0.66, 0.5, 16), 0x2f4a3d, 0, 3, 0), ...Array.from({ length: 10 }, (_, k) => { const a = k * 0.628; return P(B(0.33, k % 3 ? 0.62 : 0.8, 0.02), [0xc0392b, 0xf2c230, 0x1f6fb5, 0xf2f2ee, 0x2f8f4e][k % 5], Math.sin(a) * 0.565, k % 2 ? 1.1 : 1.95, Math.cos(a) * 0.565, 0, a); })]),
  recycle: () => M([0xf2c230, 0x1f6fb5, 0x2f8f4e].flatMap((c, k) => { const x = (k - 1) * 1.25; return [P(B(1.05, 1.05, 0.85), c, x, 0.62, 0), P(B(1.12, 0.14, 0.92), IRON, x, 1.2, 0), P(B(0.46, 0.16, 0.03), 0x15181b, x, 1.0, 0.43), P(B(0.4, 0.26, 0.02), 0xf2f2ee, x, 0.62, 0.435), ...[-0.42, 0.42].map((d) => P(Cy(0.09, 0.09, 0.08, 8), 0x15181b, x + d, 0.09, 0.3, 0, 0, 1.57))]; })),
  wheelie: () => M([[-0.36, 0x2f4a3d], [0.36, 0x3c4148]].flatMap(([x, c]) => [P(B(0.56, 0.9, 0.6), c, x, 0.55, 0), P(B(0.6, 0.08, 0.68), c, x, 1.04, 0.02), P(B(0.5, 0.05, 0.06), 0x15181b, x, 0.96, -0.36), ...[-0.24, 0.24].map((d) => P(Cy(0.1, 0.1, 0.06, 8), 0x15181b, x + d, 0.1, -0.24, 0, 0, 1.57))])),
  parcel: () => M([P(B(3, 2.1, 0.62), 0xf2b61f, 0, 1.1, 0), P(B(3.1, 0.12, 0.9), 0x2b3036, 0, 2.22, 0.1), P(B(0.62, 1.9, 0.02), 0x2b3036, 0, 1.12, 0.315), P(B(0.36, 0.28, 0.03), 0x9fd4ea, 0, 1.5, 0.33), ...[-1.2, -0.65, 0.65, 1.2].flatMap((x, i) => [0.32, 0.72, 1.12, 1.52, 1.9].map((y, j) => P(B(0.48, (i + j) % 3 ? 0.34 : 0.35, 0.02), (i + j) % 2 ? 0xe9e6dc : 0xdad6c9, x, y, 0.32)))]),
  bikes: () => M([...[-0.8, 0, 0.8].flatMap((x) => [P(B(0.05, 0.8, 0.05), STEEL, x, 0.4, -0.3), P(B(0.05, 0.8, 0.05), STEEL, x, 0.4, 0.3), P(B(0.05, 0.05, 0.65), STEEL, x, 0.8, 0)]), ...[[-0.62, 0xc0392b], [0.18, 0x1f6fb5]].flatMap(([x, c]) => [...[-0.52, 0.52].map((z) => P(new THREE.TorusGeometry(0.32, 0.025, 5, 18), 0x15181b, x, 0.34, z, 0, 1.57)), P(B(0.035, 0.035, 0.62), c, x, 0.8, 0.02), P(B(0.035, 0.6, 0.035), c, x, 0.6, -0.2, -0.25), P(B(0.035, 0.7, 0.035), c, x, 0.62, 0.08, 0.62), P(B(0.035, 0.7, 0.035), c, x, 0.64, 0.42, -0.25), P(B(0.12, 0.05, 0.24), 0x15181b, x, 0.93, -0.3), P(B(0.5, 0.035, 0.035), 0x15181b, x, 0.99, 0.33)])]),
  cabinet: () => M([P(B(1, 1.15, 0.36), 0xb9bdb8, 0, 0.66, 0), P(B(1.06, 0.1, 0.42), 0x8f948f, 0, 0.05, 0), P(B(0.02, 1.05, 0.02), 0x6f746f, 0, 0.66, 0.185), P(B(0.2, 0.17, 0.02), 0xf2c230, -0.25, 0.95, 0.185)]),
  delineator: () => M([P(B(0.12, 0.95, 0.09), 0xf2f2ee, 0, 0.47, 0), P(B(0.125, 0.2, 0.095), 0x1b1b1b, 0, 0.78, 0), P(B(0.07, 0.13, 0.1), 0xd9391f, 0, 0.78, 0)]),
};

// v45: elementy przy latarniach. Pierwsza grupa wisi na słupie (przód = +Z, oś słupa w zerze), druga stoi obok niego na poboczu
// (ulica po stronie +Z, więc wszystko jest z boku albo z tyłu). Bez kolizji, jak reszta wyposażenia ulic.
const tuft = (x, z, k = 1) => [0, 1, 2, 3, 4].map((i) => P(new THREE.ConeGeometry(0.035 * k, (0.35 + (i % 3) * 0.12) * k, 4), [0x6f8f3f, 0x86a04c, 0x5c7d35][i % 3], x + Math.cos(i * 2.4) * 0.11 * k, 0.18 * k, z + Math.sin(i * 2.4) * 0.11 * k, Math.sin(i * 3) * 0.3, 0, Math.cos(i * 3) * 0.3));
const basket = (x) => [P(B(0.6, 0.04, 0.04), IRON, x / 2, 3.35, 0), P(new THREE.SphereGeometry(0.27, 7, 3, 0, 6.3, 1.5, 1.6), 0x5a3d26, x, 2.98, 0), ...Array.from({ length: 11 }, (_, i) => P(new THREE.OctahedronGeometry(i % 2 ? 0.13 : 0.08, 0), i % 2 ? 0x4f7a34 : [0xd9485f, 0xf0c23c, 0xb75bd0][i % 3], x + Math.cos(i * 2.4) * 0.24, 3.05 - (i % 4) * 0.07 + (i % 2 ? 0 : 0.12), Math.sin(i * 2.4) * 0.24))];
const banner = (c) => M([P(B(0.8, 0.04, 0.04), IRON, 0.42, 4.85, 0), P(B(0.8, 0.04, 0.04), IRON, 0.42, 3.35, 0), P(B(0.66, 1.42, 0.02), c, 0.46, 4.1, 0), P(B(0.66, 0.3, 0.03), 0xf2f2ee, 0.46, 4.1, 0), P(Cy(0.17, 0.17, 0.035, 14), 0xe9b41c, 0.46, 4.1, 0, 1.57)]);
const notice = (y, a, c, w = 0.24, h = 0.32) => { const s = Math.sin(a), k = Math.cos(a), r = 0.105; return [P(B(w, h, 0.012), 0xf5f2e8, s * r, y, k * r, 0, a), P(B(w * 0.8, h * 0.22, 0.014), c, s * (r + 0.004), y + h * 0.3, k * (r + 0.004), 0, a), ...[0, 1, 2].map((i) => P(B(w * 0.75, 0.014, 0.014), 0x6b7280, s * (r + 0.004), y - 0.01 - i * 0.045, k * (r + 0.004), 0, a))]; };
Object.assign(MODELS, {
  poleBaskets: () => M([...basket(0.5), ...basket(-0.5)]), poleBannerR: () => banner(0xb3261e), poleBannerB: () => banner(0x1f5fa8), poleBannerG: () => banner(0x2f7a45),
  poleNotices: () => M([...notice(1.55, 0.2, 0xc0392b), ...notice(1.2, 0.9, 0x1f6fb5), ...notice(1.62, 1.9, 0xf2c230, 0.2, 0.26), ...notice(1.3, -1.2, 0x2f8f4e), ...notice(1.68, -2.3, 0xc0392b, 0.2, 0.28), P(Cy(0.1, 0.1, 0.03, 8), STEEL, 0, 1.86, 0)]),
  poleBin: () => M([P(Cy(0.19, 0.16, 0.55, 10), 0x3f7a52, 0.3, 0.95, 0), P(Cy(0.21, 0.21, 0.05, 10), IRON, 0.3, 1.24, 0), P(B(0.16, 0.06, 0.06), IRON, 0.12, 1.05, 0), P(B(0.1, 0.1, 0.01), 0xf2f2ee, 0.3, 1, 0.185)]),
  poleFlowers: () => M([P(Cy(0.55, 0.6, 0.34, 12), 0x9a958c, 0, 0.17, 0), P(Cy(0.48, 0.48, 0.05, 12), 0x3b2b1e, 0, 0.34, 0), ...Array.from({ length: 14 }, (_, i) => P(new THREE.OctahedronGeometry(i % 2 ? 0.13 : 0.075, 0), i % 2 ? 0x55803a : [0xf2efe6, 0xd9485f, 0xf0c23c][i % 3], Math.cos(i * 2.4) * (0.28 + (i % 3) * 0.06), i % 2 ? 0.42 : 0.53, Math.sin(i * 2.4) * (0.28 + (i % 3) * 0.06)))]),
  roadFoot: () => M([P(B(0.62, 0.3, 0.62), 0xa5a197, 0, 0.02, 0), P(B(0.17, 0.42, 0.02), 0x15181b, 0, 0.95, 0.085), P(B(0.13, 0.1, 0.025), 0xf2c230, 0, 1.05, 0.088), ...tuft(0.45, 0.2), ...tuft(-0.42, -0.3, 1.2), ...tuft(0.2, -0.5)]),
  roadBench: () => M([...[-0.18, 0, 0.18].map((z) => P(B(1.7, 0.05, 0.14), 0x8a5a34, 1.7, 0.45, z - 0.5)), ...[0.62, 0.8].map((y) => P(B(1.7, 0.13, 0.04), 0x8a5a34, 1.7, y, -0.78)), ...[1, 2.4].flatMap((x) => [P(B(0.07, 0.9, 0.07), IRON, x, 0.42, -0.76), P(B(0.07, 0.45, 0.07), IRON, x, 0.2, -0.32)]), P(B(2.3, 0.05, 1.2), 0xa5a197, 1.7, 0.02, -0.5), P(Cy(0.22, 0.18, 0.7, 10), 0x2f4a3d, 3.05, 0.35, -0.5), P(Cy(0.24, 0.24, 0.06, 10), IRON, 3.05, 0.73, -0.5), ...tuft(0.6, -1.1, 1.2), ...tuft(3.4, -0.9)]),
  roadBushes: () => M([[1.3, -0.7, 0.55], [2.05, -1.0, 0.42], [-1.2, -0.8, 0.48], [0.5, -1.4, 0.38]].flatMap(([x, z, r], i) => [0, 1, 2, 3, 4, 5].map((k) => P(new THREE.IcosahedronGeometry(r * (0.5 + (k % 3) * 0.1), 0), [0x5c7a3c, 0x6b8a48, 0x4f6d33, 0x76934f][(i + k) % 4], x + Math.cos(k * 1.05 + i) * r * 0.5, r * (0.45 + (k % 2) * 0.35), z + Math.sin(k * 1.05 + i) * r * 0.45, k * 1.3, k * 2.1)).concat([0, 1, 2, 3, 4].map((k) => P(new THREE.OctahedronGeometry(0.06, 0), [0xf2efe6, 0xe58aa8][i % 2], x + Math.cos(k * 1.9 + i) * r * 0.8, r * (0.9 + (k % 3) * 0.2), z + Math.sin(k * 1.9 + i) * r * 0.8)))).concat(tuft(-0.6, -1.3, 1.4))),
  // przydrożna kapliczka: murowany słup z wnęką, daszek z krzyżem, kwiaty i płotek
  roadShrine: () => M([P(B(0.95, 0.3, 0.95), 0x9a958c, 2, 0.15, -1), P(B(0.7, 1.5, 0.7), 0xf1ece0, 2, 1.0, -1), P(B(0.42, 0.62, 0.03), 0x2b4a66, 2, 1.32, -0.64), P(Cy(0.05, 0.12, 0.42, 8), 0x7fb2d9, 2, 1.26, -0.6), P(new THREE.SphereGeometry(0.06, 8, 6), 0xf1c7a5, 2, 1.52, -0.6), P(B(0.86, 0.08, 0.86), 0xd8d2c2, 2, 1.78, -1), P(new THREE.ConeGeometry(0.66, 0.5, 4), 0x9c3b27, 2, 2.07, -1, 0, 0.785), P(B(0.05, 0.48, 0.05), IRON, 2, 2.5, -1), P(B(0.28, 0.05, 0.05), IRON, 2, 2.58, -1), ...[-0.3, 0, 0.3].flatMap((x, i) => [P(Cy(0.07, 0.05, 0.16, 8), 0xb5533a, 2 + x, 0.38, -0.6), P(new THREE.OctahedronGeometry(0.11, 0), [0xd9485f, 0xf2efe6, 0xf0c23c][i], 2 + x, 0.53, -0.6)]), ...[1.1, 1.4, 2.6, 2.9].map((x) => P(B(0.07, 0.6, 0.04), 0xf2f2ee, x, 0.3, -0.35)), ...[1.25, 2.75].map((x) => P(B(0.45, 0.05, 0.04), 0xf2f2ee, x, 0.42, -0.36)), ...tuft(0.8, -1)]),
  roadCabinet: () => M([P(B(1, 1.2, 0.4), 0xb9bdb8, 1.3, 0.7, -0.5), P(B(1.08, 0.12, 0.48), 0x8f948f, 1.3, 0.06, -0.5), P(B(0.02, 1.05, 0.02), 0x6f746f, 1.3, 0.7, -0.295), P(B(0.2, 0.17, 0.02), 0xf2c230, 1.05, 1.0, -0.295), P(Cy(0.035, 0.035, 1.6, 6), IRON, 0.62, 0.7, -0.5), P(B(0.6, 0.05, 0.05), IRON, 0.35, 1.45, -0.3, 0, 0.7), ...tuft(1.95, -0.5, 1.3), ...tuft(0.4, -0.8)]),
  // roboty przy słupie: pachołki, zapora, hałda ziemi, łopata
  roadWorks: () => M([...[[1, -0.2], [1.9, -0.1], [-1, -0.3]].flatMap(([x, z]) => [P(B(0.36, 0.04, 0.36), 0x15181b, x, 0.03, z), P(Cy(0.03, 0.14, 0.58, 10), 0xe8622c, x, 0.33, z), P(Cy(0.075, 0.1, 0.12, 10), 0xf2f2ee, x, 0.38, z)]), ...[0.9, 2.3].map((x) => P(B(0.06, 1, 0.3), STEEL, x, 0.5, -0.7)), ...[0, 1, 2, 3].map((i) => P(B(0.42, 0.24, 0.05), i % 2 ? 0xf2f2ee : 0xc8281e, 0.97 + i * 0.42, 0.85, -0.7)), P(new THREE.IcosahedronGeometry(0.75, 1), 0x6b4f36, 1.6, 0.05, -1.7), P(new THREE.IcosahedronGeometry(0.42, 1), 0x7a5b3f, 2.3, 0.02, -1.5), P(Cy(0.025, 0.025, 1.3, 6), 0x8a5a34, 1.6, 0.95, -1.6, 0.35), P(B(0.24, 0.3, 0.03), STEEL, 1.6, 0.42, -1.78, 0.35)]),
  // postój: głaz z kamieniem kilometrowym i zostawiony rower
  roadStone: () => M([P(B(0.36, 0.75, 0.22), 0xe8e5db, 1.0, 0.36, -0.2), P(B(0.37, 0.16, 0.23), 0xc8281e, 1.0, 0.68, -0.2), P(B(0.2, 0.05, 0.24), 0x15181b, 1.0, 0.42, -0.2), ...[[1.9, -0.9, 0.42], [2.5, -0.6, 0.27], [-0.9, -0.8, 0.34]].map(([x, z, r]) => P(new THREE.IcosahedronGeometry(r, 0), 0x8d8a84, x, r * 0.35, z, r * 3, r * 9)), ...tuft(1.5, -0.5, 1.3), ...tuft(2.2, -1.2), ...tuft(-0.5, -0.9, 1.2)]),
  roadBike: () => M([...[-0.52, 0.52].map((x) => P(new THREE.TorusGeometry(0.33, 0.025, 5, 18), 0x15181b, x, 0.34, -0.22, -0.2)), P(B(0.62, 0.035, 0.035), 0xc0392b, 0.02, 0.78, -0.13), P(B(0.035, 0.6, 0.035), 0xc0392b, -0.22, 0.6, -0.17, -0.2, 0, 0.25), P(B(0.035, 0.72, 0.035), 0xc0392b, 0.08, 0.58, -0.17, -0.2, 0, -0.62), P(B(0.035, 0.7, 0.035), 0xc0392b, 0.42, 0.64, -0.16, -0.2, 0, 0.25), P(B(0.24, 0.05, 0.12), 0x15181b, -0.3, 0.92, -0.1), P(B(0.035, 0.035, 0.5), 0x15181b, 0.33, 0.98, -0.1), ...tuft(0.9, -0.5, 1.2), ...tuft(-0.9, -0.4)]),
});
const ROADSIDE = ['roadBench', 'roadBushes', 'roadStone', 'roadBushes', 'roadCabinet', 'roadBike', 'roadWorks', 'roadShrine', 'roadBushes', 'roadStone', 'roadBench'];

export function buildStreets(root, map) {
  const put = {}, ids = {}, ads = []; const add = (k, x, y, z, yaw = 0, id = null) => { (put[k] ||= []).push(x, y, z, yaw); if (id != null) (ids[k] ||= []).push(id); };
  const marks = new Geo(), blocks = map.sidewalks, W = C(0xe6e4dc);
  const at = new Map(blocks.map((s) => [`${Math.round(s.x0)}:${Math.round(s.z0)}`, s])), nb = (s, dx, dz) => at.get(`${Math.round(s.x0 + dx * 52)}:${Math.round(s.z0 + dz * 52)}`);
  const hwy = map.roadLines.map((l) => l.pts), { nearHwy, busy } = streetClearance(map); // nie zastawiamy wejść, witryn ani szos
  const taken = trafficOf(map).stops.map((q) => [q.x, q.z, 3.4]); // rekwizyty nie stoją jeden w drugim; wiaty mają pierwszeństwo
  const rect = (x0, x1, z0, z1, y) => marks.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], Z4, W);
  blocks.forEach((s, id) => {
    const t = map.towns[s.town], type = t.districts.find((d) => Math.abs((s.x0 + s.x1) / 2 - d.cx) <= d.hw && Math.abs((s.z0 + s.z1) / 2 - d.cz) <= d.hd)?.type || 'downtown', y = s.y + 0.055, top = s.y + 0.16, G = 11;
    for (const ax of [0, 1]) { // ulica na prawo (oś X) i poniżej (oś Z) kwartału
      const n = nb(s, ax ? 0 : 1, ax ? 1 : 0); if (!n) continue;
      const a0 = ax ? s.x0 : s.z0, a1 = ax ? s.x1 : s.z1, c0 = ax ? s.z1 : s.x1, R = (p0, p1, q0, q1) => (ax ? rect(p0, p1, q0, q1, y) : rect(q0, q1, p0, p1, y)), clear = (p) => !nearHwy(ax ? p : c0 + G / 2, ax ? c0 + G / 2 : p);
      for (let p = a0 + 7; p < a1 - 8; p += 6) if (clear(p + 1.5)) R(p, p + 3, c0 + G / 2 - 0.07, c0 + G / 2 + 0.07); // oś jezdni
      for (const e of [a0 + 1.2, a1 - 4.2]) { if (!clear(e + 1.5)) continue; for (let q = c0 + 0.6; q < c0 + G - 0.5; q += 1.05) R(e, e + 3, q, q + 0.52); } // pasy
      for (const [e, side] of [[a0 + 5.1, 0], [a1 - 5.5, 1]]) if (clear(e)) R(e, e + 0.35, side ? c0 + 0.4 : c0 + G / 2 + 0.2, side ? c0 + G / 2 - 0.2 : c0 + G - 0.4); // linia zatrzymania
    }
    const m = 0.7, E = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // krawędzie kwartału, przód rekwizytu do ulicy
    E.forEach(([ex, ez], k) => {
      const spot = (f, inset = m) => { const u = s.x0 + (s.x1 - s.x0) * f, v = s.z0 + (s.z1 - s.z0) * f; return ex ? [ex > 0 ? s.x1 - inset : s.x0 + inset, v] : [u, ez > 0 ? s.z1 - inset : s.z0 + inset]; }, yaw = Math.atan2(ex, ez), h = (q) => hb(id * 4 + k, q);
      const place = (key, f, inset, r, yw = yaw) => { const [x, z] = spot(f, inset); if (nearHwy(x, z, 9.5) || (r && (busy(x, z, r) || taken.some(([a, b, q]) => Math.abs(a - x) < q + r && Math.hypot(a - x, b - z) < q + r)))) return; if (r) taken.push([x, z, r]); add(key, x, top, z, yw); return [x, z]; };
      for (const f of type === 'downtown' ? [0.3, 0.78] : [0.3]) { // v45: słup z ozdobami: kosze kwiatów, chorągiew miasta, ogłoszenia, kosz albo donica
        const p = place('lamp', f, 0.6, 0.5); if (!p) continue; const u = h(f * 100 | 0), v = h(50 + (f * 10 | 0)), on = (key) => add(key, p[0], top, p[1], yaw);
        if (type === 'downtown' ? u < 0.4 : u < 0.2) on('poleBaskets'); else if (type === 'downtown' ? u < 0.8 : u < 0.4) on(['poleBannerR', 'poleBannerB', 'poleBannerG'][s.town % 3]);
        if (v < 0.35) on('poleNotices'); else if (v < 0.6) on('poleFlowers'); else if (v < 0.8) on('poleBin');
      }
      if (type === 'downtown') {
        if (h(1) < 0.6) place('bench', 0.42, 1.0, 1); if (h(2) < 0.75) place('bin', 0.47, 0.8, 0.4); if (h(9) < 0.5) place('bin', 0.86, 0.8, 0.4); if (h(3) < 0.5) place('planter', 0.6, 0.9, 1);
        if (h(4) < 0.3) place('hydrant', 0.2, 0.7, 0.4); if (h(5) < 0.3) { const p = place('citylight', 0.7, 0.9, 0.8, yaw + Math.PI / 2); if (p) ads.push([...p, top, yaw + Math.PI / 2]); }
        if (h(8) < 0.16) place('bikes', 0.52, 1.1, 1.3); if (h(10) < 0.12) place('column', 0.24, 1.1, 0.8); if (h(11) < 0.1) place('parcel', 0.66, 1.9, 1.7); if (h(12) < 0.2) place('cabinet', 0.9, 1.0, 0.6);
        for (const f of [0.03, 0.97]) place('bollard', f, 0.55, 0);
      } else { if (h(1) < 0.16) place('bench', 0.42, 1.0, 1); if (h(2) < 0.35) place('bin', 0.5, 0.8, 0.4); if (h(8) < 0.2) place('recycle', 0.6, 1.3, 1.9); if (h(9) < 0.4) place('wheelie', 0.36, 1.0, 0.7); if (h(10) < 0.4) place('wheelie', 0.8, 1.0, 0.7); if (h(12) < 0.18) place('cabinet', 0.9, 1.0, 0.6); if (h(11) < 0.05) place('parcel', 0.72, 1.6, 1.7); if (h(4) < 0.14) place('hydrant', 0.2, 0.7, 0.4); }
    });
  });
  // szosy: słupki prowadzące co 50 m, znaki stawia roadside.js
  const inTown = (x, z) => map.towns.some((t) => x > t.minX - 12 && x < t.maxX + 12 && z > t.minZ - 12 && z < t.maxZ + 12), inBase = (x, z) => map.allBases.some((b) => Math.abs(x - b.x) < b.halfW + 10 && Math.abs(z - b.z) < b.halfD + 10);
  const onBridge = (x, z) => map.bridges.some((b) => x > b.minX - 6 && x < b.maxX + 6 && z > b.minZ - 6 && z < b.maxZ + 6), H = (x, z) => heightAt(map, x, z);
  hwy.forEach((pts, li) => {
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L;
      const side = (d, o, key, yaw) => { const x = ax + dx * d - dz * o, z = az + dz * d + dx * o; if (inTown(x, z) || inBase(x, z) || onBridge(x, z) || map.roundabouts.some((q) => Math.hypot(q.x - x, q.z - z) < q.R + 4) || hwy.some((q, qi) => qi !== li && nearLine(q, x, z) < 9)) return; add(key, x, H(x, z), z, yaw); };
      for (let d = 25; d < L - 20; d += 50) for (const o of [-7.3, 7.3]) side(d, o, 'delineator', Math.atan2(dx, dz));
    }
  });
  buildRoadside(root, map, add, ads);
  if (!marks.empty) { const mm = new THREE.Mesh(marks.build(), lam({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })); mm.receiveShadow = true; mm.userData.noAO = true; root.add(mm); }
  const lampList = map.props.filter((p) => p.type === 'lamp');
  let turn = 0;
  for (const p of lampList) {
    add('roadLamp', p.x, p.y, p.z, p.rot || 0);
    if (Math.min(...hwy.map((q) => nearLine(q, p.x, p.z))) > 12) { add('poleBaskets', p.x, p.y, p.z, p.rot || 0); continue; } // place w miastach
    add('roadFoot', p.x, p.y, p.z, p.rot || 0); if (hb(turn, 3) < 0.3) add('poleNotices', p.x, p.y, p.z, p.rot || 0);
    // rekwizyty z boku słupa: po kolei różne, tylko na równym i wolnym miejscu
    const c = Math.cos(p.rot || 0), s = Math.sin(p.rot || 0), key = ROADSIDE[turn++ % ROADSIDE.length], pts = [[-1, -0.6], [1, -0.6], [2.2, -1], [3.2, -0.6]].map(([a, b]) => [p.x + c * a + s * b, p.z - s * a + c * b]);
    if (map.bridges.some((b) => b.walk && nearLine([[b.ax, b.az], [b.bx, b.bz]], p.x, p.z) < b.w / 2 + 1)) continue; // na moście tylko sama latarnia
    if (pts.some(([x, z]) => Math.abs(H(x, z) - p.y) > 0.22 || hwy.some((q) => nearLine(q, x, z) < 7.4) || map.trees.some((t) => Math.hypot(t.x - x, t.z - z) < 1.6) || roadsideOf(map).items.some((q) => Math.hypot(q.x - x, q.z - z) < 1.6) || trafficOf(map).stops.some((q) => Math.hypot(q.x - x, q.z - z) < 4) || map.buildings.some((b) => Math.abs(b.x - x) < b.w / 2 + 1.5 && Math.abs(b.z - z) < b.d / 2 + 1.5))) continue;
    add(key, p.x, p.y, p.z, p.rot || 0);
  }
  MODELS.roadLamp = () => lampParts(7.6, 2.2);
  const mtl = lam(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
  for (const [k, a] of Object.entries(put)) {
    const im = new THREE.InstancedMesh(MODELS[k](), mtl, a.length / 4);
    for (let i = 0; i < a.length / 4; i++) im.setMatrixAt(i, m4.compose(v.set(a[i * 4], a[i * 4 + 1], a[i * 4 + 2]), q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, a[i * 4 + 3]), one));
    im.castShadow = !/^pole(Not|Flo|Bin)|^roadFoot/.test(k); im.receiveShadow = true; im.userData.cull = /board/i.test(k) ? 'prop' : 'detail'; if (ids[k]) im.userData.ids = ids[k]; im.computeBoundingSphere(); root.add(im);
  }
  void WHITE;
}
function nearLine(pts, x, z) { let m = 1e9; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], vx = b[0] - a[0], vz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / (vx * vx + vz * vz || 1))); m = Math.min(m, Math.hypot(x - a[0] - vx * t, z - a[1] - vz * t)); } return m; }
