// Napady: 20 s z łomem w strefie, alarm dla policji po 5 s, cooldown obiektu.
import { dist } from '../../shared/geom.js';
import { TEAMS } from '../../shared/config.js';
import { hasItem } from './inventory.js';
import * as heat from './heat.js'; // v69

export function heistDuration(g, p) { return g.cfg.heistDurationSec * (hasItem(p, 'lockpick') ? g.cfg.lockpickFactor : 1); }
function placeName(g, t) { return t.townId != null && g.map.towns[t.townId] ? g.map.towns[t.townId].name : (t.area || t.name); }
const heatOf = (g, t) => (t.type === 'shop' ? g.cfg.heat.shop : g.cfg.heat.big);
function lootRange(g, t) { return t.type === 'pawn' ? g.cfg.lootPawn : t.type === 'fuel' ? g.cfg.lootFuel : t.type === 'store' ? g.cfg.lootStore : g.cfg.lootShop; }

export function targetNear(g, p) {
  let best = null, bd = Infinity;
  for (const t of g.map.targets) { const d = dist(p.x, p.z, t.x, t.z); if (d < bd) { bd = d; best = t; } }
  return best && bd <= g.cfg.heistRadius ? best : null;
}

export function tryStart(g, p) {
  const t = targetNear(g, p);
  if (!t) return;
  if (p.vehicleId) return g.notifyPlayer(p, { kind: 'error', text: 'Wysiądź z pojazdu, żeby zacząć napad.' });
  if (p.stunnedUntil > g.now) return; // sparaliżowany taserem nie zaczyna napadu
  if (p.cur !== 'crowbar') return g.notifyPlayer(p, { kind: 'error', text: 'Do napadu potrzebujesz łomu w ręku [1].' });
  if (g.heists.has(t.id)) return g.notifyPlayer(p, { kind: 'error', text: 'Tu już trwa napad.' });
  const ready = g.targetReadyAt.get(t.id) || 0;
  if (ready > g.now) return g.notifyPlayer(p, { kind: 'error', text: `Ten obiekt jest pusty. Spróbuj za ${Math.ceil(ready - g.now)} s.` });
  for (const h of g.heists.values()) if (h.thiefId === p.id) return;
  const dur = heistDuration(g, p);
  const [lo, hi] = lootRange(g, t);
  const loot = Math.round((lo + g.random() * (hi - lo)) / 50) * 50; // v20b: łup losowany na starcie (policja wie, ile był wart)
  g.heists.set(t.id, { targetId: t.id, thiefId: p.id, startedAt: g.now, alerted: false, dur, loot });
  g.notifyPlayer(p, { kind: 'heist', text: `Napad: ${t.name}. Zostań w strefie z łomem przez ${Math.round(dur)} s!${dur < g.cfg.heistDurationSec ? ' (wytrych przyspiesza)' : ''}`, tg: t.id });
  return true;
}

// v20b: ile złodziej dostałby za napad, który właśnie robi: trwający napad na sklep + łup od jubilera niesiony przy sobie.
// { value, cash } – cash = ta część value, którą złodziej ma już przy sobie (biżuteria od jubilera).
export function activeHeistValue(g, p) {
  let shop = 0;
  for (const h of g.heists.values()) if (h.thiefId === p.id) shop += h.loot || 0;
  // napad przerwany chwilę wcześniej przez policję (powalenie, taser) – dalej liczy się jako „podczas napadu”
  const L = p.heistBroken;
  if (!shop && L && L.life === p.life && g.now - L.at <= g.cfg.heistCatchWindowSec) shop = L.loot;
  const cash = Math.max(0, Math.min(p.jwLoot || 0, g._jeweler.jewelValue(g, p))); // v42: łup od jubilera to biżuteria w ekwipunku
  return { value: shop + cash, cash };
}

export function cancelFor(g, p, why) {
  for (const h of g.heists.values()) if (h.thiefId === p.id) fail(g, h, why);
}

function fail(g, h, why) {
  g.heists.delete(h.targetId);
  g.stats.heistsFailed++;
  const t = g.map.targets[h.targetId];
  const p = g.players.get(h.thiefId);
  if (p && ['downed', 'stunned', 'arrested'].includes(why)) p.heistBroken = { loot: h.loot || 0, life: p.life, at: g.now };
  const reasons = { left: 'opuściłeś strefę', downed: 'zostałeś powalony', arrested: 'zostałeś zatrzymany', weapon: 'schowałeś łom', vehicle: 'wsiadłeś do pojazdu', disconnect: 'rozłączenie', stunned: 'trafił cię taser' };
  if (p) g.notifyPlayer(p, { kind: 'heistFail', text: `Napad przerwany: ${reasons[why] || why}. Brak łupu.`, tg: t.id });
  if (h.alerted) g.notifyTeam(TEAMS.POLICE, { kind: 'heistEnd', end: 'h' + t.id, text: `Napad na ${t.name} przerwany.`, tg: t.id, x: t.x, z: t.z });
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
      g.notifyTeam(TEAMS.POLICE, { kind: 'heistAlert', src: 'h' + t.id, text: `ALARM! Napad: ${t.name}${t.name.includes(placeName(g, t)) ? '' : ` (${placeName(g, t)})`}.`, tg: t.id, x: t.x, z: t.z, ttl: 40 });
      g.notifyPlayer(p, { kind: 'warn', text: 'Cichy alarm! Policja wie o napadzie.' });
      p.flaggedUntil = Math.max(p.flaggedUntil, now + 25);
      heat.add(g, p, heatOf(g, t)[0]);
    }
    if (el >= h.dur) {
      g.heists.delete(h.targetId);
      const loot = h.loot;
      p.money += loot; p.stolen += loot; p.heistsDone++;
      g.stats.totalLoot += loot; g.stats.heists++;
      heat.add(g, p, heatOf(g, t)[1]);
      g.targetReadyAt.set(t.id, now + g.cfg.heistCooldownSec);
      g.notifyPlayer(p, { kind: 'loot', text: `Udany napad! +$${loot.toLocaleString('pl-PL')}. Zanieś gotówkę do sejfu w kryjówce – dopiero tam jest bezpieczna!`, tg: t.id });
      g.withSide(p.crew, () => g.notifyTeam(TEAMS.THIEVES, { kind: 'teamLoot', text: `${p.name} obrobił: ${t.name} (+$${loot.toLocaleString('pl-PL')}).` }));
      g.notifyTeam(TEAMS.POLICE, { kind: 'heistEnd', end: 'h' + t.id, text: `Złodziej uciekł z łupem z: ${t.name}!`, tg: t.id, x: t.x, z: t.z });
    }
  }
}
