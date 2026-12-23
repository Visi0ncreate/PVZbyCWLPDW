// Nadwozie jako jedna powłoka: sylwetka boczna (top), linia okien (belt), szerokość (plan) i przekrój boku (cols).
// v58: powłoka jest dzielona na pasy w miejscach prawdziwych załamań blachy (próg, przetłoczenie drzwi, linia okien, garb maski,
// krawędź zderzaka, początek szyby i dachu). Każdy pas ma własne normalne, więc krawędź jest ostra, a panel między nimi gładki.
import { Model, curve, curveH, poly, facing, lerp, clamp, THREE } from './lib.mjs';

export const V3 = (a) => new THREE.Vector3(...a), sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const F = [0, 0, -1], R = [0, 0, 1], SD = [-1, 0, 0], FS = [-0.75, 0, -0.66], RS = [-0.75, 0, 0.66], WS = [0, -0.72, -0.7], RW = [0, -0.6, 0.8], DN = [0, -1, 0];

export class Car {
  constructor(name, D) {
    this.m = new Model('car_' + name); this.D = D; const m = this.m;
    const top = curveH(D.top), belt = curveH(D.belt), W = curve(D.plan), Ra = D.Ra, COLS = D.cols, barrel = poly(COLS.map(([t, k]) => [t, k])), bF = belt(D.zf), bR = belt(D.zr), nfT = poly(D.nf), nrT = poly(D.nr);
    const nf = (y) => nfT((y - D.sill) / (bF - D.sill)), nr = (y) => nrT((y - D.sill) / (bR - D.sill)), bp = D.bp || 3; // zderzak i czoło: [część wysokości, cofnięcie]
    Object.assign(this, { top, belt, W });
    const arch = (z) => { let y = 0; for (const c of [D.zA, D.zB]) { const d = Math.abs(z - c); if (d < Ra) y = Math.max(y, D.wr + Math.sqrt(Ra * Ra - d * d)); } return y; };
    const warp = ([x, y, z]) => { const w = W(z) || 1, q = Math.min(1, Math.abs(x) / w); const f = sm(D.zf - 1.05, D.zf, z) * D.bowF * q ** bp + sm(D.zf - 0.7, D.zf, z) * nf(y), r = sm(D.zr + 0.95, D.zr, z) * D.bowR * q ** bp + sm(D.zr + 0.6, D.zr, z) * nr(y); const g = (D.gbF || 0) * sm(D.gm ?? -0.3, (D.gm ?? -0.3) + 0.9, z) * q * q - (D.gbR || 0) * sm(D.gm ?? -0.3, (D.gm ?? -0.3) - 0.9, z) * q * q; return [x, y, z - f + r - g]; }; this.warp = warp;
    const zw = (z) => warp([W(z), D.wr, z])[2], inv = (t) => { let a = D.zr, b = D.zf; for (let i = 0; i < 30; i++) { const c = (a + b) / 2; if (zw(c) < t) a = c; else b = c; } return (a + b) / 2; }; // nadkola liczone po wygięciu narożników
    const side = (z, y) => { let d = 9; for (const c of [D.zA, D.zB]) d = Math.min(d, Math.abs(Math.hypot(zw(z) - c, y - D.wr) - Ra)); return W(z) * barrel((y - D.sill) / (belt(z) - D.sill)) + (D.flare ?? 0.02) * Math.exp(-((d / 0.06) ** 2)); };
    const archAt = (z) => { let y = arch(zw(z)); for (let i = 0; i < 3 && y; i++) y = arch(warp([W(z), y, z])[2]); return y; };
    const NU = D.NU || 12, [n0, n1] = D.n, J0 = Math.round(NU * 0.7), J1 = J0 + 1, FJ = (j) => j / NU * Math.PI / 2;
    // punkt poszycia nad linią okien: f = 0 – bok, π/2 – oś auta; sh – półka pod szybami, dome – garb maski
    const topPt = (z, f) => { const b = belt(z), h = Math.max(0.012, top(z) - b), cab = sm(0.12, 0.42, h), n = lerp(n0, n1, cab), u = Math.sin(f) ** (2 / n), w = side(z, b) - (D.shelf ?? 0.028) * cab, d = (D.dome ?? 0.014) * (1 - cab) * sm(D.zf - 0.02, D.zf - 0.35, z) * sm(D.cowl - 0.1, D.cowl + 0.12, z) * clamp((f - FJ(J0)) / (FJ(J1) - FJ(J0)), 0, 1); return [w * Math.max(0, Math.cos(f)) ** (2 / n) * (1 - D.tumble * cab * u), b + 0.006 + (h - 0.006) * u + d, z]; };
    const section = (z) => {
      const b = belt(z), out = [], a = archAt(z);
      for (const [t] of COLS) { const y = t === 1 ? b : Math.max(Math.min(a, b - 0.02), lerp(D.sill, b, t)); out.push([side(z, y), y, z]); }
      for (let i = 0; i <= NU; i++) { const p = topPt(z, FJ(i)); if (i === NU) p[0] = 0; out.push(p); }
      return out;
    };
    this.surf = (z, f) => warp(topPt(z, f));
    this.surfU = (z, u) => { const h = Math.max(0.012, top(z) - belt(z)), n = lerp(n0, n1, sm(0.12, 0.42, h)); return this.surf(z, Math.asin(Math.min(1, u ** (n / 2)))); };
    const zs = new Set(), kink = D.top.filter((p, i, l) => p[2] && i && i < l.length - 1).map((p) => p[0]); for (let i = 0; i <= (D.rows || 38); i++) zs.add(+lerp(D.zr, D.zf, i / (D.rows || 38)).toFixed(3)); for (const c of [D.zA, D.zB]) for (const k of [-1.1, -1.03, -1.0, -0.985, -0.94, -0.86, -0.72, -0.5, -0.25, 0, 0.25, 0.5, 0.72, 0.86, 0.94, 0.985, 1.0, 1.03, 1.1]) zs.add(+inv(c + k * Ra).toFixed(4)); for (const z of D.zs || []) zs.add(z);
    for (const k of [...kink, ...D.belt.filter((p) => p[2]).map((p) => p[0])]) { for (const z of [...zs]) if (Math.abs(z - k) < 0.012) zs.delete(z); zs.add(k); }
    const Z = [...zs].sort((a, b) => a - b).filter((z, i, l) => !i || z - l[i - 1] > 0.003 || kink.includes(z)), rows = Z.map(section);
    const NC = D.caps || 10, cap = (r) => Array.from({ length: NC }, (_, i) => r.map((p) => [p[0] * (1 - ((i + 1) / NC) ** 1.3), p[1], p[2]])); // przód i tył domknięte tą samą siatką, więc narożniki są gładkie
    const full = [...cap(rows[0]).reverse(), ...rows, ...cap(rows[rows.length - 1])].map((r) => r.map(warp)), flip = facing(full, (q) => (q[2] > D.zf - 0.2 ? [0, 0, 1] : q[2] < D.zr + 0.2 ? [0, 0, -1] : [q[0], (q[1] - 0.7) * 0.6, 0])) < 0;
    const nS = COLS.length, hard = [0, ...COLS.map((c, i) => (c[2] && i ? i : -1)).filter((i) => i > 0), nS, nS + J0, nS + J1, nS + NU].filter((v, i, l) => l.indexOf(v) === i), brk = [NC, ...kink.map((k) => NC + Z.indexOf(k)), NC + Z.length - 1];
    for (let i = 0; i < hard.length - 1; i++) { const [a, b] = [hard[i], hard[i + 1]], cuts = a >= nS - 1 ? [0, ...brk, full.length - 1] : [0, full.length - 1]; for (let k = 0; k < cuts.length - 1; k++) if (cuts[k + 1] > cuts[k]) m.grid('Paint', full.slice(cuts[k], cuts[k + 1] + 1).map((r) => r.slice(a, b + 1)), { flip, mirror: true, crease: 50 }); }
    // trójkąty blachy do rzutowania
    this.tris = []; for (const gg of m.parts.get('Body|Paint')) { const p = gg.attributes.position, ix = gg.index; const n = ix ? ix.count : p.count, at = (i) => new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(i) : i); for (let i = 0; i < n; i += 3) this.tris.push([at(i), at(i + 1), at(i + 2)]); }
    // nadkola, podwozie, koła
    // v56: rant blachy i czarne nadkole zaczynają się dokładnie na krawędzi wycięcia w poszyciu, więc nic nie prześwituje
    for (const c of D.chassis ? [D.zA] : [D.zA, D.zB]) {
      const E = Z.filter((z) => Math.abs(zw(z) - c) < Ra + 0.002).map((z) => { const y = Math.max(D.sill, Math.min(archAt(z), belt(z) - 0.02)); return warp([side(z, y), y, z]); }); const zi = Z.filter((z) => Math.abs(zw(z) - c) < Ra + 0.002), leg = (z, y1) => [0.66, 0.33, 0].map((t) => { const y = lerp(D.sill, y1, t); return warp([side(z, y), y, z]); }); if (E[0][1] > D.sill + 1e-3) E.unshift(...leg(zi[0], E[0][1]).reverse()); if (E.at(-1)[1] > D.sill + 1e-3) E.push(...leg(zi.at(-1), E.at(-1)[1]));
      const xi = 0.44, row = (dx) => E.map(([x, y, z]) => [x - dx, y, z]), out = (q) => [0, D.wr - q[1], c - q[2]]; m.grid(D.clad ? 'Dark' : 'Lip', [row(0), row(0.045)], { out, mirror: true }); m.grid('Dark', [row(0.045), E.map(([, y, z]) => [xi, y, z])], { out, mirror: true });
      m.grid('Dark', [E.map(([, y, z]) => [xi, y, z]), E.map(() => [xi, D.wr, c])], { out: [1, 0, 0], mirror: true });
    }
    const zm = (D.zA + D.zB) / 2; if (!D.chassis) { m.box('Dark', W(0) * 1.8, 0.1, D.zA - D.zB - 2 * Ra - 0.02, 0, D.sill + 0.05, zm); m.box('Dark', 0.86, 0.14, D.zf - D.zr - 0.7, 0, D.sill + 0.09, 0); for (const z of [D.zf - 0.52, D.zr + 0.46]) m.box('Dark', 1.2, 0.06, 0.42, 0, D.sill + 0.05, z); }
    for (const [n, sx, z] of [['FL', -1, D.zA], ['FR', 1, D.zA], ['RL', -1, D.zB], ['RR', 1, D.zB]]) m.wheel('Wheel_' + n, sx * D.wx, D.wr, z, D.wr, D.tw || 0.21, { style: D.rims, tire: D.tire, seg: D.seg || 22 });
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
  mirror(mat, z, y, x) { const m = this.m; m.box(mat, 0.2, 0.135, 0.12, x + 0.13, y, z, { mirror: true, r: 0.028, rz: 0.06, ry: -0.12 }); m.box(mat, 0.1, 0.035, 0.06, x + 0.03, y - 0.045, z + 0.01, { mirror: true, rz: 0.25 }); m.box('Chrome', 0.155, 0.1, 0.012, x + 0.13, y, z - 0.062, { mirror: true, r: 0.004 }); }
  police(z, y0, y1, z0, z1) { // pas z napisem i belka świetlna (gra ukrywa je poza policją)
    const m = this.m, ry = this.top(z) + 0.012; m.box('Dark', 1.02, 0.05, 0.28, 0, ry + 0.02, z, { node: 'LightbarBase', r: 0.015 }); m.box('LightRed', 0.4, 0.09, 0.23, -0.28, ry + 0.09, z, { node: 'LightbarRed', r: 0.03 }); m.box('LightBlue', 0.4, 0.09, 0.23, 0.28, ry + 0.09, z, { node: 'LightbarBlue', r: 0.03 });
    this.livery = [y0, y1, z0, z1];
  }
}
