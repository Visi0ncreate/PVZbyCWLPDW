// v20: napad na jubilera w Wieży Wschodniej (Jasło): hol + 4 piętra, 24 skrzynki (łom 3×, $1000),
// alarm po 1. skrzynce, lasery na 3. i 4. piętrze, winda na dach i jednorazowa lotnia,
// skok z wieżowca bez lotni albo z wyspy do morza = śmierć.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { heightAt, generateMap, isSea, resolveCircle } from '../shared/map.js';
import { stepFoot } from '../shared/physics.js';
import * as JW from '../shared/jeweler.js';

const map = generateMap();
const J = map.jeweler;

function put(ctx, id, x, z, f) {
  const p = ctx.P(id);
  ctx.game.teleport(p, x, f == null ? heightAt(ctx.game.map, x, z) : ctx.game.map.jeweler.levels[f], z, 0);
  p.lastMoveAt = ctx.game.now;
  return p;
}
const evs = (ctx, id, kind) => ctx.evs(id, kind).map((e) => e.text).join(' | ');
function swing(ctx, id, c) { // uderzenie łomem w skrzynkę c (z 1,6 m na południe od niej)
  const p = ctx.P(id);
  ctx.advance(0.75);
  ctx.game.handle(id, { t: 'shoot', ox: p.x, oy: p.y + 1.4, oz: p.z, dx: c.x - p.x, dy: -0.25, dz: c.z - p.z });
}
function step(ctx, id, x, z, extra = {}) {
  const p = ctx.P(id);
  ctx.advance(0.1);
  ctx.game.handle(id, { t: 'st', seq: p.tpSeq, x, y: extra.y ?? p.y, z, yaw: 0, speed: 3, ...extra });
}

test('mapa: jubiler w niższej wieży (Wschodniej), wyższa zostaje na lądowanie samolotem', () => {
  assert.ok(J, 'map.jeweler');
  const t = map.towers[J.tower];
  assert.equal(t.name, 'Wieża Wschodnia');
  assert.notEqual(J.tower, map.mission.target, 'samolot ląduje na drugiej wieży');
  assert.equal(J.levels.length, 5, 'parter + 4 piętra');
  assert.equal(J.crates.length, 24);
  for (const f of [1, 2]) assert.equal(J.crates.filter((c) => c.f === f).length, 12, `12 skrzynek na ${f}. piętrze`);
  assert.ok(new Set(J.crates.map((c) => c.kind)).size >= 5, 'diamenty, złoto, zegarki…');
  assert.ok(J.lasers.filter((l) => l.f === 3).length >= 8 && J.lasers.filter((l) => l.f === 4).length >= 8, 'lasery na 3. i 4. piętrze');
  // podłoga piętra zamiast dachu (podpowiedź y), bez podpowiedzi – dach (samolot, paralotnia)
  assert.equal(heightAt(map, J.x, J.z), J.roofY);
  for (let k = 0; k < 5; k++) assert.equal(heightAt(map, J.x + 5, J.z + 3, J.levels[k] + 0.3), J.levels[k]);
  assert.equal(heightAt(map, J.x, J.z, J.roofY), J.roofY, 'na dachu – dach');
});

test('fizyka: przez drzwi wchodzi się do holu (nie na dach), stropy i ściany pięter nie blokują innych pięter', () => {
  const s = { x: J.door.x, z: J.door.z + 3, y: heightAt(map, J.door.x, J.door.z + 3), yaw: Math.PI, vx: 0, vz: 0 };
  for (let i = 0; i < 60; i++) stepFoot(s, { f: 1, r: 0, yaw: Math.PI }, 0.05, map);
  assert.ok(s.z < J.z + J.half - 2, `wszedł do środka (${(s.z - J.z).toFixed(1)})`);
  assert.ok(Math.abs(s.y - J.levels[0]) < 0.3, `stoi w holu na parterze (${s.y})`);
  // na 2. piętrze chodzi się normalnie, a przez dziurę po drzwiach na górnych piętrach nie da się wyjść
  const f2 = { x: J.x, z: J.z + 12, y: J.levels[2], yaw: Math.PI, vx: 0, vz: 0 };
  for (let i = 0; i < 60; i++) stepFoot(f2, { f: -1, r: 0, yaw: Math.PI }, 0.05, map);
  assert.ok(f2.z < J.z + J.half, 'nie wypada przez ścianę');
  assert.equal(f2.y, J.levels[2]);
  // skrzynka z 1. piętra blokuje na 1. piętrze, ale nie w holu
  const c = J.crates[0];
  assert.ok(resolveCircle(map, c.x, c.z, 0.45, J.levels[1] + 0.5).hit);
  assert.ok(!resolveCircle(map, c.x, c.z, 0.45, J.levels[0] + 0.5).hit);
});

