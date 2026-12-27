// v44: klient misji „Skok na domek”: Kombajn i stragany na rynku w Szerzynach, pick-up z przyczepką i rzeczami na pace,
// okradany domek (wnętrze, śpiący domownik, 20 rzeczy, schowki), pasek hałasu, podpowiedzi [E], okno zlecenia, mapa.
import * as THREE from 'three';
import { heightAt, resolveCircle, isOnRoad } from '/shared/map.js';
import { dist, wrapAngle, boxHit, clamp } from '/shared/geom.js';
import { fmtWait } from '/shared/config.js';
import * as K from '/shared/kombajn.js';
import { isHouseLoot } from '/shared/houseLoot.js';
import { driveTrailer, pushTrailer, placeTrailer, clampBend, bendOf, trailerBox, TRAILER_CIRCLES, REV_STEER, REV_MAX } from '/shared/trailer.js';
import { roadLift } from '/shared/surface.js';
import { vehicleSize, isAir } from '/shared/vehicles.js';
import { smashThings } from '/shared/smash.js';
import { CAR_GRAVITY, CAR_WATER_Y } from '/shared/physics.js';
import { textSprite } from './world.js';
import { buildCharacter, setCharacterWeapon, animateCharacter, blobShadow, box } from './models.js';
import { buildHomeRoom, buildDuvet, buildItem, buildTrailer, buildStall, buildZzz } from './kombajnHome.js';
import * as sfx from './audio.js';
import { pin, waypoint, MISSION_PIN } from './mapIcons.js';
import { isHeld } from './keys.js';

const $ = (id) => document.getElementById(id);
const fmtM = (v) => '$' + Math.round(v).toLocaleString('pl-PL');
const { ITEMS, SEARCH } = K;
const SELL_R = 40;
const HITCH_Y = 0.52; // wysokość haka i zaczepu nad drogą

// obraca kość tak, żeby jej dziecko leżało w stronę punktu to (układ postaci o)
const _a = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Vector3(), _t = new THREE.Vector3(), _dq = new THREE.Quaternion(), _wq = new THREE.Quaternion(), _pq = new THREE.Quaternion();
function pointBone(o, name, child, to) {
  const b = o.getObjectByName(name), c = o.getObjectByName(child); if (!b || !c) return;
  c.updateWorldMatrix(true, false); _p.setFromMatrixPosition(b.matrixWorld); _c.setFromMatrixPosition(c.matrixWorld).sub(_p).normalize(); o.localToWorld(_t.copy(to)).sub(_p).normalize();
  b.getWorldQuaternion(_wq).premultiply(_dq.setFromUnitVectors(_c, _t)); b.parent.getWorldQuaternion(_pq).invert(); b.quaternion.copy(_pq.multiply(_wq));
}

