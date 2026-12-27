// Widok z pierwszej osoby (ustawienie „Widok” w zakładce „Gra”): kamera w oczach własnej postaci, tylko pieszo.
// Widać prawdziwe ciało i broń z modelu, bez głowy (byłaby od środka); cień i inni gracze widzą postać w całości.
import * as THREE from 'three';
import { blocksCamera, rayBox } from './cameraArm.js';
import { EYE } from './gait.js';

export const PITCH = { third: [-0.6, 1.2], first: [-1.35, 1.35] }; // jak wysoko i nisko można spojrzeć
const EYE_UP = EYE.y, EYE_FWD = EYE.z, WALL = 0.13, LOW = 0.35, SIDE = 0.12; // oczy względem stawu głowy; zapas od ściany; najniżej nad stopami; ile boku zostaje z kołysania
const SWITCH = 0.22; // sekundy przejścia między widokami

// Czy teraz patrzymy oczami postaci. W pojazdach, przy wsiadaniu i wysiadaniu, w locie, w tańcu i po powaleniu zostaje trzecia osoba.
export function seesFirst(view, { st, vehicle, board, alight, tumble, bail, glide, dance }) {
  return view === 'first' && (st === 'alive' || st === 'jailed') && !vehicle && !board && !alight && !tumble && !bail && !glide && !dance;
}

// Płynne położenie głowy względem stóp w układzie postaci: { y, f (do przodu), s (w bok) }. bob = false – bez kołysania przy chodzeniu.
export function followHead(h, to, bob, dt) {
  if (!h) return { ...to, s: to.s * SIDE };
  const big = Math.abs(to.y - h.y) > 0.12, k = (r) => 1 - Math.exp(-r * dt); // kucnięcie, przewrót – od razu; krok – zależnie od ustawienia
  h.y += (to.y - h.y) * k(big ? 14 : bob ? 11 : 2.5); h.f += (to.f - h.f) * k(bob ? 9 : 4); h.s += (to.s * (bob ? SIDE * 3 : 0) - h.s) * k(8);
  return h;
}

// Ile można wysunąć oczy od osi postaci, żeby nie przejść przez ścianę.
export function eyeRoom(boxes, o, d, len) {
  let t = len; for (const c of boxes) if (blocksCamera(c)) t = Math.min(t, rayBox(o, d, c, WALL));
  return Math.max(0, t);
}

const _h = new THREE.Vector3(), _d = new THREE.Vector3();
export class FirstPerson {
  constructor() { this.k = 0; this.head = null; this.hide = { value: 0 }; this.obj = null; }
  step(on, dt) { this.k = Math.max(0, Math.min(1, this.k + (on ? dt : -dt) / SWITCH)); if (!this.k) this.head = null; return this.k * this.k * (3 - 2 * this.k); }

  // Punkt oczu w świecie. obj – własna postać (po animacji), yaw i pitch – kierunek patrzenia, boxes(a, b) – ściany w pobliżu.
  eye(out, obj, yaw, pitch, bob, dt, boxes) {
    const bone = this.bone(obj), o = obj.position; if (!bone) return out.set(o.x, o.y + 1.65, o.z);
    bone.getWorldPosition(_h).sub(o);
    const r = obj.rotation.y, s = Math.sin(r), c = Math.cos(r), h = this.head = followHead(this.head, { y: _h.y, f: _h.x * s + _h.z * c, s: _h.x * c - _h.z * s }, bob, dt);
    const cp = Math.cos(pitch), sp = Math.sin(pitch), fwd = EYE_FWD * cp + EYE_UP * sp;
    _d.set(h.f * s + h.s * c + Math.sin(yaw) * fwd, 0, h.f * c - h.s * s + Math.cos(yaw) * fwd);
    const y = Math.max(LOW, h.y + EYE_UP * cp - EYE_FWD * sp), len = _d.length();
    out.set(o.x, o.y + y, o.z); if (len < 1e-4) return out;
    _d.divideScalar(len); const far = { x: o.x + _d.x * (len + WALL), z: o.z + _d.z * (len + WALL) };
    return out.addScaledVector(_d, eyeRoom(boxes(out, far), [out.x, out.y, out.z], [_d.x, 0, _d.z], len));
  }

  bone(obj) { if (this.obj !== obj) { this.obj = obj; this.headBone = obj.userData.model?.getObjectByName('Head') || null; this.mask(obj); } return this.headBone; }

  // Własna postać dostaje kopię materiału, która pomija głowę i szyję. Mapa cieni używa innego materiału, więc cień ma głowę.
  mask(obj) {
    const done = new Map(), hide = this.hide;
    obj.userData.model?.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      const ids = ['Head', 'Neck'].map((n) => o.skeleton.bones.findIndex((b) => b.name === n)), src = o.material, own = done.get(src) || src.clone();
      if (!done.has(src)) {
        done.set(src, own); own.alphaToCoverage = src.alphaToCoverage;
        own.onBeforeCompile = (sh, r) => {
          src.onBeforeCompile(sh, r); sh.uniforms.uNoHead = hide;
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vHead;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvHead = dot(skinWeight, vec4(equal(skinIndex, vec4(${ids[0]}.0))) + vec4(equal(skinIndex, vec4(${ids[1]}.0))));`);
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHead;\nuniform float uNoHead;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (uNoHead > 0.5 && vHead > 0.3) discard;');
        };
        own.customProgramCacheKey = () => 'noHead' + ids + src.customProgramCacheKey();
      }
      o.material = own;
    });
  }
  // głowa znika, dopóki kamera jest tuż przy niej (także w trakcie przejścia między widokami)
  hideHead(cam) { this.hide.value = this.k > 0 && this.headBone && this.headBone.getWorldPosition(_h).distanceTo(cam) < 0.6 ? 1 : 0; }
}
