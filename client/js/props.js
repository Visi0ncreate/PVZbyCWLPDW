// Rekwizyty mapy, które były gołymi bryłami (bele, kostki, skrzynie, beczki, namiot, pomosty, kuter, silos, latarnia…).
// Wszystko z zestawu propKit.js: jeden wspólny materiał z atlasem, więc mimo większej liczby szczegółów to tylko kilka siatek.
import { Kit, R, rnd, reseed } from './propKit.js';
import { pierLayout, RAIL_H, POST_H } from '/shared/pier.js';
import { heightAt } from '/shared/map.js';

const PI = Math.PI, W = 0xffffff, WOOD = [0xa07c55, 0x8f6d49, 0xad8a62, 0x86684a, 0x9a7a58], BEAM = 0x6f5438, IRON = 0x3a3d42, STEEL = 0x9aa1a8, RED = 0xc23a2c, WHITE = 0xf3f1ea;
const wood = () => WOOD[Math.floor(rnd() * WOOD.length)];

// bela wzdłuż X, środek w zerze: zaokrąglone barki, lekko nierówna i przysiadła od własnego ciężaru
function bale(K, r, L, seg = 22) {
  const h = L / 2, s = R(0, 6), M0 = K.M, N0 = K.N; K.M = M0.clone(); K.N = N0.clone();
  const T = new Kit().at(0, 0, 0, 0, 0, PI / 2); K.M.multiply(T.M); K.N.setFromMatrix4(K.M);
  K.lathe([[0, -h + 0.03], [r * 0.5, -h + 0.015], [r * 0.9, -h], [r * 0.985, -h + 0.05], [r, -h + 0.13], [r * 0.985, 0], [r, h - 0.13], [r * 0.985, h - 0.05], [r * 0.9, h], [r * 0.5, h - 0.015], [0, h - 0.03]], 'strawSide', W,
    { seg, ru: 2, disc: 'strawEnd', discR: r * 0.92, wob: (t, i) => 0.012 * Math.sin(t * 3 + s) + 0.01 * Math.sin(t * 7 + s * 2 + i) - 0.035 * Math.max(0, -Math.cos(t)) ** 6 });
  K.M = M0; K.N = N0;
}
// kostka słomy ze ściętymi krawędziami i dwoma sznurkami
function strawBlock(K, w, h, d, x, y, z, ry) {
  const c = 0.045, a = w / 2, b = h / 2, e = d / 2, tone = [0xffffff, 0xf2e6cf, 0xe6d6b8][Math.floor(rnd() * 3)], cs = Math.cos(ry), sn = Math.sin(ry), P = (px, py, pz) => [x + px * cs + pz * sn, y + py, z - px * sn + pz * cs], q = (A, B, C, D, du, dv) => K.quad(P(...A), P(...B), P(...C), P(...D), K.patch(du, dv), 'straw', tone);
  q([-a + c, -b, e], [a - c, -b, e], [a - c, b - c, e], [-a + c, b - c, e], 0.9, 0.42); q([a - c, -b, -e], [-a + c, -b, -e], [-a + c, b - c, -e], [a - c, b - c, -e], 0.9, 0.42);
  q([a, -b, e - c], [a, -b, -e + c], [a, b - c, -e + c], [a, b - c, e - c], 0.95, 0.42); q([-a, -b, -e + c], [-a, -b, e - c], [-a, b - c, e - c], [-a, b - c, -e + c], 0.95, 0.42);
  q([-a + c, b, e - c], [a - c, b, e - c], [a - c, b, -e + c], [-a + c, b, -e + c], 0.9, 0.95);
  q([-a + c, b - c, e], [a - c, b - c, e], [a - c, b, e - c], [-a + c, b, e - c], 0.9, 0.05); q([a - c, b - c, -e], [-a + c, b - c, -e], [-a + c, b, -e + c], [a - c, b, -e + c], 0.9, 0.05);
  q([a, b - c, e - c], [a, b - c, -e + c], [a - c, b, -e + c], [a - c, b, e - c], 0.9, 0.05); q([-a, b - c, -e + c], [-a, b - c, e - c], [-a + c, b, e - c], [-a + c, b, -e + c], 0.9, 0.05);
  for (const [sx, sz] of [[1, 1], [-1, -1]]) { q([sx * (a - c), -b, sz * e], [sx * a, -b, sz * (e - c)], [sx * a, b - c, sz * (e - c)], [sx * (a - c), b - c, sz * e], 0.05, 0.42); q([-sx * a, -b, sz * (e - c)], [-sx * (a - c), -b, sz * e], [-sx * (a - c), b - c, sz * e], [-sx * a, b - c, sz * (e - c)], 0.05, 0.42); }
  for (const t of [-0.27, 0.27]) { const X = t * w, k = 0.012, u = 0.006, S = 0x6e4a24, z4 = [[0, 0], [0.1, 0], [0.1, 1], [0, 1]]; for (const s of [1, -1]) K.quad(...(s > 0 ? [[X - k, -b, e + u], [X + k, -b, e + u], [X + k, b - c, e + u], [X - k, b - c, e + u]] : [[X + k, -b, -e - u], [X - k, -b, -e - u], [X - k, b - c, -e - u], [X + k, b - c, -e - u]]).map((p) => P(...p)), z4, 'plain', S); K.quad(...[[X - k, b + u, e], [X + k, b + u, e], [X + k, b + u, -e], [X - k, b + u, -e]].map((p) => P(...p)), z4, 'plain', S); }
}
// skrzynia: deski w ramie, zastrzał na każdym boku
function crate(K, s, ry = 0, x = 0, y = 0, z = 0) {
  const M0 = K.M.clone(), N0 = K.N.clone(), T = new Kit().at(x, y, z, 0, ry); K.M.multiply(T.M); K.N.setFromMatrix4(K.M);
  const t = s * 0.045, b = s * 0.12, i = s - t * 2, n = 5, tone = wood(), fr = 0x7b5c3c;
  for (let k = 0; k < n; k++) { // poziome deski ścian i deski wieka; szpary pokazują ciemne wnętrze
    const y0 = t + (k + 0.5) * i / n, h = i / n - s * 0.014; for (const [rx, ax] of [[0, 1], [PI / 2, 0]]) K.box(i, h, i, 0, y0, 0, 'wood', rnd() < 0.5 ? tone : wood(), { rot: [0, rx, 0], skip: 'lrtb' });
    K.box(i / n - s * 0.014, t, s - t, -i / 2 + (k + 0.5) * i / n, s - t / 2, 0, 'wood', wood(), { skip: 'b' });
  }
  K.box(i - 0.03, i - 0.03, i - 0.03, 0, s / 2, 0, 'plain', 0x1d140c, { skip: 'b' });
  for (const a of [0, 1, 2, 3]) {
    const q = new Kit().at(0, 0, 0, 0, a * PI / 2), M1 = K.M.clone(), N1 = K.N.clone(); K.M.multiply(q.M); K.N.setFromMatrix4(K.M); const f = s / 2 - t / 2 + 0.002;
    K.box(s, b, t, 0, b / 2, f, 'wood', fr, { skip: 'kb' }); K.box(s, b, t, 0, s - b / 2, f, 'wood', fr, { skip: 'k' }); for (const q2 of [-1, 1]) K.box(b, s - b * 2, t, q2 * (s / 2 - b / 2), s / 2, f, 'wood', fr, { skip: 'ktb' });
    const l = Math.hypot(s - b * 2, s - b * 2); K.box(l, b * 0.85, t * 0.8, 0, s / 2, f - t * 0.1, 'wood', fr, { rot: [0, 0, PI / 4], skip: 'klr' });
    K.M = M1; K.N = N1;
  }
  K.M = M0; K.N = N0;
}
function barrel(K) {
  const pr = [[0.33, 0], [0.375, 0.25], [0.39, 0.5], [0.375, 0.75], [0.335, 1], [0.335, 1], [0.295, 1], [0.295, 1], [0.29, 0.94], [0.29, 0.94], [0, 0.94]];
  K.lathe(pr, 'wood', 0x94683f, { seg: 18, ru: 2, disc: 'wood', discR: 0.6 });
  for (let k = 0; k < 18; k++) { const a = k * PI / 9, u = 0.006, P = (r, y, d) => [Math.cos(a + d) * (r + 0.003), y, -Math.sin(a + d) * (r + 0.003)]; for (const [r0, y0, r1, y1] of [[0.33, 0, 0.375, 0.25], [0.375, 0.25, 0.39, 0.5], [0.39, 0.5, 0.375, 0.75], [0.375, 0.75, 0.335, 1]]) K.quad(P(r0, y0, -u * 2), P(r0, y0, u * 2), P(r1, y1, u * 2), P(r1, y1, -u * 2), [[0, 0], [0.1, 0], [0.1, 1], [0, 1]], 'plain', 0x2a1c10); } // szpary między klepkami
  for (const [y, r] of [[0.07, 0.35], [0.27, 0.385], [0.68, 0.39], [0.9, 0.36]]) K.lathe([[r - 0.012, y - 0.035], [r + 0.006, y - 0.035], [r + 0.006, y - 0.035], [r + 0.006, y + 0.035], [r + 0.006, y + 0.035], [r - 0.012, y + 0.035]], 'plain', IRON, { seg: 18, ru: 2 });
  K.rod([0.39, 0.5, 0], [0.42, 0.5, 0], 0.03, 0.025, 'rings', 0x5d4227, { cap: 1 });
}
function gravel(K, s) {
  const n = 30, m = 9, RR = 4.2 * s, H = 2.35 * s, f = (a, t) => { const r = t * RR * (1 + 0.07 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 7)); const lump = 0.1 * Math.sin(a * 5 + t * 7) + 0.07 * Math.sin(a * 11 - t * 13); return [Math.cos(a) * r, Math.max(-0.15, H * ((1 - t) ** 1.12) * (1 - 0.22 * Math.exp(-t * t * 40)) + lump * s * Math.min(1, t * 4) * (1 - t * 0.6)) - t * 0.12, -Math.sin(a) * r]; };
  const nor = (a, t) => { const e = 0.02, p = f(a, t), q = f(a + e, t), r = f(a, Math.max(0.001, t - e)); const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]], c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...c) || 1; return c.map((k) => k / l); };
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
    const a = i / n * PI * 2, b = (i + 1) / n * PI * 2, t0 = Math.max(0.001, (j / m) ** 0.9), t1 = ((j + 1) / m) ** 0.9;
    K.quad(f(a, t1), f(b, t1), f(b, t0), f(a, t0), K.patch(0.55 * t1 * RR * 6.28 / n / 1.1, 0.5), 'gravel', [0xb9ac97, 0xb3a690, 0xc0b39d][(i * 7 + j * 3) % 3], [nor(a, t1), nor(b, t1), nor(b, t0), nor(a, t0)]);
  }
  for (let i = 0; i < 34; i++) { const a = R(0, 6.28), r = RR * R(0.9, 1.16); K.stone(Math.cos(a) * r, 0.05, Math.sin(a) * r, R(0.07, 0.2), [0xb9ac97, 0xa39a8a, 0xc9bfae][i % 3]); }
  // wbita łopata
  const [sx, sy, sz] = f(2.2, 0.55), tx = sx - 0.35, ty = sy + 1.25, tz = sz + 0.3; K.rod([sx, sy - 0.1, sz], [tx, ty, tz], 0.022, 0.022, 'wood', 0xb08a5c); K.rod([tx - 0.09, ty, tz - 0.05], [tx + 0.09, ty, tz + 0.05], 0.022, 0.022, 'plain', 0x25282c, { cap: 2, disc: 'plain' }); K.at(K.ox + sx + 0.03, K.oy + sy + 0.02, K.oz + sz - 0.02, 0.25, 0.7, 0.2).box(0.24, 0.34, 0.02, 0, 0, 0, 'plain', 0x6e757b);
}
function tent(K) {
  const w = 1.55, h = 1.85, l = 1.85, n = 6, m = 4, OUT = 0xe0752c, IN = 0x7a3a16;
  const top = (z) => h - 0.1 * Math.sin((z + l) / (2 * l) * PI), S = (s, i, j) => { const z = -l + 2 * l * i / n, t = j / m, sag = 0.13 * Math.sin(t * PI) + 0.03 * Math.sin(i * 1.7 + j); return [s * w * t * (1 - sag * 0.55 * (1 - t)) , top(z) * (1 - t) - sag * (1 - t) * 0.6 + 0.02, z]; };
  const two = (a, b, c, d, uv, co = OUT, ci = IN) => { K.quad(a, b, c, d, uv, 'canvas', co); K.quad(b, a, d, c, [uv[1], uv[0], uv[3], uv[2]], 'canvas', ci); };
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const uv = [[i / n, 1 - (j + 1) / m], [(i + 1) / n, 1 - (j + 1) / m], [(i + 1) / n, 1 - j / m], [i / n, 1 - j / m]], q = [S(s, i, j + 1), S(s, i + 1, j + 1), S(s, i + 1, j), S(s, i, j)], stripe = j === m - 1 ? 0x8f3d17 : OUT; if (s > 0) two(q[1], q[0], q[3], q[2], [uv[1], uv[0], uv[3], uv[2]], stripe); else two(...q, uv, stripe); }
  const tri2 = (a, b, c, co) => { K.tri(a, b, c, [[0, 0], [1, 0], [0.5, 1]], 'canvas', co); K.tri(b, a, c, [[0, 0], [1, 0], [0.5, 1]], 'canvas', IN); };
  tri2([w, 0.02, -l], [-w, 0.02, -l], [0, h, -l], 0xc9662a); // tył
  tri2([-w, 0.02, l], [-0.05, 0.02, l + 0.05], [0, h, l], 0xc9662a); // zamknięta połowa wejścia
  tri2([w, 0.02, l], [w * 0.98, 0.35, l - 0.05], [0, h, l], 0xc9662a); K.rod([w * 0.93, 0.12, l + 0.04], [0.06, h - 0.12, l + 0.04], 0.09, 0.045, 'canvas', 0xb4581f, { seg: 7, cap: 2, disc: 'canvas' }); // druga połowa zrolowana
  K.box(w * 2 - 0.1, 0.03, l * 2 - 0.05, 0, 0.02, 0, 'canvas', 0x4a4f45, { skip: 'b' }); K.box(0.7, 0.12, 1.8, 0.62, 0.1, 0.4, 'canvas', 0x2f5d7a, { skip: 'b' }); K.rod([0.32, 0.22, -0.4], [0.92, 0.22, -0.4], 0.11, 0.11, 'canvas', 0xd8d2c0, { seg: 8, cap: 2, disc: 'canvas' }); // śpiwór i poduszka
  for (const z of [-l, l]) { K.rod([0, 0, z], [0, h + 0.12, z], 0.025, 0.02, 'plain', STEEL); for (const s of [-1, 1]) { const e = [s * 1.0, 0.02, z + Math.sign(z) * 1.2]; K.rod([0, h + 0.02, z], e, 0.008, 0.008, 'plain', 0xe8e2cf, { seg: 3 }); K.rod([e[0], -0.05, e[2]], [e[0] + s * 0.04, 0.16, e[2] + Math.sign(z) * 0.05], 0.018, 0.018, 'plain', IRON, { seg: 4 }); } }
  for (const s of [-1, 1]) for (const z of [-1.1, 0, 1.1]) K.rod([s * (w - 0.02), 0.03, z], [s * (w + 0.13), 0.0, z], 0.014, 0.014, 'plain', IRON, { seg: 4 });
}
const log = (K, a, b, r) => K.rod(a, b, r, r * 0.93, 'bark', 0x9a7a5c, { seg: 10, ru: 2, cap: 2, wob: (t) => 0.04 * Math.sin(t * 3) });
function campfire(K) {
  K.lathe([[0.98, 0.02], [0.6, 0.05], [0, 0.07]], 'gravel', 0x2b2724, { seg: 12, disc: 'gravel' });
  for (let k = 0; k < 11; k++) { const a = k / 11 * PI * 2 + R(-0.08, 0.08); K.stone(Math.cos(a) * 1.08, 0.12, Math.sin(a) * 1.08, R(0.2, 0.31), [0x8f8c86, 0x7c7a76, 0xa19c92][k % 3]); }
  for (let k = 0; k < 5; k++) { const a = k / 5 * PI * 2 + 0.3; K.rod([Math.cos(a) * 0.62, 0.06, Math.sin(a) * 0.62], [Math.cos(a + 0.5) * 0.06, 0.62, Math.sin(a + 0.5) * 0.06], 0.075, 0.055, 'bark', 0x4c3a2c, { seg: 7, cap: 2 }); }
  for (const [lx, lz, r] of [[2.6, 0.5, 0.2], [-1.2, 2.5, 1.2]]) { const dx = Math.sin(r), dz = Math.cos(r); log(K, [lx - dx, 0.26, lz - dz], [lx + dx, 0.26, lz + dz], 0.26); }
  for (const [x, y, z] of [[2.2, 0.12, -1.9], [2.5, 0.12, -1.75], [2.36, 0.33, -1.82]]) log(K, [x - 0.45, y, z - 0.35], [x + 0.35, y, z + 0.4], 0.115); // zapas drewna
}
// kadłub łodzi z przekrojów: L długość, B pół szerokości, keel / sheer – wysokość stępki i burty; dziób w +Z
function hull(K, o) {
  const N = 12, z = (i) => -o.L / 2 + o.L * i / N, t = (i) => i / N, half = (q) => o.B * (q < 0.5 ? 0.86 + 0.28 * q : Math.sqrt(Math.max(0, 1 - ((q - 0.5) / 0.5) ** 2.4))), sheer = (q) => o.sheer + o.rise * Math.max(0, q - 0.35) ** 2 / 0.42, keel = (q) => o.keel + (o.sheer - o.keel) * 0.75 * Math.max(0, q - 0.72) ** 2 / 0.078;
  const LV = [[0, 0], [0.62, 0.16], [0.86, 0.45], [0.95, 0.74], [1, 1]], P = (i, j, s) => { const q = t(i), k = keel(q), y = k + (sheer(q) - k) * LV[j][1], b = Math.max(half(q), 0.02); return [s * b * LV[j][0] * (1 - 0.3 * Math.max(0, q - 0.6) * (1 - LV[j][1])), y, z(i) + (q > 0.9 ? 0.25 * LV[j][1] : 0)]; };
  for (const s of [-1, 1]) for (let i = 0; i < N; i++) for (let j = 0; j < 4; j++) {
    const a = P(i, j, s), b = P(i + 1, j, s), c = P(i + 1, j + 1, s), d = P(i, j + 1, s), uv = [[i / N, j / 4], [(i + 1) / N, j / 4], [(i + 1) / N, (j + 1) / 4], [i / N, (j + 1) / 4]], col = o.cols[j];
    if (s > 0) K.quad(b, a, d, c, [uv[1], uv[0], uv[3], uv[2]], 'plain', col); else K.quad(a, b, c, d, uv, 'plain', col);
    if (o.inside && j > 1) { if (s > 0) K.quad(a, b, c, d, uv, 'plain', o.inside); else K.quad(b, a, d, c, [uv[1], uv[0], uv[3], uv[2]], 'plain', o.inside); }
  }
  for (let j = 0; j < 4; j++) K.quad(P(0, j, -1), P(0, j + 1, -1), P(0, j + 1, 1), P(0, j, 1), [[0, 0], [0, 1], [1, 1], [1, 0]], 'plain', o.cols[j], [0, 0, -1]);
  if (o.inside) for (let j = 2; j < 4; j++) K.quad(P(0, j, 1), P(0, j + 1, 1), P(0, j + 1, -1), P(0, j, -1), [[0, 0], [0, 1], [1, 1], [1, 0]], 'plain', o.inside, [0, 0, 1]);
  for (const s of [-1, 1]) for (let i = 0; i < N; i++) K.rod(P(i, 4, s), P(i + 1, 4, s), o.rim, o.rim, 'wood', o.rimCol, { seg: 5 });
  if (o.deck != null) for (let i = 0; i < N; i++) { const w = (q) => { const k = keel(q), f = (o.deck - k) / (sheer(q) - k); if (f <= 0.16) return 0.02; let j = 1; while (j < 4 && LV[j][1] < f) j++; const u = (f - LV[j - 1][1]) / (LV[j][1] - LV[j - 1][1]); return Math.max(half(q), 0.02) * (LV[j - 1][0] + (LV[j][0] - LV[j - 1][0]) * u); }, a = w(t(i)), b = w(t(i + 1)), v = (x) => (x + o.B) / (2 * o.B); K.quad([-a, o.deck, z(i)], [a, o.deck, z(i)], [b, o.deck, z(i + 1)], [-b, o.deck, z(i + 1)], [[i % 3 / 3, v(-a)], [i % 3 / 3, v(a)], [i % 3 / 3 + 0.33, v(b)], [i % 3 / 3 + 0.33, v(-b)]], 'wood', o.deckCol, [0, 1, 0]); }
}
function ring(K, x, y, z, r, t, cell, col, up = true, n = 14) { for (let k = 0; k < n; k++) { const a = k / n * PI * 2, b = (k + 1) / n * PI * 2, P = (q) => (up ? [x + Math.cos(q) * r, y, z + Math.sin(q) * r] : [x, y + Math.cos(q) * r, z + Math.sin(q) * r]); K.rod(P(a), P(b), t, t, cell, col, { seg: 6 }); } }
export function fishingBoat() {
  reseed(77); const K = new Kit().at(0, 0, 0.6);
  hull(K, { L: 8.4, B: 1.5, keel: -0.75, sheer: 1.05, rise: 0.62, cols: [0x8f2a22, 0x9c2f26, 0x1d3a58, WHITE], inside: 0xd9d8d0, rim: 0.055, rimCol: 0x8a5f3a, deck: 0.62, deckCol: 0xa58159 });
  // sterówka: ściany, okna w ramkach, dach z okapem, drzwi, komin
  const z0 = -1.9, y0 = 0.62, w = 1.7, d = 1.9, h = 1.95; K.box(w, h, d, 0, y0 + h / 2, z0, 'plain', WHITE, { skip: 'bt' }); K.box(w + 0.04, 0.28, d + 0.04, 0, y0 + 0.14, z0, 'plain', 0x1d3a58, { skip: 'tb' }); K.box(w + 0.34, 0.1, d + 0.5, 0, y0 + h + 0.05, z0 + 0.08, 'plain', RED); K.box(w + 0.1, 0.07, d + 0.2, 0, y0 + h + 0.13, z0 + 0.08, 'plain', 0xd9503f, { skip: 'b' });
  const win = (x, y, z, ry, ww, hh) => { const c = Math.cos(ry), s = Math.sin(ry); K.box(ww + 0.12, hh + 0.12, 0.04, x, y, z, 'plain', 0xb9bdc0, { rot: [0, ry, 0] }); K.box(ww, hh, 0.05, x + s * 0.01, y, z + c * 0.01, 'plain', 0x1c3140, { rot: [0, ry, 0] }); K.box(ww * 0.3, hh * 0.9, 0.052, x + s * 0.011 - c * ww * 0.2, y, z + c * 0.011 + s * ww * 0.2, 'plain', 0x35566b, { rot: [0, ry, 0], skip: 'k' }); };
  for (const x of [-0.42, 0.42]) win(x, y0 + 1.4, z0 + d / 2, 0, 0.66, 0.55); for (const s of [-1, 1]) for (const q of [-0.45, 0.45]) win(s * w / 2, y0 + 1.4, z0 + q, s * PI / 2, 0.6, 0.55); K.box(0.66, 1.6, 0.05, 0, y0 + 0.82, z0 - d / 2, 'wood', 0x7a5736); 
  K.rod([-0.55, y0 + h, z0 - 0.5], [-0.55, y0 + h + 0.75, z0 - 0.5], 0.09, 0.09, 'plain', IRON, { seg: 10, cap: 1, disc: 'plain' }); K.lathe([[0.1, y0 + h + 0.18], [0.1, y0 + h + 0.34], [0, y0 + h + 0.36]], 'plain', 0xf2a51d, { seg: 8 });
  // maszt z bomem, wanty, antena, światło
  const mz = 0.35; K.rod([0, y0, mz], [0, 5.0, mz], 0.075, 0.05, 'wood', 0x9c7650, { seg: 8 }); K.rod([0, 1.6, mz + 0.05], [0, 3.2, mz + 2.7], 0.05, 0.035, 'wood', 0x9c7650, { seg: 7 }); K.rod([0, 4.6, mz], [0, 3.2, mz + 2.7], 0.012, 0.012, 'plain', 0x2b2b2b, { seg: 3 });
  for (const e of [[-1.3, 1.1, mz - 0.9], [1.3, 1.1, mz - 0.9], [0, 1.6, 4.0]]) K.rod([0, 4.75, mz], e, 0.012, 0.012, 'plain', 0x2b2b2b, { seg: 3 }); K.rod([0.6, y0 + h, z0 - 0.7], [0.6, 4.7, z0 - 0.75], 0.016, 0.008, 'plain', 0xe9e9e9, { seg: 4 }); K.box(0.16, 0.2, 0.16, 0, 5.05, mz, 'plain', 0xfff1c0);
  // reling na dziobie, winda, skrzynki, zwój liny, sieć, odbijacze z opon
  for (const s of [-1, 1]) { const p = [[1.42, 1.18, 1.4], [1.18, 1.32, 2.4], [0.72, 1.5, 3.4], [0, 1.62, 4.25]]; p.forEach((q, i) => { K.rod([s * q[0], q[1] - 0.12, q[2]], [s * q[0], q[1] + 0.5, q[2]], 0.022, 0.022, 'plain', STEEL, { seg: 5 }); if (i) for (const u of [0.25, 0.5]) K.rod([s * p[i - 1][0], p[i - 1][1] + u, p[i - 1][2]], [s * q[0], q[1] + u, q[2]], 0.018, 0.018, 'plain', STEEL, { seg: 5 }); }); for (const z of [-2.6, -0.6, 1.2]) ring(K, s * 1.53, 0.68, z, 0.24, 0.085, 'plain', 0x1e1f21, false, 12); }
  K.rod([-0.45, 0.95, 1.7], [0.45, 0.95, 1.7], 0.17, 0.17, 'plain', 0x54606a, { seg: 10, cap: 2, disc: 'plain' }); for (const s of [-1, 1]) K.box(0.1, 0.5, 0.4, s * 0.5, 0.86, 1.7, 'plain', IRON);
  for (const [x, z, y, c] of [[0.75, 0.1, 0, 0x2f6d9c], [0.75, 0.1, 0.27, 0xd9702a], [-0.8, 0.5, 0, 0x2f6d9c]]) { K.box(0.7, 0.24, 0.45, x, y0 + 0.13 + y, z, 'plain', c, { skip: 't' }); K.box(0.62, 0.02, 0.38, x, y0 + 0.2 + y, z, 'gravel', 0x9fb1bd, { skip: 'b' }); }
  for (let k = 0; k < 3; k++) ring(K, -0.55, y0 + 0.05 + k * 0.08, 2.5, 0.27 - k * 0.02, 0.042, 'straw', 0xd9c49a, true, 12);
  K.lathe([[0.62, y0], [0.55, y0 + 0.2], [0.3, y0 + 0.4], [0, y0 + 0.44]], 'canvas', 0x2f7d6a, { seg: 12, wob: (t, i) => 0.14 * Math.sin(t * 3 + i) + 0.08 * Math.sin(t * 5) }); 
  return K.mesh();
}
function rowboat(K) { // łódka dnem do góry na legarach
  for (const z of [-1.3, 1.3]) K.box(1.7, 0.18, 0.2, 0, 0.09, z, 'wood', BEAM, { skip: 'b' });
  const M0 = K.M.clone(), N0 = K.N.clone(), T = new Kit().at(0, 0.18, 0, 0, 0, PI); K.M.multiply(T.M); K.N.setFromMatrix4(K.M);
  hull(K, { L: 4.4, B: 0.82, keel: -0.72, sheer: 0, rise: 0.02, cols: [0x25679c, 0x2a72ac, 0x2a72ac, WHITE], rim: 0.035, rimCol: 0x9a744c });
  K.box(0.07, 0.1, 3.7, 0, -0.76, -0.25, 'wood', 0xe9e4d6); for (const s of [-1, 1]) K.box(0.04, 0.05, 3.0, s * 0.4, -0.62, -0.4, 'wood', 0xe9e4d6, { rot: [0, 0, s * 0.3] }); K.M = M0; K.N = N0;
  for (const s of [0, 1]) { K.rod([1.05 + s * 0.16, 0.05, -1.3 + s * 0.2], [1.1 + s * 0.16, 0.05, 0.7 + s * 0.2], 0.026, 0.026, 'wood', 0xb8925f, { seg: 6 }); K.box(0.17, 0.03, 0.55, 1.105 + s * 0.16, 0.05, 0.95 + s * 0.2, 'wood', 0xb8925f); }
}
function silo(K, h) {
  const r = 3, top = h - 1, N = 7; K.lathe([[r + 0.35, -1.2], [r + 0.35, 0.35], [r + 0.35, 0.35], [r, 0.4]], 'gravel', 0xa7a49c, { seg: 28, ru: 7 });
  for (let k = 0; k < N; k++) { const y0 = 0.35 + (top - 0.35) * k / N, y1 = 0.35 + (top - 0.35) * (k + 1) / N; K.lathe([[r, y0], [r, y1]], 'metal', k % 2 ? 0xc3cacf : 0xb7bfc6, { seg: 28, ru: 4 }); K.lathe([[r, y1 - 0.09], [r + 0.05, y1 - 0.05], [r + 0.05, y1 + 0.05], [r, y1 + 0.09]], 'plain', 0x9ba3aa, { seg: 28, ru: 4 }); }
  K.lathe([[r + 0.12, top - 0.05], [r + 0.12, top + 0.05], [r * 0.72, top + 0.95], [r * 0.38, top + 1.55], [0.42, top + 1.85], [0.42, top + 1.85], [0.42, top + 2.1], [0.5, top + 2.12], [0, top + 2.3]], 'metal', 0xaab2b9, { seg: 28, ru: 4 });
  // drabina z koszem, właz, rura zasypowa
  const Lz = r + 0.22; for (const s of [-0.22, 0.22]) K.rod([s, 0.4, Lz], [s, top + 0.3, Lz], 0.028, 0.028, 'plain', 0xd9a92b, { seg: 5 }); for (let y = 0.7; y < top + 0.2; y += 0.34) K.rod([-0.22, y, Lz], [0.22, y, Lz], 0.017, 0.017, 'plain', 0xd9a92b, { seg: 4 });
  for (let y = 3; y < top; y += 1.5) for (let k = 0; k < 6; k++) { const P = (q) => [Math.cos(q) * 0.42, y, Lz + 0.02 + Math.sin(q) * 0.62]; K.rod(P(k * PI / 6), P((k + 1) * PI / 6), 0.016, 0.016, 'plain', 0xd9a92b, { seg: 3 }); } for (const a of [0.8, PI / 2, PI - 0.8]) K.rod([Math.cos(a) * 0.42, 3, Lz + 0.02 + Math.sin(a) * 0.62], [Math.cos(a) * 0.42, top - 0.5, Lz + 0.02 + Math.sin(a) * 0.62], 0.014, 0.014, 'plain', 0xd9a92b, { seg: 3 });
  K.box(0.12, 1.1, 0.9, -r - 0.02, 1.2, 0, 'plain', 0x7e868d); K.rod([-r - 0.25, 0.4, 1.2], [-r - 0.25, top + 0.2, 1.2], 0.12, 0.12, 'plain', 0x8d959c, { seg: 8 }); K.rod([-r - 0.25, top + 0.2, 1.2], [-0.35, top + 1.95, 0.1], 0.12, 0.12, 'plain', 0x8d959c, { seg: 8 });
}
function lighthouse(K, h) {
  const r = (y) => 3.2 - 1.5 * y / h, n = 6;
  for (let k = 0; k < n; k++) { const a = h * k / n, b = h * (k + 1) / n; K.lathe([[r(a), a], [r((a + b) / 2), (a + b) / 2], [r(b), b]], 'plain', k % 2 ? 0xc93a2e : 0xf4f2ec, { seg: 28, ru: 4 }); if (k) K.lathe([[r(a), a - 0.1], [r(a) + 0.06, a - 0.06], [r(a) + 0.06, a + 0.06], [r(a), a + 0.1]], 'plain', 0xe2dfd6, { seg: 28, ru: 4 }); }
  // galeria na wspornikach, laterna z szybami, kopuła, piorunochron (balustrada: lightyard.js, promień 2,2)
  K.lathe([[1.7, h - 0.75], [2.1, h - 0.1], [2.38, h], [2.38, h], [2.38, h + 0.4], [2.38, h + 0.4], [1.5, h + 0.4]], 'plain', 0x2f343a, { seg: 28, ru: 4 }); for (let k = 0; k < 10; k++) { const a = k * PI / 5; K.rod([Math.cos(a) * 1.72, h - 1.3, Math.sin(a) * 1.72], [Math.cos(a) * 2.25, h - 0.05, Math.sin(a) * 2.25], 0.06, 0.06, 'plain', 0x2f343a, { seg: 5 }); }
  K.lathe([[1.45, h + 0.4], [1.45, h + 0.95], [1.45, h + 0.95], [1.38, h + 0.95]], 'plain', 0xc93a2e, { seg: 12 }); K.lathe([[1.36, h + 0.95], [1.36, h + 2.55]], 'plain', 0xcfe0e4, { seg: 12, ru: 4 }); K.lathe([[0.5, h + 1.0], [0.62, h + 1.7], [0.5, h + 2.4]], 'plain', 0xffeeb0, { seg: 12 });
  for (let k = 0; k < 12; k++) { const a = k * PI / 6; K.rod([Math.cos(a) * 1.4, h + 0.9, Math.sin(a) * 1.4], [Math.cos(a) * 1.4, h + 2.6, Math.sin(a) * 1.4], 0.045, 0.045, 'plain', 0x2f343a, { seg: 5 }); } ring(K, 0, h + 1.75, 0, 1.4, 0.035, 'plain', 0x2f343a, true, 12);
  K.lathe([[1.75, h + 2.5], [1.8, h + 2.62], [1.45, h + 3.15], [0.85, h + 3.65], [0.22, h + 3.95], [0.22, h + 3.95], [0.26, h + 4.15], [0, h + 4.35]], 'plain', 0xb8342a, { seg: 20, ru: 4 }); K.rod([0, h + 4.3, 0], [0, h + 5.4, 0], 0.03, 0.012, 'plain', IRON, { seg: 5 });
}
function windmill(K, h) { // wieża i gondola; wirnik (kręci się) – windRotor()
  K.lathe([[1.3, -0.4], [1.3, 0.25], [1.3, 0.25], [0.62, 0.3]], 'gravel', 0xaeaba3, { seg: 18, ru: 4 }); const n = 4; for (let k = 0; k < n; k++) { const f = (q) => 0.58 - 0.26 * q / n; K.lathe([[f(k), h * k / n], [f(k + 1), h * (k + 1) / n]], 'plain', 0xe9ebec, { seg: 18, ru: 2 }); K.lathe([[f(k), h * k / n], [f(k) + 0.035, h * k / n + 0.03], [f(k), h * k / n + 0.09]], 'plain', 0xb9bec2, { seg: 18 }); }
  K.box(0.42, 1.5, 0.08, 0, 1.15, 0.57, 'plain', 0x8d959c); const M = K.M.clone(), N = K.N.clone(), T = new Kit().at(0, h, -1.25, PI / 2); K.M.multiply(T.M); K.N.setFromMatrix4(K.M); K.lathe([[0, 0], [0.42, 0.05], [0.58, 0.35], [0.62, 1.2], [0.5, 2.15], [0.5, 2.15], [0, 2.15]], 'plain', 0xeceeef, { seg: 16, ru: 2 }); K.M = M; K.N = N; K.rod([0, h + 0.55, -0.7], [0, h + 1.2, -0.75], 0.02, 0.02, 'plain', IRON, { seg: 4 }); K.box(0.12, 0.12, 0.12, 0, h + 0.66, -0.2, 'plain', RED);
}
export function windRotor() { // trzy skręcone łopaty z czerwonymi końcami i piasta
  const K = new Kit(); K.M.makeRotationX(PI / 2); K.N.setFromMatrix4(K.M); K.lathe([[0.42, -0.35], [0.42, 0.15], [0.3, 0.45], [0, 0.6]], 'plain', 0xdfe2e4, { seg: 14 });
  for (let b = 0; b < 3; b++) { K.at(0, 0, 0, 0, 0, b * PI * 2 / 3); const n = 8, S = (i) => { const t = i / n, y = 0.3 + t * 6.2, c = t < 0.12 ? 0.2 + t * 1.6 : 0.42 * (1 - (t - 0.12) * 0.86) , a = 0.55 * (1 - t), th = 0.1 * (1 - t) + 0.015, f = (u, v) => [u * Math.cos(a) - v * Math.sin(a), y, u * Math.sin(a) + v * Math.cos(a)]; return [f(-c * 0.35, 0), f(0, th), f(c * 0.95, 0), f(0, -th)]; };
    for (let i = 0; i < n; i++) { const A = S(i), B = S(i + 1), col = i === n - 1 ? RED : 0xf1f3f3; for (let k = 0; k < 4; k++) { const q = (k + 1) % 4; K.quad(A[k], A[q], B[q], B[k], [[0, i / n], [0.3, i / n], [0.3, (i + 1) / n], [0, (i + 1) / n]], 'plain', col); } } }
  const m = K.mesh(); m.material = m.material.clone(); m.material.side = 2; return m;
}
function chimney(K, h) {
  const r = (y) => 1.3 - 0.4 * y / h, n = Math.max(4, Math.round(h / 3)), T = h - 2.4; for (let k = 0; k < n; k++) { const a = T * k / n, b = T * (k + 1) / n; K.lathe([[r(a), a], [r(b), b]], 'brick', 0xa8584a, { seg: 16, ru: 2 }); } for (const y of [T * 0.55, T * 0.78, T - 0.1]) K.lathe([[r(y), y - 0.07], [r(y) + 0.04, y - 0.06], [r(y) + 0.04, y + 0.06], [r(y), y + 0.07]], 'plain', IRON, { seg: 16 });
  K.lathe([[r(T), T], [r(h - 1), h - 1]], 'brick', 0xf0ede6, { seg: 16, ru: 2 }); K.lathe([[r(h - 1), h - 1], [r(h - 0.4), h - 0.4], [r(h) + 0.18, h - 0.28], [r(h) + 0.18, h - 0.28], [r(h) + 0.18, h], [r(h) + 0.18, h], [r(h) - 0.16, h], [r(h) - 0.16, h], [r(h) - 0.2, h - 1.1]], 'brick', 0xb23a30, { seg: 16, ru: 2 }); K.lathe([[0.75, h - 1], [0, h - 1]], 'plain', 0x0f0d0c, { seg: 16 });
  for (const s of [-0.2, 0.2]) K.rod([s, h * 0.35, r(h * 0.35) + 0.12], [s, h - 0.5, r(h - 0.5) + 0.12], 0.022, 0.022, 'plain', IRON, { seg: 3 }); for (let y = h * 0.35; y < h - 0.5; y += 0.45) K.rod([-0.2, y, r(y) + 0.12], [0.2, y, r(y) + 0.12], 0.015, 0.015, 'plain', IRON, { seg: 3 });
}
// belka / deska z fakturą między punktami na płaszczyźnie XZ i słup
const post = (K, x, z, y0, y1, r = 0.15) => { K.rod([x, y0, z], [x, y1, z], r * 1.08, r, 'bark', 0x8d7254, { seg: 8, ru: 1, cap: 1 }); };
function pier(K, p, hAt) {
  const L = pierLayout(p), W2 = p.w / 2, hd = p.head, [a, b] = L.walk, top = 0.12;
  const plank = (w, d, x, y, z, along) => K.box(w, top, d, x, y - top / 2, z, 'wood', wood(), { rot: [R(-0.006, 0.006), R(-0.008, 0.008), 0], sv: 0.9, su: 3.2 });
  for (let z = a, n = Math.ceil((b - a) / 0.3), s = (b - a) / n, i = 0; i < n; i++, z += s) { const e = R(-0.05, 0.07); plank(p.w + e, s - 0.022, p.x + R(-0.03, 0.03), L.deckY(z + s / 2) + R(-0.008, 0.004), z + s / 2); }
  for (let n = Math.ceil((hd.x1 - hd.x0) / 0.3), s = (hd.x1 - hd.x0) / n, i = 0; i < n; i++) plank(s - 0.022, hd.d + R(-0.05, 0.07), hd.x0 + (i + 0.5) * s, p.y + R(-0.008, 0.004), hd.z + R(-0.03, 0.03));
  // legary i poprzeczki pod deskami
  for (const s of [-1, 0, 1]) K.rod([p.x + s * (W2 - 0.25), L.deckY(a) - 0.25, a], [p.x + s * (W2 - 0.25), L.deckY(b) - 0.25, b], 0.13, 0.13, 'wood', BEAM, { seg: 4, cap: 2, disc: 'wood' }); for (const s of [-1, 0, 1]) K.rod([hd.x0 + 0.05, p.y - 0.25, hd.z + s * (hd.d / 2 - 0.25)], [hd.x1 - 0.05, p.y - 0.25, hd.z + s * (hd.d / 2 - 0.25)], 0.13, 0.13, 'wood', BEAM, { seg: 4, cap: 2, disc: 'wood' });
  for (const q of L.posts) { const base = Math.max(-5, Math.min(q.y - 0.6, hAt(q.x, q.z) - 0.5)); post(K, q.x, q.z, base, q.y + POST_H, 0.15); }
  for (let i = 0; i < L.posts.length; i++) for (let j = i + 1; j < L.posts.length; j++) { const A = L.posts[i], B = L.posts[j]; if (Math.abs(A.z - B.z) < 0.01 && Math.abs(Math.abs(A.x - B.x) - p.w - 0.2) < 0.01 && A.z > a && A.z < b) K.box(Math.abs(A.x - B.x), 0.2, 0.12, p.x, A.y - 0.42, A.z, 'wood', BEAM); } // poprzeczki kładki
  for (const r of L.rails) { const l = r.x1 - r.x0, x = (r.x0 + r.x1) / 2; K.box(l + 0.1, 0.07, 0.2, x, r.y + RAIL_H, r.z, 'wood', WOOD[2]); K.box(l, 0.14, 0.05, x, r.y + 0.5, r.z - 0.02, 'wood', WOOD[0]); }
  for (const q of L.bollards) { K.at(K.ox + q.x, K.oy + q.y, K.oz + q.z); K.lathe([[0.27, 0], [0.27, 0.05], [0.27, 0.05], [0.15, 0.09], [0.14, 0.36], [0.23, 0.44], [0.23, 0.54], [0.12, 0.6], [0, 0.61]], 'plain', 0x34383d, { seg: 12 }); for (let k = 0; k < 3; k++) ring(K, 0, 0.14 + k * 0.07, 0, 0.18, 0.035, 'straw', 0xd6c39d, true, 10); K.at(K.ox, K.oy, K.oz); }
}
function hangar(K, p) { // stary hangar: rama, ściany z desek (część wybita), dach z blachy z dziurami; otwarty od -z
  const { w, d, h } = p, x0 = -w / 2, z1 = d / 2, hp = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); }, o = { sv: 0.9, su: 3.2 }; let k = 0;
  for (const x of [x0, 0, -x0]) for (let z = -d / 2; z <= d / 2 + 0.01; z += d / 4) if (x !== 0 || Math.abs(z) > d / 2 - 0.01) K.box(0.35, h, 0.35, x, h / 2, z, 'wood', BEAM, o);
  for (const x of [x0, -x0]) for (let z = -d / 2; z < d / 2 - 0.1; z += d / 4) K.box(0.14, 0.18, d / 4, x + (x < 0 ? 0.15 : -0.15), h * 0.55, z + d / 8, 'wood', BEAM, o);
  const plank = (cx, cz, X, i) => { const r = hp(cx + i, cz - i); if (r < 0.14) return; const len = r < 0.3 ? h * (0.35 + r) : h, tl = r > 0.9 ? (r - 0.9) * 2.2 : R(-0.006, 0.006); K.box(X ? 0.48 : 0.06, len, X ? 0.06 : 0.48, cx, len / 2, cz, 'wood', wood(), { ...o, rot: X ? [0, 0, tl] : [tl, 0, 0] }); };
  for (let z = -d / 2 + 0.25; z < d / 2; z += 0.5) { plank(x0, z, false, k++); plank(-x0, z, false, k++); } for (let x = x0 + 0.25; x < -x0; x += 0.5) plank(x, z1, true, k++); for (let x = x0 + 0.25; x < -x0; x += 0.5) { const r = hp(x, 9); if (r > 0.25) K.box(0.48, 1.4 * r, 0.06, x, h - 0.7 * r, -d / 2, 'wood', wood(), o); }
  for (const z of [-d / 2, d / 2]) K.box(w + 0.3, 0.3, 0.3, 0, h, z, 'wood', BEAM, o);
  const pitch = 0.5, half = w / 2 + 0.6, sl = half / Math.cos(pitch); for (const s of [-1, 1]) for (let z = -d / 2 - 0.4; z < d / 2 + 0.4; z += 1.2) { if (hp(s * 3 + z, 4) < 0.1) continue; K.box(1.24, 0.05, sl, s * half / 2, h + Math.tan(pitch) * half / 2 + 0.12, z + 0.6, 'metal', [0x7d8894, 0x8f8478, 0x6e7985][Math.floor(hp(z, s) * 3)], { rot: [0, s * PI / 2, 0], su: 1.24, sv: sl }, 0); }
  K.box(0.5, 0.12, d + 0.8, 0, h + Math.tan(pitch) * half + 0.15, 0, 'metal', 0x6b7681); for (const zz of [-d / 2, d / 2]) for (let x = x0 + 0.25; x < -x0; x += 0.5) { const t = Math.tan(pitch) * (w / 2 - Math.abs(x)); if (t < 0.2 || hp(x, zz) < 0.12) continue; K.box(0.48, t, 0.06, x, h + t / 2, zz, 'wood', wood(), o); }
  crate(K, 1.2, 0.1, x0 + 1.2, 0, d / 2 - 1.4); crate(K, 1, -0.15, x0 + 1.3, 1.2, d / 2 - 1.4);
}
const NEAR = { // drobne rzeczy (znikają dalej niż propDist) i duże (widoczne z daleka)
  bale: (K) => { K.at(K.ox, K.oy + 0.75, K.oz, 0, K.ry); bale(K, 0.78, 1.25); K.at(K.ox, K.oy, K.oz); K.litter(16, 0.7, 1.35); },
  baleStack: (K) => { for (let l = 0; l < 3; l++) for (let k = 0; k < 4 - l; k++) for (const zz of [-0.68, 0.68]) strawBlock(K, 1.17, 0.55, 1.3, (k - (3 - l) / 2) * 1.21 + R(-0.03, 0.03), 0.275 + l * 0.55, zz + R(-0.04, 0.04), R(-0.05, 0.05)); K.litter(60, 0.85, 1.35, null, 2.7, 1.6); },
  crate: (K, p) => crate(K, p.s, (p.x * 7.3) % 0.6), barrel, gravelPile: (K, p) => gravel(K, p.s), tent, campfire,
  portChimney: (K) => { K.box(0.8, 1.8, 0.8, 0, 0.9, 0, 'brick', 0xa86a58, { su: 1.6, sv: 1.6 }); K.box(1.0, 0.16, 1.0, 0, 1.86, 0, 'gravel', 0xa9a59b); K.lathe([[0.2, 1.94], [0.17, 2.3], [0.17, 2.3], [0.12, 2.3], [0.12, 2.3], [0.12, 2.0]], 'plain', 0xb5654a, { seg: 10 }); },
  portLamp: (K) => { post(K, 0, 0, -0.3, 3.4, 0.11); K.rod([0, 3.2, 0], [0.8, 3.3, 0], 0.05, 0.045, 'wood', BEAM, { seg: 6, cap: 2 }); K.rod([0, 2.7, 0], [0.5, 3.24, 0], 0.035, 0.035, 'wood', BEAM, { seg: 5 }); const x = 0.72; K.rod([x, 3.28, 0], [x, 3.12, 0], 0.012, 0.012, 'plain', IRON, { seg: 4 }); K.at(K.ox + x, K.oy, K.oz); K.lathe([[0.1, 2.7], [0.15, 2.72], [0.15, 2.76], [0.15, 2.76], [0.1, 2.76]], 'plain', IRON, { seg: 8 }); K.lathe([[0.1, 2.76], [0.115, 2.9], [0.1, 3.02]], 'plain', 0xffe2a0, { seg: 8 }); K.lathe([[0.19, 3.0], [0.19, 3.02], [0.06, 3.13], [0, 3.14]], 'plain', IRON, { seg: 8 }); for (let k = 0; k < 4; k++) { const a = k * PI / 2; K.rod([Math.cos(a) * 0.125, 2.74, Math.sin(a) * 0.125], [Math.cos(a) * 0.125, 3.02, Math.sin(a) * 0.125], 0.009, 0.009, 'plain', IRON, { seg: 3 }); } K.at(K.ox, K.oy, K.oz); },
  portFence: (K, p) => { for (let k = 0; k < p.pts.length - 1; k++) { const [ax, az] = p.pts[k], [bx, bz] = p.pts[k + 1], l = Math.hypot(bx - ax, bz - az), n = Math.ceil(l / 1.8); for (let q = 0; q <= n; q++) post(K, ax + (bx - ax) * q / n, az + (bz - az) * q / n, p.y - 0.3, p.y + 1.1, 0.075); for (const yy of [0.45, 0.9]) K.box(l, 0.12, 0.045, (ax + bx) / 2, p.y + yy, (az + bz) / 2, 'wood', wood(), { rot: [0, Math.atan2(-(bz - az), bx - ax), 0], sv: 0.9 }); } },
  netRack: (K) => { for (const s of [-2, 2]) post(K, s, 0, -0.3, 2.6, 0.1); K.rod([-2.2, 2.5, 0], [2.2, 2.5, 0], 0.07, 0.07, 'bark', 0x8d7254, { seg: 7, cap: 2 }); for (let k = 0; k < 9; k++) { const x = -1.75 + k * 0.44; K.rod([x - 0.07, 2.38, 0], [x + 0.07, 2.38, 0], 0.045, 0.045, 'plain', 0xd9702a, { seg: 7, cap: 2, disc: 'plain' }); } },
  rowboat,
};
const FAR = { silo: (K, p) => silo(K, p.h), windmill: (K, p) => windmill(K, p.h), lighthouse: (K, p) => lighthouse(K, p.h), chimney: (K, p) => chimney(K, p.h), hangar, pier,
  boardwalk: (K, p) => { K.box(0.7, 0.12, 1.8, -p.w / 2 - 0.35, 0.2, 0, 'wood', WOOD[0]); for (const z of [-0.75, 0.75]) K.box(0.6, 0.6, 0.12, -p.w / 2 - 0.35, -0.15, z, 'wood', BEAM); for (let n = Math.round(p.w / 0.3), s = p.w / n, i = 0; i < n; i++) K.box(s - 0.022, 0.1, p.d + R(-0.06, 0.08), -p.w / 2 + (i + 0.5) * s, 0.68 + R(-0.008, 0.004), R(-0.03, 0.03), 'wood', wood(), { sv: 0.9, su: 3.2 }); for (const s of [-1, 1]) { K.box(p.w - 0.1, 0.18, 0.14, 0, 0.53, s * (p.d / 2 - 0.3), 'wood', BEAM); for (let x = -p.w / 2 + 1; x < p.w / 2; x += 4) post(K, x, s * (p.d / 2 - 0.2), -1.7, 0.62, 0.13); } },
  billboard: (K) => { for (const x of [-2.6, 2.6]) { K.box(0.8, 0.4, 0.8, x, 0.1, 0, 'gravel', 0xb4b1a9, { skip: 'b' }); K.rod([x, 0.2, 0], [x, 8.2, 0], 0.17, 0.14, 'plain', 0x7a828a, { seg: 10 }); K.rod([x, 0.3, -0.05], [-x, 4.7, -0.05], 0.035, 0.035, 'plain', 0x7a828a, { seg: 5 }); }
    K.box(8.5, 3.7, 0.24, 0, 6.6, 0, 'plain', 0x2a3037); for (const s of [-1, 1]) { K.box(8.6, 0.14, 0.4, 0, 6.6 + s * 1.82, 0, 'plain', 0x4a525a); K.box(0.14, 3.7, 0.4, s * 4.23, 6.6, 0, 'plain', 0x4a525a); K.box(8.2, 0.06, 0.6, 0, 4.6, s * 0.55, 'metal', 0x8d959c); K.rod([-4, 5.4, s * 0.83], [4, 5.4, s * 0.83], 0.02, 0.02, 'plain', 0xd9a92b, { seg: 4 }); for (const x of [-4, -1.35, 1.35, 4]) { K.rod([x, 4.6, s * 0.83], [x, 5.4, s * 0.83], 0.02, 0.02, 'plain', 0xd9a92b, { seg: 4 }); K.rod([x * 0.75, 8.45, s * 0.2], [x * 0.75, 8.7, s * 1.0], 0.025, 0.025, 'plain', 0x4a525a, { seg: 4 }); K.box(0.42, 0.1, 0.22, x * 0.75, 8.68, s * 1.05, 'plain', 0x23282d, { cols: { b: 0xfff4d0 } }); } } },
  powerline: (K, p) => { for (let i = 0; i < p.pts.length; i++) { const a = p.pts[i]; if (!a) continue; const b = p.pts[i + 1], dx = b ? b[0] - a[0] : 1, dz = b ? b[2] - a[2] : 0; K.at(a[0], a[1], a[2], 0, Math.atan2(dx, dz) + PI / 2); K.rod([0, -0.4, 0], [0, 10, 0], 0.21, 0.14, 'bark', 0x9a7d5e, { seg: 8, ru: 1, cap: 1 }); K.box(3.2, 0.16, 0.13, 0, 9.35, 0.12, 'wood', 0x84694c); for (const s of [-1, 1]) K.rod([0, 8.6, 0.12], [s * 0.85, 9.32, 0.12], 0.03, 0.03, 'plain', 0x6b7278, { seg: 4 }); for (const o of [-1.4, 0, 1.4]) K.rod([o, 9.42, o ? 0.12 : 0], [o, o ? 9.58 : 10.05, o ? 0.12 : 0], 0.06, 0.035, 'plain', 0x7c4a34, { seg: 6, cap: 1, disc: 'plain' }); } K.at(); } };
