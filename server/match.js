// v47: tryb „Zamiana stron” – wynik meczu z dwóch połów.
// Strona A zaczyna jako złodzieje, strona B jako policja; w drugiej połowie odwrotnie.
// Wygrywa strona, która na koniec swojej połowy jako złodzieje zarobiła więcej (sejf + zakupy).
import { TEAMS } from '../shared/config.js';
import { awardsFor } from './game.js';

export const otherTeam = (team) => (team === TEAMS.THIEVES ? TEAMS.POLICE : TEAMS.THIEVES);

// Skrót jednej połowy: która strona kradła i ile zarobiła (bank = sejf + zakupy, v50; spent = same zakupy).
export function halfSummary(result, sides) {
  const t = result.players.find((p) => p.team === TEAMS.THIEVES), c = result.players.find((p) => p.team === TEAMS.POLICE);
  const thieves = t ? sides.get(t.id) : sides.get(c.id) === 'A' ? 'B' : 'A';
  return { thieves, police: thieves === 'A' ? 'B' : 'A', bank: result.earned, spent: result.spent, reason: result.reason, durationSec: result.durationSec };
}

const SUM_PLAYER = ['stolen', 'deposited', 'breakouts', 'heists', 'arrests', 'seized', 'downs', 'bailsPaid', 'missions', 'elims', 'stops', 'timesDowned', 'jailed', 'tuneSpent', 'score'];
const SUM_ROUND = ['totalLoot', 'deposited', 'lostLoot', 'breakouts', 'eliminations', 'heists', 'heistsFailed', 'missions', 'missionsFailed', 'arrests', 'bails', 'cameraFlashes', 'durationSec'];

export function matchResult({ sides, halves, results }, forfeitSide = null) {
  // gracze z obu połów: statystyki i punkty się sumują, zamiast roli – strona (A/B)
  const byId = new Map();
  for (const r of results) {
    for (const p of r.players) {
      const q = byId.get(p.id) || { id: p.id, name: p.name, team: null, side: sides.get(p.id) };
      for (const k of SUM_PLAYER) q[k] = (q[k] || 0) + (p[k] || 0);
      q.connected = r === results.at(-1) && p.connected;
      byId.set(p.id, q);
    }
  }
  const players = [...byId.values()].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  players.forEach((q, i) => { q.place = i > 0 && players[i - 1].score === q.score ? players[i - 1].place : i + 1; });
  const bank = { A: null, B: null }; // null = ta strona nie zdążyła zagrać jako złodzieje
  for (const h of halves) bank[h.thieves] = h.bank;
  const winner = forfeitSide || (bank.A === bank.B ? null : bank.A > bank.B ? 'A' : 'B');
  const sums = Object.fromEntries(SUM_ROUND.map((k) => [k, results.reduce((a, r) => a + (r[k] || 0), 0)]));
  return {
    mode: 'halves', winner, reason: forfeitSide ? 'forfeit' : 'halves', bank, halves, ...sums,
    best: players[0] || null,
    mvp: Object.fromEntries(['A', 'B'].map((s) => [s, players.find((q) => q.side === s && q.score > 0)?.id || null])),
    awards: awardsFor(players, true),
    players,
  };
}
