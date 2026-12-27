// Głos w publicznych lobby: idzie przez serwer (bez adresów IP) i trafia tylko do tych, którzy mają go słyszeć.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { LobbyManager } from '../server/lobby.js';
import { createServer } from '../server/index.js';
import { Framer, schedule } from '../client/js/voiceRelay.js';
import { VOICE_RANGE } from '../shared/voice.js';

const conn = () => { const c = { ctx: null, out: [], bin: [], send: (m) => c.out.push(m), sendBin: (b) => c.bin.push(b), close() {}, last: (t) => c.out.filter((m) => m.t === t).at(-1) }; return c; };
function room(n, pub = true) {
  const m = new LobbyManager({ autoTick: false }), cs = Array.from({ length: n }, conn);
  m.handle(cs[0], { t: 'create', name: 'Host', pub });
  for (const c of cs.slice(1)) m.handle(c, { t: 'join', code: cs[0].ctx.code, name: 'Gość' });
  cs.forEach((c, i) => m.handle(c, { t: 'voice', sid: `sid-000${i}` }));
  const lobby = m.lobbies.get(cs[0].ctx.code);
  const say = (i, ch, data = Buffer.from([1, 2, 3])) => { cs.forEach((c) => { c.bin.length = 0; }); m.handle(cs[i], { t: 'vt', ch, sp: 1 }); m.audio(cs[i], data); return cs.map((c) => c.bin.length); };
  return { m, cs, lobby, say, id: (i) => cs[i].ctx.pid };
}

test('głos publiczny: drużyna słyszy swoich, przeciwnik nie dostaje dźwięku', () => {
  const { cs, lobby, say, id } = room(4); // po równo: złodziej, policjant, złodziej, policjant
  assert.deepEqual([0, 1, 2, 3].map((i) => lobby.players.get(id(i)).team), ['thieves', 'police', 'thieves', 'police']);
  assert.deepEqual(say(0, 'team'), [0, 0, 1, 0]);
  assert.equal(cs[2].bin[0].subarray(0, 8).toString('latin1'), id(0));
  assert.deepEqual([...cs[2].bin[0].subarray(8)], [1, 2, 3]);
  assert.deepEqual(say(1, 'near'), [1, 0, 1, 1], 'w lobby „W pobliżu” słyszą wszyscy');
});

test('głos publiczny: w rundzie „W pobliżu” sięga 50 m', () => {
  const { m, cs, lobby, say, id } = room(4);
  m.handle(cs[0], { t: 'start' });
  const at = (i, x) => Object.assign(lobby.game.players.get(id(i)), { x, y: 0, z: 0 });
  at(0, 0); at(1, VOICE_RANGE - 1); at(2, VOICE_RANGE + 1); at(3, 5);
  assert.deepEqual(say(0, 'near'), [0, 1, 0, 1]);
  assert.deepEqual(say(0, 'team'), [0, 0, 1, 0], 'drużyna z każdej odległości');
  m.destroy(lobby);
});

test('głos publiczny: bez kanału, z wyłączonym czatem, za duże paczki i prywatne lobby – nic nie wychodzi', () => {
  const { m, cs, say } = room(3);
  assert.deepEqual(say(0, null), [0, 0, 0]);
  assert.deepEqual(say(0, 'near', Buffer.alloc(601)), [0, 0, 0]);
  assert.deepEqual(say(0, 'near', Buffer.alloc(0)), [0, 0, 0]);
  m.handle(cs[1], { t: 'voice', sid: null });
  assert.deepEqual(say(0, 'near'), [0, 0, 1]);
  assert.deepEqual(say(1, 'near'), [0, 0, 0]);
  assert.deepEqual(room(2, false).say(0, 'near'), [0, 0]);
  m.audio(conn(), Buffer.from([1])); // spoza lobby
});

test('głos publiczny: gracze nie dostają od siebie żadnych adresów połączeń, w prywatnym tak', () => {
  for (const pub of [true, false]) {
    const { m, cs, id } = room(2, pub), to = { t: 'rtc', to: id(1), sid: 'sid-0001', n: 1 };
    m.handle(cs[0], { ...to, d: { type: 'offer', sdp: 'v=0' } });
    m.handle(cs[0], { ...to, c: { candidate: 'candidate:1 1 udp 1 8.8.8.8 5000 typ srflx' } });
    assert.equal(cs[1].out.filter((x) => x.t === 'rtc').length, pub ? 0 : 2);
    const w = cs[1].last('welcome');
    assert.equal(!!w.relay, pub); assert.equal(w.ice.length > 0, !pub);
  }
});

test('głos publiczny: paczka przechodzi przez prawdziwy WebSocket', async () => {
  const srv = await createServer({ port: 0, host: '127.0.0.1' });
  try {
    const open = (first) => new Promise((ok) => {
      const ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws`), c = { ws, code: null, bin: null };
      c.got = new Promise((r) => ws.on('message', (d, bin) => { if (bin) return r(d); const m = JSON.parse(d); if (m.t === 'welcome') { c.code = m.code; c.pid = m.pid; ws.send(JSON.stringify({ t: 'voice', sid: 'sid-0000' })); } if (m.t === 'lobby' && m.players.find((p) => p.id === c.pid)?.vc) ok(c); }));
      ws.on('open', () => ws.send(JSON.stringify(first)));
    });
    const a = await open({ t: 'create', name: 'A', pub: true }), b = await open({ t: 'join', code: a.code, name: 'B' });
    a.ws.send(JSON.stringify({ t: 'vt', ch: 'near', sp: 1 })); a.ws.send(Buffer.from([7, 8, 9]));
    const d = await b.got;
    assert.equal(d.subarray(0, 8).toString('latin1'), a.pid); assert.deepEqual([...d.subarray(8)], [7, 8, 9]);
  } finally { await srv.close(); }
});

test('głos publiczny: mikrofon o dowolnej częstotliwości daje równe paczki bez trzasków', () => {
  for (const rate of [48000, 44100, 16000, 96000]) {
    const out = [], f = new Framer(rate, (b) => out.push(...b)), sec = 2, hz = 200;
    for (let i = 0; i < rate * sec; i += 1024) f.push(Float32Array.from({ length: 1024 }, (_, k) => Math.sin(((i + k) / rate) * 2 * Math.PI * hz)));
    assert.ok(Math.abs(out.length - 48000 * sec) <= 5760, `${rate}: ${out.length}`);
    let worst = 0; out.forEach((v, i) => { worst = Math.max(worst, Math.abs(v - Math.sin((i / 48000) * 2 * Math.PI * hz))); });
    assert.ok(worst < 0.01, `${rate}: błąd ${worst}`);
  }
});

test('głos publiczny: odtwarzanie po kolei, z zapasem po ciszy i bez narastającego opóźnienia', () => {
  assert.ok(schedule(0, 10) > 10);
  assert.equal(schedule(10.1, 10), 10.1);
  assert.equal(schedule(10.6, 10), null);
});
