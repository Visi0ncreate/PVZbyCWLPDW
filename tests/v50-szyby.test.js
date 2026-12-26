// v50: fale na morzu i rzekach, ludzie widoczni w autach i na łodzi, wybijanie szyb.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeGame } from './helpers.js';
import { heightAt, terrainAt, DEEP_WATER } from '../shared/map.js';
import { stepBoat } from '../shared/physics.js';
import { waveAmp, waveHeight, hullOnWave, MAX_WAVE } from '../shared/waves.js';
import { VEHICLES, VEHICLE_BY_ID, MISSION_BOAT, CABINS, PANE, cabinOf, seatPos, showsSeats, paneHit, sitScale, SIT_H } from '../shared/vehicles.js';

const M = makeGame().game.map, sea = { x: 810, z: -950 };
const rv = M.rivers[0].pts, ri = Math.floor(rv.length / 3), river = { x: (rv[ri][0] + rv[ri + 1][0]) / 2, z: (rv[ri][1] + rv[ri + 1][1]) / 2, yaw: Math.atan2(rv[ri + 1][0] - rv[ri][0], rv[ri + 1][1] - rv[ri][1]) };
const swing = (q, sec = 30) => { let lo = 9, hi = -9; for (let t = 0; t < sec; t += 0.2) { const h = waveHeight(M, q.x, q.z, t); lo = Math.min(lo, h); hi = Math.max(hi, h); } return hi - lo; };

test('fale: duże na morzu, mniejsze na rzece, żadnych na lądzie', () => {
  assert.ok(swing(sea) > 0.7, `morze ${swing(sea)}`);
  assert.ok(swing(river) > 0.1 && swing(river) < swing(sea) / 2, `rzeka ${swing(river)}`);
  const t = M.towns[0]; assert.equal(swing(t), 0);
  assert.deepEqual(waveAmp(M, t.x, t.z), [0, 0]);
  for (let i = 0; i < 400; i++) assert.ok(Math.abs(waveHeight(M, sea.x + i * 3, sea.z - i, i)) <= MAX_WAVE + 1e-9);
});

test('łódź: kołysze się na fali, fala ją pcha, a na rzece też', () => {
  for (const [q, min] of [[sea, 0.4], [river, 0.05]]) {
    const s = { x: q.x, z: q.z, yaw: q.yaw || 0, speed: 0 }, ys = []; let tilt = 0;
    for (let t = 0; t < 20; t += 1 / 60) { stepBoat(s, MISSION_BOAT, { sea: t }, 1 / 60, M); ys.push(s.y); tilt = Math.max(tilt, Math.abs(s.wPitch), Math.abs(s.wRoll)); assert.ok(terrainAt(M, s.x, s.z) < 0, 'zostaje na wodzie'); }
    assert.ok(Math.max(...ys) - Math.min(...ys) > min); assert.ok(tilt > 0.004);
    assert.ok(Math.hypot(s.x - q.x, s.z - q.z) > 0.01, 'fala przesuwa łódź');
    assert.ok(Math.hypot(s.x - q.x, s.z - q.z) < 25, 'ale jej nie porywa');
  }
  const calm = { x: sea.x, z: sea.z, yaw: 0, speed: 0 }; stepBoat(calm, MISSION_BOAT, {}, 1 / 60, M); assert.equal(calm.y, 0);
});

test('łódź na pełnym gazie płynie prosto i prawie tak szybko jak dotąd', () => {
  const run = (wave) => { const s = { x: sea.x, z: sea.z, yaw: 0.6, speed: 0 }; let slam = 0; for (let t = 0; t < 12; t += 1 / 60) { stepBoat(s, MISSION_BOAT, { throttle: 1, sea: wave ? t : null }, 1 / 60, M); slam = Math.max(slam, s.slam); assert.ok(Number.isFinite(s.y) && Math.abs(s.y) < MAX_WAVE + 1.3); } return { d: Math.hypot(s.x - sea.x, s.z - sea.z), slam }; };
  const a = run(false), b = run(true);
  assert.ok(b.d > a.d * 0.85, `${b.d} / ${a.d}`);
});

