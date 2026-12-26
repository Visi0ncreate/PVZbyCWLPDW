// v87: nazwy prawdziwych marek nie wracają do tekstów gry
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { VEHICLE_BY_ID } from '../shared/vehicles.js';

test('v87: traktor nazywa się Traktor Łysego, także u policji', () => {
  assert.equal(VEHICLE_BY_ID.l_ursus.name, 'Traktor Łysego');
  assert.equal(VEHICLE_BY_ID.l_ursus_p.name, 'Traktor Łysego (policyjny)');
});

test('v87: w tekstach gry i serwera nie ma marki dawnego traktora', () => {
  for (const dir of ['shared', 'server', 'server/systems', 'client/js']) {
    for (const f of readdirSync(new URL(`../${dir}/`, import.meta.url)).filter((n) => n.endsWith('.js'))) {
      const s = readFileSync(new URL(`../${dir}/${f}`, import.meta.url), 'utf8');
      assert.ok(!/C-330|URSUS|Ursus[a-z]* /.test(s), `${dir}/${f}`);
    }
  }
});

test('v87: model Traktora Łysego ma cztery koła na ziemi, punkt fotela i pas policji', async () => {
  const b = readFileSync(new URL('../client/models/car_traktor.glb', import.meta.url)), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
  const node = (n) => j.nodes.find((o) => o.name === n);
  for (const [n, r] of [['Wheel_FL', 0.43], ['Wheel_FR', 0.43], ['Wheel_RL', 0.84], ['Wheel_RR', 0.84]]) assert.ok(Math.abs(node(n).translation[1] - r) < 0.01, n);
  assert.ok(node('SeatPoint') && j.nodes.some((o) => /^Livery/.test(o.name)));
  assert.match(readFileSync(new URL('../client/js/assets.js', import.meta.url), 'utf8'), /ursus: 'car_traktor'/);
});
