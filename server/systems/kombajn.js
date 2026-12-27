// v44: misja „Skok na domek” (dla złodziei, wielokrotna):
//   1. Kombajn stoi na rynku w Szerzynach. [E] – zlecenie: losowy domek gdzieś na mapie i pick-up z przyczepką.
//   2. [E] przy drzwiach domku – wejście. W sypialni śpi domownik. Kucając [C] zbiera się 20 rzeczy po 1000 $ (razem 20 000 $):
//      ciężkie niesie się w rękach po jednej na pakę, lekkie idą do ekwipunku. W każdej z 10 szafek coś jest: lekka rzecz
//      albo gotówka (od razu dla szefa misji).
//   3. Hałas 0–100: chodzenie bez kucania, bieg, skok, zahaczenie niesioną rzeczą o ścianę lub mebel, cios, strzał.
//      100 = domownik się budzi: policja od razu dostaje zgłoszenie, drzwi blokują się na kombajnLockSec, nic więcej nie da się wziąć.
//   4. Bez pobudki: gdy 3/4 rzeczy jest już poza domem, sąsiad dzwoni na policję, ale dom zostaje otwarty.
//   5. Ciężkie rzeczy ładuje się [E] na pakę i przyczepkę, a sprzedaje [E] w dowolnym lombardzie (pick-up musi stać obok).
//      Sprzedaż łupu z paki kończy zlecenie; wszystkie pieniądze dostaje szef misji (v74). Rzeczy z ekwipunku można sprzedać
//      osobno, bez pick-upa i nie kończąc zlecenia, a po zleceniu dalej są coś warte (wtedy pieniądze ma sprzedający).
// Porażka: pick-up zniszczony / przejęty przez policję, cała ekipa w areszcie, robota porzucona, nic nie wyniesiono.
import { TEAMS, fmtWait } from '../../shared/config.js';
import { MISSION_PICKUP } from '../../shared/vehicles.js';
import { dist } from '../../shared/geom.js';
import { heightAt, areaAt, townAt, resolveCircle } from '../../shared/map.js';
import * as K from '../../shared/kombajn.js';
import { isHouseLoot, lootId } from '../../shared/houseLoot.js';
import { canAdd, addItem, hasItem, takeFromSlot } from './inventory.js';
import { placeTrailer, clampBend } from '../../shared/trailer.js';
import { payStopper, noteStop } from './mission.js';
import * as heat from './heat.js'; // v69
import * as jeweler from './jeweler.js';

const { ITEMS, SEARCH, NOISE } = K;
const NAME = 'Skok na domek', SELL_R = 40, SEIZE_CLEAR = 12;
const fmt = (v) => '$' + Math.round(v).toLocaleString('pl-PL');
const KM = (g) => g.map.kombajn;
const truckOf = (g) => (g.kombajn.vid != null ? g.vehicles.get(g.kombajn.vid) : null);
const free = (g, p) => p.state === 'alive' && !p.vehicleId && !(p.stunnedUntil > g.now);
const err = (g, p, text) => { g.notifyPlayer(p, { kind: 'error', text }); };
const thieves = (g) => [...g.players.values()].filter((q) => g.mine(q) && q.connected);
export const sameSide = (g, a, b) => !g.map.home || K.inHome(g.map.home, a.x, a.z) === K.inHome(g.map.home, b.x, b.z); // przez ściany domku nikogo się nie skuje

export function initKombajn(g) {
  g.kombajn = { state: 'idle', no: 0, by: null, readyAt: g.now, vid: null, tr: null, leaveAt: 0, crew: new Set(), ...fresh() };
  if (KM(g)) spawnTruck(g);
}
function fresh() {
  return { items: ITEMS.map(() => ({ at: 'house' })), hid: [], sold: 0, searched: new Set(), out: new Set(), work: new Map(), noise: 0, awake: false, lockUntil: 0, alerted: false, emptySince: 0, last: new Map() };
}

