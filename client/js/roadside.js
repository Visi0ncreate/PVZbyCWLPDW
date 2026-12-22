// Infrastruktura drogowa: działająca sygnalizacja, znaki, tablice kierunkowe, przystanki z reklamami i billboardy.
// Wygląd świateł liczy shader z czasu rundy (TRAFFIC_TIME) wg tych samych faz co auta NPC na serwerze (shared/traffic.js).
// Znaki i reklamy są rysowane w kodzie na dwóch atlasach; wszystkie tarcze w okolicy to jedno wywołanie rysowania.
import * as THREE from 'three';
import { heightAt } from '/shared/map.js';
import { roadsideOf } from '/shared/roadside.js';
import { trafficOf, streetClearance, SIGNAL, SIGNAL_CYCLE } from '/shared/traffic.js';
import { Geo, WHITE, Z4, hb } from './geo.js';
import { lam } from './materials.js';
import { baldHead } from './lysy.js';

export const TRAFFIC_TIME = { value: 0 }; // czas rundy modulo cykl świateł (s)
export const setTrafficTime = (t) => { TRAFFIC_TIME.value = ((t % SIGNAL_CYCLE) + SIGNAL_CYCLE) % SIGNAL_CYCLE; };

// ------------------------------------------------------------------ atlasy
const FONT = 'Rajdhani, system-ui, sans-serif';
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const texture = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const poly = (x, pts, fill) => { x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.fillStyle = fill; x.fill(); };
const disc = (x, r, fill, cx = 128, cy = 128) => { x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fillStyle = fill; x.fill(); };
const rrect = (x, a, b, w, h, r, fill) => { x.beginPath(); x.roundRect(a, b, w, h, r); x.fillStyle = fill; x.fill(); };
const label = (x, s, cx, cy, px, fill, max, weight = 700) => { x.font = `${weight} ${px}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = fill; x.fillText(s, cx, cy, max); };
const RED = '#c8191e', YEL = '#ffd21f', BLUE = '#0b57a4', INK = '#111';
const warn = (f) => (x) => { poly(x, [[128, 14], [250, 226], [6, 226]], RED); poly(x, [[128, 54], [216, 206], [40, 206]], YEL); x.strokeStyle = x.fillStyle = INK; x.lineWidth = 15; x.lineCap = 'round'; f(x); };
const limit = (n) => (x) => { disc(x, 122, RED); disc(x, 92, '#fff'); label(x, n, 128, 138, 124, INK, 150); };
const bend = (s) => (x) => { x.beginPath(); x.moveTo(128 - s * 22, 194); x.quadraticCurveTo(128 - s * 24, 140, 128 + s * 12, 122); x.stroke(); poly(x, [[128 + s * 36, 108], [128 + s * 2, 102], [128 + s * 20, 142]], INK); };
const houses = (x) => { x.fillStyle = INK; x.fillRect(34, 128, 188, 62); for (const [a, w, h] of [[40, 44, 34], [92, 62, 62], [164, 52, 40]]) { x.fillRect(a, 130 - h, w, h); poly(x, [[a - 5, 131 - h], [a + w / 2, 106 - h], [a + w + 5, 131 - h]], INK); } };
const SIGNS = {
  yield: (x) => { poly(x, [[6, 26], [250, 26], [128, 240]], RED); poly(x, [[48, 50], [208, 50], [128, 190]], YEL); },
  stop: (x) => { const o = (r) => Array.from({ length: 8 }, (_, k) => [128 + Math.cos((k + 0.5) * Math.PI / 4) * r, 128 + Math.sin((k + 0.5) * Math.PI / 4) * r]); poly(x, o(127), '#fff'); poly(x, o(117), RED); label(x, 'STOP', 128, 136, 92, '#fff', 190); },
  prio: (x) => { const d = (r) => [[128, 128 - r], [128 + r, 128], [128, 128 + r], [128 - r, 128]]; poly(x, d(124), '#fff'); poly(x, d(114), INK); poly(x, d(108), '#fff'); poly(x, d(80), YEL); },
  zebra: (x) => { rrect(x, 8, 8, 240, 240, 16, BLUE); poly(x, [[128, 30], [226, 212], [30, 212]], '#fff'); x.strokeStyle = x.fillStyle = INK; x.lineWidth = 13; x.lineCap = 'round'; disc(x, 12, INK, 128, 92); x.beginPath(); x.moveTo(126, 112); x.lineTo(122, 150); x.lineTo(100, 184); x.moveTo(122, 150); x.lineTo(144, 184); x.moveTo(104, 138); x.lineTo(126, 118); x.lineTo(150, 136); x.stroke(); for (let k = 0; k < 5; k++) x.fillRect(58 + k * 30, 192, 18, 12); },
  bus: (x) => { rrect(x, 28, 8, 200, 240, 14, BLUE); rrect(x, 50, 34, 156, 188, 8, '#fff'); rrect(x, 78, 62, 100, 110, 12, INK); rrect(x, 88, 80, 80, 44, 4, '#fff'); for (const a of [98, 158]) { disc(x, 8, '#fff', a, 148); x.fillStyle = INK; x.fillRect(a - 10, 168, 20, 18); } },
  parking: (x) => { rrect(x, 8, 8, 240, 240, 16, BLUE); label(x, 'P', 128, 142, 210, '#fff'); },
  rondo: (x) => { disc(x, 122, '#fff'); disc(x, 114, BLUE); x.strokeStyle = '#fff'; x.lineWidth = 18; for (let k = 0; k < 3; k++) { const a = k * 2.094 + 0.5, e = a - 1.35, r = 66, u = 128 + Math.cos(e) * r, v = 128 + Math.sin(e) * r, tx = Math.sin(e), tz = -Math.cos(e); x.beginPath(); x.arc(128, 128, r, a, e, true); x.stroke(); poly(x, [[u + Math.cos(e) * 28, v + Math.sin(e) * 28], [u - Math.cos(e) * 28, v - Math.sin(e) * 28], [u + tx * 38, v + tz * 38]], '#fff'); } }, // C-12 ruch okrężny
  noStop: (x) => { disc(x, 122, RED); disc(x, 98, BLUE); x.strokeStyle = RED; x.lineWidth = 22; x.beginPath(); x.moveTo(58, 58); x.lineTo(198, 198); x.moveTo(198, 58); x.lineTo(58, 198); x.stroke(); },
  l40: limit('40'), l50: limit('50'), l70: limit('70'), l80: limit('80'), l90: limit('90'),
  right: warn(bend(1)), left: warn(bend(-1)),
  lights: warn((x) => { rrect(x, 106, 92, 44, 104, 10, INK); disc(x, 14, '#e02020', 128, 110); disc(x, 14, '#ffb000', 128, 144); disc(x, 14, '#19a34a', 128, 178); }),
  deer: warn((x) => { x.lineWidth = 9; poly(x, [[86, 150], [150, 136], [164, 104], [178, 108], [172, 124], [160, 160], [96, 170]], INK); x.beginPath(); for (const [a, b, c, d] of [[94, 164, 80, 194], [104, 166, 112, 196], [150, 156, 174, 184], [142, 158, 146, 194], [166, 106, 154, 84], [168, 106, 178, 82]]) { x.moveTo(a, b); x.lineTo(c, d); } x.stroke(); }),
  // D-51 „automatyczna kontrola prędkości”: niebieska, pionowa tablica z białym aparatem i falami radaru
  radar: (x) => {
    rrect(x, 26, 2, 204, 252, 14, '#fff'); rrect(x, 32, 8, 192, 240, 10, BLUE);
    rrect(x, 50, 66, 118, 78, 10, '#fff'); rrect(x, 84, 50, 50, 24, 6, '#fff'); disc(x, 30, BLUE, 109, 106); disc(x, 20, '#fff', 109, 106); disc(x, 10, BLUE, 109, 106); x.fillStyle = BLUE; x.fillRect(146, 76, 14, 10);
    x.strokeStyle = '#fff'; x.lineWidth = 8; x.lineCap = 'round'; for (const r of [16, 32]) { x.beginPath(); x.arc(172, 106, r, -0.8, 0.8); x.stroke(); }
    label(x, 'KONTROLA', 128, 178, 40, '#fff', 172); label(x, 'PRĘDKOŚCI', 128, 214, 40, '#fff', 172);
  },
  town: (x) => { rrect(x, 4, 48, 248, 160, 12, '#fff'); x.strokeStyle = INK; x.lineWidth = 5; x.strokeRect(14, 58, 228, 140); houses(x); },
  townEnd: (x) => { SIGNS.town(x); x.strokeStyle = RED; x.lineWidth = 16; x.beginPath(); x.moveTo(20, 194); x.lineTo(236, 62); x.stroke(); },
};
const SN = Object.keys(SIGNS), SC = 5, SR = Math.ceil(SN.length / SC);
function signAtlas() {
  const S = 192, [c, x] = canvas(SC * S, SR * S);
  SN.forEach((k, i) => { x.save(); x.translate((i % SC) * S, Math.floor(i / SC) * S); x.scale(S / 256, S / 256); SIGNS[k](x); x.restore(); });
  return texture(c);
}
const signUV = (k) => { const i = SN.indexOf(k), u = i % SC, v = Math.floor(i / SC); return [u / SC, 1 - (v + 1) / SR, (u + 1) / SC, 1 - v / SR]; };

// Reklamy: 8 szerokich (billboardy) i 6 pionowych (wiaty, gabloty)
const grad = (x, w, h, a, b) => { const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(0, 0, w, h); };
const carShape = (x, px, py, k, col) => { x.save(); x.translate(px, py); x.scale(k, k); x.fillStyle = col; x.beginPath(); x.moveTo(-100, 0); x.lineTo(-98, -26); x.quadraticCurveTo(-90, -36, -56, -38); x.quadraticCurveTo(-30, -68, 0, -68); x.quadraticCurveTo(36, -68, 54, -38); x.quadraticCurveTo(98, -34, 100, -12); x.lineTo(100, 0); x.fill(); x.fillStyle = '#cfe3ee'; x.beginPath(); x.moveTo(-46, -39); x.quadraticCurveTo(-26, -61, -4, -61); x.lineTo(-4, -39); x.moveTo(4, -39); x.lineTo(4, -61); x.quadraticCurveTo(28, -60, 42, -39); x.fill(); for (const a of [-58, 58]) { disc(x, 18, '#15171a', a, 0); disc(x, 9, '#b8bec5', a, 0); } x.restore(); };
const hills = (x, w, h, y, col, k) => { x.fillStyle = col; x.beginPath(); x.moveTo(0, h); for (let i = 0; i <= 12; i++) x.lineTo(w * i / 12, y - (i % 2 ? k : 0) * (0.6 + 0.4 * Math.sin(i * 7.3))); x.lineTo(w, h); x.fill(); };
const WIDE = [
  (x, w, h) => { grad(x, w, h, '#0f172a', '#7f1d1d'); carShape(x, w * 0.74, h * 0.72, 1.5, '#e02424'); label(x, 'SALON JASŁO', w * 0.3, h * 0.3, 62, '#fff', w * 0.52); label(x, 'Nowa Fiesta od ręki', w * 0.3, h * 0.54, 40, '#fbbf24', w * 0.52); label(x, 'jazda próbna gratis', w * 0.3, h * 0.74, 30, '#e5e7eb', w * 0.5, 500); },
  (x, w, h) => { grad(x, w, h, '#fbbf24', '#f59e0b'); label(x, 'ZWOLNIJ!', w * 0.36, h * 0.36, 92, INK, w * 0.62); label(x, 'Fotoradar nie śpi', w * 0.36, h * 0.68, 44, INK, w * 0.62); disc(x, 100, RED, w * 0.83, h / 2); disc(x, 76, '#fff', w * 0.83, h / 2); label(x, '80', w * 0.83, h * 0.53, 104, INK); },
  (x, w, h) => { grad(x, w, h, '#0c4a6e', '#38bdf8'); hills(x, w, h, h * 0.8, '#e0f2fe', 130); hills(x, w, h, h * 0.95, '#1e3a2b', 60); label(x, 'TATRY z lotu ptaka', w / 2, h * 0.24, 66, '#fff', w * 0.9); label(x, 'loty paralotnią codziennie', w / 2, h * 0.46, 36, '#fef9c3', w * 0.8); },
  (x, w, h) => { grad(x, w, h, '#f8fafc', '#cbd5e1'); x.fillStyle = '#1e50a0'; x.fillRect(0, h * 0.72, w, h * 0.28); label(x, 'ROTEX', w * 0.34, h * 0.36, 120, '#1e50a0', w * 0.6); label(x, 'Towar prosto z magazynu', w / 2, h * 0.87, 42, '#fff', w * 0.9); for (const [a, b] of [[0.7, 0.4], [0.84, 0.4], [0.77, 0.14]]) { x.fillStyle = '#b9824a'; x.fillRect(w * a, h * b, w * 0.13, h * 0.26); x.fillStyle = '#e8d3a8'; x.fillRect(w * (a + 0.055), h * b, w * 0.02, h * 0.26); } },
  (x, w, h) => { grad(x, w, h, '#1f1147', '#831843'); label(x, 'JUBILER', w * 0.4, h * 0.34, 92, '#fde68a', w * 0.7); label(x, 'Wieża Wschodnia, Jasło', w * 0.4, h * 0.66, 42, '#fff', w * 0.7); const X = w * 0.84, Y = h * 0.5; poly(x, [[X - 80, Y - 26], [X - 46, Y - 66], [X + 46, Y - 66], [X + 80, Y - 26], [X, Y + 76]], '#a5f3fc'); poly(x, [[X - 32, Y - 26], [X, Y - 66], [X + 32, Y - 26], [X, Y + 76]], '#ecfeff'); },
  (x, w, h) => { grad(x, w, h, '#14532d', '#65a30d'); disc(x, 80, '#fde047', w * 0.86, h * 0.3); hills(x, w, h, h * 0.92, '#a16207', 30); label(x, 'BIEŹDZIADKA', w * 0.4, h * 0.34, 84, '#fff', w * 0.7); label(x, 'jajka, mleko i ziemniaki od rolnika', w * 0.42, h * 0.62, 36, '#fef9c3', w * 0.76); },
  (x, w, h) => { grad(x, w, h, '#111827', '#1d4ed8'); label(x, 'RADIO WYSPA', w * 0.42, h * 0.36, 82, '#fff', w * 0.74); label(x, '98,7 FM  •  hity na każdy pościg', w * 0.42, h * 0.66, 38, '#93c5fd', w * 0.74); x.strokeStyle = '#facc15'; x.lineWidth = 12; for (const r of [30, 60, 90]) { x.beginPath(); x.arc(w * 0.86, h * 0.62, r, -2.5, -0.64); x.stroke(); } disc(x, 13, '#facc15', w * 0.86, h * 0.62); },
  (x, w, h) => { grad(x, w, h, '#7c2d12', '#fb923c'); label(x, 'KEBAB U SZWAGRA', w * 0.4, h * 0.36, 74, '#fff', w * 0.72); label(x, 'Gamrat, czynne do ostatniego klienta', w * 0.4, h * 0.66, 36, '#ffedd5', w * 0.72); poly(x, [[w * 0.8, h * 0.2], [w * 0.94, h * 0.2], [w * 0.87, h * 0.86]], '#e9c48a'); for (const [a, b, c] of [[0.83, 0.24, '#7a3b16'], [0.87, 0.2, '#4d7c0f'], [0.91, 0.24, '#b91c1c'], [0.865, 0.3, '#7a3b16']]) disc(x, 22, c, w * a, h * b); },
];
const TALL = [
  (x, w, h) => { grad(x, w, h, '#0b2f66', '#1d4ed8'); label(x, 'POLICJA', w / 2, h * 0.2, 62, '#fff', w * 0.86); label(x, 'Widziałeś', w / 2, h * 0.42, 44, '#bfdbfe', w * 0.86); label(x, 'złodzieja?', w / 2, h * 0.54, 44, '#bfdbfe', w * 0.86); label(x, '112', w / 2, h * 0.78, 120, '#fde047', w * 0.86); },
  (x, w, h) => { grad(x, w, h, '#fff7ed', '#fdba74'); rrect(x, w * 0.28, h * 0.3, w * 0.38, h * 0.32, 14, '#fff'); x.strokeStyle = '#fff'; x.lineWidth = 14; x.beginPath(); x.arc(w * 0.68, h * 0.44, 26, -1.5, 1.5); x.stroke(); rrect(x, w * 0.31, h * 0.32, w * 0.32, h * 0.05, 6, '#4a2512'); label(x, 'KAWA', w / 2, h * 0.16, 76, '#7c2d12', w * 0.86); label(x, 'na wynos', w / 2, h * 0.76, 46, '#7c2d12', w * 0.86); },
  (x, w, h) => { grad(x, w, h, '#052e16', '#16a34a'); disc(x, 66, '#f8fafc', w / 2, h * 0.52); for (let k = 0; k < 5; k++) disc(x, 14, INK, w / 2 + Math.cos(k * 1.257 - 1.57) * 44, h * 0.52 + Math.sin(k * 1.257 - 1.57) * 44); disc(x, 18, INK, w / 2, h * 0.52); label(x, 'DERBY', w / 2, h * 0.15, 70, '#fff', w * 0.86); label(x, 'Jasło – Krosno', w / 2, h * 0.28, 34, '#bbf7d0', w * 0.86); label(x, 'niedziela 17:00', w / 2, h * 0.85, 36, '#fde047', w * 0.86); },
  (x, w, h) => { grad(x, w, h, '#4c0519', '#e11d48'); label(x, 'KINO', w / 2, h * 0.17, 84, '#fff', w * 0.86); label(x, 'WIELKI SKOK', w / 2, h * 0.38, 46, '#fde047', w * 0.9); label(x, 'NA WIEŻĘ', w / 2, h * 0.5, 46, '#fde047', w * 0.9); x.fillStyle = '#111'; x.fillRect(w * 0.36, h * 0.6, w * 0.28, h * 0.4); x.fillStyle = '#fde047'; for (let i = 0; i < 3; i++) for (let j = 0; j < 5; j++) if ((i * 3 + j) % 4) x.fillRect(w * (0.4 + i * 0.075), h * (0.64 + j * 0.07), w * 0.045, h * 0.04); },
  (x, w, h) => { grad(x, w, h, '#ecfeff', '#67e8f9'); label(x, 'LODY', w / 2, h * 0.15, 80, '#0e7490', w * 0.86); poly(x, [[w * 0.3, h * 0.52], [w * 0.7, h * 0.52], [w / 2, h * 0.88]], '#d19a5b'); disc(x, 46, '#f9a8d4', w * 0.4, h * 0.46); disc(x, 46, '#fef3c7', w * 0.6, h * 0.46); disc(x, 46, '#7c4a2a', w / 2, h * 0.35); },
  (x, w, h) => { grad(x, w, h, '#f1f5f9', '#94a3b8'); carShape(x, w / 2, h * 0.52, 0.95, '#1d4ed8'); label(x, 'TUNING', w / 2, h * 0.18, 66, '#111827', w * 0.86); label(x, 'silnik • pancerz', w / 2, h * 0.7, 32, '#111827', w * 0.86); label(x, '• lakier •', w / 2, h * 0.8, 32, '#111827', w * 0.86); },
];
const AW = 1536, AH = 1648;
const wideUV = (i) => { const u = (i % 2) / 2, y = Math.floor(i / 2) * 316; return [u + 1 / AW, 1 - (y + 315) / AH, u + 0.5 - 1 / AW, 1 - (y + 1) / AH]; };
const tallUV = (i) => [i / 6 + 1 / AW, 1 - (1264 + 383) / AH, (i + 1) / 6 - 1 / AW, 1 - 1265 / AH];
function adAtlas() {
  const [c, x] = canvas(AW, AH), put = (f, a, b, w, h) => { x.save(); x.beginPath(); x.rect(a, b, w, h); x.clip(); x.translate(a, b); f(x, w, h); x.restore(); };
  WIDE.forEach((f, i) => put(f, (i % 2) * 768, Math.floor(i / 2) * 316, 768, 316)); TALL.forEach((f, i) => put(f, i * 256, 1264, 256, 384));
  return texture(c);
}

// v45: plakat Łysego w poziomie – ten sam plakat, który wiesza się w misji, a obok hasło i rysunkowa głowa
function lysyWideTexture() {
  const W = 1024, H = 420, [c, x] = canvas(W, H), t = texture(c), img = new Image();
  const draw = () => {
    grad(x, W, H, '#f8fafc', '#dbe4ee'); x.fillStyle = '#b91c1c'; x.fillRect(0, H - 74, W, 74); x.fillStyle = '#0b1f44'; x.fillRect(0, H - 84, W, 10);
    label(x, 'GŁOSUJ NA', 500, 92, 66, '#0b1f44', 380); label(x, 'ŁYSEGO!', 500, 200, 118, '#b91c1c', 400); label(x, 'Nr 1 na liście · Kopaniny', 500, 288, 34, '#0b1f44', 380); label(x, 'Liczę na TWÓJ głos', W / 2 + 90, H - 34, 44, '#fff', 640);
    baldHead(x, 850, 158, 112);
    if (img.complete && img.naturalWidth) { const h = H - 28, w = h * img.naturalWidth / img.naturalHeight; x.fillStyle = 'rgba(11,31,68,0.35)'; x.fillRect(22, 20, w, h); x.drawImage(img, 14, 14, w, h); }
    t.needsUpdate = true;
  };
  img.onload = draw; img.src = '/img/plakat-lysy.jpg'; draw(); return t;
}

// ------------------------------------------------------------------ sygnalizatory: soczewki
// Kolor instancji to dane: r – przesunięcie fazy skrzyżowania, g – oś (0/1), b – która lampa (0 czerwona, 1 żółta, 2 zielona).
function lensMaterial() {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff }), f = (n) => n.toFixed(2);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTraffic = TRAFFIC_TIME;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTraffic;').replace('#include <color_vertex>', `#include <color_vertex>
      #ifdef USE_INSTANCING_COLOR
        float tt = mod(uTraffic + instanceColor.r + instanceColor.g * ${f(SIGNAL_CYCLE / 2)}, ${f(SIGNAL_CYCLE)});
        float gr = step(tt, ${f(SIGNAL.green)}), ye = step(tt, ${f(SIGNAL.green + SIGNAL.yellow)}) * (1.0 - gr), soon = step(${f(SIGNAL_CYCLE - 1.2)}, tt);
        float isR = step(instanceColor.b, 0.5), isG = step(1.5, instanceColor.b), isY = 1.0 - isR - isG;
        float on = isR * (1.0 - gr - ye) + isY * min(1.0, ye + soon) + isG * gr;
        vec3 lit = isR * vec3(1.0, 0.05, 0.03) + isY * vec3(1.0, 0.55, 0.02) + isG * vec3(0.03, 0.95, 0.35);
        vColor.rgb = lit * mix(0.07, 2.2, on);
      #endif`);
  };
  m.customProgramCacheKey = () => 'signal-lens';
  return m;
}

