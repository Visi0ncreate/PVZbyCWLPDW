// v35: tekstury wnętrz rysowane na <canvas>: podłogi, ściany, sufity, atlas towarów (opakowania, książki, ekrany),
// plakaty, tablice i neony. Każda powstaje dopiero, gdy gracz podejdzie do budynku, który jej używa.
import * as THREE from 'three';

const cache = new Map();
let seed = 1;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const R = (a, b) => a + (b - a) * rnd(), RI = (a, b) => Math.floor(R(a, b + 0.999)), pick = (a) => a[Math.floor(rnd() * a.length)];
export const FONT = "'Rajdhani', system-ui, sans-serif";

export function canvasTexture(key, w, h, draw, { repeat = false } = {}) {
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'), paint = () => { seed = 7; for (const ch of key) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483646 + 1; x.save(); x.clearRect(0, 0, w, h); draw(x, w, h); x.restore(); }; // save/restore: przy ponownym rysowaniu (po wczytaniu czcionki) obrót i przesunięcie zaczynają się od zera
  paint();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  // napisy rysowane, zanim wczytała się czcionka gry – przerysuj, gdy będzie gotowa
  if (document.fonts && !document.fonts.check(`700 40px 'Rajdhani'`, 'Aą')) document.fonts.load(`700 40px 'Rajdhani'`, 'Aą').then(() => { paint(); t.needsUpdate = true; }).catch(() => {});
  cache.set(key, t); return t;
}
const rgb = (r, g, b, a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;
function grain(x, w, h, n, a = 0.06, s = 3) { for (let i = 0; i < n; i++) { const v = rnd() < 0.5 ? 0 : 255; x.fillStyle = rgb(v, v, v, R(0, a)); x.fillRect(R(0, w), R(0, h), R(1, s), R(1, s)); } }

// ------------------------------------------------------------------ podłogi i ściany (kafelkowane)
// żyłki marmuru: łamane linie o zmiennej grubości; col – 'rgba(r,g,b,' bez krycia
function veins(x, x0, y0, s, col, n = 5) {
  x.save(); x.beginPath(); x.rect(x0, y0, s, s); x.clip();
  for (let i = 0; i < n; i++) {
    let a = R(0, 6.3), px = x0 + R(0, s), py = y0 + R(0, s); x.strokeStyle = `${col}${R(0.12, 0.4).toFixed(2)})`; x.lineWidth = R(0.6, 2.2); x.beginPath(); x.moveTo(px, py);
    for (let k = 0; k < 16; k++) { a += R(-0.55, 0.55); px += Math.cos(a) * s / 14; py += Math.sin(a) * s / 14; x.lineTo(px, py); }
    x.stroke();
  }
  x.restore();
}
const SURF = {
  // deski w jodełkę / proste – odcień z parametru
  planks(x, w, h, c = [150, 108, 70]) {
    const n = 8, pw = w / n;
    for (let i = 0; i < n; i++) { let y = -R(0, h * 0.6); while (y < h) { const L = R(h * 0.45, h * 0.8), k = R(0.82, 1.14); x.fillStyle = rgb(c[0] * k, c[1] * k, c[2] * k); x.fillRect(i * pw, y, pw, L);
      for (let j = 0; j < 9; j++) { x.strokeStyle = rgb(30, 15, 5, R(0.03, 0.14)); x.lineWidth = R(0.6, 1.8); x.beginPath(); const gx = i * pw + R(2, pw - 2); x.moveTo(gx, y); x.bezierCurveTo(gx + R(-6, 6), y + L * 0.3, gx + R(-6, 6), y + L * 0.7, gx + R(-3, 3), y + L); x.stroke(); }
      x.fillStyle = 'rgba(20,10,4,.55)'; x.fillRect(i * pw, y + L - 1.5, pw, 2); y += L; }
      x.fillStyle = 'rgba(20,10,4,.5)'; x.fillRect(i * pw, 0, 1.6, h); x.fillStyle = 'rgba(255,240,215,.13)'; x.fillRect(i * pw + 1.6, 0, 1.4, h); }
  },
  darkPlanks(x, w, h) { SURF.planks(x, w, h, [92, 62, 42]); },
  greyPlanks(x, w, h) { SURF.planks(x, w, h, [150, 142, 130]); },
  tiles(x, w, h) { // jasne płytki
    const n = 4, s = w / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const k = R(-7, 7); x.fillStyle = rgb(222 + k, 220 + k, 214 + k); x.fillRect(i * s, j * s, s, s); const g = x.createLinearGradient(i * s, j * s, i * s + s, j * s + s); g.addColorStop(0, 'rgba(255,255,255,.18)'); g.addColorStop(1, 'rgba(90,90,90,.07)'); x.fillStyle = g; x.fillRect(i * s, j * s, s, s); }
    grain(x, w, h, 900, 0.05); x.fillStyle = 'rgba(120,118,112,.75)'; for (let i = 0; i <= n; i++) { x.fillRect(i * s - 1.5, 0, 3, h); x.fillRect(0, i * s - 1.5, w, 3); }
  },
  checker(x, w, h, a = '#e9e4d8', b = '#2a2d33') { const s = w / 2; for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { x.fillStyle = (i + j) % 2 ? a : b; x.fillRect(i * s, j * s, s, s); veins(x, i * s, j * s, s, (i + j) % 2 ? 'rgba(90,80,70,' : 'rgba(210,210,220,'); } x.fillStyle = 'rgba(0,0,0,.35)'; for (let i = 0; i <= 2; i++) { x.fillRect(i * s - 1, 0, 2, h); x.fillRect(0, i * s - 1, w, 2); } },
  marble(x, w, h) { const s = w / 2; for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const k = R(-5, 5); x.fillStyle = rgb(236 + k, 230 + k, 220 + k); x.fillRect(i * s, j * s, s, s); veins(x, i * s, j * s, s, 'rgba(140,120,95,'); } x.fillStyle = 'rgba(176,141,70,.8)'; for (let i = 0; i <= 2; i++) { x.fillRect(i * s - 1.5, 0, 3, h); x.fillRect(0, i * s - 1.5, w, 3); } },
  darkMarble(x, w, h) { x.fillStyle = '#23242a'; x.fillRect(0, 0, w, h); veins(x, 0, 0, w, 'rgba(214,180,110,', 14); x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(0, 0, 2, h); x.fillRect(0, 0, w, 2); },
  terrazzo(x, w, h) { x.fillStyle = '#c9ccd1'; x.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { x.fillStyle = pick(['#8b93a0', '#eef0f2', '#5c6779', '#a9b2bf', '#d8cbb4']); x.beginPath(); x.ellipse(R(0, w), R(0, h), R(1.5, 5), R(1, 4), R(0, 3), 0, 7); x.fill(); } x.fillStyle = 'rgba(110,116,126,.6)'; x.fillRect(0, 0, 3, h); x.fillRect(0, 0, w, 3); },
  concrete(x, w, h) { x.fillStyle = '#8c8e90'; x.fillRect(0, 0, w, h); for (let i = 0; i < 60; i++) { const g = x.createRadialGradient(0, 0, 0, 0, 0, 1), v = rnd() < 0.5 ? 40 : 215; g.addColorStop(0, rgb(v, v, v, R(0.03, 0.12))); g.addColorStop(1, rgb(v, v, v, 0)); x.save(); x.translate(R(0, w), R(0, h)); x.scale(R(20, 90), R(20, 90)); x.fillStyle = g; x.fillRect(-1, -1, 2, 2); x.restore(); } grain(x, w, h, 5000, 0.12, 2); x.fillStyle = 'rgba(40,40,40,.45)'; x.fillRect(0, 0, 2, h); x.fillRect(0, 0, w, 2); },
  carpet(x, w, h, c = [66, 74, 92]) { x.fillStyle = rgb(...c); x.fillRect(0, 0, w, h); for (let i = 0; i < 14000; i++) { const k = R(0.72, 1.3); x.fillStyle = rgb(c[0] * k, c[1] * k, c[2] * k, 0.7); x.fillRect(R(0, w), R(0, h), 2, 2); } },
  redCarpet(x, w, h) { SURF.carpet(x, w, h, [108, 24, 32]); x.strokeStyle = 'rgba(206,164,84,.55)'; x.lineWidth = 3; const s = w / 2; for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const cx = (i + 0.5) * s, cy = (j + 0.5) * s; x.beginPath(); x.moveTo(cx, cy - s * 0.42); x.quadraticCurveTo(cx + s * 0.1, cy - s * 0.1, cx + s * 0.42, cy); x.quadraticCurveTo(cx + s * 0.1, cy + s * 0.1, cx, cy + s * 0.42); x.quadraticCurveTo(cx - s * 0.1, cy + s * 0.1, cx - s * 0.42, cy); x.quadraticCurveTo(cx - s * 0.1, cy - s * 0.1, cx, cy - s * 0.42); x.stroke(); x.beginPath(); x.arc(cx, cy, s * 0.09, 0, 7); x.stroke(); } },
  grid(x, w, h) { x.fillStyle = '#20252e'; x.fillRect(0, 0, w, h); const s = w / 2; for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const g = x.createLinearGradient(i * s, j * s, i * s + s, j * s + s); g.addColorStop(0, '#3b4452'); g.addColorStop(1, '#2a313d'); x.fillStyle = g; x.fillRect(i * s + 4, j * s + 4, s - 8, s - 8); x.fillStyle = 'rgba(255,255,255,.07)'; x.fillRect(i * s + 4, j * s + 4, s - 8, 3); for (const [a, b] of [[14, 14], [s - 14, 14], [14, s - 14], [s - 14, s - 14]]) { x.fillStyle = '#12161c'; x.beginPath(); x.arc(i * s + a, j * s + b, 4, 0, 7); x.fill(); } } },
  // ściany
  plaster(x, w, h) { x.fillStyle = '#eeeae2'; x.fillRect(0, 0, w, h); for (let i = 0; i < 700; i++) { const v = rnd() < 0.5 ? 120 : 255; x.strokeStyle = rgb(v, v, v, R(0.02, 0.08)); x.lineWidth = R(1, 5); x.beginPath(); const a = R(0, w), b = R(0, h); x.moveTo(a, b); x.lineTo(a + R(-34, 34), b + R(-14, 14)); x.stroke(); } },
  stripes(x, w, h) { x.fillStyle = '#efe4cf'; x.fillRect(0, 0, w, h); for (let i = 0; i < 4; i++) { x.fillStyle = 'rgba(176,146,96,.28)'; x.fillRect(i * w / 4, 0, w / 8, h); x.fillStyle = 'rgba(150,112,60,.45)'; x.fillRect(i * w / 4, 0, 2, h); x.fillRect(i * w / 4 + w / 8, 0, 2, h); } grain(x, w, h, 900, 0.04); },
  damask(x, w, h) { x.fillStyle = '#26323f'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(212,175,95,.42)'; x.lineWidth = 3; for (const [cx, cy] of [[w / 2, h / 2], [0, 0], [w, 0], [0, h], [w, h]]) for (let k = 0; k < 4; k++) { x.save(); x.translate(cx, cy); x.rotate(k * Math.PI / 2); x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(w * 0.12, -h * 0.05, w * 0.12, -h * 0.17, 0, -h * 0.23); x.bezierCurveTo(-w * 0.12, -h * 0.17, -w * 0.12, -h * 0.05, 0, 0); x.stroke(); x.restore(); } },
  brick(x, w, h, c = [140, 70, 52]) { x.fillStyle = '#5b5049'; x.fillRect(0, 0, w, h); const rows = 10, bh = h / rows, bw = w / 4; for (let j = 0; j < rows; j++) for (let i = -1; i < 4; i++) { seed = 1 + j * 97 + ((i + 4) % 4) * 1009; const k = R(0.7, 1.18), X = i * bw + (j % 2) * bw / 2; x.fillStyle = rgb(c[0] * k, c[1] * k, c[2] * k); x.fillRect(X + 2, j * bh + 2, bw - 4, bh - 4); x.fillStyle = 'rgba(255,235,215,.12)'; x.fillRect(X + 2, j * bh + 2, bw - 4, 3); x.fillStyle = 'rgba(0,0,0,.2)'; x.fillRect(X + 2, j * bh + bh - 5, bw - 4, 3); } grain(x, w, h, 3500, 0.1, 3); },
  darkBrick(x, w, h) { SURF.brick(x, w, h, [88, 82, 80]); },
  slats(x, w, h) { x.fillStyle = '#2b1f17'; x.fillRect(0, 0, w, h); const n = 8, s = w / n; for (let i = 0; i < n; i++) { const g = x.createLinearGradient(i * s, 0, i * s + s * 0.72, 0), k = R(0.88, 1.12); g.addColorStop(0, rgb(178 * k, 128 * k, 82 * k)); g.addColorStop(0.75, rgb(146 * k, 100 * k, 62 * k)); g.addColorStop(1, rgb(84 * k, 55 * k, 33 * k)); x.fillStyle = g; x.fillRect(i * s, 0, s * 0.72, h); for (let j = 0; j < 5; j++) { x.fillStyle = rgb(50, 25, 10, R(0.05, 0.16)); x.fillRect(i * s + R(1, s * 0.66), 0, R(1, 2.5), h); } } },
  slatwall(x, w, h) { x.fillStyle = '#e9e8e5'; x.fillRect(0, 0, w, h); for (let i = 0; i < 8; i++) { const y = i * h / 8; x.fillStyle = 'rgba(0,0,0,.38)'; x.fillRect(0, y, w, 7); x.fillStyle = 'rgba(255,255,255,.8)'; x.fillRect(0, y + 7, w, 3); } },
  panels(x, w, h) { // płyty ścienne komendy / laboratorium
    x.fillStyle = '#dfe5ec'; x.fillRect(0, 0, w, h); const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, 'rgba(255,255,255,.4)'); g.addColorStop(1, 'rgba(120,135,155,.16)'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(80,95,115,.55)'; x.fillRect(0, 0, 3, h); x.fillRect(0, 0, w, 3); x.fillStyle = 'rgba(255,255,255,.7)'; x.fillRect(3, 0, 2, h); x.fillRect(0, 3, w, 2); grain(x, w, h, 500, 0.03); },
  wallTiles(x, w, h) { const n = 6, s = w / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const k = R(-6, 6); x.fillStyle = rgb(232 + k, 238 + k, 240 + k); x.fillRect(i * s, j * s, s, s); x.fillStyle = 'rgba(255,255,255,.55)'; x.fillRect(i * s + 5, j * s + 5, s - 16, 4); } x.fillStyle = 'rgba(150,165,170,.8)'; for (let i = 0; i < n; i++) { x.fillRect(i * s, 0, 2, h); x.fillRect(0, i * s, w, 2); } },
  corrugated(x, w, h) { const n = 12, s = w / n; for (let i = 0; i < n; i++) { const g = x.createLinearGradient(i * s, 0, i * s + s, 0); g.addColorStop(0, '#79828c'); g.addColorStop(0.35, '#b9c1c8'); g.addColorStop(0.6, '#aab2ba'); g.addColorStop(1, '#69717a'); x.fillStyle = g; x.fillRect(i * s, 0, s + 1, h); } grain(x, w, h, 900, 0.08); },
  // sufity
  ceilTiles(x, w, h) { x.fillStyle = '#e9e9e6'; x.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { x.fillStyle = rgb(110, 110, 110, R(0.05, 0.3)); x.fillRect(R(0, w), R(0, h), 2, 2); } x.fillStyle = '#c3c5c6'; x.fillRect(0, 0, w, 6); x.fillRect(0, 0, 6, h); x.fillStyle = 'rgba(0,0,0,.2)'; x.fillRect(0, 6, w, 2); x.fillRect(6, 0, 2, h); },
  coffers(x, w, h) { x.fillStyle = '#efe7d8'; x.fillRect(0, 0, w, h); for (const [i, c] of [[0, '#d8cbb2'], [22, '#f7f1e5'], [40, '#cbbd9f'], [54, '#e6dcc8']]) { x.fillStyle = c; x.fillRect(i, i, w - 2 * i, h - 2 * i); } x.strokeStyle = 'rgba(186,146,66,.8)'; x.lineWidth = 4; x.strokeRect(46, 46, w - 92, h - 92); },
  beams(x, w, h) { SURF.planks(x, w, h, [86, 62, 44]); },
};
export const SIZE = { planks: 2.4, darkPlanks: 2.4, greyPlanks: 2.4, tiles: 2.4, checker: 1.6, marble: 2.4, darkMarble: 2.4, terrazzo: 1.6, concrete: 4, carpet: 2, redCarpet: 2.4, grid: 2, plaster: 3, stripes: 1.2, damask: 1.1, brick: 1.3, darkBrick: 1.3, slats: 0.9, slatwall: 1.2, panels: 1.4, wallTiles: 1.2, corrugated: 2, ceilTiles: 1.2, coffers: 2.2, beams: 2.4 };
export const surfaceTexture = (name) => canvasTexture('s:' + name, 512, 512, (x, w, h) => SURF[name](x, w, h), { repeat: true });

