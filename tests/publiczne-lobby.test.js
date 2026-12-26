// Publiczne lobby: lista w menu, samodzielny wybór strony, wyrzucanie i czat głosowy bez ujawniania adresów IP.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LobbyManager } from '../server/lobby.js';
import { setup, allowed } from '../server/voice.js';
import { CONFIG } from '../shared/config.js';

const conn = (ip = null) => { const c = { ctx: null, ip, out: [], send: (m) => c.out.push(m), close() {}, last: (t) => c.out.filter((m) => m.t === t).at(-1) }; return c; };
const list = (m) => { const c = conn(); m.handle(c, { t: 'list' }); return c.last('list').lobbies; };
function room(n, pub = true, ip = () => null) {
  const m = new LobbyManager({ autoTick: false }), cs = Array.from({ length: n }, (_, i) => conn(ip(i)));
  m.handle(cs[0], { t: 'create', name: 'Host', pub });
  const code = cs[0].ctx.code;
  for (const c of cs.slice(1)) m.handle(c, { t: 'join', code, name: 'Gość' });
  return { m, cs, code, lobby: m.lobbies.get(code), me: (i) => m.lobbies.get(code).players.get(cs[i].ctx.pid) };
}

test('publiczne lobby: na liście są tylko publiczne, bez prywatnych i testowych', () => {
  const { m, code } = room(2);
  m.handle(conn(), { t: 'create', name: 'Prywatny' });
  m.handle(conn(), { t: 'create', name: 'Dziwny', pub: 'tak' });
  m.handle(conn(), { t: 'join', code: 'TEST1', name: 'Test', pub: true });
  const l = list(m);
  assert.equal(l.length, 1);
  assert.deepEqual([l[0].code, l[0].host, l[0].n, l[0].max, l[0].open, l[0].on], [code, 'Host', 2, CONFIG.maxPlayers, true, false]);
});

test('publiczne lobby: pełne i grające są na końcu i nie da się do nich wejść, puste znika', () => {
  const { m, cs, code, lobby } = room(3);
  const other = conn(); m.handle(other, { t: 'create', name: 'Drugi', pub: true });
  assert.equal(list(m)[0].code, code, 'najpierw to, w którym jest więcej osób');
  m.handle(cs[0], { t: 'start' });
  assert.equal(lobby.state, 'game', 'start bez ręcznego przypisywania');
  assert.deepEqual(list(m).map((l) => [l.code, l.open, l.on]), [[other.ctx.code, true, false], [code, false, true]]);
  const late = conn(); m.handle(late, { t: 'join', code, name: 'Spóźniony' });
  assert.equal(late.ctx, null);
  m.handle(other, { t: 'leave' });
  assert.equal(list(m).length, 1);
  m.destroy(lobby);
  const full = room(CONFIG.maxPlayers);
  assert.equal(list(full.m)[0].open, false);
});

test('publiczne lobby: gracze trafiają po równo do drużyn i ekip', () => {
  const { m, cs, lobby } = room(5), count = (k, v) => [...lobby.players.values()].filter((p) => p[k] === v).length;
  assert.deepEqual([count('team', 'thieves'), count('team', 'police')], [3, 2]);
  m.handle(cs[0], { t: 'settings', settings: { mode: 'crews', crews: 3 } });
  assert.deepEqual([0, 1, 2].map((i) => count('crew', i)), [2, 2, 1]);
  m.handle(cs[0], { t: 'settings', settings: { crews: 2 } });
  assert.equal(count('crew', null), 0);
  assert.equal(m.validate(lobby).length, 0);
});

