// Test integracyjny przez prawdziwy WebSocket: lobby, kody, drużyny, start, gra, reconnect.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createServer } from '../server/index.js';

function client(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const msgs = [];
  const waiters = [];
  ws.on('message', (d) => {
    const m = JSON.parse(d); msgs.push(m);
    for (const w of [...waiters]) if (w.pred(m)) { waiters.splice(waiters.indexOf(w), 1); w.res(m); }
  });
  const c = {
    ws, msgs,
    open: () => new Promise((r) => ws.on('open', r)),
    send: (o) => ws.send(JSON.stringify(o)),
    wait: (pred, ms = 3000) => {
      const found = msgs.find(pred); if (found) return Promise.resolve(found);
      return new Promise((res, rej) => { const w = { pred, res }; waiters.push(w); setTimeout(() => rej(new Error('timeout: ' + pred)), ms); });
    },
    last: (t) => [...msgs].reverse().find((m) => m.t === t),
    clear: () => { msgs.length = 0; },
  };
  return c;
}

test('lobby: kod, dołączanie, przypisanie drużyn, walidacja i start', async () => {
  const srv = await createServer({ port: 0, host: '127.0.0.1' });
  try {
    const host = client(srv.port), a = client(srv.port), b = client(srv.port);
    await Promise.all([host.open(), a.open(), b.open()]);
    host.send({ t: 'create', name: 'Szef' });
    const w = await host.wait((m) => m.t === 'welcome');
    assert.match(w.code, /^[A-Z2-9]{5}$/);
    a.send({ t: 'join', code: w.code.toLowerCase(), name: 'Ala' });
    b.send({ t: 'join', code: w.code, name: 'Ala' });
    const wa = await a.wait((m) => m.t === 'welcome');
    const wb = await b.wait((m) => m.t === 'welcome');
    await host.wait((m) => m.t === 'lobby' && m.players.length === 3);
    const names = host.last('lobby').players.map((p) => p.name).sort();
    assert.deepEqual(names, ['Ala', 'Ala2', 'Szef']);
    // zły kod
    const c = client(srv.port); await c.open();
    c.send({ t: 'join', code: 'ZZZZZ', name: 'X' });
    assert.match((await c.wait((m) => m.t === 'error')).text, /Nie ma lobby/);
    // nie-host nie może przypisywać
    a.send({ t: 'assign', pid: wa.pid, team: 'police' });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(host.last('lobby').players.find((p) => p.id === wa.pid).team, null);
    // start bez drużyn -> błąd
    host.send({ t: 'start' });
    assert.match((await host.wait((m) => m.t === 'error')).text, /policjant/);
    host.send({ t: 'assign', pid: w.pid, team: 'police' });
    host.send({ t: 'assign', pid: wa.pid, team: 'thieves' });
    host.send({ t: 'assign', pid: wb.pid, team: 'police' });
    host.send({ t: 'assign', pid: wb.pid, team: 'thieves' }); // zmiana przypisania
    host.send({ t: 'settings', settings: { townCount: 7, lootThreshold: 50000, roundMinutes: 20 } }); // townCount i lootThreshold są ignorowane – mapa jest stała, a progu łupu już nie ma (v69)
    await host.wait((m) => m.t === 'lobby' && m.errors.length === 0 && m.settings.roundMinutes === 20 && m.settings.lootThreshold === undefined && m.settings.townCount === undefined);
    host.send({ t: 'start' });
    const gs = await a.wait((m) => m.t === 'gameStart');
    assert.equal(gs.setup.townCount, undefined);
    assert.equal(gs.setup.lootThreshold, 100000); assert.equal(gs.setup.half.n, 1);
    assert.equal(gs.setup.players.filter((p) => p.team === 'thieves').length, 2);
    const snap = await a.wait((m) => m.t === 's');
    assert.equal(snap.p.length + (snap.far?.length || 0), 3); // v88: daleki rywal jest tylko na liście
    assert.ok(snap.tl > 0);
    // dołączenie w trakcie gry zablokowane
    c.send({ t: 'join', code: w.code, name: 'Spóźniony' });
    assert.match((await c.wait((m) => m.t === 'error' && /trwa/.test(m.text))).text, /trwa/);
    // reconnect: zamknij i wróć tokenem
    b.ws.close();
    await new Promise((r) => setTimeout(r, 100));
    const b2 = client(srv.port); await b2.open();
    b2.send({ t: 'resume', token: wb.token });
    const back = await b2.wait((m) => m.t === 'welcome');
    assert.equal(back.resumed, true);
    await b2.wait((m) => m.t === 'gameStart');
    // koniec gry: host się rozłącza na stałe -> drużyna policji pusta -> walkower
    host.send({ t: 'leave' });
    const end = await a.wait((m) => m.t === 'end', 3000);
    assert.equal(end.result.winner, 'A'); assert.equal(end.result.reason, 'forfeit');
    const lob = await a.wait((m) => m.t === 'lobby' && m.state === 'summary');
    // nowy host może wrócić do lobby
    const newHost = lob.hostId === wa.pid ? a : b2;
    newHost.send({ t: 'backToLobby' });
    await a.wait((m) => m.t === 'lobby' && m.state === 'lobby');
    for (const x of [a, b2, c]) x.ws.close();
  } finally {
    await srv.close();
  }
});

test('serwer HTTP podaje klienta i three.js', async () => {
  const srv = await createServer({ port: 0, host: '127.0.0.1' });
  try {
    const r1 = await fetch(`http://127.0.0.1:${srv.port}/`);
    assert.equal(r1.status, 200);
    assert.match(await r1.text(), /<title>Crowbarons<\/title>/);
    const r2 = await fetch(`http://127.0.0.1:${srv.port}/three/three.module.js`);
    assert.equal(r2.status, 200);
    const r3 = await fetch(`http://127.0.0.1:${srv.port}/shared/map.js`);
    assert.equal(r3.status, 200);
    const r4 = await fetch(`http://127.0.0.1:${srv.port}/../package.json`);
    assert.notEqual(r4.status, 200);
  } finally { await srv.close(); }
});
