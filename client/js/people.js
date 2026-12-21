// v31: nowe modele cywilów (NPC). Ciało, twarz, włosy i ubrania są składane z przekrojów i przypinane do dotychczasowego
// szkieletu z human.glb, więc wszystkie animacje (chód, bieg, siedzenie, celowanie, machanie) działają bez zmian.
// Każdy wariant to jedna siatka (1 wywołanie rysowania); kształt jest wspólny, a kolory ma każda postać własne.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const PARTS = ['Skin', 'Hair', 'Shirt', 'Pants', 'Shoes', 'Accent', 'White', 'Dark', 'Lip', 'Metal', 'Sole', 'Iris', 'Gold'];
const P = Object.fromEntries(PARTS.map((k, i) => [k, i]));
const FIXED = { White: 0xf3f1ec, Dark: 0x1b1a1c, Metal: 0xb8bcc2, Sole: 0xe6e3dc, Gold: 0xe0aa35 };
export const HAIR_STYLES = { m: ['short', 'side', 'short', 'cap', 'beanie', 'bald', 'side'], f: ['long', 'pony', 'bun', 'long', 'bob', 'pony'] };
export const OUTFITS = { m: ['tee', 'shirt', 'jacket', 'hoodie', 'suit', 'tee', 'jacket'], f: ['tee', 'dress', 'jacket', 'shirt', 'hoodie', 'dress'] };

const lerp = (a, b, t) => a + (b - a) * t, sat = (t) => Math.min(1, Math.max(0, t)), ss = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
// profil [y, promień x, promień z, przesunięcie z] → wartości na wysokości y
const at = (prof, y) => { let i = 0; while (i < prof.length - 2 && y > prof[i + 1][0]) i++; const a = prof[i], b = prof[i + 1], t = sat((y - a[0]) / (b[0] - a[0])); return [lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3] || 0, b[3] || 0, t)]; };
const HEAD = [[1.508, 0.022, 0.03, 0.036], [1.522, 0.047, 0.056, 0.03], [1.55, 0.067, 0.079, 0.016], [1.59, 0.08, 0.095, 0.006], [1.64, 0.088, 0.104, 0], [1.69, 0.088, 0.105, -0.003], [1.73, 0.077, 0.094, -0.006], [1.758, 0.056, 0.07, -0.008], [1.774, 0.028, 0.036, -0.008], [1.778, 0.001, 0.001, -0.008]];
const SCALP = [...HEAD.slice(0, 6), [1.734, 0.077, 0.094, -0.006], [1.769, 0.056, 0.07, -0.008], [1.788, 0.028, 0.036, -0.008], [1.795, 0.001, 0.001, -0.008]]; // ta sama głowa z miejscem na włosy na czubku
const TORSO = {
  m: [[0.9, 0.158, 0.11], [0.97, 0.156, 0.108], [1.06, 0.15, 0.102], [1.16, 0.158, 0.106], [1.28, 0.176, 0.117, 0.003], [1.36, 0.186, 0.116], [1.415, 0.184, 0.104], [1.445, 0.158, 0.088, -0.004], [1.472, 0.096, 0.072, -0.004], [1.495, 0.06, 0.058, -0.002]],
  f: [[0.9, 0.163, 0.114], [0.97, 0.15, 0.106], [1.06, 0.124, 0.09], [1.12, 0.122, 0.09], [1.22, 0.14, 0.106, 0.008], [1.3, 0.151, 0.122, 0.016], [1.37, 0.162, 0.106, 0.006], [1.415, 0.164, 0.093], [1.443, 0.14, 0.08, -0.004], [1.472, 0.08, 0.063, -0.004], [1.495, 0.052, 0.052, -0.002]],
};
const POW = 2.35; // przekrój tułowia: lekko kanciasta elipsa
const se = (a, p) => { const c = Math.cos(a), s = Math.sin(a), k = Math.pow(Math.pow(Math.abs(c), p) + Math.pow(Math.abs(s), p), -1 / p); return [c * k, s * k]; }; // a = 0 → bok +X, a = 90° → przód +Z
const wTorso = (x, y) => { const h = ss(0.92, 1.04, y), c = ss(1.06, 1.26, y); return [['Bone', 1 - h], ['spine', h * (1 - c)], ['chest', h * c]]; };
const wLeg = (s) => (x, y) => { const q = s > 0 ? 'L' : 'R', h = ss(0.99, 0.84, y), k = ss(0.6, 0.46, y), f = ss(0.13, 0.08, y); return [['Bone', 1 - h], ['thigh' + q, h * (1 - k)], ['shin' + q, h * k * (1 - f)], ['foot' + q, h * k * f]]; };
const wSkirt = (x, y) => { const h = ss(0.97, 0.74, y), l = ss(-0.09, 0.09, x); return [['Bone', 1 - h], ['thighL', h * l], ['thighR', h * (1 - l)]]; };
const one = (b) => () => [[b, 1]];

