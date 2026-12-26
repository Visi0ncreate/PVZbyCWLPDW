// v86: zmieniony klient nie dostaje niczego, czego nie ma uczciwy gracz, a śmieciowe wiadomości nie wyłączają serwera.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import WebSocket from 'ws';
import { makeGame } from './helpers.js';
import { createServer } from '../server/index.js';
import { LobbyManager } from '../server/lobby.js';
import { ConnLimiter, LIMITS, Tries, cleanMsg, cleanText, clientIp } from '../server/guard.js';
import { throughWall } from '../server/systems/moveGuard.js';
import { VEHICLE_BY_ID } from '../shared/vehicles.js';
import { wrapAngle } from '../shared/geom.js';
import { heightAt } from '../shared/map.js';
import { protocol } from './v86.helper.js';

const st = (ctx, id, x, z, o = {}) => { const p = ctx.P(id); ctx.game.handle(id, { t: 'st', seq: p.tpSeq, x, y: p.y, z, yaw: 0, speed: 5, ...o }); };
// otwarty, płaski kawałek mapy bez murów
function open(M, len = 260) {
  for (let x = -900; x < 900; x += 40) for (let z = -900; z < 900; z += 40) if (!throughWall(M, x, z, 0, x + len, z, 0) && heightAt(M, x, z) > 0.5 && [...Array(14)].every((_, i) => Math.abs(heightAt(M, x + i * len / 13, z) - heightAt(M, x, z)) < 1.5)) return { x, z };
  throw new Error('brak wolnego miejsca');
}
const seat = (ctx, id, def, x, z) => {
  const p = ctx.place(id, x, z), v = { id: 'vx', def, x, y: p.y, z, yaw: Math.PI / 2, speed: 0, hp: 1e6, tires: [1, 1, 1, 1], occupants: [id, null, null, null], driver: id, ownerId: id, team: p.team };
  ctx.game.vehicles.set('vx', v); p.vehicleId = 'vx'; p.seat = 0; return v;
};

test('przyspieszony bieg: 200 wiadomości na sekundę nie daje więcej metrów niż zwykły sprint', () => {
  const ctx = makeGame(), o = open(ctx.game.map), p = ctx.place('t0', o.x, o.z);
  for (let i = 0; i < 1000; i++) { ctx.clock.t += 0.005; st(ctx, 't0', p.x + 1.5, p.z); }
  assert.ok(p.x - o.x < 5 * 9.5 + 9, `${(p.x - o.x).toFixed(0)} m w 5 s`);
  assert.ok(p.tpSeq > 5, 'serwer cofa');
});
test('przyspieszone auto i skok w bok: limit prędkości modelu', () => {
  const ctx = makeGame(), o = open(ctx.game.map); seat(ctx, 't0', 't_rusty', o.x, o.z); const p = ctx.P('t0');
  for (let i = 0; i < 400; i++) { ctx.clock.t += 0.005; st(ctx, 't0', p.x + 4, p.z, { speed: 30 }); }
  assert.ok(p.x - o.x < 2 * 45 + 25, `${(p.x - o.x).toFixed(0)} m w 2 s`);
});
test('przechodzenie przez ściany: krok przez mur jest cofany, także z udawaną wysokością', () => {
  const ctx = makeGame(), M = ctx.game.map, c = M.colliders.find((c) => c.h > 6 && !c.tree && !c.floating && c.y0 < 30 && c.maxX - c.minX > 0.3 && c.maxX - c.minX < 4 && c.maxZ - c.minZ > 2);
  assert.ok(c, 'jest cienki mur'); const z = (c.minZ + c.maxZ) / 2;
  for (const y of [0, 500, -500]) {
    const p = ctx.place('t0', c.minX - 0.6, z); p.y = c.y0; const seq = p.tpSeq; p.moveBank = undefined; p.moveAt = undefined; ctx.clock.t += 1;
    st(ctx, 't0', c.maxX + 0.6, z, { y: c.y0 + y }); assert.ok(p.tpSeq > seq && p.x < c.minX, `y ${y}`);
  }
});
test('latanie bez lotni: „spadanie” nie utrzymuje w powietrzu', () => {
  const ctx = makeGame(), o = open(ctx.game.map), p = ctx.place('t0', o.x, o.z), y0 = p.y; let top = 0;
  for (let i = 0; i < 200; i++) { ctx.clock.t += 0.05; st(ctx, 't0', p.x + 0.2, p.z, { y: p.y + 0.5, fl: 1 }); top = Math.max(top, p.y - y0); }
  assert.ok(top < 2.5, `wzbił się ${top.toFixed(1)} m`); assert.ok(p.y - y0 < 2.5);
});
test('stojące auto nie rozjeżdża „na 200 km/h”, a jadące normalnie tak', () => {
  for (const [v, hurt] of [[0, false], [25, true]]) {
    const ctx = makeGame(), o = open(ctx.game.map); seat(ctx, 't0', 't_wicher', o.x, o.z); const p = ctx.P('t0');
    for (let i = 0; i < 20; i++) { ctx.clock.t += 0.05; st(ctx, 't0', p.x + v * 0.05, p.z, { speed: 60 }); }
    ctx.game.players.get('c0').protectedUntil = 0; const c = ctx.place('c0', p.x + 2, p.z), hp = c.hp;
    ctx.game.handle('t0', { t: 'ram', kind: 'p', id: 'c0', impact: 60 });
    assert.equal(hp - c.hp > 40 || c.state !== 'alive', hurt, `v=${v}: −${hp - c.hp}`);
  }
});
test('dziennik uderzeń nie rośnie od zmyślonych celów', () => {
  const ctx = makeGame(), o = open(ctx.game.map); seat(ctx, 't0', 't_wicher', o.x, o.z); ctx.P('t0').speed = 20; ctx.game.vehicles.get('vx').speed = 20;
  for (let i = 0; i < 500; i++) ctx.game.handle('t0', { t: 'ram', kind: 'x' + i, id: 'y' + i, impact: 30 });
  assert.ok((ctx.P('t0').lastRam?.size || 0) < 5);
});