function spawnTruck(g) {
  const s = KM(g).pickup, def = MISSION_PICKUP;
  const v = { id: g.nextVehicleId++, def: def.id, team: TEAMS.THIEVES, owner: null, mission: true, locked: true, x: s.x, y: heightAt(g.map, s.x, s.z), z: s.z, yaw: s.yaw, speed: 0, lean: 0, pitch: 0, roll: 0,
    hp: def.hp, driver: null, occupants: new Array(def.seats).fill(null), siren: false };
  g.vehicles.set(v.id, v);
  Object.assign(g.kombajn, { vid: v.id, leaveAt: 0, tr: K.stepTrailer({ x: 1e6, z: 1e6, yaw: 0 }, v) });
  return v;
}

export function handle(g, p, m) {
  if (!KM(g)) return;
  switch (m.a) {
    case 'accept': return accept(g, p);
    case 'door': return door(g, p);
    case 'take': return take(g, p, m.k === 's' ? 's' : 'i', m.i | 0);
    case 'stop': return void g.kombajn.work?.delete(p.id); // v80: puszczony klawisz [E] przerywa zabieranie i szukanie
    case 'load': return load(g, p);
    case 'sell': return sell(g, p);
    case 'seize': return seize(g, p);
    default: return;
  }
}

// ---------------------------------------------------------------- zlecenie
export function accept(g, p, houseId = null) {
  const M = g.kombajn, n = KM(g).npc;
  if (!free(g, p)) return;
  if (dist(p.x, p.z, n.x, n.z) > K.NPC_R || Math.abs(p.y - n.y) > 2) return err(g, p, 'Podejdź do Włamywacza (rynek w Cichych Wzgórzach).');
  if (!g.mine(p)) return err(g, p, 'Włamywacz: „Ja? Ja tu tylko na autobus czekam, panie władzo”.');
  if (M.state === 'active') return err(g, p, 'Włamywacz: „Robota już idzie. Domek masz na mapie”.');
  if (M.readyAt > g.now) return err(g, p, `Włamywacz: „Teraz za gorąco. Wróć za ${fmtWait(M.readyAt - g.now)}”.`);
  if (g.missionStop) delete g.missionStop.kombajn;
  if (truckOf(g)) g._vehicles.despawn(g, M.vid);
  const v = spawnTruck(g); v.locked = false;
  const list = K.housesFor(g.map), id = houseId ?? list[Math.min(list.length - 1, Math.floor(g.random() * list.length))];
  const H = g.map.home = K.buildHome(g.map.buildings.find((b) => b.id === id));
  Object.assign(M, fresh(), { state: 'active', no: M.no + 1, by: p.id });
  M.crew = new Set([p.id]);
  for (const q of g.players.values()) { q.haul = null; q.kbGrace = 0; }
  // lekkie rzeczy i gotówka w losowych schowkach, w każdym jedna
  const spots = SEARCH.map((_, i) => i);
  for (let i = spots.length - 1; i > 0; i--) { const j = Math.min(i, Math.floor(g.random() * (i + 1))); [spots[i], spots[j]] = [spots[j], spots[i]]; }
  ITEMS.forEach((it, i) => { if (it.hid) M.hid[spots.pop()] = i; });
  M.place = placeName(g, H);
  g.notifyPlayer(p, { kind: 'mission', text: `Włamywacz: „Domek: ${M.place}. Bierz mojego pick-upa z przyczepką. Właściciel śpi jak zabity, ale na palcach, jasne? Wszystko do lombardu, kasa wasza”.`, ttl: 16 });
  g.notifyTeam(TEAMS.THIEVES, { kind: 'mission', text: `${p.name} wziął zlecenie Włamywacza „${NAME}”: ${M.place} (zielony dom na mapie [M]). Pick-up z przyczepką stoi na rynku w Cichych Wzgórzach.`, x: H.outside.x, z: H.outside.z });
  return true;
}
function placeName(g, H) {
  const t = townAt(g.map, H.b.x, H.b.z);
  return t ? t.name : areaAt(g.map, H.b.x, H.b.z) || 'za miastem';
}

