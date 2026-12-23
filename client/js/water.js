// v50: falująca tafla wody. Siatka biegunowa jedzie za kamerą (gęsta blisko, rzadka daleko), a wysokość fal liczy
// ten sam wzór co w shared/waves.js – łódka, pływak i fala na ekranie są w tym samym miejscu.
import * as THREE from 'three';
import { WAVES, WAVE_CELL, waveGrid } from '/shared/waves.js';

export const SEA_TIME = { value: 0 }; // czas rundy (s) – wspólny dla wszystkich graczy

export function waterGeometry(R = 6400, seg = 160, step = 0.8, grow = 1.055) {
  const pos = [0, 0, 0], idx = []; let r = 0, d = step, rings = 0;
  while (r < R) { r += d; d *= grow; rings++; for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2; pos.push(Math.sin(a) * r, 0, Math.cos(a) * r); } }
  const at = (k, i) => 1 + (k - 1) * seg + (i % seg);
  for (let i = 0; i < seg; i++) idx.push(0, at(1, i), at(1, i + 1));
  for (let k = 1; k < rings; k++) for (let i = 0; i < seg; i++) { const a = at(k, i), b = at(k, i + 1), c = at(k + 1, i), e = at(k + 1, i + 1); idx.push(a, c, b, b, c, e); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}
export function waveUniforms(map) {
  const { n, data } = waveGrid(map), px = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { px[i * 4] = Math.round(data[i * 2] * 255); px[i * 4 + 1] = Math.round(data[i * 2 + 1] * 255); }
  const t = new THREE.DataTexture(px, n, n, THREE.RGBAFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return { uSea: SEA_TIME, uWave: { value: t }, uWaveUv: { value: new THREE.Vector3(map.half, WAVE_CELL, n) } };
}
const f = (v) => v.toFixed(6);
// fala q w punkcie w; zanika z odległością, zanim siatka zrobi się dla niej za rzadka
const each = (fn) => WAVES.map((q) => fn(q, `${q.long ? 'amp.x' : 'amp.y'} * (1.0 - smoothstep(${f(q.len * 5)}, ${f(q.len * 13)}, dist))`, `${f(q.kx)} * w.x + ${f(q.kz)} * w.y - ${f(q.w)} * uSea`)).join('\n');
export const WAVE_VERT = {
  head: 'uniform float uSea; uniform sampler2D uWave; uniform vec3 uWaveUv; varying vec3 vAmp;',
  body: `{ vec2 w = (modelMatrix * vec4(transformed, 1.0)).xz; float dist = length(transformed.xz), h = 0.0;
    vec2 amp = texture2D(uWave, ((w + uWaveUv.x) / uWaveUv.y + 0.5) / uWaveUv.z).rg;
    ${each((q, a, p) => `h += ${f(q.amp)} * ${a} * sin(${p});`)}
    transformed.y += h; vAmp = vec3(amp, h); }`,
};
export const WAVE_FRAG = {
  head: 'uniform float uSea; varying vec3 vAmp;',
  // nachylenie tafli (dh/dx, dh/dz) do zmiennej „slope”
  slope: `vec2 slope = vec2(0.0); { vec2 amp = vAmp.xy;
    ${each((q, a, p) => `slope += vec2(${f(q.kx)}, ${f(q.kz)}) * ${f(q.amp)} * ${a} * cos(${p});`)} }`,
};
