// v45: fotoradary jak w Polsce (znaki z obu stron, bez oznaczeń na mapie) i monitoring miejski w komendzie.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { generateMap } from '../shared/map.js';
import { cctvOf, inCctvRoom, CCTV_RANGE } from '../shared/cctv.js';
import { roadsideOf } from '../shared/roadside.js';
import { pointSegDist } from '../shared/geom.js';
import { makeGame } from './helpers.js';

const map = generateMap(), { cams, room } = cctvOf(map);
const enterRoom = (game, pid) => { const p = game.players.get(pid); Object.assign(p, { x: (room.minX + room.maxX) / 2, z: (room.minZ + room.maxZ) / 2, y: room.y }); return p; };
const last = (ctx, pid) => { ctx.game.broadcastSnapshots(); return ctx.msgs(pid, 's').at(-1); };

test('fotoradary: znak kontroli prędkości i ograniczenie do 80 dla obu kierunków jazdy, poza jezdnią', () => {
  const { items } = roadsideOf(map);
  for (const c of map.cameras) {
    const s = items.filter((q) => q.cam === c.id); assert.equal(s.length, 2, `fotoradar ${c.id}`);
    for (const q of s) {
      assert.deepEqual(q.signs, ['radar', 'l80']); const d = Math.hypot(q.x - c.x, q.z - c.z); assert.ok(d > 35 && d < 200, `odległość ${d}`);
      assert.ok(map.roads.filter((r) => r.kind === 'highway').every((r) => pointSegDist(q.x, q.z, r.ax, r.az, r.bx, r.bz) > r.w / 2 - 0.5), 'nie na jezdni');
      assert.ok(Math.sin(q.yaw) * (q.x - c.rx) + Math.cos(q.yaw) * (q.z - c.rz) > 0, 'przodem do nadjeżdżającego');
    }
    assert.ok(Math.cos(s[0].yaw - s[1].yaw) < 0, 'z dwóch stron');
  }
});

test('fotoradary: brak ikony na mapie i napisu nad urządzeniem', () => {
  assert.ok(!/fotoradar/.test(readFileSync(new URL('../client/js/hud.js', import.meta.url), 'utf8')));
  assert.ok(!readdirSync(new URL('../client/img/map/', import.meta.url)).includes('fotoradar.png'));
});

test('monitoring: jedna kamera w każdym mieście, w Jastrzębim Mieście na jubilera; maszt nie stoi na jezdni ani w budynku', () => {
  assert.deepEqual(cams.map((c) => c.town).sort(), map.towns.map((t) => t.name).sort());
  assert.ok(cams.find((c) => c.town === 'Jastrzębie Miasto').jeweler);
  for (const c of cams) {
    const m = c.mast; assert.ok(c.views.length >= 2);
    assert.ok(!map.buildings.some((b) => Math.abs(m.x - b.x) < b.w / 2 && Math.abs(m.z - b.z) < b.d / 2), `${c.town}: budynek`);
    assert.ok(map.roads.every((r) => pointSegDist(m.x, m.z, r.ax, r.az, r.bx, r.bz) > r.w / 2), `${c.town}: jezdnia`);
    const v = c.views[0]; // widok z ulicy: nic nie zasłania wejścia
    for (let i = 0; i <= 40; i++) { const x = v.x + (v.tx - v.x) * i / 40, z = v.z + (v.tz - v.z) * i / 40; assert.ok(!map.buildings.some((b) => Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2), `${c.town}: zasłonięte`); }
  }
});

test('monitoring: tylko policjant w pokoju na piętrze komendy, wyjście z pokoju wyłącza podgląd', () => {
  const { game, P } = makeGame();
  game.handle('c0', { t: 'cctv', i: 0 }); assert.equal(P('c0').cctv, null, 'poza pokojem');
  const p = enterRoom(game, 'c0'); assert.ok(inCctvRoom(map, p));
  p.y = game.map.bases.police.y; game.handle('c0', { t: 'cctv', i: 0 }); assert.equal(p.cctv, null, 'parter pod pokojem');
  p.y = room.y; for (const i of [-1, 99, 1.5, 'x', undefined]) { game.handle('c0', { t: 'cctv', i }); assert.equal(p.cctv, null); }
  enterRoom(game, 't0'); game.handle('t0', { t: 'cctv', i: 0 }); assert.equal(P('t0').cctv, null, 'złodziej nie ma podglądu');
  game.handle('c0', { t: 'cctv', i: 1 }); assert.equal(p.cctv, 1); p.x += 60; game.broadcastSnapshots(); assert.equal(p.cctv, null);
});

test('monitoring: oglądający dostaje auta złodziei i ruch uliczny spod kamery, inni policjanci nie', () => {
  const ctx = makeGame(), { game, P } = ctx, B = game.map.bases.police;
  const c = cams.filter((q) => Math.hypot(q.x - B.x, q.z - B.z) > 900).at(-1); assert.ok(c, 'miasto daleko od komendy');
  const v = { id: 900, def: 't_rusty', x: c.x + 5, z: c.z + 5, y: 8, yaw: 0, speed: 0, hp: 150, team: 'thieves', owner: 't0', driver: null, occupants: [] }; game.vehicles.set(900, v);
  ctx.advance(2, 0.1);
  enterRoom(game, 'c0'); game.handle('c0', { t: 'cctv', i: c.i }); const s = last(ctx, 'c0'), o = last(ctx, 'c1');
  assert.ok(s.v.some((q) => q.id === 900)); assert.ok(!o.v.some((q) => q.id === 900));
  const near = (n) => { let k = 0; for (let i = 0; i < n.p.length; i += 6) if (Math.hypot(n.p[i + 1] / 10 - c.x, n.p[i + 3] / 10 - c.z) < CCTV_RANGE * 1.5) k++; return k; };
  assert.ok(near(s.n) > 0, 'przechodnie pod kamerą'); assert.equal(near(o.n), 0);
  game.handle('c0', { t: 'cctv', i: null }); assert.equal(P('c0').cctv, null);
});

test('monitoring: ściana z monitorami dostaje po kolei wszystkie miasta', () => {
  const ctx = makeGame(), { game } = ctx; ctx.advance(1, 0.1); enterRoom(game, 'c0'); const seen = new Set();
  for (let k = 0; k < cams.length; k++) { const s = last(ctx, 'c0'); for (const c of cams) for (let i = 0; i < s.n.p.length; i += 6) if (Math.hypot(s.n.p[i + 1] / 10 - c.x, s.n.p[i + 3] / 10 - c.z) < 127) seen.add(c.i); }
  assert.ok(seen.size >= cams.length - 1, `miasta z przechodniami: ${seen.size}`);
});
