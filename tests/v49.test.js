// v49: nowy wygląd menu – kod nie może odwoływać się do elementów, ikon i obrazów, których nie ma na stronie.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MODES, CREWS } from '../shared/config.js';

const read = (f) => fs.readFileSync(new URL('../client/' + f, import.meta.url), 'utf8');
const html = read('index.html'), main = read('js/main.js'), css = read('menu.css');

test('v49: main.js, settingsUI.js i menuFx.js używają tylko istniejących id', () => {
  for (const src of [main, read('js/settingsUI.js'), read('js/menuFx.js')])
    for (const [, id] of src.matchAll(/(?:\$|getElementById)\('([\w-]+)'\)/g)) assert.ok(html.includes(`id="${id}"`), `brak #${id}`);
});
test('v49: każda użyta ikona jest w zestawie', () => {
  for (const [, n] of (html + main).matchAll(/href="#i-([a-z]+)"/g)) assert.ok(html.includes(`id="i-${n}"`), n);
  for (const [, n] of main.matchAll(/icon\('(\w+)'\)/g)) assert.ok(html.includes(`id="i-${n}"`), n);
  const map = /MODE_ICON = \{([^}]+)\}/.exec(main)[1];
  for (const m of MODES) { const n = new RegExp(m.id + ": '(\\w+)'").exec(map)?.[1]; assert.ok(n && html.includes(`id="i-${n}"`), 'ikona trybu ' + m.id); }
});
test('v49: obrazy menu i portrety drużyn oraz ekip są w repozytorium', () => {
  const has = (f) => assert.ok(fs.existsSync(new URL('../client/' + f, import.meta.url)), f);
  for (const [, f] of (css + read('style.css')).matchAll(/url\(([^)]+)\)/g)) has(f);
  for (const a of ['police', 'thieves', ...CREWS.map((c) => (c.model === 'thieves' ? 'kaptury' : c.model))]) has(`img/menu/p-${a}.webp`);
});
