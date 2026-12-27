// Kradzież auta NPC (zasady: shared/carjack.js). Obie drużyny; liczą się tylko łom i pałka.
import { VEHICLE_BY_ID, vehicleSize } from '../../shared/vehicles.js';
import { atFront, facing, JACK_HITS, JACK_OPEN, JACK_SPEED } from '../../shared/carjack.js';
import { doorSpot, fromCar } from '../../shared/bail.js';
import { heightAt, resolveCircle } from '../../shared/map.js';
import { dist } from '../../shared/geom.js';
import * as heat from './heat.js';

const IDLE = 90, NEAR = 80, MAX = 14; // puste auto znika po IDLE s bez ludzi w promieniu NEAR; najwyżej MAX pustych naraz

// Cios (dx, dz) gracza p. Zwraca true, gdy trafił w maskę auta NPC.
export function strike(g, p, dx, dz) {
  let c = null, bd = Infinity;
  for (const q of g.npcs?.cars || []) {
    if (q.wreckUntil > g.now || Math.abs(q.x - p.x) > 9 || Math.abs(q.z - p.z) > 9 || Math.abs(q.speed) > JACK_SPEED) continue;
    const d = atFront(q, q.type, p.x, p.z);
    if (d >= 0 && d < bd && facing(q, p.x, p.z, dx, dz) && Math.abs(heightAt(g.map, q.x, q.z) - p.y) < 2) { bd = d; c = q; }
  }
  if (!c) return false;
  const nose = fromCar(c, 0, c.half);
  g.fx({ k: 'clang', x: nose.x, y: heightAt(g.map, nose.x, nose.z) + 0.8, z: nose.z });
  if (c.type.bus) { g.notifyPlayer(p, { kind: 'error', text: 'Autobusu nie da się ukraść.' }); return true; }
  if (g.npcs.strikeCar(c.i, g.now) >= JACK_HITS) take(g, p, c);
  return true;
}

function take(g, p, c) {
  const def = VEHICLE_BY_ID['n_' + c.type.id], y = heightAt(g.map, c.x, c.z);
  const v = {
    id: g.nextVehicleId++, def: def.id, team: def.team, owner: null, civ: c.i,
    x: c.x, y, z: c.z, yaw: c.yaw, speed: 0, lean: 0, pitch: 0, roll: 0,
    hp: Math.max(1, def.hp * c.hp / 100), driver: null, occupants: new Array(def.seats).fill(null), siren: false,
    locked: true, openAt: g.now + JACK_OPEN,
  };
  // kierowca wysiada lewymi drzwiami, a gdy stoi przy nich mur – prawymi
  const size = vehicleSize(def), door = [1, -1].map((side) => fromCar(v, doorSpot(def, 0, side).l, doorSpot(def, 0).f)).find((w) => !resolveCircle(g.map, w.x, w.z, 0.3, y + 0.5).hit) || fromCar(v, doorSpot(def, 0).l, 0);
  const viewers = [...g.players.values()].filter((q) => q.connected && !q.npc);
  g.npcs.takeCar(c.i, g.now); g.npcs.dropDriver(v, size, door, g.now, viewers);
  g.vehicles.set(v.id, v);
  heat.add(g, p, g.cfg.heat.carTheft);
  g.notifyPlayer(p, { kind: 'info', text: 'Kierowca wysiada – auto jest twoje. Wsiadaj!' });
}

export function update(g, now) {
  const idle = [];
  for (const v of g.vehicles.values()) {
    if (v.civ == null) continue;
    if (v.openAt && now >= v.openAt) { v.openAt = 0; v.locked = false; }
    if (v.occupants.some(Boolean) || v.openAt) { v.idleAt = null; continue; }
    v.leftAt = v.idleAt == null ? now : v.leftAt; v.idleAt ??= now;
    if ([...g.players.values()].some((q) => q.connected && !q.npc && dist(q.x, q.z, v.x, v.z) < NEAR)) v.idleAt = now; // ktoś jest obok
    if (now - v.idleAt > IDLE) g._vehicles.despawn(g, v.id); else idle.push(v);
  }
  idle.sort((a, b) => a.leftAt - b.leftAt).slice(0, Math.max(0, idle.length - MAX)).forEach((v) => g._vehicles.despawn(g, v.id));
}
