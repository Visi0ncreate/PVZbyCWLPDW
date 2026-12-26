// v83: światła ludzi w ponurym zmierzchu. Mapa światła latarni i witryn (jedna tekstura dla całej wyspy, czytają ją wszystkie
// materiały przez atmosphere.js), poświaty lamp i aut (dwa obiekty Points) oraz wybór reflektorów i kogutów, które świecą na świat.
import { inBuilding, buildingBox } from '/shared/geom.js';
import * as THREE from 'three';
import { streetPropsOf } from '/shared/street.js';
import { DAY } from './daytime.js';
import { DUSK_WINDOWS } from './materials.js';
import { setLamps } from './assets.js';
import { LIGHTS, BEAMS, LAMP_Y0, LAMP_YK, setLampMap } from './atmosphere.js';

const N = 2048, SODIUM = [1.0, 0.50, 0.17], COLD = [0.62, 0.86, 1.0], WHITE = [1.0, 0.86, 0.66];
const SHOP = [[1.0, 0.62, 0.30], [0.95, 0.80, 0.58], [0.45, 0.85, 0.80], [1.0, 0.42, 0.30]]; // kolory witryn

// Wszystkie stałe źródła: { x, y (głowica), z, r (zasięg), k (siła), c, glow (rozmiar poświaty), id (numer w breakables) }
export function lampList(map, fronts = []) {
  const out = [], S = streetPropsOf(map);
  const arm = (key, h, a, r, k, c, glow) => { const p = S.put[key] || []; for (let i = 0; i < p.length; i += 4) out.push({ x: p[i] + Math.sin(p[i + 3]) * a, y: p[i + 1] + h, z: p[i + 2] + Math.cos(p[i + 3]) * a, r, k, c, glow, id: S.ids[key]?.[i / 4] ?? -1 }); };
  arm('lamp', 6.82, 1.92, 17, 1, SODIUM, 2.6); arm('roadLamp', 8.02, 2.42, 20, 1, SODIUM, 2.9); arm('stop', 2.35, 0.2, 6, 0.55, COLD, 0);
  for (const b of map.allBases) for (const q of b.yard || []) if (q.kind === 'lampPost') {
    const s = q.lx > 0 && q.lx !== 12 ? -1 : 1, c = Math.cos(b.facing), n = Math.sin(b.facing), lx = q.lx + s * 1.4, pol = b.team === 'police';
    out.push({ x: b.x + lx * c + q.lz * n, y: (b.y ?? 0) + q.h, z: b.z - lx * n + q.lz * c, r: 16, k: 0.9, c: pol ? COLD : SODIUM, glow: 2.4, id: -1 });
  }
  for (const p of map.props) {
    if (p.type === 'portLamp') out.push({ x: p.x + 0.72, y: p.y + 2.8, z: p.z, r: 11, k: 0.8, c: SODIUM, glow: 1.7, id: -1 });
    else if (p.type === 'fuelCanopy') out.push({ x: p.x, y: p.y + 5, z: p.z, r: 19, k: 1.1, c: COLD, glow: 0, id: -1 });
    else if (p.type === 'campfire') out.push({ x: p.x, y: p.y + 2.2, z: p.z, r: 11, k: 0.9, c: [1, 0.36, 0.08], glow: 2, id: -1 });
  }
  for (const l of map.lysy?.villa.lamps || []) out.push({ x: l.x, y: l.y, z: l.z, r: l.kind === 'post' ? 13 : 10, k: l.kind === 'post' ? 0.85 : 0.7, c: SODIUM, glow: l.kind === 'wall' ? 1.2 : 1.6, id: -1 }); // v84: latarnie u Łysego
  for (const f of fronts) out.push({ x: f.x + f.fx * 1.6, y: f.y + 3.4, z: f.z + f.fz * 1.6, r: 7, k: 0.42, c: SHOP[f.hue % SHOP.length], glow: 0, len: f.len / 2, ux: f.fz, uz: -f.fx, id: -1 });
  return out;
}

