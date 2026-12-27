// Pojazdy: garaż, wyjmowanie, wsiadanie/wysiadanie, uszkodzenia, taranowanie.
import { GARAGE_R } from '../../shared/bases.js';
import { VEHICLE_BY_ID, vehicleRadius, vehicleSize, freeVehicleFor, isAir, underCar } from '../../shared/vehicles.js';
import { maxPlausibleSpeed, CAR_AIR_MAX, CAR_GRAVITY, CAR_WATER_Y, BOAT_HOP } from '../../shared/physics.js';
import { tunedDef, normTune, tunePrice, tunable, canNitro, NITRO, PAINTS, ENGINE_LEVELS, ARMOR_LEVELS } from '../../shared/tuning.js';
import { dist, sameFloor } from '../../shared/geom.js';
import { civMass } from '../../shared/npcsim.js';
import { slideStep } from '../../shared/collide.js';
import { BAIL_MIN, bailDamage, bailTime, bailVelocity, doorSpot, fromCar, toCar } from '../../shared/bail.js';
import * as coast from './coast.js';
import * as heat from './heat.js'; // v69
import { trueSpeed } from './moveGuard.js';
import { heightAt, terrainAt, deckAt, resolveCircle, isSea, WATER_LEVEL, DEEP_WATER } from '../../shared/map.js';

const alt = (g, v) => (VEHICLE_BY_ID[v.def]?.kind === 'boat' || v.flooded ? 0 : v.y - heightAt(g.map, v.x, v.z));
export const LOCK_RANGE = 40; // zasięg pilota w kluczykach (m)

// v12: drużyna, po której stronie jest pojazd: kierowcy (np. złodziej w radiowozie), a bez kierowcy – właściciela.
// v48: swój pojazd (prowadzony przez swojego, a bez kierowcy: własny, kolegi z ekipy albo z misji ekipy)
export function friendly(g, v, p) {
  const d = g.players.get(v.driver) || g.players.get(v.owner);
  if (d) return g.same(d, p);
  return v.team === p.team && !(v.mission && missionRival(g, v, p));
}
function missionRival(g, v, p) { const M = g[g._mission?.missionKeyOfVehicle(v)]; return p.crew != null && M?.side != null && M.side !== p.crew; }
export function vehTeam(g, v) {
  const d = v.driver && g.players.get(v.driver);
  return d ? d.team : v.team;
}

// Kluczyki: jeden przedmiot w ekwipunku, pasuje do aktualnego pojazdu gracza (z garażu).
export function giveKey(g, p) {
  const inv = g._inventory;
  if (inv.hasItem(p, 'carKey')) return true;
  if (!inv.addItem(p, 'carKey', 1)) { g.notifyPlayer(p, { kind: 'error', text: 'Brak miejsca w ekwipunku na kluczyki.' }); return false; }
  return true;
}

// Czy gracz może wsiąść: zamknięte – nikt; auta własnej drużyny – tak; otwarte auta innych graczy – tak
// (także drugiej drużyny) i puste radiowozy policji NPC – tak (v72); pojazdy misji – nie. Nie siada się razem z przeciwnikami.
export function canBoard(g, p, v) {
  if (v.flooded) return { ok: false, why: 'Silnik zalany – to auto już nie pojedzie.' };
  if (v.locked) return { ok: false, why: 'Pojazd jest zamknięty.' };
  if (v.team !== p.team && !VEHICLE_BY_ID[v.def].free && v.mission) return { ok: false, why: 'Tego pojazdu nie możesz użyć.' };
  if (v.mission && missionRival(g, v, p)) return { ok: false, why: 'Tym pojazdem jeździ teraz inna ekipa.' };
  if (v.mission) { const key = g._mission.missionKeyOfVehicle(v), why = key && (g[key]?.state === 'active' || g[key]?.state === 'return') && g._squads.denied(g, p, key); if (why) return { ok: false, why }; } // v74
  for (const id of v.occupants) { const q = id && g.players.get(id); if (q && !g.same(q, p) && !(q.npc && q.state !== 'alive')) return { ok: false, why: 'W środku siedzi ktoś z drugiej drużyny.' }; }
  return { ok: true };
}

// [U] – zamyka / otwiera własny pojazd (kluczyki w ekwipunku, do 40 m albo ze środka).
export function toggleLock(g, p) {
  if (p.state !== 'alive' && p.state !== 'downed') return;
  if (!g._inventory.hasItem(p, 'carKey')) return g.notifyPlayer(p, { kind: 'error', text: 'Nie masz kluczyków.' });
  const v = p.activeVehicle && g.vehicles.get(p.activeVehicle);
  if (!v) return g.notifyPlayer(p, { kind: 'error', text: 'Twój pojazd stoi w garażu – wyjmij go najpierw.' });
  if (p.vehicleId !== v.id && dist(p.x, p.z, v.x, v.z) > LOCK_RANGE) return g.notifyPlayer(p, { kind: 'error', text: `Jesteś za daleko od pojazdu (pilot działa do ${LOCK_RANGE} m).` });
  v.locked = !v.locked;
  g.fx({ k: 'lock', x: v.x, z: v.z, on: v.locked ? 1 : 0, vid: v.id });
  g.notifyPlayer(p, { kind: 'info', text: `${VEHICLE_BY_ID[v.def].name}: ${v.locked ? 'zamknięty ' : 'otwarty '}` });
}

export const plausibleSpeed = maxPlausibleSpeed;
const AIR_ALT = 3;              // od tej wysokości pojazd „leci” (nie da się wsiąść)
const MAX_AIR_SEC = 8; // v38: tyle najdłużej może trwać skok auta
const SINK = { heli: 9, plane: 14 }; // m/s – opadanie maszyny bez pilota

