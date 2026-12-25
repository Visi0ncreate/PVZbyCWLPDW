// Efekty obrazu (postprocessing) i ustawienie jakości grafiki (presety w perf.js).
//   wysoka  – cienie 2048 (±90 m), cieniowanie otoczenia (GTAO), poświata, wygładzanie krawędzi ×4, korekcja kolorów, rozdzielczość do 1,5×
//   średnia – cienie 1024 (±65 m), wygładzanie krawędzi ×2, korekcja kolorów, rozdzielczość do 1,25×
//   niska   – bez cieni i efektów, rozdzielczość 0,85× (dla słabszych komputerów)
// Efekty obrazu można też wyłączyć osobno (Ustawienia → Obraz) – wtedy obraz idzie prosto na ekran.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

export { QUALITY, QUALITY_PL, getQuality, getQualityMode, setQualityMode } from './perf.js';
import { presetFor, gfxFlags } from './perf.js';

// v52: scena (i mapa cieni) rysowana jest RAZ na klatkę. Cieniowanie otoczenia liczy się z głębi tej samej klatki, w połowie
// rozdzielczości, a cieniowanie, poświata, mapowanie tonów i korekcja kolorów to jeden końcowy przebieg na ekran.
// Korekcja: trochę więcej nasycenia i kontrastu + delikatna winieta.
const FinalShader = {
  uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, tAO: { value: null }, tBloom: { value: null }, aoSize: { value: new THREE.Vector2(1, 1) }, near: { value: 0.1 }, far: { value: 1000 },
    toneMappingExposure: { value: 1 }, aoIntensity: { value: 0.85 }, saturation: { value: 1.08 }, contrast: { value: 1.06 }, vignette: { value: 0.12 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse, tAO, tBloom; uniform highp sampler2D tDepth; uniform vec2 aoSize; uniform float near, far, aoIntensity, saturation, contrast, vignette; varying vec2 vUv;
    #include <tonemapping_pars_fragment>
    #ifdef USE_AO
    float viewDepth(vec2 uv){ return near * far / (far - texture2D(tDepth, uv).x * (far - near)); }
    float aoAt(){ // powiększenie z połowy rozdzielczości: sąsiad z innej głębokości się nie liczy, więc krawędzie nie mają poświaty
      vec2 p = vUv * aoSize - 0.5, f = fract(p), b = (floor(p) + 0.5) / aoSize, s = 1.0 / aoSize; float d = viewDepth(vUv), sum = 0.0, w = 0.0;
      for (int i = 0; i < 4; i++) { vec2 o = vec2(float(i & 1), float(i >> 1)), uv = b + o * s; float k = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) * exp(-abs(viewDepth(uv) - d) * 12.0 / (1.0 + d * 0.15)) + 1e-4; sum += texture2D(tAO, uv).r * k; w += k; }
      return mix(1.0, sum / w, aoIntensity * smoothstep(120.0, 60.0, d)); // dalej promień 1,2 m to ułamek piksela
    }
    #endif
    void main(){
      vec3 c = clean(texture2D(tDiffuse, vUv).rgb);
      #ifdef USE_AO
      c *= aoAt();
      #endif
      #ifdef USE_BLOOM
      c += texture2D(tBloom, vUv).rgb;
      #endif
      c = sRGBTransferOETF(vec4(NeutralToneMapping(c), 1.0)).rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = (mix(vec3(l), c, saturation) - 0.5) * contrast + 0.5;
      vec2 d = vUv - 0.5; c *= 1.0 - vignette * smoothstep(0.25, 0.75, dot(d, d) * 2.0);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};
const AO_SCALE = 0.5;
// Pojedynczy piksel bez wartości (NaN, zależnie od karty) albo bardzo jasny odblask poświata rozlewała na pół ekranu – stąd jednoklatkowe błyski.
const CLEAN = 'vec3 clean(vec3 c){ return vec3(c.r > 0.0 ? min(c.r, 16.0) : 0.0, c.g > 0.0 ? min(c.g, 16.0) : 0.0, c.b > 0.0 ? min(c.b, 16.0) : 0.0); }\n';

// Poświata bez doklejania do obrazu sceny (dodaje ją końcowy przebieg).
class Bloom extends UnrealBloomPass {
  constructor(...a) { super(...a); const m = this.materialHighPassFilter; m.fragmentShader = CLEAN + m.fragmentShader.replace('vec4 texel = texture2D( tDiffuse, vUv );', 'vec4 texel = vec4( clean( texture2D( tDiffuse, vUv ).rgb ), 1.0 );'); }
  draw(r, material, target) { this._fsQuad.material = material; r.setRenderTarget(target); this._fsQuad.render(r); }
  run(r, texture) {
    this.highPassUniforms.tDiffuse.value = texture; this.highPassUniforms.luminosityThreshold.value = this.threshold;
    this.draw(r, this.materialHighPassFilter, this.renderTargetBright);
    let src = this.renderTargetBright;
    for (let i = 0; i < this.nMips; i++) {
      const u = this.separableBlurMaterials[i].uniforms;
      u.colorTexture.value = src.texture; u.direction.value = UnrealBloomPass.BlurDirectionX; this.draw(r, this.separableBlurMaterials[i], this.renderTargetsHorizontal[i]);
      u.colorTexture.value = this.renderTargetsHorizontal[i].texture; u.direction.value = UnrealBloomPass.BlurDirectionY; this.draw(r, this.separableBlurMaterials[i], src = this.renderTargetsVertical[i]);
    }
    const c = this.compositeMaterial.uniforms; c.bloomStrength.value = this.strength; c.bloomRadius.value = this.radius; c.bloomTintColors.value = this.bloomTintColors;
    this.draw(r, this.compositeMaterial, this.renderTargetsHorizontal[0]);
    return this.renderTargetsHorizontal[0].texture;
  }
}

export class PostFX {
  constructor(renderer, scene, camera, sun) {
    this.r = renderer; this.scene = scene; this.camera = camera; this.sun = sun; this.scale = 1;
    this.quad = new FullScreenQuad(null);
  }
  // q – poziom (low/medium/high); efekty i cienie wg presetu i przełączników gracza
  apply(q) {
    this.q = q;
    const P = this.P = presetFor(q), F = gfxFlags(), r = this.r;
    const shadowsBefore = r.shadowMap.enabled;
    r.shadowMap.enabled = P.shadows;
    this.sun.castShadow = P.shadows;
    const sc = this.sun.shadow.camera, R = P.shadowRange;
    if (sc.right !== R) { Object.assign(sc, { left: -R, right: R, top: R, bottom: -R }); sc.updateProjectionMatrix(); }
    if (this.sun.shadow.mapSize.x !== P.shadowSize) { this.sun.shadow.mapSize.set(P.shadowSize, P.shadowSize); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    // przebudowa shaderów tylko gdy zmienia się włączenie cieni (kosztowne przycięcie)
    if (shadowsBefore !== P.shadows || !this.applied) this.scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
    this.applied = true;
    this.free();
    if (F.postfx && (P.ao || P.grade)) {
      this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: P.samples });
      const defines = {}; this.final = new THREE.ShaderMaterial({ ...FinalShader, uniforms: THREE.UniformsUtils.clone(FinalShader.uniforms), fragmentShader: CLEAN + FinalShader.fragmentShader, defines, depthTest: false, depthWrite: false, toneMapped: false });
      if (P.ao) {
        defines.USE_AO = 1; this.target.depthTexture = new THREE.DepthTexture(1, 1); // normalne odtwarzane z głębi – bez drugiego rysowania sceny
        this.ao = new GTAOPass(this.scene, this.camera, 1, 1, { depthTexture: this.target.depthTexture });
        this.ao.output = GTAOPass.OUTPUT.Off;
        this.ao.gtaoMaterial.fragmentShader = this.ao.gtaoMaterial.fragmentShader.replace('if (depth >= 1.0)', 'if (-getViewZ(depth) > 125.0)');
        this.ao.updateGtaoMaterial({ radius: 1.2, distanceExponent: 1.5, thickness: 1.5, scale: 1.1, samples: 12 }); this.ao.updatePdMaterial({ radius: 4, samples: 8 });
      }
      if (P.bloom) { defines.USE_BLOOM = 1; this.bloom = new Bloom(new THREE.Vector2(1, 1), 0.22, 0.5, 1.15); } // poświata słońca, świateł i odblasków
    }
    this.resize();
  }
  // Skala rozdzielczości obrazu 3D (tryb automatyczny zmniejsza ją, gdy brakuje FPS); napisy i HUD zostają ostre.
  setScale(k) { if (k !== this.scale) { this.scale = k; this.resize(); } }
  resize() {
    const w = window.innerWidth, h = window.innerHeight, r = this.r;
    r.setPixelRatio(Math.min(window.devicePixelRatio, this.P.pixelRatio) * this.scale); // nigdy powyżej 1,5
    r.setSize(w, h);
    if (!this.target) return;
    const v = r.getDrawingBufferSize(new THREE.Vector2()), W = v.x, H = v.y;
    this.target.setSize(W, H);
    if (this.ao) { const a = Math.ceil(W * AO_SCALE), b = Math.ceil(H * AO_SCALE); this.ao.setSize(a, b); this.final.uniforms.aoSize.value.set(a, b); }
    this.bloom?.setSize(W / 2, H / 2);
  }
  render() {
    const r = this.r;
    if (!this.target) { r.setRenderTarget(null); r.render(this.scene, this.camera); return; }
    const u = this.final.uniforms;
    r.setRenderTarget(this.target); r.render(this.scene, this.camera);
    if (this.ao) { this.ao.render(r, null, this.target); u.tAO.value = this.ao.gtaoMap; u.tDepth.value = this.target.depthTexture; u.near.value = this.camera.near; u.far.value = this.camera.far; }
    if (this.bloom) u.tBloom.value = this.bloom.run(r, this.target.texture);
    u.tDiffuse.value = this.target.texture; u.toneMappingExposure.value = r.toneMappingExposure;
    this.quad.material = this.final; r.setRenderTarget(null); this.quad.render(r);
  }
  // Kompilacja shaderów całego świata w czasie ekranu ładowania (inaczej pierwsze spojrzenie na nową rzecz szarpie).
  compile() { this.r.setRenderTarget(this.target || null); this.r.compile(this.scene, this.camera); this.r.setRenderTarget(null); }
  free() { this.target?.dispose(); this.ao?.dispose(); this.bloom?.dispose(); this.final?.dispose(); this.target = this.ao = this.bloom = this.final = null; }
  dispose() { this.free(); this.quad.dispose(); }
}
