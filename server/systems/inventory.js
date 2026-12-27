// Ekwipunek gracza (20 miejsc, 0–4 = pasek 1–5), przedmioty leżące na ziemi,
// wyrzucanie i podnoszenie. Wszystko liczone na serwerze.
import { INV_SIZE, HOTBAR, ITEM_BY_ID } from '../../shared/items.js';
import { WEAPON_BY_ID, maxReserve } from '../../shared/weapons.js';
import { heightAt } from '../../shared/map.js';
import { dist, sameFloor } from '../../shared/geom.js';
import { TEAMS } from '../../shared/config.js';

export const PICKUP_RANGE = 3;
export const GROUND_ITEM_TTL = 300; // s – potem przedmiot znika z ziemi
const MAX_GROUND_ITEMS = 200;

export function emptyInventory() { return new Array(INV_SIZE).fill(null); }

export function countItem(p, id) { return p.inv.reduce((n, e) => n + (e && e.id === id ? e.qty : 0), 0); }
export function hasItem(p, id) { return p.inv.some((e) => e && e.id === id); }
export function slotOf(p, id) { return p.inv.findIndex((e) => e && e.id === id); }

// Czy przedmiot zmieści się w ekwipunku?
export function canAdd(p, id, qty = 1) {
  const def = ITEM_BY_ID[id];
  if (!def) return false;
  if (def.kind === 'weapon' && hasItem(p, id)) return false; // każda broń tylko raz
  if (def.stack > 1) {
    let room = 0;
    for (const e of p.inv) if (e && e.id === id) room += def.stack - e.qty; else if (!e) room += def.stack;
    return room >= qty;
  }
  return p.inv.some((e) => !e);
}

// Dodaje przedmiot. ammo: { mag, reserve } dla broni (np. podniesionej z ziemi).
// Preferowane miejsce (zapamiętany układ gracza) ma pierwszeństwo.
export function addItem(p, id, qty = 1, ammo = null) {
  const def = ITEM_BY_ID[id];
  if (!def || !canAdd(p, id, qty)) return false;
  if (def.stack > 1) {
    for (const e of p.inv) if (qty > 0 && e && e.id === id && e.qty < def.stack) { const k = Math.min(qty, def.stack - e.qty); e.qty += k; qty -= k; }
  }
  while (qty > 0) {
    const pref = p.prefSlots?.[id];
    let slot = pref != null && pref >= 0 && pref < INV_SIZE && !p.inv[pref] ? pref : p.inv.findIndex((e, i) => !e && (def.kind === 'jewel' || def.kind === 'loot' ? i >= HOTBAR : i < HOTBAR)); // v42: biżuteria do plecaka, nie na pasek
    if (slot < 0) slot = p.inv.findIndex((e) => !e);
    if (slot < 0) return false;
    const k = Math.min(qty, def.stack);
    p.inv[slot] = { id, qty: k };
    qty -= k;
  }
  if (def.kind === 'weapon') {
    const w = WEAPON_BY_ID[id];
    p.weapons[id] = ammo ? { mag: Math.min(w.mag, Math.max(0, ammo.mag | 0)), reserve: Math.max(0, ammo.reserve | 0) } : { mag: w.mag, reserve: maxReserve(w) }; // v12: dokupione magazynki bez limitu – nie ucinamy zapasu przy podniesieniu
  }
  return true;
}

// Zabiera qty sztuk z danego miejsca. Zwraca { id, qty, ammo } albo null.
export function takeFromSlot(p, slot, qty = Infinity) {
  const e = p.inv[slot];
  if (!e) return null;
  const k = Math.min(qty, e.qty);
  e.qty -= k;
  if (e.qty <= 0) p.inv[slot] = null;
  let ammo = null;
  if (ITEM_BY_ID[e.id]?.kind === 'weapon' && !hasItem(p, e.id)) {
    ammo = p.weapons[e.id] ? { ...p.weapons[e.id] } : null;
    delete p.weapons[e.id];
    if (p.reloadWeapon === e.id) p.reloadUntil = 0;
  }
  if (p.cur === e.id && !hasItem(p, e.id)) p.cur = null;
  return { id: e.id, qty: k, ammo };
}

export function useOne(p, id) {
  const s = slotOf(p, id);
  if (s < 0) return false;
  takeFromSlot(p, s, 1);
  return true;
}

// Przesunięcie / zamiana miejsc (przeciąganie myszką).
export function move(g, p, from, to) {
  from = from | 0; to = to | 0;
  if (from === to || from < 0 || to < 0 || from >= INV_SIZE || to >= INV_SIZE) return;
  const a = p.inv[from], b = p.inv[to];
  if (!a) return;
  if (b && b.id === a.id && ITEM_BY_ID[a.id].stack > 1) { // łączenie stosów
    const k = Math.min(a.qty, ITEM_BY_ID[a.id].stack - b.qty);
    b.qty += k; a.qty -= k; if (a.qty <= 0) p.inv[from] = null;
  } else { p.inv[from] = b; p.inv[to] = a; }
  p.prefSlots[a.id] = to;
  if (b) p.prefSlots[b.id] = from;
  // przedmiot w ręce wypadł z paska? – chowamy go
  if (p.cur && slotOf(p, p.cur) >= HOTBAR) p.cur = null;
}

