// v35: zestaw do budowy wnętrz. Room zbiera bryły w lokalnym układzie pokoju (+z = w stronę drzwi), a na końcu
// „wypieka” w kolory wierzchołków światło lamp i przyciemnienie w kątach. Dzięki temu wnętrza mają prawdziwe
// plamy światła, a w grze nie ma ani jednego dodatkowego źródła światła (ważne dla FPS). Całość to kilka siatek na pokój.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as IT from './interiorTextures.js';
import { matte } from './atmosphere.js';

const C = new THREE.Color(), V = new THREE.Vector3(), NM = new THREE.Matrix3();
const geoCache = new Map();
function geo(key, make) {
  if (!geoCache.has(key)) { const g = make(), n = g.index ? g.toNonIndexed() : g; geoCache.set(key, { p: n.attributes.position.array, n: n.attributes.normal.array, u: n.attributes.uv.array }); }
  return geoCache.get(key);
}
const UNIT = () => geo('box', () => new THREE.BoxGeometry(1, 1, 1));

// Materiały: plain – matowy, gloss / metal – z połyskiem (matcap), glow – świeci, glass – szkło, tex:* – z teksturą.
const mats = new Map();
function material(key) {
  if (mats.has(key)) return mats.get(key);
  let m;
  const cut = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
  if (key === 'plain') m = new THREE.MeshBasicMaterial({ vertexColors: true });
  else if (key === 'gloss' || key === 'metal') m = new THREE.MeshMatcapMaterial({ vertexColors: true, matcap: IT.matcap(key) });
  else if (key === 'glow') m = new THREE.MeshBasicMaterial({ vertexColors: true });
  else if (key === 'glass') m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.17, depthWrite: false, side: THREE.DoubleSide });
  else if (key === 'shadow') m = new THREE.MeshBasicMaterial({ map: IT.shadowTexture(), vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false, ...cut });
  else if (key === 'pool') m = new THREE.MeshBasicMaterial({ map: IT.poolTexture(), vertexColors: true, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending, ...cut });
  else if (key === 'atlas' || key === 'atlasLit') m = new THREE.MeshBasicMaterial({ vertexColors: true, map: IT.atlasTexture() });
  else if (key.startsWith('surf:')) m = new THREE.MeshBasicMaterial({ vertexColors: true, map: IT.surfaceTexture(key.slice(5)) });
  mats.set(key, m); return m;
}
const picMats = new Map();
function pictureMaterial(tex, neon, alpha) {
  const k = tex.uuid + neon + alpha;
  if (!picMats.has(k)) picMats.set(k, new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, ...(neon ? { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide } : alpha ? { alphaTest: 0.5 } : {}) }));
  return picMats.get(k);
}
const UNLIT = new Set(['glow', 'atlasLit', 'shadow', 'pool', 'glass']);

// punkty podziału dużej płaszczyzny: gęściej przy krawędziach (cienie w kątach), dalej co ~0,9 m
function ticks(a, b) {
  const L = b - a, out = [0], edge = [0.15, 0.45, 0.95];
  if (L > 2.2) { for (const e of edge) out.push(e); const n = Math.max(1, Math.round((L - 1.9) / 0.9)); for (let i = 1; i < n; i++) out.push(0.95 + (L - 1.9) * i / n); for (const e of edge.slice().reverse()) out.push(L - e); } else for (let i = 1; i < 3; i++) out.push(L * i / 3);
  out.push(L); return out.map((t) => a + t);
}

