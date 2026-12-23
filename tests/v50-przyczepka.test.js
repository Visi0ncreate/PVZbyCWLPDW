// v50: fizyka przyczepki Kombajna, ułożenie łupu i jazda motocyklem na jednym kole.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { heightAt } from '../shared/map.js';
import { stepGround, WHEELIE_MAX } from '../shared/physics.js';
import { VEHICLE_BY_ID } from '../shared/vehicles.js';
import * as K from '../shared/kombajn.js';
import { driveTrailer, placeTrailer, pushTrailer, bendOf, REV_STEER, REV_MAX } from '../shared/trailer.js';

const M = makeGame().game.map, ROAD = { x: -695, z: -138, yaw: 1.587 }, DT = 1 / 60;

// ---------------------------------------------------------------- przyczepka
function tow(speed, input, sec, opt = {}) {
  const s = { ...ROAD, speed }, tr = placeTrailer({ yaw: s.yaw, w: 0 }, s), log = { max: 0, slip: 0, jack: false };
  for (let t = 0; t < sec; t += DT) {
    const i = { throttle: 0, steer: 0, ...input(t, s, tr) }; if (s.speed < 0) i.steer *= REV_STEER; if (s.speed < -REV_MAX) i.throttle = 0;
    stepGround(s, VEHICLE_BY_ID.m_pickup, i, DT, M); driveTrailer(tr, s, DT, opt);
    const hook = Math.hypot(tr.x + Math.sin(tr.yaw) * K.TOW - (s.x - Math.sin(s.yaw) * K.HITCH), tr.z + Math.cos(tr.yaw) * K.TOW - (s.z - Math.cos(s.yaw) * K.HITCH));
    assert.ok(hook < 1e-6, 'dyszel zawsze na haku');
    log.max = Math.max(log.max, Math.abs(bendOf(tr, s))); log.slip = Math.max(log.slip, Math.abs(tr.slip)); log.jack ||= tr.jack;
  }
  assert.ok(log.max <= K.MAX_BEND + 1e-6);
  return { s, tr, bend: bendOf(tr, s), ...log };
}

test('przyczepka: prosto za autem, w zakręcie do środka, po zakręcie wraca', () => {
  assert.ok(tow(20, () => ({ throttle: 1 }), 3).max < 0.01);
  const turn = tow(12, () => ({ throttle: 0.4, steer: 1 }), 1.5);
  assert.ok(turn.bend > 0.08 && turn.bend < 0.6, `zakręt w prawo: ${turn.bend}`);
  assert.ok(Math.abs(tow(12, (t) => ({ throttle: 0.4, steer: t < 1 ? 1 : 0 }), 3).bend) < 0.03);
});

test('przyczepka: hamulec ręczny i mokra droga zarzucają tyłem mocniej niż spokojna jazda', () => {
  const calm = tow(20, () => ({ throttle: 1, steer: 1 }), 0.8), hand = tow(20, () => ({ throttle: 1, steer: 1, brake: true }), 0.8);
  const wet = tow(27, () => ({ throttle: 1, steer: 1, wet: 1 }), 1.5, { wet: 1 }), dry = tow(27, () => ({ throttle: 1, steer: 1 }), 1.5);
  assert.ok(hand.max > calm.max * 1.5, `${hand.max} / ${calm.max}`); assert.ok(wet.slip > dry.slip * 1.5, `${wet.slip} / ${dry.slip}`);
});

test('przyczepka: przy cofaniu skręca w drugą stronę i bez kontry się składa, z kontrą da się jechać', () => {
  assert.ok(tow(-2, () => ({ throttle: -1 }), 3).max < 0.05, 'prosto do tyłu');
  const r = tow(-2, () => ({ throttle: -1, steer: 1 }), 3);
  assert.ok(r.jack && Math.abs(r.bend) > 0.9, 'złożona');
  const held = tow(-2, (t, s, tr) => ({ throttle: -1, steer: Math.max(-1, Math.min(1, (bendOf(tr, s) + 0.3) * 4)) }), 4);
  assert.equal(held.jack, false); assert.ok(held.max < 0.6, `kontra trzyma kąt: ${held.max}`);
});

test('przyczepka: zderzenie z boku obraca ją, a z tyłu zatrzymuje auto', () => {
  const mk = (vz) => { const v = { x: 0, z: 0, yaw: 0, vx: 0, vz, speed: vz }; return [placeTrailer({ yaw: 0, w: 0 }, v), v]; };
  let [tr, v] = mk(0); const x0 = tr.x; pushTrailer(tr, v, 1, 0, 0.3);
  assert.ok(Math.abs(tr.x - x0 - 0.3) < 0.03 && Math.abs(v.x) < 0.03, `bok: ${tr.x}, auto ${v.x}`);
  [tr, v] = mk(-3); const z0 = tr.z, imp = pushTrailer(tr, v, 0, 1, 0.2);
  assert.ok(Math.abs(tr.z - z0 - 0.2) < 1e-6 && imp > 2.9 && v.vz > -0.01, `tył: ${tr.z - z0}, ${v.vz}`);
});