// Zapamiętany układ z przeglądarki: { itemId: slot }. Stosowany od razu do posiadanych rzeczy.
export function applyLayout(g, p, layout) {
  if (!layout || typeof layout !== 'object') return;
  const clean = {};
  for (const [id, slot] of Object.entries(layout)) if (ITEM_BY_ID[id] && Number.isInteger(slot) && slot >= 0 && slot < INV_SIZE) clean[id] = slot;
  p.prefSlots = { ...p.prefSlots, ...clean };
  for (const [id, slot] of Object.entries(clean)) {
    const cur = slotOf(p, id);
    if (cur >= 0 && cur !== slot) move(g, p, cur, slot);
  }
}

// Wybór miejsca na pasku (klawisze 1–5).
export function select(g, p, slot) {
  slot = slot | 0;
  if (slot < 0 || slot >= HOTBAR) return;
  const e = p.inv[slot];
  p.cur = e ? e.id : null;
  p.reloadUntil = 0;
}

// ---------------------------------------------------------------- przedmioty na ziemi
export function drop(g, p, slot, qty = Infinity) {
  if (p.state !== 'alive' || p.vehicleId) return g.notifyPlayer(p, { kind: 'error', text: 'Nie możesz teraz nic wyrzucić.' });
  slot = slot | 0;
  const e = p.inv[slot];
  if (!e) return;
  if (!ITEM_BY_ID[e.id]?.droppable) return g.notifyPlayer(p, { kind: 'error', text: 'Tego nie da się wyrzucić.' });
  if (g.groundItems.size >= MAX_GROUND_ITEMS) removeOldest(g);
  const it = takeFromSlot(p, slot, Math.max(1, qty | 0 || Infinity));
  if (!it) return;
  const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
  const x = p.x + fx * 1.4, z = p.z + fz * 1.4;
  const gi = { id: g.nextGroundId++, item: it.id, qty: it.qty, ammo: it.ammo, x, y: heightAt(g.map, x, z, p.y), z, at: g.now, by: p.id };
  g.groundItems.set(gi.id, gi);
  g.notifyPlayer(p, { kind: 'info', text: `Wyrzucono: ${ITEM_BY_ID[it.id].name}${it.qty > 1 ? ` ×${it.qty}` : ''}.` });
  return gi;
}

// v19: przedmiot położony przez grę (np. paralotnia na dachu, gdy ekwipunek pełny) – nie znika po czasie.
export function dropAt(g, id, qty, x, y, z) {
  if (g.groundItems.size >= MAX_GROUND_ITEMS) removeOldest(g);
  const gi = { id: g.nextGroundId++, item: id, qty, ammo: null, x, y, z, at: g.now, keep: true };
  g.groundItems.set(gi.id, gi);
  return gi;
}

// Kilku graczy naraz: serwer przetwarza wiadomości po kolei, więc pierwszy zabiera przedmiot,
// a kolejni dostają informację, że już go nie ma.
export function pickup(g, p, gid) {
  const gi = g.groundItems.get(+gid);
  if (!gi) return g.notifyPlayer(p, { kind: 'error', text: 'Ktoś był szybszy – przedmiotu już nie ma.' });
  if (p.state !== 'alive' || p.vehicleId) return;
  if (dist(p.x, p.z, gi.x, gi.z) > PICKUP_RANGE + 0.5 || !sameFloor(p, gi)) return g.notifyPlayer(p, { kind: 'error', text: 'Podejdź bliżej.' });
  const def = ITEM_BY_ID[gi.item];
  if ((def.kind === 'jewel' || def.kind === 'loot') && p.team === TEAMS.POLICE) { // v42: policja zabezpiecza skradzioną biżuterię
    g.groundItems.delete(gi.id);
    g.notifyPlayer(p, { kind: 'info', text: `Zabezpieczono skradziony łup: ${def.name}${gi.qty > 1 ? ` ×${gi.qty}` : ''}.` });
    return true;
  }
  if (def.kind === 'weapon' && hasItem(p, gi.item)) return g.notifyPlayer(p, { kind: 'error', text: `Masz już: ${def.name}.` });
  if (!canAdd(p, gi.item, gi.qty)) return g.notifyPlayer(p, { kind: 'error', text: 'Ekwipunek jest pełny.' });
  g.groundItems.delete(gi.id);
  addItem(p, gi.item, gi.qty, gi.ammo);
  g.notifyPlayer(p, { kind: 'buy', text: `Podniesiono: ${def.name}${gi.qty > 1 ? ` ×${gi.qty}` : ''}.` });
  return true;
}

function removeOldest(g) {
  let old = null;
  for (const gi of g.groundItems.values()) if (!old || gi.at < old.at) old = gi;
  if (old) g.groundItems.delete(old.id);
}

export function update(g, now) {
  for (const gi of [...g.groundItems.values()]) if (!gi.keep && now - gi.at > GROUND_ITEM_TTL) g.groundItems.delete(gi.id);
}

export function snapshotInv(p) { return p.inv.map((e) => (e ? [e.id, e.qty] : 0)); }
