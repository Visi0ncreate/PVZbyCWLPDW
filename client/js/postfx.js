// Efekty obrazu (postprocessing) i ustawienie jakości grafiki (presety w perf.js).
//   wysoka  – cienie 2048 (±90 m), cieniowanie otoczenia (GTAO), poświata, wygładzanie krawędzi ×4, korekcja kolorów, rozdzielczość do 1,5×
//   średnia – cienie 1024 (±65 m), wygładzanie krawędzi ×2, korekcja kolorów, rozdzielczość do 1,25×
//   niska   – bez cieni i efektów, rozdzielczość 0,85× (dla słabszych komputerów)
// Efekty obrazu można też wyłączyć osobno (Ustawienia → Obraz) – wtedy obraz idzie prosto na ekran.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export { QUALITY, QUALITY_PL, getQuality, getQualityMode, setQualityMode } from './perf.js';
import { presetFor, gfxFlags } from './perf.js';

// Lekka korekcja kolorów w stylu low-poly: trochę więcej nasycenia i kontrastu + delikatna winieta.
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, saturation: { value: 1.08 }, contrast: { value: 1.06 }, vignette: { value: 0.12 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float saturation, contrast, vignette; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = mix(vec3(l), c.rgb, saturation);
      c.rgb = (c.rgb - 0.5) * contrast + 0.5;
      vec2 d = vUv - 0.5; c.rgb *= 1.0 - vignette * smoothstep(0.25, 0.75, dot(d, d) * 2.0);
      gl_FragColor = vec4(clamp(c.rgb, 0.0, 1.0), c.a);
    }`,
};

// GTAO bez napisów (sprite'ów) i przezroczystych powierzchni – inaczej dostają ciemne ramki.
class SoftAOPass extends GTAOPass {
  _overrideVisibility() {
    const cache = this._visibilityCache;
    this.scene.traverse((o) => {
      if (!o.visible) return;
      if (o.isPoints || o.isLine || o.isLine2 || o.isSprite || o.userData.noAO || (o.isMesh && !Array.isArray(o.material) && o.material.transparent)) { o.visible = false; cache.push(o); }
    });
  }
}

export class PostFX {
  constructor(renderer, scene, camera, sun) {
    this.r = renderer; this.scene = scene; this.camera = camera; this.sun = sun;
  }
  // q – poziom (low/medium/high); efekty i cienie wg presetu i przełączników gracza
  apply(q) {
    this.q = q;
    const P = presetFor(q), F = gfxFlags();
    const r = this.r, w = window.innerWidth, h = window.innerHeight;
    r.setPixelRatio(Math.min(window.devicePixelRatio, P.pixelRatio)); // nigdy powyżej 1,5
    r.setSize(w, h);
    const shadowsBefore = r.shadowMap.enabled;
    r.shadowMap.enabled = P.shadows;
    this.sun.castShadow = P.shadows;
    const sc = this.sun.shadow.camera, R = P.shadowRange;
    if (sc.right !== R) { Object.assign(sc, { left: -R, right: R, top: R, bottom: -R }); sc.updateProjectionMatrix(); }
    if (this.sun.shadow.mapSize.x !== P.shadowSize) { this.sun.shadow.mapSize.set(P.shadowSize, P.shadowSize); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    // przebudowa shaderów tylko gdy zmienia się włączenie cieni (kosztowne przycięcie)
    if (shadowsBefore !== P.shadows || !this.applied) this.scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
    this.applied = true;
    this.composer?.dispose(); this.composer = null; this.ao = null;
    if (!F.postfx || (!P.ao && !P.grade)) return;
    // wyjście kompozytora robi mapowanie tonów, więc renderer rysuje do bufora bez niego
    const pr = r.getPixelRatio();
    const c = this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(w * pr, h * pr, { type: THREE.HalfFloatType, samples: P.samples }));
    c.setPixelRatio(pr); c.setSize(w, h);
    c.addPass(new RenderPass(this.scene, this.camera));
    if (P.ao) {
      const ao = this.ao = new SoftAOPass(this.scene, this.camera, w, h);
      ao.updateGtaoMaterial({ radius: 1.2, distanceExponent: 1.5, thickness: 1.5, scale: 1.1, samples: 12 });
      ao.blendIntensity = 0.85;
      c.addPass(ao);
    }
    if (P.bloom) c.addPass(new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.22, 0.5, 1.15)); // poświata słońca, świateł i odblasków
    c.addPass(new OutputPass());
    if (P.grade) c.addPass(new ShaderPass(GradeShader));
  }
  resize() { const w = window.innerWidth, h = window.innerHeight; this.r.setSize(w, h); this.composer?.setSize(w, h); }
  render() { if (this.composer) this.composer.render(); else this.r.render(this.scene, this.camera); }
  dispose() { this.composer?.dispose(); }
}