// v25: tuning gracza dla modelu (silnik / pancerz / lakier) i definicja pojazdu po tuningu.
export function tuneOf(p, defId) { return normTune(p?.tuning?.[defId]); }
export function defOf(v) { return tunedDef(VEHICLE_BY_ID[v.def], v.tune); }

function garageBaseNear(g, p) {
  const base = g.ownBaseAt(p, 8) || g.homeOf(p);
  return dist(p.x, p.z, base.garage.zone.x, base.garage.zone.z) < GARAGE_R + 1.5 && sameFloor(p, base) ? base : null;
}

// v25: [tuning w garażu bazy] – kolejny poziom silnika / pancerza albo lakier dla modelu z garażu gracza.
// Płaci się gotówką przy sobie (złodzieje ze zniżką po wulkanie). Jeśli ten model właśnie jeździ – zmiana od razu.
export function tune(g, p, defId, part, value) {
  const def = VEHICLE_BY_ID[defId];
  if (!def || p.state !== 'alive' || !['e', 'a', 'c', 'n'].includes(part)) return;
  if (!tunable(def) || def.team !== p.team || (part === 'n' && !canNitro(def))) return g.notifyPlayer(p, { kind: 'error', text: 'Tego pojazdu nie da się tuningować.' });
  if (!p.garage.has(defId)) return g.notifyPlayer(p, { kind: 'error', text: 'Tuning tylko dla pojazdów z twojego garażu.' });
  if (!garageBaseNear(g, p)) return g.notifyPlayer(p, { kind: 'error', text: 'Tuning zrobisz w garażu swojej bazy.' });
  const cur = tuneOf(p, defId);
  const base = tunePrice(cur, part, value);
  if (base == null) return g.notifyPlayer(p, { kind: 'error', text: part === 'c' ? 'Ten lakier już jest.' : part === 'n' ? 'Ten pojazd ma już nitro.' : 'To już najwyższy poziom.' });
  const price = g._economy ? g._economy.priceFor(g, p, base) : base;
  if (!g.spend(p, price)) return g.notifyPlayer(p, { kind: 'error', text: `Za mało gotówki (${fmt(price)}).${p.team === 'thieves' ? ' Wypłać pieniądze z sejfu drużyny.' : ''}` });
  const next = { ...cur };
  if (part === 'e') next.e++; else if (part === 'a') next.a++; else if (part === 'n') next.n = 1; else next.c = value | 0;
  (p.tuning || (p.tuning = {}))[defId] = next;
  p.tuneSpent = (p.tuneSpent || 0) + price;
  // pojazd tego modelu, który gracz ma teraz na mapie – od razu po tuningu (HP rośnie o różnicę maksimum)
  const v = p.activeVehicle && g.vehicles.get(p.activeVehicle);
  if (v && v.def === defId) {
    const oldMax = defOf(v).hp;
    v.tune = next;
    const newMax = defOf(v).hp;
    v.hp = Math.min(newMax, v.hp + Math.max(0, newMax - oldMax));
  }
  const what = part === 'e' ? `silnik – poziom ${next.e} (+${Math.round((ENGINE_LEVELS[next.e - 1].speed - 1) * 100)}% prędkości)`
    : part === 'a' ? `pancerz – poziom ${next.a} (+${Math.round((ARMOR_LEVELS[next.a - 1].hp - 1) * 100)}% wytrzymałości)`
    : part === 'n' ? 'nitro (w aucie klawisz ‹nitro›)'
    : `lakier „${PAINTS[next.c].name}”`;
  g.notifyPlayer(p, { kind: 'buy', text: `Tuning ${def.name}: ${what}${price ? ` (−${fmt(price)})` : ''}.` });
  return true;
}

// Nitro: kierowca odpala je w aucie, które je ma. Przerwa należy też do właściciela i modelu, więc wyjęcie auta z garażu od nowa jej nie skraca.
export function nitroWait(g, v) { return Math.max(0, (v.nitroReady || 0) - g.now, (g.players.get(v.owner)?.nitroAt?.[v.def] || 0) - g.now); }
export function nitro(g, p) {
  const v = p.vehicleId && g.vehicles.get(p.vehicleId);
  if (!v || v.driver !== p.id || p.state !== 'alive' || !v.tune?.n || v.flooded || nitroWait(g, v) > 0.5) return; // 0,5 s zapasu na opóźnienia łącza
  v.nitroUntil = g.now + NITRO.sec; v.nitroReady = v.nitroUntil + NITRO.cooldown;
  const o = g.players.get(v.owner); if (o) (o.nitroAt ||= {})[v.def] = v.nitroReady;
  return true;
}
// Najwyższa prędkość, w którą serwer wierzy. Po nitrze jeszcze 3 s zapasu: auto zwalnia stopniowo, a pakiety bywają spóźnione.
export const topSpeed = (v, since) => plausibleSpeed(defOf(v)) * (v.nitroUntil > since - 3 ? NITRO.boost : 1);
const fmt = (n) => '$' + Math.round(n).toLocaleString('pl-PL');

