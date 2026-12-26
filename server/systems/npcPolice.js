// v48: policja sterowana przez komputer (tryb „Złodzieje kontra złodzieje”).
// Patrol = radiowóz + dwóch policjantów. Policjanci są zwykłymi postaciami w g.players (p.npc = true), dlatego działają
// na nich strzały, wybuchy i zderzenia, a w radiowóz można strzelać jak w każdy inny pojazd.
// Zgłoszenia (alarm napadu, misja, fotoradar) dostają tak samo, jak dostaliby je gracze: przez g.notifyTeam('police', …).
// Jazda: po pasach grafu ulic (shared/traffic.js), a w pościgu poza drogą – swobodnie, z omijaniem ścian i wody.
import { trafficOf, laneOf, laneExits, turnOf, turnPose } from '../../shared/traffic.js';
import { VEHICLE_BY_ID, vehicleSize, vehicleRadius, canWindowShoot, windowSeat, windowPos, windowAimOk } from '../../shared/vehicles.js';
import { heightAt, resolveCircle, DEEP_WATER } from '../../shared/map.js';
import { WEAPON_BY_ID } from '../../shared/weapons.js';
import { TEAMS } from '../../shared/config.js';
import { dist } from '../../shared/geom.js';
import { level } from './heat.js';

const CARS = ['p_sedan', 'p_compact', 'p_suv', 'p_sedan', 'p_coupe', 'p_compact'];
const NAMES = ['Kowalik', 'Mazur', 'Wrona', 'Dudek', 'Zając', 'Pawlik', 'Sikora', 'Baran', 'Lis', 'Kozioł', 'Gil', 'Kruk'];
const GUN = 'glock';
const RUN = 5.4, WALK = 1.6;          // m/s – bieg w pościgu, spokojny chód
const SIREN = { street: 17, road: 31 }, ACC = 6.5, BRAKE = 9, BRAKE_MAX = 16; // m/s, m/s²
const DISMOUNT = 32, REMOUNT = 60;    // m – kiedy policjanci wysiadają i kiedy wracają do auta
const AIM_ARC = 1.85;                 // policjant wychyla się z okna także w przód (gracz: WINDOW_ARC)
const BODY_SEC = 9, WRECK_SEC = 25;
const angle = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function init(g) {
  const NP = g.npcPolice = { units: [], nextId: 1, taken: [] };
  const n = g.cfg.npcPoliceUnits[g.cfg.crews] ?? 4;
  for (let i = 0; i < n; i++) {
    const u = { no: i + 1, cops: [], vid: null, mode: 'patrol', respawnAt: 0, lane: null, s: 0, speed: 0, lat: 0, route: [], target: null, inc: null };
    NP.units.push(u);
    deploy(g, u, patrolStart(g, NP.units));
  }
}

// ---------------------------------------------------------------- patrole
function laneAt(g, x, z, pick = () => true) { // najbliższy pas ruchu (ten, po którego stronie jest punkt)
  const T = trafficOf(g.map); let best = null;
  for (const e of T.edges) {
    const s = clamp((x - e.a.x) * e.dx + (z - e.a.z) * e.dz, 0, e.len), px = e.a.x + e.dx * s, pz = e.a.z + e.dz * s, d = Math.hypot(x - px, z - pz);
    if ((!best || d < best.d) && pick(e)) best = { e, d, px, pz };
  }
  const { e, px, pz } = best, l = laneOf(T, e, (x - px) * -e.dz + (z - pz) * e.dx >= 0);
  return { lane: l, d: best.d, s: along(l, x, z) };
}
const along = (l, x, z) => clamp((x - l.x0) * l.dx + (z - l.z0) * l.dz, 0, l.len);

// Początek rundy: patrole rozstawione z dala od kryjówek i od siebie.
function patrolStart(g, units) {
  const T = trafficOf(g.map); let best = null;
  for (let k = 0; k < 24; k++) {
    const e = T.edges[Math.min(T.edges.length - 1, Math.floor(g.random() * T.edges.length))]; if (e.len < 30) continue;
    const l = laneOf(T, e, g.random() < 0.5), x = l.x0 + l.dx * l.len / 2, z = l.z0 + l.dz * l.len / 2;
    if (g.map.thiefBases.some((b) => dist(b.x, b.z, x, z) < 220)) continue;
    const sep = Math.min(600, ...units.filter((u) => u.lane).map((u) => { const v = g.vehicles.get(u.vid); return v ? dist(v.x, v.z, x, z) : 600; }));
    const score = sep + (e.street ? 150 : 0);
    if (!best || score > best.score) best = { lane: l, s: l.len / 2, score };
  }
  return best || fromHQ(g);
}
function fromHQ(g) { const b = g.map.bases.police; return laneAt(g, b.x, b.z, (e) => e.len > 12); }

function deploy(g, u, at) {
  const NP = g.npcPolice, def = VEHICLE_BY_ID[CARS[(u.no - 1) % CARS.length]];
  const v = { id: g.nextVehicleId++, def: def.id, team: TEAMS.POLICE, owner: null, npc: true, x: 0, y: 0, z: 0, yaw: at.lane.yaw, speed: 0, lean: 0, pitch: 0, roll: 0,
    hp: def.hp, driver: null, occupants: new Array(def.seats).fill(null), siren: false, locked: false, tune: undefined };
  g.vehicles.set(v.id, v);
  Object.assign(u, { vid: v.id, lane: at.lane, s: at.s, turn: null, free: null, speed: 0, lat: 0, route: [], mode: 'patrol', target: null, inc: null, respawnAt: 0, wreckAt: 0, idleAt: 0, cops: [] });
  place(g, u, v);
  for (let i = 0; i < 2; i++) {
    const id = `npc${NP.nextId++}`, name = `st. post. ${NAMES[(NP.nextId * 5 + u.no) % NAMES.length]}`;
    const c = g.addPlayer({ id, name, team: TEAMS.POLICE });
    Object.assign(c, { npc: true, unit: u, cur: GUN, x: v.x, y: v.y, z: v.z, yaw: v.yaw, vehicleId: v.id, seat: i, nextShot: 0, path: null, aimFrom: 0 });
    v.occupants[i] = id; u.cops.push(id);
  }
  v.driver = u.cops[0];
}

