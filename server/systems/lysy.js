// v17: misja „Na kopaninach” (dla złodziei, jedna na rundę):
//   1. W willi w środku lasu Kopaniny stoi Łysy [E] – zleca rozwieszenie 5 plakatów wyborczych
//      (Jasło, Święcany, Gamrat, Szerzyny, Skołyszyn) i obiecuje „furę marzeń”.
//   2. W każdym z tych miast na placu stoi billboard: [E] u stóp drabiny – wejście na pomost,
//      [E] przy tablicy – wieszanie plakatu (10 s, trzeba stać na pomoście), [E] przy drabinie – zejście.
//      Policja dostaje cynk, gdy złodziej wjedzie do miasta z niewywieszonym plakatem, i przy każdym wieszaniu.
//      Policjant może wejść na pomost i zerwać plakat (4 s) – trzeba go powiesić jeszcze raz.
//   3. Po 5 plakatach – powrót do Łysego: $25 000 do sejfu i „fura marzeń”, czyli traktor Ursus C-330
//      (140 km/h, w terenie 130) do garażu złodzieja, który odebrał nagrodę (stoi od razu przed willą).
//   v27: policjant, który powstrzymał złodziei w tej misji (zerwał plakat albo powalił / skuł złodzieja, który ją robił),
//   może pójść do Łysego [E] i dostaje policyjnego Ursusa do swojego garażu (raz na rundę, każdy taki policjant).
import { TEAMS } from '../../shared/config.js';
import { LIMITED_TRACTOR, LIMITED_TRACTOR_POLICE } from '../../shared/vehicles.js';
import { dist } from '../../shared/geom.js';
import { heightAt, townAt } from '../../shared/map.js';
import { CLIMB_SEC, FOOT_R, footPoint, topPoint, platY, clampPerch, nearLadder, boardLocal, ladderPos } from '../../shared/lysy.js';

export const NPC_R = 3.2;
const fmt = (v) => '$' + Math.round(v).toLocaleString('pl-PL');
const L = (g) => g.map.lysy;

export function initLysy(g) {
  g.lysy = { state: 'idle', by: null, posted: L(g).boards.map(() => false), alerted: new Set(), hangs: new Map(), no: 0, crew: new Set(), stoppers: new Set(), copGift: new Set() };
}

export const nearNpc = (g, p) => dist(p.x, p.z, L(g).npc.x, L(g).npc.z) <= NPC_R;
const boardName = (b) => `billboard w ${b.town === 'Jasło' ? 'Jaśle' : b.town === 'Święcany' ? 'Święcanach' : b.town === 'Skołyszyn' ? 'Skołyszynie' : b.town === 'Gamrat' ? 'Gamracie' : b.town === 'Szerzyny' ? 'Szerzynach' : b.town}`;
const left = (g) => g.lysy.posted.filter((x) => !x).length;

// [E] u Łysego: przyjęcie zlecenia (z okna) albo odbiór nagrody
export function accept(g, p) {
  const M = g.lysy;
  if (p.state !== 'alive' || p.vehicleId) return;
  if (!nearNpc(g, p)) return g.notifyPlayer(p, { kind: 'error', text: 'Podejdź do Łysego (willa w lesie Kopaniny).' });
  if (p.team !== TEAMS.THIEVES) return copReward(g, p);
  if (M.state === 'done') return g.notifyPlayer(p, { kind: 'error', text: 'Łysy: „Plakaty wiszą, traktor wydany. Głosujcie na Łysego!”' });
  if (M.state === 'return') return finish(g, p);
  if (M.state === 'active') return g.notifyPlayer(p, { kind: 'error', text: `Łysy: „No dalej, zostało ${left(g)} plakatów!”` });
  Object.assign(M, { state: 'active', by: p.id, no: M.no + 1 });
  M.alerted.clear(); M.crew.clear(); M.crew.add(p.id);
  g.notifyPlayer(p, { kind: 'mission', text: 'Łysy: „Pięć plakatów, pięć miast: Jasło, Święcany, Gamrat, Szerzyny, Skołyszyn. Na każdym placu stoi billboard – wejdź po drabinie [E] i wieszaj [E]. A potem wracaj po furę, o jakiej ci się nie śniło!”', ttl: 18 });
  g.notifyTeam(TEAMS.THIEVES, { kind: 'mission', text: `${p.name} przyjął zlecenie Łysego: „Na kopaninach” – plakaty w 5 miastach (billboardy na mapie [M]).` });
  return true;
}