// Wolne stanowisko w bazie: najpierw namalowane miejsca (albo lądowisko), a gdy są zajęte – wolny kawałek placu obok
// (v34: wcześniej kolejne pojazdy stawały jeden w drugim).
function parkingSpot(g, base, def, ignoreId) {
  const heli = def.kind === 'heli', gap = heli ? 9 : 3.5, R = vehicleRadius(def);
  const free = (q) => ![...g.vehicles.values()].some((v) => v.id !== ignoreId && dist(v.x, v.z, q.x, q.z) < Math.max(gap, VEHICLE_BY_ID[v.def].kind === 'heli' ? 7 : 0));
  const main = heli ? [base.helipad] : base.pads;
  const hit = main.find(free);
  if (hit) return hit;
  const step = heli ? 10 : 7;
  for (let ring = 1; ring <= 4; ring++) for (const m of main) for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, q = { x: m.x + Math.sin(a) * step * ring, z: m.z + Math.cos(a) * step * ring };
    if (Math.abs(q.x - base.x) > base.halfW - R || Math.abs(q.z - base.z) > base.halfD - R || !free(q)) continue;
    if (!resolveCircle(g.map, q.x, q.z, R + 0.5, heightAt(g.map, q.x, q.z)).hit) return q;
  }
  return null;
}

export function spawnFromGarage(g, p, defId) {
  const def0 = VEHICLE_BY_ID[defId];
  if (!def0 || def0.team !== p.team || p.state !== 'alive' || p.vehicleId) return;
  if (!p.garage.has(defId)) return g.notifyPlayer(p, { kind: 'error', text: 'Nie masz tego pojazdu w garażu.' });
  const base = garageBaseNear(g, p);
  if (!base) return g.notifyPlayer(p, { kind: 'error', text: 'Podejdź do garażu w bazie.' });
  const tuneNow = tuneOf(p, defId), def = tunedDef(def0, tuneNow);
  if (p.vehicleReadyAt > g.now) return g.notifyPlayer(p, { kind: 'error', text: `Pojazd będzie gotowy za ${Math.ceil(p.vehicleReadyAt - g.now)} s.` });
  const pos = parkingSpot(g, base, def, p.activeVehicle);
  if (!pos) return g.notifyPlayer(p, { kind: 'error', text: 'Plac przed garażem jest zastawiony – odjedź autami i spróbuj znowu.' });
  if (p.activeVehicle) despawn(g, p.activeVehicle);
  const v = {
    id: g.nextVehicleId++, def: defId, team: p.team, owner: p.id,
    x: pos.x, y: heightAt(g.map, pos.x, pos.z), z: pos.z, yaw: base.facing, speed: 0, lean: 0, pitch: 0, roll: 0,
    hp: def.hp, driver: null, occupants: new Array(def.seats).fill(null), siren: false, locked: false, tune: tuneNow,
  };
  g.vehicles.set(v.id, v);
  p.activeVehicle = v.id;
  giveKey(g, p);
  g.notifyPlayer(p, { kind: 'info', text: `${def.name} czeka na ${def.kind === 'heli' ? 'lądowisku' : 'stanowisku przed garażem'}.` });
  return v;
}

// v24/v36: garaż miejski (po jednym w każdym mieście, obie drużyny). Wydaje dowolne auto lub motocykl z garażu
// gracza – z jego tuningiem, ale tuningować tu nie można (tylko w bazie). Darmowe auto drużyny jest bez czekania
// po zniszczeniu poprzedniego; kupione – jak w bazie. Poprzedni pojazd wraca do garażu. Helikopter tylko w bazie.
export const CITY_GARAGE_R = 7;
export function cityGarageNear(g, x, z, r = CITY_GARAGE_R) {
  return (g.map.cityGarages || []).find((c) => dist(x, z, c.zone.x, c.zone.z) < r) || null;
}
export function spawnFromCityGarage(g, p, defId) {
  if (p.state !== 'alive' || p.vehicleId) return;
  const cg = cityGarageNear(g, p.x, p.z, CITY_GARAGE_R + 2);
  if (!cg) return g.notifyPlayer(p, { kind: 'error', text: 'Podejdź do bramy garażu miejskiego.' });
  if ((p.cityCarAt || 0) > g.now - 3) return;
  const free = freeVehicleFor(p.team), def0 = defId == null ? free : VEHICLE_BY_ID[defId];
  if (!def0 || def0.team !== p.team) return;
  if (!p.garage.has(def0.id)) return g.notifyPlayer(p, { kind: 'error', text: 'Nie masz tego pojazdu – kup go w salonie.' });
  if (def0.kind !== 'car' && def0.kind !== 'moto') return g.notifyPlayer(p, { kind: 'error', text: 'Helikopter wyjmiesz tylko w swojej bazie.' });
  if (def0 !== free && p.vehicleReadyAt > g.now) return g.notifyPlayer(p, { kind: 'error', text: `Pojazd będzie gotowy za ${Math.ceil(p.vehicleReadyAt - g.now)} s.` });
  const tuneNow = tuneOf(p, def0.id), def = tunedDef(def0, tuneNow); // v25: z tuningiem gracza
  // miejsce na ulicy przed bramą – jeśli zajęte, kawałek dalej wzdłuż ulicy
  const ax = Math.sin(cg.car.yaw), az = Math.cos(cg.car.yaw);
  let pos = null;
  for (const o of [0, 7, -7, 14, -14]) {
    const q = { x: cg.car.x + ax * o, z: cg.car.z + az * o };
    if (![...g.vehicles.values()].some((v) => dist(v.x, v.z, q.x, q.z) < 4)) { pos = q; break; }
  }
  if (!pos) return g.notifyPlayer(p, { kind: 'error', text: 'Ulica przed garażem jest zastawiona – odjedź autami i spróbuj znowu.' });
  if (p.activeVehicle) despawn(g, p.activeVehicle);
  p.cityCarAt = g.now;
  const v = {
    id: g.nextVehicleId++, def: def.id, team: p.team, owner: p.id,
    x: pos.x, y: heightAt(g.map, pos.x, pos.z), z: pos.z, yaw: cg.car.yaw, speed: 0, lean: 0, pitch: 0, roll: 0,
    hp: def.hp, driver: null, occupants: new Array(def.seats).fill(null), siren: false, locked: false, city: true, tune: tuneNow,
  };
  g.vehicles.set(v.id, v);
  p.activeVehicle = v.id;
  giveKey(g, p);
  g.notifyPlayer(p, { kind: 'info', text: `Garaż miejski (${cg.town}): ${def.name} czeka przed bramą.` });
  return v;
}

