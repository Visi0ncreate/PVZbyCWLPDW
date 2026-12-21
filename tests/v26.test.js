// v26: sekretne kody TEST1 / TEST2 – lobby testowe do gry solo (TEST2: 1 mln $ na start).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LobbyManager } from '../server/lobby.js';
import { makeGame } from './helpers.js';

function conn() {
  const msgs = [];
  return { ctx: null, msgs, send: (m) => msgs.push(m), close() {}, last: (t) => [...msgs].reverse().find((m) => m.t === t) };
}

for (const [code, money] of [['TEST1', 0], ['test2', 1_000_000]]) {
  test(`kod ${code}: własne lobby, start solo w dowolnej drużynie, kasa ${money}`, () => {
    for (const team of ['police', 'thieves']) {
      const lm = new LobbyManager({ autoTick: false });
      const c = conn();
      lm.handle(c, { t: 'join', code, name: 'Tester' });
      const w = c.last('welcome');
      assert.ok(w, 'powinno wpuścić do lobby');
      assert.notEqual(w.code, code.toUpperCase());
      const lobby = lm.lobbies.get(w.code);
      assert.equal(lobby.hostId, w.pid);
      assert.ok(c.last('lobby').test);
      assert.ok(c.last('lobby').errors.length > 0); // jeszcze bez drużyny
      lm.handle(c, { t: 'assign', pid: w.pid, team });
      assert.deepEqual(c.last('lobby').errors, []);
      lm.handle(c, { t: 'start' });
      assert.equal(lobby.state, 'game');
      const p = lobby.game.players.get(w.pid);
      assert.equal(p.money, money);
      // brak drugiej drużyny nie kończy rundy walkowerem
      lobby.game.tick();
      assert.equal(lobby.game.ended, false);
      lm.destroy(lobby);
    }
  });
}

test('zwykłe lobby nadal wymaga obu drużyn, a TEST1 od drugiej osoby tworzy osobne lobby', () => {
  const lm = new LobbyManager({ autoTick: false });
  const a = conn(), b = conn();
  lm.handle(a, { t: 'create', name: 'A' });
  const wa = a.last('welcome');
  lm.handle(a, { t: 'assign', pid: wa.pid, team: 'police' });
  assert.ok(a.last('lobby').errors.length > 0);
  assert.ok(!a.last('lobby').test);
  lm.handle(b, { t: 'join', code: 'TEST1', name: 'B' });
  assert.notEqual(b.last('welcome').code, wa.code);
  for (const l of [...lm.lobbies.values()]) lm.destroy(l);
});

test('gra testowa: solo policjant/złodziej bez walkowera, koniec rundy po czasie działa', () => {
  for (const [thieves, police] of [[0, 1], [1, 0]]) {
    const { game, advance } = makeGame({ thieves, police, config: { testMode: true, roundDurationSec: 60 } });
    advance(40, 0.5);
    assert.equal(game.ended, false);
    advance(25, 0.5);
    assert.equal(game.ended, true);
    assert.equal(game.result.reason, 'time');
  }
});
