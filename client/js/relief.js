// v76: wypukłe okna i drzwi. Fasada (textures.js) dalej ma okna namalowane na jednej płaskiej ścianie, a z bliska dochodzą na nich
// prawdziwe ramy, opaski, parapety, okiennice i tłoczone drzwi. Jeden model na układ okna, rysowany instancjami tylko wokół kamery
// (ReliefField), więc daleko nie kosztuje nic. Układ okien jest tu jeden dla rysunku i dla bryły, żeby się nie rozjechały.
import * as THREE from 'three';

export const RELIEF = { near: 34, far: 100 }; // m: do near pełny model, do far same przednie ścianki, dalej tylko rysunek
const WIN = {
  brick: { frame: '#ece9e2', trim: 0, lintel: '#cfc8bb', sill: '#cfc8bb' }, stone: { frame: '#4a4f57', trim: 14, trimC: '#c9c4ba', sill: '#c9c4ba' },
  wood: { frame: '#f4f1ea', trim: 14, trimC: '#f1ede4', sill: '#e4dfd4' }, plaster: { frame: '#f3f1ec', trim: 13, trimC: '#f0ece4', sill: '#d9d4ca' },
};
const DEF = { frame: '#e9e7e1', fw: 10, cols: 2, bar: 0.32, trim: 12, trimC: null, sill: '#c9c6bf', lintel: null, reveal: 10 };
const BLOK = { frame: '#f6f6f3', fw: 11, trim: 9, trimC: '#fbfaf7', sill: '#b9bcc0' };
export const wallKind = (style) => (WIN[style] ? style : 'plaster');
// Okna jednego kafla fasady w pikselach rysunku (512 × 512, y w dół); puste = styl bez zwykłych okien (biurowiec 0–1, hala, klatka)
export function windowsOf(style, variant = 0) {
  const W = (x, y, w, h, o) => ({ ...DEF, ...o, x, y, w, h });
  if (style === 'office') return variant === 2 ? [46, 302].map((x) => W(x, 96, 164, 300, { frame: '#3b434c', fw: 8, bar: 0, trim: 0, sill: null, reveal: 16 })) : [];
  if (style === 'blok') return variant === 0 ? [W(92, 140, 328, 226, { ...BLOK, cols: 3, bar: 0 })] : variant === 1 ? [58, 304].map((x) => W(x, 140, 150, 226, { ...BLOK, bar: 0 })) : variant === 2 ? [W(140, 92, 232, 398, { ...BLOK, bar: 0, sill: null })] : [];
  if (style === 'industrial' || style === 'wall' || style.startsWith('gable-')) return [];
  const o = WIN[wallKind(style)];
  return variant === 1 ? [74, 314].map((x) => W(x, 130, 124, 250, { ...o, cols: 1 })) : variant === 2 ? [W(150, 96, 212, 396, { ...o, bar: 0.24, sill: null })] : variant === 3 ? [W(76, 150, 360, 210, { ...o, cols: 3, bar: 0.3 })] : [W(166, 130, 180, 250, o)];
}
export const SHUTTER = { w: 74, gap: 14, wood: '#3f5a4a', plaster: '#4d6472' };
export const SHOP_WOOD = { shop0: '#24483a', shop1: '#5b2a26', shop2: '#23344d', pawn: '#4a3413', shop: '#1f4a35' };
// kolory drzwi domów: dąb, zieleń, granat, bordo, biel
export const DOOR_COLORS = [0x6d3f22, 0x2f4d3d, 0x2b3f5c, 0x6a2626, 0xd9d5ca];

