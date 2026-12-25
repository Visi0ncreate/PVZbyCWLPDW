// v54: napisy nad wodą, droga do Rotexu, przyczepność (bez wyskoków na małych górkach), ikony zamiast emotek, strzał z lufy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { makeGame } from './helpers.js';
import { heightAt, isOnRoad } from '../shared/map.js';
import { stepGround } from '../shared/physics.js';
import { VEHICLE_BY_ID } from '../shared/vehicles.js';
import { AWARDS } from '../server/game.js';

const M = makeGame().game.map, LANCER = VEHICLE_BY_ID.t_wicher;
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('droga dochodzi do placu przed Cichym Sklepem', () => {
  const s = M.pois.store, plac = M.flats.find((f) => f.paved && f.x === s.x && f.z === s.z);
  let h = heightAt(M, s.x, 309.5);
  for (let z = 309.5; z < s.z - 5; z += 0.5) {
    assert.ok(isOnRoad(M, s.x, z) || z > plac.z - plac.hd, `przerwa w drodze przy z = ${z}`);
    const y = heightAt(M, s.x, z); assert.ok(Math.abs(y - h) < 0.12, `próg przy z = ${z}`); h = y;
  }
});

// Przejazd całą siecią dróg z zadaną prędkością: auto prowadzone po osi drogi, w locie leci samo.
function flights(speed) {
  const out = [];
  for (const rl of M.roadLines) for (const P of [rl.pts, [...rl.pts].reverse()]) {
    const s = { x: P[0][0], z: P[0][1], yaw: 0, speed: 20 }; let cur = null;
    for (let i = 1, t = 0; i < P.length && t < 400; t += 1 / 60) {
      const dx = P[i][0] - s.x, dz = P[i][1] - s.z;
      if (!s.air) { const v = Math.min(speed, Math.hypot(s.vx ?? 0, s.vz ?? 0) || 20); s.yaw = Math.atan2(dx, dz); s.vx = Math.sin(s.yaw) * v; s.vz = Math.cos(s.yaw) * v; s.slip = 0; s.yawRate = 0; }
      stepGround(s, LANCER, { throttle: s.speed < speed ? 1 : 0.2 }, 1 / 60, M);
      if (s.air) { cur ??= { x: s.x, z: s.z, h: 0, up: s.vy }; cur.h = Math.max(cur.h, s.y - heightAt(M, s.x, s.z)); } else if (cur) { out.push(cur); cur = null; }
      if (Math.hypot(dx, dz) < 4 || (P[i][0] - s.x) * Math.sin(s.yaw) + (P[i][1] - s.z) * Math.cos(s.yaw) < 0) i++;
    }
  }
  return out;
}
test('szybkie auto trzyma się drogi na małych górkach, a z dużych nadal skacze', () => {
  const f = flights(60), txt = JSON.stringify(f);
  assert.ok(f.length <= 12, `lotów: ${f.length} (przed v54 było 118) ${txt}`);
  assert.ok(f.every((q) => q.h > 1.2 || q.up <= 0), `małe górki nie wybijają w górę: ${txt}`);
  assert.ok(f.some((q) => q.h > 2.5), 'duże skoki zostały');
});

test('w plikach gry nie ma emotek', () => {
  const EMO = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\uFE0F\u26F6]/u, walk = (d) => readdirSync(new URL('../' + d, import.meta.url), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
  const bad = ['client', 'server', 'shared'].flatMap(walk).filter((f) => /\.(js|html|css|svg)$/.test(f)).flatMap((f) => read(f).split('\n').map((l, i) => [f, i + 1, l.replace(/^\s*\/\/.*|↔/g, '')])).filter(([, , l]) => EMO.test(l.replace(/[©®™]/g, '')));
  assert.deepEqual(bad.map(([f, i]) => `${f}:${i}`), []);
});

test('każda ikona ma plik, a wyróżnienia i napisy używają istniejących nazw', () => {
  const src = read('client/js/uiIcons.js'), icons = Object.fromEntries([...src.matchAll(/'?([a-z-]+)'?: '(png|svg)'/g)].map((m) => [m[1], m[2]]));
  assert.ok(Object.keys(icons).length >= 17);
  for (const [n, ext] of Object.entries(icons)) assert.ok(existsSync(new URL(`../client/img/icons/${n}.${ext}`, import.meta.url)), n);
  for (const a of AWARDS) assert.ok(icons[a.icon], a.id);
  for (const f of readdirSync(new URL('../client/js', import.meta.url))) for (const m of read('client/js/' + f).matchAll(/['"`> ]\{([a-z]{3,}(?:-[a-z]+)*)\}/g)) if (!/\$$/.test(m.input.slice(0, m.index + 1)) && f !== 'uiIcons.js' && m[1] !== 'nazwa') assert.ok(icons[m[1]], `${f}: {${m[1]}}`);
});

test('tafla wody jest rysowana przed napisami i szybami', () => {
  assert.match(read('client/js/world.js'), /water\.renderOrder = -1/);
  assert.match(read('client/js/models.js'), /m\.renderOrder = -2; m\.name = 'DryDeck'/);
});

function duel() {
  const ctx = makeGame(), { game, place } = ctx, b = game.map.bases.police;
  const c = place('c0', b.x + 200, b.z), t = place('t0', c.x, c.z);
  Object.assign(c, { cur: 'glock' }); c.weapons.glock = { mag: 17 }; c.lastShot = -9;
  return { ...ctx, c, t };
}
test('serwer: strzał zaczyna się na końcu lufy, a mur przed lufą go zatrzymuje', () => {
  const { game, c, t, clock, msgs } = duel(); game.map = { ...game.map };
  t.x = c.x; t.z = c.z + 12; t.y = c.y; const o = { ox: c.x + 0.2, oy: c.y + 1.35, oz: c.z + 0.7 }, fire = () => { clock.t += 1; game.handle('c0', { t: 'shoot', ...o, dx: 0, dy: 0, dz: 1, ads: 1 }); return msgs('c0', 'shot').at(-1); };
  const hp = t.hp, m = fire();
  assert.ok(Math.abs(m.o[2] - o.oz) < 0.06 && Math.abs(m.o[0] - o.ox) < 0.06, 'początek smugi = lufa'); assert.ok(t.hp < hp, 'trafia');
  // cienka ściana między tułowiem a lufą
  const wall = { minX: c.x - 3, maxX: c.x + 3, minZ: c.z + 0.4, maxZ: c.z + 0.5, y0: c.y - 1, h: 5, top: c.y + 4 }, cols = new Map(game.map.grid.cols), cell = game.map._cellKey(c.x, c.z);
  cols.set(cell, [...(cols.get(cell) || []), wall]); game.map.grid = { ...game.map.grid, cols };
  const hp2 = t.hp, n = fire();
  assert.equal(t.hp, hp2, 'przez ścianę nie trafia'); assert.ok(n.e[0][2] < c.z + 0.6, 'kula zatrzymuje się na murze');
});