test('publiczne lobby: gracz sam zmienia tylko swoją stronę i nie może się wypisać; w prywatnym decyduje host', () => {
  const { m, cs, me } = room(3), other = { thieves: 'police', police: 'thieves' }, was = me(1).team, was2 = me(2).team;
  m.handle(cs[1], { t: 'assign', pid: me(1).id, team: other[was] });
  assert.equal(me(1).team, other[was]);
  m.handle(cs[1], { t: 'assign', pid: me(1).id, team: null });
  assert.equal(me(1).team, other[was]);
  m.handle(cs[1], { t: 'assign', pid: me(2).id, team: other[was2] });
  assert.equal(me(2).team, was2);
  const p = room(2, false);
  assert.equal(p.me(1).team, null);
  p.m.handle(p.cs[1], { t: 'assign', pid: p.me(1).id, team: 'police' });
  assert.equal(p.me(1).team, null);
});

test('publiczne lobby: wyrzucony nie wraca, także po odświeżeniu strony', () => {
  const { m, cs, code, lobby, me } = room(3, true, (i) => `1.1.1.${i}`);
  m.handle(cs[0], { t: 'kick', pid: me(1).id });
  for (const c of [cs[1], conn('1.1.1.1')]) { m.handle(c, { t: 'join', code, name: 'Znowu' }); assert.equal(c.ctx, null); }
  assert.equal(lobby.players.size, 2);
  m.handle(conn('1.1.1.9'), { t: 'join', code, name: 'Nowy' });
  assert.equal(lobby.players.size, 3);
});

test('publiczne lobby: bez TURN głos jest wyłączony, w prywatnym działa', () => {
  const old = process.env.TURN_URL; delete process.env.TURN_URL;
  try {
    const { m, cs, me } = room(2);
    m.handle(cs[1], { t: 'voice', sid: 'sid-0001' });
    assert.equal(me(1).voice ?? null, null);
    assert.equal(cs[0].last('lobby').mute, true);
    assert.deepEqual(cs[0].last('welcome').ice, []);
    const p = room(2, false);
    p.m.handle(p.cs[1], { t: 'voice', sid: 'sid-0001' });
    assert.equal(p.me(1).voice, 'sid-0001');
    assert.equal(p.cs[0].last('lobby').mute, false);
  } finally { if (old != null) process.env.TURN_URL = old; }
});

test('publiczne lobby: z TURN głos idzie tylko przez pośrednika, a serwer wycina prawdziwe adresy', () => {
  const env = { TURN_URL: 'turn:a:3478' };
  assert.ok(allowed({ pub: true }, env));
  assert.deepEqual(setup({ pub: true }, env), { ice: [{ urls: ['turn:a:3478'], username: '', credential: '' }], relay: 1 });
  const old = process.env.TURN_URL; process.env.TURN_URL = env.TURN_URL;
  try {
    const { m, cs, me } = room(2);
    cs.forEach((c, i) => m.handle(c, { t: 'voice', sid: `sid-000${i}` }));
    const to = { t: 'rtc', to: me(1).id, sid: 'sid-0001', n: 1 }, relay = 'candidate:1 1 udp 1 9.9.9.9 5000 typ relay raddr 8.8.8.8 rport 1234';
    const rtc = () => cs[1].out.filter((x) => x.t === 'rtc');
    m.handle(cs[0], { ...to, c: { candidate: 'candidate:1 1 udp 1 8.8.8.8 5000 typ srflx raddr 10.0.0.1 rport 1' } });
    m.handle(cs[0], { ...to, c: { candidate: 'candidate:1 1 udp 1 10.0.0.1 5000 typ host' } });
    assert.equal(rtc().length, 0);
    m.handle(cs[0], { ...to, c: { candidate: relay } });
    m.handle(cs[0], { ...to, d: { type: 'offer', sdp: `v=0\r\na=candidate:1 1 udp 1 8.8.8.8 5 typ host\r\na=${relay}\r\n` } });
    assert.equal(rtc().length, 2);
    assert.match(JSON.stringify(rtc()), /9\.9\.9\.9/);
    assert.doesNotMatch(JSON.stringify(rtc()), /8\.8\.8\.8/);
    assert.ok(rtc()[1].d.sdp.endsWith('\r\n'));
  } finally { if (old == null) delete process.env.TURN_URL; else process.env.TURN_URL = old; }
});
