// Zatrzymania, eliminacje, więzienie (odsiadka), odbijanie kolegów, kaucja, reflektor helikoptera.
//
// Rozliczenie gotówki złodzieja (settle) dzieje się DOKŁADNIE RAZ na "życie" złodzieja:
// p.life rośnie przy każdym powrocie do gry, a p.settledLife zapamiętuje, które życie
// zostało już rozliczone. Dzięki temu np. dobicie + wykrwawienie w tym samym ticku
// albo dwóch policjantów skuwających naraz nie da podwójnej nagrody.
import { dist, sameFloor } from '../../shared/geom.js';
import { TEAMS } from '../../shared/config.js';
import { VEHICLE_BY_ID } from '../../shared/vehicles.js';
import { heightAt } from '../../shared/map.js';
import { hasItem } from './inventory.js';
import * as heat from './heat.js'; // v69
import { noteThiefStopped as lysyStopped } from './lysy.js';

const fmt = (v) => '$' + Math.round(v).toLocaleString('pl-PL');

export function bailAmount(g, thief) {
  if (g.cfg.bailOfThreshold > 0) return Math.round((g.cfg.lootThreshold * g.cfg.bailOfThreshold) / 50) * 50;
  return Math.max(g.cfg.bailMin, Math.round((thief.stolen * g.cfg.bailShare) / 50) * 50);
}

export function sentenceFor(g, seized) {
  return Math.min(g.cfg.jailMaxSec, g.cfg.jailBaseSec + Math.floor(seized / 1000) * g.cfg.jailPerThousandSec);
}

// Rozlicza niezabezpieczoną gotówkę złodzieja. Zwraca { seized, reward, heist } albo null (już rozliczone).
// v20b: jeśli złodziej był w trakcie napadu (heist = activeHeistValue sprzed przerwania), policjant dostaje
// heistShare × wartość napadu, a zwykły % (share) tylko od reszty gotówki.
export function settle(g, thief, cop, share, heist = null, heistShare = 0) {
  if (thief.settledLife === thief.life) return null;
  thief.settledLife = thief.life;
  const jewels = g._jeweler.takeJewels(g, thief) + g._kombajn.takeLoot(thief); // v42: biżuteria od jubilera i rzeczy z domku przepadają i liczą się jak gotówka
  const seized = Math.max(0, Math.floor(thief.money)) + jewels;
  thief.money = 0; thief.jwLoot = 0; thief.heistBroken = null;
  let reward = 0, bonus = 0;
  if (cop && !g.same(cop, thief)) { // v48: w trybie z ekipami łup zabiera też wroga ekipa
    const hv = heist && heist.value > 0 ? heist : null;
    bonus = hv ? Math.floor(hv.value * heistShare) : 0;
    reward = Math.floor((seized - (hv ? Math.min(seized, hv.cash) : 0)) * share) + bonus;
    cop.money += reward; cop.seized += seized;
  }
  g.stats.lostLoot += seized;
  return { seized, jewels, reward, bonus, heistValue: heist?.value || 0 };
}
const seizedText = (s) => fmt(s.seized) + (s.jewels ? ` (w tym łup wart ${fmt(s.jewels)})` : '');
const pct = (v) => Math.round(v * 100) + '%';
function rewardText(g, s, share, heistShare) {
  if (!s.bonus) return `nagroda ${pct(share)}: +${fmt(s.reward)}`;
  return `złapany PODCZAS NAPADU (warty ${fmt(s.heistValue)}) – ${pct(heistShare)} napadu: +${fmt(s.reward)}`;
}

// Kajdanki: policjant MUSI mieć kajdanki w ekwipunku; złodziej powalony, sparaliżowany lub osłabiony.
export function cuffTarget(g, cop) {
  let target = null, bd = Infinity;
  for (const q of g.players.values()) {
    if (q.team !== TEAMS.THIEVES || !q.connected || q.vehicleId) continue;
    if (!(q.state === 'downed' || (q.state === 'alive' && (q.hp <= g.cfg.cuffHpThreshold || q.stunnedUntil > g.now)))) continue;
    const d = dist(q.x, q.z, cop.x, cop.z);
    if (d <= g.cfg.cuffRange && d < bd && sameFloor(q, cop) && g._kombajn.sameSide(g, q, cop)) { bd = d; target = q; }
  }
  return target;
}

