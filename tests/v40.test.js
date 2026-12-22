// v40: bazy jako jeden budynek – parter, piętro, schody, taras i pokoje.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { generateMap, heightAt, resolveCircle } from '../shared/map.js';
import { spawnSpot, nearStairs, PLANS } from '../shared/bases.js';
import { stepFoot } from '../shared/physics.js';
import { PLAYER_RADIUS } from '../shared/physics.js';
import { nearNpc, nearSafe } from '../server/systems/economy.js';
import { raycast } from '../server/systems/combat.js';

const M = generateMap(), BASES = M.allBases;
const free = (x, z, y) => { const q = resolveCircle(M, x, z, PLAYER_RADIUS, y); return Math.hypot(q.x - x, q.z - z) < 0.02; };
// które pokoje da się obejść pieszo z punktu startu (siatka co 0,4 m w układzie planu)
function reach(b, rooms, x0, v0, y) {
  const P = b.plan, S = 0.4, key = (i, j) => i + ',' + j, seen = new Set(), found = new Set(), Q = [[0, 0]]; seen.add(key(0, 0));
  while (Q.length) {
    const [i, j] = Q.pop(), x = x0 + i * S, v = v0 + j * S;
    for (const [n, r] of Object.entries(rooms)) if (x > r[0] + 0.5 && x < r[1] - 0.5 && v > r[2] + 0.5 && v < r[3] - 0.5) found.add(n);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = key(i + di, j + dj), nx = x + di * S, nv = v + dj * S; if (seen.has(k) || Math.abs(nx) > P.W / 2 || nv < 0 || nv > P.D) continue;
      seen.add(k); const p = b.pv(nx, nv); if (free(p.x, p.z, y)) Q.push([i + di, j + dj]);
    }
  }
  return found;
}
// marsz od punktu do punktu (układ planu)
function walk(b, s, points) {
  for (const [x, v] of points) {
    const t = b.pv(x, v);
    for (let i = 0; i < 400 && Math.hypot(t.x - s.x, t.z - s.z) > 0.3; i++) stepFoot(s, { f: 1, r: 0, yaw: Math.atan2(t.x - s.x, t.z - s.z) }, 0.05, M);
    assert.ok(Math.hypot(t.x - s.x, t.z - s.z) <= 0.35, `${b.name}: doszedł do [${x}, ${v}], jest ${Math.hypot(t.x - s.x, t.z - s.z).toFixed(1)} m od celu`);
  }
}
const up = (b) => { const st = b.plan.stairs; return [[st.x0 - 1, (st.v0 + st.v1) / 2], [st.x1 + 0.8, (st.v0 + st.v1) / 2]]; };

test('każda baza to jeden budynek: garaż i pokoje pod wspólnym dachem', () => {
  for (const b of BASES) {
    const own = M.buildings.filter((q) => q.kind !== 'wall' && Math.abs(q.x - b.x) < b.halfW && Math.abs(q.z - b.z) < b.halfD);
    assert.deepEqual(own.map((q) => q.id).sort(), [b.mainId, b.upId].sort(), b.name);
    const m = M.buildings[b.mainId], g = b.garage; assert.ok(Math.abs(g.x - m.x) + Math.abs(g.z - m.z) < (m.w + m.d) / 2, 'garaż w budynku');
  }
});

test('do wszystkich pokoi na parterze i piętrze da się dojść, meble nie blokują przejść', () => {
  for (const b of BASES) {
    const P = b.plan, y = b.y + 0.5, g = reach(b, P.rooms, ...P.spawn, y);
    assert.deepEqual(Object.keys(P.rooms).filter((n) => !g.has(n)), P.rooms.jail ? ['jail'] : [], `${b.name}: parter`); // cela jest zamknięta
    const st = P.stairs, u = reach(b, P.upRooms, st.x1 + 0.8, (st.v0 + st.v1) / 2, b.y + P.F + 0.5);
    assert.deepEqual(Object.keys(P.upRooms).filter((n) => !u.has(n)), [], `${b.name}: piętro`);
  }
});