export function despawn(g, vid) {
  const v = g.vehicles.get(vid);
  if (!v) return;
  v.gone = true; // pojazd znika – nikt już nie przejmuje sterów
  for (const pid of v.occupants) if (pid) exit(g, g.players.get(pid), true);
  g.vehicles.delete(vid);
  const owner = g.players.get(v.owner);
  if (owner && owner.activeVehicle === vid) owner.activeVehicle = null;
}

// v34: do auta na ulicy nie wsiada się z piętra wieżowca ani z piwnicy
const reachable = (p, v) => Math.abs((p.y ?? v.y) - v.y) < 4.5 && !(p.y != null && underCar(p, v)); // v68: z piwnicy nie wsiada się do auta na parkingu

export function enter(g, p, vid) {
  if (p.state !== 'alive' || p.vehicleId) return;
  if (p.haul != null) return g.notifyPlayer(p, { kind: 'error', text: 'Masz ręce zajęte łupem – najpierw załaduj go na pick-upa albo odstaw [E].' }); // v44
  if (p.pallet != null) return g.notifyPlayer(p, { kind: 'error', text: 'Najpierw odstaw paletę [E] albo załaduj ją do dostawczaka.' }); // v29
  let v = vid != null ? g.vehicles.get(vid) : null;
  if (!v) { // najbliższy pojazd, do którego wolno wsiąść
    let bd = Infinity;
    for (const c of g.vehicles.values()) { const d = dist(p.x, p.z, c.x, c.z); if (d < bd && reachable(p, c) && canBoard(g, p, c).ok) { bd = d; v = c; } }
  }
  if (!v) return;
  const def = VEHICLE_BY_ID[v.def];
  if (dist(p.x, p.z, v.x, v.z) > vehicleRadius(def) + 4 || alt(g, v) > AIR_ALT || !reachable(p, v)) return;
  const can = canBoard(g, p, v);
  if (!can.ok) return g.notifyPlayer(p, { kind: 'error', text: can.why });
  if (v.npc && !p.npc) g._npcPolice.stolen(g, v); // v72: patrol traci radiowóz
  const seat = v.occupants.indexOf(null);
  if (seat < 0) return g.notifyPlayer(p, { kind: 'error', text: 'Brak wolnych miejsc.' });
  v.occupants[seat] = p.id;
  if (!v.driver) v.driver = p.id;
  // kierowca zawsze na miejscu 0
  if (v.driver === p.id && seat !== 0) { const other = v.occupants[0]; v.occupants[0] = p.id; v.occupants[seat] = other; }
  p.vehicleId = v.id; p.seat = v.occupants.indexOf(p.id);
  p.reloadUntil = 0;
  const heists = g._heists; if (heists) heists.cancelFor(g, p, 'vehicle');
  g.teleport(p, v.x, v.y, v.z, v.yaw);
  g.send(p.id, { t: 'seat', vid: v.id, driver: v.driver === p.id, speed: v.speed });
}