const copsOf = (g, u) => u.cops.map((id) => g.players.get(id)).filter(Boolean);
const alive = (g, u) => copsOf(g, u).filter((c) => c.state === 'alive');
function nearestPlayer(g, x, z) { let d = Infinity; for (const p of g.players.values()) if (!p.npc && p.connected) d = Math.min(d, dist(p.x, p.z, x, z)); return d; }
function dropCop(g, c) { if (c.vehicleId) g._vehicles.exit(g, c, true); g.players.delete(c.id); }

export function kill(g, c) { if (c.state === 'alive') { c.state = 'downed'; c.hp = 0; c.downedAt = g.now; } }

// v72: złodziej wsiada do pustego radiowozu. Auto przestaje należeć do patrolu, a policjanci zostają pieszo
// (gdy zgubią cel, zjeżdżają ze służby i z komendy wyjeżdża nowy patrol – patrz stepUnit).
export function stolen(g, v) {
  const NP = g.npcPolice, u = NP?.units.find((q) => q.vid === v.id); v.npc = false; if (!u) return;
  for (const c of copsOf(g, u)) if (c.vehicleId === v.id) { dropCop(g, c); u.cops = u.cops.filter((id) => id !== c.id); } // ciała z wnętrza
  Object.assign(u, { vid: null, free: null, turn: null, uturn: null, route: [], speed: 0 }); v.siren = false; v.speed = 0;
  NP.taken.push({ vid: v.id, at: g.now });
}
// Porzucony skradziony radiowóz znika po chwili, gdy nikogo przy nim nie ma.
function cleanTaken(g, now) {
  const NP = g.npcPolice;
  NP.taken = NP.taken.filter((t) => {
    const v = g.vehicles.get(t.vid); if (!v) return false;
    if (v.occupants.some(Boolean) || nearestPlayer(g, v.x, v.z) < 60) t.at = now;
    if (now - t.at <= WRECK_SEC * 3) return true;
    g._vehicles.despawn(g, v.id); return false;
  });
}

// Trafiony policjant: patrol odpowiada ogniem i wzywa wsparcie.
export function onHit(g, c, by) {
  if (!by || by.team !== TEAMS.THIEVES || !c.unit) return;
  const u = c.unit;
  by.flaggedUntil = Math.max(by.flaggedUntil, g.now + 20);
  if (!u.target) hunt(g, u, by);
  if ((u.backupAt || 0) > g.now) return;
  u.backupAt = g.now + 30;
  dispatch(g, { x: c.x, z: c.z, sec: 60 }, 1);
}

// ---------------------------------------------------------------- zgłoszenia
export function onReport(g, ev) {
  if (!g.npcPolice || !Number.isFinite(ev.x)) return;
  if (ev.kind === 'heistAlert') dispatch(g, { x: ev.x, z: ev.z, sec: (ev.ttl || 40) + 30, tg: ev.tg }, ev.tg ? 1 : 2);
  else if (ev.kind === 'missionAlert') dispatch(g, { x: ev.x, z: ev.z, sec: (ev.ttl || 40) + 30 }, 2);
  else if (ev.kind === 'camera' && [...g.players.values()].some((q) => level(q) && dist(q.x, q.z, ev.x, ev.z) < 60)) dispatch(g, { x: ev.x, z: ev.z, sec: 30 }, 1, 800);
}
// who – do tego złodzieja (jadących już do niego nie liczy drugi raz), force – odwołuje patrol także z innego zgłoszenia
function dispatch(g, { x, z, sec, who }, count, maxD = Infinity, force = false) {
  const list = g.npcPolice.units.map((u) => ({ u, v: g.vehicles.get(u.vid) }))
    .filter(({ u, v }) => v && !u.target && alive(g, u).length && (!who || u.inc?.who !== who) && (force || !u.inc || dist(u.inc.x, u.inc.z, x, z) < 60))
    .map((o) => ({ ...o, d: dist(o.v.x, o.v.z, x, z) })).filter((o) => o.d < maxD).sort((a, b) => a.d - b.d).slice(0, count);
  for (const { u } of list) { u.inc = { x, z, who, until: g.now + sec + 60, onSite: sec, seen: 0 }; u.mode = 'respond'; u.route = []; u.planAt = 0; }
}

