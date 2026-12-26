// v31: wspólne materiały świata. Fasady: jeden materiał PBR (kolor + relief + maska) zamiast ściany i osobnej
// nakładki okien; szyby odbijają niebo (v76: bez pokoi za szybą; wypukłe ramy: relief.js).
import * as THREE from 'three';
import { noiseTexture } from './textures.js';
import { RAIN, DAMP } from './rain.js';
import { SKY_TIME } from './sky.js';
import { MIRROR } from './daytime.js';

export const lam = (opts) => new THREE.MeshLambertMaterial({ vertexColors: true, ...opts });
export const std = (opts) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, ...opts });

// v83: okna, w których ktoś siedzi. Tylko światło na zasłonach i roletach (bez pokoi za szybą, v76); reszta okien jest ciemna.
export const DUSK_WINDOWS = { value: 1 };
export function facadeMaterial(maps, { glass = true, cols = 1 } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: maps.map, normalMap: maps.normal, roughnessMap: maps.mask, metalnessMap: maps.mask, roughness: 1, metalness: 1 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: noiseTexture() }; sh.uniforms.uDusk = DUSK_WINDOWS; sh.uniforms.uSkyT = SKY_TIME;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFp; varying vec3 vFn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFp = (modelMatrix * vec4(position, 1.0)).xyz; vFn = mat3(modelMatrix) * normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFp; varying vec3 vFn; uniform sampler2D uNoise; uniform float uDusk, uSkyT;').replace('#include <color_fragment>', `
      vec4 fMask = texture2D(roughnessMap, vRoughnessMapUv);
      diffuseColor.rgb *= mix(vec3(1.0), vColor.rgb, fMask.r);
      { // v46: patyna – plamy tynku, zacieki pod oknami i gzymsami, inne na każdej ścianie (świat, nie kafel)
        float fa = abs(vFn.x) > 0.5 ? vFp.z : vFp.x;
        float pl = texture2D(uNoise, vec2(fa, vFp.y) / 13.0).r, st = texture2D(uNoise, vec2(fa / 2.3, vFp.y / 46.0)).g, sp = texture2D(uNoise, vec2(fa, vFp.y) / 3.1).b;
        diffuseColor.rgb *= mix(1.0, 0.80 + 0.26 * pl + 0.12 * sp, fMask.r);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.66, 0.63, 0.58), fMask.r * smoothstep(0.62, 0.95, st) * (0.12 + 0.35 * pl));
      }
      ${glass ? `if (fMask.b > 0.5) { // v76: gładka szyba zamiast pokoju: odbite niebo u góry, ciemniejszy dół, ukośny błysk; każda trochę inna
        vec2 cu = vMapUv * vec2(${cols.toFixed(1)}, 1.0), cell = floor(cu), fr = fract(cu);
        float h1 = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453), h2 = fract(h1 * 57.31);
        float s = fr.x * 0.9 + fr.y * 0.7 + h2 * 0.5, band = smoothstep(0.02, 0.05, fract(s) - 0.42) * (1.0 - smoothstep(0.17, 0.20, fract(s) - 0.42)) + 0.6 * smoothstep(0.24, 0.26, fract(s) - 0.42) * (1.0 - smoothstep(0.29, 0.31, fract(s) - 0.42));
        diffuseColor.rgb *= (0.9 + 0.3 * h1) * mix(0.72, 1.25, smoothstep(0.15, 0.85, fr.y)) + 0.22 * band;
      }` : ''}`);
    if (glass) sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (fMask.b > 0.5 && uDusk > 0.0) {
        vec2 cu = vMapUv * vec2(${cols.toFixed(1)}, 1.0), fr = fract(cu); float wall = floor((abs(vFn.x) > 0.5 ? vFp.x : vFp.z) * 0.5);
        float h1 = fract(sin(dot(floor(cu) + wall * 3.71, vec2(12.9898, 78.233))) * 43758.5453), h2 = fract(h1 * 57.31), h3 = fract(h1 * 913.7), h4 = fract(h1 * 4177.3);
        ${cols === 2 ? `// witryna: część zamknięta na głucho, reszta świeci od środka, jaśniej pod sufitem
        vec3 tone = h2 < 0.55 ? vec3(1.0, 0.60, 0.28) : h2 < 0.8 ? vec3(0.95, 0.80, 0.58) : vec3(0.42, 0.82, 0.80);
        vec3 g = tone * (0.20 + 0.55 * smoothstep(0.1, 0.85, fr.y)) * (0.8 + 0.2 * texture2D(uNoise, vFp.xy * 0.4 + vFp.z * 0.4).r) * (h3 < 0.22 ? 0.05 : 1.0);`
    : `vec3 tone = h2 < 0.66 ? vec3(1.0, 0.52, 0.19) : h2 < 0.88 ? vec3(1.0, 0.70, 0.38) : vec3(0.34, 0.52, 0.95) * (0.75 + 0.25 * sin(uSkyT * 2.3 + h3 * 40.0) * sin(uSkyT * 3.7 + h4 * 30.0)); // niebieskie: telewizor
        float fold = 0.74 + 0.26 * sin(fr.x * 150.0 + 3.0 * sin(fr.x * 31.0)); vec3 g = tone * (0.24 + 0.50 * smoothstep(0.15, 0.8, fr.y));
        if (h3 < 0.55) g *= fold * mix(1.0, 0.55, smoothstep(0.075, 0.12, abs(fr.x - 0.5))); else if (fr.y > 0.45 + 0.2 * h4) g *= 0.42; // zasłony albo roleta do połowy
        g *= step(h1, ${cols > 2 ? '0.20' : '0.27'} * uDusk) * (0.55 + 0.6 * h4);`}
        float on = min(uDusk, 1.0); diffuseColor.rgb *= 1.0 - 0.5 * on; totalEmissiveRadiance += g * 1.15 * on; // v84: wieczorem zapalają się kolejne okna
      }`);
  };
  m.customProgramCacheKey = () => 'facade' + glass + cols;
  return m;
}

