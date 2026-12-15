// Przedmioty ekwipunku: wszystkie bronie + narzędzia i rzeczy jednorazowe.
// Ekwipunek ma 20 miejsc: 0–4 to pasek szybkiego dostępu (klawisze 1–5), 5–19 to plecak.
// Pieniądze NIE są przedmiotem – nie da się ich wyrzucić ani podnieść.
import { WEAPONS } from './weapons.js';

export const INV_SIZE = 20;
export const HOTBAR = 5;

const I = (o) => Object.freeze({ stack: 1, team: null, price: 0, droppable: true, ...o });

export const ITEMS = [
  ...WEAPONS.map((w) => I({ id: w.id, kind: 'weapon', name: w.name, team: w.team, price: w.price, model: w.model, desc: w.desc })),
  I({ id: 'cuffs', kind: 'tool', name: 'Kajdanki', team: 'police', price: 0, model: 'cuffs',
      desc: 'Bez kajdanek nie zatrzymasz złodzieja. Podejdź do sparaliżowanego, powalonego lub osłabionego złodzieja i naciśnij [E].' }),
  I({ id: 'medkit', kind: 'consumable', name: 'Apteczka', price: 600, stack: 3, heal: 50, model: 'medkit',
      desc: 'Leczy 50 HP. Wybierz ją na pasku (1–5) i kliknij LPM. Do 3 sztuk w jednym miejscu.' }),
  I({ id: 'carKey', kind: 'key', name: 'Kluczyki', price: 0, droppable: false, model: 'key',
      desc: 'Kluczyki do twojego pojazdu (dostajesz je przy zakupie auta i przy wyjęciu go z garażu). [U] zamyka i otwiera auto z odległości do 40 m. Do zamkniętego auta nikt nie wsiądzie, ale można z niego wysiąść.' }),
  I({ id: 'lockpick', kind: 'tool', name: 'Wytrych', team: 'thieves', price: 2500, model: 'lockpick',
      desc: 'Gdy masz go w ekwipunku, napad trwa o 30% krócej.' }),
];
export const ITEM_BY_ID = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

// Darmowe wyposażenie wydawane przez kwatermistrza na komendzie (id -> ile maksymalnie można mieć z przydziału).
export const POLICE_FREE_GEAR = { glock: 1, taser: 1, cuffs: 1, medkit: 1 };
// Startowy ekwipunek drużyn (w tej kolejności trafia na pasek 1–5).
export const STARTER_ITEMS = { police: ['glock', 'taser', 'cuffs'], thieves: ['crowbar'] };
// Co sprzedaje paser złodziei w kryjówkach.
export const FENCE_STOCK = ['crowbar', 'revolver', 'sawnoff', 'smg', 'rifle', 'medkit', 'lockpick'];
// Co można kupić w zbrojowni komendy (poza darmowym przydziałem).
export const ARMORY_STOCK = ['baton', 'shotgun', 'carbine', 'sniper', 'medkit'];
