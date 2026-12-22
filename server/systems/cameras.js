// Fotoradary: złodziej-kierowca jadący szybciej niż limit w pobliżu radaru
// natychmiast wysyła policji powiadomienie z lokalizacją i kierunkiem jazdy.
import { dist, compassFromVec, COMPASS_PL } from '../../shared/geom.js';
import { VEHICLE_BY_ID, KMH } from '../../shared/vehicles.js';
import { TEAMS } from '../../shared/config.js';
import { heightAt } from '../../shared/map.js';

export function update(g, now) {
  const limit = g.cfg.cameraSpeedLimitKmh * KMH;
  for (const cam of g.map.cameras) {
    if ((g.cameraReadyAt.get(cam.id) || 0) > now) continue;
    for (const v of g.vehicles.values()) {
      if (!v.driver || g._vehicles.vehTeam(g, v) !== TEAMS.THIEVES) continue; // policji nie zgłaszamy
      const def = VEHICLE_BY_ID[v.def];
      if (def.kind === 'heli' && v.y - heightAt(g.map, v.x, v.z) > 2) continue;     // helikopter leci nad radarem
      if (Math.abs(v.speed) <= limit) continue;
      if (dist(v.x, v.z, cam.rx, cam.rz) > g.cfg.cameraRadius) continue;
      flash(g, cam, v, def, now);
      break;
    }
  }
}

export function flash(g, cam, v, def, now) {
  g.cameraReadyAt.set(cam.id, now + g.cfg.cameraCooldownSec);
  g.stats.cameraFlashes++;
  const vx = Math.sin(v.yaw) * Math.sign(v.speed), vz = Math.cos(v.yaw) * Math.sign(v.speed);
  const dir = compassFromVec(vx, vz);
  // W stronę którego miasteczka/bazy jedzie? Wybieramy koniec drogi radaru zgodny z kierunkiem.
  const road = g.map.roads[cam.roadId];
  const toB = (road.bx - road.ax) * vx + (road.bz - road.az) * vz > 0;
  const destId = toB ? road.to : road.from;
  const dest = typeof destId === 'number' ? g.map.towns[destId].name : destId === 'police' ? 'siedziby policji' : 'bazy złodziei';
  const near = g.map.towns.reduce((a, t) => (dist(t.x, t.z, cam.x, cam.z) < dist(a.x, a.z, cam.x, cam.z) ? t : a)).name; // fotoradary nie mają numerów na mapie
  const kmh = Math.round(Math.abs(v.speed) / KMH);
  g.notifyTeam(TEAMS.POLICE, {
    kind: 'camera', cam: cam.id, x: cam.rx, z: cam.rz, dir, ttl: 25,
    text: `FOTORADAR (okolica: ${near}): ${def.name}, ${kmh} km/h, kierunek ${COMPASS_PL[dir]} → ${dest}.`,
  });
  const drv = g.players.get(v.driver);
  for (const pid of v.occupants) {
    const q = pid && g.players.get(pid);
    if (q) { q.flaggedUntil = Math.max(q.flaggedUntil, now + 15); g.notifyPlayer(q, { kind: 'warn', text: `Błysk fotoradaru (${kmh} km/h)! Policja wie, gdzie jedziesz.` }); }
  }
  return drv;
}