export function exit(g, p, force = false) {
  if (!p || !p.vehicleId) return;
  const v = g.vehicles.get(p.vehicleId);
  p.vehicleId = null; p.seat = -1;
  if (!v) return;
  if (!force && alt(g, v) > 4) { // nie wyskakujemy z lecącego helikoptera
    p.vehicleId = v.id; p.seat = v.occupants.indexOf(p.id);
    return g.notifyPlayer(p, { kind: 'error', text: 'Wyląduj, zanim wysiądziesz.' });
  }
  const i = v.occupants.indexOf(p.id);
  if (i >= 0) v.occupants[i] = null;
  const vk = VEHICLE_BY_ID[v.def].kind, land = vk === 'car' || vk === 'moto', going = v.coast ? v.coast.v : v.speed * (v.rev ? -1 : 1); // v68: prędkość ze znakiem
  if (v.driver === p.id) {
    const sp = v.speed;
    v.driver = null; v.speed = 0;
    if (land && !force && !v.gone) coast.start(g, v, going, p.id); // v68: auto toczy się dalej
    // na ziemi pasażer przejmuje kierownicę tylko, gdy sam się przesiądzie (wyjdź/wejdź);
    // w powietrzu (v34) – od razu, inaczej maszyna wisiałaby bez pilota, a on nie mógłby wysiąść
    if (!v.gone && isAir(VEHICLE_BY_ID[v.def]) && alt(g, v) > AIR_ALT) takeControls(g, v, sp);
  }
  const def = VEHICLE_BY_ID[v.def];
  const off = vehicleRadius(def) + 1.2;
  let x = v.x - Math.cos(v.yaw) * off, z = v.z + Math.sin(v.yaw) * off;
  // v66: auto staje tuż przy ścianie. v68: wysiada się przy drzwiach swojego fotela; gdy jest tam mur, płot albo inne auto –
  // drugimi drzwiami, a w ostateczności z tyłu lub z przodu.
  let side = 1;
  if (land) {
    const own = doorSpot(def, Math.max(0, i)), other = { l: -own.l, f: own.f }, end = vehicleSize(def).hl + 0.9;
    const way = [own, other, { l: 0, f: -end }, { l: 0, f: end }].find((q) => clearWay(g, v, q)) || own, w = fromCar(v, way.l, way.f);
    x = w.x; z = w.z; side = Math.sign(way.l) || 1;
  }
  // v19: z łodzi – na najbliższy suchy ląd / pomost / pas startowy
  if (def.kind === 'boat') {
    // v30: na stanowisku cumowania przy pasie – łódź cumuje, a gracz wychodzi od razu na pas startowy
    const dock = g.map.mission?.dock, docked = dock && dist(v.x, v.z, dock.x, dock.z) <= dock.r + 1;
    if (docked && !v.driver) Object.assign(v, { x: dock.x, z: dock.z, yaw: dock.yaw });
    const spot = docked ? dock.out : drySpot(g, v);
    if (!spot && !force) {
      p.vehicleId = v.id; p.seat = v.occupants.indexOf(p.id);
      if (p.seat < 0) { const k = v.occupants.indexOf(null); v.occupants[k] = p.id; p.seat = k; }
      if (!v.driver && p.seat === 0) v.driver = p.id;
      return g.notifyPlayer(p, { kind: 'error', text: 'Podpłyń do brzegu, pomostu albo pasa startowego, żeby wysiąść.' });
    }
    if (spot) { x = spot.x; z = spot.z; }
  } else {
    // v19: pojazd na dachu wieżowca / pasie startowym – wysiadamy na tę samą powierzchnię
    const dk = deckAt(g.map, v.x, v.z);
    if (dk) { x = Math.min(dk.maxX - 1.2, Math.max(dk.minX + 1.2, x)); z = Math.min(dk.maxZ - 1.2, Math.max(dk.minZ + 1.2, z)); }
  }
  const bail = land && !force && Math.abs(going) >= BAIL_MIN; // v68: wyskok z jadącego auta
  g.teleport(p, x, null, z, bail && going < 0 ? v.yaw + Math.PI : v.yaw);
  if (!bail) return g.send(p.id, { t: 'seat', vid: null });
  const dur = bailTime(going), { vx, vz } = bailVelocity(going, v.yaw, side), dmg = bailDamage(going);
  p.bailUntil = g.now + dur; p.bailDur = dur;
  g.send(p.id, { t: 'seat', vid: null, bail: { vx: +vx.toFixed(2), vz: +vz.toFixed(2), dur: +dur.toFixed(2), dmg } });
  g._combat.applyDamage(g, p, dmg, null, { bail: true });
}
// v68: czy z fotela do punktu q (układ auta) nie ma ściany i czy nie stoi tam inny pojazd
function clearWay(g, v, q) {
  const n = Math.ceil(Math.hypot(q.l, q.f) / 0.3), a = { l: 0, f: q.l ? q.f : 0 };
  for (let k = 2; k <= n; k++) { const w = fromCar(v, a.l + (q.l - a.l) * k / n, a.f + (q.f - a.f) * k / n); if (resolveCircle(g.map, w.x, w.z, 0.3, v.y + 0.5).hit) return false; }
  const w = fromCar(v, q.l, q.f);
  for (const o of g.vehicles.values()) {
    if (o === v || Math.abs(o.y - v.y) > 2 || dist(o.x, o.z, w.x, w.z) > 7) continue;
    const s = vehicleSize(VEHICLE_BY_ID[o.def]), c = toCar(o, w.x, w.z); if (Math.abs(c.l) < s.hw + 0.35 && Math.abs(c.f) < s.hl + 0.35) return false;
  }
  return true;
}

function takeControls(g, v, speed) {
  const q = v.occupants.map((id) => id && g.players.get(id)).find((o) => o && o.connected && o.state === 'alive');
  if (!q) return;
  v.occupants[v.occupants.indexOf(q.id)] = null; v.occupants[0] = q.id;
  v.driver = q.id; v.speed = speed; q.seat = 0;
  g.teleport(q, v.x, v.y, v.z, v.yaw);
  g.send(q.id, { t: 'seat', vid: v.id, driver: true, speed, air: 1 });
  g.notifyPlayer(q, { kind: 'warn', text: 'Pilot wypadł z gry – przejmujesz stery!' });
}

// Najbliższy suchy punkt przy łodzi (do ~9 m od burty), wolny od budynków.
export function drySpot(g, v) {
  const R = vehicleRadius(VEHICLE_BY_ID[v.def]);
  for (let r = R + 0.8; r <= R + 9; r += 0.8) {
    let best = null;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2, x = v.x + Math.sin(a) * r, z = v.z + Math.cos(a) * r;
      const h = heightAt(g.map, x, z);
      if (h < 0.2) continue;
      const res = resolveCircle(g.map, x, z, 0.45, h + 0.5);
      if (res.hit) continue;
      if (!best || h > best.h) best = { x, z, h };
    }
    if (best) return best;
  }
  return null;
}

export function syncOccupants(g, v) {
  for (const pid of v.occupants) {
    if (!pid || pid === v.driver) continue;
    const q = g.players.get(pid);
    if (q) { q.x = v.x; q.y = v.y; q.z = v.z; q.speed = v.speed; }
  }
}

export function toggleSiren(g, p) {
  const v = p.vehicleId && g.vehicles.get(p.vehicleId);
  if (!v || v.driver !== p.id || v.team !== 'police') return;
  v.siren = !v.siren;
}

