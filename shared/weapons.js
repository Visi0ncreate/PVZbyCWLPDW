// Bronie. damage = obrażenia jednego pocisku, pellets = liczba śrucin,
// fireInterval = sekundy między strzałami (szybkostrzelność = 60/fireInterval strz./min),
// range w metrach, mag = magazynek, reload w sekundach, reserveMags = ile magazynków zapasu,
// melee = broń biała (bez amunicji), spread = rozrzut w radianach.
const W = (o) => Object.freeze({ pellets: 1, spread: 0.01, melee: false, infiniteReserve: false, reserveMags: 4, ...o });

export const WEAPONS = [
  // ===== POLICJA (taser, pałka i kajdanki są w wyposażeniu za darmo) =====
  W({ id: 'glock', team: 'police', slot: 1, name: 'Glock 17', price: 0, damage: 18, fireInterval: 0.22, range: 60, mag: 17, reload: 1.6, infiniteReserve: true, model: 'pistol',
      desc: 'Startowy pistolet. Nieskończona amunicja zapasowa.' }),
  W({ id: 'taser', team: 'police', slot: 2, name: 'Taser', price: 0, damage: 5, fireInterval: 1.2, range: 12, mag: 1, reload: 2.5, infiniteReserve: true, nonLethal: true, stun: true, spread: 0.02, model: 'taser',
      desc: 'Darmowy (u kwatermistrza). Paraliżuje złodzieja na kilka sekund (nie zabija). Potem skuj go kajdankami [E].' }),
  W({ id: 'baton', team: 'police', slot: 3, name: 'Pałka teleskopowa', price: 0, damage: 25, fireInterval: 0.75, range: 2.8, mag: 0, reload: 0, melee: true, nonLethal: true, model: 'baton',
      desc: 'Darmowa, w wyposażeniu od startu. Z bliska: 4 ciosy powalają, po 3 można skuć. Nie zabija.' }),
  W({ id: 'shotgun', team: 'police', slot: 4, name: 'Strzelba patrolowa', price: 4500, damage: 10, pellets: 8, spread: 0.07, fireInterval: 0.9, range: 22, mag: 6, reload: 3.0, model: 'shotgun',
      desc: 'Ogromne obrażenia z bliska, krótki zasięg.' }),
  W({ id: 'carbine', team: 'police', slot: 5, name: 'Karabinek szturmowy', price: 16000, damage: 15, fireInterval: 0.1, range: 90, mag: 30, reload: 2.4, spread: 0.018, model: 'rifle',
      desc: 'Uniwersalny: dobry zasięg i szybkostrzelność.' }),
  W({ id: 'sniper', team: 'police', slot: 6, name: 'Karabin snajperski', price: 18000, damage: 85, fireInterval: 1.6, range: 250, mag: 5, reload: 3.5, spread: 0.0, model: 'sniper',
      desc: 'Bardzo duży zasięg, wolny.' }),

  // ===== ZŁODZIEJE =====
  W({ id: 'crowbar', team: 'thieves', slot: 1, name: 'Łom', price: 0, damage: 20, fireInterval: 0.7, range: 2.6, mag: 0, reload: 0, melee: true, model: 'crowbar',
      desc: 'Startowy. Służy do napadów [E] i walki z bliska: 5 ciosów powala.' }),
  W({ id: 'revolver', team: 'thieves', slot: 2, name: 'Rewolwer', price: 1200, damage: 40, fireInterval: 0.8, range: 55, mag: 6, reload: 2.8, model: 'revolver',
      desc: 'Tani, mocny, wolny.' }),
  W({ id: 'smg', team: 'thieves', slot: 3, name: 'Pistolet maszynowy', price: 13000, damage: 11, fireInterval: 0.07, range: 35, mag: 32, reload: 2.0, spread: 0.035, model: 'smg',
      desc: 'Duża szybkostrzelność, mały zasięg.' }),
  W({ id: 'sawnoff', team: 'thieves', slot: 4, name: 'Obrzyn', price: 6500, damage: 12, pellets: 7, spread: 0.11, fireInterval: 0.5, range: 12, mag: 2, reload: 2.2, model: 'sawnoff',
      desc: 'Bardzo krótki zasięg, bardzo wysokie obrażenia.' }),
  W({ id: 'rifle', team: 'thieves', slot: 5, name: 'Karabin szturmowy', price: 18000, damage: 15, fireInterval: 0.1, range: 85, mag: 30, reload: 2.5, spread: 0.02, model: 'rifle',
      desc: 'Najdroższa broń złodziei.' }),
];

export const WEAPON_BY_ID = Object.fromEntries(WEAPONS.map((w) => [w.id, w]));

export function weaponsForTeam(team) {
  return WEAPONS.filter((w) => w.team === team);
}

export function starterWeaponFor(team) {
  return WEAPONS.find((w) => w.team === team && w.price === 0);
}

// Całe darmowe wyposażenie startowe drużyny (policja: Glock + taser + pałka).
export function starterWeaponsFor(team) {
  return WEAPONS.filter((w) => w.team === team && w.price === 0);
}

// Cena uzupełnienia amunicji do pełna (zapas): 10% ceny broni, min 100.
export function ammoRefillPrice(w) {
  if (w.melee || w.infiniteReserve) return 0;
  return Math.max(100, Math.round(w.price * 0.1 / 50) * 50);
}

// v12: cena jednego magazynka (kupowanie bez limitu zamiast „amunicji do pełna”): 3% ceny broni, min. $50.
export function magPrice(w) {
  if (w.melee || w.infiniteReserve) return 0;
  return Math.max(50, Math.round(w.price * 0.03 / 10) * 10);
}

export function maxReserve(w) {
  return w.melee ? 0 : w.mag * w.reserveMags;
}

export function dps(w) {
  return (w.damage * w.pellets) / w.fireInterval;
}
