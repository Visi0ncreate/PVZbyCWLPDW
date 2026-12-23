// v35: wnętrza budynków, drzwi baz pod [E], Lancer i Fiesta w salonie.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { generateMap, baseDoorNear, resolveCircle } from '../shared/map.js';
import { VEHICLE_BY_ID } from '../shared/vehicles.js';

const M = generateMap();
const stand = (ctx, id, q, y = null) => ctx.game.teleport(ctx.P(id), q.x, y, q.z, 0);

test('drzwi bazy: [E] wpuszcza i wypuszcza swoich, podwójne naciśnięcie nie cofa', () => {
  const ctx = makeGame(), { game, P, advance } = ctx;
  for (const [id, b] of [['c0', game.map.bases.police], ...game.map.thiefBases.map((b) => ['t0', b])]) {
    stand(ctx, id, b.door.out); advance(1);
    game.handle(id, { t: 'door' });
    assert.equal(baseDoorNear(game.map, P(id).x, P(id).z, P(id).y)?.inside, true, `${b.name}: w środku`);
    game.handle(id, { t: 'door' });
    assert.equal(baseDoorNear(game.map, P(id).x, P(id).z, P(id).y)?.inside, true, 'drugie naciśnięcie od razu nic nie robi');
    advance(1); game.handle(id, { t: 'door' });
    assert.equal(baseDoorNear(game.map, P(id).x, P(id).z, P(id).y)?.inside, false, `${b.name}: na zewnątrz`);
  }
});

test('drzwi bazy: przeciwnik wchodzi tylko, gdy wolno mu wejść na teren bazy; z daleka nie działają', () => {
  const ctx = makeGame(), { game, P, evs, clock } = ctx, hq = game.map.bases.police;
  stand(ctx, 't0', hq.door.out); game.handle('t0', { t: 'door' });
  assert.equal(P('t0').x, hq.door.out.x, 'bez pościgu drzwi są zamknięte');
  assert.ok(evs('t0', 'error').length, 'gracz widzi, dlaczego');
  clock.t += 1; P('t0').chaseUntil = clock.t + 30;
  game.handle('t0', { t: 'door' });
  assert.equal(baseDoorNear(game.map, P('t0').x, P('t0').z, P('t0').y)?.inside, true, 'w pościgu wchodzi');
  P('t0').chaseUntil = 0; clock.t += 1; game.handle('t0', { t: 'door' });
  assert.equal(baseDoorNear(game.map, P('t0').x, P('t0').z, P('t0').y)?.inside, false, 'wyjść można zawsze');
  stand(ctx, 'c0', hq.gateOut); const x = P('c0').x; clock.t += 1; game.handle('c0', { t: 'door' });
  assert.equal(P('c0').x, x, 'daleko od drzwi nic się nie dzieje');
});

test('salon: Lancer i Fiesta stoją na dwóch obrotowych podestach, dla obu drużyn', () => {
  const D = Object.values(M.cityShops).find((s) => s.displays?.length).displays;
  assert.equal(D.length, 2);
  for (const d of D) for (const team of ['police', 'thieves']) assert.equal(VEHICLE_BY_ID[d.vid[team]]?.team, team);
  assert.deepEqual(D.map((d) => VEHICLE_BY_ID[d.vid.thieves].name), ['Szerszeń', 'Iskra']);
  const gap = Math.hypot(D[0].x - D[1].x, D[0].z - D[1].z);
  assert.ok(gap > 6 && gap < 14, `odstęp aut ${gap}`);
});

test('wnętrza: każdy budynek z wejściem ma motyw, a meble nie blokują stref ani sprzedawców', () => {
  for (const b of M.buildings) if (b.enter && b.kind !== 'tower') { assert.ok(b.enter.theme, `${b.kind} #${b.id}`); assert.ok(b.furn.length > 1, `${b.kind} #${b.id}: puste wnętrze`); }
  assert.ok(new Set(M.buildings.map((b) => b.enter?.theme).filter(Boolean)).size >= 15, 'różne branże wyglądają różnie');
  const free = (q, n) => { const p = { x: q.x, z: q.z }; resolveCircle(M, p, 0.4, q.y); assert.ok(Math.hypot(p.x - q.x, p.z - q.z) < 0.3, `${n}: miejsce zastawione`); };
  for (const s of Object.values(M.cityShops)) free(s.zone, s.short);
  for (const t of M.targets) free(t, t.shortName);
  for (const b of M.allBases) { free(b.spawn, b.name); free(b.door.in, b.name); free(b.door.out, b.name); if (b.safe) free(b.safe.zone, b.name); }
});
