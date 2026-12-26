// v74: ekipy z laptopa złodziei [X]. Misję bierze się u zleceniodawcy, a napad wybiera w laptopie; szef zaprasza kolegów i zlecenie należy tylko do nich:
//  – reszta drużyny (w trybie 2: reszta tej samej ekipy) nie może go zacząć ani się w nie wtrącić, dopóki nie dostanie zaproszenia;
//  – kto weźmie misję, zostaje jej szefem: misja sama pojawia się w laptopie, może kogoś zaprosić, a cała nagroda jest jego (payBoss);
//  – gdy w trwającym zleceniu są co najmniej dwie osoby, wokół szefa jest koło; kto z niego wyjdzie, ma squadReturnSec na powrót;
//  – napad w kilka osób daje większy łup (squadLoot), dzielony po równo;
//  – po skończonym zleceniu ekipa się rozpada.
// S = { id, side, boss, m: Set graczy, job, on: trwa, at, no: numer misji, inv: gracz → do kiedy ważne, out: gracz → do kiedy ma wrócić, life }
import { TEAMS } from '../../shared/config.js';
import { dist } from '../../shared/geom.js';
import { isMission, jobOk, jobName, lootMul, circleR } from '../../shared/squads.js';

export function init(g) { g.squads = new Map(); g.squadNo = 0; }
const busy = (M) => !!M && (M.state === 'active' || M.state === 'return');
const thief = (p) => !!p && p.team === TEAMS.THIEVES && !p.npc;
export const of = (g, p) => (p?.squad != null ? g.squads.get(p.squad) || null : null);
export function owner(g, p, job) { for (const S of g.squads.values()) if (S.job === job && S.side === p.crew) return S; return null; }
// Czy gracz bierze udział w zleceniu (gdy nikt go nie zajął – każdy)?
export function involved(g, p, job) { const S = owner(g, p, job); return !S || S.m.has(p.id); }
const names = (g, S) => [...S.m].map((id) => g.players.get(id)?.name).filter(Boolean).join(', ');
const say = (g, p, text, kind = 'squad', ttl = undefined) => g.notifyPlayer(p, { kind, text, ttl });
const err = (g, p, text) => say(g, p, text, 'error');
const all = (g, S, text, kind, but = null) => { for (const id of S.m) if (id !== but) say(g, g.players.get(id), text, kind); };
const isShop = (job) => job[0] === 't' && /^t\d/.test(job);

function create(g, p, job) {
  const S = { id: ++g.squadNo, side: p.crew, boss: p.id, m: new Set([p.id]), job, on: false, at: g.now, no: 0, inv: new Map(), out: new Map(), life: p.life };
  g.squads.set(S.id, S); p.squad = S.id;
  return S;
}
export function dissolve(g, S, text = null) {
  g.squads.delete(S.id);
  for (const id of S.m) { const q = g.players.get(id); if (!q) continue; if (q.squad === S.id) q.squad = null; if (text) say(g, q, text); }
}

// ---------------------------------------------------------------- dostęp do zleceń
// Powód, dla którego gracz nie może ruszyć tego zlecenia, albo null.
export function denied(g, p, job) {
  if (!thief(p)) return null;
  const S = owner(g, p, job), my = of(g, p);
  if (S && S !== my) return `To zlecenie należy do innej ekipy (${names(g, S)}). Poproś szefa o zaproszenie w laptopie [X].`;
  if (my && my.job !== job && (my.on || (my.m.size > 1 && !(isMission(job) && my.boss === p.id)))) return `Twoja ekipa ma teraz inne zlecenie: ${jobName(g.map, my.job)}. Zmień je w laptopie [X].`;
  return null;
}
export function guard(g, p, job, fn) {
  const why = denied(g, p, job); if (why) return void err(g, p, why);
  const r = fn();
  if (thief(p) && busy(g[job]) && (g[job].side == null || g[job].side === p.crew)) claim(g, p, job);
  return r;
}
// Gracz właśnie zaczął zlecenie: jego ekipa (albo nowa, jednoosobowa) je przejmuje.
export function claim(g, p, job) {
  const S = of(g, p) || create(g, p, job);
  if (S.job !== job) { S.job = job; S.inv.clear(); }
  if (!S.on) {
    begin(g, S);
    if (isMission(job) && S.boss === p.id && [...g.players.values()].some((q) => thief(q) && q.crew === p.crew && !S.m.has(q.id))) say(g, p, `Masz misję: ${jobName(g.map, job)}. Możesz zaprosić kolegów w laptopie [X].`);
  }
  return S;
}
function begin(g, S) {
  S.on = true; S.no = isMission(S.job) ? g[S.job].no : 0; S.out.clear(); S.quietAt = 0;
  S.life = g.players.get(S.boss)?.life;
  if (S.m.size > 1) all(g, S, `Zaczynacie: ${jobName(g.map, S.job)}. Trzymajcie się w białym kole wokół szefa.`);
  if (isShop(S.job)) S.inv.clear();
  for (const id of S.m) if (id !== S.boss) gather(g, S, id);
}
// Kto zaczyna daleko od szefa, ma więcej czasu na dojazd niż ktoś, kto z koła wyszedł.
function gather(g, S, id) { const q = g.players.get(id); if (!q || inCircle(g, S, q)) return; S.out.set(id, g.now + g.cfg.squadGatherSec); if (circleOn(g, S)) say(g, q, `Szef jest daleko. Masz ${g.cfg.squadGatherSec} s na dojazd do białego koła, inaczej wypadasz z ekipy.`, 'warn', 20); }