const WORLD = new Set(['pier', 'portFence', 'powerline']); // podają współrzędne mapy, nie własne

export function buildSimpleProps(root, map) {
  const near = new Kit(), far = new Kit();
  map.props.forEach((p, i) => {
    const kind = p.type === 'lightYard' ? p.kind : p.type, fn = NEAR[kind] || FAR[kind]; if (!fn) return;
    const K = NEAR[kind] ? near : far; reseed(1000 + i * 37); if (WORLD.has(kind)) { K.ox = K.oy = K.oz = 0; K.at(); } else { K.ox = p.x; K.oy = p.y; K.oz = p.z; K.ry = p.rot || 0; K.at(p.x, p.y, p.z, 0, K.ry); }
    fn(K, p, (x, z) => heightAt(map, x, z, -2));
  });
  // bele na przyczepie ciągnika (farm.js)
  for (const p of map.props) if (p.type === 'tractor') for (const z of [-3.6, -5.0]) { reseed(90 - z * 10); const c = Math.cos(p.rot || 0), s = Math.sin(p.rot || 0); near.at(p.x + z * s, p.y + 1.76, p.z + z * c, 0, p.rot || 0); bale(near, 0.68, 1.5); }
  const a = near.mesh(), b = far.mesh(); a.userData.cull = 'prop'; root.add(a, b);
}
