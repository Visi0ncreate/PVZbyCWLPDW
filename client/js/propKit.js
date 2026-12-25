// Zestaw do rekwizytów z fakturą: jeden atlas tekstur rysowany w kodzie (słoma, drewno, blacha, cegła, żwir, płótno…)
// i bryły z gładkim cieniowaniem. Wszystkie rekwizyty dzielą jeden materiał, więc scalają się w kilka siatek na całą mapę.
import * as THREE from 'three';
import { Geo } from './geo.js';
import { lam } from './materials.js';

let seed = 1;
export const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, R = (a, b) => a + (b - a) * rnd(), reseed = (s) => { seed = s; };
const C = 512, W = C * 4, H = C * 2, CELL = {
  strawSide: [0, 0, C, C], strawEnd: [C, 0, C, C], straw: [C * 2, 0, C, C], wood: [C * 3, 0, C, C],
  metal: [0, C, C, C], brick: [C, C, C, C], gravel: [C * 2, C, C, C],
  plain: [C * 3, C, C / 2, C / 2], canvas: [C * 3.5, C, C / 2, C / 2], rings: [C * 3, C * 1.5, C / 2, C / 2], bark: [C * 3.5, C * 1.5, C / 2, C / 2],
};
const grey = (v, a = 1) => `rgba(${v | 0},${v | 0},${v | 0},${a})`;
function atlas() {
  reseed(4711); const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d');
  const cell = (k, fn) => { const [cx, cy, w, h] = CELL[k]; x.save(); x.beginPath(); x.rect(cx, cy, w, h); x.clip(); x.translate(cx, cy); fn(w, h); x.restore(); };
  const line = (x0, y0, x1, y1, st, lw) => { x.strokeStyle = st; x.lineWidth = lw; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); };
  const speck = (w, h, n, lo, hi, a, s = 3) => { for (let i = 0; i < n; i++) { x.fillStyle = grey(R(lo, hi), a); x.fillRect(rnd() * w, rnd() * h, R(1, s), R(1, s)); } };
  const straw = (a) => { const l = R(0, 1); return `rgba(${170 + 80 * l | 0},${128 + 82 * l | 0},${52 + 74 * l | 0},${a})`; };
  // bok beli: źdźbła owinięte dookoła (kafelkuje się w poziomie) i siatka
  cell('strawSide', (w, h) => {
    x.fillStyle = '#b8944a'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { const px = rnd() * w, py = rnd() * h, l = R(25, 110), d = R(-9, 9), c = straw(R(0.5, 1)), lw = R(1, 2.8); for (const o of [0, -w]) line(px + o, py, px + o + l, py + d, c, lw); }
    for (let i = 0; i < 260; i++) { const px = rnd() * w, py = rnd() * h; line(px, py, px + R(8, 30), py + R(-3, 3), 'rgba(70,46,14,.55)', R(1, 2.4)); }
    for (let k = 0; k < 7; k++) { const y = (k + 0.5) * h / 7; x.fillStyle = 'rgba(70,46,14,.16)'; x.fillRect(0, y - 5, w, 10); }
    for (let k = -8; k < 24; k++) { line(k * 32, 0, k * 32 + 32, h, 'rgba(255,250,232,.17)', 1.3); line(k * 32 + 32, 0, k * 32, h, 'rgba(255,250,232,.17)', 1.3); }
  });
  // czoło beli: spirala zwoju i końce źdźbeł
  cell('strawEnd', (w, h) => {
    x.fillStyle = '#a98240'; x.fillRect(0, 0, w, h); x.translate(w / 2, h / 2);
    for (let i = 0; i < 5200; i++) { const r = Math.sqrt(rnd()) * 262, a = rnd() * 6.2832, l = R(6, 34), b = a + Math.PI / 2 + R(-0.35, 0.35), px = Math.cos(a) * r, py = Math.sin(a) * r; line(px, py, px + Math.cos(b) * l, py + Math.sin(b) * l, straw(R(0.55, 1)), R(1, 2.6)); }
    x.beginPath(); for (let a = 0; a < 6.2832 * 11; a += 0.1) { const r = 6 + a * 3.55 + Math.sin(a * 3.7) * 2; x[a ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } x.strokeStyle = 'rgba(64,40,10,.42)'; x.lineWidth = 5; x.stroke();
    x.strokeStyle = 'rgba(255,232,170,.28)'; x.lineWidth = 2; x.stroke();
    for (let i = 0; i < 700; i++) { const r = Math.sqrt(rnd()) * 256, a = rnd() * 6.2832; x.fillStyle = rnd() < 0.5 ? 'rgba(60,38,10,.6)' : 'rgba(255,238,185,.8)'; x.beginPath(); x.arc(Math.cos(a) * r, Math.sin(a) * r, R(1, 2.6), 0, 7); x.fill(); }
    x.fillStyle = 'rgba(50,30,8,.5)'; x.beginPath(); x.arc(0, 0, 11, 0, 7); x.fill();
  });
  // kostka: krótko cięta słoma w warstwach
  cell('straw', (w, h) => {
    x.fillStyle = '#b28c42'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 4200; i++) { const px = R(-30, w), py = rnd() * h, a = R(-0.4, 0.4), l = R(14, 70); line(px, py, px + Math.cos(a) * l, py + Math.sin(a) * l, straw(R(0.55, 1)), R(1, 3)); }
    for (let i = 0; i < 420; i++) { const px = rnd() * w, py = rnd() * h; line(px, py, px + R(8, 34), py + R(-6, 6), 'rgba(66,42,12,.55)', R(1, 2.6)); }
    for (let k = 1; k < 10; k++) { const px = k * w / 10 + R(-8, 8); line(px, 0, px + R(-8, 8), h, 'rgba(66,42,12,.22)', R(3, 7)); }
  });
  // deska: słoje wzdłuż X, sęki, pęknięcia (jasna – kolor nadaje wierzchołek)
  cell('wood', (w, h) => {
    x.fillStyle = grey(206); x.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 1.6) { const v = R(150, 245), a0 = R(0, 6), am = R(0.5, 3), f = R(0.006, 0.016); x.strokeStyle = grey(v, R(0.25, 0.7)); x.lineWidth = R(0.8, 2.6); x.beginPath(); for (let q = 0; q <= w; q += 16) x[q ? 'lineTo' : 'moveTo'](q, y + Math.sin(q * f + a0) * am); x.stroke(); }
    for (let i = 0; i < 9; i++) { const px = R(30, w - 30), py = R(16, h - 16), r = R(4, 9); for (let k = 5; k > 0; k--) { x.strokeStyle = grey(70 + k * 24, 0.55); x.lineWidth = 2; x.beginPath(); x.ellipse(px, py, r + k * 4.5, r * 0.55 + k * 2, 0, 0, 7); x.stroke(); } x.fillStyle = grey(66, 0.9); x.beginPath(); x.ellipse(px, py, r, r * 0.6, 0, 0, 7); x.fill(); }
    for (let i = 0; i < 46; i++) { const px = rnd() * w, py = rnd() * h; line(px, py, px + R(30, 170), py + R(-2, 2), grey(58, R(0.35, 0.75)), R(0.8, 2)); }
    speck(w, h, 2600, 90, 255, 0.22);
  });
  // blacha falista: fala w pionie obrazu, zacieki, nity
  cell('metal', (w, h) => {
    for (let q = 0; q < w; q++) { x.fillStyle = grey(196 + 44 * Math.sin(q / w * Math.PI * 2 * 12)); x.fillRect(q, 0, 1.5, h); }
    for (let i = 0; i < 90; i++) { const px = rnd() * w, py = rnd() * h, l = R(40, 260), g = x.createLinearGradient(0, py, 0, py + l); g.addColorStop(0, rnd() < 0.3 ? 'rgba(128,72,34,.3)' : 'rgba(70,74,78,.2)'); g.addColorStop(1, 'rgba(90,80,70,0)'); x.fillStyle = g; x.fillRect(px, py, R(3, 12), l); }
    x.fillStyle = grey(110, 0.55); x.fillRect(0, h - 5, w, 5); x.fillStyle = grey(250, 0.5); x.fillRect(0, 0, w, 4);
    for (let q = 0; q < 24; q++) { x.fillStyle = grey(88, 0.8); x.beginPath(); x.arc((q + 0.5) * w / 24, 14, 2.6, 0, 7); x.fill(); }
  });
  // cegła: 12 warstw na kafel
  cell('brick', (w, h) => {
    x.fillStyle = grey(176); x.fillRect(0, 0, w, h); const bh = h / 16, bw = w / 8;
    for (let j = 0; j < 16; j++) for (let i = -1; i < 8; i++) { const v = R(150, 250), px = (i + (j % 2) * 0.5) * bw; x.fillStyle = `rgb(${v | 0},${v * R(0.86, 1) | 0},${v * R(0.8, 0.96) | 0})`; x.fillRect(px + 2, j * bh + 2, bw - 4, bh - 4); x.fillStyle = grey(80, 0.25); x.fillRect(px + 2, (j + 1) * bh - 6, bw - 4, 3); if (i === -1) { x.fillStyle = `rgb(${v | 0},${v * 0.92 | 0},${v * 0.88 | 0})`; x.fillRect(px + w + 2, j * bh + 2, bw - 4, bh - 4); } }
    speck(w, h, 5000, 60, 255, 0.16);
  });
  cell('gravel', (w, h) => {
    x.fillStyle = grey(104); x.fillRect(0, 0, w, h);
    for (let i = 0; i < 3400; i++) { const px = rnd() * w, py = rnd() * h, r = R(3, 10), v = R(120, 240), a = rnd() * 3; x.fillStyle = grey(40, 0.45); x.beginPath(); x.ellipse(px + 1.5, py + 2.5, r, r * 0.75, a, 0, 7); x.fill(); x.fillStyle = `rgb(${v | 0},${v * R(0.93, 1) | 0},${v * R(0.84, 0.98) | 0})`; x.beginPath(); x.ellipse(px, py, r, r * 0.72, a, 0, 7); x.fill(); x.fillStyle = grey(255, 0.25); x.beginPath(); x.ellipse(px - r * 0.25, py - r * 0.25, r * 0.45, r * 0.3, a, 0, 7); x.fill(); }
  });
  cell('plain', (w, h) => { x.fillStyle = grey(240); x.fillRect(0, 0, w, h); speck(w, h, 2200, 170, 255, 0.25, 4); for (let i = 0; i < 26; i++) { const px = rnd() * w; x.fillStyle = grey(120, R(0.03, 0.1)); x.fillRect(px, rnd() * h, R(2, 7), R(30, 160)); } });
  cell('canvas', (w, h) => { x.fillStyle = grey(232); x.fillRect(0, 0, w, h); for (let q = 0; q < w; q += 3) { x.fillStyle = grey(q % 2 ? 255 : 170, 0.16); x.fillRect(q, 0, 1.5, h); x.fillRect(0, q, w, 1.5); } for (let i = 0; i < 22; i++) line(rnd() * w, rnd() * h, rnd() * w, rnd() * h, grey(rnd() < 0.5 ? 110 : 255, 0.09), R(5, 16)); });
  cell('rings', (w, h) => { x.fillStyle = grey(214); x.fillRect(0, 0, w, h); for (let r = 124; r > 3; r -= R(4, 9)) { x.strokeStyle = grey(R(110, 165), 0.8); x.lineWidth = R(1.2, 3); x.beginPath(); x.ellipse(w / 2 + 4, h / 2 - 3, r, r * 0.96, 0.4, 0, 7); x.stroke(); } for (let i = 0; i < 8; i++) { const a = R(0, 6.28), r = R(40, 122); line(w / 2, h / 2, w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r, grey(70, 0.5), 2); } });
  cell('bark', (w, h) => { x.fillStyle = grey(120); x.fillRect(0, 0, w, h); for (let i = 0; i < 620; i++) { const px = R(-20, w), py = rnd() * h; line(px, py, px + R(14, 70), py + R(-5, 5), grey(rnd() < 0.45 ? R(40, 80) : R(140, 220), 0.75), R(1.5, 5)); } });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData.shared = true; return t;
}
let MAT = null; export const propMaterial = () => (MAT ||= lam({ map: atlas() }));

