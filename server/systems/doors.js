// v35: drzwi baz. Budynek komendy i kryjówek ma zamknięte drzwi: [E] przenosi gracza na drugą stronę.
// Do bazy przeciwnika wchodzi się na tych samych zasadach co na jej teren (pościg / kolega w areszcie);
// wyjść można zawsze.
import { baseDoorNear } from '../../shared/map.js';

const DOOR_COOLDOWN = 0.5; // s – podwójne naciśnięcie nie wraca od razu na drugą stronę

// out – dokąd chce przejść klient (true: na zewnątrz); gdy gracz już tam jest, nic się nie dzieje
export function use(g, p, out) {
  if (p.state !== 'alive' || p.vehicleId || p.climb || p.perch != null || p.pallet != null || p.haul != null) return;
  if ((p.doorAt || 0) > g.now - DOOR_COOLDOWN) return;
  const n = baseDoorNear(g.map, p.x, p.z, p.y);
  if (!n || (out != null && !!out !== n.inside)) return;
  if (!n.inside && !g.isOwnBase(p, n.b) && !g.canEnterBase(p, n.b)) return g.notifyPlayer(p, { kind: 'error', text: g.baseDeniedText(p) });
  p.doorAt = g.now;
  const to = n.inside ? n.b.door.out : n.b.door.in;
  g.teleport(p, to.x, null, to.z, to.yaw);
  g.fx({ k: 'door', x: n.b.door.x, y: n.b.door.y + 1, z: n.b.door.z });
  return true;
}
