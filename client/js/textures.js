// Proceduralne tekstury rysowane na <canvas> (bez plików graficznych – lekko i bez licencji).
// v31: zamiast jednolitych płaskich kolorów – materiały z detalem: cegła, tynk, deski, kamień, beton, blacha,
// dachówka, asfalt i kostka. Fasady mają komplet map: kolor, relief (normal map) i maskę
// (R = ile koloru ściany z wierzchołków, G = chropowatość, B = szkło / metal, czyli odbicie nieba).
import * as THREE from 'three';

const cache = new Map();
let rnd = mulberry(12345);
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = (a, b) => a + (b - a) * rnd();
const RI = (a, b) => Math.floor(R(a, b + 1));

function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; }
function toTex(c, { repeat = true, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}
function memo(key, fn) {
  if (!cache.has(key)) { rnd = mulberry(hash(key)); cache.set(key, fn()); } return cache.get(key); }
function hash(s) { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; }
const grey = (v) => { const k = Math.max(0, Math.min(255, Math.round(v))); return `rgb(${k},${k},${k})`; };

// drobne plamki o losowej jasności (ziarno materiału)
function grain(ctx, w, h, n, min, max, size = 2, a0 = 0.04, a1 = 0.16) {
  for (let i = 0; i < n; i++) {
    const v = Math.round(R(min, max));
    ctx.fillStyle = `rgba(${v},${v},${v},${R(a0, a1).toFixed(2)})`;
    ctx.fillRect(R(0, w), R(0, h), R(1, size), R(1, size));
  }
}

// ------------------------------------------------------------------ SZUM (wspólny dla nieba, terenu, wody i dróg)
// Kafelkowany szum 256²: R – duże plamy (fbm), G – drobne ziarno, B – inne plamy, A – „żyłki” (skały, fale).
export function noiseTexture() {
  return memo('noise', () => {
    const N = 256, out = new Uint8Array(N * N * 4);
    const lattice = (p, seed) => { const r = mulberry(seed), g = new Float32Array(p * p); for (let i = 0; i < g.length; i++) g[i] = r(); return g; };
    const layer = (p, seed) => {
      const g = lattice(p, seed), res = new Float32Array(N * N), s = p / N;
      for (let y = 0; y < N; y++) {
        const fy = y * s, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty), a = (y0 % p) * p, b = ((y0 + 1) % p) * p;
        for (let x = 0; x < N; x++) {
          const fx = x * s, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx), i = x0 % p, j = (x0 + 1) % p;
          res[y * N + x] = (g[a + i] * (1 - sx) + g[a + j] * sx) * (1 - sy) + (g[b + i] * (1 - sx) + g[b + j] * sx) * sy;
        }
      }
      return res;
    };
    const fbm = (p0, oct, seed) => { const acc = new Float32Array(N * N); let amp = 0.5, tot = 0; for (let o = 0; o < oct; o++) { const l = layer(p0 << o, seed + o * 31); for (let i = 0; i < acc.length; i++) acc[i] += l[i] * amp; tot += amp; amp *= 0.5; } for (let i = 0; i < acc.length; i++) acc[i] /= tot; return acc; };
    const norm = (a) => { let lo = 1e9, hi = -1e9; for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; } for (let i = 0; i < a.length; i++) a[i] = (a[i] - lo) / (hi - lo); return a; };
    const r = norm(fbm(4, 6, 11)), g = norm(fbm(48, 2, 77)), b = norm(fbm(3, 6, 301)), v = norm(fbm(6, 5, 911));
    for (let i = 0; i < N * N; i++) { out[i * 4] = r[i] * 255; out[i * 4 + 1] = g[i] * 255; out[i * 4 + 2] = b[i] * 255; out[i * 4 + 3] = (1 - Math.abs(v[i] * 2 - 1)) * 255; }
    const t = new THREE.DataTexture(out, N, N, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    return t;
  });
}

// ------------------------------------------------------------------ RELIEF: mapa normalnych z mapy wysokości
function normalFrom(hc, strength) {
  const w = hc.width, h = hc.height, src = hc.getContext('2d').getImageData(0, 0, w, h).data, [c, ctx] = canvas(w, h), out = ctx.createImageData(w, h), d = out.data;
  const at = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (at(x - 1, y) - at(x + 1, y)) / 255 * strength, dy = (at(x, y + 1) - at(x, y - 1)) / 255 * strength, l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    d[i] = (dx / l * 0.5 + 0.5) * 255; d[i + 1] = (dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);
  return toTex(c, { srgb: false, aniso: 4 });
}

