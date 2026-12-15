// Proceduralne tekstury rysowane na <canvas> (bez plików graficznych – lekko i bez licencji).
// Styl minimalistyczny / low-poly: płaskie, jednolite kolory, bez szumu i gradientów.
// Kolor konkretnego budynku/terenu nadaje kolor wierzchołków.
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

// ------------------------------------------------------------------ STYL LOW-POLY
// Wszystko w płaskich, jednolitych kolorach (bez szumu i gradientów), jak w modelach
// low-poly: ściany mają kolor z wierzchołków, a okna to osobna nakładka z alfą,
// więc szyby zawsze są jasnoniebieskie niezależnie od koloru budynku.
const GLASS = '#8fd0ee', GLASS_HI = '#c4e9f8', GLASS_DARK = '#5aa9d6';
function flatWindow(ctx, x, y, w, h, { frame = '#ffffff', fw = 7, cross = true, sill = '#d1d5db' } = {}) {
  ctx.fillStyle = frame; ctx.fillRect(x - fw, y - fw, w + fw * 2, h + fw * 2);
  ctx.fillStyle = GLASS; ctx.fillRect(x, y, w, h);
  // jeden płaski "odblask" – ukośny pas jaśniejszego szkła
  ctx.fillStyle = GLASS_HI; ctx.beginPath(); ctx.moveTo(x, y + h * 0.55); ctx.lineTo(x + w * 0.5, y); ctx.lineTo(x + w * 0.72, y); ctx.lineTo(x, y + h * 0.85); ctx.closePath(); ctx.fill();
  if (cross) { ctx.fillStyle = frame; ctx.fillRect(x + w / 2 - fw / 2, y, fw, h); ctx.fillRect(x, y + h * 0.4 - fw / 2, w, fw); }
  if (sill) { ctx.fillStyle = sill; ctx.fillRect(x - fw - 6, y + h + fw, w + fw * 2 + 12, 8); }
}

// Kafel fasady: 256×256 px = 4 m szerokości × 3,2 m wysokości (jedno okno na kondygnację).
export const FACADE_TILE = { w: 4, h: 3.2 };
// Dawny interfejs: jednolita biała fasada (kolor daje kolor wierzchołków).
export function facadeTexture() { return plainTexture(); }
export function plainTexture() {
  return memo('plain', () => { const [c, ctx] = canvas(4); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 4, 4); return toTex(c, { aniso: 1 }); });
}
// Nakładka okien dla stylu fasady (przezroczyste tło, płaskie szyby i ramy). null = brak okien.
// variant (0–3) daje różne układy okien dla tego samego stylu – budynki nie są identyczne.
export function windowTexture(style, variant = 0) {
  if (style === 'wall') return null;
  return memo('windows:' + style + ':' + variant, () => {
    const [c, ctx] = canvas(256);
    ctx.clearRect(0, 0, 256, 256);
    const frame = { wood: '#e8833a', stone: '#4b5563', brick: '#f3f4f6', adobe: '#8a5a35' }[style] || '#ffffff';
    if (variant && style !== 'office' && style !== 'industrial') {
      if (variant === 1) { flatWindow(ctx, 40, 70, 64, 116, { frame, cross: false }); flatWindow(ctx, 152, 70, 64, 116, { frame, cross: false }); } // dwa wąskie okna
      else if (variant === 2) { flatWindow(ctx, 70, 44, 116, 150, { frame }); ctx.fillStyle = frame; ctx.fillRect(56, 196, 144, 10); } // wysokie okno balkonowe
      else { flatWindow(ctx, 22, 92, 212, 74, { frame, cross: false }); ctx.fillStyle = frame; for (const x of [92, 162]) ctx.fillRect(x, 92, 7, 74); } // pas okien
      return toTex(c);
    }
    if (variant && style === 'office') { // pionowe pasy szkła albo szachownica okien
      ctx.fillStyle = variant === 1 ? '#1f2937' : '#374151';
      if (variant === 1) { ctx.fillRect(0, 0, 256, 256); ctx.fillStyle = GLASS; ctx.fillRect(10, 0, 236, 256); ctx.fillStyle = GLASS_HI; ctx.fillRect(10, 0, 40, 256); ctx.fillStyle = '#1f2937'; ctx.fillRect(124, 0, 8, 256); }
      else { for (const x of [16, 144]) { ctx.fillStyle = '#374151'; ctx.fillRect(x - 6, 50, 108, 160); ctx.fillStyle = GLASS; ctx.fillRect(x, 56, 96, 148); ctx.fillStyle = GLASS_HI; ctx.fillRect(x, 56, 22, 148); } }
      return toTex(c);
    }
    switch (style) {
      case 'office': { // przeszklenie z ciemnymi szprosami i pasem stropu
        ctx.fillStyle = '#374151'; ctx.fillRect(0, 30, 256, 200);
        ctx.fillStyle = GLASS; for (const x of [8, 136]) ctx.fillRect(x, 38, 112, 184);
        ctx.fillStyle = GLASS_HI; for (const x of [8, 136]) { ctx.beginPath(); ctx.moveTo(x, 150); ctx.lineTo(x + 70, 38); ctx.lineTo(x + 100, 38); ctx.lineTo(x, 200); ctx.closePath(); ctx.fill(); }
        ctx.fillStyle = '#374151'; ctx.fillRect(0, 128, 256, 6);
        break;
      }
      case 'industrial': { // pas świetlików pod dachem
        ctx.fillStyle = '#4b5563'; ctx.fillRect(0, 24, 256, 32);
        ctx.fillStyle = GLASS; for (let x = 6; x < 256; x += 32) ctx.fillRect(x, 29, 24, 22);
        break;
      }
      case 'wood': flatWindow(ctx, 84, 70, 88, 104, { frame: '#e8833a' }); break;
      case 'stone': flatWindow(ctx, 84, 66, 88, 118, { frame: '#4b5563', sill: '#9ca3af' }); break;
      case 'brick': flatWindow(ctx, 80, 66, 96, 120, { frame: '#f3f4f6' }); break;
      case 'adobe': flatWindow(ctx, 94, 82, 68, 80, { frame: '#8a5a35', cross: false }); break;
      default: flatWindow(ctx, 80, 66, 96, 120, { frame: '#ffffff' });
    }
    return toTex(c);
  });
}

