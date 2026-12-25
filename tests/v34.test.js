// v34: dopracowanie gry – stabilność serwera, piętra (kajdanki, przedmioty, wybuchy), helikopter bez pilota,
// powrót po rozłączeniu, liczenie zleceń, czat, szybsze wczytywanie (pamięć podręczna i kompresja).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import WebSocket from 'ws';
import { makeGame } from './helpers.js';
import { createServer } from '../server/index.js';
import { LobbyManager } from '../server/lobby.js';
import { heightAt, resolveCircle } from '../shared/map.js';
import { VEHICLE_BY_ID } from '../shared/vehicles.js';
import { dist } from '../shared/geom.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const heliOf = (team) => Object.values(VEHICLE_BY_ID).find((v) => v.kind === 'heli' && v.team === team && v.seats >= 2);

// helikopter w powietrzu z pilotem i (opcjonalnie) pasażerem
function flyingHeli(ctx, pilot, mate, alt = 40) {
  const { game, P } = ctx, p = P(pilot), def = heliOf(p.team), base = game.map.bases.police;
  p.garage.add(def.id);
  const home = p.team === 'police' ? base : game.map.thiefBases[p.homeBase];
  game.teleport(p, home.garage.zone.x, null, home.garage.zone.z, 0);
  game.handle(pilot, { t: 'spawnVehicle', id: def.id });
  const v = game.vehicles.get(p.activeVehicle);
  for (const id of [pilot, mate].filter(Boolean)) { game.teleport(P(id), v.x + 1, null, v.z, 0); game.handle(id, { t: 'enter', id: v.id }); }
  assert.equal(v.driver, pilot);
  v.y = heightAt(game.map, v.x, v.z) + alt; p.y = v.y;
  game._vehicles.syncOccupants(game, v);
  return v;
}

test('v34: za duża albo zepsuta wiadomość rozłącza tylko nadawcę, serwer działa dalej', async () => {
  const s = await createServer({ port: 0, host: '127.0.0.1' });
  try {
    const open = async () => { const w = new WebSocket(`ws://127.0.0.1:${s.port}/ws`); w.on('error', () => {}); await new Promise((r) => w.on('open', r)); return w; };
    const bad = await open(), closed = new Promise((r) => bad.on('close', r));
    bad.send('x'.repeat(40000));
    await closed;
    const ok = await open(), got = new Promise((r) => ok.on('message', (d) => r(JSON.parse(d))));
    ok.send(JSON.stringify({ t: 'create', name: 'Ala' }));
    assert.equal((await got).t, 'welcome');
    ok.terminate();
  } finally { await s.close(); }
});

test('v34: błąd w jednej rundzie nie wyłącza serwera ani tej rundy', async () => {
  const m = new LobbyManager({ tickRate: 100 }), conn = { ctx: null, send() {}, close() {} };
  const lobby = m.handle(conn, { t: 'join', code: 'TEST1', name: 'A' });
  m.handle(conn, { t: 'assign', pid: conn.ctx.pid, team: 'police' });
  m.handle(conn, { t: 'start' });
  const log = console.error; let logged = 0, ticks = 0; console.error = () => { logged++; };
  try {
    lobby.game.tick = () => { ticks++; throw new Error('test'); };
    await wait(120);
  } finally { console.error = log; m.destroy(lobby); }
  assert.ok(ticks > 3, 'pętla działa dalej'); assert.ok(logged >= 1 && logged < ticks, 'błąd zapisany, ale bez zalewania dziennika');
});

test('v34: dołączenie kodem własnego lobby nie psuje go', () => {
  const m = new LobbyManager({ autoTick: false }), out = [], conn = { ctx: null, send: (o) => out.push(o), close() {} };
  const lobby = m.handle(conn, { t: 'create', name: 'Ala' });
  m.handle(conn, { t: 'join', code: lobby.code, name: 'Ala' });
  assert.ok(m.lobbies.has(conn.ctx.code));
  assert.equal(m.lobbies.get(conn.ctx.code).players.size, 1);
});