test('skrzynki: łom, 3 uderzenia = $1000; alarm dla policji dopiero po 1. rozbitej skrzynce', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const c = J.crates[0], c2 = J.crates[1];
  const p = put(ctx, 't0', c.x, c.z + 1.4, 1);
  assert.equal(p.cur, 'crowbar');
  swing(ctx, 't0', c); swing(ctx, 't0', c);
  assert.equal(p.money, 0);
  assert.equal(evs(ctx, 'c0', 'heistAlert'), '', 'jeszcze bez alarmu');
  swing(ctx, 't0', c);
  assert.equal(p.money, 1000);
  assert.equal(ctx.game.jeweler.hits[c.i], 3);
  assert.match(evs(ctx, 'c0', 'heistAlert'), /jubilera/);
  swing(ctx, 't0', c); // rozbitej już nie ma czego bić
  assert.equal(p.money, 1000);
  put(ctx, 't0', c2.x, c2.z + 1.4, 1);
  for (let k = 0; k < 3; k++) swing(ctx, 't0', c2);
  assert.equal(p.money, 2000);
  assert.equal(ctx.evs('c0', 'heistAlert').length, 1, 'alarm tylko raz');
  // policjant nie rozbija skrzynek
  const c3 = J.crates[2]; put(ctx, 'c0', c3.x, c3.z + 1.4, 1); ctx.P('c0').cur = 'baton';
  ctx.P('c0').weapons.baton = { mag: 0, reserve: 0 };
  for (let k = 0; k < 3; k++) swing(ctx, 'c0', c3);
  assert.equal(ctx.game.jeweler.hits[c3.i], 0);
  // zatowarowanie po czasie
  ctx.advance(ctx.game.cfg.jewelerRestockSec + 1, 0.25);
  assert.equal(ctx.game.jeweler.hits[c.i], 0);
  assert.equal(ctx.game.jeweler.alerted, false);
});

test('schody [E] między piętrami, winda z 4. piętra na dach daje złodziejowi JEDNĄ lotnię', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const { game } = ctx;
  const s0 = J.stairs[0];
  const p = put(ctx, 't0', s0.x + 0.5, s0.z + 0.5, 0);
  for (let k = 1; k <= 4; k++) {
    const s = J.stairs[k - 1];
    game.teleport(p, s.x + 0.4, J.levels[k - 1], s.z + 0.4, 0);
    game.handle('t0', { t: 'jw' });
    assert.equal(p.y, J.levels[k], `wszedł na ${k}. piętro`);
  }
  // w dół
  game.teleport(p, J.stairs[3].x, J.levels[4], J.stairs[3].z, 0); game.handle('t0', { t: 'interact' });
  assert.equal(p.y, J.levels[3], 'zszedł na 3. piętro');
  // winda
  game.teleport(p, J.lift.x, J.levels[4], J.lift.z, 0); game.handle('t0', { t: 'interact' });
  assert.equal(p.y, J.roofY, 'na dachu');
  assert.ok(game._inventory.hasItem(p, 'hangglider'), 'lotnia');
  game.handle('t0', { t: 'interact' }); // winda w dół
  assert.equal(p.y, J.levels[4]);
  game._inventory.useOne(p, 'hangglider');
  game.teleport(p, J.lift.x, J.levels[4], J.lift.z, 0); game.handle('t0', { t: 'interact' });
  assert.ok(!game._inventory.hasItem(p, 'hangglider'), 'druga lotnia dopiero po zatowarowaniu');
  // policjant jedzie na dach, ale lotni nie dostaje
  const c = ctx.P('c0'); game.teleport(c, J.lift.x, J.levels[4], J.lift.z, 0); game.handle('c0', { t: 'jw' });
  assert.equal(c.y, J.roofY); assert.ok(!game._inventory.hasItem(c, 'hangglider'));
});

