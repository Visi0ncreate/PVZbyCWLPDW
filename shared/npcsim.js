// Symulacja NPC (przechodnie i cywilne auta) – liczona NA SERWERZE, więc każdy gracz widzi
// tych samych ludzi i te same auta w tych samych miejscach. Klient tylko je rysuje
// (wygładza ruch między snapshotami) i zgłasza potrącenia / zderzenia swojego pojazdu.
//  • przechodnie chodzą po chodnikach wokół kwartałów, uciekają po strzałach, przewracają się potrąceni,
//  • cywilne auta jeżdżą szosami prawym pasem, hamują przed przeszkodami, po zderzeniu stają
//    (światła awaryjne), a mocno rozbite wybuchają i po chwili pojawiają się gdzie indziej.
import { wrapAngle } from './geom.js';

export const NPC_PED_RANGE = 190;   // przechodnie wysyłani graczowi w tym promieniu (m)
export const NPC_CAR_RANGE = 500;   // auta NPC w tym promieniu
export const NPC_NEAR = 250;        // dalsze auta NPC idą co drugi snapshot (mniej danych, różnicy nie widać)
export const CIV_CAR_RADIUS = 2.2;
export const CIV_CAR_MASS = 1.1;
export const PED = { STAND: 0, WALK: 1, RUN: 2, DOWN: 3, WAVE: 4 };