export class Room {
  // hw, hd – połowa szerokości i głębokości wnętrza, H – wysokość; amb – światło rozproszone [r, g, b]
  constructor({ hw, hd, H, amb = [0.5, 0.5, 0.52], seed = 1 }) {
    Object.assign(this, { hw, hd, H, amb, s: (seed * 7919 + 13) % 2147483646 + 1 });
    this.b = new Map(); this.lamps = []; this.M = new THREE.Matrix4(); this.stack = []; this.tmp = new THREE.Matrix4(); this.pics = [];
  }
  rnd() { this.s = (this.s * 16807) % 2147483647; return (this.s - 1) / 2147483646; }
  R(a, b) { return a + (b - a) * this.rnd(); }
  pick(a) { return a[Math.floor(this.rnd() * a.length)]; }
  // rysuj fn w przesuniętym i obróconym układzie
  at(x, y, z, ry, fn) {
    this.stack.push(this.M.clone());
    this.M.multiply(this.tmp.makeRotationY(ry || 0).setPosition(x, y, z)); fn(this); this.M = this.stack.pop(); return this;
  }
  bucket(key) { let b = this.b.get(key); if (!b) this.b.set(key, b = { p: [], n: [], u: [], c: [] }); return b; }
  // g – geometria z cache, m – macierz lokalna, cell – pole atlasu [kolumna, rząd]
  put(g, key, color, m, cell) {
    const b = this.bucket(key), W = m.premultiply(this.M); NM.getNormalMatrix(W); C.set(color);
    for (let i = 0, j = 0; i < g.p.length; i += 3, j += 2) {
      V.set(g.p[i], g.p[i + 1], g.p[i + 2]).applyMatrix4(W); b.p.push(V.x, V.y, V.z);
      V.set(g.n[i], g.n[i + 1], g.n[i + 2]).applyMatrix3(NM).normalize(); b.n.push(V.x, V.y, V.z);
      if (cell) b.u.push((cell[0] + 0.02 + g.u[j] * 0.96) / IT.ATLAS_N, 1 - (cell[1] + 1 - 0.02 - g.u[j + 1] * 0.96) / IT.ATLAS_N); else b.u.push(g.u[j], g.u[j + 1]);
      b.c.push(C.r, C.g, C.b);
    }
  }
  mat4(x, y, z, sx, sy, sz, r) {
    const m = new THREE.Matrix4(); if (r) m.makeRotationFromEuler(new THREE.Euler(r[0] || 0, r[1] || 0, r[2] || 0)); m.setPosition(x, y, z); return m.scale(V.set(sx, sy, sz));
  }
  // Bryły – y to SPÓD bryły (bez obrotu) albo środek (z obrotem r).
  box(w, h, d, color, x = 0, y = 0, z = 0, key = 'plain', r = null, cell = null) { this.put(UNIT(), key, color, this.mat4(x, r ? y : y + h / 2, z, w, h, d, r), cell); return this; }
  rbox(w, h, d, color, x = 0, y = 0, z = 0, rad = 0.08, key = 'plain', r = null) {
    const q = [w, h, d].map((v) => v.toFixed(2)); this.put(geo(`r${q}:${rad}`, () => new RoundedBoxGeometry(w, h, d, 2, Math.min(rad, w / 2.01, h / 2.01, d / 2.01))), key, color, this.mat4(x, r ? y : y + h / 2, z, 1, 1, 1, r)); return this;
  }
  cyl(rt, rb, h, color, x = 0, y = 0, z = 0, key = 'plain', r = null, seg = 14) { this.put(geo(`c${(rt / (rb || 1)).toFixed(2)}:${seg}:${rb ? 1 : 0}`, () => new THREE.CylinderGeometry(rb ? rt / rb : 1, rb ? 1 : 0, 1, seg)), key, color, this.mat4(x, r ? y : y + h / 2, z, rb || rt, h, rb || rt, r)); return this; }
  ball(rad, color, x, y, z, key = 'plain', sy = 1) { this.put(geo('ball', () => new THREE.SphereGeometry(1, 12, 8)), key, color, this.mat4(x, y, z, rad, rad * sy, rad)); return this; }
  ring(rad, t, color, x, y, z, key = 'metal', r = null) { this.put(geo(`t${(t / rad).toFixed(2)}`, () => new THREE.TorusGeometry(1, t / rad, 6, 18)), key, color, this.mat4(x, y, z, rad, rad, rad, r || [0, 0, 0])); return this; }
  gem(rad, color, x, y, z, key = 'gloss') { this.put(geo('gem', () => new THREE.OctahedronGeometry(1)), key, color, this.mat4(x, y, z, rad, rad * 0.8, rad, [0.2, this.rnd() * 3, 0.1])); return this; }
  item(cell, w, h, d, x, y, z, ry = 0) { return this.box(w, h, d, 0xffffff, x, ry ? y + h / 2 : y, z, 'atlas', ry ? [0, ry, 0] : null, cell); }
  // Obraz (plakat, tablica, neon, ekran) – płaszczyzna przodem do +z; glow = świeci sam
  picture(tex, w, h, x, y, z, { ry = 0, rx = 0, neon = false, glow = false, alpha = false, tint = 0xffffff } = {}) {
    const save = this.b; this.b = new Map(); this.put(geo('plane', () => new THREE.PlaneGeometry(1, 1)), 'pic', tint, this.mat4(x, y, z, w, h, 1, [rx, ry, 0])); const g = this.b.get('pic'); this.b = save;
    this.pics.push({ g, m: pictureMaterial(tex, neon, alpha), lit: !neon && !glow, neon }); return this;
  }
  frame(tex, w, h, x, y, z, ry = 0, color = 0x2a2019) { return this.at(x, y, z, ry, () => { this.box(w + 0.1, h + 0.1, 0.05, color, 0, -h / 2 - 0.05, 0.025, 'gloss'); this.picture(tex, w, h, 0, 0, 0.056); }); }
  // miękki cień pod meblem i plama odbicia lampy na podłodze
  shade(w, d, x = 0, z = 0, m = 0.28) { this.put(geo('flat', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), 'shadow', 0x000000, this.mat4(x, 0.012, z, w + 2 * m, 1, d + 2 * m)); return this; }
  pool(r, x, z, color = 0xffffff, ry = 0, l = r) { this.put(geo('flat', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), 'pool', color, this.mat4(x, 0.02, z, r * 2, 1, l * 2, ry ? [0, ry, 0] : null)); return this; }
  lamp(x, y, z, color = 0xfff1d8, power = 1, range = 4) { V.set(x, y, z).applyMatrix4(this.M); C.set(color); this.lamps.push([V.x, V.y, V.z, C.r * power, C.g * power, C.b * power, range]); return this; }

