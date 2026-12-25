// v31: niebo (gradient, słońce z poświatą, płynące chmury) i mapa odbić z tego samego nieba
// dla materiałów PBR – szyb, karoserii, broni i wody.
import * as THREE from 'three';
import { noiseTexture } from './textures.js';
import { RAIN, RAIN_HORIZON } from './rain.js';
import { SUN_DIR, AIR_GLSL } from './atmosphere.js';

export { SUN_DIR };
export const HORIZON = 0xc3d8e8; // kolor mgły = kolor nieba na horyzoncie (bez widocznej granicy)
export const SKY_TIME = { value: 0 };

const FRAG = `
uniform vec3 uSun, uHorizon; uniform sampler2D uNoise; uniform float uTime, uClouds, uRain; uniform vec3 uRainCol; varying vec3 vDir;
${AIR_GLSL}
// v75: kłębiaste chmury – duże plamy decydują gdzie są, drobniejszy szum postrzępia brzegi
float cloud(vec2 p) {
  vec2 w = (texture2D(uNoise, p * 1.7).rb - 0.5) * 0.10;
  float big = texture2D(uNoise, p * 0.47 + 0.13).b, m = texture2D(uNoise, p + w).r, s = texture2D(uNoise, p * 2.9 + w * 2.0 + 0.37).b, t = texture2D(uNoise, p * 7.3 + 0.71).r;
  return big * 0.42 + m * 0.40 + s * 0.17 + t * 0.09;
}
void main() {
  vec3 d = normalize(vDir); float h = max(d.y, 0.0), s = max(dot(d, uSun), 0.0);
  vec3 col = mix(uHorizon, vec3(0.27, 0.53, 0.85), smoothstep(0.0, 0.36, h));
  col = mix(col, vec3(0.065, 0.22, 0.58), smoothstep(0.18, 0.92, h));
  col = mix(airLight(d, col), airLight(d, uHorizon), exp(-h * 16.0));
  if (d.y < 0.0) col = mix(airLight(d, uHorizon), vec3(0.24, 0.27, 0.20), smoothstep(0.0, -0.25, d.y) * (1.0 - uClouds));
  float cl = 0.0;
  if (uClouds > 0.5 && d.y > 0.012) {
    vec2 p = d.xz / (d.y + 0.11) * 0.078 + vec2(uTime * 0.0009, uTime * 0.0004);
    float a = cloud(p);
    cl = smoothstep(0.515, 0.625, a) * smoothstep(0.012, 0.11, d.y);
    if (cl > 0.0) {
      vec2 q = normalize(uSun.xz) * 0.016; float thick = smoothstep(0.53, 0.80, a);
      float shade = max(cloud(p + q) - 0.52, 0.0) + max(cloud(p + q * 2.4) - 0.52, 0.0) * 0.7; // ile chmury leży między tym miejscem a słońcem
      float lit = exp(-shade * 7.5) * (1.0 - 0.38 * thick);
      vec3 cc = mix(vec3(0.50, 0.58, 0.72), vec3(1.16, 1.09, 0.99), clamp(lit * 1.25, 0.0, 1.0));
      cc += vec3(1.0, 0.78, 0.48) * pow(s, 7.0) * (1.0 - thick) * 0.75; // srebrna (tu złota) obwódka pod słońce
      col = mix(col, mix(cc, airLight(d, uHorizon), 0.55 * exp(-h * 9.0)), cl * 0.94);
    }
    float ci = smoothstep(0.52, 0.95, texture2D(uNoise, d.xz / (d.y + 0.3) * vec2(0.09, 0.31) + uTime * 0.0003).r) * smoothstep(0.08, 0.4, d.y); // cienkie pierzaste, bardzo wysoko
    col = mix(col, vec3(0.95, 0.96, 1.0), ci * 0.34 * (1.0 - cl));
  }
  col += vec3(1.0, 0.86, 0.62) * (pow(s, 40.0) * 0.16 * (1.0 - cl * 0.6) + pow(s, 220.0) * 0.5 * (1.0 - cl * 0.5) + pow(s, 1400.0) * 1.8 * (1.0 - cl * 0.7) + smoothstep(0.99955, 0.9998, s) * 9.0 * (1.0 - cl * 0.8));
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
