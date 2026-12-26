// v31: drzewa z kępami liści (karty z teksturą na bryle korony) i trawa wokół kamery.
// Blisko – pełne korony, daleko – uproszczona bryła (granica liczona w shaderze dla każdego drzewa osobno).
import { insetPoly } from '/shared/townPlan.js';
import { buildingCorners } from '/shared/geom.js';
import { LIGHT_PATHS } from '/shared/lightyard.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noiseTexture } from './textures.js';
import { SUN_DIR } from './atmosphere.js';
import { tileSpans } from './perf.js';

export const SWAY_TIME = { value: 0 }, TREE_LOD = { value: 160 }, CAM_POS = { value: new THREE.Vector3() };
const FADE_VERT = '\nuniform float uLod; uniform vec3 uCamPos;';
// Kołysanie na wietrze: przesunięcie rośnie z wysokością, faza zależy od pozycji instancji.
export function swayShader(mat, amp, lod = null) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSway = SWAY_TIME; sh.uniforms.uLod = TREE_LOD; sh.uniforms.uCamPos = CAM_POS;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uSway;' + (lod ? FADE_VERT : ''))
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
  vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
#else
  vec3 ip = vec3(0.0);
#endif
  float sw = sin(uSway * 1.6 + ip.x * 0.21 + ip.z * 0.17) + 0.45 * sin(uSway * 2.9 + ip.x * 0.5 - ip.z * 0.3);
  float hh = max(0.0, transformed.y);
  transformed.x += sw * ${amp.toFixed(4)} * hh; transformed.z += sw * ${(amp * 0.6).toFixed(4)} * hh;
  ${lod === 'near' ? 'transformed += vec3(sin(uSway * 3.1 + position.y * 2.3 + ip.x), 0.0, cos(uSway * 2.7 + position.x * 2.1)) * 0.03 * step(3.0, position.y);' : ''}
  ${lod ? `if (distance(ip.xz, uCamPos.xz) ${lod === 'near' ? '>' : '<='} uLod) transformed = vec3(0.0);` : ''}`);
    // karty liści: normalna z bryły korony także dla tylnej strony (bez ciemnych płatów)
    // v75: liście pod słońce prześwitują na żółtozielono
    if (lod === 'near') sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      { float thr = pow(max(dot(-normalize(vViewPosition), normalize((viewMatrix * vec4(${SUN_DIR.toArray().map((v) => v.toFixed(4)).join(', ')}, 0.0)).xyz)), 0.0), 3.0) * step(0.5, vMapUv.y); outgoingLight += diffuseColor.rgb * vec3(1.15, 1.05, 0.35) * thr * 0.3 * dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, vec3(1.0)) / max(dot(diffuseColor.rgb, vec3(1.0)), 0.05); }
      #include <opaque_fragment>`);
    if (lod === 'near') sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  mat.customProgramCacheKey = () => 'sway' + amp + (lod || '');
  return mat;
}

