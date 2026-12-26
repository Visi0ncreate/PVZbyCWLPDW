// v40: baza z zewnątrz – elewacja komendy i trzech kryjówek, taras, dach, podwórko, ogrodzenie i brama.
// Wszystko w układzie bazy (x w prawo, +z do bramy, jak w shared/bases.js); cała baza to kilka scalonych siatek.
import * as THREE from 'three';
import { leafGeo, flowerGeo, leafMaterial } from './shrubs.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './textures.js';
import { Geo } from './geo.js';
import { lam, worldNoise } from './materials.js';
import { textSprite, placeSign, UNLIT_WHITE } from './signs.js';
import { canvasTexture, neonTexture, badgeTexture, posterTexture, FONT } from './interiorTextures.js';
import { DENS } from './baseRooms.js';
import { YARD, PADS, HELIPAD } from '/shared/bases.js';

const PI = Math.PI, NAVY = 0x1f3b6d, STEEL = 0xaab3bd, DARK = 0x23282f, WHITE = 0xf1f4f8, GOLD = 0xd9ae4a, LEAF = 0x4f7a3a;
const FLOWERS = [0xd94f5c, 0xf2c14e, 0xf4f1ea, 0xc77dd6];

// zbieracz brył: m – materiał matowy, glow – świecący, glass – szkło
class Kit {
  constructor() { this.parts = { m: [], glow: [], glass: [], leaf: [] }; this.pics = []; this.stack = [new THREE.Matrix4()]; this.seed = 7; }
  rnd(a = 0, b = 1) { this.seed = (this.seed * 16807) % 2147483647; return a + (this.seed / 2147483647) * (b - a); }
  put(g, c, x, y, z, k = 'm', rot = null) {
    g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv');
    if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)));
    g.translate(x, y, z); g.applyMatrix4(this.stack.at(-1));
    const q = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([q.r, q.g, q.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); this.parts[k].push(g);
  }
  // y – spód bryły
  box(w, h, d, c, x, y, z, k, rot) { this.put(new THREE.BoxGeometry(w, h, d), c, x, y + h / 2, z, k, rot); }
  cyl(a, b, h, c, x, y, z, k, rot, seg = 12) { this.put(new THREE.CylinderGeometry(a, b, h, seg), c, x, rot ? y : y + h / 2, z, k, rot); }
  ball(r, c, x, y, z, k, sy = 1) { const g = new THREE.IcosahedronGeometry(r, 1); g.scale(1, sy, 1); this.put(g, c, x, y, z, k); }
  bush(r, c, x, y, z, o = {}) { for (const g of leafGeo(r, c, x, y, z, { seed: this.parts.leaf.length % 97, ...o })) this.parts.leaf.push(g.applyMatrix4(this.stack.at(-1))); } // v64: krzew z liśćmi
  blossom(r, c, x, y, z) { for (const g of flowerGeo(r, c, x, y, z, { seed: this.parts.leaf.length % 7 })) this.parts.leaf.push(g.applyMatrix4(this.stack.at(-1))); }
  ring(r, t, c, x, y, z, k, rot, a = 6, b = 18) { this.put(new THREE.TorusGeometry(r, t, a, b), c, x, y, z, k, rot); }
  bar(p, q, t, c, k) { const a = new THREE.Vector3(...p), b = new THREE.Vector3(...q), d = b.clone().sub(a), g = new THREE.CylinderGeometry(t, t, d.length(), 6); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); this.put(g, c, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2, k); }
  at(x, y, z, ry, fn) { this.stack.push(this.stack.at(-1).clone().multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z))); fn(); this.stack.pop(); }
  // obrazek na ścianie: środek, przód do +z
  pic(tex, w, h, x, y, z, { lit = false, alpha = false, rx = 0 } = {}) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE[lit ? 'MeshLambertMaterial' : 'MeshBasicMaterial']({ map: tex, color: lit ? 0xffffff : UNLIT_WHITE, transparent: alpha, depthWrite: !alpha, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.applyMatrix4(this.stack.at(-1).clone().multiply(new THREE.Matrix4().makeRotationX(rx).setPosition(x, y, z))); this.pics.push(m);
  }
  build(root) {
    const mats = { m: MAT.m ||= new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), glow: MAT.glow ||= new THREE.MeshBasicMaterial({ vertexColors: true }), glass: MAT.glass ||= new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }), leaf: leafMaterial() };
    for (const [k, L] of Object.entries(this.parts)) { if (!L.length) continue; const o = new THREE.Mesh(mergeGeometries(L, false), mats[k]); o.castShadow = o.receiveShadow = k === 'm' || k === 'leaf'; root.add(o); }
    for (const o of this.pics) { const g = o.geometry.parameters; if (g.width * g.height < 6) o.userData.cull = 'detail'; } // małe napisy i plakaty znikają z daleka
    root.add(...this.pics);
  }
}
const MAT = {};

