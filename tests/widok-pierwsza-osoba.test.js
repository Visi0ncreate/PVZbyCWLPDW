// Widok z pierwszej osoby: kiedy działa, gdzie jest kamera, ściany i zakładka „Gra” w ustawieniach.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { seesFirst, followHead, eyeRoom, PITCH } from '../client/js/firstPerson.js';
import { DEFAULTS } from '../client/js/settings.js';

test('pierwsza osoba tylko pieszo i tylko po włączeniu; w pojazdach zawsze trzecia', () => {
  assert.equal(DEFAULTS.view, 'third', 'domyślnie jak dotąd');
  const foot = { st: 'alive' };
  assert.equal(seesFirst('third', foot), false);
  assert.equal(seesFirst('first', foot), true);
  assert.equal(seesFirst('first', { st: 'jailed' }), true);
  assert.equal(seesFirst('first', { st: 'downed' }), false);
  for (const k of ['vehicle', 'board', 'alight', 'tumble', 'bail', 'glide', 'dance']) assert.equal(seesFirst('first', { ...foot, [k]: {} }), false, k);
});

test('kamera idzie za głową bez skoków, a bez kołysania prawie nie reaguje na krok', () => {
  const range = (bob) => { let h = null, lo = 9, hi = 0; for (let i = 0; i < 240; i++) { h = followHead(h, { y: 1.7 + 0.04 * Math.sin(i / 60 * Math.PI * 5), f: 0.05, s: 0.03 }, bob, 1 / 60); if (i > 60) { lo = Math.min(lo, h.y); hi = Math.max(hi, h.y); } } return hi - lo; };
  assert.ok(range(false) < 0.02 && range(true) > range(false) * 2, `${range(false)} ${range(true)}`);
  let h = { y: 1.7, f: 0, s: 0 }, prev = h.y; // kucnięcie
  for (let i = 0; i < 60; i++) { followHead(h, { y: 1.15, f: 0.1, s: 0 }, false, 1 / 60); assert.ok(prev - h.y < 0.15); prev = h.y; }
  assert.ok(h.y < 1.3, 'kamera schodzi razem z postacią');
});

test('oczy nie wychodzą za ścianę', () => {
  const wall = { minX: -5, maxX: 5, minZ: 0.4, maxZ: 0.8, y0: 0, h: 4 };
  assert.ok(eyeRoom([wall], [0, 1.7, 0], [0, 0, 1], 0.5) < 0.3);
  assert.equal(eyeRoom([], [0, 1.7, 0], [0, 0, 1], 0.2), 0.2);
  assert.ok(PITCH.first[0] < PITCH.third[0] && PITCH.first[1] > PITCH.third[1]);
});

test('ustawienia: zakładka „Gra” jest pierwsza i ma język oraz widok', () => {
  const html = readFileSync(new URL('../client/index.html', import.meta.url), 'utf8'), ui = readFileSync(new URL('../client/js/settingsUI.js', import.meta.url), 'utf8');
  const tabs = [...html.slice(html.indexOf('id="setTabs"')).matchAll(/data-tab="(\w+)"/g)].map((m) => m[1]);
  assert.equal(tabs[0], 'game'); assert.ok(!tabs.includes('lang'));
  const game = ui.slice(ui.indexOf("tab === 'game'"), ui.indexOf("tab === 'audio'"));
  assert.ok(game.includes('data-lang') && game.includes('data-view'));
});
