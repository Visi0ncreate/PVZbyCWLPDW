// v42: przewracane znaki, sygnalizatory i tablice. Stojący element to instancja / kawałek wspólnej siatki (roadside.js, street.js);
// po uderzeniu chowamy go tam i pokazujemy osobny, leżący model. Które elementy leżą, mówi serwer (snapshot rb: [[numer, kierunek·100]…]).
import * as THREE from 'three';
import { roadsideOf } from '/shared/roadside.js';
import { Geo } from './geo.js';
import { itemFaces, faceQuad } from './roadside.js';

const FALL_SEC = 0.55, CONFIRM_SEC = 1.5, ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

export class Breakables {
  constructor(scene, root, map) {
    this.scene = scene; this.items = roadsideOf(map).items; this.mats = root.userData.signMats;
    this.parts = new Map(); // numer -> [{ o, k, quad }] – gdzie w siatkach świata jest ten element
    this.down = new Map();  // numer -> { obj, axis, t, sent, ok, saved }
    const put = (id, p) => { if (id < 0) return; if (!this.parts.has(id)) this.parts.set(id, []); this.parts.get(id).push(p); };
    root.traverse((o) => { o.userData.ids?.forEach((id, k) => put(id, { o, k })); o.userData.quadIds?.forEach((id, k) => put(id, { o, k, quad: true })); });
    this.first = true; this.onFall = null; // (element) => void – dźwięk i iskry, gdy przewrócił go ktoś inny
  }
  isDown(i) { return this.down.has(i); }

  // Ja uderzyłem: element upada od razu, serwer potwierdza w następnym snapshocie.
  knock(i, dir, now) { if (!this.down.has(i)) this.fall(i, dir, false).sent = now; }

  apply(list, now) {
    const live = new Set();
    for (const [i, d] of list || []) {
      live.add(i);
      const e = this.down.get(i);
      if (e) e.ok = true; else if (this.items[i]) { this.fall(i, d / 100, this.first).ok = true; if (!this.first) this.onFall?.(this.items[i]); }
    }
    for (const [i, e] of this.down) if (!live.has(i) && (e.ok || now - e.sent > CONFIRM_SEC)) this.restore(i, e);
    this.first = false;
  }

  fall(i, dir, instant) {
    const q = this.items[i], saved = [], obj = new THREE.Group(), body = new THREE.Group();
    body.rotation.y = q.yaw; obj.add(body); obj.position.set(q.x, q.y, q.z);
    for (const p of this.parts.get(i) || []) {
      if (p.quad) {
        const a = p.o.geometry.attributes.position, s = p.k * 18; saved.push([p, a.array.slice(s, s + 18)]);
        for (let v = 3; v < 18; v++) a.array[s + v] = a.array[s + v % 3]; // czworokąt zwinięty do punktu
        a.needsUpdate = true;
      } else {
        const m = new THREE.Matrix4(); p.o.getMatrixAt(p.k, m); saved.push([p, m]);
        p.o.setMatrixAt(p.k, ZERO); p.o.instanceMatrix.needsUpdate = true;
        if (!p.o.instanceColor) { const b = new THREE.Mesh(p.o.geometry, p.o.material); b.castShadow = b.receiveShadow = true; body.add(b); } // słup; soczewki (kolorowe instancje) gasną
      }
    }
    for (const [kind, ...f] of itemFaces({ ...q, x: 0, y: 0, z: 0, yaw: 0 })) { const g = new Geo(); faceQuad(g, ...f); body.add(new THREE.Mesh(g.build(), this.mats[kind])); }
    const e = { obj, body, axis: new THREE.Vector3(Math.cos(dir), 0, -Math.sin(dir)), t: instant ? 1 : 0, sent: 0, ok: false, saved, moving: true };
    this.scene.add(obj); this.down.set(i, e); this.pose(e); return e;
  }
  // Obrót wokół podstawy w stronę uderzenia; leżący słup opiera się na ziemi (lekko uniesiony), z małym odbiciem.
  pose(e) {
    const t = e.t, k = t < 0.8 ? (t / 0.8) ** 2 : 1 - Math.sin((t - 0.8) / 0.2 * Math.PI) * 0.05;
    e.obj.quaternion.setFromAxisAngle(e.axis, k * 1.5);
  }
  restore(i, e) {
    for (const [p, old] of e.saved) {
      if (p.quad) { const a = p.o.geometry.attributes.position; a.array.set(old, p.k * 18); a.needsUpdate = true; }
      else { p.o.setMatrixAt(p.k, old); p.o.instanceMatrix.needsUpdate = true; }
    }
    this.scene.remove(e.obj); e.obj.traverse((o) => { if (o.isMesh && Object.values(this.mats).includes(o.material)) o.geometry.dispose(); }); // geometria słupów jest wspólna
    this.down.delete(i);
  }
  update(dt, cam, range) {
    for (const e of this.down.values()) {
      e.obj.visible = Math.hypot(e.obj.position.x - cam.x, e.obj.position.z - cam.z) < range;
      if (e.moving) { e.t = Math.min(1, e.t + dt / FALL_SEC); this.pose(e); e.moving = e.t < 1; }
    }
  }
}
