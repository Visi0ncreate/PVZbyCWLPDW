// node tools/cars/buses.mjs → client/models/car_mks.glb, car_pgzk.glb  (v45: autobusy NPC według zdjęć Patryka)
// mks  – niskopodłogowy autobus miejski: czerwony, żółty pas pod oknami i pod dachem, czarne drzwi i przód.
// pgzk – biały autokar: wysoka czarna linia okien, drzwi z przodu i z tyłu, duże wiszące lusterka.
// Drzwi są po prawej stronie (-X, bo +Z = przód). Napisy: client/js/buses.js (siatka „Livery”, UV z tego samego układu).
import { Model, Shell, curve, lerp, clamp, THREE } from './lib.mjs';
import { ATLAS, RECT, SIDE } from '../../client/js/buses.js';

const EXTRA = { Red: [0xc4141c, 0.35], Yellow: [0xf6c60d, 0.4], White: [0xf0f2f3, 0.38], Pane: [0x2a3842, 0.06, 0.55], Frame: [0x0d0f11, 0.45], DoorGlass: [0x26343b, 0.08, 0.5], Rail: [0xf2c319, 0.4], Shade: [0xc9ced2, 0.5] };
const BUS = {
  mks: { sill: 0.3, top: 2.8, crown: 0.1, zf: 4.4, zr: -4.4, w: 1.2, wr: 0.47, zA: 2.3, zB: -2.5, rf: 0.3, rr: 0.16, bow: 0.12,
    side: [[0, 0.975], [0.1, 1], [0.6, 1], [0.86, 0.965], [0.95, 0.93], [1, 0.86]], front: [[0, 0.06], [0.12, 0], [0.32, 0.01], [0.86, 0.2], [0.95, 0.27], [1, 0.4]], rear: [[0, 0.05], [0.1, 0], [0.8, 0.03], [0.95, 0.08], [1, 0.18]] },
  pgzk: { sill: 0.32, top: 3.02, crown: 0.13, zf: 4.4, zr: -4.4, w: 1.2, wr: 0.48, zA: 2.3, zB: -2.3, rf: 0.36, rr: 0.2, bow: 0.16,
    side: [[0, 0.97], [0.1, 1], [0.52, 1], [0.84, 0.95], [0.94, 0.91], [1, 0.82]], front: [[0, 0.05], [0.12, 0], [0.3, 0.03], [0.6, 0.19], [0.86, 0.4], [0.95, 0.52], [1, 0.7]], rear: [[0, 0.06], [0.12, 0], [0.55, 0.03], [0.9, 0.16], [1, 0.32]] },
};

