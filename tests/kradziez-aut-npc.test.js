// Kradzież auta NPC: 3 uderzenia łomem albo pałką w maskę, kierowca wysiada i idzie na pobocze, auto jeździ najwyżej 45 km/h.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { CIV_VEHICLES, VEHICLE_BY_ID, vehicleSize, seatPos } from '../shared/vehicles.js';
import { CIV_TYPES } from '../shared/traffic.js';
import { PED, unpackPed } from '../shared/npcsim.js';
import { atFront, JACK_HITS, JACK_OPEN, DRIVER_SEC } from '../shared/carjack.js';
import { fromCar, toCar } from '../shared/bail.js';
import { stepVehicle } from '../shared/physics.js';
import { heightAt, slopeAt } from '../shared/map.js';
import { KMH } from '../shared/vehicles.js';

// gracz staje d metrów przed zderzakiem auta (domyślnie pierwszego, które nie jest autobusem) i zatrzymuje je
function face(ctx, id, { bus = false, back = false, k = 0 } = {}) {
  const c = ctx.game.npcs.cars.filter((q) => !!q.type.bus === bus && !(q.wreckUntil > ctx.game.now) && !q.turn)[k];
  c.speed = 0; c.waitUntil = ctx.game.now + 60; const w = fromCar(c, 0, (back ? -1 : 1) * (c.half + 1.2)); ctx.place(id, w.x, w.z); return c;
}
function hit(ctx, id, c, cur) {
  const p = ctx.P(id); if (cur) p.cur = cur; ctx.advance(1.2);
  ctx.game.handle(id, { t: 'shoot', ox: p.x, oy: p.y + 1.4, oz: p.z, dx: c.x - p.x, dy: -0.1, dz: c.z - p.z });
}
const stolen = (ctx) => [...ctx.game.vehicles.values()].filter((v) => v.civ != null);

for (const [id, weapon] of [['t0', 'crowbar'], ['c0', 'baton']]) test(`${weapon}: po trzecim uderzeniu auto jest do wzięcia, a z ruchu znika`, () => {
  const ctx = makeGame({ thieves: 1, police: 1 }), { game: g, advance, P } = ctx, c = face(ctx, id), at = { x: c.x, z: c.z };
  hit(ctx, id, c, weapon); hit(ctx, id, c, weapon); assert.equal(stolen(ctx).length, 0, 'dwa to za mało');
  const snap = g.npcs.snapshot(P(id).x, P(id).z).c; assert.equal(snap[snap.indexOf(c.i) + 5] >> 2, 2, 'licznik dla podpowiedzi');
  hit(ctx, id, c, weapon); const [v] = stolen(ctx); assert.ok(v); assert.equal(v.def, 'n_' + c.type.id); assert.ok(Math.hypot(v.x - at.x, v.z - at.z) < 0.5);
  assert.ok(!g.npcs.snapshot(P(id).x, P(id).z).c.filter((_, i) => i % 6 === 0).includes(c.i), 'nie ma dwóch aut w jednym miejscu');
  g.handle(id, { t: 'enter', id: v.id }); assert.equal(P(id).vehicleId, null, 'kierowca jeszcze wysiada');
  advance(JACK_OPEN + 0.1); g.handle(id, { t: 'enter', id: v.id }); assert.equal(v.driver, id);
  advance(25); assert.ok(!(c.wreckUntil > g.now), 'auto NPC wraca do ruchu gdzie indziej');
});

test('nie liczą się: broń palna, cios z tyłu, w bok i w autobus, a bez uderzeń wsiąść się nie da', () => {
  const ctx = makeGame({ thieves: 1, police: 1 }), { game: g, P } = ctx; let c = face(ctx, 't0');
  g.handle('t0', { t: 'enter' }); assert.equal(P('t0').vehicleId, null);
  P('t0').weapons.revolver = { mag: 6, reserve: 24 }; for (let i = 0; i < 4; i++) hit(ctx, 't0', c, 'revolver'); assert.equal(stolen(ctx).length, 0, 'rewolwer');
  c = face(ctx, 't0', { back: true }); for (let i = 0; i < 4; i++) hit(ctx, 't0', c, 'crowbar'); assert.equal(stolen(ctx).length, 0, 'z tyłu');
  c = face(ctx, 't0', { bus: true }); for (let i = 0; i < 4; i++) hit(ctx, 't0', c, 'crowbar'); assert.equal(stolen(ctx).length, 0, 'autobus');
  const T = CIV_TYPES[0], q = { x: 0, z: 0, yaw: 0.7 }, w = (l, f) => { const s = fromCar(q, l, f); return atFront(q, T, s.x, s.z); };
  assert.ok(w(0, 3.5) >= 0); assert.ok(w(2, 0) < 0); assert.ok(w(3, 3) < 0); assert.ok(w(0, 8) < 0);
});

test('po długiej przerwie uderzenia liczą się od nowa', () => {
  const ctx = makeGame({ thieves: 1, police: 1 }), c = face(ctx, 't0');
  hit(ctx, 't0', c, 'crowbar'); hit(ctx, 't0', c, 'crowbar'); ctx.advance(12); hit(ctx, 't0', c, 'crowbar'); assert.equal(stolen(ctx).length, 0); assert.equal(c.jack, 1);
});

