// Walka: strzały hitscan liczone na serwerze, obrażenia, przeładowanie, powalenie.
import { isSwimming } from '../../shared/physics.js';
import { WEAPON_BY_ID, maxReserve } from '../../shared/weapons.js';
import { VEHICLE_BY_ID, vehicleRadius, canWindowShoot, windowSeat, windowPos, windowAimOk, paneHit, panePos, seatHit } from '../../shared/vehicles.js';
import { bulletFactor } from '../../shared/tuning.js';
import { hullOnWave, waveHeight } from '../../shared/waves.js';
import { raySphere, rayCollider, rayCapsuleY, dist } from '../../shared/geom.js';
import { collidersInBox, terrainBlocks } from '../../shared/map.js';
import { swimPose, bodyAt, riderAt, leanAt, zoneOf, crouchHead } from '../../shared/hitzones.js';
import { TEAMS } from '../../shared/config.js';
import * as carjack from './carjack.js';
import { JACK_WEAPONS } from '../../shared/carjack.js';
import { rayPed, PED } from '../../shared/npcsim.js';
import { ITEM_BY_ID } from '../../shared/items.js';
import { hasItem, useOne } from './inventory.js';
import * as heat from './heat.js'; // v69
import { throughWall } from './moveGuard.js';
const SHOT_SEND = 700; // m – dalej strzału nie widać ani nie słychać

// v20b: hitbox postaci = pionowa kapsuła (większa niż dawna kula 0,85 m) – łatwiej trafić.
// Stojący: oś 0,5–1,25 m nad stopami, promień hitBoxR (od stóp do ~2,2 m). Kucający: niższy i mniejszy cel.
const BODY_A = 0.5, BODY_B = 1.25, CROUCH_A = 0.45, CROUCH_B = 0.6;

export function switchWeapon(g, p, id) {
  if (!hasItem(p, id)) return;
  p.cur = id; p.reloadUntil = 0;
}

export function startReload(g, p) {
  const w = WEAPON_BY_ID[p.cur], a = p.weapons[p.cur];
  if (!w || w.melee || p.state !== 'alive' || p.reloadUntil > g.now) return;
  if (a.mag >= w.mag || (!w.infiniteReserve && a.reserve <= 0)) return;
  p.reloadUntil = g.now + w.reload;
  p.reloadWeapon = p.cur;
}

function finishReload(p) {
  const w = WEAPON_BY_ID[p.reloadWeapon], a = p.weapons[p.reloadWeapon];
  p.reloadUntil = 0;
  if (!w || !a) return;
  const need = w.mag - a.mag;
  const take = w.infiniteReserve ? need : Math.min(need, a.reserve);
  a.mag += take;
  if (!w.infiniteReserve) a.reserve -= take;
}

export function update(g, now) {
  for (const p of g.players.values()) {
    if (p.reloadUntil && p.reloadUntil <= now) finishReload(p);
    if (p.state === 'downed' && !p.npc) { // v48: ciała policjantów NPC sprząta npcPolice.js
      const limit = p.team === TEAMS.THIEVES ? g.cfg.thiefDownedSec : g.cfg.policeDownedSec;
      if (now - p.downedAt >= limit) {
        if (p.team === TEAMS.THIEVES) g._arrests.eliminate(g, p, null, 'bleed');
        else respawnAtBase(g, p, 'Wracasz do służby w komendzie.');
      }
    }
  }
}

// Policja wraca do komendy, złodziej do NAJBLIŻSZEJ kryjówki (od miejsca, gdzie padł).
export function respawnAtBase(g, p, text) {
  g.releaseCarried(p);
  const b = g.homeOf(p);
  p.state = 'alive'; p.hp = g.cfg.playerHp; p.armor = 0;
  p.stunnedUntil = 0; p.downedBy = null; p.life++;
  g.toSpawn(p, b);
  if (text) g.notifyPlayer(p, { kind: 'info', text });
}

