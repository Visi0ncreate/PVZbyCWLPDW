// v29: misja „Dostawa z Rotexu” – zamiast napadu na Rotex (dla złodziei, jedna udana na rundę):
//   1. T. Fnęg, kierownik zmiany, stoi przy rampie za sklepem. [E] – zlecenie: drzwi do piwnicy (schody na zapleczu)
//      i winda towarowa zostają „przypadkiem” otwarte, dostawczak przy rampie – odblokowany.
//   2. W piwnicy 10 palet, co zlecenie w innych, losowych miejscach (v37). [E] przy palecie – wózek paletowy (wolniej, bez broni, bez skoku). Z paletą tylko windą
//      towarową [E] (schodami się nie da). [E] przy tylnych drzwiach dostawczaka – paleta w aucie.
//   3. Ochroniarz z latarką chodzi po sklepie i piwnicy (shared/rotex.js: guardPose). Kto stanie w świetle jego
//      latarki (bez zasłony) dłużej niż chwilę, włącza alarm: policja od razu dostaje zgłoszenie. Bez alarmu
//      zgłoszenie przychodzi dopiero po ostatniej palecie (ktoś zauważył wyjeżdżający dostawczak).
//   4. Dostawczakiem z 10 paletami przez Święcany do Simona kicked w Gamracie: zatrzymać się na znaczniku przed nim.
//      Nagroda dla szefa misji: rotexRewardShare celu × wytrzymałość auta (im więcej szkód, tym mniej) × 1,5 bez alarmu.
//   5. v37: po zatrzymaniu wokół dostawczaka pojawia się kółko, a złodzieje rozpakowują palety: [E] przy tylnych
//      drzwiach, rotexUnpackSec na paletę. Wszystkie rozpakowane = wygrana. Policjant stojący w kółku pieszo
//      wstrzymuje rozpakowywanie, a po rotexCaptureSec bez przerwy przejmuje towar (rotexCaptureReward).
//      Gdy auto odjedzie, kółko znika i po powrocie rozpakowuje się od nowa.
// Porażka: dostawczak zniszczony / porzucony, przejęty w kółku, wszyscy z ekipy aresztowani (v37) albo policja
// zabezpieczy paletę (leżącą na ziemi). Policjant, który do
// tego doprowadził, dostaje nagrodę za udaremnienie (jak w innych misjach, mission.payStopper).
import { TEAMS, fmtWait } from '../../shared/config.js';
import { MISSION_ROTEX_VAN } from '../../shared/vehicles.js';
import { dist } from '../../shared/geom.js';
import { heightAt, townAt, collidersInBox, resolveCircle } from '../../shared/map.js';
import { PALLETS, SPOT_R, NPC_R, REAR_R, rearPoint, guardPose, guardSees, inCellar, palletSpots } from '../../shared/rotex.js';
import { payStopper, noteStop } from './mission.js';
import * as heat from './heat.js'; // v69

const fmt = (v) => '$' + Math.round(v).toLocaleString('pl-PL');
const RX = (g) => g.map.rotex;
const vanOf = (g) => (g.rotex.vanId != null ? g.vehicles.get(g.rotex.vanId) : null);
const sameLevel = (p, s) => Math.abs((p.y ?? 0) - s.y) < 1.5;
const near = (p, s, r = SPOT_R) => dist(p.x, p.z, s.x, s.z) <= r && sameLevel(p, s);

export function initRotex(g) {
  const R = RX(g);
  g.rotex = { state: 'idle', by: null, no: 0, readyAt: g.now, vanId: null, loaded: 0, alarm: false, alerted: false, via: false,
    viaWarnAt: 0, emptySince: 0, crew: new Set(), susp: new Map(), t0: g.startedAt ?? g.now, pallets: [], seed: 0, un: null };
  resetPallets(g);
  spawnVan(g, true);
  return R;
}

function resetPallets(g) {
  const R = RX(g);
  for (const q of g.players.values()) if (q.pallet != null) q.pallet = null;
  g.rotex.seed = 1 + Math.floor(g.random() * 1e9); // v37: nowe zlecenie = nowe miejsca palet
  g.rotex.pallets = palletSpots(R, g.rotex.seed).map((s) => ({ at: 'cellar', pid: null, x: s.x, y: s.y, z: s.z, yaw: s.yaw }));
}

