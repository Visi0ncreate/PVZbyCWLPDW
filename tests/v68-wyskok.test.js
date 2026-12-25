// v68: wysiadanie przy drzwiach, wyskok z jadącego auta, auto toczy się dalej i staje.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { VEHICLE_BY_ID, vehicleSize } from '../shared/vehicles.js';
import { bailDamage, doorSpot, pathToDoor, pathAt, pathLen, toCar, BAIL_MIN } from '../shared/bail.js';
import { heightAt, resolveCircle } from '../shared/map.js';

const fresh = () => makeGame({ thieves: 2, police: 1 });
// prosty, płaski i pusty pas długości len (szukany raz – mapa jest stała)
let strip;
function straight(map, len = 150) {
  if (strip) return strip;
  const H = map.half - 200;
  for (let x0 = -H; x0 < H; x0 += 20) for (let z0 = -H; z0 < H; z0 += 20) for (const yaw of [0, Math.PI / 2, 0.8, -0.8]) {
    const ux = Math.sin(yaw), uz = Math.cos(yaw); let ok = true;
    for (let d = -20; d < len && ok; d += 3) { const x = x0 + ux * d, z = z0 + uz * d, y = heightAt(map, x, z); if (y < 0.5 || Math.abs(heightAt(map, x + ux * 3, z + uz * 3) - y) > 0.3) ok = false; else for (const o of [-6, -3, 0, 3, 6]) if (resolveCircle(map, x + uz * o, z - ux * o, 2, y + 0.5).hit) { ok = false; break; } }
    if (ok) return strip = { x: x0, z: z0, yaw };
  }
  throw new Error('brak pustego pasa');
}
function car(c, speed, { def = 't_getaway', who = ['t0'], rev = false } = {}) {
  const { game: g, P } = c, D = VEHICLE_BY_ID[def], s = straight(g.map);
  g.npcs.cars.length = 0; g.npcs.peds.length = 0;
  const v = { id: g.nextVehicleId++, def, team: D.team, owner: who[0], x: s.x, y: heightAt(g.map, s.x, s.z), z: s.z, yaw: s.yaw, speed: 0, lean: 0, pitch: 0, roll: 0, hp: D.hp, driver: null, occupants: new Array(D.seats).fill(null), siren: false, locked: false };
  g.vehicles.set(v.id, v); for (const id of who) { c.place(id, v.x + 2, v.z); g.handle(id, { t: 'enter', id: v.id }); assert.equal(P(id).vehicleId, v.id); }
  v.speed = speed; v.rev = rev; return v;
}
test('postój: wysiada przy swoich drzwiach, bez obrażeń, auto stoi', () => {
  const c = fresh(), v = car(c, 0, { who: ['t0', 't1'] }), D = VEHICLE_BY_ID[v.def], x = v.x;
  for (const id of ['t0', 't1']) c.game.handle(id, { t: 'exit' });
  const a = toCar(v, c.P('t0').x, c.P('t0').z), b = toCar(v, c.P('t1').x, c.P('t1').z), { hw } = vehicleSize(D);
  assert.ok(a.l > hw + 0.4 && a.l < hw + 1, `kierowca z lewej: ${a.l}`); assert.ok(b.l < -hw - 0.4 && b.l > -hw - 1, `pasażer z prawej: ${b.l}`);
  c.advance(1); assert.equal(v.x, x); assert.equal(c.P('t0').hp, 100); assert.ok(!c.msgs('t0', 'seat').at(-1).bail);
});
test('wyskok przy 80 km/h: obrażenia, koziołek, auto toczy się dalej i staje', () => {
  const c = fresh(), v = car(c, 22.2), x = v.x, z = v.z; c.game.handle('t0', { t: 'exit' });
  const m = c.msgs('t0', 'seat').at(-1); assert.ok(m.bail && m.bail.dur > 0.8); assert.equal(c.P('t0').hp, 100 - bailDamage(22.2));
  c.advance(0.5); const d1 = Math.hypot(v.x - x, v.z - z); assert.ok(d1 > 6 && v.speed > 10, `jedzie: ${d1}`);
  c.advance(6); const d2 = Math.hypot(v.x - x, v.z - z); assert.ok(d2 > 20 && d2 < 45, `droga ${d2}`); assert.equal(v.speed, 0); assert.equal(v.coast, null); assert.ok(Math.abs(v.y - heightAt(c.game.map, v.x, v.z)) < 0.05);
});
test('im szybciej, tym większe obrażenia; wolno – żadne', () => {
  assert.equal(bailDamage(BAIL_MIN - 0.1), 0); let p = 0; for (let v = 10; v <= 60; v += 5) { const d = bailDamage(v); assert.ok(d > p); p = d; }
  assert.ok(bailDamage(50 / 3.6) < 15 && bailDamage(100 / 3.6) < 40);
});
test('bardzo szybki wyskok powala, auto i tak staje', () => { const c = fresh(), v = car(c, 58); c.game.handle('t0', { t: 'exit' }); assert.equal(c.P('t0').state, 'downed'); assert.equal(c.P('t0').vehicleId, null); c.advance(12); assert.equal(v.speed, 0); });
test('pasażer wyskakuje, kierowca jedzie dalej', () => { const c = fresh(), v = car(c, 20, { who: ['t0', 't1'] }); c.game.handle('t1', { t: 'exit' }); assert.ok(c.P('t1').hp < 100); assert.equal(v.driver, 't0'); assert.ok(!v.coast); assert.equal(v.speed, 20); });
test('cofanie: auto toczy się do tyłu', () => { const c = fresh(), v = car(c, 8, { rev: true }), o = { ...v }; v.x += Math.sin(v.yaw) * 30; v.z += Math.cos(v.yaw) * 30; o.x = v.x; o.z = v.z; c.game.handle('t0', { t: 'exit' }); c.advance(0.4); assert.ok(toCar(o, v.x, v.z).f < -1); });
test('toczące się auto uderza w stojące i oba w końcu stoją', () => {
  const c = fresh(), v = car(c, 20), g = c.game, o = { ...v, id: g.nextVehicleId++, owner: null, driver: null, occupants: [null, null, null, null], speed: 0, x: v.x + Math.sin(v.yaw) * 14, z: v.z + Math.cos(v.yaw) * 14 }; g.vehicles.set(o.id, o); const ox = o.x, oz = o.z, hp = o.hp;
  g.handle('t0', { t: 'exit' }); c.advance(6); assert.ok(Math.hypot(o.x - ox, o.z - oz) > 0.5); assert.ok(o.hp < hp && v.hp < VEHICLE_BY_ID[v.def].hp); assert.ok(!v.coast && !v.slide && !o.slide);
  const q = toCar(o, v.x, v.z); assert.ok(Math.abs(q.f) > 3 || Math.abs(q.l) > 1.5, 'auta nie stoją jedno w drugim');
});
test('toczące się auto potrąca policjanta, a kolegi i kierowcy nie', () => {
  const c = fresh(), v = car(c, 16), at = (id, d) => c.place(id, v.x + Math.sin(v.yaw) * d, v.z + Math.cos(v.yaw) * d); at('c0', 9); at('t1', 6); c.game.handle('t0', { t: 'exit' }); const hp = c.P('t0').hp; c.advance(3);
  assert.ok(c.P('c0').hp < 100); assert.equal(c.P('t1').hp, 100); assert.equal(c.P('t0').hp, hp);
});
test('serwer nie cofa gracza, który koziołkuje', async () => {
  const { stepFoot } = await import('../shared/physics.js'), { bailFade } = await import('../shared/bail.js');
  const c = fresh(); car(c, 25); c.game.handle('t0', { t: 'exit' }); const p = c.P('t0'), b = c.msgs('t0', 'seat').at(-1).bail, s = { x: p.x, y: p.y, z: p.z, jh: 0.25, vy: 1.6 }, seq = p.tpSeq, x = s.x, z = s.z;
  for (let t = 0; t < b.dur; t += 0.05) { const k = bailFade(t / b.dur); stepFoot(s, { yaw: 0, push: { vx: b.vx * k, vz: b.vz * k } }, 0.05, c.game.map); c.clock.t += 0.05; c.game.handle('t0', { t: 'st', seq: p.tpSeq, x: s.x, y: s.y, z: s.z, yaw: 0, speed: s.speed, jh: s.jh }); c.game.tick(); }
  assert.equal(p.tpSeq, seq); assert.ok(Math.hypot(s.x - x, s.z - z) > 3);
});
test('droga do drzwi omija nadwozie z każdej strony', () => {
  for (const id of ['t_getaway', 'p_suv']) for (const seat of [0, 1]) for (let a = 0; a < 6.28; a += 0.2) {
    const D = VEHICLE_BY_ID[id], { hw, hl } = vehicleSize(D), from = { l: Math.sin(a) * 4, f: Math.cos(a) * 4 }, to = doorSpot(D, seat), path = pathToDoor(D, from, to), n = pathLen(from, path);
    for (let d = 0; d <= n; d += 0.1) { const q = pathAt(from, path, d); assert.ok(Math.abs(q.l) > hw + 0.2 || Math.abs(q.f) > hl + 0.2, `${id} ${seat} ${a}: ${q.l} ${q.f}`); }
    assert.deepEqual(path.at(-1), to);
  }
});
