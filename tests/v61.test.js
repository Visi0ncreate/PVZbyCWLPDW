// v61: runda zaczyna się bez menu gry (freeLook włączone od początku, bo przeglądarka nie odda kursora bez akcji gracza).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('v61: na starcie rundy menu gry jest schowane', () => {
  const src = readFileSync(new URL('../client/js/game.js', import.meta.url), 'utf8');
  const bind = src.slice(src.indexOf('  bindInput() {'), src.indexOf('  menuOpen() {'));
  assert.equal(/this\.freeLook = (true|false);/.exec(bind)?.[1], 'true');
  assert.match(src, /\$\('clickToPlay'\)\.classList\.toggle\('hidden', locked \|\| this\.freeLook/);
});
