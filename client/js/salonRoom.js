// v50: wnętrze salonu samochodowego i serwisu w Jaśle. Klocki z interiorKit.js, meble z interiorProps.js, układ: shared/salon.js.
import { SHOW, SERV, TURNTABLES, PODIUM_R, PODIUM_H, INSIDE_CAR, LIFT, BAYS } from '/shared/salon.js';
import { VEHICLE_BY_ID } from '/shared/vehicles.js';
import * as IT from './interiorTextures.js';
import * as P from './interiorProps.js';
import { faces, walls, band } from './interiors.js';

const PI = Math.PI, { STEEL, BLACK, light, fill } = P, CYAN = 0x35d6f5, OAK = 0xb98a58, OAK2 = 0xa87a4a, INK = 0x20242b;

const wallText = (t, sub) => IT.canvasTexture('salonWall:' + t, 1024, 256, (x, w, h) => {
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#20242b'; x.font = `700 ${sub ? 170 : 220}px ${IT.FONT}`; x.letterSpacing = '14px'; x.fillText(t, w / 2 + 7, sub ? h * 0.4 : h * 0.54, w - 30);
  if (sub) { x.fillStyle = '#0f8fb0'; x.font = `700 48px ${IT.FONT}`; x.letterSpacing = '9px'; x.fillText(sub, w / 2, h * 0.85, w - 60); }
});
const tvTexture = () => IT.canvasTexture('salonTV', 768, 432, (x, w, h) => {
  const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#0b3f8a'); g.addColorStop(1, '#38a4e8'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = 'rgba(255,255,255,.12)'; for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(i * 190 - 80, h); x.lineTo(i * 190 + 40, h); x.lineTo(i * 190 + 240, 0); x.lineTo(i * 190 + 120, 0); x.fill(); }
  x.fillStyle = '#fff'; x.font = `700 92px ${IT.FONT}`; x.fillText('SZERSZEŃ · ISKRA', w / 2, h * 0.36, w - 60); x.font = `700 48px ${IT.FONT}`; x.fillStyle = '#ffe07a'; x.fillText('Odbiór w bazie od ręki', w / 2, h * 0.64, w - 60); x.fillStyle = '#d7f1ff'; x.font = `700 36px ${IT.FONT}`; x.fillText('Zapytaj sprzedawcę [E]', w / 2, h * 0.84, w - 60);
});

