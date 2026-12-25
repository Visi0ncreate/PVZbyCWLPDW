// v31: wspólne materiały świata. Fasady: jeden materiał PBR (kolor + relief + maska) zamiast ściany i osobnej
// nakładki okien; szyby odbijają niebo (v76: bez pokoi za szybą; wypukłe ramy: relief.js).
import * as THREE from 'three';
import { noiseTexture } from './textures.js';
import { RAIN } from './rain.js';
import { SKY_TIME } from './sky.js';

export const lam = (opts) => new THREE.MeshLambertMaterial({ vertexColors: true, ...opts });
export const std = (opts) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, ...opts });

export function facadeMaterial(maps, { glass = true, cols = 1 } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: maps.map, normalMap: maps.normal, roughnessMap: maps.mask, metalnessMap: maps.mask, roughness: 1, metalness: 1 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: noiseTexture() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFp; varying vec3 vFn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFp = (modelMatrix * vec4(position, 1.0)).xyz; vFn = mat3(modelMatrix) * normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFp; varying vec3 vFn; uniform sampler2D uNoise;').replace('#include <color_fragment>', `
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
  };
  m.customProgramCacheKey = () => 'facade' + glass + cols;
  return m;
}

// wet (v36): w deszczu nawierzchnia ciemnieje i odbija szare niebo, najmocniej w kałużach.
// Domieszka szumu w układzie świata – duże płaskie powierzchnie (asfalt, chodniki, trawniki) przestają się powtarzać.
export function worldNoise(mat, { amp = 0.35, scale = 34, wet = false, ragged = 0 } = {}) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: noiseTexture() };
    if (wet) { sh.uniforms.uRain = RAIN; sh.uniforms.uSkyT = SKY_TIME; }
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vNp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvNp = (modelMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vNp; uniform sampler2D uNoise;' + (wet ? ' uniform float uRain, uSkyT;' : ''))
      .replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb *= 1.0 + ${amp.toFixed(3)} * (texture2D(uNoise, vNp / ${scale.toFixed(1)}).r + texture2D(uNoise, vNp / ${(scale * 4.3).toFixed(1)}).b - 1.0);${wet ? '\n      diffuseColor.rgb *= 1.0 - 0.42 * uRain;' : ''}`);
    // v75: ragged – zewnętrzny brzeg (uv.x = 0) znika nierówno w trawie, przy asfalcie (uv.x = ragged) zostaje cały
    if (ragged) sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `
      { float rk = vMapUv.x / ${ragged.toFixed(2)} * 1.5 - 0.05; if (rk < texture2D(uNoise, vNp / 5.0).r * 0.75 + texture2D(uNoise, vNp / 1.1).b * 0.5) discard; }
      #include <color_fragment>`);
    if (wet) sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      if (uRain > 0.0) {
        // v75: kałuża jest ciemna z góry i lśni z ukosa; odbija niebo jaśniejsze przy horyzoncie, a krople marszczą taflę
        vec3 wv = normalize((vec4(vViewPosition, 0.0) * viewMatrix).xyz);
        float pud = smoothstep(0.50, 0.70, texture2D(uNoise, vNp / 13.0).r + (texture2D(uNoise, vNp / 2.6).b - 0.5) * 0.16);
        float rip = texture2D(uNoise, vNp / 1.9 + uSkyT * vec2(0.31, 0.23)).g + texture2D(uNoise, vNp / 1.3 - uSkyT * vec2(0.27, 0.33)).g - 1.0;
        float up = clamp(wv.y + rip * 0.10 * pud, 0.0, 1.0), wf = 0.03 + 0.97 * pow(1.0 - up, 4.0);
        vec3 refl = mix(vec3(0.36, 0.42, 0.47), vec3(0.15, 0.185, 0.215), smoothstep(0.0, 0.55, up));
        outgoingLight = mix(outgoingLight * (1.0 - 0.38 * pud * uRain), refl, uRain * wf * (0.34 + 0.58 * pud));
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
