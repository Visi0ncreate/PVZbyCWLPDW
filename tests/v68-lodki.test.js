// v68: łódki 110 km/h, skoki na falach, wjazd na brzeg i boksowanie zamiast niewidzialnej ściany.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { terrainAt, heightAt, SEA_RUNWAY } from '../shared/map.js';
import { stepBoat, BOAT_HOP, SWIM_Y } from '../shared/physics.js';
import { FREE_BOAT, MISSION_BOAT, KMH } from '../shared/vehicles.js';

const M = makeGame().game.map, DT = 1 / 60;
// początek prostej o długości len po otwartym morzu
function lane(yaw, len = 850) {
  for (let x = -1400; x <= 1400; x += 50) for (let z = -1400; z <= 1400; z += 50) {
    let ok = true; for (let d = 0; d < len && ok; d += 15) { const a = x + Math.sin(yaw) * d, b = z + Math.cos(yaw) * d; ok = Math.abs(a) < 1430 && Math.abs(b) < 1430 && heightAt(M, a, b, SWIM_Y) < -9; }
    if (ok) return { x, z, yaw, speed: 0 };
  }
  assert.fail('brak wolnego morza');
}
// płynie z morza na wprost w stronę środka wyspy, aż stanie na brzegu
function beach(a, dt = DT) {
  const s = { x: Math.sin(a) * 1420, z: Math.cos(a) * 1420, yaw: a + Math.PI, speed: 0 }; let t = 0, touch = null;
  for (; t < 90; t += dt) { stepBoat(s, FREE_BOAT, { throttle: 1, sea: t }, dt, M); if (!touch && s.aground > 0.1) touch = { x: s.x, z: s.z }; if (s.aground > 0.15 && Math.abs(s.speed) < 0.05) break; }
  assert.ok(touch && t < 90, 'dopływa do brzegu'); return { s, touch, t };
}

test('obie łodzie rozpędzają się do 110 km/h', () => {
  for (const def of [FREE_BOAT, MISSION_BOAT]) {
    assert.equal(def.maxSpeed, 110); const s = lane(0.6); let at = null, top = 0;
    for (let t = 0; t < 20; t += DT) { stepBoat(s, def, { throttle: 1 }, DT, M); top = Math.max(top, s.speed / KMH); if (at == null && s.speed > 100 * KMH) at = t; }
    assert.ok(top > 109 && top < 110.5, `${top}`); assert.ok(at < 8, `100 km/h po ${at} s`);
  }
});

test('na falach łódź wyskakuje, ale nie traci sterowania ani szybkości; tak samo przy małej liczbie klatek', () => {
  for (const [yaw, high] of [[0.6, 0.5], [3.7, 1.2]]) for (const dt of [DT, 1 / 20]) {
    const s = lane(yaw); let hops = 0, was = false, top = 0, v = 0, n = 0;
    for (let t = 0; t < 25; t += dt) {
      stepBoat(s, FREE_BOAT, { throttle: 1, sea: t }, dt, M); const q = s.y - s.wY; assert.ok(Number.isFinite(q) && q < BOAT_HOP + 0.3 && q > -0.6, `${q}`);
      if (s.hop && !was) hops++; was = s.hop; top = Math.max(top, q); if (t > 12) { v += s.speed / KMH; n++; }
      assert.ok(Math.abs(s.tp) < 0.4 && Math.abs(s.tr) < 0.4);
    }
    assert.ok(hops > 10, `skoki ${hops}`); assert.ok(top > high, `wysokość ${top}`); assert.ok(v / n > 90, `średnio ${v / n}`);
  }
  const slow = lane(0.6); for (let t = 0; t < 20; t += DT) { stepBoat(slow, FREE_BOAT, { sea: t }, DT, M); assert.ok(!slow.hop, 'stojąca łódź tylko się kołysze'); }
});

test('łódź wjeżdża na brzeg, boksuje na gazie, a [S] ściąga ją z powrotem', () => {
  for (const a of [0.2, 1.5, 4.8, 5.6]) for (const dt of [DT, 1 / 20]) {
    const { s, touch, t } = beach(a, dt), slid = Math.hypot(s.x - touch.x, s.z - touch.z);
    assert.ok(terrainAt(M, s.x, s.z) > 0, 'stoi na lądzie'); assert.ok(slid > 3 && slid < 20, `ślizg ${slid}`);
    const p = { x: s.x, z: s.z, yaw: s.yaw }; for (let i = 0; i < 3 / dt; i++) stepBoat(s, FREE_BOAT, { throttle: 1, steer: i % 60 < 30 ? 1 : -1, sea: t }, dt, M);
    assert.ok(s.spin, 'boksuje'); assert.ok(Math.hypot(s.x - p.x, s.z - p.z) < 0.3, 'gaz jej nie rusza'); assert.ok(Math.abs(s.yaw - p.yaw) < 0.05);
    s.hy = null; // drugi kierowca nie wie, skąd łódź wjechała
    let b = 0; for (; b < 25 && s.aground > 0; b += dt) stepBoat(s, FREE_BOAT, { throttle: -1, sea: t + b }, dt, M);
    assert.ok(b < 25, 'wraca na wodę'); assert.ok(b > 2, 'ale powoli');
  }
});

test('pas startowy na morzu dalej jest ścianą, także w skoku', () => {
  for (const x of [0, 100, 200]) {
    const s = { x, z: SEA_RUNWAY.z - 200, yaw: 0, speed: 0 }; let hit = 0;
    for (let t = 0; t < 25; t += DT) { hit = Math.max(hit, stepBoat(s, FREE_BOAT, { throttle: 1, sea: t }, DT, M)); assert.ok(terrainAt(M, s.x, s.z) < -1 && s.z < SEA_RUNWAY.z - SEA_RUNWAY.w / 2 + 0.5); }
    assert.ok(hit > 4);
  }
});

test('serwer: skok i brzeg widać u innych, a po wyjściu kierowcy łódź opada na wodę', () => {
  const ctx = makeGame(), { game, P } = ctx, v = game.vehicles.get(game.boats[0].vid), p = P('t0'); Object.assign(p, { x: v.x, z: v.z, y: SWIM_Y }); game.handle('t0', { t: 'enter', id: v.id }); assert.equal(v.driver, 't0');
  const send = (y) => { ctx.clock.t += 0.05; game.handle('t0', { t: 'st', seq: p.tpSeq, x: v.x, y, z: v.z, yaw: v.yaw, speed: 20, jh: 0 }); };
  send(1.4); assert.equal(v.y, 1.4); send(50); assert.ok(v.y <= BOAT_HOP + 0.3); send(1.4);
  game._vehicles.exit(game, p, true); ctx.advance(1, 0.05); assert.equal(v.y, 0);
});