// Tarcze elementu: [rodzaj, x, y, z, yaw, szer., wys., uv, wysunięcie przed słupek]. Element w (0,0,0) z yaw 0 daje układ lokalny.
export function itemFaces(q) {
  if (q.board) return [['dir', q.x, q.y + 2.75, q.z, q.yaw, 3.3, 1.24, q.uv, 0.09]];
  if (q.bus) return [0, Math.PI].map((a) => ['sign', q.x, q.y + 2.55, q.z, q.yaw + a, 0.7, 0.7, signUV('bus'), 0.05]); // znak widać z jezdni w obie strony
  return (q.signs || []).map((n, i) => ['sign', q.x, q.y + 2.62 - i * 0.78, q.z, q.yaw, 0.78, 0.78, signUV(n), 0.05]);
}
export function faceQuad(geo, x, y, z, yaw, w, h, uv, fwd = 0.05) {
  const s = Math.sin(yaw), c = Math.cos(yaw), P = (a, b) => [x + c * a + s * fwd, y + b, z - s * a + c * fwd], [u0, v0, u1, v1] = uv;
  geo.quad(P(-w / 2, -h / 2), P(w / 2, -h / 2), P(w / 2, h / 2), P(-w / 2, h / 2), [s, 0, c], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], WHITE);
}

