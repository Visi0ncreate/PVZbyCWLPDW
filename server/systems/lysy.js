// v17: misja „Na kopaninach” (dla złodziei, v67: wraca po przerwie):
//   1. W willi w środku lasu Kopaniny stoi Łysy [E] – zleca rozwieszenie 5 plakatów wyborczych
//      (Jasło, Święcany, Gamrat, Szerzyny, Skołyszyn) i obiecuje „furę marzeń”.
//   2. W każdym z tych miast na placu stoi billboard: na pomost wchodzi się po drabinie (v42: idąc prosto na nią),
//      [E] przy tablicy – wieszanie plakatu (10 s, trzeba stać na pomoście).
//      Policja dostaje cynk, gdy złodziej wjedzie do miasta z niewywieszonym plakatem, i przy każdym wieszaniu.
//      Policjant może wejść na pomost i zerwać plakat (4 s) – trzeba go powiesić jeszcze raz.
//   3. Po 5 plakatach – powrót do Łysego: $25 000 dla szefa misji i „fura marzeń”, czyli traktor Ursus C-330
//      (140 km/h, w terenie 130) do garażu szefa misji, który sam odbiera nagrodę (stoi od razu przed willą).
//   v27: policjant, który powstrzymał złodziei w tej misji (zerwał plakat albo powalił / skuł złodzieja, który ją robił),
//   może pójść do Łysego [E] i dostaje policyjnego Ursusa do swojego garażu (raz na rundę, każdy taki policjant).
import { TEAMS, fmtWait } from '../../shared/config.js';
import { LIMITED_TRACTOR, LIMITED_TRACTOR_POLICE } from '../../shared/vehicles.js';
import { dist } from '../../shared/geom.js';
import { heightAt, townAt } from '../../shared/map.js';
import * as heat from './heat.js'; // v69
import { TOWN_LOC } from '../../shared/island.js';

export const NPC_R = 3.2;
const fmt = (v) => '$' + Math.round(v).toLocaleString('pl-PL');
const L = (g) => g.map.lysy;

export function initLysy(g) {
  g.lysy = { state: 'idle', by: null, readyAt: g.now, posted: L(g).boards.map(() => false), alerted: new Set(), hangs: new Map(), no: 0, crew: new Set(), stoppers: new Set(), copGift: new Set() };
}

// v67: nowe zlecenie po przerwie – tablice znów są puste. Policjanci zachowują prawo do traktora (i to, że już go dostali).
function renew(g) {
  const { no, stoppers, copGift } = g.lysy;
  initLysy(g);
  Object.assign(g.lysy, { no, stoppers, copGift });
}
// zlecenie przepadło (ekipa trzymała je za długo)
export function expire(g) { renew(g); g.lysy.readyAt = g.now + g.cfg.missionFailSec; }

export const nearNpc = (g, p) => dist(p.x, p.z, L(g).npc.x, L(g).npc.z) <= NPC_R;
const boardName = (b) => `billboard w ${TOWN_LOC[b.town] || b.town}`;
const left = (g) => g.lysy.posted.filter((x) => !x).length;

// [E] u Łysego: przyjęcie zlecenia (z okna) albo odbiór nagrody
export function accept(g, p) {
  const M = g.lysy;
  if (p.state !== 'alive' || p.vehicleId) return;
  if (!nearNpc(g, p)) return g.notifyPlayer(p, { kind: 'error', text: 'Podejdź do Łysego (willa w lesie Cicha Knieja).' });
  if (!g.mine(p)) return copReward(g, p);
  if (M.state === 'done') return g.notifyPlayer(p, { kind: 'error', text: `Łysy: „Plakaty wiszą, traktor wydany. Następna kampania za ${fmtWait(M.readyAt - g.now)}!”` });
  if (M.state === 'return') {
    const boss = g._squads.bossOf(g, 'lysy', p); // v74: traktor i pieniądze odbiera szef misji
    return boss === p ? finish(g, p) : g.notifyPlayer(p, { kind: 'error', text: `Nagrodę odbiera szef misji: ${boss.name}.` });
  }
  if (M.state === 'active') return g.notifyPlayer(p, { kind: 'error', text: `Łysy: „No dalej, zostało ${left(g)} plakatów!”` });
  if (M.readyAt > g.now) return g.notifyPlayer(p, { kind: 'error', text: `Łysy: „Drukarnia nie wyrabia. Wróć za ${fmtWait(M.readyAt - g.now)}”.` });
  Object.assign(M, { state: 'active', by: p.id, no: M.no + 1 });
  M.alerted.clear(); M.crew.clear(); M.crew.add(p.id);
  g.notifyPlayer(p, { kind: 'mission', text: 'Łysy: „Pięć plakatów, pięć miast: Jastrzębie Miasto, Zielone Pola, Strefa Przemysłowa, Ciche Wzgórza, Słoneczna Dolina. Na każdym placu stoi billboard – wejdź po drabinie i wieszaj [E]. A potem wracaj po furę, o jakiej ci się nie śniło!”', ttl: 18 });
  g.notifyTeam(TEAMS.THIEVES, { kind: 'mission', text: `${p.name} przyjął zlecenie Łysego: „W Cichej Kniei” – plakaty w 5 miastach (billboardy na mapie [M]).` });
  return true;
}