export function tryCuff(g, cop) {
  if (cop.team !== TEAMS.POLICE || cop.state !== 'alive' || cop.vehicleId) return;
  const target = cuffTarget(g, cop);
  if (!target) return;
  if (!hasItem(cop, 'cuffs')) return g.notifyPlayer(cop, { kind: 'error', text: 'Nie masz kajdanek! Odbierz je u kwatermistrza w komendzie.' });
  arrest(g, target, cop);
}

export function arrest(g, thief, cop) {
  if (thief.state === 'jailed') return;
  heat.clear(thief);
  lysyStopped(g, thief, cop); // v27: skuty złodziej z misji Łysego → policjant dostanie traktor
  const hv = g._heists.activeHeistValue(g, thief);
  g._heists.cancelFor(g, thief, 'arrested');
  if (thief.vehicleId) g._vehicles.exit(g, thief, true);
  g.releaseCarried(thief);
  const s = settle(g, thief, cop, g.cfg.arrestCashShare, hv, g.cfg.heistArrestShare) || { seized: 0, reward: 0 };
  const bonus = g.cfg.arrestBaseReward || 0;
  cop.money += bonus; cop.arrests++; thief.jailedTimes = (thief.jailedTimes || 0) + 1;
  const unlimited = !!g.cfg.jailUnlimited;
  const sentence = sentenceFor(g, s.seized);
  thief.state = 'jailed'; thief.jailedAt = g.now; thief.jailUntil = unlimited ? 0 : g.now + sentence;
  thief.hp = g.cfg.playerHp; thief.armor = 0; thief.reloadUntil = 0; thief.stunnedUntil = 0; thief.downedBy = null;
  g.stats.arrests++;
  g._kombajn?.onArrest(g, thief, cop); // v44
  g._rotex?.onArrest(g, thief, cop); // v37: cała ekipa złapana = dostawa z Rotexu przepada
  const j = g.map.bases.police.jail;
  g.teleport(thief, j.x + (g.random() - 0.5) * (j.w - 4), null, j.z + (g.random() - 0.5) * (j.d - 4), 0);
  g.notifyTeam(TEAMS.POLICE, { kind: 'arrest', text: `${cop.name} zatrzymał: ${thief.name}. Przejęto ${seizedText(s)}, ${rewardText(g, { ...s, reward: s.reward + bonus }, g.cfg.arrestCashShare, g.cfg.heistArrestShare)}.` });
  const term = unlimited ? 'bez limitu czasu' : `na ${sentence} s`;
  g.notifyPlayer(thief, { kind: 'arrest', text: `Zostałeś zatrzymany! Straciłeś ${s.jewels ? seizedText(s) : `${fmt(s.seized)} gotówki`}. Siedzisz ${term}${unlimited ? ' – wyjdziesz tylko, gdy' : '. Wcześniej, jeśli'} koledzy cię odbiją albo wpłacą kaucję ${fmt(bailAmount(g, thief))}.` });
  g.notifyTeam(TEAMS.THIEVES, { kind: 'arrest', text: `${thief.name} trafił do aresztu ${term}! Kaucja: ${fmt(bailAmount(g, thief))} [N] albo odbij go przy drzwiach aresztu w komendzie.`, pid: thief.id });
}

