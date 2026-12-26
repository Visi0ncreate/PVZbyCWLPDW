// v86: nazwy prawdziwych marek nie wracają do tekstów gry
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { VEHICLE_BY_ID } from '../shared/vehicles.js';

test('v86: traktor nazywa się Traktor Łysego, także u policji', () => {
  assert.equal(VEHICLE_BY_ID.l_ursus.name, 'Traktor Łysego');
  assert.equal(VEHICLE_BY_ID.l_ursus_p.name, 'Traktor Łysego (policyjny)');
});

test('v86: w tekstach gry i serwera nie ma marki dawnego traktora', () => {
  for (const dir of ['shared', 'server', 'server/systems', 'client/js']) {
    for (const f of readdirSync(new URL(`../${dir}/`, import.meta.url)).filter((n) => n.endsWith('.js'))) {
      const s = readFileSync(new URL(`../${dir}/${f}`, import.meta.url), 'utf8');
      assert.ok(!/C-330|URSUS|Ursus[a-z]* /.test(s), `${dir}/${f}`);
    }
  }
});
