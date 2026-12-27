// Autorytatywna logika rundy. Klasa nie zna WebSocketów: dostaje funkcję send()
// i zegar, dzięki czemu cała rozgrywka jest testowalna w node:test.
import { spawnSpot, nearStairs } from '../shared/bases.js';
import { CONFIG, TEAMS, CREWS } from '../shared/config.js';
import { gameMap, inBase, heightAt, groundAt, standAt, STAND_MAX, baseAt, basesOf, nearestBase, DEEP_WATER, deckAt } from '../shared/map.js';
import { STARTER_ITEMS, starterOwned } from '../shared/items.js';
import { VEHICLE_BY_ID, freeVehicleFor, vehicleSize, topCarFor } from '../shared/vehicles.js';
import { WEAPON_BY_ID } from '../shared/weapons.js';
import { packTune } from '../shared/tuning.js';
import { randomUUID } from 'node:crypto';
import { dist, wrapAngle } from '../shared/geom.js';
import * as carjack from './systems/carjack.js';
import { NpcSim } from '../shared/npcsim.js';
import { ROLL_SEC } from '../shared/stamina.js';
import { SPRINT_SPEED, WHEELIE_MAX, MAX_JUMP_H, PLANE_MAX_ALT, GLIDERS, SWIM_Y, CAR_WATER_Y } from '../shared/physics.js';
import * as vehicles from './systems/vehicles.js';
import * as combat from './systems/combat.js';
import * as economy from './systems/economy.js';
import * as heists from './systems/heists.js';
import * as cameras from './systems/cameras.js';
import * as cctv from './systems/cctv.js';
import * as arrests from './systems/arrests.js';
import * as inventory from './systems/inventory.js';
import * as mission from './systems/mission.js';
import * as volcano from './systems/volcano.js';
import * as lysy from './systems/lysy.js';
import * as turf from './systems/turf.js';
import * as ladders from './systems/ladders.js';
import * as boats from './systems/boats.js';
import * as jeweler from './systems/jeweler.js';
import * as doors from './systems/doors.js';
import * as rotex from './systems/rotex.js';
import * as kombajn from './systems/kombajn.js';
import * as roadside from './systems/roadside.js';
import * as crews from './systems/crews.js'; // v48
import * as npcPolice from './systems/npcPolice.js';
import * as heat from './systems/heat.js'; // v69
import * as squads from './systems/squads.js'; // v74: ekipy z laptopa
import * as dispatch from './systems/dispatch.js'; // v92: tablet policji i blokada wyjazdu
import * as guard from './systems/moveGuard.js'; // v88: wiarygodność ruchu
import { cleanMsg } from './guard.js';
import { PALLET_SPEED } from '../shared/rotex.js';
import { HAUL_SPEED, inHome } from '../shared/kombajn.js';
import { slowK } from '../shared/slowmo.js';
import { rainAt } from '../shared/weather.js';
import { holdSec } from '../shared/dispatch.js';

// v34: czego nie robi się sparaliżowanym (taser). Ruch, jazdę i strzelanie blokują osobne sprawdzenia.
const STUN_BLOCKED = new Set(['interact', 'door', 'enter', 'drop', 'pickup', 'deposit', 'withdraw', 'claimGear', 'issue', 'buyItem', 'buyWeapon', 'buyAmmo',
  'buyVehicle', 'tune', 'spawnVehicle', 'cityCar', 'mission', 'rotex', 'kombajn', 'jw', 'pawn', 'lysy', 'volcano', 'tip', 'lock']);

export class Game {
  /**
   * @param {object} o
   * @param {Array<{id,name,team}>} o.players
   * @param {(pid:string, msg:object)=>void} o.send
   * @param {object} [o.config] nadpisania CONFIG
   * @param {()=>number} [o.clock] zegar w sekundach
   * @param {()=>number} [o.random]
   */
  constructor({ players, send, config = {}, clock, random, onEnd, ready }) {
    this.cfg = { ...CONFIG, ...(config.crews ? { thiefDownedSec: CONFIG.crewDownedSec } : null), ...config };
    this.side = null;                 // v48: ekipa, w której imieniu coś się teraz dzieje (sejf, zniżka, wiadomości)
    this.banks = new Array(this.cfg.crews || 1).fill(0); this.discounts = this.banks.slice();
    this.spent = this.banks.slice(); // v50: ile złodzieje (ekipa) wydali w salonie i sklepie z bronią
    this.gid = randomUUID().slice(0, 8); // v34: numer rundy – po zerwaniu łącza klient wie, że to ta sama gra
    this.send = send;
    this.ready = ready || (() => true); // v88: czy łącze gracza nadąża (inaczej pomijamy snapshot)
    this.clock = clock || (() => performance.now() / 1000);
    this.random = random || Math.random;
    this.onEnd = onEnd || (() => {});
    this.map = gameMap(); // v44: wspólna mapa + domek tej gry (map.home)
    // przechodnie i cywilne auta – wspólni dla wszystkich graczy (liczeni tutaj, nie w przeglądarkach)
    this.npcs = new NpcSim(this.map, { pedestrians: this.cfg.npcPedestrians, cars: this.cfg.npcCars });
    this.startedAt = this.clock();
    this.lastTick = this.startedAt;
    this.players = new Map();
    this.vehicles = new Map();
    this.nextVehicleId = 1;
    this.heists = new Map();          // targetId -> aktywny napad
    this.targetReadyAt = new Map();   // targetId -> czas końca cooldownu
    this.cameraReadyAt = new Map();
    this.nextSalaryAt = this.startedAt + this.cfg.policeSalaryIntervalSec;
    this.stats = { totalLoot: 0, heists: 0, heistsFailed: 0, arrests: 0, bails: 0, cameraFlashes: 0,
      deposited: 0, withdrawn: 0, lostLoot: 0, breakouts: 0, eliminations: 0, missions: 0, missionsFailed: 0 };
    this.groundItems = new Map();     // id -> przedmiot leżący na ziemi
    this.nextGroundId = 1;
    this.breakout = null;             // trwające odbijanie z aresztu
    this.thiefCount = 0;
    this.ended = false;
    this.finishing = null;            // v66: wynik już znany (wszyscy w areszcie), trwa zwalnianie: { winner, reason, at }
    this.result = null;
    this.events = []; // log (przydaje się w testach)
    // referencje między systemami (unikamy cyklicznych importów)
    this._vehicles = vehicles; this._combat = combat; this._heists = heists; this._arrests = arrests; this._inventory = inventory; this._mission = mission; this._jeweler = jeweler; this._economy = economy; this._rotex = rotex; this._kombajn = kombajn; this._npcPolice = npcPolice; this._squads = squads;
    squads.init(this);
    dispatch.init(this);
    if (this.cfg.crews) crews.init(this);
    roadside.init(this);
    boats.init(this); // v55: łódki dla każdego
    mission.initMission(this);
    volcano.initVolcano(this);
    lysy.initLysy(this);
    if (this.cfg.crews) turf.init(this); // v82: wojna gangów na plakaty
    jeweler.initJeweler(this);
    kombajn.initKombajn(this); // v44: misja „Skok na domek”
    rotex.initRotex(this); // v29: misja „Dostawa z Rotexu”
    for (const p of players) this.addPlayer(p);
    if (this.cfg.crews) npcPolice.init(this); // v48: policją steruje komputer
  }

  get now() { return this.clock(); }
  get elapsed() { return this.now - this.startedAt; }
  get timeLeft() { return Math.max(0, this.cfg.roundDurationSec - this.elapsed); }

  // v66: ile sekund do końca gry (koniec czasu albo ustalony już wynik)
  get endsIn() { return Math.max(0, Math.min(this.timeLeft, this.finishing ? this.finishing.at - this.now : Infinity)); }

