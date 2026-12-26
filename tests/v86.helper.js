// Rodzaje wiadomości i pól, które zna serwer – wyciągnięte z kodu, żeby test śmieci obejmował też te dodane później.
import fs from 'node:fs';
const src = ['server/game.js', 'server/lobby.js', ...fs.readdirSync(new URL('../server/systems', import.meta.url)).map((f) => `server/systems/${f}`)].map((f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
export const protocol = {
  types: () => [...new Set([...src[0].matchAll(/case '(\w+)':/g)].map((m) => m[1]).concat('st'))],
  keys: () => [...new Set(src.flatMap((s) => [...s.matchAll(/\b(?:m|msg)\.(\w+)/g)].map((m) => m[1])))].filter((k) => k !== 't' && k !== 'seq'),
};
