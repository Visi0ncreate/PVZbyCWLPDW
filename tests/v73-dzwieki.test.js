// v73: nagrane dźwięki – spis zgadza się z plikami, każda broń i każdy pojazd ma swój dźwięk, silnik brzmi płynnie.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BANK } from '../client/js/soundBank.js';
import { bankFiles, SHOTS } from '../client/js/audio.js';
import { engineProfile, engineMix, nextGear, revsAt, GEARS } from '../client/js/engineSound.js';
import { VEHICLE_BY_ID } from '../shared/vehicles.js';
import { WEAPON_BY_ID } from '../shared/weapons.js';

const dir = new URL('../client/sfx/', import.meta.url);

test('v73: każdy plik ze spisu istnieje, w folderze nie ma zbędnych, a całość jest lekka', () => {
  const have = fs.readdirSync(dir).sort();
  assert.deepEqual(bankFiles().map((f) => `${f}.mp3`).sort(), have);
  assert.ok(have.reduce((s, f) => s + fs.statSync(new URL(f, dir)).size, 0) < 2.5e6, 'nagrania poniżej 2,5 MB');
});

test('v73: każda broń palna ma nagranie strzału', () => {
  for (const w of Object.values(WEAPON_BY_ID)) if (!w.melee) assert.ok(BANK[SHOTS[w.id]?.[0]], w.id);
});

test('v73: każdy pojazd ma silnik, mocniejsze auta brzmią inaczej niż zwykłe', () => {
  for (const d of Object.values(VEHICLE_BY_ID)) { const p = engineProfile(d); for (const n of [p.idle, p.load]) if (n) assert.ok(BANK[n].loop > 0.5, `${d.id}: ${n}`); }
  const of = (body) => engineProfile(Object.values(VEHICLE_BY_ID).find((d) => d.body === body)).name;
  assert.deepEqual(['lancer', 'muscle', 'suv', 'wicher', 'super', 'moto_sport'].map(of), ['eng', 'v8', 'v8', 'sport', 'sport', 'moto']);
});

test('v73: obroty rosną na biegu, spadają po zmianie w górę, a na granicy biegów silnik nie skacze', () => {
  let g = 0, ups = 0; for (let k = 0; k <= 1; k += 0.005) { const n = nextGear(g, k); if (n > g) { ups++; assert.ok(revsAt(n, k) < revsAt(g, k)); } g = n; }
  assert.equal(ups, GEARS.length - 1);
  const up = nextGear(0, GEARS[0] + 0.001); assert.equal(up, 1); assert.equal(nextGear(up, GEARS[0] - 0.005), 1);
  assert.equal(nextGear(5, 0), 0);
});

test('v73: tempo i głośność silnika są w rozsądnych granicach i zmieniają się bez skoków', () => {
  for (const d of Object.values(VEHICLE_BY_ID)) {
    const p = engineProfile(d); let last = null;
    for (let r = 0; r <= 1.0001; r += 0.01) {
      const m = engineMix(p, r, 1);
      for (const k of ['idleRate', 'loadRate']) assert.ok(m[k] > 0.3 && m[k] < 2.5, `${d.id} ${k} ${m[k]}`);
      assert.ok(m.idleGain + m.loadGain > 0.5 && m.idleGain >= -1e-9 && m.loadGain < 1.3, d.id);
      if (last) for (const k in m) assert.ok(Math.abs(m[k] - last[k]) < 0.09, `${d.id} ${k}`);
      last = m;
    }
    assert.ok(engineMix(p, 0.5, 0).idleGain + engineMix(p, 0.5, 0).loadGain < engineMix(p, 0.5, 1).idleGain + engineMix(p, 0.5, 1).loadGain, 'bez gazu ciszej');
  }
});