// ---------------------------------------------------------------- drzwi domku
const at = (p, s, r = K.DOOR_R) => dist(p.x, p.z, s.x, s.z) <= r && Math.abs(p.y - s.y) < 2;
export function door(g, p) {
  const M = g.kombajn, H = g.map.home;
  if (!H || M.state !== 'active' || !free(g, p)) return;
  const inside = K.inHome(H, p.x, p.z), thief = g.mine(p);
  if (!at(p, inside ? H.inside : H.outside)) return;
  const left = Math.ceil(M.lockUntil - g.now);
  if (thief && left > 0) return err(g, p, inside ? `Domownik zablokował drzwi! Otworzą się za ${left} s.` : `Drzwi są zablokowane jeszcze ${left} s.`);
  if (!thief && !inside && !M.alerted && !(thieves(g).some((q) => q.chaseUntil > g.now && K.inHome(H, q.x, q.z)))) return err(g, p, 'Zwykły dom. Bez zgłoszenia nie wejdziesz.');
  const to = inside ? H.outside : H.inside;
  M.work.delete(p.id);
  if (inside && thief) leave(g, p);
  g.teleport(p, to.x, null, to.z, to.yaw);
  if (!inside) { p.kbGrace = g.now + 2.5; if (thief) M.crew.add(p.id); }
  g.fx({ k: 'kbDoor', x: H.outside.x, z: H.outside.z });
  return true;
}
// złodziej wychodzi: to, co ma w rękach i w ekwipunku, jest „wyniesione”
function leave(g, p) {
  const M = g.kombajn;
  M.items.forEach((o, i) => { if ((o.at === 'hands' && o.pid === p.id) || (o.at === 'bag' && hasItem(p, lootId(ITEMS[i].id)))) M.out.add(i); });
  if (M.out.size >= K.ALERT_AT && !M.alerted) {
    alert(g, `ZGŁOSZENIE: sąsiad widzi, że ktoś wynosi rzeczy z domu (${M.place})! Dom i pick-up z przyczepką są na mapie [M].`);
    g.notifyTeam(TEAMS.THIEVES, { kind: 'warn', text: `Wynieśliście już ${M.out.size} z ${K.N_ITEMS} rzeczy i sąsiad zadzwonił na policję. Dom jest dalej otwarty, ale się spieszcie!`, ttl: 12 });
  }
}
function alert(g, text) {
  const M = g.kombajn, H = g.map.home;
  if (!M.alerted) heat.addAll(g, M.crew, g.cfg.heat.missionAlert);
  M.alerted = true;
  g.notifyTeam(TEAMS.POLICE, { kind: 'missionAlert', src: 'kombajn', text, x: H.outside.x, z: H.outside.z, ttl: 40 });
}

