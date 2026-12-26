// v31: niebo i mapa odbić z tego samego nieba dla materiałów PBR – szyb, karoserii, broni i wody.
// v83: niskie, ciężkie chmury i rdzawa łuna po zachodzie nad horyzontem (ponury klimat, patrz atmosphere.js).
import * as THREE from 'three';
import { noiseTexture } from './textures.js';
import { RAIN, RAIN_HORIZON } from './rain.js';
import { SUN_DIR, AIR_GLSL } from './atmosphere.js';

export { SUN_DIR };
export const HORIZON = 0x76838a; // kolor mgły = kolor nieba na horyzoncie (bez widocznej granicy)
export const SKY_TIME = { value: 0 };

const FRAG = `
uniform vec3 uSun, uHorizon; uniform sampler2D uNoise; uniform float uTime, uClouds, uRain, uStudio; uniform vec3 uRainCol; varying vec3 vDir;
${AIR_GLSL}
// v83: jednolita, ciężka pokrywa chmur. Grubość z trzech skal szumu, przesuwanych z różną prędkością – chmury powoli się przetaczają.
float cloud(vec2 p) {
  vec2 w = (texture2D(uNoise, p * 0.9 + uTime * 0.0004).rb - 0.5) * 0.16;
  float big = texture2D(uNoise, p * 0.31 + 0.13).b, m = texture2D(uNoise, p + w).r, s = texture2D(uNoise, p * 2.7 + w * 1.6 + 0.37).b, t = texture2D(uNoise, p * 6.9 + 0.71).r;
  return big * 0.40 + m * 0.36 + s * 0.18 + t * 0.06;
}
void main() {
  vec3 d = normalize(vDir); float h = max(d.y, 0.0);
  if (uStudio > 0.5) { // jasne studio: ikony i podgląd w sklepie mają pokazywać kolory, nie klimat
    vec3 st = mix(vec3(0.55, 0.69, 0.80), vec3(0.27, 0.53, 0.85), smoothstep(0.0, 0.36, h)); st = mix(st, vec3(0.065, 0.22, 0.58), smoothstep(0.18, 0.92, h));
    if (d.y < 0.0) st = mix(vec3(0.55, 0.69, 0.80), vec3(0.24, 0.27, 0.20), smoothstep(0.0, -0.25, d.y));
    st += vec3(1.0, 0.86, 0.62) * smoothstep(0.9990, 0.9998, dot(d, uSun)) * 9.0; gl_FragColor = vec4(st, 1.0); return;
  }
  vec3 air = airLight(d, uHorizon), col = mix(air, vec3(0.105, 0.128, 0.150), smoothstep(0.0, 0.55, h));
  if (d.y < 0.0) col = mix(air, vec3(0.055, 0.056, 0.050), smoothstep(0.0, -0.25, d.y) * (1.0 - uClouds));
  if (uClouds > 0.5 && d.y > 0.004) {
    vec2 p = d.xz / (d.y + 0.16) * 0.085 + vec2(uTime * 0.0016, uTime * 0.0007);
    float a = cloud(p), hang = max(cloud(p + normalize(uSun.xz) * 0.022) - a, -0.2); // różnica w stronę łuny: podświetlone brzuchy chmur
    float thick = smoothstep(0.36, 0.66, a);
    vec3 cc = mix(vec3(0.290, 0.325, 0.350), vec3(0.050, 0.060, 0.074), thick);            // rzadsze miejsca są blade, grube – prawie granatowe
    float dusk = pow(max(dot(normalize(d.xz), normalize(uSun.xz)), 0.0), 5.0) * exp(-h * 3.2);
    cc += vec3(0.60, 0.235, 0.090) * dusk * (0.10 + 3.2 * max(-hang, 0.0) + 0.42 * (1.0 - thick));
    cc *= 1.0 + 1.6 * hang;
    col = mix(col, cc, smoothstep(0.015, 0.16, d.y) * 0.95);
    // smugi deszczu wiszące pod chmurami daleko nad horyzontem
    float az = atan(d.x, d.z), virga = smoothstep(0.56, 0.80, texture2D(uNoise, vec2(az * 0.62 + d.y * 0.35, 0.23)).b) * smoothstep(0.24, 0.05, h) * smoothstep(0.0, 0.03, h);
    col = mix(col, vec3(0.120, 0.142, 0.160), virga * 0.55);
  }
  if (uRain > 0.0) { // v36: w deszczu niżej i ciemniej
    vec2 rp = d.xz / (h + 0.2) * 0.11 + vec2(uTime * 0.004, uTime * 0.0015);
    float rc = texture2D(uNoise, rp).r * 0.7 + texture2D(uNoise, rp * 2.9).b * 0.3;
    vec3 rain = uRainCol * mix(1.0, 0.36 + 0.66 * rc, smoothstep(0.0, 0.30, h));
    col = mix(col, rain, uRain);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
function skyMaterial(clouds, studio = false) {
  return new THREE.ShaderMaterial({
    uniforms: { uSun: { value: SUN_DIR }, uHorizon: { value: new THREE.Color(HORIZON) }, uNoise: { value: noiseTexture() }, uTime: SKY_TIME, uClouds: { value: clouds ? 1 : 0 }, uStudio: { value: studio ? 1 : 0 }, uRain: clouds ? RAIN : { value: 0 }, uRainCol: { value: new THREE.Color(RAIN_HORIZON) } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, fog: false,
  });
}
export function buildSky() {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 20), skyMaterial(true));
  sky.renderOrder = 20; /* v85: po wszystkim, co nieprzezroczyste – liczy się tylko tam, gdzie niebo naprawdę widać */ sky.frustumCulled = false; sky.userData.noAO = true;
  return sky;
}
// Mapa odbić (PMREM). Osobna dla każdego renderera (gra, ikonki sklepu, podgląd 3D) – tekstury GPU nie są współdzielone.
// studio – jasne niebo do ikon i podglądów w sklepie.
export function makeEnvironment(renderer, studio = false) {
  const scene = new THREE.Scene(), m = skyMaterial(false, studio), g = new THREE.SphereGeometry(50, 24, 16); m.toneMapped = false;
  scene.add(new THREE.Mesh(g, m));
  const p = new THREE.PMREMGenerator(renderer), rt = p.fromScene(scene, 0.01, 0.1, 100);
  p.dispose(); g.dispose(); m.dispose();
  return rt;
}