function podium(r, x, z, def) { // okrągły obrotowy podest z cyjanową obręczą
  r.at(x, 0, z, 0, () => {
    r.shade(PODIUM_R * 1.8, PODIUM_R * 1.8, 0, 0, 0.5); r.cyl(PODIUM_R, PODIUM_R + 0.08, PODIUM_H - 0.04, INK, 0, 0, 0, 'gloss', null, 40); r.cyl(PODIUM_R - 0.12, PODIUM_R - 0.12, 0.05, 0x343a44, 0, PODIUM_H - 0.045, 0, 'gloss', null, 40);
    r.put(ringGeo(r), 'glow', CYAN, r.mat4(0, 0.2, 0, PODIUM_R + 0.045, 1.6, PODIUM_R + 0.045)); r.put(ringGeo(r), 'glow', CYAN, r.mat4(0, PODIUM_H + 0.004, 0, PODIUM_R - 0.16, 0.5, PODIUM_R - 0.16));
    // pierścień światła pod sufitem
    r.put(ringGeo(r), 'glow', 0xffffff, r.mat4(0, r.H - 0.45, 0, 2.05, 2.4, 2.05)); r.put(ringGeo(r), 'plain', INK, r.mat4(0, r.H - 0.35, 0, 2.06, 2.4, 2.06)); for (let i = 0; i < 4; i++) r.box(0.014, 0.4, 0.014, INK, Math.cos(i * PI / 2) * 2.05, r.H - 0.4, Math.sin(i * PI / 2) * 2.05);
  });
  r.lamp(x, r.H - 0.7, z, 0xffffff, 0.62, 3.8);
  r.at(x + (x < 0 ? 2.55 : -2.55), 0, z + 2.35, x < 0 ? 0.35 : -0.35, () => { r.box(0.36, 0.03, 0.3, STEEL, 0, 0, 0, 'metal'); r.cyl(0.025, 0.025, 1, STEEL, 0, 0, 0, 'metal', null, 8); r.box(0.8, 0.44, 0.03, BLACK, 0, 1.12, 0, 'gloss', [-0.3, 0, 0]); r.picture(IT.signTexture(def.name.toUpperCase(), { bg: '#0f172a', edge: '#35d6f5', sub: `${def.price.toLocaleString('pl')} $ · ${def.maxSpeed} KM/H`, w: 512, h: 256 }), 0.76, 0.38, 0, 1.125, 0.018, { rx: -0.3 }); });
}
// płaska obręcz z segmentów (promień 1, wysokość i grubość 0,05)
let RING = null;
function ringGeo() {
  if (RING) return RING; const p = [], n = [], u = [], N = 48, ri = 0.975, h = 0.02, q = (a, b, c, d, nn) => { for (const [v, m] of [[a, nn[0]], [b, nn[1]], [c, nn[1]], [a, nn[0]], [c, nn[1]], [d, nn[0]]]) { p.push(...v); n.push(...m); u.push(0, 0); } };
  for (let i = 0; i < N; i++) { const [a, b] = [i, i + 1].map((k) => [Math.cos(k / N * 2 * PI), Math.sin(k / N * 2 * PI)]), A = [a[0], 0, a[1]], B = [b[0], 0, b[1]], I = (k, y) => [k[0] * ri, y, k[1] * ri], O = (k, y) => [k[0], y, k[1]];
    q(O(b, -h), O(a, -h), O(a, h), O(b, h), [B, A]); q(I(a, -h), I(b, -h), I(b, h), I(a, h), [[-A[0], 0, -A[2]], [-B[0], 0, -B[2]]]); q(O(a, h), I(a, h), I(b, h), O(b, h), [[0, 1, 0], [0, 1, 0]]); q(I(a, -h), O(a, -h), O(b, -h), I(b, -h), [[0, -1, 0], [0, -1, 0]]); }
  return (RING = { p, n, u });
}
function laptop(r, x, y, z, ry) { r.at(x, y, z, ry, () => { r.box(0.36, 0.02, 0.25, 0x9aa3ad, 0, 0, 0, 'metal'); r.box(0.36, 0.24, 0.015, 0x3a4047, 0, 0.13, -0.15, 'gloss', [-0.25, 0, 0]); P.screen(r, 0, 0.33, 0.2, 0, 0.13, -0.139, -0.25); }); }