// v20: śmierć bez udziału policji – upadek z wysokości (skok z dachu bez lotni). v46: morze już nie zabija, pływa się.
// Złodziej traci gotówkę przy sobie (inaczej skok byłby darmowym „teleportem” z łupem do kryjówki).
export function accidentDeath(g, p) {
  if (p.state !== 'alive') return;
  g._heists.cancelFor(g, p, 'downed');
  if (p.vehicleId) g._vehicles.exit(g, p, true);
  g.fx({ k: 'accident', why: 'fall', x: p.x, y: p.y, z: p.z, pid: p.id });
  g.stats.accidents = (g.stats.accidents || 0) + 1;
  const what = 'Skoczyłeś z wysokości bez lotni i zginąłeś';
  if (p.team === TEAMS.THIEVES) {
    const jewels = g._jeweler.takeJewels(g, p) + g._kombajn.takeLoot(p), lost = (p.money || 0) + jewels; // v42: biżuteria przepada razem z gotówką
    p.money = 0; p.jwLoot = 0; g.stats.lostLoot += lost;
    respawnAtBase(g, p, `${what}! ${lost ? `Przepadło ${'$' + Math.round(lost).toLocaleString('pl-PL')} ${jewels ? 'w gotówce i łupie' : 'gotówki przy sobie'}. ` : ''}Wracasz do kryjówki.`);
    g.notifyTeam(TEAMS.POLICE, { kind: 'info', text: `${p.name} zginął – upadek z wysokości.` });
  } else respawnAtBase(g, p, `${what}. Wracasz do komendy.`);
  return true;
}