// Bok ma stałe z niezależnie od wysokości (pochylenie przodu i tyłu zanika przy narożnikach) – inaczej nadkola i okna by się krzywiły.
class BusShell extends Shell {
  constructor(o, D) { super(o); this.a = D.zf - D.bow - D.rf; this.b = D.zr + D.rr; }
  sz(z) { return 2 + clamp((this.a - z) / (this.a - this.b), 0, 1); }
  at(s, t, off = 0) {
    if (s <= 2 || s >= 3) return super.at(s, t, off);
    const p = this.plan(t), u = s - 2, z = lerp(this.a, this.b, u) + (p.zf - p.bow - p.rf - this.a) * Math.max(0, 1 - u / 0.12) + (p.zr + p.rr - this.b) * Math.max(0, 1 - (1 - u) / 0.12);
    return [p.w + off, this.yf(z, t, s), z];
  }
}
function start(kind) {
  const D = BUS[kind], m = new Model('car_' + kind); for (const [k, [c, r, me = 0]] of Object.entries(EXTRA)) { m.mats[k] = new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: me }); m.mats[k].name = k; }
  const W = curve(D.side), F = curve(D.front), R = curve(D.rear), Ra = D.wr + 0.1, H = D.top - D.sill, T = (y) => (y - D.sill) / H;
  const arch = (z) => { let y = 0; for (const c of [D.zA, D.zB]) { const d = Math.abs(z - c); if (d < Ra) y = Math.max(y, D.wr + Math.sqrt(Ra * Ra - d * d)); } return y; };
  const zs = [D.zA, D.zB].flatMap((c) => [-1.001, -1, -0.98, -0.9, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 0.9, 0.98, 1, 1.001].map((k) => c + k * Ra)).concat([3.4, -3.4]);
  const sh = new BusShell({ na: 6, zs, plan: (t) => ({ zf: D.zf - F(t), zr: D.zr + R(t), w: D.w * W(t), rf: D.rf, rr: D.rr, bow: D.bow }), y: (z, t, s) => { const y = lerp(D.sill, D.top, t); return s > 1.5 && s < 3.5 ? Math.max(y, Math.min(arch(z), D.top)) : y; } }, D);
  const S = sh.stations(), TT = [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.42, 0.55, 0.68, 0.8, 0.86, 0.91, 0.95, 0.98, 1];
  m.grid('Paint', TT.map((t) => S.map((s) => sh.at(s, t))), { mirror: true, crease: 40 });
  const K = 10; m.grid('Paint', S.map((s) => { const [x, y, z] = sh.at(s, 1); return Array.from({ length: K + 1 }, (_, i) => { const u = 1 - 2 * i / K; return [x * u, y + D.crown * (1 - Math.abs(u) ** 2.6) * clamp((Math.min(D.zf - z, z - D.zr)) / 0.9, 0.15, 1), z]; }); }), { flip: true, crease: 50 });
  // podwozie, nadkola, koła
  m.box('Dark', D.w * 1.45, 0.16, D.zA - D.zB - Ra * 2 - 0.02, 0, D.sill + 0.05, (D.zA + D.zB) / 2); m.box('Dark', D.w * 1.0, 0.2, D.zf - D.zr - 0.7, 0, D.sill + 0.12, 0);
  for (const c of [D.zA, D.zB]) {
    const A = Array.from({ length: 15 }, (_, i) => { const a = lerp(-0.2, Math.PI + 0.2, i / 14); return [Math.cos(a) * Ra, Math.sin(a) * Ra]; }), xo = D.w * 0.985, xi = D.w - 0.5;
    m.grid('Dark', [xo, xi].map((x) => A.map(([z, y]) => [x, D.wr + y, c + z])), { out: (q) => [0, D.wr - q[1], c - q[2]], mirror: true }); m.grid('Dark', [A.map(([z, y]) => [xi, D.wr + y, c + z]), A.map(() => [xi, D.wr, c])], { out: [1, 0, 0], mirror: true });
    const lip = [[-0.012, -0.02], [0.002, 0.022], [0.05, 0.02], [0.065, 0.002]].map(([r, o]) => Array.from({ length: 21 }, (_, i) => { const a = lerp(-0.12, Math.PI + 0.12, i / 20), y = D.wr + Math.sin(a) * (Ra + r); return [D.w * W(clamp(T(y), 0, 1)) + o, y, c + Math.cos(a) * (Ra + r)]; })); m.grid('Paint', lip, { out: [1, 0, 0], mirror: true, crease: 50 });
    for (const s of [-1, 1]) {
      const n = `Wheel_${c > 0 ? 'F' : 'R'}${s < 0 ? 'L' : 'R'}`, r = D.wr * 0.66; m.wheel(n, s * (D.w - 0.17), D.wr, c, D.wr, 0.28, { style: 'truck', tire: 0.34 });
      const f = new Model('felga'); f.cyl('Rim', r * 0.93, r * 0.93, 0.03, s * 0.07, 0, 0, { rz: Math.PI / 2, seg: 20 }); f.cyl('Steel', r * 0.4, r * 0.46, 0.1, s * 0.11, 0, 0, { rz: -s * Math.PI / 2, seg: 14 }); // pełna felga z piastą i śrubami
      for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283; f.cyl('Dark', 0.016, 0.016, 0.02, s * 0.09, Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6, { rz: Math.PI / 2, seg: 6 }); } f.build(m.root.children.find((o) => o.name === n));
    }
  }
  // łata na nadwoziu: sides – [1] lewa (+X), [-1] prawa (drzwi), obie = lustro; s0..s1 wzdłuż obrysu, y0..y1 w metrach (liczba albo funkcja u)
  const P = (mat, s0, s1, y0, y1, off = 0.012, { sides = [1, -1], ns = 0, nt = 0, edge = 0.03 } = {}) => {
    const f = (y, u) => (typeof y === 'function' ? y(u) : y), n = ns || Math.max(2, Math.ceil(Math.abs(s1 - s0) * 7)), q = nt || Math.max(1, Math.ceil(Math.abs(f(y1, 0.5) - f(y0, 0.5)) / 0.22));
    for (const side of sides) {
      const at = (u, v, o) => { const t = clamp(T(lerp(f(y0, u), f(y1, u), v)), 0, 1), p = sh.at(lerp(typeof s0 === 'function' ? s0(v) : s0, typeof s1 === 'function' ? s1(v) : s1, u), t, o); return [p[0] * side, lerp(f(y0, u), f(y1, u), v), p[2]]; };
      const rows = Array.from({ length: q + 1 }, (_, j) => Array.from({ length: n + 1 }, (_, i) => at(i / n, j / q, off)));
      if (edge) { // boczne ścianki łaty, żeby nie wisiała w powietrzu
        const e = -edge / 3; rows.forEach((r, j) => { r.unshift(at(0, j / q, e)); r.push(at(1, j / q, e)); }); const lo = rows[0].map((_, i) => at(clamp((i - 1) / n, 0, 1), 0, e)), hi = rows[0].map((_, i) => at(clamp((i - 1) / n, 0, 1), 1, e)); rows.unshift(lo); rows.push(hi);
      }
      m.grid(mat, rows, { out: (c) => [c[0], 0, c[2]], crease: 38 });
    }
  };
  const Z = (z) => sh.sz(z, 0.4), fx = (x) => sh.sfx(x, 0.4), rx = (x) => sh.srx(x, 0.4);
  const pt = (s, y, off, side = 1) => { const p = sh.at(s, T(y), off); return [p[0] * side, y, p[2]]; };
  // pole malowania: siatka z UV w prostokącie płótna
  const dec = { p: [], n: [], uv: [], i: [] };
  const decal = (rect, f, nu, nv, normal) => { const [a, b, w, h] = RECT[rect], o = dec.p.length / 3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv; dec.p.push(...f(u, v)); dec.n.push(...normal); dec.uv.push((a + u * w) / ATLAS.w, (b + (1 - v) * h) / ATLAS.h); if (i < nu && j < nv) { const q = o + j * (nu + 1) + i; dec.i.push(q, q + 1, q + nu + 1, q + 1, q + nu + 2, q + nu + 1); } } };
  const sideDecals = (off) => { for (const s of [1, -1]) decal(s < 0 ? 'right' : 'left', (u, v) => { const y = lerp(SIDE.y0, SIDE.y1, v), z = s < 0 ? lerp(SIDE.z0, SIDE.z1, u) : lerp(SIDE.z1, SIDE.z0, u); return [s * (D.w * W(T(y)) + off), y, z]; }, 1, 8, [s, 0, 0]); };
  const endDecal = (rect, front, hw, y0, y1, off) => decal(rect, (u, v) => { const x = lerp(-hw, hw, u) * (front ? 1 : -1), y = lerp(y0, y1, v), p = pt(front ? sh.sfx(Math.abs(x), T(y)) : sh.srx(Math.abs(x), T(y)), y, off, Math.sign(x) || 1); return [x, y, p[2]]; }, 8, 2, [0, 0, front ? 1 : -1]);
  const finish = async () => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(dec.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(dec.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(dec.uv, 2)); g.setIndex(dec.i);
    const me = new THREE.Mesh(g, m.mat('Livery')); me.name = 'Livery'; m.root.add(me); await m.save('car_' + kind);
  };
  return { D, m, sh, P, Z, fx, rx, pt, T, sideDecals, endDecal, finish };
}
const LAMP = (m, pt, mat, s, y, r, off, side, rim = 'Chrome') => { const p = pt(s, y, off, side); for (const [k, q, d] of [[rim, r * 1.22, 0], [mat, r, 0.008]]) m.cyl(k, q, q, 0.04, p[0], p[1], p[2] + d, { rx: Math.PI / 2, seg: 14 }); };