// ---------------------------------------------------------------- cel pościgu
// v69: o tym, kogo i jak zawzięcie goni patrol, decyduje poziom obławy (heatPolice w shared/config.js). Poziom 0 = spokój.
const manners = (g, p) => g.cfg.heatPolice[level(p)];
const hunters = (g, p) => g.npcPolice.units.filter((o) => o.target === p.id).length;
const engaged = (g, p) => g.npcPolice.units.filter((o) => o.target === p.id || o.inc?.who === p.id).length; // ścigają albo już do niego jadą
function fair(g, p) { return p && p.team === TEAMS.THIEVES && p.connected && p.state === 'alive' && !g.isInBase(p); }
function hunt(g, u, p) { u.target = p.id; u.seenAt = g.now; u.seenX = p.x; u.seenZ = p.z; u.mode = 'chase'; u.planAt = 0; for (const c of copsOf(g, u)) { c.hunt = p.id; c.aimFrom = g.now + 0.8 + g.random() * 0.5; } }
function lose(g, u) {
  u.inc = { x: u.seenX, z: u.seenZ, until: g.now + 25, onSite: 8, seen: 0 }; u.target = null; u.mode = 'respond'; u.planAt = 0; u.route = [];
  for (const c of copsOf(g, u)) c.hunt = null;
}
// Czy policjant widzi cel (ściany i teren zasłaniają)?
function sees(g, c, p) {
  const oy = c.y + 1.5, ty = p.y + 1.1, dx = p.x - c.x, dy = ty - oy, dz = p.z - c.z, d = Math.hypot(dx, dy, dz);
  if (d < 1.5) return true;
  const hit = g._combat.raycast(g, c, c.x, oy, c.z, dx / d, dy / d, dz / d, d);
  return !hit || !hit.wall;
}
function look(g, u, eyes) {
  const now = g.now, p = u.target && g.players.get(u.target);
  if (p) {
    const d = dist(eyes[0].x, eyes[0].z, p.x, p.z);
    const H = manners(g, p);
    if (!H || !fair(g, p) || d > g.cfg.npcPoliceChaseMax * H.far) return lose(g, u);
    u.sight = eyes.some((c) => dist(c.x, c.z, p.x, p.z) < g.cfg.npcPoliceSight * H.sight * 1.4 && sees(g, c, p));
    if (now > (u.radioAt || 0)) { // przez radio: najbliższy wolny patrol dołącza (im wyższa obława, tym więcej patroli)
      u.radioAt = now + 20;
      if (engaged(g, p) < H.units) dispatch(g, { x: p.x, z: p.z, sec: 20, who: p.id }, 1, 900);
    }
    if (u.sight || d < 25) { u.seenAt = now; u.seenX = p.x; u.seenZ = p.z; } else if (now - u.seenAt > H.giveUp) return lose(g, u);
    return;
  }
  let best = null;
  for (const q of g.players.values()) {
    const H = manners(g, q);
    if (q.npc || !H || !fair(g, q) || hunters(g, q) >= H.units) continue;
    const d = Math.min(...eyes.map((c) => dist(c.x, c.z, q.x, q.z))), w = d / level(q); // z dwóch bliskich ważniejszy ten z wyższą obławą
    if (d < g.cfg.npcPoliceSight * H.sight && (!best || w < best.w) && eyes.some((c) => sees(g, c, q))) best = { q, w };
  }
  if (best) hunt(g, u, best.q);
}

