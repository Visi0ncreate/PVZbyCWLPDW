// Symulacja NPC (przechodnie i cywilne auta) – liczona NA SERWERZE, więc każdy gracz widzi
// tych samych ludzi i te same auta w tych samych miejscach. Klient tylko je rysuje
// (wygładza ruch między snapshotami) i zgłasza potrącenia / zderzenia swojego pojazdu.
//  • przechodnie chodzą po chodnikach wokół kwartałów, uciekają po strzałach, przewracają się potrąceni,
//  • cywilne auta jeżdżą szosami i ulicami miast prawym pasem, stają na czerwonym, ustępują pierwszeństwa,
//    hamują przed ludźmi, a stojące auta omijają (v64, shared/overtake.js), chyba że same zaraz muszą stanąć – wtedy stają za nimi (v69), autobusy zatrzymują się na przystankach. Po zderzeniu stają
//    (światła awaryjne), a mocno rozbite wybuchają i po chwili pojawiają się gdzie indziej. Autobusy się nie psują (v57).
//    Graf dróg, światła i tory jazdy: shared/traffic.js.
import { insetPoly } from './townPlan.js';
import { wrapAngle, boxHit, raySphere, rayCapsuleY } from './geom.js';
import { resolveCircle, heightAt, DEEP_WATER } from './map.js';
import { fromCar, toCar } from './bail.js';
import { plan, slide, leadBefore } from './overtake.js';
import { DRIVER_SEC, JACK_HOLD, JACK_MEMORY, JACK_OPEN } from './carjack.js';
import { trafficOf, laneOf, laneExits, turnOf, turnPose, roundBlocks, civType, signalState, isLink } from './traffic.js';

export const NPC_PED_RANGE = 190;   // przechodnie wysyłani graczowi w tym promieniu (m)
export const NPC_CAR_RANGE = 500;   // auta NPC w tym promieniu
export const NPC_NEAR = 250;        // dalsze auta NPC idą co drugi snapshot (mniej danych, różnicy nie widać)
export const CIV_CAR_MASS = 1.1;
export const civMass = (type) => type.bus ? 5 : CIV_CAR_MASS * Math.max(0.8, type.len * type.wid / 7.6); // v66: większe auta trudniej przepchnąć
export const PED = { STAND: 0, WALK: 1, RUN: 2, DOWN: 3, WAVE: 4, OUT: 5 }; // OUT – kierowca wysiada z ukradzionego auta (carjack.js)
// v70: leżący przechodzień: stan w snapshocie niesie też, w którą stronę upadł (względem przodu, co 22,5°), czy od kuli i czy potrąciło go auto
export const packPed = (p) => p.st === PED.DOWN ? PED.DOWN | (Math.round(wrapAngle((p.fallDir || 0) - p.yaw) / (Math.PI / 8)) & 15) << 3 | (p.fallShot ? 128 : 0) | (p.fallCar ? 256 : 0) : p.st === PED.OUT ? PED.OUT | p.out.vid << 3 : p.st;
export const unpackPed = (v) => (v & 7) === PED.OUT ? { st: PED.OUT, vid: v >> 3, dir: 0, shot: false, car: false } : ({ st: v & 7, dir: wrapAngle(((v >> 3) & 15) * Math.PI / 8), shot: !!(v & 128), car: !!(v & 256) });
export const PED_RISE = 1.25;      // tyle trwa podnoszenie się z ziemi (s) – dopiero potem ucieka
const PED_BODY = 20;               // tyle leży zastrzelony, potem ktoś inny pojawia się gdzie indziej
// Czy promień trafia przechodnia: stojącego (kapsuła jak u gracza) albo leżącego (nogi → głowa). fall – kierunek upadku w świecie. Zwraca t albo −1.
export function rayPed(x, y, z, down, fall, ox, oy, oz, dx, dy, dz) {
  if (!down) return rayCapsuleY(ox, oy, oz, dx, dy, dz, x, y + 0.45, y + 1.3, z, 0.45);
  let best = -1; const s = Math.sin(fall), c = Math.cos(fall);
  for (let k = 0; k < 4; k++) { const d = -0.35 + k * 0.5, t = raySphere(ox, oy, oz, dx, dy, dz, x + s * d, y + 0.2, z + c * d, 0.36); if (t >= 0 && (best < 0 || t < best)) best = t; }
  return best;
}

function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// czy coś stoi tuż za autem (przed cofaniem)
const behind = (c, o, fx, fz) => { const rx = o.x - c.x, rz = o.z - c.z, a = rx * fx + rz * fz; return a < 0 && a > -(c.half + o.hl + 2) && Math.abs(rx * fz - rz * fx) < 2.2; };