function spawnVan(g, locked) {
  const R = RX(g), s = R.van, def = MISSION_ROTEX_VAN;
  const v = {
    id: g.nextVehicleId++, def: def.id, team: TEAMS.THIEVES, owner: null, mission: true, locked,
    x: s.x, y: heightAt(g.map, s.x, s.z), z: s.z, yaw: s.yaw, speed: 0, lean: 0, pitch: 0, roll: 0,
    hp: def.hp, driver: null, occupants: new Array(def.seats).fill(null), siren: false,
  };
  g.vehicles.set(v.id, v);
  g.rotex.vanId = v.id;
  return v;
}

export const guardNow = (g) => guardPose(RX(g), g.now - g.rotex.t0);
export const nearFneg = (g, p) => p.state === 'alive' && !p.vehicleId && dist(p.x, p.z, RX(g).fneg.x, RX(g).fneg.z) <= NPC_R && sameLevel(p, RX(g).fneg);
const doorsOpen = (g) => g.rotex.state === 'active';

// [E] u T. Fnęga: przyjęcie zlecenia (z okna)
export function accept(g, p) {
  const M = g.rotex;
  if (p.state !== 'alive' || p.vehicleId) return;
  if (!nearFneg(g, p)) return g.notifyPlayer(p, { kind: 'error', text: 'Podejdź do właściciela sklepu (rampa za Cichym Sklepem).' });
  if (!g.mine(p)) return g.notifyPlayer(p, { kind: 'error', text: 'Właściciel sklepu: „Dzień dobry, panie władzo. U nas wszystko w porządku, inwentaryzacja”.' });
  if (M.state === 'done') return g.notifyPlayer(p, { kind: 'error', text: `Właściciel sklepu: „Towar poszedł, Kierownik Sprzedaży zadowolony. Następna dostawa za ${fmtWait(M.readyAt - g.now)}”.` });
  if (M.state === 'active') return g.notifyPlayer(p, { kind: 'error', text: `Właściciel sklepu: „Ruszaj się, w aucie dopiero ${M.loaded}/${PALLETS}!”` });
  if (M.readyAt > g.now) return g.notifyPlayer(p, { kind: 'error', text: `Właściciel sklepu: „Po ostatniej wpadce muszę odczekać. Wróć za ${fmtWait(M.readyAt - g.now)}”.` });
  if (g.missionStop) delete g.missionStop.rotex; // v34
  let v = vanOf(g);
  if (!v) v = spawnVan(g, false);
  v.locked = false;
  resetPallets(g);
  Object.assign(M, { state: 'active', by: p.id, no: M.no + 1, loaded: 0, alarm: false, alerted: false, via: false, emptySince: 0, un: null });
  M.crew.clear(); M.crew.add(p.id); M.susp.clear();
  g.notifyPlayer(p, { kind: 'mission', text: 'Właściciel sklepu: „Drzwi do piwnicy na zapleczu są… przypadkiem otwarte. Dziesięć palet do dostawczaka, winda towarowa chodzi. Uważaj na ochroniarza z latarką – jak cię zobaczy, mnie tu nie było”.', ttl: 18 });
  g.notifyTeam(TEAMS.THIEVES, { kind: 'mission', text: `${p.name} przyjął zlecenie właściciela sklepu: „Dostawa z Cichego Sklepu” – ${PALLETS} palet z piwnicy, potem przez Zielone Pola do Kierownika Sprzedaży w Strefie Przemysłowej.` });
  return true;
}

// [E] na schodach zaplecze ↔ piwnica
export function stairs(g, p) {
  const R = RX(g);
  if (p.state !== 'alive' || p.vehicleId) return;
  const top = near(p, R.stairsTop), bottom = near(p, R.stairsBottom);
  if (!top && !bottom) return;
  const why = top && g._squads.denied(g, p, 'rotex'); if (why) return g.notifyPlayer(p, { kind: 'error', text: why }); // v74
  if (!doorsOpen(g) && top) return g.notifyPlayer(p, { kind: 'error', text: 'Drzwi do piwnicy są zamknięte na klucz.' });
  if (p.pallet != null) return g.notifyPlayer(p, { kind: 'error', text: 'Z wózkiem paletowym po schodach się nie da – użyj windy towarowej.' });
  const to = top ? R.stairsBottom : R.stairsTop;
  g.teleport(p, to.x, to.y, to.z, top ? Math.PI : 0);
  return true;
}