  // wspólny, bezpieczny sejf złodziei (3 kryjówki = jedno konto); v48: w trybie z ekipami – sejf ekipy z this.side
  get teamBank() { return this.cfg.crews && this.side == null ? this.banks.reduce((a, b) => a + b, 0) : this.banks[this.side ?? 0]; }
  set teamBank(v) { this.banks[this.side ?? 0] = v; }
  // v50: zarobione = sejf + zakupy z salonu i sklepu z bronią. Od tej kwoty zależy wygrana; wydać można tylko to, co w sejfie.
  get earnedBy() { return this.banks.map((b, i) => b + this.spent[i]); }
  get teamEarned() { return this.teamBank + this.teamSpent; }
  get teamSpent() { return this.cfg.crews && this.side == null ? this.spent.reduce((a, b) => a + b, 0) : this.spent[this.side ?? 0]; }
  get thiefDiscount() { return this.discounts[this.side ?? 0]; }
  set thiefDiscount(v) { this.discounts[this.side ?? 0] = v; }
  withSide(side, fn) { const prev = this.side; this.side = side; try { return fn(); } finally { this.side = prev; } }
  // Swój: ta sama drużyna, a w trybie z ekipami – ta sama ekipa.
  same(a, b) { return a.team === b.team && a.crew === b.crew; }
  // Złodziej z ekipy, która teraz działa (bez ekip: każdy złodziej).
  mine(p) { return !!p && p.team === TEAMS.THIEVES && (this.side == null || p.crew === this.side); }

  addPlayer({ id, name, team, crew = null }) {
    // v11: złodziej startuje w losowej z 3 kryjówek (wcześniej kolejno: #1, #2, #3…)
    const nb = this.map.thiefBases.length;
    const homeBase = team === TEAMS.THIEVES ? (crew != null ? CREWS[crew].base : this.cfg.randomThiefBase ? Math.min(nb - 1, Math.floor(this.random() * nb)) : this.thiefCount++ % nb) : 0;
    const base = team === TEAMS.THIEVES ? this.map.thiefBases[homeBase] : this.map.bases.police;
    const n = [...this.players.values()].filter((q) => q.team === team && q.crew === crew).length;
    const free = freeVehicleFor(team);
    const p = {
      id, name, team, crew, connected: true,
      x: spawnSpot(base, n).x, y: base.y, z: spawnSpot(base, n).z, yaw: base.facing, speed: 0,
      vehicleId: null, seat: -1,
      hp: this.cfg.playerHp, armor: 0, rollUntil: 0, state: 'alive', downedAt: 0, jailedAt: 0, jailUntil: 0, downedBy: null,
      life: 1, settledLife: 0, homeBase,
      money: this.cfg.startMoney[team] || 0,
      stolen: 0, arrests: 0, seized: 0, downs: 0, heistsDone: 0, bailsPaid: 0, deposited: 0, breakouts: 0,
      inv: inventory.emptyInventory(), prefSlots: {}, weapons: {},
      owned: new Set(starterOwned(team)), issued: new Set(), // v13: broń kupiona w tej rundzie / już wydana z bazy
      cur: null, stunnedUntil: 0, reloadUntil: 0, lastShot: -99,
      garage: new Set(this.cfg.startTopCar ? [free.id, topCarFor(team).id] : [free.id]), // v64: TEST2 – najdroższe auto za darmo
      tuning: {}, tuneSpent: 0, activeVehicle: null, vehicleReadyAt: 0,
      lastMoveAt: this.now, tpSeq: 0,
      chaseUntil: 0, spottedUntil: 0, flaggedUntil: 0,
      heat: 0, heatIn: 0, heatAt: -99, // v69: obława
      lastRam: new Map(),
    };
    for (const it of STARTER_ITEMS[team] || []) { inventory.addItem(p, it); if (WEAPON_BY_ID[it]) p.issued.add(it); }
    p.cur = p.inv[0] ? p.inv[0].id : null;
    this.players.set(id, p);
    return p;
  }

  // ---------------------------------------------------------------- wiadomości
  handle(pid, msg) {
    const p = this.players.get(pid);
    if (!p || this.ended || !cleanMsg(msg)) return;
    if (p.npc) return;
    if (p.state === 'alive' && p.stunnedUntil > this.now && STUN_BLOCKED.has(msg.t)) return;
    return this.withSide(p.crew, () => this.dispatch(p, msg));
  }
  dispatch(p, msg) {
    const job = (key, fn, accept) => crews.act(this, p, key, () => squads.guard(this, p, key, fn), accept); // v48, v74: cudzego zlecenia się nie przejmuje
    switch (msg.t) {
      case 'st': return this.onState(p, msg);
      case 'resync': p._sent = null; return; // v24: klient nie ma poprzedniego snapshotu – następny pełny
      case 'shoot': p.dance = false; return combat.shoot(this, p, msg);
      case 'reload': return combat.startReload(this, p);
      case 'weapon': return combat.switchWeapon(this, p, msg.id);
      case 'interact': return this.onInteract(p);
      case 'enter': return vehicles.enter(this, p, msg.id);
      case 'exit': return vehicles.exit(this, p);
      case 'siren': return vehicles.toggleSiren(this, p);
      case 'horn': return vehicles.horn(this, p);
      case 'win': if (p.vehicleId && msg.on) { p.windowUntil = Math.max(p.windowUntil || 0, this.now + 0.6); if (Number.isFinite(msg.yaw)) p.yaw = msg.yaw; } return; // v27: pasażer celuje (PPM) – wychyla się przez okno
      case 'crash': return vehicles.crash(this, p, msg.impact);
      case 'ram': return vehicles.ram(this, p, msg);
      case 'sign': return roadside.hit(this, p, msg);
      case 'push': return vehicles.push(this, p, msg);
      case 'npcHit': return vehicles.npcHit(this, p, msg);
      case 'select': return inventory.select(this, p, msg.slot);
      case 'invMove': return inventory.move(this, p, msg.from, msg.to);
      case 'invLayout': return inventory.applyLayout(this, p, msg.layout);
      case 'drop': return inventory.drop(this, p, msg.slot, msg.qty);
      case 'pickup': return inventory.pickup(this, p, msg.id);
      case 'deposit': return economy.deposit(this, p, msg.amount);
      case 'withdraw': return economy.withdraw(this, p, msg.amount);
      case 'claimGear': return economy.claimGear(this, p, msg.id);
      case 'issue': return economy.issueWeapon(this, p, msg.id);
      case 'buyItem': case 'buyWeapon': return economy.buyItem(this, p, msg.id);
      case 'buyAmmo': return economy.buyAmmo(this, p, msg.id, msg.n);
      case 'lock': return vehicles.toggleLock(this, p);
      case 'buyVehicle': return economy.buyVehicle(this, p, msg.id);
      case 'tune': return vehicles.tune(this, p, msg.id, msg.part, msg.v); // v25: tuning w garażu bazy
      case 'nitro': return vehicles.nitro(this, p);
      case 'spawnVehicle': return vehicles.spawnFromGarage(this, p, msg.id);
      case 'cityCar': return vehicles.spawnFromCityGarage(this, p, msg.id); // v24/v36: garaż miejski – auta gracza (bez id: darmowe)
      case 'bail': return arrests.payBail(this, p, msg.target, msg.source === 'bank' ? 'bank' : 'cash');
      case 'transfer': return economy.transfer(this, p, msg.to, msg.amount);
      case 'mission': return msg.a === 'deliver' ? job('mission', () => mission.deliver(this, p)) : msg.a === 'start' ? job('mission', () => mission.start(this, p), true) : undefined;
      case 'rotex': return msg.a === 'accept' ? job('rotex', () => rotex.accept(this, p), true) : msg.a === 'stairs' ? rotex.stairs(this, p) : msg.a === 'lift' ? rotex.lift(this, p) : msg.a === 'grab' ? job('rotex', () => rotex.grab(this, p, msg.i | 0)) : msg.a === 'load' ? job('rotex', () => rotex.load(this, p)) : msg.a === 'unpack' ? job('rotex', () => rotex.unpack(this, p)) : undefined; // v29
      case 'kombajn': if (msg.a === 'door' && this.map.home && inHome(this.map.home, p.x, p.z)) return kombajn.handle(this, p, msg); // v48: wyjść z domku można zawsze
        if (msg.a === 'sell' && !kombajn.onJob(this, p)) return kombajn.sellOwn(this, p); // rzeczy z ekwipunku można sprzedać też po zleceniu
        return job('kombajn', () => kombajn.handle(this, p, msg), msg.a === 'accept'); // v44
      case 'sq': return squads.handle(this, p, msg); // v74: laptop złodziei
      case 'dp': return dispatch.handle(this, p, msg); // v92: tablet policji
      case 'jw': return msg.a === 'take' ? jeweler.collect(this, p) : jeweler.use(this, p); // v20: schody / winda, v42: zbieranie z rozbitej gabloty
      case 'pawn': return jeweler.sell(this, p); // v42: sprzedaż biżuterii w lombardzie
      case 'cctv': return cctv.watch(this, p, msg.i); // v45: monitoring miejski w komendzie
      case 'door': return doors.use(this, p, msg.out); // v35: drzwi baz pod [E]
      case 'tip': return volcano.tip(this, p);
      case 'lysy': if (this.cfg.crews) return msg.a === 'accept' ? turf.accept(this, p) : msg.a === 'hang' ? turf.hang(this, p) : msg.a === 'seen' ? turf.seen(this, p, msg.b) : undefined; // v82
        return msg.a === 'accept' ? job('lysy', () => lysy.accept(this, p), true) : msg.a === 'hang' ? job('lysy', () => lysy.hang(this, p)) : undefined;
      case 'volcano': return msg.a === 'accept' ? job('volcano', () => volcano.accept(this, p), true) : msg.a === 'take' ? job('volcano', () => volcano.take(this, p)) : msg.a === 'load' ? job('volcano', () => volcano.load(this, p)) : undefined;
      default: return;
    }
  }