export function shoot(g, p, m) {
  const now = g.now;
  if (p.state !== 'alive' || p.stunnedUntil > now) return;
  if (p.haul != null) return; // v44: ręce zajęte łupem z domku
  if (!p.vehicleId && p.rollUntil > g.now) return; // v68: w przewrocie nie strzela się ani nie bije
  const swim = !p.vehicleId && isSwimming(g.map, p); if (swim && p.cur !== 'crowbar') return; // v46: w wodzie ręce płyną; v55: łomem można rozbić kłódkę łodzi
  if (p.pallet != null) return; // v29: pchając wózek paletowy nie strzela się
  if (p.cur === 'medkit') return useMedkit(g, p);
  const w = WEAPON_BY_ID[p.cur], a = p.weapons[p.cur];
  if (!w || !a) return;
  const veh = p.vehicleId ? g.vehicles.get(p.vehicleId) : null;
  if (veh && veh.driver === p.id) return;           // kierowca nie strzela
  if (veh && w.melee) return;                       // z pojazdu tylko broń palna
  // v27: pasażer zamkniętego pojazdu strzela przez okno swojej burty
  const vdef = veh ? VEHICLE_BY_ID[veh.def] : null, seat = veh ? veh.occupants.indexOf(p.id) : -1;
  const win = veh && canWindowShoot(vdef, seat);
  if (win && !p.npc && !windowAimOk(veh, windowSeat(vdef, seat).side, +m.dx, +m.dz)) return;
  // v43: cios spóźniony w sieci dogania następny – broń biała ma zapas, ale średnie tempo zostaje to samo
  const slot = w.fireInterval * 0.85, slack = w.melee ? Math.min(0.25, slot * 0.4) : 0;
  if (now - p.lastShot < slot - slack) return;
  if (p.reloadUntil > now) return;
  if (!w.melee && a.mag <= 0) return;
  let ox = +m.ox, oy = +m.oy, oz = +m.oz;
  let dx = +m.dx, dy = +m.dy, dz = +m.dz;
  if (![ox, oy, oz, dx, dy, dz].every(Number.isFinite)) return;
  const len = Math.hypot(dx, dy, dz); if (len < 1e-6) return;
  dx /= len; dy /= len; dz /= len;
  // Początek strzału musi być przy graczu (anty-cheat).
  if (dist(ox, oz, p.x, p.z) > (veh ? 6 : 3) || Math.abs(oy - (p.y + 1.4)) > 4) return;
  // v54: strzał zaczyna się na końcu lufy. Gdy między tułowiem a lufą coś stoi (mur, przeciwnik tuż przed graczem),
  // tor liczy się od tułowia – nie da się strzelać przez ścianę.
  if (!veh && !w.melee) {
    const by = p.y + (p.crouch ? 0.95 : 1.4), bx = ox - p.x, bh = oy - by, bz = oz - p.z, reach = Math.hypot(bx, bh, bz);
    if (reach > 0.05) { const h = raycast(g, p, p.x, by, p.z, bx / reach, bh / reach, bz / reach, reach); if (h) { ox = p.x; oy = by; oz = p.z; } }
  }

  if (veh && throughWall(g.map, p.x, p.z, p.y, ox, oz, p.y)) { ox = p.x; oz = p.z; } // v88: lufa za ścianą, przy której stoi auto – strzał zaczyna się od strzelca i trafia w ścianę

  p.lastShot = w.melee ? Math.max(now, Math.min(p.lastShot, now) + slot) : now;
  if (win) { p.windowUntil = now + (g.cfg.windowOutSec ?? 2.5); p.yaw = Math.atan2(dx, dz); } // wychylony przez okno – widać go i można go trafić; tułów w stronę celu
  if (!w.melee) a.mag--;
  g._kombajn?.noteShot(g, p, w); // v44: strzał albo cios budzi domownika
  if (p.team === TEAMS.THIEVES && w.id !== 'crowbar') p.flaggedUntil = Math.max(p.flaggedUntil, now + 10);
  if (w.id === 'crowbar' && !veh && !g._jeweler?.crowbarHit(g, p, ox, oy, oz, dx, dy, dz, w.range)) g._mission?.crowbarHit(g, p, ox, oy, oz, dx, dy, dz, w.range); // v19: kłódka łodzi / zamek samolotu, v20: gabloty jubilera

  if (swim) return; // v55: w wodzie łom działa tylko na kłódkę

  // v67: chwila, którą strzelający widział na ekranie (pieszy cel jest rysowany z opóźnieniem)
  const seen = !w.melee && Number.isFinite(m.vt) ? Math.max(now - g.cfg.viewLagMax, Math.min(now, m.vt)) : null;
  const tracers = [], fell = new Set(); // v34: fell – powaleni tym strzałem (reszta śrutu ich nie dobija)
  for (let i = 0; i < w.pellets; i++) {
    let ddx = dx, ddy = dy, ddz = dz;
    // celowanie z przybliżeniem (PPM) zmniejsza rozrzut o 60% (śrut ze strzelby tylko o 25%)
    const sp = w.spread * (m.ads ? (w.pellets > 1 ? 0.75 : 0.4) : 1) * (p.crouch && !veh ? 0.8 : 1); // kucanie: stabilniej
    if (sp > 0) {
      ddx += (g.random() - 0.5) * 2 * sp; ddy += (g.random() - 0.5) * 2 * sp; ddz += (g.random() - 0.5) * 2 * sp;
      const l = Math.hypot(ddx, ddy, ddz); ddx /= l; ddy /= l; ddz /= l;
    }
    const hit = (w.melee && !veh && meleeHit(g, p, dx, dz, w.range + 0.6)) || raycast(g, p, ox, oy, oz, ddx, ddy, ddz, w.range + (w.melee ? 0.6 : 0), !w.melee && !w.stun, seen);
    const near = p.npc || veh && w.melee || w.melee && hit?.player ? null : w.melee ? meleePed(g, p, dx, dz, w.range + 0.6) : shotPed(g, ox, oy, oz, ddx, ddy, ddz, hit ? hit.t : w.range, seen); // v70: przechodzień bliżej niż to, w co trafiłby strzał
    const ped = near && !(hit && hit.t < near.t) ? near : null;
    const t = ped ? ped.t : hit ? hit.t : w.range;
    tracers.push([r1(ox + ddx * t), r1(oy + ddy * t), r1(oz + ddz * t)]);
    if (ped) { strikePed(g, p, ped.i, w, dx, dz); continue; }
    if (JACK_WEAPONS.includes(w.id) && !veh && !p.npc && !hit?.player && !hit?.wall && carjack.strike(g, p, dx, dz)) continue;
    if (!hit) continue;
    const thick = hit.pane != null && !paneOpen(hit.car, hit.pane); // v50: cała szyba – pęka i osłabia ten pocisk
    if (thick) breakPane(g, hit.car, hit.pane);
    if (hit.player) {
      const zone = w.melee ? 'torso' : hit.zone(); // cios pałką i łomem sam celuje w tułów
      if (w.stun && hit.player.state === 'alive') {
        hit.player.stunnedUntil = now + g.cfg.taserStunSec;
        g._heists.cancelFor(g, hit.player, 'stunned');
        g.notifyPlayer(hit.player, { kind: 'downed', text: `Taser! Jesteś sparaliżowany przez ${g.cfg.taserStunSec} s.` });
      }
      if (!fell.has(hit.player)) {
        const up = hit.player.state === 'alive';
        applyDamage(g, hit.player, w.damage * g.cfg.hitZones[zone] * (thick ? g.cfg.glassDamage ?? 0.5 : 1), p.id, { weapon: w });
        if (up && hit.player.state === 'downed') fell.add(hit.player);
      }
      g.send(p.id, { t: 'hit', pid: hit.player.id, z: zone });
    } else if (hit.vehicle) {
      g._vehicles.damageVehicle(g, hit.vehicle, w.damage * (g.cfg.bulletVehicleDamage ?? 0.8) * bulletFactor(hit.vehicle.tune), p.id); // v25: pancerz z tuningu
      g.send(p.id, { t: 'hit', vid: hit.vehicle.id });
    }
  }
  for (const q of g.players.values()) if (q.connected && !q.npc && (g.same(q, p) || q.cctv != null || dist(q.x, q.z, p.x, p.z) < SHOT_SEND)) g.send(q.id, { t: 'shot', by: p.id, w: w.id, o: [r1(ox), r1(oy), r1(oz)], e: tracers });
  if (!w.melee) g.npcs?.panic(ox, oz, 70, now);
}