// wet (v36): w deszczu nawierzchnia ciemnieje i odbija szare niebo, najmocniej w kałużach.
// Domieszka szumu w układzie świata – duże płaskie powierzchnie (asfalt, chodniki, trawniki) przestają się powtarzać.
export function worldNoise(mat, { amp = 0.35, scale = 34, wet = false, ragged = 0 } = {}) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: noiseTexture() };
    if (wet) { sh.uniforms.uRain = RAIN; sh.uniforms.uDamp = DAMP; sh.uniforms.uSkyT = SKY_TIME; sh.uniforms.uMirror = MIRROR; }
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vNp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvNp = (modelMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vNp; uniform sampler2D uNoise;' + (wet ? ' uniform float uRain, uDamp, uSkyT; uniform vec3 uMirror;' : ''))
      .replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb *= 1.0 + ${amp.toFixed(3)} * (texture2D(uNoise, vNp / ${scale.toFixed(1)}).r + texture2D(uNoise, vNp / ${(scale * 4.3).toFixed(1)}).b - 1.0);${wet ? '\n      diffuseColor.rgb *= 1.0 - 0.42 * max(uRain, uDamp);' : ''}`);
    // v75: ragged – zewnętrzny brzeg (uv.x = 0) znika nierówno w trawie, przy asfalcie (uv.x = ragged) zostaje cały
    if (ragged) sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `
      { float rk = vMapUv.x / ${ragged.toFixed(2)} * 1.5 - 0.05; if (rk < texture2D(uNoise, vNp / 5.0).r * 0.75 + texture2D(uNoise, vNp / 1.1).b * 0.5) discard; }
      #include <color_fragment>`);
    if (wet) sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      float wetK = max(uRain, uDamp);
      if (wetK > 0.0) {
        // v75: kałuża jest ciemna z góry i lśni z ukosa; odbija niebo jaśniejsze przy horyzoncie, a krople marszczą taflę
        vec3 wv = normalize((vec4(vViewPosition, 0.0) * viewMatrix).xyz);
        float pud = smoothstep(0.50, 0.70, texture2D(uNoise, vNp / 13.0).r + (texture2D(uNoise, vNp / 2.6).b - 0.5) * 0.16);
        float rip = texture2D(uNoise, vNp / 1.9 + uSkyT * vec2(0.31, 0.23)).g + texture2D(uNoise, vNp / 1.3 - uSkyT * vec2(0.27, 0.33)).g - 1.0;
        float up = clamp(wv.y + rip * (0.02 + 0.08 * uRain) * pud, 0.0, 1.0), wf = 0.03 + 0.97 * pow(1.0 - up, 4.0);
        vec3 refl = mix(vec3(0.215, 0.245, 0.265), vec3(0.070, 0.085, 0.100), smoothstep(0.0, 0.55, up)) * uMirror * (1.0 - 0.45 * uRain);
        outgoingLight = mix(outgoingLight * (1.0 - 0.38 * pud * wetK), refl, wetK * wf * (0.34 + 0.58 * pud));
        #ifdef USE_FOG
          moodWet = wetK * (0.10 + 0.90 * pud) * (0.25 + 0.75 * wf) * (1.0 + 0.5 * rip * uRain);
        #endif
      }
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `wn${amp}:${scale}:${wet}:${ragged}`;
  return mat;
}

// Niska jakość: bez map reliefu (najdroższa część cieniowania), wyższe – z powrotem.
export function setMaterialDetail(scene, on) {
  scene.traverse((o) => {
    if (!o.material) return;
    for (const m of [].concat(o.material)) {
      if (!m.isMeshStandardMaterial) continue;
      if (!on && m.normalMap) { m.userData.nm = m.normalMap; m.normalMap = null; m.needsUpdate = true; }
      else if (on && m.userData.nm) { m.normalMap = m.userData.nm; delete m.userData.nm; m.needsUpdate = true; }
    }
  });
}
