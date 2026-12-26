// node tools/cars/tractor.mjs → client/models/car_traktor.glb (Traktor Łysego, nagroda z misji „W Cichej Kniei”; v87)
// Klasyczny ciągnik bez kabiny: obła maska z chromowaną atrapą, odkryty silnik, błotniki nad dużymi kołami, skórzany fotel.
// Kierownica stoi tam, gdzie poza kierowcy trzyma dłonie (rig.js), a fotel na wysokości ze SeatPoint. Napis na masce dokłada gra (models.js).
import { Model, THREE, lerp } from './lib.mjs';
const HP = Math.PI / 2, TAU = Math.PI * 2;
const EXTRA = { Cream: [0xe9dfc4, 0.4, 0], Leather: [0x8a4a22, 0.6, 0], Iron: [0x43484d, 0.5, 0.35], Gold: [0xe2b13c, 0.35, 0.6], Rubber: [0x1c1d1f, 0.92, 0] }; // własne kolory: [kolor, chropowatość, metal]
const withMats = (m) => { for (const [k, [c, r, q]] of Object.entries(EXTRA)) { m.mats[k] = new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: q }); m.mats[k].name = k; } return m; };
const m = withMats(new Model('car_traktor'));

// ---------------------------------------------------------------- koła: opona z jodełką, tłoczona kremowa felga, śruby
function wheel(name, x, y, z, r, w, lugs, tire) {
  const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); m.root.add(g);
  const q = withMats(new Model('t')), s = Math.sign(x), h = w / 2, ri = r * (1 - tire), rb = r * 0.955;
  const L = (mat, pr, seg, cr = 34) => q.add(mat, new THREE.LatheGeometry((s > 0 ? pr : [...pr].reverse()).map(([a, b]) => new THREE.Vector2(a, b * s)), seg).rotateZ(-HP), cr);
  L('Rubber', [[ri * 0.97, -h * 0.8], [lerp(ri, rb, 0.5), -h], [rb * 0.95, -h * 0.94], [rb, -h * 0.72], [rb * 1.004, 0], [rb, h * 0.72], [rb * 0.95, h * 0.94], [lerp(ri, rb, 0.5), h], [ri * 0.97, h * 0.8]], 28);
  for (let k = 0; k < lugs; k++) for (const e of [-1, 1]) { // klocki bieżnika ułożone w jodełkę
    const a = (k + (e > 0 ? 0.5 : 0)) / lugs * TAU, box = new THREE.BoxGeometry(w * 0.56, r * 0.075, r * 0.075);
    const M = new THREE.Matrix4().makeRotationX(a).multiply(new THREE.Matrix4().makeTranslation(e * w * 0.235, rb + r * 0.012, 0)).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, e * 0.55, -e * 0.09)));
    q.add('Rubber', box.applyMatrix4(M), 30);
  }
  for (const k of [1, -1]) L('Cream', [[ri * 0.98, -h * 0.7], [ri * 0.9, -h * 0.62], [ri * 0.9, h * 0.1], [ri * 0.9, h * 0.62], [ri * 0.97, h * 0.76], [ri * 1.03, h * 0.84], [ri * 1.03, h * 0.78]][k > 0 ? 'slice' : 'reverse'](k > 0 ? 4 : 0), 28); // obręcz widać z obu stron
  L('Cream', [[0, h * 0.5], [ri * 0.3, h * 0.5], [ri * 0.4, h * 0.44], [ri * 0.52, h * 0.16], [ri * 0.74, h * 0.08], [ri * 0.92, h * 0.24]].reverse(), 28); // tarcza
  L('Cream', [[ri * 0.9, -h * 0.3], [0, -h * 0.3]].reverse(), 16); // od wewnątrz
  for (let k = 0; k < 6; k++) { const a = (k + 0.5) / 6 * TAU; q.cyl('Dark', ri * 0.085, ri * 0.085, 0.012, s * h * 0.16, Math.cos(a) * ri * 0.72, Math.sin(a) * ri * 0.72, { rz: HP, seg: 10 }); q.cyl('Steel', ri * 0.04, ri * 0.04, 0.03, s * h * 0.52, Math.cos(a) * ri * 0.24, Math.sin(a) * ri * 0.24, { rz: HP, seg: 6 }); }
  L('Paint', [[0, h * 0.86], [ri * 0.1, h * 0.84], [ri * 0.15, h * 0.72], [ri * 0.15, h * 0.48]].reverse(), 18);
  q.build(g);
}
const RR = 0.84, RZ = -0.95, FR = 0.43, FZ = 1.26;
for (const [n, s] of [['L', 1], ['R', -1]]) { wheel('Wheel_R' + n, s * 0.8, RR, RZ, RR, 0.42, 16, 0.4); wheel('Wheel_F' + n, s * 0.66, FR, FZ, FR, 0.21, 14, 0.38); }