test('kierowca wysiada przy drzwiach, idzie poza jezdnię i znika po minucie', () => {
  let ok = 0, n = 0;
  for (let k = 0; k < 24; k += 2) {
    const ctx = makeGame({ thieves: 1, police: 1 }), { game: g, advance, P } = ctx, c = face(ctx, 't0', { k }); for (let i = 0; i < JACK_HITS; i++) hit(ctx, 't0', c, 'crowbar');
    const [v] = stolen(ctx); if (!v) continue; n++;
    const p = g.npcs.peds.find((q) => q.out), q = toCar(v, p.x, p.z), size = vehicleSize(VEHICLE_BY_ID[v.def]); assert.ok(p, 'jest kierowca');
    assert.ok(Math.abs(q.l) > size.hw && Math.abs(q.l) < size.hw + 1.2 && Math.abs(q.f) < size.hl, 'stoi przy drzwiach');
    advance(0.05); const S = g.npcs.snapshot(P('t0').x, P('t0').z).p, st = unpackPed(S[S.indexOf(p.i) + 5]); assert.equal(st.st, PED.OUT); assert.equal(st.vid, v.id);
    advance(30, 0.1); const a = { x: p.x, z: p.z }; assert.ok(Math.hypot(p.x - v.x, p.z - v.z) < 30);
    const road = g.map.roads.some((r) => { const dx = r.bx - r.ax, dz = r.bz - r.az, t = Math.max(0, Math.min(1, ((p.x - r.ax) * dx + (p.z - r.az) * dz) / (dx * dx + dz * dz))); return Math.hypot(p.x - r.ax - dx * t, p.z - r.az - dz * t) < r.w / 2; });
    if (!road && p.st === PED.STAND) ok++;
    advance(DRIVER_SEC - 31.5, 0.1); assert.ok(p.out, 'jeszcze stoi'); advance(2, 0.1); assert.ok(!p.out && Math.hypot(p.x - a.x, p.z - a.z) > 20, 'zniknął');
  }
  assert.ok(n >= 10, `ukradziono ${n}`); assert.equal(ok, n, `na poboczu ${ok} z ${n}`);
});

test('powalony kierowca wstaje i dalej znika po minucie, a zabity zostaje ciałem', () => {
  const ctx = makeGame({ thieves: 1, police: 1 }), { game: g, advance } = ctx, c = face(ctx, 't0'); for (let i = 0; i < 3; i++) hit(ctx, 't0', c, 'crowbar');
  const p = g.npcs.peds.find((q) => q.out); advance(2); assert.equal(g.npcs.strikePed(p.i, 1, 0, g.now), 'down'); advance(1); assert.equal(p.st, PED.DOWN); advance(12); assert.notEqual(p.st, PED.DOWN);
  assert.equal(g.npcs.strikePed(p.i, 1, 0, g.now, { kill: true }), 'kill'); advance(3); assert.equal(p.st, PED.DOWN); g.npcs.panic(p.x, p.z, 50, g.now); advance(60, 0.1); assert.ok(!p.out);
});

test('każdy typ auta NPC poza autobusami da się ukraść i żadne nie przekracza 45 km/h, nawet z górki', () => {
  const { game: g } = makeGame({ thieves: 1, police: 1 }), map = g.map;
  for (const t of CIV_TYPES) assert.equal(!!VEHICLE_BY_ID['n_' + t.id], !t.bus, t.id);
  let hill = null; for (let x = -1500; x < 1500; x += 23) for (let z = -1500; z < 1500; z += 29) { const s = slopeAt(map, x, z, 2), m = Math.hypot(s.dx, s.dz), y = heightAt(map, x, z); if (y > 20 && m > 0.35 && m < 0.6 && (!hill || m > hill.m)) hill = { x, z, m, yaw: Math.atan2(-s.dx, -s.dz) }; }
  assert.ok(hill);
  for (const d of CIV_VEHICLES) {
    assert.equal(d.maxSpeed, 45); assert.ok(seatPos(d, 0), d.id); assert.ok(Math.abs(vehicleSize(d).hl * 2 - CIV_TYPES.find((t) => 'n_' + t.id === d.id).len) < 0.6, d.id);
    const s = { x: hill.x, z: hill.z, y: heightAt(map, hill.x, hill.z), yaw: hill.yaw, speed: 0 }; let top = 0;
    for (let i = 0; i < 300; i++) { stepVehicle(s, d, { throttle: 1, steer: 0 }, 1 / 60, map); top = Math.max(top, Math.abs(s.speed)); }
    assert.ok(top / KMH <= 45.5 && top / KMH > 15, `${d.id}: ${(top / KMH).toFixed(1)}`);
  }
});

test('porzucone auto znika dopiero, gdy nikogo nie ma w pobliżu', () => {
  const ctx = makeGame({ thieves: 1, police: 1 }), { game: g, advance } = ctx, c = face(ctx, 't0'); for (let i = 0; i < 3; i++) hit(ctx, 't0', c, 'crowbar');
  const [v] = stolen(ctx); advance(120, 0.1); assert.ok(g.vehicles.has(v.id)); ctx.place('t0', v.x + 600, v.z); advance(100, 0.1); assert.ok(!g.vehicles.has(v.id));
});
