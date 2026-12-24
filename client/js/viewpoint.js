// v46: parking i punkt widokowy na wulkanie (rozmieszczenie i kolizje: shared/viewpoint.js) – nowa nawierzchnia z oznakowaniem,
// stanowisko zrzutu dla wywrotki z progiem i reflektorami, taras z barierką, lunety, ławki, wiata, budka z oscypkami.
import * as THREE from 'three';
import { shrub, blossom } from './shrubs.js';
import { VIEW_PROPS, VIEW_FLAT, BAYS, TERRACE, DUMP, dumpSpot } from '/shared/viewpoint.js';
import { box, cyl, mat, bake } from './models.js';
import { Geo, WHITE as W1 } from './geo.js';
import { lam, worldNoise } from './materials.js';
import * as TX from './textures.js';

const WOOD = 0x8a5a34, WOOD2 = 0x6b4226, DARK = 0x2b3036, STEEL = 0x9aa2aa, WHITE = 0xf2f2ee, RED = 0xc8281e, CONC = 0xb4b0a6, YEL = 0xf2b51d;
const rot = (m, x = 0, y = 0, z = 0) => { m.rotation.set(x, y, z); return m; };
const pos = (m, x, y, z) => { m.position.set(x, y, z); return m; };
const ball = (r, c, x, y, z, k = 1) => pos(new THREE.Mesh(new THREE.IcosahedronGeometry(r, k), mat(c)), x, y, z);
const range = (n) => Array.from({ length: n }, (_, i) => i);
// lokalnie: długość wzdłuż X, przód w stronę +Z
const M = {
  rail: (L) => [...range(Math.round(L / 2.12) + 1).map((i) => box(0.09, 1.15, 0.09, DARK, -L / 2 + i * L / Math.round(L / 2.12), 0.575, 0)), box(L, 0.07, 0.14, WOOD, 0, 1.16, 0), ...[0.25, 0.48, 0.71, 0.94].map((y) => box(L, 0.025, 0.025, STEEL, 0, y, 0)), box(L, 0.16, 0.34, CONC, 0, 0.08, 0)],
  guard: (L) => [...range(6).map((i) => box(0.1, 0.8, 0.12, STEEL, -L / 2 + 0.2 + i * (L - 0.4) / 5, 0.4, 0)), box(L, 0.3, 0.07, 0xc3c9ce, 0, 0.62, 0.1), box(L, 0.05, 0.11, STEEL, 0, 0.62, 0.13), ...range(5).map((i) => box(0.12, 0.08, 0.02, i % 2 ? RED : YEL, -L / 2 + 1.2 + i * 2, 0.7, 0.2))],
  kiosk: () => [box(4.2, 0.2, 3.2, 0x8f8b82, 0, 0.1, 0), ...range(9).map((i) => rot(cyl(0.13, 0.13, 4, i % 2 ? WOOD : 0x7d4f2c, 0, 0.32 + i * 0.25, -1.3, 7), 0, 0, Math.PI / 2)), ...[-1.85, 1.85].flatMap((x) => range(9).map((i) => rot(cyl(0.13, 0.13, 2.7, i % 2 ? WOOD : 0x7d4f2c, x, 0.32 + i * 0.25, 0, 7), Math.PI / 2))),
    ...range(4).map((i) => rot(cyl(0.13, 0.13, 4, i % 2 ? WOOD : 0x7d4f2c, 0, 0.32 + i * 0.25, 1.3, 7), 0, 0, Math.PI / 2)), box(3.7, 0.08, 0.7, 0xb98a5a, 0, 1.3, 1.45), box(3.5, 1.2, 0.05, 0x2a1a10, 0, 1.9, -1.1),
    ...range(7).map((i) => rot(cyl(0.07, 0.07, 0.24, 0xe2a94e, -1.4 + i * 0.36, 1.42, 1.5, 8), Math.PI / 2)), box(0.4, 0.45, 0.35, STEEL, 1.35, 1.56, 1.3), ...[-1.7, 1.7].map((x) => box(0.16, 1.4, 0.16, WOOD2, x, 1.9, 1.3)),
    ...[-1, 1].flatMap((s) => [rot(box(4.9, 0.12, 2.75, 0x4d3423, 0, 3.35, s * 0.98), s * 0.86), ...range(6).map((i) => rot(box(4.92, 0.03, 0.06, 0x3a2618, 0, 3.42 - (i - 2.5) * 0.3 , s * (0.98 + (i - 2.5) * 0.26)), s * 0.86))]), ...[-2.0, 2.0].flatMap((x) => range(5).map((i) => box(0.1, 0.42, 2.2 - i * 0.44, 0x9a6a3e, x, 2.6 + i * 0.36, 0))), rot(box(0.14, 0.7, 0.14, WOOD2, -2.4, 4.4, 0), 0, 0, 0.3), rot(box(0.14, 0.7, 0.14, WOOD2, 2.4, 4.4, 0), 0, 0, -0.3)],
  shelter: () => [...[-1, 1].map((s) => rot(box(4.8, 0.1, 2.35, 0x5a3b26, 0, 3.0, s * 1.05), s * 0.42)), box(4.8, 0.14, 0.2, WOOD2, 0, 3.48, 0), ...[-1.5, 1.5].map((z) => box(4.3, 0.15, 0.13, WOOD2, 0, 2.6, z)), ...[-1.9, 1.9].map((x) => box(0.13, 0.15, 3.2, WOOD2, x, 2.68, 0))],
  roofPost: () => [box(0.18, 2.6, 0.18, WOOD, 0, 1.3, 0), box(0.3, 0.2, 0.3, CONC, 0, 0.1, 0)],
  table: () => [box(1.9, 0.07, 0.8, WOOD, 0, 0.76, 0), ...[-0.68, 0.68].map((z) => box(1.9, 0.06, 0.28, WOOD, 0, 0.46, z)), ...[-0.7, 0.7].flatMap((x) => [box(0.09, 0.74, 0.09, DARK, x, 0.37, 0), box(0.09, 0.07, 1.5, DARK, x, 0.4, 0)]), cyl(0.2, 0.2, 0.02, WHITE, 0.4, 0.81, 0.1, 12), cyl(0.05, 0.05, 0.2, 0x2f8f4e, -0.3, 0.9, 0.1, 8)],
  bench: () => [...[-0.16, 0.02, 0.2].map((z) => box(1.9, 0.05, 0.15, WOOD, 0, 0.46, z)), ...[0.66, 0.84].map((y) => box(1.9, 0.13, 0.04, WOOD, 0, y, -0.26)), ...[-0.75, 0.75].map((x) => box(0.07, 0.9, 0.48, DARK, x, 0.45, -0.04))],
  scope: () => [cyl(0.22, 0.28, 0.12, DARK, 0, 0.06, 0, 12), cyl(0.06, 0.08, 1.15, STEEL, 0, 0.6, 0, 8), box(0.26, 0.2, 0.2, 0x1f5f78, 0, 1.26, -0.06), rot(cyl(0.13, 0.1, 0.62, 0x1f5f78, 0, 1.36, 0.12, 12), Math.PI / 2 - 0.08), rot(cyl(0.115, 0.115, 0.03, 0x9fc6d6, 0, 1.385, 0.44, 12), Math.PI / 2 - 0.08), box(0.1, 0.14, 0.03, YEL, 0, 1.05, 0.08)],
  board: () => [...[-1.25, 1.25].map((x) => box(0.14, 2.3, 0.14, WOOD, x, 1.15, 0)), box(2.4, 1.35, 0.08, WOOD2, 0, 1.45, 0), ...[-1, 1].map((s) => rot(box(3.0, 0.07, 0.42, 0x5a3b26, 0, 2.36, s * 0.17), s * 0.5))],
  flag: () => [cyl(0.32, 0.4, 0.25, CONC, 0, 0.12, 0, 10), cyl(0.04, 0.07, 8, WHITE, 0, 4, 0, 8), ball(0.1, 0xd9b13b, 0, 8.05, 0), rot(box(1.8, 0.56, 0.03, WHITE, 0.93, 7.55, 0), 0, 0.08), rot(box(1.8, 0.56, 0.03, RED, 0.93, 6.99, 0), 0, 0.08)],
  bin: () => [cyl(0.27, 0.23, 0.85, 0x3f5a44, 0, 0.45, 0, 10), cyl(0.3, 0.3, 0.07, DARK, 0, 0.9, 0, 10)],
  planter: () => [box(1.1, 0.5, 2.2, 0x7d4f2c, 0, 0.25, 0), box(0.94, 0.05, 2.04, 0x3b2b1e, 0, 0.51, 0), ...range(3).flatMap((i) => shrub(0.32, i % 2 ? 0x55763a : 0x5f8440, (i % 2) * 0.16 - 0.08, 0.72, (i - 1) * 0.7, { seed: i + 1 })), ...range(6).flatMap((i) => blossom(0.1, [0x8a6fd1, WHITE, 0xf0c23c][i % 3], (i % 2 ? 0.26 : -0.26), 0.88, (i - 2.5) * 0.36, { seed: i }))],
  lamp: () => [cyl(0.15, 0.2, 0.5, DARK, 0, 0.25, 0, 8), cyl(0.05, 0.08, 4.6, DARK, 0, 2.3, 0, 8), box(0.34, 0.44, 0.34, 0xfff2cf, 0, 4.75, 0), box(0.46, 0.08, 0.46, DARK, 0, 5.0, 0), box(0.4, 0.06, 0.4, DARK, 0, 4.52, 0)],
  bollard: () => [cyl(0.1, 0.11, 0.9, DARK, 0, 0.45, 0, 10), cyl(0.112, 0.115, 0.13, WHITE, 0, 0.7, 0, 10)],
};