test('serwer przyjmuje kąt przyczepki od kierowcy, ale nie większy niż zgięcie dyszla', () => {
  const c = makeGame(), g = c.game, p = c.P('t0'), v = g.vehicles.get(g.kombajn.vid);
  v.locked = false; v.driver = p.id; v.occupants[0] = p.id; p.vehicleId = v.id; p.x = v.x; p.y = v.y; p.z = v.z; p.state = 'alive';
  const st = (tw) => { g.handle('t0', { t: 'st', seq: p.tpSeq, x: v.x, y: v.y, z: v.z, yaw: v.yaw, speed: 0, tw }); c.advance(0.1); return bendOf(g.kombajn.tr, v); };
  assert.ok(Math.abs(st(v.yaw + 0.4) - 0.4) < 1e-6); assert.ok(Math.abs(st(v.yaw + 2.5) - K.MAX_BEND) < 1e-6);
  st('x'); st(null); assert.ok(Number.isFinite(g.kombajn.tr.yaw));
});

// ---------------------------------------------------------------- łup
// obrys rzeczy na pace: [xmin, xmax, ymin, ymax, zmin, zmax]
function extent(id) {
  const it = K.ITEMS.find((q) => q.id === id), [t, x, z, y, ry, rx] = K.SLOTS[id];
  let { w, h, d } = it; if (ry) [w, d] = [d, w];
  return { id, t, b: rx ? [x - w / 2, x + w / 2, y - d / 2, y + d / 2, z - h, z] : [x - w / 2, x + w / 2, y, y + h, z - d / 2, z + d / 2] };
}
test('łup na pace i przyczepce: rzeczy się nie przenikają i mieszczą się między burtami', () => {
  const all = [...Object.keys(K.SLOTS).map(extent), ...K.BOX_SLOTS.map(([t, x, z, y], i) => ({ id: `karton ${i}`, t, b: [x - 0.24, x + 0.24, y, y + 0.35, z - 0.24, z + 0.24] }))];
  for (const { id, t, b } of all) {
    const [hw, z0, z1] = t ? [K.TRAILER.hw, -K.TRAILER.len / 2, K.TRAILER.len / 2] : [0.88, -2.85, -1.04];
    assert.ok(b[0] > -hw && b[1] < hw && b[4] > z0 && b[5] < z1 && b[2] > -0.02, `${id} mieści się: ${b}`);
  }
  for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) {
    const a = all[i], c = all[j]; if (a.t !== c.t) continue;
    const o = [0, 2, 4].map((k) => Math.min(a.b[k + 1], c.b[k + 1]) - Math.max(a.b[k], c.b[k]));
    assert.ok(Math.min(...o) < 0.02, `${a.id} przenika ${c.id}: ${o}`);
  }
});

// ---------------------------------------------------------------- jedno koło
function ride(id, input, sec, speed = 10) {
  const s = { ...ROAD, speed, y: heightAt(M, ROAD.x, ROAD.z) }, log = { max: 0, up: 0, crash: 0 };
  for (let t = 0; t < sec; t += DT) { log.crash = Math.max(log.crash, stepGround(s, VEHICLE_BY_ID[id], input(s, t), DT, M)); log.max = Math.max(log.max, s.wh || 0); if (s.wh > 0.2) log.up += DT; }
  return { s, ...log };
}
test('Shift + gaz stawia każdy motocykl na tylnym kole, a puszczanie Shift trzyma równowagę', () => {
  for (const d of Object.values(VEHICLE_BY_ID).filter((q) => q.kind === 'moto')) {
    const r = ride(d.id, (s) => ({ throttle: 1, sprint: (s.wh || 0) < 0.6 - (s.whV || 0) * 0.25 }), 5);
    assert.ok(r.up > 3.5 && r.max < 0.8 && r.crash < 2.5, `${d.id}: ${r.up} s, ${r.max} rad`);
  }
});
test('jedno koło: przytrzymany Shift = wywrotka, puszczony = przód opada, hamulec opuszcza szybciej', () => {
  const r = ride('t_phantom', (s, t) => ({ throttle: 1, sprint: t < 2 }), 2);
  assert.equal(r.max, WHEELIE_MAX); assert.ok(r.crash >= 8);
  const down = (inp) => { const s = ride('t_phantom', () => ({ throttle: 1, sprint: true }), 0.6).s; let t = 0; while (s.wh > 0 && t < 5) { stepGround(s, VEHICLE_BY_ID.t_phantom, inp, DT, M); t += DT; } return t; };
  const gas = down({ throttle: 1 }), brake = down({ throttle: -1 }); assert.ok(gas < 1.5 && brake < gas, `${gas} / ${brake}`);
});
test('auta, postój i sam gaz nie podnoszą przodu', () => {
  assert.equal(ride('t_shadow', () => ({ throttle: 1, sprint: true }), 2).max, 0);
  assert.equal(ride('t_phantom', () => ({ throttle: 0, sprint: true }), 1, 0).max, 0);
  assert.equal(ride('t_phantom', () => ({ throttle: 1 }), 2).max, 0);
});