// ---------------------------------------------------------------- trasa (Dijkstra po pasach)
function planRoute(g, u, x, z) {
  const T = trafficOf(g.map), goal = laneAt(g, x, z), E = goal.lane.e, rev = laneOf(T, u.lane.e, !u.lane.fwd);
  u.goal = { x, z };
  const cost = (l) => l.len / (l.e.street ? SIREN.street : SIREN.road) + 0.8;
  const best = new Map(), prev = new Map(), heap = [];
  const push = (l, c, from) => {
    if (c >= (best.get(l) ?? Infinity)) return;
    best.set(l, c); prev.set(l, from);
    let i = heap.push([c, l]) - 1; while (i > 0) { const j = (i - 1) >> 1; if (heap[j][0] <= heap[i][0]) break; [heap[i], heap[j]] = [heap[j], heap[i]]; i = j; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop(); if (!heap.length) return top; heap[0] = last;
    for (let i = 0; ;) { let k = i; for (const j of [2 * i + 1, 2 * i + 2]) if (j < heap.length && heap[j][0] < heap[k][0]) k = j; if (k === i) break; [heap[i], heap[k]] = [heap[k], heap[i]]; i = k; }
    return top;
  };
  if (u.lane.e === E) { // ta sama ulica: prosto albo zawrócić
    if (u.turn || along(u.lane, x, z) >= u.s - 4) { if (!u.turn) { u.route = []; u.stopS = along(u.lane, x, z); return; } }
    else { u.route = []; turnAround(u, rev); u.stopS = along(rev, x, z); return; }
  }
  const start = u.turn ? u.turn.next : u.lane, out = (l) => { const o = laneExits(T, l); return o.length ? o : [laneOf(T, l.e, !l.fwd)]; };
  push(start, u.turn ? cost(start) : (1 - u.s / start.len) * cost(start), null);
  if (!u.turn && u.lane.len > 16) push(rev, (u.s / rev.len) * cost(rev) + 4, null);
  let end = null;
  while (heap.length) {
    const [c, l] = pop(); if (c > best.get(l)) continue;
    if (l.e === E && l !== start) { end = l; break; }
    for (const n of out(l)) push(n, c + cost(n), l);
  }
  if (!end) { u.route = []; u.stopS = null; return; }
  const path = []; for (let l = end; l; l = prev.get(l)) path.unshift(l);
  if (path[0] === rev && rev !== start) turnAround(u, rev);
  u.route = path.slice(1); u.stopS = u.route.length ? null : along(u.lane, x, z); u.endS = along(end, x, z);
}
function turnAround(u, rev) { u.uturn = rev; }

// v66: gracz uderzył w patrol – radiowóz traci prędkość i na chwilę spycha go w bok (dalej jedzie po swoim pasie)
export function bump(g, v, dvx, dvz) {
  const u = g.npcPolice?.units.find((q) => q.vid === v.id); if (!u) return;
  u.speed = clamp(u.speed + dvx * Math.sin(v.yaw) + dvz * Math.cos(v.yaw), 0, 60);
  if (!u.turn) u.lat = clamp(u.lat + clamp(-dvx * Math.cos(v.yaw) + dvz * Math.sin(v.yaw), -8, 8) * 0.12, -3.5, 1.2);
}

// ---------------------------------------------------------------- jazda
function place(g, u, v) {
  let x, z, yaw;
  if (u.turn) { const q = turnPose(u.turn.c, u.turn.s); x = q.x - Math.cos(q.yaw) * u.lat; z = q.z + Math.sin(q.yaw) * u.lat; yaw = q.yaw; } else {
    const l = u.lane; x = l.x0 + l.dx * u.s - l.dz * u.lat; z = l.z0 + l.dz * u.s + l.dx * u.lat; yaw = l.yaw;
  }
  setPose(g, v, x, z, yaw, u.speed, 0.35);
}
function setPose(g, v, x, z, yaw, speed, ease = 1) {
  const y = heightAt(g.map, x, z), sx = Math.sin(yaw) * 1.4, sz = Math.cos(yaw) * 1.4;
  v.x = x; v.z = z; v.y = y; v.speed = speed; v.yaw = v.placed ? angle(v.yaw + angle(yaw - v.yaw) * ease) : yaw; v.placed = true;
  v.pitch = -Math.atan2(clamp(heightAt(g.map, x + sx, z + sz) - heightAt(g.map, x - sx, z - sz), -2, 2), 2.8);
  for (const id of v.occupants) { const c = id && g.players.get(id); if (c) { c.x = x; c.y = y; c.z = z; c.speed = speed; if (!(c.windowUntil > g.now)) c.yaw = v.yaw; } }
}
// Najbliższa przeszkoda na torze jazdy: auta cywilne, pojazdy graczy i ludzie na jezdni.
function ahead(g, v, reach, off = 0) {
  const sx = Math.sin(v.yaw), sz = Math.cos(v.yaw), ox = v.x - sz * off, oz = v.z + sx * off; let best = Infinity, sp = 0;
  // hl, hw – połowa długości i szerokości przeszkody (v69: prawdziwy obrys, bo autobus jest dużo dłuższy niż auto)
  const test = (x, z, yaw, hl, hw, speed) => {
    const dx = x - ox, dz = z - oz, f = dx * sx + dz * sz, s = Math.abs(-dx * sz + dz * sx), cos = Math.cos(yaw - v.yaw), a = Math.abs(cos), b = Math.sqrt(Math.max(0, 1 - a * a));
    const al = a * hl + b * hw, bl = b * hl + a * hw;
    if (f > 0.5 && f - al < best && f < reach + al && s < bl + 1.15) { best = f - al; sp = Math.max(0, speed * cos); }
  };
  for (const c of g.npcs.cars) if (!(c.wreckUntil > g.now) && Math.abs(c.x - v.x) < reach + 8 && Math.abs(c.z - v.z) < reach + 8) test(c.x, c.z, c.yaw, c.half, c.type.wid / 2, c.speed || 0);
  for (const o of g.vehicles.values()) if (o !== v && Math.abs(o.y - v.y) < 3 + 0.2 * dist(o.x, o.z, v.x, v.z)) { // na zjeździe auto w oddali jest dużo niżej
    const { hl, hw } = vehicleSize(VEHICLE_BY_ID[o.def]); test(o.x, o.z, o.yaw, hl, hw, o.speed || 0);
  }
  for (const p of g.players.values()) if (!p.vehicleId && p.connected && p.state !== 'jailed' && Math.abs(p.y - v.y) < 2) test(p.x, p.z, 0, 0.5, 0.5, 0);
  return { d: best - 2.3, sp };
}
const reachOf = (u) => 8 + Math.max(u.speed * 1.4, u.speed * u.speed / 10); // jak daleko patrzy: co najmniej droga hamowania
function steerSpeed(u, want, dt, brake = BRAKE) { u.speed = want > u.speed ? Math.min(want, u.speed + ACC * dt) : Math.max(want, u.speed - brake * dt); }
// v69: najwyższa prędkość, przy której patrol zdąży stanąć za przeszkodą (a = ahead()), i jak mocno musi hamować, gdy jest już za blisko
const safeSpeed = (a) => a.d < 1.2 ? 0 : Math.sqrt(a.sp * a.sp + 2 * 5 * Math.max(0, a.d - 1.5));
const brakeFor = (u, a) => clamp((u.speed * u.speed - a.sp * a.sp) / (2 * Math.max(0.3, a.d - 0.5)), BRAKE, BRAKE_MAX);


// Prędkość ze względu na ruch na drodze; na syrenie patrol omija stojących lewym pasem.
function mind(g, u, v, want, dt, siren) {
  const reach = reachOf(u), a = u.ghostUntil > g.now ? { d: Infinity, sp: 0 } : ahead(g, v, reach);
  let lat = 0; u.brake = BRAKE;
  if (siren && !u.turn && a.d < reach && a.sp < want * 0.7) {
    const left = -u.lane.e.w / 2;
    if (u.lat < left / 2 || ahead(g, v, reach + 12, left - u.lat).d > reach) lat = left;
  } else if (u.lat < -0.5 && ahead(g, v, reach, -u.lat).d < 8 + u.speed * u.speed / 12) lat = -u.lane.e.w / 2; // jeszcze mija
  if (u.lat !== lat) u.lat += clamp(lat - u.lat, -4.5 * dt, 4.5 * dt) * Math.min(1, u.speed / 4 + 0.15);
  // hamuje przed autem na swoim torze i przed tym, które stoi na pasie, na który zjeżdża (v69)
  const b = a.d === Infinity || Math.abs(lat - u.lat) < 0.3 ? a : ahead(g, v, reach, lat - u.lat), past = lat < 0 && u.lat < lat * 0.6 && b !== a;
  for (const o of past ? [b] : [a, b]) if (o.d < reach) { want = Math.min(want, safeSpeed(o)); u.brake = Math.max(u.brake, brakeFor(u, o)); }
  // zator nie może zatrzymać patrolu na zawsze; przenika przez auta dopiero, gdy nikt tego nie widzi albo gdy stoi bardzo długo (v69)
  if (want < 0.5 && a.d < 3) { u.jam = (u.jam || 0) + dt; if (u.jam > (nearestPlayer(g, v.x, v.z) < 130 ? 30 : siren ? 3 : 9)) { u.ghostUntil = g.now + 2.5; u.jam = 0; } } else u.jam = 0;
  return want;
}

// Jazda po pasie. Zwraca true, gdy patrol dojechał na miejsce.
function driveLane(g, u, v, dt, want, siren) {
  if (u.uturn && !u.turn) { // zawracanie w miejscu, łukiem na przeciwny pas
    const n = u.uturn, s = clamp(u.lane.len - u.s, 2, n.len - 1);
    const at = { x1: u.lane.x0 + u.lane.dx * u.s, z1: u.lane.z0 + u.lane.dz * u.s, dx: u.lane.dx, dz: u.lane.dz, to: {}, turns: new Map() };
    const goal = { ...n, x0: n.x0 + n.dx * s, z0: n.z0 + n.dz * s };
    u.turn = { c: turnOf(at, goal), s: 0, next: n, s0: s }; u.uturn = null; u.lat = 0;
  }
  if (u.turn) want = Math.min(want, u.turn.c.v * (siren ? 1.55 : 1), u.turn.s0 != null ? 6 : 99);
  else {
    const L = u.lane, left = L.len - u.s, next = u.route[0] || (u.stopS != null ? null : (u.route[0] = wander(g, u)));
    if (next && left < 70) { const vt = turnOf(L, next).v * (siren ? 1.55 : 1); want = Math.min(want, Math.sqrt(vt * vt + 2 * (siren ? 8 : 5) * Math.max(0, left))); }
    if (!next) want = Math.min(want, Math.sqrt(2 * 5 * Math.max(0, u.stopS - u.s - 0.5)));
  }
  want = mind(g, u, v, want, dt, siren);
  steerSpeed(u, want, dt, u.brake);
  let m = u.speed * dt;
  for (let k = 0; k < 4 && m > 0; k++) {
    if (u.turn) {
      const r = u.turn.c.len - u.turn.s; if (m < r) { u.turn.s += m; break; }
      m -= r; u.lane = u.turn.next; u.s = u.turn.s0 || 0; u.turn = null;
      if (!u.route.length && u.goal) u.stopS = u.mode === 'patrol' ? null : u.endS ?? null;
    } else {
      const next = u.route[0], end = next ? u.lane.len : u.stopS ?? u.lane.len, r = Math.max(0, end - u.s); if (m < r) { u.s += m; break; }
      u.s = end; m -= r; if (!next) { u.speed = 0; break; }
      u.route.shift(); u.turn = { c: turnOf(u.lane, next), s: 0, next };
    }
  }
  place(g, u, v);
  return !u.turn && !u.route.length && u.stopS != null && u.stopS - u.s < 2;
}
function wander(g, u) {
  const T = trafficOf(g.map), all = laneExits(T, u.lane); if (!all.length) return laneOf(T, u.lane.e, !u.lane.fwd);
  // częściej zostaje w mieście, a pod kryjówki złodziei nie zagląda
  const w = all.map((l) => (g.map.thiefBases.some((b) => dist(b.x, b.z, l.x1, l.z1) < 150) ? 0.02 : l.e.street ? 3 : 1));
  let r = g.random() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < all.length; i++) { r -= w[i]; if (r <= 0) return all[i]; }
  return all[0];
}