test('v34: pliki gry – pamięć podręczna (304) i kompresja', async () => {
  const s = await createServer({ port: 0, host: '127.0.0.1' });
  const get = (path, headers = {}, method = 'GET') => new Promise((res, rej) => { http.request({ host: '127.0.0.1', port: s.port, path, headers, method }, (r) => { const b = []; r.on('data', (d) => b.push(d)); r.on('end', () => res({ status: r.statusCode, h: r.headers, body: Buffer.concat(b) })); }).on('error', rej).end(); });
  try {
    const plain = await get('/js/game.js'), gz = await get('/js/game.js', { 'accept-encoding': 'gzip' });
    assert.equal(plain.status, 200); assert.ok(plain.h.etag); assert.equal(plain.h['content-encoding'], undefined);
    assert.equal(gz.h['content-encoding'], 'gzip'); assert.ok(gz.body.length < plain.body.length / 2);
    const again = await get('/js/game.js', { 'if-none-match': plain.h.etag });
    assert.equal(again.status, 304); assert.equal(again.body.length, 0);
    assert.equal((await get('/img/menu/p-police.webp', { 'accept-encoding': 'gzip' })).h['content-encoding'], undefined, 'obrazków nie pakujemy drugi raz');
    assert.equal((await get('/nie-ma.js')).status, 404);
    assert.notEqual((await get('/shared/%2e%2e/package.json')).status, 200);
    const head = await get('/js/game.js', {}, 'HEAD'); assert.equal(head.status, 200); assert.equal(head.body.length, 0);
  } finally { await s.close(); }
});