// Światło jednego źródła w odległości d: jak plama pod latarnią, do zera na brzegu zasięgu
export const falloff = (d, r) => { const h = r * 0.36, e = 1 / (1 + (d / h) ** 2) ** 1.5, w = Math.max(0, 1 - (d / r) ** 2); return e * w * w; };

export class LampMap {
  constructor(map, lamps) {
    this.half = map.half; this.lamps = lamps; this.off = new Set(); this.px = new Uint8Array(N * N * 4); this.rgb = new Float32Array(3);
    this.cells = new Map(); // siatka lamp i budynków co 32 m – do liczenia pojedynczych tekseli
    this.block = new Uint8Array(N * N); // wnętrza budynków: latarnia nie świeci przez dom
    for (const b of map.buildings) { const { hw, hd } = buildingBox(b); this.each(b.x, b.z, hw, hd, (i, x, z) => { if (inBuilding(b, x, z, -1.5)) this.block[i] = 1; }); }
    lamps.forEach((l, k) => { const R = l.r + (l.len || 0); for (let a = Math.floor((l.x - R) / 32); a <= Math.floor((l.x + R) / 32); a++) for (let c = Math.floor((l.z - R) / 32); c <= Math.floor((l.z + R) / 32); c++) { const q = a + ':' + c; if (!this.cells.has(q)) this.cells.set(q, []); this.cells.get(q).push(k); } });
    const seen = new Uint8Array(N * N); for (const l of lamps) this.each(l.x, l.z, l.r + (l.len || 0), l.r + (l.len || 0), (i, x, z) => { if (!seen[i]) { seen[i] = 1; this.texel(i, x, z); } });
    this.tex = new THREE.DataTexture(this.px, N, N, THREE.RGBAFormat); this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; this.tex.needsUpdate = true;
    setLampMap(this.tex, map.half);
  }
  each(x, z, w, d, fn) {
    const k = N / (2 * this.half), a = (v) => Math.max(0, Math.min(N - 1, Math.floor((v + this.half) * k)));
    for (let j = a(z - d); j <= a(z + d); j++) for (let i = a(x - w); i <= a(x + w); i++) fn(j * N + i, (i + 0.5) / k - this.half, (j + 0.5) / k - this.half);
  }
  texel(i, x, z) {
    let r = 0, g = 0, b = 0, best = -1, y = 0;
    for (const k of this.cells.get(Math.floor(x / 32) + ':' + Math.floor(z / 32)) || []) {
      const l = this.lamps[k]; let dx = x - l.x, dz = z - l.z; if (l.len) { const a = Math.max(-l.len, Math.min(l.len, dx * l.ux + dz * l.uz)); dx -= l.ux * a; dz -= l.uz * a; }
      const f = falloff(Math.hypot(dx, dz), l.r) * l.k; if (f > best) { best = f; y = l.y; }
      if (this.off.has(k)) continue; r += f * l.c[0]; g += f * l.c[1]; b += f * l.c[2];
    }
    const o = i * 4, e = (v) => Math.round(Math.sqrt(Math.min(1, v / 1.6)) * 255), m = this.block[i] ? 0 : 1;
    this.px[o] = e(r * m); this.px[o + 1] = e(g * m); this.px[o + 2] = e(b * m); this.px[o + 3] = Math.max(0, Math.min(255, Math.round((y + LAMP_Y0) / LAMP_YK * 255)));
  }
  // Przewrócona latarnia gaśnie: liczymy od nowa i wysyłamy na kartę tylko jej kawałek
  set(k, on, renderer) {
    if (on !== this.off.has(k)) return; if (on) this.off.delete(k); else this.off.add(k);
    const l = this.lamps[k]; let lo = Infinity, hi = 0; this.each(l.x, l.z, l.r, l.r, (i, x, z) => { this.texel(i, x, z); lo = Math.min(lo, i); hi = Math.max(hi, i); });
    const x0 = Math.min(lo % N, hi % N), w = Math.abs(hi % N - lo % N) + 1, z0 = Math.floor(lo / N), h = Math.floor(hi / N) - z0 + 1, d = new Uint8Array(w * h * 4);
    for (let j = 0; j < h; j++) d.set(this.px.subarray(((z0 + j) * N + x0) * 4, ((z0 + j) * N + x0 + w) * 4), j * w * 4);
    const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat); t.needsUpdate = true; renderer.copyTextureToTexture(t, this.tex, null, new THREE.Vector2(x0, z0)); t.dispose();
  }
  dispose() { setLampMap(null, this.half); this.tex.dispose(); }
}

