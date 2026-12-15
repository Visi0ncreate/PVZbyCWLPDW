// v11: misja „Przewóz tajnego towaru” (port rybacki → latarnia morska).
// Jedna misja naraz na całą rundę (wspólna dla wszystkich graczy):
//   1. złodziej przyjmuje zlecenie u rybaka w porcie,
//   2. w hangarze pojawia się bus (VMAX 90 km/h), na mapie złodziei – trasa do latarni,
//   3. po przejechaniu 30% trasy policja dostaje (raz) zgłoszenie i widzi trasę,
//   4. bus zaparkowany na znaczniku przy latarni i oddany = $30 000 do sejfu drużyny (raz),
//   5. potem 200 s przerwy do następnego zlecenia (także po porażce).
// Postęp liczy serwer z pozycji busa: tylko jazda wzdłuż trasy (do 35 m od niej) go zwiększa.
import { TEAMS } from '../../shared/config.js';
import { MISSION_VAN } from '../../shared/vehicles.js';
import { dist } from '../../shared/geom.js';
import { heightAt } from '../../shared/map.js';

const fmt = (v) => '$' + Math.round(v).toLocaleString('pl-PL');

export function initMission(g) {
  g.mission = { state: 'idle', no: 0, by: null, vanId: null, startedAt: 0, s: 0, alerted: false, readyAt: g.now, emptySince: 0, parkedAt: 0 };
}

// Pozycja na trasie: najbliższy punkt w oknie wokół dotychczasowego postępu (nie da się „przeskoczyć” trasy na skróty).
export function routeProgress(route, cum, x, z, sPrev, back = 60, ahead = 160) {
  let best = null;
  for (let i = 0; i < route.length - 1; i++) {
    if (cum[i + 1] < sPrev - back || cum[i] > sPrev + ahead) continue;
    const [ax, az] = route[i], [bx, bz] = route[i + 1];
    const vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / l2));
    const d = Math.hypot(x - ax - vx * t, z - az - vz * t), s = cum[i] + t * Math.sqrt(l2);
    if (s < sPrev - back || s > sPrev + ahead) continue;
    if (!best || d < best.d) best = { d, s };
  }
  return best;
}

export function npcNear(g, p) {
  const n = g.map.mission.npc;
  return dist(p.x, p.z, n.x, n.z) <= g.cfg.npcRadius + 1;
}

export function start(g, p) {
  const M = g.mission, def = g.map.mission;
  if (p.team !== TEAMS.THIEVES) return g.notifyPlayer(p, { kind: 'error', text: 'Rybak nie ma zleceń dla policji.' });
  if (p.state !== 'alive' || p.vehicleId) return;
  if (!npcNear(g, p)) return g.notifyPlayer(p, { kind: 'error', text: 'Podejdź do rybaka w porcie.' });
  if (M.state === 'active') return g.notifyPlayer(p, { kind: 'error', text: 'Transport już trwa.' });
  if (M.readyAt > g.now) return g.notifyPlayer(p, { kind: 'error', text: `Następne zlecenie za ${Math.ceil(M.readyAt - g.now)} s.` });
  // bus w hangarze (jeśli coś tam stoi, i tak go stawiamy – hangar jest pusty poza misją)
  const vp = def.van;
  const v = {
    id: g.nextVehicleId++, def: MISSION_VAN.id, team: TEAMS.THIEVES, owner: null, mission: true,
    x: vp.x, y: heightAt(g.map, vp.x, vp.z), z: vp.z, yaw: vp.yaw, speed: 0, lean: 0, pitch: 0, roll: 0,
    hp: MISSION_VAN.hp, driver: null, occupants: new Array(MISSION_VAN.seats).fill(null), siren: false,
  };
  g.vehicles.set(v.id, v);
  Object.assign(M, { state: 'active', no: M.no + 1, by: p.id, vanId: v.id, startedAt: g.now, s: 0, alerted: false, emptySince: g.now, parkedAt: 0 });
  g.notifyPlayer(p, { kind: 'mission', text: `Zlecenie przyjęte: ${def.name}. Bus czeka w starym hangarze obok. Jedź wyznaczoną trasą do latarni morskiej (na mapie [M]).`, ttl: 14 });
  g.notifyTeam(TEAMS.THIEVES, { kind: 'mission', text: `${p.name} przyjął zlecenie: ${def.name} – port rybacki → latarnia morska.` });
  return v;
}