// ------------------------------------------------------------------ FASADY
// Kafel fasady: 512×512 px = jedno okno × jedna kondygnacja (ok. 4 × 3,2 m); ściana ma całkowitą liczbę kafli,
// więc okna nigdy nie są przecięte na rogu budynku.
export const FACADE_TILE = { w: 4, h: 3.2 };
const S = 512;
const GLASS = '#78848a';
class Facade {
  constructor(w = S, h = S) {
    this.w = w; this.h = h;
    [this.ac, this.a] = canvas(w, h); [this.mc, this.m] = canvas(w / 2, h / 2); [this.hc, this.hh] = canvas(w / 2, h / 2);
    this.m.scale(0.5, 0.5); this.hh.scale(0.5, 0.5);
  }
  // tint: 1 = kolor ściany z wierzchołków, 0 = własny kolor; r – chropowatość, g – szkło/metal, z – wysokość 0..255
  rect(x, y, w, h, { c, tint = 0, r = 0.85, g = 0, z } = {}) {
    if (c) { this.a.fillStyle = c; this.a.fillRect(x, y, w, h); }
    this.m.fillStyle = `rgb(${Math.round(tint * 255)},${Math.round(r * 255)},${Math.round(g * 255)})`; this.m.fillRect(x, y, w, h);
    if (z != null) { this.hh.fillStyle = grey(z); this.hh.fillRect(x, y, w, h); }
  }
  shade(x, y, w, h, a, dir = 'v') { // cień (gradient) na kolorze – głębia wnęk i gzymsów
    const g = dir === 'v' ? this.a.createLinearGradient(0, y, 0, y + h) : this.a.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, `rgba(10,14,24,${a})`); g.addColorStop(1, 'rgba(10,14,24,0)'); this.a.fillStyle = g; this.a.fillRect(x, y, w, h);
  }
  // okno we wnęce: opaska, rama, szyby ze szprosami, parapet, cień nadproża
  window(x, y, w, h, { frame = '#e9e7e1', fw = 10, cols = 2, bar = 0.32, trim = 12, trimC = null, sill = '#c9c6bf', lintel = null, reveal = 10 } = {}) {
    if (trim) this.rect(x - trim, y - trim, w + trim * 2, h + trim * 2, trimC ? { c: trimC, z: 165 } : { c: '#f4f4f4', tint: 0.75, z: 165 });
    if (lintel) this.rect(x - trim - 8, y - trim - 26, w + trim * 2 + 16, 28, { c: lintel, z: 178 });
    this.rect(x, y, w, h, { c: '#3a3d42', z: 40 });
    this.rect(x + 3, y + reveal, w - 6, h - reveal, { c: frame, r: 0.55, z: 70 });
    const gx = x + 3 + fw, gy = y + reveal + fw, gw = w - 6 - fw * 2, gh = h - reveal - fw * 2;
    this.rect(gx, gy, gw, gh, { c: GLASS, r: 0.12, g: 0.75, z: 45 });
    const cw = gw / cols;
    for (let i = 1; i < cols; i++) this.rect(gx + cw * i - fw / 2, gy, fw, gh, { c: frame, r: 0.55, z: 70 });
    if (bar) this.rect(gx, gy + gh * bar - fw / 2, gw, fw * 0.8, { c: frame, r: 0.55, z: 70 });
    this.shade(gx, gy, gw, 26, 0.55); this.shade(x + 3, y, w - 6, 16, 0.8); this.shade(gx, gy, 14, gh, 0.35, 'h');
    if (sill) { this.rect(x - trim - 8, y + h, w + trim * 2 + 16, 14, { c: sill, z: 210 }); this.shade(x - trim - 4, y + h + 14, w + trim * 2 + 8, 22, 0.35); }
  }
  shutters(x, y, w, h, sw, c) {
    for (const sx of [x - sw - 14, x + w + 14]) {
      this.rect(sx, y, sw, h, { c, r: 0.7, z: 190 });
      for (let k = y + 10; k < y + h - 10; k += 14) { this.a.fillStyle = 'rgba(0,0,0,0.22)'; this.a.fillRect(sx + 6, k, sw - 12, 4); this.hh.fillStyle = grey(150); this.hh.fillRect(sx + 6, k, sw - 12, 5); }
    }
  }
  done(strength = 2.2) { return { map: toTex(this.ac), mask: toTex(this.mc, { srgb: false, aniso: 4 }), normal: normalFrom(this.hc, strength) }; }
}
const pickBrick = () => ['rgba(60,28,22,0.42)', 'rgba(255,214,170,0.26)', 'rgba(30,24,30,0.36)', 'rgba(210,120,80,0.28)'][RI(0, 3)];
// podkłady ścian (szare odcienie – kolor daje budynek)
const BASE = {
  brick(f) {
    f.rect(0, 0, f.w, f.h, { c: '#d3cbc2', tint: 0.45, r: 0.95, z: 96 });
    const rows = 32, bh = f.h / rows, cols = Math.round(f.w / 34), bw = f.w / cols;
    for (let j = 0; j < rows; j++) for (let i = -1; i < cols; i++) {
      const x = i * bw + (j % 2 ? bw / 2 : 0), v = R(196, 252), px = x + 1.5, w = bw - 3, y = j * bh + 1.5, h = bh - 3;
      for (const ox of x < 0 ? [0, f.w] : [0]) { f.rect(px + ox, y, w, h, { c: grey(v), tint: 1, r: 0.9, z: 128 + R(-12, 14) }); }
    }
    grain(f.a, f.w, f.h, 1800, 60, 200, 3);
    for (let k = 0; k < 46; k++) { const j = RI(0, rows - 1), i = RI(0, cols - 1), x = i * bw + (j % 2 ? bw / 2 : 0); if (x + bw > f.w) continue; f.a.fillStyle = pickBrick(); f.a.fillRect(x + 1.5, j * bh + 1.5, bw - 3, bh - 3); } // cegły z innego wypału
  },
  plaster(f) {
    f.rect(0, 0, f.w, f.h, { c: '#f3f1ee', tint: 1, r: 0.94, z: 128 });
    grain(f.a, f.w, f.h, 5200, 120, 255, 3, 0.05, 0.2); grain(f.hh, f.w, f.h, 5200, 90, 168, 5, 0.1, 0.3);
    for (let k = 0; k < 5; k++) { const x = R(0, f.w), w = R(8, 26); const g = f.a.createLinearGradient(0, 0, 0, f.h); g.addColorStop(0, 'rgba(70,60,45,0.09)'); g.addColorStop(R(0.4, 0.9), 'rgba(70,60,45,0)'); f.a.fillStyle = g; f.a.fillRect(x, 0, w, f.h); } // zacieki
  },
  wood(f) {
    const n = 16, h = f.h / n;
    for (let j = 0; j < n; j++) {
      f.rect(0, j * h, f.w, h, { c: grey(R(214, 250)), tint: 1, r: 0.82, z: 120 });
      const g = f.hh.createLinearGradient(0, j * h, 0, (j + 1) * h); g.addColorStop(0, grey(70)); g.addColorStop(0.16, grey(112)); g.addColorStop(1, grey(190)); f.hh.fillStyle = g; f.hh.fillRect(0, j * h, f.w, h);
      f.a.fillStyle = 'rgba(25,18,10,0.42)'; f.a.fillRect(0, j * h, f.w, 3);
      for (let k = 0; k < 7; k++) { f.a.strokeStyle = `rgba(60,40,20,${R(0.05, 0.16)})`; f.a.lineWidth = R(0.6, 1.8); const y = j * h + R(5, h - 2); f.a.beginPath(); f.a.moveTo(0, y); f.a.bezierCurveTo(f.w * 0.3, y + R(-3, 3), f.w * 0.7, y + R(-3, 3), f.w, y); f.a.stroke(); }
    }
  },
  stone(f) {
    f.rect(0, 0, f.w, f.h, { c: '#a9a49b', tint: 0.5, r: 0.95, z: 80 });
    const rows = 10, bh = f.h / rows;
    for (let j = 0; j < rows; j++) { let x = 0; const o = j % 2 ? R(20, 50) : 0; const xs = [0]; while (x < f.w - 60) { x += R(56, 110); xs.push(Math.min(f.w, x)); } xs[xs.length - 1] = f.w;
      for (let i = 0; i < xs.length - 1; i++) for (const s of [0, f.w]) f.rect(xs[i] + 2 + o - s, j * bh + 2, xs[i + 1] - xs[i] - 4, bh - 4, { c: grey(198 + ((i * 37 + j * 61) % 50)), tint: 1, r: 0.9, z: 130 + ((i * 53 + j * 17) % 40) }); }
    grain(f.a, f.w, f.h, 3500, 80, 220, 4);
  },
  // v46: blok z wielkiej płyty po termomodernizacji – drobny tynk „baranek”, spoiny płyt, plamy po naprawach
  blok(f) {
    f.rect(0, 0, f.w, f.h, { c: '#f1efeb', tint: 1, r: 0.95, z: 140 });
    grain(f.a, f.w, f.h, 9000, 130, 255, 2, 0.06, 0.2); grain(f.hh, f.w, f.h, 9000, 96, 180, 4, 0.15, 0.4);
    for (let k = 0; k < 2; k++) { f.a.fillStyle = `rgba(${RI(110, 150)},${RI(105, 135)},${RI(95, 120)},0.07)`; f.a.fillRect(R(0, f.w * 0.7), R(0, f.h * 0.7), R(60, 170), R(50, 130)); }
    f.rect(0, 0, 5, f.h, { c: '#a7a39b', tint: 0.8, z: 40 }); f.rect(0, 0, f.w, 6, { c: '#a7a39b', tint: 0.8, z: 40 }); f.shade(0, 6, f.w, 14, 0.12);
  },
  concrete(f, joints = true) {
    f.rect(0, 0, f.w, f.h, { c: '#eceae6', tint: 1, r: 0.88, z: 140 });
    grain(f.a, f.w, f.h, 3600, 130, 250, 4, 0.04, 0.14);
    if (joints) { for (const x of [0]) f.rect(x, 0, 4, f.h, { c: '#8d8b86', tint: 0.8, z: 50 }); f.rect(0, 0, f.w, 4, { c: '#8d8b86', tint: 0.8, z: 50 }); }
  },
  metal(f) {
    const n = 32, w = f.w / n;
    for (let i = 0; i < n; i++) { f.rect(i * w, 0, w, f.h, { c: grey(i % 2 ? 236 : 208), tint: 1, r: 0.55, g: 0.12, z: i % 2 ? 190 : 80 }); }
    grain(f.a, f.w, f.h, 900, 90, 220, 3);
    for (let k = 0; k < 6; k++) { const x = R(0, f.w); const g = f.a.createLinearGradient(0, 0, 0, f.h); g.addColorStop(0, 'rgba(110,60,25,0.16)'); g.addColorStop(1, 'rgba(110,60,25,0)'); f.a.fillStyle = g; f.a.fillRect(x, 0, R(4, 14), f.h * R(0.4, 1)); }
  },
};
const WIN = {
  brick: { frame: '#ece9e2', trim: 0, lintel: '#cfc8bb', sill: '#cfc8bb' }, stone: { frame: '#4a4f57', trim: 14, trimC: '#c9c4ba', sill: '#c9c4ba' },
  wood: { frame: '#f4f1ea', trim: 14, trimC: '#f1ede4', sill: '#e4dfd4' }, plaster: { frame: '#f3f1ec', trim: 13, trimC: '#f0ece4', sill: '#d9d4ca' },
};
// Komplet map fasady. style: brick/plaster/wood/stone/office/industrial/wall, variant 0–3 – układ okien.
export function facadeMaps(style, variant = 0) {
  return memo(`facade:${style}:${variant}`, () => {
    const f = new Facade();
    if (style.startsWith('gable-')) { (BASE[style.slice(6)] || BASE.plaster)(f); return f.done(); }
    if (style === 'wall') { BASE.concrete(f); f.shade(0, f.h * 0.75, f.w, f.h * 0.25, 0.02); return f.done(1.6); }
    if (style === 'industrial') {
      BASE.metal(f);
      if (variant === 0) { f.rect(18, 70, f.w - 36, 96, { c: '#4b5259', z: 200 }); for (let k = 0; k < 4; k++) f.rect(30 + k * 115, 80, 105, 76, { c: GLASS, r: 0.18, g: 0.7, z: 60 }); f.shade(18, 166, f.w - 36, 22, 0.35); }
      return f.done(1.8);
    }
    if (style === 'office') {
      if (variant === 0) { // pasy szkła i betonowe pasy międzypiętrowe
        BASE.concrete(f, false); f.rect(0, 96, f.w, 330, { c: '#2b3138', r: 0.5, g: 0.2, z: 50 });
        for (let k = 0; k < 4; k++) f.rect(k * 128 + 5, 104, 118, 314, { c: GLASS, r: 0.08, g: 0.82, z: 42 });
        for (let k = 0; k < 4; k++) f.rect(k * 128 + 5, 330, 118, 6, { c: '#2b3138', r: 0.5, g: 0.2, z: 70 });
        f.shade(0, 96, f.w, 44, 0.6); f.shade(0, 426, f.w, 20, 0.3);
      } else if (variant === 1) { // ściana kurtynowa: szkło od stropu do stropu, pionowe żebra
        f.rect(0, 0, f.w, f.h, { c: '#38424d', r: 0.4, g: 0.35, z: 90 });
        for (let k = 0; k < 4; k++) { f.rect(k * 128 + 7, 82, 114, 430, { c: GLASS, r: 0.06, g: 0.86, z: 60 }); f.rect(k * 128 + 7, 0, 114, 74, { c: '#59656e', r: 0.2, g: 0.6, z: 70 }); f.rect(k * 128 - 4, 0, 9, f.h, { c: '#d3d8dc', r: 0.35, g: 0.5, z: 235 }); f.rect(f.w - 4 + k * 0, 0, 4, f.h, { c: '#d3d8dc', r: 0.35, g: 0.5, z: 235 }); }
        f.shade(0, 82, f.w, 26, 0.35);
      } else { // płyty elewacyjne z pojedynczymi oknami
        BASE.concrete(f);
        for (const x of [46, 302]) f.window(x, 96, 164, 300, { frame: '#3b434c', fw: 8, cols: 2, bar: 0, trim: 0, sill: null, reveal: 16 });
        f.rect(f.w / 2 - 2, 0, 4, f.h, { c: '#8d8b86', tint: 0.8, z: 50 });
      }
      return f.done(1.9);
    }
    if (style === 'blok') { // 0 – okno trójdzielne, 1 – dwa okna, 2 – portfenetr z balustradą, 3 – klatka schodowa z luksferami
      BASE.blok(f); const o = { frame: '#f6f6f3', fw: 11, trim: 9, trimC: '#fbfaf7', sill: '#b9bcc0' };
      const ac = (x, y, w = 74) => { f.rect(x, y, w, 52, { c: '#dcdedd', r: 0.6, z: 215 }); f.rect(x + 6, y + 6, w * 0.6, 40, { c: '#6f757a', r: 0.6, z: 180 }); for (let k = 0; k < 5; k++) f.rect(x + 8, y + 10 + k * 7, w * 0.55, 2, { c: '#b9bec2' }); f.shade(x, y + 52, w, 26, 0.35); };
      if (variant === 1) { f.window(58, 140, 150, 226, { ...o, cols: 2, bar: 0 }); f.window(304, 140, 150, 226, { ...o, cols: 2, bar: 0 }); }
      else if (variant === 2) { f.window(140, 92, 232, 398, { ...o, cols: 2, bar: 0, sill: null }); f.rect(112, 300, 288, 14, { c: '#5b636b', r: 0.5, z: 235 }); f.rect(112, 474, 288, 12, { c: '#5b636b', r: 0.5, z: 235 }); for (let k = 0; k < 15; k++) f.rect(118 + k * 19.6, 312, 6, 164, { c: '#5b636b', r: 0.5, z: 225 }); }
      else if (variant === 3) { f.rect(150, 0, 212, f.h, { c: '#8d9499', r: 0.5, z: 60 }); for (let j = 0; j < 12; j++) for (let i = 0; i < 5; i++) { f.rect(155 + i * 41, j * 42.7 + 3, 37, 37, { c: grey(150 + R(0, 55)), r: 0.22, g: 0.3, z: 120 }); f.a.fillStyle = 'rgba(255,255,255,0.35)'; f.a.fillRect(160 + i * 41, j * 42.7 + 8, 12, 5); f.a.fillStyle = 'rgba(20,50,60,0.25)'; f.a.fillRect(162 + i * 41, j * 42.7 + 28, 26, 8); } }
      else { f.window(92, 140, 328, 226, { ...o, cols: 3, bar: 0 }); ac(430, 392, 66); }
      return f.done(2);
    }
    const st = BASE[style] ? style : 'plaster', o = WIN[st] || WIN.plaster;
    BASE[st](f);
    if (variant === 1) { f.window(74, 130, 124, 250, { ...o, cols: 1 }); f.window(314, 130, 124, 250, { ...o, cols: 1 }); }
    else if (variant === 2) { f.window(150, 96, 212, 396, { ...o, cols: 2, bar: 0.24, sill: null }); f.rect(166, 380, 180, 96, { c: o.frame, r: 0.6, z: 70 }); f.rect(180, 392, 70, 72, { c: '#d8d4ca', z: 55 }); f.rect(262, 392, 70, 72, { c: '#d8d4ca', z: 55 }); }
    else if (variant === 3) { f.window(76, 150, 360, 210, { ...o, cols: 3, bar: 0.3 }); }
    else { f.window(166, 130, 180, 250, { ...o }); if (st === 'plaster' || st === 'wood') f.shutters(166, 130, 180, 250, 74, st === 'wood' ? '#3f5a4a' : '#4d6472'); }
    return f.done();
  });
}
// Parter: witryny (kafel 8 m × 1 kondygnacja). shop0–2 – sklepy, lobby – przeszklone wejście biurowca,
// pawn / shop – lokale, które można obrabować.
export function groundMaps(kind) {
  return memo('ground:' + kind, () => {
    const f = new Facade(1024, 512);
    if (kind === 'lobby') {
      f.rect(0, 0, 1024, 512, { c: '#8f9296', r: 0.35, g: 0.05, z: 150 }); grain(f.a, 1024, 512, 4200, 60, 220, 3, 0.05, 0.2);
      for (let k = 0; k < 4; k++) { f.rect(k * 256 + 26, 40, 204, 452, { c: '#262b31', r: 0.4, g: 0.3, z: 60 }); f.rect(k * 256 + 36, 50, 88, 432, { c: '#7d898f', r: 0.07, g: 0.8, z: 42 }); f.rect(k * 256 + 132, 50, 88, 432, { c: '#7d898f', r: 0.07, g: 0.8, z: 42 }); f.shade(k * 256 + 26, 40, 204, 60, 0.55); }
      return f.done();
    }
    const wood = { shop0: '#24483a', shop1: '#5b2a26', shop2: '#23344d', pawn: '#4a3413', shop: '#1f4a35' }[kind] || '#2f3a44';
    f.rect(0, 0, 1024, 512, { c: wood, r: 0.6, z: 150 });
    f.rect(0, 0, 1024, 92, { c: wood, r: 0.6, z: 190 }); f.shade(0, 92, 1024, 40, 0.5);
    f.rect(0, 440, 1024, 72, { c: '#8a8781', r: 0.9, z: 175 });
    const pane = (x, w) => { // witryna z towarem na półkach, oświetlona od środka
      f.rect(x, 110, w, 322, { c: '#1b1e22', z: 70 });
      const gx = x + 10, gw = w - 20; f.rect(gx, 120, gw, 302, { c: '#54606a', r: 0.12, g: 0.35, z: 45 });
      const g = f.a.createLinearGradient(0, 120, 0, 422); g.addColorStop(0, '#d9b779'); g.addColorStop(0.5, '#8f7a57'); g.addColorStop(1, '#3f3a33'); f.a.fillStyle = g; f.a.fillRect(gx, 120, gw, 302);
      for (const y of [232, 318, 404]) { f.a.fillStyle = '#4a3a28'; f.a.fillRect(gx, y, gw, 7); for (let q = gx + 8; q < gx + gw - 26;) { const bw = R(14, 34), bh = R(22, 62); f.a.fillStyle = `hsl(${RI(0, 360)},${RI(25, 60)}%,${RI(35, 66)}%)`; f.a.fillRect(q, y - bh, bw, bh); q += bw + R(4, 14); } }
      f.a.fillStyle = 'rgba(210,230,245,0.16)'; f.a.beginPath(); f.a.moveTo(gx, 340); f.a.lineTo(gx + gw * 0.5, 120); f.a.lineTo(gx + gw * 0.78, 120); f.a.lineTo(gx, 422); f.a.fill();
      f.shade(gx, 120, gw, 40, 0.55);
    };
    pane(28, 372); pane(624, 372);
    f.rect(428, 110, 168, 402, { c: '#1b1e22', z: 40 }); f.rect(440, 124, 144, 388, { c: wood, r: 0.5, z: 80 }); f.rect(458, 142, 108, 258, { c: '#7d6a4c', r: 0.12, g: 0.3, z: 60 }); f.rect(562, 330, 10, 40, { c: '#d9b04a', r: 0.3, g: 0.8, z: 200 }); f.shade(428, 110, 168, 50, 0.6);
    return f.done();
  });
}
// Szyldy sklepów w miastach (atlas 2×8, zwykłe lokale – nie cele napadów).
export const SIGNS = ['PIEKARNIA', 'KWIACIARNIA', 'FRYZJER', 'KAWIARNIA', 'WARZYWNIAK', 'PIZZERIA', 'OPTYK', 'SZEWC', 'KEBAB', 'PRALNIA', 'LODY', 'BAR MLECZNY', 'RTV-AGD', 'PAPIERNICZY', 'CUKIERNIA', 'ZOOLOGICZNY'];
const SIGN_BG = ['#7a2e1d', '#2f5d3a', '#1d3557', '#4a2c1a', '#3a6b2b', '#8a1c1c', '#1f4e5f', '#4b3621', '#b45309', '#2b5b8a', '#a03464', '#25524a', '#262b33', '#6b4a1b', '#7b2d4b', '#33691e'];
export function signAtlas() {
  return memo('signs', () => {
    const [c, x] = canvas(1024, 1024);
    SIGNS.forEach((t, i) => {
      const px = (i % 2) * 512, py = Math.floor(i / 2) * 128;
      x.fillStyle = SIGN_BG[i]; x.fillRect(px, py, 512, 128); x.strokeStyle = 'rgba(255,240,210,0.75)'; x.lineWidth = 5; x.strokeRect(px + 10, py + 10, 492, 108);
      x.fillStyle = '#fdf3dc'; x.font = `700 ${t.length > 10 ? 54 : 66}px Rajdhani, system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, px + 256, py + 68);
    });
    return toTex(c, { repeat: false });
  });
}
export function fuelPriceTexture() { // pylon stacji: logo i ceny paliw
  return memo('fuelPrices', () => {
    const [c, x] = canvas(256, 512); x.fillStyle = '#c8161d'; x.fillRect(0, 0, 256, 150); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 62px Rajdhani, system-ui, sans-serif'; x.fillText('STACJA', 128, 50); x.fillText('PALIW', 128, 108);
    x.fillStyle = '#f2f2ef'; x.fillRect(0, 150, 256, 362);
    [['95', '6,29', '#2f8f3a'], ['98', '6,99', '#1f5fa8'], ['ON', '6,45', '#1b1b1b'], ['LPG', '2,89', '#d08a12']].forEach(([n, v, k], i) => { const y = 164 + i * 86; x.fillStyle = k; x.fillRect(12, y, 84, 70); x.fillStyle = '#fff'; x.font = '700 44px Rajdhani, system-ui, sans-serif'; x.fillText(n, 54, y + 38); x.fillStyle = '#15181b'; x.fillRect(104, y, 140, 70); x.fillStyle = '#ffcf4a'; x.font = '700 56px Rajdhani, system-ui, sans-serif'; x.fillText(v, 174, y + 38); });
    return toTex(c, { repeat: false });
  });
}
export function doorTexture() {
  return memo('door', () => {
    const [c, ctx] = canvas(128, 256);
    ctx.fillStyle = '#e8e4da'; ctx.fillRect(0, 0, 128, 256);
    ctx.fillStyle = '#26211d'; ctx.fillRect(10, 10, 108, 246);
    ctx.fillStyle = '#6d3f22'; ctx.fillRect(14, 14, 100, 242);
    for (let k = 0; k < 40; k++) { ctx.fillStyle = `rgba(30,14,4,${R(0.05, 0.16)})`; ctx.fillRect(R(14, 112), 14, R(1, 3), 242); }
    for (const [x, y, w, h] of [[26, 132, 34, 100], [68, 132, 34, 100]]) { ctx.fillStyle = '#4c2a15'; ctx.fillRect(x, y, w, h); ctx.fillStyle = '#7d4b2a'; ctx.fillRect(x + 5, y + 6, w - 10, h - 12); }
    ctx.fillStyle = '#3a4c59'; ctx.fillRect(26, 30, 76, 84); ctx.fillStyle = '#7c98aa'; ctx.beginPath(); ctx.moveTo(26, 96); ctx.lineTo(76, 30); ctx.lineTo(94, 30); ctx.lineTo(26, 114); ctx.fill(); ctx.fillStyle = '#6d3f22'; ctx.fillRect(61, 30, 6, 84);
    ctx.fillStyle = '#d6b154'; ctx.fillRect(100, 140, 7, 24);
    return toTex(c, { repeat: false });
  });
}

// ------------------------------------------------------------------ DACHY (szarości; kolor z wierzchołków)
export function roofTileMaps() { // dachówka: 1 kafel = 3 × 3 m
  return memo('rooftile', () => {
    const [c, x] = canvas(512), [hc, hx] = canvas(256); hx.scale(0.5, 0.5);
    x.fillStyle = '#8a8a8a'; x.fillRect(0, 0, 512, 512); hx.fillStyle = grey(60); hx.fillRect(0, 0, 512, 512);
    const rows = 10, cols = 12, h = 512 / rows, w = 512 / cols;
    for (let j = 0; j < rows; j++) for (let i = -1; i <= cols; i++) {
      const px = i * w + (j % 2 ? w / 2 : 0), v = 186 + ((((i + cols) % cols) * 71 + j * 43) % 62), y = j * h;
      x.fillStyle = grey(v); x.beginPath(); x.moveTo(px + 1, y); x.lineTo(px + w - 1, y); x.lineTo(px + w - 1, y + h * 0.72); x.quadraticCurveTo(px + w / 2, y + h * 1.12, px + 1, y + h * 0.72); x.fill();
      const g = x.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, 'rgba(0,0,0,0.42)'); g.addColorStop(0.3, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(px, y, w, h);
      const q = hx.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, grey(80)); q.addColorStop(1, grey(225)); hx.fillStyle = q; hx.fillRect(px + 2, y, w - 4, h * 0.96);
    }
    return { map: toTex(c), normal: normalFrom(hc, 1.6) };
  });
}
export function roofFlatTexture() { // papa / żwir na dachach płaskich
  return memo('roofflat', () => {
    const [c, x] = canvas(256); x.fillStyle = '#d6d6d6'; x.fillRect(0, 0, 256, 256); grain(x, 256, 256, 6500, 70, 255, 3, 0.1, 0.35);
    x.fillStyle = 'rgba(40,40,40,0.28)'; x.fillRect(0, 0, 256, 2); x.fillRect(0, 128, 256, 2); return toTex(c, { aniso: 4 });
  });
}

// ------------------------------------------------------------------ NAWIERZCHNIE
function asphaltBase(x, w, h, base = 92) {
  x.fillStyle = grey(base); x.fillRect(0, 0, w, h);
  grain(x, w, h, Math.round(w * h / 14), 20, 210, 2.4, 0.06, 0.26);
  for (let k = 0; k < 5; k++) { x.fillStyle = `rgba(20,20,24,${R(0.02, 0.05)})`; x.beginPath(); x.ellipse(R(0, w), R(0, h), R(12, w * 0.16), R(8, h * 0.08), R(0, 3), 0, 7); x.fill(); }
}
function cracks(x, w, h, n) {
  x.strokeStyle = 'rgba(28,28,31,0.32)';
  for (let k = 0; k < n; k++) { x.lineWidth = R(0.7, 1.4); let px = R(w * 0.2, w * 0.8), py = R(h * 0.2, h * 0.8), a = R(0, 6.28); x.beginPath(); x.moveTo(px, py); for (let q = 0; q < 9; q++) { a += R(-0.45, 0.45); px += Math.cos(a) * R(7, 15); py += Math.sin(a) * R(7, 15); x.lineTo(px, py); } x.stroke(); }
}
export function asphaltTexture() { return memo('asphalt', () => { const [c, x] = canvas(512); asphaltBase(x, 512, 512, 112); cracks(x, 512, 512, 4); return toTex(c); }); }
// Szosa: u = w poprzek (0..1), v = wzdłuż (1 kafel = 12 m). Białe linie jak na polskich drogach, ślady kół, spękania.
export function highwayTexture(plain = false) { // plain – ten sam asfalt bez linii i kolein (skrzyżowania)
  return memo(plain ? 'highwayPlain' : 'highway', () => {
    const W = 1024, H = 1024, [c, x] = canvas(W, H);
    asphaltBase(x, W, H, 106);
    if (plain) { x.fillStyle = 'rgba(24,24,28,0.04)'; x.fillRect(0, 0, W, H); cracks(x, W, H, 7); return toTex(c, { aniso: 16 }); }
    for (const u of [0.17, 0.33, 0.67, 0.83]) { const g = x.createLinearGradient((u - 0.055) * W, 0, (u + 0.055) * W, 0); g.addColorStop(0, 'rgba(24,24,28,0)'); g.addColorStop(0.5, 'rgba(24,24,28,0.13)'); g.addColorStop(1, 'rgba(24,24,28,0)'); x.fillStyle = g; x.fillRect((u - 0.055) * W, 0, 0.11 * W, H); }
    cracks(x, W, H, 7);
    const line = (px, py, w, h) => { x.fillStyle = '#eceae2'; x.fillRect(px, py, w, h); for (let k = 0; k < w * h / 70; k++) { x.fillStyle = `rgba(80,80,84,${R(0.15, 0.55)})`; x.fillRect(px + R(0, w), py + R(0, h), R(1, 4), R(1, 4)); } };
    line(0.045 * W, 0, 15, H); line(0.955 * W - 15, 0, 15, H); line(W / 2 - 8, 0, 16, H * 0.5);
    return toTex(c, { aniso: 16 });
  });
}
export function pavingTexture() { // kostka brukowa / płyty chodnikowe (3 × 3 m)
  return memo('paving', () => {
    const [c, x] = canvas(512); x.fillStyle = '#77756f'; x.fillRect(0, 0, 512, 512);
    const n = 8, s = 512 / n;
    for (let j = 0; j < n; j++) for (let i = -1; i < n; i++) { const px = i * s + (j % 2 ? s / 2 : 0), v = 176 + (((i + n) % n) * 29 + j * 47) % 38; x.fillStyle = `rgb(${v},${v - 2},${v - 8})`; x.fillRect(px + 2, j * s + 2, s - 4, s - 4); x.fillStyle = 'rgba(255,255,255,0.12)'; x.fillRect(px + 2, j * s + 2, s - 4, 3); x.fillStyle = 'rgba(0,0,0,0.14)'; x.fillRect(px + 2, j * s + s - 5, s - 4, 3); }
    grain(x, 512, 512, 7000, 60, 230, 2.5, 0.05, 0.18);
    return toTex(c);
  });
}
export function gravelTexture() { // pobocze: żwir z kępkami trawy
  return memo('gravel', () => {
    const [c, x] = canvas(512); x.fillStyle = '#b3aa96'; x.fillRect(0, 0, 512, 512); grain(x, 512, 512, 9000, 40, 200, 3, 0.10, 0.35);
    for (let k = 0; k < 5200; k++) { // v75: kamyki – cień pod spodem, jaśniejszy wierzch
      const r = R(1.2, 1.2 + 5.2 * rnd() * rnd()), px = R(0, 512), py = R(0, 512), v = RI(150, 240), w = RI(-10, 12), a = R(0, 3);
      x.fillStyle = 'rgba(40,34,26,0.5)'; x.beginPath(); x.ellipse(px + r * 0.25, py + r * 0.35, r * 1.08, r * 0.8, a, 0, 7); x.fill();
      x.fillStyle = `rgb(${v + w},${v},${v - w - 8})`; x.beginPath(); x.ellipse(px, py, r, r * 0.72, a, 0, 7); x.fill();
      if (r > 2.6) { x.fillStyle = 'rgba(255,250,238,0.28)'; x.beginPath(); x.ellipse(px - r * 0.2, py - r * 0.22, r * 0.5, r * 0.3, a, 0, 7); x.fill(); }
    }
    return toTex(c, { aniso: 8 });
  });
}
export function grassTexture() { // trawniki w miastach (kafel 7 m)
  return memo('grass', () => {
    const [c, x] = canvas(512); x.fillStyle = '#dcdcdc'; x.fillRect(0, 0, 512, 512);
    for (let k = 0; k < 9000; k++) { const v = RI(120, 255), px = R(0, 512), py = R(0, 512); x.strokeStyle = `rgba(${v},${v},${Math.round(v * 0.8)},0.42)`; x.lineWidth = R(0.8, 1.8); x.beginPath(); x.moveTo(px, py); x.lineTo(px + R(-4, 4), py - R(4, 11)); x.stroke(); }
    return toTex(c, { aniso: 4 });
  });
}

// ------------------------------------------------------------------ POLA UPRAWNE
const CROPS = {
  wheat: ['#cfa958', '#a88238'], green: ['#6f9440', '#4c6b2c'], plowed: ['#7d6047', '#57402d'],
  corn: ['#5f7f35', '#433f24'], rapeseed: ['#d8bf2a', '#7c8a2c'], stubble: ['#cdb67a', '#a08a55'],
};
export function cropTexture(crop) {
  return memo('crop:' + crop, () => {
    const [c, ctx] = canvas(256), [a, b] = CROPS[crop] || CROPS.green;
    ctx.fillStyle = b; ctx.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 32) { ctx.fillStyle = a; ctx.fillRect(x + 4, 0, 20, 256); ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(x + 22, 0, 5, 256); }
    grain(ctx, 256, 256, 5200, 20, 240, 4, 0.05, 0.22);
    return toTex(c, { aniso: 4 });
  });
}

// ------------------------------------------------------------------ PŁOT
// v45: atlas 5 rodzajów przęseł, każdy wiersz = 2 m szerokości i pełna wysokość przęsła (kafel w poziomie)
export const FENCE_ROWS = 5, FENCE_PAD = 0.04; // margines wiersza (część wysokości), żeby sąsiednie rodzaje się nie mieszały
export function fenceTexture() {
  return memo('fence', () => {
    const W = 512, H = 320, [c, x] = canvas(W, H * FENCE_ROWS); x.clearRect(0, 0, W, H * FENCE_ROWS);
    const row = (i, draw) => { const p = H * FENCE_PAD; x.save(); x.beginPath(); x.rect(0, i * H + p / 2, W, H - p / 2); x.clip(); x.translate(0, i * H + p); draw(H - 2 * p); x.fillRect(0, 0, 0, 0); x.restore(); };
    // deska ze słojami, cieniem z prawej i sękami; top – kształt góry
    const plank = (px, y0, w, h, [r, g, b], top = 0) => {
      x.save(); x.beginPath(); x.moveTo(px, h + 14); x.lineTo(px, y0 + top); x.lineTo(px + w / 2, y0); x.lineTo(px + w, y0 + top); x.lineTo(px + w, h + 14); x.closePath(); x.clip();
      const v = R(0.88, 1.08); x.fillStyle = `rgb(${r * v | 0},${g * v | 0},${b * v | 0})`; x.fillRect(px, y0, w, h + 14);
      for (let k = 0; k < w / 2.6; k++) { const a = px + R(0, w); x.strokeStyle = `rgba(${RI(30, 70)},${RI(20, 50)},${RI(10, 30)},${R(0.05, 0.22)})`; x.lineWidth = R(0.6, 1.8); x.beginPath(); x.moveTo(a, y0); x.bezierCurveTo(a + R(-4, 4), h * 0.3, a + R(-4, 4), h * 0.7, a + R(-3, 3), h + 14); x.stroke(); }
      if (rnd() < 0.5) { x.fillStyle = 'rgba(50,32,18,0.4)'; x.beginPath(); x.ellipse(px + w * R(0.3, 0.7), h * R(0.25, 0.8), 3, 5, 0, 0, 7); x.fill(); }
      x.fillStyle = 'rgba(0,0,0,0.24)'; x.fillRect(px + w - 4, y0, 4, h + 14); x.fillStyle = 'rgba(255,255,255,0.16)'; x.fillRect(px, y0, 3, h + 14);
      const gr = x.createLinearGradient(0, h * 0.7, 0, h); gr.addColorStop(0, 'rgba(60,50,30,0)'); gr.addColorStop(1, 'rgba(60,50,30,0.34)'); x.fillStyle = gr; x.fillRect(px, h * 0.7, w, h * 0.3 + 14); x.restore();
    };
    const nails = (px, ys) => { x.fillStyle = '#4b4a48'; for (const y of ys) { x.beginPath(); x.arc(px, y, 2.4, 0, 7); x.fill(); } };
    const rail = (y, h, col) => { x.fillStyle = col; x.fillRect(0, y, W, h); x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(0, y + h - 5, W, 5); };
    row(0, (h) => { rail(h * 0.24, 26, '#c9c2b2'); rail(h * 0.74, 26, '#c9c2b2'); for (let i = 0; i < 10; i++) { const px = i * 51.2 + 7; plank(px, 0, 37, h, [232, 226, 212], 22); nails(px + 18, [h * 0.24 + 12, h * 0.74 + 12]); } });
    row(1, (h) => { x.fillStyle = '#2b1c11'; x.fillRect(0, 14, W, h); for (let i = 0; i < 12; i++) { const px = i * W / 12; plank(px + 1, i % 2 ? 0 : 8, W / 12 - 3, h, [112, 84, 60]); nails(px + 20, [h * 0.2, h * 0.8]); } });
    row(2, (h) => { // panele ogrodzeniowe: pręty 3D i dwa przetłoczenia
      const bar = (a, b, w, k) => { x.fillStyle = '#2f5a44'; x.fillRect(a, b, w, k); x.fillStyle = 'rgba(190,225,205,0.4)'; x.fillRect(a, b, w > k ? w : 2, w > k ? 2 : k); };
      for (const y of [6, h * 0.22, h * 0.29, h * 0.52, h * 0.59, h * 0.82, h * 0.89]) bar(0, y, W, 8); for (let i = 0; i < 20; i++) bar(i * W / 20 + 9, 0, 7, h + 14); });
    row(3, (h) => { // kute: pręty z grotami i kołami między poprzeczkami
      x.fillStyle = '#23262a'; x.fillRect(0, h * 0.16, W, 13); x.fillRect(0, h * 0.34, W, 9); x.fillRect(0, h * 0.88, W, 13);
      for (let i = 0; i < 12; i++) { const px = (i + 0.5) * W / 12; x.fillStyle = '#23262a'; x.fillRect(px - 5, 26, 10, h); x.beginPath(); x.moveTo(px, 0); x.lineTo(px + 11, 20); x.lineTo(px, 34); x.lineTo(px - 11, 20); x.fill(); x.fillStyle = 'rgba(200,205,215,0.35)'; x.fillRect(px - 5, 26, 2, h); x.strokeStyle = '#23262a'; x.lineWidth = 6; x.beginPath(); x.arc(i * W / 12, h * 0.25 + 5, 14, 0, 7); x.stroke(); if (!i) { x.beginPath(); x.arc(W, h * 0.25 + 5, 14, 0, 7); x.stroke(); } } });
    row(4, (h) => { for (const y of [0.08, 0.42, 0.76]) { const Y = h * y, k = 44; const g = x.createLinearGradient(0, Y, 0, Y + k); g.addColorStop(0, '#a98c6b'); g.addColorStop(0.35, '#8d6f50'); g.addColorStop(1, '#4e3a28'); x.fillStyle = g; x.fillRect(0, Y, W, k); for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(40,26,14,${R(0.12, 0.35)})`; x.fillRect(R(0, W - 90), Y + R(3, k - 4), R(20, 90), R(1, 2.5)); } } });
    return toTex(c, { aniso: 8 });
  });
}
