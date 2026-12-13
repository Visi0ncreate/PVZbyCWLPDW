// Ekonomia: sklepy (bronie, amunicja, pojazdy), pensja policji, depozyt łupu w bazie, przelewy.
import { WEAPON_BY_ID, maxReserve, ammoRefillPrice } from '../../shared/weapons.js';
import { VEHICLE_BY_ID } from '../../shared/vehicles.js';
import { dist } from '../../shared/geom.js';
import { TEAMS } from '../../shared/config.js';

const SHOP_R = 9;

export function nearShop(g, p, kind) {
  const b = g.map.bases[p.team];
  const z = kind === 'weapon' ? b.weaponShop.zone : b.vehicleShop.zone;
  return p.state === 'alive' && !p.vehicleId && dist(p.x, p.z, z.x, z.z) <= SHOP_R;
}

export function buyWeapon(g, p, id) {
  const w = WEAPON_BY_ID[id];
  if (!w || w.team !== p.team) return;
  if (!nearShop(g, p, 'weapon')) return g.notifyPlayer(p, { kind: 'error', text: 'Musisz stać przy sklepie z bronią.' });
  if (p.weapons[id]) return g.notifyPlayer(p, { kind: 'error', text: 'Masz już tę broń.' });
  if (!g.spend(p, w.price)) return g.notifyPlayer(p, { kind: 'error', text: 'Za mało pieniędzy.' });
  p.weapons[id] = { mag: w.mag, reserve: maxReserve(w) };
  p.cur = id;
  g.notifyPlayer(p, { kind: 'buy', text: `Kupiono: ${w.name} (−$${w.price.toLocaleString('pl-PL')})` });
}

export function buyAmmo(g, p, id) {
  const w = WEAPON_BY_ID[id], a = p.weapons[id];
  if (!w || !a || w.melee || w.infiniteReserve) return;
  if (!nearShop(g, p, 'weapon')) return g.notifyPlayer(p, { kind: 'error', text: 'Amunicję uzupełnisz w sklepie z bronią.' });
  if (a.reserve >= maxReserve(w) && a.mag >= w.mag) return;
  const price = ammoRefillPrice(w);
  if (!g.spend(p, price)) return g.notifyPlayer(p, { kind: 'error', text: 'Za mało pieniędzy.' });
  a.reserve = maxReserve(w); a.mag = w.mag;
  g.notifyPlayer(p, { kind: 'buy', text: `Uzupełniono amunicję: ${w.name} (−$${price})` });
}

export function buyVehicle(g, p, id) {
  const v = VEHICLE_BY_ID[id];
  if (!v || v.team !== p.team) return;
  if (!nearShop(g, p, 'vehicle')) return g.notifyPlayer(p, { kind: 'error', text: 'Musisz stać przy sklepie z pojazdami.' });
  if (p.garage.has(id)) return g.notifyPlayer(p, { kind: 'error', text: 'Ten pojazd jest już w twoim garażu.' });
  if (!g.spend(p, v.price)) return g.notifyPlayer(p, { kind: 'error', text: 'Za mało pieniędzy.' });
  p.garage.add(id);
  g.notifyPlayer(p, { kind: 'buy', text: `${v.name} trafia do garażu (−$${v.price.toLocaleString('pl-PL')}).` });
}

export function transfer(g, p, toId, amount) {
  if (!g.cfg.allowMoneyTransfer) return g.notifyPlayer(p, { kind: 'error', text: 'Przelewy są wyłączone w tej rundzie.' });
  const q = g.players.get(toId);
  amount = Math.floor(+amount);
  if (!q || q === p || q.team !== p.team || !(amount > 0)) return;
  if (!g.spend(p, amount)) return g.notifyPlayer(p, { kind: 'error', text: 'Za mało pieniędzy.' });
  q.bank += amount;
  g.notifyPlayer(p, { kind: 'info', text: `Przekazano $${amount} dla ${q.name}.` });
  g.notifyPlayer(q, { kind: 'info', text: `${p.name} przekazał ci $${amount}.` });
}

export function update(g, now) {
  // Pensja policji co X sekund.
  if (now >= g.nextSalaryAt) {
    g.nextSalaryAt += g.cfg.policeSalaryIntervalSec;
    for (const p of g.players.values()) if (p.team === TEAMS.POLICE) p.money += g.cfg.policeSalary;
    g.notifyTeam(TEAMS.POLICE, { kind: 'salary', text: `Wypłata: +$${g.cfg.policeSalary.toLocaleString('pl-PL')}` });
  }
  // Złodziej w swojej bazie: gotówka trafia do skrytki (nie przepadnie przy zatrzymaniu).
  for (const p of g.players.values()) {
    if (p.team !== TEAMS.THIEVES || p.state !== 'alive' || p.money <= 0) continue;
    if (g.isInBase(p)) {
      g.notifyPlayer(p, { kind: 'info', text: `Łup $${p.money.toLocaleString('pl-PL')} schowany w kryjówce.` });
      p.bank += p.money; p.money = 0;
    }
  }
}