// v70: na łuku (rondo, zjazd na ten sam pas) dwa auta potrafią widzieć się nawzajem „przed sobą” i oba czekają bez końca.
// Pierwsze jedzie to, które jest dalej z przodu: czy c ma pierwszeństwo przed o?
function goesFirst(c, o) {
  if (!c.turn && !o.turn) return false;
  const rx = o.x - c.x, rz = o.z - c.z; if (rx * rx + rz * rz > 144 || Math.cos(o.yaw - c.yaw) < 0.25) return false;
  const his = rx * Math.sin(c.yaw) + rz * Math.cos(c.yaw), mine = -(rx * Math.sin(o.yaw) + rz * Math.cos(o.yaw)); // o ile metrów jedno jest przed drugim
  return Math.abs(mine - his) > 0.01 ? mine > his : c.i < o.i;
}
const HOLD_WAIT = 6; // po tylu sekundach stania przed skrzyżowaniem auto oddaje je innym

export class NpcSim {
  constructor(map, { pedestrians = 70, cars = 18, seed } = {}) {
    this.map = map;
    this.rand = mulberry((seed ?? map.seed) * 7 + 3);
    this.peds = []; this.cars = []; this.walks = new Map();
    this.initPeds(pedestrians);
    this.initCars(cars);
  }

