// v28: Fiesta w obu drużynach, Krosno zamiast Parku Jasło.
import test from 'node:test';
import assert from 'node:assert/strict';
import { vehiclesForTeam } from '../shared/vehicles.js';
import { SWAMP } from '../shared/island.js';

const STATS = ['kind', 'price', 'maxSpeed', 'accel', 'handling', 'hp', 'seats', 'mass', 'offroad'];

test('Iskra (dawna Fiesta) jest w obu drużynach z identycznymi statystykami', () => { // v59: Lancer nie jest już osobnym autem
  const [a, b] = ['police', 'thieves'].map((t) => vehiclesForTeam(t).find((x) => x.name === 'Iskra'));
  assert.equal(a.body, 'fiesta'); assert.equal(b.body, 'fiesta');
  for (const k of STATS) assert.equal(a[k], b[k], k);
});

test('v28: bagna nazywają się Mokradła', () => {
  assert.equal(SWAMP.name, 'Mokradła');
});