function finish(g, p) {
  const M = g.lysy, LY = L(g);
  const reward = Math.round(g.cfg.lootThreshold * g.cfg.lysyRewardShare); // v24: 20% celu
  M.state = 'done'; M.readyAt = g.now + g.cfg.missionCooldownSec;
  g._squads.payBoss(g, 'lysy', reward, p);
  g.stats.lysy = (g.stats.lysy || 0) + 1;
  p.missions = (p.missions || 0) + 1;
  giveTractor(g, p, LIMITED_TRACTOR);
  g.notifyPlayer(p, { kind: 'missionDone', text: `Łysy: „Obiecałem furę marzeń? No to proszę – Ursus C-330! Legenda polskich pól, podrasowana: 120 po ulicy, a po polu 160 na godzinę. Lepszej fury w tym powiecie nie ma!” ${fmt(reward)} jest twoje, traktor stoi przed willą i czeka w twoim garażu.`, ttl: 18 });
  g.notifyTeam(TEAMS.THIEVES, { kind: 'missionDone', text: `Misja „W Cichej Kniei” zaliczona! ${p.name} dostaje ${fmt(reward)} i od Łysego… traktor.`, ttl: 12 });
  g.notifyTeam(TEAMS.POLICE, { kind: 'missionEnd', end: 'lysy', text: 'Plakaty Łysego wiszą w całym powiecie – złodzieje zgarnęli nagrodę.' });
  return true;
}

// Traktor do garażu gracza + od razu przed willą (poprzedni pojazd gracza wraca do garażu).
function giveTractor(g, p, def) {
  const t = L(g).tractor;
  p.garage.add(def.id);
  if (p.activeVehicle) g._vehicles.despawn(g, p.activeVehicle);
  // miejsce przed willą zajęte (np. przez traktor złodziei)? – stań obok
  let x = t.x, z = t.z;
  for (let i = 1; i < 6 && [...g.vehicles.values()].some((q) => dist(q.x, q.z, x, z) < 4); i++) { x = t.x + Math.cos(t.yaw) * 4.5 * i; z = t.z - Math.sin(t.yaw) * 4.5 * i; }
  const v = {
    id: g.nextVehicleId++, def: def.id, team: def.team, owner: p.id,
    x, y: heightAt(g.map, x, z), z, yaw: t.yaw, speed: 0, lean: 0, pitch: 0, roll: 0,
    hp: def.hp, driver: null, occupants: new Array(def.seats).fill(null), siren: false, locked: false,
  };
  g.vehicles.set(v.id, v);
  p.activeVehicle = v.id;
  g._vehicles.giveKey(g, p);
  g.fx({ k: 'lysyGift', x, z, vid: v.id, by: p.id });
  return v;
}

