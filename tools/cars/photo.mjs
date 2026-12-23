// node tools/cars/photo.mjs [lancer|fiesta] → client/models/car_lancer.glb, car_fiesta.glb
// Auta odwzorowane ze zdjęć Patryka (czerwony Lancer X, czarna Fiesta Mk7). Nadwozie to jedna gładka powłoka z sylwetki
// bocznej, linii okien i szerokości; szyby, światła, grille i szczeliny są rysowane jako obrysy i rzutowane na blachę.
// Tablice rejestracyjne są zmyślone.
import { Model, curve, lerp, clamp, THREE, splitBy, cutDoors, cockpit, livery } from './lib.mjs';
import { CABINS } from '../../shared/vehicles.js';

const V3 = (a) => new THREE.Vector3(...a), sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const F = [0, 0, -1], R = [0, 0, 1], SD = [-1, 0, 0], FS = [-0.75, 0, -0.66], RS = [-0.75, 0, 0.66], WS = [0, -0.72, -0.7], RW = [0, -0.6, 0.8], DN = [0, -1, 0];

class Car {
  constructor(name, D) {
    this.m = new Model('car_' + name); this.D = D; const m = this.m;
    const top = curve(D.top), belt = curve(D.belt), W = curve(D.plan), nf = curve(D.nf), nr = curve(D.nr), barrel = curve(D.barrel), Ra = D.Ra;
    Object.assign(this, { top, belt, W });
    const arch = (z) => { let y = 0; for (const c of [D.zA, D.zB]) { const d = Math.abs(z - c); if (d < Ra) y = Math.max(y, D.wr + Math.sqrt(Ra * Ra - d * d)); } return y; };
    const warp = ([x, y, z]) => { const w = W(z) || 1, q = Math.min(1, Math.abs(x) / w); const f = sm(D.zf - 1.05, D.zf, z) * (D.bowF * q ** 2.5 + nf(y)), r = sm(D.zr + 0.95, D.zr, z) * (D.bowR * q ** 2.7 + nr(y)); return [x, y, z - f + r]; };
    const zw = (z) => warp([W(z), D.wr, z])[2], inv = (t) => { let a = D.zr, b = D.zf; for (let i = 0; i < 30; i++) { const c = (a + b) / 2; if (zw(c) < t) a = c; else b = c; } return (a + b) / 2; }; // nadkola liczone po wygięciu narożników
    const side = (z, y) => { let d = 9; for (const c of [D.zA, D.zB]) d = Math.min(d, Math.abs(Math.hypot(zw(z) - c, y - D.wr) - Ra)); const l = D.crease(z), k = Math.max(0, 1 - Math.abs(y - l) / 0.2); return W(z) * barrel((y - D.sill) / (belt(z) - D.sill)) + 0.014 * Math.exp(-d / 0.045) + D.creaseH * k * k * sm(D.zf - 0.7, D.zf - 1.2, z) * sm(D.zr + 0.2, D.zr + 0.7, z); };
    const NS = 12, NU = 14, section = (z) => {
      const b = belt(z), t = Math.max(b + 0.012, top(z)), h = t - b, cab = sm(0.12, 0.42, h), n = lerp(2.6, 4.6, cab), out = [], a = arch(zw(z)), w0 = side(z, b);
      for (let i = 0; i < NS; i++) { const y = Math.max(Math.min(a, b - 0.02), lerp(D.sill, b, i / NS)); out.push([side(z, y), y, z]); }
      for (let i = 0; i <= NU; i++) { const f = i / NU * Math.PI / 2, u = Math.sin(f) ** (2 / n), x = w0 * (1 - 0.03 * sm(0, 0.15, u) * cab) * Math.cos(f) ** (2 / n) * (1 - D.tumble * cab * u); out.push([i === NU ? 0 : x, b + h * u, z]); }
      return out;
    };
    const zs = new Set(); for (let i = 0; i <= 38; i++) zs.add(+lerp(D.zr, D.zf, i / 38).toFixed(3)); for (const c of [D.zA, D.zB]) for (const k of [-1.0, -0.985, -0.94, -0.86, -0.72, -0.5, -0.25, 0, 0.25, 0.5, 0.72, 0.86, 0.94, 0.985, 1.0]) zs.add(+inv(c + k * Ra).toFixed(4));
    const Z = [...zs].sort((a, b) => a - b).filter((z, i, l) => !i || z - l[i - 1] > 0.003), rows = Z.map(section);
    const cap = (r) => Array.from({ length: 10 }, (_, i) => r.map((p) => [p[0] * (1 - ((i + 1) / 10) ** 1.3), p[1], p[2]])); // przód i tył domknięte tą samą siatką, więc narożniki są gładkie
    m.grid('Paint', [...cap(rows[0]).reverse(), ...rows, ...cap(rows[rows.length - 1])].map((r) => r.map(warp)), { out: (q) => (q[2] > D.zf - 0.2 ? [0, 0, 1] : q[2] < D.zr + 0.2 ? [0, 0, -1] : [q[0], (q[1] - 0.7) * 0.6, 0]), mirror: true, crease: 62 });
    // trójkąty blachy do rzutowania
    this.tris = []; for (const gg of m.parts.get('Body|Paint')) { const p = gg.attributes.position, ix = gg.index; const n = ix ? ix.count : p.count, at = (i) => new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(i) : i); for (let i = 0; i < n; i += 3) this.tris.push([at(i), at(i + 1), at(i + 2)]); }
    // nadkola, podwozie, koła
    for (const c of [D.zA, D.zB]) { const A = Array.from({ length: 15 }, (_, i) => { const a = lerp(0, Math.PI, clamp((i - 1) / 12, 0, 1)); return [Math.cos(a) * Ra, i % 14 ? Math.sin(a) * Ra : D.sill - D.wr]; }), xo = W(c) * 0.965, xi = 0.44; m.grid('Dark', [xo, xi].map((x) => A.map(([z, y]) => [x, D.wr + y, c + z])), { out: (q) => [0, D.wr - q[1], c - q[2]], mirror: true }); m.grid('Dark', [A.map(([z, y]) => [xi, D.wr + y, c + z]), A.map(() => [xi, D.wr, c])], { out: [1, 0, 0], mirror: true }); }
    const zm = (D.zA + D.zB) / 2; m.box('Dark', W(0) * 1.8, 0.1, D.zA - D.zB - 2 * Ra - 0.02, 0, D.sill + 0.05, zm); m.box('Dark', 0.86, 0.14, D.zf - D.zr - 0.7, 0, D.sill + 0.09, 0); for (const z of [D.zf - 0.52, D.zr + 0.46]) m.box('Dark', 1.2, 0.06, 0.42, 0, D.sill + 0.05, z);
    for (const [n, sx, z] of [['FL', -1, D.zA], ['FR', 1, D.zA], ['RL', -1, D.zB], ['RR', 1, D.zB]]) m.wheel('Wheel_' + n, sx * D.wx, D.wr, z, D.wr, 0.21, { style: D.rims, tire: D.tire });
  }
  hit(o, d) { // pierwszy trójkąt blachy na promieniu
    let best = 1e9, N = null; const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), p = new THREE.Vector3(), t = new THREE.Vector3(), q = new THREE.Vector3();
    for (const [a, b, c] of this.tris) { e1.subVectors(b, a); e2.subVectors(c, a); p.crossVectors(d, e2); const det = e1.dot(p); if (Math.abs(det) < 1e-9) continue; t.subVectors(o, a); const u = t.dot(p) / det; if (u < -1e-4 || u > 1.0001) continue; q.crossVectors(t, e1); const v = d.dot(q) / det; if (v < -1e-4 || u + v > 1.0001) continue; const l = e2.dot(q) / det; if (l > 0 && l < best) { best = l; N = e1.clone().cross(e2); } }
    if (!N) return null; N.normalize(); if (N.dot(d) > 0) N.negate(); return [o.clone().addScaledVector(d, best), N];
  }
  basis(dir) { const d = V3(dir).normalize(), up = Math.abs(d.y) > 0.95 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0), a = new THREE.Vector3().crossVectors(up, d).normalize(); return { d, a, b: new THREE.Vector3().crossVectors(d, a) }; }
  drop(P2, B, off) { const o = B.a.clone().multiplyScalar(P2.x).addScaledVector(B.b, P2.y).addScaledVector(B.d, -8), h = this.hit(o, B.d); if (!h) { this.miss = (this.miss || 0) + 1; return null; } return h[0].addScaledVector(h[1], off); }
  // obrys z punktów 3D [x, y, z] rzutowany w kierunku dir; sym – dana prawa połowa, mirror – lustrzana kopia
  decal(mat, pts, dir, off = 0.006, { sym = false, mirror = !sym, max = 0.16 } = {}) {
    if (mat === 'Glass' && [WS, RW, SD, R].includes(dir)) (this.holes ||= []).push([pts, dir, sym, this.m.parts.get('Body|Paint').length]);
    const B = this.basis(dir); if (sym) pts = [...pts, ...pts.filter((p) => p[0] > 1e-6).reverse().map(([x, y, z]) => [-x, y, z])];
    const P = pts.map((p) => { const v = V3(p); return new THREE.Vector2(v.dot(B.a), v.dot(B.b)); }); let T = THREE.ShapeUtils.triangulateShape(P, []);
    for (let it = 0; it < 7; it++) { const mid = new Map(), key = (i, j) => (i < j ? i + '_' + j : j + '_' + i), M = (i, j) => { const k = key(i, j); if (P[i].distanceTo(P[j]) <= max) return -1; if (!mid.has(k)) { mid.set(k, P.length); P.push(P[i].clone().add(P[j]).multiplyScalar(0.5)); } return mid.get(k); }; const N = [];
      for (const [a, b, c] of T) { const x = M(a, b), y = M(b, c), z = M(c, a), n = (x >= 0) + (y >= 0) + (z >= 0); if (!n) N.push([a, b, c]); else if (n === 3) N.push([a, x, z], [x, b, y], [z, y, c], [x, y, z]); else if (n === 1) { if (x >= 0) N.push([a, x, c], [x, b, c]); else if (y >= 0) N.push([a, b, y], [a, y, c]); else N.push([a, b, z], [z, b, c]); } else if (x < 0) N.push([c, z, y], [z, a, b], [z, b, y]); else if (y < 0) N.push([a, x, z], [x, b, c], [x, c, z]); else N.push([b, y, x], [x, y, c], [x, c, a]); }
      T = N; if (!mid.size) break; }
    const pos = P.map((p) => this.drop(p, B, off)), idx = []; for (const t of T) if (t.every((i) => pos[i])) idx.push(...t);
    this.put(mat, pos.map((p) => (p ? p.toArray() : [0, 0, 0])), idx, B.d, mirror);
  }
  put(mat, pos, idx, d, mirror) {
    const n = new THREE.Vector3(), a = V3(pos[idx[0]] || [0, 0, 0]); let s = 0; for (let i = 0; i < idx.length; i += 3) { a.fromArray(pos[idx[i]]); n.subVectors(V3(pos[idx[i + 1]]), a).cross(V3(pos[idx[i + 2]]).sub(a)); s += n.dot(d); } if (s > 0) for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
    for (const sx of mirror ? [1, -1] : [1]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos.flatMap(([x, y, z]) => [x * sx, y, z]), 3)); const ii = [...idx]; if (sx < 0) for (let i = 0; i < ii.length; i += 3) [ii[i], ii[i + 1]] = [ii[i + 1], ii[i]]; g.setIndex(ii); this.m.add(mat, g, 50); }
  }
  // linia (szczelina, listwa) o szerokości w wzdłuż punktów 3D
  line(mat, pts, dir, w = 0.008, off = 0.004, { mirror = true, sym = false, step = 0.08 } = {}) {
    if (sym) { pts = [...pts.filter((p) => p[0] > 1e-6).reverse().map(([x, y, z]) => [-x, y, z]), ...pts]; mirror = false; }
    const B = this.basis(dir), P = pts.map((p) => { const v = V3(p); return new THREE.Vector2(v.dot(B.a), v.dot(B.b)); }), Q = []; for (let i = 0; i < P.length - 1; i++) { const n = Math.max(1, Math.ceil(P[i].distanceTo(P[i + 1]) / step)); for (let k = 0; k < n; k++) Q.push(P[i].clone().lerp(P[i + 1], k / n)); } Q.push(P[P.length - 1]);
    const pos = [], ok = []; Q.forEach((q, i) => { const t = Q[Math.min(Q.length - 1, i + 1)].clone().sub(Q[Math.max(0, i - 1)]).normalize(), n = new THREE.Vector2(-t.y, t.x); const a = this.drop(q.clone().addScaledVector(n, w / 2), B, off), b = this.drop(q.clone().addScaledVector(n, -w / 2), B, off); ok.push(!!(a && b)); pos.push(a ? a.toArray() : [0, 0, 0], b ? b.toArray() : [0, 0, 0]); });
    const idx = []; for (let i = 0; i < Q.length - 1; i++) if (ok[i] && ok[i + 1]) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); if (idx.length) this.put(mat, pos, idx, B.d, mirror);
  }
  on(p, dir, off = 0) { const B = this.basis(dir), v = V3(p); return this.drop(new THREE.Vector2(v.dot(B.a), v.dot(B.b)), B, off).toArray(); }
  disc(mat, p, r, dir, off, o = {}) { const B = this.basis(dir), c = V3(p); this.decal(mat, Array.from({ length: 12 }, (_, i) => { const a = i / 12 * 6.2832; return c.clone().addScaledVector(B.a, Math.cos(a) * r * (o.sx || 1)).addScaledVector(B.b, Math.sin(a) * r).toArray(); }), dir, off, o); }
  plate(text, y, z, s, tilt = 0) { // płaska tablica z unijnym paskiem i zmyślonym numerem z kwadracików
    const m = this.m; const M = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-tilt, s > 0 ? 0 : Math.PI, 0, 'YXZ')).setPosition(0, y, z), q = (mat, x0, y0, x1, y1, d) => m.add(mat, new THREE.PlaneGeometry(x1 - x0, y1 - y0).translate((x0 + x1) / 2, (y0 + y1) / 2, d).applyMatrix4(M));
    m.add('Dark', new THREE.BoxGeometry(0.55, 0.135, 0.02).applyMatrix4(M)); q('Plate', -0.26, -0.057, 0.26, 0.057, 0.012); q('Livery', -0.26, -0.057, -0.222, 0.057, 0.0135);
    const FNT = { P: ['1111', '1001', '1111', '1000', '1000'], V: ['1001', '1001', '1001', '1001', '0110'], Z: ['1111', '0001', '0110', '1000', '1111'], 0: ['0110', '1001', '1001', '1001', '0110'], 1: ['0010', '0110', '0010', '0010', '0111'], 7: ['1111', '0001', '0010', '0010', '0010'], X: ['1001', '1001', '0110', '1001', '1001'], F: ['1111', '1000', '1110', '1000', '1000'] };
    let x = -0.2; for (const c of text) { if (FNT[c]) FNT[c].forEach((r, j) => { for (const k of r.matchAll(/1+/g)) q('Dark', x + k.index * 0.0115, 0.038 - (j + 1) * 0.0155, x + (k.index + k[0].length) * 0.0115, 0.038 - j * 0.0155, 0.0135); }); x += FNT[c] ? 0.058 : 0.03; }
  }
  mirror(mat, z, y, x) { const m = this.m; m.sphere(mat, 0.105, x + 0.13, y, z, { sx: 1.0, sy: 0.68, sz: 0.62, seg: 12, mirror: true }); m.box(mat, 0.1, 0.035, 0.06, x + 0.03, y - 0.045, z + 0.01, { mirror: true, rz: 0.25 }); m.box('Glass', 0.155, 0.1, 0.012, x + 0.13, y, z - 0.062, { mirror: true, r: 0.004 }); }
  police(z, y0, y1, z0, z1) { // pas z napisem i belka świetlna (gra ukrywa je poza policją)
    const m = this.m, ry = this.top(z) + 0.012; m.box('Dark', 1.02, 0.05, 0.28, 0, ry + 0.02, z, { node: 'LightbarBase', r: 0.015 }); m.box('LightRed', 0.4, 0.09, 0.23, -0.28, ry + 0.09, z, { node: 'LightbarRed', r: 0.03 }); m.box('LightBlue', 0.4, 0.09, 0.23, 0.28, ry + 0.09, z, { node: 'LightbarBlue', r: 0.03 });
    this.livery = [y0, y1, z0, z1];
  }
}
// v50: otwory pod szybami (blacha i ciemne ramki), drzwi na zawiasach i wnętrze
function finish(c, name, door) {
  const m = c.m, C = CABINS[name], D = c.D;
  for (const [pts, dir, sym] of c.holes) for (const k of sym ? [1] : [1, -1]) {
    const d = V3(dir).normalize(); d.x *= k; const B = c.basis(d.toArray()), full = sym ? [...pts, ...pts.filter((p) => p[0] > 1e-6).reverse().map(([x, y, z]) => [-x, y, z])] : pts.map(([x, y, z]) => [x * k, y, z]), pr = (v) => [v.dot(B.a), v.dot(B.b)], poly = full.map((p) => pr(V3(p)));
    for (const mat of ['Paint', 'Dark']) { const key = 'Body|' + mat, out = []; for (const g0 of m.parts.get(key)) { const g = g0.index ? g0.toNonIndexed() : g0, q = splitBy(g, poly, pr, (p, n) => n.dot(d) < -0.05 && p.y > c.belt(p.z) - 0.02 && (sym || p.x * k > 0.4)); if (q.outside) out.push(q.outside); } m.parts.set(key, out); }
  }
  const y0 = Math.min(...door.map((p) => p[1])), z1 = Math.max(...door.map((p) => p[0])), belt = c.belt(C.seat[2]);
  cutDoors(m, door, { belt: belt - 0.03, xLow: 0.81, xHigh: 0.5, hinge: 0.85 }); void y0;
  cockpit(m, C, { w: 0.76, floor: D.sill + 0.17, belt: belt - 0.01, zb: C.back - 0.42, zf: z1 - 0.12 });
  const [a, b, zL, zR] = c.livery; livery(m, (z, j) => c.on([1, j ? b : a, z], SD, 0.007), zL, zR); return c;
}
const S = (pts, x = 1) => pts.map(([z, y]) => [x, y, z]), Q = (pts, z = 2) => pts.map(([x, y]) => [x, y, z]); // widok z boku [z,y], z przodu/tyłu [x,y]

