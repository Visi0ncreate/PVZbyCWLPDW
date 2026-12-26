// v82: wojna gangów – misja Łysego w trybie „Złodzieje kontra złodzieje” (w zamianie stron działa lysy.js).
//  – każda ekipa może wziąć plakaty od Łysego i robi to zlecenie do końca rundy, wszystkie naraz;
//  – plakat w mieście = strefa wpływów: co turfPaySec od powieszenia każdy z ekipy dostaje turfPay w gotówce;
//    w mniejszej ekipie tyle razy więcej, ile razy liczniejsza jest największa, więc plakat daje każdej ekipie tyle samo;
//  – cudzy plakat zakleja się swoim (tak samo długo, jak się wiesza), ale świeżego nie da się ruszyć przez turfShieldSec;
//  – ekipa, która ma wszystkie 5 miast naraz, raz na rundę odbiera u Łysego turfBonus do podziału i traktor do garażu każdego gracza;
//  – cudzych plakatów nie ma na mapie, dopóki ktoś z ekipy ich nie zobaczy: serwer nie wysyła prawdy o tablicach, które są daleko.
import { TEAMS, CREWS } from '../../shared/config.js';
import { LIMITED_TRACTOR } from '../../shared/vehicles.js';
import { dist, rayAabb } from '../../shared/geom.js';
import { collidersInBox } from '../../shared/map.js';
import { boardLocal, BOARD_BOTTOM, BOARD_H, SEE_R } from '../../shared/lysy.js';
import { TOWN_LOC } from '../../shared/island.js';
import { nearNpc } from './lysy.js';
import * as heat from './heat.js';

const DRAW_R = 450;       // z tylu metrów klient dostaje prawdziwy plakat (żeby go narysować)
const NONE = -1;
const fmt = (v) => '$' + Math.round(v).toLocaleString('pl-PL');
const boards = (g) => g.map.lysy.boards;
const inTown = (b) => TOWN_LOC[b.town] || b.town;
const crewOf = (g, c) => [...g.players.values()].filter((p) => p.crew === c && !p.npc && !p.left);
const here = (g, c) => crewOf(g, c).filter((p) => p.connected);
const tell = (g, c, ev) => g.withSide(c, () => g.notifyTeam(TEAMS.THIEVES, ev));

export function init(g) {
  const n = g.cfg.crews, B = boards(g);
  g.turf = {
    owner: B.map(() => NONE), shield: B.map(() => 0), payAt: B.map(() => 0), hangs: new Map(), // hangs: tablica → { b, pid, t0 }
    joined: Array(n).fill(false), prize: Array(n).fill(0), // prize: 0 = jeszcze nie, 1 = czeka u Łysego, 2 = odebrana
    known: Array.from({ length: n }, () => B.map(() => NONE)), // co ekipa ma na mapie: czyj plakat ostatnio widziała
  };
}
const count = (g, c) => g.turf.owner.filter((o) => o === c).length;

// Stawka dla jednego gracza za jeden plakat.
export function rate(g, c) {
  const sizes = Array.from({ length: g.cfg.crews }, (_, i) => here(g, i).length), own = sizes[c];
  return own ? Math.round(g.cfg.turfPay * Math.max(...sizes) / own) : 0;
}

// [E] u Łysego: plakaty na start albo nagroda za 5 miast
export function accept(g, p) {
  const T = g.turf, c = p.crew;
  if (p.state !== 'alive' || p.vehicleId) return;
  if (!nearNpc(g, p)) return g.notifyPlayer(p, { kind: 'error', text: 'Podejdź do Łysego (willa w lesie Cicha Knieja).' });
  if (T.prize[c] === 1) return givePrize(g, p);
  if (T.joined[c]) return g.notifyPlayer(p, { kind: 'info', text: T.prize[c] === 2 ? 'Łysy: „Błogosławieństwo już macie. Teraz pilnujcie miast!”' : `Łysy: „Macie ${count(g, c)} z 5 miast. Wróćcie, gdy będą wasze wszystkie naraz.”` });
  T.joined[c] = true;
  g.notifyPlayer(p, { kind: 'mission', text: 'Łysy: „Kiedyś to miasto było moje. Szukam następcy. Oklejcie pięć miast swoimi plakatami, a dostaniecie moje błogosławieństwo, pieniądze i ukochany traktor.”', ttl: 16 });
  tell(g, c, { kind: 'mission', text: `${p.name} bierze plakaty od Łysego. Od teraz cała ekipa może je wieszać na billboardach w 5 miastach.`, ttl: 14 });
  return true;
}