// ------------------------------------------------------------------ atlas: 8 × 8 pól
// rzędy 0–3: opakowania, 4: grzbiety książek, 5: ekrany, 6: leki / kosmetyki, 7: płyty i obrazki
export const ATLAS_N = 8;
export const atlasTexture = () => canvasTexture('atlas', 1024, 1024, (x) => {
  const S = 128, pal = ['#d7263d', '#1b6ca8', '#f2a541', '#2a9d5b', '#7b2d8b', '#e8e4d9', '#22252b', '#e76f26', '#0f9aa8', '#f4d35e', '#c44f7c', '#6b8f3c'];
  const words = ['MLEKO', 'KAWA', 'CHIPSY', 'SOK', 'CIASTKA', 'PŁATKI', 'HERBATA', 'MAKARON', 'CUKIER', 'BATON', 'ŻELKI', 'RYŻ', 'KAKAO', 'KASZA', 'WAFLE', 'MÜSLI', 'COLA', 'WODA', 'KETCHUP', 'MIÓD', 'OLEJ', 'SER', 'DŻEM', 'PIERNIK', 'PALUSZKI', 'ORZESZKI', 'KISIEL', 'BUDYŃ', 'TOST', 'GUMA', 'LIZAK', 'KRAKERSY'];
  const cell = (i, j, f) => { x.save(); x.translate(i * S, j * S); x.beginPath(); x.rect(0, 0, S, S); x.clip(); f(); x.restore(); };
  const text = (t, X, Y, s, c, m = 112) => { x.font = `700 ${s}px ${FONT}`; x.fillStyle = c; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, X, Y, m); };
  for (let j = 0; j < 4; j++) for (let i = 0; i < 8; i++) cell(i, j, () => {
    const a = pick(pal); let b = pick(pal); if (b === a) b = '#f7f4ec'; x.fillStyle = a; x.fillRect(0, 0, S, S); x.fillStyle = b;
    const t = RI(0, 3); if (t === 0) { x.beginPath(); x.arc(64, 82, 34, 0, 7); x.fill(); } else if (t === 1) x.fillRect(0, 60, S, 44); else if (t === 2) { x.beginPath(); x.moveTo(0, 128); x.lineTo(128, 60); x.lineTo(128, 128); x.fill(); } else { x.beginPath(); x.ellipse(64, 86, 46, 24, -0.4, 0, 7); x.fill(); }
    x.fillStyle = 'rgba(255,255,255,.92)'; x.fillRect(8, 16, 112, 34); text(words[(j * 8 + i) % words.length], 64, 34, 27, a === '#e8e4d9' ? '#22252b' : a, 104); x.fillStyle = 'rgba(0,0,0,.16)'; x.fillRect(0, 0, 5, S); x.fillRect(S - 5, 0, 5, S);
  });
  for (let i = 0; i < 8; i++) cell(i, 4, () => { let X = 0; while (X < S) { const w = R(11, 25), h = R(94, 124); x.fillStyle = '#17110c'; x.fillRect(X, 0, w, S); x.fillStyle = pick([...pal, '#5b3a22', '#7a1f28', '#1f3a5f', '#3b4d2e']); x.fillRect(X, S - h, w - 1.5, h); x.fillStyle = 'rgba(255,225,150,.75)'; x.fillRect(X + 2, S - h + 12, w - 5.5, 3); x.fillRect(X + 2, S - 22, w - 5.5, 3); x.fillStyle = 'rgba(255,255,255,.5)'; x.fillRect(X + w / 2 - 1.5, S - h + 26, 2.5, h * 0.4); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(X + w - 4, S - h, 2.5, h); X += w; } });
  const screens = [
    () => { x.fillStyle = '#0b2a4a'; x.fillRect(0, 0, S, S); x.fillStyle = '#dbeafe'; x.fillRect(6, 6, 116, 14); for (let k = 0; k < 6; k++) { x.fillStyle = k % 2 ? '#4b86c6' : '#7fb0e2'; x.fillRect(8, 30 + k * 15, R(30, 70), 7); } x.fillStyle = '#e5e7eb'; x.fillRect(84, 30, 36, 44); x.fillStyle = '#64748b'; x.beginPath(); x.arc(102, 46, 9, 0, 7); x.fill(); x.fillRect(90, 58, 24, 16); },
    () => { x.fillStyle = '#061a10'; x.fillRect(0, 0, S, S); x.font = `700 11px monospace`; x.fillStyle = '#4ade80'; for (let k = 0; k < 9; k++) x.fillText('> ' + Math.floor(R(1e8, 9e9)).toString(16), 6, 16 + k * 13); },
    () => { const g = x.createLinearGradient(0, 0, 0, S); g.addColorStop(0, '#60a5fa'); g.addColorStop(0.55, '#fde68a'); g.addColorStop(0.56, '#166534'); g.addColorStop(1, '#4d7c0f'); x.fillStyle = g; x.fillRect(0, 0, S, S); x.fillStyle = '#fff7d6'; x.beginPath(); x.arc(92, 48, 13, 0, 7); x.fill(); },
    () => { x.fillStyle = '#111827'; x.fillRect(0, 0, S, S); for (let a = 0; a < 4; a++) { x.fillStyle = pick(['#3f4a5a', '#4b5563', '#2f3a48']); x.fillRect(4 + (a % 2) * 62, 4 + Math.floor(a / 2) * 62, 58, 58); x.fillStyle = 'rgba(190,205,220,.55)'; x.fillRect(10 + (a % 2) * 62, 40 + Math.floor(a / 2) * 62, R(20, 44), 14); x.fillStyle = '#ef4444'; x.fillRect(8 + (a % 2) * 62, 8 + Math.floor(a / 2) * 62, 6, 6); } },
    () => { x.fillStyle = '#1e1033'; x.fillRect(0, 0, S, S); for (let k = 0; k < 26; k++) { x.fillStyle = pick(['#f472b6', '#22d3ee', '#facc15', '#a3e635']); x.fillRect(Math.floor(R(0, 16)) * 8, Math.floor(R(3, 15)) * 8, 8, 8); } text('GRAJ', 64, 16, 24, '#fff'); },
    () => { x.fillStyle = '#0a0f1a'; x.fillRect(0, 0, S, S); x.strokeStyle = '#22d3ee'; x.lineWidth = 3; x.beginPath(); for (let k = 0; k <= 16; k++) x.lineTo(k * 8, 70 + Math.sin(k * 0.9) * 26 + R(-8, 8)); x.stroke(); text('$', 26, 24, 34, '#facc15'); },
    () => { x.fillStyle = '#7f1d1d'; x.fillRect(0, 0, S, S); text('NEWS', 64, 34, 40, '#fff'); x.fillStyle = '#fef2f2'; x.fillRect(0, 88, S, 26); text('POŚCIG W JAŚLE', 64, 102, 19, '#7f1d1d'); },
    () => { x.fillStyle = '#15304a'; x.fillRect(0, 0, S, S); x.fillStyle = '#3f7d4e'; x.beginPath(); x.ellipse(64, 66, 50, 36, 0.2, 0, 7); x.fill(); x.strokeStyle = '#f8fafc'; x.lineWidth = 2; x.beginPath(); x.moveTo(24, 70); x.lineTo(60, 52); x.lineTo(104, 74); x.stroke(); for (const [a, b, c] of [[60, 52, '#ef4444'], [92, 68, '#3b82f6'], [38, 64, '#facc15']]) { x.fillStyle = c; x.beginPath(); x.arc(a, b, 6, 0, 7); x.fill(); } },
  ];
  screens.forEach((f, i) => cell(i, 5, f));
  const meds = ['APAP', 'WIT. C', 'SYROP', 'KREM', 'MAŚĆ', 'PLASTRY', 'KROPLE', 'TRAN'];
  for (let i = 0; i < 8; i++) cell(i, 6, () => { const c = pick(['#0f9aa8', '#2a9d5b', '#1b6ca8', '#d7263d', '#e76f26', '#7b2d8b']); x.fillStyle = '#fbfbf9'; x.fillRect(0, 0, S, S); x.fillStyle = c; x.fillRect(0, 84, S, 44); x.fillRect(0, 0, 14, S); text(meds[i], 70, 42, 32, c, 100); x.fillStyle = '#fff'; x.fillRect(58, 92, 10, 28); x.fillRect(49, 101, 28, 10); });
  for (let i = 0; i < 8; i++) cell(i, 7, () => { const g = x.createLinearGradient(0, 0, S, S); g.addColorStop(0, pick(pal)); g.addColorStop(1, pick(pal)); x.fillStyle = g; x.fillRect(0, 0, S, S); x.fillStyle = 'rgba(255,255,255,.8)'; x.beginPath(); if (i % 2) x.arc(64, 64, 30, 0, 7); else { x.moveTo(20, 104); x.lineTo(56, 42); x.lineTo(80, 78); x.lineTo(92, 60); x.lineTo(112, 104); } x.fill(); x.strokeStyle = 'rgba(0,0,0,.3)'; x.lineWidth = 6; x.strokeRect(0, 0, S, S); });
});

