// Wspólne narzędzia generatora pojazdów (v31): powłoki parametryczne, elipsy wzdłuż osi, koła, eksport GLB.
// Układ gry: +Z = przód, +Y = góra, X = szerokość; koła w węzłach Wheel_* (oś obrotu X).
import { writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
globalThis.FileReader ??= class { readAsArrayBuffer(b) { b.arrayBuffer().then((r) => { this.result = r; this.onloadend?.(); }); } };
export { THREE };

const COL = { Paint: 0xb0b4b8, Glass: 0x10161c, Chrome: 0xc9ced4, Rim: 0x9aa0a7, DarkRim: 0x2b2e32, Grille: 0x3a3e43, Lens: 0x8f9aa3, Tire: 0x17181a, Dark: 0x1b1d20, Interior: 0x24262a, HeadLight: 0xf4f6ff, TailLight: 0xb3121a, Amber: 0xe88a1a, Plate: 0xf2f2ee, Steel: 0x6b7178, Seat: 0x202124, LightRed: 0xd01818, LightBlue: 0x1848d8, Livery: 0x1f4fa8 };
export const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// gładka krzywa przez punkty [[x,y],...] (Hermite, bez przeregulowań)
export function curve(pts) {
  const n = pts.length, m = pts.map((_, i) => { if (!i || i === n - 1) return 0; const a = (pts[i][1] - pts[i - 1][1]) / (pts[i][0] - pts[i - 1][0]), b = (pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]); return a * b <= 0 ? 0 : 2 * a * b / (a + b); });
  m[0] = (pts[1][1] - pts[0][1]) / (pts[1][0] - pts[0][0]); m[n - 1] = (pts[n - 1][1] - pts[n - 2][1]) / (pts[n - 1][0] - pts[n - 2][0]);
  return (x) => { if (x <= pts[0][0]) return pts[0][1]; if (x >= pts[n - 1][0]) return pts[n - 1][1]; let i = 0; while (x > pts[i + 1][0]) i++; const h = pts[i + 1][0] - pts[i][0], t = (x - pts[i][0]) / h, t2 = t * t, t3 = t2 * t; return pts[i][1] * (2 * t3 - 3 * t2 + 1) + m[i] * h * (t3 - 2 * t2 + t) + pts[i + 1][1] * (3 * t2 - 2 * t3) + m[i + 1] * h * (t3 - t2); };
}