// v27: policjant u Łysego – jeśli powstrzymał złodziei w misji z plakatami, dostaje policyjnego Ursusa
export const copCanClaim = (g, p) => !!g.lysy && p.team === TEAMS.POLICE && g.lysy.stoppers.has(p.id) && !g.lysy.copGift.has(p.id);
function copReward(g, p) {
  const M = g.lysy;
  if (M.copGift.has(p.id)) return g.notifyPlayer(p, { kind: 'error', text: 'Łysy: „Traktor już pan władza dostał. Proszę o nim pamiętać przy urnie!”' });
  if (!M.stoppers.has(p.id)) return g.notifyPlayer(p, { kind: 'error', text: 'Łysy: „Panie władzo, ja tu tylko podpisy pod kandydaturą zbieram”. (Powstrzymaj złodziei w misji z plakatami – zerwij plakat albo zatrzymaj złodzieja, który je wiesza – a Łysy da ci traktor.)' });
  M.copGift.add(p.id);
  p.lysyStops = (p.lysyStops || 0) + 1;
  giveTractor(g, p, LIMITED_TRACTOR_POLICE);
  g.notifyPlayer(p, { kind: 'missionDone', text: 'Łysy: „Panie władzo, to ja się z tymi chuliganami nie znam! A w ramach dobrej współpracy… proszę, Ursus C-330. Legenda polskich pól, 120 po ulicy, a po polu 160 na godzinę.” Traktor stoi przed willą i czeka w twoim garażu (możesz go też tuningować w komendzie).', ttl: 18 });
  g.notifyTeam(TEAMS.POLICE, { kind: 'info', text: `${p.name} powstrzymał ludzi Łysego i odebrał od niego policyjny traktor.` });
  return true;
}
// v27: policjant „powstrzymał” misję Łysego: zerwał plakat albo powalił / skuł złodzieja, który ją robił
function noteStop(g, cop) {
  const M = g.lysy;
  if (!M || !cop || cop.team !== TEAMS.POLICE || M.stoppers.has(cop.id) || M.copGift.has(cop.id)) return;
  M.stoppers.add(cop.id);
  g.notifyPlayer(cop, { kind: 'missionDone', text: 'Powstrzymałeś ludzi Łysego! Jedź do jego willi w lesie Cicha Knieja [E] – Łysy chętnie „pójdzie na współpracę” i da ci traktor.', ttl: 14 });
}
export function noteThiefStopped(g, q, cop) {
  const M = g.lysy;
  if (!M || !cop || cop.team !== TEAMS.POLICE || q.team !== TEAMS.THIEVES) return;
  if (M.state !== 'active' && M.state !== 'return') return;
  if (M.crew.has(q.id) || q.perch != null || q.climb && L(g).boards[q.climb.l]) noteStop(g, cop);
}

// [E] na pomoście przy tablicy: złodziej wiesza plakat, policjant zrywa
export function hang(g, p) {
  const M = g.lysy;
  if (p.state !== 'alive' || p.perch == null || p.climb) return;
  const b = L(g).boards[p.perch];
  if (M.hangs.has(b.i)) return g.notifyPlayer(p, { kind: 'error', text: 'Ktoś już przy tym plakacie pracuje.' });
  if (g.mine(p)) {
    if (M.state === 'idle') return g.notifyPlayer(p, { kind: 'error', text: 'Najpierw weź plakaty od Łysego (willa w lesie Cicha Knieja).' });
    if (M.state === 'done' || M.posted[b.i]) return g.notifyPlayer(p, { kind: 'info', text: 'Tu już wisi plakat Łysego.' });
    M.hangs.set(b.i, { b: b.i, pid: p.id, t0: g.now, dur: g.cfg.lysyHangSec, tear: false });
    g.notifyTeam(TEAMS.POLICE, { kind: 'missionAlert', src: 'lysy', text: `CYNK: ktoś wiesza plakat wyborczy Łysego – ${boardName(b)}! Zdejmijcie go z pomostu.`, x: b.x, z: b.z, ttl: 20 });
    g.notifyPlayer(p, { kind: 'info', text: `Wieszasz plakat (${g.cfg.lysyHangSec} s) – nie schodź z pomostu! Policja dostała cynk.` });
    return true;
  }
  if (!M.posted[b.i]) return g.notifyPlayer(p, { kind: 'info', text: 'Tablica jest pusta.' });
  if (M.state === 'done') return g.notifyPlayer(p, { kind: 'info', text: 'Wybory wygrane – plakat może już wisieć.' });
  M.hangs.set(b.i, { b: b.i, pid: p.id, t0: g.now, dur: g.cfg.lysyTearSec, tear: true });
  return true;
}