// Zakończenie: nagroda tylko przy 'delivered' i tylko raz (stan zmienia się przed wypłatą).
function finish(g, ok, why) {
  const M = g.mission;
  if (M.state !== 'active') return false;
  const vanId = M.vanId;
  M.state = 'idle'; M.vanId = null; M.readyAt = g.now + g.cfg.missionCooldownSec;
  if (g.vehicles.has(vanId)) g._vehicles.despawn(g, vanId);
  if (ok) {
    g.teamBank += g.cfg.missionReward;
    g.stats.missions = (g.stats.missions || 0) + 1;
    g.stats.deposited += g.cfg.missionReward;
    g.notifyTeam(TEAMS.THIEVES, { kind: 'missionDone', text: `Transport dostarczony! ${fmt(g.cfg.missionReward)} trafia do sejfu drużyny.`, ttl: 12 });
    g.notifyTeam(TEAMS.POLICE, { kind: 'missionEnd', text: 'Tajny towar dotarł do latarni morskiej – przemytnicy wygrali.' });
  } else {
    g.stats.missionsFailed = (g.stats.missionsFailed || 0) + 1;
    g.notifyTeam(TEAMS.THIEVES, { kind: 'heistFail', text: `Transport nieudany: ${why}.` });
    if (M.alerted) g.notifyTeam(TEAMS.POLICE, { kind: 'missionEnd', text: `Przemyt udaremniony: ${why}.` });
  }
  return true;
}

// Oddanie busa: kierowca-złodziej, bus na znaczniku przy latarni, prawie stoi, trasa przejechana.
export function deliver(g, p) {
  const M = g.mission, def = g.map.mission;
  if (M.state !== 'active' || p.team !== TEAMS.THIEVES || p.vehicleId !== M.vanId) return;
  const v = g.vehicles.get(M.vanId);
  if (!v || v.driver !== p.id) return;
  if (dist(v.x, v.z, def.drop.x, def.drop.z) > def.drop.r + 1) return g.notifyPlayer(p, { kind: 'error', text: 'Zaparkuj bus na znaczniku przy latarni.' });
  if (Math.abs(v.speed) > 1.5) return g.notifyPlayer(p, { kind: 'error', text: 'Zatrzymaj bus.' });
  if (M.s < def.length * g.cfg.missionMinRouteShare) return g.notifyPlayer(p, { kind: 'error', text: 'Musisz przejechać wyznaczoną trasą.' });
  p.missions = (p.missions || 0) + 1;
  finish(g, true);
}

export function update(g, now) {
  const M = g.mission, def = g.map.mission;
  if (M.state !== 'active') return;
  const v = g.vehicles.get(M.vanId);
  if (!v) return finish(g, false, 'bus został zniszczony');
  // postęp na trasie
  const r = routeProgress(def.route, def.cum, v.x, v.z, M.s);
  if (r && r.d < g.cfg.missionRouteTolerance && r.s > M.s) M.s = Math.min(def.length, r.s);
  M.off = !r || r.d >= g.cfg.missionRouteTolerance;
  if (!M.alerted && M.s >= def.length * g.cfg.missionAlertShare) {
    M.alerted = true;
    const drv = v.driver && g.players.get(v.driver);
    g.notifyTeam(TEAMS.POLICE, { kind: 'missionAlert', text: 'ZGŁOSZENIE: podejrzany bus przewozi tajny towar z portu do latarni morskiej! Trasa na mapie [M].', x: v.x, z: v.z, ttl: 40 });
    g.notifyTeam(TEAMS.THIEVES, { kind: 'warn', text: 'Ktoś doniósł policji o transporcie – policja zna trasę!' });
    if (drv) drv.flaggedUntil = Math.max(drv.flaggedUntil || 0, now + 8);
  }
  // porzucony bus (nikt nie prowadzi) – po czasie zlecenie przepada
  if (v.driver) M.emptySince = 0;
  else if (!M.emptySince) M.emptySince = now;
  else if (now - M.emptySince > g.cfg.missionAbandonSec) finish(g, false, 'bus porzucony');
}

export function snapshot(g, p) {
  const M = g.mission, def = g.map.mission;
  const thief = p.team === TEAMS.THIEVES;
  const o = { st: M.state === 'active' ? 1 : 0, cd: Math.max(0, Math.ceil(M.readyAt - g.now)) };
  if (M.state === 'active') {
    o.al = M.alerted ? 1 : 0;
    if (thief || M.alerted) { o.pr = Math.round((M.s / def.length) * 1000) / 1000; o.vid = M.vanId; }
    if (thief) { o.by = M.by; o.off = M.off ? 1 : 0; }
  }
  return o;
}
