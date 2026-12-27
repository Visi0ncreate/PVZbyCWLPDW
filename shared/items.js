// Przedmioty ekwipunku: wszystkie bronie + narzędzia i rzeczy jednorazowe.
// Ekwipunek ma 20 miejsc: 0–4 to pasek szybkiego dostępu (klawisze 1–5), 5–19 to plecak.
// Pieniądze NIE są przedmiotem – nie da się ich wyrzucić ani podnieść.
import { WEAPONS } from './weapons.js';
import { CRATE_KINDS } from './jeweler.js';
import { LIGHT_LOOT, lootId } from './houseLoot.js';

export const INV_SIZE = 20;
export const HOTBAR = 5;

const I = (o) => Object.freeze({ stack: 1, team: null, price: 0, droppable: true, ...o });

export const ITEMS = [
  ...WEAPONS.map((w) => I({ id: w.id, kind: 'weapon', name: w.name, team: w.team, price: w.price, model: w.model, desc: w.desc })),
  I({ id: 'cuffs', kind: 'tool', name: 'Kajdanki', team: 'police', price: 0, model: 'cuffs',
      desc: 'Bez kajdanek nie zatrzymasz złodzieja. Podejdź do sparaliżowanego, powalonego lub osłabionego złodzieja i naciśnij [E].' }),
  I({ id: 'medkit', kind: 'consumable', name: 'Apteczka', price: 600, stack: 3, heal: 50, model: 'medkit',
      desc: 'Leczy 50 HP. Wybierz ją na pasku (‹slots›) i naciśnij ‹fire›. Do 3 sztuk w jednym miejscu.' }),
  // v67: kamizelka – nie zajmuje miejsca w ekwipunku, zakłada się od razu przy zakupie u NPC w bazie; v78: jeden daje armor, razem najwyżej maxArmor
  I({ id: 'vest', kind: 'armor', name: 'Pancerz', price: 2000, armor: 50, maxArmor: 100, droppable: false, model: 'vest',
      desc: 'Dodaje 50 HP ponad pełne zdrowie. Można mieć dwa naraz, czyli 100 HP. Obrażenia najpierw zabiera pancerz, dopiero potem zdrowie. Działa do zużycia; przepada po powaleniu, śmierci i w areszcie.' }),
  I({ id: 'carKey', kind: 'key', name: 'Kluczyki', price: 0, droppable: false, model: 'key',
      desc: 'Kluczyki do twojego pojazdu (dostajesz je przy zakupie auta i przy wyjęciu go z garażu). [U] zamyka i otwiera auto z odległości do 40 m. Do zamkniętego auta nikt nie wsiądzie, ale można z niego wysiąść.' }),
  I({ id: 'lockpick', kind: 'tool', name: 'Wytrych', team: 'thieves', price: 2500, model: 'lockpick',
      desc: 'Gdy masz go w ekwipunku, napad trwa o 30% krócej.' }),
  // v15: misja „Artur do wulkanu” – Artur „w ekwipunku” (niesiony na plecach). Nie da się go wyrzucić:
  // trafia na ziemię dopiero, gdy niosący zostanie powalony, skuty albo się rozłączy.
  I({ id: 'artur', kind: 'cargo', name: 'Artur', team: 'thieves', price: 0, droppable: false, model: 'artur',
      desc: 'Niesiesz Artura. Podejdź z nim do tyłu wywrotki i naciśnij [E], żeby położyć go na pace.' }),
  // v19: nagroda z misji Ślusarza – paralotnia. Leży w ekwipunku (nie trzeba jej trzymać w ręku):
  // zejście z krawędzi dachu wieżowca otwiera ją samo i można bezpiecznie sfrunąć na ziemię.
  I({ id: 'paraglider', kind: 'tool', name: 'Paralotnia', team: 'thieves', price: 0, model: 'paraglider',
      desc: 'Nagroda od Rybaka. Mając ją w ekwipunku, zejdź z krawędzi dachu wieżowca – paralotnia otworzy się sama. Kierunek – myszką albo ‹left›/‹right› (zakręt), ‹fwd›: nurkuj i rozpędź się, ‹back›: wyrównaj i zwolnij.' }),
  // v20: nagroda za przejście całego wieżowca jubilera – jednorazowa lotnia (znika po wylądowaniu).
  I({ id: 'hangglider', kind: 'tool', name: 'Lotnia', team: 'thieves', price: 0, model: 'hangglider',
      desc: 'Jednorazowa lotnia z dachu jubilera. Mając ją w ekwipunku, zejdź z krawędzi dachu wieżowca – rozłoży się sama. Szybsza od paralotni. Kierunek – myszką albo ‹left›/‹right› (zakręt), ‹fwd›: nurkuj i rozpędź się, ‹back›: wyrównaj i wznieś się z rozpędu. Po wylądowaniu znika. Bez lotni skok z wieżowca to śmierć!' }),
  // v42: łup z gablot jubilera – układa się w stosy, zamienia się na gotówkę dopiero w lombardzie.
  ...CRATE_KINDS.map((k) => I({ id: k.id, kind: 'jewel', name: k.item, team: 'thieves', stack: 99, model: 'jw_' + k.id,
    desc: 'Łup od jubilera. Sprzedasz go w dowolnym lombardzie: podejdź do lady i naciśnij [E]. Uważaj – policja odbierze ci go przy zatrzymaniu.' })),
  // lekkie rzeczy z okradanego domku – od razu w ekwipunku, zostają w nim też po skończonym zleceniu
  ...LIGHT_LOOT.map(([id, name]) => I({ id: lootId(id), kind: 'loot', name, team: 'thieves', stack: 9, model: 'hl_' + id,
    desc: 'Łup z okradzionego domu. Sprzedasz go w dowolnym lombardzie: podejdź do lady i naciśnij [E]. Uważaj – policja odbierze ci go przy zatrzymaniu.' })),
];
export const ITEM_BY_ID = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

// Darmowe wyposażenie (nie broń) wydawane przez kwatermistrza na komendzie (id -> ile maksymalnie z przydziału).
// v13: Glock i taser są bronią startową policji – wydaje się je jak każdą posiadaną broń.
export const POLICE_FREE_GEAR = { cuffs: 1, medkit: 1 };
// Startowy ekwipunek drużyn (w tej kolejności trafia na pasek 1–5).
export const STARTER_ITEMS = { police: ['glock', 'taser', 'cuffs', 'baton'], thieves: ['crowbar'] };
// v13: broń kupuje się WYŁĄCZNIE w sklepie z bronią w Skołyszynie (każda drużyna widzi swój towar).
// Kupiona broń jest zapisana na rundę – odbiera się ją (także po śmierci lub zgubieniu) u NPC w swojej bazie.
// Apteczki i wytrych trafiają od razu do ekwipunku.
export const GUN_SHOP_STOCK = {
  police: ['shotgun', 'carbine', 'sniper', 'medkit'],
  thieves: ['revolver', 'sawnoff', 'smg', 'rifle', 'medkit', 'lockpick'],
};
// Broń, którą każdy ma od początku rundy (do odebrania w bazie).
export function starterOwned(team) { return WEAPONS.filter((w) => w.team === team && w.price === 0).map((w) => w.id); }
