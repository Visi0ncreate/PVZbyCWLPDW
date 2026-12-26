// Ekonomia v3:
//  • każdy gracz ma PRYWATNĄ gotówkę (p.money) – u złodzieja to pieniądze "przy sobie", niezabezpieczone;
//  • złodzieje mają JEDNO wspólne konto drużyny (g.teamBank) – sejf dostępny w każdej z 3 kryjówek;
//  • wpłata do sejfu zabezpiecza pieniądze (nie przepadają przy zatrzymaniu ani śmierci);
//  • v13: broń kupuje się w sklepie z bronią (Skołyszyn), pojazdy w salonie (Jasło) – oba
//    wspólne dla obu drużyn, każda widzi tylko swój towar. Kupiona broń jest zapisana na rundę (p.owned)
//    i odbiera się ją u NPC w swojej bazie (kwatermistrz / magazynier) – także po śmierci lub zgubieniu.
//    Kupiony pojazd trafia do garażu w bazie. Wszystko płaci się prywatną gotówką.
//  • v50: cena zakupów złodziei liczy się do zarobionych pieniędzy (g.teamEarned = sejf + g.spent) – od nich zależy wygrana.
// Wszystkie operacje są sprawdzane tutaj (serwer), a klient tylko prosi.
import { WEAPON_BY_ID, magPrice } from '../../shared/weapons.js';
import { VEHICLE_BY_ID } from '../../shared/vehicles.js';
import { ITEM_BY_ID, POLICE_FREE_GEAR, GUN_SHOP_STOCK } from '../../shared/items.js';
import { dist, sameFloor } from '../../shared/geom.js';
import { TEAMS } from '../../shared/config.js';
import { TOWN_LOC } from '../../shared/island.js';
import * as inv from './inventory.js';

const fmt = (v) => '$' + Math.round(v).toLocaleString('pl-PL');
const HOME_NPC = (p) => (p.team === TEAMS.POLICE ? 'u kwatermistrza w komendzie' : 'u magazyniera w kryjówce');

function ownBase(g, p) { return g.ownBaseAt(p, 5); }

// Stoi przy NPC własnej drużyny w bazie (kwatermistrz / magazynier)?
export function nearNpc(g, p) {
  const b = ownBase(g, p);
  return !!b && sameFloor(p, b) && p.state === 'alive' && !p.vehicleId && dist(p.x, p.z, b.npc.x, b.npc.z) <= g.cfg.npcRadius + 1;
}
export function nearSafe(g, p) {
  if (p.team !== TEAMS.THIEVES) return false;
  const b = ownBase(g, p);
  return !!b && sameFloor(p, b) && p.state === 'alive' && !p.vehicleId && dist(p.x, p.z, b.safe.zone.x, b.safe.zone.z) <= g.cfg.safeRadius + 1;
}
// Stoi przy sprzedawcy w mieście? kind: 'weapon' (Skołyszyn) | 'vehicle' (Jasło)
export function nearShop(g, p, kind) {
  const s = g.map.cityShops?.[kind === 'weapon' ? 'weapons' : 'vehicles'];
  return !!s && p.state === 'alive' && !p.vehicleId && dist(p.x, p.z, s.npc.x, s.npc.z) <= g.cfg.npcRadius + 1;
}

// v50: płatność w salonie / sklepie z bronią. Gotówka znika, ale zapłacona cena (po zniżce) liczy się do zarobionych
// pieniędzy drużyny (g.spent). Nie wraca ani do kieszeni, ani do sejfu, więc nie da się jej wydać drugi raz.
// Kupionych rzeczy nie da się sprzedać; gdyby kiedyś się dało, przy sprzedaży trzeba tę kwotę odjąć od g.spent.
function pay(g, p, price) {
  if (!g.spend(p, price)) return false;
  if (p.team === TEAMS.THIEVES) g.spent[p.crew ?? 0] += price;
  return true;
}

export function stockFor(team) { return GUN_SHOP_STOCK[team] || []; }

// v15: zniżka drużyny (nagroda za misję z wulkanem: −20% na wszystkie zakupy złodziei).
export function discountFor(g, p) { return p.team === TEAMS.THIEVES ? (g.discounts[p.crew ?? 0] || 0) : 0; }
export function priceFor(g, p, base) { const d = discountFor(g, p); return d ? Math.round(base * (1 - d)) : base; }

