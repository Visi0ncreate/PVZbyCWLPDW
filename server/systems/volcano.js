// v15: misja „Artur do wulkanu” (dla złodziei, jedna na całą rundę):
//   1. Właściciel wywrotki w Święcanach [E] → wywrotka w jego garażu zostaje otwarta, GPS do szopy w Bieździadce,
//   2. przy szopie stoi Artur (2× większy od gracza) – [E] zabiera go „do ekwipunku” (niesiony na plecach);
//      w tej chwili policja dostaje zgłoszenie i widzi trasę do wulkanu,
//   3. [E] przy tyle wywrotki kładzie Artura na pace, potem jazda drogą w Tatry na parking przy kraterze,
//   4. wywrotka tyłem do krateru + [Y] (wywrot paki) → Artur wpada do lawy:
//      $25 000 dla szefa misji i −20% na wszystkie zakupy złodziei do końca rundy.
// Wywrot w innym miejscu zrzuca Artura na ziemię za wywrotką (można go podnieść). Gdy niosący zostanie
// powalony, skuty albo się rozłączy – Artur spada na ziemię. Policjant [E] przy leżącym (albo leżącym
// na pace stojącej wywrotki) Arturze odprowadza go do domu = misja nieudana.
import { TEAMS, fmtWait } from '../../shared/config.js';
import { MISSION_TRUCK, VEHICLE_BY_ID } from '../../shared/vehicles.js';
import { dist } from '../../shared/geom.js';
import { heightAt } from '../../shared/map.js';
import { payStopper } from './mission.js';
import * as heat from './heat.js'; // v69

const fmt = (v) => '$' + Math.round(v).toLocaleString('pl-PL');
export const OWNER_R = 3.2;      // rozmowa z właścicielem
export const ARTUR_R = 3.6;     // Artur jest duży – można z nim gadać z dalszej odległości
export const REAR_R = 3.6;       // od punktu za tylną klapą
export const REAR_OFF = 4.6;     // punkt za tylną klapą: tyle metrów za środkiem wywrotki
export const BED_TIP_DROP = 0.55; // od takiego podniesienia paki Artur się zsuwa
const FACE_COS = Math.cos((55 * Math.PI) / 180);

const vm = (g) => g.map.volcanoMission;
const truckOf = (g) => g.volcano.truckId != null ? g.vehicles.get(g.volcano.truckId) : null;
const fwd = (v) => [Math.sin(v.yaw), Math.cos(v.yaw)];
export function rearPoint(v, off = REAR_OFF) { const [fx, fz] = fwd(v); return { x: v.x - fx * off, z: v.z - fz * off }; }

export function initVolcano(g) {
  const shed = vm(g).artur;
  g.volcano = { state: 'idle', by: null, truckId: null, phase: 0, alerted: false, readyAt: g.now, emptySince: 0, no: 0,
    mam: { at: 'shed', pid: null, x: shed.x, y: shed.y, z: shed.z, yaw: shed.yaw, since: g.now } };
  g.thiefDiscount = g.thiefDiscount || 0;
  spawnTruck(g);
}

// v67: po przerwie zlecenie wraca – Artur znów siedzi w szopie, a w garażu stoi nowa wywrotka
function renew(g) {
  const { truckId, no } = g.volcano;
  if (truckId != null) g._vehicles.despawn(g, truckId);
  initVolcano(g);
  g.volcano.no = no;
}

function spawnTruck(g) {
  const t = vm(g).truck;
  const v = {
    id: g.nextVehicleId++, def: MISSION_TRUCK.id, team: TEAMS.THIEVES, owner: null, mission: true, locked: true,
    x: t.x, y: heightAt(g.map, t.x, t.z), z: t.z, yaw: t.yaw, speed: 0, lean: 0, pitch: 0, roll: 0,
    hp: MISSION_TRUCK.hp, driver: null, occupants: new Array(MISSION_TRUCK.seats).fill(null), siren: false, tip: 0, tipTarget: 0,
  };
  g.vehicles.set(v.id, v);
  g.volcano.truckId = v.id;
  return v;
}

