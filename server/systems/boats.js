// v55: łódki dla każdego (map.freeBoats). Zniszczona wraca po RESPAWN s, porzucona daleko od swojego miejsca – po IDLE s bez ludzi w pobliżu.
import { FREE_BOAT } from '../../shared/vehicles.js';
import { WATER_LEVEL } from '../../shared/map.js';
import { dist } from '../../shared/geom.js';

const RESPAWN = 60, IDLE = 120, NEAR = 120, HOME = 25;

function spawn(g, b) {
  const v = { id: g.nextVehicleId++, def: FREE_BOAT.id, team: FREE_BOAT.team, owner: null, x: b.spot.x, y: WATER_LEVEL, z: b.spot.z, yaw: b.spot.yaw, speed: 0, lean: 0, pitch: 0, roll: 0,
    hp: FREE_BOAT.hp, driver: null, occupants: new Array(FREE_BOAT.seats).fill(null), siren: false, locked: false };
  g.vehicles.set(v.id, v); b.vid = v.id; b.goneAt = b.idleAt = null;
}
export function init(g) {
  g.boats = (g.map.freeBoats || []).map((spot) => ({ spot }));
  for (const b of g.boats) spawn(g, b);
}
export function update(g, now) {
  for (const b of g.boats) {
    const v = g.vehicles.get(b.vid);
    if (!v) { b.goneAt ??= now; if (now - b.goneAt > RESPAWN) spawn(g, b); continue; }
    const used = v.occupants.some(Boolean) || dist(v.x, v.z, b.spot.x, b.spot.z) < HOME || [...g.players.values()].some((p) => p.connected && dist(p.x, p.z, v.x, v.z) < NEAR);
    if (used) b.idleAt = null; else if (now - (b.idleAt ??= now) > IDLE) { g.vehicles.delete(v.id); spawn(g, b); }
  }
}