// Eliminacja złodzieja (dobity przez policję albo wykrwawił się): traci gotówkę przy sobie,
// policjant, który go powalił/dobił, dostaje 30%. Złodziej odradza się w najbliższej kryjówce.
export function eliminate(g, thief, killer, why) {
  if (thief.team !== TEAMS.THIEVES || thief.state === 'jailed') return;
  heat.clear(thief);
  const cop = killer && !g.same(killer, thief) ? killer : (thief.downedBy ? g.players.get(thief.downedBy) : null);
  const hv = g._heists.activeHeistValue(g, thief);
  g._heists.cancelFor(g, thief, 'downed');
  const s = settle(g, thief, cop, g.cfg.killCashShare, hv, g.cfg.heistKillShare) || { seized: 0, reward: 0 };
  g.stats.eliminations++;
  if (cop) cop.elims = (cop.elims || 0) + 1; // v25: ranking
  if (cop) {
    g.notifyPlayer(cop, { kind: 'arrest', text: `Wyeliminowano: ${thief.name}. Przejęto ${seizedText(s)}, ${rewardText(g, s, g.cfg.killCashShare, g.cfg.heistKillShare)}.` });
  }
  g._combat.respawnAtBase(g, thief, `${why === 'bleed' ? 'Wykrwawiłeś się' : 'Zostałeś wyeliminowany'}. Straciłeś ${s.jewels ? seizedText(s) : `${fmt(s.seized)} gotówki przy sobie`}. Wracasz do ${thief.crew != null ? 'bazy swojej ekipy' : 'najbliższej bazy'}.`);
}

export function payBail(g, payer, targetId, source = 'cash') {
  if (payer.team !== TEAMS.THIEVES) return;
  const t = g.players.get(targetId);
  if (!t || t.team !== TEAMS.THIEVES || t.state !== 'jailed') return g.notifyPlayer(payer, { kind: 'error', text: 'Ten gracz nie siedzi w areszcie.' });
  const amount = bailAmount(g, t);
  if (source === 'bank') {
    if (g.teamBank < amount) return g.notifyPlayer(payer, { kind: 'error', text: `Kaucja wynosi ${fmt(amount)}, a w sejfie drużyny jest ${fmt(g.teamBank)}.` });
    g.teamBank -= amount;
  } else if (!g.spend(payer, amount)) {
    return g.notifyPlayer(payer, { kind: 'error', text: `Kaucja wynosi ${fmt(amount)}. Za mało gotówki przy sobie.` });
  }
  payer.bailsPaid++;
  g.stats.bails++;
  release(g, t, 'home');
  g.notifyAll({ kind: 'bail', text: `${t.name} wyszedł za kaucją ${fmt(amount)}${payer === t ? '' : ` (płaci ${payer.name})`}${source === 'bank' ? ' z sejfu drużyny' : ''}.` });
}

// where: 'home' – kryjówka złodzieja; 'door' – tuż przed drzwiami aresztu (po odbiciu).
export function release(g, t, where = 'home') {
  t.state = 'alive'; t.hp = g.cfg.playerHp; t.jailUntil = 0; t.life++;
  if (where === 'door') {
    const d = g.map.bases.police.jailDoor;
    t.flaggedUntil = Math.max(t.flaggedUntil || 0, g.now + 30); // ucieczka z komendy = pościg
    g.teleport(t, d.x + (g.random() - 0.5) * 2, null, d.z + (g.random() - 0.5) * 2, g.map.bases.police.facing);
  } else {
    const b = g.map.thiefBases[t.homeBase] || g.map.thiefBases[0];
    g.toSpawn(t, b);
  }
}

// ---------------------------------------------------------------- odbijanie z aresztu
export function nearJailDoor(g, p) {
  const d = g.map.bases.police.jailDoor;
  return dist(p.x, p.z, d.x, d.z) <= g.cfg.breakoutRadius && sameFloor(p, g.map.bases.police);
}