// [E] winda towarowa piwnica ↔ rampa za sklepem (z paletą też)
export function lift(g, p) {
  const R = RX(g);
  if (p.state !== 'alive' || p.vehicleId) return;
  const bottom = near(p, R.liftBottom), top = near(p, R.liftTop, SPOT_R + 0.4);
  if (!top && !bottom) return;
  const why = !bottom && g._squads.denied(g, p, 'rotex'); if (why) return g.notifyPlayer(p, { kind: 'error', text: why }); // v74
  if (!doorsOpen(g)) return g.notifyPlayer(p, { kind: 'error', text: 'Winda towarowa jest wyłączona.' });
  const to = bottom ? R.liftTop : R.liftBottom;
  g.teleport(p, to.x, to.y, to.z, bottom ? Math.PI / 2 : -Math.PI / 2);
  syncCarried(g, p);
  g.fx({ k: 'rxLift', x: R.liftTop.x, z: R.liftTop.z });
  return true;
}

// [E] przy palecie: złodziej bierze wózek, policjant zabezpiecza towar (leżący poza piwnicą)
export function grab(g, p, i) {
  const M = g.rotex, P = M.pallets[i];
  if (!P || p.state !== 'alive' || p.vehicleId) return;
  if (P.at !== 'cellar' && P.at !== 'ground') return;
  if (dist(p.x, p.z, P.x, P.z) > SPOT_R + 0.3 || Math.abs(p.y - P.y) > 1.5) return;
  if (p.team === TEAMS.POLICE) {
    if (M.state !== 'active' || P.at !== 'ground') return g.notifyPlayer(p, { kind: 'info', text: 'Paleta z towarem. Nic podejrzanego… na razie.' });
    g.notifyPlayer(p, { kind: 'missionDone', text: 'Zabezpieczyłeś paletę z kradzionym towarem!' });
    fail(g, `policjant ${p.name} zabezpieczył towar`, p);
    return true;
  }
  if (M.state !== 'active') return g.notifyPlayer(p, { kind: 'error', text: 'Najpierw pogadaj z właścicielem sklepu przy rampie za sklepem.' });
  if (p.pallet != null) return;
  Object.assign(P, { at: 'carried', pid: p.id });
  p.pallet = i; M.crew.add(p.id);
  if (p.crouch) p.crouch = false;
  syncCarried(g, p);
  g.notifyPlayer(p, { kind: 'info', text: 'Pchasz wózek z paletą: wolniej, bez broni i skoków. Do windy towarowej [E], potem do tylnych drzwi dostawczaka [E].' });
  return true;
}

// [E] z paletą: przy tylnych drzwiach dostawczaka – załadunek, gdzie indziej – odstawienie
export function load(g, p) {
  const M = g.rotex, i = p.pallet;
  if (i == null || p.state !== 'alive') return;
  const v = vanOf(g);
  const r = v && rearPoint(v);
  if (v && dist(p.x, p.z, r.x, r.z) <= REAR_R && Math.abs(p.y - v.y) < 2) {
    if (Math.abs(v.speed) > 1.5) return g.notifyPlayer(p, { kind: 'error', text: 'Dostawczak musi stać.' });
    const P = M.pallets[i];
    Object.assign(P, { at: 'van', pid: null, x: v.x, y: v.y, z: v.z });
    p.pallet = null; M.loaded++; M.crew.add(p.id);
    g.fx({ k: 'rxLoad', x: v.x, z: v.z, vid: v.id, n: M.loaded });
    if (M.loaded >= PALLETS) {
      g.notifyTeam(TEAMS.THIEVES, { kind: 'missionDone', text: `Wszystkie ${PALLETS} palet w dostawczaku! Jedź przez Zielone Pola do Kierownika Sprzedaży w Strefie Przemysłowej (trasa na mapie [M]) i rozpakujcie tam palety. Szanuj auto – każda rysa to mniej kasy.`, ttl: 16 });
      if (!M.alerted) {
        M.alerted = true; heat.addAll(g, M.crew, g.cfg.heat.missionAlert);
        g.notifyTeam(TEAMS.POLICE, { kind: 'missionAlert', src: 'rotex', text: 'ZGŁOSZENIE: spod Cichego Sklepu odjeżdża podejrzany dostawczak pełen palet z piwnicy! Auto widać na mapie [M].', x: v.x, z: v.z, ttl: 40 });
        g.notifyTeam(TEAMS.THIEVES, { kind: 'warn', text: 'Ktoś zauważył dostawczak – policja już wie!' });
      }
    } else g.notifyTeam(TEAMS.THIEVES, { kind: 'mission', text: `Paleta w aucie (${M.loaded}/${PALLETS}).` });
    return true;
  }
  drop(g, p);
  g.notifyPlayer(p, { kind: 'info', text: 'Odstawiłeś paletę. [E] przy niej – weź ją znowu.' });
  return true;
}