function finish(g, p) {
  const M = g.lysy, LY = L(g);
  const reward = Math.round(g.cfg.lootThreshold * g.cfg.lysyRewardShare); // v24: 20% celu
  M.state = 'done';
  g.teamBank += reward;
  g.stats.deposited += reward;
  g.stats.lysy = (g.stats.lysy || 0) + 1;
  p.missions = (p.missions || 0) + 1;
  giveTractor(g, p, LIMITED_TRACTOR);
  g.notifyPlayer(p, { kind: 'missionDone', text: `Łysy: „Obiecałem furę marzeń? No to proszę – Ursus C-330! Legenda polskich pól, podrasowana do 140 na godzinę. Lepszej fury w tym powiecie nie ma!” ${fmt(reward)} trafia do sejfu, traktor stoi przed willą i czeka w twoim garażu.`, ttl: 18 });
  g.notifyTeam(TEAMS.THIEVES, { kind: 'missionDone', text: `Misja „Na kopaninach” zaliczona! ${fmt(reward)} do sejfu, a ${p.name} dostał od Łysego… traktor.`, ttl: 12 });
  g.notifyTeam(TEAMS.POLICE, { kind: 'missionEnd', text: 'Plakaty Łysego wiszą w całym powiecie – złodzieje zgarnęli nagrodę.' });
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
  g.notifyPlayer(p, { kind: 'missionDone', text: 'Łysy: „Panie władzo, to ja się z tymi chuliganami nie znam! A w ramach dobrej współpracy… proszę, Ursus C-330. Legenda polskich pól, 140 na godzinę.” Traktor stoi przed willą i czeka w twoim garażu (możesz go też tuningować w komendzie).', ttl: 18 });
  g.notifyTeam(TEAMS.POLICE, { kind: 'info', text: `${p.name} powstrzymał ludzi Łysego i odebrał od niego policyjny traktor.` });
  return true;
}
// v27: policjant „powstrzymał” misję Łysego: zerwał plakat albo powalił / skuł złodzieja, który ją robił
function noteStop(g, cop) {
  const M = g.lysy;
  if (!M || !cop || cop.team !== TEAMS.POLICE || M.stoppers.has(cop.id) || M.copGift.has(cop.id)) return;
  M.stoppers.add(cop.id);
  g.notifyPlayer(cop, { kind: 'missionDone', text: 'Powstrzymałeś ludzi Łysego! Jedź do jego willi w lesie Kopaniny [E] – Łysy chętnie „pójdzie na współpracę” i da ci traktor.', ttl: 14 });
}
export function noteThiefStopped(g, q, cop) {
  const M = g.lysy;
  if (!M || !cop || cop.team !== TEAMS.POLICE || q.team !== TEAMS.THIEVES) return;
  if (M.state !== 'active' && M.state !== 'return') return;
  if (M.crew.has(q.id) || q.perch != null || q.climb) noteStop(g, cop);
}

// [E] przy drabinie: wejście (u stóp) albo zejście (na pomoście, przy drabinie)
export function climb(g, p) {
  if (p.state !== 'alive' || p.vehicleId || p.climb || p.stunnedUntil > g.now) return;
  const boards = L(g).boards;
  if (p.perch != null) {
    const b = boards[p.perch];
    if (!nearLadder(b, p.x, p.z)) return g.notifyPlayer(p, { kind: 'error', text: 'Podejdź do drabiny (prawy koniec pomostu).' });
    cancelHang(g, p);
    p.climb = { b: b.i, dir: -1, t0: g.now };
    const t = topPoint(b); g.teleport(p, t.x, platY(b), t.z, Math.atan2(-b.fx, -b.fz));
    return true;
  }
  const b = boards.find((q) => { const f = footPoint(q); return dist(p.x, p.z, f.x, f.z) <= FOOT_R; });
  if (!b) return;
  p.climb = { b: b.i, dir: 1, t0: g.now };
  const f = footPoint(b); g.teleport(p, f.x, b.y, f.z, Math.atan2(-b.fx, -b.fz));
  return true;
}

