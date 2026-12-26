// v91: gra nazywa się Crowbarons, nowe logo w menu i przy wczytywaniu, nazwy miast tylko na mapie.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { gameTexts } from './jezyki.helper.js';

const read = (p) => readFileSync(new URL(`../client/${p}`, import.meta.url), 'utf8');

test('nazwa: tytuł strony i teksty gry bez starej nazwy', () => {
  assert.match(read('index.html'), /<title>Crowbarons<\/title>/);
  assert.deepEqual(gameTexts().filter((t) => /Policja vs Złodzieje|\bPVZ –/.test(t.text)).map((t) => t.where), []);
});
test('logo: menu, wczytywanie i ikona karty wskazują istniejące pliki', () => {
  const html = read('index.html');
  assert.equal(html.match(/<img src="img\/logo\.webp"[^>]*alt="Crowbarons"/g)?.length, 1);
  assert.match(html, /<div class="ld-logo"><img src="img\/logo-napis\.webp"[^>]*alt="Crowbarons"/);
  for (const f of ['logo.webp', 'logo-napis.webp', 'favicon.png']) { assert.ok(html.includes(`img/${f}`)); assert.ok(existsSync(new URL(`../client/img/${f}`, import.meta.url))); }
});
test('nazwy miast: na mapie zostają, nad miastami ich nie ma', () => {
  assert.doesNotMatch(read('js/world.js'), /placeSign\(t\.name/);
  assert.match(read('js/hud.js'), /for \(const t of m\.towns\).*label\(t\.name/);
});