// paleta spada z wózka tam, gdzie stoi gracz (powalony, skuty, rozłączony, odstawił)
function drop(g, p) {
  const M = g.rotex, i = p.pallet;
  p.pallet = null;
  const P = i != null && M.pallets[i];
  if (!P || P.at !== 'carried') return;
  const fx = Math.sin(p.yaw || 0), fz = Math.cos(p.yaw || 0);
  Object.assign(P, { at: 'ground', pid: null, x: p.x + fx * 0.9, z: p.z + fz * 0.9, y: p.y, yaw: p.yaw || 0 });
}

export function releaseCarrier(g, p) {
  if (p.pallet == null) return;
  drop(g, p);
  g.notifyTeam(TEAMS.THIEVES, { kind: 'warn', text: `Paleta spadła z wózka (${p.name}) – podnieś ją [E], zanim zabezpieczy ją policja!`, x: p.x, z: p.z });
}

function syncCarried(g, p) {
  const P = p.pallet != null && g.rotex.pallets[p.pallet];
  if (!P) return;
  const fx = Math.sin(p.yaw || 0), fz = Math.cos(p.yaw || 0);
  P.x = p.x + fx * 0.95; P.z = p.z + fz * 0.95; P.y = p.y; P.yaw = p.yaw || 0;
}

function raiseAlarm(g, p) {
  const M = g.rotex, R = RX(g);
  if (M.alarm) return;
  M.alarm = true; M.alerted = true;
  g.fx({ k: 'rxAlarm', x: R.b.x, z: R.b.z });
  g.notifyTeam(TEAMS.POLICE, { kind: 'missionAlert', src: 'rotex', text: `ALARM W CICHYM SKLEPIE! Ochroniarz przyłapał złodzieja (${p.name}) w ${inCellar(R, p.x, p.z, p.y) ? 'piwnicy' : 'sklepie'} – wynoszą towar z piwnicy do dostawczaka.`, x: R.b.x, z: R.b.z, ttl: 40 });
  g.notifyTeam(TEAMS.THIEVES, { kind: 'warn', text: `Ochroniarz zauważył ${p.name} i włączył alarm! Policja już jedzie – premia za cichą robotę przepadła.`, ttl: 10 });
  p.flaggedUntil = Math.max(p.flaggedUntil || 0, g.now + 25);
  heat.addAll(g, [...M.crew, p.id], g.cfg.heat.missionAlert);
}

// cops: policjanci, którzy przejęli kółko (v37) – dzielą się rotexCaptureReward zamiast zwykłej nagrody
function fail(g, why, cop = null, cops = null) {
  const M = g.rotex;
  if (M.state !== 'active') return false;
  const wasAlerted = M.alerted;
  const v = vanOf(g);
  if (v) g._vehicles.despawn(g, v.id);
  M.vanId = null;
  resetPallets(g);
  Object.assign(M, { state: 'idle', by: null, loaded: 0, alarm: false, alerted: false, via: false, readyAt: g.now + g.cfg.missionFailSec, emptySince: 0, un: null });
  M.susp.clear();
  g.stats.rotexFailed = (g.stats.rotexFailed || 0) + 1;
  g.stats.missionsFailed = (g.stats.missionsFailed || 0) + 1;
  g.notifyTeam(TEAMS.THIEVES, { kind: 'heistFail', text: `Dostawa z Cichego Sklepu nieudana: ${why}. Właściciel sklepu da nowe zlecenie za ${fmtWait(g.cfg.missionFailSec)}.` });
  if (wasAlerted) g.notifyTeam(TEAMS.POLICE, { kind: 'missionEnd', end: 'rotex', text: `Dostawa z Cichego Sklepu udaremniona: ${why}.` });
  if (cops) payCapture(g, cops); else payStopper(g, 'rotex', 'Dostawa z Cichego Sklepu', cop);
  return true;
}