function complete(g, h) {
  const M = g.lysy, b = L(g).boards[h.b], p = g.players.get(h.pid);
  M.hangs.delete(h.b);
  if (h.tear) {
    M.posted[b.i] = false;
    if (M.state === 'return') M.state = 'active';
    M.alerted.delete(b.i);
    g.fx({ k: 'poster', b: b.i, on: 0 });
    if (p) g.notifyPlayer(p, { kind: 'missionDone', text: `Plakat Łysego zerwany (${b.town}). Złodzieje muszą powiesić go od nowa.` });
    if (p) noteStop(g, p); // v27: zerwany plakat = powstrzymanie złodziei → traktor od Łysego
    g.notifyTeam(TEAMS.THIEVES, { kind: 'warn', text: `Policja zerwała plakat Łysego w ${TOWN_LOC[b.town] || b.town}! Trzeba powiesić go jeszcze raz.`, x: b.x, z: b.z });
    return;
  }
  M.posted[b.i] = true;
  if (p) { p.posters = (p.posters || 0) + 1; M.crew.add(p.id); heat.add(g, p, g.cfg.heat.poster); }
  g.fx({ k: 'poster', b: b.i, on: 1 });
  const n = left(g);
  if (n === 0) {
    M.state = 'return';
    g.notifyTeam(TEAMS.THIEVES, { kind: 'missionDone', text: 'Wszystkie 5 plakatów wisi! Wracajcie do Łysego do willi w Cichej Kniei po nagrodę i „furę marzeń”.', ttl: 14 });
  } else g.notifyTeam(TEAMS.THIEVES, { kind: 'mission', text: `Plakat wisi: ${b.town} (${5 - n}/5). Zostało: ${L(g).boards.filter((q) => !M.posted[q.i]).map((q) => q.town).join(', ')}.` });
}

export function update(g, now) {
  if (g.lysy?.state === 'done' && now >= g.lysy.readyAt) renew(g);
  const M = g.lysy; if (!M) return;
  const boards = L(g).boards;
  for (const h of [...M.hangs.values()]) {
    const p = g.players.get(h.pid);
    if (!p || !p.connected || p.state !== 'alive' || p.perch !== h.b) { M.hangs.delete(h.b); if (p) g.notifyPlayer(p, { kind: 'error', text: `${h.tear ? 'Zrywanie' : 'Wieszanie'} przerwane.` }); continue; }
    if (!h.tear && M.state !== 'active') { M.hangs.delete(h.b); continue; }
    if (now - h.t0 >= h.dur) complete(g, h);
  }
  // cynk: złodziej wjeżdża do miasta, w którym plakat jeszcze nie wisi
  if (M.state === 'active') {
    for (const p of g.players.values()) {
      if (!g.mine(p) || !p.connected || p.state !== 'alive' || !g._squads.involved(g, p, 'lysy')) continue;
      const t = townAt(g.map, p.x, p.z); if (!t) continue;
      const b = boards.find((q) => q.townId === t.id);
      if (!b || M.posted[b.i] || M.alerted.has(b.i)) continue;
      M.alerted.add(b.i);
      g.notifyTeam(TEAMS.POLICE, { kind: 'missionAlert', src: 'lysy', text: `CYNK: ludzie Łysego wjechali do miasta ${t.name} – chcą okleić tamtejszy billboard plakatami!`, x: b.x, z: b.z, ttl: 18 });
      p.flaggedUntil = Math.max(p.flaggedUntil || 0, now + 5);
    }
  }
}

export function snapshotCommon(g) {
  const M = g.lysy; if (!M) return undefined;
  return {
    st: M.state === 'idle' ? 0 : M.state === 'active' ? 1 : M.state === 'return' ? 2 : 3,
    cd: M.state === 'idle' || M.state === 'done' ? Math.max(0, Math.ceil(M.readyAt - g.now)) : 0,
    b: M.posted.map((x) => (x ? 1 : 0)).join(''),
    hg: [...M.hangs.values()].map((h) => ({ b: h.b, pid: h.pid, tr: h.tear ? 1 : 0, pr: Math.round(Math.min(1, (g.now - h.t0) / h.dur) * 100) / 100 })),
  };
}