async function mks() {
  const B = start('mks'), { D, m, P, Z, fx, rx, pt } = B, WB = 1.36, WT = 2.36, front = 3.98;
  // żółte pasy: pod oknami, cienki na dole i szeroki pod dachem
  P('Yellow', Z(3.95), rx(0), 1.0, WB, 0.008, { ns: 24, nt: 2 }); for (const [a, b] of [[3.95, 2.96], [1.64, -1.84], [-3.16, null]]) P('Yellow', Z(a), b == null ? 4.2 : Z(b), 0.66, 0.71, 0.008, { nt: 1 }); P('Yellow', Z(front), rx(0), WT + 0.04, WT + 0.2, 0.01, { ns: 26, nt: 1 });
  // nadkola przecinają pasy – czerwone łuki
  for (const c of [D.zA, D.zB]) for (const s of [1, -1]) { const r = (q, o) => Array.from({ length: 19 }, (_, i) => { const a = lerp(-0.1, Math.PI + 0.1, i / 18), y = D.wr + Math.sin(a) * q; return [s * (pt(Z(0), y, 0)[0] + o), y, c + Math.cos(a) * q]; }); m.grid('Paint', [r(0.56, 0.024), r(0.7, 0.02), r(0.71, 0.0)], { out: [s, 0, 0], crease: 50 }); }
  // okna: ciemna rama i pięć szyb z uchylną górą
  P('Frame', Z(front), 3.6, WB, WT, 0.012, { ns: 26 });
  const pane = (z0, z1, sides) => { P('Pane', Z(z0), Z(z1), WB + 0.05, 1.98, 0.02, { sides }); P('Pane', Z(z0), Z(z1), 2.02, WT - 0.05, 0.02, { sides }); };
  for (const [a, b] of [[2.75, 1.45], [1.37, 0.1], [0.02, -1.25], [-1.33, -2.65], [-2.73, -4.05]]) pane(a, b, [1]);
  for (const [a, b] of [[2.75, 1.35], [1.27, -0.35], [-2.0, -3.0], [-3.08, -4.05]]) pane(a, b, [-1]); P('Pane', Z(3.9), Z(2.83), WB + 0.05, WT - 0.05, 0.02, { sides: [1] });
  // drzwi (prawa strona): przednie jednoskrzydłowe, środkowe podwójne, żółte poręcze
  const door = (z0, z1, n) => { P('Frame', Z(z0), Z(z1), 0.33, WT + 0.02, 0.03, { sides: [-1] }); const w = (z0 - z1) / n; for (let i = 0; i < n; i++) { const a = z0 - i * w - 0.07, b = z0 - (i + 1) * w + 0.07; P('DoorGlass', Z(a), Z(b), 0.48, WT - 0.1, 0.038, { sides: [-1] }); const q = pt(Z(a), 1.4, 0.05, -1)[0]; m.tube('Rail', [[q, 1.5, b + 0.05], [q, 1.12, a - 0.05]], 0.016, { n: 2 }); } P('Steel', Z(z0), Z(z1), 0.3, 0.34, 0.04, { sides: [-1], nt: 1 }); };
  door(4.0, 2.94, 1); door(-0.5, -1.82, 2);
  // przód: wielka czarna szyba zawinięta na boki, żółty pas z nazwą, czerwony zderzak z reflektorami
  P('Frame', 0, Z(front), 1.1, 2.62, 0.014, { ns: 22 }); P('Pane', 0, 1.62, 1.2, 2.3, 0.022, { ns: 16 }); P('Yellow', 0, 1.9, 0.86, 1.1, 0.016, { ns: 18, nt: 1 }); P('Frame', 0, fx(0.62), 0.74, 0.86, 0.018, { nt: 1 });
  P('Frame', fx(0.66), 1.5, 0.7, 0.85, 0.018, { nt: 1 }); for (const s of [1, -1]) { for (const x of [0.74, 0.88]) LAMP(m, pt, 'HeadLight', fx(x), 0.775, 0.055, 0.02, s); LAMP(m, pt, 'Amber', 1.12, 0.775, 0.045, 0.0, s); LAMP(m, pt, 'HeadLight', fx(0.8), 0.48, 0.048, 0.02, s); }
  P('Dark', 0, 1.7, 0.31, 0.38, 0.012, { nt: 1 }); B.endDecal('display', true, 0.72, 2.36, 2.585, 0.03); B.endDecal('front', true, 0.46, 0.86, 1.1, 0.024);
  for (const s of [1, -1]) m.tube('Dark', [pt(0.12, 1.22, 0.035, s), pt(0.72, 1.62, 0.04, s)], 0.012, { n: 3, seg: 5 }); // wycieraczki
  for (const s of [1, -1]) { const a = pt(1.55, 2.42, 0, s); m.tube('Dark', [a, [a[0] + s * 0.14, 2.5, a[2] + 0.24], [a[0] + s * 0.17, 2.36, a[2] + 0.34]], 0.032, { n: 6 }); m.box('Dark', 0.24, 0.42, 0.12, a[0] + s * 0.15, 2.12, a[2] + 0.35, { r: 0.035, ry: s * 0.2 }); m.box('Chrome', 0.19, 0.35, 0.01, a[0] + s * 0.142, 2.12, a[2] + 0.284, { ry: s * 0.2 }); }
  // tył: szyba, lampy, krata silnika
  P('Frame', 4.05, rx(0), 1.5, 2.3, 0.014); P('Pane', rx(0.92), rx(0), 1.57, 2.23, 0.022); P('Dark', rx(0.7), rx(0), 0.52, 0.94, 0.014); for (let i = 0; i < 5; i++) P('Steel', rx(0.66), rx(0), 0.57 + i * 0.075, 0.585 + i * 0.075, 0.022, { nt: 1 });
  for (const [k, y] of [['TailLight', 1.22], ['Amber', 1.08], ['TailLight', 0.94], ['HeadLight', 0.8]]) for (const s of [1, -1]) LAMP2(m, pt, k, rx(0.95), y, 0.055, s); P('Dark', Z(-3.45), Z(-4.05), 0.76, 1.24, 0.016, { sides: [-1] }); for (let i = 0; i < 6; i++) P('Paint', Z(-3.48), Z(-4.02), 0.8 + i * 0.075, 0.82 + i * 0.075, 0.022, { sides: [-1], nt: 1 });
  B.endDecal('rear', false, 0.72, 1.06, 1.29, 0.022);
  // dach: biała klimatyzacja i zbiornik
  m.box('White', 1.5, 0.2, 2.6, 0, D.top + 0.17, -1.9, { r: 0.07 }); m.box('Shade', 1.2, 0.02, 0.9, 0, D.top + 0.28, -1.9); m.box('Paint', 1.0, 0.06, 0.9, 0, D.top + 0.12, 1.4, { r: 0.02 });
  B.sideDecals(0.022); B.endDecal('plate', true, 0.26, 0.5, 0.615, 0.034); B.endDecal('plate', false, 0.26, 0.36, 0.475, 0.03);
  await B.finish();
}
const LAMP2 = (m, pt, mat, s, y, r, side) => { const p = pt(s, y, 0.0, side); for (const [k, q, d] of [['Dark', r * 1.2, 0], [mat, r, 0.008]]) m.cyl(k, q, q, 0.05, p[0], p[1], p[2] - d, { rx: Math.PI / 2, seg: 14 }); };