// v63: cios pałką / łomem trafia najbliższego przeciwnika przed graczem, a nie tylko tego, kto stoi dokładnie na linii kamery
// (klient bije zawsze poziomo, więc przy stoku, kucaniu i lekkim skręcie ciosy przechodziły obok). Ściana i auto zasłaniają.
export const MELEE_ARC = 0.96; // rad (~55°) w każdą stronę
function meleeHit(g, p, dx, dz, reach) {
  const l = Math.hypot(dx, dz); if (l < 1e-6) return null;
  const y0 = p.y + (p.crouch ? 0.95 : 1.4), near = [];
  for (const q of g.players.values()) {
    if (g.same(q, p) || !q.connected || q.state !== 'alive') continue;
    const vx = q.x - p.x, vz = q.z - p.z, d = Math.hypot(vx, vz);
    if (d > reach || Math.abs(q.y - p.y) > 1.6) continue;
    if (d > 0.3 && (vx * dx + vz * dz) / (d * l) < Math.cos(MELEE_ARC)) continue;
    near.push({ q, d });
  }
  for (const { q } of near.sort((a, b) => a.d - b.d)) {
    const vx = q.x - p.x, vy = q.y + (q.crouch ? 0.5 : 0.9) - y0, vz = q.z - p.z, n = Math.hypot(vx, vy, vz) || 1;
    const h = raycast(g, p, p.x, y0, p.z, vx / n, vy / n, vz / n, reach);
    if (h?.player === q) return h;
  }
  return null;
}