function lancer() {
  const c = new Car('lancer', {
    zf: 2.31, zr: -2.33, sill: 0.2, wx: 0.77, wr: 0.332, zA: 1.33, zB: -1.3, Ra: 0.375, bowF: 0.31, bowR: 0.27, tumble: 0.22, rims: 'star', tire: 0.32,
    top: [[-2.33, 1.02], [-2.22, 1.14], [-2.05, 1.175], [-1.82, 1.165], [-1.66, 1.18], [-1.4, 1.29], [-1.12, 1.4], [-0.9, 1.455], [-0.5, 1.492], [-0.15, 1.482], [0.12, 1.435], [0.4, 1.33], [0.98, 1.065], [1.12, 1.035], [1.5, 0.975], [1.9, 0.89], [2.15, 0.82], [2.31, 0.765]],
    belt: [[-2.33, 0.93], [-1.9, 1.02], [-1.3, 0.995], [-0.4, 0.965], [0.6, 0.915], [1.1, 0.9], [1.6, 0.85], [2.05, 0.775], [2.31, 0.7]],
    plan: [[-2.33, 0.83], [-1.9, 0.865], [-1.3, 0.885], [0, 0.885], [1.33, 0.88], [1.9, 0.86], [2.31, 0.81]],
    barrel: [[0, 0.955], [0.12, 0.975], [0.4, 1], [0.7, 0.998], [0.9, 0.975], [1, 0.945]], crease: (z) => 0.8 - z * 0.05, creaseH: 0.012,
    nf: [[0.2, 0.09], [0.28, 0.03], [0.4, 0.005], [0.55, 0], [0.7, 0.012], [0.78, 0.05]], nr: [[0.2, 0.12], [0.32, 0.03], [0.5, 0], [0.7, 0.012], [0.76, 0.08], [0.95, 0.115], [1.08, 0.13], [1.18, 0.14]],
  }), m = c.m;
  // szyby
  c.decal('Dark', [[0, 1.425, 0.2], [0.44, 1.405, 0.16], [0.53, 1.38, 0.16], [0.69, 1.07, 0.78], [0.71, 1.0, 0.92], [0.5, 1.055, 1.0], [0, 1.075, 1.04]], WS, 0.005, { sym: true }); c.decal('Glass', [[0, 1.41, 0.23], [0.43, 1.39, 0.19], [0.5, 1.365, 0.2], [0.655, 1.07, 0.8], [0.655, 1.03, 0.9], [0.48, 1.075, 0.95], [0, 1.095, 0.99]], WS, 0.009, { sym: true });
  c.decal('Dark', [[0, 1.42, -1.13], [0.45, 1.40, -1.1], [0.52, 1.37, -1.12], [0.66, 1.17, -1.5], [0.6, 1.155, -1.63], [0, 1.175, -1.7]], RW, 0.005, { sym: true }); c.decal('Glass', [[0, 1.405, -1.16], [0.43, 1.385, -1.14], [0.49, 1.35, -1.17], [0.62, 1.18, -1.48], [0.57, 1.17, -1.59], [0, 1.19, -1.65]], RW, 0.009, { sym: true });
  const fw = [[0.74, 0.945], [0.72, 0.99], [0.55, 1.1], [0.31, 1.24], [0.05, 1.335], [-0.12, 1.36], [-0.27, 1.362], [-0.185, 0.985]], rw = [[-0.42, 1.363], [-0.7, 1.352], [-0.95, 1.3], [-1.13, 1.215], [-1.225, 1.12], [-1.245, 1.05], [-1.21, 1.022], [-0.375, 0.995]];
  const inset = (p, k) => { const cx = p.reduce((s, q) => s + q[0], 0) / p.length, cy = p.reduce((s, q) => s + q[1], 0) / p.length; return p.map(([a, b]) => { const l = Math.hypot(a - cx, b - cy); return [a - (a - cx) / l * k, b - (b - cy) / l * k]; }); };
  for (const p of [fw, rw]) { c.decal('Dark', S(p), SD, 0.005); c.decal('Glass', S(inset(p, 0.026)), SD, 0.009); } c.line('Dark', S([[-0.99, 1.275], [-0.965, 1.03]]), SD, 0.022, 0.012); c.decal('Dark', S([[0.76, 0.935], [0.86, 0.935], [0.75, 1.02], [0.7, 1.05]]), SD, 0.006);
  // drzwi, klamki, korek wlewu, kierunkowskaz
  c.line('Dark', S([[0.835, 0.93], [0.845, 0.75], [0.845, 0.5], [0.81, 0.285], [-0.25, 0.28]]), SD); c.line('Dark', S([[-0.345, 1.385], [-0.28, 0.98], [-0.24, 0.6], [-0.25, 0.28]]), SD); c.line('Dark', S([[-0.25, 0.28], [-0.66, 0.285], [-0.8, 0.33], [-0.93, 0.44], [-1.05, 0.62], [-1.2, 0.82], [-1.29, 1.0], [-1.3, 1.1], [-1.2, 1.24], [-1.0, 1.34], [-0.7, 1.395]]), SD);
  for (const [z, y] of [[-0.1, 0.815], [-1.06, 0.87]]) { const p = c.on([1, y, z], SD); m.box('Dark', 0.032, 0.028, 0.23, p[0] + 0.012, y, z, { mirror: true, r: 0.008 }); }
  c.disc('Dark', [1, 0.89, -1.46], 0.079, SD, 0.003); c.disc('Paint', [1, 0.89, -1.46], 0.072, SD, 0.006); c.decal('Amber', S([[0.98, 0.675], [0.9, 0.675], [0.9, 0.70], [0.98, 0.70]]), SD, 0.012);
  // przód: maska, chromowany grill z trzema diamentami, dolny wlot, wloty boczne
  c.line('Dark', [[0, 0.8, 2.3], [0.18, 0.797, 2.3], [0.42, 0.775, 2.3], [0.55, 0.735, 2.2]], [0, -0.25, -1], 0.011, 0.004, { sym: true }); c.line('Dark', [[0.6, 0.8, 2.0], [0.71, 0.85, 1.75], [0.77, 0.92, 1.4], [0.79, 0.95, 1.05]], DN, 0.009);
  const gr = (d) => Q([[0, 0.678 + d], [0.33, 0.67 + d], [0.41 + d * 0.8, 0.652 + d * 0.6], [0.475 + d * 1.3, 0.548 - d], [0, 0.54 - d]]); c.decal('Chrome', gr(0.018), F, 0.009, { sym: true, max: 0.085 }); c.decal('Dark', gr(-0.008), F, 0.013, { sym: true, max: 0.085 }); for (const y of [0.575, 0.605, 0.635]) c.line('Grille', Q([[0, y], [0.41, y]]), F, 0.005, 0.017, { sym: true });
  const dm = (x, y, a) => { const L = 0.052, w = 0.03, u = [Math.sin(a), Math.cos(a)], n = [u[1], -u[0]]; c.decal('Chrome', Q([[x, y], [x + u[0] * L / 2 + n[0] * w / 2, y + u[1] * L / 2 + n[1] * w / 2], [x + u[0] * L, y + u[1] * L], [x + u[0] * L / 2 - n[0] * w / 2, y + u[1] * L / 2 - n[1] * w / 2]]), F, 0.026, { mirror: false }); }; for (const a of [0, 2.094, -2.094]) dm(0, 0.603, a);
  c.decal('Dark', Q([[0, 0.385], [0.5, 0.39], [0.52, 0.25], [0.44, 0.235], [0, 0.235]]), F, 0.008, { sym: true, max: 0.07 }); for (const y of [0.275, 0.31, 0.345]) c.line('Steel', Q([[0, y], [0.48, y]]), F, 0.005, 0.011, { sym: true });
  c.line('Dark', Q([[0.46, 0.53], [0.52, 0.25]]), F, 0.007); c.decal('Dark', [[0.6, 0.385, 2.1], [0.6, 0.305, 2.1], [0.73, 0.325, 2.0], [0.79, 0.41, 1.93]], FS, 0.01, { max: 0.05 });
  // reflektory: czarna ramka, klosz, dwa okrągłe odbłyśniki, kierunkowskaz
  const hl = [[0.55, 0.705, 2.14], [0.6, 0.745, 2.1], [0.72, 0.80, 1.98], [0.82, 0.835, 1.78], [0.85, 0.80, 1.7], [0.85, 0.70, 1.76], [0.78, 0.648, 1.96], [0.6, 0.64, 2.12]]; c.decal('Dark', hl, FS, 0.006, { max: 0.085 });
  const mid = hl.reduce((s, p) => s.map((v, i) => v + p[i] / hl.length), [0, 0, 0]); c.decal('Lens', hl.map((p) => p.map((v, i) => lerp(v, mid[i], 0.1))), FS, 0.01, { max: 0.085 });
  c.disc('Dark', [0.76, 0.735, 1.93], 0.058, FS, 0.013, { max: 0.07 }); c.disc('Chrome', [0.76, 0.735, 1.93], 0.052, FS, 0.016, { max: 0.07 }); c.disc('HeadLight', [0.76, 0.735, 1.93], 0.03, FS, 0.021, { max: 0.07 }); c.disc('Dark', [0.67, 0.71, 2.05], 0.046, FS, 0.013, { max: 0.07 }); c.disc('Chrome', [0.67, 0.71, 2.05], 0.041, FS, 0.016, { max: 0.07 }); c.disc('HeadLight', [0.67, 0.71, 2.05], 0.022, FS, 0.021, { max: 0.07 }); c.decal('Amber', [[0.848, 0.795, 1.73], [0.852, 0.725, 1.76], [0.84, 0.72, 1.795], [0.835, 0.80, 1.765]], SD, 0.014, { max: 0.07 });
  { const p = c.on([0, 0.455, 3], F); c.plate('PVZ 10X', 0.455, p[2] + 0.018, 1); }
  // tył: klinowe lampy, klapa, tablica, odblaski
  const tl = [[0.42, 0.955, -2.2], [0.5, 1.0, -2.18], [0.72, 1.03, -2.05], [0.83, 1.035, -1.86], [0.86, 0.86, -1.76], [0.8, 0.83, -2.0], [0.6, 0.835, -2.15], [0.44, 0.88, -2.2]], tm = tl.reduce((s, p) => s.map((v, i) => v + p[i] / tl.length), [0, 0, 0]); c.decal('Dark', tl, RS, 0.005, { max: 0.06 }); c.decal('TailLight', tl.map((p) => p.map((v, i) => lerp(v, tm[i], 0.07))), RS, 0.014, { max: 0.06 });
  c.decal('Amber', [[0.845, 1.0, -1.86], [0.852, 0.885, -1.8], [0.83, 0.88, -1.9], [0.82, 1.0, -1.95]], SD, 0.022, { max: 0.07 }); c.decal('HeadLight', Q([[0.47, 0.885], [0.57, 0.865], [0.57, 0.915], [0.47, 0.925]], -2), R, 0.016);
  c.line('Dark', [[0.67, 1.1, -2.0], [0.69, 1.1, -1.85], [0.66, 1.12, -1.7]], DN, 0.008); c.line('Dark', Q([[0, 0.775], [0.46, 0.775], [0.5, 0.86]], -2), R, 0.01, 0.005, { sym: true }); { const p = c.on([0, 0.865, -3], R); c.plate('PVZ 10X', 0.865, p[2] - 0.018, -1, 0.05); }
  for (const a of [0, 2.094, -2.094]) { const L = 0.042, w = 0.024, u = [Math.sin(a), Math.cos(a)], n = [u[1], -u[0]], y = 1.0; c.decal('Chrome', Q([[0, y], [u[0] * L / 2 + n[0] * w / 2, y + u[1] * L / 2 + n[1] * w / 2], [u[0] * L, y + u[1] * L], [u[0] * L / 2 - n[0] * w / 2, y + u[1] * L / 2 - n[1] * w / 2]], -2), R, 0.012, { mirror: false }); }
  c.decal('TailLight', Q([[0.62, 0.42], [0.76, 0.43], [0.76, 0.46], [0.62, 0.45]], -2), R, 0.008); c.decal('Dark', Q([[0, 0.3], [0.5, 0.3], [0.56, 0.21], [0, 0.21]], -2), R, 0.006, { sym: true }); m.cyl('Chrome', 0.034, 0.034, 0.12, -0.5, 0.225, -2.17, { rx: Math.PI / 2, seg: 12 });
  c.mirror('Dark', 0.68, 1.0, 0.8); for (const s of [1, -1]) m.tube('Dark', [c.on([0.05 * s, 1.08, 1.0], WS, 0.016), c.on([s > 0 ? 0.55 : -0.4, 1.09, 0.93], WS, 0.016)], 0.008, { seg: 4, n: 3 }); m.tube('Dark', [[0, c.top(-1.0) - 0.005, -1.0], [0, c.top(-1.0) + 0.05, -1.2]], 0.007, { seg: 5, n: 1 }); m.sphere('Dark', 0.025, 0, c.top(-1.0) + 0.003, -1.0, { sz: 1.6, seg: 8 });
  c.police(-0.45, 0.5, 0.72, 0.8, -0.82);
  return finish(c, 'lancer', [[0.84, 0.285], [0.84, 0.95], [0.55, 1.115], [0.31, 1.255], [0.05, 1.35], [-0.12, 1.375], [-0.335, 1.378], [-0.28, 0.98], [-0.24, 0.6], [-0.25, 0.285]]);
}