// ---------------------------------------------------------------- branie rzeczy
const spotOf = (g, k, i) => { const H = g.map.home, o = g.kombajn.items[i]; return k === 's' ? H.search[i] : o?.at === 'ground' ? o : H.items[i]; };
function reach(g, p, k, i) {
  const H = g.map.home, s = spotOf(g, k, i); if (!s) return false;
  const a = K.inHome(H, p.x, p.z), b = K.inHome(H, s.x, s.z);
  return a === b && (a ? K.canReach(H, p.x, p.z, s, K.REACH + 0.25) : dist(p.x, p.z, s.x, s.z) <= 2.2 && Math.abs(p.y - s.y) < 2);
}
export function take(g, p, k, i) {
  const M = g.kombajn, H = g.map.home;
  if (!H || M.state !== 'active' || !free(g, p) || M.work.has(p.id)) return;
  const def = k === 's' ? SEARCH[i] : ITEMS[i], o = M.items[i]; if (!def || (k === 'i' && def.hid)) return;
  if (k === 's' ? M.searched.has(i) : o.at !== 'house' && o.at !== 'ground') return;
  if (!reach(g, p, k, i)) return;
  if (p.team === TEAMS.POLICE) {
    if (k !== 'i' || o.at !== 'ground') return;
    M.items[i] = { at: 'done' }; const pay = Math.round(def.v / 10); p.money += pay;
    return g.notifyPlayer(p, { kind: 'loot', text: `Zabezpieczono: ${def.name}. Nagroda: +${fmt(pay)}.` });
  }
  const inside = K.inHome(H, p.x, p.z);
  if (p.haul != null) return err(g, p, 'Masz zajęte ręce.');
  if (inside && M.awake) return err(g, p, 'Domownik nie śpi i patrzy ci na ręce. Uciekaj!');
  if (inside && !p.crouch) return err(g, p, 'Kucnij [C], bo obudzisz domownika!');
  if (k === 's' ? !p.inv.some((e) => !e) : !def.big && !canAdd(p, lootId(def.id))) return err(g, p, 'Ekwipunek jest pełny.');
  if ([...M.work.values()].some((w) => w.k === k && w.i === i)) return err(g, p, 'Kolega już się tym zajmuje.');
  M.crew.add(p.id);
  if (!inside) return give(g, p, i); // leży na dworze – bez skradania
  M.work.set(p.id, { k, i, t: 0, dur: def.s, x: p.x, z: p.z });
  return true;
}
function give(g, p, i) {
  const M = g.kombajn, def = ITEMS[i];
  if (def.big) { M.items[i] = { at: 'hands', pid: p.id }; p.haul = i; } else {
    if (!addItem(p, lootId(def.id))) return void err(g, p, 'Ekwipunek jest pełny.');
    M.items[i] = { at: 'bag' };
    g.notifyPlayer(p, { kind: 'loot', text: `Do ekwipunku: ${def.name} (${fmt(def.v)} w lombardzie).` });
  }
  g.map.home.gone.add(i);
  return true;
}
function finishWork(g, p, w) {
  const M = g.kombajn, i = w.k === 's' ? M.hid[w.i] : w.i;
  if (ITEMS[i].cash) { // gotówka: od razu do szefa misji (v74), nie trzeba jej wynosić
    M.items[i] = { at: 'done' }; M.out.add(i);
    const boss = g._squads.payBoss(g, 'kombajn', ITEMS[i].v, p);
    g.notifyPlayer(p, { kind: 'loot', text: boss === p ? `Znaleziono ${fmt(ITEMS[i].v)}!` : `Znaleziona gotówka (${fmt(ITEMS[i].v)}) trafia do szefa misji.` });
  } else if (!give(g, p, i)) return;
  if (w.k === 's') M.searched.add(w.i);
  addNoise(g, p, (w.k === 's' ? SEARCH[w.i] : ITEMS[i]).loud);
}

// [E] z łupem: przy pick-upie – załadunek; gdzie indziej – odstawienie dużej rzeczy
export function load(g, p) {
  const M = g.kombajn, v = truckOf(g);
  if (M.state !== 'active' || !free(g, p) || !g.mine(p)) return;
  const H = g.map.home, inside = K.inHome(H, p.x, p.z);
  if (v && !inside && K.atTruck(p, v, M.tr)) {
    const i = p.haul; if (i == null) return;
    if (Math.abs(v.speed) > 1.5) return err(g, p, 'Pick-up musi stać.');
    M.items[i] = { at: 'truck' };
    p.haul = null; M.crew.add(p.id);
    const on = M.items.filter((o) => o.at === 'truck').length;
    g.fx({ k: 'kbLoad', x: p.x, z: p.z });
    g.notifyTeam(TEAMS.THIEVES, { kind: 'mission', text: `Na pick-upie: ${ITEMS[i].name} (${on} szt., ${fmt(valueOn(M))}).`, ttl: 5 });
    return true;
  }
  if (p.haul == null) return;
  const loud = ITEMS[p.haul].loud;
  drop(g, p);
  if (inside) addNoise(g, p, loud * 0.7);
  return true;
}
const valueOn = (M) => M.items.reduce((s, o, i) => s + (o.at === 'truck' ? ITEMS[i].v : 0), 0);

function drop(g, p) {
  const M = g.kombajn, i = p.haul; p.haul = null;
  if (i == null || M.items[i]?.pid !== p.id) return;
  const fx = Math.sin(p.yaw || 0), fz = Math.cos(p.yaw || 0), q = { x: p.x + fx * 0.75, z: p.z + fz * 0.75 };
  const ok = !resolveCircle(g.map, q.x, q.z, 0.3, p.y + 0.5).hit && sameSide(g, p, q);
  M.items[i] = { at: 'ground', x: ok ? q.x : p.x, y: heightAt(g.map, p.x, p.z), z: ok ? q.z : p.z, yaw: p.yaw || 0 };
}
// śmierć, areszt: duża rzecz zostaje na ziemi (lekkie z ekwipunku zabiera takeLoot, gdy złodziej jest rozliczany)
export function releaseCarrier(g, p) {
  const M = g.kombajn; if (!M) return;
  M.work.delete(p.id);
  if (M.state !== 'active') { p.haul = null; return; }
  drop(g, p);
}
export const lootValue = (p) => p.inv.reduce((v, e) => v + (isHouseLoot(e) ? e.qty * K.ITEM_VALUE : 0), 0);
export function takeLoot(p) { const v = lootValue(p); p.inv.forEach((e, i) => { if (isHouseLoot(e)) takeFromSlot(p, i); }); return v; }

