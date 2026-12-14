// Efekty obrazu (postprocessing) i ustawienie jakości grafiki.
//   wysoka  – cienie 2048, cieniowanie otoczenia (GTAO: ciemniejsze kąty i styki brył), korekcja kolorów + winieta
//   średnia – cienie 1024, korekcja kolorów + winieta
//   niska   – bez cieni i efektów, rozdzielczość 1:1 (dla słabszych komputerów)
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const QUALITY = ['low', 'medium', 'high'];
export const QUALITY_PL = { low: 'Niska', medium: 'Średnia', high: 'Wysoka' };
export function getQuality() { const q = localStorage.getItem('pvz_gfx'); return QUALITY.includes(q) ? q : 'high'; }
export function setQuality(q) { localStorage.setItem('pvz_gfx', q); }

// Lekka korekcja kolorów w stylu low-poly: trochę więcej nasycenia i kontrastu + delikatna winieta.
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, saturation: { value: 1.12 }, contrast: { value: 1.05 }, vignette: { value: 0.22 } },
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
      if (o.isPoints || o.isLine || o.isLine2 || o.isSprite || (o.isMesh && !Array.isArray(o.material) && o.material.transparent)) { o.visible = false; cache.push(o); }
    });
  }
}

export class PostFX {
  constructor(renderer, scene, camera, sun) {
    this.r = renderer; this.scene = scene; this.camera = camera; this.sun = sun;
    this.apply(getQuality());
  }
  apply(q) {
    this.q = q;
    const r = this.r, w = window.innerWidth, h = window.innerHeight;
    r.setPixelRatio(q === 'low' ? 1 : Math.min(window.devicePixelRatio, 1.5));
    r.setSize(w, h);
    r.shadowMap.enabled = q !== 'low';
    this.sun.castShadow = q !== 'low';
    const ms = q === 'high' ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== ms) { this.sun.shadow.mapSize.set(ms, ms); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    this.scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
    this.composer?.dispose(); this.composer = null;
    if (q === 'low') return;
    // wyjście kompozytora robi mapowanie tonów, więc renderer rysuje do bufora bez niego
    const c = this.composer = new EffectComposer(r);
    c.addPass(new RenderPass(this.scene, this.camera));
    if (q === 'high') {
      const ao = this.ao = new SoftAOPass(this.scene, this.camera, w, h);
      ao.updateGtaoMaterial({ radius: 1.2, distanceExponent: 1.5, thickness: 1.5, scale: 1.1, samples: 12 });
      ao.blendIntensity = 0.85;
      c.addPass(ao);
    }
    c.addPass(new OutputPass());
    c.addPass(new ShaderPass(GradeShader));
  }
  resize() { const w = window.innerWidth, h = window.innerHeight; this.r.setSize(w, h); this.composer?.setSize(w, h); }
  render() { if (this.composer) this.composer.render(); else this.r.render(this.scene, this.camera); }
  dispose() { this.composer?.dispose(); }
}