export function horn(g, p) {
  const v = p.vehicleId && g.vehicles.get(p.vehicleId);
  if (!v || v.driver !== p.id || (v.lastHorn || 0) > g.now - 0.6) return;
  v.lastHorn = g.now;
  g.fx({ k: 'horn', x: v.x, z: v.z });
}

export function damageVehicle(g, v, amount, by) {
  if (amount <= 0 || !g.vehicles.has(v.id)) return;
  const byP = by && typeof by === 'object' ? by : by != null ? g.players.get(by) : null;
  const mk = g._mission?.missionKeyOfVehicle(v);
  if (mk && byP) g._mission.noteStop(g, mk, byP); // v24: policjant uderzył pojazd misji złodziei
  v.hp -= amount;
  if (v.hp <= 0) destroy(g, v, by);
}

// Wybuch pojazdu: kierowca i pasażerowie przeżywają z 1 HP (wyrzuceni obok wraku),
// piesi w pobliżu dostają obrażenia, sąsiednie pojazdy są uszkadzane.
export function destroy(g, v, by) {
  const def = VEHICLE_BY_ID[v.def];
  const occ = v.occupants.filter(Boolean).map((id) => g.players.get(id));
  const { x, y, z, yaw } = v;
  despawn(g, v.id);
  const owner = g.players.get(v.owner);
  if (owner) owner.vehicleReadyAt = g.now + g.cfg.vehicleRespawnCooldownSec;
  g.notifyAll({ kind: 'boom', text: `${def.name} wybuchł!`, x, z });
  g.fx({ k: 'boom', x, y, z, yaw, vd: def.id });
  if (def.kind === 'plane') { // v19: samolot – załoga ginie (odrodzenie w losowej kryjówce), misja przepada
    for (const q of occ) g._mission?.planeDeath(g, q);
    g._mission?.planeDestroyed(g, v);
  } else for (const q of occ) if (q && q.state === 'alive') { if (q.npc) { g._npcPolice.kill(g, q); heat.add(g, by && typeof by === 'object' ? by : g.players.get(by), g.cfg.heat.copKill); } else { q.hp = 1; q.armor = 0; } }
  explosion(g, x, z, by, new Set(occ.filter(Boolean).map((q) => q.id)), y);
}

// y – wysokość wybuchu (v34): helikopter zestrzelony wysoko nie rani ludzi na ziemi ani na innych piętrach
export function explosion(g, x, z, by, skip = new Set(), y = null) {
  const R = g.cfg.explosionRadius, far = (q) => Math.hypot(q.x - x, q.z - z, y == null ? 0 : (q.y ?? y) - y);
  for (const q of g.players.values()) {
    if (skip.has(q.id) || q.vehicleId || q.state !== 'alive') continue;
    const d = far(q);
    if (d < R) g._combat.applyDamage(g, q, g.cfg.explosionDamage * (1 - d / R), by, { explosion: true });
  }
  for (const o of [...g.vehicles.values()]) {
    const d = far(o);
    if (d < R + 1) damageVehicle(g, o, 60 * (1 - d / (R + 1)), by);
  }
  g.npcs?.panic(x, z, 90, g.now);
}

// Obrażenia od uderzenia (m/s) – zależą od prędkości (kwadratowo) i masy pojazdu.
export function crashDamage(g, def, impact) {
  const imp = Math.min(Math.abs(impact), plausibleSpeed(def));
  if (imp < g.cfg.crashMinImpact) return 0;
  return g.cfg.crashDamage * (imp - 3.5) ** 2 / def.mass ** 0.3 * (def.kind === 'moto' ? 0.6 : 1);
}

// Uderzenie w budynek, inne auto lub auto NPC zgłoszone przez kierowcę.
export function crash(g, p, impact) {
  const v = p.vehicleId && g.vehicles.get(p.vehicleId);
  if (!v || v.driver !== p.id || !Number.isFinite(impact)) return;
  if ((v.lastCrash || 0) > g.now - 0.25) return; // jedno uderzenie = jedno zgłoszenie
  const vdef = VEHICLE_BY_ID[v.def];
  if (vdef.kind === 'plane' && impact >= 900) { v.lastCrash = g.now; return damageVehicle(g, v, v.hp + 1, null); } // v19: rozbity samolot
  const dmg = crashDamage(g, vdef, impact);
  if (dmg <= 0) return;
  v.lastCrash = g.now;
  damageVehicle(g, v, dmg, null);
}

// v38: wysokość auta / motocykla. W skoku bierzemy ją od klienta, ale z limitem wysokości i czasu lotu
// (auto nie może „wisieć” w powietrzu ani się w nim wznosić bez końca).
export function groundVehicleY(g, v, ground, y) {
  if (ground < DEEP_WATER) ground = Math.max(ground, CAR_WATER_Y); // v46: w wodzie trzyma się tuż pod powierzchnią
  if (!Number.isFinite(y) || y - ground < 0.15) { v.airSince = null; return ground; }
  if (v.airSince == null) v.airSince = g.now;
  if (g.now - v.airSince > MAX_AIR_SEC) return ground;
  return Math.min(y, ground + CAR_AIR_MAX, Math.max(ground, v.y ?? ground) + 4);
}