function mamHome(g) {
  const s = vm(g).artur, M = g.volcano;
  Object.assign(M.mam, { at: 'shed', pid: null, x: s.x, y: s.y, z: s.z, yaw: s.yaw, since: g.now });
}
function mamToGround(g, x, z, yaw = 0, yHint = undefined) {
  const M = g.volcano;
  Object.assign(M.mam, { at: 'ground', pid: null, x, y: heightAt(g.map, x, z, yHint), z, yaw, since: g.now });
}
function takeItem(g, p) {
  if (!p) return;
  const inv = g._inventory, slot = inv.slotOf(p, 'artur');
  if (slot >= 0) inv.takeFromSlot(p, slot);
}
// niosący przestał nieść (powalony, skuty, rozłączony) – Artur spada tam, gdzie był ostatnio
function dropCarried(g, why) {
  const M = g.volcano, m = M.mam, p = g.players.get(m.pid);
  takeItem(g, p);
  mamToGround(g, m.x, m.z, m.yaw, m.y);
  if (why) g.notifyTeam(TEAMS.THIEVES, { kind: 'warn', text: `Artur spadł na ziemię (${why}). Podnieś go [E]!`, x: m.x, z: m.z });
}

export function releaseCarrier(g, p) { const m = g.volcano?.mam; if (m && m.at === 'carried' && m.pid === p.id) dropCarried(g, `${p.name} go upuścił`); }

export function nearOwner(g, p) { const o = vm(g).owner; return dist(p.x, p.z, o.x, o.z) <= OWNER_R; }
export function nearArtur(g, p) { const m = g.volcano.mam; return dist(p.x, p.z, m.x, m.z) <= ARTUR_R; }

// [E] u właściciela wywrotki
export function accept(g, p) {
  const M = g.volcano;
  if (p.state !== 'alive' || p.vehicleId) return;
  if (!nearOwner(g, p)) return g.notifyPlayer(p, { kind: 'error', text: 'Podejdź do właściciela wywrotki w Zielonych Polach.' });
  if (!g.mine(p)) return g.notifyPlayer(p, { kind: 'error', text: 'Właściciel wywrotki: „Panie władzo, ja tu tylko żwir wożę”.' });
  if (M.state === 'done') return g.notifyPlayer(p, { kind: 'error', text: `Właściciel wywrotki: „Na razie mamy z Arturem spokój. Wróć za ${fmtWait(M.readyAt - g.now)}”.` });
  if (M.state === 'active') return g.notifyPlayer(p, { kind: 'error', text: 'Wywrotka jest już wydana – zlecenie trwa.' });
  if (M.readyAt > g.now) return g.notifyPlayer(p, { kind: 'error', text: `Właściciel szuka kluczyków. Wróć za ${fmtWait(M.readyAt - g.now)}.` });
  if (g.missionStop) delete g.missionStop.volcano; // v34: stary „strzał” policjanta nie liczy się do nowej misji
  let v = truckOf(g);
  if (!v) v = spawnTruck(g);
  v.locked = false;
  Object.assign(M, { state: 'active', by: p.id, phase: 1, alerted: false, emptySince: g.now, no: M.no + 1 });
  mamHome(g);
  g.notifyPlayer(p, { kind: 'mission', text: 'Właściciel: „Wywrotka stoi w garażu za mną. Jedź do szopy na Spokojnej Farmie po Artura i wrzuć go do wulkanu. [Y] podnosi pakę”. Trasa na mapie [M].', ttl: 16 });
  g.notifyTeam(TEAMS.THIEVES, { kind: 'mission', text: `${p.name} przyjął zlecenie: Artur do wulkanu (Zielone Pola → Spokojna Farma → Gorące Szczyty).` });
  return v;
}

