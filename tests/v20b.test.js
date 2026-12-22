// v20b: poprawki napadu na jubilera – stan skrzynek nie „miga” (delta snapshotów), lasery zawsze z przejściem,
// większy hitbox postaci, nagroda policji za złapanie złodzieja PODCZAS NAPADU (100% skucie / 50% zastrzelenie).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeGame } from './helpers.js';
import { heightAt } from '../shared/map.js';
import { raycast } from '../server/systems/combat.js';
import { deposit } from '../server/systems/economy.js';
import { basesOf } from '../shared/map.js';

const deltaTop = (file) => {
  const m = readFileSync(new URL(file, import.meta.url), 'utf8').match(/const DELTA_TOP = \[([^\]]*)\]/);
  return m[1].split(',').map((s) => s.trim().replace(/'/g, '')).filter(Boolean).sort();
};

test('klient i serwer mają te same klucze „wysyłane tylko po zmianie” (inaczej stan skrzynek jubilera migał)', () => {
  assert.deepEqual(deltaTop('../client/js/game.js'), deltaTop('../server/game.js'));
  assert.ok(deltaTop('../client/js/game.js').includes('jw'));
});

function breakCrates(ctx, n) {
  const J = ctx.game.map.jeweler, p = ctx.P('t0');
  for (let k = 0; k < n; k++) {
    const c = J.crates[k];
    ctx.game.teleport(p, c.x, J.levels[c.f], c.z + 1.4, 0); p.lastMoveAt = ctx.game.now;
    for (let h = 0; h < 3; h++) { ctx.advance(0.75); ctx.game.handle('t0', { t: 'shoot', ox: p.x, oy: p.y + 1.4, oz: p.z, dx: c.x - p.x, dy: -0.25, dz: c.z - p.z }); }
    ctx.game.handle('t0', { t: 'jw', a: 'take' }); // v42: zebranie biżuterii z rozbitej gabloty
  }
  return p;
}

test('jubiler: skucie podczas napadu = 100% łupu z napadu (+60% reszty gotówki)', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const p = breakCrates(ctx, 3);
  assert.equal(ctx.game._jeweler.jewelValue(ctx.game, p), 3000); assert.equal(p.jwLoot, 3000);
  p.money += 1000; // inna gotówka (nie z tego napadu)
  const cop = ctx.P('c0'), before = cop.money;
  ctx.game._arrests.arrest(ctx.game, p, cop);
  assert.equal(cop.money - before, 3000 + 600);
  assert.match(ctx.evs('c0', 'arrest').map((e) => e.text).join(' '), /PODCZAS NAPADU/);
});

test('jubiler: zastrzelenie podczas napadu = 50% łupu z napadu; po sprzedaży – zwykłe zasady', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const p = breakCrates(ctx, 4);
  const cop = ctx.P('c0'), before = cop.money;
  p.state = 'downed'; p.downedBy = cop.id;
  ctx.game._arrests.eliminate(ctx.game, p, cop, 'shot');
  assert.equal(cop.money - before, 2000);
  // łup sprzedany w lombardzie i wpłacony do sejfu = napad zakończony → przy następnym zatrzymaniu zwykłe 60%
  const ctx2 = makeGame({ thieves: 1, police: 1 });
  const q = breakCrates(ctx2, 2);
  const pawn = ctx2.game.map.targets.find((t) => t.type === 'pawn'); ctx2.place('t0', pawn.x, pawn.z);
  ctx2.game.handle('t0', { t: 'pawn' }); assert.equal(q.money, 2000);
  const b = basesOf(ctx2.game.map, 'thieves')[0];
  ctx2.place('t0', b.safe.zone.x, b.safe.zone.z);
  assert.equal(deposit(ctx2.game, q, 2000), 2000);
  assert.equal(q.jwLoot, 0);
  q.money = 1000;
  const c2 = ctx2.P('c0'), b2 = c2.money;
  ctx2.game._arrests.arrest(ctx2.game, q, c2);
  assert.equal(c2.money - b2, 600, 'zwykłe 60%');
});

test('sklep: powalony i skuty w trakcie napadu – policjant dostaje 100% tego, ile był wart napad', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const { game, place, P, advance } = ctx;
  const t = game.map.targets.find((x) => x.type === 'pawn');
  place('t0', t.x, t.z);
  game.handle('t0', { t: 'interact' });
  const h = game.heists.get(t.id);
  assert.ok(h && h.loot >= game.cfg.lootPawn[0] && h.loot <= game.cfg.lootPawn[1]);
  advance(3);
  const th = P('t0'), cop = P('c0'), before = cop.money;
  game._combat.applyDamage(game, th, 500, cop.id, { weapon: { id: 'pistol' } });
  advance(0.1);
  assert.equal(th.state, 'downed'); assert.equal(game.heists.size, 0, 'napad przerwany');
  game._arrests.arrest(game, th, cop);
  assert.equal(cop.money - before, h.loot);
  // bez napadu: zwykłe 60% gotówki
  const ctx2 = makeGame({ thieves: 1, police: 1 });
  const t2 = ctx2.P('t0'), c2 = ctx2.P('c0'); t2.money = 5000; const b2 = c2.money;
  ctx2.game._arrests.arrest(ctx2.game, t2, c2);
  assert.equal(c2.money - b2, 3000);
});

test('sklep: udany napad daje dokładnie wylosowany na starcie łup', () => {
  const { game, place, P, advance } = makeGame();
  const t = game.map.targets.find((x) => x.type === 'shop');
  place('t0', t.x, t.z);
  game.handle('t0', { t: 'interact' });
  const loot = game.heists.get(t.id).loot;
  advance(game.cfg.heistDurationSec + 0.5);
  assert.equal(P('t0').money, loot);
});

test('hitbox: większy niż dawniej – strzał 0,9 m obok środka trafia, 1,1 m obok już nie', () => {
  const { game, place, P } = makeGame({ thieves: 1, police: 1 });
  const cx = 0, cz = 0;
  const g = heightAt(game.map, cx, cz);
  place('t0', cx, cz); place('c0', cx, cz + 15);
  const th = P('t0'), cop = P('c0');
  const shoot = (ox, oy) => raycast(game, cop, cx + ox, g + oy, cop.z, 0, 0, -1, 40);
  assert.equal(shoot(0.9, 1.0)?.player?.id, 't0', 'bok');
  assert.ok(!shoot(1.1, 1.0)?.player, 'za daleko w bok');
  assert.equal(shoot(0, 2.0)?.player?.id, 't0', 'tuż nad głową też się liczy');
  th.crouch = true;
  assert.ok(!shoot(0, 1.55)?.player, 'nad kucającym');
});

test('v23: lasery u jubilera w kliencie są nieruchome (nic ich nie przesuwa co klatkę)', () => {
  const src = readFileSync(new URL('../client/js/jeweler.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /'floor'|'duck'|'gate'|'scan'/, 'brak ruchomych rodzajów');
  assert.doesNotMatch(src.slice(src.indexOf('  update(dt, now)'), src.indexOf('  onFx(m)')), /laserSegs/, 'update() nie przelicza pozycji laserów');
});
