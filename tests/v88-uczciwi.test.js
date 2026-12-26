// v88: zabezpieczenia ruchu nie mogą dotykać uczciwych graczy. Ruch liczy prawdziwa fizyka klienta, wiadomości idą
// przez kiepskie łącze: opóźnienia skaczą, a co kilka sekund wszystko staje i zaległe pozycje przychodzą naraz.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { heightAt, resolveCircle } from '../shared/map.js';
import { stepFoot, stepVehicle } from '../shared/physics.js';
import { throughWall, nearY } from '../server/systems/moveGuard.js';
import { VEHICLE_BY_ID } from '../shared/vehicles.js';

const rng = (s) => () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
// klatka co dt, wysyłka co 50 ms; send(s) daje wiadomość; zwraca listę cofnięć zrobionych przez serwer
function play(ctx, pid, s, step, sec, { rnd, lag = true, fps = 60, msg }) {
  const { game, P } = ctx, p = P(pid), t0 = ctx.clock.t, Q = [], bad = [], dt = 1 / fps;
  let seq = p.tpSeq, lastSend = -1, block = 0, stall = 2 + rnd() * 6, lastAt = 0, moved = false;
  const tp = game.teleport;
  game.teleport = function (q, x, y, z, yaw) { if (q === p) { moved = true; if (x === p.x && z === p.z) bad.push({ wall: cur && throughWall(game.map, p.x, p.z, p.y, cur.x, cur.z, nearY(p.y, cur.y, p.vehicleId ? 4 : 0.6), !!p.vehicleId), from: [p.x, p.y, p.z], to: cur && [cur.x, cur.y, cur.z], t: +(ctx.clock.t - t0).toFixed(2), bank: p.moveBank }); } return tp.call(this, q, x, y, z, yaw); };
  let cur = null;
  for (let t = 0; t < sec; t += dt) {
    step(s, dt, t);
    if (t - lastSend >= 0.05 - 1e-9) {
      lastSend = t;
      if (lag && t > stall) { block = t + 0.3 + rnd() * 5; stall = block + 2 + rnd() * 6; }
      lastAt = Math.max(lastAt, block, t + (lag ? rnd() * 0.25 : 0.02)); // kolejność zostaje (TCP)
      Q.push({ at: lastAt, m: { t: 'st', seq, x: +s.x.toFixed(2), y: +(s.y || 0).toFixed(2), z: +s.z.toFixed(2), yaw: s.yaw || 0, speed: +(s.speed || 0).toFixed(2), ...msg(s) } });
    }
    while (Q.length && Q[0].at <= t) {
      cur = Q.shift().m; ctx.clock.t = t0 + t; p.state = 'alive'; p.hp = 100;
      game.handle(pid, cur);
      if (moved) { moved = false; Q.length = 0; seq = p.tpSeq; Object.assign(s, { x: p.x, y: p.y, z: p.z, speed: 0, vx: 0, vz: 0, vy: 0 }); break; }
    }
  }
  game.teleport = tp; ctx.clock.t = t0 + sec + 1;
  return bad;
}
const footMsg = (s) => ({ jh: +(s.jh || 0).toFixed(2), cr: s.crouch || s.dodge ? 1 : 0, ro: s.dodge ? +s.dodge.dir.toFixed(2) : undefined, fl: s.fall ? 1 : 0, gl: s.glide ? 1 : 0, ld: s.ladder?.id, pc: s.perch?.i });
// Jedyny wyjątek: w ciasnym kącie z meblem fizyka klienta potrafi sama przecisnąć gracza na drugą stronę ściany. Wtedy serwer
// odstawia go z powrotem, i słusznie. Ma się to zdarzać rzadziej niż raz na 10 minut ciągłego obijania się o ściany.
const fair = (bad, minutes, who) => {
  const wrong = bad.filter((b) => !b.wall); assert.equal(wrong.length, 0, `${who}: ${wrong.length} cofnięć bez powodu: ${say(wrong)}`);
  assert.ok(bad.length <= minutes / 10, `${who}: ${bad.length} cofnięć przy ścianach: ${say(bad)}`);
};
const say = (o) => JSON.stringify(o.slice(0, 6));

