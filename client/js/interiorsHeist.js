// v35: wystrój miejsc większych akcji – piętra jubilera „Diament” w Wieży Wschodniej i piwnica pod Rotexem.
// Tylko wygląd: stan gablot, lasery, palety i podpowiedzi dalej budują jeweler.js i rotex.js.
import * as THREE from 'three';
import * as JW from '/shared/jeweler.js';
import * as SH from '/shared/rotex.js';
import { Room } from './interiorKit.js';
import * as IT from './interiorTextures.js';
import * as P from './interiorProps.js';
import { frameOf, faces, walls, shopDoor, band } from './interiors.js';

const { GOLD, STEEL, BLACK, WHITE, DARKWOOD, light, fill } = P, PI = Math.PI;

// widok z okna wieżowca: niebo, słońce i dachy miasta w dole
const viewTex = () => IT.canvasTexture('towerView', 512, 512, (x, w, h) => {
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#5fa8dc'); g.addColorStop(0.62, '#cfe6f3'); g.addColorStop(1, '#f1e3c8'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.fillStyle = 'rgba(255,255,255,.75)'; for (const [a, b, r] of [[120, 110, 34], [160, 100, 44], [205, 116, 30], [350, 190, 26], [385, 180, 36], [425, 194, 24]]) { x.beginPath(); x.ellipse(a, b, r * 1.5, r * 0.55, 0, 0, 7); x.fill(); }
  for (const [layer, col, base] of [[0, '#a9bfcd', 330], [1, '#7f98a8', 375], [2, '#5d7686', 420]]) for (let i = 0; i < 13; i++) { const bw = 34 + (i * 37 + layer * 53) % 30, bh = 20 + (i * 71 + layer * 31) % 80, X = i * 42 - layer * 13; x.fillStyle = col; x.fillRect(X, base - bh, bw, h); x.fillStyle = 'rgba(255,240,190,.55)'; for (let k = 0; k < 8; k++) if ((i * 7 + k * 5 + layer) % 3) x.fillRect(X + 5 + (k % 3) * 10, base - bh + 8 + Math.floor(k / 3) * 14, 5, 7); }
});
const wallsOf = (r) => [[0, 0, r.hd, PI, r.hw], [0, 0, -r.hd, 0, r.hw], [r.hw, 0, 0, -PI / 2, r.hd], [-r.hw, 0, 0, PI / 2, r.hd]]; // każda ściana „przodem do +z”

function windows(r, xs, { y = 1.35, w = 2.5, h = 2.7, frame = 0xd9cfbb } = {}) {
  for (const [x, , z, ry] of wallsOf(r)) r.at(x, 0, z, ry, () => { for (const a of xs) {
    r.picture(viewTex(), w, h, a, y + h / 2, 0.03, { glow: true });
    for (const [bw, bh, bx, by] of [[w + 0.24, 0.12, a, y - 0.12], [w + 0.24, 0.12, a, y + h], [0.12, h, a - w / 2 - 0.06, y], [0.12, h, a + w / 2 + 0.06, y], [0.05, h, a, y], [w, 0.05, a, y + h * 0.62]]) r.box(bw, bh, 0.12, frame, bx, by, 0.07, 'gloss');
    r.box(w + 0.4, 0.06, 0.32, frame, a, y - 0.16, 0.16, 'gloss'); r.lamp(a, y + h * 0.6, 1.1, 0xdcefff, 0.35, 2.6);
  } });
}
function stairs(r, J, s, up, tone) { // bieg schodów w rogu, z balustradą
  const u = s.x - J.x, v = s.z - J.z, dx = Math.sign(u), dz = Math.sign(v), n = 7, W = 2.4, X = dx * (r.hw - W / 2);
  for (let i = 0; i < n; i++) { const h = 0.2 * (up ? i + 1 : n - i), z = v + dz * (-0.5 + i * 0.5); r.box(W, h, 0.5, tone, X, 0, z); r.box(W + 0.04, 0.04, 0.54, up ? 0xe7dcc8 : 0x9a958c, X, h, z, 'gloss'); r.box(W - 0.2, 0.02, 0.03, up ? 0x4ade80 : 0xcbd5e1, X, h - 0.03, z - dz * 0.275, 'glow'); }
  const ex = X - dx * (W / 2 - 0.04); for (let i = 0; i < n; i += 2) r.cyl(0.02, 0.02, 1, GOLD, ex, 0.2 * (up ? i + 1 : n - i), v + dz * (-0.5 + i * 0.5), 'metal', null, 8);
  const L = Math.hypot(3, 1.2); r.box(0.06, 0.06, L, DARKWOOD, ex, 1.8, v + dz, 'gloss', [(up ? -1 : 1) * dz * Math.atan2(1.2, 3), 0, 0]);
  r.at(dx * r.hw, 0, v + dz * 1.2, -dx * PI / 2, () => { r.box(2.2, 3.1, 0.06, 0x101318, 0, 0, 0.02); r.box(2.4, 0.12, 0.12, GOLD, 0, 3.1, 0.05, 'metal'); for (const q of [-1, 1]) r.box(0.12, 3.1, 0.12, GOLD, q * 1.16, 0, 0.05, 'metal'); });
}
const room = (amb, seed) => new Room({ hw: JW.IN - 0.01, hd: JW.IN - 0.01, H: JW.FH - 0.3, amb, seed });
const column = (r, x, z, c = 0xefe6d4) => { r.shade(0.9, 0.9, x, z); r.box(0.95, 0.35, 0.95, c, x, 0, z, 'gloss'); r.cyl(0.33, 0.36, r.H - 0.7, c, x, 0.35, z, 'gloss', null, 20); for (const y of [0.35, r.H - 0.45]) r.ring(0.38, 0.05, GOLD, x, y, z, 'metal', [PI / 2, 0, 0]); r.box(0.95, 0.35, 0.95, c, x, r.H - 0.35, z, 'gloss'); };