  // Ruch: klient przewiduje, serwer sprawdza wiarygodność.
  onState(p, m) {
    if (m.seq !== p.tpSeq) return; // stara wiadomość sprzed teleportu
    const nums = [m.x, m.y, m.z, m.yaw];
    if (!nums.every(Number.isFinite)) return;
    const now = this.now;
    if (p.state !== 'alive') {
      // powalony / w areszcie: pozycja jest kontrolowana przez serwer
      if (p.state === 'jailed') {
        const j = this.map.bases.police.jail;
        const x = Math.min(j.x + j.w / 2 - 1, Math.max(j.x - j.w / 2 + 1, m.x));
        const z = Math.min(j.z + j.d / 2 - 1, Math.max(j.z - j.d / 2 + 1, m.z));
        p.x = x; p.z = z; p.y = heightAt(this.map, x, z); p.yaw = m.yaw;
        if (Math.abs(x - m.x) > 2 || Math.abs(z - m.z) > 2) this.teleport(p, p.x, null, p.z, p.yaw);
      }
      return;
    }
    const veh = p.vehicleId ? this.vehicles.get(p.vehicleId) : null;
    if (veh && veh.driver !== p.id) { p.yaw = m.yaw; return; } // pasażer: pozycja = pojazd
    if (p.stunnedUntil > now) { // sparaliżowany taserem: stoi w miejscu
      if (dist(p.x, p.z, m.x, m.z) > 1.5) this.teleport(p, p.x, p.y, p.z, p.yaw);
      return;
    }
    p.dance = false;
    if (!veh && ladders.onMove(this, p, m)) return; // v42: drabina / pomost billboardu
    const def = veh ? vehicles.defOf(veh) : null; // v25: z tuningiem silnika
    const real = now - p.lastMoveAt; // v88: prędkość rozlicza server/systems/moveGuard.js
    const flying = !veh && m.gl && (p.glide || deckAt(this.map, p.x, p.z)) && (inventory.hasItem(p, 'paraglider') || inventory.hasItem(p, 'hangglider')); // v43: lotnia w nurkowaniu jest szybsza niż bieg
    const rate = (flying ? GLIDERS.hang.max * 1.25 : !veh && p.pallet != null ? PALLET_SPEED * 1.5 : !veh && p.haul != null ? HAUL_SPEED * 1.5 : p.bailUntil > p.lastMoveAt - 0.3 && !veh ? 30 : veh ? vehicles.topSpeed(veh, p.lastMoveAt) : guard.FOOT_RATE); // v29: z wózkiem paletowym wolniej
    const d = dist(p.x, p.z, m.x, m.z);
    const lim = this.map.half;
    if (Math.abs(m.x) > lim || Math.abs(m.z) > lim || !guard.spend(p, d, rate, now) || guard.throughWall(this.map, p.x, p.z, p.y, m.x, m.z, guard.nearY(p.y, m.y, !veh ? 0.6 : def.kind === 'heli' || def.kind === 'plane' ? 4 : 1.5), !!veh)) {
      this.teleport(p, p.x, p.y, p.z, p.yaw); // korekta – odrzucamy podejrzany ruch
      return;
    }
    const prev = { x: p.x, z: p.z };
    p.x = m.x; p.z = m.z; p.yaw = m.yaw; p.lastMoveAt = now;
    p.speed = Number.isFinite(m.speed) ? Math.min(Math.abs(m.speed), veh ? vehicles.topSpeed(veh, now) : vehicles.plausibleSpeed(def)) : 0;
    if (veh) guard.noteSpeed(p, d, real, now); else p.speed = Math.max(p.speed, Math.min(SPRINT_SPEED, 0.4 * d / Math.max(0.05, real))); // v88: kto idzie, nie udaje, że stoi
    // v20: piętra wieżowca jubilera; v40: przy schodach bazy piętro podaje klient (przy lagu krok przeskakuje całe schody)
    const yHint = !veh && Number.isFinite(m.y) && Math.abs(m.y - p.y) < 6 && nearStairs(this.map, p.x, p.z) ? m.y : p.y;
    let ground = veh ? heightAt(this.map, p.x, p.z, veh.flooded ? CAR_WATER_Y : undefined) : groundAt(this.map, p.x, p.z, yHint);
    // v50: gracz stoi na aucie, skrzyni, ławce… – wysokość kroku podaje klient, ale tylko tyle, ile naprawdę ma rzecz w tym miejscu
    if (!veh) ground = standAt(this.map, p.x, p.z, Math.max(p.y ?? ground, Number.isFinite(m.y) ? Math.min(m.y, ground + STAND_MAX) : -1e9), ground);
    if (!veh && ground < DEEP_WATER) ground = Math.max(ground, SWIM_Y); // v46: pływa
    if (veh) {
      // v43: wyżej niż pułap nad terenem tylko wtedy, gdy teren opadł pod maszyną (wtedy nie da się już wznosić)
      p.y = def.kind === 'heli' ? Math.max(ground, Math.min(Math.max(ground + 125, veh.y), m.y))
        : def.kind === 'plane' ? Math.max(ground, Math.min(PLANE_MAX_ALT, m.y))
        : def.kind === 'boat' ? vehicles.boatY(this, veh, m.y) : vehicles.groundVehicleY(this, veh, ground, m.y); // v38: auta i motocykle skaczą
      Object.assign(veh, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, speed: p.speed, rev: m.speed < 0,
        lean: +m.lean || 0, pitch: +m.pitch || 0, roll: +m.roll || 0,
        wheelie: def.kind === 'moto' && m.wl > 0 ? Math.min(WHEELIE_MAX, +m.wl) : 0 }); // v50: jazda na tylnym kole
      if (m.tw !== undefined) kombajn.reportTrailer(this, veh, m.tw);
      vehicles.drown(this, veh, ground); // v46: auto w głębokiej wodzie – zalany silnik
      this.enforceBases(p, prev);
      vehicles.syncOccupants(this, veh);
    } else {
      // skok i kucanie (pieszo): wysokość skoku ograniczona fizyką, kucanie zmniejsza sylwetkę
      p.jh = Number.isFinite(m.jh) ? Math.min(MAX_JUMP_H + Math.min(STAND_MAX, Math.max(0, (p.standY ?? ground) - ground)), Math.max(0, m.jh)) : 0; // v50: przy zeskoku z auta nad ziemią jest się wyżej niż w zwykłym skoku
      if (p.pallet != null || p.haul != null) p.jh = 0; // v29: z wózkiem paletowym bez skoków i kucania
      // v68: przewrót – kierunek podaje klient, czas i odstęp pilnuje serwer; w jego trakcie sylwetka jest niska jak w kucki
      if (Number.isFinite(m.ro) && p.jh === 0 && p.pallet == null && p.haul == null && p.state === 'alive' && !(now < p.rollUntil + 0.1) && !(p.bailUntil > now)) { p.rollUntil = now + ROLL_SEC; p.rollDir = m.ro; }
      p.crouch = (!!m.cr || p.rollUntil > now) && p.jh === 0 && p.pallet == null;
      // v19: lot na paralotni (v20: albo jednorazowej lotni) – wysokość od klienta, ale tylko w dół (nie da się nią wznosić)
      const wasGlide = p.glide, para = inventory.hasItem(p, 'paraglider');
      p.glide = !!m.gl && (para || inventory.hasItem(p, 'hangglider')) && m.y > ground + 0.2;
      // v20: swobodny spadek (skok z dachu bez lotni) – też tylko w dół; po upadku z wysokości – śmierć
      const falling = !p.glide && !!m.fl && m.y > ground + 0.2;
      if (p.glide) { if (!wasGlide) { p.airTop = p.y ?? ground; p.airAt = now; } p.y = Math.max(ground, Math.min(m.y, (p.y ?? ground) + 0.5, guard.glideMax(p.airTop, now - p.airAt))); p.fall = false; p.fallTop = null; }
      else if (falling) { if (p.fallTop == null) { p.fallTop = p.y ?? ground; p.airAt = now; } p.fall = true; p.y = Math.max(ground, Math.min(m.y, (p.y ?? ground) + 0.5, guard.fallMax(p.fallTop, now - p.airAt))); }
      else {
        const top = p.fallTop ?? p.y ?? ground;
        p.fall = false; p.fallTop = null;
        p.y = ground + p.jh; if (!p.jh) p.standY = ground;
        if (!wasGlide && top - ground > this.cfg.fallDeathHeight) return combat.accidentDeath(this, p, 'fall');
      }
      if (wasGlide && !p.glide && !para && inventory.useOne(p, 'hangglider')) {
        if (p.cur === 'hangglider') p.cur = null;
        this.notifyPlayer(p, { kind: 'info', text: 'Wylądowałeś – jednorazowa lotnia zużyta.' });
        jeweler.landed(this, p); // v24: lądowanie kończy napad na jubilera z tym, co złodziej zebrał
      }
      p.dance = !!m.dn && p.speed < 1 && !p.jh && !p.crouch && !p.glide && !p.fall && p.pallet == null && p.haul == null; // taniec pod B widzą wszyscy
      this.enforceBases(p, prev);
    }
  }

  onInteract(p) {
    if (p.state !== 'alive') return;
    if (jeweler.use(this, p)) return; // v20: schody / winda u jubilera (obie drużyny)
    if (p.team === TEAMS.THIEVES) {
      if (arrests.tryBreakout(this, p)) return;
      if (jeweler.collect(this, p) || jeweler.sell(this, p, true)) return; // v42
      return heists.tryStart(this, p);
    }
    return arrests.tryCuff(this, p);
  }

  // ---------------------------------------------------------------- pętla
  tick() {
    if (this.ended) return;
    const now = this.now;
    const dt = Math.min(0.25, now - this.lastTick);
    this.lastTick = now;
    const slow = dt * slowK(this.endsIn, this.cfg.endSlowSec); // v66: NPC zwalniają razem z graczami, liczniki napadów i misji idą dalej normalnie
    combat.update(this, now);
    heists.update(this, now);
    arrests.update(this, now);
    cameras.update(this, now);
    vehicles.update(this, now, dt, slow);
    economy.update(this, now);
    inventory.update(this, now);
    crews.step(this, 'mission', () => mission.update(this, now));
    crews.step(this, 'volcano', () => volcano.update(this, now, dt));
    ladders.update(this);
    boats.update(this, now);
    carjack.update(this, now);
    if (this.cfg.crews) turf.update(this, now); else lysy.update(this, now);
    jeweler.update(this, now);
    crews.step(this, 'kombajn', () => kombajn.update(this, now, dt));
    crews.step(this, 'rotex', () => rotex.update(this, now));
    squads.update(this, now, dt);
    dispatch.update(this);
    npcPolice.update(this, now, slow);
    roadside.update(this, now);
    this.updateWeather();
    this.stepNpcs(slow, now);
    this.updateChase(now);
    heat.update(this, now, dt);
    this.updateBaseIntruders(now);
    this.checkEnd();
  }

  // v36: deszcz co 10 minut na 2 minuty. Jazdę liczy klient kierowcy (śliskość z czasu rundy), serwer tylko ogłasza.
  updateWeather() {
    const on = rainAt(this.elapsed, this.cfg.rainEverySec, this.cfg.rainDurationSec).k > 0;
    if (on === !!this.raining) return;
    this.raining = on;
    this.notifyAll({ kind: 'info', text: on ? 'Zaczyna padać – drogi są śliskie, hamuj wcześniej i zwalniaj w zakrętach!' : 'Przestało padać – drogi znów trzymają.' });
  }

  stepNpcs(dt, now) {
    const obs = [], viewers = [...this.players.values()].filter((q) => q.connected && !q.npc).concat(cctv.viewers(this));
    for (const q of this.players.values()) if (q.connected && !q.vehicleId && q.state !== 'jailed') obs.push({ x: q.x, z: q.z, r: 0.5 });
    for (const v of this.vehicles.values()) { // v64: auta mają kierunek i wymiary, bo NPC je omijają
      const def = VEHICLE_BY_ID[v.def], car = def.kind === 'car' || def.kind === 'moto', { hl, hw } = vehicleSize(def);
      obs.push(car ? { x: v.x, z: v.z, r: hl, car, yaw: v.yaw, v: v.speed || 0, hl, hw } : { x: v.x, z: v.z, r: 2.2 });
    }
    this.npcs.step(dt, now, obs, { time: this.elapsed, viewers });
  }

  // Efekt widoczny u wszystkich (wybuch itp.) – bez wpisu w dzienniku zdarzeń.
  fx(m) { for (const q of this.players.values()) if (q.connected && !q.npc) this.send(q.id, { t: 'fx', ...m }); }

  updateChase(now) {
    const cops = [...this.players.values()].filter((q) => q.team === TEAMS.POLICE && q.connected && q.state === 'alive');
    for (const p of this.players.values()) {
      if (p.team !== TEAMS.THIEVES || p.state === 'jailed') continue;
      const near = cops.some((c) => (!c.npc || c.hunt === p.id) && dist(c.x, c.z, p.x, p.z) < this.cfg.chaseRadius);
      if (near || p.spottedUntil > now || p.flaggedUntil > now) p.chaseUntil = now + 3;
    }
  }

  checkEnd() {
    if (this.ended) return;
    if (this.finishing) { if (this.endsIn <= 0) this.end(this.finishing.winner, this.finishing.reason); return; }
    if (this.cfg.crews) return crews.checkEnd(this); // v48
    const conn = [...this.players.values()].filter((p) => p.connected);
    const thieves = conn.filter((p) => p.team === TEAMS.THIEVES);
    const police = conn.filter((p) => p.team === TEAMS.POLICE);
    // Walkower dopiero, gdy drużyna naprawdę zniknęła: wszyscy wyszli z lobby albo są rozłączeni dłużej niż
    // forfeitGraceSec. Wcześniej samo odświeżenie strony (F5) przez jedynego gracza drużyny kończyło rundę.
    // tryb testowy (kody TEST1/TEST2): gra solo – brak drugiej drużyny nie kończy rundy
    if (!this.cfg.testMode && thieves.length === 0 && this.teamGone(TEAMS.THIEVES)) return this.end(TEAMS.POLICE, 'forfeit');
    if (!this.cfg.testMode && police.length === 0 && this.teamGone(TEAMS.POLICE)) return this.end(TEAMS.THIEVES, 'forfeit');
    // v34: wolny złodziej, któremu właśnie zerwało łącze (np. odświeżył stronę), ma czas na powrót
    const grace = this.cfg.forfeitGraceSec ?? 0;
    const back = [...this.players.values()].some((p) => p.team === TEAMS.THIEVES && !p.connected && !p.left && p.state !== 'jailed' && this.now - (p.disconnectedAt || 0) < grace);
    if (thieves.length && !back && thieves.every((p) => p.state === 'jailed')) return this.finish(TEAMS.POLICE, 'all_jailed');
    if (this.elapsed >= this.cfg.roundDurationSec) {
      if (this.cfg.half) return this.end(null, 'time'); // v47: połowę rozstrzyga dopiero porównanie zarobionych pieniędzy
      return this.end(this.teamEarned >= this.cfg.lootThreshold ? TEAMS.THIEVES : TEAMS.POLICE, 'time');
    }
  }

  // v66: wynik jest przesądzony, ale podsumowanie pojawi się dopiero po zwolnieniu tempa
  finish(winner, reason) {
    const sec = this.cfg.endSlowSec;
    if (!(sec > 0)) return this.end(winner, reason);
    this.finishing = { winner, reason, at: this.now + sec };
    this.notifyAll({ kind: 'info', text: 'Wszyscy złodzieje siedzą w areszcie – koniec gry!' });
  }

  teamGone(team) {
    const grace = this.cfg.forfeitGraceSec ?? 0;
    return [...this.players.values()].filter((p) => p.team === team).every((p) => p.left || this.now - (p.disconnectedAt || 0) >= grace);
  }

  // Gracz definitywnie opuścił grę (wyszedł z lobby albo minął czas na powrót) – bez czekania na walkower.
  removePlayer(pid) {
    const p = this.players.get(pid);
    if (!p) return;
    this.setDisconnected(pid, true);
    p.left = true;
  }

  end(winner, reason) {
    this.ended = true;
    const n = this.cfg.crews;
    const players = [...this.players.values()].filter((p) => !p.npc).map((p) => ({
      id: p.id, name: p.name, team: p.team, crew: p.crew ?? undefined, connected: p.connected,
      stolen: p.stolen, deposited: p.deposited, breakouts: p.breakouts, heists: p.heistsDone, arrests: p.arrests, seized: p.seized, downs: p.downs, bailsPaid: p.bailsPaid,
      // v25: ranking po rundzie
      missions: p.missions || 0, elims: p.elims || 0, stops: p.stops || 0, timesDowned: p.timesDowned || 0, jailed: p.jailedTimes || 0, tuneSpent: p.tuneSpent || 0,
      score: score(p) + (n ? p.downs * 10 : 0),
    })).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    players.forEach((q, i) => { q.place = i > 0 && players[i - 1].score === q.score ? players[i - 1].place : i + 1; });
    this.result = {
      mode: n ? 'crews' : undefined, crews: n || undefined, banks: n ? [...this.banks] : undefined, earnedBy: n ? this.earnedBy : undefined, spentBy: n ? [...this.spent] : undefined, // v48: winner = numer ekipy albo null (remis)
      winner, reason,
      totalLoot: this.stats.totalLoot, teamBank: this.teamBank, spent: this.teamSpent, earned: this.teamEarned, threshold: this.cfg.lootThreshold,
      deposited: this.stats.deposited, lostLoot: this.stats.lostLoot, breakouts: this.stats.breakouts, eliminations: this.stats.eliminations,
      heists: this.stats.heists, heistsFailed: this.stats.heistsFailed, missions: this.stats.missions, missionsFailed: this.stats.missionsFailed,
      arrests: this.stats.arrests, bails: this.stats.bails, cameraFlashes: this.stats.cameraFlashes,
      durationSec: Math.round(Math.min(this.elapsed, this.cfg.roundDurationSec)),
      best: players[0] || null,
      mvp: n ? this.banks.map((_, c) => players.find((q) => q.crew === c && q.score > 0)?.id || null) : { police: players.find((q) => q.team === TEAMS.POLICE && q.score > 0)?.id || null, thieves: players.find((q) => q.team === TEAMS.THIEVES && q.score > 0)?.id || null },
      awards: awardsFor(players),
      players,
    };
    // v47: w trybie z połowami wynik rozsyła lobby (przerwa albo podsumowanie całego meczu)
    if (!this.cfg.half) for (const p of this.players.values()) this.send(p.id, { t: 'end', result: this.result });
    this.onEnd(this.result);
  }

  // ---------------------------------------------------------------- narzędzia
  teleport(p, x, y, z, yaw) {
    if (y == null) { y = heightAt(this.map, x, z); if (y < DEEP_WATER) y = Math.max(y, SWIM_Y); }
    guard.moved(p, this.now); p.speeds = null;
    p.x = x; p.y = y; p.z = z; p.yaw = yaw; p.tpSeq++; p.lastMoveAt = this.now; p.trail = null; p.speed = 0; p.jh = 0; p.crouch = false; p.rollUntil = 0; p.glide = false; p.fall = false; p.fallTop = null;
    this.send(p.id, { t: 'tp', x, y, z, yaw, seq: p.tpSeq });
  }

  // v34: gracz znika z miejsca (śmierć, areszt) – Artur i paleta z Rotexu zostają tam, gdzie stał
  // v40: losowe wolne miejsce w holu bazy (odrodzenie, wyjście z aresztu)
  toSpawn(p, b) { const q = spawnSpot(b, Math.floor(this.random() * b.spots.length)); this.teleport(p, q.x, null, q.z, b.facing); }

  releaseCarried(p) { this.withSide(p.crew, () => this.dropAll(p)); }
  dropAll(p) { volcano.releaseCarrier(this, p); rotex.releaseCarrier(this, p); kombajn.releaseCarrier(this, p); }

  notify(filter, ev) {
    const e = { ...ev, at: Math.round(this.elapsed) };
    this.events.push(e); if (this.events.length > 4000) this.events.splice(0, 2000); // v88: dziennik nie rośnie bez końca
    for (const p of this.players.values()) if (p.connected && !p.npc && filter(p)) this.send(p.id, { t: 'ev', ev: e });
  }
  notifyTeam(team, ev) {
    if (this.cfg.crews && team === TEAMS.POLICE) npcPolice.onReport(this, ev); // v48: zgłoszenia odbiera policja NPC
    else if (team === TEAMS.POLICE) dispatch.onEvent(this, ev); // v92: lista zgłoszeń w tablecie
    this.notify((p) => p.team === team && (team !== TEAMS.THIEVES || this.side == null || p.crew === this.side), ev);
  }
  notifyAll(ev) { this.notify(() => true, ev); }
  notifyPlayer(p, ev) { this.notify((q) => q === p, ev); }

  funds(p) { return p.money; }
  // Zakupy płaci się prywatną gotówką. Zwraca false przy braku środków (nic nie zmienia).
  spend(p, amount) {
    if (!(amount >= 0) || p.money < amount) return false;
    p.money -= amount;
    return true;
  }

  isInBase(p) { return !!this.ownBaseAt(p); }
  // v48: baza gracza (w trybie z ekipami tylko jedna, własna) i cudze bazy
  isOwnBase(p, b) { return p.crew != null ? b === this.map.thiefBases[p.homeBase] : b.team === p.team; }
  homeOf(p) { return p.crew != null ? this.map.thiefBases[p.homeBase] : p.team === TEAMS.POLICE ? this.map.bases.police : nearestBase(this.map, p.team, p.x, p.z); }
  ownBaseAt(p, m = 0) { const b = baseAt(this.map, p.team, p.x, p.z, m); return b && this.isOwnBase(p, b) ? b : null; }
  foreignBases(p) { return p.crew != null ? this.map.allBases.filter((b) => !this.isOwnBase(p, b)) : basesOf(this.map, this.enemyTeam(p)); }
  foreignBaseAt(p, x, z) {
    if (p.crew == null) return baseAt(this.map, this.enemyTeam(p), x, z);
    return this.map.allBases.find((b) => Math.abs(x - b.x) < b.halfW && Math.abs(z - b.z) < b.halfD && !this.isOwnBase(p, b)) || null;
  }

  // ---------------------------------------------------------------- wstęp do baz przeciwnika (v9)
  // Policja: do kryjówki złodziei tylko w pościgu – ścigany złodziej jest w tej kryjówce albo blisko niej.
  // Złodziej: do komendy tylko, gdy sam jest w pościgu albo ktoś z jego drużyny siedzi w areszcie.
  enemyTeam(p) { return p.team === TEAMS.POLICE ? TEAMS.THIEVES : TEAMS.POLICE; }
  canEnterBase(p, b) {
    if (p.crew != null || p.npc) return false; // v48: w trybie z ekipami cudze bazy i komenda są zamknięte
    const now = this.now;
    if (p.team === TEAMS.THIEVES) {
      return p.chaseUntil > now || [...this.players.values()].some((q) => q.team === TEAMS.THIEVES && q.state === 'jailed');
    }
    const R = this.cfg.baseEntryChaseRadius;
    return [...this.players.values()].some((q) => q.team === TEAMS.THIEVES && q.connected && q.state !== 'jailed' && q.chaseUntil > now &&
      Math.abs(q.x - b.x) < b.halfW + R && Math.abs(q.z - b.z) < b.halfD + R);
  }
  enemyBaseAccess(p) { return this.foreignBases(p).map((b) => (this.canEnterBase(p, b) ? 1 : 0)); }
  // Ruch do obcej bazy bez pozwolenia jest cofany (jak ściana na granicy bazy).
  enforceBases(p, prev) {
    if (prev && dispatch.blocks(this, p, prev)) { // v92: policja nie wyjeżdża przed czasem
      const veh = p.vehicleId ? this.vehicles.get(p.vehicleId) : null;
      if (veh) Object.assign(veh, { x: prev.x, z: prev.z, speed: 0 });
      this.teleport(p, prev.x, null, prev.z, p.yaw);
      if (!(p.baseWarnAt > this.now - 3)) { p.baseWarnAt = this.now; this.notifyPlayer(p, { kind: 'error', text: dispatch.holdText(this) }); }
      return;
    }
    const b = this.foreignBaseAt(p, p.x, p.z);
    if (!b || this.canEnterBase(p, b)) return;
    if (prev && !this.foreignBaseAt(p, prev.x, prev.z)) {
      const veh = p.vehicleId ? this.vehicles.get(p.vehicleId) : null;
      if (veh) Object.assign(veh, { x: prev.x, z: prev.z, speed: 0 });
      this.teleport(p, prev.x, null, prev.z, p.yaw);
      if (!(p.baseWarnAt > this.now - 3)) { p.baseWarnAt = this.now; this.notifyPlayer(p, { kind: 'error', text: this.baseDeniedText(p) }); }
    }
  }
  baseDeniedText(p) {
    if (p.crew != null) return 'To nie jest baza twojej ekipy – wstęp wzbroniony.';
    return p.team === TEAMS.POLICE ? 'Do bazy złodziei możesz wejść tylko w pościgu za złodziejem.'
      : 'Do komendy możesz wejść tylko w pościgu albo gdy ktoś z twojej drużyny siedzi w areszcie.';
  }
  // Kto został w obcej bazie po końcu pościgu, po chwili ląduje za bramą.
  updateBaseIntruders(now) {
    for (const p of this.players.values()) {
      if (!p.connected || p.npc || p.state !== 'alive') { p.intruderSince = 0; continue; }
      const b = this.foreignBaseAt(p, p.x, p.z);
      if (!b || this.canEnterBase(p, b)) { p.intruderSince = 0; continue; }
      if (!p.intruderSince) { p.intruderSince = now; this.notifyPlayer(p, { kind: 'error', text: `${p.crew != null ? 'To nie jest baza twojej ekipy' : 'Pościg się skończył'} – opuść tę bazę w ${this.cfg.baseEntryGraceSec} s.` }); continue; }
      if (now - p.intruderSince >= this.cfg.baseEntryGraceSec) {
        p.intruderSince = 0;
        if (p.vehicleId) this._vehicles.exit(this, p, true);
        const g = b.gateOut || { x: b.x, z: b.z + b.halfD + 8 };
        this.teleport(p, g.x, null, g.z, p.yaw);
        this.notifyPlayer(p, { kind: 'error', text: 'Wyprowadzono cię z obcej bazy.' });
      }
    }
  }

  setDisconnected(pid, value) {
    const p = this.players.get(pid);
    if (!p) return;
    if (value && p.connected) p.disconnectedAt = this.now;
    p.connected = !value;
    if (value) {
      heists.cancelFor(this, p, 'disconnect');
      arrests.cancelBreakoutFor(this, p, 'rozłączenie');
      if (p.vehicleId) vehicles.exit(this, p, true);
    } else {
      p._sent = null; // po powrocie klient dostaje pełny snapshot
      this.send(pid, { t: 'tp', x: p.x, y: p.y, z: p.z, yaw: p.yaw, seq: p.tpSeq });
    }
  }

  // ---------------------------------------------------------------- snapshoty
  snapshotCommon() {
    const now = this.now;
    return {
      ts: Math.round(now * 1000), // czas serwera (ms) – klient interpoluje ruch po tej osi czasu
      tl: Math.round(this.timeLeft * 10) / 10,
      fin: this.endsIn <= this.cfg.endSlowSec + 1 ? r2(this.endsIn) : undefined, // v66: sekundy do końca gry – klient zwalnia tempo
      loot: this.teamBank, ern: this.teamEarned, bk: this.cfg.crews ? this.earnedBy : undefined, // loot = sejf (do wydania), ern / bk = zarobione razem z zakupami (v50)
      stolen: this.stats.totalLoot,
      bo: this.breakout ? { by: this.breakout.by, pr: r2(arrests.breakoutProgress(this)) } : null,
      gi: [...this.groundItems.values()].map((gi) => ({ id: gi.id, it: gi.item, q: gi.qty, x: r2(gi.x), y: r2(gi.y), z: r2(gi.z) })),
      p: [...this.players.values()].filter((p) => p.connected).map((p) => ({
        id: p.id, tm: p.team === TEAMS.POLICE ? 1 : 2, np: p.npc ? 1 : undefined,
        x: r2(p.x), y: r2(p.y), z: r2(p.z), yaw: r2(p.yaw), s: r2(p.speed),
        v: p.vehicleId, hp: Math.round(p.hp), st: p.state, w: p.cur, fd: p.state === 'downed' && p.fallDir != null ? r2(p.fallDir) : undefined, fs: p.state === 'downed' && p.fallShot ? 1 : undefined, // v70: kierunek upadku, postrzał
        rl: p.reloadUntil > now ? 1 : 0, stn: p.stunnedUntil > now ? 1 : 0, cr: p.crouch && !p.vehicleId ? 1 : 0, ro: p.rollUntil > now && !p.vehicleId && p.state === 'alive' ? r2(p.rollDir) : undefined, dn: p.dance && !p.vehicleId && p.state === 'alive' && !(p.stunnedUntil > now) ? 1 : undefined, gl: p.glide && !p.vehicleId ? (inventory.hasItem(p, 'paraglider') ? 1 : 2) : 0, fl: p.fall && !p.vehicleId ? 1 : 0,
        wo: p.vehicleId && p.windowUntil > now ? 1 : undefined, // v27: pasażer wychylony przez okno
        bl: p.bailUntil > now && !p.vehicleId && p.state === 'alive' ? r2(p.bailDur) : undefined, // v68: koziołkuje po wyskoku z auta
        sp: p.spottedUntil > now ? 1 : 0,
        ch: p.chaseUntil > now ? 1 : 0,
      })),
      v: [...this.vehicles.values()].map((v) => ({
        id: v.id, d: v.def, x: r2(v.x), y: r2(v.y), z: r2(v.z), yaw: r2(v.yaw), s: r2(v.speed),
        ln: r2(v.lean || 0), pt: r2(v.pitch || 0), rl: r2(v.roll || 0), wl: v.driver && v.wheelie > 0.02 ? r2(v.wheelie) : undefined,
        hp: Math.round(v.hp), tn: packTune(v.tune), drv: v.driver, occ: trimSeats(v.occupants), gb: v.gb || undefined, sir: v.siren ? 1 : 0, own: v.owner, ci: v.civ, lk: v.locked ? 1 : 0, fl: v.flooded ? 1 : undefined,
        nt: v.driver && v.nitroUntil > now ? 1 : undefined, // nitro: ogień z wydechu
        tp: v.tip ? r2(v.tip) : undefined,
        kh: v.locked && v.mission && v.lockHits != null ? v.lockHits : undefined, // v19: uderzenia łomem w zamek łodzi / samolotu
      })),
      h: [...this.heists.values()].map((h) => ({ tg: h.targetId, by: h.thiefId, d: Math.round(h.dur), pr: r2(Math.min(1, (now - h.startedAt) / h.dur)) })),
      vm: volcano.snapshotCommon(this),
      ly: this.cfg.crews ? undefined : lysy.snapshotCommon(this), // v82: z ekipami każdy dostaje własny (snapshotFor)
      jw: jeweler.snapshotCommon(this),
      rx: rotex.snapshotCommon(this), // v29: ochroniarz, palety, stan dostawy z Rotexu
      kb: kombajn.snapshotCommon(this), // v44: Kombajn, pick-up z przyczepką, rzeczy z domku
      kt: kombajn.trailerYaw(this),
      rb: roadside.snapshotCommon(this), // v42: przewrócone znaki i sygnalizatory
      cd: Object.fromEntries([...this.targetReadyAt].filter(([, t]) => t > now).map(([k, t]) => [k, Math.ceil(t - now)])),
    };
  }

  snapshotFor(p, common) {
    const w = {}, rival = crews.snapshot(this, p) || {}; // v48: misje, które robi teraz inna ekipa
    for (const [id, a] of Object.entries(p.weapons)) w[id] = [a.mag, WEAPON_BY_ID[id].infiniteReserve ? -1 : a.reserve];
    const team = [...this.players.values()].filter((q) => this.same(q, p));
    // pojazdy: tylko w pobliżu gracza (oraz własnej drużyny / własne / z misji – potrzebne na minimapie i w HUD)
    const R2 = VEHICLE_SEND_RANGE * VEHICLE_SEND_RANGE, ms = this.mission, tid = this.volcano?.truckId, rvid = this.rotex?.vanId, kvid = this.kombajn?.vid;
    const v = common.v.filter((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < R2 || q.own === p.id || q.id === p.vehicleId ||
      (p.crew != null ? this.players.get(q.own)?.crew === p.crew : VEHICLE_BY_ID[q.d]?.team === p.team) || q.id === ms?.vanId || q.id === ms?.boatId || q.id === ms?.planeId || q.id === tid || q.id === rvid || q.id === kvid);
    // v88: rywale (i policjanci NPC) tylko w zasięgu wzroku. Inaczej zmieniona przeglądarka pokazałaby wszystkich na mapie.
    // Wyjątek jak na minimapie: policja widzi złodzieja w reflektorze. Granica dla pieszych ma zapas, żeby nikt na niej nie migał.
    const mine = p.vehicleId ? this.vehicles.get(p.vehicleId) : null;
    const seen = p._seen || (p._seen = new Set()), far = [];
    const near = common.p.filter((q) => {
      const o = this.players.get(q.id); if (o === p || this.same(o, p)) return true;
      const d2 = (q.x - p.x) ** 2 + (q.z - p.z) ** 2, ok = d2 < R2 || (!q.v && seen.has(q.id) && d2 < R2 * 1.2) || (q.sp && p.team === TEAMS.POLICE);
      if (ok) seen.add(q.id); else { seen.delete(q.id); if (!q.np) far.push([q.id, q.st]); }
      return ok;
    });
    return {
      t: 's', ...common, far: far.length ? far : undefined, // far: kto gra dalej poza zasięgiem wzroku (lista graczy pod klawiszem)
      ...(p.crew != null && !p.npc ? { ly: turf.snapshot(this, p) } : {}), v, p: near, loot: p.crew != null ? this.banks[p.crew] : common.loot, ern: p.crew != null ? common.bk[p.crew] : common.ern,
      n: this.npcs.snapshot(p.x, p.z, ((p._snapN = (p._snapN || 0) + 1) & 1) === 0),
      me: {
        money: p.money, stolen: p.stolen, hp: p.hp, ar: r2(p.armor || 0), st: p.state, cur: p.cur, w,
        rl: Math.max(0, r2(p.reloadUntil - this.now)), garage: [...p.garage], tune: p.tuning, own: [...p.owned], av: p.activeVehicle,
        vr: Math.max(0, Math.ceil(p.vehicleReadyAt - this.now)), ch: p.chaseUntil > this.now ? 1 : 0, stun: Math.max(0, r2(p.stunnedUntil - this.now)),
        dl: p.state === 'downed' ? Math.max(0, Math.ceil(p.downedAt + (p.team === TEAMS.THIEVES ? this.cfg.thiefDownedSec : this.cfg.policeDownedSec) - this.now)) : 0,
        nr: mine?.driver === p.id && mine.tune?.n ? Math.ceil(vehicles.nitroWait(this, mine)) || undefined : undefined, // nitro: sekundy do następnego
        inv: inventory.snapshotInv(p), home: p.homeBase,
        jl: p.state === 'jailed' ? (p.jailUntil ? Math.max(0, Math.ceil(p.jailUntil - this.now)) : -1) : 0,
        eb: this.enemyBaseAccess(p), ms: rival.mission >= 0 ? { st: 0, cd: 0 } : mission.snapshot(this, p), vm: rival.volcano >= 0 ? { cd: 0 } : volcano.snapshot(this, p), rx: rival.rotex >= 0 ? { cd: 0 } : rotex.snapshot(this, p), kb: rival.kombajn >= 0 ? {} : kombajn.snapshot(this, p), mb: this.cfg.crews ? rival : undefined, lt: lysy.copCanClaim(this, p) ? 1 : undefined,
        disc: p.team === TEAMS.THIEVES && this.discounts[p.crew ?? 0] ? this.discounts[p.crew ?? 0] : undefined,
        sq: squads.snapshot(this, p), so: squads.outLeft(this, p), // v74: moja ekipa, zaproszenia, zajęte zlecenia; sekundy na powrót do koła
        dp: dispatch.snapshot(this, p), // v92: tablet policji
        ht: this.cfg.crews && p.team === TEAMS.THIEVES ? r2(p.heat) : undefined, // v69: obława – mój pasek (tylko tryb 2)
        seq: p.tpSeq, salaryIn: p.team === TEAMS.POLICE ? Math.max(0, Math.ceil(this.nextSalaryAt - this.now)) : undefined,
        bail: p.team === TEAMS.THIEVES ? team.filter((q) => q.state === 'jailed').map((q) => ({ id: q.id, name: q.name, amount: arrests.bailAmount(this, q), left: q.jailUntil ? Math.max(0, Math.ceil(q.jailUntil - this.now)) : -1 })) : undefined,
      },
    };
  }

  // Wysyłka snapshotów: rzadko zmieniające się części (przedmioty na ziemi, przerwy napadów, ekwipunek, garaż…)
  // idą tylko wtedy, gdy się zmieniły – klient trzyma poprzednią wartość. Po ponownym połączeniu – pełny stan.
  broadcastSnapshots() {
    const common = this.snapshotCommon();
    for (const q of this.players.values()) { // v67: te same próbki, z których klient rysuje ruch – do trafień w to, co widać
      const T = q.trail || (q.trail = []); T.push({ t: common.ts / 1000, x: q.x, y: q.y, z: q.z, yaw: q.yaw }); if (T.length > 12) T.shift();
    }
    for (const p of this.players.values()) {
      if (!p.connected || p.npc) continue;
      if (!this.ready(p.id)) { p._sent = null; continue; } // v88: łącze się zatkało – nie dokładamy; potem dostanie pełny stan
      const s = this.snapshotFor(p, common);
      cctv.feed(this, p, common, s);
      const sent = p._sent || (p._sent = { top: {}, me: {} });
      for (const k of DELTA_TOP) omitSame(s, k, sent.top);
      for (const k of DELTA_ME) omitSame(s.me, k, sent.me);
      this.send(p.id, s);
    }
  }

  // v67: gdzie pieszy q był narysowany u strzelającego w chwili t (null = tam, gdzie jest teraz)
  whereWas(q, t) {
    const T = q.trail; if (t == null || !T?.length) return q;
    let i = T.length - 1; while (i > 0 && T[i].t > t) i--;
    const a = T[i], b = T[i + 1]; if (!b) return a;
    const k = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t || 1)));
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, yaw: a.yaw + wrapAngle(b.yaw - a.yaw) * k };
  }

  publicSetup() {
    const c = this.cfg;
    return {
      gid: this.gid, endSlowSec: c.endSlowSec, half: c.half || null, crews: c.crews || 0, roundDurationSec: c.roundDurationSec, rainEverySec: c.rainEverySec, rainDurationSec: c.rainDurationSec, lootThreshold: c.lootThreshold, heistDurationSec: c.heistDurationSec,
      policeStartSec: holdSec(c), // v92
      cameraSpeedLimitKmh: c.cameraSpeedLimitKmh, allowMoneyTransfer: c.allowMoneyTransfer,
      cuffRange: c.cuffRange, taserStunSec: c.taserStunSec, policeSalary: c.policeSalary, policeSalaryIntervalSec: c.policeSalaryIntervalSec, cuffHpThreshold: c.cuffHpThreshold, bailShare: c.bailShare, bailMin: c.bailMin, bailOfThreshold: c.bailOfThreshold, jailUnlimited: c.jailUnlimited,
      arrestCashShare: c.arrestCashShare, killCashShare: c.killCashShare, safeRadius: c.safeRadius, npcRadius: c.npcRadius,
      missionReward: Math.round(c.lootThreshold * c.missionRewardShare), missionRewardShare: c.missionRewardShare, planeCrashShare: c.planeCrashShare, missionCooldownSec: c.missionCooldownSec, missionAlertShare: c.missionAlertShare,
      volcanoReward: Math.round(c.lootThreshold * c.volcanoRewardShare), volcanoDiscount: c.volcanoDiscount, tipSec: c.tipSec,
      rotexReward: Math.round(c.lootThreshold * c.rotexRewardShare), rotexSilentBonus: c.rotexSilentBonus, rotexUnpackSec: c.rotexUnpackSec, rotexCircleR: c.rotexCircleR, rotexCaptureSec: c.rotexCaptureSec, rotexCaptureReward: c.rotexCaptureReward, // v29
      lysyReward: Math.round(c.lootThreshold * c.lysyRewardShare), missionStopReward: c.missionStopReward, lysyHangSec: c.lysyHangSec, lysyTearSec: c.lysyTearSec, turfPay: c.turfPay, turfPaySec: c.turfPaySec, turfShieldSec: c.turfShieldSec, turfBonus: c.turfBonus,
      jewelerCrateValue: c.jewelerCrateValue, jewelerCrateHits: c.jewelerCrateHits, jewelerLaserDamage: c.jewelerLaserDamage, jewelerRestockSec: c.jewelerRestockSec, fallDeathHeight: c.fallDeathHeight,
      squadMax: c.squadMax, squadLoot: c.squadLoot, squadRadius: c.squadRadius, squadMissionRadius: c.squadMissionRadius, squadReturnSec: c.squadReturnSec, heistLoot: { shop: c.lootShop, pawn: c.lootPawn, fuel: c.lootFuel, store: c.lootStore }, // v74
      kombajnLockSec: c.kombajnLockSec, // v44
      breakoutSec: c.breakoutSec, breakoutRadius: c.breakoutRadius, lockpickFactor: c.lockpickFactor,
      players: [...this.players.values()].filter((p) => !p.npc).map((p) => ({ id: p.id, name: p.name, team: p.team, crew: p.crew ?? undefined })),
    };
  }
}

