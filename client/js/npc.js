// NPC – tylko RYSOWANIE. Ruch przechodniów i cywilnych aut liczy serwer (shared/npcsim.js),
// dzięki czemu wszyscy gracze widzą tych samych NPC w tych samych miejscach.
// Klient wygładza ruch między snapshotami i animuje tylko obiekty blisko kamery.
import * as THREE from 'three';
import { heightAt } from '/shared/map.js';
import { PED } from '/shared/npcsim.js';
import { buildCharacter, setCharacterWeapon, animateCharacter, buildVehicle, animateVehicle, blobShadow } from './models.js';
import { wrapAngle } from '/shared/geom.js';

const CIV_BODIES = ['hatch', 'hatch', 'sedan', 'sedan', 'suv', 'van', 'coupe'];
const CIV_PAINTS = [0xb91c1c, 0x1d4ed8, 0xe5e7eb, 0x111827, 0x6b7280, 0x065f46, 0xf59e0b, 0x7c2d12, 0x0e7490, 0xd4d4d8, 0x4c1d95];
const PED_VIS = 170, CAR_VIS = 480;
// odstęp między aktualizacjami animacji wg odległości od kamery (z bliska co klatkę)
const animStep = (d) => (d < 30 ? 0 : d < 70 ? 1 / 30 : d < 120 ? 1 / 15 : 1 / 8);

export class Npcs {
  constructor(scene, map) {
    this.scene = scene; this.map = map;
    this.peds = new Map(); this.cars = new Map();
    this.pedVis = PED_VIS; this.carVis = CAR_VIS; // zasięg rysowania (preset grafiki)
    this._cars = []; this._peds = []; // tablice wielokrotnego użytku (bez alokacji co klatkę)
    this.onPedDown = null; // (ped) => void – dźwięk / efekt przy upadku
  }

  ped(i) {
    let p = this.peds.get(i);
    if (!p) {
      const obj = buildCharacter('civ', { seed: 1000 + i * 7919 });
      setCharacterWeapon(obj, null);
      obj.add(blobShadow(0.9, 0.9));
      obj.visible = false;
      this.scene.add(obj);
      p = { i, obj, x: 0, y: 0, z: 0, yaw: 0, tx: 0, ty: 0, tz: 0, tyaw: 0, st: 0, seen: -1, downAt: -9, localDown: 0, fresh: true };
      this.peds.set(i, p);
    }
    return p;
  }

  car(i) {
    let c = this.cars.get(i);
    if (!c) {
      const def = { id: 'civ' + i, team: 'civ', kind: 'car', body: CIV_BODIES[(i * 7 + 3) % CIV_BODIES.length], paint: CIV_PAINTS[(i * 5 + 1) % CIV_PAINTS.length] };
      const obj = buildVehicle(def);
      obj.visible = false;
      this.scene.add(obj);
      c = { i, def, obj, x: 0, y: 0, z: 0, yaw: 0, tx: 0, tz: 0, tyaw: 0, speed: 0, flags: 0, pitch: 0, seen: -1, fresh: true };
      this.cars.set(i, c);
    }
    return c;
  }

  // Dane ze snapshotu serwera: n = { p: [i, x*10, y*10, z*10, yaw*100, stan, ...], c: [i, x*10, z*10, yaw*100, v*10, flagi, ...] }
  apply(n, now) {
    if (!n) return;
    const P = n.p || [], C = n.c || [];
    for (let k = 0; k + 5 < P.length; k += 6) {
      const p = this.ped(P[k]);
      const gone = p.seen < now - 1;
      p.tx = P[k + 1] / 10; p.ty = P[k + 2] / 10; p.tz = P[k + 3] / 10; p.tyaw = P[k + 4] / 100;
      const st = P[k + 5];
      if (st === PED.DOWN && p.st !== PED.DOWN && !gone) { p.downAt = now; this.onPedDown?.(p); }
      p.st = st;
      if (gone || p.fresh) { p.x = p.tx; p.y = p.ty; p.z = p.tz; p.yaw = p.tyaw; p.fresh = false; }
      p.seen = now;
    }
    for (let k = 0; k + 5 < C.length; k += 6) {
      const c = this.car(C[k]);
      const gone = c.seen < now - 1;
      c.tx = C[k + 1] / 10; c.tz = C[k + 2] / 10; c.tyaw = C[k + 3] / 100; c.speed = C[k + 4] / 10; c.flags = C[k + 5];
      if (gone || c.fresh) { c.x = c.tx; c.z = c.tz; c.yaw = c.tyaw; c.fresh = false; }
      c.seen = now;
    }
  }