// ---------------------------------------------------------------- hałas i pobudka
export function addNoise(g, p, n) {
  const M = g.kombajn, H = g.map.home;
  if (M.state !== 'active' || M.awake || !H) return;
  M.noise = Math.min(100, M.noise + n * (n >= 100 || !K.inHome(H, p.x, p.z) ? 1 : K.hearing(H, p.x, p.z)));
  if (M.noise >= 100) wake(g, p);
}
export function noteShot(g, p, w) { // combat.shoot
  const M = g.kombajn, H = g.map.home;
  if (!H || M.state !== 'active' || M.awake || (p.team === TEAMS.THIEVES && !g._squads.involved(g, p, 'kombajn'))) return;
  if (K.inHome(H, p.x, p.z)) addNoise(g, p, w.melee ? NOISE.melee : NOISE.shot);
  else if (!w.melee && dist(p.x, p.z, H.b.x, H.b.z) < NOISE.outR) addNoise(g, p, NOISE.outShot);
}
function wake(g, p) {
  const M = g.kombajn, H = g.map.home, sec = g.cfg.kombajnLockSec, first = !M.alerted;
  M.awake = true; M.noise = 100; M.lockUntil = g.now + sec; M.work.clear();
  g.fx({ k: 'kbWake', x: H.bed.x, z: H.bed.z });
  alert(g, `WŁAMANIE: domownik (${M.place}) obudził się i dzwoni na policję! Drzwi są zablokowane, złodziej nie wyjdzie przez ${sec} s.`);
  for (const q of thieves(g)) if (K.inHome(H, q.x, q.z)) q.flaggedUntil = Math.max(q.flaggedUntil || 0, g.now + sec);
  g.notifyTeam(TEAMS.THIEVES, { kind: 'warn', text: `${p.name} obudził domownika! ${first ? 'Policja już jedzie, a drzwi' : 'Drzwi'} domku są zablokowane na ${sec} s. Nic więcej stąd nie weźmiecie.`, ttl: 14 });
}