// Parter sklepu/lombardu: witryna + drzwi (kafel 8 m × 3,2 m, nie powtarza się w poziomie).
export function shopfrontTexture(kind) {
  return memo('shopfront:' + kind, () => {
    const [c, ctx] = canvas(512, 256);
    const accent = kind === 'pawn' ? '#f2b705' : '#22c55e';
    ctx.fillStyle = '#e5e7eb'; ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = accent; ctx.fillRect(0, 0, 512, 40); // pasek szyldu
    for (let x = 0; x < 512; x += 64) { ctx.fillStyle = '#ffffff'; ctx.fillRect(x, 40, 32, 14); ctx.fillStyle = accent; ctx.fillRect(x + 32, 40, 32, 14); } // markiza w paski
    ctx.fillStyle = '#374151'; ctx.fillRect(20, 66, 300, 182); ctx.fillRect(362, 66, 120, 190);
    ctx.fillStyle = GLASS; ctx.fillRect(28, 74, 284, 166); ctx.fillRect(370, 74, 104, 182);
    ctx.fillStyle = GLASS_HI; ctx.beginPath(); ctx.moveTo(28, 200); ctx.lineTo(150, 74); ctx.lineTo(200, 74); ctx.lineTo(28, 240); ctx.closePath(); ctx.fill();
    ctx.fillStyle = GLASS_DARK; for (let k = 0; k < 6; k++) ctx.fillRect(44 + k * 44, 196, 28, 44); // towar
    ctx.fillStyle = '#374151'; ctx.fillRect(418, 74, 6, 182); ctx.fillStyle = '#facc15'; ctx.fillRect(402, 160, 10, 5); ctx.fillRect(430, 160, 10, 5);
    return toTex(c, { repeat: false });
  });
}

export function doorTexture() {
  return memo('door', () => {
    const [c, ctx] = canvas(64, 128);
    ctx.fillStyle = '#f3f4f6'; ctx.fillRect(0, 0, 64, 128);
    ctx.fillStyle = '#e07b39'; ctx.fillRect(6, 6, 52, 122);
    ctx.fillStyle = '#c4622a'; ctx.fillRect(13, 64, 38, 52);
    ctx.fillStyle = GLASS; ctx.fillRect(15, 16, 34, 38);
    ctx.fillStyle = '#facc15'; ctx.fillRect(47, 74, 6, 6);
    return toTex(c, { repeat: false });
  });
}

