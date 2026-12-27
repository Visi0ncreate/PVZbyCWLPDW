// NPC – tylko RYSOWANIE. Ruch przechodniów i cywilnych aut liczy serwer (shared/npcsim.js),
// dzięki czemu wszyscy gracze widzą tych samych NPC w tych samych miejscach.
// Klient wygładza ruch między snapshotami i animuje tylko obiekty blisko kamery.
import * as THREE from 'three';
import { heightAt } from '/shared/map.js';
import { roadLift } from '/shared/surface.js';
import { easeLift } from './drawnGround.js';
import { PED, PED_RISE, unpackPed } from '/shared/npcsim.js';
import { alightingPose, seatLow, startAlighting } from './boarding.js';
import { FALL_SEC } from './gait.js';
import { civType } from '/shared/traffic.js';
import { buildCharacter, setCharacterWeapon, animateCharacter, buildVehicle, animateVehicle, blobShadow, vehicleDetail, personDetail } from './models.js';
import { wrapAngle } from '/shared/geom.js';
import { glance } from './people.js';

// 13 lakierów i talia modeli z shared/traffic.js (długości bez wspólnego dzielnika) – powtarza się dopiero co kilkaset aut
const CIV_PAINTS = [0xb91c1c, 0xe5e7eb, 0x1d4ed8, 0x111827, 0x9ca3af, 0x065f46, 0xd97706, 0x4b5563, 0x7c2d12, 0x0e7490, 0xf1f0ea, 0x4c1d95, 0xc7b48a];
export function civDef(i) {
  const type = civType(i);
  return { id: 'civ' + i, team: 'civ', kind: 'car', body: type.body, type, paint: type.id === 'taxi' ? 0xf2b705 : type.paint ?? CIV_PAINTS[(i * 5 + 1) % CIV_PAINTS.length] };
}
// Auto ukradzione kierowcy NPC: ten sam lakier (i kogut taksówki), co przed kradzieżą. i – numer auta NPC.
export const stolenDef = (def, i) => ({ ...def, paint: civDef(i).paint, taxi: civType(i).id === 'taxi' });
// Kogut taksówki: podświetlana lampa z napisem TAXI i pas w szachownicę na drzwiach.
let taxiParts = null;
export function taxiSign() {
  if (!taxiParts) {
    const cv = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.userData.shared = true; return t; };
    const face = new THREE.MeshBasicMaterial({ map: cv(128, 48, (x) => { x.fillStyle = '#fff3b0'; x.fillRect(0, 0, 128, 48); x.fillStyle = '#111'; x.font = '700 40px Rajdhani, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('TAXI', 64, 26); }) }), side = new THREE.MeshLambertMaterial({ color: 0xfff3b0 });
    const chk = new THREE.MeshLambertMaterial({ map: cv(256, 32, (x) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { x.fillStyle = (i + j) % 2 ? '#111' : '#f4f4f0'; x.fillRect(i * 16, j * 16, 16, 16); } }) });
    taxiParts = [new THREE.BoxGeometry(0.62, 0.2, 0.2), [side, side, side, side, face, face], new THREE.PlaneGeometry(2.1, 0.13), chk];
  }
  const g = new THREE.Group(), [b, bm, s, sm] = taxiParts, box = new THREE.Mesh(b, bm); box.position.set(0, 1.61, -0.3); g.add(box);
  for (const k of [-1, 1]) { const m = new THREE.Mesh(s, sm); m.position.set(k * 0.935, 0.71, -0.02); m.rotation.y = k * Math.PI / 2; g.add(m); }
  return g;
}
const DRIVER_OUT = 1.25; // s – tyle trwa wysiadanie kierowcy (mieści się w JACK_OPEN z shared/carjack.js)
const PED_VIS = 170, CAR_VIS = 480;
// odstęp między aktualizacjami animacji wg odległości od kamery (z bliska co klatkę)
const animStep = (d) => (d < 30 ? 0 : d < 70 ? 1 / 30 : d < 120 ? 1 / 15 : 1 / 8);

export class Npcs {
  constructor(scene, map) {
    this.scene = scene; this.map = map;
    this.peds = new Map(); this.cars = new Map();
    this.pedVis = PED_VIS; this.carVis = CAR_VIS; // zasięg rysowania (preset grafiki)
    this._cars = []; this._peds = []; // tablice wielokrotnego użytku (bez alokacji co klatkę)
    this.vehicles = null; // pojazdy graczy (game.js) – z ukradzionego auta wysiada kierowca
    this.onPedDown = null; // (ped) => void – dźwięk / efekt przy upadku
  }

  surfaceY = (x, z) => heightAt(this.map, x, z) + roadLift(this.map, x, z);

  ped(i) {
    let p = this.peds.get(i);
    if (!p) {
      const obj = buildCharacter('civ', { seed: 1000 + i * 7919, tall: 0.98 + ((i * 37) % 11) * 0.009 });
      setCharacterWeapon(obj, null);
      obj.add(blobShadow(0.9, 0.9));
      obj.visible = false;
      this.scene.add(obj);
      p = { i, obj, x: 0, y: 0, z: 0, yaw: 0, tx: 0, ty: 0, tz: 0, tyaw: 0, st: 0, seen: -1, downAt: -9, localDown: 0, upAt: -9, fall: { t: 9, dir: 0, shot: false, seed: i }, car: false, thudAt: 0, fresh: true };
      this.peds.set(i, p);
    }
    return p;
  }

  car(i) {
    let c = this.cars.get(i);
    if (!c) {
      const def = civDef(i);
      const obj = buildVehicle(def);
      if (def.type.id === 'taxi') (obj.userData.body || obj).add(taxiSign());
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
      const gone = p.seen < now - 1 || Math.hypot(P[k + 1] / 10 - p.tx, P[k + 3] / 10 - p.tz) > 15; // także nowy przechodzień w innym miejscu
      p.tx = P[k + 1] / 10; p.ty = P[k + 2] / 10; p.tz = P[k + 3] / 10; p.tyaw = P[k + 4] / 100;
      const { st, dir, shot, car, vid } = unpackPed(P[k + 5]);
      if (st === PED.OUT) p.vid = vid; else if (!p.alight) p.vid = null;
      if (st === PED.DOWN && !(p.localDown > now)) {
        p.fall.dir = dir; p.fall.shot = shot; p.car = car;
        if (gone || p.fresh) p.downAt = -9; else if (p.st !== PED.DOWN) { p.downAt = now; p.thudAt = now + (car ? 0.02 : 0.62); }
      }
      if (gone) p.lying = false;
      p.st = st;
      if (gone || p.fresh) { p.x = p.tx; p.y = p.ty; p.z = p.tz; p.yaw = p.tyaw; p.fresh = false; }
      p.seen = now;
    }
    for (let k = 0; k + 5 < C.length; k += 6) {
      const c = this.car(C[k]);
      const gone = c.seen < now - 1;
      if (!(c.shoveT > now) || gone) { c.tx = C[k + 1] / 10; c.tz = C[k + 2] / 10; c.tyaw = C[k + 3] / 100; } c.speed = C[k + 4] / 10; c.flags = C[k + 5];
      if (gone || c.fresh) { c.x = c.tx; c.z = c.tz; c.yaw = c.tyaw; c.fresh = false; }
      c.seen = now;
    }
  }

  // auto NPC przejął gracz: stoi tu już jako zwykły pojazd
  hideCar(i) { const c = this.cars.get(i); if (c) { c.seen = -1; c.obj.visible = false; } }

  // Kierowca wysiada z ukradzionego auta: otwiera drzwi, wysuwa się z fotela i zamyka je za sobą. Zwraca stan ciała albo null.
  stepOut(p, now, y) {
    const v = p.vid != null && this.vehicles?.get(p.vid); if (!v) { p.alight = null; return null; }
    if (!p.alight) { if (p.outOf === p.vid) return null; p.outOf = p.vid; p.obj.position.set(p.tx, y, p.tz); p.alight = startAlighting(p, v, 0, now, { x: p.tx, z: p.tz }, DRIVER_OUT); if (!p.alight) return null; }
    v.boardN = 1; const s = alightingPose(p, p.alight, now, y, () => this.onDoor?.(v)); if (!s) { p.alight = null; p.vid = null; } return s;
  }

  setRange(ped, car) { this.pedVis = ped; this.carVis = car; }

  // v66: pchnięte auto rusza od razu, zanim wróci odpowiedź serwera (dv = zmiana prędkości i obrotu z fizyki zderzenia)
  shoveLocal(c, dv, now) { c.kx = (c.kx || 0) + dv.vx; c.kz = (c.kz || 0) + dv.vz; c.kw = Math.max(-4, Math.min(4, (c.kw || 0) + dv.w)); c.shoveT = now + 0.22; }

  // Lokalna przepowiednia: przechodzień potrącony przeze mnie upada od razu (serwer potwierdzi).
  knockLocal(p, now, vx, vz) { p.localDown = now + 1.2; p.downAt = now; p.fall.dir = wrapAngle(Math.atan2(vx, vz) - p.yaw); p.fall.shot = false; p.car = true; }

  update(dt, cam, now, me = null) { // me – postać gracza: przechodnie w pobliżu na nią spoglądają
    const a = 1 - Math.exp(-dt * 10);
    for (const p of this.peds.values()) {
      const live = p.seen > now - 0.6;
      p.x += (p.tx - p.x) * a; p.y += (p.ty - p.y) * a; p.z += (p.tz - p.z) * a;
      const down = p.st === PED.DOWN || p.localDown > now;
      if (down) p.lying = true; else if (p.lying) { p.lying = false; p.upAt = now; } // v70: podnosi się tą samą drogą, którą upadł
      const rise = !down && now - p.upAt < PED_RISE ? 1 - (now - p.upAt) / PED_RISE : 0;
      p.fall.t = rise ? FALL_SEC * rise : now - p.downAt;
      if (p.thudAt && now >= p.thudAt) { p.thudAt = 0; this.onPedDown?.(p); }
      if (!down && !rise) p.yaw += wrapAngle(p.tyaw - p.yaw) * a;
      const d = Math.hypot(p.x - cam.x, p.z - cam.z);
      const near = live && d < this.pedVis;
      p.obj.visible = near;
      if (!near) { p.acc = 0; continue; } // bardzo daleko: bez animacji i bez rysowania
      personDetail(p.obj, d);
      // krótki "lot" po potrąceniu
      const fl = now - p.downAt, hop = down && p.car && fl < 0.55 ? Math.sin((fl / 0.55) * Math.PI) * 0.9 : 0;
      const G = this.ground, gy = G && d < 80 ? heightAt(this.map, p.x, p.z) : 0, want = G && d < 80 ? gy + G.lift(p.x, gy, p.z) - p.y : 0; // v62: wysokość z serwera jest zaokrąglona i nie zna asfaltu ani placów
      p.obj.position.set(p.x, p.y + easeLift(p, Math.abs(want) < 0.3 ? want : 0, dt) + hop, p.z);
      p.obj.rotation.set(0, p.yaw, 0);
      const out = down || rise ? (p.vid = p.alight = null) : p.vid != null ? this.stepOut(p, now, p.obj.position.y) : null; if (!out && p.wasOut) p.obj.scale.setScalar(1); p.wasOut = !!out;
      const speed = down || rise ? 0 : p.st === PED.RUN ? 4.6 : p.st === PED.WALK ? 1.4 : 0;
      p.acc = (p.acc || 0) + dt;
      if (p.acc < animStep(d) && !out) continue; // dalej od kamery animacja rzadziej
      animateCharacter(p.obj, p.acc, { speed: out ? 0 : speed, look: out || down || rise || speed > 3 ? 0 : glance(p, me), recoil: 0, reload: -1, melee: 0, downed: down || rise > 0, fall: p.fall, seated: !!out?.sit, crouch: !!out?.crouch, car: out?.sit ? 'ride' : null, low: out ? seatLow(p.alight.v.def, 0) : 0, wave: p.st === PED.WAVE && !rise, noAim: true });
      p.acc = 0;
    }
    for (const c of this.cars.values()) {
      const live = c.seen > now - 0.6;
      if (c.kx || c.kz || c.kw) {
        const mx = c.kx * dt, mz = c.kz * dt, w = c.kw * dt, f = Math.exp(-dt * 2.5); c.x += mx; c.z += mz; c.yaw += w; c.tx += mx; c.tz += mz; c.tyaw += w; c.kx *= f; c.kz *= f; c.kw *= f;
        if (now > c.shoveT) c.kx = c.kz = c.kw = 0;
      }
      c.x += (c.tx - c.x) * a; c.z += (c.tz - c.z) * a; c.yaw += wrapAngle(c.tyaw - c.yaw) * a;
      const d = Math.hypot(c.x - cam.x, c.z - cam.z);
      const near = live && d < this.carVis;
      c.obj.visible = near;
      if (!near) { c.acc = 0; continue; }
      vehicleDetail(c.obj, d);
      const y = heightAt(this.map, c.x, c.z);
      c.y = y + (d < 150 || c.lift == null ? (c.lift = roadLift(this.map, c.x, c.z)) : c.lift);
      c.acc = (c.acc || 0) + dt;
      c.obj.position.set(c.x, c.y, c.z); c.obj.rotation.y = c.yaw;
      if (c.acc < animStep(d)) continue;
      const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
      const yAhead = heightAt(this.map, c.x + fx * 2, c.z + fz * 2);
      c.pitch += (-Math.atan2(yAhead - y, 2) - c.pitch) * Math.min(1, c.acc * 6);
      animateVehicle(c.obj, c.def, c.acc, now, { ground: d < 60 ? this.surfaceY : null, speed: c.speed, alt: 0, pitch: c.pitch, roll: 0, driven: true });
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