  // ------------------------------------------------------------ przechodnie
  initPeds(n) {
    const S = this.map.sidewalks;
    if (!S.length) return;
    for (let i = 0; i < n; i++) {
      const { rect, per } = this.pedRect();
      const p = { i, rect, per, d: this.rand() * per, dir: this.rand() < 0.5 ? 1 : -1, speed: 1.15 + this.rand() * 0.5,
        pauseUntil: 0, fleeUntil: 0, fallUntil: 0, waveUntil: 0, ox: 0, oz: 0, kvx: 0, kvz: 0, x: 0, z: 0, yaw: 0, st: PED.WALK, sp: 0 };
      const [x, z] = this.pedPos(p); p.x = x; p.z = z;
      this.peds.push(p);
    }
  }
  pedRect() { // v90: trasa wzdłuż krawężnika kwartału o dowolnym kształcie
    const S = this.map.sidewalks, s = S[Math.floor(this.rand() * S.length)];
    let rect = this.walks.get(s);
    if (!rect) {
      const P = insetPoly(s.poly, 1.4), cum = [0]; P.forEach((a, i) => { const b = P[(i + 1) % P.length]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); });
      this.walks.set(s, rect = { P, cum, y: s.y + 0.17 });
    }
    return { rect, per: rect.cum[rect.cum.length - 1] };
  }
  // v70: zastrzelony znika, a na innym chodniku, z dala od graczy, pojawia się następny przechodzień
  replacePed(p, viewers) {
    let best = -1, at = null;
    for (let k = 0; k < 10 && best < 120; k++) {
      const q = { ...this.pedRect() }; q.d = this.rand() * q.per; const [x, z] = this.pedPos(q);
      const far = Math.min(1e4, ...viewers.map((v) => Math.hypot(v.x - x, v.z - z))); if (far > best) { best = far; at = q; }
    }
    Object.assign(p, at, { out: null, deadUntil: 0, fallUntil: 0, riseUntil: 0, fleeUntil: 0, pauseUntil: 0, ox: 0, oz: 0, kvx: 0, kvz: 0 });
  }
  pedPos(p) {
    const { P, cum } = p.rect, d = ((p.d % p.per) + p.per) % p.per; let i = 0; while (i < P.length - 1 && cum[i + 1] <= d) i++;
    const a = P[i], b = P[(i + 1) % P.length], L = cum[i + 1] - cum[i] || 1, dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, k = d - cum[i];
    return [a[0] + dx * k, a[1] + dz * k, dx, dz];
  }

  // strzał / wybuch w pobliżu: przechodnie uciekają
  panic(x, z, radius, now) {
    for (const p of this.peds) {
      if (p.out || Math.hypot(p.x - x, p.z - z) > radius || p.fallUntil > now) continue;
      p.fleeUntil = now + 7 + this.rand() * 4;
      const [, , dx, dz] = this.pedPos(p);
      p.dir = dx * (p.x - x) + dz * (p.z - z) >= 0 ? 1 : -1;
    }
  }

  // potrącenie przez pojazd (vx, vz = prędkość pojazdu). Zwraca true, gdy przechodzień upadł.
  hitPed(i, vx, vz, now) {
    const p = this.peds[i];
    if (!p || p.deadUntil || p.fallUntil > now) return false;
    this.topple(p, vx, vz, { car: true });
    const sp = Math.hypot(vx, vz);
    const k = Math.min(1, 10 / Math.max(1, sp)) * 0.75; // odrzut max ok. 7,5 m/s
    p.kvx = vx * k; p.kvz = vz * k;
    p.fallUntil = now + 4 + this.rand() * 2; p.riseUntil = p.fallUntil + PED_RISE;
    p.fleeUntil = now + 14;
    return true;
  }
  topple(p, dx, dz, { shot = false, car = false } = {}) { p.fallDir = Math.atan2(dx, dz); p.fallShot = shot; p.fallCar = car; }

  // v70: strzał albo cios (dx, dz – kierunek). kill – kula: już nie wstaje; inaczej leży sec sekund, wstaje i ucieka.
  // Zwraca 'kill', 'down' albo null, gdy nic się nie zmieniło (leżącego nie powala się drugi raz, kula go dobija).
  strikePed(i, dx, dz, now, { kill = false, sec = 9 } = {}) {
    const p = this.peds[i]; if (!p || p.deadUntil) return null;
    const lying = p.fallUntil > now; if (lying && !kill) return null;
    if (!lying) { const l = Math.hypot(dx, dz) || 1, k = kill ? 0.9 : 1.4; this.topple(p, dx, dz, { shot: kill }); p.kvx = dx / l * k; p.kvz = dz / l * k; }
    if (kill) p.deadUntil = p.fallUntil = now + PED_BODY; else { p.fallUntil = now + sec; p.riseUntil = p.fallUntil + PED_RISE; p.fleeUntil = p.riseUntil + 9; }
    return kill ? 'kill' : 'down';
  }

  // ------------------------------------------------------------ kradzież auta (carjack.js)
  // Cios w maskę: auto staje na chwilę. Zwraca, który to cios z rzędu.
  strikeCar(i, now) {
    const c = this.cars[i]; c.jack = (now - (c.jackAt ?? -99) > JACK_MEMORY ? 0 : c.jack) + 1; c.jackAt = now;
    c.waitUntil = Math.max(c.waitUntil, now + JACK_HOLD); c.speed = 0; return c.jack;
  }
  // Auto przejmuje gracz: znika z ruchu, a po chwili wraca do niego w innym miejscu.
  takeCar(i, now) { const c = this.cars[i]; this.release(c); c.wreckUntil = now + 20; c.jack = 0; c.jackAt = -99; }
  // Kierowca wysiada z pojazdu v (id, x, z, yaw; size – pół szerokości i długości) w miejscu at. Zostaje nim przechodzień, którego nikt teraz nie widzi.
  dropDriver(v, size, at, now, viewers) {
    let p = null, far = -1;
    for (const q of this.peds) { if (q.out || q.deadUntil) continue; const d = Math.min(1e4, ...viewers.map((w) => Math.hypot(w.x - q.x, w.z - q.z))); if (d > far) { far = d; p = q; } }
    if (!p) return null;
    const side = Math.sign(toCar(v, at.x, at.z).l) || 1;
    Object.assign(p, { x: at.x, z: at.z, vx: 0, vz: 0, ox: 0, oz: 0, kvx: 0, kvz: 0, fallUntil: 0, riseUntil: 0, fleeUntil: 0, pauseUntil: 0, waveUntil: 0, sp: 0, st: PED.OUT,
      yaw: v.yaw + side * Math.PI / 2, rect: { y: heightAt(this.map, at.x, at.z) }, out: { vid: v.id, openAt: now + JACK_OPEN, endAt: now + DRIVER_SEC, path: this.toRoadside(v, size, side), stuck: 0, cx: v.x, cz: v.z } });
    return p;
  }
  // Droga na pobocze (w mieście: chodnik): najbliższe wolne miejsce poza jezdnią, najpierw po prawej stronie auta. Na drugą stronę obchodzi się auto od tyłu, bo z przodu stoi złodziej.
  toRoadside(v, size, side) {
    const y = heightAt(this.map, v.x, v.z), roads = this.map.grid.roads;
    const paved = (x, z) => (roads.get(this.map._cellKey(x, z)) || []).some((r) => { const dx = r.bx - r.ax, dz = r.bz - r.az, t = Math.max(0, Math.min(1, ((x - r.ax) * dx + (z - r.az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - r.ax - dx * t, z - r.az - dz * t) < r.w / 2 + 0.7; });
    for (let d = size.hw + 1; d < 22; d += 0.5) for (const s of [-1, 1]) for (const f of [0, -4, 4, -8]) {
      const w = fromCar(v, s * d, f), h = heightAt(this.map, w.x, w.z);
      if (paved(w.x, w.z) || h < DEEP_WATER + 0.5 || Math.abs(h - y) > 2.5 || resolveCircle(this.map, w.x, w.z, 0.6, h + 0.5).hit) continue;
      const back = -size.hl - 0.9, cl = size.hw + 0.8;
      return s === side ? [w] : [fromCar(v, side * cl, back), fromCar(v, s * cl, back), w];
    }
    return [];
  }
  stepDriver(p, dt, now) {
    const o = p.out, x0 = p.x, z0 = p.z, lying = p.fallUntil > now || p.riseUntil > now; let speed = 0;
    if (p.kvx || p.kvz) { p.x += p.kvx * dt; p.z += p.kvz * dt; const f = Math.exp(-dt * 3); p.kvx *= f; p.kvz *= f; if (Math.abs(p.kvx) + Math.abs(p.kvz) < 0.05) p.kvx = p.kvz = 0; }
    if (!lying && now >= o.openAt) {
      const t = o.path[0], dx = (t ? t.x : o.cx) - p.x, dz = (t ? t.z : o.cz) - p.z, d = Math.hypot(dx, dz);
      if (d > 0.05) p.yaw += wrapAngle(Math.atan2(dx, dz) - p.yaw) * Math.min(1, dt * 8); // na poboczu odwraca się w stronę, gdzie stało auto
      if (t && d < 0.35) o.path.shift();
      else if (t) { speed = 1.7; p.x += dx / d * Math.min(d, speed * dt); p.z += dz / d * Math.min(d, speed * dt); }
    }
    const h = heightAt(this.map, p.x, p.z), r = resolveCircle(this.map, p.x, p.z, 0.35, h + 0.5); p.x = r.x; p.z = r.z; p.rect.y = heightAt(this.map, p.x, p.z);
    p.vx = (p.x - x0) / dt || 0; p.vz = (p.z - z0) / dt || 0;
    o.stuck = speed && Math.hypot(p.vx, p.vz) < 0.4 ? o.stuck + dt : 0; if (o.stuck > 2) { o.stuck = 0; o.path.shift(); } // coś zagradza drogę
    p.sp = speed; p.st = p.fallUntil > now || p.deadUntil ? PED.DOWN : now < o.openAt ? PED.OUT : speed ? PED.WALK : PED.STAND;
  }

  // ------------------------------------------------------------ ruch uliczny
  initCars(n) {
    const t = this.traffic = trafficOf(this.map);
    if (!t.edges.length) return;
    this.holds = new Map(); // skrzyżowanie -> Map(auto, które na nie wjechało -> { arm, group, left, turn })
    // co drugie auto zaczyna w mieście (częściej w centrum), reszta na szosach
    this.pools = [true, false].map((street) => { const out = []; for (const e of t.edges) if (e.street === street && !isLink(e)) for (let k = 0; k < Math.max(1, Math.round(e.weight * (street ? 1 : e.len / 60))); k++) out.push(e); return out; });
    for (let i = 0; i < n; i++) {
      const type = civType(i);
      const c = { i, type, half: type.len / 2, lane: null, next: null, via: [], noHold: 0, holdIdle: 0, idle: 0, turn: null, s: 0, style: 0.85 + this.rand() * 0.3, speed: 0, x: 0, z: 0, yaw: 0,
        waitUntil: 0, hitUntil: 0, hp: 100, wreckUntil: 0, ox: 0, oz: 0, kvx: 0, kvz: 0, spin: 0, dyaw: 0, stuck: 0, hold: null, stopUntil: 0, stopDone: -1,
        lat: 0, latT: 0, latYaw: 0 }; // v64: zjazd w bok przy omijaniu
      this.spawnCar(c, []); this.cars.push(c);
    }
  }
  // Nowe miejsce na drodze: z dala od innych aut i (jeśli się da) poza widokiem graczy.
  spawnCar(c, viewers) {
    this.release(c);
    const pool = this.pools[c.i % 5 < 3 ? 0 : 1].length ? this.pools[c.i % 5 < 3 ? 0 : 1] : this.traffic.edges;
    for (let k = 0; k < 30; k++) {
      const e = pool[Math.floor(this.rand() * pool.length)], l = laneOf(this.traffic, e, this.rand() < 0.5);
      const s = Math.min(this.rand() * l.len, Math.max(0, l.stopS - c.half - 1)), x = l.x0 + l.dx * s, z = l.z0 + l.dz * s;
      c.lane = l; c.s = s; c.x = x; c.z = z;
      if (this.cars.every((o) => o === c || Math.hypot(o.x - x, o.z - z) > 14) && (k > 20 || viewers.every((v) => Math.hypot(v.x - x, v.z - z) > 160))) break;
    }
    c.turn = null; c.speed = Math.min(8, c.lane.limit); c.yaw = c.lane.yaw; c.stuck = c.idle = 0; c.stopUntil = 0; c.stopDone = -1;
    c.ox = c.oz = c.kvx = c.kvz = c.spin = c.dyaw = c.lat = c.latT = c.latYaw = 0; this.chooseNext(c);
  }
  chooseNext(c) { // via – dalsze pasy, gdy następny to łącznik między skrzyżowaniami: trasę przez oba trzeba znać przed wjazdem
    c.next = this.pickExit(c.lane); c.via = [];
    for (let l = c.next; l.link && c.via.length < 4;) c.via.push(l = this.pickExit(l));
  }
  pickExit(lane) {
    const ex = laneExits(this.traffic, lane);
    if (!ex.length) return laneOf(this.traffic, lane.e, !lane.fwd); // koniec drogi – zawraca
    const w = ex.map((l) => l.e.weight * (l.dx * lane.dx + l.dz * lane.dz > 0.7 ? 2 : 1)); let r = this.rand() * w.reduce((a, b) => a + b, 0), k = 0;
    while (k < ex.length - 1 && (r -= w[k]) > 0) k++;
    return ex[k];
  }
  // Zajmuje skrzyżowanie na końcu pasa, a przy łącznikach także następne; hold – pierwsze z nich.
  take(c) {
    this.release(c); c.hold = c.lane.to; let from = c.lane;
    for (const l of [c.next, ...c.via]) {
      const turn = turnOf(from, l); if (!this.holds.has(from.to)) this.holds.set(from.to, new Map());
      this.holds.get(from.to).set(c, { arm: from.arm, group: from.arm.group, left: turn.left, turn }); from = l;
    }
  }
  holding(c, node) { return !!this.holds.get(node)?.has(c); }
  release(c) { if (!c.hold) return; for (const [n, h] of this.holds) if (h.delete(c) && !h.size) this.holds.delete(n); c.hold = null; }
  // Czy auto może wjechać na skrzyżowanie (na końcu swojego pasa)? time – czas rundy (faza świateł).
  mayEnter(c, node, dist, time) {
    if (node.sig) {
      const st = signalState(node.sig.off, c.lane.arm.group, time);
      if (st === 'r' || st === 'ry') return false;
      if (st === 'y' && c.speed * c.speed / 9 < dist) return false; // żółte: staje, jeśli zdąży wyhamować
    }
    let from = c.lane; // v70: przez łącznik wjeżdża tylko wtedy, gdy wolne są oba skrzyżowania – inaczej dwa auta stają na nim naprzeciw siebie na zawsze
    for (const l of [c.next, ...c.via]) { if (!this.clear(c, from, l)) return false; from = l; }
    return true;
  }
  // v70: o wjeździe decyduje pierwsze auto w kolejce. Dawniej skrzyżowanie zajmowało też auto stojące za nim i samo je blokowało.
  first(c) { return !this.cars.some((o) => o !== c && o.lane === c.lane && !o.turn && o.s > c.s && !this.holding(o, c.lane.to) && !(o.wreckUntil > this._now) && !(o.waitUntil > this._now)); }
  // Czy skrzyżowanie na końcu pasa L jest wolne dla auta, które skręca na pas next?
  clear(c, L, next) {
    const node = L.to, g = L.arm.group, turn = turnOf(L, next);
    // auta już na skrzyżowaniu: wolno razem z jadącymi z tego samego kierunku albo z naprzeciwka, gdy nikt nie skręca w lewo
    for (const [o, q] of this.holds.get(node) || []) {
      if (o === c || q.arm === L.arm) continue;
      if (node.round ? roundBlocks(node.round, o, q.turn, turn) : q.group !== g || q.left || turn.left) return false;
    }
    for (const o of this.cars) { // za skrzyżowaniem korek – nie blokujemy środka
      if (o === c || o.wreckUntil > this._now) continue;
      if (o.lane === next && !o.turn && o.speed < 1 && o.s < o.half + c.type.len + 2) return false;
      if (o.turn || o.lane.to !== node || o.lane.arm === L.arm || o.hold) continue;
      const d = o.lane.len - o.s; // ustąp pierwszeństwa: nadjeżdżający drogą główną / z naprzeciwka przy skręcie w lewo
      if (o.speed > 2 && d < 26 && (node.prio && g === 1 && o.lane.arm.group === 0 || turn.left && o.lane.arm.group === g && !(g === 1 && node.prio && o.i > c.i))) return false;
    }
    return true;
  }

  // Zderzenie z pojazdem gracza: auto NPC zostaje odepchnięte i staje (awaryjne).
  // Zwraca { wrecked } – true, gdy auto właśnie wybuchło.
  // shove (v66) = { dv, w }: o ile m/s i rad/s zmieniło się auto według fizyki zderzenia; bez tego – z siły uderzenia.
  hitCar(i, vx, vz, impact, now, shove = null) {
    const c = this.cars[i];
    if (!c || c.wreckUntil > now) return null;
    if (shove && c.speed > 0) { c.kvx += Math.sin(c.yaw) * c.speed; c.kvz += Math.cos(c.yaw) * c.speed; } // rozpędzone auto dalej się toczy
    const sp = Math.hypot(vx, vz) || 1, push = shove ? shove.dv : Math.min(impact, 25) * 0.6;
    c.kvx += (vx / sp) * push; c.kvz += (vz / sp) * push;
    c.spin = Math.max(-4, Math.min(4, c.spin + (shove ? shove.w : (this.rand() - 0.5) * Math.min(impact, 25) * 0.12)));
    c.speed = 0; c.waitUntil = now + (impact < 8 ? 0.6 : 2); // v64: po stłuczce nie stoi, tylko zaraz omija
    if (c.type.bus) return { wrecked: false }; // v57: autobus się nie psuje – staje na chwilę i jedzie dalej
    c.hitUntil = now + 8;
    c.hp -= Math.max(0, impact - 3) * 4.5;
    if (c.hp <= 0) { c.wreckUntil = now + 25; c.hp = 0; return { wrecked: true, x: c.x, z: c.z }; }
    return { wrecked: false };
  }

  // v66: pchnięte auto nie przelatuje przez ściany, a auto NPC stojące na drodze dostaje część pędu.
  shoved(c, dt) {
    const x = c.x + c.kvx * dt, z = c.z + c.kvz * dt, r = resolveCircle(this.map, x, z, 1, heightAt(this.map, c.x, c.z) + 0.5);
    if (r.hit) { const vn = c.kvx * r.nx + c.kvz * r.nz; if (vn < 0) { c.kvx -= 1.2 * vn * r.nx; c.kvz -= 1.2 * vn * r.nz; } c.ox += r.x - x; c.oz += r.z - z; }
    if (Math.hypot(c.kvx, c.kvz) < 1.5) return;
    const me = { x: c.x, z: c.z, yaw: c.yaw, hw: c.type.wid / 2, hl: c.half };
    for (const o of this.cars) {
      if (o === c || o.wreckUntil > this._now || Math.abs(o.x - c.x) > 10 || Math.abs(o.z - c.z) > 10) continue;
      const h = boxHit(me, { x: o.x, z: o.z, yaw: o.yaw, hw: o.type.wid / 2, hl: o.half }); if (!h) continue;
      const m = civMass(c.type), om = civMass(o.type), vn = (c.kvx - o.kvx) * h.nx + (c.kvz - o.kvz) * h.nz; if (vn >= -0.5) continue;
      const j = -1.2 * vn / (1 / m + 1 / om); c.kvx += j * h.nx / m; c.kvz += j * h.nz / m;
      this.hitCar(o.i, -h.nx, -h.nz, -vn, this._now, { dv: j / om, w: (h.nx * Math.cos(o.yaw) - h.nz * Math.sin(o.yaw)) * -vn * 0.05 });
    }
  }

  // obstacles: [{x, z, r}] – piesi gracze (auta NPC przed nimi hamują); pojazdy graczy mają też car: true, yaw, v, hl, hw
  // (kierunek, prędkość, połowa długości i szerokości): stojące auto NPC omijają, za jadącym zwalniają;
  // time – czas rundy (światła), viewers – gracze (auta nie pojawiają się tuż przy nich)
  step(dt, now, obstacles = [], { time = now, viewers = [] } = {}) {
    this._now = now;
    // --- przechodnie
    for (const p of this.peds) {
      let speed = 0;
      // ciało nie znika graczom sprzed nosa (najwyżej 25 s dłużej)
      if (p.deadUntil && now > p.deadUntil && (now > p.deadUntil + 25 || viewers.every((v) => Math.hypot(v.x - p.x, v.z - p.z) > 45))) this.replacePed(p, viewers);
      if (p.out && !p.deadUntil) { if (now >= p.out.endAt) this.replacePed(p, viewers); else { this.stepDriver(p, dt, now); continue; } } else if (p.out) { p.st = PED.DOWN; p.vx = p.vz = 0; continue; }
      const down = p.fallUntil > now || !!p.deadUntil, rise = !down && p.riseUntil > now;
      if (down || rise) speed = 0;
      else if (p.fleeUntil > now) speed = 4.6;
      else if (p.pauseUntil > now) speed = 0;
      else {
        speed = p.speed;
        if (this.rand() < dt * 0.025) { p.pauseUntil = now + 2 + this.rand() * 5; p.waveUntil = this.rand() < 0.25 ? p.pauseUntil : 0; }
        if (this.rand() < dt * 0.01) p.dir = -p.dir;
      }
      p.d += speed * p.dir * dt;
      const [x, z, dx, dz] = this.pedPos(p);
      // odrzut po potrąceniu (przesunięcie względem chodnika, wraca do zera po wstaniu)
      if (p.kvx || p.kvz) {
        p.ox += p.kvx * dt; p.oz += p.kvz * dt;
        const f = Math.exp(-dt * 3); p.kvx *= f; p.kvz *= f;
        if (Math.abs(p.kvx) + Math.abs(p.kvz) < 0.05) { p.kvx = 0; p.kvz = 0; }
      }
      if (!down && !rise && (p.ox || p.oz)) { const f = Math.exp(-dt * 1.5); p.ox *= f; p.oz *= f; if (Math.abs(p.ox) + Math.abs(p.oz) < 0.02) { p.ox = 0; p.oz = 0; } }
      const px = p.x, pz = p.z; p.x = x + p.ox; p.z = z + p.oz; p.vx = (p.x - px) / dt || 0; p.vz = (p.z - pz) / dt || 0; if (Math.hypot(p.vx, p.vz) > 15) p.vx = p.vz = 0;
      if (!down && !rise) { const tyaw = Math.atan2(dx * p.dir, dz * p.dir); p.yaw += wrapAngle(tyaw - p.yaw) * Math.min(1, dt * 8); }
      p.sp = speed;
      p.st = down ? PED.DOWN : rise ? PED.STAND : speed > 3 ? PED.RUN : speed > 0 ? PED.WALK : p.waveUntil > now ? PED.WAVE : PED.STAND;
    }
    // --- auta
    const cars = obstacles.filter((o) => o.car).map((o) => ({ ...o, v: Math.abs(o.v), yaw: o.v < 0 ? o.yaw + Math.PI : o.yaw, still: Math.abs(o.v) < 2.5 })), people = obstacles.filter((o) => !o.car).concat(this.peds.filter((p) => p.out).map((p) => ({ x: p.x, z: p.z, r: 0.5 })));
    for (const o of this.cars) if (!(o.wreckUntil > now)) { // omijać wolno tylko auta, które stoją po stłuczce albo na przystanku – kolejki na światłach nie
      cars.push({ x: o.x, z: o.z, yaw: o.yaw, v: Math.max(0, o.speed), hl: o.half, hw: o.type.wid / 2, npc: o, still: o.speed < 0.5 && (o.waitUntil > now || o.stopUntil > 0 || o.stuck > 4 && !o.queue) });
    }
    for (const c of this.cars) {
      if (c.wreckUntil > now) { this.release(c); continue; }
      if (c.wreckUntil) { c.wreckUntil = 0; c.hp = 100; this.spawnCar(c, viewers); } // wrak znika, auto pojawia się w innym miejscu
      if ((c.stuck > 40 || c.idle > 75) && viewers.every((v) => Math.hypot(v.x - c.x, v.z - c.z) > 130)) this.spawnCar(c, viewers); // utknęło za czyimś autem
      const near = cars.filter((o) => o.npc !== c && !(o.npc && !o.still && goesFirst(c, o.npc)) && Math.abs(o.x - c.x) < 95 && Math.abs(o.z - c.z) < 95);
      let behindLead = false; // v69: przed nami stoi auto, a my też zaraz musimy stanąć
      const L = c.lane, fx = Math.sin(c.yaw - c.dyaw - c.latYaw), fz = Math.cos(c.yaw - c.dyaw - c.latYaw);
      let v = L.limit * c.style * (c.type.slow || 1) * (c.hp < 50 ? 0.6 : 1), held = false;
      const stopIn = (d) => { v = Math.min(v, d <= 0.15 ? 0 : Math.sqrt(9 * d)); }; // hamowanie 4,5 m/s² tak, żeby stanąć za d metrów
      if (c.waitUntil > now) v = 0;
      if (c.turn) v = Math.min(v, c.turn.v);
      else {
        const tn = turnOf(L, c.next), end = L.len - c.s; v = Math.min(v, Math.sqrt(tn.v * tn.v + 6 * end));
        const node = L.to, d = L.stopS - c.half - 0.4 - c.s; // do linii zatrzymania
        const lead = node.arms.length >= 3 && !this.holding(c, node) && d < 50 && leadBefore(c, near, d + c.half); // stoi ktoś między nami a linią: o wjeździe decydujemy wcześniej
        if (node.arms.length >= 3 && !this.holding(c, node) && (lead || d < c.speed * c.speed / 9 + 9)) {
          if (!(c.noHold > now) && this.first(c) && this.mayEnter(c, node, Math.max(0, d), time)) {
            this.take(c);
          } else { stopIn(d); held = true; behindLead = lead; }
        }
        if (c.type.bus) L.stops.forEach((s, k) => { // przystanek: postój 5 s
          const dd = s - c.s; if (c.stopDone === k || dd < -2) return;
          const lead = dd < 30 && leadBefore(c, near, dd + c.half); behindLead ||= lead; // przystanek zajęty: postój za stojącym autem
          if ((c.stopUntil || dd < 0.6 || lead && dd < 25) && c.speed < 0.7) { if (!c.stopUntil) c.stopUntil = now + 5; if (now >= c.stopUntil) { c.stopUntil = 0; c.stopDone = k; return; } }
          stopIn(c.stopUntil ? 0 : dd); held = true;
        });
      }
      const look = Math.max(9, c.speed * c.speed / 9 + 5) + c.half;
      let jam = false;
      for (const o of people) {
        const rx = o.x - c.x, rz = o.z - c.z; if (Math.abs(rx) > 60 || Math.abs(rz) > 60) continue;
        const ahead = rx * fx + rz * fz, side = Math.abs(rx * fz - rz * fx), r = o.r || 0;
        if (ahead > 0 && ahead < look + r && side < 1.2 + r * 0.7) { stopIn(ahead - c.half - r - 1.5); jam = true; }
      }
      const pass = plan(c, near, behindLead);
      let queue = held || pass.wait; if (pass.wait || pass.back) jam = true; v = Math.min(v, pass.v);
      for (const q of cars) { // jadące przed nami (także auto gracza) – trzymamy odstęp
        const o = q.npc || q; if (o === c || q.still) continue;
        const rx = o.x - c.x, rz = o.z - c.z; if (Math.abs(rx) > 60 || Math.abs(rz) > 60) continue;
        const ahead = rx * fx + rz * fz, side = Math.abs(rx * fz - rz * fx);
        if (ahead <= 0 || ahead > look + q.hl || side > 2.1) continue;
        const same = Math.cos(q.yaw - c.yaw); if (q.npc && same < 0.25) continue; // NPC z naprzeciwka i z poprzecznej: pierwszeństwo i światła; auto gracza liczy się zawsze
        if (q.npc && goesFirst(c, o)) continue;
        const gap = ahead - c.half - q.hl - 2; v = Math.min(v, gap <= 0.2 ? 0 : Math.sqrt((q.v * Math.max(0, same)) ** 2 + 9 * gap)); jam = true; if (q.npc?.queue) queue = true;
      }
      if (pass.back && c.waitUntil <= now && !c.turn && c.s > 1 && !cars.some((o) => o.npc !== c && behind(c, o, fx, fz))) v = -1.6; // za ciasno, żeby wykręcić – cofa kawałek
      c.queue = queue; // stoi w kolejce (światła, pierwszeństwo, czekanie na wolny pas) – takich aut się nie omija
      c.stuck = c.speed < 0.3 && jam && !held && c.waitUntil <= now ? c.stuck + dt : 0;
      c.idle = Math.abs(c.speed) < 0.3 ? c.idle + dt : 0; // stoi, bez względu na powód (czerwone trwa najwyżej kilkanaście sekund)
      const waits = c.hold && !c.turn && !L.link && this.holding(c, L.to); // v70: ma wjazd, ale coś je zatrzymało (człowiek, auto gracza)
      c.holdIdle = waits && c.speed < 0.3 ? c.holdIdle + dt : 0;
      if (c.holdIdle > HOLD_WAIT) { this.release(c); c.holdIdle = 0; c.noHold = now + 4; }
      c.speed = Math.max(Math.min(0, v), c.speed + Math.max(-12 * dt, Math.min(3.2 * dt, v - c.speed)));
      c.s += c.speed * dt;
      if (!c.turn && c.s >= L.len) { c.s -= L.len; c.turn = turnOf(L, c.next); }
      if (c.turn && c.s >= c.turn.len) { c.s -= c.turn.len; c.turn = null; c.lane = c.next; c.stopDone = -1; c.stopUntil = 0; if (c.via.length) c.next = c.via.shift(); else this.chooseNext(c); }
      if (c.hold && !c.turn && !c.lane.link && c.s > c.half && this.holding(c, c.lane.from)) this.release(c);
      const ly = slide(c, dt); c.latYaw += (ly - c.latYaw) * Math.min(1, dt * 5);
      const pose = c.turn ? turnPose(c.turn, c.s) : { x: c.lane.x0 + c.lane.dx * c.s, z: c.lane.z0 + c.lane.dz * c.s, yaw: c.lane.yaw };
      // odepchnięcie po zderzeniu: przesunięcie i obrót, które powoli wracają do pasa w czasie jazdy
      if (c.kvx || c.kvz || c.spin) {
        if (c.kvx || c.kvz) this.shoved(c, dt);
        c.ox += c.kvx * dt; c.oz += c.kvz * dt; c.dyaw += c.spin * dt;
        const f = Math.exp(-dt * 2.5); c.kvx *= f; c.kvz *= f; c.spin *= f;
        if (Math.abs(c.kvx) + Math.abs(c.kvz) + Math.abs(c.spin) < 0.03) { c.kvx = c.kvz = c.spin = 0; }
      }
      if (c.speed > 1 && (c.ox || c.oz || c.dyaw)) { const f = Math.exp(-dt * 0.6); c.ox *= f; c.oz *= f; c.dyaw *= f; }
      c.x = pose.x + c.ox - Math.cos(pose.yaw) * c.lat; c.z = pose.z + c.oz + Math.sin(pose.yaw) * c.lat;
      c.yaw += wrapAngle(pose.yaw + c.dyaw + c.latYaw - c.yaw) * Math.min(1, dt * 8);
    }
  }

  // Zwięzły stan NPC w pobliżu gracza (liczby całkowite):
  //  p: [i, x*10, y*10, z*10, yaw*100, stan (packPed)], c: [i, x*10, z*10, yaw*100, prędkość*10, flagi (1 awaryjne, 2 dym, od 4: ile razy uderzono w maskę)]
  snapshot(px, pz, withFar = true, max = Infinity) { // max – mniejszy promień (kamery monitoringu)
    const p = [], c = [];
    for (const q of this.peds) {
      if (Math.abs(q.x - px) > Math.min(max, NPC_PED_RANGE) || Math.abs(q.z - pz) > Math.min(max, NPC_PED_RANGE)) continue;
      p.push(q.i, Math.round(q.x * 10), Math.round(q.rect.y * 10), Math.round(q.z * 10), Math.round(wrapAngle(q.yaw) * 100), packPed(q));
    }
    const now = this._now ?? 0;
    for (const q of this.cars) {
      if (q.wreckUntil > now) continue;
      const ax = Math.abs(q.x - px), az = Math.abs(q.z - pz);
      if (ax > max || az > max || ax > NPC_CAR_RANGE || az > NPC_CAR_RANGE || (!withFar && (ax > NPC_NEAR || az > NPC_NEAR))) continue;
      c.push(q.i, Math.round(q.x * 10), Math.round(q.z * 10), Math.round(wrapAngle(q.yaw) * 100), Math.round(q.speed * 10), (q.hitUntil > now ? 1 : 0) | (q.hp < 50 ? 2 : 0) | (now - (q.jackAt ?? -99) < JACK_MEMORY ? q.jack << 2 : 0));
    }
    return { p, c };
  }
}