// v70: przechodnie – kula powala na dobre, łom i pałka przewracają na kilka sekund, taser na krócej
function shotPed(g, ox, oy, oz, dx, dy, dz, range, seen) {
  let best = null; const lag = seen == null ? 0 : g.now - seen; // na ekranie strzelającego przechodzień jest tam, gdzie był chwilę temu
  for (const q of g.npcs?.peds || []) {
    if (Math.abs(q.x - ox) > range + 2 || Math.abs(q.z - oz) > range + 2 || q.deadUntil) continue;
    const down = q.st === PED.DOWN, k = down ? 0 : lag, t = rayPed(q.x - (q.vx || 0) * k, q.rect.y, q.z - (q.vz || 0) * k, down, q.fallDir, ox, oy, oz, dx, dy, dz);
    if (t >= 0 && t < range && (!best || t < best.t)) best = { t, i: q.i };
  }
  return best && !terrainBlocks(g.map, ox, oy, oz, ox + dx * best.t, oy + dy * best.t, oz + dz * best.t) ? best : null;
}
function meleePed(g, p, dx, dz, reach) { // jak meleeHit: najbliższy stojący przed graczem, ściana zasłania
  const l = Math.hypot(dx, dz), y0 = p.y + (p.crouch ? 0.95 : 1.4); let best = null; if (l < 1e-6) return null;
  for (const q of g.npcs?.peds || []) {
    const vx = q.x - p.x, vz = q.z - p.z, d = Math.hypot(vx, vz);
    if (d > reach || q.st === PED.DOWN || Math.abs(q.rect.y - p.y) > 1.6 || best && d >= best.t || d > 0.3 && (vx * dx + vz * dz) / (d * l) < Math.cos(MELEE_ARC)) continue;
    const n = Math.hypot(vx, q.rect.y + 0.9 - y0, vz) || 1, h = raycast(g, p, p.x, y0, p.z, vx / n, (q.rect.y + 0.9 - y0) / n, vz / n, n);
    if (!h) best = { t: d, i: q.i };
  }
  return best;
}
function strikePed(g, p, i, w, dx, dz) {
  const q = g.npcs.peds[i], lying = q.fallUntil > g.now, r = g.npcs.strikePed(i, dx, dz, g.now, { kill: !w.melee && !w.stun, sec: w.stun ? g.cfg.taserStunSec : 9 });
  if (!r) return;
  const H = g.cfg.heat; heat.add(g, p, r === 'kill' ? H.pedKill - (lying ? H.pedHit : 0) : H.pedHit);
  if (w.melee) g.npcs.panic(q.x, q.z, 25, g.now);
  g.send(p.id, { t: 'hit', ped: i });
}

// v50: szyby w autach. v.gb – maska zbitych szyb (numery: PANE w shared/vehicles.js).
export const paneOpen = (v, pane) => !!((v.gb || 0) & (1 << pane));
export function breakPane(g, v, pane) {
  if (paneOpen(v, pane)) return;
  v.gb = (v.gb || 0) | (1 << pane);
  const q = panePos(VEHICLE_BY_ID[v.def], v, pane), r = (n) => Math.round(n * 100) / 100;
  g.fx({ k: 'pane', vid: v.id, pane, x: r(q.x), y: r(q.y), z: r(q.z) });
}

// v67: gdzie są teraz głowa i tułów postaci (pieszo, w wodzie, w locie albo na motocyklu)
function bodyOf(g, q, at, wet, lift) {
  const v = q.vehicleId ? g.vehicles.get(q.vehicleId) : null;
  if (v) return riderAt(VEHICLE_BY_ID[v.def], v, v.occupants.indexOf(q.id));
  const pose = q.glide ? (hasItem(q, 'paraglider') ? 'para' : 'hang') : wet ? swimPose(q.speed) : q.crouch ? 'crouch' : 'stand';
  return bodyAt(pose, { x: at.x, y: at.y + lift, z: at.z, yaw: at.yaw });
}