// ---------------------------------------------------------------- lombard
// Czy gracz sprzedaje w ramach trwającego zlecenia swojej ekipy?
export const onJob = (g, p) => g.kombajn.state === 'active' && (g.kombajn.side == null || g.kombajn.side === p.crew) && p.team === TEAMS.THIEVES && g._squads.involved(g, p, 'kombajn');
const outside = (g, o) => o.at === 'truck' || o.at === 'hands' || o.at === 'bag' || (o.at === 'ground' && !K.inHome(g.map.home, o.x, o.z));
const left = (g) => g.kombajn.items.some((o) => outside(g, o) || (!g.kombajn.awake && (o.at === 'house' || o.at === 'ground'))); // jest jeszcze na czym zarobić?
const bagged = (p) => p.inv.reduce((n, e) => n + (isHouseLoot(e) ? e.qty : 0), 0);
function pawnFor(g, p) {
  const t = p.team === TEAMS.THIEVES && free(g, p) && jeweler.pawnNear(g, p); if (!t) return null;
  if (g.heists.has(t.id)) { err(g, p, 'Trwa napad na ten lombard, teraz nic tu nie sprzedasz.'); return null; }
  return t;
}
// rzeczy z ekwipunku bez zlecenia (skończone albo cudze): pieniądze dostaje sprzedający
export function sellOwn(g, p) {
  const t = pawnFor(g, p); if (!t) return;
  const n = bagged(p), v = takeLoot(p); if (!n) return err(g, p, 'Nie masz czego sprzedać.');
  p.money += v; p.stolen += v; g.stats.totalLoot += v;
  g.fx({ k: 'kbSold', x: t.x, z: t.z });
  g.notifyPlayer(p, { kind: 'loot', text: `Lombard kupił rzeczy z domku (${n} szt.) za ${fmt(v)}. Zanieś gotówkę do sejfu!` });
  return true;
}
export function sell(g, p) {
  const M = g.kombajn; if (!onJob(g, p)) return sellOwn(g, p);
  const t = pawnFor(g, p); if (!t) return;
  const v = truckOf(g), near = (q) => !!q && dist(q.x, q.z, p.x, p.z) <= SELL_R, truck = near(v) && M.items.some((o) => o.at === 'truck'), list = [];
  M.items.forEach((o, i) => { if ((truck && o.at === 'truck') || (o.at === 'hands' && (o.pid === p.id || (truck && near(g.players.get(o.pid)))))) list.push(i); });
  const n = list.length + bagged(p);
  if (!n) return err(g, p, `Nie masz czego sprzedać. Pick-up z łupem musi stać najwyżej ${SELL_R} m od lombardu.`);
  for (const i of list) { const q = g.players.get(M.items[i].pid); if (q && q.haul === i) q.haul = null; M.items[i] = { at: 'done' }; }
  const value = list.reduce((s, i) => s + ITEMS[i].v, 0) + takeLoot(p);
  dropLost(g);
  M.crew.add(p.id); M.sold += n;
  const boss = g._squads.payBoss(g, 'kombajn', value, p), end = truck || !left(g);
  g.fx({ k: 'kbSold', x: t.x, z: t.z });
  if (!end) { g.notifyTeam(TEAMS.THIEVES, { kind: 'mission', text: `Lombard kupił ${n} rzeczy z domku za ${fmt(value)}. Pieniądze ma szef misji: ${boss.name}. Zlecenie trwa dalej.`, ttl: 10 }); return true; }
  g.notifyTeam(TEAMS.THIEVES, { kind: 'missionDone', text: `Lombard kupił ${n} rzeczy z domku za ${fmt(value)}. Pieniądze ma szef misji: ${boss.name}. Włamywacz: „I to ja rozumiem!”`, ttl: 14 });
  done(g);
  return true;
}
// zlecenie skończone zarobkiem
function done(g) {
  const M = g.kombajn, crew = [...M.crew].map((id) => g.players.get(id)).filter((q) => q && q.connected && g.mine(q) && q.state !== 'jailed');
  if (M.sold >= 8) for (const q of crew) q.missions = (q.missions || 0) + 1;
  g.stats.missions = (g.stats.missions || 0) + 1;
  heat.addAll(g, crew.map((q) => q.id), g.cfg.heat.missionDone);
  if (M.alerted) g.notifyTeam(TEAMS.POLICE, { kind: 'missionEnd', end: 'kombajn', text: 'Łup z okradzionego domu trafił do lombardu. Sprawcy uciekli.' });
  finish(g, g.cfg.missionCooldownSec);
  if (truckOf(g)) { M.leaveAt = g.now + g.cfg.kombajnReturnSec; g.notifyTeam(TEAMS.THIEVES, { kind: 'info', text: `Pick-up Włamywacza zniknie za ${g.cfg.kombajnReturnSec} s.` }); }
}
// lekka rzecz, której nikt już nie ma ani nie leży na ziemi (sprzedana, zabrana przy areszcie, zabezpieczona), wypada z gry
function dropLost(g) {
  const M = g.kombajn, has = new Set();
  if (!M.items.some((o) => o.at === 'bag')) return;
  for (const q of g.players.values()) for (const e of q.inv || []) if (isHouseLoot(e)) has.add(e.id);
  for (const gi of g.groundItems.values()) has.add(gi.item);
  M.items.forEach((o, i) => { if (o.at === 'bag' && !has.has(lootId(ITEMS[i].id))) M.items[i] = { at: 'done' }; });
}
function finish(g, cd) {
  const M = g.kombajn, H = g.map.home;
  if (H) for (const q of g.players.values()) if (!q.vehicleId && q.state !== 'jailed' && K.inHome(H, q.x, q.z)) g.teleport(q, H.outside.x, null, H.outside.z, H.outside.yaw);
  g.map.home = null;
  for (const q of g.players.values()) q.haul = null;
  Object.assign(M, fresh(), { state: 'idle', by: null, readyAt: g.now + cd });
}