// ---------------------------------------------------------------- nagroda za misję
// Całą nagrodę dostaje szef misji, w gotówce. by = kto właśnie kończy zlecenie (gdy misja nie ma już ekipy).
export function bossOf(g, key, by = null) {
  const M = g[key], S = [...g.squads.values()].find((q) => q.job === key && q.on && (M.side == null || q.side === M.side));
  const ok = (q) => q && q.state !== 'jailed' && !q.left;
  return [S?.boss, ...(S?.m || []), by?.id, M.by].map((id) => g.players.get(id)).find(ok) || null;
}
export function payBoss(g, key, sum, by = null) {
  const q = bossOf(g, key, by); if (!q || !(sum > 0)) return q;
  q.money += sum; q.stolen += sum; g.stats.totalLoot += sum;
  say(g, q, `Nagroda za misję: +$${sum.toLocaleString('en-US')}. Zanieś gotówkę do sejfu!`, 'loot', 10);
  return q;
}

// ---------------------------------------------------------------- laptop
export function handle(g, p, m) {
  if (!thief(p)) return;
  const S = of(g, p), t = typeof m.to === 'string' ? g.players.get(m.to) : null, boss = S?.boss === p.id;
  switch (m.a) {
    case 'plan': return plan(g, p, m.job);
    case 'invite': return invite(g, p, t);
    case 'accept': return accept(g, p, g.squads.get(m.id));
    case 'decline': { const Q = g.squads.get(m.id); if (Q?.inv.delete(p.id)) say(g, g.players.get(Q.boss), `${p.name} odrzuca zaproszenie.`); return; }
    case 'leave': if (!S) return; if (S.m.size > 1) all(g, S, `${p.name} opuszcza ekipę.`, 'squad', p.id); return remove(g, S, p.id);
    case 'kick': if (!boss || !t || t === p) return; if (S.inv.delete(t.id) || !S.m.has(t.id)) return; say(g, t, 'Szef usunął cię z ekipy.', 'warn'); return remove(g, S, t.id);
    case 'boss': if (!boss || !t || t === p || !S.m.has(t.id) || t.state !== 'alive' || !t.connected) return; return crown(g, S, t.id);
    default: return;
  }
}
function plan(g, p, job) {
  if (!jobOk(g.map, job)) return;
  if (isMission(job)) return err(g, p, 'Misję bierze się u zleceniodawcy. W laptopie pojawi się sama.');
  const S = of(g, p);
  if (S?.job === job) return;
  if (S && S.boss !== p.id) return err(g, p, 'Zlecenie wybiera szef ekipy.');
  if (S?.on) return err(g, p, 'Najpierw skończcie to, co robicie, albo rozwiąż ekipę.');
  const O = owner(g, p, job); if (O) return err(g, p, `To zlecenie należy do innej ekipy (${names(g, O)}). Poproś szefa o zaproszenie w laptopie [X].`);
  if (isShop(job) && (g.targetReadyAt.get(+job.slice(1)) || 0) > g.now) return err(g, p, 'To zlecenie jeszcze nie jest gotowe.');
  if (S) { S.job = job; S.at = g.now; S.inv.clear(); return all(g, S, `Nowy plan ekipy: ${jobName(g.map, job)}.`); }
  create(g, p, job);
  say(g, p, `Plan: ${jobName(g.map, job)}. Zaproś ekipę albo jedź sam.`);
}
const taken = (g, q) => { const S = of(g, q); return !!S && (S.on || S.m.size > 1); };
function invite(g, p, t) {
  const S = of(g, p);
  if (!S || S.boss !== p.id) return err(g, p, 'Zaprasza tylko szef ekipy. Najpierw weź misję u zleceniodawcy albo wybierz napad.');
  if (!thief(t) || t === p || t.crew !== p.crew || !t.connected || S.m.has(t.id) || S.inv.has(t.id)) return;
  if (S.on && isShop(S.job)) return err(g, p, 'Napad już trwa. Ekipę zbiera się przed nim.');
  if (S.m.size + S.inv.size >= g.cfg.squadMax) return err(g, p, `Ekipa ma najwyżej ${g.cfg.squadMax} osób.`);
  if (taken(g, t)) return err(g, p, `${t.name} jest teraz w innej ekipie.`);
  S.inv.set(t.id, g.now + g.cfg.squadInviteSec);
  say(g, t, `${p.name} zaprasza cię do ekipy: ${jobName(g.map, S.job)}. Laptop [X].`, 'squadInvite', 20);
}
function accept(g, p, S) {
  if (!S || !S.inv.has(p.id)) return err(g, p, 'To zaproszenie jest już nieważne.');
  if (taken(g, p)) return err(g, p, 'Najpierw wyjdź ze swojej ekipy.');
  if (p.state === 'jailed') return err(g, p, 'Z aresztu do ekipy nie dołączysz.');
  const own = of(g, p); if (own) dissolve(g, own);
  S.inv.delete(p.id); S.m.add(p.id); p.squad = S.id;
  if (S.on) gather(g, S, p.id);
  all(g, S, `${p.name} dołącza do ekipy (${S.m.size}).`, 'squad', p.id);
  say(g, p, `Jesteś w ekipie: ${jobName(g.map, S.job)}.`);
}