// ---------------------------------------------------------------- maska: obły przekrój, zaokrąglony nos, atrapa w chromowanej ramce
const Y0 = 1.2, arch = (z, rx, ry, e, n = 22, k = 1) => Array.from({ length: n + 1 }, (_, i) => { const a = i / n * Math.PI, c = Math.cos(a), q = Math.sin(a), p = 2 / e; return [Math.sign(c) * Math.abs(c) ** p * rx * k, Y0 + q ** p * ry * k, z]; });
const HOOD = [[-0.3, 0.345, 0.64], [0.2, 0.355, 0.645], [0.9, 0.355, 0.635], [1.36, 0.345, 0.615], [1.5, 0.335, 0.6], [1.565, 0.32, 0.58], [1.59, 0.295, 0.55]], E = 3.6;
const up = (c) => [c[0], c[1] - Y0 - 0.2, 0];
m.grid('Paint', HOOD.map(([z, rx, ry]) => arch(z, rx, ry, E)), { out: up, crease: 50 });
const face = (mat, z, k0, k1, ry = 0.55, rx = 0.295) => m.grid(mat, [arch(z, rx, ry, E, 22, k0), arch(z, rx, ry, E, 22, k1)], { out: [0, 0, 1] });
face('Paint', 1.59, 1, 0.86); m.grid('Grille', [arch(1.59, 0.295, 0.55, E, 22, 0.86), arch(1.545, 0.295, 0.55, E, 22, 0.86)], { out: (c) => [-c[0], Y0 + 0.2 - c[1], 0] }); face('Grille', 1.545, 0.86, 0);
{ const P = arch(1.597, 0.295, 0.55, E, 22, 0.86); m.tube('Chrome', [[P[0][0], 1.21, 1.597], ...P.slice(1, -1), [P[22][0], 1.21, 1.597]], 0.013, { n: 28, seg: 5 }); m.box('Chrome', 0.51, 0.026, 0.026, 0, 1.21, 1.597, { r: 0.006 }); }
for (let i = -5; i <= 5; i++) if (i) { const x = i * 0.041, H = 0.55 * 0.86 * (1 - (Math.abs(x) / 0.254) ** E) ** (1 / E); m.box('Chrome', 0.011, H - 0.012, 0.03, x, Y0 + H / 2, 1.575, {}); } // pionowe listwy
m.box('Paint', 0.045, 0.475, 0.05, 0, Y0 + 0.235, 1.58, { r: 0.012 }); m.box('Paint', 0.62, 0.09, 0.2, 0, 1.165, 1.47, { r: 0.03 });
m.tube('Chrome', [-0.24, 0.2, 0.7, 1.2, 1.5, 1.58].map((z, i) => [0, Y0 + [0.641, 0.648, 0.641, 0.626, 0.604, 0.574][i], z]), 0.011, { n: 12, seg: 5 }); // listwa przez środek maski
{ const cy = Y0 + 0.615, cz = 1.47; m.cyl('Gold', 0.042, 0.036, 0.024, 0, cy + 0.008, cz, { seg: 15 }); for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; m.cyl('Gold', 0.002, 0.014, 0.045, Math.sin(a) * 0.034, cy + 0.04, cz + Math.cos(a) * 0.034, { seg: 6 }); m.sphere('Gold', 0.0075, Math.sin(a) * 0.036, cy + 0.066, cz + Math.cos(a) * 0.036, { seg: 6 }); } } // korona bossa
for (const s of [1, -1]) { // boki: kremowa listwa, skrzela, zatrzask, rant na dole
  m.box('Cream', 0.012, 0.03, 1.5, s * 0.357, 1.475, 0.62, { r: 0.004 }); m.box('Cream', 0.012, 0.012, 1.5, s * 0.357, 1.44, 0.62);
  for (let i = 0; i < 9; i++) { m.box('Dark', 0.008, 0.13, 0.03, s * 0.354, 1.33, 0.12 + i * 0.075); m.box('Paint', 0.016, 0.13, 0.014, s * 0.36, 1.33, 0.098 + i * 0.075); }
  m.box('Chrome', 0.022, 0.03, 0.09, s * 0.362, 1.3, 1.12, { r: 0.007 }); m.box('Dark', 0.03, 0.03, 1.78, s * 0.345, 1.205, 0.6);
}
m.cyl('Chrome', 0.05, 0.055, 0.03, 0, 1.862, 0.25, { seg: 18 }); m.cyl('Dark', 0.022, 0.022, 0.02, 0, 1.885, 0.25, { seg: 10 }); // korek paliwa