// [E] przy Arturze: złodziej go bierze, policjant odprowadza do domu
export function take(g, p) {
  const M = g.volcano, m = M.mam;
  if (p.state !== 'alive' || p.vehicleId) return;
  if (M.state !== 'active') return g.notifyPlayer(p, { kind: 'error', text: g.mine(p) ? 'Artur: „A ty co za jeden? Najpierw pogadaj z właścicielem wywrotki w Zielonych Polach”.' : 'Artur: „Dzień dobry panie władzo!”' });
  if (m.at === 'carried' || m.at === 'lava') return;
  if (m.at === 'bed') {
    const v = truckOf(g);
    if (!v || dist(p.x, p.z, rearPoint(v).x, rearPoint(v).z) > REAR_R) return g.notifyPlayer(p, { kind: 'error', text: 'Podejdź do tyłu wywrotki.' });
    if (Math.abs(v.speed) > 1.5) return;
  } else if (!nearArtur(g, p)) return g.notifyPlayer(p, { kind: 'error', text: 'Podejdź do Artura.' });
  if (p.team === TEAMS.POLICE) {
    if (m.at === 'shed') return g.notifyPlayer(p, { kind: 'info', text: 'Artur jest bezpieczny w swojej szopie.' });
    fail(g, `policjant ${p.name} uratował Artura`, p);
    g.notifyPlayer(p, { kind: 'missionDone', text: 'Uratowałeś Artura – odprowadzony do szopy.' });
    return true;
  }
  const inv = g._inventory;
  if (!inv.canAdd(p, 'artur')) return g.notifyPlayer(p, { kind: 'error', text: 'Ekwipunek jest pełny – zrób miejsce [TAB], żeby wziąć Artura.' });
  inv.addItem(p, 'artur');
  Object.assign(m, { at: 'carried', pid: p.id, x: p.x, y: p.y, z: p.z, since: g.now });
  if (!M.alerted) {
    M.alerted = true; M.phase = 2;
    const B = vm(g).b;
    g.notifyTeam(TEAMS.POLICE, { kind: 'missionAlert', src: 'volcano', text: 'ZGŁOSZENIE: porwanie na Spokojnej Farmie! Złodzieje wiozą Artura wywrotką w Gorące Szczyty, do wulkanu. Trasa na mapie [M]. Odbij go [E]!', x: p.x, z: p.z, ttl: 40 });
    g.notifyTeam(TEAMS.THIEVES, { kind: 'warn', text: 'Sąsiad zadzwonił na policję – policja zna trasę do wulkanu!' });
    g.notifyPlayer(p, { kind: 'mission', text: `Masz Artura! Połóż go na pace wywrotki ([E] przy tylnej klapie) i jedź na parking przy wulkanie (${Math.round(B.length / 100) / 10} km).`, ttl: 12 });
    p.flaggedUntil = Math.max(p.flaggedUntil || 0, g.now + 8);
    heat.add(g, p, g.cfg.heat.missionAlert);
  } else g.notifyPlayer(p, { kind: 'info', text: 'Niesiesz Artura. [E] przy tyle wywrotki – na pakę.' });
  return true;
}

// [E] przy tyle wywrotki z Arturem na plecach
export function load(g, p) {
  const M = g.volcano, m = M.mam, v = truckOf(g);
  if (M.state !== 'active' || m.at !== 'carried' || m.pid !== p.id || p.vehicleId || !v) return;
  const r = rearPoint(v);
  if (dist(p.x, p.z, r.x, r.z) > REAR_R) return g.notifyPlayer(p, { kind: 'error', text: 'Podejdź do tylnej klapy wywrotki.' });
  if (Math.abs(v.speed) > 1.5) return g.notifyPlayer(p, { kind: 'error', text: 'Wywrotka musi stać.' });
  if ((v.tip || 0) > 0.08) return g.notifyPlayer(p, { kind: 'error', text: 'Najpierw opuść pakę [Y].' });
  takeItem(g, p);
  Object.assign(m, { at: 'bed', pid: null, since: g.now });
  syncBed(g, v);
  g.notifyPlayer(p, { kind: 'info', text: 'Artur leży na pace. Jedź do wulkanu, ustaw się tyłem do krateru i naciśnij [Y].' });
  return true;
}

// [Y] – kierowca wywrotki podnosi / opuszcza pakę
export function tip(g, p) {
  const v = p.vehicleId && g.vehicles.get(p.vehicleId);
  if (!v || v.driver !== p.id || !VEHICLE_BY_ID[v.def]?.tipper) return;
  if (!v.tipTarget && Math.abs(v.speed) > 2) return g.notifyPlayer(p, { kind: 'error', text: 'Zatrzymaj wywrotkę, zanim podniesiesz pakę.' });
  v.tipTarget = v.tipTarget ? 0 : 1;
  g.fx({ k: 'tip', vid: v.id, on: v.tipTarget, x: v.x, z: v.z });
}