function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class NpcSim {
  constructor(map, { pedestrians = 70, cars = 18, seed } = {}) {
    this.map = map;
    this.rand = mulberry((seed ?? map.seed) * 7 + 3);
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
      const p = { i, rect, per, d: this.rand() * per, dir: this.rand() < 0.5 ? 1 : -1, speed: 1.15 + this.rand() * 0.5,
        pauseUntil: 0, fleeUntil: 0, fallUntil: 0, waveUntil: 0, ox: 0, oz: 0, kvx: 0, kvz: 0, x: 0, z: 0, yaw: 0, st: PED.WALK, sp: 0 };
      const [x, z] = this.pedPos(p); p.x = x; p.z = z;
      this.peds.push(p);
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
  panic(x, z, radius, now) {
    for (const p of this.peds) {
      if (Math.hypot(p.x - x, p.z - z) > radius) continue;
      p.fleeUntil = now + 7 + this.rand() * 4;
      const [, , dx, dz] = this.pedPos(p);
      p.dir = dx * (p.x - x) + dz * (p.z - z) >= 0 ? 1 : -1;
    }
  }

  // potrącenie przez pojazd (vx, vz = prędkość pojazdu). Zwraca true, gdy przechodzień upadł.
  hitPed(i, vx, vz, now) {
    const p = this.peds[i];
    if (!p || p.fallUntil > now) return false;
    const sp = Math.hypot(vx, vz);
    const k = Math.min(1, 10 / Math.max(1, sp)) * 0.75; // odrzut max ok. 7,5 m/s
    p.kvx = vx * k; p.kvz = vz * k;
    p.fallUntil = now + 4 + this.rand() * 2;
    p.fleeUntil = now + 14;
    return true;
  }

  // ------------------------------------------------------------ ruch uliczny
  initCars(n) {
    const roads = this.map.roads.filter((r) => r.kind === 'highway');
    if (!roads.length) return;
    this.hw = roads;
    for (let i = 0; i < n; i++) {
      const c = { i, road: roads[(i * 7) % roads.length], fwd: this.rand() < 0.5, t: this.rand(), cruise: 13 + this.rand() * 7, speed: 10,
        x: 0, z: 0, yaw: 0, waitUntil: 0, hitUntil: 0, hp: 100, wreckUntil: 0, ox: 0, oz: 0, kvx: 0, kvz: 0, spin: 0, dyaw: 0 };
      const pose = this.carPose(c); c.x = pose.x; c.z = pose.z; c.yaw = pose.yaw;
      this.cars.push(c);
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

  // Zderzenie z pojazdem gracza: auto NPC zostaje odepchnięte i staje (awaryjne).
  // Zwraca { wrecked } – true, gdy auto właśnie wybuchło.
  hitCar(i, vx, vz, impact, now) {
    const c = this.cars[i];
    if (!c || c.wreckUntil > now) return null;
    const sp = Math.hypot(vx, vz) || 1, push = Math.min(impact, 25) * 0.6;
    c.kvx += (vx / sp) * push; c.kvz += (vz / sp) * push;
    c.spin += (this.rand() - 0.5) * Math.min(impact, 25) * 0.12;
    c.speed = 0; c.waitUntil = now + 3.5; c.hitUntil = now + 8;
    c.hp -= Math.max(0, impact - 3) * 4.5;
    if (c.hp <= 0) { c.wreckUntil = now + 25; c.hp = 0; return { wrecked: true, x: c.x, z: c.z }; }
    return { wrecked: false };
  }

  // obstacles: [{x, z, r}] – piesi gracze i pojazdy graczy (auta NPC przed nimi hamują)
  step(dt, now, obstacles = []) {
    this._now = now;
    // --- przechodnie
    for (const p of this.peds) {
      let speed = 0;
      const down = p.fallUntil > now;
      if (down) speed = 0;
      else if (p.fleeUntil > now) speed = 4.6;
      else if (p.pauseUntil > now) speed = 0;
      else {
        speed = p.speed;
        if (this.rand() < dt * 0.025) { p.pauseUntil = now + 2 + this.rand() * 5; p.waveUntil = this.rand() < 0.25 ? p.pauseUntil : 0; }
        if (this.rand() < dt * 0.01) p.dir = -p.dir;
      }
      p.d += speed * p.dir * dt;
      const [x, z, dx, dz] = this.pedPos(p);
      // odrzut po potrąceniu (przesunięcie względem chodnika, wraca do zera po wstaniu)
      if (p.kvx || p.kvz) {
        p.ox += p.kvx * dt; p.oz += p.kvz * dt;
        const f = Math.exp(-dt * 3); p.kvx *= f; p.kvz *= f;
        if (Math.abs(p.kvx) + Math.abs(p.kvz) < 0.05) { p.kvx = 0; p.kvz = 0; }
      }
      if (!down && (p.ox || p.oz)) { const f = Math.exp(-dt * 1.5); p.ox *= f; p.oz *= f; if (Math.abs(p.ox) + Math.abs(p.oz) < 0.02) { p.ox = 0; p.oz = 0; } }
      p.x = x + p.ox; p.z = z + p.oz;
      if (!down) { const tyaw = Math.atan2(dx * p.dir, dz * p.dir); p.yaw += wrapAngle(tyaw - p.yaw) * Math.min(1, dt * 8); }
      p.sp = speed;
      p.st = down ? PED.DOWN : speed > 3 ? PED.RUN : speed > 0 ? PED.WALK : p.waveUntil > now ? PED.WAVE : PED.STAND;
    }
    // --- auta
    for (const c of this.cars) {
      if (c.wreckUntil > now) continue;
      if (c.wreckUntil && c.wreckUntil <= now) { // wrak znika, auto pojawia się w innym miejscu
        c.wreckUntil = 0; c.hp = 100; c.road = this.hw[Math.floor(this.rand() * this.hw.length)]; c.t = this.rand(); c.ox = c.oz = c.kvx = c.kvz = c.spin = c.dyaw = 0; c.speed = 0;
      }
      let pose = this.carPose(c);
      const fx = Math.sin(pose.yaw), fz = Math.cos(pose.yaw);
      let blocked = c.waitUntil > now;
      if (!blocked) for (const o of obstacles) {
        const rx = o.x - c.x, rz = o.z - c.z, ahead = rx * fx + rz * fz, side = Math.abs(rx * fz - rz * fx);
        if (ahead > 0 && ahead < 16 && side < 2.6 + (o.r || 0)) { blocked = true; break; }
      }
      if (!blocked) for (const o of this.cars) {
        if (o === c || o.wreckUntil > now || o.road !== c.road || o.fwd !== c.fwd) continue;
        const gap = (o.t - c.t) * pose.len; if (gap > 0 && gap < 11) { blocked = true; break; }
      }
      const target = blocked ? 0 : c.cruise * (c.hp < 50 ? 0.6 : 1);
      c.speed += Math.max(-12 * dt, Math.min(4 * dt, target - c.speed));
      c.t += (c.speed * dt) / pose.len;
      if (c.t >= 1) { this.nextRoad(c); pose = this.carPose(c); }
      // odepchnięcie po zderzeniu: przesunięcie i obrót, które powoli wracają do pasa w czasie jazdy
      if (c.kvx || c.kvz || c.spin) {
        c.ox += c.kvx * dt; c.oz += c.kvz * dt; c.dyaw += c.spin * dt;
        const f = Math.exp(-dt * 2.5); c.kvx *= f; c.kvz *= f; c.spin *= f;
        if (Math.abs(c.kvx) + Math.abs(c.kvz) + Math.abs(c.spin) < 0.03) { c.kvx = c.kvz = c.spin = 0; }
      }
      if (c.speed > 1 && (c.ox || c.oz || c.dyaw)) { const f = Math.exp(-dt * 0.6); c.ox *= f; c.oz *= f; c.dyaw *= f; }
      c.x = pose.x + c.ox; c.z = pose.z + c.oz;
      c.yaw += wrapAngle(pose.yaw + c.dyaw - c.yaw) * Math.min(1, dt * 5);
    }
  }

  // Zwięzły stan NPC w pobliżu gracza (liczby całkowite):
  //  p: [i, x*10, y*10, z*10, yaw*100, stan], c: [i, x*10, z*10, yaw*100, prędkość*10, flagi (1 awaryjne, 2 dym)]
  snapshot(px, pz, withFar = true) {
    const p = [], c = [];
    for (const q of this.peds) {
      if (Math.abs(q.x - px) > NPC_PED_RANGE || Math.abs(q.z - pz) > NPC_PED_RANGE) continue;
      p.push(q.i, Math.round(q.x * 10), Math.round(q.rect.y * 10), Math.round(q.z * 10), Math.round(wrapAngle(q.yaw) * 100), q.st);
    }
    const now = this._now ?? 0;
    for (const q of this.cars) {
      if (q.wreckUntil > now) continue;
      const ax = Math.abs(q.x - px), az = Math.abs(q.z - pz);
      if (ax > NPC_CAR_RANGE || az > NPC_CAR_RANGE || (!withFar && (ax > NPC_NEAR || az > NPC_NEAR))) continue;
      c.push(q.i, Math.round(q.x * 10), Math.round(q.z * 10), Math.round(wrapAngle(q.yaw) * 100), Math.round(q.speed * 10), (q.hitUntil > now ? 1 : 0) | (q.hp < 50 ? 2 : 0));
    }
    return { p, c };
  }
}