// Najbliższe trafienie: wrogi gracz, wrogi pojazd albo budynek (blokuje).
export function raycast(g, p, ox, oy, oz, dx, dy, dz, range, gun = false, seen = null) {
  let best = null;
  const seatHits = []; // v50: siedzący za szybą (gun – tylko ostra amunicja; taser i pałka przez szybę nie sięgają)
  const winHits = []; // v27: pasażerowie wychyleni przez okno
  for (const q of g.players.values()) {
    if (g.same(q, p) || !q.connected || q.state === 'jailed') continue;
    if (q.vehicleId) {
      const v = g.vehicles.get(q.vehicleId), def = v && VEHICLE_BY_ID[v.def];
      if (v && def.kind !== 'moto' && !def.open) {
        // w aucie/heli chroni karoseria – chyba że pasażer wychyla się przez okno (v27): wtedy trafić można tułów w oknie
        const seat = v.occupants.indexOf(q.id);
        if (gun && !(q.windowUntil > g.now)) {
          const sea = def.kind === 'boat' ? { ...v, y: v.y + hullOnWave(g.map, v.x, v.z, v.yaw, g.cfg.roundDurationSec - g.timeLeft).y } : v; // łódź kołysze się na fali
          const h = seatHit(def, sea, seat, ox, oy, oz, dx, dy, dz);
          if (h && h.t <= range) seatHits.push({ t: h.t, player: q, pane: h.pane, car: v, zone: () => h.zone });
        }
        if (!(q.windowUntil > g.now) || !canWindowShoot(def, seat)) continue;
        const wp = windowPos(v, def, seat, 0.2);
        const t = rayCapsuleY(ox, oy, oz, dx, dy, dz, wp.x, wp.y - 0.35, wp.y + 0.45, wp.z, g.cfg.hitBoxR * 0.75);
        if (t >= 0 && t <= range) { const zone = () => zoneOf(leanAt(def, v, seat), ox, oy, oz, dx, dy, dz); winHits.push({ t, player: q, vid: v.id, zone }); if (!best || t < best.t) best = { t, player: q, zone }; }
        continue;
      }
    }
    const cr = q.crouch && !q.vehicleId;
    const at = q.vehicleId ? q : g.whereWas(q, seen), wet = !q.vehicleId && isSwimming(g.map, at);
    const lift = wet ? waveHeight(g.map, at.x, at.z, g.cfg.roundDurationSec - g.timeLeft) : 0, y0 = at.y + (q.vehicleId ? 0.4 : lift); // v50: pływak unosi się na fali
    let t = rayCapsuleY(ox, oy, oz, dx, dy, dz, at.x, y0 + (cr ? CROUCH_A : BODY_A), y0 + (cr ? CROUCH_B : BODY_B), at.z, cr ? g.cfg.hitBoxCrouchR : g.cfg.hitBoxR);
    if (cr && t < 0 && !wet) t = crouchHead(at, ox, oy, oz, dx, dy, dz);
    if (t >= 0 && t <= range && (!best || t < best.t)) best = { t, player: q, zone: () => zoneOf(bodyOf(g, q, at, wet, lift), ox, oy, oz, dx, dy, dz) };
  }
  for (const v of g.vehicles.values()) {
    if (g._vehicles.friendly(g, v, p)) continue; // własne auto (albo prowadzone przez kolegę)
    const def = VEHICLE_BY_ID[v.def];
    const r = vehicleRadius(def) * (def.kind === 'moto' ? 0.6 : 0.85);
    const t = raySphere(ox, oy, oz, dx, dy, dz, v.x, v.y + (def.kind === 'heli' ? 2 : 0.9), v.z, r);
    if (t >= 0 && t <= range && (!best || t < best.t)) best = { t, vehicle: v };
  }
  // v27: kula, która trafia w auto tuż przy wychylonym pasażerze, trafia pasażera (karoseria go nie zasłania)
  if (best?.vehicle) { const w = winHits.find((h) => h.vid === best.vehicle.id && h.t <= best.t + 2.5); if (w) best = { t: w.t, player: w.player, zone: w.zone }; }
  // v50: kula leci przez szybę do kabiny – trafia siedzącego, a jeśli nikogo tam nie ma, zbija samą szybę
  if (best?.vehicle && gun) {
    const v = best.vehicle, h = seatHits.filter((q) => q.car === v).sort((a, b) => a.t - b.t)[0];
    if (h) best = h;
    else { const q = paneHit(VEHICLE_BY_ID[v.def], v, ox, oy, oz, dx, dy, dz); if (q && q.t <= range) best = { ...best, t: Math.max(best.t, q.t), pane: q.pane, car: v }; }
  }
  const maxT = best ? best.t : range;
  const ex = ox + dx * maxT, ez = oz + dz * maxT;
  for (const c of collidersInBox(g.map, Math.min(ox, ex), Math.min(oz, ez), Math.max(ox, ex), Math.max(oz, ez))) {
    if (c.fence) continue; // v45: płot zatrzymuje ludzi i auta, kule nie
    const t = rayCollider(ox, oy, oz, dx, dy, dz, c);
    if (t >= 0 && t < maxT - 0.01 && (!best || t < best.t)) best = { t, wall: true };
  }
  if (best && !best.wall && terrainBlocks(g.map, ox, oy, oz, ox + dx * best.t, oy + dy * best.t, oz + dz * best.t)) return { t: best.t, wall: true };
  return best;
}