test('lasery: trafienie = −HP i powrót na początek piętra; skok / kucnięcie przechodzi; policji nie ruszają', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const { game } = ctx;
  const low = J.lasers.find((l) => l.f === 3 && l.t === 'low'), high = J.lasers.find((l) => l.f === 3 && l.t === 'high');
  const mid = (l) => ({ x: J.x + l.at, z: J.z + (l.span[0] + l.span[1]) / 2 });
  const p = put(ctx, 't0', mid(low).x + 1, mid(low).z, 3);
  step(ctx, 't0', mid(low).x, mid(low).z, { jh: 0.9 });
  ctx.advance(0.1);
  assert.equal(p.hp, 100, 'przeskoczył niską wiązkę');
  put(ctx, 't0', mid(high).x + 0.6, mid(high).z, 3);
  step(ctx, 't0', mid(high).x, mid(high).z, { cr: 1 });
  ctx.advance(0.1);
  assert.equal(p.hp, 100, 'przeszedł na kucaka pod wysoką');
  step(ctx, 't0', mid(high).x + 0.5, mid(high).z);
  step(ctx, 't0', mid(high).x, mid(high).z);
  ctx.advance(0.1);
  assert.equal(p.hp, 100 - game.cfg.jewelerLaserDamage, 'wysoka wiązka trafiła stojącego');
  const st = JW.arrivalPoint(J, J.start[3]);
  assert.ok(Math.hypot(p.x - st.x, p.z - st.z) < 0.1 && p.y === J.levels[3], 'wrócił na początek 3. piętra');
  // policja
  const c = put(ctx, 'c0', mid(high).x + 0.5, mid(high).z, 3);
  step(ctx, 'c0', mid(high).x, mid(high).z);
  ctx.advance(0.2);
  assert.equal(c.hp, 100);
  // v20b: przełączana kurtyna – świeci jedna połowa pasa, druga jest wolna; po 2 s odwrotnie
  const bl = J.lasers.find((l) => l.t === 'blink');
  const at = (sv) => [J.x + bl.at, J.z + sv];
  let t = game.now; while (JW.blinkSide(bl, t) !== 0) t += 0.05;
  assert.ok(JW.laserHit(J, bl.f, t, ...at(bl.span[0] + 0.6)), 'świecąca połowa trafia');
  assert.equal(JW.laserHit(J, bl.f, t, ...at(bl.span[1] - 0.6)), null, 'druga połowa wolna');
  while (JW.blinkSide(bl, t) !== 1) t += 0.05;
  assert.equal(JW.laserHit(J, bl.f, t, ...at(bl.span[0] + 0.6)), null);
  assert.ok(JW.laserHit(J, bl.f, t, ...at(bl.span[1] - 0.6)));
});

test('tor laserowy da się przejść: żadna wiązka nigdy nie zasłania całego pasa (zawsze jest przejście ≥ 1,5 m)', () => {
  for (const l of J.lasers) {
    if (l.t === 'low' || l.t === 'high') continue; // te się przeskakuje / przechodzi pod nimi
    for (let t = 0; t < 12; t += 0.05) {
      if (l.t === 'rotor') {
        // ramię obraca się wokół słupa: po przeciwnej stronie słupa zawsze jest wolne
        const s = JW.laserSeg(J, l, t), a = Math.atan2(s.bz - s.az, s.bx - s.ax) + Math.PI;
        assert.equal(JW.laserHit({ ...J, lasers: [l] }, l.f, t, l.cx + Math.cos(a) * 2.5, l.cz + Math.sin(a) * 2.5), null);
        continue;
      }
      const s = JW.laserSeg(J, l, t);
      const [c0, c1] = l.ax === 'u' ? [s.az - J.z, s.bz - J.z] : [s.ax - J.x, s.bx - J.x];
      const gap = Math.max(Math.min(c0, c1) - l.span[0], l.span[1] - Math.max(c0, c1)) - 2 * JW.LASER_R;
      assert.ok(gap >= 1.5, `laser ${l.i} (${l.t}) w chwili ${t.toFixed(2)}: przejście tylko ${gap.toFixed(2)} m`);
    }
  }
});