export function tryBreakout(g, p) {
  if (p.team !== TEAMS.THIEVES || p.state !== 'alive' || p.vehicleId || !nearJailDoor(g, p)) return false;
  const jailed = [...g.players.values()].filter((q) => q.team === TEAMS.THIEVES && q.state === 'jailed');
  if (!jailed.length) { g.notifyPlayer(p, { kind: 'error', text: 'W areszcie nie ma nikogo z twojej drużyny.' }); return true; }
  if (g.breakout) { if (g.breakout.by !== p.id) g.notifyPlayer(p, { kind: 'error', text: 'Ktoś z drużyny już wyważa drzwi.' }); return true; }
  g.breakout = { by: p.id, startedAt: g.now };
  p.flaggedUntil = Math.max(p.flaggedUntil, g.now + 30);
  const d = g.map.bases.police.jailDoor;
  g.notifyPlayer(p, { kind: 'heist', text: `Wyważasz drzwi aresztu! Zostań przy nich ${g.cfg.breakoutSec} s.` });
  g.notifyTeam(TEAMS.POLICE, { kind: 'heistAlert', src: 'breakout', text: `ALARM W KOMENDZIE! ${p.name} próbuje odbić więźniów!`, x: d.x, z: d.z, ttl: 20 });
  return true;
}

function cancelBreakout(g, why) {
  const b = g.breakout; if (!b) return;
  g.breakout = null;
  const p = g.players.get(b.by);
  if (p) g.notifyPlayer(p, { kind: 'heistFail', text: `Odbijanie przerwane: ${why}.` });
  g.notifyTeam(TEAMS.POLICE, { kind: 'heistEnd', end: 'breakout', text: 'Próba odbicia więźniów przerwana.' }); // v66
}
export function cancelBreakoutFor(g, p, why) { if (g.breakout?.by === p.id) cancelBreakout(g, why); }

function updateBreakout(g, now) {
  const b = g.breakout; if (!b) return;
  const p = g.players.get(b.by);
  if (!p || !p.connected) return cancelBreakout(g, 'rozłączenie');
  if (p.state !== 'alive') return cancelBreakout(g, 'zostałeś powalony');
  if (p.stunnedUntil > now) return cancelBreakout(g, 'trafił cię taser');
  if (!nearJailDoor(g, p) || p.vehicleId) return cancelBreakout(g, 'odszedłeś od drzwi');
  if (now - b.startedAt < g.cfg.breakoutSec) return;
  g.breakout = null;
  const freed = [...g.players.values()].filter((q) => q.team === TEAMS.THIEVES && q.state === 'jailed');
  for (const q of freed) { release(g, q, 'door'); heat.add(g, q, g.cfg.heat.breakout); }
  heat.add(g, p, g.cfg.heat.breakout);
  g.stats.breakouts++;
  p.breakouts = (p.breakouts || 0) + 1;
  g.notifyAll({ kind: 'bail', end: 'breakout', text: `${p.name} odbił z aresztu: ${freed.map((q) => q.name).join(', ')}! Uciekajcie!` });
}

export function breakoutProgress(g) {
  return g.breakout ? Math.min(1, (g.now - g.breakout.startedAt) / g.cfg.breakoutSec) : 0;
}

// ---------------------------------------------------------------- tick
export function update(g, now) {
  // reflektor helikoptera policji
  for (const v of g.vehicles.values()) {
    const def = VEHICLE_BY_ID[v.def];
    const va = v.y - heightAt(g.map, v.x, v.z);
    if (!def.spotlight || !v.driver || va < g.cfg.spotlightMinAltitude) continue;
    for (const q of g.players.values()) {
      if (q.team !== TEAMS.THIEVES || q.state === 'jailed' || !q.connected) continue;
      if (dist(q.x, q.z, v.x, v.z) <= g.cfg.spotlightRadius + va * 0.15) {
        if (q.spottedUntil < now) g.notifyTeam(TEAMS.POLICE, { kind: 'spot', text: `Reflektor: widać ${q.name}!`, x: q.x, z: q.z, pid: q.id, ttl: 6 });
        q.spottedUntil = now + 4;
      }
    }
  }
  updateBreakout(g, now);
  // koniec odsiadki
  for (const q of g.players.values()) {
    if (q.state === 'jailed' && q.jailUntil && now >= q.jailUntil) {
      release(g, q, 'home');
      g.notifyPlayer(q, { kind: 'info', text: 'Odsiadka zakończona. Wracasz do bazy.' }); // tylko gdy jailUnlimited = false
      g.notifyTeam(TEAMS.POLICE, { kind: 'info', text: `${q.name} odsiedział wyrok i wyszedł.` });
    }
  }
}

