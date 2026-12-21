// v31: niebo (gradient, słońce z poświatą, płynące chmury) i mapa odbić z tego samego nieba
// dla materiałów PBR – szyb, karoserii, broni i wody.
import * as THREE from 'three';
import { noiseTexture } from './textures.js';
import { RAIN, RAIN_HORIZON } from './rain.js';

export const SUN_DIR = new THREE.Vector3(0.6, 0.62, 0.46).normalize();
export const HORIZON = 0xcfdfe8; // kolor mgły = kolor nieba na horyzoncie (bez widocznej granicy)
export const SKY_TIME = { value: 0 };

const FRAG = `
uniform vec3 uSun, uHorizon; uniform sampler2D uNoise; uniform float uTime, uClouds, uRain; uniform vec3 uRainCol; varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir); float h = max(d.y, 0.0), s = max(dot(d, uSun), 0.0);
  vec3 col = mix(uHorizon, vec3(0.30, 0.56, 0.86), smoothstep(0.0, 0.34, h));
  col = mix(col, vec3(0.085, 0.25, 0.60), smoothstep(0.22, 0.95, h));
  col = mix(col, vec3(1.0, 0.80, 0.52), pow(s, 6.0) * 0.34 * (1.0 - h * 0.7));
  if (d.y < 0.0) col = mix(uHorizon, vec3(0.24, 0.27, 0.20), smoothstep(0.0, -0.25, d.y) * (1.0 - uClouds));
  float cl = 0.0;
  if (uClouds > 0.5 && d.y > 0.015) {
    vec2 p = d.xz / (d.y + 0.13) * 0.135 + vec2(uTime * 0.0011, uTime * 0.0004);
    float a = texture2D(uNoise, p).r * 0.62 + texture2D(uNoise, p * 2.7 + 0.37).b * 0.28 + texture2D(uNoise, p * 8.0).r * 0.10;
    vec2 q = p + uSun.xz * 0.028;
    float b = texture2D(uNoise, q).r * 0.62 + texture2D(uNoise, q * 2.7 + 0.37).b * 0.28 + texture2D(uNoise, q * 8.0).r * 0.10;
    cl = smoothstep(0.50, 0.72, a) * smoothstep(0.015, 0.16, d.y);
    float lit = clamp(0.72 + (a - b) * 3.6, 0.0, 1.0);
    vec3 cc = mix(vec3(0.55, 0.63, 0.75), vec3(1.08, 1.03, 0.97), lit) + vec3(1.0, 0.8, 0.5) * pow(s, 9.0) * 0.35;
    col = mix(col, cc, cl * 0.9);
  }
  col += vec3(1.0, 0.86, 0.62) * (pow(s, 90.0) * 0.45 + pow(s, 900.0) * 1.6 + smoothstep(0.99955, 0.9998, s) * 9.0 * (1.0 - cl * 0.8));
  if (uRain > 0.0) { // v36: zachmurzone niebo w deszczu
    vec2 rp = d.xz / (h + 0.2) * 0.11 + vec2(uTime * 0.004, uTime * 0.0015);
    float rc = texture2D(uNoise, rp).r * 0.7 + texture2D(uNoise, rp * 2.9).b * 0.3;
    vec3 rain = uRainCol * mix(1.0, 0.50 + 0.55 * rc, smoothstep(0.0, 0.30, h));
    col = mix(col, rain, uRain);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
function skyMaterial(clouds) {
  return new THREE.ShaderMaterial({
    uniforms: { uSun: { value: SUN_DIR }, uHorizon: { value: new THREE.Color(HORIZON) }, uNoise: { value: noiseTexture() }, uTime: SKY_TIME, uClouds: { value: clouds ? 1 : 0 }, uRain: clouds ? RAIN : { value: 0 }, uRainCol: { value: new THREE.Color(RAIN_HORIZON) } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, fog: false,
  });
}
export function buildSky() {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 20), skyMaterial(true));
  sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noAO = true;
  return sky;
}
// Mapa odbić (PMREM). Osobna dla każdego renderera (gra, ikonki sklepu, podgląd 3D) – tekstury GPU nie są współdzielone.
export function makeEnvironment(renderer) {
  const scene = new THREE.Scene(), m = skyMaterial(false), g = new THREE.SphereGeometry(50, 24, 16); m.toneMapped = false;
  scene.add(new THREE.Mesh(g, m));
  const p = new THREE.PMREMGenerator(renderer), rt = p.fromScene(scene, 0.01, 0.1, 100);
  p.dispose(); g.dispose(); m.dispose();
  return rt;
}
