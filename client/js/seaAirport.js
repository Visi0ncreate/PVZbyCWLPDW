// v43: lotnisko na morzu (misja Ślusarza): pas 09/27 na żelbetowej platformie, płyta postojowa z drogą kołowania,
// wieża kontroli, terminal, hangar, zbiorniki paliwa, lądowisko i światła. Układ i kolizje: shared/map.js (AIRPORT).
import * as THREE from 'three';
import { canvasTexture, FONT } from './interiorTextures.js';
import { box, cyl, mat, bake } from './models.js';
import { worldNoise } from './materials.js';
import { textSprite } from './signs.js';

const PI = Math.PI;
const WHITE = 0xf1f3f4, STEEL = 0x8b949e, DARK = 0x2a3038, CONC = 0xa9aba6, YEL = 0xf2b61c, RED = 0xc8281e, BLUE = 0x1d4f86, GLASS = 0x1b3446;
const glow = (c) => mat(c, { emissive: c, emissiveIntensity: 1.3 });
let sd = 1; const rnd = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; }, R = (a, b) => a + (b - a) * rnd();

// ------------------------------------------------------------------ tekstury nawierzchni (u – w poprzek pasa, v – wzdłuż)
function pavement(x, w, h, base, n = 9000) {
  x.fillStyle = `rgb(${base},${base + 1},${base + 4})`; x.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) { const v = R(0, 1) < 0.5 ? 20 : 210; x.fillStyle = `rgba(${v},${v},${v},${R(0.02, 0.1)})`; x.fillRect(R(0, w), R(0, h), R(1, 3), R(1, 3)); }
  for (let i = 0; i < 14; i++) { x.fillStyle = `rgba(15,16,20,${R(0.02, 0.06)})`; x.beginPath(); x.ellipse(R(0, w), R(0, h), R(20, w * 0.2), R(10, h * 0.06), R(0, 3), 0, 7); x.fill(); }
}
function worn(x, a, b, w, h, c = '#e9e8e2') { // farba ze śladami zużycia
  x.fillStyle = c; x.fillRect(a, b, w, h);
  for (let k = 0; k < w * h / 90; k++) { x.fillStyle = `rgba(66,68,73,${R(0.1, 0.5)})`; x.fillRect(a + R(0, w), b + R(0, h), R(1, 4), R(1, 5)); }
}
const rubber = (x, w, h, y0, y1, k) => { for (let i = 0; i < 70 * k; i++) { const u = (i % 2 ? 0.43 : 0.57) + R(-0.05, 0.05), y = R(y0, y1) * h, l = R(0.04, 0.16) * h, g = x.createLinearGradient(0, y, 0, y + l); g.addColorStop(0, 'rgba(12,12,14,0)'); g.addColorStop(0.4, `rgba(12,12,14,${R(0.08, 0.22)})`); g.addColorStop(1, 'rgba(12,12,14,0)'); x.fillStyle = g; x.fillRect(u * w, y, R(3, 9), l); } };
const joints = (x, w, h, nx, ny) => { x.strokeStyle = 'rgba(18,19,22,.26)'; x.lineWidth = 2; for (let i = 1; i < nx; i++) { x.beginPath(); x.moveTo(i * w / nx, 0); x.lineTo(i * w / nx, h); x.stroke(); } for (let j = 0; j < ny; j++) { x.beginPath(); x.moveTo(0, j * h / ny); x.lineTo(w, j * h / ny); x.stroke(); } };
const edges = (x, w, h) => { for (const u of [0.035, 0.94]) worn(x, u * w, 0, 0.025 * w, h); };
const runwayMid = () => canvasTexture('rwMid', 512, 1024, (x, w, h) => { sd = 77; pavement(x, w, h, 100); joints(x, w, h, 4, 6); rubber(x, w, h, 0, 1, 0.35); edges(x, w, h); worn(x, w / 2 - 8, h * 0.15, 16, h * 0.6); }, { repeat: true });
const runwayEnd = (num) => canvasTexture('rwEnd' + num, 1024, 2048, (x, w, h) => { // góra płótna = dalej od progu
  sd = 99; pavement(x, w, h, 100, 26000); joints(x, w, h, 4, 6); edges(x, w, h);
  worn(x, 0.035 * w, h * 0.975, 0.93 * w, h * 0.02);                                        // linia progu
  for (let k = 0; k < 12; k++) { const g = k < 6 ? 0 : 0.05; worn(x, (0.085 + k * 0.066 + g) * w, h * 0.74, 0.036 * w, h * 0.2); } // „klawisze”
  x.save(); x.translate(w / 2, h * 0.6); x.scale(1, 1.5); x.font = `700 330px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#e9e8e2'; x.fillText(num, 0, 0); x.restore();
  for (const u of [0.22, 0.68]) worn(x, u * w, h * 0.2, 0.1 * w, h * 0.17);                  // punkt celowania
  worn(x, w / 2 - 15, 0, 30, h * 0.14); worn(x, w / 2 - 15, h * 0.3, 30, h * 0.14);
  rubber(x, w, h, 0.05, 0.75, 1.6);
});
const apronTex = () => canvasTexture('apron', 1024, 1024, (x, w, h) => { // kafel 20 × 20 m, płyty 5 m
  sd = 31; pavement(x, w, h, 142, 16000);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,250' : '30,30,34'},${R(0.02, 0.09)})`; x.fillRect(i * w / 4, j * h / 4, w / 4, h / 4); }
  joints(x, w, h, 4, 4); x.beginPath(); x.moveTo(1, 0); x.lineTo(1, h); x.stroke();
  for (let i = 0; i < 9; i++) { const a = R(0, w), b = R(0, h), r = R(12, 46), g = x.createRadialGradient(a, b, 1, a, b, r); g.addColorStop(0, `rgba(22,20,18,${R(0.12, 0.34)})`); g.addColorStop(1, 'rgba(22,20,18,0)'); x.fillStyle = g; x.fillRect(a - r, b - r, r * 2, r * 2); }
}, { repeat: true });
const fasciaTex = () => canvasTexture('rwSide', 1024, 128, (x, w, h) => { // bok platformy: beton z zaciekami, u góry pas ostrzegawczy
  sd = 5; pavement(x, w, h, 150, 3000); for (let i = 0; i < 8; i++) { x.fillStyle = 'rgba(20,22,26,.45)'; x.fillRect(i * w / 8, 0, 3, h); }
  for (let i = 0; i < 40; i++) { const a = R(0, w), l = R(0.3, 0.9) * h, g = x.createLinearGradient(0, 20, 0, 20 + l); g.addColorStop(0, `rgba(96,58,30,${R(0.15, 0.45)})`); g.addColorStop(1, 'rgba(96,58,30,0)'); x.fillStyle = g; x.fillRect(a, 20, R(3, 12), l); }
  x.fillStyle = '#f2b61c'; x.fillRect(0, 0, w, 20); x.fillStyle = '#1c1f24'; for (let i = -1; i < 32; i++) { x.beginPath(); x.moveTo(i * 32, 20); x.lineTo(i * 32 + 16, 20); x.lineTo(i * 32 + 36, 0); x.lineTo(i * 32 + 20, 0); x.fill(); }
  const g = x.createLinearGradient(0, h * 0.7, 0, h); g.addColorStop(0, 'rgba(38,58,44,0)'); g.addColorStop(1, 'rgba(38,58,44,.7)'); x.fillStyle = g; x.fillRect(0, h * 0.7, w, h * 0.3);
}, { repeat: true });
const padTex = () => canvasTexture('airPad', 512, 512, (x) => { x.fillStyle = '#3d4249'; x.beginPath(); x.arc(256, 256, 254, 0, 7); x.fill(); x.lineWidth = 16; x.strokeStyle = '#f1f1ec'; x.beginPath(); x.arc(256, 256, 238, 0, 7); x.stroke(); x.strokeStyle = '#f2b61c'; x.lineWidth = 14; x.beginPath(); x.arc(256, 256, 165, 0, 7); x.stroke(); x.fillStyle = '#f1f1ec'; for (const s of [-1, 1]) x.fillRect(256 + s * 60 - 17, 158, 34, 196); x.fillRect(200, 240, 112, 32); });
const glassTex = () => canvasTexture('airGlass', 512, 256, (x, w, h) => { // szklana ściana terminala z wnętrzem
  sd = 12; const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#5f8fb0'); g.addColorStop(0.45, '#2c5672'); g.addColorStop(1, '#15293a'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 9; i++) { x.fillStyle = 'rgba(255,226,160,.5)'; x.fillRect(20 + i * 56, 34, 34, 5); } for (let i = 0; i < 12; i++) { x.fillStyle = `rgba(12,20,28,${R(0.3, 0.6)})`; x.fillRect(R(0, w), h * R(0.62, 0.75), R(10, 40), h); }
  x.fillStyle = 'rgba(255,255,255,.13)'; for (const a of [40, 250, 390]) { x.beginPath(); x.moveTo(a, 0); x.lineTo(a + 60, 0); x.lineTo(a - 40, h); x.lineTo(a - 100, h); x.fill(); }
  x.fillStyle = '#e8ebed'; for (let i = 0; i <= 8; i++) x.fillRect(i * w / 8 - 3, 0, 6, h); x.fillRect(0, h * 0.28, w, 5);
}, { repeat: true });
const corrTex = () => canvasTexture('airCorr', 256, 256, (x, w, h) => { for (let i = 0; i < 16; i++) { const g = x.createLinearGradient(i * 16, 0, i * 16 + 16, 0); g.addColorStop(0, '#9fb0bd'); g.addColorStop(0.5, '#dde5ea'); g.addColorStop(1, '#8a9ba8'); x.fillStyle = g; x.fillRect(i * 16, 0, 16, h); } sd = 8; for (let i = 0; i < 14; i++) { x.fillStyle = `rgba(120,70,36,${R(0.05, 0.2)})`; x.fillRect(R(0, w), R(0, h * 0.4), R(2, 6), R(30, 160)); } }, { repeat: true });
const board = (key, t, sub, bg, fg, w = 1024, h = 160) => canvasTexture('air:' + key, w, h, (x) => { x.fillStyle = bg; x.fillRect(0, 0, w, h); x.strokeStyle = fg; x.lineWidth = 6; x.strokeRect(9, 9, w - 18, h - 18); x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `700 ${h * (sub ? 0.5 : 0.68)}px ${FONT}`; x.fillText(t, w / 2, h * (sub ? 0.4 : 0.54)); if (sub) { x.font = `500 ${h * 0.24}px ${FONT}`; x.fillText(sub, w / 2, h * 0.78); } });