function payCapture(g, cops) {
  if (g.missionStop) delete g.missionStop.rotex; // jedna nagroda za jedną wpadkę
  const share = Math.floor(g.cfg.rotexCaptureReward / cops.length);
  for (const c of cops) {
    c.money += share; c.stops = (c.stops || 0) + 1;
    g.notifyPlayer(c, { kind: 'loot', text: `Przejąłeś dostawczak z Cichego Sklepu! Nagroda: +${fmt(share)}.`, ttl: 10 });
  }
  g.notifyTeam(TEAMS.POLICE, { kind: 'info', text: `Towar z Cichego Sklepu przejęty: ${cops.map((c) => c.name).join(', ')} (+${fmt(g.cfg.rotexCaptureReward)}).` });
}

// v37: rozpakowywanie u Simona i kółko wokół stojącego dostawczaka.
// un = { x, z, n (rozpakowane palety), work: gracz → s przy obecnej palecie, cap (przejmowanie), st, warnAt }
const inCircle = (g, q, v) => q.connected && q.state === 'alive' && dist(q.x, q.z, g.rotex.un.x, g.rotex.un.z) <= g.cfg.rotexCircleR && Math.abs((q.y ?? v.y) - v.y) < 4;
function startUnload(g, v) {
  const M = g.rotex, cap = g.cfg.rotexCaptureSec;
  M.un = { x: v.x, z: v.z, n: 0, work: new Map(), cap: 0, st: 0, warnAt: 0 };
  g.notifyTeam(TEAMS.THIEVES, { kind: 'mission', text: `Kierownik Sprzedaży: „No to rozpakowujcie!” Wysiądź i [E] przy tylnych drzwiach dostawczaka, ${PALLETS} palet. Jeśli policjant postoi w kółku ${cap} s, tracicie towar.`, ttl: 14 });
  g.notifyTeam(TEAMS.POLICE, { kind: 'missionAlert', src: 'rotex', text: `Dostawczak z Cichego Sklepu stoi w Strefie Przemysłowej i złodzieje rozpakowują towar! Wejdź pieszo w kółko wokół niego i wytrzymaj ${cap} s: ${fmt(g.cfg.rotexCaptureReward)}.`, x: v.x, z: v.z, ttl: 40 });
}
function updateUnload(g, v, dt, now) {
  const M = g.rotex, U = M.un;
  if (dist(v.x, v.z, U.x, U.z) > 4) { // odjechał (albo go wypchnęli) – kółko znika, liczenie od nowa
    M.un = null;
    for (const P of M.pallets) if (P.at === 'out') P.at = 'van';
    return g.notifyTeam(TEAMS.THIEVES, { kind: 'warn', text: 'Dostawczak odjechał – rozpakowywanie przerwane. Zatrzymaj się znowu przed Kierownikiem Sprzedaży i zacznijcie od nowa.' });
  }
  const all = [...g.players.values()].filter((q) => inCircle(g, q, v) || (q.vehicleId === v.id && q.connected && q.state === 'alive'));
  const cops = all.filter((q) => q.team === TEAMS.POLICE && !q.vehicleId), thieves = all.filter((q) => g.mine(q));
  for (const q of thieves) M.crew.add(q.id);
  U.st = cops.length ? 2 : thieves.length ? 0 : 1; // 0 spokój, 1 brak złodzieja, 2 policja w kółku
  for (const id of U.work.keys()) if (!canUnpack(g, g.players.get(id), v)) U.work.delete(id); // odszedł od drzwi
  if (cops.length) {
    if (!U.cap && now - U.warnAt > 5) { U.warnAt = now; g.notifyTeam(TEAMS.THIEVES, { kind: 'warn', text: `Policja weszła w kółko przy dostawczaku! Wygońcie ją w ${g.cfg.rotexCaptureSec} s.`, x: v.x, z: v.z }); }
    U.cap += dt;
    if (U.cap >= g.cfg.rotexCaptureSec) fail(g, 'policja przejęła dostawczak w Strefie Przemysłowej', null, cops);
    return;
  }
  U.cap = 0;
  for (const [id, t] of U.work) {
    if (t + dt < g.cfg.rotexUnpackSec) { U.work.set(id, t + dt); continue; }
    U.work.delete(id);
    putOut(g, v);
    if (U.n >= PALLETS) return succeed(g, v);
    g.notifyTeam(TEAMS.THIEVES, { kind: 'mission', text: `Rozpakowana paleta ${U.n}/${PALLETS}.`, ttl: 4 });
  }
}

