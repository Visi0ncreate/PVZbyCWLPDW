// Napady: 20 s z łomem w strefie, alarm dla policji po 5 s, cooldown obiektu.
import { dist } from '../../shared/geom.js';
import { TEAMS } from '../../shared/config.js';

export function targetNear(g, p) {
  let best = null, bd = Infinity;
  for (const t of g.map.targets) { const d = dist(p.x, p.z, t.x, t.z); if (d < bd) { bd = d; best = t; } }
  return best && bd <= g.cfg.heistRadius ? best : null;
}

export function tryStart(g, p) {
  const t = targetNear(g, p);
  if (!t) return;
  if (p.vehicleId) return g.notifyPlayer(p, { kind: 'error', text: 'Wysiądź z pojazdu, żeby zacząć napad.' });
  if (p.cur !== 'crowbar') return g.notifyPlayer(p, { kind: 'error', text: 'Do napadu potrzebujesz łomu w ręku [1].' });
  if (g.heists.has(t.id)) return g.notifyPlayer(p, { kind: 'error', text: 'Tu już trwa napad.' });
  const ready = g.targetReadyAt.get(t.id) || 0;
  if (ready > g.now) return g.notifyPlayer(p, { kind: 'error', text: `Ten obiekt jest pusty. Spróbuj za ${Math.ceil(ready - g.now)} s.` });
  for (const h of g.heists.values()) if (h.thiefId === p.id) return;
  g.heists.set(t.id, { targetId: t.id, thiefId: p.id, startedAt: g.now, alerted: false });
  g.notifyPlayer(p, { kind: 'heist', text: `Napad: ${t.name}. Zostań w strefie z łomem przez ${g.cfg.heistDurationSec} s!`, tg: t.id });
}

export function cancelFor(g, p, why) {
  for (const h of g.heists.values()) if (h.thiefId === p.id) fail(g, h, why);
}

function fail(g, h, why) {
  g.heists.delete(h.targetId);
  g.stats.heistsFailed++;
  const t = g.map.targets[h.targetId];
  const p = g.players.get(h.thiefId);
  const reasons = { left: 'opuściłeś strefę', downed: 'zostałeś powalony', arrested: 'zostałeś zatrzymany', weapon: 'schowałeś łom', vehicle: 'wsiadłeś do pojazdu', disconnect: 'rozłączenie', stunned: 'trafił cię taser' };
  if (p) g.notifyPlayer(p, { kind: 'heistFail', text: `Napad przerwany: ${reasons[why] || why}. Brak łupu.`, tg: t.id });
  if (h.alerted) g.notifyTeam(TEAMS.POLICE, { kind: 'heistEnd', text: `Napad na ${t.name} przerwany.`, tg: t.id, x: t.x, z: t.z });
}

export function update(g, now) {
  for (const h of [...g.heists.values()]) {
    const p = g.players.get(h.thiefId);
    const t = g.map.targets[h.targetId];
    if (!p || !p.connected) { fail(g, h, 'disconnect'); continue; }
    if (p.state === 'downed') { fail(g, h, 'downed'); continue; }
    if (p.state === 'jailed') { fail(g, h, 'arrested'); continue; }
    if (p.vehicleId) { fail(g, h, 'vehicle'); continue; }
    if (p.cur !== 'crowbar') { fail(g, h, 'weapon'); continue; }
    if (dist(p.x, p.z, t.x, t.z) > g.cfg.heistRadius + 0.5) { fail(g, h, 'left'); continue; }
    const el = now - h.startedAt;
    if (!h.alerted && el >= g.cfg.heistAlertAfterSec) {
      h.alerted = true;
      const town = g.map.towns[t.townId];
      g.notifyTeam(TEAMS.POLICE, { kind: 'heistAlert', text: `ALARM! Napad: ${t.name} w miasteczku ${town.name}.`, tg: t.id, x: t.x, z: t.z, ttl: 40 });
      g.notifyPlayer(p, { kind: 'warn', text: 'Cichy alarm! Policja wie o napadzie.' });
      p.flaggedUntil = Math.max(p.flaggedUntil, now + 25);
    }
    if (el >= g.cfg.heistDurationSec) {
      g.heists.delete(h.targetId);
      const [lo, hi] = t.type === 'pawn' ? g.cfg.lootPawn : g.cfg.lootShop;
      const loot = Math.round((lo + g.random() * (hi - lo)) / 50) * 50;
      p.money += loot; p.stolen += loot; p.heistsDone++;
      g.stats.totalLoot += loot; g.stats.heists++;
      g.targetReadyAt.set(t.id, now + g.cfg.heistCooldownSec);
      g.notifyPlayer(p, { kind: 'loot', text: `Udany napad! +$${loot.toLocaleString('pl-PL')}. Wracaj do kryjówki, zanim cię złapią.`, tg: t.id });
      g.notifyTeam(TEAMS.THIEVES, { kind: 'teamLoot', text: `${p.name} obrobił: ${t.name} (+$${loot.toLocaleString('pl-PL')}).` });
      g.notifyTeam(TEAMS.POLICE, { kind: 'heistEnd', text: `Złodziej uciekł z łupem z: ${t.name}!`, tg: t.id, x: t.x, z: t.z });
    }
  }
}