function fiesta() {
  const c = new Car('fiesta', {
    zf: 2.02, zr: -1.98, sill: 0.19, wx: 0.745, wr: 0.31, zA: 1.17, zB: -1.32, Ra: 0.352, bowF: 0.33, bowR: 0.26, tumble: 0.23, rims: 'ten', tire: 0.27,
    top: [[-1.98, 0.98], [-1.93, 1.08], [-1.82, 1.26], [-1.72, 1.375], [-1.5, 1.42], [-1.1, 1.462], [-0.6, 1.48], [-0.2, 1.462], [0.08, 1.41], [0.35, 1.31], [0.95, 1.055], [1.12, 1.02], [1.4, 0.955], [1.7, 0.85], [1.9, 0.76], [2.02, 0.7]],
    belt: [[-1.98, 0.92], [-1.7, 1.05], [-1.2, 1.045], [-0.4, 0.99], [0.4, 0.94], [0.9, 0.9], [1.3, 0.855], [1.7, 0.76], [2.02, 0.64]],
    plan: [[-1.98, 0.8], [-1.6, 0.845], [-1.1, 0.86], [0, 0.852], [1.17, 0.85], [1.6, 0.83], [2.02, 0.78]],
    barrel: [[0, 0.95], [0.12, 0.975], [0.4, 1], [0.7, 0.995], [0.9, 0.965], [1, 0.93]], crease: (z) => 0.78 - z * 0.12, creaseH: 0.018,
    nf: [[0.19, 0.1], [0.26, 0.03], [0.36, 0.005], [0.48, 0], [0.62, 0.015], [0.72, 0.06]], nr: [[0.19, 0.12], [0.3, 0.03], [0.48, 0], [0.62, 0.005], [0.74, 0.05], [0.92, 0.07], [1.2, 0.08]],
  }), m = c.m;
  c.decal('Dark', [[0, 1.405, 0.14], [0.42, 1.385, 0.1], [0.51, 1.35, 0.12], [0.67, 1.03, 0.76], [0.68, 0.98, 0.88], [0.5, 1.045, 0.96], [0, 1.065, 1.0]], WS, 0.005, { sym: true }); c.decal('Glass', [[0, 1.385, 0.18], [0.41, 1.365, 0.14], [0.485, 1.335, 0.16], [0.635, 1.04, 0.77], [0.63, 1.02, 0.86], [0.48, 1.065, 0.91], [0, 1.085, 0.95]], WS, 0.009, { sym: true });
  // linia szyb: łuk, chromowana listwa, trójkąt przy lusterku, ciemne słupki
  const dlo = [[0.93, 0.925], [0.8, 1.01], [0.55, 1.14], [0.28, 1.255], [0.0, 1.335], [-0.3, 1.37], [-0.65, 1.372], [-0.95, 1.345], [-1.22, 1.285], [-1.42, 1.205], [-1.5, 1.135], [-1.44, 1.105], [-1.0, 1.055], [-0.4, 1.01], [0.3, 0.965]]; c.decal('Dark', S(dlo), SD, 0.005);
  for (const p of [[[0.86, 0.95], [0.67, 1.055], [0.685, 0.96]], [[0.62, 0.965], [0.61, 1.085], [0.27, 1.235], [0.0, 1.31], [-0.17, 1.337], [-0.15, 1.015]], [[-0.27, 1.02], [-0.285, 1.347], [-0.65, 1.348], [-0.93, 1.323], [-0.99, 1.078]], [[-1.05, 1.085], [-1.0, 1.31], [-1.2, 1.262], [-1.38, 1.19], [-1.45, 1.135]]]) c.decal('Glass', S(p), SD, 0.009);
  c.line('Chrome', S([[0.95, 0.915], [0.3, 0.957], [-0.4, 1.001], [-1.0, 1.046], [-1.46, 1.098]]), SD, 0.014, 0.012);
  c.line('Dark', S([[0.8, 0.9], [0.8, 0.7], [0.79, 0.45], [0.74, 0.28], [-0.22, 0.275]]), SD); c.line('Dark', S([[-0.22, 1.0], [-0.2, 0.6], [-0.22, 0.275]]), SD); c.line('Dark', S([[-0.22, 0.275], [-0.72, 0.285], [-0.88, 0.38], [-0.99, 0.55], [-1.08, 0.72], [-1.12, 0.9], [-1.05, 1.05]]), SD);
  for (const [z, y] of [[-0.04, 0.845], [-0.93, 0.93]]) { const p = c.on([1, y, z], SD); m.box('Paint', 0.034, 0.03, 0.18, p[0] + 0.012, y, z, { mirror: true, r: 0.008 }); c.decal('Dark', S([[z + 0.1, y - 0.03], [z - 0.1, y - 0.03], [z - 0.1, y + 0.028], [z + 0.1, y + 0.028]]), SD, 0.004); }
  c.decal('Dark', S([[0.8, 0.255], [-0.93, 0.255], [-0.93, 0.2], [0.8, 0.2]]), SD, 0.006);
  // przód: sześciokątny grill z chromowanymi żebrami, dolny wlot, halogeny w trójkątnych wnękach
  const gr = (d) => Q([[0, 0.655 + d], [0.33, 0.645 + d], [0.42 + d * 0.5, 0.61 + d * 0.8], [0.515 + d * 1.2, 0.5], [0.5 + d, 0.455 - d * 0.6], [0.4 + d * 0.4, 0.4 - d], [0, 0.395 - d]]); c.decal('Chrome', gr(0.013), F, 0.009, { sym: true, max: 0.085 }); c.decal('Dark', gr(-0.009), F, 0.013, { sym: true, max: 0.085 }); for (const [y, x] of [[0.435, 0.44], [0.475, 0.485], [0.515, 0.48], [0.555, 0.445], [0.595, 0.41], [0.628, 0.35]]) c.line('Chrome', Q([[0, y], [x, y]]), F, 0.012, 0.019, { sym: true });
  c.disc('Chrome', [0, 0.705, 2], 0.034, [0, -0.3, -1], 0.008, { sx: 2.1, mirror: false, max: 0.07 }); c.disc('Livery', [0, 0.705, 2], 0.027, [0, -0.3, -1], 0.013, { sx: 2.2, mirror: false, max: 0.07 });
  c.decal('Dark', Q([[0, 0.335], [0.44, 0.335], [0.38, 0.235], [0, 0.23]]), F, 0.008, { sym: true, max: 0.07 }); for (const y of [0.26, 0.285, 0.31]) c.line('Steel', Q([[0, y], [0.39, y]]), F, 0.005, 0.011, { sym: true }); c.line('Chrome', Q([[0.475, 0.355], [0.41, 0.225], [0.33, 0.212]]), F, 0.013, 0.011);
  c.decal('Dark', [[0.53, 0.32, 1.88], [0.6, 0.41, 1.82], [0.79, 0.485, 1.55], [0.79, 0.4, 1.6], [0.72, 0.325, 1.75]], FS, 0.007); c.disc('Chrome', [0.71, 0.4, 1.68], 0.045, FS, 0.012, { max: 0.07 }); c.disc('HeadLight', [0.71, 0.4, 1.68], 0.034, FS, 0.017, { max: 0.07 });
  // reflektory: długie, wyciągnięte na błotnik
  const hl = [[0.5, 0.655, 1.86], [0.56, 0.7, 1.8], [0.68, 0.79, 1.6], [0.75, 0.865, 1.38], [0.775, 0.9, 1.2], [0.81, 0.865, 1.24], [0.825, 0.77, 1.42], [0.77, 0.675, 1.62], [0.6, 0.615, 1.82]], mid = hl.reduce((s, p) => s.map((v, i) => v + p[i] / hl.length), [0, 0, 0]); const D2 = [-0.7, -0.35, -0.62]; c.decal('Dark', hl, D2, 0.006, { max: 0.085 }); c.decal('Lens', hl.map((p) => p.map((v, i) => lerp(v, mid[i], 0.07))), D2, 0.01, { max: 0.085 });
  c.disc('Chrome', [0.755, 0.77, 1.5], 0.05, D2, 0.015, { max: 0.07 }); c.disc('Glass', [0.755, 0.77, 1.5], 0.033, D2, 0.019, { max: 0.07 }); c.disc('Chrome', [0.67, 0.705, 1.68], 0.036, D2, 0.015, { max: 0.07 }); c.disc('HeadLight', [0.67, 0.705, 1.68], 0.022, D2, 0.02, { max: 0.07 }); c.disc('Chrome', [0.59, 0.672, 1.8], 0.024, D2, 0.015, { max: 0.07 }); c.line('HeadLight', [[0.6, 0.635, 1.8], [0.75, 0.69, 1.62], [0.81, 0.79, 1.4], [0.795, 0.865, 1.26]], D2, 0.014, 0.014);
  for (const x of [0.2, 0.42]) c.line('Dark', [[x, 0.9, 1.5], [x * 1.25, 1, 1.05]], DN, 0.004, 0.002); c.line('Dark', [[0.56, 0.72, 1.79], [0.67, 0.86, 1.4], [0.73, 0.95, 1.0]], DN, 0.008); c.line('Dark', [[0, 0.735, 2], [0.35, 0.725, 2], [0.5, 0.69, 1.9]], [0, -0.3, -1], 0.009, 0.004, { sym: true });
  { const p = c.on([0, 0.345, 3], F); c.plate('PVZ 71F', 0.345, p[2] + 0.022, 1); }
  // tył: szyba, spojler dachowy ze światłem stop, pionowe lampy na słupku, chromowana listwa z owalem
  c.decal('Dark', [[0, 1.36, -1.75], [0.47, 1.34, -1.73], [0.53, 1.28, -1.76], [0.6, 1.06, -1.85], [0.55, 1.0, -1.88], [0, 0.97, -1.93]], R, 0.005, { sym: true }); c.decal('Glass', [[0, 1.34, -1.75], [0.45, 1.32, -1.73], [0.5, 1.27, -1.76], [0.565, 1.065, -1.85], [0.52, 1.02, -1.88], [0, 0.99, -1.93]], R, 0.009, { sym: true });
  { const rows = []; for (let i = 0; i <= 12; i++) { const x = lerp(-0.56, 0.56, i / 12), k = Math.abs(x) / 0.56, a = c.on([x, 2, -1.45], DN, 0.002), b = c.on([x, 2, -1.62], DN, 0.02 * (1 - k ** 6)); if (i % 12 === 0) { const e = c.on([x, 2, -1.66], DN, 0.002); rows.push([a, b, e, e, e]); } else { const y = b[1] - 0.035; rows.push([a, b, [x, y, -1.87 + 0.05 * k * k], [x, y - 0.032, -1.86 + 0.05 * k * k], [x * 0.97, y - 0.06, -1.7]]); } } m.grid('Paint', rows, { out: (q) => [0, q[1] - 1.345, (q[2] + 1.7) * 0.25], crease: 40 }); }
  m.box('TailLight', 0.3, 0.018, 0.012, 0, c.on([0, 2, -1.62], DN, 0.02)[1] - 0.051, -1.87, {});
  const tl = [[0.555, 1.31, -1.74], [0.64, 1.18, -1.72], [0.74, 1.05, -1.66], [0.83, 0.98, -1.55], [0.85, 0.88, -1.53], [0.8, 0.79, -1.68], [0.58, 0.765, -1.87], [0.6, 0.9, -1.86], [0.625, 1.06, -1.82]], tm = tl.reduce((s, p) => s.map((v, i) => v + p[i] / tl.length), [0, 0, 0]); c.decal('Dark', tl, RS, 0.006, { max: 0.085 }); c.decal('TailLight', tl.map((p) => p.map((v, i) => lerp(v, tm[i], 0.05))), RS, 0.011, { max: 0.085 }); c.decal('Lens', [[0.65, 1.0, -1.82], [0.74, 0.985, -1.74], [0.75, 0.89, -1.74], [0.64, 0.885, -1.84]], RS, 0.016, { max: 0.07 }); c.decal('Amber', [[0.64, 0.87, -1.84], [0.74, 0.87, -1.74], [0.73, 0.815, -1.76], [0.625, 0.805, -1.85]], RS, 0.016, { max: 0.07 });
  c.decal('Chrome', Q([[0, 0.925], [0.44, 0.92], [0.43, 0.885], [0, 0.885]], -2), R, 0.012, { sym: true }); c.disc('Chrome', [0, 0.905, -2], 0.034, R, 0.018, { sx: 2.0, mirror: false }); c.disc('Livery', [0, 0.905, -2], 0.027, R, 0.023, { sx: 2.1, mirror: false }); { const p = c.on([0, 0.805, -3], R); c.plate('PVZ 71F', 0.805, p[2] - 0.02, -1, 0.05); }
  c.line('Dark', Q([[0.57, 0.9], [0.52, 0.7], [0.44, 0.665], [0, 0.655]], -2), R, 0.009, 0.004, { sym: true }); c.decal('Dark', Q([[0, 0.4], [0.35, 0.385], [0.55, 0.32], [0.62, 0.23], [0, 0.22]], -2), R, 0.007, { sym: true }); c.decal('TailLight', [[0.6, 0.41, -1.9], [0.78, 0.44, -1.75], [0.77, 0.395, -1.77], [0.62, 0.37, -1.9]], RS, 0.008);
  m.tube('Dark', [c.on([-0.02, 1.01, -2], R, 0.014), c.on([0.2, 1.05, -2], R, 0.016), c.on([0.4, 1.07, -2], R, 0.014)], 0.011, { seg: 5, n: 5 });
  c.mirror('Paint', 0.68, 0.99, 0.79); for (const s of [1, -1]) m.tube('Dark', [c.on([0.06 * s, 1.07, 0.96], WS, 0.016), c.on([s > 0 ? 0.52 : -0.42, 1.08, 0.9], WS, 0.016)], 0.008, { seg: 4, n: 3 }); m.tube('Dark', [[0, c.top(-0.02) - 0.005, -0.02], [0, c.top(-0.02) + 0.3, -0.34]], 0.005, { seg: 4, n: 1 }); m.sphere('Dark', 0.024, 0, c.top(-0.02) + 0.002, -0.02, { sz: 1.5, seg: 8 });
  c.police(-0.6, 0.48, 0.7, 0.76, -0.86);
  return finish(c, 'fiesta', [[0.8, 0.28], [0.8, 1.02], [0.55, 1.15], [0.28, 1.265], [0, 1.345], [-0.215, 1.365], [-0.21, 1.0], [-0.2, 0.6], [-0.22, 0.28]]);
}
const only = process.argv.slice(2);
for (const [n, f] of Object.entries({ lancer, fiesta })) if (!only.length || only.includes(n)) { const c = f(); if (c.miss) console.log(n, 'punkty poza blachą:', c.miss); if (process.env.STAT) for (const [k, l] of c.m.parts) console.log(k, l.reduce((s, g) => s + (g.index ? g.index.count : g.attributes.position.count) / 3, 0)); await c.m.save('car_' + n); }