// ---------------------------------------------------------------- porażka i policja
export function seize(g, p) { // policjant [E] przy pick-upie z kradzionymi rzeczami
  const M = g.kombajn, v = truckOf(g);
  if (p.team !== TEAMS.POLICE || !free(g, p) || M.state !== 'active' || !v || !K.atTruck(p, v, M.tr)) return;
  if (!M.items.some((o) => o.at === 'truck')) return g.notifyPlayer(p, { kind: 'info', text: 'Pick-up z przyczepką. Pusty.' });
  if (v.occupants.some(Boolean) || thieves(g).some((q) => q.state === 'alive' && dist(q.x, q.z, v.x, v.z) < SEIZE_CLEAR)) return err(g, p, `Najpierw przepędź złodziei od pick-upa (${SEIZE_CLEAR} m).`);
  fail(g, `policjant ${p.name} zabezpieczył pick-up z łupem`, p);
  return true;
}
export function fail(g, why, cop = null) {
  const M = g.kombajn; if (M.state !== 'active') return false;
  const known = M.alerted;
  if (truckOf(g)) g._vehicles.despawn(g, M.vid);
  M.vid = null;
  finish(g, g.cfg.missionFailSec);
  g.stats.missionsFailed = (g.stats.missionsFailed || 0) + 1;
  g.notifyTeam(TEAMS.THIEVES, { kind: 'heistFail', text: `„${NAME}” nieudany: ${why}. Włamywacz da nowe zlecenie za ${fmtWait(g.cfg.missionFailSec)}.` });
  if (known) g.notifyTeam(TEAMS.POLICE, { kind: 'missionEnd', end: 'kombajn', text: `Włamanie do domu zakończone: ${why}.` });
  payStopper(g, 'kombajn', NAME, cop);
  return true;
}
export function noteThiefDowned(g, q, cop) {
  const M = g.kombajn;
  if (M?.state === 'active' && cop?.team === TEAMS.POLICE && M.crew.has(q.id)) noteStop(g, 'kombajn', cop);
}
export function onArrest(g, thief, cop) {
  const M = g.kombajn;
  if (M?.state !== 'active' || !M.crew.has(thief.id)) return;
  for (const id of M.crew) { const q = g.players.get(id); if (q && q.connected && q.state !== 'jailed') return; }
  fail(g, 'policja złapała całą ekipę', cop);
}