// Pościg poza drogą: jedzie wprost na cel, omija ściany i wodę. Zwraca false, gdy utknął.
function driveFree(g, u, v, dt, tx, tz, want, near, vt = 0) { // vt – prędkość celu
  const F = u.free, sp = Math.max(0, u.speed), open = (yaw, r) => { const x = v.x + Math.sin(yaw) * r, z = v.z + Math.cos(yaw) * r, h = heightAt(g.map, x, z); return h > DEEP_WATER + 0.6 && Math.abs(h - v.y) < r * 0.75 && !resolveCircle(g.map, x, z, 1.4, h + 0.4).hit; };
  const to = Math.atan2(tx - v.x, tz - v.z), look = 5 + sp * 0.7;
  let yaw = to;
  for (const o of [0, 0.35, -0.35, 0.75, -0.75, 1.2, -1.2, 1.8, -1.8]) if (open(to + o, look * 0.5) && open(to + o, look)) { yaw = to + o; break; }
  const da = angle(yaw - v.yaw), d = dist(v.x, v.z, tx, tz);
  v.yaw = angle(v.yaw + clamp(da, -1, 1) * Math.min(1, 0.35 + sp / 8) * 2.6 * dt);
  want = Math.min(want, Math.abs(da) > 0.8 ? 5 : 40, d < near ? vt * 0.8 : vt + Math.sqrt(2 * 5 * (d - near)) + 1);
  want = mind(g, u, v, want, dt, true); steerSpeed(u, want, dt, u.brake); u.lat = 0;
  const nx = v.x + Math.sin(v.yaw) * u.speed * dt, nz = v.z + Math.cos(v.yaw) * u.speed * dt, h = heightAt(g.map, nx, nz), q = resolveCircle(g.map, nx, nz, 1.25, h + 0.4);
  const blocked = h < DEEP_WATER + 0.5 || dist(q.x, q.z, v.x, v.z) < u.speed * dt * 0.3;
  if (blocked) u.speed *= 0.5;
  const moved = h < DEEP_WATER + 0.5 ? 0 : dist(q.x, q.z, v.x, v.z);
  F.stuck = want > 2 && moved < 1.2 * dt ? (F.stuck || 0) + dt : 0;
  setPose(g, v, moved ? q.x : v.x, moved ? q.z : v.z, v.yaw, u.speed);
  return F.stuck < 2.5;
}
// Powrót na drogę: do najbliższego pasa; gdy nie da się dojechać (i nikt nie patrzy z bliska) – staje na nim od razu.
function backToRoad(g, u, v, dt) {
  const F = u.free; if (!F.join) F.join = laneAt(g, v.x, v.z, (e) => e.len > 10);
  const { lane } = F.join, s = clamp(along(lane, v.x, v.z) + 9, 0, lane.len - 0.5), x = lane.x0 + lane.dx * s, z = lane.z0 + lane.dz * s;
  const off = (v.x - lane.x0) * -lane.dz + (v.z - lane.z0) * lane.dx, ok = driveFree(g, u, v, dt, x, z, 11, 0);
  F.t = (F.t || 0) + dt;
  if ((Math.abs(off) < 2.2 && Math.abs(angle(lane.yaw - v.yaw)) < 0.8) || ((!ok || F.t > 14) && (F.t > 25 || nearestPlayer(g, v.x, v.z) > 90))) {
    u.lane = lane; u.s = along(lane, v.x, v.z); u.lat = Math.abs(off) < 6 ? off : 0; u.turn = null; u.free = null; u.route = []; u.planAt = 0;
  }
}