let seed = 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, R = (a, b) => a + (b - a) * rnd();
const srgb = (r, g, b) => `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
// Atlas 1024×1024. Góra: [0..0,5] kępa liści, [0,5..1] gałąź iglasta, prawy dolny róg tej połowy – pełna biel (wnętrze korony).
// Dół (v75): trzy pasy kory – dąb, brzoza, sosna.
function leafAtlas() {
  seed = 99; const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const x = c.getContext('2d');
  // v75: kępa z gałązek – drobne liście parami wzdłuż łodyżek rozchodzących się od środka, od ciemnych w głębi do jasnych na wierzchu
  const leaf = (px, py, a, l, v, warm) => {
    x.save(); x.translate(px, py); x.rotate(a); x.fillStyle = srgb(v * (0.93 + warm * 0.16), v, v * (0.80 - warm * 0.14)); x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(l * 0.25, -l * 0.44, l * 0.72, -l * 0.34, l, 0); x.bezierCurveTo(l * 0.72, l * 0.34, l * 0.25, l * 0.44, 0, 0); x.fill();
    x.fillStyle = 'rgba(0,0,0,0.13)'; x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(l * 0.25, l * 0.44, l * 0.72, l * 0.34, l, 0); x.fill(); x.restore();
  };
  for (let k = 0; k < 150; k++) {
    const t = k / 150, a = R(0, 6.283), r0 = Math.sqrt(rnd()) * 178, len = R(60, 96), bend = R(-0.9, 0.9), n = 5;
    let px = 256 + Math.cos(a) * r0, py = 256 + Math.sin(a) * r0, d = a + R(-1.5, 1.5) * (1 - r0 / 230); // przy brzegu na zewnątrz, w środku w różne strony
    for (let i = 0; i < n; i++) { const st = len / n; px += Math.cos(d) * st; py += Math.sin(d) * st; d += bend / n; const v = 122 + 104 * t + i * 4 + R(-16, 14), w = rnd(), l = R(19, 28); for (const q of [-1, 1]) leaf(px, py, d + q * R(0.5, 1.15), l, v + q * 5, w); }
    leaf(px, py, d, 26, 140 + 100 * t, 0.6);
  }
  x.lineCap = 'round';
  for (let s = 0; s < 3; s++) for (let k = 0; k < 90; k++) { // gałąź: igły po obu stronach
    const u = k / 90, y = 490 - u * 455, len = (1 - u) * 215 * (0.72 + 0.28 * Math.sin(k * 1.9 + s)) + 16;
    for (const d of [-1, 1]) { const v = 105 + s * 55 + R(-14, 24); x.strokeStyle = srgb(v, v, v * 0.92); x.lineWidth = 8 - s * 1.7; x.beginPath(); x.moveTo(768, y); x.lineTo(768 + d * len, y + 50 * (1 - u) * R(0.7, 1.5) - 26); x.stroke(); }
  }
  x.fillStyle = '#fff'; x.fillRect(984, 472, 40, 40);
  // kora (jasność mnoży kolor pnia)
  x.save(); x.beginPath(); x.rect(0, 512, 1024, 512); x.clip();
  x.fillStyle = '#b9b9b9'; x.fillRect(0, 512, 256, 512); x.fillStyle = '#f4f2ec'; x.fillRect(256, 512, 256, 512); x.fillStyle = '#b4b4b4'; x.fillRect(512, 512, 512, 512);
  for (let k = 0; k < 620; k++) { // spękania pionowe: dąb i sosna (sosna w łuskach)
    const pine = k % 2, x0 = pine ? R(516, 762) : R(4, 250), y0 = R(505, 1020), h = pine ? R(10, 34) : R(24, 90), v = R(20, 80);
    x.strokeStyle = `rgba(${v},${v * 0.9},${v * 0.8},${R(0.3, 0.7).toFixed(2)})`; x.lineWidth = R(1.5, 4.5); x.beginPath(); x.moveTo(x0, y0); x.quadraticCurveTo(x0 + R(-7, 7), y0 + h / 2, x0 + R(-5, 5), y0 + h); x.stroke();
    if (k % 3 === 0) { x.strokeStyle = 'rgba(255,250,240,0.28)'; x.lineWidth = 2; x.beginPath(); x.moveTo(x0 + 5, y0); x.lineTo(x0 + 5 + R(-3, 3), y0 + h * 0.8); x.stroke(); }
  }
  for (let k = 0; k < 150; k++) { const px = R(256, 512), y = R(512, 1024), w = R(8, 54), h = R(1.5, 6); x.fillStyle = `rgba(38,34,31,${R(0.35, 0.95).toFixed(2)})`; x.beginPath(); x.ellipse(px, y, w / 2, h / 2, R(-0.06, 0.06), 0, 7); x.fill(); } // brzoza: poziome kreski
  for (let k = 0; k < 9; k++) { const px = R(270, 500), y = R(560, 1010); x.fillStyle = 'rgba(30,27,25,0.9)'; x.beginPath(); x.moveTo(px - 20, y + 8); x.quadraticCurveTo(px, y - 24, px + 20, y + 8); x.quadraticCurveTo(px, y - 5, px - 20, y + 8); x.fill(); }
  x.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.userData.shared = true; return t;
}
let ATLAS = null; export const leafTexture = () => (ATLAS ||= leafAtlas()); // wspólny atlas liści drzew i krzewów (shrubs.js)
const WHITE_UV = [0.985, 0.515], TOP = (v) => 0.5 + v * 0.5; // górna połowa atlasu
const BARK = { oak: 0, birch: 0.25, pine: 0.5, palm: 0.5, dead: 0 };
function barkUv(g, type) { g = g.toNonIndexed(); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, BARK[type] + 0.006 + (1 - Math.abs(uv.getX(i) * 2 - 1)) * 0.238, 0.004 + uv.getY(i) * 0.49); g.userData.keepUv = true; return g; } // lustrzane odbicie dookoła pnia, więc bez szwu
function finish(g, color, { top = 1, bottom = 0.55, y0 = null, y1 = null, normalC = null } = {}) {
  g = g.index ? g.toNonIndexed() : g; g.computeBoundingBox(); const b = g.boundingBox, lo = y0 ?? b.min.y, hi = y1 ?? b.max.y, p = g.attributes.position, n = p.count, col = new Float32Array(n * 3), c = new THREE.Color(color), v = new THREE.Vector3();
  if (!g.userData.keepUv) { const uv = new Float32Array(n * 2); for (let i = 0; i < n; i++) uv.set(WHITE_UV, i * 2); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
  for (let i = 0; i < n; i++) { const k = bottom + (top - bottom) * Math.max(0, Math.min(1, (p.getY(i) - lo) / (hi - lo || 1))); col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (normalC) for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, i).sub(normalC); v.y = v.y * 1.1 + 0.6; v.normalize(); g.attributes.normal.setXYZ(i, v.x, v.y, v.z); }
  return g;
}
function card(w, h, pine) { const g = new THREE.PlaneGeometry(w, h).toNonIndexed(), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.5 + (pine ? 0.5 : 0)); if (pine) for (let i = 0; i < uv.count; i++) { uv.setX(i, 0.5 + 0.04 + (uv.getX(i) - 0.5) * 0.84); uv.setY(i, 0.04 + uv.getY(i) * 0.95); } for (let i = 0; i < uv.count; i++) uv.setY(i, TOP(uv.getY(i))); g.userData.keepUv = true; return g; }
// dla shrubs.js: karta liści i kolorowanie; zostają tylko atrybuty potrzebne do scalania
export const leafCard = (w, h) => card(w, h, false);
export function tint(g, color, o) { const q = finish(g, color, o); for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) q.deleteAttribute(k); return q; }
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), O = new THREE.Vector3(1, 1, 1), UPV = new THREE.Vector3(0, 0, 1);
const TRUNK = { birch: 0xd9d6cc, pine: 0x5c4433, palm: 0x8c6d4a, dead: 0x5f554a, oak: 0x54402f };
const TH = { birch: 6.2, pine: 7.4, palm: 7.2, dead: 4.6, oak: 4.6 }, TR = { birch: 0.16, pine: 0.26, palm: 0.2, dead: 0.22, oak: 0.34 };
// kępy: [x, y, z, promień, spłaszczenie]
const BLOBS = {
  oak: [[0, 5.3, 0, 2.05, 0.8], [1.9, 5.0, 0.6, 1.5, 0.8], [-1.7, 4.8, -1.0, 1.55, 0.8], [-0.3, 6.9, 0.5, 1.5, 0.85], [0.6, 4.7, -2.0, 1.4, 0.8], [-0.9, 4.9, 1.8, 1.35, 0.8], [1.2, 6.3, -0.7, 1.35, 0.8], [-1.5, 6.1, 0.5, 1.2, 0.8]],
  birch: [[0, 7.4, 0, 1.15, 1.25], [0.85, 6.1, 0.35, 1.0, 1.1], [-0.8, 5.6, -0.45, 1.0, 1.15], [0.05, 9.1, 0.1, 0.8, 1.35], [-0.55, 7.0, 0.75, 0.85, 1.1], [0.5, 4.9, -0.75, 0.8, 1.2], [0.5, 8.0, -0.5, 0.8, 1.2]] };
const LEAF = { oak: 0x6f9449, birch: 0x88a153, pine: 0x5a7b4c };
function trunk(type, seg = 9) {
  const th = TH[type], tr = TR[type], g = new THREE.CylinderGeometry(tr * 0.4, tr, th, seg, 6, true).translate(0, th / 2 - 0.3, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { // rozszerzona podstawa z korzeniami i lekko krzywy pień
    const y = p.getY(i), k = Math.max(0, 1 - (y + 0.3) / 1.3), a = Math.atan2(p.getZ(i), p.getX(i)), f = 1 + k * k * (0.75 + 0.35 * Math.sin(a * 3 + 1)), w = type === 'palm' ? 0 : tr * 0.5 * Math.sin(y * 0.8) * Math.min(1, Math.max(0, y));
    p.setX(i, p.getX(i) * f + w); p.setZ(i, p.getZ(i) * f - w * 0.6);
  }
  g.computeVertexNormals();
  const parts = [finish(barkUv(g, type), TRUNK[type], { bottom: 0.7, top: 0.95 })], limb = (r0, r1, l, rz, ry, y) => parts.push(finish(barkUv(new THREE.CylinderGeometry(r1, r0, l, 5, 1, true).translate(0, l / 2, 0).applyMatrix4(M.makeRotationFromEuler(new THREE.Euler(0, ry, rz, 'YXZ'))).translate(0, y, 0), type), TRUNK[type], { bottom: 0.8, top: 0.8 }));
  if (type === 'oak') for (const [rz, ry, y] of [[0.85, 0.3, 2.6], [-0.8, 1.4, 2.9], [0.75, 2.6, 3.2], [-0.7, 0.1, 3.3]]) limb(0.16, 0.06, 2.5, rz, ry, y);
  if (type === 'birch') for (const [rz, ry, y] of [[0.6, 0.4, 3.9], [-0.65, 0.2, 4.4], [0.55, 2.2, 4.9]]) limb(0.055, 0.02, 1.7, rz, ry, y);
  return parts;
}
function nearGeo(type) {
  seed = 4242; const parts = trunk(type);
  if (BLOBS[type]) {
    const list = BLOBS[type], ys = list.map((b) => b[1]), lo = Math.min(...ys) - 2, hi = Math.max(...ys) + 1.6, C = new THREE.Vector3(0, (lo + hi) / 2, 0);
    for (const [bx, by, bz, r, sy] of list) {
      parts.push(finish(new THREE.IcosahedronGeometry(r * 0.56, 0).scale(1, sy, 1).translate(bx, by, bz), LEAF[type], { y0: lo, y1: hi, bottom: 0.36, top: 0.6, normalC: C })); // tylko ciemne wnętrze między liśćmi
      const n = Math.round(r * (type === 'birch' ? 14 : 12)), B = new THREE.Vector3(bx, by - r * 0.35, bz), warm = R(-0.05, 0.05), col = new THREE.Color(LEAF[type]).offsetHSL(warm * 0.35, 0, warm * 0.4);
      for (let k = 0; k < n; k++) {
        const u = 1 - 2 * (k + 0.5) / n, a = k * 2.39996 + bx * 7, q = Math.sqrt(1 - u * u); V.set(Math.cos(a) * q, u, Math.sin(a) * q);
        Q.setFromUnitVectors(UPV, V.clone().add(new THREE.Vector3(R(-0.7, 0.7), R(-0.4, 0.8), R(-0.7, 0.7))).normalize()); Q.multiply(new THREE.Quaternion().setFromAxisAngle(UPV, R(0, 6.28)));
        const s = r * R(1.05, 1.5), dep = R(0.55, 0.92); const g = card(s, s, false).applyMatrix4(M.compose(new THREE.Vector3(bx + V.x * r * dep, by + V.y * r * dep * sy, bz + V.z * r * dep), Q, O)); g.userData.keepUv = true;
        const sh = 0.78 + 0.26 * (dep - 0.55) / 0.37 + (u < 0 ? u * 0.14 : 0); // głębiej i od spodu ciemniej
        parts.push(finish(g, col, { y0: lo, y1: hi, bottom: 0.74 * sh, top: 1.24 * sh, normalC: k % 4 ? C : B })); // część liści bierze światło z własnej kępy – korona ma wypukłości
      }
    }
  } else if (type === 'pine') {
    const C = new THREE.Vector3(0, 2.5, 0), L = 8;
    for (let j = 0; j < L; j++) {
      const t = j / (L - 1), y = 1.9 + t * 5.6, len = 2.75 * (1 - t) + 0.55, n = j < 6 ? 8 : 6;
      parts.push(finish(new THREE.ConeGeometry(len * 0.46, 1.5, 7, 1, true).translate(0, y + 0.35, 0), LEAF.pine, { bottom: 0.2, top: 0.36, normalC: C }));
      for (let k = 0; k < n; k++) {
        const a = k / n * 6.2832 + j * 0.7 + R(-0.15, 0.15), g = card(len * 0.95, len * 1.12, true).translate(0, len * 0.56, 0); g.userData.keepUv = true;
        g.applyMatrix4(M.makeRotationFromEuler(new THREE.Euler(Math.PI / 2 + 0.3 + (1 - t) * 0.22, 0, 0))).applyMatrix4(M.makeRotationY(a)).translate(0, y + 0.45, 0);
        parts.push(finish(g, LEAF.pine, { y0: 0.5, y1: 8.5, bottom: 0.72, top: 1.3, normalC: C }));
      }
    }
    for (const a of [0, 1.57]) { const g = card(0.9, 1.6, true).translate(0, 8.0, 0).applyMatrix4(M.makeRotationY(a)); g.userData.keepUv = true; parts.push(finish(g, LEAF.pine, { bottom: 1.1, top: 1.25, normalC: C })); }
  } else if (type === 'palm') {
    const C = new THREE.Vector3(0, 5.5, 0);
    for (let k = 0; k < 11; k++) { // liść: łuk z trzech odcinków
      const a = k / 11 * 6.28 + R(-0.1, 0.1), g = new THREE.PlaneGeometry(1.5, 3.6, 2, 4).toNonIndexed(), p = g.attributes.position, uv = g.attributes.uv, droop = k % 2 ? 0.17 : 0.1;
      for (let i = 0; i < p.count; i++) { const d = p.getY(i) + 1.8, w = p.getX(i); p.setXYZ(i, w, 6.95 + 0.55 * d - (droop + 0.05) * d * d - Math.abs(w) * 0.25, d); uv.setXY(i, 0.54 + uv.getX(i) * 0.42, TOP(0.04 + uv.getY(i) * 0.95)); }
      g.computeVertexNormals(); g.applyMatrix4(M.makeRotationY(a)); g.userData.keepUv = true; parts.push(finish(g, 0x6f9b3f, { bottom: 0.7, top: 1.15, normalC: C }));
    }
    for (let k = 0; k < 4; k++) parts.push(finish(new THREE.IcosahedronGeometry(0.17, 0).translate(Math.cos(k * 1.6) * 0.25, 6.7, Math.sin(k * 1.6) * 0.25), 0x5f4527));
  } else for (const [rz, rx, y, l] of [[0.7, 0, 3.2, 2.6], [-0.6, 0.3, 3.6, 2.2], [0.2, -0.8, 2.8, 2.0], [-0.1, 0.5, 4.0, 1.6], [-0.9, -0.4, 2.3, 1.5]]) {
    parts.push(finish(new THREE.CylinderGeometry(0.03, 0.11, l, 5).translate(0, l / 2, 0).applyMatrix4(M.makeRotationFromEuler(new THREE.Euler(rx, 0, rz))).translate(0, y, 0), TRUNK.dead));
  }
  for (const g of parts) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  return mergeGeometries(parts, false);
}
function farGeo(type) {
  const o = { bottom: 0.46, top: 1.06 }, parts = [finish(new THREE.CylinderGeometry(TR[type] * 0.5, TR[type], TH[type], 4, 1, true).translate(0, TH[type] / 2 - 0.3, 0), TRUNK[type])];
  if (BLOBS[type]) { const C = new THREE.Vector3(0, 4.5, 0); for (const [x, y, z, r, sy] of BLOBS[type].slice(0, 5)) parts.push(finish(new THREE.IcosahedronGeometry(r * 1.16, 0).scale(1, sy, 1).translate(x, y, z), LEAF[type], { ...o, y0: 3.2, y1: 8.6, normalC: C })); }
  else if (type === 'pine') for (const [r, h, y] of [[2.5, 3.4, 2.9], [1.8, 3.0, 4.9], [1.05, 2.6, 7.0]]) parts.push(finish(new THREE.ConeGeometry(r, h, 6, 1, true).translate(0, y, 0), LEAF.pine, { ...o, bottom: 0.5, normalC: new THREE.Vector3(0, 1.5, 0) }));
  else if (type === 'palm') parts.push(finish(new THREE.ConeGeometry(3.3, 1.3, 7, 1, true).translate(0, 6.9, 0), 0x6f9b3f, { ...o, normalC: new THREE.Vector3(0, 4, 0) }));
  else return nearGeo(type);
  return mergeGeometries(parts, false);
}

export function buildTrees(root, map) {
  const byType = { oak: [], birch: [], pine: [], palm: [], dead: [] }, atlas = leafTexture();
  for (const t of map.trees) (byType[t.type] || byType.oak).push(t);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
  for (const [type, list] of Object.entries(byType)) {
    if (!list.length) continue;
    const amp = type === 'dead' ? 0.003 : 0.009;
    const near = new THREE.InstancedMesh(nearGeo(type), swayShader(new THREE.MeshLambertMaterial({ vertexColors: true, map: atlas, alphaTest: 0.42, side: THREE.DoubleSide }), amp, 'near'), list.length);
    const far = new THREE.InstancedMesh(farGeo(type), swayShader(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: type !== 'dead', side: THREE.DoubleSide }), amp, 'far'), list.length);
    list.forEach((t, i) => {
      const h = Math.abs((t.x * 12.9898 + t.z * 78.233) % 1), h2 = Math.abs((t.x * 3.1 + t.z * 1.7) % 1), h3 = Math.abs((t.x * 0.73 - t.z * 2.9) % 1);
      q.setFromEuler(e.set((h2 - 0.5) * 0.09, h * 6.28, (h3 - 0.5) * 0.09)); s.set(t.s * (0.92 + h3 * 0.16), t.s * (0.88 + h2 * 0.26), t.s * (0.92 + h3 * 0.16)); p.set(t.x, t.y ?? 0, t.z);
      m4.compose(p, q, s); near.setMatrixAt(i, m4); far.setMatrixAt(i, m4);
      const k = 0.8 + h2 * 0.36; c.setRGB(k * (0.92 + h3 * 0.24), k, k * (0.86 + h * 0.2)); near.setColorAt(i, c); far.setColorAt(i, c); // każde drzewo ma trochę inny odcień
    });
    near.computeBoundingSphere(); far.computeBoundingSphere();
    near.castShadow = true; near.receiveShadow = true; near.userData.cull = 'tree'; far.userData.cull = 'static'; far.userData.noAO = true; near.userData.noAO = true;
    root.add(near, far);
  }
}

// ------------------------------------------------------------------ trawa wokół kamery
// v89: kwadrat łąki podzielony na pola, żeby karta nie liczyła kępek za plecami ani tam, gdzie nic nie rośnie (miasto, droga, woda).
// Gdzie na mapie w ogóle rośnie trawa: siatka co ~8 m z maski, z zapasem jednego oczka.
const MEADOW = 360;
function meadowGrid(ctx, S, H) {
  const d = ctx.getImageData(0, 0, S, S).data, raw = new Uint8Array(MEADOW * MEADOW), grid = new Uint8Array(MEADOW * MEADOW);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (d[(y * S + x) * 4] > 100) raw[Math.floor(y * MEADOW / S) * MEADOW + Math.floor(x * MEADOW / S)] = 1;
  for (let y = 0; y < MEADOW; y++) for (let x = 0; x < MEADOW; x++) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (raw[(y + a) * MEADOW + x + b] && x + b >= 0 && x + b < MEADOW) grid[y * MEADOW + x] = 1;
  const c = (v) => Math.max(0, Math.min(MEADOW - 1, Math.floor((v + H) / (2 * H) * MEADOW)));
  return (x0, x1, z0, z1) => { for (let z = c(z0); z <= c(z1); z++) for (let x = c(x0); x <= c(x1); x++) if (grid[z * MEADOW + x]) return true; return false; };
}
const TBOX = new THREE.Box3();
function grassTiles(root, geo, mat, off, RANGE, grows, K = 4) {
  const size = RANGE / K, list = Array.from({ length: K * K }, () => []), out = [];
  for (let i = 0; i < off.length; i += 4) list[Math.min(K - 1, Math.floor(off[i + 1] / size)) * K + Math.min(K - 1, Math.floor(off[i] / size))].push(off[i], off[i + 1], off[i + 2], off[i + 3]);
  list.forEach((L, k) => {
    const g = new THREE.InstancedBufferGeometry(); for (const n of ['position', 'normal', 'color']) g.setAttribute(n, geo.attributes[n]);
    g.setAttribute('aOff', new THREE.InstancedBufferAttribute(new Float32Array(L), 4)); g.instanceCount = L.length / 4; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), RANGE);
    const m = new THREE.Mesh(g, mat), ax = (k % K) * size, az = Math.floor(k / K) * size; m.receiveShadow = true; Object.assign(m.userData, { noCull: true, noAO: true, dynamic: true, n: L.length / 4 });
    // three.js pyta o widoczność przed każdym rysowaniem, z kamerą tego rysowania (gra, monitoring)
    m.intersectsFrustum = (f) => {
      const c = CAM_POS.value, r2 = RANGE * RANGE / 4;
      for (const [x0, x1] of tileSpans(ax, size, RANGE, c.x)) for (const [z0, z1] of tileSpans(az, size, RANGE, c.z)) {
        const dx = Math.max(x0 - c.x, 0, c.x - x1), dz = Math.max(z0 - c.z, 0, c.z - z1); if (dx * dx + dz * dz > r2 || !grows(x0, x1, z0, z1)) continue; // rogi kwadratu: kępki mają tam zerową wysokość
        TBOX.min.set(x0 - 1, -20, z0 - 1); TBOX.max.set(x1 + 1, 125, z1 + 1); if (f.intersectsBox(TBOX)) return true;
      }
      return false;
    };
    root.add(m); out.push(m);
  });
  out.grid = grows; return out;
}
// Jedna siatka kępek „jeździ” za kamerą: pozycja kępki zawija się w kwadracie (modulo), wysokość terenu
// i maska (bez dróg, miast, pól, piasku, skał) pochodzą z tekstur – zero pracy procesora na klatkę.
export function buildGrass(root, map) {
  const RANGE = 84, N = 26000, H = map.half, { n, data } = map.hgrid;
  const ht = new THREE.DataTexture(new Float32Array(data), n, n, THREE.RedFormat, THREE.FloatType); ht.minFilter = ht.magFilter = THREE.NearestFilter; ht.needsUpdate = true;
  const S = 1450, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d'), k = S / (2 * H), P = (v) => (v + H) * k;
  x.fillStyle = '#fff'; x.fillRect(0, 0, S, S); x.fillStyle = '#000'; x.strokeStyle = '#000'; x.lineCap = 'round'; x.lineJoin = 'round';
  const rect = (x0, x1, z0, z1) => x.fillRect(P(x0), P(z0), (x1 - x0) * k, (z1 - z0) * k);
  const area = (pts) => { x.beginPath(); for (const p of pts) x.lineTo(P(p[0]), P(p[1])); x.closePath(); x.fill(); };
  for (const t of map.towns) area(insetPoly(t.outline, -8)); // v90: obrys miasta z planu
  x.fillStyle = '#fff'; // trawniki w dzielnicach mieszkalnych
  for (const s of map.sidewalks) if ((s.type === 'residential' || s.type === 'park') && !s.parking) area(insetPoly(s.poly, 4)); else if (s.yard) area(insetPoly(s.yard, 1.5));
  x.fillStyle = '#000';
  for (const b of map.allBases) rect(b.x - b.halfW - 2, b.x + b.halfW + 2, b.z - b.halfD - 2, b.z + b.halfD + 2);
  for (const f of map.flats) if (f.paved) rect(f.x - f.hw - 1, f.x + f.hw + 1, f.z - f.hd - 1, f.z + f.hd + 1);
  for (const f of map.fields) { x.save(); x.translate(P(f.x), P(f.z)); x.rotate(f.rot); x.fillRect(-f.w / 2 * k - 1, -f.d / 2 * k - 1, f.w * k + 2, f.d * k + 2); x.restore(); }
  for (const b of map.buildings) area(buildingCorners(b, 1));
  for (const rl of map.roadLines) { x.lineWidth = 17.5 * k; x.beginPath(); rl.pts.forEach((p, i) => (i ? x.lineTo(P(p[0]), P(p[1])) : x.moveTo(P(p[0]), P(p[1])))); x.stroke(); }
  x.lineCap = 'butt'; for (const b of map.bridges) if (b.walk) { x.lineWidth = (b.w + 1) * k; x.beginPath(); x.moveTo(P(b.ax), P(b.az)); x.lineTo(P(b.bx), P(b.bz)); x.stroke(); } // v45: trawa nie przebija chodników na mostach
  x.lineCap = 'round'; { const L = map.pois.lighthouse; for (const line of LIGHT_PATHS) { x.lineWidth = 3.4 * k; x.beginPath(); line.forEach(([a, c], i) => (i ? x.lineTo(P(L.x + a), P(L.z + c)) : x.moveTo(P(L.x + a), P(L.z + c)))); x.stroke(); } }
  if (map.lysy) { x.lineWidth = 9 * k; x.beginPath(); map.lysy.mud.forEach((p, i) => (i ? x.lineTo(P(p[0]), P(p[1])) : x.moveTo(P(p[0]), P(p[1])))); x.stroke(); } // v65: błotnista droga na Kopaninach
  for (const q of map.lysy?.villa.bare || []) rect(q.x0 - 1.6, q.x1 + 1.6, q.z0 - 1.6, q.z1 + 1.6); // v84: trawa nie rośnie na kostce Łysego (maska ma 2 m na piksel, stąd zapas)
  for (const ring of map._roadEnds || []) { x.lineWidth = 5 * k; x.beginPath(); ring.forEach((p, i) => (i ? x.lineTo(P(p[0]), P(p[1])) : x.moveTo(P(p[0]), P(p[1])))); x.closePath(); x.fill(); x.stroke(); }
  for (const q of map.roundabouts || []) { x.beginPath(); x.arc(P(q.x), P(q.z), (q.R + 2.5) * k, 0, 7); x.fill(); }
  for (const r of map.roads) if (r.kind === 'base') { x.lineWidth = (r.w + 5) * k; x.beginPath(); x.moveTo(P(r.ax), P(r.az)); x.lineTo(P(r.bx), P(r.bz)); x.stroke(); }
  if (map.volcano) { x.beginPath(); x.arc(P(map.volcano.x), P(map.volcano.z), (map.volcano.r + 150) * k, 0, 7); x.fill(); }
  const mask = new THREE.CanvasTexture(cv); mask.flipY = false; mask.minFilter = THREE.LinearFilter; mask.generateMipmaps = false;
  // kępka: 6 źdźbeł (trójkąty) rozchylonych na boki
  const pos = [], col = [], nor = []; seed = 7;
  for (let i = 0; i < 6; i++) { const a = i * 1.047 + R(-0.3, 0.3), w = R(0.03, 0.05), h = R(0.3, 0.62), l = R(0.1, 0.24), ox = Math.cos(a) * 0.12, oz = Math.sin(a) * 0.12, dx = -Math.sin(a) * w, dz = Math.cos(a) * w; pos.push(ox - dx, -0.06, oz - dz, ox + dx, -0.06, oz + dz, ox + Math.cos(a) * l, h, oz + Math.sin(a) * l); col.push(0.60, 0.62, 0.62, 0.60, 0.62, 0.62, 1.32, 1.26, 1.05); for (let q = 0; q < 3; q++) nor.push(0, 1, 0); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const off = new Float32Array(N * 4); seed = 31337; for (let i = 0; i < N; i++) { off[i * 4] = rnd() * RANGE; off[i * 4 + 1] = rnd() * RANGE; off[i * 4 + 2] = rnd(); off[i * 4 + 3] = rnd(); }
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uSway: SWAY_TIME, uCamPos: CAM_POS, uH: { value: ht }, uMask: { value: mask }, uNoise: { value: noiseTexture() } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aOff; uniform float uSway; uniform vec3 uCamPos; uniform sampler2D uH, uMask, uNoise;
      float hS(ivec2 c) { return texelFetch(uH, clamp(c, ivec2(0), ivec2(${n - 1})), 0).r; }
      float hT(vec2 w) { vec2 g = (w + ${H.toFixed(1)}) * ${((n - 1) / (2 * H)).toFixed(6)}; ivec2 i = ivec2(floor(g)); vec2 f = fract(g);
        float a = hS(i), b = hS(i + ivec2(1, 0)), c = hS(i + ivec2(0, 1)), d = hS(i + ivec2(1, 1));
        return f.x + f.y < 1.0 ? a + (b - a) * f.x + (c - a) * f.y : d + (c - d) * (1.0 - f.x) + (b - d) * (1.0 - f.y); }`)
      .replace('#include <color_vertex>', `#include <color_vertex>
      { vec2 cp = aOff.xy + floor((uCamPos.xz - aOff.xy) / ${RANGE.toFixed(1)} + 0.5) * ${RANGE.toFixed(1)}; // v75: ten sam rysunek łąki co w terrainMat.js
        float clo = smoothstep(0.30, 0.70, texture2D(uNoise, cp / 17.0 + 0.31).b), dr = aOff.w * aOff.w * (0.35 + 0.9 * smoothstep(0.45, 0.8, texture2D(uNoise, cp / 3.7).r));
        vColor.rgb *= mix(vec3(0.125, 0.185, 0.050), vec3(0.30, 0.27, 0.12), dr) * mix(0.80, 1.12, clo); }`)
      .replace('#include <begin_vertex>', `
      vec2 wp = aOff.xy + floor((uCamPos.xz - aOff.xy) / ${RANGE.toFixed(1)} + 0.5) * ${RANGE.toFixed(1)};
      float dc = distance(wp, uCamPos.xz), gy = hT(wp);
      float sl = max(abs(hT(wp + vec2(2.0, 0.0)) - gy), abs(hT(wp + vec2(0.0, 2.0)) - gy)) * 0.5;
      float keep = step(0.6, texture2D(uMask, (wp + ${H.toFixed(1)}) / ${(2 * H).toFixed(1)}).r) * step(2.0, gy) * step(gy, 105.0) * step(sl, 0.6) * smoothstep(${(RANGE / 2).toFixed(1)}, ${(RANGE * 0.3).toFixed(1)}, dc);
      float an = aOff.z * 6.2832, ca = cos(an), sa = sin(an), sz = (0.65 + aOff.w * 0.75) * keep;
      vec3 transformed = vec3(position.x * ca - position.z * sa, position.y, position.x * sa + position.z * ca) * sz;
      float wv = sin(uSway * 2.1 + wp.x * 0.35 + wp.y * 0.22) + 0.5 * sin(uSway * 4.3 + wp.x * 1.1);
      transformed.xz += vec2(wv, wv * 0.6) * 0.09 * max(0.0, position.y);
      transformed += vec3(wp.x, gy + (texture2D(uMask, vec2(0.0)).r * 0.0), wp.y);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  const tiles = grassTiles(root, g, mat, off, RANGE, meadowGrid(x, S, H));
  // v75: polne kwiaty między kępkami – ten sam shader i maska; rosną łatami, w czterech kolorach
  const FN = 2600, fp = [], fc = [], fn = [], tri = (a, b, c, q) => { fp.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) { fc.push(...q); fn.push(0, 1, 0); } };
  tri([-0.012, 0, 0], [0.012, 0, 0], [0, 0.42, 0], [-1, 0, 0]); tri([0, 0, -0.012], [0, 0, 0.012], [0, 0.42, 0], [-1, 0, 0]); // -1 = łodyga (zielona)
  for (let k = 0; k < 5; k++) { const a = k * 1.2566, P = (q, r, y) => [Math.cos(q) * r, y, Math.sin(q) * r]; tri(P(a, 0.012, 0.42), P(a - 0.5, 0.075, 0.445), P(a + 0.5, 0.075, 0.445), [1, 1, 1]); }
  { const P = (q) => [Math.cos(q) * 0.026, 0.449, Math.sin(q) * 0.026]; tri(P(0), P(2.09), P(4.19), [-2, 0, 0]); } // środek (żółty)
  const fg = new THREE.InstancedBufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); fg.setAttribute('normal', new THREE.Float32BufferAttribute(fn, 3)); fg.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
  const fo = new Float32Array(FN * 4); seed = 777; for (let i = 0; i < FN; i++) { fo[i * 4] = rnd() * RANGE; fo[i * 4 + 1] = rnd() * RANGE; fo[i * 4 + 2] = rnd(); fo[i * 4 + 3] = rnd(); }
  const fm = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  fm.onBeforeCompile = (sh) => { mat.onBeforeCompile(sh); const v = sh.vertexShader, i = v.indexOf('vColor.rgb *= mix(vec3(0.125'), j = v.indexOf(';', i);
    sh.vertexShader = (v.slice(0, i) + `vec3 pet = aOff.z < 0.35 ? vec3(0.86, 0.86, 0.82) : aOff.z < 0.65 ? vec3(0.86, 0.62, 0.05) : aOff.z < 0.85 ? vec3(0.42, 0.24, 0.72) : vec3(0.78, 0.10, 0.06);
        vColor.rgb = vColor.r < -1.5 ? vec3(0.75, 0.50, 0.04) : vColor.r < 0.0 ? vec3(0.10, 0.17, 0.05) : pet` + v.slice(j))
      .replace('float an = aOff.z', 'keep *= step(0.56, texture2D(uNoise, wp / 23.0 + aOff.z * 0.02).r); float an = aOff.z'); };
  fm.customProgramCacheKey = () => 'meadow';
  tiles.push(...grassTiles(root, fg, fm, fo, RANGE, tiles.grid, 2));
  return { setCount(f = 1) { for (const t of tiles) { t.geometry.instanceCount = Math.round(t.userData.n * f); t.visible = t.geometry.instanceCount > 0; } } };
}
