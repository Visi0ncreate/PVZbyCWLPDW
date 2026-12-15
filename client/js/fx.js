// Efekty wizualne: cząsteczki (dym, ogień, iskry, kurz, odłamki), wybuchy z błyskiem i falą,
// ślady opon, dymiące wraki. Wszystko w dwóch obiektach THREE.Points (zwykłe + świecące)
// i jednym InstancedMesh na ślady – kilka wywołań rysowania niezależnie od liczby cząstek.
import * as THREE from 'three';
import { heightAt } from '/shared/map.js';

const MAX = 2600;

const VERT = `
attribute float size; attribute vec4 rgba;
varying vec4 vC;
uniform float scale;
void main() {
  vC = rgba;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size * scale / max(0.5, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
varying vec4 vC;
void main() {
  vec2 d = gl_PointCoord - 0.5; float r = length(d);
  if (r > 0.5) discard;
  float a = vC.a * smoothstep(0.5, 0.18, r);
  gl_FragColor = vec4(vC.rgb, a);
  #include <colorspace_fragment>
}`;

class Pool {
  constructor(scene, additive) {
    this.n = 0;
    this.pos = new Float32Array(MAX * 3); this.rgba = new Float32Array(MAX * 4); this.size = new Float32Array(MAX);
    this.p = []; // dane cząstek
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('rgba', new THREE.BufferAttribute(this.rgba, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: { scale: { value: 600 } },
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.obj = new THREE.Points(g, this.mat); this.obj.frustumCulled = false; this.obj.renderOrder = additive ? 11 : 10;
    scene.add(this.obj); this.g = g;
  }
  add(o) { if (this.p.length >= MAX) this.p.shift(); this.p.push(o); }
  update(dt) {
    const P = this.p; let w = 0;
    for (let k = 0; k < P.length; k++) {
      const q = P[k]; q.t += dt;
      if (q.t >= q.life) continue;
      const f = Math.exp(-q.drag * dt);
      q.vx *= f; q.vy = q.vy * f - q.grav * dt; q.vz *= f;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (q.floor != null && q.y < q.floor) { q.y = q.floor; q.vy *= -0.3; q.vx *= 0.6; q.vz *= 0.6; }
      const u = q.t / q.life;
      this.pos[w * 3] = q.x; this.pos[w * 3 + 1] = q.y; this.pos[w * 3 + 2] = q.z;
      this.rgba[w * 4] = q.r0 + (q.r1 - q.r0) * u; this.rgba[w * 4 + 1] = q.g0 + (q.g1 - q.g0) * u; this.rgba[w * 4 + 2] = q.b0 + (q.b1 - q.b0) * u;
      this.rgba[w * 4 + 3] = q.a * (u < q.fadeIn ? u / q.fadeIn : 1 - Math.max(0, (u - q.fadeOut) / (1 - q.fadeOut)));
      this.size[w] = q.s0 + (q.s1 - q.s0) * u;
      P[w++] = q;
    }
    P.length = w;
    this.g.setDrawRange(0, w);
    for (const n of ['position', 'rgba', 'size']) this.g.attributes[n].needsUpdate = true;
  }
}

const C = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const R = Math.random;

export class Effects {
  constructor(scene, map) {
    this.scene = scene; this.map = map;
    this.soft = new Pool(scene, false);
    this.glow = new Pool(scene, true);
    this.flashes = []; this.rings = []; this.wrecks = [];
    // ślady opon: pula prostokątów na ziemi (najstarsze są nadpisywane)
    const SK = this.SK = 700;
    this.skid = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.28, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x1b1b1b, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), SK);
    this.skid.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.skid.count = 0; this.skid.frustumCulled = false; this.skid.renderOrder = 2;
    scene.add(this.skid); this.skidN = 0; this.skidPrev = new Map();
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1);
    this.ringGeo = new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2);
    // stałe światła błysku (dodawanie świateł w locie wymusza przebudowę wszystkich shaderów = przycięcie)
    this.lights = [0, 1].map(() => { const l = new THREE.PointLight(0xffa040, 0, 45, 1.6); scene.add(l); return l; });
    this.lightK = 0;
  }

  resize(h, fov) { const s = h / (2 * Math.tan((fov * Math.PI) / 360)); this.soft.mat.uniforms.scale.value = s; this.glow.mat.uniforms.scale.value = s; }

  part(pool, o) {
    pool.add({ t: 0, x: o.x, y: o.y, z: o.z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, life: o.life || 1, drag: o.drag ?? 1, grav: o.grav ?? 0,
      s0: o.s0 ?? 1, s1: o.s1 ?? o.s0 ?? 1, a: o.a ?? 1, fadeIn: o.fadeIn ?? 0.05, fadeOut: o.fadeOut ?? 0.4, floor: o.floor,
      r0: o.c0[0], g0: o.c0[1], b0: o.c0[2], r1: (o.c1 || o.c0)[0], g1: (o.c1 || o.c0)[1], b1: (o.c1 || o.c0)[2] });
  }

  smoke(x, y, z, { dark = 0.3, size = 2.2, life = 2.2, rise = 1.6, spread = 0.6, a = 0.5 } = {}) {
    const g = dark + R() * 0.12;
    this.part(this.soft, { x: x + (R() - 0.5) * spread, y, z: z + (R() - 0.5) * spread, vx: (R() - 0.5) * 0.8, vy: rise + R() * 0.8, vz: (R() - 0.5) * 0.8,
      life: life * (0.8 + R() * 0.4), drag: 0.6, s0: size * 0.5, s1: size * 2, a, fadeIn: 0.12, fadeOut: 0.3, c0: [g, g, g], c1: [g + 0.15, g + 0.15, g + 0.15] });
  }
  fire(x, y, z, size = 1.2) {
    this.part(this.glow, { x: x + (R() - 0.5) * 0.6, y, z: z + (R() - 0.5) * 0.6, vx: (R() - 0.5) * 0.6, vy: 2 + R() * 1.5, vz: (R() - 0.5) * 0.6,
      life: 0.45 + R() * 0.3, drag: 1, s0: size, s1: size * 0.3, a: 0.9, c0: C(0xffd166), c1: C(0xd9381e) });
  }
  sparks(x, y, z, n = 12, speed = 8, dir = null) {
    for (let k = 0; k < n; k++) {
      let vx = (R() - 0.5) * 2, vy = R() * 1.2, vz = (R() - 0.5) * 2;
      if (dir) { vx += dir[0] * 1.2; vz += dir[1] * 1.2; }
      const l = Math.hypot(vx, vy, vz) || 1, s = speed * (0.5 + R() * 0.7);
      this.part(this.glow, { x, y, z, vx: (vx / l) * s, vy: (vy / l) * s, vz: (vz / l) * s, life: 0.25 + R() * 0.35, drag: 1.5, grav: 14, s0: 0.22, s1: 0.06, a: 1, fadeOut: 0.6, c0: C(0xfff1a8), c1: C(0xff7a1a), floor: heightAt(this.map, x, z) + 0.05 });
    }
  }
  dust(x, y, z, { n = 1, size = 1.4, col = 0x9c8a6a, a = 0.35, spread = 0.8 } = {}) {
    const c = C(col);
    for (let k = 0; k < n; k++) this.part(this.soft, { x: x + (R() - 0.5) * spread, y: y + 0.2, z: z + (R() - 0.5) * spread, vx: (R() - 0.5) * 1.5, vy: 0.5 + R() * 0.8, vz: (R() - 0.5) * 1.5,
      life: 1 + R() * 0.6, drag: 1.2, s0: size * 0.6, s1: size * 2, a, fadeIn: 0.1, fadeOut: 0.3, c0: c, c1: c });
  }
  tireSmoke(x, y, z) { this.part(this.soft, { x, y: y + 0.3, z, vx: (R() - 0.5), vy: 0.6 + R() * 0.5, vz: (R() - 0.5), life: 1.4 + R() * 0.6, drag: 1, s0: 1, s1: 3.6, a: 0.32, fadeIn: 0.1, fadeOut: 0.35, c0: [0.92, 0.92, 0.92], c1: [0.85, 0.85, 0.85] }); }
  muzzle(x, y, z) { this.part(this.glow, { x, y, z, life: 0.06, s0: 0.9, s1: 0.4, a: 1, drag: 0, c0: C(0xfff3b0), c1: C(0xff9f1c) }); }
  impact(x, y, z) {
    this.dust(x, y, z, { n: 3, size: 0.7, col: 0xb8b0a0, a: 0.5, spread: 0.2 });
    this.sparks(x, y, z, 4, 5);
  }

  // Wybuch: błysk światła, kula ognia, dym, iskry, odłamki i fala uderzeniowa.
  explosion(x, y, z, big = 1) {
    const light = this.lights[this.lightK++ % this.lights.length];
    light.position.set(x, y + 2.5, z); light.intensity = 60 * big;
    this.flashes = this.flashes.filter((f) => f.light !== light); this.flashes.push({ light, t: 0, life: 0.5, i0: light.intensity });
    for (let k = 0; k < 28 * big; k++) {
      const a = R() * Math.PI * 2, e = R() * 1.2, s = 3 + R() * 7;
      this.part(this.glow, { x, y: y + 1, z, vx: Math.cos(a) * s, vy: 2 + e * 6, vz: Math.sin(a) * s, life: 0.5 + R() * 0.5, drag: 3, s0: 3.2 * big, s1: 1, a: 0.95, c0: C(0xfff0a0), c1: C(0xc2410c) });
    }
    for (let k = 0; k < 22 * big; k++) this.smoke(x, y + 1 + R() * 2, z, { dark: 0.12, size: 4.5 * big, life: 4.5, rise: 3, spread: 4, a: 0.6 });
    this.sparks(x, y + 1, z, 30 * big, 16);
    for (let k = 0; k < 16 * big; k++) { // odłamki
      const a = R() * Math.PI * 2, s = 6 + R() * 10;
      this.part(this.soft, { x, y: y + 1, z, vx: Math.cos(a) * s, vy: 6 + R() * 8, vz: Math.sin(a) * s, life: 1.6 + R(), drag: 0.3, grav: 16, s0: 0.35, s1: 0.3, a: 1, fadeOut: 0.8, c0: [0.08, 0.08, 0.08], floor: heightAt(this.map, x, z) + 0.1 });
    }
    const ring = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: 0xfff1d6, transparent: true, opacity: 0.7, depthWrite: false }));
    ring.position.set(x, heightAt(this.map, x, z) + 0.3, z); this.scene.add(ring); this.rings.push({ ring, t: 0 });
  }

  // Spalony wrak w miejscu wybuchu: ciemny model, który dymi i płonie przez chwilę.
  addWreck(obj, x, y, z, yaw, life = 28) {
    obj.traverse((o) => { if (o.isMesh) { const m = (Array.isArray(o.material) ? o.material[0] : o.material).clone(); m.color = new THREE.Color(0x1f1d1b); if (m.emissive) m.emissive.setHex(0); m.map = null; m.transparent = false; o.material = m; } });
    obj.position.set(x, y, z); obj.rotation.set(0, yaw, 0.08);
    this.scene.add(obj); this.wrecks.push({ obj, x, y, z, t: 0, life });
  }

  // Ślad opony od poprzedniego punktu (klucz = koło) do bieżącego.
  skidAt(key, x, z, on) {
    const prev = this.skidPrev.get(key);
    if (!on) { this.skidPrev.delete(key); return; }
    const y = heightAt(this.map, x, z) + 0.14;
    if (prev) {
      const dx = x - prev[0], dz = z - prev[1], len = Math.hypot(dx, dz);
      if (len < 0.35) return;
      if (len < 4) {
        this._v.set((x + prev[0]) / 2, (y + prev[2]) / 2, (z + prev[1]) / 2);
        this._q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.atan2(dx, dz));
        this._s.set(1, 1, len);
        this._m.compose(this._v, this._q, this._s);
        this.skid.setMatrixAt(this.skidN % this.SK, this._m);
        this.skidN++; this.skid.count = Math.min(this.SK, this.skidN);
        this.skid.instanceMatrix.needsUpdate = true;
      }
    }
    this.skidPrev.set(key, [x, z, y]);
  }

  update(dt) {
    this.soft.update(dt); this.glow.update(dt);
    for (let k = this.flashes.length - 1; k >= 0; k--) {
      const f = this.flashes[k]; f.t += dt; f.light.intensity = f.i0 * Math.max(0, 1 - f.t / f.life) ** 2;
      if (f.t >= f.life) { f.light.intensity = 0; this.flashes.splice(k, 1); }
    }
    for (let k = this.rings.length - 1; k >= 0; k--) {
      const r = this.rings[k]; r.t += dt; const s = 1 + r.t * 40; r.ring.scale.set(s, 1, s); r.ring.material.opacity = 0.7 * Math.max(0, 1 - r.t / 0.45);
      if (r.t >= 0.45) { this.scene.remove(r.ring); r.ring.material.dispose(); this.rings.splice(k, 1); }
    }
    for (let k = this.wrecks.length - 1; k >= 0; k--) {
      const w = this.wrecks[k]; w.t += dt;
      const u = w.t / w.life;
      if (R() < dt * (u < 0.5 ? 14 : 6)) this.smoke(w.x, w.y + 1.2, w.z, { dark: 0.1, size: 3, life: 3.5, rise: 2.4, spread: 1.6, a: 0.55 * (1 - u) });
      if (u < 0.6 && R() < dt * 20) this.fire(w.x + (R() - 0.5) * 2, w.y + 0.9, w.z + (R() - 0.5) * 2, 1.6);
      if (w.t >= w.life) { this.scene.remove(w.obj); this.wrecks.splice(k, 1); }
    }
  }

  dispose() {
    for (const o of [this.soft.obj, this.glow.obj, this.skid]) this.scene.remove(o);
    for (const w of this.wrecks) this.scene.remove(w.obj);
    for (const l of this.lights) this.scene.remove(l);
  }
}