const atRear = (p, v) => { const r = rearPoint(v); return dist(p.x, p.z, r.x, r.z) <= REAR_R && Math.abs((p.y ?? v.y) - v.y) < 2; };
const canUnpack = (g, p, v) => !!p && p.connected && g.mine(p) && p.state === 'alive' && !p.vehicleId && !(p.stunnedUntil > g.now) && atRear(p, v);
// [E] przy tylnych drzwiach w kółku: złodziej rozpakowuje jedną paletę (musi zostać przy drzwiach)
export function unpack(g, p) {
  const M = g.rotex, U = M.un, v = vanOf(g);
  if (M.state !== 'active' || !U || !v || U.work.has(p.id) || !canUnpack(g, p, v)) return;
  if (U.st === 2) return g.notifyPlayer(p, { kind: 'error', text: 'Najpierw wygoń policję z kółka!' });
  if (U.n + U.work.size >= PALLETS) return g.notifyPlayer(p, { kind: 'info', text: 'Ostatnie palety rozpakowują już koledzy.' });
  U.work.set(p.id, 0); M.crew.add(p.id);
  return true;
}
// rozpakowana paleta ląduje w losowym wolnym miejscu w kółku
function putOut(g, v) {
  const M = g.rotex, U = M.un, i = M.pallets.findIndex((P) => P.at !== 'out'), P = M.pallets[i], r = rearPoint(v);
  let x = v.x, z = v.z;
  for (let k = 0; k < 80; k++) {
    const a = g.random() * Math.PI * 2, d = 4.2 + g.random() * Math.max(0, g.cfg.rotexCircleR - 5.2);
    x = v.x + Math.sin(a) * d; z = v.z + Math.cos(a) * d;
    if (dist(x, z, r.x, r.z) < 1.9 || dist(x, z, RX(g).simon.x, RX(g).simon.z) < 1.5 || resolveCircle(g.map, x, z, 0.8).hit) continue;
    if (k > 60 || !M.pallets.some((q) => q.at === 'out' && dist(q.x, q.z, x, z) < 1.7)) break;
  }
  Object.assign(P, { at: 'out', pid: null, x, y: heightAt(g.map, x, z), z, yaw: g.random() * Math.PI * 2 });
  U.n++;
  g.fx({ k: 'rxLoad', x: v.x, z: v.z, vid: v.id, n: U.n });
}

// v37: aresztowanie – gdy nikt z ekipy nie jest już na wolności, dostawa przepada
export function onArrest(g, thief, cop) {
  const M = g.rotex;
  if (!M || M.state !== 'active' || !M.crew.has(thief.id)) return;
  for (const id of M.crew) { const q = g.players.get(id); if (q && q.connected && q.state !== 'jailed') return; }
  fail(g, 'policja złapała całą ekipę', cop);
}

export function rewardFor(g, v) {
  const def = MISSION_ROTEX_VAN, hpK = Math.max(0, Math.min(1, (v?.hp ?? def.hp) / def.hp));
  const base = g.cfg.lootThreshold * g.cfg.rotexRewardShare * hpK * (g.rotex.alarm ? 1 : 1 + g.cfg.rotexSilentBonus);
  return { reward: Math.round(base / 50) * 50, hpK };
}

