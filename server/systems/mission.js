// Misja „Robota dla Ślusarza” (v11 przewóz busem, v19 łódź + samolot + lądowanie na wieżowcu).
// Jedna misja naraz na całą rundę (wspólna dla drużyny złodziei):
//   1. złodziej przyjmuje zlecenie u Ślusarza w porcie rybackim,
//   2. VAN: w hangarze pojawia się bus (VMAX 90 km/h), trzeba nim przejechać wyznaczoną trasą do latarni
//      i oddać go na znaczniku [E]; po 30% trasy policja dostaje (raz) zgłoszenie i widzi trasę,
//   3. SEA: przy pomoście latarni cumuje łódź (kłódka – 3 uderzenia łomem), a na pasie startowym na morzu
//      stoi samolot (10 uderzeń łomem); łodzią płynie się na pas,
//   4. PLANE: po rozbiciu zamka samolotu policja dostaje zgłoszenie; trzeba wylądować na dachu jednego
//      z dwóch wieżowców w Jaśle (v30: wystarczy nadlecieć nad wyższy – samolot sam parkuje) → 35% celu złodziei do sejfu + paralotnia dla załogi,
//   5. każde uderzenie samolotu w budynek / wodę = wybuch: załoga ginie i odradza się w losowej kryjówce,
//      misja przepada (odszkodowanie tylko jeśli planeCrashShare > 0),
//   6. potem przerwa do następnego zlecenia (także po porażce).
import { TEAMS, fmtWait } from '../../shared/config.js';
import { MISSION_VAN, MISSION_BOAT, MISSION_PLANE, VEHICLE_BY_ID, meleeHitsHull } from '../../shared/vehicles.js';
import { dist } from '../../shared/geom.js';
import { heightAt, deckAt, WATER_LEVEL } from '../../shared/map.js';
import * as heat from './heat.js'; // v69
import { noteThiefStopped as lysyStopped } from './lysy.js';

const fmt = (v) => '$' + Math.round(v).toLocaleString('pl-PL');
const STAGE_NO = { van: 1, sea: 2, plane: 3 };

export function initMission(g) {
  g.mission = { state: 'idle', stage: null, no: 0, by: null, vanId: null, boatId: null, planeId: null, startedAt: 0, s: 0, alerted: false, planeAlerted: false,
    readyAt: g.now, emptySince: 0, parkedAt: 0 };
}

export const rewardFor = (g) => Math.round(g.cfg.lootThreshold * g.cfg.missionRewardShare);