// ------------------------------------------------------------------ napisy
const board = (text, { bg = '#17305c', fg = '#ffffff', edge = '#d9ae4a', w = 1024, h = 160, sub = '' } = {}) => canvasTexture(`ext:${text}:${bg}:${sub}:${w}x${h}`, w, h, (x) => {
  x.fillStyle = bg; x.fillRect(0, 0, w, h); if (edge) { x.strokeStyle = edge; x.lineWidth = 6; x.strokeRect(9, 9, w - 18, h - 18); }
  x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; let s = h * (sub ? 0.5 : 0.66); x.font = `700 ${s}px ${FONT}`; while (x.measureText(text).width > w - 70 && s > 12) x.font = `700 ${s -= 3}px ${FONT}`;
  x.fillText(text, w / 2, h * (sub ? 0.4 : 0.54)); if (sub) { x.font = `600 ${h * 0.2}px ${FONT}`; x.fillStyle = edge || fg; x.fillText(sub, w / 2, h * 0.78); }
});
const HQ_NAME = 'INDUSTRIAL STREET POLICE DEPARTMENT'; // nazwa od Patryka (v72)
const graffiti = (text, c1, c2) => canvasTexture(`graf:${text}:${c1}`, 768, 320, (x, w, h) => {
  x.translate(w / 2, h / 2); x.rotate(-0.06); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  for (let i = 0; i < 26; i++) { x.fillStyle = i % 2 ? c1 : c2; x.globalAlpha = 0.35; x.beginPath(); x.arc(Math.sin(i * 7.1) * w * 0.42, Math.cos(i * 3.7) * h * 0.38, 5 + (i % 5) * 5, 0, 7); x.fill(); } x.globalAlpha = 1;
  let s = 190; x.font = `italic 900 ${s}px ${FONT}`; while (x.measureText(text).width > w - 110) x.font = `italic 900 ${s -= 6}px ${FONT}`;
  x.lineWidth = 40; x.strokeStyle = '#111418'; x.strokeText(text, 6, 8); x.lineWidth = 22; x.strokeStyle = '#f6f2e8'; x.strokeText(text, 0, 0);
  const g = x.createLinearGradient(0, -90, 0, 90); g.addColorStop(0, c1); g.addColorStop(1, c2); x.fillStyle = g; x.fillText(text, 0, 0);
  for (const dx of [-0.3, -0.05, 0.22]) { x.fillStyle = c2; x.fillRect(dx * w, 50, 7, 50 + 60 * Math.abs(dx)); }
});
const flagTex = (kind) => canvasTexture('flag:' + kind, 384, 240, (x, w, h) => {
  if (kind === 'pl') { x.fillStyle = '#f7f7f5'; x.fillRect(0, 0, w, h / 2); x.fillStyle = '#d4213d'; x.fillRect(0, h / 2, w, h / 2); }
  else if (kind === 'eu') { x.fillStyle = '#1b3f94'; x.fillRect(0, 0, w, h); x.fillStyle = '#ffcc00'; for (let i = 0; i < 12; i++) { x.save(); x.translate(w / 2 + Math.sin(i * PI / 6) * 78, h / 2 + Math.cos(i * PI / 6) * 78); x.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 5 : 13, a = k * PI / 5; x.lineTo(Math.sin(a) * r, -Math.cos(a) * r); } x.fill(); x.restore(); } }
  else if (kind === 'police') { x.fillStyle = '#17305c'; x.fillRect(0, 0, w, h); x.fillStyle = '#d9ae4a'; x.fillRect(0, h - 26, w, 12); x.fillRect(0, 14, w, 12); x.fillStyle = '#fff'; x.font = `800 84px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('POLICJA', w / 2, h / 2 + 5); }
  else { x.fillStyle = '#121214'; x.fillRect(0, 0, w, h); x.fillStyle = '#ece8df'; x.beginPath(); x.arc(w / 2, 100, 50, 0, 7); x.fill(); x.fillRect(w / 2 - 28, 128, 56, 36); x.strokeStyle = '#ece8df'; x.lineWidth = 15; for (const s of [-1, 1]) { x.beginPath(); x.moveTo(w / 2 - s * 90, 158); x.lineTo(w / 2 + s * 90, 216); x.stroke(); } x.fillStyle = '#121214'; for (const s of [-1, 1]) { x.beginPath(); x.arc(w / 2 + s * 19, 102, 13, 0, 7); x.fill(); } for (let i = -1; i < 2; i++) x.fillRect(w / 2 + i * 14 - 2, 144, 4, 20); }
});
const helipadTex = () => canvasTexture('helipad2', 512, 512, (x) => { x.fillStyle = '#454a51'; x.beginPath(); x.arc(256, 256, 254, 0, 7); x.fill(); x.lineWidth = 16; x.strokeStyle = '#f5f5f2'; x.beginPath(); x.arc(256, 256, 236, 0, 7); x.stroke(); x.strokeStyle = '#f2b41a'; x.lineWidth = 12; x.beginPath(); x.arc(256, 256, 170, 0, 7); x.stroke(); x.fillStyle = '#f5f5f2'; for (const s of [-1, 1]) x.fillRect(256 + s * 62 - 17, 156, 34, 200); x.fillRect(200, 240, 112, 32); });

// ------------------------------------------------------------------ wspólne elementy
function flower(K, w, d, y, n, bush = true) { // krzewy i kwiaty w donicy / rabacie
  for (let i = 0; i < n; i++) { const x = K.rnd(-w / 2, w / 2), z = K.rnd(-d / 2, d / 2); if (bush && i % 5 === 0) K.bush(K.rnd(0.27, 0.36), i % 2 ? LEAF : 0x628a43, x, y + 0.14, z); else if (i % 5 < 4) { K.cyl(0.015, 0.015, 0.22, 0x4b7237, x, y, z, 'm', null, 4); K.blossom(0.1, FLOWERS[i % 4], x, y + 0.25, z); } }
}
function rail(K, x0, z0, x1, z1, y, h, c, glassC) { // balustrada tarasu
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 1.8)), alongX = Math.abs(x1 - x0) > 0.1;
  for (let i = 0; i <= n; i++) { const t = i / n; K.box(0.08, h, 0.08, c, x0 + (x1 - x0) * t, y, z0 + (z1 - z0) * t); }
  K.box(alongX ? L + 0.1 : 0.11, 0.07, alongX ? 0.11 : L + 0.1, c, (x0 + x1) / 2, y + h, (z0 + z1) / 2);
  if (glassC != null) K.box(alongX ? L : 0.03, h - 0.2, alongX ? 0.03 : L, glassC, (x0 + x1) / 2, y + 0.12, (z0 + z1) / 2, 'glass');
  else for (let i = 0; i < 4; i++) K.box(alongX ? L : 0.03, 0.03, alongX ? 0.03 : L, c, (x0 + x1) / 2, y + 0.2 + i * 0.24, (z0 + z1) / 2);
}
function stringLights(K, a, b, sag = 0.5) { let p = a; const n = 10; for (let i = 1; i <= n; i++) { const t = i / n, q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * PI) * sag, a[2] + (b[2] - a[2]) * t]; K.bar(p, q, 0.012, 0x202226); if (i < n) K.ball(0.07, 0xffd78a, q[0], q[1] - 0.08, q[2], 'glow'); p = q; } }
function parasol(K, x, y, z, c1, c2) { K.cyl(0.03, 0.03, 2.4, STEEL, x, y, z); K.cyl(0.25, 0.28, 0.1, 0x59626e, x, y, z); for (let i = 0; i < 8; i++) { const g = new THREE.CylinderGeometry(0.02, 1.5, 0.5, 1, 1, true, i * PI / 4, PI / 4); K.put(g, i % 2 ? c1 : c2, x, y + 2.25, z); const g2 = new THREE.CylinderGeometry(0.02, 1.49, 0.49, 1, 1, true, i * PI / 4, PI / 4); g2.index.array.reverse(); const n = g2.attributes.normal; for (let k = 0; k < n.count * 3; k++) n.array[k] *= -1; K.put(g2, i % 2 ? c1 : c2, x, y + 2.24, z); } K.cyl(0.55, 0.55, 0.05, 0xf2efe8, x, y + 0.72, z, 'm', null, 20); for (let i = 0; i < 3; i++) K.at(x + Math.sin(i * 2.1) * 0.95, y, z + Math.cos(i * 2.1) * 0.95, i * 2.1, () => { K.box(0.45, 0.05, 0.45, 0x8a5a35, 0, 0.42, 0); K.box(0.45, 0.45, 0.05, 0x8a5a35, 0, 0.45, 0.21); for (const a of [-0.19, 0.19]) for (const b of [-0.19, 0.19]) K.box(0.04, 0.42, 0.04, 0x33373d, a, 0, b); }); }
function dish(K, x, y, z, r, ry) { K.at(x, y, z, ry, () => { K.cyl(0.05, 0.05, 0.9, 0x6b7280, 0, 0, 0); const g = new THREE.SphereGeometry(r, 14, 5, 0, PI * 2, 0, 0.75); g.scale(1, -1, 1); g.index.array.reverse(); const q = g.attributes.normal; for (let i = 0; i < q.count; i++) q.setY(i, -q.getY(i)); g.translate(0, r, 0); K.put(g, 0xe3e6ea, 0, 1, 0, 'm', [1.1, 0, 0]); const b = new THREE.SphereGeometry(r, 14, 5, 0, PI * 2, 0, 0.75); b.scale(1, -1, 1); b.translate(0, r, 0); const nn = b.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, -nn.getX(i), nn.getY(i), -nn.getZ(i)); K.put(b, 0xc3c8ce, 0, 1, 0, 'm', [1.1, 0, 0]); K.bar([0, 1, 0], [0, 1.35, r * 0.75], 0.02, 0x59626e); }); }
function acUnit(K, x, y, z) { K.box(1.7, 1, 1.2, 0xc3c9cf, x, y + 0.12, z); K.box(1.8, 0.12, 1.3, 0x7b838c, x, y, z); K.cyl(0.42, 0.42, 0.05, 0x2f353c, x, y + 1.12, z, 'm', null, 18); for (let i = 0; i < 5; i++) K.box(1.5, 0.06, 0.03, 0x858d96, x, y + 0.28 + i * 0.15, z + 0.61); }
function crate(K, x, y, z, w, h, d, ry = 0) { K.at(x, y, z, ry, () => { K.box(w, h, d, 0x9a7146, 0, 0, 0); for (const s of [-1, 1]) for (const yy of [0, h - 0.1]) { K.box(w + 0.06, 0.1, 0.05, 0x7d5833, 0, yy, s * (d / 2 + 0.01)); K.box(0.05, 0.1, d + 0.06, 0x7d5833, s * (w / 2 + 0.01), yy, 0); } }); }
function tire(K, x, y, z, rot = [PI / 2, 0, 0]) { K.ring(0.32, 0.12, 0x202225, x, y, z, 'm', rot); }

// ramy, parapety (i kraty) prawdziwych okien z planu
function windowTrim(K, P, list, floorY, up, c, { grille = false, sill = c } = {}) {
  const zF = P.back + P.D, zB = P.back, xl = up ? P.up[0] : -P.W / 2, xr = up ? P.up[1] : P.W / 2;
  for (const [s, t, w, y0, y1] of list) {
    const [x, z, ry] = s === 'F' ? [t, zF, 0] : s === 'B' ? [t, zB, PI] : s === 'L' ? [xl, t + P.back, -PI / 2] : [xr, t + P.back, PI / 2];
    K.at(x, floorY, z, ry, () => {
      for (const q of [-1, 1]) K.box(0.14, y1 - y0 + 0.28, 0.16, c, q * (w / 2 + 0.07), y0 - 0.14, 0.04);
      K.box(w + 0.28, 0.14, 0.16, c, 0, y1, 0.04); K.box(w + 0.5, 0.1, 0.34, sill, 0, y0 - 0.14, 0.12);
      const n = Math.max(1, Math.round(w / 1.5)); for (let i = 1; i < n; i++) K.box(0.07, y1 - y0, 0.09, c, -w / 2 + i * w / n, y0, 0.0);
      if (grille) { for (let q = -w / 2 + 0.2; q < w / 2; q += 0.32) K.cyl(0.018, 0.018, y1 - y0, 0x1c1c1e, q, y0, 0.16, 'm', null, 5); for (const yy of [y0 + 0.3, y1 - 0.3]) K.box(w + 0.1, 0.04, 0.04, 0x1c1c1e, 0, yy, 0.16); }
    });
  }
}
// pas wokół bryły (cokół, gzyms, pas między piętrami); skip – przerwy z przodu [x0, x1]
function belt(K, x0, x1, z0, z1, y, h, out, c, { skip = [], k, sides = 'FBLR' } = {}) {
  const w = x1 - x0 + out * 2, t = out + 0.05;
  if (sides.includes('B')) K.box(w, h, t, c, (x0 + x1) / 2, y, z0 - out + t / 2, k);
  if (sides.includes('L')) K.box(t, h, z1 - z0 + out * 2, c, x0 - out + t / 2, y, (z0 + z1) / 2, k);
  if (sides.includes('R')) K.box(t, h, z1 - z0 + out * 2, c, x1 + out - t / 2, y, (z0 + z1) / 2, k);
  if (sides.includes('F')) { let a = x0 - out; for (const [s, e] of [...skip].sort((p, q) => p[0] - q[0])) { if (s > a) K.box(s - a, h, t, c, (a + s) / 2, y, z1 + out - t / 2, k); a = e; } K.box(x1 + out - a, h, t, c, (a + x1 + out) / 2, y, z1 + out - t / 2, k); }
}

// ------------------------------------------------------------------ KOMENDA
function policeHouse(K, P) {
  const zF = P.back + P.D, zB = P.back, W = P.W / 2, [u0, u1] = P.up, F = P.F, top = F + P.H2;
  const openings = [[-2, 2], ...P.gates.map((g) => [g.x - g.w / 2 - 0.25, g.x + g.w / 2 + 0.25])];
  belt(K, -W, W, zB, zF, 0, 0.55, 0.12, 0x5a6472, { skip: openings });
  belt(K, -W, W, zB, zF, F - 0.34, 0.62, 0.14, NAVY); belt(K, -W, W, zB, zF, F - 0.42, 0.07, 0.17, 0x6fb4ff, { k: 'glow', skip: [[-4.6, 4.6]] });
  belt(K, u0, u1, zB, zF, top - 0.35, 0.95, 0.22, NAVY); belt(K, u0, u1, zB, zF, top + 0.58, 0.1, 0.3, 0xdfe5ec); belt(K, u0, u1, zB, zF, top - 0.43, 0.06, 0.24, 0x6fb4ff, { k: 'glow' });
  windowTrim(K, P, P.win, 0, false, 0x2c4672, { sill: 0xdfe5ec }); windowTrim(K, P, P.upWin, F, true, 0x2c4672, { sill: 0xdfe5ec });
  // pionowe lamele i narożniki
  for (const x of [u0 + 0.12, 9.05, 15.25, u1 - 0.12, -1.15, 1.15]) K.box(0.24, P.H2 - 0.35, 0.36, WHITE, x, F + 0.28, zF + 0.12);
  for (const x of [-W + 0.15, 9.05, 15.25, W - 0.15, -9.1]) K.box(0.3, F - 0.4, 0.3, 0xd3dbe5, x, 0, zF + 0.08);
  for (const x of [-W + 0.15, W - 0.15]) K.box(0.3, F - 0.4, 0.3, 0xd3dbe5, x, 0, zB - 0.08);
  for (let i = 0; i < 9; i++) K.box(0.12, P.H2 - 0.35, 0.2, 0x35558c, u1 + 0.06, F + 0.28, zB + 7 + i * 0.36);
  // portyk
  K.box(9.2, 0.42, 3.7, NAVY, 0, 3.72, zF + 1.8); K.box(9.4, 0.08, 3.9, 0xdfe5ec, 0, 4.14, zF + 1.8); K.box(8.8, 0.05, 3.3, 0xaebccb, 0, 3.68, zF + 1.8, 'glow');
  for (const s of [-1, 1]) { K.box(0.62, 3.72, 0.62, WHITE, s * 3.9, 0, zF + 3.1); K.box(0.8, 0.4, 0.8, 0x5a6472, s * 3.9, 0, zF + 3.1); K.box(0.7, 0.1, 0.7, GOLD, s * 3.9, 3.5, zF + 3.1); K.cyl(0.13, 0.13, 0.5, DARK, s * 2.3, 2.2, zF + 0.22, 'm'); K.ball(0.15, 0x7cc0ff, s * 2.3, 2.75, zF + 0.22, 'glow'); }
  K.pic(board(HQ_NAME, { w: 1400, h: 190 }), 7.4, 1.0, 0, 4.72, zF + 3.5); K.box(7.6, 1.16, 0.14, 0x101d36, 0, 4.14, zF + 3.4);
  K.box(3, 0.03, 2.2, 0x2c3440, 0, 0.05, zF + 1.4); K.pic(badgeTexture(), 1.9, 1.9, 0, 6.5, zF + 0.16, { alpha: true });
  // bramy
  for (const [i, g] of P.gates.entries()) {
    for (const s of [-1, 1]) { K.box(0.28, P.gateH + 0.2, 0.34, NAVY, g.x + s * (g.w / 2 + 0.14), 0, zF + 0.1); K.box(0.2, 1, 0.24, 0xf2b41a, g.x + s * (g.w / 2 + 0.14), 0.1, zF + 0.32); for (let k = 0; k < 3; k++) K.box(0.205, 0.14, 0.245, DARK, g.x + s * (g.w / 2 + 0.14), 0.2 + k * 0.32, zF + 0.32); }
    K.box(g.w + 0.56, 0.26, 0.34, NAVY, g.x, P.gateH, zF + 0.1); K.pic(board(`GARAŻ ${i + 1}`, { w: 640, h: 120, edge: null }), 2.4, 0.42, g.x, P.gateH + 0.34, zF + 0.32); K.box(2.5, 0.48, 0.08, 0x101d36, g.x, P.gateH + 0.1, zF + 0.26);
    K.cyl(0.12, 0.14, 0.2, 0xff9d2e, g.x + 1.9, P.gateH + 0.28, zF + 0.2, 'glow');
  }
  // tył i boki: tabliczka, rynny, kamera
  for (const [x, z] of [[-W - 0.08, zF - 0.6], [W + 0.08, zF - 0.4], [W + 0.08, zB + 0.5], [-W - 0.08, zB + 0.5]]) K.cyl(0.07, 0.07, x > 0 ? top : F, 0x8b95a1, x, 0, z, 'm', null, 8);
  for (const [x, z, y] of [[W - 0.4, zF + 0.4, 3.6], [-W + 0.5, zF + 0.4, 3.7], [u0 + 0.4, zB - 0.4, 3.6], [W - 0.4, zB - 0.4, 3.6]]) { K.box(0.2, 0.18, 0.5, WHITE, x, y, z); K.ball(0.05, 0xff4a3d, x + 0.12, y + 0.09, z, 'glow'); }
  // taras nad garażem
  const y = F + 0.2, x0 = -W + 0.14, z0 = zB + 0.14, z1 = zF - 0.14;
  for (const [a, b, c, d] of [[x0, z0, u0 - 0.1, z0], [x0, z1, u0 - 0.1, z1], [x0, z0, x0, z1]]) rail(K, a, b, c, d, y, 1.05, 0xc5cdd6, 0xa9d4f0);
  for (let i = 0; i < 9; i++) K.box(W + u0 - 0.5, 0.03, 0.9, i % 2 ? 0xa87f55 : 0x9a7048, (u0 - W) / 2, y + 0.01, zB + 5.4 + i * 0.93);
  parasol(K, -17.6, y + 0.04, zB + 11.5, 0x2456a6, WHITE); parasol(K, -13, y + 0.04, zB + 14.4, 0x2456a6, WHITE);
  for (const [x, z, w, d] of [[-21.2, zB + 7.8, 0.7, 3.4], [-21.2, zB + 14.8, 0.7, 3.4], [-15.5, zF - 0.75, 5, 0.7]]) { K.box(w, 0.55, d, 0xe6e2d8, x, y, z); K.at(x, 0, z, 0, () => flower(K, w - 0.15, d - 0.15, y + 0.5, 14)); }
  acUnit(K, -19.6, y, zB + 1.6); acUnit(K, -17, y, zB + 1.6); dish(K, -14, y, zB + 1.5, 0.85, 0.4);
  stringLights(K, [-21.7, y + 2.6, zB + 9], [u0 - 0.1, F + 3.2, zB + 9]); stringLights(K, [-21.7, y + 2.6, zF - 0.4], [u0 - 0.1, F + 3.2, zF - 2]); for (const z of [zB + 9, zF - 0.4]) K.cyl(0.04, 0.04, 2.7, 0x59626e, -21.7, y, z);
  K.box(0.12, 0.2, 2.6, NAVY, u0 - 0.1, F + 2.55, zB + P.terraceDoor[0]); K.box(1.1, 0.08, 2.8, 0xdfe5ec, u0 - 0.6, F + 2.75, zB + P.terraceDoor[0]);
  // dach: panele, klimatyzacja, maszt radiowy, koguty
  const r = top + 0.05; for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { K.box(2.6, 0.06, 1.5, 0x1b2c4f, 11.4 + i * 2.8, r + 0.5, zB + 3 + j * 3, 'm', [0.42, 0, 0]); K.box(2.66, 0.04, 1.56, 0xc3cad2, 11.4 + i * 2.8, r + 0.46, zB + 3 + j * 3, 'm', [0.42, 0, 0]); for (const s of [-1, 1]) K.box(0.05, 0.6, 0.05, 0x6b7280, 11.4 + i * 2.8 + s, r, zB + 2.5 + j * 3); }
  acUnit(K, 4, r, zB + 4); acUnit(K, 6.4, r, zB + 4); K.box(3.4, 2.1, 2.8, 0xd3dbe5, -4, r, zB + 4.6); K.box(3.7, 0.16, 3.1, NAVY, -4, r + 2.1, zB + 4.6); K.box(0.9, 1.8, 0.06, 0x3a4a63, -4, r, zB + 6.03);
  K.at(-4, r + 2.2, zB + 4.6, 0, () => { const H = 8.5, c = 0xd64545; for (const [a, b] of [[-0.5, -0.4], [0.5, -0.4], [0, 0.5]]) K.bar([a, 0, b], [a * 0.15, H, b * 0.15], 0.045, c); for (let i = 0; i < 7; i++) { const t = i / 7, s = 1 - t * 0.85, q = [[-0.5, -0.4], [0.5, -0.4], [0, 0.5]]; for (let k = 0; k < 3; k++) { const a = q[k], b = q[(k + 1) % 3], s2 = 1 - (t + 1 / 7) * 0.85; K.bar([a[0] * s, t * H, a[1] * s], [b[0] * s2, (t + 1 / 7) * H, b[1] * s2], 0.022, i % 2 ? WHITE : c); } } K.ball(0.16, 0xff3b30, 0, H + 0.1, 0, 'glow'); for (const h of [5, 6.6]) K.box(0.1, 1.1, 0.35, WHITE, 0.3, h, 0); });
  dish(K, 0.5, r, zF - 3, 1.1, 0.3);
  for (const [x, c] of [[u0 + 0.5, 0x2f7bff], [u1 - 0.5, 0xff3b30]]) { K.cyl(0.22, 0.26, 0.12, DARK, x, top + 0.68, zF - 0.3); K.cyl(0.18, 0.2, 0.34, c, x, top + 0.8, zF - 0.3, 'glow'); }
}

// ------------------------------------------------------------------ KRYJÓWKA (3 odmiany)
function thiefHouse(K, P, b, S) {
  const zF = P.back + P.D, zB = P.back, W = P.W / 2, [u0, u1] = P.up, F = P.F, top = F + P.H2, v = b.index % 3, g = P.gates[0], D = P.door.x;
  const IRON = 0x2c2a2a, trim = [0x3a2219, 0x2d2622, 0x33302c][v], stone = [0x8d8172, 0x6e675e, 0x7c7a76][v], aw = [[0xb03a2e, 0xf0e4cf], [0x2f6b4f, 0xf0e4cf], [0x5b4691, 0xf0e4cf]][v];
  belt(K, -W, W, zB, zF, 0, 0.7, 0.14, stone, { skip: [[D - 1.85, D + 1.85], [g.x - g.w / 2 - 0.3, g.x + g.w / 2 + 0.3]] });
  belt(K, -W, W, zB, zF, F - 0.3, 0.08, 0.2, IRON); belt(K, -W, W, zB, zF, F - 0.22, 0.36, 0.1, 0x3b3735); belt(K, -W, W, zB, zF, F + 0.14, 0.08, 0.2, IRON);
  for (let x = -W + 0.5; x < W; x += 0.9) K.ball(0.05, 0x5a5552, x, F - 0.03, zF + 0.13);
  belt(K, u0, u1, zB, zF, top - 0.2, 0.75, 0.16, trim); belt(K, u0, u1, zB, zF, top + 0.52, 0.12, 0.3, stone); for (let x = u0 + 0.3; x < u1; x += 0.7) for (const z of [zF + 0.24, zB - 0.24]) K.box(0.26, 0.26, 0.22, stone, x, top + 0.27, z);
  windowTrim(K, P, P.win, 0, false, trim, { grille: true, sill: stone }); windowTrim(K, P, P.upWin, F, true, trim, { sill: stone });
  // narożniki z ciosów
  for (const [x, z, y0, y1] of [[-W, zF, 0.7, F - 0.35], [W, zF, 0.7, top - 0.25], [W, zB, 0.7, top - 0.25], [-W, zB, 0.7, F - 0.35], [u0, zF, F + 0.25, top - 0.25], [u0, zB, F + 0.25, top - 0.25]]) for (let y = y0, i = 0; y < y1 - 0.2; y += 0.42, i++) K.box(i % 2 ? 0.7 : 0.44, 0.38, i % 2 ? 0.44 : 0.7, stone, x - Math.sign(x + 0.1 - (x === u0 ? 100 : 0)) * 0.12, y, z - Math.sign(z - (zF + zB) / 2) * 0.12);
  // wejście: kamienna opaska, markiza w pasy, kinkiety, neon z nazwą meliny
  for (const s of [-1, 1]) { K.box(0.4, 3.0, 0.36, stone, D + s * 1.85, 0, zF + 0.1); K.cyl(0.05, 0.05, 0.4, IRON, D + s * 2.35, 2.35, zF + 0.3, 'm', [PI / 2, 0, 0]); K.cyl(0.16, 0.2, 0.3, IRON, D + s * 2.35, 2.45, zF + 0.5); K.ball(0.12, 0xffc46b, D + s * 2.35, 2.4, zF + 0.5, 'glow'); }
  const n = 12, aW = 5.4; for (let i = 0; i < n; i++) { const x = D - aW / 2 + (i + 0.5) * aW / n; K.box(aW / n, 0.05, 2.1, aw[i % 2], x, 3.2, zF + 1.0, 'm', [0.36, 0, 0]); K.box(aW / n - 0.02, 0.3, 0.04, aw[i % 2], x, 2.6, zF + 1.98); } for (const s of [-1, 1]) K.bar([D + s * 2.6, 2.3, zF + 0.1], [D + s * 2.6, 2.86, zF + 1.95], 0.03, IRON);
  K.box(3, 0.03, 1.8, 0x3a2c22, D, 0.05, zF + 1.1);
  K.pic(board(b.name.toUpperCase(), { w: 900, h: 170, bg: '#2a1812', edge: '#c8a24a', fg: '#f6e3bd' }), 3, 0.57, D, 5.9 + 0.1, zF + 0.16, { lit: true }); K.box(3.12, 0.7, 0.1, 0x1b100b, D, 5.65, zF + 0.09);
  // duży neon na dachu
  const nx = 12, ny = top + 0.7; K.box(9, 2.2, 0.12, 0x1a1512, nx - 0.5, ny + 0.5, zF - 0.7); for (const x of [nx - 4.4, nx - 0.5, nx + 3.4]) { K.box(0.14, 2.9, 0.14, IRON, x, ny - 0.4, zF - 0.85); K.bar([x, ny + 2, zF - 0.85], [x, ny - 0.5, zF - 2.6], 0.05, IRON); }
  K.pic(neonTexture(S.neon[0], S.neon[1]), 8.6, 2.1, nx - 0.5, ny + 1.6, zF - 0.62); { const m = K.pics.at(-1); m.material.color.set(0xffffff); m.material.transparent = true; m.material.blending = THREE.AdditiveBlending; m.material.depthWrite = false; }
  belt(K, nx - 5, nx + 4, zF - 0.76, zF - 0.64, ny + 0.46, 0.06, 0.02, S.neon2, { k: 'glow', sides: 'F' }); belt(K, nx - 5, nx + 4, zF - 0.76, zF - 0.64, ny + 2.68, 0.06, 0.02, S.neon2, { k: 'glow', sides: 'F' });
  // brama warsztatu
  for (const s of [-1, 1]) { K.box(0.32, P.gateH + 0.1, 0.4, stone, g.x + s * (g.w / 2 + 0.16), 0, zF + 0.1); tire(K, g.x + s * (g.w / 2 + 0.2), 0.45, zF + 0.4, [0, 0, 0]); }
  K.box(g.w + 0.9, 0.3, 0.4, IRON, g.x, P.gateH, zF + 0.1); K.pic(board('WARSZTAT', { bg: '#2a1812', edge: '#f2b41a', fg: '#ffe2a3', w: 900, h: 170 }), 3.6, 0.68, g.x, F + 0.72, zF + 0.16, { lit: true }); K.box(3.8, 0.84, 0.1, 0x1b100b, g.x, F + 0.3, zF + 0.09); for (const s of [-1, 1]) { K.bar([g.x + s * 1.2, F + 1.2, zF + 0.1], [g.x + s * 1.2, F + 1.35, zF + 0.7], 0.025, IRON); K.cyl(0.06, 0.18, 0.16, IRON, g.x + s * 1.2, F + 1.22, zF + 0.7); K.ball(0.08, 0xffd08a, g.x + s * 1.2, F + 1.2, zF + 0.7, 'glow'); }
  // graffiti i plakaty
  const G = [['CZEŚĆ!', '#ff5d8f', '#ffc53d'], ['ŁUP', '#39d98a', '#38bdf8'], ['SZAJKA', '#a78bfa', '#ff6b5e']], gr = (i) => graffiti(...G[(v + i) % 3]);
  K.at(-W, 0, zB + 7.4, -PI / 2, () => K.pic(gr(0), 4.6, 1.92, -0.3, 1.9, 0.05, { lit: true, alpha: true })); K.at(W, 0, zB + 4.9, PI / 2, () => K.pic(gr(1), 6.4, 2.6, 0.4, 2.1, 0.05, { lit: true, alpha: true })); K.at(5, 0, zB, PI, () => K.pic(gr(2), 7, 2.9, 0, 2.1, 0.05, { lit: true, alpha: true }));
  K.pic(posterTexture('wanted'), 0.62, 0.92, -7.1, 1.9, zF + 0.05, { lit: true }); K.pic(posterTexture('wanted'), 0.62, 0.92, 8.6, 1.9, zF + 0.05, { lit: true });
  // schody pożarowe z boku
  K.at(W, 0, zB + 12.6, PI / 2, () => { K.box(4.8, 0.08, 1.2, IRON, 0, F + 0.3, 0.7); rail(K, -2.35, 1.25, -2.1, 1.25, F + 0.35, 0.95, IRON); rail(K, -1.3, 1.25, 2.35, 1.25, F + 0.35, 0.95, IRON); rail(K, -2.35, 0.1, -2.35, 1.25, F + 0.35, 0.95, IRON); for (const s of [-1, 1]) { K.bar([s * 2, F + 0.3, 1.2], [s * 2, F - 0.9, 0.1], 0.04, IRON); K.box(0.06, top - F + 0.6, 0.06, IRON, 1.7 + s * 0.26, F + 0.35, 0.22); K.box(0.06, F + 0.3, 0.06, IRON, -1.7 + s * 0.26, 0, 1.0); } for (let y = F + 0.6; y < top + 0.6; y += 0.32) K.box(0.5, 0.04, 0.04, IRON, 1.7, y, 0.22); for (let y = 0.3; y < F + 0.2; y += 0.32) K.box(0.5, 0.04, 0.04, IRON, -1.7, y, 1.0); });
  for (const [x, z, h] of [[u1 + 0.1, zB + 0.8, top], [-W - 0.1, zF - 0.8, F], [u0 - 0.1, zB + 0.9, top]]) { if (h === top && x < 0) K.cyl(0.07, 0.07, top - F, 0x5d4a3c, x, F, z, 'm', null, 8); else K.cyl(0.07, 0.07, h, 0x5d4a3c, x, 0, z, 'm', null, 8); }
  // bluszcz
  for (let i = 0; i < 24; i++) { const t = K.rnd(), y = K.rnd(0.2, 3.9) * (1 - t * 0.5); K.bush(K.rnd(0.24, 0.38), i % 3 ? 0x456b35 : 0x5c8443, W - 0.5 - t * 1.3, y, zF + 0.08); }
  // taras: kanapa, grill, skrzynki, parasol
  const y = F + 0.2, x0 = -W + 0.14, z0 = zB + 0.14, z1 = zF - 0.14;
  for (const [a, bb, c, d] of [[x0, z0, u0 - 0.1, z0], [x0, z1, u0 - 0.1, z1], [x0, z0, x0, z1]]) rail(K, a, bb, c, d, y, 1.05, IRON);
  for (let i = 0; i < 8; i++) K.box(W + u0 - 0.5, 0.03, 0.9, i % 2 ? 0x7a5a3c : 0x6b4d33, (u0 - W) / 2, y + 0.01, zB + 6.6 + i * 0.93);
  parasol(K, -14.6, y + 0.04, zB + 12.8, ...aw); sofa(K, -9.6, y, zF - 1.1, PI, S.sofa); crate(K, -9.6, y, zF - 2.8, 1.2, 0.5, 0.8); crate(K, -16.8, y, zB + 1.4, 1.3, 1.1, 1.2, 0.2); crate(K, -16.6, y + 1.1, zB + 1.5, 0.9, 0.8, 0.9, -0.3); crate(K, -15.2, y, zB + 1.2, 1, 0.9, 1);
  K.at(-17, y, zB + 8.4, PI / 2, () => { for (const s of [-0.35, 0.35]) for (const q of [-0.2, 0.2]) K.box(0.04, 0.75, 0.04, IRON, s, 0, q); K.cyl(0.28, 0.28, 0.95, 0x1c1c1e, 0, 0.9, 0, 'm', [0, 0, PI / 2]); K.box(0.8, 0.02, 0.36, 0xff7a2e, 0, 1.02, 0, 'glow'); K.box(0.95, 0.03, 0.03, STEEL, 0, 1.12, 0.2); });
  dish(K, -11, y, zB + 1.4, 0.8, 2.6); dish(K, u1 - 2.4, top + 0.05, zB + 2.4, 1.1, 0.5); dish(K, u1 - 4.6, top + 0.05, zB + 2, 0.7, -0.4);
  for (const z of [zB + 9.4, zF - 0.3]) { K.cyl(0.04, 0.04, 2.7, IRON, x0 + 0.1, y, z); stringLights(K, [x0 + 0.1, y + 2.7, z], [u0 - 0.1, F + 3.1, z - 0.4]); }
  K.box(0.12, 0.2, 2.6, trim, u0 - 0.1, F + 2.4, zB + P.terraceDoor[0]);
  // dach: w każdej kryjówce co innego
  const r = top + 0.05; acUnit(K, 3, r, zB + 3); K.box(0.9, 1.7, 0.9, 0x7a4334, -3.6, r, zB + 3.4); K.box(1.1, 0.16, 1.1, stone, -3.6, r + 1.7, zB + 3.4); for (const s of [-0.2, 0.2]) K.cyl(0.13, 0.15, 0.4, 0xa9583d, -3.6 + s, r + 1.86, zB + 3.4);
  if (v === 0) K.at(0, r, zB + 9, 0, () => { for (const a of [-1, 1]) for (const c of [-1, 1]) K.box(0.16, 2, 0.16, IRON, a, 0, c); K.box(2.6, 0.14, 2.6, 0x5b4029, 0, 2, 0); K.cyl(1.4, 1.5, 2.3, 0x8a5f3a, 0, 2.14, 0, 'm', null, 14); for (const h of [2.5, 3.2, 3.9]) K.cyl(1.49, 1.51, 0.08, IRON, 0, h, 0, 'm', null, 14); K.cyl(0.05, 1.65, 0.9, 0x4a3a30, 0, 4.44, 0, 'm', null, 14); });
  else if (v === 1) { for (let i = 0; i < 4; i++) K.at(-3 + i * 2.6, r, zB + 9, 0, () => { K.box(1.6, 0.4, 3, 0x6b4d33, 0, 0, 0); for (let k = 0; k < 12; k++) K.ball(K.rnd(0.2, 0.32), k % 3 ? 0x4f7a3a : 0x6f9a48, K.rnd(-0.6, 0.6), 0.55, K.rnd(-1.2, 1.2)); for (let k = 0; k < 5; k++) K.ball(0.08, 0xd8432f, K.rnd(-0.6, 0.6), 0.78, K.rnd(-1.2, 1.2)); }); } // warzywniak na dachu
  else { K.cyl(2.2, 2.2, 0.7, 0x3f7fb5, 0.5, r, zB + 9, 'm', null, 20); K.cyl(2.05, 2.05, 0.06, 0x7fd6f2, 0.5, r + 0.68, zB + 9, 'm', null, 20); K.ring(0.42, 0.15, 0xff7aa8, 1.1, r + 0.8, zB + 9.4, 'm', [PI / 2, 0, 0]); for (const s of [0, 1]) K.at(-3.4, r, zB + 8 + s * 1.6, PI / 2, () => { K.box(0.7, 0.1, 1.7, aw[s], 0, 0.35, 0); K.box(0.7, 0.8, 0.1, aw[s], 0, 0.38, -0.8, 'm', [-0.5, 0, 0]); }); } // basen
}
function sofa(K, x, y, z, ry, c) { K.at(x, y, z, ry, () => { K.box(2.3, 0.4, 0.9, c, 0, 0.08, 0); K.box(2.3, 0.5, 0.24, c, 0, 0.42, -0.36); for (const s of [-1, 1]) { K.box(0.24, 0.62, 0.92, c, s * 1.1, 0.08, 0); K.box(0.94, 0.14, 0.66, new THREE.Color(c).multiplyScalar(1.25), s * 0.49, 0.46, 0.08); } }); }

// ------------------------------------------------------------------ podwórko (kolizje: b.yard w map.js)
const YARD_KIT = {
  booth: (K, w, d) => { K.box(w, 0.9, d, NAVY, 0, 0, 0); for (const a of [-1, 1]) for (const c of [-1, 1]) K.box(0.16, 2.6, 0.16, WHITE, a * (w / 2 - 0.08), 0, c * (d / 2 - 0.08)); K.box(w - 0.1, 1.5, d - 0.1, 0xa9d4f0, 0, 0.95, 0, 'glass'); K.box(w + 0.7, 0.2, d + 0.7, NAVY, 0, 2.6, 0); K.box(w + 0.76, 0.06, d + 0.76, 0xdfe5ec, 0, 2.8, 0); K.box(w - 0.3, 0.05, 0.6, 0xb08a5a, 0, 0.95, d / 2 - 0.4); K.box(0.5, 0.36, 0.05, DARK, 0.3, 1.05, d / 2 - 0.5); K.pic(board('WARTOWNIA', { w: 600, h: 120, edge: null }), 2.2, 0.44, 0, 0.5, d / 2 + 0.03); K.cyl(0.14, 0.16, 0.24, 0x2f7bff, 0, 2.86, 0, 'glow'); K.box(w - 0.6, 0.05, w - 0.6, 0xfff3d6, 0, 2.54, 0, 'glow'); },
  barrier: (K) => { K.box(0.5, 1.05, 0.5, 0xf2b41a, 0, 0, 0); K.box(0.54, 0.1, 0.54, DARK, 0, 1, 0); K.at(0, 0.95, 0, 0, () => { const a = 1.25; for (let i = 0; i < 9; i++) { const t = 0.3 + i * 0.9; K.box(0.9, 0.12, 0.08, i % 2 ? WHITE : 0xd22f3c, Math.cos(a) * -t, Math.sin(a) * t, 0, 'm', [0, 0, -a]); } }); }, // szlaban zawsze otwarty
  planter: (K, w, d) => { K.box(w, 0.6, d, 0xe6e2d8, 0, 0, 0); K.box(w + 0.1, 0.1, d + 0.1, 0xcfc9bb, 0, 0.55, 0); K.box(w - 0.2, 0.05, d - 0.2, 0x4a3526, 0, 0.62, 0); flower(K, w - 0.4, d - 0.4, 0.66, 26); },
  flagpole: (K, w, d, h, i) => { K.cyl(0.34, 0.42, 0.3, 0xcfc9bb, 0, 0, 0); K.cyl(0.05, 0.08, h, 0xdfe3e8, 0, 0.3, 0, 'm', null, 10); K.ball(0.13, GOLD, 0, h + 0.38, 0); const g = new THREE.PlaneGeometry(2.6, 1.6, 10, 1), p = g.attributes.position; for (let k = 0; k < p.count; k++) p.setZ(k, Math.sin((p.getX(k) + 1.3) * 2.1) * 0.13); g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: flagTex(['pl', 'eu', 'police'][i % 3]), side: THREE.DoubleSide })); m.applyMatrix4(K.stack.at(-1).clone().multiply(new THREE.Matrix4().setPosition(1.36, h - 0.7, 0))); m.castShadow = true; K.pics.push(m); },
  monument: (K, w) => { K.box(w, 0.3, w, 0x9aa3ad, 0, 0, 0); K.box(w - 0.6, 0.3, w - 0.6, 0xb6bec7, 0, 0.3, 0); K.box(1.1, 1.3, 1.1, 0x4b5563, 0, 0.6, 0); K.box(1.3, 0.12, 1.3, 0xb6bec7, 0, 1.9, 0); K.pic(board('POMAGAMY I CHRONIMY', { w: 700, h: 260, bg: '#33291a' }), 0.94, 0.35, 0, 1.3, 0.56); const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.34 : 0.85, a = i * PI / 5; sh[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); } K.put(new THREE.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: false }), GOLD, 0, 2.86, -0.11); for (const s of [0, 1, 2, 3]) K.at(0, 0, 0, s * PI / 2, () => K.at(0, 0, w / 2 - 0.02, 0, () => flower(K, w - 0.5, 0.2, 0.32, 7, false))); },
  dumpster: (K, w, d) => { K.at(0, 0, 0, w > d ? 0 : PI / 2, () => { const L = Math.max(w, d), q = Math.min(w, d); K.box(L, 1.1, q, 0x3d6b4a, 0, 0.16, 0); for (let i = 0; i < 6; i++) K.box(0.08, 1, q + 0.08, 0x31573c, -L / 2 + 0.3 + i * (L - 0.6) / 5, 0.2, 0); K.box(L + 0.06, 0.1, q + 0.06, 0x23282f, 0, 1.26, 0, 'm', [0.06, 0, 0]); for (const s of [-1, 1]) K.cyl(0.12, 0.12, q * 0.9, DARK, s * (L / 2 - 0.3), 0.12, 0, 'm', [PI / 2, 0, 0]); for (let i = 0; i < 3; i++) K.ball(0.3, 0x22252a, L / 2 + 0.4, 0.22, -0.3 + i * 0.4, 'm', 0.8); }); },
  generator: (K, w, d, h) => { K.box(w + 0.2, 0.2, d + 0.2, 0x8b939c, 0, 0, 0); K.box(w, h - 0.3, d, 0xe0a928, 0, 0.2, 0); K.box(w + 0.04, 0.12, d + 0.04, DARK, 0, h - 0.12, 0); for (let i = 0; i < 6; i++) K.box(1.3, 0.05, 0.04, DARK, -0.8, 0.5 + i * 0.18, d / 2 + 0.01); K.box(0.7, 0.9, 0.05, 0x3b424b, 0.9, 0.6, d / 2 + 0.02); K.ball(0.05, 0x4ade80, 0.75, 1.3, d / 2 + 0.06, 'glow'); K.cyl(0.08, 0.08, 0.7, 0x59626e, 1.2, h, -0.4); },
  yardBench: (K, w, d) => { for (const z of [-0.2, 0, 0.2]) K.box(w, 0.06, 0.16, 0x9b6b3f, 0, 0.44, z); for (const y of [0.62, 0.82]) K.box(w, 0.14, 0.05, 0x9b6b3f, 0, y, -d / 2 + 0.02); for (const s of [-1, 1]) { K.box(0.07, 0.44, d - 0.1, DARK, s * (w / 2 - 0.2), 0, 0); K.box(0.07, 0.6, 0.06, DARK, s * (w / 2 - 0.2), 0.4, -d / 2 + 0.05); } K.cyl(0.2, 0.17, 0.75, 0x3b424b, w / 2 + 0.6, 0, 0); },
  lampPost: (K, w, d, h, i, pol) => { K.cyl(0.18, 0.24, 0.5, DARK, 0, 0, 0); K.cyl(0.06, 0.1, h, pol ? 0x59626e : 0x3a332e, 0, 0, 0); const s = K.lampSide || 1; K.ball(0.075, pol ? 0x59626e : 0x3a332e, 0, h - 0.04, 0); K.cyl(0.04, 0.04, 1.3, pol ? 0x59626e : 0x3a332e, s * 0.62, h - 0.04, 0, 'm', [0, 0, PI / 2]); K.cyl(0.12, 0.29, 0.13, DARK, s * 1.4, h - 0.05, 0, 'm', null, 18); K.cyl(0.24, 0.2, 0.05, pol ? 0xeaf4ff : 0xffd08a, s * 1.4, h - 0.1, 0, 'glow', null, 18); },
  container: (K, w, d, h, i) => { K.at(0, 0, 0, w > d ? PI / 2 : 0, () => { const L = Math.max(w, d), q = Math.min(w, d), c = [0x9a3b2c, 0x2f5f7a][i % 2], c2 = new THREE.Color(c).multiplyScalar(0.8); K.box(q - 0.1, h - 0.2, L - 0.1, c2, 0, 0.1, 0); for (let z = -L / 2 + 0.25; z < L / 2 - 0.1; z += 0.34) for (const s of [-1, 1]) K.box(0.08, h - 0.34, 0.18, c, s * (q / 2 - 0.05), 0.17, z); for (const a of [-1, 1]) for (const b of [-1, 1]) K.box(0.16, h, 0.16, c, a * (q / 2 - 0.08), 0, b * (L / 2 - 0.08)); K.box(q, 0.12, L, c, 0, h - 0.12, 0); for (const s of [-0.7, -0.25, 0.25, 0.7]) K.cyl(0.03, 0.03, h - 0.3, STEEL, s, 0.15, L / 2, 'm', null, 6); K.at(q / 2, 0, 0, PI / 2, () => K.pic(graffiti(['BUM', 'HEJ'][i % 2], ['#facc15', '#ff5d8f'][i % 2], ['#38bdf8', '#a78bfa'][i % 2]), 3.6, 1.5, 0, 1.35, 0.03, { lit: true, alpha: true })); K.at(-q / 2, 0, 0, -PI / 2, () => K.pic(graffiti('LEWY', '#39d98a', '#facc15'), 3.6, 1.5, 0, 1.35, 0.03, { lit: true, alpha: true })); }); },
  tower: (K, w, d, h) => { const c = 0x6b4d33, y = h - 2.2; for (const a of [-1, 1]) for (const b of [-1, 1]) K.bar([a * w * 0.5, 0, b * d * 0.5], [a * w * 0.4, y + 2.1, b * d * 0.4], 0.11, c); for (const s of [-1, 1]) { K.bar([-w / 2, 0.4, s * d / 2], [w * 0.42, y, s * d * 0.42], 0.06, c); K.bar([w / 2, 0.4, s * d / 2], [-w * 0.42, y, s * d * 0.42], 0.06, c); K.bar([s * w / 2, 0.4, -d / 2], [s * w * 0.42, y, d * 0.42], 0.06, c); } K.box(w + 0.3, 0.14, d + 0.3, 0x7d5833, 0, y, 0); for (const s of [-1, 1]) { K.box(w + 0.3, 0.8, 0.08, 0x7d5833, 0, y + 0.14, s * (d / 2 + 0.1)); K.box(0.08, 0.8, d + 0.3, 0x7d5833, s * (w / 2 + 0.1), y + 0.14, 0); } K.cyl(0.05, w * 0.92, 1, 0x7f3b2a, 0, y + 2.1, 0, 'm', [0, PI / 4, 0], 4); for (let q = 0.4; q < y; q += 0.4) K.box(0.7, 0.06, 0.08, c, 0, q, d / 2 + 0.12); for (const s of [-1, 1]) K.box(0.08, y, 0.08, c, s * 0.38, 0, d / 2 + 0.12); K.at(-0.8, y + 1.05, d / 2 + 0.1, 0.5, () => { K.cyl(0.22, 0.26, 0.4, DARK, 0, 0, 0, 'm', [PI / 2, 0, 0]); K.cyl(0.21, 0.21, 0.05, 0xfff0c2, 0, 0, 0.22, 'glow', [PI / 2, 0, 0]); }); },
  // v64: samo auto to model z gry (wreck.js); tu plama oleju, pustaki pod osiami, zdjęte koła, oparta maska i skrzynka z narzędziami
  wreck: (K) => {
    const BLOCK = 0x8d8a84; K.cyl(0.95, 0.95, 0.012, 0x17181a, 0.1, 0.03, 1.5, 'm', null, 16); K.cyl(0.4, 0.4, 0.012, 0x1d1e20, 0.9, 0.03, 0.7, 'm', null, 12);
    for (const [x, z, n] of [[0.62, 1.42, 2], [0.62, -1.42, 2], [-0.62, -1.42, 2]]) for (let i = 0; i < n; i++) { K.box(0.46, 0.17, 0.24, BLOCK, x, i * 0.18, z, 'm', [0, i ? 0.25 : -0.1, 0]); for (const s of [-1, 1]) K.box(0.13, 0.174, 0.12, 0x4a4844, x + s * 0.1, i * 0.18, z, 'm', [0, i ? 0.25 : -0.1, 0]); }
    const w = (x, y, z, rot) => { tire(K, x, y, z, rot); K.cyl(0.2, 0.2, 0.1, 0x8b9299, x, y, z, 'm', [rot[0] - PI / 2, rot[1], rot[2]], 14); };
    w(1.62, 0.13, -1.0, [PI / 2, 0, 0]); w(1.55, 0.38, -0.95, [PI / 2, 0.12, 0]); w(1.75, 0.42, 1.25, [0.25, PI / 2, 0]);
    K.box(0.55, 0.22, 0.28, 0xb3261e, -1.55, 0, 1.9, 'm', [0, 0.4, 0]); K.box(0.3, 0.04, 0.04, 0x2b2f35, -1.55, 0.27, 1.9, 'm', [0, 0.4, 0]); for (const [x, z, a] of [[-1.35, 1.35, 0.6], [-1.6, 1.25, -0.4]]) K.box(0.05, 0.03, 0.34, STEEL, x, 0.02, z, 'm', [0, a, 0]);
  },
  fireBarrel: (K) => { K.cyl(0.32, 0.32, 0.95, 0x6b3d26, 0, 0, 0, 'm', null, 14); for (const y of [0.3, 0.62]) K.cyl(0.335, 0.335, 0.04, 0x4a2a1a, 0, y, 0, 'm', null, 14); K.cyl(0.27, 0.27, 0.05, 0xff6a1a, 0, 0.93, 0, 'glow', null, 14); for (let i = 0; i < 7; i++) K.put(new THREE.ConeGeometry(K.rnd(0.07, 0.13), K.rnd(0.35, 0.75), 5), i % 2 ? 0xffb02e : 0xff7a1e, Math.sin(i * 2.4) * 0.15, 1.15, Math.cos(i * 2.4) * 0.15, 'glow'); for (let i = 0; i < 5; i++) K.box(0.05, 0.05, 0.06, 0xff8a2e, 0, 0.12 + i * 0.03, 0.31, 'glow'); },
  yardSofa: (K, w, d, h, i, pol, S) => { sofa(K, 0, 0, 0, PI, S.sofa); crate(K, 0.2, 0, -1.5, 0.9, 0.4, 0.6, 0.2); for (let q = 0; q < 3; q++) K.cyl(0.04, 0.04, 0.2, q % 2 ? 0x2f6b4f : 0x7a4b22, -0.1 + q * 0.2, 0.4, -1.5); },
  tireStack: (K) => { for (const [x, z, n] of [[-0.4, -0.4, 5], [0.42, -0.2, 4], [-0.1, 0.45, 3]]) for (let i = 0; i < n; i++) tire(K, x + K.rnd(-0.04, 0.04), 0.13 + i * 0.24, z); },
  pallets: (K, w, d, h, i) => { for (let k = 0; k < 4; k++) { for (let q = 0; q < 5; q++) K.box(w * 0.55, 0.03, 0.18, 0xb08a5a, -w * 0.2, 0.12 + k * 0.16, -d / 2 + 0.16 + q * (d - 0.32) / 4); for (const s of [-1, 0, 1]) K.box(0.1, 0.1, d, 0x8f6c43, -w * 0.2 + s * w * 0.24, 0.02 + k * 0.16, 0); } crate(K, w * 0.3, 0, 0, w * 0.36, 1, d * 0.8, 0.05); crate(K, -w * 0.18, 0.66, 0, 0.9, h - 0.68, 0.9, 0.3 + i); },
  sandbags: (K, w, d) => { for (let r = 0; r < 4; r++) for (let q = 0; q < 8 - (r > 2 ? 1 : 0); q++) for (const s of r < 3 ? [-1, 1] : [0]) { const g = new THREE.IcosahedronGeometry(0.3, 1); g.scale(1, 0.48, 0.75); K.put(g, (q + r) % 2 ? 0xb8a57c : 0xa8956c, -w / 2 + 0.3 + q * 0.49 + (r % 2) * 0.22, 0.14 + r * 0.25, s * 0.24); } },
};

function yard(K, b, P, S) {
  const pol = b.team === 'police', [hw, hd] = YARD.half, g = YARD.gateHalf, zF = P.back + P.D, count = {};
  for (const q of b.yard) { const i = count[q.kind] = (count[q.kind] ?? -1) + 1; K.lampSide = q.lx > 0 && q.lx !== 12 ? -1 : 1; K.at(q.lx, 0.05, q.lz, 0, () => YARD_KIT[q.kind]?.(K, q.lw, q.ld, q.h, i, pol, S)); }
  // podjazdy przy drodze i garażu, dojście do drzwi, miejsca postojowe
  const y = 0.07, lane = pol ? 0x5b616a : 0x5a5248; const flat = (w, d, c, x, z, yy = y) => K.box(w, 0.02, d, c, x, yy - 0.01, z);
  flat(24.4, 14.8, lane, -19.5, 19.2, y + 0.002);
  const gx = P.gates.map((q) => q.x), gw = [Math.min(...gx) - 3.4, Math.max(...gx) + 3.4]; flat(gw[1] - gw[0], 26 - 4, lane, (gw[0] + gw[1]) / 2, zF + 11, y + 0.004);
  const pe = 0.9; flat(4.4, pe - zF, pol ? 0xe7e2d8 : 0x8f7f6b, P.door.x, (zF + pe) / 2, y + 0.006); for (const s of [-1, 1]) K.box(0.16, 0.12, pe - zF - 0.6, pol ? 0xbfc6ce : 0x6f6254, P.door.x + s * 2.28, 0.03, (zF + pe) / 2 + 0.3); // dojście od końca drogi do drzwi
  for (const [px, pz] of PADS) { for (const s of [-1, 1]) flat(0.14, 6.6, 0xf4f4f0, px + s * 2.9, pz, y + 0.012); flat(5.9, 0.14, 0xf4f4f0, px, pz - 3.3, y + 0.012); K.box(2.2, 0.14, 0.22, 0xf2b41a, px, 0.06, pz - 2.9); }
  K.pic(helipadTex(), 14, 14, HELIPAD[0], 0.11, HELIPAD[1], { lit: true, alpha: true, rx: -PI / 2 }); for (let i = 0; i < 12; i++) K.ball(0.1, i % 2 ? 0x7dffb0 : 0xffffff, HELIPAD[0] + Math.sin(i * PI / 6) * 7.2, 0.14, HELIPAD[1] + Math.cos(i * PI / 6) * 7.2, 'glow');
  // zieleń przy ścianach ogrodzenia i budynku
  const hedge = (x0, x1, z0, z1) => { const alongX = x1 - x0 > z1 - z0, L = alongX ? x1 - x0 : z1 - z0; K.box(x1 - x0, 0.12, z1 - z0, 0x5a4a34, (x0 + x1) / 2, 0.02, (z0 + z1) / 2); if (pol) { K.box(x1 - x0 - 0.2, 0.75, z1 - z0 - 0.4, 0x3d5f2e, (x0 + x1) / 2, 0.1, (z0 + z1) / 2); for (let i = 0, n = Math.round(L / 0.95); i < n; i++) { const t = (i + 0.5) * L / n; K.bush(K.rnd(0.42, 0.5), i % 2 ? 0x5b8842 : 0x466f34, alongX ? x0 + t : (x0 + x1) / 2 + K.rnd(-0.1, 0.1), 0.8, alongX ? (z0 + z1) / 2 + K.rnd(-0.1, 0.1) : z0 + t, { sy: 0.8 }); } } else for (let i = 0; i < L * 1.4; i++) { const t = K.rnd(0.1, L - 0.1), h = K.rnd(0.25, 0.7); K.put(new THREE.ConeGeometry(0.12, h, 4), i % 3 ? 0x7d8a45 : 0x9a8f4e, alongX ? x0 + t : K.rnd(x0, x1), 0.1 + h / 2, alongX ? K.rnd(z0, z1) : z0 + t); } };
  hedge(-hw + 0.5, -hw + 1.4, -25, 14); hedge(hw - 1.4, hw - 0.5, -6, 26); hedge(-20, 20, -hd + 0.5, -hd + 1.25); hedge(15, hw - 1.6, hd - 1.4, hd - 0.5);
  hedge(9.6, P.W / 2 - 0.4, zF + 0.25, zF + 1.05);
  // drzewka w donicach przy wejściu
  for (const s of [-1, 1]) K.at(P.door.x + s * (pol ? 6.3 : 4.4), 0.05, zF + (pol ? 3.6 : 0.9), 0, () => { K.cyl(0.42, 0.32, 0.6, pol ? 0xe6e2d8 : 0x8a4a38, 0, 0, 0); K.cyl(0.05, 0.06, 1, 0x6b4d33, 0, 0.6, 0); for (const [r, y0] of [[0.55, 1.65], [0.4, 2.2]]) K.bush(r, y0 > 2 ? 0x5b8842 : LEAF, 0, y0, 0); });
  fence(K, pol, S, b, hw, hd, g);
}
function fence(K, pol, S, b, hw, hd, g) {
  const posts = []; for (let x = -hw; x <= hw + 0.1; x += 8) { posts.push([x, -hd]); if (Math.abs(x) > g + 1) posts.push([x, hd]); } for (let z = -hd + 9; z < hd - 1; z += 9) posts.push([-hw, z], [hw, z]);
  for (const [x, z] of posts) { K.box(1.15, 2.75, 1.15, pol ? 0xdfe5ec : 0x5b4a3e, x, 0, z); K.box(1.35, 0.16, 1.35, pol ? NAVY : 0x33302c, x, 2.75, z); if (pol && Math.abs(x) + Math.abs(z) > 40) { K.box(0.3, 0.3, 0.3, 0xe9f3ff, x, 2.92, z, 'glow'); K.box(0.4, 0.06, 0.4, DARK, x, 3.22, z); } }
  const run = (x0, z0, x1, z1) => {
    const L = Math.hypot(x1 - x0, z1 - z0), alongX = Math.abs(x1 - x0) > 1, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    if (pol) { K.box(alongX ? L : 0.9, 0.3, alongX ? 0.9 : L, NAVY, cx, 1.95, cz); for (const y of [2.75, 3.45]) K.box(alongX ? L : 0.05, 0.05, alongX ? 0.05 : L, 0x3a4658, cx, y, cz); for (let t = 0.35; t < L; t += 0.55) K.box(0.035, 1.1, 0.035, 0x3a4658, x0 + (x1 - x0) * t / L, 2.5, z0 + (z1 - z0) * t / L); } else {
      for (let t = 0.4; t < L; t += 0.62) K.ring(0.33, 0.016, 0x9a9287, x0 + (x1 - x0) * t / L, 2.86, z0 + (z1 - z0) * t / L, 'm', alongX ? [0, 1.1, 0] : [0, 0.45, 0], 3, 9);
      for (let t = 3.4; t < L - 2; t += 7.3) K.at(x0 + (x1 - x0) * t / L, 0, z0 + (z1 - z0) * t / L, alongX ? 0 : PI / 2, () => { for (const s of [-1, 1]) for (let i = 0; i < 6; i++) K.box(0.4, K.rnd(1.8, 2.2), 0.06, [0x7a5a3c, 0x6b4d33, 0x86654a][i % 3], -1.2 + i * 0.46, 0.05, s * 0.47); });
    }
  };
  run(-hw, -hd, hw, -hd); run(-hw, -hd, -hw, hd); run(hw, -hd, hw, hd); run(-hw, hd, -g - 0.4, hd); run(g + 0.4, hd, hw, hd);
  // brama wjazdowa
  for (const s of [-1, 1]) { const x = s * (g + 0.7); if (pol) { K.box(1.5, 5.4, 1.5, WHITE, x, 0, hd); K.box(1.7, 0.8, 1.7, 0x5a6472, x, 0, hd); K.box(1.56, 0.3, 1.56, NAVY, x, 3.2, hd); K.box(0.12, 1.6, 0.04, 0x7cc0ff, x, 1.2, hd + 0.77, 'glow'); } else { for (const a of [-0.45, 0.45]) for (const c of [-0.45, 0.45]) K.box(0.2, 5.4, 0.2, 0x33302c, x + a, 0, hd + c); for (let i = 0; i < 5; i++) for (const q of [-0.45, 0.45]) K.bar([x - 0.45, i, hd + q], [x + 0.45, i + 1, hd + q], 0.05, 0x4a423c); K.cyl(0.3, 0.2, 0.4, 0x23201e, x, 5.4, hd); for (let i = 0; i < 4; i++) K.put(new THREE.ConeGeometry(0.13, 0.7, 5), i % 2 ? 0xffb02e : 0xff7a1e, x + Math.sin(i * 1.6) * 0.1, 6, hd + Math.cos(i * 1.6) * 0.1, 'glow'); tire(K, x + s * 0.1, 0.13, hd + 1.1); tire(K, x + s * 0.1, 0.37, hd + 1.1); } }
  const L = g * 2 + 2.9; if (pol) { K.box(L, 1.3, 0.5, NAVY, 0, 5.4, hd); K.box(L + 0.2, 0.12, 0.7, 0xdfe5ec, 0, 6.7, hd); for (const s of [1, -1]) K.at(0, 0, hd, s > 0 ? 0 : PI, () => K.pic(board(HQ_NAME, { w: 2048, h: 150, edge: null, bg: '#1f3b6d' }), 14.8, 1.08, 0, 6.05, 0.27, { lit: true })); for (const [x, c] of [[-7.6, 0x2f7bff], [7.6, 0xff3b30]]) { K.box(1.1, 0.3, 0.4, c, x, 6.82, hd, 'glow'); K.box(1.2, 0.06, 0.5, DARK, x, 7.12, hd); } } else {
    K.box(L, 0.22, 0.22, 0x33302c, 0, 5.4, hd); K.box(L, 0.22, 0.22, 0x33302c, 0, 6.6, hd); for (let i = 0; i < 14; i++) K.bar([-L / 2 + i * L / 14, i % 2 ? 6.6 : 5.5, hd], [-L / 2 + (i + 1) * L / 14, i % 2 ? 5.5 : 6.6, hd], 0.05, 0x4a423c);
    K.box(7.6, 1.5, 0.34, 0x1b100b, 0, 5.3, hd); for (const s of [1, -1]) K.at(0, 0, hd, s > 0 ? 0 : PI, () => K.pic(board(b.name.toUpperCase(), { w: 1100, h: 210, bg: '#2a1812', edge: S.neon[1], fg: '#f6e3bd', sub: '' }), 7.3, 1.36, 0, 6.05, 0.19)); for (const x of [-6.4, 6.4]) K.pic(flagTex('skull'), 2.2, 1.4, x, 4.55, hd + 0.05, { lit: true }), K.pics.at(-1).material.side = THREE.DoubleSide;
  }
}

// ------------------------------------------------------------------ cała baza
export function buildBaseExterior(root, map, b, myTeam) {
  const pol = b.team === 'police', Y = b.y ?? 0, P = b.plan, S = DENS[b.index % 3];
  // plac (kostka)
  const geo = new Geo(), c = new THREE.Color(pol ? 0xc4c8cf : 0xb3a99a), x0 = b.x - b.halfW, x1 = b.x + b.halfW, z0 = b.z - b.halfD, z1 = b.z + b.halfD, y = Y + 0.05;
  geo.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [[x0 / 4, z1 / 4], [x1 / 4, z1 / 4], [x1 / 4, z0 / 4], [x0 / 4, z0 / 4]], c);
  const plaza = new THREE.Mesh(geo.build(), worldNoise(lam({ map: TX.pavingTexture() }), { amp: 0.2 })); plaza.receiveShadow = true; root.add(plaza);
  const K = new Kit(), G = new THREE.Group(); K.seed = 11 + b.index * 97;
  if (pol) policeHouse(K, P); else thiefHouse(K, P, b, S);
  yard(K, b, P, S); K.build(G); G.position.set(b.x, Y, b.z); G.rotation.y = b.rot; root.add(G);
  // znaki nad bazą i kręgi miejsc, w których coś się robi
  const top = P.F + P.H2, mark = (name, icon, sub, col, p, yy, scale) => { const s = placeSign(name, { icon, sub, accent: col, scale }); s.position.set(p.x, Y + yy, p.z); root.add(s); };
  const lbl = (text, p, yy, bg, scale) => { const s = textSprite(text, { size: 40, bg, scale, world: true }); s.position.set(p.x, Y + yy, p.z); root.add(s); };
  mark(b.name, pol ? 'policja' : 'baza', pol ? 'KOMENDA GŁÓWNA' : 'KRYJÓWKA ZŁODZIEI', pol ? '#6cb1ff' : '#ff6b5e', b.local(4, P.back + P.D / 2), top + 6.4, 4.2);
  mark('Garaż', 'garaz', '', '#ffb020', b.local(P.garageZone[0], P.back + P.D + 1), P.F + 3.4, 1.9);
  const zones = [b.npc, b.garage.zone];
  if (b.safe) { zones.push(b.safe.zone); lbl('{pieniadze} SEJF', b.safe, 3.1, 'rgba(120,90,0,0.92)', 0.4); }
  if (b.jailDoor) { zones.push(b.jailDoor); lbl('{klodka-otwarta} DRZWI ARESZTU', b.jailDoor, 2.6, 'rgba(60,60,60,0.85)', 0.4); }
  if (pol && b.jail) lbl('{klodka-zamknieta} ARESZT', b.jail, 3.6, 'rgba(60,60,60,0.9)', 0.55);
  const ringM = new THREE.MeshBasicMaterial({ color: b.team === myTeam ? 0x22d3ee : 0x777777, transparent: true, opacity: 0.7 });
  for (const z of zones) { const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.95, 24), ringM); ring.rotation.x = -PI / 2; ring.position.set(z.x, Y + 0.24, z.z); root.add(ring); }
}
