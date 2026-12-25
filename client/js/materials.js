// v31: wspólne materiały świata. Fasady: jeden materiał PBR (kolor + relief + maska) zamiast ściany i osobnej
// nakładki okien; szyby odbijają niebo, a każde okno ma inne wnętrze (rolety, firanki, ciemniejszy pokój).
import * as THREE from 'three';
import { noiseTexture } from './textures.js';
import { RAIN } from './rain.js';
import { SKY_TIME } from './sky.js';

export const lam = (opts) => new THREE.MeshLambertMaterial({ vertexColors: true, ...opts });
export const std = (opts) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, ...opts });

export function facadeMaterial(maps, { rooms = true, cols = 1 } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: maps.map, normalMap: maps.normal, roughnessMap: maps.mask, metalnessMap: maps.mask, roughness: 1, metalness: 1 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: noiseTexture() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFp; varying vec3 vFn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFp = (modelMatrix * vec4(position, 1.0)).xyz; vFn = mat3(modelMatrix) * normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFp; varying vec3 vFn; uniform sampler2D uNoise;').replace('#include <color_fragment>', `
      vec3 roomGlow = vec3(0.0);
      vec4 fMask = texture2D(roughnessMap, vRoughnessMapUv);
      diffuseColor.rgb *= mix(vec3(1.0), vColor.rgb, fMask.r);
      float roomDim = 1.0;
      { // v46: patyna – plamy tynku, zacieki pod oknami i gzymsami, inne na każdej ścianie (świat, nie kafel)
        float fa = abs(vFn.x) > 0.5 ? vFp.z : vFp.x;
        float pl = texture2D(uNoise, vec2(fa, vFp.y) / 13.0).r, st = texture2D(uNoise, vec2(fa / 2.3, vFp.y / 46.0)).g, sp = texture2D(uNoise, vec2(fa, vFp.y) / 3.1).b;
        diffuseColor.rgb *= mix(1.0, 0.80 + 0.26 * pl + 0.12 * sp, fMask.r);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.66, 0.63, 0.58), fMask.r * smoothstep(0.62, 0.95, st) * (0.12 + 0.35 * pl));
      }
      ${rooms ? `if (fMask.b > 0.5) {
        vec2 cu = vMapUv * vec2(${cols.toFixed(1)}, 1.0), cell = floor(cu), fr = fract(cu);
        float h1 = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453), h2 = fract(h1 * 57.31), h3 = fract(h1 * 913.7);
        diffuseColor.rgb *= 0.7 + 0.5 * h1;
        float drop = h2 < 0.3 ? 0.30 + 0.5 * h3 : 0.0;
        if (fr.y > 1.0 - drop) { diffuseColor.rgb = mix(vec3(0.62, 0.58, 0.50), vec3(0.42, 0.47, 0.52), h3) * (0.86 + 0.14 * step(0.5, fract(fr.y * 26.0))); roomDim = 0.32; }
        else { // v46: wnętrze pokoju za szybą (ściany, podłoga, sufit i meble w perspektywie)
          vec3 fn = normalize(vFn), vv = normalize(vFp - cameraPosition), ft = vec3(fn.z, 0.0, -fn.x);
          vec3 rd = vec3(dot(vv, ft), vv.y, max(-dot(vv, fn), 0.02)), ro = vec3(fr.x * 3.8, fr.y * 3.0, 0.0);
          vec3 lim = vec3(rd.x > 0.0 ? 3.8 : 0.0, rd.y > 0.0 ? 3.0 : 0.0, 3.4), tt = (lim - ro) / (rd + vec3(1e-5));
          float t0 = min(tt.x, min(tt.y, tt.z)); vec3 hp = ro + rd * t0;
          vec3 wallC = mix(vec3(0.62, 0.54, 0.42), mix(vec3(0.40, 0.52, 0.55), vec3(0.62, 0.42, 0.36), step(0.6, h2)), step(0.45, h3)), rc = wallC * 0.8;
          if (t0 == tt.y) rc = rd.y > 0.0 ? vec3(0.78) : vec3(0.34, 0.22, 0.13);
          else if (t0 == tt.z) {
            float sx = 0.5 + h3 * 1.6; rc = wallC;
            if (hp.y < 0.9 + h1 * 1.1 && hp.x > sx && hp.x < sx + 1.3) rc = mix(vec3(0.20, 0.12, 0.07), vec3(0.24, 0.30, 0.40), step(0.5, h2)) * (0.8 + 0.4 * step(0.5, fract(hp.y * 2.2))); // szafa / regał
            else if (abs(hp.x - (3.2 - h3 * 1.4)) < 0.42 && abs(hp.y - 1.75) < 0.28) rc = vec3(0.75, 0.68, 0.5) * (0.4 + h1); // obraz
          }
          rc *= mix(1.0, 0.30, clamp(hp.z / 3.4, 0.0, 1.0));
          float lamp = step(0.80, fract(h1 * 31.7)); // w co piątym mieszkaniu pali się światło
          roomGlow = rc * mix(vec3(0.09, 0.10, 0.115), vec3(0.72, 0.50, 0.26), lamp) * (0.35 + 0.65 * rd.z); roomDim = 0.95;
        }
      }` : ''}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += roomGlow;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= roomDim;');
  };
  m.customProgramCacheKey = () => 'facade' + rooms + cols;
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
