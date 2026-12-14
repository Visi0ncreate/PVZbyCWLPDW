// Proceduralne tekstury rysowane na <canvas> (bez plików graficznych – lekko i bez licencji).
// Wszystkie są kafelkowane (RepeatWrapping) i mają mipmapy. Fasady są jasne, a kolor
// konkretnego budynku nadaje kolor wierzchołków (jedna tekstura na styl, wiele kolorów).
import * as THREE from 'three';

const cache = new Map();
let rnd = mulberry(12345);
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = (a, b) => a + (b - a) * rnd();

function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function toTex(c, { repeat = true, srgb = true, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}
function memo(key, fn) { if (!cache.has(key)) { rnd = mulberry(hash(key)); cache.set(key, fn()); } return cache.get(key); }
function hash(s) { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; }

// szum "ziarno" – drobne plamki o zadanej jasności
function grain(ctx, w, h, n, min, max, size = 2) {
  for (let i = 0; i < n; i++) {
    const v = Math.round(R(min, max));
    ctx.fillStyle = `rgba(${v},${v},${v},${R(0.05, 0.25).toFixed(2)})`;
    ctx.fillRect(R(0, w), R(0, h), R(1, size), R(1, size));
  }
}

// ------------------------------------------------------------------ OKNA
function windowAt(ctx, x, y, w, h, { frame = '#f4f1ea', glass = ['#2c4a6b', '#6c8fb3'], sill = true, shutters = null, cross = true } = {}) {
  if (shutters) { ctx.fillStyle = shutters; ctx.fillRect(x - w * 0.42, y, w * 0.38, h); ctx.fillRect(x + w * 1.04, y, w * 0.38, h);
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1; for (let k = 1; k < 8; k++) { const yy = y + (h * k) / 8; ctx.beginPath(); ctx.moveTo(x - w * 0.42, yy); ctx.lineTo(x - w * 0.04, yy); ctx.moveTo(x + w * 1.04, yy); ctx.lineTo(x + w * 1.42, yy); ctx.stroke(); } }
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
  ctx.fillStyle = frame; ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, glass[1]); g.addColorStop(0.45, glass[0]); g.addColorStop(1, glass[0]);
  ctx.fillStyle = g; ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.moveTo(x + 3, y + h * 0.55); ctx.lineTo(x + w * 0.55, y + 3); ctx.lineTo(x + w * 0.75, y + 3); ctx.lineTo(x + 3, y + h * 0.8); ctx.fill();
  if (cross) { ctx.fillStyle = frame; ctx.fillRect(x + w / 2 - 2, y, 4, h); ctx.fillRect(x, y + h * 0.38, w, 4); }
  if (sill) { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(x - 6, y + h + 3, w + 12, 6); ctx.fillStyle = '#d9d4c7'; ctx.fillRect(x - 6, y + h + 1, w + 12, 5); }
}

