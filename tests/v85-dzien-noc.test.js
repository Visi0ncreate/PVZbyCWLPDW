// v85: dzień i noc – zegar z czasu rundy, ciągłe przejścia, wspólne uniformy i to, że reguły gry nic o porze dnia nie wiedzą.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as THREE from 'three';
import { nightAt, setDaytime, DAY, AIR, SUN_DIR, MOON_DIR, DAY_SEC, NIGHT_SEC } from '../client/js/daytime.js';
import '../client/js/atmosphere.js';

test('10 minut dnia i 10 minut nocy, od nowa', () => {
  assert.equal(DAY_SEC, 600); assert.equal(NIGHT_SEC, 600);
  assert.equal(nightAt(300), 0); assert.equal(nightAt(900), 1); assert.equal(nightAt(1500), 0); assert.equal(nightAt(2100), 1);
  assert.equal(nightAt(0), 0.5); assert.equal(nightAt(600), 0.5); assert.equal(nightAt(1200), 0.5);
  let day = 0; for (let t = 0; t < 1200; t++) { if (nightAt(t + 0.5) < 0.5) day++; assert.ok(Math.abs(nightAt(t + 1) - nightAt(t)) < 0.02, 'skok w ' + t); }
  assert.equal(day, 600);
});

test('światło nie przeskakuje, a słońce zamienia się w księżyc, gdy nic nie świeci', () => {
  let was = null;
  for (let i = 0; i <= 1000; i++) {
    const D = setDaytime(i / 1000), now = [D.sunK, D.hemi, D.env, D.lamps, D.windows, D.fog.r, D.fog.g, D.fog.b, D.zenith.g, AIR.value.w];
    assert.ok(now.every(Number.isFinite)); if (was) { now.forEach((v, k) => assert.ok(Math.abs(v - was.now[k]) < 0.02, k + ' przy ' + i)); if (!D.dir.equals(was.dir)) assert.ok(D.sunK < 0.01); }
    was = { now, dir: D.dir.clone() };
  }
  assert.ok(was.dir.equals(MOON_DIR)); setDaytime(0); assert.ok(DAY.dir.equals(SUN_DIR)); assert.equal(DAY.lamps, 0);
  setDaytime(0.5); assert.deepEqual([DAY.sunK, DAY.hemi, DAY.env, DAY.fog.getHex(), DAY.lamps, DAY.windows], [1.3, 1.62, 0.85, 0x76838a, 1, 1], 'zmierzch = klimat z v83');
  setDaytime(0.5, 1); assert.equal(AIR.value.w, 0); setDaytime(0.5);
});

test('łuna mgły jest wspólna dla wszystkich materiałów z mgłą', () => {
  for (const k of ['basic', 'lambert', 'standard', 'physical', 'points', 'sprite']) assert.equal(THREE.UniformsUtils.clone(THREE.ShaderLib[k].uniforms).uAir.value, AIR.value, k);
});

test('pora dnia to tylko wygląd: serwer i wspólne zasady jej nie używają', () => {
  for (const d of ['server', 'server/systems', 'shared']) for (const f of readdirSync(new URL('../' + d, import.meta.url))) if (f.endsWith('.js')) assert.doesNotMatch(readFileSync(new URL(`../${d}/${f}`, import.meta.url), 'utf8'), /nightAt|daytime\.js/, f);
});