// ---------------------------------------------------------------- skład
function crown(g, S, id) {
  S.boss = id; S.life = g.players.get(id).life; S.out.delete(id);
  all(g, S, `Nowy szef ekipy: ${g.players.get(id).name}. Koło jest teraz wokół niego.`);
}
export function remove(g, S, id) {
  const p = g.players.get(id);
  S.m.delete(id); S.out.delete(id);
  if (p?.squad === S.id) p.squad = null;
  if (S.on && p) eject(g, S, p);
  if (!S.m.size) return void g.squads.delete(S.id);
  if (S.boss === id && !heir(g, S, true)) dissolve(g, S);
}
// Kto wypada z trwającej misji, wysiada z jej pojazdu i odkłada to, co z niej niesie.
function eject(g, S, p) {
  if (!isMission(S.job)) return;
  const v = p.vehicleId != null && g.vehicles.get(p.vehicleId);
  if (v && g._mission.missionKeyOfVehicle(v) === S.job && v.id !== g.mission.planeId) g._vehicles.exit(g, p, true);
  g.releaseCarried(p);
  g[S.job].crew?.delete(p.id);
}
function heir(g, S, force = false) {
  const here = [...S.m].filter((id) => id !== S.boss && g.players.get(id)?.connected), ok = here.filter((id) => g.players.get(id).state === 'alive');
  const id = ok.find((q) => !S.out.has(q)) ?? ok[0] ?? (force ? here[0] : undefined);
  if (id == null) return false;
  crown(g, S, id); return true;
}

// ---------------------------------------------------------------- koło wokół szefa
export function circleOn(g, S) { return S.on && S.m.size > 1 && !(S.job === 'mission' && g.mission.stage === 'plane'); } // samolot ma dwa miejsca – reszta i tak nie nadąży
function inCircle(g, S, q) { const b = g.players.get(S.boss); return !!q && !!b && dist(q.x, q.z, b.x, b.z) <= circleR(g.cfg, S.job); }
function watch(g, S, now, dt) {
  if (!circleOn(g, S)) { S.out.clear(); return; }
  for (const id of [...S.m]) {
    const q = g.players.get(id); if (!q || id === S.boss || !S.m.has(id)) continue;
    if (inCircle(g, S, q)) { if (S.out.delete(id)) say(g, q, 'Jesteś z powrotem w kole ekipy.'); continue; }
    const until = S.out.get(id);
    if (until == null) { S.out.set(id, now + g.cfg.squadReturnSec); say(g, q, `Jesteś poza kołem szefa! Wróć w ${g.cfg.squadReturnSec} s, inaczej wypadasz z ekipy.`, 'warn', g.cfg.squadReturnSec); } else if (q.state === 'downed') S.out.set(id, until + dt); // powalony nie ma jak wrócić
    else if (now >= until) {
      say(g, q, 'Za długo poza kołem. Wypadasz z ekipy.', 'heistFail');
      remove(g, S, id); all(g, S, `${q.name} wypada z ekipy (za daleko od szefa).`, 'warn');
    }
  }
}

