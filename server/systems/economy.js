// Ekonomia v3:
//  • każdy gracz ma PRYWATNĄ gotówkę (p.money) – u złodzieja to pieniądze "przy sobie", niezabezpieczone;
//  • złodzieje mają JEDNO wspólne konto drużyny (g.teamBank) – sejf dostępny w każdej z 3 kryjówek;
//  • wpłata do sejfu zabezpiecza pieniądze (nie przepadają przy zatrzymaniu ani śmierci);
//  • zakupy u NPC (paser, kwatermistrz) i pojazdy płaci się z prywatnej gotówki.
// Wszystkie operacje są sprawdzane tutaj (serwer), a klient tylko prosi.
import { WEAPON_BY_ID, maxReserve, ammoRefillPrice, magPrice } from '../../shared/weapons.js';
import { VEHICLE_BY_ID } from '../../shared/vehicles.js';
import { ITEM_BY_ID, POLICE_FREE_GEAR, FENCE_STOCK, ARMORY_STOCK } from '../../shared/items.js';
import { baseAt } from '../../shared/map.js';
import { dist } from '../../shared/geom.js';
import { TEAMS } from '../../shared/config.js';
import * as inv from './inventory.js';

const VEH_SHOP_R = 9;
const fmt = (v) => '$' + Math.round(v).toLocaleString('pl-PL');

function ownBase(g, p) { return baseAt(g.map, p.team, p.x, p.z, 5); }

// Stoi przy NPC własnej drużyny (kwatermistrz / paser)?
export function nearNpc(g, p) {
  const b = ownBase(g, p);
  return !!b && p.state === 'alive' && !p.vehicleId && dist(p.x, p.z, b.npc.x, b.npc.z) <= g.cfg.npcRadius + 1;
}
export function nearSafe(g, p) {
  if (p.team !== TEAMS.THIEVES) return false;
  const b = ownBase(g, p);
  return !!b && p.state === 'alive' && !p.vehicleId && dist(p.x, p.z, b.safe.zone.x, b.safe.zone.z) <= g.cfg.safeRadius + 1;
}
export function nearShop(g, p, kind) {
  if (kind === 'weapon') return nearNpc(g, p);
  const b = ownBase(g, p);
  return !!b && p.state === 'alive' && !p.vehicleId && dist(p.x, p.z, b.vehicleShop.zone.x, b.vehicleShop.zone.z) <= VEH_SHOP_R;
}

export function stockFor(team) { return team === TEAMS.POLICE ? ARMORY_STOCK : FENCE_STOCK; }

// Kupno przedmiotu u NPC (paser w kryjówce / zbrojownia w komendzie).
export function buyItem(g, p, id) {
  const def = ITEM_BY_ID[id];
  if (!def || !stockFor(p.team).includes(id)) return g.notifyPlayer(p, { kind: 'error', text: 'Tego tu nie sprzedają.' });
  if (!nearNpc(g, p)) return g.notifyPlayer(p, { kind: 'error', text: p.team === TEAMS.POLICE ? 'Podejdź do kwatermistrza w komendzie.' : 'Podejdź do pasera w kryjówce.' });
  if (def.kind === 'weapon' && inv.hasItem(p, id)) return g.notifyPlayer(p, { kind: 'error', text: 'Masz już tę broń.' });
  if (!inv.canAdd(p, id)) return g.notifyPlayer(p, { kind: 'error', text: 'Ekwipunek jest pełny – wyrzuć coś [TAB].' });
  if (!g.spend(p, def.price)) return g.notifyPlayer(p, { kind: 'error', text: `Za mało gotówki (${fmt(def.price)}).${p.team === TEAMS.THIEVES ? ' Wypłać pieniądze z sejfu drużyny.' : ''}` });
  inv.addItem(p, id);
  if (def.kind === 'weapon') p.cur = id;
  g.notifyPlayer(p, { kind: 'buy', text: `Kupiono: ${def.name}${def.price ? ` (−${fmt(def.price)})` : ''}` });
  return true;
}
// zgodność wsteczna: stara wiadomość 'buyWeapon'
export const buyWeapon = buyItem;

// Darmowe wyposażenie od kwatermistrza (policja).
export function claimGear(g, p, id) {
  if (p.team !== TEAMS.POLICE) return;
  const max = POLICE_FREE_GEAR[id];
  if (!max) return;
  if (!nearNpc(g, p)) return g.notifyPlayer(p, { kind: 'error', text: 'Podejdź do kwatermistrza w komendzie.' });
  if (inv.countItem(p, id) >= max) return g.notifyPlayer(p, { kind: 'error', text: `Masz już: ${ITEM_BY_ID[id].name}.` });
  if (!inv.addItem(p, id)) return g.notifyPlayer(p, { kind: 'error', text: 'Ekwipunek jest pełny – wyrzuć coś [TAB].' });
  g.notifyPlayer(p, { kind: 'buy', text: `Kwatermistrz wydał: ${ITEM_BY_ID[id].name}.` });
  return true;
}