// ---------------------------------------------------------------- reflektory: chromowane puszki na wspornikach
for (const s of [1, -1]) {
  const x = s * 0.47, y = 1.5, z = 1.36; m.tube('Dark', [[s * 0.33, 1.38, 1.3], [s * 0.42, 1.38, 1.31], [x, 1.42, 1.32]], 0.016, { n: 6 });
  m.add('Chrome', new THREE.LatheGeometry([[0.001, -0.13], [0.045, -0.122], [0.08, -0.085], [0.1, -0.03], [0.106, 0.02], [0.112, 0.03], [0.112, 0.045], [0.098, 0.05]].map((p) => new THREE.Vector2(...p)), 24).rotateX(HP).translate(x, y, z), 40);
  m.add('HeadLight', new THREE.SphereGeometry(0.1, 18, 5, 0, TAU, 0, HP).scale(1, 0.35, 1).rotateX(HP).translate(x, y, z + 0.042), 60);
  m.cyl('Amber', 0.026, 0.03, 0.045, x, y + 0.125, z - 0.03, { seg: 12 });
}

// ---------------------------------------------------------------- silnik i podwozie
m.box('Iron', 0.4, 0.4, 1.15, 0, 0.99, 0.72, { r: 0.03 }); m.box('Dark', 0.34, 0.14, 1.0, 0, 0.75, 0.72, { r: 0.04 }); m.box('Iron', 0.52, 0.62, 0.3, 0, 0.98, 0.0, { r: 0.05 }); m.box('Iron', 0.44, 0.44, 0.95, 0, 0.9, -0.55, { r: 0.05 }); m.box('Iron', 0.6, 0.62, 0.62, 0, 0.88, RZ - 0.03, { r: 0.07 });
for (let i = 0; i < 4; i++) { const z = 0.36 + i * 0.24; m.box('Dark', 0.44, 0.24, 0.02, 0, 1.0, z + 0.12); m.cyl('Steel', 0.018, 0.018, 0.03, 0.205, 1.14, z, { rz: HP, seg: 6, mirror: true }); } // żebra i śruby bloku
m.tube('Iron', [[0.22, 1.1, 0.4], [0.3, 1.13, 0.5], [0.31, 1.15, 0.95], [0.27, 1.18, 1.06]], 0.036, { n: 14, seg: 8 }); for (const z of [0.5, 0.7, 0.9]) m.cyl('Iron', 0.028, 0.028, 0.12, 0.25, 1.12, z, { rz: HP, seg: 8 }); // kolektor
m.cyl('Cream', 0.05, 0.05, 0.15, -0.27, 0.98, 0.88, { seg: 16 }); m.cyl('Dark', 0.053, 0.053, 0.03, -0.27, 1.06, 0.88, { seg: 16 }); m.cyl('Chrome', 0.036, 0.036, 0.11, -0.26, 0.98, 0.7, { seg: 14 }); m.box('Steel', 0.1, 0.13, 0.26, -0.24, 0.98, 0.45, { r: 0.02 }); // filtry i pompa
for (let i = 0; i < 4; i++) m.tube('Steel', [[-0.25, 1.05, 0.36 + i * 0.05], [-0.3, 1.13, 0.4 + i * 0.12], [-0.21, 1.19, 0.4 + i * 0.2]], 0.007, { seg: 5, n: 6 }); // przewody wtryskowe
m.cyl('Steel', 0.1, 0.1, 0.05, 0, 0.92, 1.32, { rx: HP, seg: 20 }); m.box('Dark', 0.46, 0.44, 0.06, 0, 1.0, 1.42);
// przód: rama, oś wahliwa, zwrotnice, obciążniki
m.box('Paint', 0.34, 0.16, 0.42, 0, 0.8, 1.46, { r: 0.03 }); for (const x of [-0.18, -0.09, 0, 0.09, 0.18]) m.box('Iron', 0.076, 0.24, 0.13, x, 0.86, 1.72, { r: 0.018 }); m.box('Iron', 0.18, 0.2, 0.2, 0, 0.64, FZ, { r: 0.03 });
m.box('Paint', 0.96, 0.095, 0.11, 0, 0.55, FZ, { r: 0.022 }); m.cyl('Steel', 0.036, 0.036, 0.3, 0.485, 0.53, FZ, { seg: 12, mirror: true }); m.cyl('Steel', 0.034, 0.034, 0.14, 0.54, FR, FZ, { rz: HP, seg: 10, mirror: true }); m.tube('Steel', [[0.47, 0.5, FZ - 0.14], [0, 0.5, FZ - 0.16]], 0.014, { mirror: true, n: 2 });
// tylny most, stopnie, zaczep
m.cyl('Iron', 0.13, 0.17, 0.36, 0.42, RR, RZ, { rz: -HP, seg: 18, mirror: true }); m.box('Dark', 0.3, 0.03, 0.62, 0.4, 0.98, -0.36, { mirror: true }); for (let i = 0; i < 5; i++) m.box('Steel', 0.24, 0.012, 0.016, 0.4, 1.0, -0.58 + i * 0.11, { mirror: true }); m.box('Dark', 0.2, 0.024, 0.14, 0.45, 0.6, -0.1, { mirror: true }); m.tube('Dark', [[0.52, 0.98, -0.1], [0.53, 0.6, -0.1]], 0.012, { mirror: true, n: 1 });
m.box('Iron', 0.12, 0.05, 0.5, 0, 0.55, -1.42); m.cyl('Steel', 0.02, 0.02, 0.14, 0, 0.6, -1.61, { seg: 10 }); m.cyl('Steel', 0.035, 0.035, 0.12, 0, 0.8, -1.32, { rx: HP, seg: 12 });
m.tube('Paint', [[0.2, 0.72, -1.2], [0.3, 0.62, -1.62]], 0.026, { mirror: true, n: 1, seg: 8 }); m.tube('Steel', [[0.23, 1.14, -1.15], [0.27, 1.1, -1.42], [0.27, 0.66, -1.47]], 0.018, { mirror: true, n: 8 });

