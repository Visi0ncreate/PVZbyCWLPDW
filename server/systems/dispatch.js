// v92: policja. 1) Przez pierwsze policeStartSec sekund gry (w trybie z zamianą stron: każdej połowy) nie wyjedzie z komendy.
// 2) Tablet [X]: lista zgłoszeń, kto do którego jedzie, wezwanie wsparcia i gdzie ostatnio widziano złodziei.
// Zgłoszenia powstają z tych samych powiadomień, które policja i tak dostaje (Game.notifyTeam), więc tablet nie zdradza niczego więcej.
// C = { id, key, k: rodzaj, text, x, z, at, upd, u: Set policjantów, end: kiedy zamknięte, note, pid }
import { TEAMS } from '../../shared/config.js';
import { dist } from '../../shared/geom.js';
import { CALLS, callOf, holdSec, inRect, placeOf } from '../../shared/dispatch.js';

const SEEN_R = 60;      // m – z tak bliska policjant widzi złodzieja także na minimapie
const KEEP = 8;         // tyle zamkniętych zgłoszeń zostaje na liście
const HELP_WAIT = 30;   // s między wezwaniami wsparcia jednego policjanta

const MISSION = { mission: 1, volcano: 1, rotex: 1, kombajn: 1, lysy: 1 };

export function init(g) { g.dsp = { calls: [], no: 0, seen: new Map(), at: -9, hold: holdSec(g.cfg) }; }
const cop = (p) => !!p && p.team === TEAMS.POLICE && !p.npc;
const cops = (g) => [...g.players.values()].filter(cop);
const active = (g, key) => g.dsp.calls.find((c) => c.key === key && c.end == null);
const say = (g, p, text, kind = 'dispatch') => g.notifyPlayer(p, { kind, text });

// ---------------------------------------------------------------- blokada wyjazdu
export const holdLeft = (g) => Math.max(0, g.dsp.hold - g.elapsed);
export const held = (g, p) => cop(p) && holdLeft(g) > 0;
const hq = (g) => g.map.bases.police;

// Ruch przez granicę komendy cofamy tak samo jak ruch do cudzej bazy.
export function blocks(g, p, prev) { return held(g, p) && inRect(hq(g), prev.x, prev.z) && !inRect(hq(g), p.x, p.z); }
export const holdText = (g) => `Policja może wyjechać z komendy dopiero za ${Math.ceil(holdLeft(g))} s.`;

function updateHold(g) {
  const D = g.dsp; if (!D.hold) return;
  if (holdLeft(g) > 0) { // inne drogi za bramę: wysiadanie z auta przy płocie, toczące się auto z pasażerem
    for (const p of cops(g)) {
      if (!p.connected || p.state !== 'alive' || inRect(hq(g), p.x, p.z)) continue;
      if (p.vehicleId) g._vehicles.exit(g, p, true);
      g.toSpawn(p, hq(g)); say(g, p, holdText(g), 'error');
    }
    return;
  }
  D.hold = 0;
  g.notifyTeam(TEAMS.POLICE, { kind: 'info', text: 'Brama otwarta, możecie wyjeżdżać! Zgłoszenia są w tablecie [X].' });
  g.notifyTeam(TEAMS.THIEVES, { kind: 'warn', text: 'Policja wyjeżdża z komendy!' });
}

// ---------------------------------------------------------------- zgłoszenia
function open(g, key, k, ev) {
  const D = g.dsp, old = active(g, key);
  if (old) { Object.assign(old, { text: ev.text, x: ev.x, z: ev.z, upd: g.now }); return old; }
  const c = { id: ++D.no, key, k, text: ev.text, x: ev.x, z: ev.z, at: g.now, upd: g.now, u: new Set(), end: null, note: null, pid: ev.pid };
  D.calls.push(c); return c;
}
function close(g, c, note) {
  c.end = g.now; c.note = note || 'Zgłoszenie zamknięte.'; c.u.clear();
  const done = g.dsp.calls.filter((q) => q.end != null).sort((a, b) => a.end - b.end);
  if (done.length > KEEP) { const drop = new Set(done.slice(0, done.length - KEEP)); g.dsp.calls = g.dsp.calls.filter((q) => !drop.has(q)); }
}
export function onEvent(g, ev) {
  if (!g.dsp || g.cfg.crews) return;
  if (ev.end) { const c = active(g, ev.end); if (c) close(g, c, ev.text); }
  const q = callOf(ev); if (q) open(g, q.key, q.k, ev);
}

// Gdzie jest teraz to, o czym mówi zgłoszenie. Tylko pojazdy, które policja po zgłoszeniu i tak widzi na mapie.
function track(g, c) {
  const car = (id) => (id != null ? g.vehicles.get(id) : null);
  if (c.k === 'mission') { const M = g.mission; return M.planeAlerted ? car(M.planeId) : M.stage === 'van' ? car(M.vanId) : null; }
  if (c.k === 'rotex') return g.rotex.un || (g.rotex.alerted ? car(g.rotex.vanId) : null);
  if (c.k === 'volcano') return g.volcano.mam;
  if (c.k === 'downed') return g.players.get(c.pid);
  if (c.k === 'help') return g.players.get(c.pid);
  return null;
}

