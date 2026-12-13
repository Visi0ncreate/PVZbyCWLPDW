// Zatrzymania, areszt, kaucja, reflektor helikoptera.
import { dist } from '../../shared/geom.js';
import { TEAMS } from '../../shared/config.js';
import { VEHICLE_BY_ID } from '../../shared/vehicles.js';

export function bailAmount(g, thief) {
  return Math.max(g.cfg.bailMin, Math.round((thief.stolen * g.cfg.bailShare) / 50) * 50);
}

// Kajdanki: policjant z pałką/kajdankami, złodziej powalony lub osłabiony.
export function tryCuff(g, cop) {
  if (cop.team !== TEAMS.POLICE || cop.state !== 'alive' || cop.vehicleId) return;
  if (!cop.weapons.baton) {
    // bez kajdanek można skuć tylko strzałem w powalonego – podpowiedź
    const any = [...g.players.values()].some((q) => q.team === TEAMS.THIEVES && q.state === 'downed' && dist(q.x, q.z, cop.x, cop.z) < g.cfg.cuffRange);
    if (any) g.notifyPlayer(cop, { kind: 'error', text: 'Nie masz kajdanek (sklep z bronią). Traf powalonego złodzieja, aby go zatrzymać.' });
    return;
  }
  let target = null, bd = Infinity;
  for (const q of g.players.values()) {
    if (q.team !== TEAMS.THIEVES || !q.connected || q.vehicleId) continue;
    if (!(q.state === 'downed' || (q.state === 'alive' && q.hp <= g.cfg.cuffHpThreshold))) continue;
    const d = dist(q.x, q.z, cop.x, cop.z);
    if (d <= g.cfg.cuffRange && d < bd) { bd = d; target = q; }
  }
  if (target) arrest(g, target, cop);
}

export function arrest(g, thief, cop) {
  if (thief.state === 'jailed') return;
  g._heists.cancelFor(g, thief, 'arrested');
  if (thief.vehicleId) g._vehicles.exit(g, thief, true);
  const seized = thief.money;
  thief.money = 0;
  const reward = g.cfg.arrestBaseReward + Math.round(seized * g.cfg.arrestCashShare);
  cop.money += reward; cop.arrests++; cop.seized += seized;
  thief.state = 'jailed'; thief.jailedAt = g.now; thief.hp = g.cfg.playerHp; thief.reloadUntil = 0;
  g.stats.arrests++;
  const j = g.map.bases.police.jail;
  g.teleport(thief, j.x + (g.random() - 0.5) * (j.w - 4), 0, j.z + (g.random() - 0.5) * (j.d - 4), 0);
  g.notifyTeam(TEAMS.POLICE, { kind: 'arrest', text: `${cop.name} zatrzymał: ${thief.name}. Nagroda +$${reward.toLocaleString('pl-PL')} (przejęto $${seized.toLocaleString('pl-PL')}).` });
  g.notifyTeam(TEAMS.THIEVES, { kind: 'arrest', text: `${thief.name} trafił do aresztu! Kaucja: $${bailAmount(g, thief).toLocaleString('pl-PL')} [B].`, pid: thief.id });
}

export function payBail(g, payer, targetId) {
  if (payer.team !== TEAMS.THIEVES) return;
  const t = g.players.get(targetId);
  if (!t || t.team !== TEAMS.THIEVES || t.state !== 'jailed') return;
  const amount = bailAmount(g, t);
  if (!g.spend(payer, amount)) return g.notifyPlayer(payer, { kind: 'error', text: `Kaucja wynosi $${amount.toLocaleString('pl-PL')}. Za mało pieniędzy.` });
  payer.bailsPaid++;
  g.stats.bails++;
  release(g, t);
  g.notifyAll({ kind: 'bail', text: `${t.name} wyszedł za kaucją $${amount.toLocaleString('pl-PL')}${payer === t ? '' : ` (płaci ${payer.name})`}.` });
}

export function release(g, t) {
  const b = g.map.bases.thieves;
  t.state = 'alive'; t.hp = g.cfg.playerHp;
  g.teleport(t, b.spawn.x + (g.random() - 0.5) * 6, 0, b.spawn.z + (g.random() - 0.5) * 6, b.facing);
}

export function update(g, now) {
  // reflektor helikoptera policji
  for (const v of g.vehicles.values()) {
    const def = VEHICLE_BY_ID[v.def];
    if (!def.spotlight || !v.driver || v.y < g.cfg.spotlightMinAltitude) continue;
    for (const q of g.players.values()) {
      if (q.team !== TEAMS.THIEVES || q.state === 'jailed' || !q.connected) continue;
      if (dist(q.x, q.z, v.x, v.z) <= g.cfg.spotlightRadius + v.y * 0.15) {
        if (q.spottedUntil < now) g.notifyTeam(TEAMS.POLICE, { kind: 'spot', text: `Reflektor: widać ${q.name}!`, x: q.x, z: q.z, pid: q.id, ttl: 6 });
        q.spottedUntil = now + 4;
      }
    }
  }
  if (g.cfg.jailAutoReleaseSec > 0) {
    for (const q of g.players.values()) if (q.state === 'jailed' && now - q.jailedAt >= g.cfg.jailAutoReleaseSec) release(g, q);
  }
}