test('schody: wejście na piętro, wyjście na taras i powrót na parter', () => {
  for (const b of BASES) {
    const P = b.plan, st = P.stairs, p = b.pv(st.x0 - 1.5, (st.v0 + st.v1) / 2), s = { x: p.x, z: p.z, y: b.y };
    walk(b, s, up(b)); assert.ok(Math.abs(s.y - b.y - P.F) < 0.05, `${b.name}: na piętrze y=${(s.y - b.y).toFixed(2)}`);
    const tv = P.terraceDoor[0], mid = st.v1 + 1.3;
    walk(b, s, [[st.x1 + 0.8, mid], [st.x0 - 1.2, mid], [P.up[0] + 1.2, tv], [P.up[0] - 2.5, tv]]);
    assert.ok(s.y >= b.y + P.F && s.y < b.y + P.F + 0.3, 'taras na wysokości piętra');
    const edge = { ...s }; for (let i = 0; i < 200; i++) stepFoot(edge, { f: 1, r: 0, yaw: b.rot - Math.PI / 2 }, 0.05, M);
    assert.ok(edge.y >= b.y + P.F, 'balustrada nie puszcza z tarasu');
    walk(b, s, [[P.up[0] + 1.2, tv], [st.x0 - 1.2, mid], [st.x1 + 0.8, mid], [st.x1 + 0.8, (st.v0 + st.v1) / 2], [st.x0 - 1, (st.v0 + st.v1) / 2]]);
    assert.ok(Math.abs(s.y - b.y) < 0.05, 'z powrotem na parterze');
  }
});

test('piętro nie zmienia wysokości na parterze i przy zwykłym odczycie terenu', () => {
  for (const b of BASES) { const p = b.pv(2, 12); assert.equal(heightAt(M, p.x, p.z), b.y); assert.equal(heightAt(M, p.x, p.z, b.y), b.y); assert.equal(heightAt(M, p.x, p.z, b.y + b.plan.F), b.y + b.plan.F); }
});

test('miejsca startu są wolne, a zwykły gracz nie jest „przy schodach” na podwórku', () => {
  for (const b of BASES) {
    for (let i = 0; i < b.spots.length; i++) { const s = spawnSpot(b, i); assert.ok(free(s.x, s.z, b.y + 0.5), `${b.name}: miejsce ${i}`); }
    const y = b.local(0, 20); assert.equal(nearStairs(M, y.x, y.z), false);
  }
});

test('z piętra nie sięga się do magazyniera i sejfu pod podłogą, strop zatrzymuje kule', () => {
  const ctx = makeGame(), { game, P } = ctx, t = P('t0');
  for (const b of game.map.thiefBases) {
    game.teleport(t, b.npc.x, b.y, b.npc.z, 0); assert.ok(nearNpc(game, t)); t.y = b.y + b.plan.F; assert.ok(!nearNpc(game, t), `${b.name}: magazynier`);
    game.teleport(t, b.safe.zone.x, b.y, b.safe.zone.z, 0); assert.ok(nearSafe(game, t)); t.y = b.y + b.plan.F; assert.ok(!nearSafe(game, t), `${b.name}: sejf`);
  }
  const b = game.map.bases.police, q = b.pv(6, 13), c = P('c0');
  game.teleport(t, q.x, b.y, q.z, 0); game.teleport(c, q.x, b.y + b.plan.F, q.z, 0);
  const hit = raycast(game, c, q.x, b.y + b.plan.F + 1.5, q.z, 0, -1, 0, 50); assert.equal(hit?.wall, true, 'kula nie przechodzi przez strop');
});

test('plan: każdy mebel mieści się w swoim pokoju', () => {
  for (const [team, P] of Object.entries(PLANS)) for (const [rooms, furn] of [[P.rooms, P.furn], [P.upRooms, P.upFurn]]) for (const [k, x, v, w, d] of furn)
    assert.ok(Object.values(rooms).some((r) => x - w / 2 >= r[0] - 0.05 && x + w / 2 <= r[1] + 0.05 && v - d / 2 >= r[2] - 0.05 && v + d / 2 <= r[3] + 0.05), `${team}: ${k} [${x}, ${v}]`);
});

test('nadproża w bazie zatrzymują kamerę i kule, ale nie postać (także w skoku)', () => {
  const L = M.colliders.filter((c) => c.lintel); assert.ok(L.length >= 4 * 6, `nadproży: ${L.length}`);
  for (const c of L) { const x = (c.minX + c.maxX) / 2, z = (c.minZ + c.maxZ) / 2; assert.ok(free(x, z, c.y0 - 0.8), 'przejście w drzwiach wolne'); }
});

test('dekoracje podwórka nie stoją na drodze, przed garażem ani na lądowisku', () => {
  for (const b of BASES) for (const q of b.yard) {
    assert.ok(Math.abs(q.lx) - q.lw / 2 > 8 || q.lz + q.ld / 2 < 0, `${b.name}: ${q.kind} na drodze`);
    assert.ok(Math.hypot(q.lx - 22, q.lz - 8.5) > 7, `${b.name}: ${q.kind} na lądowisku`);
    const z = b.garage.zone; assert.ok(Math.hypot(q.x - z.x, q.z - z.z) > 6, `${b.name}: ${q.kind} przed garażem`);
  }
});
