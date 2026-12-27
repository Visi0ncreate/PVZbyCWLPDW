import { Game } from '../server/game.js';
import { heightAt } from '../shared/map.js';
import { stepFoot } from '../shared/physics.js';
import { boardWorld, platY } from '../shared/lysy.js';

// v48: crews = [2, 1] – tryb z ekipami; gracze ekipy k to `a0, a1…`, `b0…`, `d0…`
export function makeGame({ thieves = 2, police = 2, crews = null, config = {} } = {}) {
  if (crews) { police = 0; thieves = 0; config = { crews: crews.length, ...config }; }
  config = { policeStartSec: 0, ...config }; // v92: blokadę wyjazdu policji sprawdza tests/tablet-policji.test.js
  const clock = { t: 1000 };
  const inbox = new Map();
  const players = [];
  for (let i = 0; i < police; i++) players.push({ id: `c${i}`, name: `Glina${i}`, team: 'police' });
  for (let i = 0; i < thieves; i++) players.push({ id: `t${i}`, name: `Zbir${i}`, team: 'thieves' });
  (crews || []).forEach((n, k) => { for (let i = 0; i < n; i++) players.push({ id: `${'abd'[k]}${i}`, name: `${'ABD'[k]}${i}`, team: 'thieves', crew: k }); });
  let seed = 7;
  const game = new Game({
    players,
    config,
    clock: () => clock.t,
    random: () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; },
    send: (pid, msg) => { if (!inbox.has(pid)) inbox.set(pid, []); inbox.get(pid).push(msg); },
  });
  const advance = (sec, step = 0.05) => {
    for (let s = 0; s < sec - 1e-9; s += step) { clock.t += step; game.tick(); }
  };
  const msgs = (pid, t) => (inbox.get(pid) || []).filter((m) => !t || m.t === t);
  const evs = (pid, kind) => msgs(pid, 'ev').map((m) => m.ev).filter((e) => !kind || e.kind === kind);
  const place = (pid, x, z) => { const p = game.players.get(pid); p.x = x; p.z = z; p.y = heightAt(game.map, x, z); return p; };
  return { game, clock, advance, msgs, evs, place, P: (id) => game.players.get(id) };
}

// v42: gracz po prostu idzie na drabinę – ruch liczy prawdziwa fizyka klienta, serwer dostaje te same wiadomości co w grze
export function walk(ctx, pid, s, input, sec) {
  const { game, P } = ctx;
  for (let t = 0; t < sec; t += 0.05) {
    stepFoot(s, input, 0.05, game.map); ctx.clock.t += 0.05;
    game.handle(pid, { t: 'st', seq: P(pid).tpSeq, x: +s.x.toFixed(2), y: +s.y.toFixed(2), z: +s.z.toFixed(2), yaw: 0, speed: s.speed, jh: s.jh || 0, fl: s.fall ? 1 : 0, ld: s.ladder?.id, pc: s.perch?.i });
    game.tick();
  }
}
export const toBoard = (b) => ({ f: 1, r: 0, yaw: Math.atan2(-b.fx, -b.fz) });
export const fromBoard = (b) => ({ f: 1, r: 0, yaw: Math.atan2(b.fx, b.fz) });
export function climbUp(ctx, pid, b) {
  const { game, place, P } = ctx;
  const f = boardWorld(b, 3.15, 4); place(pid, f.x, f.z);
  const s = { x: f.x, y: P(pid).y, z: f.z }, seq = P(pid).tpSeq;
  walk(ctx, pid, s, toBoard(b), 2.5);
  if (P(pid).tpSeq !== seq) throw new Error('serwer poprawiał pozycję na drabinie');
  if (P(pid).perch !== b.i || Math.abs(P(pid).y - platY(b)) > 0.01) throw new Error('nie stoi na pomoście');
  // przejdź pod środek plakatu (ruch klienta)
  const p = P(pid), c = boardWorld(b, 0, 0.9);
  for (let k = 0; k < 20; k++) { ctx.clock.t += 0.05; game.handle(pid, { t: 'st', seq: p.tpSeq, x: p.x + (c.x - p.x) * 0.3, y: p.y, z: p.z + (c.z - p.z) * 0.3, yaw: 0, pc: b.i }); }
}
// v74: zlecenie robi tylko ekipa z laptopa – szef zaprasza, reszta przyjmuje
export function squadUp({ game, P }, boss, ...ids) {
  for (const id of ids) { game.handle(boss, { t: 'sq', a: 'invite', to: id }); game.handle(id, { t: 'sq', a: 'accept', id: P(boss).squad }); }
}