// ---------------------------------------------------------------- błotniki wokół tylnych kół
const RF = 0.965, A0 = -0.95, A1 = 1.35, NA = 17, ang = (i) => lerp(A0, A1, i / NA), at = (r, a) => [RR + Math.cos(a) * r, RZ - Math.sin(a) * r];
for (const s of [1, -1]) {
  const rows = Array.from({ length: NA + 1 }, (_, i) => [[0.52, 0], [0.54, 0.012], [0.92, 0.012], [0.985, 0], [1.02, -0.03], [1.025, -0.07]].map(([x, d]) => { const [y, z] = at(RF + d, ang(i)); return [s * x, y, z]; })), low = rows.map((r) => r.map(([x, y, z]) => { const k = 0.978; return [x * 0.995, RR + (y - RR) * k, RZ + (z - RZ) * k]; }));
  const o = (c) => [c[0] * s > 0.99 ? s * 0.5 : 0, c[1] - RR, c[2] - RZ]; m.grid('Paint', rows, { out: o, crease: 30 }); m.grid('Dark', low, { out: (c) => o(c).map((v) => -v), crease: 30 });
  for (const i of [0, NA]) m.grid('Paint', [rows[i], low[i]], { out: [0, 0, i ? -1 : 1] });
  const wall = (x, d, mat) => m.grid(mat, [rows.map((r) => [s * x, r[0][1], r[0][2]]), rows.map((r) => [s * x, Math.min(r[0][1], 1.06), lerp(r[0][2], RZ, 0.12)])], { out: [d, 0, 0] }); wall(0.52, -s, 'Paint'); wall(0.53, s, 'Dark');
  m.tube('Cream', rows.map((r) => [s * 1.026, r[5][1] + 0.02 * Math.cos(0), r[5][2]]), 0.009, { n: 24, seg: 4 }); // jasny rant
  const [ty, tz] = at(RF - 0.02, 1.12); m.cyl('Dark', 0.052, 0.052, 0.05, s * 0.8, ty, tz - 0.02, { rx: HP, seg: 18 }); m.cyl('TailLight', 0.043, 0.043, 0.02, s * 0.8, ty, tz - 0.052, { rx: HP, seg: 18 });
  m.tube('Chrome', [[s * 0.56, 1.8, -0.72], [s * 0.56, 1.88, -0.78], [s * 0.56, 1.88, -1.08], [s * 0.56, 1.8, -1.14]], 0.012, { n: 12, seg: 6 }); // uchwyt
}

