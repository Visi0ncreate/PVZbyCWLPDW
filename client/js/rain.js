// v36: deszcz – krople wokół kamery (jedna siatka, ruch liczy karta graficzna). RAIN.value (0..1) czytają też
// niebo, woda i mokry asfalt.
import * as THREE from 'three';
import { AMBIENT } from './daytime.js';

export const RAIN = { value: 0 };
export const DAMP = { value: 0.62 }; // v83: ulice są zawsze wilgotne po deszczu – sam wygląd, przyczepność zmienia tylko prawdziwy deszcz
export const RAIN_HORIZON = 0x4d575d; // kolor mgły i horyzontu w deszczu
const MAX = 3600, BOX = [44, 26, 44], WIND = [2.2, 1.1], FALL = 21;

const VERT = `
attribute vec3 seed; uniform vec3 uCam, uCarVel; uniform float uTime, uK; varying float vA; varying float vX;
const vec3 B = vec3(${BOX.map((v) => v.toFixed(1)).join(', ')});
void main() {
  float sp = 0.85 + 0.3 * fract(seed.x * 57.0 + seed.y * 31.0);
  vec3 vel = vec3(${WIND[0].toFixed(2)}, -${FALL.toFixed(1)}, ${WIND[1].toFixed(2)}) * sp;
  vec3 p = mod(seed * B + vel * uTime - uCam, B) - B * 0.5; // względem kamery
  vec3 rel = vel - uCarVel;                                  // w jadącym aucie krople lecą na szybę
  vec3 ax = normalize(rel); float d = length(p);
  vec3 side = normalize(cross(ax, p + vec3(1e-4)));
  float len = 0.42 + min(0.5, length(rel) * 0.008);
  vX = position.x;
  p += ax * position.y * len + side * position.x * (0.006 + d * 0.0011);
  vA = smoothstep(0.8, 2.5, d) * (1.0 - smoothstep(12.0, 21.0, d)) * uK;
  gl_Position = projectionMatrix * viewMatrix * vec4(p + uCam, 1.0);
}`;
const FRAG = `
uniform vec3 uAmb; varying float vA; varying float vX;
void main() {
  gl_FragColor = vec4(vec3(0.40, 0.45, 0.49) * uAmb, vA * 0.46 * (1.0 - abs(vX)));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Rain {
  constructor(scene) {
    const g = new THREE.InstancedBufferGeometry(), seed = new Float32Array(MAX * 3);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -0.5, 0, 1, -0.5, 0, 1, 0.5, 0, -1, 0.5, 0]), 3));
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.u = { uCam: { value: new THREE.Vector3() }, uCarVel: { value: new THREE.Vector3() }, uTime: { value: 0 }, uK: { value: 0 }, uAmb: AMBIENT };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 12; this.mesh.visible = false; this.mesh.userData.noAO = true;
    this.scene = scene; scene.add(this.mesh);
  }
  // k – siła deszczu, density – gęstość efektów z ustawień grafiki, sheltered – kamera pod dachem
  update(k, dt, cam, vx, vz, density, sheltered) {
    this.mesh.visible = k > 0 && !sheltered;
    if (!this.mesh.visible) return;
    this.u.uTime.value = (this.u.uTime.value + dt) % 3600;
    this.u.uCam.value.copy(cam); this.u.uCarVel.value.set(vx, 0, vz); this.u.uK.value = Math.min(1, k * 1.5);
    this.mesh.geometry.instanceCount = Math.round(MAX * Math.max(0.3, density) * k); // także przy wyłączonych cząsteczkach – deszcz ma być widać
  }
  dispose() { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); RAIN.value = 0; }
}