function syncBed(g, v) {
  const m = g.volcano.mam, [fx, fz] = fwd(v);
  m.x = v.x - fx * 0.6; m.z = v.z - fz * 0.6; m.y = v.y + 1.6; m.yaw = v.yaw;
}

function fail(g, why, cop = null) {
  const M = g.volcano;
  if (M.state !== 'active') return false;
  const wasAlerted = M.alerted;
  if (M.mam.at === 'carried') takeItem(g, g.players.get(M.mam.pid));
  mamHome(g);
  Object.assign(M, { state: 'idle', by: null, phase: 0, alerted: false, readyAt: g.now + g.cfg.missionFailSec });
  const v = truckOf(g);
  if (v) g._vehicles.despawn(g, v.id);
  M.truckId = null; // nowa wywrotka stanie w garażu po przerwie
  g.stats.volcanoFailed = (g.stats.volcanoFailed || 0) + 1;
  g.notifyTeam(TEAMS.THIEVES, { kind: 'heistFail', text: `Misja „Artur do wulkanu” nieudana: ${why}. Właściciel wywrotki da nową za ${fmtWait(g.cfg.missionFailSec)}.` });
  if (wasAlerted) g.notifyTeam(TEAMS.POLICE, { kind: 'missionEnd', end: 'volcano', text: `Porwanie Artura udaremnione: ${why}.` });
  payStopper(g, 'volcano', 'Artur do wulkanu', cop); // v24: 15k dla policjanta, który to zrobił
  return true;
}

function succeed(g, v, from) {
  const M = g.volcano, c = vm(g).crater;
  const reward = Math.round(g.cfg.lootThreshold * g.cfg.volcanoRewardShare); // v24: 25% celu
  M.state = 'done'; M.phase = 0; M.readyAt = g.now + g.cfg.missionCooldownSec;
  // punkt w lawie po stronie wywrotki (łuk lotu liczy klient z efektu 'artur')
  const dx = from.x - c.x, dz = from.z - c.z, d = Math.hypot(dx, dz) || 1, k = Math.min(d, c.r * 0.35) / d;
  const to = { x: c.x + dx * k, y: c.lavaY, z: c.z + dz * k };
  Object.assign(M.mam, { at: 'lava', pid: null, x: to.x, y: to.y, z: to.z, since: g.now });
  g.fx({ k: 'artur', x0: from.x, y0: from.y, z0: from.z, x1: to.x, y1: to.y, z1: to.z, yaw: v.yaw });
  const boss = g._squads.payBoss(g, 'volcano', reward, v.driver && g.players.get(v.driver)); // v74
  g.stats.volcano = (g.stats.volcano || 0) + 1;
  g.thiefDiscount = Math.max(g.thiefDiscount || 0, g.cfg.volcanoDiscount);
  const drv = v.driver && g.players.get(v.driver);
  if (drv) drv.missions = (drv.missions || 0) + 1;
  heat.addAll(g, v.occupants, g.cfg.heat.missionDone);
  const pc = Math.round(g.cfg.volcanoDiscount * 100);
  g.notifyTeam(TEAMS.THIEVES, { kind: 'missionDone', text: `Artur wpadł do wulkanu! ${fmt(reward)} dla szefa misji (${boss?.name || '?'}), a wszystkie zakupy złodziei są tańsze o ${pc}% do końca rundy.`, ttl: 14 });
  g.notifyTeam(TEAMS.POLICE, { kind: 'missionEnd', end: 'volcano', text: 'Artur zniknął w kraterze wulkanu – złodzieje dostali zniżkę na wszystko!' });
}

// Paka podniesiona z Arturem: sukces, gdy spada do krateru (parking przy wulkanie + tył do krateru), inaczej na ziemię.
function slideOff(g, v) {
  const c = vm(g).crater, park = vm(g).park;
  const rear = rearPoint(v, 3.4), land = rearPoint(v, 6);
  const from = { x: rear.x, y: v.y + 2.2, z: rear.z };
  const [fx, fz] = fwd(v);
  const tx = c.x - v.x, tz = c.z - v.z, tl = Math.hypot(tx, tz) || 1;
  const facing = (-fx * tx - fz * tz) / tl; // 1 = tył dokładnie do krateru
  const inPark = Math.abs(v.x - park.x) <= park.hw + 3 && Math.abs(v.z - park.z) <= park.hd + 3;
  if (dist(land.x, land.z, c.x, c.z) <= c.r || (inPark && facing >= FACE_COS)) return succeed(g, v, from);
  mamToGround(g, land.x, land.z, v.yaw);
  const drv = v.driver && g.players.get(v.driver);
  const hint = inPark ? 'Ustaw wywrotkę TYŁEM do krateru.' : 'To nie ten wulkan – jedź na parking przy kraterze w Gorących Szczytach.';
  if (drv) g.notifyPlayer(drv, { kind: 'warn', text: `Artur zsunął się z paki na ziemię. ${hint} Podnieś go [E] i połóż z powrotem.`, ttl: 10 });
}

