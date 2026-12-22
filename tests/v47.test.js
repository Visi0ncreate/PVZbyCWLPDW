// v47: tryby gry – „Zamiana stron” (dwie połowy), puste miejsce i tryb klasyczny.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LobbyManager } from '../server/lobby.js';
import { CONFIG } from '../shared/config.js';

function setup({ mode = 'halves', minutes = 10, breakSec = 0.02, n = 2 } = {}) {
  const mgr = new LobbyManager({ autoTick: false, configOverrides: { halfBreakSec: breakSec, npcPedestrians: 0, npcCars: 0, forfeitGraceSec: 30 } });
  const conns = Array.from({ length: n }, () => ({ msgs: [], send(m) { this.msgs.push(m); }, close() {}, last(t) { return this.msgs.findLast((m) => m.t === t); } }));
  mgr.handle(conns[0], { t: 'create', name: 'G0' });
  const lobby = [...mgr.lobbies.values()][0];
  for (let i = 1; i < n; i++) mgr.handle(conns[i], { t: 'join', code: lobby.code, name: 'G' + i });
  const ids = conns.map((c) => c.ctx.pid);
  // parzyści zaczynają jako złodzieje (strona A), nieparzyści jako policja (B)
  ids.forEach((pid, i) => mgr.handle(conns[0], { t: 'assign', pid, team: i % 2 ? 'police' : 'thieves' }));
  mgr.handle(conns[0], { t: 'settings', settings: { mode, roundMinutes: minutes } });
  const start = () => mgr.handle(conns[0], { t: 'start' });
  const timeUp = (bank) => { const g = lobby.game; g.teamBank = bank; g.startedAt -= g.cfg.roundDurationSec; g.tick(); };
  return { mgr, lobby, conns, ids, start, timeUp };
}
const until = async (f) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(f(), 'nie doczekano się'); };

test('lobby: domyślnie tryb klasyczny, pustego trybu 2 nie da się wybrać, zmienia tylko host', () => {
  const { mgr, lobby, conns } = setup({ mode: undefined });
  mgr.handle(conns[0], { t: 'settings', settings: { mode: 'classic' } });
  assert.equal(lobby.settings.mode, 'classic');
  for (const mode of ['empty', 'cokolwiek', null]) mgr.handle(conns[0], { t: 'settings', settings: { mode } });
  assert.equal(lobby.settings.mode, 'classic');
  mgr.handle(conns[1], { t: 'settings', settings: { mode: 'halves' } });
  assert.equal(lobby.settings.mode, 'classic');
  const fresh = new LobbyManager({ autoTick: false }).create({ send() {} }, 'X');
  assert.equal(fresh.settings.mode, 'classic');
});

test('tryb klasyczny: jedna runda z progiem, bez połów', () => {
  const c = setup({ mode: 'classic' }); c.start();
  assert.equal(c.lobby.game.cfg.roundDurationSec, 600);
  assert.equal(c.lobby.game.publicSetup().half, null);
  c.timeUp(CONFIG.lootThreshold);
  assert.equal(c.lobby.state, 'summary');
  assert.equal(c.conns[1].last('end').result.winner, 'thieves');
});

test('zamiana stron: połowa czasu, zamiana ról, druga połowa od zera, wygrywa większy sejf', async () => {
  const c = setup(), { lobby, conns, ids } = c; c.start();
  const g1 = lobby.game;
  assert.equal(g1.cfg.roundDurationSec, 300);
  assert.deepEqual(g1.publicSetup().half, { n: 1, target: null });
  g1.players.get(ids[0]).money = 777; g1.players.get(ids[0]).stolen = 5000;
  c.timeUp(40000);
  assert.equal(lobby.state, 'half');
  assert.equal(conns[0].last('end'), undefined, 'mecz jeszcze trwa');
  const h = conns[0].last('half');
  assert.equal(h.half.bank, 40000); assert.equal(h.side, 'A'); assert.equal(h.team, 'police');
  assert.equal(conns[1].last('half').team, 'thieves');
  await until(() => lobby.state === 'game');
  const g2 = lobby.game;
  assert.notEqual(g2, g1);
  assert.equal(g2.players.get(ids[0]).team, 'police'); assert.equal(g2.players.get(ids[1]).team, 'thieves');
  assert.equal(g2.teamBank, 0); assert.equal(g2.players.get(ids[0]).money, 0);
  assert.deepEqual(g2.publicSetup().half, { n: 2, target: 40000 });
  g2.players.get(ids[1]).stolen = 9000; g2.players.get(ids[0]).arrests = 2;
  c.timeUp(40001);
  assert.equal(lobby.state, 'summary');
  const r = conns[0].last('end').result;
  assert.equal(r.winner, 'B'); assert.deepEqual(r.bank, { A: 40000, B: 40001 });
  const p0 = r.players.find((p) => p.id === ids[0]);
  assert.equal(p0.side, 'A'); assert.equal(p0.stolen, 5000); assert.equal(p0.arrests, 2);
  assert.equal(p0.score, 50 + 300, 'punkty z obu połów');
  assert.equal(r.awards.find((a) => a.id === 'arrests').pid, ids[0]);
  assert.equal(r.durationSec, 600);
  // po powrocie do lobby drużyny są takie jak na początku i można grać dalej
  c.mgr.handle(conns[0], { t: 'backToLobby' });
  assert.equal(lobby.players.get(ids[0]).team, 'thieves');
  c.start(); assert.equal(lobby.game.publicSetup().half.n, 1);
});

