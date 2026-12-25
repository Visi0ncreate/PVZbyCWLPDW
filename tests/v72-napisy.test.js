// v72: napisy na modelach i w świecie gry zawsze po angielsku, nowe ikony mapy, autobusy bez nazw przewoźników.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tr, trWorld, raw, setTrLang } from '../client/js/tr.js';

const src = (f) => fs.readFileSync(new URL(`../client/js/${f}.js`, import.meta.url), 'utf8');

test('napisy świata: po angielsku także przy polskim języku gry, a reszta tekstów zostaje po polsku', () => {
  setTrLang('pl');
  assert.equal(trWorld('JASTRZĘBIE MIASTO'), 'HAWK CITY'); assert.equal(trWorld('POLICJA'), 'POLICE'); assert.equal(trWorld('JUBILER „DIAMENT”'), '“DIAMOND” JEWELER');
  assert.equal(trWorld(raw('Policja')), 'Policja'); assert.equal(tr('POLICJA'), 'POLICJA');
  setTrLang('en'); assert.equal(trWorld('POLICJA'), 'POLICE'); assert.equal(tr('POLICJA'), 'POLICE'); setTrLang('pl');
});
test('komenda i autobusy: nazwa od Patryka na komendzie, brak nazw przewoźników', () => {
  assert.match(src('basesExterior'), /INDUSTRIAL STREET POLICE DEPARTMENT/); assert.doesNotMatch(src('basesExterior'), /KOMENDA (GŁÓWNA )?POLICJI/);
  assert.doesNotMatch(src('buses'), /PGZK|MKS|Jasiel|Jasło/);
});
test('ikony mapy: przezroczyste tło, czubek pinezki na środku dolnej krawędzi rozmiaru 128×128', () => {
  for (const n of ['jubiler', 'policja', 'salon', 'sklep-bron']) { const b = fs.readFileSync(new URL(`../client/img/map/${n}.png`, import.meta.url)); assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20), b[25]], [128, 128, 6], n); }
});
test('policjant: tekstury w pliku GLB są całe', () => {
  const b = fs.readFileSync(new URL('../client/models/police.glb', import.meta.url)), n = b.readUInt32LE(12), J = JSON.parse(b.subarray(20, 20 + n).toString());
  for (const im of J.images) { const v = J.bufferViews[im.bufferView], o = 28 + n + (v.byteOffset || 0); assert.equal(b.toString('latin1', o, o + 4), 'RIFF'); assert.equal(b.readUInt32LE(o + 4) + 8, v.byteLength); }
});