function r2(v) { return Math.round(v * 100) / 100; }

// Zasięg wysyłania pojazdów innym graczom (dalej i tak giną we mgle) i pola wysyłane tylko po zmianie.
export const VEHICLE_SEND_RANGE = 700;
// v50: miejsca zostają na swoich numerach (pusty fotel = null), bez pustych na końcu
const trimSeats = (o) => { let n = o.length; while (n && !o[n - 1]) n--; return o.slice(0, n); };
const DELTA_TOP = ['gi', 'cd', 'h', 'bo', 'vm', 'jw', 'rb', 'kb', 'bk'];
const DELTA_ME = ['garage', 'tune', 'own', 'inv', 'eb', 'ms', 'vm', 'bail', 'disc', 'mb', 'sq', 'dp'];
function omitSame(obj, k, last) {
  const j = JSON.stringify(obj[k]) ?? 'u';
  if (last[k] === j) { delete obj[k]; return; }
  last[k] = j;
  if (obj[k] === undefined) obj[k] = null; // zmiana na „brak” – null, żeby klient nie trzymał starej wartości
}

export function score(p) {
  return p.team === TEAMS.THIEVES
    ? Math.round(p.stolen / 100 + p.deposited / 200 + p.heistsDone * 20 + p.bailsPaid * 10 + (p.breakouts || 0) * 30 + (p.missions || 0) * 40)
    : Math.round(p.arrests * 150 + p.seized / 100 + p.downs * 10 + (p.elims || 0) * 50 + (p.stops || 0) * 60);
}