// Kafel fasady: 256×256 px = 4 m szerokości × 3,2 m wysokości (jedno okno na kondygnację).
export const FACADE_TILE = { w: 4, h: 3.2 };
export function facadeTexture(style) {
  return memo('facade:' + style, () => {
    const [c, ctx] = canvas(256);
    switch (style) {
      case 'brick': {
        ctx.fillStyle = '#d8cfc4'; ctx.fillRect(0, 0, 256, 256); // zaprawa
        const bh = 12, bw = 34;
        for (let row = 0; row < 256 / bh; row++) for (let col = -1; col < 256 / bw + 1; col++) {
          const x = col * bw + (row % 2 ? bw / 2 : 0), y = row * bh;
          const v = R(0.82, 1.0);
          ctx.fillStyle = `rgb(${Math.round(200 * v)},${Math.round(190 * v)},${Math.round(182 * v)})`;
          ctx.fillRect(x + 1, y + 1, bw - 2, bh - 2);
        }
        grain(ctx, 256, 256, 900, 60, 140);
        ctx.fillStyle = 'rgba(240,235,225,0.9)'; ctx.fillRect(68, 54, 120, 10); // nadproże
        windowAt(ctx, 76, 66, 104, 130, { frame: '#efe9df' });
        break;
      }
      case 'office': {
        const g = ctx.createLinearGradient(0, 0, 256, 256); g.addColorStop(0, '#9fb6cc'); g.addColorStop(1, '#5f7891');
        ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 6; i++) { ctx.fillStyle = `rgba(255,255,255,${R(0.04, 0.14)})`; ctx.fillRect(R(0, 256), 0, R(10, 60), 256); }
        ctx.fillStyle = '#d6dbe0'; ctx.fillRect(0, 0, 256, 22); // strop
        ctx.fillStyle = '#c3c9cf'; for (const x of [0, 126, 252]) ctx.fillRect(x - 3, 0, 6, 256);
        ctx.fillStyle = 'rgba(30,40,55,0.35)'; ctx.fillRect(0, 22, 256, 6);
        break;
      }
      case 'adobe': {
        ctx.fillStyle = '#efe6d6'; ctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 300; i++) { ctx.fillStyle = `rgba(${R(120, 200) | 0},${R(100, 160) | 0},${R(70, 110) | 0},${R(0.03, 0.1)})`; ctx.beginPath(); ctx.arc(R(0, 256), R(0, 256), R(4, 22), 0, 7); ctx.fill(); }
        grain(ctx, 256, 256, 600, 90, 170);
        ctx.fillStyle = '#7a5332'; ctx.fillRect(86, 70, 92, 12); // belka
        ctx.fillStyle = '#3d2b1f'; ctx.fillRect(94, 82, 76, 86);
        ctx.fillStyle = '#2a3c52'; ctx.fillRect(100, 88, 64, 74);
        ctx.fillStyle = '#7a5332'; ctx.fillRect(130, 88, 4, 74);
        for (let k = 0; k < 5; k++) { ctx.fillStyle = '#5a3b22'; ctx.fillRect(18 + k * 50, 16, 10, 8); } // wystające belki
        break;
      }
      case 'wood': {
        for (let y = 0; y < 256; y += 16) {
          const v = R(0.85, 1.0);
          ctx.fillStyle = `rgb(${Math.round(225 * v)},${Math.round(215 * v)},${Math.round(200 * v)})`; ctx.fillRect(0, y, 256, 16);
          ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(0, y + 14, 256, 2);
          for (let k = 0; k < 6; k++) { ctx.fillStyle = 'rgba(80,50,30,0.12)'; ctx.fillRect(R(0, 256), y + R(2, 12), R(20, 90), 1); }
        }
        ctx.fillStyle = 'rgba(60,40,25,0.5)'; ctx.fillRect(0, 0, 8, 256); ctx.fillRect(248, 0, 8, 256);
        windowAt(ctx, 82, 68, 92, 112, { frame: '#f6f2e8', shutters: '#3f5d3a' });
        break;
      }
      case 'wall':
      case 'stone': {
        ctx.fillStyle = '#8f8b84'; ctx.fillRect(0, 0, 256, 256);
        let y = 0;
        while (y < 256) {
          const h = R(18, 30); let x = -R(0, 30);
          while (x < 256) { const w = R(30, 60); const v = R(0.78, 1.05);
            ctx.fillStyle = `rgb(${Math.round(215 * v)},${Math.round(212 * v)},${Math.round(205 * v)})`;
            ctx.beginPath(); ctx.roundRect(x + 2, y + 2, w - 4, h - 4, 4); ctx.fill(); x += w; }
          y += h;
        }
        grain(ctx, 256, 256, 1200, 50, 200);
        if (style === 'wall') break;
        ctx.fillStyle = '#c9c4ba'; ctx.fillRect(70, 52, 116, 14);
        windowAt(ctx, 80, 66, 96, 120, { frame: '#e8e2d6' });
        break;
      }
      case 'industrial': {
        for (let x = 0; x < 256; x += 16) {
          const g = ctx.createLinearGradient(x, 0, x + 16, 0);
          g.addColorStop(0, '#cfd3d6'); g.addColorStop(0.5, '#f4f6f7'); g.addColorStop(1, '#a9aeb3');
          ctx.fillStyle = g; ctx.fillRect(x, 0, 16, 256);
        }
        for (let i = 0; i < 40; i++) { ctx.fillStyle = `rgba(120,80,40,${R(0.03, 0.1)})`; ctx.fillRect(R(0, 256), R(120, 256), R(2, 8), R(20, 120)); }
        ctx.fillStyle = 'rgba(60,70,80,0.75)'; ctx.fillRect(0, 26, 256, 26); // pas świetlików
        ctx.fillStyle = 'rgba(200,220,235,0.35)'; for (let x = 4; x < 256; x += 32) ctx.fillRect(x, 29, 26, 20);
        break;
      }
      default: { // plaster – jasny tynk z oknem i parapetem
        ctx.fillStyle = '#f2efe9'; ctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 160; i++) { ctx.fillStyle = `rgba(0,0,0,${R(0.01, 0.04)})`; ctx.beginPath(); ctx.arc(R(0, 256), R(0, 256), R(6, 30), 0, 7); ctx.fill(); }
        grain(ctx, 256, 256, 700, 150, 230);
        ctx.fillStyle = 'rgba(0,0,0,0.08)'; ctx.fillRect(0, 0, 256, 8); // gzyms
        ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillRect(68, 56, 120, 8);
        windowAt(ctx, 78, 66, 100, 124, { frame: '#ffffff' });
      }
    }
    return toTex(c);
  });
}

