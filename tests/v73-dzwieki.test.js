// v73: nagrane dźwięki – spis zgadza się z plikami, każda broń i każdy pojazd ma swój dźwięk, silnik brzmi płynnie.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BANK } from '../client/js/soundBank.js';
import { bankFiles, SHOTS, setListener, panOf } from '../client/js/audio.js';
import { ENGINES } from '../client/js/engineBank.js';
import { engineProfile, engineMix, nextGear, revsAt, GEARS } from '../client/js/engineSound.js';
import { VEHICLE_BY_ID } from '../shared/vehicles.js';
import { WEAPON_BY_ID } from '../shared/weapons.js';

const dir = new URL('../client/sfx/', import.meta.url);

test('v73: każdy plik ze spisu istnieje, w folderze nie ma zbędnych, a całość jest lekka', () => {
  const have = fs.readdirSync(dir).sort();
  assert.deepEqual(bankFiles().map((f) => `${f}.mp3`).sort(), have);
  assert.ok(have.reduce((s, f) => s + fs.statSync(new URL(f, dir)).size, 0) < 4.5e6, 'nagrania poniżej 4,5 MB');
});

test('v73: każda broń palna ma nagranie strzału', () => {
  for (const w of Object.values(WEAPON_BY_ID)) if (!w.melee) assert.ok(BANK[SHOTS[w.id]?.[0]], w.id);
});

test('v73: każdy pojazd ma silnik, mocniejsze auta i różne motocykle brzmią inaczej', () => {
  for (const d of Object.values(VEHICLE_BY_ID)) for (const l of engineProfile(d).layers) assert.ok(bankFiles().includes(l.file), `${d.id}: ${l.file}`);
  const of = (body) => engineProfile(Object.values(VEHICLE_BY_ID).find((d) => d.body === body)).name;
  assert.deepEqual(['lancer', 'muscle', 'suv', 'wicher', 'super', 'moto_sport', 'moto_chopper', 'moto_dirt', 'ursus'].map(of), ['eng', 'v8', 'v8', 'sport', 'sport', 'moto', 'twin', 'single', 'twin']);
  for (const [k, L] of Object.entries(ENGINES)) for (let i = 1; i < L.length; i++) assert.ok(L[i].rpm / L[i - 1].rpm < 2, `${k}: sąsiednie nagrania są blisko, więc tempo zmienia się mało`);
});

test('v73: obroty rosną na biegu, spadają po zmianie w górę, a na granicy biegów silnik nie skacze', () => {
  let g = 0, ups = 0; for (let k = 0; k <= 1; k += 0.005) { const n = nextGear(g, k); if (n > g) { ups++; assert.ok(revsAt(n, k) < revsAt(g, k)); } g = n; }
  assert.equal(ups, GEARS.length - 1);
  const up = nextGear(0, GEARS[0] + 0.001); assert.equal(up, 1); assert.equal(nextGear(up, GEARS[0] - 0.005), 1);
  assert.equal(nextGear(5, 0), 0);
});

test('v73: tempo i głośność silnika są w rozsądnych granicach i zmieniają się bez skoków', () => {
  const vol = (m) => Math.hypot(...m.map((l) => l.gain));
  for (const d of Object.values(VEHICLE_BY_ID)) {
    const p = engineProfile(d); let last = null;
    for (let r = 0; r <= 1.0001; r += 0.005) {
      const m = engineMix(p, r, 1);
      assert.ok(vol(m) > 0.5 && vol(m) < 1.2, d.id);
      for (const l of m) if (l.gain > 0.05) assert.ok(l.rate > 0.4 && l.rate < 2.1, `${d.id} ${l.rate}`);
      if (last) m.forEach((l, i) => assert.ok(Math.abs(l.gain - last[i].gain) < 0.12, d.id));
      last = m;
    }
    assert.ok(vol(engineMix(p, 0.5, 0)) < vol(engineMix(p, 0.5, 1)), 'bez gazu ciszej');
  }
});

test('v73: dźwięk dochodzi z tej strony, po której coś się dzieje', () => {
  setListener(100, 50, 0); const right = panOf({ x: 80, z: 50 }), left = panOf({ x: 120, z: 50 }); // przy yaw 0 kamera ma prawą stronę w kierunku −x
  assert.ok(right > 0.5 && left < -0.5); assert.ok(Math.abs(panOf({ x: 100, z: 90 })) < 1e-9, 'na wprost: środek'); assert.equal(panOf(null), 0);
  setListener(100, 50, Math.PI); assert.ok(panOf({ x: 80, z: 50 }) < -0.5, 'po obrocie kamery strony się zamieniają'); assert.equal(panOf({ x: 100.1, z: 50 }), 0);
});