export function buildSalonRoom(r, b, F) {
  const FS = faces(b, F), zb = -r.hd, L = (x, z) => [x - SHOW.x, z - SHOW.z], police = false;
  r.floor('tiles', 0xf4f6f7); r.ceiling('plain', 0xe6e9ec); walls(r, FS, { wall: 'plaster', wallC: 0xeef0f1 }, { base: 0x9aa0a6, crown: INK });
  // listwy światła na suficie
  for (const x of [-8.6, -3, 3, 8.6]) { r.box(0.12, 0.05, 11, 0xffffff, x, r.H - 0.055, 0, 'glow'); for (const z of [-3.6, 3.6]) r.lamp(x, r.H - 0.4, z, 0xf4f8ff, 0.32, 3.6); }
  for (const f of FS) if (!f.holes.length && f.plane < 0 && f.alongX) band(r, f, 0.02, 0.05, 0.02, CYAN, 'glow');
  // podesty z Szerszeniem i Iskrą
  TURNTABLES.forEach((t, i) => podium(r, ...L(...t), VEHICLE_BY_ID[['p_lancer', 'p_fiesta'][i]]));
  // drewniana ściana z listew za czarnym autem, podświetlona od góry; dwa panele przy ladzie
  { const [x] = L(INSIDE_CAR.x, 0); r.box(5.4, 3.3, 0.06, 0x3a2a1c, x, 0, zb + 0.05); for (let i = 0; i < 27; i++) r.box(0.12, 3.3, 0.09, i % 2 ? OAK : OAK2, x - 2.6 + i * 0.2, 0, zb + 0.12); r.box(5.4, 0.05, 0.16, INK, x, 3.3, zb + 0.12, 'gloss'); r.box(5.3, 0.03, 0.05, 0xffe9c4, x, 3.27, zb + 0.22, 'glow'); r.lamp(x, 3.1, zb + 0.9, 0xffe2b8, 0.5, 2.6); r.lamp(x, r.H - 0.5, zb + 2.2, 0xffffff, 0.4, 3); }
  const [cx, cz] = L(-2.4, -13.3);
  for (const s of [-1, 1]) { r.box(0.9, 3.3, 0.07, OAK, cx + s * 3.05, 0, zb + 0.06, 'gloss'); for (let i = 1; i < 4; i++) r.box(0.9, 0.012, 0.075, 0x6b4a2c, cx + s * 3.05, i * 0.82, zb + 0.062); }
  r.picture(wallText('AUTO SALON', 'JASŁO'), 4.8, 1.2, cx, 3.2, zb + 0.06, { alpha: true }); r.box(5, 0.03, 0.04, CYAN, cx, 2.5, zb + 0.05, 'glow'); r.lamp(cx, 3.2, zb + 1.2, 0xffffff, 0.35, 2.6);
  for (const s of [-1, 1]) for (let i = 0; i < 1; i++) r.frame(IT.posterTexture(s > 0 ? 'city' : 'car'), 0.8, 1.18, 7.9 + s * 0.75, 2.2, zb + 0.06, 0, 0x2b2f35);
  // telewizor nad sofą
  { const [x] = L(-9, 0); r.box(2.5, 1.44, 0.07, BLACK, x, 1.75, zb + 0.06, 'gloss'); r.picture(tvTexture(), 2.38, 1.34, x, 2.47, zb + 0.1, { glow: true }); r.lamp(x, 2.4, zb + 0.8, 0x8fd0ff, 0.2, 2); }
  for (const f0 of b.furn) {
    const f = F.rect(f0);
    r.at(f.x, 0, f.z, 0, () => {
      switch (f.kind) {
        case 'counter': // lada: ciemny blat, drewniany front, listwa LED, dwa monitory
          r.shade(f.w, f.d); r.box(f.w - 0.1, f.h - 0.1, f.d - 0.12, OAK, 0, 0.04, 0, 'gloss'); for (let i = 0; i < 22; i++) r.box(0.1, f.h - 0.18, 0.03, i % 2 ? OAK : OAK2, -f.w / 2 + 0.12 + i * (f.w - 0.24) / 21, 0.08, f.d / 2 - 0.05); r.box(f.w - 0.04, 0.08, f.d - 0.06, INK, 0, 0, 0, 'gloss'); r.rbox(f.w + 0.08, 0.07, f.d + 0.06, INK, 0, f.h - 0.07, 0, 0.02, 'gloss'); r.box(f.w, 0.03, 0.03, CYAN, 0, f.h - 0.12, f.d / 2 + 0.005, 'glow');
          for (const s of [-1, 1]) r.at(s * 1.15, f.h, -0.1, PI + s * 0.12, () => { r.box(0.26, 0.015, 0.18, BLACK, 0, 0, 0, 'gloss'); r.box(0.04, 0.14, 0.03, BLACK, 0, 0, 0.02, 'gloss'); r.box(0.62, 0.38, 0.03, BLACK, 0, 0.12, 0, 'gloss'); P.screen(r, s > 0 ? 0 : 3, 0.58, 0.34, 0, 0.31, 0.018); });
          r.box(0.3, 0.02, 0.22, 0xf4f1ea, 0.2, f.h, 0.15); r.cyl(0.05, 0.045, 0.11, 0xffffff, -0.35, f.h, 0.12, 'gloss'); r.box(0.34, 0.16, 0.02, 0xf4f1ea, 1.85, f.h, 0.2, 'gloss'); break;
        case 'desk': // stanowisko doradcy: laptop, dokumenty, fotel i dwa krzesła dla klientów
          r.shade(f.w, f.d); r.rbox(f.w, 0.05, f.d, OAK, 0, f.h - 0.05, 0, 0.02, 'gloss'); for (const s of [-1, 1]) { r.box(0.06, f.h - 0.05, f.d - 0.1, INK, s * (f.w / 2 - 0.1), 0, 0, 'gloss'); } r.box(f.w - 0.3, 0.4, 0.03, INK, 0, f.h - 0.5, 0.1);
          laptop(r, -0.25, f.h, -0.08, PI - 0.2); r.box(0.21, 0.012, 0.3, 0xf7f7f4, 0.35, f.h, 0.05); r.box(0.21, 0.012, 0.3, 0xe9eef2, 0.42, f.h + 0.012, 0.02); r.cyl(0.04, 0.035, 0.1, 0xffffff, 0.68, f.h, -0.2, 'gloss');
          r.at(-0.1, 0, -0.8, 0, () => P.officeChair(r, 0x1d2a3f)); for (const s of [-1, 1]) r.at(s * 0.42, 0, 0.82, PI + s * 0.15, () => P.chair(r, 0x24446e)); break;
        case 'sofa': P.sofa(r, f.w, f.d, 0x24446e); for (const s of [-1, 1]) r.rbox(0.42, 0.36, 0.14, s > 0 ? 0xf2b632 : 0xe9edf0, s * 0.62, 0.52, 0.02, 0.05, 'plain', [-0.2, 0, 0]); break;
        case 'roundtable': r.shade(0.8, 0.8); r.cyl(0.47, 0.47, 0.04, OAK, 0, f.h - 0.04, 0, 'gloss', null, 24); r.cyl(0.04, 0.04, f.h - 0.04, INK, 0, 0, 0, 'metal'); r.cyl(0.26, 0.28, 0.03, INK, 0, 0, 0, 'metal', null, 20); for (const [x, z] of [[-0.18, 0.1], [0.2, -0.08]]) { r.cyl(0.075, 0.06, 0.012, 0xffffff, x, f.h, z, 'gloss'); r.cyl(0.04, 0.03, 0.07, 0xffffff, x, f.h + 0.012, z, 'gloss'); r.cyl(0.034, 0.034, 0.004, 0x3a2213, x, f.h + 0.078, z); } r.item([1, 7], 0.21, 0.012, 0.29, 0, f.h, 0.22); break;
        case 'coffee': r.shade(f.w, f.d); r.box(f.w, f.h, f.d, INK, 0, 0, 0, 'gloss'); r.box(f.w - 0.06, 0.03, f.d, OAK, 0, f.h, 0, 'gloss'); for (const s of [-1, 1]) r.box(0.02, 0.2, 0.02, STEEL, s * 0.06, f.h - 0.4, f.d / 2 + 0.01, 'metal'); r.box(0.42, 0.44, 0.38, 0x15181c, -0.35, f.h + 0.03, 0, 'gloss'); r.box(0.3, 0.1, 0.01, 0x35d6f5, -0.35, f.h + 0.33, 0.195, 'glow'); r.box(0.3, 0.03, 0.12, STEEL, -0.35, f.h + 0.06, 0.2, 'metal'); r.cyl(0.035, 0.03, 0.08, 0xffffff, -0.35, f.h + 0.09, 0.2, 'gloss'); for (let i = 0; i < 6; i++) r.cyl(0.035, 0.03, 0.08, 0xffffff, 0.15 + (i % 3) * 0.1, f.h + 0.03, i < 3 ? 0.05 : -0.08, 'gloss'); r.cyl(0.07, 0.07, 0.26, 0x8fc7e8, 0.55, f.h + 0.03, 0, 'gloss'); break;
        case 'autoInside': r.box(f.w + 0.5, 0.02, f.d + 0.5, 0x2a3038, 0, 0, 0, 'gloss'); r.shade(4.4, 1.7, 0, 0, 0.3); for (const s of [-1, 1]) r.box(f.w + 0.5, 0.012, 0.04, CYAN, 0, 0.018, s * (f.d / 2 + 0.23), 'glow'); break;
        case 'plant': P.plant(r, 1.35); break;
        default: break;
      }
    });
  }
  // rozsunięte drzwi wejściowe i wycieraczka
  r.box(3, 0.02, 1.1, 0x3b3f45, 0, 0, r.hd - 0.6); for (const s of [-1, 1]) r.at(s * 1.72, 0, r.hd - 0.62, 0, () => { r.box(0.05, 2.5, 1.05, 0xcfeaff, 0, 0.05, 0, 'glass'); for (const z of [-0.52, 0.52]) r.box(0.06, 2.55, 0.06, INK, 0, 0, z, 'gloss'); for (const y of [0, 2.5]) r.box(0.06, 0.08, 1.05, INK, 0, y, 0, 'gloss'); });
  void police;
}