function lobby(r, J, b) {
  const FS = faces(b, frameOf(b)), T = { wall: 'marble', wallC: 0xf0e6d6, low: 'panel', lowC: 0x2a2f3a };
  r.floor('marble', 0xffffff); r.floor('darkMarble', 0xffffff, [-3.2, 3.2, -r.hd, r.hd], 0.012); for (const s of [-1, 1]) r.box(0.09, 0.016, r.hd * 2, GOLD, s * 3.2, 0, 0, 'metal'); r.ceiling('coffers'); walls(r, FS, T, { low: 1.2, base: 0x15181e, cap: GOLD, crown: 0xe9dcc0 }); shopDoor(r, FS, GOLD);
  for (const x of [-10.5, 0, 10.5]) for (const z of [-9, 1, 11]) light.chandelier(r, x, z, { R: 0.95, p: 1.5, y: r.H - 1.3 });
  for (const x of [-6.2, 6.2]) for (const z of [-7, 8.5]) column(r, x, z);
  r.floor('redCarpet', 0xffffff, [-1.5, 1.5, 6.4, r.hd - 1.8], 0.02);
  // recepcja
  r.at(0, 0, 4.9, 0, () => { P.counter(r, 6, 1, 1.1, { body: 0x1c2530, trim: GOLD, top: 0xe9e2d4, extras: true }); for (const s of [-1, 1]) { r.cyl(0.13, 0.09, 0.3, WHITE, s * 2.6, 1.1, 0, 'gloss'); for (let i = 0; i < 5; i++) r.ball(0.07, [0xf472b6, 0xfb7185, 0xffffff][i % 3], s * 2.6 + Math.sin(i * 1.3) * 0.1, 1.5 + (i % 2) * 0.08, Math.cos(i * 1.3) * 0.1); } r.at(0.6, 0, -1.1, 0, () => P.officeChair(r, 0x1c2530)); });
  // ściana z logo, windy (nieczynne), gabloty reklamowe
  r.at(0, 0, -r.hd, 0, () => { r.box(10, 4.1, 0.16, 0x15181e, 0, 0.5, 0.08, 'gloss'); for (const y of [0.5, 4.55]) r.box(10.1, 0.07, 0.2, GOLD, 0, y, 0.1, 'metal'); r.picture(IT.neonTexture('DIAMENT', '#ffd87a'), 7.2, 1.8, 0, 3.1, 0.2, { neon: true }); r.picture(IT.signTexture('ZŁOTO · ZEGARKI · BRYLANTY', { bg: '#15181e', edge: '#c9a24a' }), 5, 0.7, 0, 1.75, 0.18); r.lamp(0, 3, 1.4, 0xffd87a, 0.7, 3.5);
    for (const s of [-1, 1]) r.at(s * 7.4, 0, 0, 0, () => { r.box(2.5, 3, 0.1, GOLD, 0, 0, 0.03, 'metal'); for (const q of [-1, 1]) r.box(1.08, 2.76, 0.08, 0xd3dae0, q * 0.555, 0.02, 0.09, 'metal'); r.box(0.02, 2.76, 0.1, BLACK, 0, 0.02, 0.09); r.box(0.5, 0.18, 0.04, 0xffa94d, 0, 3.14, 0.06, 'glow'); }); });
  for (const s of [-1, 1]) { r.floor('carpet', 0xb7c3d8, [s * 9.6 - 2.6, s * 9.6 + 2.6, 4.5, 10.5], 0.014); r.at(s * 9.6, 0, 9.4, PI, () => P.sofa(r, 3, 1, 0x6b2430)); r.at(s * 9.6, 0, 5.7, 0, () => P.sofa(r, 3, 1, 0x6b2430)); r.at(s * 9.6, 0, 7.55, 0, () => { r.shade(1.4, 0.8); r.rbox(1.5, 0.06, 0.8, 0xe9e2d4, 0, 0.42, 0, 0.02, 'gloss'); r.box(1.1, 0.42, 0.45, 0x2a2f3a, 0, 0, 0); r.item([2, 7], 0.21, 0.012, 0.29, -0.3, 0.48, 0); r.item([5, 7], 0.21, 0.012, 0.29, 0.1, 0.48, 0.05); });
    for (const z of [-3.5, 14.6]) r.at(s * 15.3, 0, z, 0, () => P.plant(r, 2)); r.at(s * 5, 0, 15.6, 0, () => P.plant(r, 1.7));
    for (const z of [-7.5, 1.5, 7.5]) r.frame(IT.posterTexture(z > 5 ? 'city' : 'gem'), 1.5, 2.2, s * r.hw, 2.7, z, -s * PI / 2, 0x8a6a2c); }
}
function salon(r, J, k) {
  const b = k === 2; r.floor(b ? 'darkMarble' : 'marble'); r.ceiling('coffers', b ? 0xe6ddd0 : 0xffffff);
  const full = wallsOf(r).map(([x, , z, , L]) => ({ alongX: x === 0, plane: x || z, n: -Math.sign(x || z), a0: -L, a1: L, holes: [] }));
  walls(r, full, { wall: 'damask', wallC: b ? 0xc9a0b0 : 0xffffff, low: 'panel', lowC: b ? 0x3a1420 : 0x1c2530 }, { low: 1.15, base: 0x15181e, cap: GOLD, crown: 0xe9dcc0 });
  for (const v of [-6, 0, 6]) { r.floor('redCarpet', b ? 0xb9a6e8 : 0xffffff, [-11, 11, v - 1.15, v + 1.15], 0.014); for (const s of [-1, 1]) r.box(22, 0.018, 0.06, GOLD, 0, 0, v + s * 1.15, 'metal'); }
  windows(r, [-8.2, -2.75, 2.75, 8.2]);
  for (const x of [-6, 0, 6]) for (const z of [-3, 3]) if (x) column(r, x, z, b ? 0xd8ccd6 : 0xefe6d4); else light.chandelier(r, x, z, { R: 0.9, p: 1.6, y: r.H - 1.2 });
  for (const x of [-10.5, 10.5]) for (const z of [-9, 0, 9]) light.chandelier(r, x, z, { R: 0.7, p: 1.35, y: r.H - 1 }); for (const c of J.crates) if (c.f === k) light.spot(r, c.x - J.x, c.z - J.z, 0xfff3d6, 0.7);
  // v42: przy ścianach nie ma już gablot-ozdób – każda gablota w salonie jest do rozbicia
  const sofa = b ? 0x4a1626 : 0x23344d;
  for (const s of [-1, 1]) { for (const i of [-1, 0, 1]) r.at(s * (JW.IN - 0.6), 0, i * 5.5, -s * PI / 2, () => { if (i) P.sofa(r, 2.2, 0.9, sofa); else P.plant(r, 1.9); }); for (const z of [-8.3, 8.3]) r.at(s * (JW.IN - 0.6), 0, z, 0, () => P.plant(r, 1.6)); }
  for (const s of [-1, 1]) for (const x of [-5.4, 5.4]) r.at(x, 0, s * (r.hd - 0.55), s > 0 ? PI : 0, () => P.sofa(r, 2.2, 0.9, sofa));
}
function laserFloor(r, J, k) {
  const c = k === 4 ? 0xb9c6d8 : 0xd3d8df, red = 0xff3b3b; r.floor('grid', 0xffffff); r.ceiling('panels', 0x5b6572);
  const full = wallsOf(r).map(([x, , z, , L]) => ({ alongX: x === 0, plane: x || z, n: -Math.sign(x || z), a0: -L, a1: L, holes: [] }));
  walls(r, full, { wall: 'panels', wallC: c, low: 'panel', lowC: 0x2b3340 }, { low: 0.7, base: 0x0f1216, cap: 0xd19a1e, crown: 0x1b2028 });
  for (const f of full) band(r, f, r.H - 0.5, 0.06, 0.05, red, 'glow');
  for (const w of J.walls) if (w.f === k) { // ściany toru: panele z obu stron, czarna listwa i czerwony LED
    const x0 = w.minX - J.x, x1 = w.maxX - J.x, z0 = w.minZ - J.z, z1 = w.maxZ - J.z, ax = x1 - x0 > z1 - z0, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    r.box(x1 - x0 - 0.02, r.H, z1 - z0 - 0.02, 0x3a4350, mx, 0, mz);
    for (const s of [-1, 1]) band2(r, { alongX: ax, plane: ax ? (s > 0 ? z1 : z0) : (s > 0 ? x1 : x0), n: s, a0: ax ? x0 : z0, a1: ax ? x1 : z1, holes: [] }, c, red);
  }
  const horiz = k === 3; for (const L of J.lanes) if (L.f === k) { const m = (L.span[0] + L.span[1]) / 2; for (const a of [-12, -6, 0, 6, 12]) { if (horiz) light.tube(r, a, m, 0xdfeaff, 0.95, 0, r.H - 0.35); else light.tube(r, m, a, 0xdfeaff, 0.95, PI / 2, r.H - 0.35); } }
  for (const [x, , z, ry] of wallsOf(r)) r.at(x, 0, z, ry, () => { for (const a of [-9, 9]) { r.picture(IT.signTexture('STREFA LASEROWA', { bg: '#7f1d1d', edge: '#fecaca' }), 2.6, 0.65, a, 2.9, 0.05); r.box(0.16, 0.16, 0.34, 0x15181c, a, 4.05, 0.3, 'gloss', [0.35, 0, 0]); r.ball(0.035, red, a, 4, 0.48, 'glow'); } });
}
function band2(r, f, c, red) { const L = f.a1 - f.a0; r.sheet('panels', c, f.alongX ? [0, 0, f.plane + f.n * 0.01] : [f.plane + f.n * 0.01, 0, 0], f.alongX ? [1, 0, 0] : [0, 0, 1], [0, 1, 0], [f.a0, f.a0 + L], [0, r.H], f.alongX ? [0, 0, f.n] : [f.n, 0, 0]); band(r, f, 0, 0.16, 0.05, 0x0f1216); band(r, f, 0.16, 0.05, 0.04, 0xd19a1e); band(r, f, r.H - 0.5, 0.06, 0.05, red, 'glow'); }