const V = (a) => new THREE.Vector3(...a), colOf = (c) => (c.isColor ? c : new THREE.Color(c));
export class Kit {
  constructor() { this.g = new Geo(); this.M = new THREE.Matrix4(); this.N = new THREE.Matrix3(); this.v = new THREE.Vector3(); }
  // układ, w którym powstają następne bryły: położenie i obrót (XYZ)
  at(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { this.M.makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z); this.N.setFromMatrix4(this.M); return this; }
  put(p, n, uv, c) { const v = this.v.set(...p).applyMatrix4(this.M), q = [v.x, v.y, v.z]; v.set(...n).applyMatrix3(this.N).normalize(); this.g.vert(...q, v.x, v.y, v.z, uv[0], uv[1], c); }
  // u, v 0..1 w obrębie pola atlasu (v rośnie w górę); margines chroni przed przeciekaniem sąsiadów
  uv(cell, u, v) { const [x, y, w, h] = CELL[cell], m = 0.012; return [(x + w * (m + u * (1 - 2 * m))) / W, 1 - (y + h * (m + (1 - v) * (1 - 2 * m))) / H]; }
  tri(a, b, c, uvs, cell, col, n = null) { col = colOf(col); n ||= V(b).sub(V(a)).cross(V(c).sub(V(a))).normalize().toArray(); const N = Array.isArray(n[0]) ? n : [n, n, n]; [a, b, c].forEach((p, i) => this.put(p, N[i], this.uv(cell, ...uvs[i]), col)); }
  quad(a, b, c, d, uvs, cell, col, n = null) { n ||= V(b).sub(V(a)).cross(V(d).sub(V(a))).normalize().toArray(); if (!Number.isFinite(n[0])) n = [0, 1, 0]; const N = Array.isArray(n[0]) ? n : [n, n, n, n]; this.tri(a, b, c, [uvs[0], uvs[1], uvs[2]], cell, col, [N[0], N[1], N[2]]); this.tri(a, c, d, [uvs[0], uvs[2], uvs[3]], cell, col, [N[0], N[2], N[3]]); }
  // losowy wycinek pola o rozmiarze du×dv
  patch(du, dv) { du = Math.min(1, du); dv = Math.min(1, dv); const u = rnd() * (1 - du), v = rnd() * (1 - dv); return [[u, v], [u + du, v], [u + du, v + dv], [u, v + dv]]; }
  // prostopadłościan; słoje biegną wzdłuż dłuższego boku każdej ściany. o: rot [x,y,z], skip – pominięte ściany (np. 'b' spód), su/sv – metrów na pole
  box(w, h, d, x, y, z, cell, col, o = {}) {
    const E = new THREE.Matrix4(); if (o.rot) E.makeRotationFromEuler(new THREE.Euler(...o.rot)); E.setPosition(x, y, z);
    const T = (p) => V(p).applyMatrix4(E).toArray(), a = w / 2, b = h / 2, c = d / 2, su = o.su || 2.4, sv = o.sv || 1.2;
    const F = { f: [[-a, -b, c], [a, -b, c], [a, b, c], [-a, b, c], w, h], k: [[a, -b, -c], [-a, -b, -c], [-a, b, -c], [a, b, -c], w, h], r: [[a, -b, c], [a, -b, -c], [a, b, -c], [a, b, c], d, h], l: [[-a, -b, -c], [-a, -b, c], [-a, b, c], [-a, b, -c], d, h], t: [[-a, b, c], [a, b, c], [a, b, -c], [-a, b, -c], w, d], b: [[-a, -b, -c], [a, -b, -c], [a, -b, c], [-a, -b, c], w, d] };
    for (const [k, [p, q, r, s, l, m]] of Object.entries(F)) { if (o.skip?.includes(k)) continue; const uv = l >= m ? this.patch(l / su, m / sv) : (([A, B, D, G]) => [A, G, D, B])(this.patch(m / su, l / sv)); this.quad(T(p), T(q), T(r), T(s), uv, cell, o.cols?.[k] ?? col); }
  }
  // bryła obrotowa wokół Y. prof: [promień, y] od dołu; powtórzony punkt = ostra krawędź. o: seg, ru – ile razy pole owija się dookoła (drewno i kora: słoje wzdłuż osi), sv – metrów na pole w pionie, sweep – [kąt od, kąt], wob(kąt, i) – zniekształcenie promienia
  lathe(prof, cell, col, o = {}) {
    const seg = o.seg || 16, ru = o.ru || 1, sv = o.sv || 1e9, cols = Array.isArray(col) ? col : null, n = prof.length, nr = [];
    for (let i = 0; i < n - 1; i++) { const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dy); nr.push(l < 1e-6 ? null : [dy / l, -dr / l]); }
    const avg = (i, k) => { const a = nr[i], b = nr[k]; if (!b || !a) return a || b; const q = [a[0] + b[0], a[1] + b[1]], l = Math.hypot(...q) || 1; return a[0] * b[0] + a[1] * b[1] < 0.5 ? a : [q[0] / l, q[1] / l]; };
    const [t0, tl] = o.sweep || [0, Math.PI * 2]; let len = 0;
    for (let i = 0; i < n - 1; i++) {
      if (!nr[i]) continue; const [r0, y0] = prof[i], [r1, y1] = prof[i + 1], n0 = avg(i, i - 1), n1 = avg(i, i + 1), L = Math.hypot(r1 - r0, y1 - y0), v0 = sv > 1e8 ? i / (n - 1) : (len / sv) % 1, v1 = sv > 1e8 ? (i + 1) / (n - 1) : Math.min(1, v0 + L / sv); len += L;
      for (let k = 0; k < seg; k++) {
        const a = t0 + tl * k / seg, b = t0 + tl * (k + 1) / seg, w = (t, q) => 1 + (o.wob ? o.wob(t % (Math.PI * 2), q) : 0), u = (k * ru / seg) % 1, u1 = u + ru / seg, P = (t, r, y, q) => [Math.cos(t) * r * w(t, q), y, -Math.sin(t) * r * w(t, q)], N = (t, m) => [Math.cos(t) * m[0], m[1], -Math.sin(t) * m[0]];
        const A = P(a, r0, y0, i), B = P(b, r0, y0, i), D = P(b, r1, y1, i + 1), G = P(a, r1, y1, i + 1), c = cols ? cols[i] : col, flat = o.disc && Math.abs(nr[i][1]) > 0.9, e = o.discR || Math.max(r0, r1), S = (p) => [0.5 + p[0] / e * 0.49, 0.5 + p[2] / e * 0.49];
        const uv = flat ? [S(A), S(B), S(D), S(G)] : cell === 'bark' || cell === 'wood' ? [[v0, u], [v0, u1], [v1, u1], [v1, u]] : [[u, v0], [u1, v0], [u1, v1], [u, v1]], ce = flat ? o.disc : cell;
        if (r0 > 1e-4) this.tri(A, B, D, [uv[0], uv[1], uv[2]], ce, c, [N(a, n0), N(b, n0), N(b, n1)]);
        if (r1 > 1e-4) this.tri(A, D, G, [uv[0], uv[2], uv[3]], ce, c, [N(a, n0), N(b, n1), N(a, n1)]);
      }
    }
  }
  // okrągły pręt / pal między dwoma punktami (bez końców, chyba że cap)
  rod(a, b, r0, r1, cell, col, o = {}) {
    const p = V(a), q = V(b), d = q.clone().sub(p), L = d.length(), Q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), M0 = this.M, N0 = this.N;
    this.M = M0.clone().multiply(new THREE.Matrix4().compose(p, Q, new THREE.Vector3(1, 1, 1))); this.N = new THREE.Matrix3().setFromMatrix4(this.M);
    const pr = [[r0, 0], [r1, L]]; if (o.cap) pr.push([r1, L], [0, L]); if (o.cap === 2) pr.unshift([0, 0], [r0, 0]);
    this.lathe(pr, cell, col, { seg: o.seg || 6, disc: o.cap ? o.disc || 'rings' : null, ...o }); this.M = M0; this.N = N0;
  }
  // nieregularny kamień
  stone(x, y, z, r, col, cell = 'gravel') {
    const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position, s = rnd() * 99, f = (v) => { const q = Math.sin(Math.round(v.x * 99) * 1.3 + Math.round(v.y * 99) * 2.1 + Math.round(v.z * 99) * 0.7 + s) * 0.5 + 0.5; return v.multiplyScalar(0.78 + 0.34 * q).multiply(new THREE.Vector3(1, 0.72, 1)).add(new THREE.Vector3(x, y, z)); };
    for (let i = 0; i < p.count; i += 3) this.tri(...[0, 1, 2].map((k) => f(new THREE.Vector3().fromBufferAttribute(p, i + k)).toArray()), this.patch(0.16, 0.16).slice(0, 3), cell, col);
  }
  // rozsypane źdźbła na ziemi w pierścieniu r0..r1
  litter(n, r0, r1, hAt = null, sx = 1, sz = 1) {
    for (let i = 0; i < n; i++) { const a = R(0, 6.28), r = R(r0, r1), x = Math.cos(a) * r * sx, z = Math.sin(a) * r * sz, b = R(0, 6.28), l = R(0.14, 0.38), w = R(0.012, 0.028), dx = Math.cos(b), dz = Math.sin(b), y = 0.03 + (hAt ? hAt(x, z) : 0), A = [x - dz * w, y, z + dx * w], B = [x + dz * w, y, z - dx * w], T = [x + dx * l, y + R(0.02, 0.16), z + dz * l]; this.tri(A, B, T, this.patch(0.06, 0.02).slice(0, 3), 'straw', 0xffffff, [0, 1, 0]); this.tri(B, A, T, this.patch(0.06, 0.02).slice(0, 3), 'straw', 0xffffff, [0, 1, 0]); }
  }
  mesh() { const m = new THREE.Mesh(this.g.build(), propMaterial()); m.castShadow = m.receiveShadow = true; return m; }
}