// v46: auto albo motocykl w głębokiej wodzie – silnik zalany na dobre: nie wybucha, nie traci wytrzymałości, ale już nie
// pojedzie. Z garażu bierze się nowy egzemplarz (stary znika wtedy jak każdy poprzedni pojazd).
export function drown(g, v, ground) {
  if (v.flooded || ground >= DEEP_WATER || v.y > WATER_LEVEL || !['car', 'moto'].includes(VEHICLE_BY_ID[v.def].kind)) return;
  v.flooded = true; v.siren = false;
  for (const id of v.occupants) { const q = id && g.players.get(id); if (q) g.notifyPlayer(q, { kind: 'warn', text: 'Silnik zalany – auto już nie pojedzie. Wysiądź [E] i płyń do brzegu.' }); }
}

// Potrącenie przechodnia lub zderzenie z autem NPC. Serwer sprawdza odległość i prędkość.
export function npcHit(g, p, m) {
  const v = p.vehicleId && g.vehicles.get(p.vehicleId);
  if (!v || v.driver !== p.id || !g.npcs) return;
  const def = defOf(v); // v25: z tuningiem silnika
  if ((def.kind === 'heli' || def.kind === 'plane') && alt(g, v) > 2) return;
  if (def.kind === 'boat') return;
  const i = m.i | 0, now = g.now;
  const sp = trueSpeed(p, v.speed, now), dir = Math.sign(v.speed || 0), vx = Math.sin(v.yaw) * sp * dir, vz = Math.cos(v.yaw) * sp * dir;
  if (m.k === 'p') {
    const q = g.npcs.peds[i];
    if (!q || sp < 2.5 || dist(v.x, v.z, q.x, q.z) > vehicleRadius(def) + 4) return;
    if (g.npcs.hitPed(i, vx, vz, now)) heat.add(g, p, g.cfg.heat.pedHit);
  } else if (m.k === 'c') {
    const c = g.npcs.cars[i];
    if (!c || dist(v.x, v.z, c.x, c.z) > vehicleRadius(def) + 7) return;
    const imp = Math.min(Math.abs(+m.imp || 0), sp + 4, topSpeed(v, now));
    let dx = +m.dx, dz = +m.dz; // kierunek odepchnięcia auta NPC (od mojego pojazdu)
    if (!Number.isFinite(dx) || !Number.isFinite(dz) || Math.hypot(dx, dz) < 1e-3) { dx = vx; dz = vz; }
    // v66: pchnięcie i obrót z fizyki kierowcy, ale najwyżej tyle, ile daje pęd jego auta
    const top = 1.4 * imp * def.mass / (def.mass + civMass(c.type)) + 0.5, shove = Number.isFinite(m.dv) ? { dv: Math.max(0, Math.min(top, m.dv)), w: clampN(m.w, 3) } : null;
    const r = g.npcs.hitCar(i, dx, dz, imp, now, shove);
    if (r && r.wrecked) { g.fx({ k: 'boom', x: r.x, y: heightAt(g.map, r.x, r.z), z: r.z, yaw: c.yaw, vd: 'civ' }); explosion(g, r.x, r.z, null, undefined, heightAt(g.map, r.x, r.z)); }
  }
}

const clampN = (v, a) => (Number.isFinite(v) ? Math.max(-a, Math.min(a, v)) : 0);
// v66: moje auto pcha inny pojazd. Z kierowcą: jego klient dostaje pchnięcie (on liczy swoją jazdę); bez kierowcy: auto
// zsuwa się z miejsca na serwerze (slideStep). Pojazdy misji stoją – nikt nie zepchnie ich z miejsca odbioru.
export const pushable = (v) => !v.mission && ['car', 'moto'].includes(VEHICLE_BY_ID[v.def].kind);
export function push(g, p, m) {
  const v = p.vehicleId && g.vehicles.get(p.vehicleId), o = g.vehicles.get(m.id);
  if (!v || v.driver !== p.id || !o || o === v || !['car', 'moto'].includes(VEHICLE_BY_ID[v.def].kind) || !['car', 'moto'].includes(VEHICLE_BY_ID[o.def].kind)) return;
  const def = defOf(v), od = VEHICLE_BY_ID[o.def], near = vehicleRadius(def) + vehicleRadius(od) + 3;
  if (dist(v.x, v.z, o.x, o.z) > near || Math.abs(v.y - o.y) > 2.5 || (p.lastPush?.[o.id] || 0) > g.now - 0.07) return;
  (p.lastPush ||= {})[o.id] = g.now;
  const top = Math.min(30, 1.4 * (trueSpeed(p, v.speed, g.now) + Math.abs(o.speed || 0) + 6) * def.mass / (def.mass + od.mass)); // więcej pędu moje auto nie odda
  const cap = (x, z) => { x = Number.isFinite(x) ? x : 0; z = Number.isFinite(z) ? z : 0; const l = Math.hypot(x, z), k = l > top ? top / l : 1; return [x * k, z * k]; };
  const w = clampN(m.w, 4);
  if (o.driver) {
    const q = g.players.get(o.driver), [dvx, dvz] = cap(m.dvx, m.dvz); if (!q) return;
    if (q.npc) g._npcPolice.bump(g, o, dvx, dvz);
    else g.send(q.id, { t: 'bump', vid: o.id, by: v.id, dvx: +dvx.toFixed(2), dvz: +dvz.toFixed(2), w: +w.toFixed(2) });
    return;
  }
  if (!pushable(o) || o.flooded) return;
  const [vx, vz] = cap(m.vx, m.vz);
  if ([m.x, m.z, m.yaw].every(Number.isFinite) && dist(m.x, m.z, o.x, o.z) < 1.5 + top * 0.2 && dist(m.x, m.z, v.x, v.z) < near) {
    const s = vehicleSize(od), r = resolveCircle(g.map, m.x, m.z, s.hw * 0.8, o.y + 0.5); // klient nie wepchnie auta w ścianę
    o.x = r.x; o.z = r.z; o.yaw = m.yaw;
  }
  o.slide = { vx, vz, w };
}
function slide(g, v, dt) {
  const q = { x: v.x, z: v.z, yaw: v.yaw, ...v.slide }, y0 = heightAt(g.map, v.x, v.z), ground = v.y - y0 < 0.3, on = slideStep(g.map, q, VEHICLE_BY_ID[v.def], dt);
  v.x = q.x; v.z = q.z; v.yaw = q.yaw; v.slide = on ? { vx: q.vx, vz: q.vz, w: q.w } : null;
  if (ground) v.y = heightAt(g.map, v.x, v.z);
  syncOccupants(g, v);
}