test('uczciwy pieszy: bieganie wzdłuż ścian, przez bramy, po schodach i na skróty bez cofania przez serwer', () => {
  const ctx = makeGame(), { game, P } = ctx, M = game.map, rnd = rng(11), bad = [];
  const spots = M.colliders.filter((c) => c.h > 2 && !c.tree && !c.fence);
  for (let n = 0; n < 260; n++) {
    const c = spots[Math.floor(rnd() * spots.length)], a = rnd() * 6.28, R = Math.max(c.maxX - c.minX, c.maxZ - c.minZ) / 2 + 1;
    let x = (c.minX + c.maxX) / 2 + Math.sin(a) * R, z = (c.minZ + c.maxZ) / 2 + Math.cos(a) * R;
    const q = resolveCircle(M, x, z, 0.45, heightAt(M, x, z) + 0.5); x = q.x; z = q.z;
    const p = ctx.place('t0', x, z), s = { x, z, y: p.y, vx: 0, vz: 0 }; Object.assign(p, { perch: null, climb: null, fall: false, fallTop: null, moveBank: undefined, moveAt: undefined });
    let yaw = Math.atan2(c.minX - x, c.minZ - z), next = 0, inp = {};
    const step = (s, dt, t) => {
      if (t > next) { next = t + 0.3 + rnd() * 1.5; yaw += (rnd() - 0.5) * 3; inp = { f: rnd() < 0.9 ? 1 : -1, r: rnd() < 0.3 ? 1 : 0, sprint: rnd() < 0.8, crouch: rnd() < 0.1, jump: rnd() < 0.3, roll: rnd() < 0.2 }; }
      stepFoot(s, { ...inp, yaw }, dt, M); s.yaw = yaw; inp.jump = inp.roll = false;
    };
    for (const b of play(ctx, 't0', s, step, 20, { rnd, fps: [20, 60, 144][n % 3], msg: footMsg })) bad.push({ n, ...b });
  }
  fair(bad, 260 * 20 / 60, 'pieszy');
});

for (const id of ['t_phantom', 't_wicher', 'l_ursus', 'm_truck', 'm_boat', 'p_heli', 'm_plane']) test(`uczciwy kierowca (${id}): jazda na pełnym gazie, uderzenia w budynki i skoki bez cofania przez serwer`, () => {
  const ctx = makeGame(), { game, P } = ctx, M = game.map, rnd = rng(23), bad = [];
  const def = VEHICLE_BY_ID[id];
  const spots = M.colliders.filter((c) => c.h > 2 && !c.tree && !c.fence), p = P('t0');
  const v = { id: 'vx', def: def.id, x: 0, y: 0, z: 0, yaw: 0, speed: 0, hp: 1e9, tires: [1, 1, 1, 1], occupants: ['t0', null, null, null], driver: 't0', ownerId: 't0', team: 'thieves' };
  game.vehicles.set('vx', v);
  let way = 0;
  for (let n = 0; n < 60; n++) {
    let x, z, yaw = rnd() * 6.28; const fits = () => { const q = { x, y: heightAt(M, x, z), z, yaw, speed: 0, vx: 0, vz: 0, vy: 0 }; stepVehicle(q, def, { throttle: 0, steer: 0 }, 1 / 60, M); return Math.hypot(q.x - x, q.z - z) < 0.3; }; // v90: auto nie zaczyna w ścianie ani w płocie ciasnego ogródka
    if (def.kind === 'boat') { do { x = (rnd() * 2 - 1) * M.half * 0.98; z = (rnd() * 2 - 1) * M.half * 0.98; } while (heightAt(M, x, z) > -1.5); }
    else do { const c = spots[Math.floor(rnd() * spots.length)], a = rnd() * 6.28; const q = resolveCircle(M, (c.minX + c.maxX) / 2 + Math.sin(a) * 40, (c.minZ + c.maxZ) / 2 + Math.cos(a) * 40, 2.5); x = q.x; z = q.z; } while (!fits());
    const y = def.kind === 'boat' ? 0 : heightAt(M, x, z) + (def.kind === 'plane' ? 60 : def.kind === 'heli' ? 8 : 0);
    Object.assign(v, { x, y, z, speed: 0, hp: 1e9, driver: 't0', flooded: false, airSince: null }); v.occupants[0] = 't0'; Object.assign(p, { x, y, z, vehicleId: 'vx', seat: 0, moveBank: undefined, moveAt: undefined, speeds: null });
    const s = { x, y, z, yaw, speed: def.kind === 'plane' ? 40 : 0, vx: 0, vz: 0, vy: 0 };
    let next = 0, inp = {};
    const step = (s, dt, t) => {
      if (t > next) { next = t + 0.5 + rnd() * 3; inp = { throttle: rnd() < 0.85 ? 1 : -1, steer: rnd() < 0.5 ? 0 : rnd() * 2 - 1, up: rnd() * 2 - 1, strafe: 0, handbrake: rnd() < 0.1 }; }
      const ox = s.x, oz = s.z; stepVehicle(s, def, inp, dt, M); way += Math.hypot(s.x - ox, s.z - oz);
    };
    for (const b of play(ctx, 't0', s, step, 30, { rnd, fps: [20, 60, 144][n % 3], msg: (s) => ({ lean: s.lean || 0, pitch: s.pitch || 0, roll: s.roll || 0 }) })) bad.push({ n, ...b });
  }
  assert.ok(way / 1800 > 3, `${def.id}: jeździł naprawdę (${(way / 1800).toFixed(1)} m/s)`); console.log(def.id, (way / 1800).toFixed(1), 'm/s');
  fair(bad, 60 * 30 / 60, def.id);
});