// ------------------------------------------------------------------ budowa
export function buildSeaAirport(p) {
  const out = new THREE.Group(), g = new THREE.Group(), y = p.y, A = p.apron, W = p.w, zS = p.z + W / 2, zN = p.z - W / 2;
  const B = (w, h, d, c, x, yy, z, m) => { const o = box(w, h, d, c, x, y + yy, z, m); g.add(o); return o; };
  const C = (rt, rb, h, c, x, yy, z, s = 10, m) => { const o = cyl(rt, rb, h, c, x, y + yy, z, s, m); g.add(o); return o; };
  // powierzchnia z teksturą: bez cienia rzucanego, przyjmuje cienie
  const tex = (geo, material) => { const m = new THREE.Mesh(geo, material); m.receiveShadow = true; out.add(m); return m; };
  const ground = (map) => worldNoise(new THREE.MeshLambertMaterial({ map }), { amp: 0.22, wet: true });
  // prostokąt na ziemi; UV w metrach / rozmiar kafla. along – oś „v” tekstury biegnie wzdłuż pasa (x)
  const flat = (x0, x1, z0, z1, yy, uv) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([x0, yy, z1, x1, yy, z1, x1, yy, z0, x0, yy, z0], 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); q.setIndex([0, 1, 2, 0, 2, 3]); return q; };
  const wall = (w, h, x, yy, z, ry, map, ru = 1, rv = 1, opt = {}) => { const q = new THREE.PlaneGeometry(w, h); const u = q.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * ru, u.getY(i) * rv); const m = tex(q, new THREE.MeshStandardMaterial({ map, roughness: 0.8, ...opt })); m.position.set(x, y + yy, z); m.rotation.y = ry; return m; };

  // --- pas: środek z powtarzanych kafli po 60 m, na końcach progi 09 (zachód) i 27 (wschód)
  const E = 60, m0 = p.x0 + E, m1 = p.x1 - E, n = (m1 - m0) / 60;
  tex(flat(m0, m1, zN, zS, y + 0.02, [1, 0, 1, n, 0, n, 0, 0]), ground(runwayMid()));
  tex(flat(p.x0, m0, zN, zS, y + 0.02, [1, 0, 1, 1, 0, 1, 0, 0]), ground(runwayEnd('09')));
  tex(flat(m1, p.x1, zN, zS, y + 0.02, [0, 1, 0, 0, 1, 0, 1, 1]), ground(runwayEnd('27')));
  tex(flat(A.x0, A.x1, A.z0, zN, y + 0.02, [0, 0, (A.x1 - A.x0) / 20, 0, (A.x1 - A.x0) / 20, (zN - A.z0) / 20, 0, (zN - A.z0) / 20]), ground(apronTex()));

  // --- platforma: płyta, bok z zaciekami, belki, pale z oczepami
  B(p.x1 - p.x0, 1.2, W, CONC, (p.x0 + p.x1) / 2, -0.6, p.z); B(A.x1 - A.x0, 1.2, zN - A.z0, CONC, (A.x0 + A.x1) / 2, -0.6, (A.z0 + zN) / 2);
  const side = (len, x, z, ry) => wall(len, 1.3, x, -0.62, z, ry, fasciaTex(), len / 16);
  side(p.x1 - p.x0, (p.x0 + p.x1) / 2, zS + 0.03, 0); side(A.x0 - p.x0, (p.x0 + A.x0) / 2, zN - 0.03, PI); side(p.x1 - A.x1, (p.x1 + A.x1) / 2, zN - 0.03, PI); side(A.x1 - A.x0, (A.x0 + A.x1) / 2, A.z0 - 0.03, PI);
  side(W, p.x0 - 0.03, p.z, -PI / 2); side(W, p.x1 + 0.03, p.z, PI / 2); side(zN - A.z0, A.x0 - 0.03, (A.z0 + zN) / 2, -PI / 2); side(zN - A.z0, A.x1 + 0.03, (A.z0 + zN) / 2, PI / 2);
  const pile = (x, z) => { C(0.75, 0.75, 12, 0x7d8285, x, -7, z, 10); C(1.0, 0.85, 0.5, CONC, x, -1.4, z, 10); C(0.79, 0.79, 0.9, 0x3d4a3e, x, -2.3, z, 10); };
  for (let x = p.x0 + 4; x <= p.x1; x += 24) { for (const z of [zS - 1.6, p.z, zN + 1.6]) pile(x, z); B(0.8, 0.5, W - 2, 0x8f918c, x, -1.4, p.z); }
  for (let x = A.x0 + 4; x <= A.x1; x += 22) for (const z of [A.z0 + 1.6, (A.z0 + zN) / 2]) pile(x, z);

  // --- światła: krawędź pasa (białe), progi (zielone / czerwone), droga kołowania (niebieskie), PAPI, podejście
  const lamp = (x, z, c) => { C(0.13, 0.17, 0.12, DARK, x, 0.08, z, 8); C(0.09, 0.11, 0.14, c, x, 0.2, z, 8, glow(c)); };
  for (let x = p.x0 + 12; x < p.x1 - 6; x += 24) for (const z of [zS - 0.7, zN + 0.7]) lamp(x, z, 0xfff3cf);
  for (const [x, c] of [[p.x0 + 0.8, 0x27e06b], [p.x0 + 1.8, 0xff3b30], [p.x1 - 0.8, 0x27e06b], [p.x1 - 1.8, 0xff3b30]]) for (let k = -6; k <= 6; k++) if (k) lamp(x, p.z + k * 2.2 + (c === 0xff3b30 ? 1 : 0), c);
  for (const x of [p.x0 + 66, p.x1 - 66]) for (let k = 0; k < 4; k++) { const z = zS - 1.6 - k * 1.2; B(0.5, 0.35, 0.8, WHITE, x, 0.45, z); B(0.06, 0.3, 0.06, STEEL, x, 0.15, z); B(0.06, 0.2, 0.6, 0, x + (x < 50 ? -0.26 : 0.26), 0.45, z, glow(k < 2 ? 0xff3b30 : 0xfff6df)); }
  for (const [ex, s] of [[p.x0, -1], [p.x1, 1]]) for (let k = 1; k <= 5; k++) { const x = ex + s * k * 11, w = k === 3 ? 12 : 5; C(0.28, 0.32, 9, 0x7d8285, x, -4.8, p.z, 8); B(0.3, 0.25, w, YEL, x, -0.35, p.z); for (let q = 0; q < (k === 3 ? 7 : 4); q++) B(0.24, 0.24, 0.24, 0, x, -0.1, p.z + (q / (k === 3 ? 6 : 3) - 0.5) * (w - 0.5), glow(0xfff3cf)); }

  // --- droga kołowania i stanowiska: żółte linie, linia zatrzymania przed pasem
  const line = (x0, z0, x1, z1, w = 0.28, c = YEL) => { const l = Math.hypot(x1 - x0, z1 - z0), o = B(w, 0.02, l, c, (x0 + x1) / 2, 0.045, (z0 + z1) / 2); o.rotation.y = Math.atan2(x1 - x0, z1 - z0); };
  const ty = zN - 9, T = p.tower, H = p.hangar, M = p.terminal, F = p.fuel, D = p.pad;
  line(A.x0 + 6, ty, A.x1 - 6, ty);
  line(H.x, ty, H.x, H.z + H.d / 2 - 1); line(M.x, ty, M.x, M.z + M.d / 2 + 5); line(p.x1 - 34, p.z, p.x1 - 34, ty); line(D.x, ty, D.x, D.z + D.r);
  for (const dz of [0.5, 1.1]) line(p.x1 - 42, zN - dz, p.x1 - 26, zN - dz, 0.2); for (let x = p.x1 - 42; x < p.x1 - 26; x += 1.6) line(x, zN - 1.7, x + 0.9, zN - 1.7, 0.2);
  for (let x = A.x0 + 6; x < A.x1; x += 12) if (Math.abs(x - (p.x1 - 34)) > 10) lamp(x, zN - 1, 0x3b82ff);

  // --- balustrady wokół płyty (od strony morza), koła ratunkowe
  const rail = (x0, z0, x1, z1) => { const l = Math.hypot(x1 - x0, z1 - z0), k = Math.round(l / 2.4), ry = Math.atan2(x1 - x0, z1 - z0); for (let i = 0; i <= k; i++) B(0.07, 1.1, 0.07, WHITE, x0 + (x1 - x0) * i / k, 0.55, z0 + (z1 - z0) * i / k); for (const h of [0.55, 1.08]) B(0.06, 0.06, l, h > 1 ? YEL : WHITE, (x0 + x1) / 2, h, (z0 + z1) / 2).rotation.y = ry; B(0.04, 0.16, l, WHITE, (x0 + x1) / 2, 0.1, (z0 + z1) / 2).rotation.y = ry; };
  rail(A.x0 + 0.2, A.z0 + 0.2, A.x1 - 0.2, A.z0 + 0.2); rail(A.x0 + 0.2, A.z0 + 0.2, A.x0 + 0.2, zN - 1); rail(A.x1 - 0.2, A.z0 + 0.2, A.x1 - 0.2, zN - 1);
  for (const [x, z, ry] of [[A.x0 + 0.35, ty, PI / 2], [A.x1 - 0.35, ty, PI / 2], [T.x + 9, A.z0 + 0.35, 0]]) { const o = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.09, 8, 20), mat(0xf26a12)); o.position.set(x, y + 0.8, z); o.rotation.y = ry; g.add(o); }

  // --- wieża kontroli: budynek, trzon, ośmiokątna przeszklona kabina, galeria, anteny
  B(T.w, 3.8, T.w, WHITE, T.x, 1.9, T.z); B(T.w + 0.3, 0.3, T.w + 0.3, DARK, T.x, 3.95, T.z); B(T.w + 0.04, 0.5, T.w + 0.04, BLUE, T.x, 0.25, T.z);
  wall(T.w - 2.6, 1.5, T.x - 1.1, 2.1, T.z + T.w / 2 + 0.03, 0, glassTex(), 0.6, 1, { roughness: 0.18, metalness: 0.25 }); B(1.2, 2.3, 0.1, BLUE, T.x + T.w / 2 - 1.1, 1.15, T.z + T.w / 2 + 0.03);
  const oct = (rt, rb, h, c, yy, m) => { const o = C(rt, rb, h, c, T.x, yy, T.z, 8, m); o.rotation.y = PI / 8; return o; };
  oct(1.75, 2.0, 10.5, WHITE, 9.2); for (const yy of [6.5, 9.2, 11.9]) oct(1.92, 1.96, 0.35, BLUE, yy); for (const a of [0, 1, 2, 3]) B(0.5, 7, 0.06, GLASS, T.x + Math.sin(a * PI / 2) * 1.8, 8.6, T.z + Math.cos(a * PI / 2) * 1.8).rotation.y = a * PI / 2;
  oct(4.1, 2.0, 1.5, CONC, 14.6); oct(4.5, 4.5, 0.22, DARK, 15.45);
  const cab = new THREE.MeshStandardMaterial({ color: 0x5d8faa, roughness: 0.08, metalness: 0.75, envMapIntensity: 1.6, flatShading: true });
  const cm = new THREE.Mesh(new THREE.CylinderGeometry(3.85, 3.2, 2.5, 8, 1, true).rotateY(PI / 8), cab); cm.position.set(T.x, y + 16.9, T.z); cm.castShadow = true; out.add(cm);
  oct(3.25, 3.25, 0.5, WHITE, 15.8); for (let k = 0; k < 8; k++) { const a = k * PI / 4 + PI / 8, o = B(0.14, 2.62, 0.14, WHITE, T.x + Math.sin(a) * 3.55, 16.9, T.z + Math.cos(a) * 3.55); o.rotation.set(0.25, a, 0, 'YXZ'); }
  oct(4.3, 4.1, 0.45, WHITE, 18.35); oct(4.34, 4.34, 0.14, RED, 18.35); oct(2.2, 3.6, 0.4, DARK, 18.75);
  for (let k = 0; k < 8; k++) { const a = k * PI / 4, o = B(3.3, 0.05, 0.05, YEL, T.x + Math.sin(a) * 4.05, 16.5, T.z + Math.cos(a) * 4.05); o.rotation.y = a; const b = a + PI / 8; B(0.05, 1, 0.05, WHITE, T.x + Math.sin(b) * 4.35, 16, T.z + Math.cos(b) * 4.35); }
  C(0.05, 0.09, 4.5, STEEL, T.x + 1.2, 21, T.z - 0.6, 6); C(0.03, 0.03, 3, WHITE, T.x - 1.4, 20.3, T.z + 0.8, 5); C(0.14, 0.14, 0.25, 0, T.x + 1.2, 23.3, T.z - 0.6, 8, glow(0xff3b30));
  const radar = bake((() => { const q = new THREE.Group(); q.add(cyl(0.16, 0.2, 0.9, STEEL, 0, 0.45, 0, 8)); const d = box(3.2, 0.75, 0.14, 0xe8ebed, 0, 1.15, 0.2); d.rotation.x = -0.2; q.add(d); q.add(box(3.3, 0.08, 0.2, RED, 0, 1.55, 0.13), box(0.1, 0.1, 0.8, STEEL, 0, 1, 0.55)); return q; })());
  radar.position.set(T.x - 0.2, y + 18.9, T.z); radar.userData.spin = 1.1; out.add(radar);

  // --- terminal: szklany front, falujący dach, napis, ławki
  B(M.w, 4.4, M.d, WHITE, M.x, 2.2, M.z); wall(M.w - 1.2, 3.5, M.x, 2.05, M.z + M.d / 2 + 0.03, 0, glassTex(), 2, 1, { roughness: 0.15, metalness: 0.3 });
  for (const s of [-1, 1]) wall(M.d - 3, 1.7, M.x + s * (M.w / 2 + 0.03), 2.4, M.z, s * PI / 2, glassTex(), 0.8, 1, { roughness: 0.15, metalness: 0.3 });
  for (let k = 0; k < 10; k++) { const z0 = M.z - M.d / 2 - 0.8 + k * (M.d + 4.4) / 10, f = (q) => 4.75 + Math.sin(q / 10 * PI * 1.1) * 1.15, o = B(M.w + 1.6, 0.22, Math.hypot((M.d + 4.4) / 10, f(k + 1) - f(k)) + 0.05, k % 2 ? 0xdfe4e8 : 0xe9edf0, M.x, (f(k) + f(k + 1)) / 2, z0 + (M.d + 4.4) / 20); o.rotation.x = -Math.atan2(f(k + 1) - f(k), (M.d + 4.4) / 10); }
  for (const s of [-1, -0.33, 0.33, 1]) C(0.11, 0.11, 4.9, STEEL, M.x + s * (M.w / 2 - 0.4), 2.45, M.z + M.d / 2 + 2.6, 8);
  B(M.w * 0.72, 1.45, 0.22, BLUE, M.x, 6.55, M.z + M.d / 2 + 1.6); for (const s of [-1, 1]) B(0.12, 1.4, 0.12, STEEL, M.x + s * M.w * 0.3, 5.6, M.z + M.d / 2 + 1.45);
  wall(M.w * 0.71, 1.38, M.x, 6.55, M.z + M.d / 2 + 1.73, 0, board('term', 'LOTNISKO MORSKIE', 'CROWBARONS · PORT LOTNICZY · 09/27', '#1d4f86', '#ffffff', 1024, 136), 1, 1, { emissive: 0xffffff, emissiveMap: board('term', 'LOTNISKO MORSKIE', 'CROWBARONS · PORT LOTNICZY · 09/27', '#1d4f86', '#ffffff', 1024, 136), emissiveIntensity: 0.25 });
  for (const dx of [-7, 7]) { B(2.2, 0.08, 0.5, 0x9a6b3c, M.x + dx, 0.5, M.z + M.d / 2 + 1.3); for (const s of [-0.9, 0.9]) B(0.08, 0.5, 0.45, DARK, M.x + dx + s, 0.25, M.z + M.d / 2 + 1.3); }

  // --- hangar łukowy (otwarty na płytę): blacha falista, kratownice, wyposażenie
  const hr = H.w / 2, hh = H.h, arch = (r, h, len, map, s) => { const q = new THREE.CylinderGeometry(1, 1, len, 28, 1, true, -PI / 2, PI).rotateX(-PI / 2); q.scale(r, h, 1); q.computeVertexNormals(); const u = q.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getY(i) * len / 4, u.getX(i) * 5); const m = new THREE.Mesh(q, new THREE.MeshStandardMaterial({ map, side: s, roughness: 0.55, metalness: 0.35 })); m.position.set(H.x, y, H.z); m.castShadow = m.receiveShadow = true; out.add(m); };
  arch(hr, hh, H.d, corrTex(), THREE.DoubleSide);
  const back = new THREE.Shape(); back.absellipse(0, 0, hr - 0.05, hh - 0.05, 0, PI); const bm = new THREE.Mesh(new THREE.ShapeGeometry(back, 24), new THREE.MeshStandardMaterial({ color: 0xb9c5cd, roughness: 0.7, side: THREE.DoubleSide })); bm.position.set(H.x, y, H.z - H.d / 2 + 0.15); bm.receiveShadow = true; out.add(bm);
  for (let k = 0; k <= 4; k++) for (let i = 0; i < 14; i++) { const a0 = i / 14 * PI, a1 = (i + 1) / 14 * PI, r = 0.985, x0 = Math.cos(a0) * hr * r, y0 = Math.sin(a0) * hh * r, x1 = Math.cos(a1) * hr * r, y1 = Math.sin(a1) * hh * r, front = k === 4; const o = B(Math.hypot(x1 - x0, y1 - y0) + 0.05, front ? 0.7 : 0.16, front ? 0.35 : 0.16, front ? BLUE : STEEL, H.x + (x0 + x1) / 2, (y0 + y1) / 2, H.z - H.d / 2 + 0.2 + k * (H.d - 0.4) / 4); o.rotation.z = Math.atan2(y1 - y0, x1 - x0); }
  wall(7, 1.1, H.x, hh + 0.55, H.z + H.d / 2 - 0.1, 0, board('hang', 'HANGAR 1', '', '#1d4f86', '#ffffff', 1024, 160)); B(7.2, 1.25, 0.14, WHITE, H.x, hh + 0.55, H.z + H.d / 2 - 0.2);
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) B(0.5, 0.08, 3, 0, H.x + s * 4, hh - 1.7, H.z - H.d / 2 + 4 + k * 6, glow(0xfff6df));
  B(4.5, 0.9, 0.9, 0x5c6570, H.x - 5, 0.45, H.z - H.d / 2 + 1.1); B(4.6, 0.07, 1, 0x9a6b3c, H.x - 5, 0.93, H.z - H.d / 2 + 1.1); B(1.2, 1.9, 0.6, RED, H.x + 1, 0.95, H.z - H.d / 2 + 0.9); B(1.1, 1.3, 0.55, RED, H.x + 2.4, 0.65, H.z - H.d / 2 + 0.9);
  for (let i = 0; i < 4; i++) C(0.32, 0.32, 0.95, i % 2 ? BLUE : 0x2f7d4a, H.x + hr - 2.6 - (i % 2) * 0.75, 0.48, H.z - H.d / 2 + 1.2 + Math.floor(i / 2) * 0.8, 12);

  // --- paliwo: dwa zbiorniki w wannie, dystrybutor
  B(F.w, 0.35, F.d, CONC, F.x, 0.18, F.z);
  for (const s of [-1, 1]) { const o = C(1.15, 1.15, F.w - 1.6, WHITE, F.x, 1.75, F.z + s * 1.45, 18, mat(WHITE, { flatShading: false })); o.rotation.z = PI / 2; for (const e of [-1, 1]) { const c = new THREE.Mesh(new THREE.SphereGeometry(1.15, 16, 8).scale(0.35, 1, 1), mat(WHITE, { flatShading: false })); c.position.set(F.x + e * (F.w / 2 - 0.8), y + 1.75, F.z + s * 1.45); g.add(c); B(0.5, 0.8, 2, DARK, F.x + e * (F.w / 2 - 2.2), 0.65, F.z + s * 1.45); } const b = C(1.17, 1.17, 0.5, RED, F.x, 1.75, F.z + s * 1.45, 18); b.rotation.z = PI / 2; }
  wall(2.6, 0.5, F.x + 1.8, 1.8, F.z + 2.64, 0, board('fuel', 'AVGAS 100LL', '', '#f1f3f4', '#c8281e', 640, 124)); B(0.7, 1.5, 0.5, RED, F.x - F.w / 2 + 0.8, 1.1, F.z + F.d / 2 - 0.5); B(0.5, 0.4, 0.52, GLASS, F.x - F.w / 2 + 0.8, 1.5, F.z + F.d / 2 - 0.48);

  // --- lądowisko śmigłowca
  tex(new THREE.CircleGeometry(D.r, 40).rotateX(-PI / 2).translate(D.x, y + 0.05, D.z), new THREE.MeshLambertMaterial({ map: padTex() })); for (let k = 0; k < 12; k++) lamp(D.x + Math.sin(k * PI / 6) * (D.r + 0.5), D.z + Math.cos(k * PI / 6) * (D.r + 0.5), k % 2 ? 0x27e06b : 0xfff3cf);

  // --- rękaw wiatrowy w biało-czerwone pasy, maszty oświetleniowe, kontenery, wózki bagażowe
  const wx = p.x1 - 60, wz = zS - 1.6; C(0.07, 0.1, 6.2, WHITE, wx, 3.1, wz, 8); for (let i = 0; i < 5; i++) { const o = C(0.42 - i * 0.055, 0.475 - i * 0.055, 0.62, i % 2 ? WHITE : 0xe8541c, wx + 0.4 + i * 0.6, 5.95 - i * i * 0.03, wz, 12, mat(i % 2 ? WHITE : 0xe8541c, { flatShading: false, side: THREE.DoubleSide })); o.rotation.z = PI / 2 - 0.02 - i * 0.03; }
  for (const x of p.masts) { C(0.12, 0.2, 9, STEEL, x, 4.5, A.z0 + 1.2, 8); B(2.4, 0.12, 0.12, STEEL, x, 8.9, A.z0 + 1.3); for (const s of [-0.9, 0, 0.9]) { B(0.6, 0.4, 0.3, DARK, x + s, 8.75, A.z0 + 1.5); B(0.5, 0.3, 0.06, 0, x + s, 8.72, A.z0 + 1.67, glow(0xfff3cf)); } }
  for (const c of p.boxes) { B(c.w, c.h, c.d, c.c, c.x, c.h / 2, c.z); for (let k = -c.w / 2 + 0.3; k < c.w / 2; k += 0.45) B(0.09, c.h - 0.3, c.d + 0.08, c.c, c.x + k, c.h / 2, c.z); }

  // --- cumowanie łodzi (v30): zielony krąg na wodzie, drabinka z poręczami, odbijacze z opon, pachołki
  const K = p.dock, green = glow(0x22c55e);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(K.r - 4.5, 0.25, 6, 40).rotateX(PI / 2), green); ring.position.set(K.x, 0.35, K.z); g.add(ring);
  for (const dx of [-0.4, 0.4]) { B(0.1, 3.4, 0.1, YEL, K.x + dx, -1.3, zS + 0.2); B(0.08, 1, 0.08, YEL, K.x + dx, 0.5, zS - 0.1); } for (let i = 0; i < 7; i++) B(0.8, 0.07, 0.1, YEL, K.x, -2.7 + i * 0.45, zS + 0.2);
  for (const dx of [-7.5, -4.5, -2, 2, 4.5, 7.5]) { const o = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.17, 7, 14), mat(0x16181c)); o.position.set(K.x + dx, y - 0.95, zS + 0.2); g.add(o); }
  for (const dx of [-5.5, 5.5]) { C(0.2, 0.26, 0.5, DARK, K.x + dx, 0.25, zS - 0.8, 10); C(0.32, 0.32, 0.12, DARK, K.x + dx, 0.55, zS - 0.8, 10); }

  // --- napisy
  const sign = (t, o, x, yy, z) => { const s = textSprite(t, { size: 40, scale: 1.4, world: true, ...o }); s.position.set(x, y + yy, z); out.add(s); };
  sign('PAS STARTOWY', { color: '#f8fafc', bg: 'rgba(30,41,59,0.85)' }, T.x, 26, T.z); sign('CUMOWANIE ŁODZI', { color: '#bbf7d0', bg: 'rgba(6,78,59,0.85)' }, K.x, 5, zS);
  const solid = bake(g); solid.children.forEach((m) => { m.castShadow = m.receiveShadow = true; }); out.add(...solid.children.slice());
  return out;
}
