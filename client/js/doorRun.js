// v68: [E] przy pojeździe – postać sama biegnie dookoła auta do właściwych drzwi i dopiero tam wsiada.
// To zwykły ruch gracza (ta sama fizyka i wysyłka), więc inni widzą bieg, a po drodze można go trafić albo zatrzymać.
import { BAIL_MIN, doorSpot, fromCar, pathLen, pathToDoor, seatSide, toCar } from '/shared/bail.js';

const NEAR = 0.3, MAX_SEC = 5, WAIT = 0.7;
export class DoorRun {
  constructor(game) { this.g = game; this.on = null; }
  // Zwraca false, gdy biec nie ma po co (łódź, samolot, gracz na dachu auta) – wtedy wsiada się od razu jak dotąd.
  start(v, now) {
    const me = this.g.me; if (!['car', 'moto', 'heli'].includes(v.def.kind) || me.y - v.y > 0.8 || me.swim || me.perch || me.ladder) return false;
    this.on = { vid: v.id, t0: now, side: null, tried: 0, best: Infinity, bestAt: now, sent: 0, flip: 1 }; return true;
  }
  cancel() { this.on = null; }
  // Podmienia sterowanie na bieg do drzwi. Zwraca kierunek, w który patrzy postać, albo null.
  step(inp, now) {
    const R = this.on; if (!R) return null;
    const g = this.g, me = g.me, v = g.vehicles.get(R.vid);
    if (!v || g.snap.me.st !== 'alive' || g.snap.me.stun > 0 || v.lk || now - R.t0 > MAX_SEC + WAIT) return this.end();
    const seat = v.drv ? (v.occ || []).findIndex((id, i) => i > 0 && !id) : 0, k = seat > 0 ? seat : v.drv ? 1 : 0, at = toCar(v, me.x, me.z);
    if (Math.hypot(at.l, at.f) > 13) return this.end();
    inp.jump = inp.crouch = false; g.crouched = false; inp.f = inp.r = 0;
    // motocykl i helikopter: z tej strony, z której się podchodzi
    const own = v.def.kind === 'car' ? seatSide(k) : R.near ||= at.l >= 0 ? 1 : -1, to = doorSpot(v.def, k, own * R.flip), path = pathToDoor(v.def, at, to), left = pathLen(at, path), w = fromCar(v, path[0].l, path[0].f);
    if (R.sent) { if (now - R.sent > WAIT) return this.end(); return Math.atan2(v.x - me.x, v.z - me.z); }
    if (left < R.best - 0.25) { R.best = left; R.bestAt = now; }
    const stuck = now - R.bestAt > 0.6;
    if (stuck && !R.tried && left > 1 && v.def.kind === 'car') { R.tried = 1; R.flip = -1; R.best = Infinity; R.bestAt = now; } // drzwi zastawione – drugimi
    else if (left < NEAR || stuck || now - R.t0 > MAX_SEC) { R.sent = now; g.net.send({ t: 'enter', id: v.id }); me.vx = me.vz = 0; return Math.atan2(v.x - me.x, v.z - me.z); }
    const dir = Math.atan2(w.x - me.x, w.z - me.z);
    inp.f = left < 0.8 ? 0.6 : 1; inp.yaw = dir; inp.sprint = left > 1.5 && Math.abs(v.s || 0) < BAIL_MIN * 4;
    return dir;
  }
  end() { this.on = null; return null; }
}