// ------------------------------------------------------------------ DACHY (płaskie; kolor z wierzchołków)
export function roofTileTexture() { return plainTexture(); }
export function roofFlatTexture() { return plainTexture(); }

// ------------------------------------------------------------------ NAWIERZCHNIE
export function asphaltTexture() {
  return memo('asphalt', () => { const [c, ctx] = canvas(4); ctx.fillStyle = '#7a7f88'; ctx.fillRect(0, 0, 4, 4); return toTex(c, { aniso: 1 }); });
}
// Szosa: u = w poprzek (0..1), v = wzdłuż (1 kafel = 12 m). Linie krawędziowe + przerywana środkowa.
export function highwayTexture() {
  return memo('highway', () => {
    const [c, ctx] = canvas(128, 256);
    ctx.fillStyle = '#5f646d'; ctx.fillRect(0, 0, 128, 256);
    ctx.fillStyle = '#f5f5f4'; ctx.fillRect(5, 0, 4, 256); ctx.fillRect(119, 0, 4, 256);
    ctx.fillStyle = '#facc15'; ctx.fillRect(61, 0, 6, 128);
    return toTex(c);
  });
}
export function pavingTexture() {
  return memo('paving', () => {
    const [c, ctx] = canvas(64);
    ctx.fillStyle = '#b9bcc0'; ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#c8cbcf'; ctx.fillRect(2, 2, 60, 60);
    return toTex(c);
  });
}
// Teren: jednolita biel (cały kolor daje kolor wierzchołków).
export function groundDetailTexture() { return plainTexture(); }

// ------------------------------------------------------------------ POLA UPRAWNE (płaskie pasy)
const CROPS = {
  wheat: ['#e9c46a', '#d9ae4a'], green: ['#7cb342', '#689f38'], plowed: ['#8d6e4f', '#7a5c40'],
  corn: ['#5c8f2e', '#4d7a24'], rapeseed: ['#f5d90a', '#e2c400'], stubble: ['#d9c27c', '#bfa45a'],
};
export function cropTexture(crop) {
  return memo('crop:' + crop, () => {
    const [c, ctx] = canvas(64);
    const [a, b] = CROPS[crop] || CROPS.green;
    ctx.fillStyle = b; ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = a; for (let x = 0; x < 64; x += 16) ctx.fillRect(x, 0, 10, 64);
    return toTex(c);
  });
}

// ------------------------------------------------------------------ KORA, PŁOT
export function barkTexture(type) {
  return memo('bark:' + type, () => {
    const [c, ctx] = canvas(32, 64);
    ctx.fillStyle = type === 'birch' ? '#f1f0ea' : type === 'pine' ? '#6b4a32' : type === 'dead' ? '#6f6253' : '#7a5236'; ctx.fillRect(0, 0, 32, 64);
    if (type === 'birch') { ctx.fillStyle = '#2b2b2b'; for (const [x, y, w] of [[2, 8, 10], [18, 22, 9], [6, 38, 12], [20, 52, 8]]) ctx.fillRect(x, y, w, 3); }
    return toTex(c);
  });
}
export function fenceTexture() {
  return memo('fence', () => {
    const [c, ctx] = canvas(128, 64);
    ctx.clearRect(0, 0, 128, 64);
    ctx.fillStyle = '#f5f5f4';
    for (let x = 4; x < 128; x += 16) { ctx.beginPath(); ctx.moveTo(x, 64); ctx.lineTo(x, 10); ctx.lineTo(x + 4, 4); ctx.lineTo(x + 8, 10); ctx.lineTo(x + 8, 64); ctx.fill(); }
    ctx.fillRect(0, 18, 128, 6); ctx.fillRect(0, 44, 128, 6);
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

// Niebo: prosty, czysty gradient (błękit u góry, jasny horyzont).
export function skyTexture() {
  return memo('sky', () => {
    const [c, ctx] = canvas(8, 256);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#4a9fe0'); g.addColorStop(0.4, '#8cc8f0'); g.addColorStop(0.5, '#d6ecf7'); g.addColorStop(0.53, '#d6ecf7'); g.addColorStop(1, '#a9c7d6');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 8, 256);
    return toTex(c, { repeat: false, aniso: 1 });
  });
}