// ---------------------------------------------------------------- policjant pieszo
const footOk = (g, x, z, y) => { const h = heightAt(g.map, x, z, y); return h > -0.7 && Math.abs(h - y) < 1.3 && !resolveCircle(g.map, x, z, 0.42, h).hit; };
function clearWalk(g, c, x, z) {
  const d = dist(c.x, c.z, x, z), n = Math.ceil(d / 0.8); let y = c.y;
  for (let i = 1; i <= n; i++) { const px = c.x + (x - c.x) * i / n, pz = c.z + (z - c.z) * i / n; if (!footOk(g, px, pz, y)) return false; y = heightAt(g.map, px, pz, y); }
  return true;
}
// A* po siatce 1 m w kwadracie 56 × 56 m wokół policjanta (tylko gdy nie ma prostej drogi)
function footPath(g, c, tx, tz) {
  const R = 28, W = 2 * R + 1, gx = clamp(Math.round(tx - c.x), -R, R), gz = clamp(Math.round(tz - c.z), -R, R), id = (i, j) => (i + R) * W + j + R;
  const cost = new Map([[id(0, 0), 0]]), from = new Map(), ys = new Map([[id(0, 0), c.y]]), open = [[Math.hypot(gx, gz), 0, 0]], shut = new Set(); let best = [Infinity, 0, 0];
  for (let k = 0; open.length && k < 1100; k++) {
    let m = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[m][0]) m = i;
    const [, i, j] = open[m]; open[m] = open[open.length - 1]; open.pop(); const a = id(i, j); if (shut.has(a)) continue; shut.add(a);
    const h = Math.hypot(gx - i, gz - j); if (h < best[0]) best = [h, i, j]; if (h < 1.5) break;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const ni = i + di, nj = j + dj, b = id(ni, nj); if (Math.abs(ni) > R || Math.abs(nj) > R || shut.has(b)) continue;
      const nc = cost.get(a) + Math.hypot(di, dj); if (nc >= (cost.get(b) ?? Infinity)) continue;
      const y = ys.get(a); if (!footOk(g, c.x + ni, c.z + nj, y)) { shut.add(b); continue; }
      if (di && dj && (!footOk(g, c.x + i + di, c.z + j, y) || !footOk(g, c.x + i, c.z + j + dj, y))) continue;
      cost.set(b, nc); from.set(b, [i, j]); ys.set(b, heightAt(g.map, c.x + ni, c.z + nj, y)); open.push([nc + Math.hypot(gx - ni, gz - nj), ni, nj]);
    }
  }
  const pts = []; let q = [best[1], best[2]]; while (q && (q[0] || q[1])) { pts.unshift([c.x + q[0], c.z + q[1]]); q = from.get(id(q[0], q[1])); }
  return pts;
}
function walk(g, c, tx, tz, speed, dt, near = 0.6) {
  c.speed = 0;
  if (dist(c.x, c.z, tx, tz) <= near) { c.stuck = 0; return true; }
  if (!(c.pathAt > g.now) || (c.path && !c.path.length)) {
    c.pathAt = g.now + 0.9 + g.random() * 0.4;
    c.path = clearWalk(g, c, tx, tz) ? null : footPath(g, c, tx, tz);
  }
  while (c.path && c.path.length && dist(c.x, c.z, c.path[0][0], c.path[0][1]) < 0.7) c.path.shift();
  const [x, z] = c.path?.[0] || [tx, tz], d = dist(c.x, c.z, x, z) || 1, st = Math.min(d, speed * dt);
  const q = resolveCircle(g.map, c.x + (x - c.x) / d * st, c.z + (z - c.z) / d * st, 0.4, c.y), h = heightAt(g.map, q.x, q.z, c.y), moved = dist(q.x, q.z, c.x, c.z);
  c.yaw = Math.atan2(x - c.x, z - c.z);
  if (h > -0.9 && h - c.y < 1.6) { c.x = q.x; c.z = q.z; c.y = h; c.speed = moved / dt; }
  c.stuck = moved < st * 0.25 ? (c.stuck || 0) + dt : 0;
  return false;
}