test('daleki rywal nie trafia do przeglądarki, ale lista graczy wie, że gra; swój jest zawsze', () => {
  const ctx = makeGame(), { game } = ctx; ctx.place('t0', 0, 0); ctx.place('t1', 1200, 0); ctx.place('c0', 1100, 0); ctx.place('c1', 300, 0);
  const s = game.snapshotFor(ctx.P('t0'), game.snapshotCommon()), ids = s.p.map((q) => q.id).sort();
  assert.deepEqual(ids, ['c1', 't0', 't1']); assert.deepEqual(s.far, [['c0', 'alive']]);
  ctx.P('t1').spottedUntil = 1e9; ctx.place('c0', -900, 0);
  const pol = game.snapshotFor(ctx.P('c0'), game.snapshotCommon()); const sp = pol.p.find((q) => q.id === 't1');
  assert.ok(!sp || sp.sp, 'dalekiego złodzieja policja dostaje tylko w reflektorze');
});

test('śmieciowe liczby: nieskończoność i ogromny kąt nie zawieszają serwera', () => {
  for (const a of [1e300, -1e300, Infinity, NaN, 1e6]) assert.ok(Math.abs(wrapAngle(a)) <= Math.PI + 1e-9);
  assert.equal(cleanMsg({ t: 'st', x: Infinity }), null); assert.equal(cleanMsg({ t: 'st', yaw: 1e300 }), null); assert.equal(cleanMsg([]), null); assert.equal(cleanMsg({ t: 5 }), null);
  const m = cleanMsg({ t: 'st', yaw: 5000, lean: 'x', roll: 99 }); assert.ok(Math.abs(m.yaw) <= Math.PI && m.lean === 0 && m.roll <= Math.PI);
  assert.equal(cleanText('Ola\u202eabc\u0007\u200b'), 'Olaabc'); assert.equal(cleanText('Żółć 🚓'), 'Żółć 🚓');
});
test('losowe śmieci w każdej wiadomości gry: serwer liczy dalej, a stan zostaje zdrowy', () => {
  const ctx = makeGame(), { game } = ctx, types = protocol.types(); assert.ok(types.length > 40, `${types.length} rodzajów`);
  let s = 5; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const vals = [null, true, -1, 0, 1e9, 1e300, Infinity, NaN, '', 'x', '__proto__', 'constructor', [], {}, [1e9], { x: 1 }, 'a'.repeat(3000)], keys = protocol.keys();
  const errs = new Set();
  for (let i = 0; i < 30000; i++) {
    const m = { t: types[Math.floor(r() * types.length)] }; for (let k = 0; k < 5; k++) m[keys[Math.floor(r() * keys.length)]] = vals[Math.floor(r() * vals.length)];
    if (m.t === 'st') m.seq = ctx.P('t0').tpSeq;
    const id = ['t0', 'c0'][i % 2]; try { game.handle(id, m); } catch (e) { errs.add(`${m.t}: ${e.message}`); }
    if (i % 100 === 0) { ctx.clock.t += 0.05; game.tick(); JSON.stringify(game.snapshotFor(ctx.P(id), game.snapshotCommon())); }
  }
  assert.deepEqual([...errs], [], 'wyjątki');
  for (const p of game.players.values()) for (const k of ['x', 'y', 'z', 'yaw', 'hp', 'money', 'speed']) assert.ok(Number.isFinite(p[k]), `${p.id}.${k} = ${p[k]}`);
});