export function buildServiceRoom(r, b, F) {
  const FS = faces(b, F), zb = -r.hd, L = (x, z) => [x - SERV.x, z - SERV.z], [lx, lz] = L(LIFT.x, LIFT.z);
  r.floor('concrete', 0xc9ced2); r.ceiling('corrugated', 0xb3bac0); walls(r, FS, { wall: 'plaster', wallC: 0xdde2e5, low: 'panel', lowC: 0x27517f }, { low: 1.2, base: INK, crown: 0x59626e, cap: 0xf2b41a });
  for (const x of [L(BAYS.open, 0)[0], L(BAYS.closed, 0)[0]]) for (const z of [-2.6, 2.2]) light.tube(r, x, z, 0xeef7ff, 0.75, PI / 2, r.H - 0.35);
  for (const s of [-1, 1]) for (let i = 0; i < 12; i++) r.box(0.12, 0.012, 0.8, i % 2 ? 0x22252a : 0xf2b41a, lx + s * 2.05, 0, -4.6 + i * 0.8);
  r.floor('concrete', 0x55585b, [lx - 0.7, lx + 0.8, lz - 1, lz + 0.7], 0.01);
  // podnośnik dwukolumnowy: kolumny, wysuwane ramiona pod autem, belka u góry
  for (const s of [-1, 1]) { r.at(lx + s * 1.62, 0, lz, 0, () => { r.box(0.6, 0.03, 0.8, 0x1f5fb8, 0, 0, 0, 'gloss'); r.box(0.32, 3.4, 0.46, 0x2b72d6, 0, 0, 0, 'gloss'); r.box(0.06, 3.2, 0.3, 0x15181c, -s * 0.15, 0.1, 0); r.box(0.36, 0.5, 0.52, 0x1f5fb8, 0, LIFT.up - 0.42, 0, 'gloss'); r.box(0.2, 0.32, 0.14, 0xf2b41a, 0, 1.2, 0.29, 'gloss'); r.box(0.05, 0.05, 0.02, 0xd7263d, 0, 1.38, 0.37, 'glow'); });
    for (const q of [-1, 1]) { r.box(1.25, 0.1, 0.12, 0x3a4047, lx + s * 1.1, LIFT.up - 0.02, lz + q * 0.62, 'metal', [0, s * q * 0.75, 0]); r.cyl(0.08, 0.08, 0.1, BLACK, lx + s * 0.66, LIFT.up + 0.02, lz + q * 1.05); } }
  r.box(3.5, 0.16, 0.24, 0x1f5fb8, lx, 3.4, lz, 'gloss');
  for (const f0 of b.furn) {
    const f = F.rect(f0), [LL, D] = [Math.max(f.w, f.d), Math.min(f.w, f.d)];
    r.at(f.x, 0, f.z, f.d > f.w && f.kind === 'workbench' ? -PI / 2 : 0, () => {
      if (f.kind === 'workbench') { P.table(r, LL, D, f.h, 0x8a6a45); fill.tools(r, -LL / 2 + 0.2, LL / 2 - 0.2, f.h, D, 0.4); r.box(LL, 1.1, 0.05, 0x3b424b, 0, 1.15, -D / 2 - 0.02); for (let x = -LL / 2 + 0.25; x < LL / 2 - 0.1; x += 0.28) { const h = r.R(0.3, 0.6); r.box(0.05, h, 0.02, r.pick([STEEL, 0xb91c1c, 0x9aa3ad]), x, 2.15 - h, -D / 2 + 0.03, 'metal'); } }
      else if (f.kind === 'toolshelf') P.shelf(r, f.w, f.d, f.h, { body: 0x2f5fa8, back: 0x3b424b, levels: 4, fn: (q, a, c, y, d, h, k) => (k === 3 ? fill.cartons : fill.tools)(q, a, c, y, d, h), led: false });
      else if (f.kind === 'tires') P.tires(r, f.h > 1 ? 5 : 4);
      else if (f.kind === 'toolcart') { r.shade(f.w, f.d); r.box(f.w, f.h - 0.15, f.d, 0xc81e2e, 0, 0.12, 0, 'gloss'); for (let i = 0; i < 4; i++) { r.box(f.w - 0.06, 0.015, 0.01, 0x15181c, 0, 0.28 + i * 0.17, f.d / 2 + 0.002); r.box(0.3, 0.02, 0.03, STEEL, 0, 0.35 + i * 0.17, f.d / 2 + 0.015, 'metal'); } for (const s of [-1, 1]) for (const q of [-1, 1]) r.cyl(0.05, 0.05, 0.04, BLACK, s * 0.27, 0.06, q * 0.18, 'plain', [0, 0, PI / 2]); fill.tools(r, -0.3, 0.3, f.h - 0.03, f.d, 0.3); }
    });
  }
  r.picture(IT.signTexture('SERWIS', { bg: '#20242b', edge: '#ffb52e', fg: '#ffb52e' }), 2.6, 0.65, 2.7, 3.35, zb + 0.07); r.frame(IT.posterTexture('car'), 0.8, 1.18, -0.3, 2.35, zb + 0.06, 0, BLACK);
  for (let i = 0; i < 2; i++) r.at(4.4 - i * 0.7, 0, zb + 2.0, 0, () => {});
}