function succeed(g, v) {
  const M = g.rotex;
  const { reward, hpK } = rewardFor(g, v);
  M.state = 'done'; M.un = null; M.readyAt = g.now + g.cfg.missionCooldownSec;
  const drv = v.driver && g.players.get(v.driver);
  if (drv) M.crew.add(drv.id);
  for (const id of v.occupants) if (id) M.crew.add(id);
  g._vehicles.despawn(g, v.id);
  M.vanId = null;
  for (const P of M.pallets) P.at = 'done';
  const boss = g._squads.payBoss(g, 'rotex', reward, drv || [...M.crew].map((id) => g.players.get(id)).find((q) => q && g.mine(q))); // v74
  g.stats.rotex = (g.stats.rotex || 0) + 1;
  g.stats.missions = (g.stats.missions || 0) + 1;
  for (const id of M.crew) { const q = g.players.get(id); if (q && g.mine(q)) q.missions = (q.missions || 0) + 1; }
  const dmg = Math.round((1 - hpK) * 100);
  heat.addAll(g, M.crew, g.cfg.heat.missionDone);
  g.fx({ k: 'rxDone', x: v.x, z: v.z });
  g.notifyTeam(TEAMS.THIEVES, { kind: 'missionDone', text: `Kierownik Sprzedaży: „Wszystko jest, dobra robota”. ${fmt(reward)} dla szefa misji (${boss?.name || '?'})${M.alarm ? '' : ' (z premią za cichą robotę +50%)'}${dmg > 0 ? ` – auto uszkodzone w ${dmg}%, więc mniej kasy` : ' – auto bez rysy'}.`, ttl: 16 });
  g.notifyTeam(TEAMS.POLICE, { kind: 'missionEnd', end: 'rotex', text: 'Dostawczak z Cichego Sklepu dojechał do Strefy Przemysłowej – towar zniknął.' });
}

export function update(g, now) {
  if (g.rotex?.state === 'done' && now >= g.rotex.readyAt) { const { no } = g.rotex; initRotex(g); g.rotex.no = no; } // v67: nowa dostawa
  const M = g.rotex; if (!M) return;
  const R = RX(g);
  // dostawczak zniszczony
  let v = vanOf(g);
  if (M.vanId != null && !v) { M.vanId = null; if (M.state === 'active') fail(g, 'dostawczak zniszczony'); }
  if (!v && M.vanId == null && M.state === 'idle' && now >= M.readyAt) v = spawnVan(g, true);
  // palety na wózkach
  for (const p of g.players.values()) {
    if (p.pallet == null) continue;
    const P = M.pallets[p.pallet];
    if (!P || P.at !== 'carried' || P.pid !== p.id) { p.pallet = null; continue; }
    if (!p.connected || p.state !== 'alive' || p.vehicleId) { drop(g, p); g.notifyTeam(TEAMS.THIEVES, { kind: 'warn', text: `Paleta spadła z wózka (${p.name}) – podnieś ją [E], zanim zabezpieczy ją policja!`, x: P.x, z: P.z }); continue; }
    syncCarried(g, p);
  }
  if (M.state !== 'active') return;
  // ochroniarz: kto stoi w świetle latarki, ten po chwili włącza alarm
  const pose = guardPose(R, now - M.t0), dt = Math.min(0.25, now - (M.lastTick ?? now)); M.lastTick = now;
  for (const p of g.players.values()) {
    if (!g.mine(p) || !g._squads.involved(g, p, 'rotex') || !p.connected || p.state !== 'alive' || p.vehicleId || dist(p.x, p.z, R.b.x, R.b.z) > 30) { M.susp.delete(p.id); continue; }
    const cols = collidersInBox(g.map, Math.min(pose.x, p.x) - 1, Math.min(pose.z, p.z) - 1, Math.max(pose.x, p.x) + 1, Math.max(pose.z, p.z) + 1);
    const d = guardSees(pose, p.x, p.y, p.z, !!p.crouch && p.pallet == null, cols);
    let s = M.susp.get(p.id) || 0;
    if (d >= 0) {
      if (M.alarm) { p.flaggedUntil = Math.max(p.flaggedUntil || 0, now + 6); s = 1; }
      else s += dt / (g.cfg.rotexDetectSec * (0.45 + d / 11)); // z bliska szybciej
    } else s = Math.max(0, s - dt * 0.35);
    if (s >= 1 && !M.alarm) raiseAlarm(g, p);
    if (s > 0) M.susp.set(p.id, Math.min(1, s)); else M.susp.delete(p.id);
  }
  if (!v) return;
  for (const id of v.occupants) if (id) M.crew.add(id); // kto jedzie dostawczakiem, ten jest w ekipie
  if (M.un) return updateUnload(g, v, dt, now);
  // przejazd przez Święcany (z kompletem palet)
  if (M.loaded >= PALLETS && !M.via && townAt(g.map, v.x, v.z)?.name === R.via) {
    M.via = true;
    g.notifyTeam(TEAMS.THIEVES, { kind: 'mission', text: `Dostawczak przejechał przez ${R.via}. Teraz do Kierownika Sprzedaży w Strefie Przemysłowej!` });
  }
  // dostawa: dostawczak z kompletem palet stoi na znaczniku przed Simonem, za kierownicą złodziej
  const drv = v.driver && g.players.get(v.driver);
  if (M.loaded >= PALLETS && drv && g.mine(drv) && dist(v.x, v.z, R.drop.x, R.drop.z) <= R.drop.r) {
    if (!M.via) {
      if (now - M.viaWarnAt > 8) { M.viaWarnAt = now; g.notifyPlayer(drv, { kind: 'error', text: 'Kierownik Sprzedaży: „Miałeś jechać przez Zielone Pola! Wracaj i zrób to porządnie”.' }); }
    } else if (Math.abs(v.speed) < 1.5) return startUnload(g, v);
  }
  // porzucony dostawczak
  const thiefNear = [...g.players.values()].some((q) => g.mine(q) && q.connected && q.state === 'alive' && dist(q.x, q.z, v.x, v.z) < 250);
  if (v.driver || thiefNear) M.emptySince = 0;
  else if (!M.emptySince) M.emptySince = now;
  else if (now - M.emptySince > g.cfg.rotexAbandonSec) fail(g, 'dostawczak porzucony');
}

