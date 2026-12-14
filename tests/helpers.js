import { Game } from '../server/game.js';
import { heightAt } from '../shared/map.js';

export function makeGame({ thieves = 2, police = 2, config = {} } = {}) {
  const clock = { t: 1000 };
  const inbox = new Map();
  const players = [];
  for (let i = 0; i < police; i++) players.push({ id: `c${i}`, name: `Glina${i}`, team: 'police' });
  for (let i = 0; i < thieves; i++) players.push({ id: `t${i}`, name: `Zbir${i}`, team: 'thieves' });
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