test('zamiana stron: równe sejfy = remis, także 0 : 0', async () => {
  for (const bank of [0, 25000]) {
    const c = setup(); c.start(); c.timeUp(bank);
    await until(() => c.lobby.state === 'game'); c.timeUp(bank);
    assert.equal(c.conns[0].last('end').result.winner, null);
  }
});

test('zamiana stron: wszyscy w areszcie kończą połowę wcześniej, a sejf się liczy', async () => {
  const c = setup(), { lobby, ids, conns } = c; c.start();
  lobby.game.teamBank = 30000; lobby.game.players.get(ids[0]).state = 'jailed'; lobby.game.tick();
  assert.equal(lobby.state, 'half'); assert.equal(conns[0].last('half').half.reason, 'all_jailed');
  await until(() => lobby.state === 'game');
  lobby.game.teamBank = 10000; lobby.game.players.get(ids[1]).state = 'jailed'; lobby.game.tick();
  const r = conns[0].last('end').result;
  assert.equal(r.winner, 'A'); assert.equal(r.reason, 'halves');
});

test('zamiana stron: wyjście całej drużyny w połowie i w przerwie = walkower', async () => {
  // w pierwszej połowie wychodzi policja (B)
  const a = setup(); a.start(); a.mgr.handle(a.conns[1], { t: 'leave' }); a.lobby.game.tick();
  assert.equal(a.lobby.state, 'summary');
  assert.equal(a.conns[0].last('end').result.winner, 'A'); assert.equal(a.conns[0].last('end').result.reason, 'forfeit');
  // w drugiej połowie wychodzi A (wtedy policja), choć prowadziła
  const b = setup({ n: 3 }); b.start(); b.timeUp(50000); await until(() => b.lobby.state === 'game');
  b.mgr.handle(b.conns[0], { t: 'leave' }); b.mgr.handle(b.conns[2], { t: 'leave' }); b.lobby.game.tick();
  assert.equal(b.conns[1].last('end').result.winner, 'B');
  // w przerwie wychodzi host – druga połowa się nie zaczyna
  const d = setup(); d.start(); d.timeUp(50000); d.mgr.handle(d.conns[0], { t: 'leave' });
  assert.equal(d.lobby.state, 'summary'); assert.equal(d.conns[1].last('end').result.winner, 'B');
  await new Promise((r) => setTimeout(r, 60)); assert.equal(d.lobby.state, 'summary');
  // wszyscy wyszli w przerwie – lobby znika razem z odliczaniem
  const e = setup(); e.start(); e.timeUp(1); e.mgr.handle(e.conns[1], { t: 'leave' }); e.mgr.handle(e.conns[0], { t: 'leave' });
  assert.equal(e.mgr.lobbies.size, 0);
});

test('zamiana stron: zerwane łącze w przerwie – powrót do przerwy i do drugiej połowy', async () => {
  const c = setup({ breakSec: 0.1 }), { mgr, lobby, conns, ids } = c; c.start(); c.timeUp(1000);
  const token = conns[1].msgs.find((m) => m.t === 'welcome').token;
  mgr.disconnect(conns[1]);
  const back = { msgs: [], send(m) { this.msgs.push(m); }, close() {} };
  mgr.handle(back, { t: 'resume', token });
  assert.equal(back.msgs.find((m) => m.t === 'half').team, 'thieves');
  mgr.disconnect(back);
  await until(() => lobby.state === 'game');
  assert.equal(lobby.game.players.get(ids[1]).connected, false);
  lobby.game.tick(); assert.equal(lobby.state, 'game', 'ma czas na powrót');
  const again = { msgs: [], send(m) { this.msgs.push(m); }, close() {} };
  mgr.handle(again, { t: 'resume', token });
  assert.equal(lobby.game.players.get(ids[1]).connected, true);
  assert.equal(again.msgs.find((m) => m.t === 'gameStart').setup.half.n, 2);
  mgr.destroy(lobby);
});

test('zamiana stron w kodzie testowym: jeden gracz gra obie role', async () => {
  const mgr = new LobbyManager({ autoTick: false, configOverrides: { halfBreakSec: 0.02 } });
  const conn = { msgs: [], send(m) { this.msgs.push(m); }, close() {} };
  mgr.handle(conn, { t: 'join', code: 'TEST1', name: 'Solo' });
  const lobby = [...mgr.lobbies.values()][0], pid = conn.ctx.pid;
  mgr.handle(conn, { t: 'assign', pid, team: 'police' });
  mgr.handle(conn, { t: 'settings', settings: { mode: 'halves' } });
  mgr.handle(conn, { t: 'start' });
  const up = () => { const g = lobby.game; g.startedAt -= g.cfg.roundDurationSec; g.tick(); };
  up(); await until(() => lobby.state === 'game');
  assert.equal(lobby.game.players.get(pid).team, 'thieves');
  lobby.game.teamBank = 500; up();
  assert.equal(conn.msgs.findLast((m) => m.t === 'end').result.winner, 'B');
});