async function pgzk() {
  const B = start('pgzk'), { D, m, P, Z, fx, rx, pt } = B, WB = 1.8, WT = 2.72;
  // linia okien: jedna czarna tafla, z przodu schodzi skosem w dół do drzwi / okna kierowcy
  P('Glass', Z(3.7), 3.7, WB, WT, 0.012, { ns: 28 });
  for (const s of [1, -1]) P('Glass', Z(3.95), Z(2.35), (u) => lerp(1.32, WB + 0.02, clamp((u - 0.42) / 0.58, 0, 1)), WT, 0.013, { sides: [s], ns: 14 });
  for (const z of [1.55, 0.25, -1.05, -2.35, -3.45]) P('Frame', Z(z + 0.022), Z(z - 0.022), WB + 0.02, WT - 0.02, 0.018, { ns: 1 });
  for (const [a, b] of [[2.3, 1.6], [1.5, 0.3], [0.2, -1.0], [-1.1, -2.3], [-2.4, -3.4]]) P('Pane', Z(a), Z(b), WB + 0.07, WT - 0.07, 0.017);
  for (const s of [1, -1]) { const q = (z, y) => pt(Z(z), y, 0.02, s); m.tube('White', [q(2.62, WT), q(2.34, 2.32), q(2.5, WB + 0.12), q(2.05, WB)], 0.013, { n: 12, seg: 4 }); } // biała kreska jak na zdjęciu
  // luki bagażowe i linie blach
  for (const z of [1.5, 0.45, -0.6, -1.62]) P('Shade', Z(z + 0.008), Z(z - 0.008), 0.42, 1.12, 0.004, { ns: 1, edge: 0 }); P('Shade', Z(1.5), Z(-1.62), 1.112, 1.128, 0.004, { ns: 12, nt: 1, edge: 0 }); for (const z of [1.0, -0.08, -1.1]) P('Dark', Z(z + 0.06), Z(z - 0.06), 0.93, 0.97, 0.012, { ns: 1, nt: 1 });
  P('Amber', Z(2.98), Z(2.86), 1.1, 1.16, 0.014, { sides: [1], ns: 1, nt: 1 }); for (const z of [0.4, -1.4]) P('Amber', Z(z + 0.05), Z(z - 0.05), 0.5, 0.54, 0.012, { ns: 1, nt: 1 });
  // drzwi: przednie z dużą szybą, tylne wąskie
  const line = (z0, z1, y0, y1) => { for (const z of [z0, z1]) P('Frame', Z(z + 0.012), Z(z - 0.012), y0, y1, 0.016, { sides: [-1], ns: 1 }); };
  P('Frame', Z(3.86), Z(2.9), 0.38, WT + 0.02, 0.018, { sides: [-1] }); P('White', Z(3.81), Z(2.95), 0.42, 1.2, 0.026, { sides: [-1] }); P('White', Z(3.81), Z(3.72), 1.2, 2.56, 0.026, { sides: [-1], ns: 1 }); P('White', Z(3.04), Z(2.95), 1.2, 2.56, 0.026, { sides: [-1], ns: 1 }); P('White', Z(3.81), Z(2.95), 2.54, 2.64, 0.026, { sides: [-1], nt: 1 });
  P('DoorGlass', Z(3.72), Z(3.04), 0.86, 2.54, 0.03, { sides: [-1] }); P('Frame', Z(3.72), Z(3.04), 1.36, 1.4, 0.034, { sides: [-1], nt: 1 }); P('Dark', Z(3.14), Z(3.0), 0.98, 1.06, 0.04, { sides: [-1], ns: 1, nt: 1 });
  line(-3.02, -3.62, 0.4, WB); P('DoorGlass', Z(-3.1), Z(-3.54), 1.86, 2.6, 0.022, { sides: [-1] }); P('Frame', Z(-3.02), Z(-3.62), 0.39, 0.415, 0.016, { sides: [-1], nt: 1 }); P('Dark', Z(-3.12), Z(-3.2), 1.2, 1.3, 0.02, { sides: [-1], ns: 1, nt: 1 });
  P('Dark', Z(-3.72), Z(-4.12), 0.62, 1.12, 0.014); for (let i = 0; i < 6; i++) P('Shade', Z(-3.74), Z(-4.1), 0.66 + i * 0.075, 0.68 + i * 0.075, 0.02, { nt: 1 });
  // przód: wysoka szyba, czarny panel pod nią, biały zderzak z czarnymi oprawami reflektorów
  P('Glass', 0, 1.8, 1.42, 2.84, 0.014, { ns: 20 }); P('Frame', 0, fx(0.93), (u) => 1.2 + 0.1 * u * u, 1.44, 0.02, { ns: 12, nt: 1 });
  P('Shade', 0, 1.3, 0.72, 0.735, 0.006, { nt: 1, edge: 0 }); P('Frame', fx(0.62), 1.62, (u) => 0.76 + 0.04 * u, (u) => 0.92 + 0.12 * u, 0.018, { ns: 10 }); P('Frame', fx(0.7), 1.5, 0.48, 0.6, 0.016, { ns: 8 });
  for (const s of [1, -1]) { for (const x of [0.71, 0.86]) LAMP(m, pt, 'HeadLight', fx(x), 0.86, 0.058, 0.02, s); LAMP(m, pt, 'Amber', 1.1, 0.9, 0.045, 0.0, s); LAMP(m, pt, 'HeadLight', fx(0.8), 0.54, 0.042, 0.02, s); }
  P('Dark', 0, 1.7, 0.33, 0.4, 0.012, { nt: 1 }); B.endDecal('front', true, 0.5, 0.92, 1.18, 0.02);
  B.endDecal('display', true, 0.56, 2.5, 2.675, 0.03);
  for (const s of [1, -1]) m.tube('Dark', [pt(0.12, 1.4, 0.035, s), pt(0.75, 1.62, 0.04, s)], 0.013, { n: 3, seg: 5 });
  for (const s of [1, -1]) { const a = pt(1.5, 2.74, -0.02, s), h = [[a[0] * 0.96, a[1], a[2] - 0.05], [a[0] + s * 0.06, 2.84, a[2] + 0.3], [a[0] + s * 0.15, 2.76, a[2] + 0.62], [a[0] + s * 0.18, 2.5, a[2] + 0.72]]; m.tube('Frame', h, 0.06, { n: 12, seg: 8 }); m.box('Frame', 0.24, 0.46, 0.15, a[0] + s * 0.18, 2.3, a[2] + 0.72, { r: 0.05, ry: s * 0.2 }); m.box('Chrome', 0.18, 0.38, 0.01, a[0] + s * 0.17, 2.3, a[2] + 0.64, { ry: s * 0.2 }); }
  // tył
  P('Glass', rx(0.95), rx(0), 1.86, 2.62, 0.014); P('Shade', rx(0.9), rx(0), 1.12, 1.135, 0.006, { nt: 1, edge: 0 }); P('Dark', rx(0.62), rx(0), 0.62, 0.98, 0.014); for (let i = 0; i < 4; i++) P('Shade', rx(0.58), rx(0), 0.67 + i * 0.075, 0.685 + i * 0.075, 0.02, { nt: 1 });
  P('Frame', rx(1.06), rx(0.82), 0.72, 1.52, 0.012); P('TailLight', rx(1.04), rx(0.85), 1.16, 1.48, 0.02); P('Amber', rx(1.04), rx(0.85), 0.98, 1.12, 0.02, { nt: 1 }); P('HeadLight', rx(1.04), rx(0.85), 0.78, 0.94, 0.02, { nt: 1 }); B.endDecal('rear', false, 0.72, 1.36, 1.59, 0.016);
  // dach: owiewka klimatyzacji podniesiona z tyłu
  m.hull('Paint', [[1.2, D.top + 0.06, 0.7, 0.06, 3], [0.2, D.top + 0.09, 0.86, 0.13, 3], [-2.8, D.top + 0.1, 0.86, 0.17, 3], [-3.7, D.top + 0.05, 0.78, 0.08, 3]], { seg: 18, a0: 0, a1: 180 });
  B.sideDecals(0.02); B.endDecal('plate', true, 0.26, 0.5, 0.615, 0.022); B.endDecal('plate', false, 0.26, 0.42, 0.535, 0.022);
  await B.finish();
}
await mks(); await pgzk();