// ---------------------------------------------------------------- stanowisko kierowcy
m.grid('Dark', [arch(-0.302, 0.345, 0.64, E, 22, 1), arch(-0.302, 0.345, 0.64, E, 22, 0)], { out: [0, 0, -1] }); for (const [x, y, r] of [[0, 1.68, 0.062], [-0.16, 1.66, 0.043], [0.16, 1.66, 0.043]]) { m.cyl('Chrome', r, r, 0.02, x, y, -0.312, { rx: HP, seg: 20 }); m.cyl('Cream', r * 0.84, r * 0.84, 0.006, x, y, -0.324, { rx: HP, seg: 20 }); m.box('TailLight', 0.006, r * 0.7, 0.004, x + r * 0.15, y + r * 0.25, -0.328, { rz: -0.5 }); }
m.tube('Dark', [[0, 1.69, -0.28], [0, 1.95, -0.415]], 0.026, { n: 1, seg: 8 });
{ const M = new THREE.Matrix4().makeRotationX(-2.0).setPosition(0, 1.965, -0.42), put = (mat, g, cr = 60) => m.add(mat, g.applyMatrix4(M), cr); put('Dark', new THREE.TorusGeometry(0.25, 0.017, 9, 32)); for (let k = 0; k < 3; k++) put('Chrome', new THREE.BoxGeometry(0.022, 0.235, 0.01).translate(0, 0.122, 0).rotateZ(k / 3 * TAU + Math.PI)); put('Gold', new THREE.CylinderGeometry(0.036, 0.042, 0.03, 16).rotateX(HP)); }
m.tube('Steel', [[-0.2, 1.1, -0.45], [-0.21, 1.42, -0.5], [-0.24, 1.52, -0.56]], 0.01, { n: 8 }); m.sphere('Dark', 0.028, -0.24, 1.53, -0.57); m.tube('Steel', [[0.2, 1.1, -0.55], [0.22, 1.4, -0.58]], 0.01, { n: 2 }); m.sphere('TailLight', 0.026, 0.22, 1.42, -0.58); // dźwignie
for (const x of [-0.36, 0.36]) m.box('Steel', 0.1, 0.012, 0.13, x, 1.08, -0.2, { rx: 0.7 });
// fotel: skórzana misa z oparciem na sprężynie
m.box('Leather', 0.46, 0.1, 0.42, 0, 1.66, -1.02, { r: 0.045 }); m.grid('Leather', [-1, -0.8, -0.4, 0, 0.4, 0.8, 1].map((u) => { const x = u * 0.25, z = -1.27 + 0.1 * u * u, h = 0.36 - 0.07 * u ** 4; return [[x, 1.64, z + 0.05], [x, 1.8, z + 0.035], [x, 1.64 + h, z], [x, 1.665 + h, z - 0.03], [x, 1.64 + h, z - 0.06], [x, 1.64, z - 0.045]]; }), { out: (c) => [0, c[1] - 1.8, c[2] + 1.26 - 0.1 * (c[0] / 0.25) ** 2], crease: 50 });
for (const s of [1, -1]) m.grid('Leather', [[[s * 0.25, 1.64, -1.12], [s * 0.25, 1.93, -1.17]], [[s * 0.25, 1.64, -1.215], [s * 0.25, 1.93, -1.23]]], { out: [s, 0, 0] });
for (const u of [-0.13, 0, 0.13]) m.box('Dark', 0.006, 0.006, 0.36, u, 1.711, -1.0); m.box('Dark', 0.42, 0.03, 0.38, 0, 1.6, -1.04);
{ const P = []; for (let i = 0; i <= 60; i++) { const a = i / 60 * TAU * 5; P.push([Math.cos(a) * 0.075, 1.2 + 0.39 * i / 60, -1.05 + Math.sin(a) * 0.075]); } m.tube('Steel', P, 0.012, { n: 56, seg: 4 }); m.cyl('Dark', 0.024, 0.024, 0.42, 0, 1.38, -1.05, { seg: 10 }); }