// [E] na pomoście przy tablicy: złodziej wiesza plakat, policjant zrywa
export function hang(g, p) {
  const M = g.lysy;
  if (p.state !== 'alive' || p.perch == null || p.climb) return;
  const b = L(g).boards[p.perch];
  if (nearLadder(b, p.x, p.z)) return climb(g, p);
  if (M.hangs.has(b.i)) return g.notifyPlayer(p, { kind: 'error', text: 'Ktoś już przy tym plakacie pracuje.' });
  if (p.team === TEAMS.THIEVES) {
    if (M.state === 'idle') return g.notifyPlayer(p, { kind: 'error', text: 'Najpierw weź plakaty od Łysego (willa w lesie Kopaniny).' });
    if (M.state === 'done' || M.posted[b.i]) return g.notifyPlayer(p, { kind: 'info', text: 'Tu już wisi plakat Łysego.' });
    M.hangs.set(b.i, { b: b.i, pid: p.id, t0: g.now, dur: g.cfg.lysyHangSec, tear: false });
    g.notifyTeam(TEAMS.POLICE, { kind: 'missionAlert', text: `CYNK: ktoś wiesza plakat wyborczy Łysego – ${boardName(b)}! Zdejmijcie go z pomostu.`, x: b.x, z: b.z, ttl: 20 });
    g.notifyPlayer(p, { kind: 'info', text: `Wieszasz plakat (${g.cfg.lysyHangSec} s) – nie schodź z pomostu! Policja dostała cynk.` });
    return true;
  }
  if (!M.posted[b.i]) return g.notifyPlayer(p, { kind: 'info', text: 'Tablica jest pusta.' });
  if (M.state === 'done') return g.notifyPlayer(p, { kind: 'info', text: 'Wybory wygrane – plakat może już wisieć.' });
  M.hangs.set(b.i, { b: b.i, pid: p.id, t0: g.now, dur: g.cfg.lysyTearSec, tear: true });
  return true;
}

function cancelHang(g, p, why) {
  for (const [k, h] of g.lysy.hangs) if (h.pid === p.id) {
    g.lysy.hangs.delete(k);
    if (why) g.notifyPlayer(p, { kind: 'error', text: `${h.tear ? 'Zrywanie' : 'Wieszanie'} przerwane: ${why}.` });
  }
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
    g.notifyTeam(TEAMS.THIEVES, { kind: 'warn', text: `Policja zerwała plakat Łysego w ${b.town}! Trzeba powiesić go jeszcze raz.`, x: b.x, z: b.z });
    return;
  }
  M.posted[b.i] = true;
  if (p) { p.posters = (p.posters || 0) + 1; M.crew.add(p.id); }
  g.fx({ k: 'poster', b: b.i, on: 1 });
  const n = left(g);
  if (n === 0) {
    M.state = 'return';
    g.notifyTeam(TEAMS.THIEVES, { kind: 'missionDone', text: 'Wszystkie 5 plakatów wisi! Wracajcie do Łysego do willi w Kopaninach po nagrodę i „furę marzeń”.', ttl: 14 });
  } else g.notifyTeam(TEAMS.THIEVES, { kind: 'mission', text: `Plakat wisi: ${b.town} (${5 - n}/5). Zostało: ${L(g).boards.filter((q) => !M.posted[q.i]).map((q) => q.town).join(', ')}.` });
}

