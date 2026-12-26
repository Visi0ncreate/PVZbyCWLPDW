// v42: przewracane znaki, sygnalizatory i tablice; v66: też latarnie, ławki, kosze, hydranty, przęsła płotów. Stojący element to instancja / kawałek wspólnej siatki (roadside.js, street.js);
// po uderzeniu chowamy go tam i pokazujemy osobny, leżący model. Które elementy leżą, mówi serwer (snapshot rb: [[numer, kierunek·100, prędkość]…]).
import * as THREE from 'three';
import { smashOf, flyTo } from '/shared/smash.js';
import { heightAt } from '/shared/map.js';
import { Geo } from './geo.js';
import { itemFaces, faceQuad } from './roadside.js';

const FALL_SEC = 0.55, CONFIRM_SEC = 1.5, ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

export class Breakables {
  constructor(scene, root, map) {
    this.scene = scene; this.map = map; const S = smashOf(map); this.items = S.items; this.nSigns = S.base; this.mats = root.userData.signMats;
    this.parts = new Map(); // numer -> [{ o, k, quad }] – gdzie w siatkach świata jest ten element
    this.down = new Map();  // numer -> { obj, axis, t, sent, ok, saved }
    const put = (id, p) => { if (id < 0) return; if (!this.parts.has(id)) this.parts.set(id, []); this.parts.get(id).push(p); };
    root.traverse((o) => { o.userData.ids?.forEach((id, k) => put(id, { o, k })); o.userData.quadIds?.forEach((id, k) => put(id, { o, k, quad: true })); });
    this.first = true; this.onLamp = null; this.onFall = null; // (element) => void – dźwięk i iskry, gdy przewrócił go ktoś inny
  }
  isDown(i) { return this.down.has(i); }

  // Ja uderzyłem: element upada od razu, serwer potwierdza w następnym snapshocie.
  knock(i, dir, now, v = 0) { if (!this.down.has(i)) this.fall(i, dir, false, v).sent = now; }

  apply(list, now) {
    const live = new Set();
    for (const [i, d, v] of list || []) {
      live.add(i);
      const e = this.down.get(i);
      if (e) e.ok = true; else if (this.items[i]) { this.fall(i, d / 100, this.first, v).ok = true; if (!this.first) this.onFall?.(this.items[i]); }
    }
    for (const [i, e] of this.down) if (!live.has(i) && (e.ok || now - e.sent > CONFIRM_SEC)) this.restore(i, e);
    this.first = false;
  }