// Strzał z ręki: błąd celowania rośnie, gdy cel się rusza; między strzałami krótka przerwa.
function fire(g, c, p, v) {
  const now = g.now; if (now < (c.nextShot || 0) || now < c.aimFrom || c.reloadUntil > now) return;
  if (c.weapons[GUN].mag <= 0) return g._combat.startReload(g, c);
  let o = { x: c.x, y: c.y + 1.45, z: c.z };
  if (v) { const def = VEHICLE_BY_ID[v.def], seat = v.occupants.indexOf(c.id); if (!canWindowShoot(def, seat) || !windowAimOk(v, windowSeat(def, seat).side, p.x - v.x, p.z - v.z, AIM_ARC)) return; o = windowPos(v, def, seat); o.y += 0.2; c.windowUntil = now + 1.5; }
  const pv = p.vehicleId && g.vehicles.get(p.vehicleId), ty = pv ? pv.y + 0.9 : p.y + (p.crouch ? 0.5 : 1);
  const d = Math.hypot(p.x - o.x, ty - o.y, p.z - o.z); if (d > WEAPON_BY_ID[GUN].range * 0.9) return;
  const H = manners(g, p) || g.cfg.heatPolice[1], err = g.cfg.npcPoliceSpread * H.spread * (1 + Math.min(1, (p.speed || 0) / 9) * 0.8 + (v ? 0.6 : 0)), gs = () => (g.random() + g.random() + g.random() - 1.5) * 2 * err;
  const yaw = Math.atan2(p.x - o.x, p.z - o.z) + gs(), pit = Math.asin(clamp((ty - o.y) / d, -1, 1)) + gs() * 0.6;
  c.yaw = yaw; c.nextShot = now + (0.95 + g.random() * 0.7) * H.pause;
  g._combat.shoot(g, c, { ox: o.x, oy: o.y, oz: o.z, dx: Math.sin(yaw) * Math.cos(pit), dy: Math.sin(pit), dz: Math.cos(yaw) * Math.cos(pit) });
}

function dismount(g, u, v) { u.speed = 0; v.speed = 0; for (const c of alive(g, u)) if (c.vehicleId) { g._vehicles.exit(g, c, true); c.path = null; c.pathAt = 0; c.aimFrom = Math.max(c.aimFrom, g.now + 0.7); if (!footOk(g, c.x, c.z, c.y)) { const q = resolveCircle(g.map, c.x, c.z, 0.5, c.y); c.x = q.x; c.z = q.z; } } }

// ---------------------------------------------------------------- krok
export function update(g, now, dt) {
  if (!g.npcPolice || dt <= 0) return;
  for (const u of g.npcPolice.units) stepUnit(g, u, now, dt);
  cleanTaken(g, now);
  // v69: poziom 4 i 5 – centrala sama szuka złodzieja i wysyła wolny patrol tam, gdzie on teraz jest
  for (const p of g.players.values()) {
    const H = !p.npc && fair(g, p) && manners(g, p);
    if (!H || !H.search || now < (p.searchAt || 0)) continue;
    p.searchAt = now + H.search;
    for (const u of g.npcPolice.units) if (u.inc?.who === p.id) Object.assign(u.inc, { x: p.x, z: p.z, until: now + 80, seen: 0 }); // świeża pozycja przez radio
    if (engaged(g, p) < H.units) dispatch(g, { x: p.x, z: p.z, sec: 20, who: p.id }, 1, Infinity, level(p) === 5);
  }
}
function stepUnit(g, u, now, dt) {
  for (const c of copsOf(g, u)) if (c.state === 'downed' && now - c.downedAt > BODY_SEC) { dropCop(g, c); u.cops = u.cops.filter((id) => id !== c.id); }
  if (u.respawnAt) {
    const old = g.vehicles.get(u.vid); // porzucony radiowóz znika, gdy nikt przy nim nie stoi
    if (old && (now - u.wreckAt > WRECK_SEC * 3 || (now - u.wreckAt > WRECK_SEC && nearestPlayer(g, old.x, old.z) > 60))) g._vehicles.despawn(g, old.id);
    if (now >= u.respawnAt && !u.cops.length) { if (g.vehicles.has(u.vid)) g._vehicles.despawn(g, u.vid); deploy(g, u, fromHQ(g)); }
    return;
  }
  const crew = alive(g, u), v = g.vehicles.get(u.vid);
  if (!crew.length) { u.respawnAt = now + g.cfg.npcPoliceRespawnSec; u.wreckAt = now; u.target = null; u.inc = null; if (v) { v.siren = false; v.speed = 0; } return; }
  if (now >= (u.lookAt || 0)) { u.lookAt = now + 0.35 + g.random() * 0.1; look(g, u, crew); }
  if (u.inc && now > u.inc.until) u.inc = null;
  if (!u.target && !u.inc) u.mode = 'patrol';
  const p = u.target && g.players.get(u.target), inside = v ? crew.filter((c) => c.vehicleId === v.id) : [], foot = crew.filter((c) => !c.vehicleId);
  if (v) v.siren = !!(p || u.inc);
  for (const c of foot) stepFoot(g, u, c, p, v, dt);
  if (!v) { // bez radiowozu: gdy jest spokojnie, patrol schodzi ze służby i zastępuje go nowy
    u.idleAt = p ? 0 : u.idleAt || now;
    if (u.idleAt && now - u.idleAt > 20 && nearestPlayer(g, crew[0].x, crew[0].z) > 80) { for (const c of crew) dropCop(g, c); u.cops = []; u.respawnAt = now + g.cfg.npcPoliceRespawnSec; u.wreckAt = now; }
    return;
  }
  if (foot.length || !inside.length) { v.speed = 0; u.speed = 0; return; } // czeka na wszystkich
  if (!v.driver || v.occupants[0] !== v.driver) { const c = inside[0]; v.occupants[v.occupants.indexOf(c.id)] = null; v.occupants[0] = c.id; v.driver = c.id; c.seat = 0; }
  if (p) return chase(g, u, v, p, inside, dt);
  if (u.free) return backToRoad(g, u, v, dt);
  if (u.inc) {
    if (now >= (u.planAt || 0) && (!u.goal || !u.route.length || dist(u.goal.x, u.goal.z, u.inc.x, u.inc.z) > 5 || !u.planAt)) { u.planAt = now + 6; planRoute(g, u, u.inc.x, u.inc.z); }
    if (driveLane(g, u, v, dt, u.lane.e.street ? SIREN.street : SIREN.road, true)) {
      if (!u.inc.seen) { u.inc.seen = now; u.inc.until = Math.min(u.inc.until, now + u.inc.onSite); }
      if (now - u.inc.seen > 1.5 && dist(v.x, v.z, u.inc.x, u.inc.z) < 60 && u.inc.until - now > 6) dismount(g, u, v);
    }
    return;
  }
  u.goal = null; u.stopS = null;
  driveLane(g, u, v, dt, u.lane.limit * 0.9, false);
}