// suma (normalna · oczekiwany kierunek) po komórkach siatki – znak mówi, czy odwrócić trójkąty
function facing(rows, out) {
  let sum = 0; const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3();
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < rows[0].length - 1; j++) { A.set(...rows[i][j]); B.set(...rows[i][j + 1]); C.set(...rows[i + 1][j]); D.set(...rows[i + 1][j + 1]); const n = B.clone().sub(C).cross(D.clone().sub(A)).negate(), c = A.clone().add(B).add(C).add(D).multiplyScalar(0.25); sum += n.dot(new THREE.Vector3(...out([c.x, c.y, c.z]))); }
  return -sum;
}
export class Model {
  constructor(name) { this.root = new THREE.Group(); this.root.name = name; this.parts = new Map(); this.mats = {}; }
  mat(k) { if (!this.mats[k]) { this.mats[k] = new THREE.MeshStandardMaterial({ color: COL[k] ?? 0x888888 }); this.mats[k].name = k; if (k === 'LightRed' || k === 'LightBlue') this.mats[k].emissive.setHex(COL[k]); } return this.mats[k]; }
  // geometria do scalonej siatki nadwozia danego materiału; crease – kąt (°), od którego krawędź jest ostra
  add(mat, g, crease = 38, node = 'Body') { for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k); const key = node + '|' + mat, c = toCreasedNormals(g.index ? g : mergeVertices(g, 1e-5), crease * Math.PI / 180); if (!this.parts.has(key)) this.parts.set(key, []); this.parts.get(key).push(c); return g; }
  // siatka z tablicy wierszy punktów; mirror – dokłada lustrzane odbicie w osi X
  grid(mat, rows, { flip = false, mirror = false, crease = 38, node, out = null } = {}) {
    if (out) flip = facing(rows, typeof out === 'function' ? out : () => out) < 0; // out – kierunek, w który ma patrzeć powierzchnia
    const mk = (sx, f) => { const p = [], idx = [], w = rows[0].length; for (const r of rows) for (const v of r) p.push(v[0] * sx, v[1], v[2]); for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < w - 1; j++) { const a = i * w + j, b = a + 1, c = a + w, d = c + 1; for (const t of f ? [[a, c, b], [b, c, d]] : [[a, b, c], [b, d, c]]) { const P = t.map((q) => new THREE.Vector3(p[q * 3], p[q * 3 + 1], p[q * 3 + 2])); if (P[1].clone().sub(P[0]).cross(P[2].clone().sub(P[0])).lengthSq() > 1e-12) idx.push(...t); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); return g; };
    this.add(mat, mk(1, flip), crease, node); if (mirror) this.add(mat, mk(-1, !flip), crease, node);
  }
  box(mat, w, h, d, x, y, z, { rx = 0, ry = 0, rz = 0, mirror = false, node, r = 0 } = {}) { const mk = (s) => { const g = r ? rbox(w, h, d, r) : new THREE.BoxGeometry(w, h, d); g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry * s, rz * s)).setPosition(x * s, y, z)); this.add(mat, g, 30, node); }; mk(1); if (mirror) mk(-1); }
  cyl(mat, r0, r1, h, x, y, z, { rx = 0, ry = 0, rz = 0, seg = 12, mirror = false, open = false, node } = {}) { const mk = (s) => this.add(mat, new THREE.CylinderGeometry(r0, r1, h, seg, 1, open).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry * s, rz * s)).setPosition(x * s, y, z)), 38, node); mk(1); if (mirror) mk(-1); }
  tube(mat, pts, r, { seg = 6, n = 0, mirror = false, node } = {}) { const mk = (s) => this.add(mat, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0] * s, p[1], p[2])), false, 'catmullrom', 0.3), n || (pts.length - 1) * 4, r, seg, false), 60, node); mk(1); if (mirror) mk(-1); }
  sphere(mat, r, x, y, z, { sx = 1, sy = 1, sz = 1, seg = 10, mirror = false, node } = {}) { const mk = (s) => this.add(mat, new THREE.SphereGeometry(r, seg, Math.max(5, seg * 0.7 | 0)).scale(sx, sy, sz).translate(x * s, y, z), 80, node); mk(1); if (mirror) mk(-1); }
  // bryła opływowa: przekroje [z, y, rx, ry, (n=potęga superelipsy)], kąty a0..a1 (0 = prawo, 90 = góra)
  hull(mat, st, { seg = 14, a0 = 0, a1 = 360, crease = 60, node, x = 0, caps = true } = {}) {
    const rows = st.map(([z, y, rx, ry, e = 2]) => Array.from({ length: seg + 1 }, (_, i) => { const a = lerp(a0, a1, i / seg) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), k = 2 / e; return [x + Math.sign(c) * Math.abs(c) ** k * rx, y + Math.sign(s) * Math.abs(s) ** k * ry, z]; }));
    if (caps) { const cap = (r, z, y) => r.map(() => [x, y, z]); rows.unshift(cap(rows[0], st[0][0], st[0][1])); rows.push(cap(rows[rows.length - 1], st[st.length - 1][0], st[st.length - 1][1])); }
    this.grid(mat, rows, { out: (c) => { let i = 0; const u = st[0][0] > st[st.length - 1][0] ? st : [...st].reverse(); while (i < u.length - 2 && u[i + 1][0] > c[2]) i++; return [c[0] - x, c[1] - (u[i][1] + u[i + 1][1]) / 2, 0]; }, crease, node });
  }
  wheel(name, x, y, z, r, w, { style = 'five', seg = 18, tire = 0.32 } = {}) { // opona z zaokrąglonym barkiem, felga, tarcza hamulcowa
    const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); this.root.add(g); const m = new Model('t'), s = x >= 0 ? 1 : -1, h = w / 2, ri = r * (1 - tire);
    const lathe = (mat, pr, sg = seg, cr = 32) => m.add(mat, new THREE.LatheGeometry(pr.map((p) => new THREE.Vector2(p[0], p[1])), sg).rotateZ(-Math.PI / 2), cr);
    lathe('Tire', [[ri, -h * 0.86], [r * 0.93, -h], [r * 0.985, -h * 0.8], [r, -h * 0.45], [r, h * 0.45], [r * 0.985, h * 0.8], [r * 0.93, h], [ri, h * 0.86]]);
    for (const q of [-0.28, 0.28]) lathe('Dark', [[r * 1.002, h * (q - 0.05)], [r * 1.002, h * (q + 0.05)]]);
    const RM = style === 'star' ? 'DarkRim' : 'Rim'; lathe(RM, s > 0 ? [[ri * 0.86, -h * 0.7], [ri * 0.9, h * 0.35], [ri * 1.01, h * 0.9], [ri * 1.03, h * 0.84]] : [[ri * 1.03, -h * 0.84], [ri * 1.01, -h * 0.9], [ri * 0.9, -h * 0.35], [ri * 0.86, h * 0.7]]);
    const face = (q) => s * h * q;
    if (style === 'wire') { for (let k = 0; k < 14; k++) { const a = k / 14 * 6.283; m.cyl('Chrome', 0.006, 0.006, ri * 0.95, 0, Math.cos(a) * ri * 0.47, Math.sin(a) * ri * 0.47, { rx: a, rz: (k % 2 ? 1 : -1) * 0.1, seg: 3, open: true }); } m.cyl('Rim', ri * 0.17, ri * 0.17, w * 0.8, 0, 0, 0, { rz: Math.PI / 2, seg: 10 }); }
    else {
      m.cyl('Steel', ri * 0.62, ri * 0.62, w * 0.12, face(0.05), 0, 0, { rz: Math.PI / 2, seg: 14 });
      const n = { five: 5, multi: 9, steel: 6, truck: 6, star: 5, ten: 10 }[style] || 5, sw = { star: 0.58, ten: 0.3, five: 0.27, multi: 0.12, steel: 0.36, truck: 0.34 }[style] || 0.25;
      for (let k = 0; k < n; k++) { const a = k / n * 6.283, p = [[ri * 0.12, sw * 0.5, 0.62], [ri * 0.92, sw * (style === 'five' ? 0.42 : 0.5), 0.8]], c = Math.cos(a), q = Math.sin(a), P = (rr, t, f) => [face(f), c * rr - q * t, q * rr + c * t]; const F = [], B = []; for (const [rr, t, f] of p) { F.push([P(rr, -t * ri * 0.5, f - 0.12), P(rr, -t * ri * 0.32, f), P(rr, t * ri * 0.32, f), P(rr, t * ri * 0.5, f - 0.12)]); B.push(0); } m.grid(RM, F, { flip: s > 0, crease: 25 }); }
      m.cyl(RM, ri * 0.2, ri * 0.24, w * 0.12, face(0.62), 0, 0, { rz: -Math.PI / 2 * s, seg: 10 });
    }
    m.build(g);
  }
  build(parent = this.root) { // scal części per węzeł i materiał
    const nodes = new Map([['Body', parent]]);
    for (const [key, gs] of this.parts) { const [n, k] = key.split('|'); if (!nodes.has(n)) { const o = new THREE.Group(); o.name = n; parent.add(o); nodes.set(n, o); } const uv = this.uvs?.[n]; const g = mergeVertices(mergeGeometries(gs, false), 1e-4); void uv; const me = new THREE.Mesh(g, this.mat(k)); me.name = n === 'Body' ? `${parent.name}_${k}` : n + '_m'; nodes.get(n).add(me); }
    this.parts.clear(); return parent;
  }
  async save(file) {
    this.build(); const glb = await new GLTFExporter().parseAsync(this.root, { binary: true, trs: true });
    writeFileSync(new URL('../../client/models/' + file + '.glb', import.meta.url), Buffer.from(glb)); this.root.updateMatrixWorld(true);
    let t = 0; this.root.traverse((o) => { if (o.isMesh) t += o.geometry.index.count / 3; }); const b = new THREE.Box3().setFromObject(this.root), f = (v) => v.toArray().map((q) => q.toFixed(2)).join(' ');
    console.log(file.padEnd(14), `${(glb.byteLength / 1024).toFixed(0)} KB`, `${t} tris`, '|', f(b.min), '|', f(b.max));
  }
}
function rbox(w, h, d, r) { // sześcian ze ściętymi krawędziami
  const s = new THREE.Shape(), a = w / 2 - r, b = h / 2 - r; s.moveTo(-a, -b); s.lineTo(a, -b); s.lineTo(a, b); s.lineTo(-a, b); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: d - 2 * r, bevelThickness: r, bevelSize: r, bevelSegments: 1, steps: 1 }).translate(0, 0, -d / 2 + r);
}