// Parter sklepu/lombardu: witryna + drzwi (kafel 8 m × 3,2 m, nie powtarza się w poziomie).
export function shopfrontTexture(kind) {
  return memo('shopfront:' + kind, () => {
    const [c, ctx] = canvas(512, 256);
    ctx.fillStyle = kind === 'pawn' ? '#3b2f1e' : '#1f3b2c'; ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = kind === 'pawn' ? '#d4a017' : '#22a35a'; ctx.fillRect(0, 0, 512, 34);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, 34, 512, 6);
    const g = ctx.createLinearGradient(0, 60, 0, 240); g.addColorStop(0, '#8fb1c9'); g.addColorStop(1, '#30475c');
    ctx.fillStyle = '#c9ccd1'; ctx.fillRect(18, 52, 300, 196); ctx.fillStyle = g; ctx.fillRect(26, 60, 284, 180);
    ctx.fillStyle = 'rgba(255,240,200,0.55)'; for (let k = 0; k < 6; k++) ctx.fillRect(40 + k * 44, 180 + (k % 2) * 14, 28, 50 - (k % 2) * 14); // towar
    ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.beginPath(); ctx.moveTo(26, 200); ctx.lineTo(160, 60); ctx.lineTo(220, 60); ctx.lineTo(26, 240); ctx.fill();
    ctx.fillStyle = '#c9ccd1'; ctx.fillRect(360, 52, 120, 204); ctx.fillStyle = g; ctx.fillRect(370, 62, 100, 194);
    ctx.fillStyle = '#c9ccd1'; ctx.fillRect(416, 62, 6, 194); ctx.fillStyle = '#e5e7eb'; ctx.fillRect(400, 150, 12, 4); ctx.fillRect(426, 150, 12, 4);
    return toTex(c, { repeat: false });
  });
}

export function doorTexture() {
  return memo('door', () => {
    const [c, ctx] = canvas(64, 128);
    ctx.fillStyle = '#e8e2d6'; ctx.fillRect(0, 0, 64, 128);
    ctx.fillStyle = '#5b3a22'; ctx.fillRect(5, 5, 54, 123);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2; ctx.strokeRect(11, 12, 42, 46); ctx.strokeRect(11, 66, 42, 54);
    ctx.fillStyle = '#89a7c0'; ctx.fillRect(15, 16, 34, 38);
    ctx.fillStyle = '#d4af37'; ctx.fillRect(48, 72, 5, 5);
    return toTex(c, { repeat: false });
  });
}