test('limity: uczciwy zapas przechodzi, zalew nie; zgadywanie kodów się kończy', () => {
  const L = new ConnLimiter(0); let ok = 0; for (let i = 0; i < 600; i++) ok += L.allow(1); assert.equal(ok, 600, 'zaległe wiadomości po zerwanym łączu');
  for (let i = 0; i < LIMITS.floodDrops + 400; i++) L.allow(1); assert.ok(L.flooding);
  let joins = 0; for (let i = 0; i < 100; i++) joins += L.allowType('join', 1); assert.equal(joins, 10); assert.ok(L.allowType('constructor', 1) && L.allowType('st', 1));
  const T = new Tries(); for (let i = 0; i < 31; i++) T.fail('1.1.1.1', 0); assert.ok(T.blocked('1.1.1.1', 0) && !T.blocked('2.2.2.2', 0) && !T.blocked(null, 0) && !T.blocked('1.1.1.1', 10000));
});
test('adres gracza za pośrednikiem i bez niego', () => {
  const ip = (remoteAddress, f) => clientIp({ socket: { remoteAddress }, headers: f ? { 'x-forwarded-for': f } : {} });
  assert.equal(ip('10.0.0.3', '83.1.2.3, 10.0.0.1'), '83.1.2.3'); assert.equal(ip('83.9.9.9', '1.1.1.1'), '83.9.9.9', 'nagłówka od gracza nie słuchamy');
  assert.equal(ip('::ffff:192.168.1.5'), null); assert.equal(ip('10.0.0.3', '<script>'), null);
});
test('jeden adres nie zapełni serwera grami', () => {
  const m = new LobbyManager({ autoTick: false }); let err = 0;
  for (let i = 0; i < LIMITS.lobbiesPerIp + 5; i++) m.handle({ ip: '9.9.9.9', send: (o) => { if (o.t === 'error') err++; } }, { t: 'create', name: 'A' + i });
  assert.equal(m.lobbies.size, LIMITS.lobbiesPerIp); assert.equal(err, 5); for (const l of [...m.lobbies.values()]) m.destroy(l);
});

test('serwer na żywo: zalew i śmieci od jednego połączenia nie psują gry innym', async () => {
  const S = await createServer({ port: 0, host: '127.0.0.1' }), url = `ws://127.0.0.1:${S.port}/ws`;
  const conn = () => new Promise((r) => { const w = new WebSocket(url); w.on('error', () => {}); w.got = []; w.on('message', (d) => w.got.push(JSON.parse(d))); w.on('open', () => r(w)); });
  const until = async (f) => { for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 30)); return f(); };
  try {
    const bad = await conn(), good = await conn(); let closed = false; bad.on('close', () => { closed = true; });
    for (const s of ['{', '[]', 'null', '5', '{"t":{}}', '{"t":"join","code":{"a":1}}', '{"t":"create","name":1e999}', '{"t":"__proto__"}']) bad.send(s);
    for (let i = 0; i < 9000; i++) bad.send('{"t":"ping"}');
    good.send(JSON.stringify({ t: 'create', name: 'Ola' }));
    assert.ok(await until(() => good.got.some((m) => m.t === 'lobby' || m.t === "welcome")), 'uczciwy gracz zakłada lobby');
    assert.ok(await until(() => closed), 'zalewający jest rozłączany');
    const req = (method, path = '/') => new Promise((r) => { const q = http.request({ port: S.port, host: '127.0.0.1', method, path }, (a) => { a.resume(); r(a); }); q.end(); });
    const page = await req('GET'); assert.equal(page.statusCode, 200); assert.equal(page.headers['x-content-type-options'], 'nosniff'); assert.match(page.headers['content-security-policy'], /frame-ancestors/);
    assert.equal((await req('POST')).statusCode, 405); assert.equal((await req('GET', '/../server/lobby.js')).statusCode, 404); good.close();
  } finally { await S.close(); }
});