  // Duża płaszczyzna z teksturą: o – początek, U i V – osie (jednostkowe), zakresy ua..ub, va..vb
  sheet(name, color, o, U, W, [ua, ub], [va, vb], normal, { fine = true } = {}) {
    if (ub - ua < 0.02 || vb - va < 0.02) return;
    const key = name === 'plain' || name === 'gloss' ? name : 'surf:' + name, b = this.bucket(key), s = IT.SIZE[name] || 1; C.set(color);
    const us = fine ? ticks(ua, ub) : [ua, ub], vs = fine ? ticks(va, vb) : [va, vb];
    const cr = [U[1] * W[2] - U[2] * W[1], U[2] * W[0] - U[0] * W[2], U[0] * W[1] - U[1] * W[0]], flip = cr[0] * normal[0] + cr[1] * normal[1] + cr[2] * normal[2] < 0;
    const v = (a, c) => { V.set(o[0] + U[0] * a + W[0] * c, o[1] + U[1] * a + W[1] * c, o[2] + U[2] * a + W[2] * c).applyMatrix4(this.M); b.p.push(V.x, V.y, V.z); V.set(...normal).transformDirection(this.M); b.n.push(V.x, V.y, V.z); b.u.push(a / s, c / s); b.c.push(C.r, C.g, C.b); };
    for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < vs.length - 1; j++) { const [a, c, d, e] = [us[i], us[i + 1], vs[j], vs[j + 1]], q = [[a, d], [c, d], [c, e], [a, d], [c, e], [a, e]]; if (flip) q.reverse(); for (const k of q) v(...k); }
  }
  floor(name, color = 0xffffff, [x0, x1, z0, z1] = [-this.hw, this.hw, -this.hd, this.hd], y = 0) { this.sheet(name, color, [0, y, 0], [1, 0, 0], [0, 0, 1], [x0, x1], [z0, z1], [0, 1, 0]); }
  ceiling(name, color = 0xffffff, y = this.H) { this.sheet(name, color, [0, y, 0], [1, 0, 0], [0, 0, 1], [-this.hw, this.hw], [-this.hd, this.hd], [0, -1, 0]); }

  // światło w punkcie: rozproszone + lampy (zanik z odległością), przyciemnione przy krawędziach pokoju
  light(p, n, i, out) {
    const x = p[i], y = p[i + 1], z = p[i + 2], nx = n[i], ny = n[i + 1], nz = n[i + 2], k0 = 0.86 + 0.14 * ny;
    let r = this.amb[0] * k0, g = this.amb[1] * k0, b = this.amb[2] * k0;
    for (const L of this.lamps) { const dx = L[0] - x, dy = L[1] - y, dz = L[2] - z, d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2) || 1, w = (nx * dx + ny * dy + nz * dz) / d * 0.75 + 0.25; if (w <= 0) continue; const e = w / (1 + d2 * 2.2 / (L[6] * L[6])); r += L[3] * e; g += L[4] * e; b += L[5] * e; }
    let ao = 1; const E = (d, m) => { if (m < 0.6 && d < 1.4) ao *= 1 - 0.34 * Math.exp(-Math.max(0, d) / 0.32); };
    E(y, Math.abs(ny)); E(this.H - y, Math.abs(ny)); E(this.hw - Math.abs(x), Math.abs(nx)); E(this.hd - Math.abs(z), Math.abs(nz));
    out[0] = r * ao; out[1] = g * ao; out[2] = b * ao;
  }
  finish() {
    const group = new THREE.Group(), e = [0, 0, 0];
    const mesh = (b, m, lit, order) => {
      if (lit) for (let i = 0; i < b.c.length; i += 3) { this.light(b.p, b.n, i, e); for (let k = 0; k < 3; k++) e[k] *= b.c[i + k]; matte(e); for (let k = 0; k < 3; k++) b.c[i + k] = e[k]; } // v91: suma kilku lamp nie wybiela ścian
      const g = new THREE.BufferGeometry(); for (const [k, a, s] of [['position', b.p, 3], ['normal', b.n, 3], ['uv', b.u, 2], ['color', b.c, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
      const o = new THREE.Mesh(g, m); o.matrixAutoUpdate = false; o.renderOrder = order || 0; group.add(o);
    };
    for (const [key, b] of this.b) mesh(b, material(key), !UNLIT.has(key), key === 'glass' ? 3 : key === 'pool' ? 2 : key === 'shadow' ? 1 : 0);
    const by = new Map(); for (const p of this.pics) { const q = by.get(p.m); if (!q) by.set(p.m, { ...p, g: p.g }); else for (const k of ['p', 'n', 'u', 'c']) q.g[k].push(...p.g[k]); }
    for (const p of by.values()) mesh(p.g, p.m, p.lit, p.neon ? 2 : 0);
    this.b = null; this.pics = null;
    return group;
  }
}