// ------------------------------------------------------------------ poświaty
const VERT = `
attribute vec4 tint; attribute float size; uniform float uScale, uK; varying vec4 vC; varying float vK;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = length(mv.xyz);
  mv.xyz *= 1.0 - min(0.45 / max(d, 0.5), 0.5); // bliżej o 45 cm: klosz nie zasłania własnego światła
  vC = tint; vK = uK * exp(-d / 420.0) * smoothstep(0.6, 3.0, d) * (1.0 - smoothstep(700.0, 900.0, d));
  gl_PointSize = tint.a * vK > 0.002 ? min(size * (1.0 + d * 0.006) * uScale / max(0.5, -mv.z), 420.0) : 0.0; // z daleka szersza – światło rozlewa się we mgle
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
varying vec4 vC; varying float vK;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard;
  float a = pow(1.0 - r, 3.0) * 0.55 + exp(-r * r * 60.0) * 2.2;
  gl_FragColor = vec4(vC.rgb * a * vC.a * vK, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
class Glow {
  constructor(scene, max) {
    const g = this.g = new THREE.BufferGeometry(), A = (n) => new THREE.BufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', A(3)); g.setAttribute('tint', A(4)); g.setAttribute('size', A(1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    this.max = max; this.n = 0; this.scene = scene;
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uScale: { value: 600 }, uK: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.obj = new THREE.Points(g, this.mat); this.obj.frustumCulled = false; this.obj.renderOrder = 9; this.obj.userData.noAO = true; scene.add(this.obj);
  }
  put(i, x, y, z, c, a, s) { const A = this.g.attributes; A.position.setXYZ(i, x, y, z); A.tint.setXYZW(i, c[0], c[1], c[2], a); A.size.setX(i, s); }
  add(...q) { if (this.n < this.max) this.put(this.n++, ...q); }
  flush(n = this.n) { for (const a of Object.values(this.g.attributes)) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; } this.g.setDrawRange(0, n); }
  dispose() { this.scene.remove(this.obj); this.g.dispose(); this.mat.dispose(); }
}

const HEAD = [1.0, 0.86, 0.62], TAIL = [1.0, 0.05, 0.03], RED = [1.0, 0.06, 0.05], BLUE = [0.08, 0.24, 1.0];
const byD = (a, b) => a.d - b.d;
export class MoodLights {
  constructor(scene, map, renderer, fronts) {
    this.renderer = renderer; const L = this.lamps = lampList(map, fronts); this.lampMap = new LampMap(map, L);
    const G = L.map((l, k) => [l, k]).filter(([l]) => l.glow); this.still = new Glow(scene, G.length); this.at = new Map();
    G.forEach(([l, k], i) => { this.still.put(i, l.x, l.y, l.z, l.c, 1, l.glow); this.at.set(k, i); }); this.still.flush(G.length);
    this.byId = new Map(); L.forEach((l, k) => { if (l.id >= 0) this.byId.set(l.id, k); });
    this.cars = new Glow(scene, 260); this.lit = []; this.sirens = [];
  }
  resize(h, fov) { const s = h / (2 * Math.tan(fov * Math.PI / 360)); this.still.mat.uniforms.uScale.value = this.cars.mat.uniforms.uScale.value = s; }
  // latarnia przewrócona (false) albo postawiona z powrotem (true)
  lamp(id, on) {
    const k = this.byId.get(id); if (k === undefined) return; this.lampMap.set(k, on, this.renderer);
    const i = this.at.get(k); if (i === undefined) return; const a = this.still.g.attributes.tint; a.setW(i, on ? 1 : 0); a.clearUpdateRanges(); a.addUpdateRange(i * 4, 4); a.needsUpdate = true;
  }
  // v85: pora dnia – w dzień latarnie zgaszone, okna prawie ciemne, światła aut bledsze (wołać po update)
  daylight() {
    LIGHTS.uLampK.value.z = DAY.lamps; DUSK_WINDOWS.value = DAY.windows; this.still.mat.uniforms.uK.value = DAY.lampGlow; this.still.obj.visible = DAY.lampGlow > 0; this.cars.mat.uniforms.uK.value = DAY.cars;
    for (const a of LIGHTS.uBeamA.value) a.w *= DAY.cars;
  }
  // list – pojazdy na drodze: { obj, def, on (ktoś jedzie), siren, mine, braking }; t – czas do migania kogutów
  update(cam, t, list) {
    const C = this.cars, lit = this.lit, sir = this.sirens; C.n = 0; lit.length = sir.length = 0;
    for (const v of list) {
      const o = v.obj, u = o.userData, S = u.size; setLamps(o, v.on ? (v.braking ? 2 : 1) : 0); if (!v.on || !o.visible || !S) continue; const p = o.position, dx = cam.x - p.x, dz = cam.z - p.z, d = Math.hypot(dx, dz); if (d > 420) continue;
      const s = Math.sin(o.rotation.y), c = Math.cos(o.rotation.y), moto = v.def.kind === 'moto', H = u.lamps?.head || [S.x * 0.34, 0.42 + S.y * 0.18, S.z / 2], T = u.lamps?.tail || [H[0], H[1], -S.z / 2], W = moto ? 0 : H[0], hy = p.y + H[1];
      // z bliska świeci sam klosz (setLamps); poświata pojawia się dopiero daleko, gdzie klosz jest mniejszy od piksela
      const f = (dx * s + dz * c) / Math.max(d, 0.1), far = THREE.MathUtils.smoothstep(d, 55, 130);
      if (far > 0) for (const k of moto ? [0] : [-1, 1]) {
        const hx = W * k, tx = moto ? 0 : T[0] * k;
        if (f > 0) C.add(p.x + s * H[2] + c * hx, hy, p.z + c * H[2] - s * hx, HEAD, Math.min(1, f * 1.6) * far, 0.9);
        if (f < 0) C.add(p.x + s * T[2] + c * tx, p.y + T[1], p.z + c * T[2] - s * tx, TAIL, Math.min(1, -f * 1.8) * far * (v.braking ? 1.2 : 0.6), 0.6);
      }
      if (d < 110 || v.mine) lit.push({ d: v.mine ? -1 : d, x: p.x + s * H[2], y: hy, z: p.z + c * H[2], s, c, w: W });
      if (v.siren) { const ph = (t * 3.5) % 1, k = Math.sin(ph * 2 * Math.PI), y = p.y + S.y + 0.1; sir.push({ d, x: p.x, y: y + 0.4, z: p.z, k }); C.add(p.x + c * 0.35, y, p.z - s * 0.35, RED, Math.max(0, k) * 1.5, 3.4); C.add(p.x - c * 0.35, y, p.z + s * 0.35, BLUE, Math.max(0, -k) * 1.7, 3.4); }
    }
    C.flush(); lit.sort(byD); sir.sort(byD);
    const A = LIGHTS.uBeamA.value, B = LIGHTS.uBeamB.value, ns = Math.min(2, sir.length); let i = 0;
    for (let k = 0; k < ns; k++, i++) { const q = sir[k]; A[i].set(q.x, q.y, q.z, Math.abs(q.k) * 0.55 * Math.max(0, 1 - q.d / 160)); B[i].set(0, 0, q.k > 0 ? 1 : 2, 0); }
    for (const q of lit) { if (i >= BEAMS) break; A[i].set(q.x, q.y, q.z, (q.d < 0 ? 1.9 : 0.8) * (q.d < 0 ? 1 : 1 - THREE.MathUtils.smoothstep(q.d, 60, 110))); B[i++].set(q.s, q.c, 0, q.w); }
    for (; i < BEAMS; i++) A[i].w = 0;
  }
  dispose() { for (const a of LIGHTS.uBeamA.value) a.w = 0; this.still.dispose(); this.cars.dispose(); this.lampMap.dispose(); }
}