// ------------------------------------------------------------------ DACHY
export function roofTileTexture() {
  return memo('roofTile', () => {
    const [c, ctx] = canvas(256);
    ctx.fillStyle = '#7d7d7d'; ctx.fillRect(0, 0, 256, 256);
    const rh = 21, tw = 24;
    for (let row = 0; row < 256 / rh + 1; row++) for (let col = -1; col < 256 / tw + 1; col++) {
      const x = col * tw + (row % 2 ? tw / 2 : 0), y = row * rh;
      const v = R(0.8, 1.0);
      const g = ctx.createLinearGradient(x, 0, x + tw, 0);
      g.addColorStop(0, `rgb(${170 * v | 0},${170 * v | 0},${170 * v | 0})`); g.addColorStop(0.5, `rgb(${235 * v | 0},${235 * v | 0},${235 * v | 0})`); g.addColorStop(1, `rgb(${150 * v | 0},${150 * v | 0},${150 * v | 0})`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x + 1, y, tw - 2, rh + 3, [0, 0, 10, 10]); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(x + 1, y + rh, tw - 2, 3);
    }
    grain(ctx, 256, 256, 500, 40, 120);
    return toTex(c);
  });
}
export function roofFlatTexture() {
  return memo('roofFlat', () => {
    const [c, ctx] = canvas(256);
    ctx.fillStyle = '#7b7d80'; ctx.fillRect(0, 0, 256, 256);
    grain(ctx, 256, 256, 5000, 40, 200, 3);
    ctx.strokeStyle = 'rgba(0,0,0,0.15)'; ctx.lineWidth = 2; for (let x = 0; x < 256; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke(); }
    return toTex(c);
  });
}

// ------------------------------------------------------------------ NAWIERZCHNIE
export function asphaltTexture() {
  return memo('asphalt', () => {
    const [c, ctx] = canvas(256);
    ctx.fillStyle = '#56585c'; ctx.fillRect(0, 0, 256, 256);
    grain(ctx, 256, 256, 9000, 20, 180, 2);
    for (let i = 0; i < 10; i++) { ctx.fillStyle = `rgba(0,0,0,${R(0.03, 0.08)})`; ctx.beginPath(); ctx.ellipse(R(0, 256), R(0, 256), R(10, 50), R(6, 30), R(0, 3), 0, 7); ctx.fill(); }
    return toTex(c);
  });
}
// Szosa: u = w poprzek (0..1), v = wzdłuż (1 kafel = 12 m). Linie krawędziowe + przerywana środkowa.
export function highwayTexture() {
  return memo('highway', () => {
    const [c, ctx] = canvas(128, 256);
    ctx.fillStyle = '#4d4f53'; ctx.fillRect(0, 0, 128, 256);
    grain(ctx, 128, 256, 5000, 20, 170, 2);
    ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(22, 0, 22, 256); ctx.fillRect(84, 0, 22, 256); // koleiny
    ctx.fillStyle = '#e8e8e3'; ctx.fillRect(4, 0, 3, 256); ctx.fillRect(121, 0, 3, 256);
    ctx.fillStyle = '#f2f0e6'; ctx.fillRect(62, 0, 4, 120);
    return toTex(c);
  });
}
export function pavingTexture() {
  return memo('paving', () => {
    const [c, ctx] = canvas(256);
    ctx.fillStyle = '#9d9a94'; ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 32) for (let x = 0; x < 256; x += 32) {
      const v = R(0.88, 1.0); ctx.fillStyle = `rgb(${200 * v | 0},${196 * v | 0},${188 * v | 0})`; ctx.fillRect(x + 1, y + 1, 30, 30);
    }
    grain(ctx, 256, 256, 2500, 60, 200);
    return toTex(c);
  });
}
// Teren: jasna tekstura szczegółu (kolor daje kolor wierzchołków).
export function groundDetailTexture() {
  return memo('groundDetail', () => {
    const [c, ctx] = canvas(256);
    ctx.fillStyle = '#e6e6e6'; ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 260; i++) { const v = R(170, 255) | 0; ctx.fillStyle = `rgba(${v},${v},${v},0.25)`; ctx.beginPath(); ctx.arc(R(0, 256), R(0, 256), R(4, 26), 0, 7); ctx.fill(); }
    for (let i = 0; i < 4000; i++) { // źdźbła
      const x = R(0, 256), y = R(0, 256), v = R(150, 255) | 0;
      ctx.strokeStyle = `rgba(${v},${v},${v},0.5)`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + R(-2, 2), y - R(2, 6)); ctx.stroke();
    }
    return toTex(c);
  });
}