// ---------------------------------------------------------------- co tick
export function update(g, now, dt) {
  const M = g.kombajn; if (!KM(g)) return;
  let v = truckOf(g);
  if (M.vid != null && !v) { M.vid = null; if (M.state === 'active') fail(g, 'pick-up zniszczony'); }
  if (v && M.state === 'idle' && M.leaveAt && now >= M.leaveAt) { g._vehicles.despawn(g, M.vid); M.vid = null; M.leaveAt = 0; v = null; }
  if (!v && M.vid == null && M.state === 'idle' && now >= M.readyAt) v = spawnTruck(g);
  if (v) { if (v.driver && now - (M.trAt || -9) < 1.5) placeTrailer(clampBend(M.tr, v), v); else K.stepTrailer(M.tr, v, g.map); }
  if (M.state !== 'active') return;
  const H = g.map.home;
  if (v) for (const id of v.occupants) if (id) M.crew.add(id);

  let loud = false;
  for (const p of g.players.values()) {
    if (!g.mine(p)) continue;
    if (p.haul != null && (!p.connected || p.state !== 'alive' || p.vehicleId)) drop(g, p);
    const w = M.work.get(p.id), here = p.connected && free(g, p) && K.inHome(H, p.x, p.z);
    if (w) {
      if (!here || !p.crouch || Math.hypot(p.x - w.x, p.z - w.z) > 0.6) M.work.delete(p.id);
      else if ((w.t += dt) >= w.dur) { M.work.delete(p.id); finishWork(g, p, w); }
    }
    if (M.state !== 'active') return;
    const L = M.last.get(p.id) || {}, bump = here && p.haul != null && K.haulBump(g.map, H, p);
    if (here && !M.awake) {
      const sp = p.speed || 0, grace = p.kbGrace > now;
      if (!p.crouch && sp > 0.6 && !grace) { loud = true; addNoise(g, p, (sp > 6 ? NOISE.sprint : NOISE.stand) * dt); } else if (p.crouch && sp > 0.4) addNoise(g, p, NOISE.crouch * dt);
      if (p.jh > 0 && !(L.jh > 0) || p.rollUntil > now && !L.roll) addNoise(g, p, NOISE.jump); // v68: przewrót budzi jak skok
      // niesiona rzecz zahaczyła o coś (liczy się chwila uderzenia, nie samo stanie przy ścianie)
      if (bump && L.haul === p.haul && !L.bump && now - (L.bumpAt || 0) > 1) { L.bumpAt = now; addNoise(g, p, NOISE.bump); g.fx({ k: 'kbBump', x: p.x, z: p.z }); g.notifyPlayer(p, { kind: 'warn', text: `${ITEMS[p.haul].name}: zahaczyłeś o coś. Ciszej!`, ttl: 3 }); }
    }
    M.last.set(p.id, { jh: p.jh, roll: p.rollUntil > now, bump, haul: p.haul, bumpAt: L.bumpAt });
  }
  if (!M.awake && !loud) M.noise = Math.max(0, M.noise - NOISE.decay * dt);

  // nic już nie da się zarobić: domownik nie śpi (albo dom pusty), a nikt niczego nie ma
  dropLost(g);
  if (now > M.lockUntil && !left(g)) return void (M.sold ? done(g) : fail(g, M.awake ? 'domownik się obudził, a łupu brak' : 'nie został żaden łup'));
  // porzucona robota
  const busy = thieves(g).some((q) => q.state === 'alive' && (dist(q.x, q.z, H.b.x, H.b.z) < 200 || (v && dist(q.x, q.z, v.x, v.z) < 200)));
  if (busy) M.emptySince = 0; else if (!M.emptySince) M.emptySince = now; else if (now - M.emptySince > g.cfg.kombajnAbandonSec) { if (M.sold) done(g); else fail(g, 'robota porzucona'); }
}

// ---------------------------------------------------------------- snapshot
const r2 = (x) => Math.round(x * 100) / 100;
export function snapshotCommon(g) {
  const M = g.kombajn; if (!M || !KM(g)) return undefined;
  const o = { st: M.state === 'active' ? 1 : 0, vid: M.vid ?? undefined };
  if (o.st) {
    o.no = M.no; o.aw = M.awake ? 1 : 0; o.n = M.out.size; o.se = [...M.searched];
    o.it = M.items.map((q) => (q.at === 'house' ? 0 : q.at === 'hands' ? [1, q.pid] : q.at === 'truck' ? 3 : q.at === 'ground' ? [4, r2(q.x), r2(q.y), r2(q.z), r2(q.yaw)] : 5));
    // 5 = zabrane (ekwipunek, sprzedane); co leży w której szafce, wie tylko serwer
  }
  return o;
}
// v50: kąt przyczepki liczy klient kierowcy; serwer przyjmuje go tylko w granicach zgięcia dyszla
export function reportTrailer(g, v, yaw) {
  const M = g.kombajn; if (!M || !M.tr || M.vid !== v.id || !Number.isFinite(yaw)) return;
  M.tr.yaw = yaw; placeTrailer(clampBend(M.tr, v), v); M.trAt = g.now;
}
export const trailerYaw = (g) => (g.kombajn?.vid != null && g.kombajn.tr ? r2(g.kombajn.tr.yaw) : undefined);
export function snapshot(g, p) {
  const M = g.kombajn; if (!M || !KM(g)) return undefined;
  const o = {}, thief = g.mine(p);
  if (M.state !== 'active') { const cd = Math.ceil(M.readyAt - g.now); if (cd > 0) o.cd = cd; return o; }
  if (!thief && !M.alerted) return o;
  o.h = g.map.home.id; if (M.alerted) o.al = 1;
  const lk = Math.ceil(M.lockUntil - g.now); if (lk > 0) o.lk = lk;
  if (!thief) return o;
  o.nz = Math.round(M.noise);
  if (p.haul != null) o.hl = p.haul;
  const w = M.work.get(p.id); if (w) { o.w = [w.k, w.i, r2(w.t / w.dur)]; }
  return o;
}
