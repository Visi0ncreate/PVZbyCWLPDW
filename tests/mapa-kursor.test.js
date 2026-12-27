// Kursor przy oknach: przeglądarka oddaje i łapie mysz z opóźnieniem, a okno albo mapa otwarte w międzyczasie muszą dostać kursor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../client/js/game.js', import.meta.url), 'utf8');
const body = src.match(/\n {6}lock: \(\) => \{\n([\s\S]*?)\n {6}\},\n/)[1];

function setup({ map = false, laptop = false } = {}) {
  const canvas = {}, document = { pointerLockElement: null, exits: 0, exitPointerLock() { this.exits++; } };
  const g = { hud: { bigMap: { open: map } }, laptop: { open: laptop }, shop: {}, inv: {}, freeLook: true, mapUnlock: false, closed: 0, closeOverlay() { this.closed++; const was = this.hud.bigMap.open; this.hud.bigMap.open = false; return was; } };
  const fire = new Function('document', 'canvas', 'performance', body).bind(g, document, canvas, { now: () => 1000 });
  return { g, document, lock: () => { document.pointerLockElement = canvas; fire(); }, unlock: () => { document.pointerLockElement = null; fire(); } };
}

test('kursor: mysz złapana już po otwarciu mapy albo tabletu od razu wraca, a mapa zostaje', () => {
  for (const o of [{ map: true }, { laptop: true }]) {
    const { g, document, lock, unlock } = setup(o);
    lock(); assert.equal(document.exits, 1);
    unlock(); assert.equal(g.hud.bigMap.open, !!o.map);
  }
});

test('kursor: w zwykłej grze mysz zostaje złapana, a oddana przez Esc zamyka mapę', () => {
  const { g, document, lock, unlock } = setup(); lock(); assert.equal(document.exits, 0); assert.equal(g.freeLook, false);
  g.hud.bigMap.open = true; unlock(); assert.equal(g.hud.bigMap.open, false);
});

test('kursor: powtórzone zdarzenie o oddaniu myszy nie zamyka świeżo otwartej mapy', () => {
  const { g, lock, unlock } = setup(); lock();
  g.hud.bigMap.open = true; g.mapUnlock = true; // tak robi BigMap.toggle
  unlock(); unlock(); assert.equal(g.hud.bigMap.open, true);
});
