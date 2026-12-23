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
    for (const [key, gs] of this.parts) { const [n, k] = key.split('|'); if (!nodes.has(n)) { const o = new THREE.Group(); o.name = n; parent.add(o); nodes.set(n, o); if (this.pivots?.[n]) o.position.set(...this.pivots[n]); } const g = mergeVertices(mergeGeometries(gs, false), 1e-4); if (this.pivots?.[n]) g.translate(...this.pivots[n].map((q) => -q)); const me = new THREE.Mesh(g, this.mat(k)); me.name = n === 'Body' ? `${parent.name}_${k}` : n + '_m'; nodes.get(n).add(me); }
    for (const [n, o] of this.extra || []) { const q = nodes.get(n) || parent; if (this.pivots?.[n]) o.geometry.translate(...this.pivots[n].map((v) => -v)); q.add(o); }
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

// ------------------------------------------------------------------ v50: wycinanie otworów i drzwi, wnętrze kabiny
// Dzieli geometrię (trójkąty bez indeksu) wielokątem poly rzutowanym funkcją proj(v) → [a, b]: { inside, outside }.
export function splitBy(g, poly, proj, accept) {
  let P = poly.map((p) => new THREE.Vector2(...p)); if (THREE.ShapeUtils.area(P) < 0) P = P.reverse();
  const cells = THREE.ShapeUtils.triangulateShape(P, []).map((t) => t.map((i) => P[i])), box = new THREE.Box2().setFromPoints(P), pos = g.attributes.position, nor = g.attributes.normal, res = { inside: [], outside: [] };
  const mix = (a, b, t) => ({ v: a.v.clone().lerp(b.v, t), n: a.n.clone().lerp(b.n, t), q: a.q.clone().lerp(b.q, t) }), emit = (list, pl) => { for (let i = 1; i < pl.length - 1; i++) { const [a, b, c] = [pl[0], pl[i], pl[i + 1]]; if (b.v.clone().sub(a.v).cross(c.v.clone().sub(a.v)).length() > 1e-8) list.push(a, b, c); } };
  for (let i = 0; i < pos.count; i += 3) {
    const tri = [0, 1, 2].map((k) => { const v = new THREE.Vector3().fromBufferAttribute(pos, i + k); return { v, n: new THREE.Vector3().fromBufferAttribute(nor, i + k), q: new THREE.Vector2(...proj(v)) }; }), c = tri[0].v.clone().add(tri[1].v).add(tri[2].v).divideScalar(3), N = tri[1].v.clone().sub(tri[0].v).cross(tri[2].v.clone().sub(tri[0].v)).normalize();
    if (!accept(c, N) || !new THREE.Box2().setFromPoints(tri.map((t) => t.q)).intersectsBox(box)) { res.outside.push(...tri); continue; }
    let rest = [tri], hit = false; const inn = [];
    for (const C of cells) { const next = []; for (let pl of rest) { const out = []; for (let e = 0; e < 3 && pl.length > 2; e++) { const A = C[e], B = C[(e + 1) % 3], side = (p) => (B.x - A.x) * (p.q.y - A.y) - (B.y - A.y) * (p.q.x - A.x), I = [], O = []; pl.forEach((p, k) => { const w = pl[(k + 1) % pl.length], s0 = side(p), s1 = side(w); (s0 >= 0 ? I : O).push(p); if (s0 >= 0 !== s1 >= 0) { const m = mix(p, w, s0 / (s0 - s1)); I.push(m); O.push(m); } }); if (O.length > 2) out.push(O); pl = I; } if (pl.length > 2) { inn.push(pl); hit = true; next.push(...out); } else next.push(...(out.length ? out : [])); } rest = next; }
    if (!hit) res.outside.push(...tri); else { for (const q of rest) emit(res.outside, q); for (const q of inn) emit(res.inside, q); }
  }
  const mk = (l) => { if (!l.length) return null; const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(l.flatMap((p) => p.v.toArray()), 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(l.flatMap((p) => p.n.clone().normalize().toArray()), 3)); return o; };
  return { inside: mk(res.inside), outside: mk(res.outside) };
}
const inPoly = (P, a, b) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > b !== P[j][1] > b && a < (P[j][0] - P[i][0]) * (b - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
// Przednie drzwi jako osobne węzły Door_L (+X) i Door_R z zawiasem z przodu. poly – obrys [z, y]; xLow / xHigh – od jakiej
// odległości od osi blacha należy do drzwi pod linią okien (belt) i nad nią.
export function cutDoors(m, poly, { belt, xLow, xHigh, hinge }) {
  const z1 = Math.max(...poly.map((p) => p[0])), z0 = Math.min(...poly.map((p) => p[0])); m.pivots ||= {}; m.doorZ = [z0, z1];
  for (const [n, s] of [['Door_L', 1], ['Door_R', -1]]) {
    m.pivots[n] = [hinge * s, 0, z1];
    for (const [key, gs] of [...m.parts]) { const [node, mat] = key.split('|'); if (node !== 'Body') continue; const keep = [], door = [];
      for (const g0 of gs) { const g = g0.index ? g0.toNonIndexed() : g0; g.computeBoundingBox(); const b = g.boundingBox, c = b.getCenter(new THREE.Vector3()), d = b.getSize(new THREE.Vector3());
        if (Math.max(d.x, d.y, d.z) < 0.34) { (c.x * s > xHigh && (inPoly(poly, c.z, c.y) || (c.x * s > hinge - 0.1 && c.y > belt - 0.12 && c.z < z1 + 0.1 && c.z > z0)) ? door : keep).push(g); continue; }
        const q = splitBy(g, poly, (v) => [v.z, v.y], (p) => p.x * s > (p.y < belt ? xLow : xHigh)); if (q.outside) keep.push(q.outside); if (q.inside) door.push(q.inside); }
      m.parts.set(key, keep); if (!keep.length) m.parts.delete(key); if (door.length) m.parts.set(n + '|' + mat, door); }
  }
}
// Wnętrze: podłoga, ściany, deska rozdzielcza, kierownica i fotele. C – kabina z shared/vehicles.js, w – pół szerokości wanny.
export function cockpit(m, C, { w, floor, belt, zb, zf, wheel = 0.17 }) {
  const [dz0, dz1] = m.doorZ || [0, 0], H = belt - floor, cy = floor + H / 2, wall = (mat, a, b, node, x = w) => { for (const s of [1, -1]) if (b - a > 0.02) m.grid(mat, [[[x * s, floor, a], [x * s, belt, a]], [[x * s, floor, b], [x * s, belt, b]]], { out: [-s, 0, 0], node: node ? node + (s > 0 ? 'L' : 'R') : undefined }); };
  m.box('Dark', 2 * w, 0.02, zf - zb, 0, floor, (zf + zb) / 2); wall('Interior', zb, Math.min(dz0, zf)); wall('Interior', Math.min(dz1, zf), zf); if (m.doorZ) wall('Interior', dz0 + 0.01, dz1 - 0.01, 'Door_', w + 0.01);
  m.box('Interior', 2 * w, H, 0.02, 0, cy, zb); m.box('Interior', 2 * w, H, 0.02, 0, cy, zf);
  const [sl, sy, sz] = C.seat, dz = zf - 0.1; m.box('Interior', 2 * w - 0.02, 0.24, 0.24, 0, belt - 0.09, dz, { r: 0.05 }); m.box('Dark', 0.3, 0.12, 0.02, sl, belt + 0.02, dz - 0.115); m.box('Lens', 0.2, 0.11, 0.015, 0, belt - 0.06, dz - 0.125); m.box('Interior', 0.2, Math.max(0.1, sy - floor - 0.05), zf - sz, 0, floor + Math.max(0.1, sy - floor - 0.05) / 2, (zf + sz) / 2 - 0.05, { r: 0.03 });
  const wy = Math.min(belt + 0.03, sy + 0.36), wz = Math.min(sz + 0.46, dz - 0.16); m.add('Dark', new THREE.TorusGeometry(wheel, 0.017, 7, 20).rotateX(-0.42).translate(sl, wy, wz), 80); m.box('Dark', wheel * 1.9, 0.035, 0.02, sl, wy, wz, { rx: -0.42 }); m.tube('Dark', [[sl, wy, wz], [sl, wy - 0.08, dz]], 0.022, { n: 1 });
  const fw = Math.min(0.25, w - sl - 0.02, sl - 0.1), chair = (x, z) => { m.box('Seat', fw * 2, 0.13, 0.5, x, sy - 0.15, z + 0.1, { r: 0.045, rx: -0.08 }); const top = Math.min(C.y1 - 0.2 - sy, 0.62); m.box('Seat', fw * 1.9, top + 0.1, 0.12, x, sy + top / 2 - 0.1, z - 0.235, { r: 0.045, rx: -0.16 }); m.box('Seat', fw * 1.05, 0.15, 0.09, x, sy + top + 0.02, z - 0.31, { r: 0.035, rx: -0.12 }); m.box('Interior', fw * 1.7, Math.max(0.02, sy - 0.2 - floor), 0.42, x, (floor + sy - 0.2) / 2, z + 0.08); };
  for (const s of [1, -1]) chair(sl * s, sz);
  if (C.back != null) { const bw = 2 * w - 0.06, top = Math.min(C.y1 - 0.24 - sy, 0.56); m.box('Seat', bw, 0.14, 0.48, 0, sy - 0.15, C.back + 0.1, { r: 0.045 }); m.box('Seat', bw, top + 0.1, 0.12, 0, sy + top / 2 - 0.1, C.back - 0.23, { r: 0.045, rx: -0.16 }); m.box('Interior', bw, Math.max(0.02, sy - 0.2 - floor), 0.42, 0, (floor + sy - 0.2) / 2, C.back + 0.06); }
  const o = new THREE.Object3D(); o.name = 'Cabin'; o.position.set(sl, sy, sz); m.root.add(o); // znacznik: szyby przezroczyste; miejsce kierowcy
}
// Pas policyjny z napisem: at(z, j) → punkt na boku (j = 0 dół, 1 góra). Kawałek na drzwiach jest częścią drzwi.
export function livery(m, at, zL, zR) {
  const [d0, d1] = m.doorZ || [zR, zR], seg = [[zL, Math.max(zR, Math.min(zL, d1)), ''], [Math.min(zL, d1), Math.max(zR, d0), 'Door'], [Math.max(zR, d0), zR, 'Rear']].filter(([a, b]) => a - b > 0.02); m.extra ||= [];
  for (const sx of [1, -1]) for (const [a, b, tag] of seg) { const p = [], uv = [], idx = [], nx = [], n = Math.max(2, Math.ceil((a - b) / 0.2)); for (let j = 0; j < 2; j++) for (let i = 0; i <= n; i++) { const z = lerp(a, b, i / n), v = at(z, j), u = (zL - z) / (zL - zR); p.push(v[0] * sx, v[1], v[2]); uv.push(sx > 0 ? u : 1 - u, j); nx.push(sx, 0, 0); } for (let i = 0; i < n; i++) { const q = i, e = i + 1, c = i + n + 1, d = i + n + 2; idx.push(...(sx > 0 ? [q, e, c, e, d, c] : [q, c, e, e, c, d])); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nx, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); const o = new THREE.Mesh(g, m.mat('Livery')); o.name = 'Livery' + tag + (sx > 0 ? 'R' : 'L'); m.extra.push([tag === 'Door' ? (sx > 0 ? 'Door_L' : 'Door_R') : 'Body', o]); }
}