test('miejsca siedzące: każde auto z szybami ma kabinę, biodra pod dachem, a model ma wnętrze i drzwi', () => {
  for (const d of VEHICLES.filter((q) => q.kind === 'car' && !q.open)) {
    assert.ok(showsSeats(d), d.id); const S = seatPos(d, 0), C = cabinOf(d);
    assert.ok(S.l > 0 && S.y < C.y0 && S.top > S.y + 0.7, d.id);
  }
  for (const id of ['p_heli', 'm_plane']) assert.ok(!showsSeats(VEHICLE_BY_ID[id]));
  for (let i = 0; i < 4; i++) assert.ok(seatPos(MISSION_BOAT, i));
  for (const body of Object.keys(CABINS)) {
    const b = fs.readFileSync(new URL(`../client/models/${body === 'wywrotka' ? body : `car_${body}`}.glb`, import.meta.url)), J = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
    const names = J.nodes.map((n) => n.name); for (const n of ['Cabin', 'Door_L', 'Door_R']) assert.ok(names.includes(n), `${body}: ${n}`);
  }
});

// policjant za kierownicą, złodziej strzela z lewej strony
function duel(id = 'p_sedan') {
  const ctx = makeGame({ thieves: 1, police: 1 }), { game, P, place } = ctx; let o;
  for (let x = -1200; x < 1200 && !o; x += 37) for (let z = -1200; z < 1200; z += 41) { const y = heightAt(game.map, x, z); if (y > 2 && game.map.buildings.every((b) => Math.hypot(b.x - x, b.z - z) > 70) && [[-15, 0], [15, 0], [0, 15], [0, -15]].every(([a, c]) => Math.abs(heightAt(game.map, x + a, z + c) - y) < 0.6)) { o = { x, z, y }; break; } }
  const def = VEHICLE_BY_ID[id], v = { id: game.nextVehicleId++, def: id, team: def.team, owner: 'c0', x: o.x, y: o.y, z: o.z, yaw: 0, speed: 0, lean: 0, pitch: 0, roll: 0, hp: def.hp, driver: null, occupants: new Array(def.seats).fill(null), siren: false, locked: false };
  game.vehicles.set(v.id, v); place('c0', o.x + 2, o.z); game.handle('c0', { t: 'enter', id: v.id }); assert.equal(v.driver, 'c0');
  const th = place('t0', o.x + 8, o.z), cop = P('c0'); th.weapons.revolver = { mag: 6, reserve: 24 }; th.weapons.taser = { mag: 6, reserve: 24 }; th.cur = 'revolver';
  const S = seatPos(def, 0), fire = (y = S.y + 0.7, f = S.f) => { ctx.advance(1.2); th.lastShot = 0; game.random = () => 0.5; game.handle('t0', { t: 'shoot', ads: 1, ox: th.x, oy: th.y + 1.4, oz: th.z, dx: v.x + S.l - th.x, dy: v.y + y - th.y - 1.4, dz: v.z + f - th.z }); };
  return { ...ctx, v, def, th, cop, fire };
}

test('strzał przez szybę: pierwszy ją wybija i rani połowę, następny rani w pełni', () => {
  const { game, v, cop, th, fire, msgs } = duel(), max = cop.hp + 100, car = v.hp, left = () => cop.hp + cop.armor; cop.armor = 100; // z pancerzem, bo rewolwer w głowę powala od razu (v78)
  fire(); const first = max - left(); assert.ok(first > 0, 'trafiony'); assert.equal(v.gb, 1 << PANE.FL, 'wybita lewa przednia szyba'); assert.equal(v.hp, car, 'auto całe');
  const fx = msgs('t0', 'fx').find((m) => m.k === 'pane'); assert.ok(fx && fx.vid === v.id && fx.pane === PANE.FL);
  Object.assign(cop, { hp: 100, armor: 100 }); fire(); assert.ok(Math.abs((max - left()) - first * 2) < 1e-6, 'przez wybitą szybę pełne obrażenia');
  assert.equal(msgs('t0', 'fx').filter((m) => m.k === 'pane').length, 1);
  const s = game.snapshotFor(th, game.snapshotCommon()).v.find((q) => q.id === v.id); assert.equal(s.gb, 1 << PANE.FL); assert.equal(s.occ[0], 'c0');
});

