// NPC (tylko kosmetyka po stronie klienta – serwer o nich nie wie, nie wpływają na wynik):
//  • przechodnie chodzą po chodnikach wokół kwartałów, uciekają po strzałach, przewracają się potrąceni,
//  • ruch uliczny: cywilne auta jeżdżą szosami prawym pasem, hamują przed przeszkodami.
// Animowane są tylko obiekty blisko kamery, reszta jest ukryta (oszczędność wydajności).
import * as THREE from 'three';
import { heightAt } from '/shared/map.js';
import { buildCharacter, setCharacterWeapon, animateCharacter, buildVehicle, animateVehicle, blobShadow } from './models.js';
import { wrapAngle } from '/shared/geom.js';

const CIV_BODIES = ['hatch', 'hatch', 'sedan', 'sedan', 'suv', 'van', 'coupe'];
const CIV_PAINTS = [0xb91c1c, 0x1d4ed8, 0xe5e7eb, 0x111827, 0x6b7280, 0x065f46, 0xf59e0b, 0x7c2d12, 0x0e7490, 0xd4d4d8, 0x4c1d95];
const PED_VIS = 170, CAR_VIS = 480;

function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class Npcs {
  constructor(scene, map, { pedestrians = 70, cars = 16 } = {}) {
    this.scene = scene; this.map = map;
    this.rand = mulberry(map.seed * 7 + 3);
    this.peds = []; this.cars = [];
    this.initPeds(pedestrians);
    this.initCars(cars);
  }

  // ------------------------------------------------------------ przechodnie
  initPeds(n) {
    const S = this.map.sidewalks;
    if (!S.length) return;
    for (let i = 0; i < n; i++) {
      const s = S[Math.floor(this.rand() * S.length)];
      const inset = 1.4;
      const rect = { x0: s.x0 + inset, x1: s.x1 - inset, z0: s.z0 + inset, z1: s.z1 - inset, y: s.y + 0.17 };
      const per = 2 * (rect.x1 - rect.x0 + rect.z1 - rect.z0);
      const obj = buildCharacter('civ', { seed: 1000 + i * 7919 });
      setCharacterWeapon(obj, null);
      obj.add(blobShadow(0.9, 0.9));
      obj.visible = false;
      this.scene.add(obj);
      this.peds.push({ obj, rect, per, d: this.rand() * per, dir: this.rand() < 0.5 ? 1 : -1, speed: 1.15 + this.rand() * 0.5,
        pauseUntil: 0, fleeUntil: 0, fallUntil: 0, x: 0, z: 0, yaw: 0, wave: 0 });
    }
  }
  pedPos(p) {
    const r = p.rect, w = r.x1 - r.x0, h = r.z1 - r.z0;
    let d = ((p.d % p.per) + p.per) % p.per;
    if (d < w) return [r.x0 + d, r.z0, 1, 0]; d -= w;
    if (d < h) return [r.x1, r.z0 + d, 0, 1]; d -= h;
    if (d < w) return [r.x1 - d, r.z1, -1, 0]; d -= w;
    return [r.x0, r.z1 - d, 0, -1];
  }

  // strzał / wybuch w pobliżu: przechodnie uciekają
  panic(x, z, radius = 70) {
    const now = performance.now() / 1000;
    for (const p of this.peds) {
      if (Math.hypot(p.x - x, p.z - z) > radius) continue;
      p.fleeUntil = now + 7 + this.rand() * 4;
      // uciekaj w tę stronę obwodu, która oddala od zagrożenia
      const [, , dx, dz] = this.pedPos(p);
      p.dir = dx * (p.x - x) + dz * (p.z - z) >= 0 ? 1 : -1;
    }
  }

  // ------------------------------------------------------------ ruch uliczny
  initCars(n) {
    const roads = this.map.roads.filter((r) => r.kind === 'highway');
    if (!roads.length) return;
    this.hw = roads;
    for (let i = 0; i < n; i++) {
      const r = roads[i % roads.length];
      const body = CIV_BODIES[Math.floor(this.rand() * CIV_BODIES.length)];
      const def = { id: 'civ' + i, team: 'civ', kind: 'car', body, paint: CIV_PAINTS[Math.floor(this.rand() * CIV_PAINTS.length)] };
      const obj = buildVehicle(def);
      obj.visible = false;
      this.scene.add(obj);
      this.cars.push({ obj, def, road: r, fwd: this.rand() < 0.5, t: this.rand(), cruise: 13 + this.rand() * 7, speed: 10, x: 0, y: 0, z: 0, yaw: 0, waitUntil: 0, pitch: 0 });
    }
  }
  nextRoad(c) {
    const node = c.fwd ? c.road.to : c.road.from;
    const opts = this.hw.filter((r) => r !== c.road && (r.from === node || r.to === node));
    const r = opts.length ? opts[Math.floor(this.rand() * opts.length)] : c.road;
    c.fwd = r === c.road ? !c.fwd : r.from === node;
    c.road = r; c.t = 0;
  }
  carPose(c) {
    const r = c.road;
    const ax = c.fwd ? r.ax : r.bx, az = c.fwd ? r.az : r.bz, bx = c.fwd ? r.bx : r.ax, bz = c.fwd ? r.bz : r.az;
    const len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
    const lane = r.w / 4; // prawy pas
    const x = ax + dx * c.t * len - dz * lane, z = az + dz * c.t * len + dx * lane;
    return { x, z, yaw: Math.atan2(dx, dz), len };
  }

  // obstacles: [{x,z,r}] – gracze i pojazdy graczy (auta NPC przed nimi hamują)
  update(dt, cam, obstacles, myCar) {
    const now = performance.now() / 1000;
    const cx = cam.x, cz = cam.z;
    // --- przechodnie
    for (const p of this.peds) {
      const near = Math.hypot(p.x - cx, p.z - cz) < PED_VIS || p.x === 0;
      let speed = 0;
      if (p.fallUntil > now) speed = 0;
      else if (p.fleeUntil > now) speed = 4.6;
      else if (p.pauseUntil > now) speed = 0;
      else {
        speed = p.speed;
        if (this.rand() < dt * 0.025) { p.pauseUntil = now + 2 + this.rand() * 5; p.wave = this.rand() < 0.25 ? p.pauseUntil : 0; }
        if (this.rand() < dt * 0.01) p.dir = -p.dir;
      }
      p.d += speed * p.dir * dt;
      const [x, z, dx, dz] = this.pedPos(p);
      p.x = x; p.z = z;
      const tyaw = Math.atan2(dx * p.dir, dz * p.dir);
      p.yaw += wrapAngle(tyaw - p.yaw) * Math.min(1, dt * 8);
      // potrącenie przez auto gracza
      if (myCar && p.fallUntil < now && Math.hypot(myCar.x - x, myCar.z - z) < myCar.r + 0.4 && Math.abs(myCar.speed) > 3) {
        p.fallUntil = now + 4; p.fleeUntil = now + 10;
      }
      p.obj.visible = near;
      if (!near) continue;
      p.obj.position.set(x, p.rect.y, z);
      p.obj.rotation.y = p.yaw;
      animateCharacter(p.obj, dt, { speed, recoil: 0, reload: -1, melee: 0, downed: p.fallUntil > now, seated: false, wave: p.wave > now && speed === 0, noAim: true });
    }
    // --- auta
    for (const c of this.cars) {
      let pose = this.carPose(c);
      // przeszkoda przed maską?
      const fx = Math.sin(pose.yaw), fz = Math.cos(pose.yaw);
      let blocked = c.waitUntil > now;
      for (const o of obstacles) {
        const rx = o.x - pose.x, rz = o.z - pose.z, ahead = rx * fx + rz * fz, side = Math.abs(rx * fz - rz * fx);
        if (ahead > 0 && ahead < 16 && side < 2.6 + (o.r || 0)) { blocked = true; break; }
      }
      if (!blocked) for (const o of this.cars) {
        if (o === c || o.road !== c.road || o.fwd !== c.fwd) continue;
        const gap = (o.t - c.t) * pose.len; if (gap > 0 && gap < 11) { blocked = true; break; }
      }
      const target = blocked ? 0 : c.cruise;
      c.speed += THREE.MathUtils.clamp(target - c.speed, -12 * dt, 4 * dt);
      c.t += (c.speed * dt) / pose.len;
      if (c.t >= 1) { this.nextRoad(c); pose = this.carPose(c); }
      const y = heightAt(this.map, pose.x, pose.z);
      const yAhead = heightAt(this.map, pose.x + fx * 2, pose.z + fz * 2);
      c.pitch += (-Math.atan2(yAhead - y, 2) - c.pitch) * Math.min(1, dt * 6);
      c.x = pose.x; c.z = pose.z; c.y = y + 0.12;
      c.yaw += wrapAngle(pose.yaw - c.yaw) * Math.min(1, dt * 5);
      // zderzenie z autem gracza – tylko lokalnie
      if (myCar && Math.hypot(myCar.x - c.x, myCar.z - c.z) < myCar.r + 2.2) { c.speed = 0; c.waitUntil = now + 2.5; myCar.hit = true; }
      const near = Math.hypot(c.x - cx, c.z - cz) < CAR_VIS;
      c.obj.visible = near;
      if (!near) continue;
      c.obj.position.set(c.x, c.y, c.z); c.obj.rotation.y = c.yaw;
      animateVehicle(c.obj, c.def, dt, now, { speed: c.speed, alt: 0, pitch: c.pitch, roll: 0, driven: true });
    }
  }

  dispose() {
    for (const p of this.peds) this.scene.remove(p.obj);
    for (const c of this.cars) this.scene.remove(c.obj);
  }
}
