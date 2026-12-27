// v66: zwolnienie w ostatnich 5 sekundach, zgłoszenia policji znikające po akcji złodziei.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { makeGame } from './helpers.js';
import { slowK, brakeK, SLOW_MIN } from '../shared/slowmo.js';

test('tempo: pełne do 5 s przed końcem, potem coraz wolniej; auto hamuje równo do zera', () => {
  assert.equal(slowK(null, 5), 1); assert.equal(slowK(5, 5), 1); assert.equal(slowK(3, 0), 1);
  let prev = 1; for (let l = 4.9; l >= 0; l -= 0.1) { const k = slowK(l, 5); assert.ok(k <= prev && k >= SLOW_MIN); prev = k; }
  assert.equal(slowK(0, 5), SLOW_MIN);
  let v = 60, left = 5; const dt = 1 / 60;
  while (left > 2.5) { v *= brakeK(left, dt); left -= dt; }
  assert.ok(Math.abs(v - 30) < 1, `w połowie połowa prędkości (${v})`);
  while (left > 0) { v *= brakeK(left, dt); left -= dt; }
  assert.equal(v, 0);
});

test('koniec czasu: snapshot podaje sekundy do końca, NPC zwalniają, runda kończy się o czasie', () => {
  const { game, advance, msgs } = makeGame({ config: { roundDurationSec: 60 } });
  const steps = []; const step = game.npcs.step.bind(game.npcs); game.npcs.step = (dt, ...a) => { steps.push(dt); step(dt, ...a); };
  advance(50); assert.equal(game.snapshotCommon().fin, undefined); assert.ok(Math.abs(steps.at(-1) - 0.05) < 1e-6);
  advance(7.5); assert.ok(Math.abs(game.snapshotCommon().fin - 2.5) < 0.1); assert.ok(Math.abs(steps.at(-1) - 0.025) < 0.002);
  advance(2.3); assert.equal(game.ended, false);
  advance(0.3); assert.equal(game.ended, true); assert.equal(msgs('t0', 'end').length, 1); assert.equal(game.result.reason, 'time');
});

test('wszyscy w areszcie: wynik przesądzony od razu, podsumowanie po 5 s', () => {
  const { game, P, advance } = makeGame({ thieves: 1, police: 1 });
  game._arrests.arrest(game, P('t0'), P('c0')); advance(0.1);
  assert.equal(game.ended, false); assert.ok(game.snapshotCommon().fin > 4.8);
  P('t0').state = 'alive'; // nawet kaucja w tej chwili niczego nie zmienia
  advance(4.7); assert.equal(game.ended, false);
  advance(0.4); assert.equal(game.result.reason, 'all_jailed'); assert.equal(game.result.winner, 'police');
});

// --- jubiler
function rob(ctx, id, i) {
  const { game, P } = ctx, J = game.map.jeweler, c = J.crates[i], p = P(id);
  game.teleport(p, c.x, J.levels[c.f], c.z + 1.4, 0); p.cur = 'crowbar';
  for (let k = 0; k < 3; k++) { ctx.advance(0.75); game.handle(id, { t: 'shoot', ox: p.x, oy: p.y + 1.4, oz: p.z, dx: c.x - p.x, dy: -0.25, dz: c.z - p.z }); }
  game.handle(id, { t: 'jw', a: 'take' });
}
const ends = (ctx) => ctx.evs('c0').filter((e) => e.end === 'jeweler');

test('jubiler: alarm policji gaśnie, gdy złodziej ucieknie, a następna gablota to nowy alarm', () => {
  const ctx = makeGame({ thieves: 1, police: 1 }), { game, P } = ctx, J = game.map.jeweler;
  rob(ctx, 't0', 0);
  assert.equal(game.snapshotCommon().jw.al, 1); assert.equal(ctx.evs('c0', 'heistAlert')[0].src, 'jeweler');
  ctx.advance(10); assert.equal(ends(ctx).length, 0, 'złodziej dalej jest w wieży');
  // lot z dachu z łupem to jeszcze napad, lądowanie go kończy
  game.teleport(P('t0'), J.x + 60, J.roofY - 20, J.z, 0); P('t0').glide = true; ctx.advance(4); assert.equal(game.snapshotCommon().jw.al, 1);
  P('t0').glide = false; game._jeweler.landed(game, P('t0'));
  assert.equal(game.snapshotCommon().jw.al, 0); assert.equal(ends(ctx).length, 1);
  ctx.advance(5); assert.equal(ends(ctx).length, 1, 'jedna wiadomość o końcu');
  assert.ok(game.snapshotCommon().jw.rs > 0, 'gabloty dalej czekają na uzupełnienie');
  const heists = game.stats.heists;
  rob(ctx, 't0', 1);
  assert.equal(ctx.evs('c0', 'heistAlert').length, 2); assert.equal(game.snapshotCommon().jw.al, 1); assert.equal(game.stats.heists, heists, 'to ten sam napad w statystykach');
});

test('jubiler: wyjście drzwiami też kończy alarm; drugi złodziej w wieży go podtrzymuje', () => {
  const ctx = makeGame({ thieves: 2, police: 1 }), { game, P } = ctx, J = game.map.jeweler;
  rob(ctx, 't0', 0); game.teleport(P('t1'), J.x, J.levels[1], J.z + 3, 0);
  game.teleport(P('t0'), J.door.x, null, J.door.z + 30, 0); ctx.advance(5);
  assert.equal(game.snapshotCommon().jw.al, 1);
  game.teleport(P('t1'), J.door.x, null, J.door.z + 30, 0); ctx.advance(2); assert.equal(game.snapshotCommon().jw.al, 1);
  ctx.advance(2); assert.equal(game.snapshotCommon().jw.al, 0); assert.equal(ends(ctx).length, 1);
});

test('napad na sklep: koniec napadu odwołuje dokładnie to zgłoszenie', () => {
  const ctx = makeGame({ thieves: 1, police: 1 }), { game, P } = ctx, t = game.map.targets[0];
  ctx.place('t0', t.x, t.z); P('t0').cur = 'crowbar'; game.handle('t0', { t: 'interact' });
  ctx.advance(game.cfg.heistDurationSec + 1);
  const a = ctx.evs('c0', 'heistAlert')[0], e = ctx.evs('c0', 'heistEnd')[0];
  assert.ok(a && e); assert.equal(e.end, a.src);
});

test('misje: każdy alarm dla policji ma swój koniec', () => {
  const dir = new URL('../server/systems/', import.meta.url);
  for (const f of readdirSync(dir)) {
    const s = readFileSync(new URL(f, dir), 'utf8'), src = new Set(), end = new Set();
    for (const m of s.matchAll(/kind: '(?:missionAlert|heistAlert)',( src: ([^,]+),)?/g)) { assert.ok(m[1], `${f}: alarm bez src`); src.add(m[2]); }
    for (const m of s.matchAll(/ end: (?:last \? )?('[a-z]+'(?: \+ t\.id)?|key)/g)) end.add(m[1]);
    assert.deepEqual([...src].filter((q) => !end.has(q)), [], f);
  }
});