export function update(g, now, dt = 0.05) {
  if (g.volcano?.state === 'done' && now >= g.volcano.readyAt) renew(g);
  const M = g.volcano;
  if (!M) return;
  let v = truckOf(g);
  if (M.truckId != null && !v) { // wywrotka zniszczona
    M.truckId = null;
    if (M.state === 'active') { if (M.mam.at === 'bed') mamToGround(g, M.mam.x, M.mam.z); fail(g, 'wywrotka zniszczona'); }
  }
  if (!v && M.truckId == null && M.state === 'idle' && now >= M.readyAt) v = spawnTruck(g);
  // paka: płynny ruch do celu (pełny wywrot w tipSec)
  for (const t of g.vehicles.values()) {
    if (t.tipTarget == null) continue;
    const want = t.tipTarget, cur = t.tip || 0;
    if (cur !== want) t.tip = want > cur ? Math.min(want, cur + dt / g.cfg.tipSec) : Math.max(want, cur - dt / g.cfg.tipSec);
  }
  const m = M.mam;
  if (m.at === 'carried') {
    const p = g.players.get(m.pid);
    if (!p || !p.connected) dropCarried(g, 'niosący się rozłączył');
    else if (p.state !== 'alive') dropCarried(g, p.state === 'jailed' ? `${p.name} został zatrzymany` : `${p.name} został powalony`);
    else if (!g._inventory.hasItem(p, 'artur')) mamToGround(g, p.x, p.z, p.yaw, p.y);
    else { m.x = p.x; m.y = p.y; m.z = p.z; m.yaw = p.yaw; }
  } else if (m.at === 'bed') {
    if (!v) mamToGround(g, m.x, m.z, m.yaw);
    else { syncBed(g, v); if ((v.tip || 0) >= BED_TIP_DROP) slideOff(g, v); }
  } else if (m.at === 'ground' && now - m.since > g.cfg.volcanoGroundSec) {
    mamHome(g);
    if (M.state === 'active') g.notifyTeam(TEAMS.THIEVES, { kind: 'warn', text: 'Artur wstał i poszedł do swojej szopy na Spokojnej Farmie.' });
  }
  if (M.state !== 'active') return;
  // porzucona wywrotka (bez kierowcy, a Artur nie jest niesiony)
  if (v && (v.driver || m.at === 'carried')) M.emptySince = 0;
  else if (!M.emptySince) M.emptySince = now;
  else if (now - M.emptySince > g.cfg.volcanoAbandonSec) fail(g, 'wywrotka porzucona');
}

// Wspólne dla wszystkich: gdzie jest Artur (rysuje go każdy klient).
export function snapshotCommon(g) {
  const M = g.volcano; if (!M) return undefined;
  const m = M.mam, r2 = (x) => Math.round(x * 100) / 100;
  return { st: M.state === 'active' ? 1 : M.state === 'done' ? 2 : 0, at: m.at, pid: m.pid, x: r2(m.x), y: r2(m.y), z: r2(m.z), yaw: r2(m.yaw), tid: M.truckId };
}
// Dla gracza: którą trasę pokazać (1 – do szopy, 2 – do wulkanu), przerwa, kto przyjął.
export function snapshot(g, p) {
  const M = g.volcano; if (!M) return undefined;
  const thief = g.mine(p);
  const o = { cd: M.state !== 'active' ? Math.max(0, Math.ceil(M.readyAt - g.now)) : 0 };
  if (M.state === 'active') {
    if (thief) { o.ph = M.phase; o.by = M.by; } else if (M.alerted) o.ph = 2;
  }
  return o;
}