function givePrize(g, p) {
  const T = g.turf, c = p.crew, all = here(g, c), share = Math.floor(g.cfg.turfBonus / all.length);
  T.prize[c] = 2;
  for (const q of crewOf(g, c)) q.garage.add(LIMITED_TRACTOR.id);
  for (const q of all) { q.money += share; q.stolen += share; }
  g.stats.totalLoot += share * all.length; g.stats.missions++;
  p.missions = (p.missions || 0) + 1;
  g.fx({ k: 'lysyGift', x: p.x, z: p.z, by: p.id });
  tell(g, c, { kind: 'missionDone', text: `Łysy: „Pięć miast! Macie moje błogosławieństwo.” Każdy z ekipy dostaje ${fmt(share)}, a traktor Łysego czeka w garażu waszej bazy.`, ttl: 18 });
  return true;
}

// [E] przy tablicy: powieś swój plakat albo zaklej cudzy
export function hang(g, p) {
  const T = g.turf, c = p.crew;
  if (p.state !== 'alive' || p.perch == null || p.climb) return;
  const b = boards(g)[p.perch], o = T.owner[b.i];
  spot(g, p, b.i); // stoi przed samym plakatem
  if (T.hangs.has(b.i)) return g.notifyPlayer(p, { kind: 'error', text: 'Ktoś już przy tym plakacie pracuje.' });
  if (!T.joined[c]) return g.notifyPlayer(p, { kind: 'error', text: 'Najpierw weź plakaty od Łysego (willa w lesie Cicha Knieja).' });
  if (o === c) return g.notifyPlayer(p, { kind: 'info', text: 'Tu już wisi wasz plakat.' });
  if (T.shield[b.i] > g.now) return g.notifyPlayer(p, { kind: 'error', text: `Klej jeszcze nie wysechł. Ten plakat zakleisz za ${Math.ceil(T.shield[b.i] - g.now)} s.` });
  T.hangs.set(b.i, { b: b.i, pid: p.id, t0: g.now });
  g.notifyPlayer(p, { kind: 'info', text: `Wieszasz plakat (${g.cfg.lysyHangSec} s) – nie schodź z pomostu! Policja dostała cynk.` });
  g.notifyTeam(TEAMS.POLICE, { kind: 'missionAlert', src: 'lysy', text: `CYNK: ktoś wiesza plakat na billboardzie w ${inTown(b)}!`, x: b.x, z: b.z, ttl: 20 });
  if (o !== NONE) tell(g, o, { kind: 'warn', text: `Ktoś zakleja wasz plakat w ${inTown(b)}!`, x: b.x, z: b.z, ttl: 12 });
  return true;
}

// koniec wieszania (udane albo przerwane) kończy też alarm dla policji
function calm(g) { g.notifyTeam(TEAMS.POLICE, { kind: 'missionEnd', end: 'lysy' }); }

function complete(g, h) {
  const T = g.turf, b = boards(g)[h.b], p = g.players.get(h.pid), c = p.crew, old = T.owner[b.i];
  T.hangs.delete(b.i); calm(g);
  T.owner[b.i] = c; T.shield[b.i] = g.now + g.cfg.turfShieldSec; T.payAt[b.i] = g.now + g.cfg.turfPaySec;
  T.known[c][b.i] = c;
  p.posters = (p.posters || 0) + 1;
  heat.add(g, p, g.cfg.heat.poster);
  if (old !== NONE) { // kto zakleił, trzeba odkryć samemu
    T.known[old][b.i] = NONE;
    tell(g, old, { kind: 'warn', text: `Straciliście plakat w ${inTown(b)}.`, x: b.x, z: b.z, ttl: 12 });
  }
  const n = count(g, c);
  if (n === boards(g).length && !T.prize[c]) {
    T.prize[c] = 1;
    tell(g, c, { kind: 'missionDone', text: 'Wszystkie 5 miast jest wasze! Jedźcie do Łysego po pieniądze i traktor.', ttl: 16 });
  } else tell(g, c, { kind: 'mission', text: `Wasz plakat wisi: ${b.town} (${n}/5).` });
}