function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const go = () => { x.clearRect(0, 0, w, h); draw(x); t.needsUpdate = true; }; go(); document.fonts?.load('700 40px Rajdhani', 'Łł').then(go, () => {}); return t; }
const font = (x, px) => { x.font = `700 ${px}px Rajdhani, system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; };
function plate(root, t, w, h, x, y, z, yaw) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: t })); m.position.set(x, y, z); m.rotation.y = yaw; m.receiveShadow = true; root.add(m); }

// piktogram miejsca dla niepełnosprawnych, środek w (0, 0)
function wheelchair(x) {
  x.save(); x.lineWidth = 5; x.lineCap = x.lineJoin = 'round';
  x.beginPath(); x.arc(-3, -20, 5, 0, 7); x.fill();
  x.beginPath(); x.moveTo(-3, -12); x.lineTo(-1, 3); x.lineTo(12, 3); x.lineTo(18, 18); x.moveTo(-2, -5); x.lineTo(9, -5); x.stroke();
  x.beginPath(); x.arc(-1, 9, 13, -0.1, 4.1); x.stroke(); x.restore();
}
// malowane oznakowanie całej płyty (1 m = 40 px): miejsca parkingowe, P, strefa zrzutu ze strzałką do krateru
function markings(V, X0, Z0, w, d) {
  const K = 40, P = V.park, D = dumpSpot(V);
  return canvasTex(w * K, d * K, (x) => {
    const px = (a) => (a - X0) * K, pz = (a) => (a - Z0) * K, C = '#e9e6dc';
    x.lineCap = 'butt'; x.strokeStyle = C; x.fillStyle = C; x.lineWidth = 5;
    for (let i = 0; i <= BAYS.n; i++) { const z = pz(BAYS.z0 + i * BAYS.w); x.beginPath(); x.moveTo(px(BAYS.x0), z); x.lineTo(px(BAYS.x1), z); x.stroke(); }
    for (let i = 0; i < BAYS.n; i++) { x.save(); x.translate(px(BAYS.x0 + 0.95), pz(BAYS.z0 + (i + 0.5) * BAYS.w)); x.rotate(Math.PI / 2); font(x, 46); x.globalAlpha = 0.8; if (i) x.fillText(String(i), 0, 0); else wheelchair(x); x.restore(); }
    x.save(); x.translate(px(13.4), pz(-1.8)); x.rotate(Math.PI / 2); font(x, 120); x.globalAlpha = 0.85; x.fillText('P', 0, 0); x.restore();
    // strefa zrzutu: oś od środka placu do krateru
    x.save(); x.translate(px(0), pz(0)); x.rotate(Math.atan2(D.uz, D.ux) - Math.PI / 2); // +y = od krateru
    const L = Math.hypot(D.x - P.x, D.z - P.z), hw = 2.6 * K, y0 = -(L - 1.0) * K, y1 = 4.6 * K;
    x.strokeStyle = '#f2b51d'; x.lineWidth = 8; x.strokeRect(-hw, y0, hw * 2, y1 - y0);
    x.beginPath(); x.rect(-hw, y0, hw * 2, 1.7 * K); x.clip(); x.fillStyle = 'rgba(20,20,20,.55)'; x.fillRect(-hw, y0, hw * 2, 1.7 * K); x.fillStyle = '#f2b51d'; for (let q = -12; q < 12; q++) { const a = q * 48; x.beginPath(); x.moveTo(a, y0); x.lineTo(a + 24, y0); x.lineTo(a + 24 + 68, y0 + 68); x.lineTo(a + 68, y0 + 68); x.fill(); }
    x.restore(); x.save(); x.translate(px(0), pz(0)); x.rotate(Math.atan2(D.uz, D.ux) - Math.PI / 2);
    x.fillStyle = '#f2b51d'; x.beginPath(); const A = y0 + 2.3 * K; x.moveTo(0, A); x.lineTo(1.0 * K, A + 1.4 * K); x.lineTo(0.35 * K, A + 1.4 * K); x.lineTo(0.35 * K, A + 4.2 * K); x.lineTo(-0.35 * K, A + 4.2 * K); x.lineTo(-0.35 * K, A + 1.4 * K); x.lineTo(-1.0 * K, A + 1.4 * K); x.fill();
    font(x, 58); x.fillText('WYWROTKI', 0, A + 5.1 * K, hw * 1.8); font(x, 40); x.fillText('TYŁEM DO KRATERU', 0, A + 6.3 * K, hw * 1.85); x.restore();
    // zużycie farby
    x.globalCompositeOperation = 'destination-out'; let s = 9; const R = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(0,0,0,${0.15 + R() * 0.5})`; x.fillRect(R() * w * K, R() * d * K, 1 + R() * 4, 1 + R() * 4); } x.globalCompositeOperation = 'source-over';
  });
}