// ------------------------------------------------------------------ bryły
// Rysuje w pikselach rysunku na ścianie w × h metrów; z to metry przed ścianą. low = same przednie ścianki.
class Kit {
  constructor(low, pw = 512, ph = 512, w = 4, h = 3.2) { this.low = low; this.kx = w / pw; this.ky = h / ph; this.h = h; this.p = []; this.n = []; this.c = []; }
  pt(x, y, z) { return [x * this.kx, this.h - y * this.ky, z]; }
  quad(a, b, c, d, col) { // przeciwnie do wskazówek, patrząc z ulicy
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    const q = new THREE.Color(col); for (const p of [a, b, c, a, c, d]) { this.p.push(...p); this.n.push(n[0] / l, n[1] / l, n[2] / l); this.c.push(q.r, q.g, q.b); }
  }
  // klocek od z0 do z1; b – ścięcie krawędzi w metrach (tłoczenie)
  box(x, y, w, h, z0, z1, col, b = 0) {
    b = Math.min(b, w * this.kx * 0.4, h * this.ky * 0.4);
    const bx = b / this.kx, by = b / this.ky, O = [[x, y + h], [x + w, y + h], [x + w, y], [x, y]].map(([a, c]) => this.pt(a, c, z0)), F = [[x + bx, y + h - by], [x + w - bx, y + h - by], [x + w - bx, y + by], [x + bx, y + by]].map(([a, c]) => this.pt(a, c, z1));
    this.quad(...F, col); if (this.low) return;
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(O[i], O[j], F[j], F[i], col); }
  }
  // rama szerokości t dookoła otworu x,y,w,h (na zewnątrz), ze ściętymi krawędziami
  ring(x, y, w, h, t, z0, z1, col, b = 0.012) {
    b = Math.min(b, t * Math.min(this.kx, this.ky) * 0.4); // ścięcia nie mogą się minąć na wąskiej ramie
    const bx = b / this.kx, by = b / this.ky, R = (dx, dy, z) => [[x - dx, y + h + dy], [x + w + dx, y + h + dy], [x + w + dx, y - dy], [x - dx, y - dy]].map(([a, c]) => this.pt(a, c, z));
    const o0 = R(t, t, z0), o1 = R(t - bx, t - by, z1), i1 = R(bx, by, z1), i0 = R(0, 0, z0);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(o1[i], o1[j], i1[j], i1[i], col); if (this.low) continue; this.quad(o0[i], o0[j], o1[j], o1[i], col); this.quad(i1[i], i1[j], i0[j], i0[i], col); }
  }
  // drobiazg widoczny tylko z bliska
  fine(...a) { if (!this.low) this.box(...a); }
  window({ x, y, w, h, frame, fw, cols, bar, trim, trimC, sill, lintel, reveal }) {
    if (trim) this.ring(x, y, w, h, trim, 0, 0.085, trimC || '#f4f4f4', 0.03);
    if (lintel) this.box(x - trim - 8, y - trim - 26, w + trim * 2 + 16, 28, 0, 0.11, lintel, 0.02);
    const gx = x + 3 + fw, gy = y + reveal + fw, gw = w - 6 - fw * 2, gh = h - reveal - fw * 2, cw = gw / cols;
    this.ring(gx, gy, gw, gh, fw, 0, 0.05, frame, 0.014);
    for (let i = 1; i < cols; i++) this.box(gx + cw * i - fw / 2, gy, fw, gh, 0, 0.045, frame, 0.012);
    if (bar) this.box(gx, gy + gh * bar - fw / 2, gw, fw * 0.8, 0, 0.04, frame, 0.01);
    if (cols > 1) this.fine(gx + cw + fw / 2 - 1, gy + gh * 0.6, 5, 24, 0.045, 0.085, '#9aa0a5'); // klamka
    if (sill) { this.box(x - trim - 8, y + h, w + trim * 2 + 16, 13, 0, 0.15, sill, 0.012); this.fine(x - trim, y + h + 13, w + trim * 2, 10, 0, 0.06, sill, 0.02); }
  }
  shutters({ x, y, w, h }, c) {
    for (const sx of [x - SHUTTER.w - SHUTTER.gap, x + w + SHUTTER.gap]) {
      const sw = SHUTTER.w; if (this.low) { this.box(sx, y, sw, h, 0, 0.06, c); continue; }
      this.ring(sx + 8, y + 9, sw - 16, h - 18, 8.5, 0, 0.075, c, 0.012);
      const n = 11, s = (h - 18) / n; for (let k = 0; k < n; k++) { const a = y + 9 + k * s, L = sx + 8, r = sx + sw - 8; this.quad(this.pt(L, a + s, 0.062), this.pt(r, a + s, 0.062), this.pt(r, a, 0.02), this.pt(L, a, 0.02), c); } // skośne żaluzje
    }
  }
  // tłoczona płycina: rowek dookoła i wypukły środek
  panel(x, y, w, h, z, col, dark) { this.box(x, y, w, h, z, z + 0.004, dark); this.box(x + 0.02 / this.kx, y + 0.02 / this.ky, w - 0.04 / this.kx, h - 0.04 / this.ky, z + 0.004, z + 0.03, col, 0.028); }
  build(w, h) {
    const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', this.p], ['normal', this.n], ['color', this.c]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3));
    return g.applyMatrix4(new THREE.Matrix4().makeScale(1 / w, 1 / h, 1)); // kafel = 1 × 1, rozmiar ściany daje instancja
  }
}
const tone = (c, k) => new THREE.Color(c).multiplyScalar(k);

