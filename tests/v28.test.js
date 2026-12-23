// v28: Fiesta i Lancer w obu drużynach (te same osiągi, 60 000 $), Krosno zamiast Parku Jasło.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VEHICLE_BY_ID, vehiclesForTeam } from '../shared/vehicles.js';
import { SWAMP } from '../shared/island.js';

const STATS = ['kind', 'price', 'maxSpeed', 'accel', 'handling', 'hp', 'seats', 'mass', 'offroad'];

test('v28: Lancer i Fiesta są w obu drużynach z identycznymi statystykami, cena 60 000 $', () => {
  const ref = VEHICLE_BY_ID.t_shadow;
  assert.equal(ref.name, 'Szerszeń');
  assert.equal(ref.body, 'lancer');
  assert.equal(ref.price, 60000);
  for (const team of ['police', 'thieves']) {
    const v = vehiclesForTeam(team);
    const lancer = v.find((x) => x.name === 'Szerszeń'), fiesta = v.find((x) => x.name === 'Iskra');
    assert.ok(lancer && fiesta, team);
    assert.equal(lancer.body, 'lancer');
    assert.equal(fiesta.body, 'fiesta');
    for (const k of STATS) {
      assert.equal(lancer[k], ref[k], `${lancer.id}.${k}`);
      assert.equal(fiesta[k], ref[k], `${fiesta.id}.${k}`);
    }
  }
});

test('v28: bagna nazywają się Krosno', () => {
  assert.equal(SWAMP.name, 'Krosno');
});