// ---------------------------------------------------------------- wydech z perforowaną osłoną i filtr powietrza
m.cyl('Dark', 0.075, 0.085, 0.03, 0.2, 1.835, 1.02, { seg: 18 }); m.cyl('Dark', 0.035, 0.035, 0.3, 0.2, 1.95, 1.02, { seg: 12 }); m.add('Chrome', new THREE.LatheGeometry([[0.036, 0], [0.07, 0.04], [0.074, 0.08], [0.074, 0.46], [0.07, 0.5], [0.036, 0.54]].map((p) => new THREE.Vector2(...p)), 22).translate(0.2, 1.98, 1.02), 40);
for (let j = 0; j < 4; j++) for (let k = 0; k < 8; k++) { const a = (k + (j % 2) / 2) / 8 * TAU; m.box('Dark', 0.016, 0.04, 0.004, 0.2 + Math.sin(a) * 0.0745, 2.1 + j * 0.1, 1.02 + Math.cos(a) * 0.0745, { ry: a }); }
m.tube('Chrome', [[0.2, 2.5, 1.02], [0.2, 2.74, 1.02], [0.2, 2.83, 0.99], [0.2, 2.87, 0.9]], 0.036, { n: 14, seg: 12 }); m.cyl('Dark', 0.029, 0.029, 0.006, 0.2, 2.872, 0.898, { rx: -HP * 0.92, seg: 12 });
m.cyl('Dark', 0.04, 0.045, 0.22, -0.2, 1.93, 1.0, { seg: 14 }); m.cyl('Lens', 0.085, 0.07, 0.11, -0.2, 2.08, 1.0, { seg: 20 }); m.sphere('Paint', 0.095, -0.2, 2.13, 1.0, { sy: 0.5, seg: 18 });

// ---------------------------------------------------------------- policja: pas na masce i koguty na błotnikach (gra ukrywa je u złodziei)
for (const s of [1, -1]) { const g = new THREE.PlaneGeometry(1.2, 0.15).rotateY(s * HP).translate(s * 0.374, 1.33, 0.46), o = new THREE.Mesh(g, m.mat('Livery')); o.name = 'Livery' + s; m.root.add(o); }
{ const g = new THREE.Group(); g.name = 'Lightbar'; m.root.add(g); const q = new Model('t'); for (const [s, k] of [[1, 'LightBlue'], [-1, 'LightRed']]) { q.cyl('Dark', 0.07, 0.075, 0.03, s * 0.78, 1.835, RZ, { seg: 18 }); q.cyl(k, 0.055, 0.062, 0.1, s * 0.78, 1.9, RZ, { seg: 18 }); q.sphere(k, 0.055, s * 0.78, 1.95, RZ, { sy: 0.6, seg: 14 }); } q.build(g); }
{ const o = new THREE.Object3D(); o.name = 'SeatPoint'; o.position.set(0, 1.72, -0.95); m.root.add(o); }
await m.save('car_traktor');