// złodziej powalony / skuty przez policjanta – czy robił tę misję (nagroda za udaremnienie)
export function noteThiefDowned(g, q, cop) {
  const M = g.rotex;
  if (!M || M.state !== 'active' || !cop || cop.team !== TEAMS.POLICE) return;
  if (q.pallet != null || M.crew.has(q.id) || q.vehicleId === M.vanId) noteStop(g, 'rotex', cop);
}

// ruch pieszego z wózkiem: wolniej (serwer liczy wiarygodność ruchu)
export const carrying = (p) => p.pallet != null;

export function snapshotCommon(g) {
  const M = g.rotex; if (!M) return undefined;
  const pose = guardNow(g), r2 = (x) => Math.round(x * 100) / 100;
  return {
    st: M.state === 'active' ? 1 : M.state === 'done' ? 2 : 0, n: M.loaded, al: M.alarm ? 1 : 0, vid: M.vanId ?? undefined, s: M.seed,
    u: M.un ? [r2(M.un.x), r2(M.un.z), M.un.n, Math.floor(M.un.cap * 10) / 10, M.un.st] : undefined, // v37: rozpakowane palety i kółko
    g: [r2(pose.x), r2(pose.y), r2(pose.z), r2(pose.yaw), pose.hidden ? 1 : 0, pose.moving ? 1 : 0],
    p: M.pallets.map((P) => (P.at === 'carried' ? [2, P.pid] : P.at === 'ground' ? [1, r2(P.x), r2(P.y), r2(P.z), r2(P.yaw)] : P.at === 'cellar' ? [0] : P.at === 'out' ? [4, r2(P.x), r2(P.y), r2(P.z), r2(P.yaw)] : [3])),
  };
}
export function snapshot(g, p) {
  const M = g.rotex; if (!M) return undefined;
  const thief = g.mine(p);
  const o = { cd: M.state !== 'active' ? Math.max(0, Math.ceil(M.readyAt - g.now)) : 0 };
  if (M.state === 'active') {
    if (thief) { o.by = M.by; o.via = M.via ? 1 : 0; o.al = M.alerted ? 1 : 0; }
    else if (M.alerted) o.al = 1;
  }
  if (p.pallet != null) o.pl = p.pallet;
  const w = M.un?.work.get(p.id); if (w != null) o.up = Math.round((w / g.cfg.rotexUnpackSec) * 100) / 100; // v37: moja paleta
  const s = M.susp.get(p.id); if (s) o.sus = Math.round(s * 100) / 100;
  return o;
}