// Kupno w sklepie z bronią. Broń → zapisana na rundę (odbiór w bazie); apteczka / wytrych → od razu do ekwipunku.
export function buyItem(g, p, id) {
  const def = ITEM_BY_ID[id];
  if (def?.kind === 'armor') return buyArmor(g, p, def);
  if (!def || !stockFor(p.team).includes(id)) return g.notifyPlayer(p, { kind: 'error', text: 'Tego tu nie sprzedają.' });
  if (!nearShop(g, p, 'weapon')) return g.notifyPlayer(p, { kind: 'error', text: `Broń kupisz w sklepie z bronią w ${TOWN_LOC[g.map.cityShops.weapons.town]}.` });
  if (def.kind === 'weapon') {
    if (p.owned.has(id)) return g.notifyPlayer(p, { kind: 'error', text: `Masz już tę broń – odbierzesz ją ${HOME_NPC(p)}.` });
    const price = priceFor(g, p, def.price);
    if (!pay(g, p, price)) return g.notifyPlayer(p, { kind: 'error', text: `Za mało gotówki (${fmt(price)}).${p.team === TEAMS.THIEVES ? ' Wypłać pieniądze z sejfu drużyny.' : ''}` });
    p.owned.add(id);
    g.notifyPlayer(p, { kind: 'buy', text: `Kupiono: ${def.name} (−${fmt(price)}). Odbierz ją ${HOME_NPC(p)} – jest twoja do końca rundy.` });
    return true;
  }
  if (!inv.canAdd(p, id)) return g.notifyPlayer(p, { kind: 'error', text: 'Ekwipunek jest pełny – wyrzuć coś [TAB].' });
  const price = priceFor(g, p, def.price);
  if (!pay(g, p, price)) return g.notifyPlayer(p, { kind: 'error', text: `Za mało gotówki (${fmt(price)}).${p.team === TEAMS.THIEVES ? ' Wypłać pieniądze z sejfu drużyny.' : ''}` });
  inv.addItem(p, id);
  g.notifyPlayer(p, { kind: 'buy', text: `Kupiono: ${def.name}${price ? ` (−${fmt(price)})` : ''}` });
  return true;
}
// v67: pancerz (+50 HP) – obie drużyny, u NPC w swojej bazie; zakłada się od razu. v78: każdy zakup dodaje 50, najwyżej do 100.
function buyArmor(g, p, def) {
  if (!nearNpc(g, p)) return g.notifyPlayer(p, { kind: 'error', text: `Pancerz kupisz ${HOME_NPC(p)}.` });
  if (p.armor >= def.maxArmor) return g.notifyPlayer(p, { kind: 'error', text: 'Masz już pełny pancerz.' });
  const price = priceFor(g, p, def.price);
  if (!pay(g, p, price)) return g.notifyPlayer(p, { kind: 'error', text: `Za mało gotówki (${fmt(price)}).${p.team === TEAMS.THIEVES ? ' Wypłać pieniądze z sejfu drużyny.' : ''}` });
  const had = p.armor; p.armor = Math.min(def.maxArmor, had + def.armor);
  g.notifyPlayer(p, { kind: 'buy', text: `Pancerz założony: +${Math.round(p.armor - had)} HP (−${fmt(price)}).` });
  return true;
}
// zgodność wsteczna: stara wiadomość 'buyWeapon'
export const buyWeapon = buyItem;

// Wydanie posiadanej broni u NPC w bazie. Pierwsze wydanie: pełny magazynek + standardowy zapas;
// kolejne (po zgubieniu / oddaniu) – tylko pełny magazynek (zapas kupuje się w magazynkach).
export function issueWeapon(g, p, id) {
  const w = WEAPON_BY_ID[id];
  if (!w || !p.owned.has(id)) return g.notifyPlayer(p, { kind: 'error', text: 'Nie masz tej broni – kup ją w sklepie z bronią.' });
  if (!nearNpc(g, p)) return g.notifyPlayer(p, { kind: 'error', text: `Broń odbierzesz ${HOME_NPC(p)}.` });
  if (inv.hasItem(p, id)) return g.notifyPlayer(p, { kind: 'error', text: `Masz już: ${w.name}.` });
  if (!inv.canAdd(p, id)) return g.notifyPlayer(p, { kind: 'error', text: 'Ekwipunek jest pełny – wyrzuć coś [TAB].' });
  const again = p.issued.has(id);
  inv.addItem(p, id, 1, again ? { mag: w.mag, reserve: 0 } : null);
  p.issued.add(id);
  if (!p.cur) p.cur = id;
  g.notifyPlayer(p, { kind: 'buy', text: `Wydano: ${w.name}${again && !w.melee && !w.infiniteReserve ? ' (pełny magazynek)' : ''}.` });
  return true;
}