// Taranowanie pojazdu lub pieszego. Serwer sprawdza odległość i prędkość.
export function ram(g, p, m) {
  const v = p.vehicleId && g.vehicles.get(p.vehicleId);
  if (!v || v.driver !== p.id) return;
  const def = defOf(v); // v25: z tuningiem silnika
  const imp = Math.min(Math.abs(+m.impact || 0), trueSpeed(p, v.speed, g.now) + 3, topSpeed(v, g.now));
  if (imp < 4) return;
  if (m.kind === 'v' ? !g.vehicles.has(m.id) : m.kind !== 'p' || !g.players.has(m.id)) return;
  const key = `${m.kind}:${m.id}`;
  if ((p.lastRam.get(key) || 0) > g.now - 1) return;
  p.lastRam.set(key, g.now);
  if (m.kind === 'v') {
    const o = g.vehicles.get(m.id);
    if (!o || o.id === v.id || alt(g, o) > 3 || alt(g, v) > 3) return;
    const od = VEHICLE_BY_ID[o.def];
    if (dist(v.x, v.z, o.x, o.z) > vehicleRadius(def) + vehicleRadius(od) + 3) return;
    const ratio = def.mass / od.mass;
    const dmgOther = Math.min(g.cfg.maxRamDamage * 1.5, (imp - 3) * 2.2 * ratio);
    // własne uszkodzenia kierowca zgłasza osobno (crash), tu tylko taranowany wróg
    if (!friendly(g, o, p)) damageVehicle(g, o, dmgOther, p.id);
  } else if (m.kind === 'p') {
    const q = g.players.get(m.id);
    if (!q || g.same(q, p) || q.vehicleId || q.state !== 'alive') return;
    if (dist(v.x, v.z, q.x, q.z) > vehicleRadius(def) + 3 || !sameFloor(v, q)) return;
    g._combat.applyDamage(g, q, Math.min(80, imp * 3.5 * Math.min(2, def.mass + 0.5)), p.id, { ram: true });
  }
}

export function update(g, now, dt = 0.05, slow = dt) { // slow – czas świata w ostatnich sekundach gry
  // pojazdy bez kierowcy dotaczają się i stają; ruch pozostałych liczy klient kierowcy
  for (const v of [...g.vehicles.values()]) {
    if (v.driver) { v.slide = v.coast = null; continue; }
    if (v.coast) coast.step(g, v, slow); else v.speed = 0; // v68
    if (!g.vehicles.has(v.id)) continue; // rozbite do końca
    if (v.slide) slide(g, v, dt);
    const kind = VEHICLE_BY_ID[v.def].kind;
    if (SINK[kind]) sink(g, v, kind, dt);
    else if (kind === 'boat') { const y = boatRest(g, v); v.y = v.y > y ? Math.max(y, v.y - 4 * dt) : y; } // v68: kierowca wysiadł w trakcie skoku
    else settle(g, v, dt);
  }
}
// v68: wysokość łodzi liczona od fali w tym miejscu (falę dodaje każdy u siebie): 0 na wodzie, więcej w skoku i na brzegu.
const boatRest = (g, v) => Math.max(WATER_LEVEL, terrainAt(g.map, v.x, v.z) + 0.3);
export const boatY = (g, v, y) => Math.max(-0.5, Math.min(Number.isFinite(y) ? y : 0, boatRest(g, v) + BOAT_HOP + 0.3));
// v38: kierowca zniknął w trakcie skoku – auto samo spada na ziemię (w wodzie – zalany silnik)
function settle(g, v, dt) {
  let ground = heightAt(g.map, v.x, v.z); const deep = ground < DEEP_WATER; if (deep) ground = Math.max(ground, CAR_WATER_Y);
  if (v.y - ground < 0.05) { v.fallV = 0; return; }
  v.fallV = (v.fallV || 0) + CAR_GRAVITY * dt;
  v.y = Math.max(ground, v.y - v.fallV * dt); v.pitch = v.roll = v.lean = 0;
  if (deep) drown(g, v, DEEP_WATER - 1);
  syncOccupants(g, v);
}
// v34: helikopter / samolot bez pilota opada: na ląd siada helikopter, w morzu i przy twardym lądowaniu samolotu – wybuch
function sink(g, v, kind, dt) {
  const ground = heightAt(g.map, v.x, v.z);
  if (v.y - ground < 0.05) { v.falling = false; return; }
  if (v.y - ground > AIR_ALT) v.falling = true;
  v.y = Math.max(ground, v.y - SINK[kind] * dt); v.pitch = v.roll = v.lean = 0;
  syncOccupants(g, v);
  const sea = ground < WATER_LEVEL && v.y <= WATER_LEVEL && isSea(g.map, v.x, v.z);
  if (v.falling && (sea || (kind === 'plane' && v.y <= ground))) destroy(g, v, null);
}
