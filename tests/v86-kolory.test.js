import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CREWS } from '../shared/config.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
// nasycenie koloru w OKLab (0 = szary, ok. 0,25 = neon)
function chroma(r, g, b) {
  const [R, G, B] = [r, g, b].map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return Math.hypot(1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s);
}

test('v86: interfejs w grze nie ma neonowych kolorów', () => {
  for (const f of ['client/gra.css', 'client/laptop.css']) {
    const css = read(f).split('\n').filter((l) => !/heat|#minimap/i.test(l)).join('\n'), cols = []; // obława ma zostać wyraźnie fioletowa
    for (const [, h] of css.matchAll(/(?<![&\w])#([0-9a-f]{6})\b/gi)) cols.push([1, 3, 5].map((i) => parseInt(h.slice(i - 1, i + 1), 16)));
    for (const [, r, g, b] of css.matchAll(/rgba?\((\d+), ?(\d+), ?(\d+)/g)) cols.push([+r, +g, +b]);
    assert.ok(cols.length, f);
    for (const c of cols) assert.ok(chroma(...c) < 0.17, `${f}: rgb(${c}) jest zbyt jaskrawy`);
  }
});

test('v86: blade są tylko elementy w grze, menu zachowuje swoje kolory', () => {
  const gra = read('client/gra.css').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, sel] of gra.matchAll(/([^{}]+)\{/g)) for (const s of sel.split(/,(?![^(]*\))/)) assert.match(s.trim(), /^(body\.in-game|#minimap|#hud)/, s);
  assert.match(read('client/menu.css'), /--blue: #2f7bff; --red: #ff2d45/);
  const html = read('client/index.html'); assert.ok(html.indexOf('gra.css') > html.indexOf('menu.css'));
  for (const c of CREWS) { const f = (h) => chroma(...[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))); assert.ok(f(c.pale) < f(c.color), c.id); }
});