test('skok z wieżowca bez lotni = śmierć (gotówka przepada); z lotnią – lot, a lotnia znika po lądowaniu', () => {
  const ctx = makeGame({ thieves: 2, police: 1 });
  const { game } = ctx;
  const t = game.map.towers[0];
  const p = put(ctx, 't0', t.x + t.s / 2 - 1, t.z);
  assert.equal(p.y, t.y);
  p.money = 5000;
  // spada (klient wysyła fl), potem ląduje na ulicy
  const gx = t.x + t.s / 2 + 2, gy = heightAt(game.map, gx, t.z);
  step(ctx, 't0', t.x + t.s / 2 + 0.5, t.z, { y: t.y - 5, fl: 1 });
  assert.equal(p.state, 'alive'); assert.ok(p.fall);
  step(ctx, 't0', gx, t.z, { y: gy });
  assert.equal(p.money, 0, 'gotówka przepadła');
  assert.ok(game.map.thiefBases.some((b) => Math.hypot(p.x - b.spawn.x, p.z - b.spawn.z) < 12), 'odrodzony w kryjówce');
  assert.match(evs(ctx, 't0'), /zginąłeś/);
  // z lotnią
  const q = put(ctx, 't1', t.x, t.z + t.s / 2 - 1); // lot na południe (na wschodzie stoi druga wieża)
  game._inventory.addItem(q, 'hangglider', 1);
  step(ctx, 't1', t.x, t.z + t.s / 2 + 1, { y: t.y - 0.3, gl: 1 });
  assert.ok(q.glide);
  for (let y = t.y - 2; q.glide && y > heightAt(game.map, t.x, q.z + 0.5) + 1; y -= 0.4) step(ctx, 't1', t.x, q.z + 0.5, { y, gl: 1 });
  step(ctx, 't1', t.x, q.z + 0.5, { y: heightAt(game.map, t.x, q.z + 0.5) });
  assert.equal(q.state, 'alive');
  assert.ok(!q.glide);
  assert.ok(!game._inventory.hasItem(q, 'hangglider'), 'jednorazowa');
  assert.ok(!game.map.thiefBases.some((b) => Math.hypot(q.x - b.spawn.x, q.z - b.spawn.z) < 12), 'nie teleportowany do bazy');
});

test('skok z wyspy do morza = śmierć; rzeka dalej tylko blokuje', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const { game } = ctx;
  // punkt na brzegu i kawałek dalej w morzu
  let shore = null;
  for (const [x, z] of game.map.coast) {
    for (let k = 0; k < 60 && !shore; k++) {
      const a = (k / 60) * Math.PI * 2, sx = x + Math.cos(a) * 25, sz = z + Math.sin(a) * 25;
      if (!isSea(game.map, sx, sz)) continue;
      const lx = x - Math.cos(a) * 25, lz = z - Math.sin(a) * 25;
      if (heightAt(game.map, lx, lz) > 0.5) shore = { lx, lz, sx, sz };
    }
    if (shore) break;
  }
  assert.ok(shore, 'jest brzeg');
  const p = put(ctx, 't0', shore.lx, shore.lz); p.money = 700;
  for (let k = 1; k <= 25 && p.money; k++) step(ctx, 't0', shore.lx + (shore.sx - shore.lx) * k / 25, shore.lz + (shore.sz - shore.lz) * k / 25, { y: 0 });
  assert.equal(p.money, 0);
  assert.match(evs(ctx, 't0'), /morza/);
  // fizyka: w morze da się wejść (serwer zabija), w głęboką rzekę nie
  const s = { x: shore.lx, z: shore.lz, y: heightAt(map, shore.lx, shore.lz), vx: 0, vz: 0 };
  const yaw = Math.atan2(shore.sx - shore.lx, shore.sz - shore.lz);
  for (let i = 0; i < 200 && !isSea(map, s.x, s.z); i++) stepFoot(s, { f: 1, r: 0, yaw, sprint: true }, 0.05, map);
  assert.ok(isSea(map, s.x, s.z), 'wszedł do morza');
});