// ------------------------------------------------------------------ tablice, plakaty, neony
export const signTexture = (text, { fg = '#fff7e6', bg = '#1f2937', edge = '#facc15', sub = '', w = 1024, h = 256 } = {}) => canvasTexture(`sign:${text}:${bg}:${fg}:${edge}:${sub}:${w}`, w, h, (x) => {
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, bg); g.addColorStop(1, '#0b0e13'); x.fillStyle = bg; x.fillRect(0, 0, w, h); x.globalAlpha = 0.45; x.fillStyle = g; x.fillRect(0, 0, w, h); x.globalAlpha = 1;
  x.strokeStyle = edge; x.lineWidth = 6; x.strokeRect(12, 12, w - 24, h - 24); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = fg; x.font = `700 ${Math.round(h * (sub ? 0.5 : 0.62))}px ${FONT}`; x.fillText(text, w / 2, h * (sub ? 0.42 : 0.54), w - 70);
  if (sub) { x.fillStyle = edge; x.font = `500 ${Math.round(h * 0.18)}px ${FONT}`; x.fillText(sub, w / 2, h * 0.78, w - 80); }
});
// napis neonowy (przezroczyste tło, poświata) – do materiału addytywnego
export const neonTexture = (text, color = '#ff3b6b') => canvasTexture(`neon:${text}:${color}`, 1024, 256, (x, w, h) => {
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `700 150px ${FONT}`; x.lineJoin = 'round';
  x.shadowColor = color; x.strokeStyle = color; for (const [b, l] of [[60, 10], [30, 8], [12, 7]]) { x.shadowBlur = b; x.lineWidth = l; x.strokeText(text, w / 2, h / 2 + 8, w - 120); }
  x.shadowBlur = 0; x.lineWidth = 3; x.strokeStyle = '#fff'; x.strokeText(text, w / 2, h / 2 + 8, w - 120);
});
// godło na podłodze: gwiazda policyjna w komendzie, zamaskowana twarz w kryjówce złodziei
export const badgeTexture = (thief = false) => canvasTexture('badge' + thief, 512, 512, (x, w) => {
  const c = w / 2, bg = thief ? '#17191e' : '#14306b', gold = thief ? '#c8a24a' : '#e7c66b', disc = (r, f) => { x.fillStyle = f; x.beginPath(); x.arc(c, c, r, 0, 7); x.fill(); };
  disc(250, bg); x.strokeStyle = gold; x.lineWidth = 12; x.beginPath(); x.arc(c, c, 236, 0, 7); x.stroke(); x.textAlign = 'center'; x.textBaseline = 'middle';
  if (thief) {
    x.lineWidth = 5; x.beginPath(); x.arc(c, c, 176, 0, 7); x.stroke(); disc(118, gold); disc(108, '#22252c');
    x.fillStyle = '#f0c9a4'; x.beginPath(); x.ellipse(c, c - 14, 84, 32, 0, 0, 7); x.fill();
    for (const s of [-1, 1]) { x.fillStyle = '#fff'; x.beginPath(); x.ellipse(c + s * 36, c - 14, 19, 14, 0, 0, 7); x.fill(); x.fillStyle = '#111'; x.beginPath(); x.arc(c + s * 36 + 4, c - 13, 9, 0, 7); x.fill(); }
    x.fillStyle = gold; x.font = `700 58px ${FONT}`; x.fillText('$', c, c + 58);
  } else {
    x.fillStyle = gold; x.beginPath(); for (let i = 0; i < 16; i++) { const r = i % 2 ? 92 : 178, a = i * Math.PI / 8 - Math.PI / 2; x.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r); } x.closePath(); x.fill(); disc(82, bg);
    x.fillStyle = '#f6e6b4'; x.font = `700 54px ${FONT}`; x.fillText('POLICJA', c, c + 3, 150);
  }
  x.fillStyle = '#f6e6b4'; x.font = `700 34px ${FONT}`; const t = thief ? 'NIKT NIC NIE WIDZIAŁ · CICHO SZA · ' : 'POMAGAMY · CHRONIMY · ŚCIGAMY · ';
  for (let i = 0; i < t.length; i++) { x.save(); x.translate(c, c); x.rotate(i / t.length * Math.PI * 2); x.fillText(t[i], 0, -208); x.restore(); }
});
// Mapa wyspy z danych gry (odprawa w komendzie, plan napadu w kryjówce).
export const mapTexture = (map, thief) => canvasTexture('map:' + thief, 1024, 1024, (x, w) => {
  const k = w / (map.half * 2.04), P = (a, b) => [w / 2 + a * k, w / 2 + b * k];
  x.fillStyle = thief ? '#cdb58a' : '#a9cfe3'; x.fillRect(0, 0, w, w); if (thief) grain(x, w, w, 5000, 0.08, 5);
  const poly = (pts, c) => { x.fillStyle = c; x.beginPath(); for (const p of pts) x.lineTo(...P(p[0], p[1])); x.closePath(); x.fill(); };
  poly(map.coast, thief ? '#e6d5ab' : '#dfe8cf'); poly(map.forest.area, thief ? '#c5b27c' : '#a9c795'); poly(map.mountains.area, thief ? '#c2a878' : '#c9c3b4');
  x.lineJoin = x.lineCap = 'round'; x.strokeStyle = thief ? '#93a08f' : '#7fb6d6'; x.lineWidth = 7; for (const r of map.rivers) { x.beginPath(); for (const p of r.pts) x.lineTo(...P(p[0], p[1])); x.stroke(); }
  for (const t of map.towns) { const [a, b] = P(t.minX, t.minZ), [c, d] = P(t.maxX, t.maxZ); x.fillStyle = thief ? '#b9925d' : '#c8ccd2'; x.fillRect(a, b, c - a, d - b); }
  for (const [c, l] of [['#6b5a3c', 9], [thief ? '#f3e7c8' : '#ffffff', 5]]) { x.strokeStyle = c; x.lineWidth = l; for (const r of map.roads) if (r.kind === 'highway') { x.beginPath(); x.moveTo(...P(r.ax, r.az)); x.lineTo(...P(r.bx, r.bz)); x.stroke(); } }
  x.textAlign = 'center'; x.font = `700 34px ${FONT}`; for (const t of map.towns) { const [a, b] = P(t.x, t.minZ); x.lineWidth = 6; x.strokeStyle = 'rgba(255,255,255,.75)'; x.strokeText(t.name, a, b - 12); x.fillStyle = '#26221b'; x.fillText(t.name, a, b - 12); }
  if (thief) { x.strokeStyle = '#c1121f'; x.lineWidth = 6; const q = map.targets.filter((t) => t.type === 'pawn').map((t) => P(t.x, t.z)); x.beginPath(); for (const p of q) x.lineTo(...p); x.stroke(); for (const p of q) { x.beginPath(); x.arc(...p, 20, 0, 7); x.stroke(); } }
  else for (const t of map.targets) { const p = P(t.x, t.z); x.fillStyle = t.type === 'pawn' ? '#c1121f' : '#1d4ed8'; x.beginPath(); x.arc(...p, 10, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 3; x.stroke(); }
});
const POSTERS = {
  wanted(x, w, h) { x.fillStyle = '#ead9b5'; x.fillRect(0, 0, w, h); grain(x, w, h, 900, 0.1, 4); const T = (t, y, s, c = '#3a2413') => { x.fillStyle = c; x.font = `700 ${s}px ${FONT}`; x.textAlign = 'center'; x.fillText(t, w / 2, y, w - 30); }; T('POSZUKIWANY', 58, 48); x.fillStyle = '#8c7a5c'; x.fillRect(48, 76, w - 96, 170); x.fillStyle = '#231f1c'; x.beginPath(); x.arc(w / 2, 146, 42, 0, 7); x.fill(); x.beginPath(); x.ellipse(w / 2, 246, 78, 60, 0, Math.PI, 0); x.fill(); x.fillStyle = '#e8dcc0'; x.fillRect(w / 2 - 30, 134, 60, 13); T('ZŁODZIEJ W KOMINIARCE', 282, 26); T('NAGRODA 60%', 328, 42, '#a11b1b'); T('ŁUPU PRZY ZATRZYMANIU', 360, 20); },
  notice(x, w, h) { x.fillStyle = '#f4f6f8'; x.fillRect(0, 0, w, h); x.fillStyle = '#1e3a8a'; x.fillRect(0, 0, w, 64); x.fillStyle = '#fff'; x.font = `700 36px ${FONT}`; x.textAlign = 'center'; x.fillText('GRAFIK SŁUŻB', w / 2, 44, w - 20); for (let j = 0; j < 10; j++) { x.fillStyle = j % 2 ? '#e2e8f0' : '#eef2f7'; x.fillRect(14, 80 + j * 28, w - 28, 26); x.fillStyle = '#64748b'; x.fillRect(22, 90 + j * 28, R(50, 100), 6); x.fillStyle = pick(['#22c55e', '#f59e0b', '#ef4444', '#3b82f6']); x.fillRect(150 + RI(0, 3) * 24, 86 + j * 28, 18, 14); } },
  sale(x, w, h) { x.fillStyle = '#c81e3a'; x.fillRect(0, 0, w, h); x.fillStyle = '#ffe14d'; x.beginPath(); for (let i = 0; i < 28; i++) { const r = i % 2 ? 104 : 124, a = i * Math.PI / 14; x.lineTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); } x.fill(); x.fillStyle = '#a3122b'; x.textAlign = 'center'; x.font = `700 92px ${FONT}`; x.fillText('-30%', w / 2, h / 2 + 30, 200); x.fillStyle = '#fff'; x.font = `700 44px ${FONT}`; x.fillText('PROMOCJA', w / 2, 50, w - 20); },
  car(x, w, h) { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0f172a'); g.addColorStop(1, '#475569'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = '#d11f2f'; x.beginPath(); x.moveTo(20, 236); x.quadraticCurveTo(36, 200, 84, 196); x.quadraticCurveTo(120, 160, 168, 164); x.quadraticCurveTo(206, 170, 218, 198); x.quadraticCurveTo(244, 204, 240, 236); x.closePath(); x.fill(); x.fillStyle = '#0b1020'; for (const a of [72, 188]) { x.beginPath(); x.arc(a, 236, 22, 0, 7); x.fill(); } x.fillStyle = '#9fc4dd'; x.beginPath(); x.moveTo(100, 194); x.lineTo(126, 172); x.lineTo(166, 172); x.lineTo(192, 194); x.fill(); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = `700 46px ${FONT}`; x.fillText('215 KM/H', w / 2, 70, w - 20); x.font = `500 26px ${FONT}`; x.fillText('LANCER · FIESTA', w / 2, 320, w - 20); },
  gem(x, w, h) { x.fillStyle = '#10141f'; x.fillRect(0, 0, w, h); x.strokeStyle = '#d4af37'; x.lineWidth = 5; x.strokeRect(14, 14, w - 28, h - 28); const c = w / 2; x.fillStyle = '#bfe6ff'; x.beginPath(); x.moveTo(c - 70, 150); x.lineTo(c - 38, 108); x.lineTo(c + 38, 108); x.lineTo(c + 70, 150); x.lineTo(c, 236); x.fill(); x.strokeStyle = '#4a90b8'; x.lineWidth = 3; for (const a of [-38, 0, 38]) { x.beginPath(); x.moveTo(c + a * 0.7, 108); x.lineTo(c + a, 150); x.lineTo(c, 236); x.stroke(); } x.beginPath(); x.moveTo(c - 70, 150); x.lineTo(c + 70, 150); x.stroke(); x.fillStyle = '#f0d98a'; x.textAlign = 'center'; x.font = `700 44px ${FONT}`; x.fillText('NA ZAWSZE', c, 310, w - 50); },
  forest(x, w, h) { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#f2c27a'); g.addColorStop(1, '#4e6b4a'); x.fillStyle = g; x.fillRect(0, 0, w, h); for (let k = 0; k < 3; k++) { x.fillStyle = ['#7d9a72', '#4c7050', '#223c2c'][k]; for (let i = 0; i < 9; i++) { const X = R(0, w), H = R(80, 150); x.beginPath(); x.moveTo(X - 26, h); x.lineTo(X, h - H * (1.7 - k * 0.45)); x.lineTo(X + 26, h); x.fill(); } } },
  city(x, w, h) { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#1b1f4b'); g.addColorStop(1, '#e2725b'); x.fillStyle = g; x.fillRect(0, 0, w, h); for (let i = 0; i < 12; i++) { const X = i * 23, H = R(90, 260); x.fillStyle = '#11132b'; x.fillRect(X, h - H, 21, H); x.fillStyle = '#ffd97a'; for (let k = 0; k < H / 14 - 1; k++) for (let m = 0; m < 3; m++) if (rnd() < 0.5) x.fillRect(X + 3 + m * 6, h - H + 6 + k * 14, 3, 6); } },
  pharmacy(x, w, h) { x.fillStyle = '#ecfdf5'; x.fillRect(0, 0, w, h); x.fillStyle = '#16a34a'; x.fillRect(100, 60, 56, 176); x.fillRect(40, 120, 176, 56); x.textAlign = 'center'; x.font = `700 40px ${FONT}`; x.fillText('ZDROWIE', w / 2, 300, w - 20); },
  rates(x, w, h) { x.fillStyle = '#0b1220'; x.fillRect(0, 0, w, h); x.fillStyle = '#facc15'; x.font = `700 40px ${FONT}`; x.textAlign = 'center'; x.fillText('KURSY WALUT', w / 2, 46, w - 16); [['EUR', '4,28'], ['USD', '3,91'], ['GBP', '5,02'], ['CHF', '4,55'], ['CZK', '0,17']].forEach(([a, b], i) => { x.textAlign = 'left'; x.fillStyle = '#e5e7eb'; x.fillText(a, 22, 104 + i * 54); x.textAlign = 'right'; x.fillStyle = i % 2 ? '#f87171' : '#4ade80'; x.fillText(b, w - 22, 104 + i * 54); }); },
};
export const posterTexture = (kind) => canvasTexture('poster:' + kind, 256, 380, (x, w, h) => POSTERS[kind](x, w, h));

// ------------------------------------------------------------------ matcapy (połysk bez świateł) i pomocnicze
export const matcap = (kind) => canvasTexture('cap:' + kind, 256, 256, (x, w) => {
  const c = w / 2, metal = kind === 'metal';
  const g = x.createLinearGradient(0, 0, 0, w);
  if (metal) { for (const [p, v] of [[0, 235], [0.28, 190], [0.46, 252], [0.52, 74], [0.68, 128], [1, 60]]) g.addColorStop(p, rgb(v, v, v)); } else { for (const [p, v] of [[0, 232], [0.5, 178], [1, 104]]) g.addColorStop(p, rgb(v, v, v)); }
  x.fillStyle = g; x.fillRect(0, 0, w, w);
  const s = x.createRadialGradient(c * 0.72, c * 0.5, 2, c * 0.72, c * 0.5, metal ? 62 : 44); s.addColorStop(0, 'rgba(255,255,255,1)'); s.addColorStop(0.35, 'rgba(255,255,255,.5)'); s.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = s; x.fillRect(0, 0, w, w);
});
export const shadowTexture = () => canvasTexture('softbox', 64, 64, (x) => { const d = x.createImageData(64, 64); for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) { const q = (t) => { const e = Math.min(t, 63 - t) / 18; return e >= 1 ? 1 : e * e * (3 - 2 * e); }; d.data[(i * 64 + j) * 4 + 3] = 255 * q(i) * q(j); } x.putImageData(d, 0, 0); });
export const poolTexture = () => canvasTexture('pool', 128, 128, (x) => { const g = x.createRadialGradient(64, 64, 2, 64, 64, 63); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.4)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); });