  setRange(ped, car) { this.pedVis = ped; this.carVis = car; }

  // Lokalna przepowiednia: przechodzień potrącony przeze mnie upada od razu (serwer potwierdzi).
  knockLocal(p, now) { p.localDown = now + 1.2; p.downAt = now; }

  update(dt, cam, now) {
    const a = 1 - Math.exp(-dt * 10);
    for (const p of this.peds.values()) {
      const live = p.seen > now - 0.6;
      p.x += (p.tx - p.x) * a; p.y += (p.ty - p.y) * a; p.z += (p.tz - p.z) * a;
      const down = p.st === PED.DOWN || p.localDown > now;
      if (!down) p.yaw += wrapAngle(p.tyaw - p.yaw) * a;
      const d = Math.hypot(p.x - cam.x, p.z - cam.z);
      const near = live && d < this.pedVis;
      p.obj.visible = near;
      if (!near) { p.acc = 0; continue; } // bardzo daleko: bez animacji i bez rysowania
      // krótki "lot" po potrąceniu
      const fl = now - p.downAt, hop = down && fl < 0.55 ? Math.sin((fl / 0.55) * Math.PI) * 0.9 : 0;
      p.obj.position.set(p.x, p.y + hop, p.z);
      p.obj.rotation.y = p.yaw;
      const speed = down ? 0 : p.st === PED.RUN ? 4.6 : p.st === PED.WALK ? 1.4 : 0;
      p.acc = (p.acc || 0) + dt;
      if (p.acc < animStep(d)) continue; // dalej od kamery animacja rzadziej
      animateCharacter(p.obj, p.acc, { speed, recoil: 0, reload: -1, melee: 0, downed: down, seated: false, wave: p.st === PED.WAVE, noAim: true });
      p.acc = 0;
    }
    for (const c of this.cars.values()) {
      const live = c.seen > now - 0.6;
      c.x += (c.tx - c.x) * a; c.z += (c.tz - c.z) * a; c.yaw += wrapAngle(c.tyaw - c.yaw) * a;
      const d = Math.hypot(c.x - cam.x, c.z - cam.z);
      const near = live && d < this.carVis;
      c.obj.visible = near;
      if (!near) { c.acc = 0; continue; }
      const y = heightAt(this.map, c.x, c.z);
      c.y = y + 0.12;
      c.acc = (c.acc || 0) + dt;
      c.obj.position.set(c.x, c.y, c.z); c.obj.rotation.y = c.yaw;
      if (c.acc < animStep(d)) continue;
      const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
      const yAhead = heightAt(this.map, c.x + fx * 2, c.z + fz * 2);
      c.pitch += (-Math.atan2(yAhead - y, 2) - c.pitch) * Math.min(1, c.acc * 6);
      animateVehicle(c.obj, c.def, c.acc, now, { speed: c.speed, alt: 0, pitch: c.pitch, roll: 0, driven: true });
      c.acc = 0;
    }
  }

  liveCars(now) { const out = this._cars; out.length = 0; for (const c of this.cars.values()) if (c.seen > now - 0.6) out.push(c); return out; }
  livePeds(now) { const out = this._peds; out.length = 0; for (const p of this.peds.values()) if (p.seen > now - 0.6) out.push(p); return out; }

  dispose() {
    // geometrie/materiały zwalnia GameClient.dispose (cała scena)
    for (const p of this.peds.values()) this.scene.remove(p.obj);
    for (const c of this.cars.values()) this.scene.remove(c.obj);
  }
}