// Piętro k jubilera (grupa w układzie świata).
export function jewelerRoom(J, k, building) {
  const r = room(k === 0 ? [0.62, 0.58, 0.52] : k < 3 ? [0.66, 0.62, 0.58] : [0.5, 0.52, 0.57], 70 + k);
  if (k === 0) lobby(r, J, building); else if (k < 3) salon(r, J, k); else laserFloor(r, J, k);
  if (k < JW.FLOORS - 1) stairs(r, J, J.stairs[k], true, 0xb9ad9a);
  if (k > 0) stairs(r, J, J.stairs[k - 1], false, 0x78716c);
  if (k === 4) r.at(J.lift.x - J.x - 1.4, 0, J.lift.z - J.z + 3.1, PI, () => { r.box(3, 3.3, 0.2, 0x3a4350, 0, 0, 0, 'gloss'); r.box(2.3, 2.7, 0.1, GOLD, 0, 0, 0.1, 'metal'); for (const q of [-1, 1]) r.box(1, 2.56, 0.08, 0xd3dae0, q * 0.51, 0.02, 0.15, 'metal'); r.box(0.02, 2.56, 0.1, BLACK, 0, 0.02, 0.15); r.picture(IT.signTexture('DACH ▲', { bg: '#14532d', edge: '#bbf7d0' }), 1.5, 0.375, 0, 2.98, 0.12); });
  const g = r.finish(); g.position.set(J.x, J.levels[k] + (k ? 0.03 : 0.2), J.z); g.updateMatrixWorld(true); return g;
}