// Darmowe wyposażenie od kwatermistrza (policja): kajdanki, apteczka.
export function claimGear(g, p, id) {
  if (p.team !== TEAMS.POLICE) return;
  if (WEAPON_BY_ID[id]) return issueWeapon(g, p, id); // zgodność: Glock / taser
  const max = POLICE_FREE_GEAR[id];
  if (!max) return;
  if (!nearNpc(g, p)) return g.notifyPlayer(p, { kind: 'error', text: 'Podejdź do kwatermistrza w komendzie.' });
  if (inv.countItem(p, id) >= max) return g.notifyPlayer(p, { kind: 'error', text: `Masz już: ${ITEM_BY_ID[id].name}.` });
  if (!inv.addItem(p, id)) return g.notifyPlayer(p, { kind: 'error', text: 'Ekwipunek jest pełny – wyrzuć coś [TAB].' });
  g.notifyPlayer(p, { kind: 'buy', text: `Kwatermistrz wydał: ${ITEM_BY_ID[id].name}.` });
  return true;
}

// v12: magazynki, kupowane pojedynczo lub po 5, bez limitu zapasu – w sklepie z bronią i u NPC w bazie.
export function buyAmmo(g, p, id, count = 1) {
  const w = WEAPON_BY_ID[id], a = p.weapons[id];
  if (!w || !a || w.melee || w.infiniteReserve) return;
  if (!nearNpc(g, p) && !nearShop(g, p, 'weapon')) return g.notifyPlayer(p, { kind: 'error', text: 'Magazynki kupisz w sklepie z bronią albo u NPC w swojej bazie.' });
  const n = Math.max(1, Math.min(10, count | 0 || 1)), price = priceFor(g, p, magPrice(w) * n);
  if (!pay(g, p, price)) return g.notifyPlayer(p, { kind: 'error', text: 'Za mało gotówki.' });
  a.reserve += w.mag * n;
  g.notifyPlayer(p, { kind: 'buy', text: `Kupiono ${n === 1 ? 'magazynek' : n + ' magazynki'}: ${w.name} (+${w.mag * n} naboi, −${fmt(price)})` });
}

// Salon pojazdów (Jasło): każda drużyna kupuje tylko swoje modele; pojazd trafia do garażu w bazie.
export function buyVehicle(g, p, id) {
  const v = VEHICLE_BY_ID[id];
  if (!v || v.mission || v.limited) return; // pojazdy z misji i limitowane nie są na sprzedaż
  if (v.team !== p.team) return g.notifyPlayer(p, { kind: 'error', text: p.team === TEAMS.POLICE ? 'Ten model jest tylko dla złodziei.' : 'Ten model jest tylko dla policji.' });
  if (!nearShop(g, p, 'vehicle')) return g.notifyPlayer(p, { kind: 'error', text: `Pojazdy kupisz w salonie w ${TOWN_LOC[g.map.cityShops.vehicles.town]}.` });
  if (p.garage.has(id)) return g.notifyPlayer(p, { kind: 'error', text: 'Ten pojazd jest już w twoim garażu.' });
  const price = priceFor(g, p, v.price);
  if (!pay(g, p, price)) return g.notifyPlayer(p, { kind: 'error', text: 'Za mało gotówki.' });
  p.garage.add(id);
  const key = g._vehicles.giveKey(g, p);
  g.notifyPlayer(p, { kind: 'buy', text: `${v.name} czeka w garażu ${p.team === TEAMS.POLICE ? 'komendy' : 'bazy'} (−${fmt(price)}). Wyjmiesz go tam albo w garażu miejskim w każdej chwili tej rundy.${key ? ' Kluczyki są w ekwipunku [U].' : ''}` });
}

// ---------------------------------------------------------------- sejf drużyny złodziei
function parseAmount(raw, max) {
  if (raw === 'all') return Math.floor(max);
  const a = Math.floor(+raw);
  return Number.isFinite(a) && a > 0 ? Math.min(a, Math.floor(max)) : 0;
}

export function deposit(g, p, raw) {
  if (p.team !== TEAMS.THIEVES) return;
  if (!nearSafe(g, p)) return g.notifyPlayer(p, { kind: 'error', text: `Pieniądze wpłacisz przy sejfie w ${p.crew != null ? 'bazie swojej ekipy' : 'jednej z kryjówek'}.` });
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
  if (!nearSafe(g, p)) return g.notifyPlayer(p, { kind: 'error', text: `Pieniądze wypłacisz przy sejfie w ${p.crew != null ? 'bazie swojej ekipy' : 'jednej z kryjówek'}.` });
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
  // powalony / sparaliżowany złodziej nie „ratuje” gotówki przelewem tuż przed skuciem
  if (p.state !== 'alive' || p.stunnedUntil > g.now) return g.notifyPlayer(p, { kind: 'error', text: 'Nie możesz teraz robić przelewów.' });
  const q = g.players.get(toId);
  amount = Math.floor(+amount);
  if (!q || q === p || !g.same(q, p) || !(amount > 0)) return;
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