// ------------------------------------------------------------------ POLA UPRAWNE
const CROPS = {
  wheat: ['#d9b44a', '#c89b33', '#e8cd6e'], green: ['#6c9a3a', '#5a8a2f', '#86b04f'], plowed: ['#6b4f36', '#5a412c', '#7d5f43'],
  corn: ['#4f7d2a', '#3e6a20', '#6a9840'], rapeseed: ['#e9d21f', '#d6bd12', '#f2e35c'],
};
export function cropTexture(crop) {
  return memo('crop:' + crop, () => {
    const [c, ctx] = canvas(128);
    const [a, b, hi] = CROPS[crop] || CROPS.green;
    ctx.fillStyle = crop === 'plowed' ? a : '#5d4a33'; ctx.fillRect(0, 0, 128, 128);
    for (let x = 0; x < 128; x += 8) {
      ctx.fillStyle = crop === 'plowed' ? b : a; ctx.fillRect(x + (crop === 'plowed' ? 4 : 1), 0, crop === 'plowed' ? 4 : 6, 128);
      for (let k = 0; k < 40; k++) { ctx.fillStyle = Math.random() < 0.5 ? hi : b; ctx.fillRect(x + R(0, 7), R(0, 128), 2, R(2, 5)); }
    }
    return toTex(c);
  });
}