function chase(g, u, v, p, inside, dt) {
  const now = g.now, pv = p.vehicleId && g.vehicles.get(p.vehicleId), d = dist(v.x, v.z, p.x, p.z), ps = Math.abs((pv || p).speed || 0), slow = !pv || ps < 3;
  const flying = p.y - heightAt(g.map, p.x, p.z) > 6 || heightAt(g.map, p.x, p.z) < DEEP_WATER;
  if (now >= (u.offAt || 0)) { u.offAt = now + 0.5; u.off = laneAt(g, p.x, p.z).d; }
  if (slow && d < DISMOUNT && (u.sight || d < 14)) { steerSpeed(u, 0, dt, brakeFor(u, ahead(g, v, reachOf(u)))); if (u.speed < 1.5) return dismount(g, u, v); return coast(g, u, v, dt); }
  if (slow && d < 70 && u.jam > 2) return dismount(g, u, v); // v69: stoi za innym autem blisko celu – dalej pieszo
  for (const c of inside) if (c.id !== v.driver && u.sight && d < 45) fire(g, c, p, v);
  const top = u.lane.e.street && !u.free ? SIREN.street + (d > 40 ? 5 : 0) : SIREN.road, want = d < 30 ? Math.min(top, ps + 5) : top;
  // cel zjechał z drogi i jest blisko → jedzie za nim na przełaj; wrócił na drogę daleko → też wraca na pas
  if (!u.free && !flying && u.off > 11 && d < 85 && u.sight) { u.free = {}; u.turn = null; }
  if (u.free && !u.free.join) {
    if (flying || u.off < 6 && d > 45) u.free.join = laneAt(g, v.x, v.z, (e) => e.len > 10);
    else if (!driveFree(g, u, v, dt, p.x, p.z, want, pv ? 9 : 12, ps)) { if (d < 70 && slow) return dismount(g, u, v); u.free.join = laneAt(g, v.x, v.z, (e) => e.len > 10); }
    return;
  }
  if (u.free) return backToRoad(g, u, v, dt);
  if (now >= (u.planAt || 0)) { u.planAt = now + 1.6; const hot = now - u.seenAt < 6; planRoute(g, u, hot ? p.x : u.seenX, hot ? p.z : u.seenZ); }
  const there = driveLane(g, u, v, dt, want, true);
  if (there && slow && d < 70) dismount(g, u, v);
}
function coast(g, u, v, dt) { // hamowanie do zera po dotychczasowym torze
  if (u.free) { const x = v.x + Math.sin(v.yaw) * u.speed * dt, z = v.z + Math.cos(v.yaw) * u.speed * dt, q = resolveCircle(g.map, x, z, 1.25, v.y + 0.4); setPose(g, v, q.x, q.z, v.yaw, u.speed); return; }
  if (u.turn) u.turn.s = Math.min(u.turn.c.len, u.turn.s + u.speed * dt); else u.s = Math.min(u.lane.len, u.s + u.speed * dt);
  place(g, u, v);
}

function stepFoot(g, u, c, p, v, dt) {
  if (c.stunnedUntil > g.now) { c.speed = 0; return; }
  if (p) {
    const d = dist(c.x, c.z, p.x, p.z), pv = p.vehicleId && g.vehicles.get(p.vehicleId), away = v && (d > REMOUNT || (pv && Math.abs(pv.speed) > 6 && d > 25));
    if (!away) {
      if (g.now >= (c.seeAt || 0)) { c.seeAt = g.now + 0.3; c.sight = d < 60 && sees(g, c, p); }
      const hold = c.sight && d < 15 + (u.cops.indexOf(c.id) * 5);
      if (!hold) walk(g, c, c.sight ? p.x : u.seenX, c.sight ? p.z : u.seenZ, RUN, dt, 2); else { c.speed = 0; c.yaw = Math.atan2(p.x - c.x, p.z - c.z); }
      if (c.sight) fire(g, c, p, null);
      return;
    }
  } else if (u.inc && u.inc.until - g.now > 4) { // rozgląda się na miejscu zgłoszenia
    const a = u.cops.indexOf(c.id) * Math.PI + u.no; walk(g, c, u.inc.x + Math.sin(a) * 4, u.inc.z + Math.cos(a) * 4, RUN * 0.7, dt, 5); return;
  }
  if (!v) { c.speed = 0; return; }
  if (walk(g, c, v.x, v.z, p || u.inc ? RUN : WALK * 2, dt, vehicleRadius(VEHICLE_BY_ID[v.def]) + 1.6) || c.stuck > 5 || dist(c.x, c.z, v.x, v.z) > 160) {
    if (c.stuck > 5 && nearestPlayer(g, c.x, c.z) < 25 && c.stuck < 20) return;
    seat(g, c, v);
  }
}
function seat(g, c, v) {
  const i = v.occupants.indexOf(null); if (i < 0) return;
  v.occupants[i] = c.id; c.vehicleId = v.id; c.seat = i; c.stuck = 0; c.path = null;
  if (!v.driver) v.driver = c.id;
  c.x = v.x; c.y = v.y; c.z = v.z;
}