function door(low, color) { // drzwi domu 1,2 × 2,3 m: skrzydło z czterema tłoczonymi płycinami, okienko, klamka, kopniak
  const K = new Kit(low, 120, 230, 1.2, 2.3), lite = new THREE.Color(color).getHSL({}).l > 0.5, dk = tone(color, lite ? 0.72 : 0.55), metal = lite ? 0x6b7076 : 0xd6b154;
  K.box(0, 0, 120, 230, 0, 0.035, tone(color, 0.92));
  K.ring(22, 22, 76, 66, 7, 0.035, 0.065, color, 0.014); K.box(22, 22, 76, 66, 0.035, 0.037, 0x33444f);
  if (!low) { K.quad(K.pt(26, 86, 0.039), K.pt(44, 86, 0.039), K.pt(84, 24, 0.039), K.pt(66, 24, 0.039), 0x5f7885); K.fine(57, 22, 6, 66, 0.037, 0.058, color, 0.01); }
  for (const [y, h] of [[102, 46], [156, 46]]) for (const x of [15, 65]) K.panel(x, y, 40, h, 0.035, color, dk);
  K.box(6, 210, 108, 14, 0.035, 0.045, metal, 0.004); // blacha na dole
  K.fine(107, 112, 7, 26, 0.035, 0.045, metal); K.fine(96, 117, 17, 4, 0.075, 0.095, metal); K.fine(108, 117, 5, 4, 0.045, 0.08, metal);
  for (const y of [18, 112, 200]) K.fine(1, y, 4, 13, 0.035, 0.05, metal);
  return K.build(1.2, 2.3);
}
function ground(low, kind) { // parter 8 m: witryny i wejście
  const K = new Kit(low, 1024, 512, 8, 3.2);
  if (kind === 'lobby') {
    for (let k = 0; k < 4; k++) { const x = k * 256; K.ring(x + 36, 50, 184, 432, 10, 0, 0.09, 0x262b31, 0.02); K.box(x + 124, 50, 8, 432, 0, 0.07, 0x262b31, 0.012); K.box(x + 36, 150, 184, 7, 0, 0.055, 0x262b31, 0.01); K.box(x - 22, 0, 44, 512, 0, 0.14, 0xa3a7ab, 0.04); for (const q of [112, 138]) K.fine(x + q, 250, 5, 110, 0.07, 0.13, 0xc3c9ce, 0.01); }
    return K.build(8, 3.2);
  }
  const c = SHOP_WOOD[kind] || '#2f3a44', hi = tone(c, 1.5), dk = tone(c, 0.6);
  K.box(0, 96, 1024, 9, 0, 0.12, hi, 0.03);
  for (const x of [28, 624]) {
    K.ring(x + 10, 120, 352, 302, 11, 0, 0.09, c, 0.025); for (const q of [1, 2]) K.box(x + 10 + 352 * q / 3 - 4, 120, 8, 302, 0, 0.06, c, 0.014); K.box(x + 10, 186, 352, 7, 0, 0.055, c, 0.012);
    K.box(x - 4, 432, 380, 10, 0, 0.17, 0xb4b0a6, 0.015);
    for (const q of [0, 1, 2]) { K.panel(x + 8 + q * 122, 450, 112, 50, 0.0, 0x9a968e, 0x6b6861); }
  }
  for (const x of [4, 402, 598, 1000]) { K.box(x, 105, 20, 407, 0, 0.13, c, 0.03); K.fine(x + 6, 130, 8, 290, 0.13, 0.145, hi, 0.01); }
  K.ring(440, 124, 144, 388, 8, 0, 0.1, c, 0.02); K.ring(458, 142, 108, 258, 9, 0, 0.055, hi, 0.014); K.panel(456, 414, 112, 80, 0.012, c, dk); K.fine(560, 290, 6, 100, 0.06, 0.11, 0xd9b04a, 0.008);
  return K.build(8, 3.2);
}
function facade(low, style, v) {
  const K = new Kit(low), W = windowsOf(style, v); for (const w of W) K.window(w);
  if (style === 'industrial' && v === 0) { K.ring(30, 80, 452, 76, 10, 0, 0.1, 0x4b5259, 0.02); for (let k = 1; k < 4; k++) K.box(24 + k * 115, 80, 9, 76, 0, 0.07, 0x4b5259, 0.012); }
  else if (style === 'office' && v === 0) { for (const y of [94, 414]) K.box(0, y, 512, 10, 0, 0.13, 0x3a424b, 0.02); for (let k = 0; k < 4; k++) K.box(k * 128 - 5, 104, 10, 310, 0, 0.09, 0x2b3138, 0.02); K.box(0, 330, 512, 6, 0, 0.05, 0x2b3138, 0.01); }
  else if (style === 'office' && v === 1) { for (let k = 0; k < 4; k++) K.box(k * 128 - 5, 0, 10, 512, 0, 0.16, 0xd3d8dc, 0.02); for (const y of [0, 74]) K.box(0, y, 512, 8, 0, 0.07, 0x38424d, 0.015); }
  else if (style === 'office') for (const w of W) { K.ring(w.x, w.y, w.w, w.h, 9, 0, 0.09, 0xb9b8b4, 0.03); K.box(w.x - 12, w.y + w.h, w.w + 24, 11, 0, 0.15, 0x8f9499, 0.012); }
  else if (style === 'blok') {
    if (v === 2) { for (const y of [300, 474]) K.box(112, y, 288, 12, 0.05, 0.16, 0x5b636b); for (let k = 0; k < 15; k++) K.fine(118 + k * 19.6, 312, 6, 162, 0.09, 0.12, 0x5b636b); }
    if (v === 3) { K.ring(155, 0, 202, 512, 10, 0, 0.09, 0xb7bbbd, 0.02); for (let i = 1; i < 5; i++) K.fine(151 + i * 41, 0, 5, 512, 0, 0.03, 0x8d9499); for (let j = 0; j < 12; j++) K.fine(155, j * 42.7 - 2, 202, 5, 0, 0.03, 0x8d9499); }
    if (v === 0) { K.box(430, 392, 66, 52, 0, 0.3, 0xdcdedd, 0.02); K.ring(439, 401, 34, 34, 4, 0.3, 0.32, 0x6f757a, 0.004); for (let k = 0; k < 4; k++) K.fine(439, 405 + k * 8, 34, 3, 0.3, 0.312, 0x6f757a); } // klimatyzator
  } else if (W.length && v === 0 && (style === 'plaster' || style === 'wood')) K.shutters(W[0], SHUTTER[style]);
  else if (W.length && v === 2) for (const x of [180, 262]) K.panel(x, 392, 70, 72, 0.012, WIN[wallKind(style)].frame, 0xb9b5ab); // płyciny drzwi balkonowych
  return K.build(4, 3.2);
}
const cache = new Map();
export function reliefModel(key, low) { // klucze: „styl:wariant”, „g:rodzaj parteru”, „door:kolor”
  const k = key + low; if (!cache.has(k)) { const [a, b] = key.split(':'); cache.set(k, a === 'door' ? door(low, DOOR_COLORS[+b]) : a === 'g' ? ground(low, b) : facade(low, a, +b)); }
  return cache.get(k);
}
export const hasRelief = (key) => reliefModel(key, true).attributes.position.count > 0;

