// v69: obława (od v77 tylko w trybie 2, z ekipami złodziei i policją NPC) – osobny pasek 0–5 każdego złodzieja (p.heat). Podnoszą go napady, misje i zabójstwa (kwoty: heat w shared/config.js).
//  – przestępstwo trafia najpierw do p.heatIn i dolewa się do paska powoli, a nie skokiem;
//  – pasek maleje, gdy złodziej zgubił policję (nie jest w pościgu) i nie robi akurat zgłoszonego napadu ani misji;
//  – poziom = zaczęty odcinek paska: 0 = czysty, 0,1–1 = 1, … 4,1–5 = 5.
// Od poziomu zależy, jak mocno goni policja NPC (heatPolice, npcPolice.js). W trybie 1 paska nie ma, a policja widzi złodzieja z bliska i w reflektorze.
import { TEAMS } from '../../shared/config.js';

export const HEAT_MAX = 5;
export const level = (p) => (p.heat > 1e-6 ? Math.min(HEAT_MAX, Math.ceil(p.heat - 1e-6)) : p.heatIn > 0 ? 1 : 0);

export function add(g, p, amount) {
  if (!g.cfg.crews || !p || p.team !== TEAMS.THIEVES || p.state === 'jailed' || !(amount > 0)) return;
  p.heatIn = Math.min(HEAT_MAX - p.heat, p.heatIn + amount);
  p.heatAt = g.now;
}
export function addAll(g, ids, amount) { for (const id of new Set(ids)) if (id) add(g, g.players.get(id), amount); }
export function clear(p) { p.heat = 0; p.heatIn = 0; p.heatTop = false; }

// Złodziej robi coś, o czym policja właśnie wie: zgłoszony napad albo jedzie zgłoszonym pojazdem z misji.
export function onJob(g, p) {
  for (const h of g.heists.values()) if (h.thiefId === p.id && h.alerted) return true;
  const v = p.vehicleId && g.vehicles.get(p.vehicleId), key = v && v.mission && g._mission.missionKeyOfVehicle(v);
  return !!(key && (g[key]?.alerted || g[key]?.planeAlerted));
}

export function update(g, now, dt) {
  if (!g.cfg.crews) return;
  for (const p of g.players.values()) {
    if (p.team !== TEAMS.THIEVES) continue;
    if (p.heatIn > 0) {
      const d = Math.min(p.heatIn, g.cfg.heatFillPerSec * dt);
      p.heat = Math.min(HEAT_MAX, p.heat + d); p.heatIn = p.heatIn - d < 1e-9 ? 0 : p.heatIn - d;
    } else if (p.heat > 0 && p.chaseUntil <= now && now - p.heatAt > g.cfg.heatCalmSec && !onJob(g, p)) p.heat = Math.max(0, p.heat - dt / g.cfg.heatDecaySec);
    const lv = level(p);
    if (lv === HEAT_MAX && !p.heatTop) {
      p.heatTop = true;
      g.notifyPlayer(p, { kind: 'warn', text: 'Obława na poziomie 5! Ściga cię cała policja i cały czas wie, gdzie jesteś.' });
    } else if (lv < HEAT_MAX - 1) p.heatTop = false;
  }
}
