// Czat głosowy: zasady słyszalności i przekazywanie połączeń przez serwer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nearGain, teamHears, VOICE_RANGE } from '../shared/voice.js';
import { LobbyManager } from '../server/lobby.js';
import { iceServers } from '../server/voice.js';

const conn = () => { const c = { ctx: null, out: [], send: (m) => c.out.push(m), close() {}, last: (t) => c.out.filter((m) => m.t === t).at(-1), clear: () => { c.out.length = 0; } }; return c; };
function room(n) {
  const m = new LobbyManager({ autoTick: false }), cs = Array.from({ length: n }, conn);
  m.handle(cs[0], { t: 'create', name: 'A' });
  const code = cs[0].ctx.code;
  for (const c of cs.slice(1)) m.handle(c, { t: 'join', code, name: 'B' });
  cs.forEach((c, i) => m.handle(c, { t: 'voice', sid: `sid-000${i}` }));
  return { m, cs, lobby: m.lobbies.get(code), id: (i) => cs[i].ctx.pid };
}

test('głos: „W pobliżu” cichnie z odległością i milknie za granicą zasięgu', () => {
  assert.equal(nearGain(0), 1); assert.equal(nearGain(VOICE_RANGE), 0); assert.equal(nearGain(Infinity), 0); assert.equal(nearGain(NaN), 0);
  for (let d = 0; d < VOICE_RANGE; d++) assert.ok(nearGain(d) >= nearGain(d + 1));
});

test('głos: drużyna słyszy tylko swoich, w trybie ekip liczy się ekipa', () => {
  assert.ok(teamHears({ team: 'police' }, { team: 'police' }, 'classic'));
  assert.ok(!teamHears({ team: 'police' }, { team: 'thieves' }, 'classic'));
  assert.ok(!teamHears({ team: 'police' }, { team: null }, 'classic'));
  assert.ok(teamHears({ team: null }, { team: 'thieves' }, 'classic'));
  assert.ok(!teamHears({ crew: 0, team: 'thieves' }, { crew: 1, team: 'thieves' }, 'crews'));
  assert.ok(teamHears({ crew: 0 }, { crew: 0 }, 'crews'));
});

test('głos: lista graczy z włączonym czatem trafia do wszystkich i znika po wyłączeniu', () => {
  const { m, cs, id } = room(2);
  assert.equal(cs[0].last('lobby').players.find((p) => p.id === id(1)).vc, 'sid-0001');
  m.handle(cs[1], { t: 'voice', sid: null });
  assert.equal(cs[0].last('lobby').players.find((p) => p.id === id(1)).vc, undefined);
  m.handle(cs[1], { t: 'voice', sid: '<x>' });
  assert.equal(cs[0].last('lobby').players.find((p) => p.id === id(1)).vc, undefined);
});

test('głos: opis połączenia dostaje tylko adresat, błędne i nieaktualne przepadają', () => {
  const { m, cs, id } = room(3), offer = { type: 'offer', sdp: 'v=0' };
  cs.forEach((c) => c.clear());
  m.handle(cs[0], { t: 'rtc', to: id(1), sid: 'sid-0001', n: 1, d: offer });
  assert.deepEqual(cs[1].out, [{ t: 'rtc', from: id(0), sid: 'sid-0000', n: 1, d: offer }]);
  assert.equal(cs[2].out.length, 0);
  cs[1].clear();
  m.handle(cs[0], { t: 'rtc', to: id(1), sid: 'sid-stary', n: 1, d: offer }); // odświeżona strona
  m.handle(cs[0], { t: 'rtc', to: id(1), sid: 'sid-0001', n: 1, d: { type: 'offer', sdp: 'x'.repeat(15000) } });
  m.handle(cs[0], { t: 'rtc', to: id(1), sid: 'sid-0001', n: 1, d: { type: 'inne', sdp: 'x' } });
  m.handle(cs[0], { t: 'rtc', to: 'nikt', sid: 'sid-0001', n: 1, d: offer });
  assert.equal(cs[1].out.length, 0);
});

test('głos: przeciwnik nie dowiaduje się o rozmowie drużyny, a „W pobliżu” widzi', () => {
  const { m, cs, lobby, id } = room(3);
  ['police', 'police', 'thieves'].forEach((t, i) => { lobby.players.get(id(i)).team = t; });
  m.handle(cs[0], { t: 'vt', ch: 'team', sp: 1 });
  assert.deepEqual(cs[1].last('vt'), { t: 'vt', from: id(0), ch: 'team', sp: 1 });
  assert.deepEqual(cs[2].last('vt'), { t: 'vt', from: id(0), ch: null, sp: 0 });
  m.handle(cs[0], { t: 'vt', ch: 'near', sp: 1 });
  assert.equal(cs[2].last('vt').ch, 'near');
});

test('głos: serwer pośredniczący (TURN) włącza się zmiennymi środowiska', () => {
  assert.equal(iceServers({}).length, 1);
  assert.deepEqual(iceServers({ TURN_URL: 'turn:a:3478, turns:a:443', TURN_USER: 'u', TURN_PASS: 'p' })[1], { urls: ['turn:a:3478', 'turns:a:443'], username: 'u', credential: 'p' });
});