export function update(g) {
  updateHold(g);
  const D = g.dsp, now = g.now;
  if (g.cfg.crews || now - D.at < 0.5) return;
  D.at = now;
  for (const c of [...D.calls]) {
    if (c.end != null) continue;
    for (const id of [...c.u]) { const p = g.players.get(id); if (!p?.connected || p.state !== 'alive') c.u.delete(id); }
    const q = track(g, c), ttl = CALLS[c.k].ttl;
    if (c.k === 'downed' && q?.state !== 'downed') { close(g, c, q?.state === 'jailed' ? 'Złodziej zatrzymany.' : null); continue; }
    if (c.k === 'breakout' && !g.breakout) { close(g, c, 'Więźniowie uciekli z aresztu.'); continue; }
    if (c.k in MISSION && !['active', 'return'].includes(g[c.k]?.state)) { close(g, c); continue; }
    if (c.k === 'help' && !q?.connected) { cancelHelp(g, c); continue; }
    if (ttl && now - c.upd > ttl) { if (c.k === 'help') cancelHelp(g, c); else close(g, c, 'Zgłoszenie wygasło.'); continue; }
    if (q && dist(q.x, q.z, c.x, c.z) > 20) { c.x = q.x; c.z = q.z; }
  }
  const eyes = cops(g).filter((p) => p.connected && p.state === 'alive');
  for (const t of g.players.values()) {
    if (t.team !== TEAMS.THIEVES || !t.connected) continue;
    if (t.state === 'jailed') { D.seen.delete(t.id); continue; }
    if (!(t.spottedUntil > now) && !eyes.some((p) => dist(p.x, p.z, t.x, t.z) < SEEN_R)) continue;
    const s = D.seen.get(t.id);
    if (!s || now - s.at >= 2) D.seen.set(t.id, { x: Math.round(t.x), z: Math.round(t.z), at: now });
  }
}

// ---------------------------------------------------------------- przyciski tabletu
function leave(g, p) { for (const c of g.dsp.calls) c.u.delete(p.id); }
function cancelHelp(g, c) {
  const p = g.players.get(c.pid), key = c.key;
  close(g, c, 'Wezwanie zakończone.');
  g.notify((q) => cop(q) && q !== p, { kind: 'missionEnd', end: key, text: `Wezwanie o wsparcie zakończone: ${p?.name || '?'}.` });
}
export function handle(g, p, msg) {
  if (!cop(p) || g.cfg.crews) return;
  const D = g.dsp;
  if (msg.a === 'drop') return leave(g, p);
  if (msg.a === 'take') {
    if (p.state !== 'alive') return;
    const c = D.calls.find((q) => q.id === msg.id);
    if (!c || c.end != null) return say(g, p, 'To zgłoszenie jest już zamknięte.', 'error');
    if (c.u.has(p.id) || c.pid === p.id) return;
    leave(g, p); c.u.add(p.id);
    if (c.k === 'help') return say(g, g.players.get(c.pid), `${p.name} jedzie do ciebie ze wsparciem.`);
    return;
  }
  if (msg.a !== 'help') return;
  const key = 'help:' + p.id, on = active(g, key);
  if (on) return cancelHelp(g, on);
  if (p.state !== 'alive' && p.state !== 'downed') return;
  if (p.helpAt > g.now) return say(g, p, `Następne wezwanie za ${Math.ceil(p.helpAt - g.now)} s.`, 'error');
  p.helpAt = g.now + HELP_WAIT;
  const ev = { kind: 'missionAlert', src: key, text: `WSPARCIE! ${p.name} prosi o pomoc (okolica: ${placeOf(g.map, p.x, p.z)}).`, x: p.x, z: p.z, ttl: 25 };
  open(g, key, 'help', { ...ev, pid: p.id });
  g.notify((q) => cop(q) && q !== p, ev);
  say(g, p, 'Wezwano wsparcie. Koledzy widzą cię na tablecie.');
}

// Dla tabletu: czasy w sekundach od początku gry (nie zmieniają się co chwilę, więc snapshot wysyła je tylko po zmianie).
export function snapshot(g, p) {
  if (!cop(p) || g.cfg.crews) return undefined;
  const D = g.dsp, t = (v) => Math.round(v - g.startedAt);
  return {
    c: D.calls.map((c) => ({ id: c.id, key: c.key, k: c.k, tx: c.text, x: Math.round(c.x), z: Math.round(c.z), at: t(c.at), u: c.u.size ? [...c.u] : undefined, e: c.end != null ? t(c.end) : undefined, n: c.note || undefined, pid: c.pid })),
    s: [...D.seen].map(([id, s]) => [id, s.x, s.z, t(s.at)]),
    h: p.helpAt > g.now ? t(p.helpAt) : undefined,
    me: [p.arrests, p.seized, p.stops || 0],
    j: [...g.players.values()].filter((q) => q.jailedTimes).map((q) => [q.id, q.jailedTimes]),
  };
}