// v25: wyróżnienia po rundzie. Każde dostaje gracz z najwyższą wartością (> 0); remis – lepszy wynik punktowy
// (lista graczy jest już posortowana po punktach). team: null = obie drużyny.
// icon = nazwa pliku z client/img/icons (uiIcons.js)
export const AWARDS = [
  { id: 'loot',      icon: 'pieniadze', title: 'Król łupu',        team: TEAMS.THIEVES, key: 'stolen',    unit: 'money', desc: 'najwięcej ukradzionej gotówki' },
  { id: 'bank',      icon: 'pieniadze', title: 'Skarbnik',         team: TEAMS.THIEVES, key: 'deposited', unit: 'money', desc: 'najwięcej wpłat do sejfu' },
  { id: 'heists',    icon: 'zloto', title: 'Mistrz skoku',     team: TEAMS.THIEVES, key: 'heists',    unit: 'n',     desc: 'najwięcej udanych napadów' },
  { id: 'missions',  icon: 'paczka', title: 'Fachowiec',        team: TEAMS.THIEVES, key: 'missions',  unit: 'n',     desc: 'najwięcej wykonanych zleceń' },
  { id: 'breakouts', icon: 'klodka-otwarta', title: 'Wyzwoliciel',      team: TEAMS.THIEVES, key: 'breakouts', unit: 'n',     desc: 'najwięcej odbić z aresztu' },
  { id: 'arrests',   icon: 'klodka-zamknieta', title: 'Szeryf',           team: TEAMS.POLICE,  key: 'arrests',   unit: 'n',     desc: 'najwięcej zatrzymań' },
  { id: 'seized',    icon: 'pieniadze', title: 'Łowca nagród',     team: TEAMS.POLICE,  key: 'seized',    unit: 'money', desc: 'najwięcej przejętej gotówki' },
  { id: 'stops',     icon: 'alarm', title: 'Psuj zabawy',      team: TEAMS.POLICE,  key: 'stops',     unit: 'n',     desc: 'najwięcej udaremnionych misji' },
  { id: 'downs',     icon: 'cel', title: 'Snajper',          team: null,          key: 'downs',     unit: 'n',     desc: 'najwięcej powalonych przeciwników' },
  { id: 'tuning',    icon: 'klucz', title: 'Mechanik',         team: null,          key: 'tuneSpent', unit: 'money', desc: 'najwięcej wydane na tuning' },
];
export function awardsFor(players, bothRoles = false) { // bothRoles (v47): każdy grał w obu rolach
  const out = [];
  for (const a of AWARDS) {
    let best = null;
    for (const q of players) if ((bothRoles || !a.team || q.team === a.team) && (q[a.key] || 0) > 0 && (!best || q[a.key] > best[a.key])) best = q;
    if (best) out.push({ id: a.id, icon: a.icon, title: a.title, desc: a.desc, unit: a.unit, pid: best.id, name: best.name, team: bothRoles ? a.team : best.team, value: best[a.key] });
  }
  return out;
}