test('blacha drzwi chroni, taser nie przebija szyby, pusta kabina – leci samo szkło', () => {
  const a = duel(), hp = a.cop.hp; a.fire(0.45); assert.equal(a.cop.hp, hp); assert.ok(a.v.hp < a.def.hp); assert.ok(!a.v.gb);
  const b = duel(); b.th.cur = 'taser'; b.fire(); assert.ok(!(b.cop.stunnedUntil > b.game.now)); assert.ok(!b.v.gb);
  const c = duel(); c.v.occupants = c.v.occupants.map(() => null); c.v.driver = null; c.cop.vehicleId = null; c.place('c0', c.v.x - 40, c.v.z); c.fire(); assert.equal(c.v.gb, 1 << PANE.FL); assert.ok(c.v.hp < c.def.hp);
});

test('szyby: strzał z przodu, z tyłu i z boków trafia we właściwą', () => {
  const d = VEHICLE_BY_ID.p_sedan, v = { x: 10, y: 5, z: -3, yaw: 0 }, at = (l, f, y = 1.2) => { const n = Math.hypot(l, f); return paneHit(d, v, v.x + l, v.y + y, v.z + f, -l / n, 0, -f / n)?.pane; };
  assert.equal(at(0, 8), PANE.FRONT); assert.equal(at(0, -8), PANE.REAR); assert.equal(at(-8, 0), PANE.FR); assert.equal(at(8, 0), PANE.FL); assert.equal(at(0, 8, 0.4), undefined);
});

test('człowieka na pokładzie łodzi da się trafić, także na fali', () => {
  const ctx = makeGame({ thieves: 1, police: 1 }), { game, P } = ctx, d = MISSION_BOAT;
  const v = { id: game.nextVehicleId++, def: d.id, team: 'thieves', owner: 't0', x: sea.x, y: 0, z: sea.z, yaw: 0, speed: 0, hp: d.hp, driver: 't0', occupants: ['t0', null, null, null] }; game.vehicles.set(v.id, v);
  const t = P('t0'), c = P('c0'); Object.assign(t, { x: v.x, y: 0, z: v.z, vehicleId: v.id }); c.weapons.glock = { mag: 9, reserve: 0 }; c.cur = 'glock'; game.random = () => 0.5;
  const S = seatPos(d, 0), h = hullOnWave(game.map, v.x, v.z, 0, game.cfg.roundDurationSec - game.timeLeft).y, o = { x: v.x + 8, y: 1.6, z: v.z }; Object.assign(c, { x: o.x, y: 0.4, z: o.z }); // strzela z drugiej łodzi / pomostu
  game.handle('c0', { t: 'shoot', ox: o.x, oy: o.y, oz: o.z, dx: v.x + S.l - o.x, dy: S.y + 0.6 + h - o.y, dz: S.f });
  assert.ok(t.hp < 100, `hp ${t.hp}`); assert.ok(terrainAt(game.map, v.x, v.z) < DEEP_WATER);
});

test('głowa siedzącego mieści się pod dachem każdego auta (dach mierzony na modelu)', async () => {
  const THREE = await import('three'), { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  for (const body of Object.keys(CABINS)) {
    const b = fs.readFileSync(new URL(`../client/models/${body === 'wywrotka' ? body : `car_${body}`}.glb`, import.meta.url));
    const { scene } = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), ''); scene.updateMatrixWorld(true);
    const skin = []; scene.traverse((o) => { if (o.isMesh && !/Light/.test(o.name + o.material.name)) { o.material.side = THREE.DoubleSide; skin.push(o); } });
    const C = CABINS[body];
    for (const seat of C.back == null ? [0] : [0, 2]) {
      const S = seatPos({ kind: 'car', body }, seat), k = sitScale(S), head = S.y + SIT_H * k; assert.ok(k > 0.74 && k <= 1, `${body}: skala ${k}`);
      for (const [dx, dz] of [[0, 0], [0.1, 0], [-0.1, 0], [0, -0.12], [0, 0.08]]) {
        const hit = new THREE.Raycaster(new THREE.Vector3(S.l + dx, S.y + 0.6, S.f - 0.08 + dz), new THREE.Vector3(0, 1, 0)).intersectObjects(skin, false).filter((h) => h.point.y > S.y + 0.7)[0];
        assert.ok(hit && hit.point.y > head, `${body}, miejsce ${seat}: głowa ${head.toFixed(2)}, dach ${hit?.point.y.toFixed(2)}`);
      }
    }
  }
});
