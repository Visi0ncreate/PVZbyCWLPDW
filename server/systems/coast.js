// v68: auto, z którego kierowca wyskoczył albo wysiadł w ruchu – toczy się dalej prosto, hamuje i staje.
// Po drodze zderza się ze ścianami, autami i ludźmi. v.coast = { v: m/s ze znakiem, by: id kierowcy }.
import { VEHICLE_BY_ID, vehicleRadius } from '../../shared/vehicles.js';
import { bodyOf, hitBodies, hitWorld } from '../../shared/collide.js';
import { heightAt, DEEP_WATER } from '../../shared/map.js';
import { CAR_WATER_Y } from '../../shared/physics.js';
import { coastSpeed, toCar } from '../../shared/bail.js';
import { civMass } from '../../shared/npcsim.js';

export function start(g, v, speed, by) {
  if (!['car', 'moto'].includes(VEHICLE_BY_ID[v.def].kind) || v.flooded || Math.abs(speed) < 0.5) return;
  v.coast = { v: speed, by }; v.speed = Math.abs(speed);
}

const spin = (v, b) => { v.coast = null; v.slide = { vx: b.vx, vz: b.vz, w: b.w }; }; // po stłuczce dalej tylko się zsuwa (slideStep)

export function step(g, v, dt) {
  const def = VEHICLE_BY_ID[v.def], n = Math.max(1, Math.ceil(dt / 0.0251)), h = dt / n;
  for (let i = 0; i < n && v.coast; i++) {
    const C = v.coast; C.v = coastSpeed(C.v, h);
    if (!C.v) { v.coast = null; break; }
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw), g0 = heightAt(g.map, v.x, v.z), onGround = v.y - g0 < 0.3;
    const b = bodyOf({ x: v.x + s * C.v * h, z: v.z + c * C.v * h, yaw: v.yaw, vx: s * C.v, vz: c * C.v }, def);
    const wall = hitWorld(g.map, b, v.y + 0.5), hitV = wall || hitOthers(g, v, def, b);
    const lim = g.map.half - 3; b.x = Math.max(-lim, Math.min(lim, b.x)); b.z = Math.max(-lim, Math.min(lim, b.z));
    v.x = b.x; v.z = b.z; v.yaw = b.yaw;
    const g1 = heightAt(g.map, v.x, v.z), y = g1 < DEEP_WATER ? Math.max(g1, CAR_WATER_Y) : g1;
    if (y > v.y || onGround && v.y - y < 0.12 + Math.abs(C.v) * h * 0.4) { // jedzie po ziemi; większy uskok = lot, a spadanie liczy settle()
      v.y = y; const e = 1.3; v.pitch = -Math.atan2(heightAt(g.map, v.x + s * e, v.z + c * e) - heightAt(g.map, v.x - s * e, v.z - c * e), 2 * e); if (Math.abs(v.pitch) > 0.6) v.pitch = 0; v.roll = v.lean = 0;
    }
    if (g1 < DEEP_WATER && v.y <= y + 0.05) { g._vehicles.drown(g, v, g1); v.coast = null; break; }
    if (hitV) {
      spin(v, b);
      const dmg = g._vehicles.crashDamage(g, def, hitV.imp); if (dmg > 0) g._vehicles.damageVehicle(g, v, dmg, null);
      if (!g.vehicles.has(v.id)) return;
      break;
    }
    hitPeople(g, v, def, C);
  }
  v.speed = v.coast ? Math.abs(v.coast.v) : 0;
  g._vehicles.syncOccupants(g, v);
}

function hitOthers(g, v, def, b) {
  for (const o of g.vehicles.values()) {
    const od = VEHICLE_BY_ID[o.def]; if (o === v || !['car', 'moto'].includes(od.kind) || Math.abs(o.y - v.y) > 2 || Math.hypot(o.x - v.x, o.z - v.z) > 9) continue;
    const os = (o.coast ? o.coast.v : o.driver ? o.speed : 0), q = bodyOf({ x: o.x, z: o.z, yaw: o.yaw, vx: o.slide?.vx ?? Math.sin(o.yaw) * os, vz: o.slide?.vz ?? Math.cos(o.yaw) * os }, od), r = hitBodies(b, q, 1);
    if (!r) continue;
    const d = r.other, by = g.players.get(o.driver);
    if (o.driver) { if (by?.npc) g._npcPolice.bump(g, o, d.vx, d.vz); else g.send(o.driver, { t: 'bump', vid: o.id, by: v.id, dvx: +d.vx.toFixed(2), dvz: +d.vz.toFixed(2), w: +d.w.toFixed(2) }); }
    else if (g._vehicles.pushable(o) && !o.flooded) { o.coast = null; o.slide = { vx: q.vx, vz: q.vz, w: q.w }; }
    const dmg = g._vehicles.crashDamage(g, od, r.imp); if (dmg > 0) g._vehicles.damageVehicle(g, o, dmg, null);
    return r;
  }
  for (const c of g.npcs?.cars || []) {
    if (Math.hypot(c.x - v.x, c.z - v.z) > 9) continue;
    const q = bodyOf({ x: c.x, z: c.z, yaw: c.yaw, vx: Math.sin(c.yaw) * (c.speed || 0), vz: Math.cos(c.yaw) * (c.speed || 0) }, def, { hw: c.type.wid / 2, hl: c.half }, civMass(c.type)), r = hitBodies(b, q, 1);
    if (!r) continue;
    g.npcs.hitCar(c.i, -r.nx, -r.nz, r.imp, g.now, { dv: Math.hypot(r.other.vx, r.other.vz), w: r.other.w });
    return r;
  }
  return null;
}

function hitPeople(g, v, def, C) {
  const sp = Math.abs(C.v); if (sp < 3) return;
  const s = Math.sin(v.yaw), c = Math.cos(v.yaw), hw = 1, hl = vehicleRadius(def), on = (q) => { const p = toCar(v, q.x, q.z); return Math.abs(p.l) < hw + 0.3 && Math.abs(p.f) < hl + 0.4; };
  C.hit ||= new Set();
  for (const q of g.players.values()) {
    if (q.id === C.by || q.vehicleId || q.state !== 'alive' || C.hit.has(q.id) || Math.abs(q.y - v.y) > 2 || !on(q)) continue;
    const by = g.players.get(C.by); C.hit.add(q.id); if (by && g.same(by, q)) continue; // swoich nie rani, tak jak przy taranowaniu
    g._combat.applyDamage(g, q, Math.min(80, sp * 3.5 * Math.min(2, def.mass + 0.5)), C.by, { ram: true });
  }
  (g.npcs?.peds || []).forEach((q, i) => { const k = 'n' + i; if (C.hit.has(k) || Math.abs(q.x - v.x) > 5 || Math.abs(q.z - v.z) > 5 || !on(q)) return; C.hit.add(k); g.npcs.hitPed(i, s * C.v, c * C.v, g.now); });
}