test('v34: index.html wczytuje wszystkie moduły gry od razu (modulepreload)', () => {
  const root = new URL('../', import.meta.url), html = fs.readFileSync(new URL('client/index.html', root), 'utf8');
  const listed = new Set([...html.matchAll(/rel="modulepreload" href="([^"]+)"/g)].map((m) => m[1]));
  const map = JSON.parse(html.match(/<script type="importmap">(.*?)<\/script>/s)[1]).imports;
  const seen = new Set();
  const visit = (url) => {
    if (seen.has(url)) return; seen.add(url);
    if (!/^\/(js|shared)\//.test(url)) return;
    const src = fs.readFileSync(new URL(url.startsWith('/shared/') ? url.slice(1) : 'client' + url, root), 'utf8');
    for (const [, q] of src.matchAll(/^(?:import|export)\s[^;]*?from\s*'([^']+)'/gm)) {
      const u = map[q] || (q.startsWith('three/addons/') ? map['three/addons/'] + q.slice(13) : new URL(q, 'http://x' + url).pathname);
      visit(u);
    }
  };
  visit('/js/main.js');
  assert.deepEqual([...seen].filter((u) => !listed.has(u)), [], 'brak na liście modulepreload');
  assert.deepEqual([...listed].filter((u) => !seen.has(u) && !u.includes('three')), [], 'zbędne na liście');
});

test('v34: odświeżenie strony przez wolnego złodzieja nie kończy rundy (koledzy w areszcie)', () => {
  const ctx = makeGame({ thieves: 2, police: 1, config: { forfeitGraceSec: 30 } }), { game, P, advance } = ctx;
  game._arrests.arrest(game, P('t0'), P('c0'));
  game.setDisconnected('t1', true); advance(5);
  assert.equal(game.ended, false);
  game.setDisconnected('t1', false); advance(5); assert.equal(game.ended, false);
  game.setDisconnected('t1', true); advance(31 + game.cfg.endSlowSec);
  assert.equal(game.ended, true); assert.equal(game.result.reason, 'all_jailed');
});

test('v34: gdy pilot znika w powietrzu, stery przejmuje pasażer', () => {
  const ctx = makeGame(), { game, P, msgs, advance } = ctx, v = flyingHeli(ctx, 't0', 't1'), y = v.y;
  game.setDisconnected('t0', true);
  assert.equal(v.driver, 't1'); assert.equal(v.occupants[0], 't1'); assert.equal(P('t1').seat, 0);
  const seat = msgs('t1', 'seat').at(-1); assert.equal(seat.driver, true); assert.equal(seat.vid, v.id);
  advance(1); assert.equal(v.y, y, 'z pilotem nie opada');
  assert.equal(v.occupants.filter(Boolean).length, 1);
});

test('v34: pusty helikopter bez pilota sam opada i można do niego wsiąść', () => {
  const ctx = makeGame(), { game, P, advance } = ctx, v = flyingHeli(ctx, 't0', null);
  game._combat.applyDamage(game, P('t0'), 999, 'c0');
  assert.equal(v.driver, null);
  advance(10);
  assert.ok(Math.abs(v.y - heightAt(game.map, v.x, v.z)) < 0.01, 'stoi na ziemi');
  game.teleport(P('t1'), v.x + 1, null, v.z, 0); game.handle('t1', { t: 'enter', id: v.id });
  assert.equal(v.driver, 't1');
});

test('v34: usunięcie pojazdu w locie wysadza wszystkich', () => {
  const ctx = makeGame(), { game, P } = ctx, v = flyingHeli(ctx, 't0', 't1');
  game._vehicles.despawn(game, v.id);
  assert.equal(P('t0').vehicleId, null); assert.equal(P('t1').vehicleId, null); assert.equal(game.vehicles.has(v.id), false);
});

test('v34: sparaliżowany taserem nic nie robi (auto, sejf, przedmioty), po chwili znowu może', () => {
  const { game, P, advance } = makeGame(), p = P('t0'), base = game.map.thiefBases[0];
  game.teleport(p, base.safe.zone.x, null, base.safe.zone.z, 0); p.money = 5000; p.stunnedUntil = game.now + 3;
  game.handle('t0', { t: 'deposit', amount: 'all' }); assert.equal(game.teamBank, 0);
  game.teleport(p, base.garage.zone.x, null, base.garage.zone.z, 0);
  game.handle('t0', { t: 'spawnVehicle', id: [...p.garage][0] }); assert.equal(p.activeVehicle, null);
  advance(3.1);
  game.handle('t0', { t: 'spawnVehicle', id: [...p.garage][0] }); assert.ok(p.activeVehicle);
  const v = game.vehicles.get(p.activeVehicle); game.teleport(p, v.x + 1, null, v.z, 0);
  p.stunnedUntil = game.now + 3; game.handle('t0', { t: 'enter', id: v.id }); assert.equal(p.vehicleId, null);
  advance(3.1); game.handle('t0', { t: 'enter', id: v.id }); assert.equal(p.vehicleId, v.id);
});

test('v34: kajdanki, podnoszenie i wybuch nie działają przez piętra', () => {
  const { game, P } = makeGame(), J = game.map.jeweler, cop = P('c0'), th = P('t0');
  game.teleport(th, J.x, J.levels[2], J.z, 0); game.teleport(cop, J.x + 1, J.levels[1], J.z, 0);
  th.state = 'downed'; th.downedAt = game.now;
  game.handle('c0', { t: 'interact' }); assert.equal(th.state, 'downed');
  game.teleport(cop, J.x + 1, J.levels[2], J.z, 0);
  assert.equal(game._arrests.cuffTarget(game, cop), th);
  // przedmiot wyrzucony na 2. piętrze zostaje na 2. piętrze
  const t1 = P('t1'); game.teleport(t1, J.x, J.levels[2], J.z, 0);
  const slot = t1.inv.findIndex((e) => e && e.id === 'crowbar');
  game.handle('t1', { t: 'drop', slot }); const gi = [...game.groundItems.values()].at(-1);
  assert.equal(gi.y, J.levels[2]);
  game.teleport(t1, gi.x, J.levels[1], gi.z, 0); game.handle('t1', { t: 'pickup', id: gi.id }); assert.equal(game.groundItems.size, 1);
  game.teleport(t1, gi.x, J.levels[2], gi.z, 0); game.handle('t1', { t: 'pickup', id: gi.id }); assert.equal(game.groundItems.size, 0);
  // wybuch wysoko w powietrzu nie rani ludzi na ziemi
  const c1 = P('c1'), hp = c1.hp;
  game._vehicles.explosion(game, c1.x, c1.z, null, new Set(), c1.y + 40); assert.equal(c1.hp, hp);
  game._vehicles.explosion(game, c1.x, c1.z, null, new Set(), c1.y); assert.ok(c1.hp < hp);
});

test('v34: jeden strzał ze strzelby powala, ale nie eliminuje – dopiero następny', () => {
  const { game, P, place, clock } = makeGame(), cop = P('c0'), th = P('t0'), S = game.map.bases.police.spawn;
  place('c0', S.x, S.z); place('t0', S.x, S.z + 3); th.hp = 5; th.money = 1000;
  game._inventory.addItem(cop, 'shotgun'); cop.cur = 'shotgun';
  const fire = () => game.handle('c0', { t: 'shoot', ox: cop.x, oy: cop.y + 1.4, oz: cop.z, dx: 0, dy: -0.12, dz: 1 });
  fire(); assert.equal(th.state, 'downed'); assert.equal(game.stats.eliminations, 0); assert.equal(th.money, 1000);
  clock.t += 3; fire(); assert.equal(game.stats.eliminations, 1);
});

test('v34: Artur i paleta zostają tam, gdzie padł niosący (nie lecą z nim do bazy ani do aresztu)', () => {
  const ctx = makeGame(), { game, P, advance } = ctx, p = P('t0'), VM = game.map.volcanoMission;
  game.teleport(p, VM.owner.x, null, VM.owner.z, 0); game.handle('t0', { t: 'volcano', a: 'accept' });
  game.teleport(p, VM.artur.x, null, VM.artur.z, 0); game.handle('t0', { t: 'volcano', a: 'take' });
  assert.equal(game.volcano.mam.at, 'carried');
  game.teleport(p, VM.artur.x + 20, null, VM.artur.z, 0); advance(0.1);
  game._combat.accidentDeath(game, p, 'fall');
  assert.equal(game.volcano.mam.at, 'ground'); assert.equal(game._inventory.hasItem(p, 'artur'), false);
  assert.ok(dist(game.volcano.mam.x, game.volcano.mam.z, VM.artur.x + 20, VM.artur.z) < 2);
  const R = game.map.rotex, q = P('t1');
  game.teleport(q, R.fneg.x, R.fneg.y ?? null, R.fneg.z, 0); game.handle('t1', { t: 'rotex', a: 'accept' });
  const pal = game.rotex.pallets[0]; game.teleport(q, pal.x, pal.y, pal.z, 0); game.handle('t1', { t: 'rotex', a: 'grab', i: 0 });
  assert.equal(q.pallet, 0); game.rotex.crew.add('t0'); const at = { x: pal.x, z: pal.z }; // v37: wolny kolega w ekipie, więc dostawa trwa
  game._arrests.arrest(game, q, P('c0'));
  assert.equal(pal.at, 'ground'); assert.ok(dist(pal.x, pal.z, at.x, at.z) < 3, 'paleta nie trafia do aresztu');
});

test('v34: lądowanie samolotem liczy się załodze jako jedno zlecenie', () => {
  const { game, P } = makeGame(), M = game.mission, def = game.map.mission, p = P('t0');
  game.teleport(p, def.npc.x, null, def.npc.z, 0); game.handle('t0', { t: 'mission', a: 'start' });
  const van = game.vehicles.get(M.vanId); game.teleport(p, van.x + 1, null, van.z, 0); game.handle('t0', { t: 'enter', id: van.id });
  Object.assign(van, { x: def.drop.x, z: def.drop.z, speed: 0 }); M.s = def.length; game.handle('t0', { t: 'mission', a: 'deliver' });
  const before = p.missions, plane = game.vehicles.get(M.planeId); plane.locked = false; M.stage = 'plane';
  game.teleport(p, plane.x + 1, plane.y, plane.z, 0); game.handle('t0', { t: 'enter', id: plane.id });
  const T = def.towers[def.target]; Object.assign(plane, { x: T.x, y: T.y + 20, z: T.z });
  game.tick();
  assert.equal(M.state, 'idle'); assert.equal(p.missions, before + 1);
});

test('v34: przy pełnym placu pojazdy z garażu nie stają jeden w drugim', () => {
  const { game, P } = makeGame({ thieves: 1, police: 9 }), b = game.map.bases.police, heli = heliOf('police');
  for (let i = 0; i < 9; i++) {
    const p = P('c' + i); if (i > 6) p.garage.add(heli.id);
    game.teleport(p, b.garage.zone.x, null, b.garage.zone.z, 0); game.handle('c' + i, { t: 'spawnVehicle', id: i > 6 ? heli.id : [...p.garage][0] });
  }
  const vs = [...game.vehicles.values()].filter((v) => v.owner); assert.equal(vs.length, 9);
  for (const a of vs) { for (const c of vs) if (a !== c) assert.ok(dist(a.x, a.z, c.x, c.z) >= 3.5, 'pojazdy na sobie'); assert.equal(resolveCircle(game.map, a.x, a.z, 1.5, a.y).hit, false, 'pojazd w ścianie'); }
});

test('v34: czat – cały pokój albo tylko drużyna, z ochroną przed zalewaniem', () => {
  const m = new LobbyManager({ autoTick: false }), mk = () => { const c = { ctx: null, out: [], send: (o) => c.out.push(o), close() {} }; return c; };
  const a = mk(), b = mk(), c = mk(), chats = (x) => x.out.filter((o) => o.t === 'chat').map((o) => o.text);
  const lobby = m.handle(a, { t: 'create', name: 'A' }); for (const x of [b, c]) m.handle(x, { t: 'join', code: lobby.code, name: 'B' });
  [[a, 'police'], [b, 'thieves'], [c, 'thieves']].forEach(([x, team]) => m.handle(a, { t: 'assign', pid: x.ctx.pid, team }));
  m.handle(a, { t: 'chat', text: 'hej' }); assert.deepEqual([a, b, c].map(chats), [['hej'], ['hej'], ['hej']]);
  m.handle(a, { t: 'start' });
  m.handle(b, { t: 'chat', text: 'napad', team: true }); assert.deepEqual([a, b, c].map(chats), [['hej'], ['hej', 'napad'], ['hej', 'napad']]);
  for (let i = 0; i < 50; i++) m.handle(c, { t: 'chat', text: 'spam' + i });
  assert.ok(chats(a).length < 10);
  m.destroy(lobby);
});

test('v34: powrót do trwającej rundy ma ten sam numer gry (klient nie buduje świata od nowa)', () => {
  const m = new LobbyManager({ autoTick: false }), mk = () => { const c = { ctx: null, out: [], send: (o) => c.out.push(o), close() {} }; return c; }, a = mk(), b = mk();
  const lobby = m.handle(a, { t: 'join', code: 'TEST1', name: 'A' }); m.handle(a, { t: 'assign', pid: a.ctx.pid, team: 'thieves' }); m.handle(a, { t: 'start' });
  const first = a.out.find((o) => o.t === 'gameStart').setup.gid, token = a.out.find((o) => o.t === 'welcome').token;
  m.disconnect(a); m.handle(b, { t: 'resume', token });
  assert.ok(first); assert.equal(b.out.find((o) => o.t === 'gameStart').setup.gid, first);
  m.destroy(lobby);
});
