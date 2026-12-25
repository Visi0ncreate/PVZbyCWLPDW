// v69: obława – osobny pasek 0–5 każdego złodzieja (p.heat). Podnoszą go napady, misje i zabójstwa (kwoty: heat w shared/config.js).
//  – przestępstwo trafia najpierw do p.heatIn i dolewa się do paska powoli, a nie skokiem;
//  – pasek maleje, gdy złodziej zgubił policję (nie jest w pościgu) i nie robi akurat zgłoszonego napadu ani misji;
//  – poziom = zaczęty odcinek paska: 0 = czysty, 0,1–1 = 1, … 4,1–5 = 5.
// Tryb 1: od poziomu zależy, co policja widzi na mapie (heatMap). Tryb 2: jak mocno goni policja NPC (heatPolice, npcPolice.js).
import { TEAMS } from '../../shared/config.js';

export const HEAT_MAX = 5;
export const level = (p) => (p.heat > 1e-6 ? Math.min(HEAT_MAX, Math.ceil(p.heat - 1e-6)) : p.heatIn > 0 ? 1 : 0);

export function add(g, p, amount) {
  if (!p || p.team !== TEAMS.THIEVES || p.state === 'jailed' || !(amount > 0)) return;
  p.heatIn = Math.min(HEAT_MAX - p.heat, p.heatIn + amount);
  p.heatAt = g.now;
}
export function addAll(g, ids, amount) { for (const id of new Set(ids)) if (id) add(g, g.players.get(id), amount); }
export function clear(p) { p.heat = 0; p.heatIn = 0; p.ping = null; p.heatTop = false; }

// Złodziej robi coś, o czym policja właśnie wie: zgłoszony napad albo jedzie zgłoszonym pojazdem z misji.
export function onJob(g, p) {
  for (const h of g.heists.values()) if (h.thiefId === p.id && h.alerted) return true;
  const v = p.vehicleId && g.vehicles.get(p.vehicleId), key = v && v.mission && g._mission.missionKeyOfVehicle(v);
  return !!(key && (g[key]?.alerted || g[key]?.planeAlerted));
}

export function update(g, now, dt) {
  for (const p of g.players.values()) {
    if (p.team !== TEAMS.THIEVES) continue;
    if (p.heatIn > 0) {
      const d = Math.min(p.heatIn, g.cfg.heatFillPerSec * dt);
      p.heat = Math.min(HEAT_MAX, p.heat + d); p.heatIn = p.heatIn - d < 1e-9 ? 0 : p.heatIn - d;
    } else if (p.heat > 0 && p.chaseUntil <= now && now - p.heatAt > g.cfg.heatCalmSec && !onJob(g, p)) p.heat = Math.max(0, p.heat - dt / g.cfg.heatDecaySec);
    const lv = level(p);
    if (lv === HEAT_MAX && !p.heatTop) {
      p.heatTop = true;
      g.notifyPlayer(p, { kind: 'warn', text: g.cfg.crews ? 'Obława na poziomie 5! Ściga cię cała policja i cały czas wie, gdzie jesteś.' : 'Obława na poziomie 5! Policja cały czas widzi cię na mapie.' });
      if (!g.cfg.crews) g.notifyTeam(TEAMS.POLICE, { kind: 'info', text: `OBŁAWA, poziom 5: ${p.name}. Widać go cały czas na mapie [M].` });
    } else if (lv < HEAT_MAX - 1) p.heatTop = false;
    if (!g.cfg.crews) ping(g, p, lv, now);
  }
}

// Ostatni meldunek o złodzieju dla policji: koło, w którym był w chwili wysłania. Im wyższy poziom, tym częściej i dokładniej.
function ping(g, p, lv, now) {
  const M = g.cfg.heatMap[lv];
  if (!M || M.live || !p.connected) { p.ping = null; p.pingLv = lv; return; }
  if (p.ping && lv <= p.pingLv && now < p.ping.at + M.every) { p.pingLv = lv; return; }
  const a = g.random() * Math.PI * 2, d = Math.sqrt(g.random()) * M.r * 0.8;
  p.ping = { n: p.pingN = (p.pingN || 0) + 1, at: now, x: Math.round(p.x + Math.sin(a) * d), z: Math.round(p.z + Math.cos(a) * d), r: M.r };
  p.pingLv = lv;
}

// Dla policjanta: poszukiwani złodzieje. Kto ma poziom 0, tego tu nie ma.
export function wantedList(g) {
  const out = [];
  for (const p of g.players.values()) {
    if (p.team !== TEAMS.THIEVES || !p.connected || p.state === 'jailed') continue;
    const lv = level(p); if (!lv) continue;
    out.push(p.ping ? { id: p.id, lv, n: p.ping.n, x: p.ping.x, z: p.ping.z, r: p.ping.r } : { id: p.id, lv });
  }
  return out;
}