export function update(g, now) {
  const M = g.lysy; if (!M) return;
  const boards = L(g).boards;
  for (const p of g.players.values()) {
    if (p.perch == null && !p.climb) continue;
    if (p.perch != null && !p.climb && dist(p.x, p.z, boards[p.perch].x, boards[p.perch].z) > 8) { p.perch = null; cancelHang(g, p); continue; } // przeniesiony (odrodzenie, areszt)
    // spadł / wsiadł / rozłączył się – koniec stania na pomoście
    if (!p.connected || p.state !== 'alive' || p.vehicleId) {
      const b = boards[p.climb ? p.climb.b : p.perch];
      p.climb = null; p.perch = null; cancelHang(g, p);
      if (p.state === 'downed' || p.state === 'alive' && !p.vehicleId) { const f = footPoint(b); p.x = f.x; p.z = f.z; p.y = heightAt(g.map, f.x, f.z); if (p.connected) g.teleport(p, f.x, null, f.z, p.yaw); }
      continue;
    }
    if (p.climb) {
      const b = boards[p.climb.b], k = (now - p.climb.t0) / CLIMB_SEC;
      const pos = ladderPos(b, p.climb.dir > 0 ? k : 1 - k);
      p.x = pos.x; p.z = pos.z; p.y = pos.y;
      if (k >= 1) {
        const up = p.climb.dir > 0; p.climb = null;
        if (up) { p.perch = b.i; const t = topPoint(b); g.teleport(p, t.x, platY(b), t.z, p.yaw); }
        else { p.perch = null; const f = footPoint(b); g.teleport(p, f.x, null, f.z, p.yaw); }
      }
    }
  }
  for (const h of [...M.hangs.values()]) {
    const p = g.players.get(h.pid);
    if (!p || !p.connected || p.state !== 'alive' || p.perch !== h.b) { M.hangs.delete(h.b); if (p) g.notifyPlayer(p, { kind: 'error', text: `${h.tear ? 'Zrywanie' : 'Wieszanie'} przerwane.` }); continue; }
    if (!h.tear && M.state !== 'active') { M.hangs.delete(h.b); continue; }
    if (now - h.t0 >= h.dur) complete(g, h);
  }
  // cynk: złodziej wjeżdża do miasta, w którym plakat jeszcze nie wisi
  if (M.state === 'active') {
    for (const p of g.players.values()) {
      if (p.team !== TEAMS.THIEVES || !p.connected || p.state !== 'alive') continue;
      const t = townAt(g.map, p.x, p.z); if (!t) continue;
      const b = boards.find((q) => q.townId === t.id);
      if (!b || M.posted[b.i] || M.alerted.has(b.i)) continue;
      M.alerted.add(b.i);
      g.notifyTeam(TEAMS.POLICE, { kind: 'missionAlert', text: `CYNK: ludzie Łysego wjechali do miasta ${t.name} – chcą okleić tamtejszy billboard plakatami!`, x: b.x, z: b.z, ttl: 18 });
      p.flaggedUntil = Math.max(p.flaggedUntil || 0, now + 5);
    }
  }
}

// ruch gracza na pomoście / drabinie (wywoływane z Game.onState). Zwraca true, gdy pozycję ustalił serwer.
export function onMove(g, p, m) {
  if (p.climb) { if (dist(p.x, p.z, m.x, m.z) > 1.2) g.teleport(p, p.x, p.y, p.z, p.yaw); p.yaw = m.yaw; return true; }
  if (p.perch == null) return false;
  const b = L(g).boards[p.perch];
  const c = clampPerch(b, m.x, m.z);
  const l = boardLocal(b, m.x, m.z);
  if (dist(c.x, c.z, m.x, m.z) > 2.5 || Math.abs(l.v) > 4) { g.teleport(p, p.x, platY(b), p.z, p.yaw); return true; }
  p.x = c.x; p.z = c.z; p.y = platY(b); p.yaw = m.yaw; p.lastMoveAt = g.now; p.jh = 0; p.crouch = !!m.cr;
  p.speed = Number.isFinite(m.speed) ? Math.min(Math.abs(m.speed), 9) : 0;
  return true;
}

export function snapshotCommon(g) {
  const M = g.lysy; if (!M) return undefined;
  return {
    st: M.state === 'idle' ? 0 : M.state === 'active' ? 1 : M.state === 'return' ? 2 : 3,
    b: M.posted.map((x) => (x ? 1 : 0)).join(''),
    hg: [...M.hangs.values()].map((h) => ({ b: h.b, pid: h.pid, tr: h.tear ? 1 : 0, pr: Math.round(Math.min(1, (g.now - h.t0) / h.dur) * 100) / 100 })),
  };
}
export function snapshot(g, p) {
  if (p.climb) return { pc: p.climb.b, cl: p.climb.dir, k: Math.round(Math.min(1, (g.now - p.climb.t0) / CLIMB_SEC) * 100) / 100 };
  if (p.perch != null) return { pc: p.perch };
  return undefined;
}