// v42: gablota do rozbicia – wygląd ze zdjęcia Patryka: bordowa podstawa ze złotymi ramkami, granatowy aksamit,
// złota rama i szkło. Części osobno (układ: środek na podłodze, długi bok wzdłuż x), żeby jeweler.js mógł je przełączać.
const L = JW.CASE_L, D = JW.CASE_D, H = JW.CRATE_H, BED = H - 0.35; // BED – wysokość aksamitu
const part = (fn) => { const r = new Room({ hw: 40, hd: 40, H: 40, amb: [0.95, 0.93, 0.9], seed: 5 }); fn(r); return r.finish(); };
export const caseBase = () => part((r) => {
  const body = 0x3a1018, n = 3, w = L / n;
  r.shade(L, D); r.box(L - 0.06, 0.08, D - 0.08, BLACK); r.box(L, BED - 0.08, D, body, 0, 0.08, 0, 'gloss');
  for (const s of [-1, 1]) { for (let i = 0; i < n; i++) { const x = -L / 2 + (i + 0.5) * w; r.box(w - 0.12, BED - 0.22, 0.012, GOLD, x, 0.15, s * (D / 2 + 0.002), 'metal'); r.box(w - 0.155, BED - 0.255, 0.014, body, x, 0.1675, s * (D / 2 + 0.003), 'gloss'); }
    r.box(0.012, BED - 0.22, D - 0.12, GOLD, s * (L / 2 + 0.002), 0.15, 0, 'metal'); r.box(0.014, BED - 0.255, D - 0.155, body, s * (L / 2 + 0.003), 0.1675, 0, 'gloss'); }
  r.box(L + 0.02, 0.03, D + 0.02, GOLD, 0, BED - 0.03, 0, 'metal'); r.box(L - 0.03, 0.012, D - 0.03, 0x2d3a6b, 0, BED, 0);
  for (const a of [-1, 1]) { for (const c of [-1, 1]) r.box(0.026, H - BED, 0.026, GOLD, a * (L / 2 - 0.013), BED, c * (D / 2 - 0.013), 'metal'); r.box(L, 0.026, 0.026, GOLD, 0, H - 0.026, a * (D / 2 - 0.013), 'metal'); r.box(0.026, 0.026, D, GOLD, a * (L / 2 - 0.013), H - 0.026, 0, 'metal'); P.ledBar(r, L - 0.08, 0, H - 0.042, a * (D / 2 - 0.035), 0xfff6e0); }
});
// towar: tyle sztuk, ile trafi do ekwipunku (JW.CRATE_KINDS.qty), w dwóch rzędach, przodem do obu stron
const bust = (r, x, z) => { r.cyl(0.05, 0.1, 0.16, 0xf1ebdf, x, BED + 0.01, z, 'plain', null, 14); r.cyl(0.032, 0.05, 0.05, 0xf1ebdf, x, BED + 0.17, z, 'plain', null, 14); };
const ITEM = {
  diamonds(r, x, z) { r.cyl(0.07, 0.09, 0.05, 0x15181e, x, BED + 0.01, z, 'gloss', null, 16); r.ring(0.05, 0.008, GOLD, x, BED + 0.065, z, 'metal', [PI / 2, 0, 0]); r.gem(0.062, 0xaee3ff, x, BED + 0.115, z); r.gem(0.03, 0xffffff, x, BED + 0.13, z, 'glow'); },
  gold(r, x, z) { for (const [a, b] of [[-0.05, 0], [0.05, 0], [0, 0.05]]) r.rbox(0.09, 0.045, 0.2, 0xf4c542, x + a, BED + 0.012 + b, z, 0.012, 'metal'); },
  watches(r, x, z) { r.rbox(0.15, 0.09, 0.14, 0xf1ebdf, x, BED + 0.01, z, 0.03); r.box(0.045, 0.012, 0.15, 0x3b2417, x, BED + 0.1, z, 'gloss'); r.cyl(0.05, 0.05, 0.022, GOLD, x, BED + 0.105, z, 'metal', null, 18); r.cyl(0.04, 0.04, 0.004, 0x14213d, x, BED + 0.127, z, 'plain', null, 18); r.box(0.006, 0.003, 0.03, WHITE, x, BED + 0.131, z - 0.012); },
  rings(r, x, z) { r.rbox(0.13, 0.05, 0.12, 0x7a1f3a, x, BED + 0.01, z, 0.015); r.ring(0.036, 0.008, GOLD, x, BED + 0.085, z); r.gem(0.022, 0xff6fa8, x, BED + 0.13, z); },
  pearls(r, x, z) { bust(r, x, z); for (let i = 0; i < 14; i++) { const a = i / 14 * PI * 2; r.ball(0.013, 0xffffff, x + Math.sin(a) * 0.078, BED + 0.125 - Math.abs(Math.cos(a)) * 0.03, z + Math.cos(a) * 0.082, 'gloss'); } },
  necklaces(r, x, z) { bust(r, x, z); for (const s of [-1, 1]) { r.ring(0.076, 0.008, GOLD, x, BED + 0.115, z, 'metal', [PI / 2 + s * 0.35, 0, 0]); r.gem(0.022, 0xff7a3c, x, BED + 0.075, z + s * 0.09); } },
};
export const caseLoot = (kind) => part((r) => { const n = JW.KIND_BY_ID[kind].qty, back = Math.floor(n / 2), rows = [[n - back, 0.2], [back, -0.2]]; for (const [m, z] of rows) for (let i = 0; i < m; i++) ITEM[kind](r, (i + 0.5 - m / 2) * (L - 0.35) / m, z); });
// szyba: płyty z niebieskim odcieniem; stage 1–2 dokłada pęknięcia rozchodzące się od miejsca uderzenia
const crackTex = (k) => IT.canvasTexture('crack' + k, 512, 256, (x, w, h) => {
  x.fillStyle = '#000'; x.fillRect(0, 0, w, h); let s = 91 + k; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (const [cx, cy, reach] of [[0.36, 0.5, 1], [0.7, 0.45, 1.2]].slice(0, k)) { const X = cx * w, Y = cy * h, rays = 13, pts = [];
    for (let i = 0; i < rays; i++) { const a = i / rays * PI * 2 + rnd() * 0.35, len = (70 + rnd() * 130) * reach, p = [[X, Y]]; for (let q = 1; q <= 5; q++) p.push([X + Math.cos(a) * len * q / 5 + (rnd() - 0.5) * 9, Y + Math.sin(a) * len * q / 5 + (rnd() - 0.5) * 9]); pts.push(p); x.strokeStyle = 'rgba(225,240,255,.85)'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(X, Y); for (const q of p) x.lineTo(...q); x.stroke(); }
    x.lineWidth = 1; for (const q of [1, 2, 3]) for (let i = 0; i < rays; i++) if (rnd() < 0.8) { x.beginPath(); x.moveTo(...pts[i][q]); x.lineTo(...pts[(i + 1) % rays][q]); x.stroke(); }
    const g = x.createRadialGradient(X, Y, 0, X, Y, 26); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(X - 26, Y - 26, 52, 52); }
});
export const caseGlass = (stage) => part((r) => {
  r.box(L - 0.03, H - BED - 0.03, D - 0.03, 0xbfe2ff, 0, BED + 0.015, 0, 'glass');
  if (stage) { r.picture(crackTex(stage), L - 0.06, D - 0.06, 0, H + 0.002, 0, { rx: -PI / 2, neon: true }); for (const q of [0, PI]) r.at(0, 0, 0, q, () => r.picture(crackTex(stage), L - 0.06, H - BED - 0.05, 0, (H + BED) / 2, D / 2 - 0.008, { neon: true })); }
});
// rozbita szyba: ostre resztki w ramie, odłamki na aksamicie i na podłodze
let shardMat = null;
export function caseShards() {
  let s = 4711; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, p = [], tri = (...v) => { for (const q of v) p.push(...q); };
  const rim = (len, at) => { for (let a = -len / 2; a < len / 2 - 0.02;) { const w = Math.min(len / 2 - a, 0.06 + rnd() * 0.16); if (rnd() < 0.8) tri(at(a, 0), at(a + w, 0), at(a + w * rnd(), 0.04 + rnd() * 0.13)); a += w; } };
  for (const q of [-1, 1]) { const z = q * (D / 2 - 0.013), x = q * (L / 2 - 0.013);
    rim(L - 0.06, (a, h) => [a, BED + 0.01 + h, z]); rim(L - 0.06, (a, h) => [a, H - 0.02 - h * 0.6, z]); rim(L - 0.06, (a, h) => [a, H - 0.005, z - q * h]); rim(D - 0.06, (a, h) => [x, BED + 0.01 + h, a]); rim(D - 0.06, (a, h) => [x - q * h, H - 0.005, a]); }
  const flat = (x, y, z, r) => { const a = rnd() * 7, v = [0, 2.1 + rnd() * 0.6, 4.1 + rnd() * 0.6].map((k) => [x + Math.cos(a + k) * r, y + rnd() * r * 0.25, z + Math.sin(a + k) * r * (0.5 + rnd() * 0.5)]); tri(...v); };
  for (let i = 0; i < 34; i++) flat((rnd() - 0.5) * (L - 0.2), BED + 0.02, (rnd() - 0.5) * (D - 0.16), 0.02 + rnd() * 0.045);
  for (let i = 0; i < 46; i++) { const q = rnd() < 0.5 ? -1 : 1; flat((rnd() - 0.5) * (L + 0.5), 0.05, q * (D / 2 + 0.04 + rnd() ** 1.5 * 0.7), 0.02 + rnd() * 0.05); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  shardMat ||= new THREE.MeshBasicMaterial({ color: 0xd6ecff, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
  const m = new THREE.Mesh(g, shardMat); m.renderOrder = 3; return m;
}

// ------------------------------------------------------------------ piwnica Rotexu
export function cellarRoom(R) {
  const C = R.cellar, cx = (C.minX + C.maxX) / 2, cz = (C.minZ + C.maxZ) / 2;
  const r = new Room({ hw: (C.maxX - C.minX) / 2, hd: (C.maxZ - C.minZ) / 2, H: SH.CELLAR_H - 0.02, amb: [0.36, 0.36, 0.37], seed: 88 });
  const FS = wallsOf(r).map(([x, , z, , L]) => ({ alongX: x === 0, plane: x || z, n: -Math.sign(x || z), a0: -L, a1: L, holes: [] }));
  r.floor('concrete', 0xc9c7c2); r.ceiling('concrete', 0x8f8d89); walls(r, FS, { wall: 'darkBrick', wallC: 0xd8d2cb, low: 'concrete' }, { low: 1.1, base: 0x24272b, cap: 0xd19a1e, crown: 0x3b3e42 });
  for (let x = -r.hw + 3.6; x < r.hw - 1; x += 3.6) r.box(0.22, 0.26, r.hd * 2, 0x4a4d52, x, r.H - 0.26, 0, 'metal');
  for (const u of [-12.6, -5.4, 1.8, 9]) for (const v of [-6.4, 0, 6.2]) light.tube(r, u, v, 0xf4f7e8, 0.95, 0, r.H - 0.4);
  for (const [z, c, q] of [[0.35 - r.hd, 0x9b3d2b, 0.12], [0.65 - r.hd, 0x7b848c, 0.08], [r.hd - 0.35, 0x7b848c, 0.12], [r.hd - 0.65, 0x2f6b8f, 0.06]]) { r.cyl(q, q, r.hw * 2, c, 0, r.H - 0.55, z, 'metal', [0, 0, PI / 2], 14); for (const x of [-13.5, -9, -4.5, 0, 4.5, 9]) r.cyl(q + 0.03, q + 0.03, 0.1, 0x3b3e42, x, r.H - 0.55, z, 'metal', [0, 0, PI / 2], 14); }
  const oz = R.b.z - cz; // żółte linie wzdłuż głównego regału (układ: środek sklepu)
  for (const s of [-1, 1]) for (let i = 0; i < 14; i++) r.box(1, 0.012, 0.12, 0xe0ad24, R.b.x - cx - 10.4 + i * 1.4, 0, oz + s * 1.6);
  for (const s of R.solid) {
    let w = s.maxX - s.minX, d = s.maxZ - s.minZ; const turn = s.kind === 'rack' && d > w; if (turn) [w, d] = [d, w]; // v37: regał także w poprzek
    const x = (s.minX + s.maxX) / 2 - cx, z = (s.minZ + s.maxZ) / 2 - cz;
    r.at(x, 0, z, turn ? PI / 2 : 0, () => {
      r.shade(w, d);
      if (s.kind === 'rack') { const n = Math.max(2, Math.round(w / 2.9)), bay = w / n; for (let i = 0; i <= n; i++) for (const q of [-1, 1]) r.box(0.09, s.h, 0.09, 0x1f55c4, -w / 2 + 0.05 + i * (w - 0.1) / n, 0, q * (d / 2 - 0.05), 'gloss'); for (const y of [0.12, 0.98, 1.84]) { for (const q of [-1, 1]) r.box(w, 0.11, 0.05, 0xf2701d, 0, y, q * (d / 2 - 0.04), 'gloss'); r.box(w - 0.1, 0.03, d - 0.1, 0x8f6c43, 0, y + 0.09, 0); for (let i = 0; i < n; i++) for (const q of [0, PI]) r.at(-w / 2 + (i + 0.5) * bay, 0, 0, q, () => (y > 1.5 && i % 2 ? fill.products : fill.cartons)(r, -bay / 2 + 0.12, bay / 2 - 0.12, y + 0.12, d * 0.5, 0.7)); } }
      else if (s.kind === 'crates') { for (let i = 0; i < 3; i++) r.at(-w / 2 + 0.4 + i * 0.72, 0, 0, 0, () => P.crate(r, 0.7, 0.75, d - 0.1)); r.at(-w / 2 + 0.8, 0.75, 0, 0.12, () => P.crate(r, 0.75, 0.75, d - 0.3)); }
      else if (s.kind === 'stairs') { const n = 14, H = r.H; for (let i = 0; i < n; i++) { const h = (i + 1) * H / n; r.box(w - 0.1, h, d / n, 0x7d7a75, 0, 0, -d / 2 + (i + 0.5) * d / n); r.box(w - 0.1, 0.03, 0.05, 0xe0ad24, 0, h, -d / 2 + i * d / n + 0.03); } for (const y of [0.55, 1]) r.box(0.05, 0.05, Math.hypot(d, H), 0xe0ad24, -w / 2 + 0.04, y + H / 2, 0, 'metal', [-Math.atan2(H, d), 0, 0]); }
      else if (s.kind === 'lift') { r.box(w, r.H, d, 0x4a5058, 0, 0, 0); r.at(-w / 2, 0, 0, -PI / 2, () => { r.box(d - 0.1, 2.7, 0.05, 0x8d969e, 0, 0, 0.02, 'metal'); for (let k = 0; k < 7; k++) r.box(d - 0.3, 0.05, 0.03, 0x5b636c, 0, 0.35 + k * 0.33, 0.06, 'metal'); r.box(0.05, 2.7, 0.04, 0x1b1d21, 0, 0, 0.05); for (let k = 0; k < 8; k++) r.box((d - 0.1) / 8 - 0.02, 0.18, 0.05, k % 2 ? 0x1b1d21 : 0xf2b41a, -d / 2 + 0.05 + (k + 0.5) * (d - 0.1) / 8, 2.72, 0.05); r.picture(IT.signTexture('WINDA TOWAROWA', { bg: '#2b2f35', edge: '#f2b41a' }), 1.9, 0.42, 0, 3.15, 0.07); r.box(0.18, 0.3, 0.06, BLACK, d / 2 - 0.12, 1.2, 0.06, 'gloss'); r.box(0.07, 0.07, 0.02, 0x4ade80, d / 2 - 0.12, 1.36, 0.1, 'glow'); }); }
    });
  }
  // biurko magazyniera, wieszak na narzędzia, tablice, beczki, puste palety
  r.at(-r.hw + 0.35, 0, 0, PI / 2, () => { P.shelf(r, 2.6, 0.5, 2, { body: 0x2f5fa8, back: 0x3b424b, levels: 3, fn: fill.tools, led: false }); });
  for (const s of [-1, 1]) r.at(s * 8.6, 0, -r.hd, 0, () => r.frame(IT.posterTexture(s > 0 ? 'notice' : 'sale'), 0.8, 1.18, 0, 1.95, 0, BLACK));
  r.at(R.decor[0].minX + 0.35 - cx, 0, -r.hd + 0.4, 0, () => { for (let i = 0; i < 3; i++) { r.shade(0.6, 0.6, i * 0.68, 0); r.cyl(0.28, 0.28, 0.85, [0x2f6b8f, 0x9b3d2b, 0x2f343b][i], i * 0.68, 0, 0, 'gloss', null, 16); for (const y of [0.25, 0.55]) r.cyl(0.29, 0.29, 0.03, 0x20242a, i * 0.68, y, 0, 'gloss', null, 16); } });
  r.at((R.decor[1].minX + R.decor[1].maxX) / 2 - cx, 0, r.hd - 0.62, 0, () => { for (let i = 0; i < 5; i++) { for (const q of [-0.45, 0, 0.45]) r.box(0.12, 0.09, 1.05, 0x9b7547, q, i * 0.14, 0); for (let k = 0; k < 6; k++) r.box(1.1, 0.03, 0.13, 0xb99466, 0, i * 0.14 + 0.09, -0.46 + k * 0.184); } });
  const g = r.finish(); g.position.set(cx, R.cy + 0.01, cz); g.updateMatrixWorld(true); return g;
}
