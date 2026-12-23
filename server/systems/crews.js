// v48: tryb „Złodzieje kontra złodzieje” – 2 albo 3 ekipy złodziei, każda z własną bazą i własnym sejfem.
// Wszyscy gracze są w drużynie „thieves”, a o tym, kto jest swój, decyduje p.crew (0, 1, 2; w innych trybach null).
// Misje są wspólne: ten sam zestaw dla wszystkich ekip. Zlecenie należy do ekipy, która je wzięła (M.side) – reszta
// czeka, aż skończy (albo jej w tym przeszkadza bronią). Misje „raz na rundę” każda ekipa może zrobić raz.
import { CREWS } from '../../shared/config.js';
import { initVolcano } from './volcano.js';
import { initLysy } from './lysy.js';
import { initRotex } from './rotex.js';

export const MISSION_KEYS = ['mission', 'volcano', 'lysy', 'rotex', 'kombajn'];
const REINIT = { volcano: initVolcano, lysy: initLysy, rotex: initRotex };
const busy = (M) => !!M && (M.state === 'active' || M.state === 'return');
export const crewName = (i) => CREWS[i]?.name || 'inna ekipa';

export function init(g) { g.crewDone = Object.fromEntries(MISSION_KEYS.map((k) => [k, new Set()])); }

// Czy zlecenie robi teraz inna ekipa niż gracza?
export function rivalDoing(g, p, key) { const M = g[key]; return !!g.cfg.crews && busy(M) && M.side != null && M.side !== p.crew; }

// Każda akcja gracza w misji przechodzi tędy: cudzej roboty nie da się przejąć ani dokończyć.
export function act(g, p, key, fn, accept = false) {
  if (!g.cfg.crews) return fn();
  if (rivalDoing(g, p, key)) return void g.notifyPlayer(p, { kind: 'error', text: `To zlecenie robi teraz ekipa ${crewName(g[key].side)}. Poczekaj, aż skończą, albo im przeszkodź.` });
  if (accept && !busy(g[key]) && g.crewDone[key].has(p.crew)) return void g.notifyPlayer(p, { kind: 'error', text: 'Twoja ekipa zrobiła już to zlecenie w tej rundzie.' });
  const r = fn();
  own(g, key, p.crew);
  return r;
}
function own(g, key, crew) {
  const M = g[key]; if (!M) return;
  if (!busy(M)) { if (M.state === 'done' && M.side != null) finished(g, key, M.side); M.side = null; } else if (M.side == null) { M.side = crew; M.sideAt = g.now; }
}
function finished(g, key, crew) {
  if (g.crewDone[key].has(crew)) return;
  g.crewDone[key].add(crew); g[key].reopenAt = g.now + g.cfg.crewMissionReopenSec;
}

// Tick jednej misji w kontekście ekipy, która ją robi (wiadomości i nagroda idą do niej).
export function step(g, key, fn) {
  if (!g.cfg.crews) return fn();
  const M0 = g[key];
  g.withSide(M0?.side ?? null, () => {
    fn();
    own(g, key, null);
    const M = g[key];
    // plakaty Łysego nie mają limitu czasu – porzucone zlecenie nie może blokować reszty ekip
    if (key === 'lysy' && busy(M) && g.now - M.sideAt > g.cfg.crewLysyMaxSec) {
      g.notifyTeam('thieves', { kind: 'heistFail', text: 'Łysy stracił cierpliwość – zlecenie „Na kopaninach” przepadło i może je wziąć każda ekipa.' });
      initLysy(g);
    }
    if (M.state === 'done' && g.now >= (M.reopenAt || 0) && g.crewDone[key].size < g.cfg.crews && REINIT[key]) {
      if (key === 'volcano' && M.truckId != null) g._vehicles.despawn(g, M.truckId);
      REINIT[key](g);
    }
  });
}

// Dla klienta: które misje robi teraz inna ekipa, a które moja już ma za sobą.
export function snapshot(g, p) {
  if (!g.cfg.crews) return undefined;
  const o = {};
  for (const k of MISSION_KEYS) { if (rivalDoing(g, p, k)) o[k] = g[k].side; else if (!busy(g[k]) && g.crewDone[k].has(p.crew)) o[k] = -1; }
  return o;
}

export function crewGone(g, crew) {
  const grace = g.cfg.forfeitGraceSec ?? 0;
  return [...g.players.values()].filter((p) => p.crew === crew).every((p) => p.left || (!p.connected && g.now - (p.disconnectedAt || 0) >= grace));
}
export function checkEnd(g) {
  const list = Array.from({ length: g.cfg.crews }, (_, i) => i);
  if (!g.cfg.testMode) {
    const here = list.filter((c) => !crewGone(g, c));
    if (here.length <= 1) return g.end(here.length ? here[0] : null, 'forfeit');
  }
  if (g.elapsed < g.cfg.roundDurationSec) return;
  const sum = g.earnedBy, top = Math.max(...sum), best = list.filter((c) => sum[c] === top); // v50: sejf + zakupy
  g.end(best.length === 1 ? best[0] : null, 'time');
}