// ------------------------------------------------------------------ rozmieszczenie
// Kafle ściany (tak jak UV w Geo.wall), które mieszczą się w niej w całości; w pionie liczy się środek kafla, bo ściana lokalu
// jest dzielona na wysokości sufitu. Zwraca [i, j] – numer kolumny i piętra.
export function cellsOf(ua, ub, va, vb) {
  const out = [], e = 0.02; for (let i = Math.ceil(ua - e); i + 1 <= ub + e; i++) for (let j = Math.floor(va - 0.5) + 1; j + 0.5 <= vb; j++) if (j >= 0) out.push([i + 0, j]);
  return out;
}
export class Reliefs {
  constructor() { this.sets = new Map(); }
  // kafel albo drzwi: lewy dolny róg, kierunek wzdłuż ściany (dx,dz), rozmiar; owner – część budynku, którą gra chowa
  put(key, x, y, z, dx, dz, w, h, owner = null) { let L = this.sets.get(key); if (!L) this.sets.set(key, L = []); L.push({ m: [dx * w, 0, dz * w, 0, 0, h, 0, 0, -dz, 0, dx, 0, x, y, z, 1], x: x + dx * w / 2, y: y + h / 2, z: z + dz * w / 2, owner }); }
  wall(key, x0, z0, x1, z1, yb, yt, { u0 = 0, tile, vBase = yb }, owner) {
    const len = Math.hypot(x1 - x0, z1 - z0); if (len < 1e-3 || !hasRelief(key)) return; const dx = (x1 - x0) / len, dz = (z1 - z0) / len;
    for (const [i, j] of cellsOf(u0 / tile.w, (u0 + len) / tile.w, (yb - vBase) / tile.h, (yt - vBase) / tile.h)) { const a = i * tile.w - u0; this.put(key, x0 + dx * a, vBase + j * tile.h, z0 + dz * a, dx, dz, tile.w, tile.h, owner); }
  }
  get count() { let n = 0; for (const L of this.sets.values()) n += L.length; return n; }
}
// Instancje pogrupowane w kostki 24 m; co kilka klatek (Culler) do karty idą tylko kostki wokół kamery.
const CELL = 24;
export class ReliefField {
  constructor(root, list, key, material) {
    const cells = new Map(); for (const q of list) { const k = [Math.floor(q.x / CELL), Math.floor(q.y / CELL), Math.floor(q.z / CELL), q.owner?.id ?? ''].join(); let c = cells.get(k); if (!c) cells.set(k, c = { L: [], owner: q.owner }); c.L.push(q); }
    this.cells = [...cells.values()].map(({ L, owner }) => { const a = new Float32Array(L.length * 16); L.forEach((q, i) => a.set(q.m, i * 16)); const B = new THREE.Box3().setFromPoints(L.map((q) => new THREE.Vector3(q.x, q.y, q.z))), s = B.getBoundingSphere(new THREE.Sphere()); return { a, n: L.length, owner, x: s.center.x, y: s.center.y, z: s.center.z, r: s.radius }; });
    this.lods = [false, true].map((low) => {
      const m = new THREE.InstancedMesh(reliefModel(key, low), material, list.length); m.receiveShadow = true; m.castShadow = false; m.frustumCulled = false; m.visible = false; m.userData.noCull = true; m.matrixAutoUpdate = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); root.add(m); return { m, sig: '' };
    });
  }
  update(cam, P) {
    const k = Math.min(1, (P.detailDist || 330) / 330) * 0.6 + 0.4, near = RELIEF.near * k, far = RELIEF.far * k, pick = [[], []];
    this.cells.forEach((c, i) => { if (c.owner && !c.owner.visible) return; const d = Math.hypot(c.x - cam.x, c.y - cam.y, c.z - cam.z) - c.r; if (d < near) pick[0].push(i); else if (d < far) pick[1].push(i); });
    this.lods.forEach((q, l) => {
      const sig = pick[l].join(); if (sig === q.sig) return; q.sig = sig;
      const m = q.m, n = pick[l].reduce((s, i) => s + this.cells[i].n, 0); m.count = n; m.visible = n > 0; if (!n) return;
      let o = 0; for (const i of pick[l]) { m.instanceMatrix.array.set(this.cells[i].a, o); o += this.cells[i].a.length; }
      m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, o); m.instanceMatrix.needsUpdate = true;
    });
  }
}