export class KombajnClient {
  constructor(g) {
    this.g = g; g.map.home = null; const M = this.M = g.map.kombajn; if (!M) return;
    M.stalls.forEach((s, i) => g.scene.add(buildStall(s, i)));
    this.buildNpc();
    // przyczepka i ładunek
    this.trailer = buildTrailer(); this.trailer.visible = false; g.scene.add(this.trailer); this.tr = null; this.cargo = new THREE.Group(); this.cargoT = new THREE.Group(); g.scene.add(this.cargo); this.trailer.add(this.cargoT);
    const ball = box(0.09, 0.07, 0.34, 0x111315, 0, HITCH_Y - 0.07, -K.HITCH + 0.1); this.cargo.add(ball); // hak pick-upa
    // znacznik domku: słup i strzałka nad drzwiami
    const beam = (c) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 90, 10, 1, true), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.visible = false; g.scene.add(m); return m; };
    this.homeBeam = beam(0x22c55e); this.truckBeam = beam(0xf59e0b);
    const mk = new THREE.Group(), ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.05, 32), new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.1; mk.add(ring);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.6, 4), new THREE.MeshBasicMaterial({ color: 0x22c55e })); cone.rotation.x = Math.PI; mk.add(cone);
    const tag = textSprite('Domek', { size: 32, color: '#e2f1e7', bg: 'rgba(52,77,59,.85)', scale: 0.4 }); tag.position.y = 4; mk.add(tag);
    mk.visible = false; g.scene.add(mk); Object.assign(this, { mark: mk, markRing: ring, markCone: cone, markTag: tag });
    // kropki nad rzeczami w zasięgu wzroku i większa nad wybraną
    const pts = new THREE.BufferGeometry(); pts.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 48), 3));
    this.dots = new THREE.Points(pts, new THREE.PointsMaterial({ color: 0xfde68a, size: 5, sizeAttenuation: false, transparent: true, opacity: 0.8, depthTest: false })); this.dots.frustumCulled = false; this.dots.renderOrder = 20; this.dots.visible = false; g.scene.add(this.dots);
    this.sel = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.08, 4), new THREE.MeshBasicMaterial({ color: 0x4ade80, depthTest: false, transparent: true })); this.sel.rotation.x = Math.PI; this.sel.renderOrder = 21; this.sel.visible = false; g.scene.add(this.sel);
    this.home = null; this.objs = []; this.snoreT = 0;
  }

  buildNpc() {
    const g = this.g, n = this.M.npc; // Patryk: czarnowłosy, chudy, wysoki, czarne dresy i biała bluza
    const o = buildCharacter('civ', { seed: 4404, look: { Skin: 0xe3b48f, Hair: 0x0b0a0a, Shirt: 0xf5f5f4, Pants: 0x101113, Shoes: 0xe5e7eb, Accent: 0xd6d3d1 }, spec: { sex: 'm', outfit: 'hoodie', hair: 'short', beard: '', glasses: 0, pack: 0 } });
    setCharacterWeapon(o, null); o.add(blobShadow(0.9, 0.9)); o.scale.set(0.86, 1.1, 0.86);
    o.position.set(n.x, n.y, n.z); o.rotation.y = n.yaw;
    const t1 = textSprite('Włamywacz', { size: 34, color: '#d3eedc', scale: 0.3 }); t1.position.y = 2.55; o.add(t1);
    if (g.team === 'thieves') { const t2 = textSprite('[E] rozmowa', { size: 26, color: '#f1e7bd', scale: 0.22 }); t2.position.y = 2.08; o.add(t2); }
    g.scene.add(o); g.baseNpcs.push({ obj: o, b: { team: 'civ', npc: n } }); this.npc = o;
  }

  // ---------------------------------------------------------------- stan z serwera
  get kc() { return this.g.snap?.kb; }      // wspólny: st, vid, no, aw, n (wyniesione), se (przeszukane), it (stany rzeczy)
  get me() { return this.g.snap?.me?.kb; }  // ja: cd, h (domek), al, lk (blokada), nz (hałas), hl (w rękach), w (w trakcie)
  get active() { return this.kc?.st === 1; }
  hauling() { return this.me?.hl ?? null; }
  carrierIds() { const s = new Set(); if (this.active) for (const e of this.kc.it || []) if (e[0] === 1) s.add(e[1]); return s; }
  truck() { const c = this.kc; return c && c.vid != null ? this.g.vehicles.get(c.vid) : null; }
  inside(p = this.g.me) { return K.inHome(this.home, p.x, p.z); }
  onTruck() { let n = 0, v = 0; (this.kc?.it || []).forEach((e, i) => { if (e === 3) { n++; v += ITEMS[i].v; } }); return { n, v }; }
  inBag() { return (this.g.snap?.me?.inv || []).reduce((n, e) => n + (e && isHouseLoot({ id: e[0] }) ? e[1] : 0), 0); } // lekkie rzeczy z domku w ekwipunku

  // Domek z serwera: kolizje wnętrza (g.map.home) są potrzebne od razu, wygląd – gdy gracz podejdzie.
  syncHome() {
    const g = this.g, id = this.active ? this.me?.h : null, key = id == null ? null : `${this.kc.no}:${id}`;
    if (key !== this.homeKey) {
      this.homeKey = key; this.clearHome();
      this.home = g.map.home = id == null ? null : K.buildHome(g.map.buildings.find((b) => b.id === id));
      if (this.home) { const H = this.home; this.room = { floorY: H.y + K.FLOOR_Y, b: H.b, home: true, camBoxes: [{ minX: H.minX, maxX: H.maxX, minZ: H.minZ, maxZ: H.maxZ, y0: H.y + K.FLOOR_Y + K.CEIL - 0.35, h: 20 }] }; }
    }
    if (this.home) { const S = this.home.gone; S.clear(); (this.kc.it || []).forEach((e, i) => { if (e !== 0) S.add(i); }); }
  }
  clearHome() {
    if (this.view) { this.g.scene.remove(this.view); this.view.traverse((o) => { if (o.isMesh && o.userData.own) o.geometry.dispose(); }); }
    this.view = this.sleeper = this.room = null;
  }
  buildView() {
    const H = this.home, F = H.F, root = this.view = new THREE.Group(), room = buildHomeRoom(H);
    room.traverse((o) => { if (o.isMesh) o.userData.own = true; }); root.add(room);
    const L = new THREE.Group(); L.position.set(H.b.x, H.y + K.FLOOR_Y, H.b.z); L.rotation.y = F.yaw; root.add(L); // układ domku
    // śpiący domownik
    const o = buildCharacter('civ', { seed: 77 + H.id, look: { Hair: [0x6b7280, 0x3b2a1c, 0x8a5a2b][H.id % 3], Shirt: 0x9db7d5, Pants: 0x9db7d5, Shoes: 0xe8b796 }, spec: { sex: 'm', outfit: 'tee', hair: 'short', beard: H.id % 2 ? 'full' : '', glasses: 0, pack: 0 } });
    setCharacterWeapon(o, null); L.add(o); this.sleeper = o; this.sleepPose = null;
    const phone = box(0.06, 0.13, 0.02, 0x111827, -0.12, 1.6, 0.04); phone.visible = false; o.add(phone); this.phone = phone;
    this.duvet = buildDuvet(H, false); this.duvetOpen = buildDuvet(H, true); for (const d of [this.duvet, this.duvetOpen]) { d.position.set(H.bed.u, 0, H.bed.v); L.add(d); }
    this.zzz = buildZzz(); L.add(this.zzz);
    this.cry = textSprite('„Halo, policja?! Złodzieje w domu!”', { size: 30, color: '#efd0d0', bg: 'rgba(106,53,48,.9)', scale: 0.075 }); this.cry.position.set(H.wake.u, 2.15, H.wake.v); L.add(this.cry);
    this.g.scene.add(root);
  }

  // ---------------------------------------------------------------- co klatkę
  update(dt, now) {
    if (!this.M) return;
    if (this.hold && !isHeld(this.g.keys, 'interact')) { this.hold = false; this.send('stop'); } // v80: rzeczy w domku zabiera się, trzymając [E]
    const g = this.g, kc = this.kc || {}, m = this.me || {}, me = g.me, thief = g.team === 'thieves', cam = g.camera.position, H = this.home;
    const inside = this.inside();
    if (inside && !this.wasIn) { if (thief) g.crouched = true; g.camYaw = H.inside.yaw; } // w środku od razu na kucaka
    this.wasIn = inside;
    if (H && !this.view && dist(me.x, me.z, H.b.x, H.b.z) < 40) this.buildView();
    if (this.view) this.view.visible = inside;
    if (this.view && inside) this.updateSleeper(dt, now, kc, m);
    this.updateTruck(dt, now, kc);
    this.updateItems(kc, inside, cam);
    this.updateDots(now, inside, thief, kc, m);
    this.updateRing(dt, m);
    // znaczniki
    const show = !!H && this.active && !inside, far = H && dist(me.x, me.z, H.outside.x, H.outside.z);
    this.homeBeam.visible = show && far > 28; this.mark.visible = show && far <= 90;
    const col = !thief ? 0xef4444 : m.lk || kc.aw ? 0xef4444 : 0x22c55e;
    if (this.homeBeam.visible) { this.homeBeam.position.set(H.b.x, H.y + 45, H.b.z); this.homeBeam.material.color.setHex(col); }
    if (this.mark.visible) { this.mark.position.set(H.outside.x, H.outside.y, H.outside.z); this.markCone.position.y = 2.7 + 0.15 * Math.sin(now * 4); this.markCone.rotation.y = now * 2; this.markCone.material.color.setHex(col); this.markRing.material.color.setHex(col); this.markTag.visible = thief && far > 5; }
    const v = this.truck(), myV = g.myVehicle;
    this.truckBeam.visible = !!v && this.active && !g.rival('kombajn') && (thief || !!m.al) && myV?.id !== v.id && dist(me.x, me.z, v.x, v.z) > 30;
    if (this.truckBeam.visible) { this.truckBeam.position.set(v.x, v.y + 45, v.z); this.truckBeam.material.color.setHex(thief ? 0xf59e0b : 0xef4444); }
  }

  updateSleeper(dt, now, kc, m) {
    const H = this.home, o = this.sleeper, aw = !!kc.aw, nz = m.nz || 0, u = o.userData;
    this.duvet.visible = !aw; this.duvetOpen.visible = aw; this.phone.visible = aw; this.cry.visible = aw && Math.floor(now * 1.5) % 4 !== 3;
    if (aw) {
      o.position.set(H.wake.u, 0, H.wake.v); const L = K.toLocal(H.F, this.g.me.x, this.g.me.z); const want = Math.atan2(L.u - H.wake.u, L.v - H.wake.v); o.rotation.y += wrapAngle(want - o.rotation.y) * Math.min(1, dt * 5);
      if (this.sleepPose !== 'up') { this.sleepPose = 'up'; if (u.model) { u.model.rotation.x = 0; u.model.position.set(0, 0, 0); } }
      animateCharacter(o, dt, { speed: 0, recoil: 0, reload: -1, melee: 0, noAim: true }); this.zzz.visible = false;
      // telefon przy uchu: ramię w przód i w bok, przedramię do głowy
      pointBone(o, 'upperarmR', 'forearmR', _a.set(-0.42, 1.28, 0.24)); pointBone(o, 'forearmR', 'handR', _a.set(-0.15, 1.62, 0.05));
      const hand = o.getObjectByName('handR'); if (hand) { hand.updateWorldMatrix(true, false); o.worldToLocal(this.phone.position.setFromMatrixPosition(hand.matrixWorld)); this.phone.position.y += 0.05; }
      return;
    }
    // leży na plecach z głową na poduszce; im głośniej, tym bardziej się wierci
    if (this.sleepPose !== 'bed') { this.sleepPose = 'bed'; o.rotation.set(0, 0, 0); animateCharacter(o, 0.016, { speed: 0, recoil: 0, reload: -1, melee: 0, downed: true, snap: true }); if (u.model) u.model.position.z = 0; }
    const st = nz > 55 ? Math.sin(now * 9) * 0.05 * (nz / 100) : 0, br = Math.sin(now * 1.7);
    o.position.set(H.bed.u + st, 0.45, H.bed.v + 0.9); o.rotation.y = st * 2;
    this.duvet.position.x = H.bed.u + st * 0.6; this.duvet.scale.y = 1 + 0.018 * br;
    this.zzz.visible = nz < 60; this.zzz.position.set(H.bed.u + 0.15 * Math.sin(now), 1.15 + ((now * 0.3) % 1) * 0.6, H.bed.v - 0.6);
  }

  // --- v50: przyczepka. Kierowca liczy jej ruch (shared/trailer.js), reszta graczy rysuje kąt z serwera.
  towing() { const g = this.g, v = this.truck(); return !!v && !!this.tr && g.driving && g.local.vid === v.id; }
  reportYaw() { return this.towing() ? +this.tr.yaw.toFixed(3) : undefined; }
  // cofanie z przyczepką jest wolniejsze i z mniejszym skrętem
  towInput(inp) {
    if (!this.towing()) return;
    const s = this.g.local.speed || 0;
    if (s < 0 || (s < 0.5 && inp.throttle < 0)) inp.steer *= REV_STEER;
    if (s < -REV_MAX && inp.throttle < 0) inp.throttle = 0;
  }
  // co krok fizyki kierowcy, po ruchu auta; dla innych aut – przyczepka jest przeszkodą
  tow(dt, now, def) {
    const g = this.g, L = g.local, t = this.tr, truck = this.truck(); if (!t || !truck) return;
    if (!this.towing()) {
      if (isAir(def) || def.kind === 'boat' || Math.abs(L.y - truck.y) > 1.7) return;
      const h = boxHit({ x: L.x, z: L.z, yaw: L.yaw, ...vehicleSize(def) }, trailerBox(t)); if (!h) return;
      L.x += h.nx * h.depth; L.z += h.nz * h.depth;
      const vn = (L.vx || 0) * h.nx + (L.vz || 0) * h.nz;
      if (vn < 0) { L.vx -= 1.2 * vn * h.nx; L.vz -= 1.2 * vn * h.nz; L.speed = L.vx * Math.sin(L.yaw) + L.vz * Math.cos(L.yaw); g.onCrash(-vn, now, L.x, L.z); }
      return;
    }
    driveTrailer(t, L, dt, { wet: g.rainNow.k, load: this.onTruck().n / K.N_BIG });
    if (t.jack) { // złożyła się: dalej się nie cofnie, trzeba podjechać do przodu
      const k = Math.exp(-9 * dt); L.vx *= k; L.vz *= k; L.speed *= k; L.yawRate *= k;
      if (!this.jacked) sfx.playThud(0.5);
    }
    this.jacked = t.jack;
    // ściany i ogrodzenia (na moście i w powietrzu przyczepka jest na wysokości auta)
    let imp = 0;
    smashThings(g.map, { ...trailerBox(t), vx: L.vx, vz: L.vz, w: 0, m: 1.5, I: 9 }, L.y + 0.5, g.map.onSmash); // v66: przyczepka też łamie płoty i kosze
    for (const [a, o, r] of TRAILER_CIRCLES) {
      const x = t.x + Math.sin(t.yaw) * o + Math.cos(t.yaw) * a, z = t.z + Math.cos(t.yaw) * o - Math.sin(t.yaw) * a, q = resolveCircle(g.map, x, z, r, L.y + 0.5), d = Math.hypot(q.x - x, q.z - z);
      if (q.hit && d > 1e-3) imp = Math.max(imp, pushTrailer(t, L, (q.x - x) / d, (q.z - z) / d, d, K.TOW - o));
    }
    // inne auta
    const box = trailerBox(t), hit = (b) => { const h = boxHit(box, b); if (h) imp = Math.max(imp, pushTrailer(t, L, h.nx, h.nz, Math.min(h.depth, 0.6))); };
    for (const v of g.vehicles.values()) if (v !== truck && v.def.kind !== 'boat' && g.alt(v) < 2 && Math.abs(v.y - L.y) < 1.7) hit({ x: v.x, z: v.z, yaw: v.yaw, ...vehicleSize(v.def) });
    for (const c of g.npcs.liveCars(now)) if (Math.abs(c.y - L.y) < 1.7) hit({ x: c.x, z: c.z, yaw: c.yaw, hw: c.def.type.wid / 2, hl: c.def.type.len / 2 });
    if (imp > 2.5) g.onCrash(imp, now, t.x, t.z);
    g.knockSigns({ x: t.x, y: L.y, z: t.z, yaw: t.yaw, vx: L.vx, vz: L.vz }, trailerBox(t), now);
    // poślizg: dym i pisk
    if (Math.abs(t.slip) > 3 && !L.air && Math.random() < dt * 30) for (const s of [-1, 1]) { const x = t.x + Math.cos(t.yaw) * s, z = t.z - Math.sin(t.yaw) * s; if (isOnRoad(g.map, x, z)) g.effects.tireSmoke(x, L.y, z); else g.effects.dust(x, L.y, z, { size: 1.6 }); }
  }

  updateTruck(dt, now, kc) {
    const g = this.g, v = this.truck(), T = this.trailer; T.visible = this.cargo.visible = !!v && v.obj?.visible !== false;
    if (!v || !v.obj) { this.tr = null; T.visible = this.cargo.visible = false; g.scene.add(this.cargo); return; }
    const pos = { x: v.obj.position.x, z: v.obj.position.z, yaw: v.yaw }, kt = g.snap.kt, old = this.tr;
    const t = this.tr ||= { yaw: kt ?? v.yaw, w: 0 }, ox = old ? t.x : null, oz = t.z;
    if (!this.towing()) { // kąt względem auta – wygładzony, bo serwer podaje go kilkanaście razy na sekundę
      if (kt != null) { const b = bendOf(t, pos), want = wrapAngle(kt - (v.tyaw ?? v.yaw)); t.yaw = wrapAngle(pos.yaw + b + wrapAngle(want - b) * (old ? Math.min(1, dt * 10) : 1)); }
      t.w = 0; t.hvx = null;
    }
    placeTrailer(clampBend(t, pos), pos);
    // ładunek i hak jadą z nadwoziem: razem z nim się pochylają i podskakują
    const body = v.obj.userData.body || v.obj; if (this.cargo.parent !== body) body.add(this.cargo);
    this.cargo.updateWorldMatrix(true, false); _t.set(0, HITCH_Y, -K.HITCH).applyMatrix4(this.cargo.matrixWorld);
    // koła na nawierzchni (każde z osobna), dyszel na haku; po skoku auta przyczepka też leci
    const rx = Math.cos(t.yaw), rz = -Math.sin(t.yaw), at = (s) => Math.max(CAR_WATER_Y, this.surface(t.x + rx * s, t.z + rz * s, v.y)), yr = at(1.08), yl = at(-1.08), gy = (yl + yr) / 2;
    if (t.y == null || Math.abs(gy - t.y) > 6) { t.y = gy; t.vy = 0; }
    t.vy -= CAR_GRAVITY * dt; const fy = t.y + t.vy * dt;
    if (fy <= gy) { t.vy = Math.max(-1, Math.min(8, (gy - t.y) / Math.max(dt, 1e-3))); t.y = gy; } else t.y = Math.min(fy, v.y + 3);
    const ground = t.y - gy < 0.05, roll = ground ? Math.atan2(yr - yl, 2.16) : 0, sway = clamp((t.slip || 0) * 0.02, -0.07, 0.07);
    t.roll = (t.roll || 0) + (roll + (this.towing() ? sway : 0) - (t.roll || 0)) * Math.min(1, dt * 10);
    T.position.set(t.x, t.y, t.z); T.rotation.set(-Math.atan2(_t.y - t.y - HITCH_Y, K.TOW), t.yaw, t.roll, 'YXZ');
    if (ox != null) { const d = ((t.x - ox) * Math.sin(t.yaw) + (t.z - oz) * Math.cos(t.yaw)) / 0.34; if (Math.abs(d) < 6) for (const w of T.userData.wheels) w.rotation.x += d; }
  }
  surface(x, z, y) { return heightAt(this.g.map, x, z, y) + (Math.abs(heightAt(this.g.map, x, z) - heightAt(this.g.map, x, z, y)) < 0.5 ? roadLift(this.g.map, x, z) : 0); }

  updateItems(kc, inside, cam) {
    const g = this.g, H = this.home, it = this.active ? kc.it || [] : [];
    ITEMS.forEach((def, i) => {
      if (def.hid) return;
      const e = it[i], st = e === 0 ? 0 : Array.isArray(e) ? e[0] : e ?? 5;
      const vis = (st === 0 && inside && !!H) || st === 1 || st === 3 || (st === 4 && (inside || !K.inHome(H, e[1], e[3])));
      let o = this.objs[i];
      if (!vis) { if (o) o.visible = false; return; }
      if (!o) o = this.objs[i] = buildItem(def.id);
      let parent = g.scene;
      o.visible = true; o.rotation.set(0, 0, 0);
      if (st === 0) { const s = H.items[i]; o.position.set(s.x, H.y + K.FLOOR_Y + s.y, s.z); o.rotation.y = H.F.yaw + s.ry; } else if (st === 1) {
        const p = e[1] === g.myId ? g.me : g.players.get(e[1]); if (!p) { o.visible = false; return; }
        const yaw = p.yaw ?? 0, up = def.h > 1.2 ? 0.35 : def.h > 0.6 ? 0.62 : 0.85, cr = (e[1] === g.myId ? g.me.crouch : p.cr) ? 0.3 : 0, d = 0.42 + Math.min(0.3, def.d / 2);
        o.position.set(p.x + Math.sin(yaw) * d, p.y + g.floorLift(p.x, p.y, p.z) + up - cr, p.z + Math.cos(yaw) * d); o.rotation.y = yaw + (def.d < 0.2 ? Math.PI : 0);
      } else if (st === 3) { const [t, x, z, y, ry, rx] = K.SLOTS[def.id]; parent = t ? this.cargoT : this.cargo; o.position.set(x, (t ? K.TRAILER.floor : K.BED.y) + y, z); o.rotation.set(rx, ry, 0); } else { o.position.set(e[1], e[2] + g.floorLift(e[1], e[2], e[3]), e[3]); o.rotation.y = e[4]; }
      if (o.parent !== parent) parent.add(o);
    });
  }

  // rzeczy i schowki, które można teraz wziąć: { k, i, x, y, z }
  targets() {
    const kc = this.kc, H = this.home, me = this.g.me, out = []; if (!this.active || !H) return out;
    const inside = this.inside();
    (kc.it || []).forEach((e, i) => {
      if (e === 0 && inside && !kc.aw && H.items[i]) { const s = H.items[i]; out.push({ k: 'i', i, x: s.x, z: s.z, y: H.y + K.FLOOR_Y + s.y + ITEMS[i].h + 0.12 }); } else if (e[0] === 4 && K.inHome(H, e[1], e[3]) === inside && !(inside && kc.aw)) out.push({ k: 'i', i, x: e[1], z: e[3], y: e[2] + ITEMS[i].h + 0.3, ground: true });
    });
    if (inside && !kc.aw) H.search.forEach((s, i) => { if (!(kc.se || []).includes(i)) out.push({ k: 's', i, x: s.x, z: s.z, y: H.y + K.FLOOR_Y + s.y + 0.12 }); });
    return out.filter((t) => (inside ? K.roomAt(H, me.x, me.z) === K.roomAt(H, t.x, t.z) : dist(me.x, me.z, t.x, t.z) < 6));
  }
  pickTarget() {
    const g = this.g, me = g.me, H = this.home, inside = this.inside(), ax = me.x + Math.sin(g.camYaw) * 0.75, az = me.z + Math.cos(g.camYaw) * 0.75;
    let best = null, bd = Infinity;
    for (const t of this.targets()) { if (inside ? !K.canReach(H, me.x, me.z, t) : dist(me.x, me.z, t.x, t.z) > 2) continue; const d = dist(ax, az, t.x, t.z); if (d < bd) { bd = d; best = t; } }
    return best;
  }
  // ładujące się kółko na środku ekranu: płynnie liczy czas, a serwer (m.w) tylko je poprawia
  updateRing(dt, m) {
    const R = this.hold && this.ring, el = $('takeRing');
    if (R) {
      if (m.w) { R.seen = true; R.t = Math.max(R.t + dt, m.w[2] * R.dur); } else if (R.seen || (R.wait = (R.wait || 0) + dt) > 1) this.ring = null; // skończone, przerwane albo serwer odmówił
    } else this.ring = null;
    const on = !!(this.ring && R.seen);
    if (on !== this.ringOn) { this.ringOn = on; el.classList.toggle('hidden', !on); }
    if (on) el.style.setProperty('--p', Math.min(1, R.t / R.dur).toFixed(3));
  }
  updateDots(now, inside, thief, kc, m) {
    const on = inside && thief && this.active && m.hl == null, list = on ? this.targets() : [], a = this.dots.geometry.attributes.position;
    this.dots.visible = list.length > 0; list.slice(0, 48).forEach((t, i) => a.setXYZ(i, t.x, t.y, t.z)); a.needsUpdate = true; this.dots.geometry.setDrawRange(0, Math.min(48, list.length));
    const s = on ? this.pickTarget() : null; this.sel.visible = !!s; if (s) this.sel.position.set(s.x, s.y + 0.06 + 0.015 * Math.sin(now * 6), s.z);
  }

  onFx(m) {
    if (!m.k?.startsWith('kb')) return false;
    const g = this.g, d = m.x != null ? dist(g.me.x, g.me.z, m.x, m.z) : 999, k = Math.max(0, 1 - d / 40);
    if (m.k === 'kbDoor' && d < 40) sfx.playDoor();
    else if (m.k === 'kbLoad' && d < 60) { sfx.playThud(0.5 * k + 0.1); sfx.playClick(); } else if (m.k === 'kbBump' && d < 40) { sfx.playThud(k); g.shake = Math.max(g.shake, 0.12 * k); } else if (m.k === 'kbWake' && d < 120) { sfx.playAlert(); setTimeout(() => sfx.playLock(true), 500); } else if (m.k === 'kbSold' && d < 100) { sfx.playCash(); setTimeout(() => sfx.playCash(), 260); }
    return true;
  }
  // obrys przyczepki dla pieszych (game.js → pushOutOfVehicles)
  pushOut(p) {
    const t = this.tr, v = this.truck(); if (!t || !v || Math.abs(p.y - v.y) > 3) return;
    const dx = p.x - t.x, dz = p.z - t.z, s = Math.sin(t.yaw), c = Math.cos(t.yaw), u = dx * c - dz * s, w = dx * s + dz * c, hw = K.TRAILER.hw + 0.6, hl = K.TRAILER.len / 2 + 0.4;
    if (Math.abs(u) >= hw || Math.abs(w) >= hl) return;
    const eu = hw - Math.abs(u), ew = hl - Math.abs(w); let nu = u, nw = w; if (eu < ew) nu = Math.sign(u || 1) * hw; else nw = Math.sign(w || 1) * hl;
    p.x = t.x + nu * c + nw * s; p.z = t.z - nu * s + nw * c;
  }

  // ---------------------------------------------------------------- [E]
  send(a, o = {}) { this.g.net.send({ t: 'kombajn', a, ...o }); }
  useDoor() { this.g.passDoor(() => this.send('door')); }
  context() {
    if (!this.M) return null;
    const g = this.g, me = g.me, m = this.me || {}, kc = this.kc || {}, thief = g.team === 'thieves', H = this.home, inside = this.inside();
    const at = (s, r = K.DOOR_R - 0.1) => dist(me.x, me.z, s.x, s.z) < r && Math.abs(me.y - s.y) < 2;
    if (!thief) return this.copContext(H, inside, at, m, kc);
    const v = this.truck();
    const atDoor = H && this.active && at(inside ? H.inside : H.outside, inside ? 1.3 : undefined);
    if (m.w && this.hold) { const [k, i] = m.w; return { text: `${k === 's' ? `Przeszukujesz ${SEARCH[i].name}` : `Zabierasz: ${ITEMS[i].name}`} · trzymaj [E] i nie ruszaj się` }; }
    const load = v && !inside && this.active && !g.rival('kombajn') && this.tr && K.atTruck(me, v, this.tr);
    const sellCtx = this.sellContext(v);
    if (m.hl != null) {
      const it = ITEMS[m.hl];
      if (sellCtx) return sellCtx;
      if (load) return { text: `[E] Załaduj na pick-upa: ${it.name}`, action: () => this.send('load') };
      if (atDoor) return m.lk ? { text: `{klodka-zamknieta} Drzwi zablokowane jeszcze ${m.lk} s` } : { text: inside ? `[E] Wynieś: ${it.name}` : '[E] Wróć do domku', action: () => this.useDoor() };
      return { text: `Niesiesz: ${it.name} (${fmtM(it.v)}) · ${inside ? 'nie zahacz o ściany i meble' : 'zanieś na pick-upa albo przyczepkę'} · [E] odstaw`, action: () => this.send('load') };
    }
    if (atDoor) {
      if (m.lk) return { text: `{klodka-zamknieta} Drzwi zablokowane jeszcze ${m.lk} s` };
      const t = inside && !kc.aw ? this.pickTarget() : null; // rower stoi blisko drzwi – patrząc na niego, bierze się rower
      if (!t || dist(me.x + Math.sin(g.camYaw) * 0.75, me.z + Math.cos(g.camYaw) * 0.75, t.x, t.z) > 0.7) return { text: inside ? '[E] Wyjdź z domku' : '[E] Wejdź do domku (po cichu, na kucaka)', action: () => this.useDoor() };
    }
    if (sellCtx) return sellCtx;
    const t = this.pickTarget();
    if (t) {
      const it = ITEMS[t.i];
      if (inside && !me.crouch) return { text: 'Kucnij [C], inaczej obudzisz domownika!' };
      const take = () => this.send('take', { k: t.k, i: t.i }), hold = () => { this.hold = true; take(); this.ring = { t: 0, dur: t.k === 's' ? SEARCH[t.i].s : it.s }; }; // v80
      if (t.k === 's') return { text: `Przytrzymaj [E], żeby przeszukać ${SEARCH[t.i].name}`, action: hold };
      const how = it.big ? ' · w ręce, na pakę' : ' · do ekwipunku';
      if (!inside) return { text: `[E] Zabierz: ${it.name} (${fmtM(it.v)})${how}`, action: take }; // leży na dworze – od razu
      return { text: `Przytrzymaj [E], żeby zabrać: ${it.name} (${fmtM(it.v)})${how}`, action: hold };
    }
    if (inside && g.nearestGroundItem()) return null; // rzecz wyrzucona z ekwipunku – podnosi się ją jak wszędzie
    if (inside) return { text: kc.aw ? 'Domownik cię widzi! Wyjdź drzwiami, gdy się odblokują' : `Żółte kropki to rzeczy i schowki · kucaj [C] i podchodź blisko` };
    if (at(this.M.npc, K.NPC_R)) return { text: '[E] Włamywacz – zlecenie „Skok na domek”', action: () => this.open() };
    return null;
  }
  onJob() { return this.active && !this.g.rival('kombajn') && !this.g.laptop.block('kombajn', { action: 1 })?.text; } // zlecenie mojej ekipy?
  sellContext(v) {
    const g = this.g, me = g.me, bag = this.inBag(), job = this.onJob(); if (!job && !bag) return null;
    const t = g.map.targets.find((q) => q.type === 'pawn' && dist(me.x, me.z, q.x, q.z) <= q.r && Math.abs((q.y ?? me.y) - me.y) < 3); if (!t) return null;
    const tr = this.onTruck(), near = job && v && dist(v.x, v.z, me.x, me.z) <= SELL_R && tr.n > 0, own = bag + (job && this.me?.hl != null ? 1 : 0), n = (near ? tr.n : 0) + own;
    if (!n) return tr.n ? { text: `Podjedź pick-upem pod lombard (najwyżej ${SELL_R} m od lady)` } : null;
    if (g.heistByTarget.get(t.id)) return { text: 'Trwa napad na ten lombard, teraz nic tu nie sprzedasz' };
    const sum = fmtM((near ? tr.v : 0) + own * K.ITEM_VALUE);
    return { free: true, text: near ? `[E] Sprzedaj łup z domku: ${n} rzeczy za ${sum} (kończy zlecenie)` : `[E] Sprzedaj łup z domku: ${n} rzeczy za ${sum}`, action: () => this.send('sell') };
  }
  copContext(H, inside, at, m, kc) {
    const g = this.g, me = g.me;
    if (at(this.M.npc, K.NPC_R)) return { text: 'Włamywacz: „Ja? Ja tu tylko na autobus czekam, panie władzo”.' };
    if (!this.active) return null;
    for (const p of g.players.values()) if (p.team === 'thieves' && !p.v && p.st !== 'jailed' && dist(p.x, p.z, me.x, me.z) <= g.setup.cuffRange && (p.st === 'downed' || p.stn || p.hp <= g.setup.cuffHpThreshold)) return null; // kajdanki mają pierwszeństwo
    if (H && at(inside ? H.inside : H.outside)) return { text: inside ? '[E] Wyjdź z domu' : '[E] Wejdź do okradanego domu', action: () => this.useDoor() };
    const t = H && this.targets().filter((q) => q.ground).find((q) => dist(me.x, me.z, q.x, q.z) < 2);
    if (t) return { text: `[E] Zabezpiecz: ${ITEMS[t.i].name}`, action: () => this.send('take', { k: 'i', i: t.i }) };
    const v = this.truck();
    if (v && this.tr && !(v.occ || []).length && K.atTruck(me, v, this.tr) && this.onTruck().n) return { text: '[E] Zabezpiecz pick-up z łupem', action: () => this.send('seize') };
    return null;
  }

  // ---------------------------------------------------------------- okno zlecenia
  open() {
    const g = this.g; document.exitPointerLock?.(); g.mouseDown = false; g.modalKind = 'kombajn';
    this.render(); $('missionModal').classList.remove('hidden');
  }
  render() {
    const g = this.g, m = this.me || {}, lock = g.setup.kombajnLockSec ?? 25;
    $('missionModal').querySelector('h2').textContent = 'Skok na domek';
    let status, can = false;
    if (this.active) status = 'Robota już trwa. Domek jest zaznaczony na mapie [M].';
    else if (m.cd > 0) status = `Włamywacz: „Teraz za gorąco”. Nowe zlecenie za ${fmtWait(m.cd)}.`;
    else { status = 'Włamywacz czeka na odpowiedź. Bierzesz?'; can = true; }
    $('missionBody').innerHTML = `<p class="mission-quote">„Siema. Mam namiar na domek, właściciel śpi jak zabity. Bierzesz mojego pick-upa z przyczepką, wchodzisz na palcach i wynosisz wszystko, co ma jakąś wartość. Potem do lombardu. Tylko go nie obudź, bo cię tam zamknie i zadzwoni po psy.”</p>
      <ul class="mission-list"><li><b>Losowy domek</b> gdzieś na mapie: zielony znacznik i mapa [M]. <b>[E]</b> przy drzwiach – wejście</li>
      <li>W środku tylko <b>na kucaka [C]</b>. Hałasują: chodzenie i bieg, skok, zahaczenie niesioną rzeczą o ścianę lub mebel, cios, strzał. Pasek hałasu pełny = domownik się budzi</li>
      <li><b>${K.N_ITEMS} rzeczy za ${fmtM(K.TOTAL)}</b>: duże (telewizor, lodówka…) niesiesz w rękach po jednej na pakę, a lekkie (laptop, zegarek…) idą do ekwipunku. W każdej szafce coś jest: lekka rzecz albo gotówka</li>
      <li>Rzeczy i szafki: <b>przytrzymaj [E]</b>, aż kółko się zapełni. Puścisz wcześniej i zaczynasz od nowa</li>
      <li><b>[E]</b> przy pace albo przyczepce – załadunek. Potem <b>dowolny lombard</b>: pick-up obok, <b>[E]</b> przy ladzie. Sprzedaż łupu z paki kończy zlecenie, całą kasę dostaje szef misji. Rzeczy z ekwipunku sprzedasz też bez pick-upa</li>
      <li>Obudzisz domownika: policja wie od razu, drzwi <b>zablokowane na ${lock} s</b> i nic więcej nie weźmiesz. Cicha robota: policja dostaje cynk dopiero po ${K.ALERT_AT} wyniesionych rzeczach, a dom zostaje otwarty</li></ul>
      <p class="mission-status ${can ? 'ok' : ''}">${status}</p>`;
    const btn = $('missionAccept'); btn.disabled = !can;
    btn.onclick = () => { this.send('accept'); g.closeMission(); };
  }

  // ---------------------------------------------------------------- HUD
  panel() {
    const g = this.g, kc = this.kc, m = this.me || {}; if (!this.M || !kc || kc.st !== 1 || g.rival('kombajn')) return null;
    const T = this.onTruck(), n = kc.n || 0;
    if (g.team === 'police') return m.al ? { title: '{alarm} WŁAMANIE DO DOMU', pct: n / K.N_ITEMS, html: `${kc.aw ? 'Domownik nie śpi i zablokował drzwi.' : 'Złodzieje wynoszą rzeczy z domu.'} Dom i pick-up z przyczepką są na mapie [M] (czerwone słupy). Złap złodziei albo <b>[E]</b> zabezpiecz pick-up.` } : null;
    const bag = this.inBag();
    const own = [m.hl != null ? `w rękach: ${ITEMS[m.hl].name}` : '', bag ? `w ekwipunku: ${bag} szt. (${fmtM(bag * K.ITEM_VALUE)})` : ''].filter(Boolean).join(', ');
    const line = kc.aw ? '<b style="color:#e5b1b0">Domownik obudzony, policja jedzie! Sprzedajcie to, co macie.</b>' : m.al ? '<b style="color:#e5b1b0">Sąsiad wezwał policję!</b> Dom jest dalej otwarty.' : n ? `Policja nic nie wie. Cynk po ${K.ALERT_AT} rzeczach.` : this.inside() ? 'Cicho i na kucaka! Domownik śpi w sypialni. Ciężkie rzeczy zanieś na pakę albo przyczepkę.' : 'Weź pick-upa z rynku i jedź pod domek (zielony słup, mapa [M]).';
    return { title: 'SKOK NA DOMEK', pct: n / K.N_ITEMS, html: `Wyniesione: <b>${n}/${K.N_ITEMS}</b> · na pick-upie: <b>${T.n} szt. (${fmtM(T.v)})</b>${own ? `<br>Ty: ${own}` : ''}<br>${line}${T.n || bag ? ' Łup sprzedasz w lombardzie [E].' : ''}` };
  }
  bar() {
    const m = this.me || {}; if (!this.active || !this.inside()) return null;
    if (m.lk) return { title: '{klodka-zamknieta} DRZWI ZABLOKOWANE', pr: m.lk / (this.g.setup.kombajnLockSec ?? 25), text: `Domownik dzwoni na policję! Drzwi otworzą się za ${m.lk} s` };
    if (this.g.team !== 'thieves' || this.kc.aw) return null;
    const n = m.nz || 0;
    return { title: n >= 60 ? 'ZARAZ SIĘ OBUDZI!' : n >= 25 ? 'ROBISZ HAŁAS' : 'CICHO', pr: n / 100, text: `Hałas ${n}/100 · ${n >= 60 ? 'zastygnij i poczekaj, aż ucichnie' : 'kucaj [C] i omijaj meble'}`, color: n >= 60 ? '#ef4444' : n >= 25 ? '#f59e0b' : '#22c55e' };
  }
  drawMap(ctx, P, inView, upright, k, full, now, PIN) {
    if (!this.M) return;
    const g = this.g, H = this.home, m = this.me || {}, thief = g.team === 'thieves';
    const at = (x, z, fn) => { const [ex, ey] = P(x, z); if (inView(ex, ey)) upright(ex, ey, fn); };
    if (thief) at(this.M.npc.x, this.M.npc.z, () => pin(ctx, 'misja', PIN * MISSION_PIN, { alpha: !this.active && !m.cd ? 1 : 0.55 }));
    if (!this.active || g.rival('kombajn') || (!thief && !m.al)) return;
    const col = thief ? (this.kc.aw ? '#ef4444' : '#22c55e') : '#ef4444';
    if (H) at(H.b.x, H.b.z, () => { ctx.fillStyle = col; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5 * k; ctx.beginPath(); ctx.moveTo(-7 * k, 0); ctx.lineTo(0, -8 * k); ctx.lineTo(7 * k, 0); ctx.lineTo(5 * k, 0); ctx.lineTo(5 * k, 6 * k); ctx.lineTo(-5 * k, 6 * k); ctx.lineTo(-5 * k, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.globalAlpha = 0.5 + 0.4 * Math.sin(now * 4); ctx.strokeStyle = col; ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.arc(0, -1 * k, 12 * k, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; });
    const v = this.truck(); if (v) at(v.x, v.z, () => waypoint(ctx, k, thief ? '#f59e0b' : '#ef4444', now));
    if (thief && (this.onTruck().n || this.inBag())) for (const t of g.map.targets) if (t.type === 'pawn') at(t.x, t.z, () => { ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.arc(0, 0, (9 + 2 * Math.sin(now * 4)) * k, 0, 7); ctx.stroke(); });
  }
}