// v24: nagroda dla policjanta, który udaremnił misję złodziei. „Udaremnił” = w ostatnich missionStopWindowSec
// uderzył pojazd misji albo powalił złodzieja, który ją robił (g.missionStop[key], ustawiane w noteStop),
// albo zrobił to wprost (np. uratował Artura – wtedy cop podany jawnie).
const STOP_KEY = { m_van: 'mission', m_boat: 'mission', m_plane: 'mission', m_truck: 'volcano', m_rotex: 'rotex', m_pickup: 'kombajn' };
export function noteStop(g, key, cop) {
  if (!key || !cop || cop.team !== TEAMS.POLICE) return;
  (g.missionStop || (g.missionStop = {}))[key] = { pid: cop.id, at: g.now };
}
// złodziej powalony przez policjanta: jeśli robił misję (prowadził ją, siedział w jej pojeździe, niósł Artura)
export function noteThiefDowned(g, q, cop) {
  if (!cop || cop.team !== TEAMS.POLICE || q.team !== TEAMS.THIEVES) return;
  const v = q.vehicleId != null ? g.vehicles.get(q.vehicleId) : null;
  const vk = missionKeyOfVehicle(v);
  if (vk) noteStop(g, vk, cop);
  if (g.mission?.state === 'active' && g.mission.by === q.id) noteStop(g, 'mission', cop);
  if (g.volcano?.state === 'active' && (g.volcano.by === q.id || g.volcano.mam?.pid === q.id)) noteStop(g, 'volcano', cop);
  lysyStopped(g, q, cop); // v27: misja Łysego – policjant dostanie traktor
  g._kombajn?.noteThiefDowned(g, q, cop); // v44: złodziej z ekipy od Kombajna
  g._rotex?.noteThiefDowned(g, q, cop); // v29: złodziej z dostawy z Rotexu (np. z paletą)
}
export function missionKeyOfVehicle(v) { return v ? STOP_KEY[v.def] || null : null; }
export function payStopper(g, key, name, cop = null) {
  const rec = g.missionStop?.[key];
  if (g.missionStop) delete g.missionStop[key];
  if (!cop && rec && g.now - rec.at <= g.cfg.missionStopWindowSec) cop = g.players.get(rec.pid);
  const pay = g.cfg.missionStopReward || 0;
  if (!cop || cop.team !== TEAMS.POLICE || pay <= 0) return null;
  cop.money += pay; cop.stops = (cop.stops || 0) + 1; // v25: ranking
  g.notifyPlayer(cop, { kind: 'loot', text: `Udaremniłeś misję „${name}”! Nagroda: +${fmt(pay)}.`, ttl: 10 });
  g.notifyTeam(TEAMS.POLICE, { kind: 'info', text: `${cop.name} udaremnił misję złodziei „${name}” (+${fmt(pay)}).` });
  return cop;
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

function spawn(g, def, pos, y, extra = {}) {
  const v = {
    id: g.nextVehicleId++, def: def.id, team: TEAMS.THIEVES, owner: null, mission: true,
    x: pos.x, y, z: pos.z, yaw: pos.yaw, speed: 0, lean: 0, pitch: 0, roll: 0,
    hp: def.hp, driver: null, occupants: new Array(def.seats).fill(null), siren: false, ...extra,
  };
  g.vehicles.set(v.id, v);
  return v;
}

export function start(g, p) {
  const M = g.mission, def = g.map.mission;
  if (!g.mine(p)) return g.notifyPlayer(p, { kind: 'error', text: 'Rybak nie ma zleceń dla policji.' });
  if (p.state !== 'alive' || p.vehicleId) return;
  if (!npcNear(g, p)) return g.notifyPlayer(p, { kind: 'error', text: 'Podejdź do Rybaka w porcie.' });
  if (M.state === 'active') return g.notifyPlayer(p, { kind: 'error', text: 'Robota dla Rybaka już trwa.' });
  if (M.readyAt > g.now) return g.notifyPlayer(p, { kind: 'error', text: `Następne zlecenie za ${fmtWait(M.readyAt - g.now)}.` });
  // bus w hangarze (jeśli coś tam stoi, i tak go stawiamy – hangar jest pusty poza misją)
  if (g.missionStop) delete g.missionStop.mission; // v34: stary „strzał” policjanta nie liczy się do nowej roboty
  const vp = def.van;
  const v = spawn(g, MISSION_VAN, vp, heightAt(g.map, vp.x, vp.z));
  Object.assign(M, { state: 'active', stage: 'van', no: M.no + 1, by: p.id, vanId: v.id, boatId: null, planeId: null, startedAt: g.now, s: 0,
    alerted: false, planeAlerted: false, emptySince: g.now, parkedAt: 0 });
  g.notifyPlayer(p, { kind: 'mission', text: `Zlecenie przyjęte: ${def.name}. Bus czeka w starym hangarze obok. Jedź wyznaczoną trasą do latarni morskiej (na mapie [M]).`, ttl: 14 });
  g.notifyTeam(TEAMS.THIEVES, { kind: 'mission', text: `${p.name} przyjął robotę dla Rybaka: bus z portu do latarni, potem łódź i samolot.` });
  return v;
}

// Zakończenie: nagroda tylko przy sukcesie i tylko raz (stan zmienia się przed wypłatą).
function finish(g, ok, why, crew = []) {
  const M = g.mission;
  if (M.state !== 'active') return false;
  const ids = [M.vanId, M.boatId, M.planeId];
  M.state = 'idle'; M.stage = null; M.vanId = M.boatId = M.planeId = null; M.readyAt = g.now + (ok ? g.cfg.missionCooldownSec : g.cfg.missionFailSec);
  for (const id of ids) if (id != null && g.vehicles.has(id)) g._vehicles.despawn(g, id);
  if (ok) {
    // v24: nagroda jako gotówka załogi (po równo), a nie do sejfu – nie liczy się do celu złodziei
    const reward = rewardFor(g);
    const thieves = crew.filter((q) => q && g.mine(q));
    const S = [...g.squads.values()].find((q) => q.job === 'mission' && q.on && (M.side == null || q.side === M.side)); // v74: zaproszona ekipa dzieli się po równo, także ci, dla których zabrakło miejsca w samolocie
    const squad = S && S.m.size > 1 ? [...S.m].map((id) => g.players.get(id)).filter((q) => q?.connected && q.state !== 'jailed') : [];
    const payees = squad.length ? squad : thieves.length ? thieves : [g.players.get(M.by)].filter(Boolean);
    const each = payees.length ? Math.floor(reward / payees.length) : 0;
    for (const q of payees) { q.money += each; q.stolen += each; q.missions = (q.missions || 0) + 1; heat.add(g, q, g.cfg.heat.missionDone); g.notifyPlayer(q, { kind: 'loot', text: `Rybak płaci: +${fmt(each)} gotówki dla ciebie.` }); }
    g.stats.missions = (g.stats.missions || 0) + 1;
    g.stats.totalLoot += each * payees.length;
    g.notifyTeam(TEAMS.THIEVES, { kind: 'missionDone', text: `Samolot wylądował na dachu ${why}! ${fmt(reward)} gotówki dla załogi (${payees.map((q) => q.name).join(', ')}) i paralotnie.`, ttl: 14 });
    g.notifyTeam(TEAMS.POLICE, { kind: 'missionEnd', end: 'mission', text: `Skradziony samolot wylądował na dachu ${why} – złodzieje wygrali tę robotę.` });
  } else {
    g.stats.missionsFailed = (g.stats.missionsFailed || 0) + 1;
    g.notifyTeam(TEAMS.THIEVES, { kind: 'heistFail', text: `Robota dla Rybaka nieudana: ${why}.` });
    if (M.alerted || M.planeAlerted) g.notifyTeam(TEAMS.POLICE, { kind: 'missionEnd', end: 'mission', text: `Akcja złodziei udaremniona: ${why}.` });
    payStopper(g, 'mission', 'Robota dla Rybaka');
  }
  return true;
}

// Oddanie busa: kierowca-złodziej, bus na znaczniku przy latarni, prawie stoi, trasa przejechana.
// v19: zamiast nagrody – przy pomoście latarni cumuje łódź, a na pasie na morzu staje samolot.
export function deliver(g, p) {
  const M = g.mission, def = g.map.mission;
  if (M.state !== 'active' || M.stage !== 'van' || !g.mine(p) || p.vehicleId !== M.vanId) return;
  const v = g.vehicles.get(M.vanId);
  if (!v || v.driver !== p.id) return;
  if (dist(v.x, v.z, def.drop.x, def.drop.z) > def.drop.r + 1) return g.notifyPlayer(p, { kind: 'error', text: 'Zaparkuj bus na znaczniku przy latarni.' });
  if (Math.abs(v.speed) > 1.5) return g.notifyPlayer(p, { kind: 'error', text: 'Zatrzymaj bus.' });
  if (M.s < def.length * g.cfg.missionMinRouteShare) return g.notifyPlayer(p, { kind: 'error', text: 'Musisz przejechać wyznaczoną trasą.' });
  p.missions = (p.missions || 0) + 1;
  g._vehicles.despawn(g, M.vanId);
  M.vanId = null;
  const boat = spawn(g, MISSION_BOAT, def.boat, WATER_LEVEL, { locked: true, lockHits: 0 });
  const plane = spawn(g, MISSION_PLANE, def.plane, def.plane.y, { locked: true, lockHits: 0 });
  Object.assign(M, { stage: 'sea', boatId: boat.id, planeId: plane.id, emptySince: g.now });
  g.notifyTeam(TEAMS.THIEVES, { kind: 'mission', text: `Towar u celu. Przy pomoście latarni stoi łódź – rozbij kłódkę łomem (${MISSION_BOAT.lockHits} uderzenia) i płyń na pas startowy na morzu po samolot. Zacumuj w kręgu przy pasie.`, ttl: 16 });
}

// v19: uderzenie łomem w zamkniętą łódź / samolot z misji (wywoływane z combat.shoot).
export function crowbarHit(g, p, ox, oy, oz, dx, dy, dz, range) {
  const M = g.mission;
  if (M.state !== 'active' || !g.mine(p) || (M.side ?? p.crew) !== p.crew) return false;
  for (const id of [M.boatId, M.planeId]) {
    const v = id != null && g.vehicles.get(id);
    if (!v || !v.locked) continue;
    const def = VEHICLE_BY_ID[v.def];
    if (Math.abs(p.y - v.y) > 3.5 || !meleeHitsHull(v, def, p.x, p.z, dx, dz, range)) continue; // v43: obrys kadłuba zamiast kuli
    const why = g._squads.denied(g, p, 'mission'); if (why) { g.notifyPlayer(p, { kind: 'error', text: why }); return true; } // v74
    v.lockHits = (v.lockHits || 0) + 1;
    const need = def.lockHits || 1;
    g.fx({ k: 'clang', x: v.x, y: v.y + 1, z: v.z });
    if (v.lockHits < need) { g.notifyPlayer(p, { kind: 'info', text: `${def.kind === 'plane' ? 'Zamek samolotu' : 'Kłódka łodzi'}: ${v.lockHits}/${need}` }); return true; }
    v.locked = false;
    if (def.kind === 'boat') {
      g.notifyTeam(TEAMS.THIEVES, { kind: 'mission', text: `${p.name} rozbił kłódkę – łódź jest wolna! Płyń na pas startowy na morzu (na północ od wyspy).`, ttl: 10 });
    } else {
      M.stage = 'plane'; M.planeAlerted = true; M.emptySince = g.now;
      heat.add(g, p, g.cfg.heat.missionAlert);
      g.notifyTeam(TEAMS.THIEVES, { kind: 'mission', text: `${p.name} otworzył samolot! Leć nad Wieżę Zachodnią w Jastrzębim Mieście (zielony słup) – nad dachem samolot sam zaparkuje. Uważaj – każde uderzenie w budynek to wybuch!`, ttl: 16 });
      g.notifyTeam(TEAMS.POLICE, { kind: 'missionAlert', src: 'mission', text: 'ZGŁOSZENIE: złodzieje kradną samolot z pasa startowego na morzu! Samolot widać na mapie [M].', x: v.x, z: v.z, ttl: 40 });
    }
    return true;
  }
  return false;
}

// v19: samolot stoi na dachu wieżowca → sukces. Załoga zostaje na dachu z paralotniami.
function landed(g, v, tower) {
  let occ = v.occupants.filter(Boolean).map((id) => g.players.get(id)).filter(Boolean);
  // załoga mogła już wysiąść – wtedy nagradzamy złodziei stojących na tym dachu
  if (!occ.length) occ = [...g.players.values()].filter((q) => g.mine(q) && q.state === 'alive' && !q.vehicleId && deckAt(g.map, q.x, q.z)?.tower === tower.i && q.y > tower.y - 1);
  const { x, y, z } = v;
  for (const q of occ) {
    if (g.mine(q) && !g._inventory.hasItem(q, 'paraglider') && !g._inventory.addItem(q, 'paraglider', 1)) {
      g._inventory.dropAt?.(g, 'paraglider', 1, x, y, z);
      g.notifyPlayer(q, { kind: 'info', text: 'Brak miejsca w ekwipunku – paralotnia leży na dachu obok samolotu.' });
    }
  }
  finish(g, true, `${tower.name.replace('Wieża', 'Wieży')} w Jastrzębim Mieście`, occ); // samolot znika, załoga wysiada na dach (vehicles.exit trzyma ją na dachu)
}

// v20: zejścia klatką schodową z dachu już nie ma – z wieżowca ucieka się tylko na lotni / paralotni
// (skok bez niej = śmierć, patrz combat.accidentDeath).

// v19: śmierć w rozbitym samolocie – odrodzenie w losowej kryjówce (bez utraty gotówki: to nie policja).
export function planeDeath(g, q) {
  if (!q || q.state === 'jailed') return;
  if (q.team !== TEAMS.THIEVES) return g._combat.respawnAtBase(g, q, 'Samolot się rozbił. Wracasz do komendy.');
  const bases = g.map.thiefBases, b = q.crew != null ? g.homeOf(q) : bases[Math.min(bases.length - 1, Math.floor(g.random() * bases.length))];
  g._heists.cancelFor(g, q, 'downed');
  g.releaseCarried(q);
  q.state = 'alive'; q.hp = g.cfg.playerHp; q.armor = 0; q.stunnedUntil = 0; q.downedBy = null; q.life++; q.glide = false;
  g.toSpawn(q, b);
  g.notifyPlayer(q, { kind: 'downed', text: `Samolot się rozbił i wybuchł! Zginąłeś – odradzasz się w kryjówce ${b.name}.`, ttl: 10 });
}

// v19: zniszczony samolot misji (rozbicie albo zestrzelenie) – wywoływane z vehicles.destroy.
export function planeDestroyed(g, v) { return g.withSide(g.mission.side ?? null, () => crashed(g, v)); }
function crashed(g, v) {
  const M = g.mission;
  if (M.state !== 'active' || v.id !== M.planeId) return;
  const share = g.cfg.planeCrashShare || 0;
  M.planeId = null;
  finish(g, false, 'samolot się rozbił');
  if (share > 0) {
    const pay = Math.round(g.cfg.lootThreshold * share);
    g.teamBank += pay; g.stats.deposited += pay;
    g.notifyTeam(TEAMS.THIEVES, { kind: 'info', text: `Odszkodowanie za samolot: ${fmt(pay)} do sejfu drużyny.` });
  }
}

const nearThief = (g, v, r = 250) => [...g.players.values()].some((q) => g.mine(q) && q.connected && q.state === 'alive' && dist(q.x, q.z, v.x, v.z) < r);

export function update(g, now) {
  const M = g.mission, def = g.map.mission;
  if (M.state !== 'active') return;
  if (M.stage === 'van') {
    const v = g.vehicles.get(M.vanId);
    if (!v) return finish(g, false, 'bus został zniszczony');
    // postęp na trasie
    const r = routeProgress(def.route, def.cum, v.x, v.z, M.s);
    if (r && r.d < g.cfg.missionRouteTolerance && r.s > M.s) M.s = Math.min(def.length, r.s);
    M.off = !r || r.d >= g.cfg.missionRouteTolerance;
    if (!M.alerted && M.s >= def.length * g.cfg.missionAlertShare) {
      M.alerted = true;
      const drv = v.driver && g.players.get(v.driver);
      heat.addAll(g, v.occupants, g.cfg.heat.missionAlert);
      g.notifyTeam(TEAMS.POLICE, { kind: 'missionAlert', src: 'mission', text: 'ZGŁOSZENIE: podejrzany bus przewozi tajny towar z portu do latarni morskiej! Trasa na mapie [M].', x: v.x, z: v.z, ttl: 40 });
      g.notifyTeam(TEAMS.THIEVES, { kind: 'warn', text: 'Ktoś doniósł policji o transporcie – policja zna trasę!' });
      if (drv) drv.flaggedUntil = Math.max(drv.flaggedUntil || 0, now + 8);
    }
    // porzucony bus (nikt nie prowadzi) – po czasie zlecenie przepada
    if (v.driver) M.emptySince = 0;
    else if (!M.emptySince) M.emptySince = now;
    else if (now - M.emptySince > g.cfg.missionAbandonSec) finish(g, false, 'bus porzucony');
    return;
  }
  const plane = M.planeId != null && g.vehicles.get(M.planeId);
  if (!plane) return finish(g, false, 'samolot zniszczony');
  if (M.stage === 'sea') {
    const boat = M.boatId != null && g.vehicles.get(M.boatId);
    const busy = (boat && (boat.driver || nearThief(g, boat))) || nearThief(g, plane);
    if (busy) M.emptySince = 0;
    else if (!M.emptySince) M.emptySince = now;
    else if (now - M.emptySince > g.cfg.missionSeaAbandonSec) finish(g, false, 'łódź i samolot porzucone');
    return;
  }
  // stage 'plane'
  // samolot stoi na dachu – liczy się także, gdy pilot zdążył już wysiąść (wcześniej wtedy „nic się nie działo”)
  // v30: wystarczy przelecieć nad Wieżą Zachodnią – samolot sam parkuje na środku dachu
  const T = def.towers[def.target], reach = T.s / 2 + g.cfg.planeAutoParkMargin;
  if (plane.driver && plane.y > T.y - 3 && Math.abs(plane.x - T.x) <= reach && Math.abs(plane.z - T.z) <= reach) {
    Object.assign(plane, { x: T.x, y: T.y, z: T.z, speed: 0, pitch: 0, roll: 0 });
    return landed(g, plane, T);
  }
  const dk = deckAt(g.map, plane.x, plane.z);
  if (dk && dk.kind === 'roof' && Math.abs(plane.y - dk.y) < 0.6 && Math.abs(plane.speed || 0) < 1.2) {
    if (dk.tower === def.target) return landed(g, plane, def.towers[dk.tower]);
    if (M.wrongRoofTower !== dk.tower) {
      M.wrongRoofTower = dk.tower;
      const crew = [plane.driver, ...plane.occupants].filter(Boolean).map((id) => g.players.get(id)).filter(Boolean);
      for (const q of new Set(crew)) g.notifyPlayer(q, { kind: 'warn', text: `To niższy wieżowiec! Nagroda jest tylko za lądowanie na ${def.towers[def.target].name.replace('Wieża', 'Wieży')} (${def.towers[def.target].h} m, zielony słup).`, ttl: 8 });
    }
  } else M.wrongRoofTower = null;
  if (plane.driver) M.emptySince = 0;
  else if (nearThief(g, plane)) M.emptySince = 0;
  else if (!M.emptySince) M.emptySince = now;
  else if (now - M.emptySince > g.cfg.missionSeaAbandonSec) finish(g, false, 'samolot porzucony');
}

export function snapshot(g, p) {
  const M = g.mission, def = g.map.mission;
  const thief = g.mine(p);
  const o = { st: M.state === 'active' ? 1 : 0, cd: Math.max(0, Math.ceil(M.readyAt - g.now)) };
  if (M.state === 'active') {
    o.sg = STAGE_NO[M.stage] || 1;
    o.al = M.alerted || M.planeAlerted ? 1 : 0;
    if (M.stage === 'van' && (thief || M.alerted)) { o.pr = Math.round((M.s / def.length) * 1000) / 1000; o.vid = M.vanId; }
    if (thief) { o.by = M.by; o.off = M.stage === 'van' && M.off ? 1 : 0; o.bid = M.boatId ?? undefined; o.pid = M.planeId ?? undefined; }
    else if (M.planeAlerted) o.pid = M.planeId ?? undefined;
  }
  return o;
}
