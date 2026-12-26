// v83: życie ponurej wyspy – kruki krążące nad miastami i siedzące na latarniach (zrywają się, gdy ktoś podejdzie) oraz zeschłe
// liście niesione wiatrem przy ziemi. Tylko wygląd: jedna siatka instancji na kruki i jedna na liście.
import * as THREE from 'three';
import { RAIN } from './rain.js';
import { AMBIENT } from './daytime.js';

const WIND = [2.2, 1.1], LEAVES = 150, BOX = [40, 7, 40];
const H = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

// Kruk patrzy w +Z: tułów, głowa z dziobem, ogon i dwa skrzydła z dwóch części; atrybut wing mówi, jak mocno wierzchołek macha
function crowGeometry() {
  const p = [], w = [], tri = (...v) => { for (const [x, y, z, k = 0] of v) { p.push(x, y, z); w.push(k); } };
  const B = [[0, 0.09, 0], [0.07, 0, 0.02], [0, -0.07, 0], [-0.07, 0, 0.02]], N = [0, 0.05, 0.20], T = [0, 0.02, -0.20];
  for (let i = 0; i < 4; i++) { const a = B[i], b = B[(i + 1) % 4]; tri(a, b, N); tri(b, a, T); }
  const Hd = [[0, 0.13, 0.24], [0.045, 0.07, 0.24], [0, 0.03, 0.24], [-0.045, 0.07, 0.24]]; for (let i = 0; i < 4; i++) { const a = Hd[i], b = Hd[(i + 1) % 4]; tri(a, b, [0, 0.06, 0.40]); tri(b, a, [0, 0.04, 0.12]); }
  tri([0.02, 0.02, -0.17], [0.09, 0.01, -0.38], [-0.09, 0.01, -0.38]);
  for (const s of [-1, 1]) {
    tri([s * 0.05, 0.04, 0.12], [s * 0.30, 0.04, 0.15, 0.5], [s * 0.05, 0.03, -0.12]); tri([s * 0.30, 0.04, 0.15, 0.5], [s * 0.32, 0.03, -0.13, 0.5], [s * 0.05, 0.03, -0.12]);
    tri([s * 0.30, 0.04, 0.15, 0.5], [s * 0.66, 0.03, 0.0, 1], [s * 0.32, 0.03, -0.13, 0.5]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('wing', new THREE.Float32BufferAttribute(w, 1)); g.computeVertexNormals(); return g;
}
const LEAF_VERT = `
attribute vec4 seed; uniform vec3 uCam; uniform float uTime, uGround; varying vec3 vL; varying float vA;
const vec3 B = vec3(${BOX.map((v) => v.toFixed(1)).join(', ')});
void main() {
  float sp = 0.7 + 0.8 * seed.w, t = uTime * sp;
  vec3 q = vec3(seed.x * B.x + t * ${WIND[0].toFixed(1)} * 1.6, 0.0, seed.z * B.z + t * ${WIND[1].toFixed(1)} * 1.6);
  vec3 p = vec3(mod(q.x - uCam.x, B.x) - B.x * 0.5, 0.0, mod(q.z - uCam.z, B.z) - B.z * 0.5);
  float gust = 0.5 + 0.5 * sin(uTime * 0.35 + seed.y * 6.283 + p.x * 0.05);
  p.y = uGround - uCam.y + 0.08 + seed.y * seed.y * B.y * gust + 0.25 * sin(t * 2.1 + seed.x * 40.0) * gust;
  float a = t * 3.1 + seed.x * 50.0, b = t * 2.3 + seed.z * 50.0; // koziołkowanie
  vec3 u = vec3(cos(a), sin(a) * sin(b), sin(a) * cos(b)), v = vec3(0.0, cos(b), -sin(b)); float s = 0.03 + 0.035 * seed.w;
  p += u * position.x * s + v * position.y * s * 1.1;
  vL = mix(vec3(0.115, 0.050, 0.018), vec3(0.150, 0.105, 0.035), fract(seed.x * 17.0)); float d = length(p); vA = smoothstep(1.2, 3.0, d) * (1.0 - smoothstep(14.0, 20.0, d));
  gl_Position = projectionMatrix * viewMatrix * vec4(p + uCam, 1.0);
}`;
const LEAF_FRAG = `
uniform vec3 uAmb;
varying vec3 vL; varying float vA;
void main() { gl_FragColor = vec4(vL * uAmb, vA); #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`.replace('; #include', ';\n  #include');

export class GloomLife {
  constructor(scene, map, lamps) {
    this.scene = scene; const crows = this.crows = [];
    // stada nad śródmieściami, farmą i lasem
    const spots = [...map.towns.map((t) => [t.x, t.plateau + 46, t.z, 60]), [map.farms[0].x, 34, map.farms[0].z, 48], [map.pois.camp.x, 36, map.pois.camp.z, 42], [map.pois.lighthouse.x, 40, map.pois.lighthouse.z, 40]];
    spots.forEach(([x, y, z, r], f) => { for (let i = 0; i < 11; i++) { const k = f * 40 + i; crows.push({ fly: true, x, y: y + (H(k, 1) - 0.5) * 18, z, r: r * (0.45 + 0.75 * H(k, 2)), w: (0.10 + 0.09 * H(k, 3)) * (H(f, 9) < 0.5 ? -1 : 1), a: H(f, 4) * 6.28 + H(k, 5) * 2.4, ph: H(k, 6) * 6.28 }); } });
    // co dziewiąta latarnia ma kruka
    lamps.forEach((l, k) => { if (l.glow > 2.5 && l.id >= 0 && H(k, 7) < 0.11) crows.push({ fly: false, x: l.x, y: l.y + 0.29, z: l.z, yaw: H(k, 8) * 6.28, ph: H(k, 6) * 6.28, up: 0, gone: false }); });
    const g = crowGeometry(), flap = new THREE.InstancedBufferAttribute(new Float32Array(crows.length), 1).setUsage(THREE.DynamicDrawUsage); g.setAttribute('flap', flap); this.flap = flap;
    const m = new THREE.MeshLambertMaterial({ color: 0x0e0f12, side: THREE.DoubleSide, flatShading: true });
    m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float wing, flap;').replace('#include <begin_vertex>', '#include <begin_vertex>\nif (flap > 90.0) transformed.x *= 1.0 - wing * 1.25; else transformed.y += wing * flap;'); }; // > 90: skrzydła złożone
    m.customProgramCacheKey = () => 'kruk';
    this.mesh = new THREE.InstancedMesh(g, m, crows.length); this.mesh.frustumCulled = false; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(this.mesh);
    this.o = new THREE.Object3D();
    const lg = new THREE.InstancedBufferGeometry(), seed = new Float32Array(LEAVES * 4); for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    lg.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 0, -0.6, 0, 1, 0, 0, 0, 0.6, 0], 3)); lg.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4)); lg.setIndex([0, 1, 2, 0, 2, 3]);
    this.u = { uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uGround: { value: 0 }, uAmb: AMBIENT };
    this.leaves = new THREE.Mesh(lg, new THREE.ShaderMaterial({ vertexShader: LEAF_VERT, fragmentShader: LEAF_FRAG, uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    this.leaves.frustumCulled = false; this.leaves.renderOrder = 8; this.leaves.userData.noAO = true; scene.add(this.leaves);
  }
  // me – postać gracza; density – gęstość efektów z ustawień; roof – kamera pod dachem
  update(dt, t, cam, me, density, roof) {
    const o = this.o, F = this.flap.array; let n = 0;
    for (const c of this.crows) {
      const d = Math.hypot(c.x - cam.x, c.z - cam.z);
      if (c.fly) {
        if (d > 650) continue; const a = c.a + t * c.w, dir = Math.sign(c.w);
        o.position.set(c.x + Math.cos(a) * c.r, c.y + Math.sin(t * 0.4 + c.ph) * 3, c.z + Math.sin(a) * c.r); o.rotation.set(0, dir > 0 ? -a : Math.PI - a, -dir * 0.35);
        F[n] = Math.sin(t * 0.7 + c.ph) > 0.2 ? 0.10 : Math.sin(t * 9 + c.ph) * 0.34; o.scale.setScalar(1.9); // szybuje i co chwilę macha
      } else {
        if (c.gone && d > 90) { c.gone = false; c.up = 0; }
        if (d > 130 || c.gone) continue;
        if (!c.up && Math.hypot(c.x - me.x, c.z - me.z) < 11 && (me.speed > 2.5 || Math.hypot(c.x - me.x, c.z - me.z) < 5)) c.up = 0.01;
        if (c.up) { c.up += dt; if (c.up > 5) { c.gone = true; continue; } }
        const k = c.up; o.position.set(c.x + Math.sin(c.yaw) * k * k * 1.6, c.y + k * 2.4, c.z + Math.cos(c.yaw) * k * k * 1.6);
        o.rotation.set(k ? -0.35 : -0.25, c.yaw + (k ? 0 : Math.sin(t * 0.3 + c.ph) > 0.86 ? 0.7 : 0), 0); F[n] = k ? Math.sin(k * 26) * 0.4 : 100; o.scale.setScalar(1.05);
      }
      o.updateMatrix(); this.mesh.setMatrixAt(n++, o.matrix);
    }
    this.mesh.count = n; this.mesh.visible = n > 0; this.mesh.instanceMatrix.needsUpdate = true; this.flap.needsUpdate = true;
    const L = this.leaves; L.visible = density > 0 && !roof && cam.y - me.y < 14; if (!L.visible) return;
    this.u.uTime.value = t % 3600; this.u.uCam.value.copy(cam); this.u.uGround.value = me.y; L.geometry.instanceCount = Math.round(LEAVES * density * (1 - 0.6 * RAIN.value));
  }
}