class Body {
  constructor(bones) { this.bones = bones; this.list = []; }
  // siatka (nu × nv) punktów f(u, v) → [x, y, z]; wrap = zamknięta dookoła
  grid(nu, nv, f, part, w, wrap = true) {
    const pos = [], idx = [], cols = wrap ? nu : nu + 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i < cols; i++) pos.push(...f(i / nu, j / nv));
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * cols + i, b = j * cols + (i + 1) % cols, c = a + cols, d = b + cols; idx.push(a, c, b, b, c, d); }
    return this.raw(pos, idx, part, w);
  }
  raw(pos, idx, part, w, flip = null) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    // ściany mają patrzeć na zewnątrz: porównaj normalne ze środkiem bryły (flip = środek podany ręcznie)
    const c = flip || [0, 1, 2].map((k) => { let s = 0; for (let i = k; i < pos.length; i += 3) s += pos[i]; return s * 3 / pos.length; });
    let sum = 0; const v = (i) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    for (let i = 0; i < idx.length; i += 3) { const a = v(idx[i]), n = v(idx[i + 1]).sub(a).cross(v(idx[i + 2]).sub(a)); sum += n.dot(a.sub(new THREE.Vector3(...c))); }
    if (sum < 0) for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
    g.setIndex(idx); g.computeVertexNormals(); return this.skin(g, part, w);
  }
  skin(g, part, w) {
    const p = g.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const l = w(p.getX(i), p.getY(i), p.getZ(i)).filter((q) => q[1] > 0.001).slice(0, 4), t = l.reduce((a, q) => a + q[1], 0); l.forEach(([b, k], j) => { si[i * 4 + j] = this.bones.indexOf(b); sw[i * 4 + j] = k / t; }); }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    g.setAttribute('part', new THREE.Float32BufferAttribute(new Float32Array(n).fill(P[part]), 1)); g.deleteAttribute('uv'); this.list.push(g); return this;
  }
  prim(g, part, bone, [x, y, z], s = [1, 1, 1], r = [0, 0, 0]) { return this.skin(g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s))), part, one(bone)); }
  ball(part, bone, p, r, s, r3, seg = 10) { return this.prim(new THREE.SphereGeometry(r, seg, Math.ceil(seg * 0.7)), part, bone, p, s, r3); }
  box(part, bone, p, s, r3) { return this.prim(new THREE.BoxGeometry(...s), part, bone, p, [1, 1, 1], r3); }
  // rura po ścieżce: rings = [[x,y,z], promień w poprzek, promień przód-tył]
  limb(rings, part, w, seg = 10, cap = true) {
    const C = rings.map((r) => new THREE.Vector3(...r[0])), N = rings.length, F = C.map((c, i) => { const d = C[Math.min(N - 1, i + 1)].clone().sub(C[Math.max(0, i - 1)]).normalize(), z = new THREE.Vector3(0, 0, 1).addScaledVector(d, -d.z).normalize(); return [new THREE.Vector3().crossVectors(d, z), z]; });
    const pos = [], idx = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2, q = C[j].clone().addScaledVector(F[j][0], Math.cos(a) * rings[j][1]).addScaledVector(F[j][1], Math.sin(a) * rings[j][2]); pos.push(q.x, q.y, q.z); }
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + (i + 1) % seg; idx.push(a, a + seg, b, b, a + seg, b + seg); }
    if (cap) { const e = pos.length / 3; pos.push(...C[N - 1].toArray(), ...C[0].toArray()); for (let i = 0; i < seg; i++) { const b = (i + 1) % seg; idx.push((N - 1) * seg + i, e, (N - 1) * seg + b, b, e + 1, i); } }
    return this.raw(pos, idx, part, w);
  }
  // płat na powierzchni tułowia/głowy: kąt a ∈ [a0(v), a1(v)], wysokość y ∈ [y0(u), y1(u)], odsunięcie o
  patch(prof, pow, [a0, a1], [y0, y1], o, part, w, nu = 8, nv = 5) {
    const fn = (q) => (typeof q === 'function' ? q : () => q), A0 = fn(a0), A1 = fn(a1), Y0 = fn(y0), Y1 = fn(y1), O = fn(o);
    const full = typeof a0 === 'number' && Math.abs(a1 - a0 - Math.PI * 2) < 1e-6;
    return this.grid(nu, nv, (u, v) => { const a = lerp(A0(v), A1(v), u), y = lerp(Y0(a), Y1(a), v), [rx, rz, cz] = at(prof, y), [c, s] = se(a, pow), k = O(a, v, y); return [c * (rx + k), y, s * (rz + k) + cz]; }, part, w, full);
  }
  done() { return mergeGeometries(this.list, false); }
}
const TAU = Math.PI * 2, FRONT = Math.PI / 2;
const S = [0.168, 1.408, 0], E = [0.27, 1.17, -0.02], W = [0.33, 0.93, 0.02]; // bark, łokieć, nadgarstek (z human.glb)
const pt = (s, a, b, t) => [s * lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function build(bones, { sex, outfit, hair, beard, glasses, pack, team }) {
  const cop = team === 'police', thief = team === 'thieves', b = new Body(bones), f = sex === 'f', T = TORSO[sex], long = outfit !== 'tee' && outfit !== 'dress', dress = outfit === 'dress', loose = outfit === 'hoodie' ? 0.014 : outfit === 'jacket' || outfit === 'suit' ? 0.01 : 0.002, H = one('head');
  // ---- tułów
  const hem = outfit === 'shirt' ? 0.955 : outfit === 'suit' ? 0.86 : 0.9;
  b.patch(T, POW, [0, TAU], [hem, outfit === 'tee' || dress ? 1.468 : 1.482], (a, v, y) => loose + (outfit === 'shirt' || dress ? 0 : 0.007 * ss(1.06, 0.95, y)), 'Shirt', wTorso, 20, 11);
  b.limb([[[0, 1.44, -0.002], f ? 0.05 : 0.06, f ? 0.05 : 0.06], [[0, 1.49, 0], f ? 0.044 : 0.054, f ? 0.046 : 0.056], [[0, 1.56, 0.004], f ? 0.043 : 0.053, f ? 0.046 : 0.056]], 'Skin', (x, y) => [['chest', 1 - ss(1.45, 1.5, y)], ['head', ss(1.45, 1.5, y)]], 12, false);
  if (outfit === 'tee') b.patch(T, POW, [0, TAU], [1.462, 1.476], 0.007, 'Shirt', wTorso, 20, 1).patch(T, POW, [FRONT - 0.5, FRONT + 0.5], [1.24, 1.34], 0.0065, 'Accent', wTorso, 6, 3);
  if (outfit === 'shirt' && !cop) { b.patch(T, POW, [FRONT - 0.09, FRONT + 0.09], [0.96, 1.46], 0.005, 'Shirt', wTorso, 1, 9); for (let y = 1.0; y < 1.45; y += 0.075) { const [, rz, cz] = at(T, y); b.skin(new THREE.SphereGeometry(0.006, 6, 4).translate(0, y, rz + cz + 0.007), 'White', wTorso); } }
  if (outfit === 'jacket') {
    b.patch(T, POW, [(v) => FRONT - 0.13 - 0.2 * v, (v) => FRONT + 0.13 + 0.2 * v], [0.932, 1.475], (a, v) => 0.0135 + 0.006 * (1 - v), 'Accent', wTorso, 5, 10); // koszulka pod rozpiętą kurtką
    for (const s of [-1, 1]) b.patch(T, POW, [(v) => FRONT + s * (0.13 + 0.2 * v), (v) => FRONT + s * (0.19 + 0.24 * v)], [0.932, 1.475], 0.02, 'Shirt', wTorso, 1, 10).patch(T, POW, [FRONT + s * 0.62 - 0.14, FRONT + s * 0.62 + 0.14], [1.0, 1.018], 0.013, 'Dark', wTorso, 3, 1);
    b.patch(T, POW, [0, TAU], [0.893, 0.93], 0.0205, 'Dark', wTorso, 20, 1);
  }
  if (outfit === 'suit') {
    b.patch(T, POW, [(v) => FRONT - 0.02 - 0.42 * v, (v) => FRONT + 0.02 + 0.42 * v], [1.16, 1.48], 0.0125, 'White', wTorso, 6, 7).patch(T, POW, [(v) => FRONT - 0.13 + 0.03 * v, (v) => FRONT + 0.13 - 0.03 * v], [1.17, 1.475], 0.0165, 'Accent', wTorso, 2, 7);
    for (const s of [-1, 1]) b.patch(T, POW, [(v) => FRONT + s * (0.02 + 0.42 * v), (v) => FRONT + s * (0.06 + 0.72 * Math.sin(v * 2.4))], [1.16, 1.47], 0.0185, 'Shirt', wTorso, 2, 7).patch(T, POW, [FRONT + s * 0.66 - 0.17, FRONT + s * 0.66 + 0.17], [1.02, 1.045], 0.0135, 'Shirt', wTorso, 3, 1);
    for (const y of [1.06, 1.13]) { const [, rz, cz] = at(T, y); b.skin(new THREE.SphereGeometry(0.008, 6, 4).translate(0, y, rz + cz + 0.013), 'Dark', wTorso); }
  }
  if (outfit === 'hoodie') {
    b.patch(T, POW, [FRONT - 0.5, FRONT + 0.5], [1.0, 1.12], 0.021, 'Shirt', wTorso, 6, 3).patch(T, POW, [0, TAU], [0.885, 0.925], 0.022, 'Shirt', wTorso, 20, 1);
    if (!thief) b.grid(16, 6, (u, v) => { const a = u * TAU, q = v * Math.PI * 2, back = sat(0.5 - Math.sin(a) * 0.6), R = 0.072 + back * 0.022, r = 0.017 + back * 0.022; return [Math.cos(a) * (R + r * Math.cos(q)), 1.476 + r * 0.8 * Math.sin(q) + back * 0.012, Math.sin(a) * (R + r * Math.cos(q)) - 0.008 - back * 0.012]; }, 'Shirt', one('chest'));
    for (const s of [-1, 1]) b.limb([[[s * 0.03, 1.462, 0.09], 0.0035, 0.0035], [[s * 0.034, 1.4, 0.122], 0.0035, 0.0035], [[s * 0.036, 1.34, 0.134], 0.0045, 0.0045]], 'White', one('chest'), 5);
  }
  if (outfit === 'shirt' || outfit === 'suit' || outfit === 'jacket') for (const s of [-1, 1]) b.grid(6, 2, (u, v) => { const a = FRONT + s * (0.16 + u * 2.95), k = v < 0.5 ? 0 : 1, m = v === 0.5 ? 1 : 0; return [Math.cos(a) * (0.062 + k * 0.014 + m * 0.002), 1.476 + m * 0.03 - k * 0.012 * (u < 0.1 ? 2.4 : 1) + (k ? 0 : 0.004), Math.sin(a) * (0.064 + k * 0.016 + m * 0.002) - 0.002]; }, outfit === 'suit' ? 'White' : 'Shirt', one('chest'), false);
  // ---- miednica, nogi / sukienka
  const legSkin = dress, L = f ? 0.92 : 1;
  if (!dress) b.patch([[0.83, 0.02, 0.03], [0.85, 0.1, 0.07], [0.88, 0.152, 0.1], [0.93, f ? 0.158 : 0.154, 0.106], [0.99, f ? 0.142 : 0.149, 0.101]], POW, [0, TAU], [0.83, 0.985], 0, 'Pants', wTorso, 16, 5);
  if (outfit === 'shirt') { b.patch(T, POW, [0, TAU], [0.95, cop ? 0.998 : 0.982], cop ? 0.012 : 0.007, 'Dark', wTorso, 20, 1); const [, rz, cz] = at(T, 0.966); b.skin(new THREE.BoxGeometry(0.036, 0.028, 0.006).translate(0, cop ? 0.974 : 0.966, rz + cz + (cop ? 0.014 : 0.008)), cop ? 'Gold' : 'Metal', wTorso); }
  if (dress) b.patch([[0.52, 0.215, 0.18], [0.7, 0.197, 0.155], [0.86, 0.172, 0.124], [0.93, 0.16, 0.112], [1.0, 0.146, 0.104]], 2.1, [0, TAU], [0.52, 0.98], (a, v) => (1 - v) * 0.012 * Math.sin(a * 9), 'Shirt', wSkirt, 36, 6).patch(T, POW, [0, TAU], [1.045, 1.075], 0.007, 'Accent', wTorso, 20, 1);
  for (const s of [-1, 1]) {
    const k = legSkin ? 0.78 : 1, q = (y) => s * (y > 0.52 ? lerp(0.105, 0.09, (y - 0.52) / 0.42) : lerp(0.11, 0.105, (y - 0.1) / 0.42)), z = (y) => (y > 0.52 ? 0.01 * (0.94 - y) / 0.42 : lerp(-0.016, 0.01, (y - 0.1) / 0.42));
    const prof = legSkin ? [[0.9, 0.08, 0.09], [0.75, 0.074, 0.082], [0.6, 0.06, 0.066], [0.52, 0.053, 0.06], [0.45, 0.05, 0.056], [0.34, 0.053, 0.06], [0.2, 0.04, 0.045], [0.08, 0.033, 0.038]] : [[0.93, 0.078, 0.098], [0.84, 0.086, 0.098], [0.72, 0.079, 0.089], [0.6, 0.068, 0.076], [0.52, 0.063, 0.071], [0.45, 0.06, 0.068], [0.32, 0.058, 0.066], [0.18, 0.054, 0.061], [0.1, 0.056, 0.064], [0.075, 0.057, 0.066]];
    b.limb(prof.map(([y, x, d]) => [[q(y), y, z(y)], x * L, d * L]), legSkin ? 'Skin' : 'Pants', wLeg(s), 12);
    // but: cholewka, podeszwa, sznurówki
    const x0 = s * 0.112, foot = one(s > 0 ? 'footL' : 'footR'), fl = f ? 0.92 : 1;
    const shoe = (rows, part) => b.grid(12, rows.length - 1, (u, v) => { const r = rows[Math.round(v * (rows.length - 1))], a = u * TAU, [c, d] = se(a, 3); return [x0 + c * r[1] * fl, r[2] + (d * 0.5 + 0.5) * (r[3] - r[2]), r[0] * fl]; }, part, foot);
    shoe([[-0.082, 0.002, 0.03, 0.05], [-0.08, 0.034, 0.02, 0.088], [-0.03, 0.044, 0.02, 0.1], [0.03, 0.046, 0.02, 0.09], [0.08, 0.05, 0.02, 0.066], [0.125, 0.046, 0.02, 0.055], [0.147, 0.03, 0.022, 0.044], [0.15, 0.002, 0.028, 0.034]], 'Shoes');
    shoe([[-0.088, 0.002, 0.006, 0.026], [-0.085, 0.038, 0.004, 0.028], [0.0, 0.047, 0.004, 0.028], [0.08, 0.054, 0.004, 0.028], [0.13, 0.049, 0.006, 0.028], [0.155, 0.03, 0.01, 0.028], [0.158, 0.002, 0.014, 0.026]], 'Sole');
    if (!dress) for (let i = 0; i < 3; i++) b.box('White', s > 0 ? 'footL' : 'footR', [x0, 0.093 - i * 0.0085, (0.032 + i * 0.019) * fl], [0.044, 0.005, 0.007], [0.4, 0, 0]);
  }
  // ---- ręce
  for (const s of [-1, 1]) {
    const Q = s > 0 ? 'L' : 'R', a = f ? 0.84 : 1, up = one('upperarm' + Q);
    const wArm = (x, y) => { const e = ss(1.225, 1.115, y), c = ss(0.125, 0.175, Math.abs(x)) * 0.75 + 0.25 * ss(1.44, 1.36, y), h = ss(0.95, 0.92, y); return [['chest', (1 - e) * (1 - c)], ['upperarm' + Q, (1 - e) * c], ['forearm' + Q, e * (1 - h)], ['hand' + Q, e * h]]; };
    const R = [[-0.12, 0.018, 0.034], [-0.04, 0.036, 0.05], [0.0, 0.046, 0.056], [0.12, 0.054, 0.06], [0.4, 0.049, 0.053], [0.8, 0.043, 0.046], [1.0, 0.041, 0.044], [1.2, 0.042, 0.045], [1.55, 0.037, 0.04], [2.0, 0.027, 0.032]];
    const ring = (t, g) => { let i = 0; while (i < R.length - 2 && t > R[i + 1][0]) i++; const m = sat((t - R[i][0]) / (R[i + 1][0] - R[i][0])), p = t < 0 ? [s * (S[0] + t * 0.32), S[1] - t * 0.16, 0] : t <= 1 ? pt(s, S, E, t) : pt(s, E, W, t - 1); return [p, lerp(R[i][1], R[i + 1][1], m) * a + g, lerp(R[i][2], R[i + 1][2], m) * a + g]; };
    const g = 0.004 + loose * 0.8, end = long ? 1.93 : dress ? 0.24 : 0.52;
    b.limb((long ? [1.75, 1.9, 2.03] : [0.2, 0.55, 0.85, 1.0, 1.15, 1.5, 2.03]).map((t) => ring(t, 0)), 'Skin', wArm, 10);
    const ts = long ? [-0.12, -0.04, 0, 0.12, 0.35, 0.65, 0.88, 1.0, 1.12, 1.4, 1.7, end] : [-0.12, -0.04, 0, 0.12, 0.28, end].filter((t, i, l) => t <= end && (i === 0 || t !== l[i - 1]));
    b.limb(ts.map((t) => ring(t, g + (!long && t === end ? 0.006 : 0))), 'Shirt', wArm, 12);
    if (long) b.limb([1.86, 1.97].map((t) => ring(t, g + 0.004)), outfit === 'suit' ? 'White' : outfit === 'jacket' ? 'Dark' : 'Shirt', wArm, 10);
    // dłoń: śródręcze, palce lekko ugięte, kciuk
    const d = new THREE.Vector3(W[0] - E[0], W[1] - E[1], W[2] - E[2]).normalize(), hb = one('hand' + Q), h = (l, z = 0, x = 0) => [s * (W[0] + d.x * l + x), W[1] + d.y * l, W[2] + d.z * l + z], hs = f ? 0.88 : 1;
    b.limb([[h(-0.012), 0.02 * hs, 0.026 * hs], [h(0.02), 0.018 * hs, 0.036 * hs], [h(0.055), 0.0155 * hs, 0.039 * hs], [h(0.075), 0.013 * hs, 0.036 * hs]].map((q) => (thief ? [q[0], q[1] + 0.003, q[2] + 0.003] : q)), thief ? 'Dark' : 'Skin', hb, 10);
    for (let i = 0; i < 4; i++) { const z = (-0.0265 + i * 0.0175) * hs, l = [0.03, 0.041, 0.044, 0.038][i]; b.limb([[h(0.066, z), 0.0085, 0.0085], [h(0.072 + l * 0.6, z, -0.003), 0.008, 0.008], [h(0.076 + l * 1.15, z, -0.014), 0.0065, 0.0065]], 'Skin', hb, 6); }
    b.limb([[h(0.012, 0.03), 0.011, 0.011], [h(0.045, 0.05, -0.008), 0.0095, 0.0095], [h(0.074, 0.052, -0.014), 0.007, 0.007]], 'Skin', hb, 6);
  }
  // ---- głowa i twarz
  b.patch(HEAD, 2.1, [0, TAU], [1.508, 1.778], (a, v, y) => (f ? -0.003 * ss(1.6, 1.53, y) : 0), 'Skin', H, 20, 13);
  for (const s of [-1, 1]) {
    b.ball('White', 'head', [s * 0.0335, 1.652, 0.0885], 0.0145, [1, 0.72, 0.62]).ball('Iris', 'head', [s * 0.0325, 1.652, 0.0955], 0.0068, [1, 1, 0.5], undefined, 8).ball('Dark', 'head', [s * 0.0325, 1.652, 0.0978], 0.0038, [1, 1, 0.5], undefined, 6);
    b.box(f ? 'Dark' : 'Skin', 'head', [s * 0.0345, 1.6635, 0.0955], [0.031, 0.0035, 0.008], [0.2, s * 0.25, s * -0.06]).box('Hair', 'head', [s * 0.036, 1.6785, 0.097], [0.036, f ? 0.005 : 0.0085, 0.009], [0, s * 0.35, s * 0.07]);
    b.ball('Skin', 'head', [s * 0.09, 1.642, -0.008], 0.021, [0.4, 1.25, 0.8], [0, s * 0.35, 0], 8);
  }
  b.raw([0, 1.664, 0.1, -0.009, 1.662, 0.095, 0.009, 1.662, 0.095, 0, 1.616, 0.127, -0.0165, 1.607, 0.095, 0.0165, 1.607, 0.095, 0, 1.6035, 0.108], [0, 1, 3, 0, 3, 2, 1, 4, 3, 2, 3, 5, 3, 4, 6, 3, 6, 5], 'Skin', H, [0, 1.63, 0.06]);
  b.patch(HEAD, 2.1, [FRONT - 0.27, FRONT + 0.27], [(a) => 1.5735 + Math.abs(a - FRONT) * 0.012, (a) => 1.585 - Math.abs(a - FRONT) * 0.026], (a, v) => 0.001 + 0.004 * Math.sin(v * Math.PI), 'Lip', H, 6, 2);
  // zarost
  if (beard === 'full') b.patch(HEAD, 2.1, [FRONT - 1.45, FRONT + 1.45], [1.512, (a) => { const d = Math.abs(a - FRONT); return d < 0.42 ? 1.568 : lerp(1.592, 1.645, sat((d - 0.42) / 1)); }], (a, v) => 0.001 + 0.009 * Math.sin(Math.min(1, v * 1.15) * Math.PI * 0.9), 'Hair', H, 20, 4).patch(HEAD, 2.1, [FRONT - 0.4, FRONT + 0.4], [1.588, 1.602], (a, v) => 0.001 + 0.006 * Math.sin(v * Math.PI), 'Hair', H, 8, 2);
  if (beard === 'goatee') b.patch(HEAD, 2.1, [FRONT - 0.4, FRONT + 0.4], [1.51, 1.566], (a, v) => 0.001 + 0.016 * Math.sin(Math.min(1, v * 1.1) * Math.PI * 0.92), 'Hair', H, 8, 4).limb([[[0, 1.535, 0.092], 0.03, 0.018], [[0, 1.505, 0.1], 0.021, 0.014], [[0, 1.468, 0.106], 0.005, 0.005]], 'Hair', H, 8);
  // włosy i nakrycia głowy: hl(a) = linia włosów, a = 90° to przód
  const fr = (a) => Math.sin(a), cover = (hl, o, part = 'Hair', nv = 7, pr = SCALP) => b.patch(pr, 2.1, [0, TAU], [hl, 1.795], o, part, H, 28, nv);
  const LONG = [[1.38, 0.088, 0.094, -0.022], [1.5, 0.086, 0.1, -0.012], ...SCALP.slice(4)];
  const line = (front, side, back) => (a) => { const q = fr(a); return q > 0 ? lerp(side, front, ss(0.3, 0.72, q)) : lerp(side, back, ss(0, 0.6, -q)); };
  if (hair === 'short') cover(line(1.716, 1.665, 1.57), (a, v) => 0.002 + 0.012 * ss(0, 0.3, v));
  if (hair === 'side') cover(line(1.712, 1.655, 1.56), (a, v) => 0.003 + 0.014 * ss(0, 0.25, v) + 0.012 * ss(0.1, 0.8, fr(a)) * ss(0.2, 0.7, v) + 0.006 * Math.sin(a * 2 + 0.6) * v).limb([[[0.05, 1.722, 0.086], 0.008, 0.01], [[0.01, 1.74, 0.098], 0.016, 0.02], [[-0.045, 1.728, 0.086], 0.009, 0.014]], 'Hair', H, 8);
  if (hair === 'bob' || hair === 'long') cover(line(1.708, hair === 'bob' ? 1.55 : 1.44, hair === 'bob' ? 1.53 : 1.385), (a, v, y) => 0.004 + 0.013 * ss(0, 0.2, v) + 0.0025 * Math.sin(a * 11) * (1 - v), 'Hair', 9, LONG);
  if (hair === 'pony' || hair === 'bun') cover(line(1.714, 1.645, 1.585), (a, v) => 0.002 + 0.01 * ss(0, 0.3, v));
  if (hair === 'pony') b.limb([[[0, 1.7, -0.105], 0.016, 0.016], [[0, 1.705, -0.135], 0.024, 0.024], [[0, 1.64, -0.158], 0.028, 0.024], [[0, 1.54, -0.15], 0.024, 0.02], [[0, 1.45, -0.135], 0.008, 0.008]], 'Hair', H, 9).ball('Accent', 'head', [0, 1.703, -0.115], 0.02, [1, 1, 0.5]);
  if (hair === 'bun') b.ball('Hair', 'head', [0, 1.75, -0.085], 0.042, [1, 0.92, 0.95], undefined, 12);
  if (hair === 'bald') b.ball('White', 'head', [0.03, 1.768, 0.028], 0.012, [1.3, 0.25, 0.8], [0.35, 0, -0.35], 8);
  if (hair === 'cap') {
    cover(line(1.7, 1.66, 1.575), (a, v) => 0.002 + 0.004 * v); cover(() => 1.698, (a, v) => 0.014 + 0.006 * Math.sin(v * 2.2), 'Accent', 6);
    b.grid(10, 2, (u, v) => { const a = FRONT + (u - 0.5) * 2.1, k = Math.sin((u) * Math.PI) * 0.075 * v; return [Math.cos(a) * (0.1 + k * 0.4), 1.702 - v * 0.012 - k * 0.12, Math.sin(a) * (0.112 + k)]; }, 'Accent', H, false).ball('Accent', 'head', [0, 1.8, -0.008], 0.008);
  }
  if (hair === 'beanie') { cover(line(1.7, 1.655, 1.575), (a, v) => 0.002 + 0.004 * v); cover(() => 1.69, (a, v) => 0.013 + 0.012 * v + 0.0012 * Math.sin(a * 14), 'Accent', 7).patch(HEAD, 2.1, [0, TAU], [1.678, 1.712], 0.02, 'Accent', H, 28, 1); }
  if (cop) policeKit(b, T, wTorso, H);
  if (thief) thiefKit(b, T, wTorso, H);
  if (glasses) { for (const s of [-1, 1]) b.prim(new THREE.TorusGeometry(0.0195, 0.0022, 5, 14), 'Dark', 'head', [s * 0.0335, 1.651, 0.104], [1.1, 0.88, 1], [0, s * 0.2, 0]).limb([[[s * 0.055, 1.656, 0.098], 0.002, 0.002], [[s * 0.089, 1.656, 0.05], 0.002, 0.002], [[s * 0.095, 1.65, -0.005], 0.002, 0.002]], 'Dark', H, 5); b.box('Dark', 'head', [0, 1.655, 0.108], [0.02, 0.003, 0.003]); }
  if (pack) {
    b.grid(16, 6, (u, v) => { const [c, d] = se(u * TAU, 4), e = Math.sin(Math.min(1, Math.min(v, 1 - v) * 3.2 + 0.02) * Math.PI / 2); return [c * 0.13 * e, 1.08 + v * 0.34, -0.175 + d * 0.062 * e]; }, 'Accent', one('chest')).box('Accent', 'chest', [0, 1.16, -0.244], [0.17, 0.12, 0.03]);
    for (const s of [-1, 1]) b.patch(T, POW, [FRONT + s * 0.62 - 0.1, FRONT + s * 0.62 + 0.1], [1.1, 1.45], loose + 0.007, 'Dark', wTorso, 2, 7).patch(T, POW, [-FRONT + s * 0.62 - 0.1, -FRONT + s * 0.62 + 0.1], [1.36, 1.45], loose + 0.007, 'Dark', wTorso, 2, 3);
  }
  return b.done();
}

// Policjant: krawat, odznaka, pagony, pas z kaburą i ładownicami, radio, czapka, okulary, wąsy (jak w modelu Patryka)
function policeKit(b, T, W3, H) {
  b.patch(T, POW, [(v) => FRONT - 0.17 + 0.07 * v, (v) => FRONT + 0.17 - 0.07 * v], [1.09, 1.455], 0.007, 'Dark', W3, 2, 8).box('Dark', 'chest', [0, 1.462, 0.083], [0.036, 0.032, 0.022], [-0.5, 0, 0]);
  b.patch(T, POW, [FRONT - 0.66, FRONT - 0.42], [1.315, 1.375], (a, v) => 0.008 + 0.006 * Math.sin(v * Math.PI), 'Gold', W3, 4, 4).patch(T, POW, [FRONT - 0.6, FRONT - 0.48], [1.332, 1.36], 0.0165, 'Accent', W3, 2, 2).patch(T, POW, [FRONT + 0.4, FRONT + 0.68], [1.36, 1.373], 0.008, 'Gold', W3, 3, 1);
  for (const s of [-1, 1]) {
    b.patch(T, POW, [FRONT + s * 0.55 - 0.19, FRONT + s * 0.55 + 0.19], [1.27, 1.285], 0.007, 'Shirt', W3, 3, 1).patch(T, POW, [FRONT + s * 0.55 - 0.17, FRONT + s * 0.55 + 0.17], [1.2, 1.272], 0.0045, 'Shirt', W3, 3, 1);
    b.box('Accent', 'chest', [s * 0.128, 1.468, 0], [0.085, 0.01, 0.05], [0, 0, s * -0.5]).ball('Gold', 'chest', [s * 0.102, 1.486, 0], 0.007);
    b.patch(T, POW, [FRONT - s * 0.95 - 0.13, FRONT - s * 0.95 + 0.13], [0.935, 1.005], 0.03, 'Dark', W3, 3, 3); // ładownice
  }
  b.box('Dark', 'Bone', [-0.182, 0.925, -0.005], [0.04, 0.15, 0.075], [0.08, 0, 0]).box('Metal', 'Bone', [-0.188, 1.01, -0.018], [0.02, 0.035, 0.045], [0.25, 0, 0]); // kabura
  b.box('Dark', 'Bone', [0.178, 0.985, -0.03], [0.034, 0.1, 0.055]).limb([[[0.185, 1.03, -0.045], 0.005, 0.005], [[0.186, 1.1, -0.045], 0.004, 0.004]], 'Dark', one('Bone'), 5).box('Dark', 'chest', [0.115, 1.41, 0.098], [0.032, 0.045, 0.02], [-0.25, 0.3, 0]);
  // okulary przeciwsłoneczne i wąsy
  for (const s of [-1, 1]) b.ball('Dark', 'head', [s * 0.0345, 1.65, 0.0985], 0.0225, [1.2, 0.86, 0.42], [0, s * 0.3, 0]).limb([[[s * 0.055, 1.657, 0.097], 0.003, 0.003], [[s * 0.091, 1.657, 0.05], 0.003, 0.003], [[s * 0.096, 1.65, -0.005], 0.003, 0.003]], 'Dark', H, 5);
  b.box('Dark', 'head', [0, 1.658, 0.108], [0.026, 0.005, 0.005]).patch(HEAD, 2.1, [FRONT - 0.42, FRONT + 0.42], [(a) => 1.586 - Math.abs(a - FRONT) * 0.03, 1.604], (a, v) => 0.001 + 0.009 * Math.sin(v * Math.PI), 'Hair', H, 10, 3);
  // czapka: otok, rozszerzane denko, daszek, odznaka
  const ring = (rows, part) => b.grid(24, rows.length - 1, (u, v) => { const [y, rx, rz, cz] = rows[Math.round(v * (rows.length - 1))], a = u * TAU; return [Math.cos(a) * rx, y + Math.sin(a) * rz * 0.16, Math.sin(a) * rz + cz]; }, part, H);
  ring([[1.705, 0.098, 0.115, -0.004], [1.742, 0.101, 0.118, -0.004]], 'Accent'); ring([[1.7415, 0.101, 0.118, -0.004], [1.765, 0.118, 0.137, 0], [1.79, 0.137, 0.157, 0.004], [1.802, 0.134, 0.154, 0.004], [1.81, 0.1, 0.115, 0.002], [1.812, 0.001, 0.001, 0]], 'Pants'); ring([[1.788, 0.1385, 0.1585, 0.004], [1.795, 0.1385, 0.1585, 0.004]], 'Accent');
  b.grid(14, 3, (u, v) => { const a = FRONT + (u - 0.5) * 2.3, k = Math.sin(u * Math.PI) ** 0.7 * 0.062 * v; return [Math.cos(a) * (0.1 + k * 0.5), 1.722 - k * 0.42, Math.sin(a) * (0.117 + k) - 0.004]; }, 'Dark', H, false);
  b.box('Gold', 'head', [0, 1.79, 0.151], [0.036, 0.034, 0.012], [0.45, 0, 0]).box('Gold', 'head', [0, 1.744, 0.118], [0.13, 0.006, 0.006]);
}
// Złodziej: kominiarka ze szparą na oczy, kaptur na głowie, suwak, bojówki
const HOOD = [[1.455, 0.098, 0.1, -0.012], [1.54, 0.107, 0.12, -0.008], [1.65, 0.117, 0.136, -0.008], [1.73, 0.108, 0.128, -0.012], [1.785, 0.077, 0.094, -0.018], [1.812, 0.035, 0.045, -0.022], [1.82, 0.001, 0.001, -0.022]];
function thiefKit(b, T, W3, H) {
  b.patch(HEAD, 2.1, [0, TAU], [1.515, 1.632], (a, v, y) => 0.004 + 0.027 * Math.exp(-(((a - FRONT) / 0.2) ** 2) - ((y - 1.614) / 0.024) ** 2), 'Dark', H, 36, 9).patch(HEAD, 2.1, [0, TAU], [1.69, 1.778], 0.004, 'Dark', H, 20, 5);
  b.limb([[[0, 1.45, -0.002], 0.068, 0.068], [[0, 1.53, 0.004], 0.062, 0.066]], 'Dark', (x, y) => [['chest', 1 - ss(1.45, 1.52, y)], ['head', ss(1.45, 1.52, y)]], 12, false);
  const w = (x, y) => [['chest', 1 - ss(1.46, 1.56, y)], ['head', ss(1.46, 1.56, y)]], half = (v) => 0.98 * (1 - ss(0.66, 0.85, v));
  b.patch(HOOD, 2.2, [(v) => FRONT + half(v), (v) => FRONT + TAU - half(v)], [1.455, 1.82], (a, v) => 0.0025 * Math.sin(a * 5 + v * 7), 'Shirt', w, 26, 14);
  for (const s of [-1, 1]) b.limb([0.02, 0.12, 0.25, 0.4, 0.55, 0.68, 0.76, 0.84].map((v) => { const y = lerp(1.455, 1.82, v), [rx, rz, cz] = at(HOOD, y), [c, d] = se(FRONT + s * half(v), 2.2); return [[c * rx, y, d * rz + cz], 0.0125, 0.0125]; }), 'Shirt', w, 7);
  b.patch(T, POW, [FRONT - 0.045, FRONT + 0.045], [0.89, 1.462], 0.0245, 'Metal', W3, 1, 12).box('Metal', 'chest', [0, 1.405, 0.148], [0.012, 0.03, 0.008]);
  for (const s of [-1, 1]) b.box('Pants', s > 0 ? 'thighL' : 'thighR', [s * 0.176, 0.69, 0.004], [0.026, 0.13, 0.105], [0, 0, s * 0.03]).box('Pants', s > 0 ? 'thighL' : 'thighR', [s * 0.182, 0.745, 0.004], [0.024, 0.035, 0.112], [0, 0, s * 0.03]);
}

const cache = new Map();
// Siatka cywila gotowa do dodania do sklonowanego szkieletu (model = klon sceny human.glb w pozie spoczynkowej).
export function personMesh(model, spec, colors) {
  const bones = []; model.traverse((o) => { if (o.isBone) bones.push(o); });
  const names = bones.map((o) => o.name), key = [spec.sex, spec.outfit, spec.hair, spec.beard || '', spec.glasses ? 1 : 0, spec.pack ? 1 : 0, names.length].join('|');
  if (!cache.has(key)) cache.set(key, build(names, spec));
  const base = cache.get(key), g = new THREE.BufferGeometry(), part = base.attributes.part, n = part.count, col = new Float32Array(n * 3);
  for (const k of Object.keys(base.attributes)) if (k !== 'part') g.setAttribute(k, base.attributes[k]);
  g.setIndex(base.index);
  const skin = new THREE.Color(colors.Skin), pal = PARTS.map((k) => (k === 'Lip' ? skin.clone().multiply(new THREE.Color(spec.sex === 'f' ? 0xd8706e : 0xd99a8c)) : new THREE.Color(colors[k] ?? FIXED[k] ?? 0x888888)));
  for (let i = 0; i < n; i++) pal[part.getX(i)].toArray(col, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  model.updateMatrixWorld(true);
  const mesh = new THREE.SkinnedMesh(g, mat ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, side: THREE.DoubleSide }));
  mesh.name = 'Person'; mesh.frustumCulled = false; model.add(mesh); mesh.bind(new THREE.Skeleton(bones), new THREE.Matrix4());
  return mesh;
}
let mat = null;