// Powłoka: obrys w planie (zaokrąglony prostokąt) × wysokość. plan(t) → {zf, zr, w, rf, rr, bow}, y(z, t).
export class Shell {
  constructor({ plan, y, zs = [], na = 5 }) { this.plan = plan; this.yf = y; this.zs = zs; this.na = na; }
  // punkt obrysu: s ∈ [0,1] przód (środek→róg), [1,2] narożnik, [2,3] bok, [3,4] narożnik, [4,5] tył (róg→środek)
  at(s, t, off = 0) {
    const p = this.plan(t), { zf, zr, w, rf, rr, bow = 0 } = p; let x, z, nx, nz;
    const zc = zf - bow;
    if (s <= 1) { x = s * (w - rf); const k = x / (w - rf || 1); z = zf - bow * k * k; nx = 2 * bow * k / (w - rf); nz = 1; }
    else if (s <= 2) { const a = (s - 1) * Math.PI / 2; x = w - rf + Math.sin(a) * rf; z = zc - rf + Math.cos(a) * rf; nx = Math.sin(a); nz = Math.cos(a); }
    else if (s <= 3) { x = w; z = lerp(zc - rf, zr + rr, s - 2); nx = 1; nz = 0; }
    else if (s <= 4) { const a = (s - 3) * Math.PI / 2; x = w - rr + Math.cos(a) * rr; z = zr + rr - Math.sin(a) * rr; nx = Math.cos(a); nz = -Math.sin(a); }
    else { x = (5 - s) * (w - rr); z = zr; nx = 0; nz = -1; }
    const l = Math.hypot(nx, nz); return [x + nx / l * off, this.yf(z, t, s), z + nz / l * off];
  }
  sz(z, t = 0.5) { const p = this.plan(t), a = p.zf - (p.bow || 0) - p.rf, b = p.zr + p.rr; return 2 + clamp((a - z) / (a - b), 0, 1); } // położenie na boku
  sfx(x, t = 0.5) { const p = this.plan(t), e = p.w - p.rf; return x <= e ? x / e : 1 + Math.asin(Math.min(1, (x - e) / p.rf)) / (Math.PI / 2); }
  srx(x, t = 0.5) { const p = this.plan(t), e = p.w - p.rr; return x <= e ? 5 - x / e : 4 - Math.asin(Math.min(1, (x - e) / p.rr)) / (Math.PI / 2); }
  stations(extra = []) { const S = [0, 0.35, 0.7, 1]; for (let i = 1; i < this.na; i++) S.push(1 + i / this.na, 3 + i / this.na); S.push(2, 3, 4, 4.4, 4.7, 5, ...this.zs.map((z) => this.sz(z)), ...extra); return [...new Set(S.map((s) => +s.toFixed(4)))].sort((a, b) => a - b); }
  // łata na powierzchni (światło, listwa, pas, szyba): s0..s1 × t0..t1, odsunięta o off, z krawędziami
  patch(m, mat, s0, s1, t0, t1, off = 0.008, { node, ns = 0, nt = 2, mirror = true, slant = 0, edge = true, crease = 38 } = {}) {
    const n = ns || Math.max(2, Math.ceil(Math.abs(s1 - s0) * 5)), rows = [];
    for (let j = 0; j <= nt; j++) rows.push(Array.from({ length: n + 1 }, (_, i) => { const u = i / n, v = j / nt; return this.at(lerp(s0, s1, u) + slant * v, lerp(typeof t0 === 'function' ? t0(u) : t0, typeof t1 === 'function' ? t1(u) : t1, v), off); }));
    if (edge) { const inn = (v) => { const c = [v[0] * 0.985, v[1], v[2] * (1 - 0.02 / Math.max(0.5, Math.abs(v[2])))]; return c; }; for (const r of rows) { if (s0 > 0) r.unshift(inn(r[0])); if (s1 < 5) r.push(inn(r[r.length - 1])); } rows.unshift(rows[0].map(inn)); rows.push(rows[rows.length - 1].map(inn)); }
    m.grid(mat, rows, { flip: false, mirror, crease, node });
  }
}