// ------------------------------------------------------------------ rozmieszczenie
// add(model, x, y, z, yaw) – słupy i maszty (instancje z MODELS w street.js); cityAds – gabloty na chodnikach [x, z, y, yaw]
export function buildRoadside(root, map, add, cityAds = []) {
  const T = trafficOf(map), { nearHwy } = streetClearance(map), H = (x, z) => heightAt(map, x, z);
  const walk = (x, z) => map.sidewalks.find((s) => x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1), ground = (x, z) => { const s = walk(x, z); return s ? s.y + 0.16 : H(x, z); };
  const inBuilding = (x, z, m) => map.buildings.some((b) => Math.abs(x - b.x) < b.w / 2 + m && Math.abs(z - b.z) < b.d / 2 + m);
  const inTown = (x, z, m = 12) => map.towns.some((t) => x > t.minX - m && x < t.maxX + m && z > t.minZ - m && z < t.maxZ + m), inBase = (x, z, m = 10) => map.allBases.some((b) => Math.abs(x - b.x) < b.halfW + m && Math.abs(z - b.z) < b.halfD + m);
  const onBridge = (x, z, m = 6) => map.bridges.some((b) => x > b.minX - m && x < b.maxX + m && z > b.minZ - m && z < b.maxZ + m);
  // tarcze i reklamy w kawałkach mapy (jeden kawałek = jedno wywołanie rysowania)
  const cells = { sign: new Map(), ad: new Map(), lysy: new Map(), poster: new Map(), dir: new Map() };
  const face = (id, kind, x, y, z, yaw, w, h, uv, fwd = 0.05) => {
    const k = `${Math.floor(x / 260)},${Math.floor(z / 260)}`; if (!cells[kind].has(k)) cells[kind].set(k, Object.assign(new Geo(), { ids: [] })); cells[kind].get(k).ids.push(id);
    faceQuad(cells[kind].get(k), x, y, z, yaw, w, h, uv, fwd);
  };
  const R = (x, z, q) => hb(Math.round(x * 3 + z * 7) & 0xffff, q);

  // --- znaki, sygnalizatory i tablice wg wspólnej listy (shared/roadside.js); ids – numer elementu, żeby dało się go przewrócić (breakables.js)
  const { items } = roadsideOf(map), boards = items.filter((q) => q.board), rowsN = Math.max(1, Math.ceil(boards.length / 5));
  boards.forEach((q, i) => { const u = i % 5, v = Math.floor(i / 5); q.uv = [u / 5, 1 - (v + 1) / rowsN, (u + 1) / 5, 1 - v / rowsN]; });
  for (const q of items) { add(q.kind, q.x, q.y, q.z, q.yaw, q.i); for (const f of itemFaces(q)) face(q.i, ...f); }
  const lens = [], lensIds = [];
  for (const q of items) if (q.sig) {
    const c = Math.cos(q.yaw), s = Math.sin(q.yaw);
    for (const [lx, ly] of [[0, 2.75], [-q.sig.arm, 5.35]]) for (let k = 0; k < 3; k++) { lens.push([q.x + c * lx + s * 0.3, q.y + ly + (1 - k) * 0.3, q.z - s * lx + c * 0.3, q.yaw, q.sig.off, q.sig.group, k]); lensIds.push(q.i); }
  }
  // linie zatrzymania na szosach (w miastach rysuje je street.js)
  const lines = new Geo(), lc = new THREE.Color(0xe6e4dc);
  for (const n of T.nodes) if (n.sig) for (const a of n.arms) {
    if (a.e.street || inTown(n.x + a.dx * a.stop, n.z + a.dz * a.stop, 4)) continue;
    const p = (d, o) => { const x = n.x + a.dx * d + a.dz * o, z = n.z + a.dz * d - a.dx * o; return [x, H(x, z) + 0.15, z]; };
    for (let o = 0.3; o < 5.3; o += 1) lines.quad(p(a.stop + 0.4, o), p(a.stop + 0.4, o + 1), p(a.stop, o + 1), p(a.stop, o), [0, 1, 0], Z4, lc);
  }

  { // atlas tablic: 5 kolumn
    const W = 384, Hh = 144, [cv, x] = canvas(W * 5, Hh * rowsN);
    boards.forEach(({ board: b }, i) => {
      const cx = (i % 5) * W, cy = Math.floor(i / 5) * Hh; x.save(); x.translate(cx, cy);
      x.fillStyle = '#0a6b3d'; x.fillRect(0, 0, W, Hh); x.strokeStyle = '#fff'; x.lineWidth = 5; x.beginPath(); x.roundRect(7, 7, W - 14, Hh - 14, 12); x.stroke();
      if (b.town) label(x, b.town, W / 2, Hh / 2 + 5, 82, '#fff', W - 50);
      else b.rows.forEach((r, k) => {
        const h = (Hh - 22) / b.rows.length, y = 11 + h * (k + 0.5), fs = Math.min(46, h * 0.98); x.font = `700 ${fs}px ${FONT}`; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.textAlign = 'left'; x.fillText(r.name, 66, y + 3, 210); x.textAlign = 'right'; x.fillText((r.d / 1000).toFixed(1).replace('.', ',') + ' km', W - 20, y + 3, 100);
        x.save(); x.translate(38, y); x.rotate(r.dir * Math.PI / 2); poly(x, [[0, -16], [13, 0], [5, 0], [5, 16], [-5, 16], [-5, 0], [-13, 0]], '#fff'); x.restore();
      });
      x.restore();
    });
    cells.dirTex = texture(cv);
  }

  // --- przystanki: wiata z plakatem, słupek z rozkładem, kosz
  for (const s of T.stops) {
    const y = ground(s.x, s.z), c = Math.cos(s.yaw), n = Math.sin(s.yaw), P = (a, b) => [s.x + c * a + n * b, s.z - n * a + c * b];
    add('stop', s.x, y, s.z, s.yaw); add('bin', ...((p) => [p[0], y, p[1]])(P(2.05, -0.3)), s.yaw);
    const ad = Math.floor(s.h * 997) % 6, q = P(1.68, 0); for (const k of [1, -1]) face(-1, 'poster', q[0], y + 1.3, q[1], s.yaw + k * Math.PI / 2, 1.06, 1.62, tallUV((ad + (k > 0 ? 0 : 3)) % 6), 0.07);
  }

  cityAds.forEach(([x, z, y, yaw], i) => { for (const k of [0, 1]) face(-1, 'poster', x, y + 1.55, z, yaw + k * Math.PI, 1.16, 1.74, tallUV((i * 5 + k * 2) % 6), 0.09); });

  // --- billboardy: przy szosach (ok. co 300 m) i na dachach kamienic w centrach
  const used = map.props.filter((p) => p.type === 'billboard').map((p) => [p.x, p.z]); let ad = 0;
  const flat = (x, z) => map.flats.some((f) => Math.abs(x - f.x) < f.hw + 6 && Math.abs(z - f.z) < f.hd + 6), farm = (x, z) => map.fields.some((f) => Math.abs(x - f.x) < f.w / 2 + 5 && Math.abs(z - f.z) < f.d / 2 + 5);
  let nb = 0; // v45: co trzecia tablica (przy szosie albo na dachu) wisi z plakatem Łysego
  const wide = (x, y, z, yaw, cy, w = 7.7) => { if (nb++ % 3 === 1) { for (const k of [0, 1]) face(-1, 'lysy', x, y + cy, z, yaw + k * Math.PI, w, w * 0.411, [0, 0, 1, 1], 0.2); return; } for (const k of [0, 1]) face(-1, 'ad', x, y + cy, z, yaw + k * Math.PI, w, w * 0.411, wideUV(ad++ % 8), 0.2); };
  for (const rl of map.roadLines) if (!rl.mountain) for (const sg of rl.segs) {
    const L = Math.hypot(sg.bx - sg.ax, sg.bz - sg.az), dx = (sg.bx - sg.ax) / L, dz = (sg.bz - sg.az) / L;
    for (let d = 45; d < L - 40; d += 24) {
      const side = R(d, sg.ax, 21) < 0.5 ? 1 : -1, x = sg.ax + dx * d - dz * 14 * side, z = sg.az + dz * d + dx * 14 * side, y = H(x, z);
      if (y < 1 || used.some(([a, b]) => Math.hypot(a - x, b - z) < 270) || inTown(x, z, 14) || inBase(x, z, 25) || onBridge(x, z, 14) || flat(x, z) || farm(x, z) || nearHwy(x, z, 12) || inBuilding(x, z, 8) || map.trees.some((t) => Math.hypot(t.x - x, t.z - z) < 6.5) || Math.abs(H(x + dz * 3, z - dx * 3) - y) > 1.2) continue;
      const yaw = Math.atan2(-dx * side, -dz * side) + 0.3; used.push([x, z]); add('billboard', x, y - 0.3, z, yaw); wide(x, y - 0.3, z, yaw, 5.6); break;
    }
  }
  const roofs = [];
  for (const b of map.buildings) {
    if (b.kind !== 'house' || b.townId == null || b.roof === 'gable' || !b.facing || b.enter || b.tower != null || b.h < 9 || b.h > 26) continue;
    const [fx, fz] = b.facing, w = fx ? b.d : b.w; if (w < 9.5 || R(b.x, b.z, 33) > 0.35) continue;
    if (roofs.some(([x, z]) => Math.hypot(x - b.x, z - b.z) < 120)) continue; roofs.push([b.x, b.z]);
    const x = b.x + fx * (b.w / 2 - 1.3), z = b.z + fz * (b.d / 2 - 1.3), y = b.y0 + b.h, yaw = Math.atan2(fx, fz); add('roofBoard', x, y, z, yaw); wide(x, y, z, yaw, 3.05);
  }

  // --- siatki
  const mesh = (g, m, cull) => { const o = new THREE.Mesh(g, m); o.userData.cull = cull; o.userData.noAO = true; root.add(o); return o; };
  const back = (m, key) => { m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\nif (!gl_FrontFacing) diffuseColor.rgb = vec3(0.32, 0.34, 0.36);'); }; m.customProgramCacheKey = () => key; return m; };
  const mats = { sign: back(lam({ map: signAtlas(), alphaTest: 0.5, side: THREE.DoubleSide }), 'sign-back'), dir: lam({ map: cells.dirTex }), ad: lam({ map: adAtlas() }), lysy: lam({ map: lysyWideTexture() }) }; mats.poster = mats.ad;
  for (const k of ['sign', 'dir', 'ad', 'lysy', 'poster']) for (const g of cells[k].values()) mesh(g.build(), mats[k], k === 'sign' || k === 'poster' ? 'detail' : 'prop').userData.quadIds = g.ids;
  root.userData.signMats = mats;
  if (!lines.empty) mesh(lines.build(), lam({ polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -10, side: THREE.DoubleSide }), 'prop').receiveShadow = true;
  const im = new THREE.InstancedMesh(new THREE.CircleGeometry(0.115, 14), lensMaterial(), lens.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), c = new THREE.Color();
  lens.forEach(([x, y, z, yaw, off, g, k], i) => { im.setMatrixAt(i, m4.compose(v.set(x, y, z), q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw), one)); im.setColorAt(i, c.setRGB(off, g, k)); });
  im.userData.cull = 'detail'; im.userData.noAO = true; im.userData.ids = lensIds; im.computeBoundingSphere(); root.add(im);
}