// ---- Gracze: ten sam budulec, ale na szkielecie policjanta/złodzieja od Patryka (police.glb, thief.glb), więc wszystkie
// jego animacje zostają. Kształt cywila jest dopasowywany do proporcji tamtego szkieletu.
const TEAM = {
  police: { spec: { sex: 'm', outfit: 'shirt', hair: 'short', beard: '', team: 'police' }, col: { Skin: 0xe9b58f, Hair: 0x5a3521, Shirt: 0x4b82c4, Pants: 0x243a63, Shoes: 0x17181a, Accent: 0x16223a, Sole: 0x101113, White: 0x17181a } },
  thieves: { spec: { sex: 'm', outfit: 'hoodie', hair: 'none', beard: '', team: 'thieves' }, col: { Skin: 0xd9a882, Hair: 0x1a1410, Shirt: 0x2b2c30, Pants: 0x455a30, Shoes: 0x1d1d1f, Accent: 0x232325, Dark: 0x121214, Iris: 0x3a2616 } },
};
const RIG = { Bone: 'Hips', spine: 'Spine', chest: 'Chest', head: 'Head', thigh: 'UpperLeg_', shin: 'LowerLeg_', foot: 'Foot_', upperarm: 'UpperArm_', forearm: 'LowerArm_', hand: 'Hand_' };
export function teamGeometry(team, skeleton) {
  const { spec, col } = TEAM[team], civ = ['Bone', 'spine', 'chest', 'head', ...['L', 'R'].flatMap((s) => ['thigh', 'shin', 'foot', 'upperarm', 'forearm', 'hand'].map((n) => n + s))];
  const rigName = (n) => RIG[n] || RIG[n.slice(0, -1)] + n.slice(-1), at3 = (n) => { const i = skeleton.bones.findIndex((o) => o.name === n); return new THREE.Vector3().setFromMatrixPosition(skeleton.boneInverses[i].clone().invert()); };
  const g = build(civ, spec), p = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, map = civ.map((n) => skeleton.bones.findIndex((o) => o.name === rigName(n)));
  // tułów, nogi i głowa: przeskalowane wysokości i szerokości
  const sh = at3('UpperArm_L'), hip = at3('UpperLeg_L'), knee = at3('LowerLeg_L'), ank = at3('Foot_L'), neck = sh.y + 0.105, HS = 1.12;
  const Y = [[0, 0], [0.1, ank.y + 0.015], [0.52, knee.y], [0.94, hip.y + 0.01], [1.408, sh.y], [1.508, neck]], XW = [[0, 1], [0.94, 1.1], [1.15, 1.2], [1.36, 1.3], [1.44, 1.3], [1.5, HS]], ZW = [[0, 1], [0.94, 1.18], [1.36, 1.2], [1.5, HS]];
  const li = (t, y) => { let i = 0; while (i < t.length - 2 && y > t[i + 1][0]) i++; return lerp(t[i][1], t[i + 1][1], sat((y - t[i][0]) / (t[i + 1][0] - t[i][0]))); };
  const body = (v) => new THREE.Vector3(v.x * li(XW, v.y), v.y > 1.508 ? neck + (v.y - 1.508) * HS : li(Y, v.y), v.z * (v.y < 0.2 ? 1.08 : li(ZW, v.y)));
  // ręce: odcinek kości → odcinek kości
  const arm = {}; for (const [q, s] of [['L', 1], ['R', -1]]) {
    const A = [S, E, W].map((v) => new THREE.Vector3(s * v[0], v[1], v[2])), B = [at3('UpperArm_' + q), at3('LowerArm_' + q), at3('Hand_' + q)], seg = (a0, a1, b0, b1, cross, ax) => { const da = a1.clone().sub(a0), db = b1.clone().sub(b0), k = ax ?? db.length() / da.length(), u = da.normalize(), rot = new THREE.Quaternion().setFromUnitVectors(u, db.normalize()); return (v) => { const d = v.clone().sub(a0), l = d.dot(u); return d.addScaledVector(u, -l).multiplyScalar(cross).addScaledVector(u, l * k).applyQuaternion(rot).add(b0); }; };
    arm['upperarm' + q] = seg(A[0], A[1], B[0], B[1], 1.22); arm['forearm' + q] = seg(A[1], A[2], B[1], B[2], 1.18); arm['hand' + q] = seg(A[2], A[2].clone().multiplyScalar(2).sub(A[1]), B[2], B[2].clone().multiplyScalar(2).sub(B[1]), 1.12, 1.12);
  }
  const v = new THREE.Vector3(), out = new THREE.Vector3(), part = new Float32Array(p.count), color = new Float32Array(p.count * 3), old = g.attributes.part, pal = PARTS.map((k) => new THREE.Color(k === 'Lip' ? col.Skin : col[k] ?? FIXED[k] ?? 0x888888));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); out.set(0, 0, 0);
    for (let k = 0; k < 4; k++) { const w = sw.array[i * 4 + k], j = si.array[i * 4 + k]; if (w) out.addScaledVector((arm[civ[j]] || body)(v), w); si.array[i * 4 + k] = w ? map[j] : 0; }
    p.setXYZ(i, out.x, out.y, out.z); const q = PARTS[old.getX(i)]; part[i] = q === 'Skin' ? 1 : q === 'Lip' ? 2 : 0; pal[old.getX(i)].toArray(color, i * 3);
  }
  g.setAttribute('part', new THREE.BufferAttribute(part, 1)); g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  // normalne po dopasowaniu: liczone na wspólnych wierzchołkach każdej części (szwy zostają gładkie, bo siatki są indeksowane)
  g.computeVertexNormals(); return g;
}