// ---------------------------------------------------------------- napady: większy łup
// Kto z ekipy naprawdę bierze udział: stoi w kole (szef zawsze), żyje i jest w grze.
export function present(g, S) { return [...S.m].map((id) => g.players.get(id)).filter((q) => q && q.connected && q.state === 'alive' && inCircle(g, S, q)); }
export function heistSquad(g, p, tid) { const S = of(g, p); return S && S.job === 't' + tid ? S : null; }
export const mulFor = (g, n) => lootMul(g.cfg.squadLoot, n);
// Biżuteria: mnożnik liczy się w chwili zebrania, a premię wypłaca lombard.
export function jewelMul(g, p) { const S = of(g, p); return S?.job === 'jeweler' ? mulFor(g, new Set([...present(g, S), p]).size) : 1; }
export function heistFailed(g, h) { const S = g.squads.get(h.sq); if (S?.on) { S.on = false; S.at = g.now; S.out.clear(); } } // przerwany napad można powtórzyć tą samą ekipą

const END = 'Zlecenie skończone, ekipa się rozchodzi. Na następne zbierz nową w laptopie [X].';
export function finished(g, S) { dissolve(g, S, S.m.size > 1 ? END : null); }

export function update(g, now, dt) {
  for (const S of [...g.squads.values()]) {
    for (const [id, t] of S.inv) if (now >= t || !g.players.get(id)?.connected) S.inv.delete(id);
    const gone = (q) => !q || q.left || (!q.connected && now - (q.disconnectedAt || 0) >= g.cfg.forfeitGraceSec);
    for (const id of [...S.m]) { const q = g.players.get(id); if (gone(q) || (S.on && q.state === 'jailed')) { if (g.squads.has(S.id) && S.m.size > 1) all(g, S, `${q?.name || '?'} wypada z ekipy.`, 'warn', id); remove(g, S, id); } }
    if (!g.squads.has(S.id)) continue;
    if (isMission(S.job)) {
      const M = g[S.job];
      if (!busy(M) || M.no !== S.no) { finished(g, S); continue; }
    } else if (S.on && S.job === 'jeweler') {
      if ([...S.m].some((id) => g._jeweler.robbing(g, g.players.get(id)))) S.quietAt = 0;
      else if (!S.quietAt) S.quietAt = now;
      else if (now - S.quietAt >= g._jeweler.QUIET_SEC) { finished(g, S); continue; }
    }
    if (!S.on) { if (now - S.at > g.cfg.squadPlanSec) dissolve(g, S, 'Plan przepadł, bo nikt go nie zaczął.'); continue; }
    // szef zginął (jest już w bazie) albo stracił połączenie: koło zostaje przy ekipie, więc rządzi ktoś z niej
    const b = g.players.get(S.boss);
    if (S.m.size > 1 && (!b.connected || b.life !== S.life)) { if (!heir(g, S)) S.life = b.life; }
    watch(g, S, now, dt);
  }
}

// Dla klienta: moja ekipa, zaproszenia do mnie i zajęte zlecenia kolegów. Czasy w sekundach od startu rundy.
const el = (g, t) => Math.ceil(t - g.startedAt);
export function snapshot(g, p) {
  if (!thief(p)) return undefined;
  const S = of(g, p), o = {};
  if (S) o.s = { id: S.id, b: S.boss, j: S.job, on: S.on ? 1 : 0, c: circleOn(g, S) ? 1 : 0, m: [...S.m], i: [...S.inv].map(([id, t]) => [id, el(g, t)]), o: [...S.out.keys()] };
  const iv = [], jb = {};
  for (const Q of g.squads.values()) {
    if (Q.side !== p.crew || Q === S) continue;
    jb[Q.job] = [Q.boss, ...[...Q.m].filter((id) => id !== Q.boss)];
    if (Q.inv.has(p.id)) iv.push({ id: Q.id, b: Q.boss, j: Q.job, n: Q.m.size, u: el(g, Q.inv.get(p.id)) });
  }
  if (iv.length) o.iv = iv; if (Object.keys(jb).length) o.jb = jb;
  return o;
}
export function outLeft(g, p) { const S = of(g, p), t = S?.out.get(p.id); return t == null || !circleOn(g, S) ? undefined : Math.max(0, Math.ceil(t - g.now)); }