  fall(i, dir, instant, v = 0) {
    const q = this.items[i], saved = [], obj = new THREE.Group(), body = new THREE.Group();
    body.rotation.y = q.yaw; obj.add(body); obj.position.set(q.x, q.y, q.z); body.position.set((q.ox ?? q.x) - q.x, 0, (q.oz ?? q.z) - q.z);
    for (const p of this.parts.get(i) || []) {
      if (p.quad) {
        const a = p.o.geometry.attributes.position, s = p.k * 18; saved.push([p, a.array.slice(s, s + 18)]);
        if (q.panel != null) this.copyQuad(body, p, q, s); // przęsło: te same czworokąty we własnej siatce
        for (let v = 3; v < 18; v++) a.array[s + v] = a.array[s + v % 3]; // czworokąt zwinięty do punktu
        a.addUpdateRange(s, 18); a.needsUpdate = true;
      } else {
        const m = new THREE.Matrix4(); p.o.getMatrixAt(p.k, m); saved.push([p, m]);
        p.o.setMatrixAt(p.k, ZERO); p.o.instanceMatrix.needsUpdate = true;
        if (!p.o.instanceColor) { const b = new THREE.Mesh(p.o.geometry, p.o.material); b.castShadow = b.receiveShadow = true; body.add(b); } // słup; soczewki (kolorowe instancje) gasną
      }
    }
    if (q.panel != null) { body.rotation.y = 0; const G = body.children.find((o) => o.userData.geo?.p.length === 18)?.userData.geo, up = G ? Math.min(G.p[1], G.p[4], G.p[7]) : 0; body.position.y = -up; obj.position.y += up + 0.05; /* trawnik leży wyżej niż kolizja */ for (const m of body.children) if (m.userData.geo) { m.geometry = m.userData.geo.build(); m.userData.own = true; } }
    else if (i < this.nSigns) for (const [kind, ...f] of itemFaces({ ...q, x: 0, y: 0, z: 0, yaw: 0 })) { const g = new Geo(); faceQuad(g, ...f); body.add(new THREE.Mesh(g.build(), this.mats[kind])); }
    const e = { obj, body, axis: new THREE.Vector3(Math.cos(dir), 0, -Math.sin(dir)), t: instant ? 1 : 0, sent: 0, ok: false, saved, moving: true, q, y0: q.y };
    if (q.fly) { // v66: lekka rzecz odlatuje, koziołkuje i leży tam, gdzie u wszystkich
      const f = flyTo(this.map, q, dir, v); e.fly = { ...f, x0: q.x, z0: q.z, y1: heightAt(this.map, f.x, f.z) + (q.y - heightAt(this.map, q.x, q.z)), up: Math.min(2.6, 0.3 + v * 0.07), sec: Math.min(1.3, 0.55 + v * 0.02), turns: v > 9 ? 1 : 0 };
    }
    this.scene.add(obj); this.down.set(i, e); this.pose(e); this.onLamp?.(i, false); return e;
  }
  copyQuad(body, p, q, s) {
    let m = body.children.find((o) => o.material === p.o.material);
    if (!m) { m = new THREE.Mesh(new THREE.BufferGeometry(), p.o.material); m.castShadow = m.receiveShadow = true; m.userData.geo = new Geo(); body.add(m); }
    const G = m.userData.geo, A = p.o.geometry.attributes, k = s / 3;
    for (let i = k; i < k + 6; i++) { G.p.push(A.position.array[i * 3] - q.x, A.position.array[i * 3 + 1] - q.y, A.position.array[i * 3 + 2] - q.z); G.n.push(A.normal.getX(i), A.normal.getY(i), A.normal.getZ(i)); G.uv.push(A.uv.getX(i), A.uv.getY(i)); G.c.push(A.color.getX(i), A.color.getY(i), A.color.getZ(i)); }
  }
  // Obrót wokół podstawy w stronę uderzenia; leżący słup opiera się na ziemi (lekko uniesiony), z małym odbiciem.
  pose(e) {
    if (e.fly) {
      const f = e.fly, t = e.t, u = 1 - (1 - t) ** 1.6, hop = t < 0.62 ? 4 * (t / 0.62) * (1 - t / 0.62) : 0.18 * 4 * ((t - 0.62) / 0.38) * (1 - (t - 0.62) / 0.38);
      e.obj.position.set(f.x0 + (f.x - f.x0) * u, e.y0 + (f.y1 - e.y0) * u + hop * f.up + Math.min(1, t * 3) * 0.18, f.z0 + (f.z - f.z0) * u);
      e.obj.quaternion.setFromAxisAngle(e.axis, u * (Math.PI / 2 + f.turns * Math.PI * 2)); return;
    }
    const t = e.t, k = t < 0.8 ? (t / 0.8) ** 2 : 1 - Math.sin((t - 0.8) / 0.2 * Math.PI) * 0.05;
    e.obj.quaternion.setFromAxisAngle(e.axis, k * 1.5);
  }
  restore(i, e) {
    for (const [p, old] of e.saved) {
      if (p.quad) { const a = p.o.geometry.attributes.position; a.array.set(old, p.k * 18); a.addUpdateRange(p.k * 18, 18); a.needsUpdate = true; }
      else { p.o.setMatrixAt(p.k, old); p.o.instanceMatrix.needsUpdate = true; }
    }
    this.scene.remove(e.obj); e.obj.traverse((o) => { if (o.isMesh && (o.userData.own || Object.values(this.mats).includes(o.material))) o.geometry.dispose(); }); // geometria słupów jest wspólna
    this.down.delete(i); this.onLamp?.(i, true); // v83: latarnia znów świeci
  }
  update(dt, cam, range) {
    for (const e of this.down.values()) {
      e.obj.visible = Math.hypot(e.obj.position.x - cam.x, e.obj.position.z - cam.z) < range;
      if (e.moving) { e.t = Math.min(1, e.t + dt / (e.fly ? e.fly.sec : FALL_SEC)); this.pose(e); e.moving = e.t < 1; }
    }
  }
}