export function buildViewpointProps(root, map) {
  const V = map.volcano; if (!V?.park) return;
  const P = V.park, F = VIEW_FLAT, T = TERRACE, y = P.y, D = dumpSpot(V);
  // --- nawierzchnia: zakrywa koniec szosy, który wcześniej urywał się na środku placu
  const top = (geo, x0, x1, z0, z1, s, h) => geo.quad([P.x + x0, y + h, P.z + z1], [P.x + x1, y + h, P.z + z1], [P.x + x1, y + h, P.z + z0], [P.x + x0, y + h, P.z + z0], [0, 1, 0], [[x0 / s, -z1 / s], [x1 / s, -z1 / s], [x1 / s, -z0 / s], [x0 / s, -z0 / s]], W1);
  const asph = new Geo(), pave = new Geo(), off = (k) => ({ polygonOffset: true, polygonOffsetFactor: -k, polygonOffsetUnits: -k * 2 });
  const X0 = -P.hw, X1 = F.dx + F.hw, Z0 = Math.min(-P.hd, F.dz - F.hd), Z1 = Math.max(P.hd, F.dz + F.hd);
  top(asph, X0, P.hw, -P.hd, P.hd, 9, 0.07); top(asph, P.hw, T.x0, F.dz - F.hd, F.dz + F.hd, 9, 0.07); top(pave, T.x0, X1, F.dz - F.hd, F.dz + F.hd, 3, 0.07);
  const add = (g, m) => { const o = new THREE.Mesh(g.build(), m); o.receiveShadow = true; root.add(o); };
  add(asph, worldNoise(lam({ map: TX.asphaltTexture(), ...off(14) }), { amp: 0.25, wet: true })); add(pave, worldNoise(lam({ map: TX.pavingTexture(), ...off(14) }), { amp: 0.2, wet: true }));
  const mk = new Geo(); mk.quad([P.x + X0, y + 0.08, P.z + Z1], [P.x + X1, y + 0.08, P.z + Z1], [P.x + X1, y + 0.08, P.z + Z0], [P.x + X0, y + 0.08, P.z + Z0], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], W1);
  add(mk, lam({ map: markings(V, X0, Z0, X1 - X0, Z1 - Z0), transparent: true, depthWrite: false, ...off(18) }));
  // --- wyposażenie
  const g = new THREE.Group();
  for (const [kind, dx, dz, r, , , , L] of VIEW_PROPS) { const o = new THREE.Group(); o.add(...M[kind](L)); o.position.set(P.x + dx, y + 0.07, P.z + dz); o.rotation.y = r; g.add(o); }
  for (let i = 0; i < BAYS.n; i++) g.add(box(0.2, 0.13, 1.7, YEL, P.x + BAYS.x1 - 0.3, y + 0.13, P.z + BAYS.z0 + (i + 0.5) * BAYS.w)); // ograniczniki kół
  // próg zrzutu: betonowa belka w żółto-czarne pasy, rynna do krateru, dwa reflektory
  const q = new THREE.Group(); q.position.set(D.x, y, D.z); q.rotation.y = Math.atan2(D.ux, D.uz); // +Z = w stronę placu
  const w = DUMP.half * 2;
  q.add(box(w + 0.6, 1.5, 1.5, CONC, 0, 0, 0), ...range(10).map((i) => box(w / 10, 0.36, 0.05, i % 2 ? 0x1c1c1c : YEL, -w / 2 + (i + 0.5) * w / 10, 0.5, 0.77)), box(w + 0.7, 0.1, 1.6, 0x8f8b82, 0, 0.78, 0), rot(box(w - 0.6, 0.16, 5.5, 0x5b6067, 0, -0.75, -2.9), -0.42), ...[-1, 1].map((s) => rot(box(0.16, 0.5, 5.5, YEL, s * (w / 2 - 0.3), -0.55, -2.9), -0.42)));
  for (const s of [-1, 1]) q.add(box(0.5, 0.6, 0.5, CONC, s * (w / 2 + 0.9), 0.3, 0.4), cyl(0.07, 0.09, 5, DARK, s * (w / 2 + 0.9), 2.7, 0.4, 8), rot(box(0.7, 0.4, 0.24, DARK, s * (w / 2 + 0.9), 5.2, 0.35), 0.5), rot(box(0.6, 0.3, 0.03, 0xfff2cf, s * (w / 2 + 0.9), 5.14, 0.49), 0.5));
  g.add(q);
  const b = bake(g); b.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.cull = 'prop'; } }); root.add(b);
  // --- napisy
  const kx = P.x + 28.4, kz = P.z - 11.8;
  plate(root, canvasTex(640, 110, (x) => { x.fillStyle = '#5b2f17'; x.fillRect(0, 0, 640, 110); x.strokeStyle = '#e8c17a'; x.lineWidth = 5; x.strokeRect(8, 8, 624, 94); x.fillStyle = '#fdeccb'; font(x, 62); x.fillText('OSCYPKI · HERBATA', 320, 60); }), 3.5, 0.6, kx, y + 2.62, kz + 1.52, 0);
  const bx = P.x + 24.2, bz = P.z - 8.2;
  plate(root, canvasTex(920, 520, (x) => {
    x.fillStyle = '#f3ead6'; x.fillRect(0, 0, 920, 520); x.fillStyle = '#7a2a12'; x.fillRect(0, 0, 920, 116); x.fillStyle = '#fff4dc'; font(x, 74); x.fillText('PUNKT WIDOKOWY', 460, 62);
    x.fillStyle = '#c9dbe2'; x.fillRect(30, 140, 500, 350); const tri = (a, b, c, col) => { x.fillStyle = col; x.beginPath(); x.moveTo(a - c, 490); x.lineTo(a, b); x.lineTo(a + c, 490); x.fill(); }; tri(130, 260, 130, '#8d9298'); tri(440, 230, 150, '#7d838a'); x.save(); x.beginPath(); x.rect(30, 140, 500, 350); x.clip(); x.fillStyle = '#4a3630'; x.beginPath(); x.moveTo(110, 490); x.lineTo(240, 260); x.lineTo(330, 260); x.lineTo(460, 490); x.fill(); x.fillStyle = '#ff7a1f'; x.fillRect(240, 256, 90, 12); for (const [a, b, r] of [[280, 230, 24], [300, 196, 32], [330, 162, 40]]) { x.fillStyle = 'rgba(90,90,95,.6)'; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); } x.restore();
    x.fillStyle = '#3a2417'; font(x, 60); x.fillText('WULKAN', 725, 190); font(x, 46); x.fillText('166 m n.p.m.', 725, 250); font(x, 34); x.fillText('Tatry · Gamrat · Jasło', 725, 330); x.fillText('Nie karmić lawy!', 725, 390); x.fillText('Zrzut tylko dla', 725, 440); x.fillText('wywrotek', 725, 474);
  }), 2.26, 1.24, bx - 0.05, y + 1.52, bz, -Math.PI / 2);
  // tablica przy progu zrzutu – obok, żeby nie zasłaniała lotu
  const s = DUMP.half + 2.3, yaw = Math.atan2(D.ux, D.uz), tx = D.x + D.uz * s + D.ux * 0.6, tz = D.z - D.ux * s + D.uz * 0.6;
  const sg = new THREE.Group(); sg.add(...[-0.9, 0.9].map((a) => box(0.1, 2.9, 0.1, STEEL, a, 1.45, -0.06))); sg.position.set(tx, y - 0.2, tz); sg.rotation.y = yaw; const sb = bake(sg); sb.traverse((o) => { if (o.isMesh) o.castShadow = true; }); root.add(sb);
  plate(root, canvasTex(512, 320, (x) => { x.fillStyle = '#f2b51d'; x.fillRect(0, 0, 512, 320); x.strokeStyle = '#15171a'; x.lineWidth = 12; x.strokeRect(14, 14, 484, 292); x.fillStyle = '#15171a'; font(x, 78); x.fillText('ZRZUT', 256, 78); font(x, 50); x.fillText('DO KRATERU', 256, 146); font(x, 40); x.fillText('cofaj do progu', 256, 212); x.fillText('i podnieś pakę [Y]', 256, 262); }), 2.2, 1.375, tx, y + 2.05, tz, yaw);
}