// v12: zamiast „amunicji do pełna” – magazynki, kupowane pojedynczo lub po 5, bez limitu zapasu.
export function buyAmmo(g, p, id, count = 1) {
  const w = WEAPON_BY_ID[id], a = p.weapons[id];
  if (!w || !a || w.melee || w.infiniteReserve) return;
  if (!nearNpc(g, p)) return g.notifyPlayer(p, { kind: 'error', text: 'Magazynki kupisz u NPC w swojej bazie.' });
  const n = Math.max(1, Math.min(10, count | 0 || 1)), price = magPrice(w) * n;
  if (!g.spend(p, price)) return g.notifyPlayer(p, { kind: 'error', text: 'Za mało gotówki.' });
  a.reserve += w.mag * n;
  g.notifyPlayer(p, { kind: 'buy', text: `Kupiono ${n === 1 ? 'magazynek' : n + ' magazynki'}: ${w.name} (+${w.mag * n} naboi, −${fmt(price)})` });
}

export function buyVehicle(g, p, id) {
  const v = VEHICLE_BY_ID[id];
  if (!v || v.team !== p.team || v.mission) return; // bus z misji nie jest na sprzedaż
  if (!nearShop(g, p, 'vehicle')) return g.notifyPlayer(p, { kind: 'error', text: 'Musisz stać przy sklepie z pojazdami.' });
  if (p.garage.has(id)) return g.notifyPlayer(p, { kind: 'error', text: 'Ten pojazd jest już w twoim garażu.' });
  if (!g.spend(p, v.price)) return g.notifyPlayer(p, { kind: 'error', text: 'Za mało gotówki.' });
  p.garage.add(id);
  const key = g._vehicles.giveKey(g, p);
  g.notifyPlayer(p, { kind: 'buy', text: `${v.name} trafia do garażu (−${fmt(v.price)}).${key ? ' Kluczyki są w ekwipunku [U].' : ''}` });
}

// ---------------------------------------------------------------- sejf drużyny złodziei
function parseAmount(raw, max) {
  if (raw === 'all') return Math.floor(max);
  const a = Math.floor(+raw);
  return Number.isFinite(a) && a > 0 ? Math.min(a, Math.floor(max)) : 0;
}

export function deposit(g, p, raw) {
  if (p.team !== TEAMS.THIEVES) return;
  if (!nearSafe(g, p)) return g.notifyPlayer(p, { kind: 'error', text: 'Pieniądze wpłacisz przy sejfie w jednej z kryjówek.' });
  const a = parseAmount(raw, p.money);
  if (a <= 0) return g.notifyPlayer(p, { kind: 'error', text: 'Nie masz gotówki do wpłaty.' });
  p.money -= a; g.teamBank += a;
  p.deposited += a; g.stats.deposited += a;
  g.notifyPlayer(p, { kind: 'loot', text: `Wpłacono ${fmt(a)} do sejfu drużyny. Te pieniądze są już bezpieczne.` });
  g.notifyTeam(TEAMS.THIEVES, { kind: 'teamLoot', text: `${p.name} wpłacił ${fmt(a)}. W sejfie: ${fmt(g.teamBank)}.` });
  return a;
}

export function withdraw(g, p, raw) {
  if (p.team !== TEAMS.THIEVES) return;
  if (!nearSafe(g, p)) return g.notifyPlayer(p, { kind: 'error', text: 'Pieniądze wypłacisz przy sejfie w jednej z kryjówek.' });
  const a = parseAmount(raw, g.teamBank);
  if (a <= 0) return g.notifyPlayer(p, { kind: 'error', text: 'Sejf drużyny jest pusty.' });
  g.teamBank -= a; p.money += a;
  g.stats.withdrawn += a;
  g.notifyPlayer(p, { kind: 'info', text: `Wypłacono ${fmt(a)} z sejfu. Uważaj – gotówka przy sobie nie jest bezpieczna.` });
  g.notifyTeam(TEAMS.THIEVES, { kind: 'info', text: `${p.name} wypłacił ${fmt(a)} z sejfu. Zostało: ${fmt(g.teamBank)}.` });
  return a;
}

export function transfer(g, p, toId, amount) {
  if (!g.cfg.allowMoneyTransfer) return g.notifyPlayer(p, { kind: 'error', text: 'Przelewy są wyłączone w tej rundzie.' });
  const q = g.players.get(toId);
  amount = Math.floor(+amount);
  if (!q || q === p || q.team !== p.team || !(amount > 0)) return;
  if (!g.spend(p, amount)) return g.notifyPlayer(p, { kind: 'error', text: 'Za mało gotówki.' });
  q.money += amount;
  g.notifyPlayer(p, { kind: 'info', text: `Przekazano ${fmt(amount)} dla ${q.name}.` });
  g.notifyPlayer(q, { kind: 'info', text: `${p.name} przekazał ci ${fmt(amount)}.` });
}

export function update(g, now) {
  if (now >= g.nextSalaryAt) {
    g.nextSalaryAt += g.cfg.policeSalaryIntervalSec;
    for (const p of g.players.values()) if (p.team === TEAMS.POLICE) p.money += g.cfg.policeSalary;
    g.notifyTeam(TEAMS.POLICE, { kind: 'salary', text: `Wypłata: +${fmt(g.cfg.policeSalary)}` });
  }
}
