// Lekkie rzeczy z okradanego domku (misja „Skok na domek”): trafiają do ekwipunku, sprzedaje się je w dowolnym lombardzie.
// Osobny plik, bo korzysta z niego i ekwipunek (items.js), i sama misja (kombajn.js).
export const HOUSE_ITEM_VALUE = 1000;
export const LIGHT_LOOT = [['laptop', 'Laptop'], ['jewels', 'Szkatułka z biżuterią'], ['ring', 'Złoty pierścionek'], ['watch', 'Zegarek'], ['phone', 'Telefon'], ['tablet', 'Tablet'], ['camera', 'Aparat']];
export const lootId = (id) => 'h_' + id;                       // id rzeczy z domku → id przedmiotu w ekwipunku
export const isHouseLoot = (e) => !!e && e.id.startsWith('h_'); // e – miejsce w ekwipunku { id, qty }
