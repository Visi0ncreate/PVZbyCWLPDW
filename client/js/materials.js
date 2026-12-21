// v31: wspólne materiały świata. Fasady: jeden materiał PBR (kolor + relief + maska) zamiast ściany i osobnej
// nakładki okien; szyby odbijają niebo, a każde okno ma inne wnętrze (rolety, firanki, ciemniejszy pokój).
import * as THREE from 'three';
import { noiseTexture } from './textures.js';
import { RAIN } from './rain.js';

export const lam = (opts) => new THREE.MeshLambertMaterial({ vertexColors: true, ...opts });
export const std = (opts) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, ...opts });

export function facadeMaterial(maps, { rooms = true, cols = 1 } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: maps.map, normalMap: maps.normal, roughnessMap: maps.mask, metalnessMap: maps.mask, roughness: 1, metalness: 1 });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `
      vec4 fMask = texture2D(roughnessMap, vRoughnessMapUv);
      diffuseColor.rgb *= mix(vec3(1.0), vColor.rgb, fMask.r);
      float roomDim = 1.0;
      ${rooms ? `if (fMask.b > 0.5) {
        vec2 cu = vMapUv * vec2(${cols.toFixed(1)}, 1.0), cell = floor(cu), fr = fract(cu);
        float h1 = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453), h2 = fract(h1 * 57.31), h3 = fract(h1 * 913.7);
        diffuseColor.rgb *= 0.7 + 0.5 * h1;
        float drop = h2 < 0.3 ? 0.30 + 0.5 * h3 : 0.0;
        if (fr.y > 1.0 - drop) { diffuseColor.rgb = mix(vec3(0.62, 0.58, 0.50), vec3(0.42, 0.47, 0.52), h3) * (0.86 + 0.14 * step(0.5, fract(fr.y * 26.0))); roomDim = 0.32; }
      }` : ''}`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= roomDim;');
  };
  m.customProgramCacheKey = () => 'facade' + rooms + cols;
  return m;
}

// wet (v36): w deszczu nawierzchnia ciemnieje i odbija szare niebo, najmocniej w kałużach.
// Domieszka szumu w układzie świata – duże płaskie powierzchnie (asfalt, chodniki, trawniki) przestają się powtarzać.
export function worldNoise(mat, { amp = 0.35, scale = 34, wet = false } = {}) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: noiseTexture() };
    if (wet) sh.uniforms.uRain = RAIN;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vNp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvNp = (modelMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vNp; uniform sampler2D uNoise;' + (wet ? ' uniform float uRain;' : ''))
      .replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb *= 1.0 + ${amp.toFixed(3)} * (texture2D(uNoise, vNp / ${scale.toFixed(1)}).r + texture2D(uNoise, vNp / ${(scale * 4.3).toFixed(1)}).b - 1.0);${wet ? '\n      diffuseColor.rgb *= 1.0 - 0.42 * uRain;' : ''}`);
    if (wet) sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      if (uRain > 0.0) {
        float wf = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
        float pud = smoothstep(0.52, 0.66, texture2D(uNoise, vNp / 11.0).r);
        outgoingLight = mix(outgoingLight, vec3(0.34, 0.39, 0.43), uRain * (wf * (0.45 + 0.4 * pud) + 0.10 * pud));
      }
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `wn${amp}:${scale}:${wet}`;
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