// ------------------------------------------------------------------ DRZEWA (karty liści z kanałem alfa)
function leafShape(ctx, x, y, len, wid, ang, color) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, 0);
  ctx.bezierCurveTo(wid, -len * 0.25, wid * 0.8, -len * 0.8, 0, -len);
  ctx.bezierCurveTo(-wid * 0.8, -len * 0.8, -wid, -len * 0.25, 0, 0); ctx.fill();
  ctx.strokeStyle = 'rgba(30,50,20,0.45)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -len * 0.9); ctx.stroke();
  ctx.restore();
}
// Kępa liści: liście ułożone w owalnej plamie, ciemniejsze w środku i na dole (prosty AO).
export function foliageTexture(type) {
  return memo('leaves:' + type, () => {
    const [c, ctx] = canvas(256);
    const pal = type === 'birch' ? [[150, 190, 70], [120, 170, 55], [175, 205, 95]] : [[70, 120, 45], [55, 100, 35], [95, 145, 60]];
    if (type === 'pine') {
      // gałąź świerka: oś + igły
      for (let b = 0; b < 9; b++) {
        const y0 = 30 + b * 24, span = 30 + b * 11;
        for (const s of [-1, 1]) {
          ctx.strokeStyle = 'rgb(70,50,30)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(128, y0); ctx.lineTo(128 + s * span, y0 + 18); ctx.stroke();
          for (let k = 0; k < span; k += 2.5) {
            const px = 128 + s * k, py = y0 + (k / span) * 18;
            const v = R(0.75, 1.1);
            ctx.strokeStyle = `rgb(${40 * v | 0},${85 * v | 0},${50 * v | 0})`; ctx.lineWidth = 1.6;
            ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + s * R(2, 6), py + R(6, 13)); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + s * R(2, 6), py - R(4, 9)); ctx.stroke();
          }
        }
      }
      ctx.strokeStyle = 'rgb(70,50,30)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(128, 20); ctx.lineTo(128, 250); ctx.stroke();
      return toTex(c, { repeat: false });
    }
    if (type === 'palm') {
      // liść palmy: żebro wzdłuż karty + listki na boki
      for (let y = 250; y > 6; y -= 5) {
        const t = 1 - y / 256, span = 118 * Math.sin(Math.min(1, t * 1.3) * Math.PI * 0.9) + 6;
        for (const sd of [-1, 1]) {
          const v = R(0.8, 1.1);
          ctx.strokeStyle = `rgb(${60 * v | 0},${125 * v | 0},${45 * v | 0})`; ctx.lineWidth = 3.2;
          ctx.beginPath(); ctx.moveTo(128, y); ctx.quadraticCurveTo(128 + sd * span * 0.5, y - 6, 128 + sd * span, y - 16); ctx.stroke();
        }
      }
      ctx.strokeStyle = 'rgb(110,120,50)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(128, 256); ctx.lineTo(128, 4); ctx.stroke();
      return toTex(c, { repeat: false });
    }
    if (type === 'dead') {
      // gołe, poskręcane gałęzie (bagno)
      const branch = (x, y, a, len, w, d) => {
        if (d > 5 || len < 6) return;
        const x2 = x + Math.cos(a) * len, y2 = y - Math.sin(a) * len;
        ctx.strokeStyle = `rgb(${70 + d * 6},${60 + d * 5},${50 + d * 4})`; ctx.lineWidth = w; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo((x + x2) / 2 + R(-8, 8), (y + y2) / 2, x2, y2); ctx.stroke();
        const k = d < 2 ? 3 : 2;
        for (let i = 0; i < k; i++) branch(x2, y2, a + R(-0.9, 0.9), len * R(0.55, 0.75), w * 0.62, d + 1);
      };
      branch(128, 256, Math.PI / 2, 70, 14, 0);
      return toTex(c, { repeat: false });
    }
    const n = type === 'birch' ? 520 : 380;
    for (let i = 0; i < n; i++) {
      const a = R(0, Math.PI * 2), r = Math.sqrt(R(0, 1)) * 108;
      const x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r * 0.9;
      const shade = 0.62 + 0.45 * (1 - r / 108) * 0.4 + (y < 128 ? 0.18 : -0.05) + R(-0.1, 0.1);
      const p = pal[Math.floor(R(0, 3))];
      const col = `rgb(${Math.min(255, p[0] * shade) | 0},${Math.min(255, p[1] * shade) | 0},${Math.min(255, p[2] * shade) | 0})`;
      const len = type === 'birch' ? R(9, 14) : R(13, 20);
      leafShape(ctx, x, y, len, len * (type === 'birch' ? 0.45 : 0.55), R(0, Math.PI * 2), col);
    }
    // gałązki
    ctx.strokeStyle = 'rgba(70,50,30,0.8)'; ctx.lineWidth = 2;
    for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.moveTo(128, 250); ctx.quadraticCurveTo(128 + R(-40, 40), 170, 128 + R(-90, 90), R(60, 140)); ctx.stroke(); }
    return toTex(c, { repeat: false });
  });
}
export function barkTexture(type) {
  return memo('bark:' + type, () => {
    const [c, ctx] = canvas(64, 128);
    if (type === 'birch') {
      ctx.fillStyle = '#ecebe6'; ctx.fillRect(0, 0, 64, 128);
      for (let i = 0; i < 40; i++) { ctx.fillStyle = `rgba(20,20,20,${R(0.5, 0.9)})`; ctx.fillRect(R(0, 64), R(0, 128), R(4, 16), R(1, 3)); }
    } else {
      ctx.fillStyle = type === 'pine' ? '#5a4030' : '#6a4c33'; ctx.fillRect(0, 0, 64, 128);
      for (let i = 0; i < 70; i++) { ctx.fillStyle = `rgba(0,0,0,${R(0.15, 0.4)})`; ctx.fillRect(R(0, 64), R(0, 128), R(1, 3), R(10, 40)); }
      grain(ctx, 64, 128, 300, 60, 160);
    }
    return toTex(c);
  });
}
export function fenceTexture() {
  return memo('fence', () => {
    const [c, ctx] = canvas(128, 64);
    ctx.clearRect(0, 0, 128, 64);
    ctx.fillStyle = '#efe9dc';
    for (let x = 4; x < 128; x += 16) { ctx.beginPath(); ctx.moveTo(x, 64); ctx.lineTo(x, 10); ctx.lineTo(x + 4, 4); ctx.lineTo(x + 8, 10); ctx.lineTo(x + 8, 64); ctx.fill(); }
    ctx.fillRect(0, 18, 128, 6); ctx.fillRect(0, 44, 128, 6);
    ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.fillRect(0, 24, 128, 2); ctx.fillRect(0, 50, 128, 2);
    return toTex(c);
  });
}

// Napis na kamizelce / boku pojazdu.
export function labelTexture(text, bg = '#111827', fg = '#facc15', w = 256, h = 64) {
  return memo(`label:${text}:${bg}:${fg}`, () => {
    const [c, ctx] = canvas(w, h);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = fg; ctx.font = `900 ${h * 0.62}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 2);
    return toTex(c, { repeat: false });
  });
}

// Niebo: gradient na dużej kuli.
export function skyTexture() {
  return memo('sky', () => {
    const [c, ctx] = canvas(8, 256);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#3f7cc4'); g.addColorStop(0.42, '#8fbbe6'); g.addColorStop(0.5, '#c9dcee'); g.addColorStop(0.56, '#c9d6de'); g.addColorStop(1, '#8b9aa3');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 8, 256);
    return toTex(c, { repeat: false, aniso: 1 });
  });
}