export function applyDamage(g, q, amount, byId, info = {}) {
  if (q.state === 'jailed' || amount <= 0) return;
  const by = byId ? g.players.get(byId) : null;
  if (by && q.state === 'alive' && q.team === TEAMS.POLICE) heat.add(g, by, g.cfg.heat.copHurt * Math.min(amount, q.hp) / 100); // v69
  if (q.npc) g._npcPolice.onHit(g, q, by); // v48
  // Policjant dobija POWALONEGO złodzieja bronią ostrą -> eliminacja (30% gotówki).
  // Taser i pałka nie zabijają – żeby dostać 60%, trzeba złodzieja skuć kajdankami.
  if (q.state === 'downed') {
    const lethal = info.weapon ? !info.weapon.stun && !info.weapon.melee : !info.explosion;
    if (q.team === TEAMS.THIEVES && by && !g.same(by, q) && lethal) g._arrests.eliminate(g, q, by, 'shot');
    return;
  }
  const vest = Math.min(q.armor || 0, amount); // v67: najpierw pancerz, potem zdrowie
  if (vest > 0) { q.armor -= vest; amount -= vest; }
  q.hp -= amount;
  if (q.team === TEAMS.THIEVES && by) q.flaggedUntil = Math.max(q.flaggedUntil, g.now + 5);
  if (q.hp > 0) return;
  q.hp = 0; q.armor = 0; q.state = 'downed'; q.downedAt = g.now; q.reloadUntil = 0;
  q.fallDir = by && dist(by.x, by.z, q.x, q.z) > 0.05 ? Math.atan2(q.x - by.x, q.z - by.z) : q.yaw + Math.PI; q.fallShot = !!info.weapon && !info.weapon.melee; // v70: pada w stronę, w którą pchnął go cios
  if (by) by.downs++;
  if (by && !g.same(by, q)) heat.add(g, by, q.team === TEAMS.POLICE ? g.cfg.heat.copKill : g.cfg.heat.rivalKill);
  q.timesDowned = (q.timesDowned || 0) + 1; // v25: ranking
  q.downedBy = by && !g.same(by, q) ? by.id : null;
  if (by) g._mission?.noteThiefDowned(g, q, by); // v24: powalony złodziej robił misję → nagroda za udaremnienie
  g._heists.cancelFor(g, q, 'downed');
  if (q.vehicleId) g._vehicles.exit(g, q, true);
  const who = by ? by.name : 'wypadek';
  if (q.team === TEAMS.THIEVES) {
    g.notifyTeam(TEAMS.POLICE, { kind: 'downed', text: `${q.name} powalony (${who}). Skuj go lub traf ponownie!`, ...(by || !g.cfg.crews || heat.level(q) ? { x: q.x, z: q.z } : null), pid: q.id });
    g.notifyPlayer(q, { kind: 'downed', text: `Jesteś powalony! ${g.cfg.crews ? 'Wróg może cię dobić i zabrać część gotówki.' : 'Policja może cię skuć.'} Za ${g.cfg.thiefDownedSec} s wrócisz do bazy.` });
  } else {
    g.notifyPlayer(q, { kind: 'downed', text: `Jesteś powalony. Powrót do siedziby za ${g.cfg.policeDownedSec} s.` });
    g.notifyTeam(TEAMS.POLICE, { kind: 'info', text: `${q.name} ranny (${who}).`, x: q.x, z: q.z });
  }
}

export function refillAll(p) {
  // dokupione magazynki (v12, bez limitu) nie przepadają – zapas uzupełnia się tylko do pełna
  for (const [id, a] of Object.entries(p.weapons)) { const w = WEAPON_BY_ID[id]; a.mag = w.mag; a.reserve = Math.max(a.reserve, maxReserve(w)); }
}

function useMedkit(g, p) {
  const now = g.now;
  if (now - p.lastShot < 1) return;
  if (p.hp >= g.cfg.playerHp) return g.notifyPlayer(p, { kind: 'error', text: 'Masz pełne zdrowie.' });
  if (!useOne(p, 'medkit')) return;
  p.lastShot = now;
  p.hp = Math.min(g.cfg.playerHp, p.hp + (ITEM_BY_ID.medkit.heal || 50));
  if (!hasItem(p, 'medkit')) p.cur = null;
  g.notifyPlayer(p, { kind: 'info', text: `Apteczka: +${ITEM_BY_ID.medkit.heal} HP.` });
}

function r1(v) { return Math.round(v * 10) / 10; }