// Ktoś z ekipy zobaczył plakat: od teraz cała ekipa ma go na mapie.
function spot(g, p, i) {
  const T = g.turf, o = T.owner[i], K = T.known[p.crew];
  if (o === NONE || o === p.crew || K[i] === o) return false;
  K[i] = o;
  tell(g, p.crew, { kind: 'info', text: `${p.name} widzi plakat ekipy ${CREWS[o].name}: ${boards(g)[i].town}. Zaznaczono na mapie.`, x: boards(g)[i].x, z: boards(g)[i].z });
  return true;
}
// Klient zgłasza, że plakat jest w kadrze; serwer sprawdza odległość, stronę tablicy i ściany.
export function seen(g, p, i) {
  const b = Number.isInteger(i) ? boards(g)[i] : null;
  if (!b || p.state !== 'alive' || !canSee(g, p, b)) return;
  return spot(g, p, i);
}
export function canSee(g, p, b) {
  if (dist(p.x, p.z, b.x, b.z) > SEE_R || boardLocal(b, p.x, p.z).v < 0.3) return false;
  const ox = p.x, oy = p.y + 1.7, oz = p.z, tx = b.x + b.fx * 0.3, ty = b.y + BOARD_BOTTOM + BOARD_H * 0.6, tz = b.z + b.fz * 0.3;
  const L = Math.hypot(tx - ox, ty - oy, tz - oz) || 1, dx = (tx - ox) / L, dy = (ty - oy) / L, dz = (tz - oz) / L;
  for (const c of collidersInBox(g.map, Math.min(ox, tx), Math.min(oz, tz), Math.max(ox, tx), Math.max(oz, tz))) {
    if (c.fence || c.kind === 'plinth') continue;
    const t = rayAabb(ox, oy, oz, dx, dy, dz, c.minX, c.y0, c.minZ, c.maxX, c.y0 + c.h, c.maxZ);
    if (t >= 0 && t < L - 0.5) return false;
  }
  return true;
}

export function update(g, now) {
  const T = g.turf;
  for (const h of [...T.hangs.values()]) {
    const p = g.players.get(h.pid);
    if (!p || !p.connected || p.state !== 'alive' || p.perch !== h.b) { T.hangs.delete(h.b); calm(g); if (p) g.notifyPlayer(p, { kind: 'error', text: 'Wieszanie przerwane.' }); continue; }
    if (now - h.t0 >= g.cfg.lysyHangSec) complete(g, h);
  }
  for (const b of boards(g)) {
    const c = T.owner[b.i]; if (c === NONE || now < T.payAt[b.i]) continue;
    T.payAt[b.i] += g.cfg.turfPaySec;
    const sum = rate(g, c);
    for (const p of here(g, c)) {
      p.money += sum; p.stolen += sum; g.stats.totalLoot += sum;
      g.notifyPlayer(p, { kind: 'loot', text: `Plakat w ${inTown(b)}: +${fmt(sum)}` });
    }
  }
}

// Dla klienta. k = co wie moja ekipa, t = co naprawdę wisi (null: za daleko, żeby widzieć).
export function snapshot(g, p) {
  const T = g.turf, c = p.crew, near = boards(g).map((b) => dist(p.x, p.z, b.x, b.z) < DRAW_R), mine = T.payAt.filter((_, i) => T.owner[i] === c);
  return {
    w: 1, st: T.joined[c] ? 1 : 0, pz: T.prize[c], k: [...T.known[c]], t: T.owner.map((o, i) => (near[i] ? o : null)),
    sh: T.shield.map((s, i) => (near[i] && s > g.now ? Math.ceil(s - g.now) : 0)), rate: rate(g, c), nx: mine.length ? Math.max(0, Math.ceil(Math.min(...mine) - g.now)) : undefined,
    hg: [...T.hangs.values()].filter((h) => near[h.b]).map((h) => ({ b: h.b, pid: h.pid, tr: 0, pr: Math.round(Math.min(1, (g.now - h.t0) / g.cfg.lysyHangSec) * 100) / 100 })),
  };
}
