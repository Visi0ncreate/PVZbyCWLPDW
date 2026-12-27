// Nicki nad graczami to małe białe napisy bez tła, a nazwy miejsc są tylko na mapie i na szyldach – nic nie lata nad ziemią.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const DIR = new URL('../client/js/', import.meta.url);
const read = (f) => readFileSync(new URL(f, DIR), 'utf8');

test('nazwy miejsc: żaden plik nie stawia tablic nad ziemią, a mapa dalej je podpisuje', () => {
  for (const f of readdirSync(DIR).filter((f) => f.endsWith('.js'))) assert.doesNotMatch(read(f), /placeSign|Sprite\(`?'?(Billboard ·|PAS STARTOWY|CUMOWANIE)/, f);
  assert.doesNotMatch(read('world.js'), /textSprite\(/);
  assert.match(read('hud.js'), /for \(const t of m\.towns\).*label\(t\.name/); assert.match(read('hud.js'), /m\.pois/);
});
test('szyldy na ścianach sklepów i celów napadów zostają', () => {
  assert.match(read('world.js'), /boardSprite\(tg\.shortName/); assert.match(read('world.js'), /boardSprite\(cs\.short/); assert.match(read('jeweler.js'), /signTex\(\)/);
});
test('nick: biały napis bez panelu, stała mała wysokość na ekranie, tekst gracza bez tłumaczenia', () => {
  const src = read('signs.js'), fn = src.slice(src.indexOf('export function nickSprite'), src.indexOf('// Szyld (kaseton)'));
  assert.match(fn, /fillStyle = '#fff'/); assert.doesNotMatch(fn, /fillRect|\.fill\(\)|cut\(/); assert.match(fn, /raw\(name\)/); assert.match(fn, /sizeAttenuation = false/);
  assert.ok(+src.match(/NICK_SIZE = ([\d.]+)/)[1] <= 0.05);
  assert.match(read('game.js'), /const tag = nickSprite\(sp\.np \? tr\('Policja'\) : this\.names\.get\(sp\.id\)/);
});
