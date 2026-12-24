// v64: krzewy, żywopłoty i kwiaty z prawdziwymi liśćmi – te same kępy liści co na drzewach (atlas z nature.js) na ciemnym środku.
// leafGeo – sama geometria (do scalania i instancji), shrub – gotowa siatka do grup scalanych przez bake() z models.js.
import * as THREE from 'three';
import { leafTexture, leafCard, tint } from './nature.js';

let MAT = null;
export function leafMaterial() {
  if (MAT) return MAT;
  MAT = new THREE.MeshLambertMaterial({ vertexColors: true, map: leafTexture(), alphaTest: 0.42, side: THREE.DoubleSide });
  MAT.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'); }; // obie strony liścia tak samo jasne
  MAT.customProgramCacheKey = () => 'shrub'; return MAT;
}
const Q = new THREE.Quaternion(), M = new THREE.Matrix4(), Z = new THREE.Vector3(0, 0, 1), O = new THREE.Vector3(1, 1, 1);
const rand = (s) => { const v = Math.sin(s * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
// Krzew o promieniu r w punkcie (x, y, z): lista geometrii. low – wersja z daleka (sama bryła), long – wydłużenie wzdłuż X (żywopłot).
export function leafGeo(r, color, x = 0, y = 0, z = 0, { sy = 0.9, seed = 1, low = false, long = 1 } = {}) {
  const C = new THREE.Vector3(x, y - r * 0.3, z), o = { y0: y - r * sy, y1: y + r * sy, normalC: C }, parts = [];
  parts.push(tint(new THREE.IcosahedronGeometry(r * (low ? 0.98 : 0.74), low && r < 0.3 ? 0 : 1).scale(long, sy, 1).translate(x, y, z), color, { ...o, bottom: low ? 0.5 : 0.34, top: low ? 1 : 0.66 }));
  if (low) return parts;
  const n = Math.round(13 * Math.sqrt(long) + (r > 0.45 ? 5 : 0)), v = new THREE.Vector3(), d = new THREE.Vector3();
  for (let k = 0; k < n; k++) {
    const u = 1 - 1.55 * (k + 0.5) / n, a = k * 2.39996 + seed, q = Math.sqrt(1 - u * u), h = (i) => rand(seed * 7.3 + k * 3.1 + i) - 0.5; v.set(Math.cos(a) * q, u, Math.sin(a) * q); // spód zostaje pusty
    Q.setFromUnitVectors(Z, d.set(v.x + h(0) * 0.9, v.y + h(1) * 0.8, v.z + h(2) * 0.9).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(Z, h(3) * 6.28));
    const s = r * (1.25 + h(4) * 0.5), g = leafCard(s, s).applyMatrix4(M.compose(new THREE.Vector3(x + v.x * r * 0.78 * long, y + v.y * r * 0.78 * sy, z + v.z * r * 0.78), Q, O)); g.userData.keepUv = true;
    parts.push(tint(g, color, { ...o, bottom: 0.62, top: 1.25 + h(5) * 0.25 }));
  }
  return parts;
}
// Kwiatek: łodyga długości stem w dół i kilka uniesionych płatków wokół środka (bez tekstury, w tej samej siatce co liście)
export function flowerGeo(r, color, x, y, z, { seed = 1, low = false, stem = r * 3.2 } = {}) {
  if (low) return [tint(new THREE.OctahedronGeometry(r, 0).translate(x, y, z), color, { bottom: 0.8 })];
  const out = [tint(new THREE.OctahedronGeometry(r * 0.36, 0).translate(x, y + r * 0.16, z), 0xf3c64a, { bottom: 0.9 })];
  if (stem) out.push(tint(new THREE.CylinderGeometry(r * 0.09, r * 0.13, stem, 3, 1, true).translate(x, y - stem / 2, z), 0x4b7237, { bottom: 0.7 }));
  for (let k = 0; k < 5; k++) { const a = k * 1.2566 + seed; out.push(tint(new THREE.CircleGeometry(r * 0.42, 5).scale(0.85, 1, 1).rotateX(-Math.PI / 2 - 0.75).translate(0, r * 0.2, r * 0.42).rotateY(a).translate(x, y, z), color, { bottom: 0.85, normalC: new THREE.Vector3(x, y - r, z) })); }
  return out;
}
const mesh = (parts) => parts.map((g) => { const m = new THREE.Mesh(g, leafMaterial()); m.userData.leaf = true; return m; });
export const shrub = (r, color, x, y, z, o) => mesh(leafGeo(r, color, x, y, z, o));
export const blossom = (r, color, x, y, z, o) => mesh(flowerGeo(r, color, x, y, z, o));
