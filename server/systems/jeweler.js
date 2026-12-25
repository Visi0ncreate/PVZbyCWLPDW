// v20: napad na jubilera w Wieży Wschodniej w Jaśle – największy napad w grze (geometria: shared/jeweler.js).
//   • 1. i 2. piętro: 24 szklane gabloty (diamenty, złoto, zegarki…). Łom: 3 uderzenia = szyba rozbita, potem [E]
//     zbiera biżuterię do ekwipunku. Na gotówkę ($1000 z gabloty) zamienia się ją w lombardzie (v42).
//   • Po rozbiciu PIERWSZEJ gabloty policja dostaje alarm (z miejscem na mapie).
//   • 3. i 4. piętro: tor przeszkód z laserami. Trafienie laserem: −HP i powrót na początek piętra
//     (v66: policjanta tak samo jak złodzieja).
//   • Na końcu 4. piętra winda na dach. Złodziej, który przeszedł cały budynek, dostaje na dachu
//     jednorazową lotnię (raz na „towar” – do ponownego zatowarowania jubilera).
//   • Jubiler zatowarowuje się po jewelerRestockSec od pierwszej rozbitej gabloty.
import { TEAMS } from '../../shared/config.js';
import { dist, rayAabb, sameFloor } from '../../shared/geom.js';
import * as JW from '../../shared/jeweler.js';
import * as heat from './heat.js'; // v69

const fmt = (v) => '$' + Math.round(v).toLocaleString('pl-PL');
const J = (g) => g.map.jeweler;

export function initJeweler(g) {
  if (!J(g)) return;
  g.jeweler = { hits: J(g).crates.map(() => 0), alerted: false, live: false, quietAt: 0, firstAt: 0, gliders: new Set(), no: 0 };
}

export const floorOf = (g, p) => (p.vehicleId ? -1 : JW.floorAt(J(g), p.x, p.z, p.y));

// [E] na schodach / przy windzie (także na dachu). Zwraca true, jeśli coś zrobiono.
export function use(g, p) {
  const JJ = J(g);
  if (!JJ || p.state !== 'alive' || p.vehicleId || p.stunnedUntil > g.now) return false;
  if (JW.nearRoofLift(JJ, p.x, p.z, p.y)) { // dach → 4. piętro
    const a = JW.arrivalPoint(JJ, JJ.lift);
    g.teleport(p, a.x, JJ.levels[4], a.z, p.yaw);
    g.notifyPlayer(p, { kind: 'info', text: 'Winda: 4. piętro (lasery!).' });
    return true;
  }
  const f = floorOf(g, p);
  if (f < 0) return false;
  const s = JW.spotNear(JJ, f, p.x, p.z);
  if (!s) return false;
  if (s.kind === 'liftUp') return liftUp(g, p);
  const a = JW.arrivalPoint(JJ, s.at);
  g.teleport(p, a.x, JJ.levels[s.to], a.z, p.yaw);
  g.notifyPlayer(p, { kind: 'info', text: s.to === 0 ? 'Parter – hol jubilera.' : `${s.to}. piętro${s.to >= 3 ? ' – uwaga na lasery!' : ''}` });
  return true;
}

function liftUp(g, p) {
  const JJ = J(g), M = g.jeweler;
  g.teleport(p, JJ.lift.x + 1.6, JJ.roofY, JJ.lift.z - 1.6, Math.PI * 0.75);
  if (p.team !== TEAMS.THIEVES) { g.notifyPlayer(p, { kind: 'info', text: 'Dach Wieży Wschodniej. Złodzieje uciekają stąd na lotniach!' }); return true; }
  const inv = g._inventory;
  if (inv.hasItem(p, 'hangglider') || inv.hasItem(p, 'paraglider')) {
    g.notifyPlayer(p, { kind: 'info', text: 'Jesteś na dachu. Masz już czym lecieć – zejdź z krawędzi dachu!' });
  } else if (M.gliders.has(p.id)) {
    g.notifyPlayer(p, { kind: 'error', text: 'Swoją lotnię już dostałeś. Następna będzie po zatowarowaniu jubilera – bez lotni skok z dachu to śmierć! Zjedź windą [E].', ttl: 10 });
  } else {
    M.gliders.add(p.id);
    if (!inv.addItem(p, 'hangglider', 1)) {
      inv.dropAt(g, 'hangglider', 1, p.x, p.y, p.z);
      g.notifyPlayer(p, { kind: 'info', text: 'Brak miejsca w ekwipunku – lotnia leży obok ciebie na dachu.' });
    }
    g.notifyPlayer(p, { kind: 'missionDone', text: 'Przeszedłeś cały budynek! Na dachu czeka JEDNORAZOWA LOTNIA – zejdź z krawędzi dachu, a rozłoży się sama. ‹fwd›/‹back› szybciej / wolniej, kierunek myszką.', ttl: 14 });
    g.notifyTeam(TEAMS.THIEVES, { kind: 'teamLoot', text: `${p.name} przeszedł lasery jubilera i ucieka z dachu na lotni!` });
  }
  return true;
}

// ---------------------------------------------------------------- biżuteria w ekwipunku (v42)
const priceOf = (g, id) => JW.jewelPrice(id, g.cfg.jewelerCrateValue);
const isJewel = (e) => !!e && !!JW.KIND_BY_ID[e.id];
export function jewelValue(g, p) { return p.inv.reduce((v, e) => v + (isJewel(e) ? e.qty * priceOf(g, e.id) : 0), 0); }
// Zabiera całą biżuterię (sprzedaż, zatrzymanie, śmierć). Zwraca jej wartość.
export function takeJewels(g, p) {
  const v = jewelValue(g, p);
  p.inv.forEach((e, i) => { if (isJewel(e)) g._inventory.takeFromSlot(p, i); });
  p.jwLoot = p.jwBase = p.jwExtra = 0;
  return v;
}

// Uderzenie łomem (z combat.shoot). Zwraca true, jeśli trafiono gablotę.
export function crowbarHit(g, p, ox, oy, oz, dx, dy, dz, range) {
  const JJ = J(g), M = g.jeweler;
  if (!JJ || p.team !== TEAMS.THIEVES) return false;
  const f = floorOf(g, p);
  if (!JW.CRATE_FLOORS.includes(f)) return false;
  let best = null, bt = Infinity;
  for (const c of JJ.crates) {
    if (c.f !== f || M.hits[c.i] >= g.cfg.jewelerCrateHits) continue;
    if (JW.caseDist(c, p.x, p.z) > JW.CRATE_REACH) continue;
    const hx = JW.CASE_L / 2 + 0.25, hz = JW.CASE_D / 2 + 0.25;
    const t = rayAabb(ox, oy, oz, dx, dy, dz, c.x - hx, c.y, c.z - hz, c.x + hx, c.y + JW.CRATE_H + 0.4, c.z + hz);
    if (t >= 0 && t <= range + 1.4 && t < bt) { bt = t; best = c; }
  }
  if (!best) return false;
  const why = g._squads.denied(g, p, 'jeweler'); if (why) { g.notifyPlayer(p, { kind: 'error', text: why }); return true; } // v74
  g._squads.claim(g, p, 'jeweler');
  const need = g.cfg.jewelerCrateHits;
  M.hits[best.i]++;
  g.fx({ k: 'crate', i: best.i, h: M.hits[best.i], x: best.x, y: best.y + JW.CRATE_H, z: best.z });
  if (M.hits[best.i] < need) { g.notifyPlayer(p, { kind: 'info', text: `Gablota (${best.name}): ${M.hits[best.i]}/${need}` }); return true; }
  g.stats.jeweler = (g.stats.jeweler || 0) + 1;
  p.flaggedUntil = Math.max(p.flaggedUntil || 0, g.now + 20);
  heat.add(g, p, g.cfg.heat.jewelerCase + (M.live ? 0 : g.cfg.heat.jewelerAlarm));
  g.notifyPlayer(p, { kind: 'info', text: `Szyba rozbita – ${best.name}! Naciśnij [E], żeby zebrać łup.` });
  if (!M.live) { // v66: nowy alarm także wtedy, gdy poprzedni napad już się skończył, a gabloty jeszcze nie są uzupełnione
    if (!M.alerted) { M.alerted = true; M.firstAt = g.now; M.no++; p.heistsDone++; g.stats.heists++; }
    M.live = true; M.quietAt = 0;
    g.notifyTeam(TEAMS.POLICE, { kind: 'heistAlert', src: 'jeweler', text: `ALARM! Napad na jubilera w Wieży Wschodniej (Jastrzębie Miasto)! Złodzieje rozbijają gabloty na piętrach – ucieczka możliwa z dachu.`, x: JJ.x, z: JJ.z, ttl: 45 });
    g.notifyTeam(TEAMS.THIEVES, { kind: 'warn', text: `${p.name} rozbił pierwszą gablotę u jubilera – policja dostała alarm!` });
    for (const q of g.players.values()) if (q.team === TEAMS.THIEVES && floorOf(g, q) >= 0) q.flaggedUntil = Math.max(q.flaggedUntil || 0, g.now + 30);
  }
  return true;
}

// [E] przy rozbitej gablocie: cała zawartość do ekwipunku (tylko raz – kto pierwszy, ten lepszy).
// Stan gabloty w M.hits: 0…need−1 uderzenia, need = rozbita z łupem, need+1 = pusta.
export function collect(g, p) {
  const JJ = J(g), M = g.jeweler;
  if (!JJ || p.team !== TEAMS.THIEVES || p.state !== 'alive' || p.vehicleId || p.stunnedUntil > g.now) return false;
  const f = floorOf(g, p), need = g.cfg.jewelerCrateHits;
  if (!JW.CRATE_FLOORS.includes(f)) return false;
  const c = JW.crateNear(JJ, f, p.x, p.z);
  if (!c || M.hits[c.i] !== need) return false;
  const why = g._squads.denied(g, p, 'jeweler'); if (why) { g.notifyPlayer(p, { kind: 'error', text: why }); return true; } // v74
  const k = JW.KIND_BY_ID[c.kind], value = k.qty * priceOf(g, k.id);
  if (!g._inventory.addItem(p, k.id, k.qty)) { g.notifyPlayer(p, { kind: 'error', text: 'Ekwipunek jest pełny – wyrzuć coś [TAB].' }); return true; }
  M.hits[c.i] = need + 1;
  p.jwBase = (p.jwBase || 0) + value; p.jwExtra = (p.jwExtra || 0) + value * (g._squads.jewelMul(g, p) - 1); // v74: premia za ekipę, płaci ją lombard
  p.jwLoot = (p.jwLoot || 0) + value; // v20b: łup z trwającego napadu (dla nagrody policji)
  g.fx({ k: 'jwTake', x: c.x, y: c.y + JW.CRATE_H, z: c.z });
  const left = M.hits.filter((h) => h <= need).length;
  g.notifyPlayer(p, { kind: 'loot', text: `Zebrano: ${k.item} ×${k.qty} (wartość ${fmt(value)}, zostało gablot: ${left}/${JJ.crates.length}). Sprzedasz to w lombardzie.` });
  if (!left) g.notifyTeam(TEAMS.THIEVES, { kind: 'teamLoot', text: `Jubiler wyczyszczony – wszystkie ${JJ.crates.length} gabloty puste! Uciekajcie przez lasery na dach po lotnie.` });
  return true;
}

// Lombard, w którym stoi gracz (te same miejsca, które można okraść).
export function pawnNear(g, p) {
  return g.map.targets.find((t) => t.type === 'pawn' && dist(p.x, p.z, t.x, t.z) <= t.r && sameFloor(p, t)) || null;
}

// [E] w lombardzie: sprzedaje całą biżuterię za gotówkę. quiet = bez komunikatów, gdy nie ma czego sprzedać.
export function sell(g, p, quiet = false) {
  if (p.team !== TEAMS.THIEVES || p.state !== 'alive' || p.vehicleId || p.stunnedUntil > g.now) return false;
  const t = pawnNear(g, p);
  if (!t) return false;
  if (!jewelValue(g, p)) { if (!quiet) g.notifyPlayer(p, { kind: 'error', text: 'Nie masz biżuterii na sprzedaż.' }); return false; }
  if (g.heists.has(t.id)) { g.notifyPlayer(p, { kind: 'error', text: 'Trwa napad na ten lombard – teraz nic tu nie sprzedasz.' }); return true; }
  const n = p.inv.reduce((s, e) => s + (isJewel(e) ? e.qty : 0), 0), own = jewelValue(g, p), bonus = Math.round((p.jwExtra || 0) * Math.min(1, own / (p.jwBase || own))), v = takeJewels(g, p) + bonus;
  p.money += v; p.stolen += v; g.stats.totalLoot += v;
  g.notifyPlayer(p, { kind: 'loot', text: `Lombard: sprzedano biżuterię (${n} szt.) za ${fmt(v)}. Zanieś gotówkę do sejfu!` });
  if (bonus) g.notifyPlayer(p, { kind: 'loot', text: `W tym premia za ekipę: ${fmt(bonus)}.` });
  return true;
}

// v24: lądowanie na lotni = koniec napadu na jubilera. Złodziej zostaje z biżuterią, którą zebrał, a łup przestaje
// się liczyć jako „trwający napad” (nagroda policji jak za zwykłą gotówkę).
export function landed(g, p) {
  const M = g.jeweler;
  if (p.team !== TEAMS.THIEVES) return;
  const got = Math.max(0, Math.min(p.jwLoot || 0, jewelValue(g, p)));
  p.jwLoot = 0;
  if (!got) return;
  g.stats.jewelerEscapes = (g.stats.jewelerEscapes || 0) + 1;
  g.notifyPlayer(p, { kind: 'missionDone', text: `Napad na jubilera zakończony! Uciekłeś z biżuterią wartą ${fmt(got)}. Sprzedaj ją w lombardzie [E]!`, ttl: 12 });
  g.notifyTeam(TEAMS.THIEVES, { kind: 'teamLoot', text: `${p.name} uciekł od jubilera na lotni z łupem wartym ${fmt(got)}.` });
  const last = M.live && ![...g.players.values()].some((q) => q !== p && robbing(g, q)); // w wieży nikogo już nie ma – koniec alarmu
  if (last) M.live = false;
  g.notifyTeam(TEAMS.POLICE, { kind: 'heistEnd', end: last ? 'jeweler' : undefined, text: `Złodziej uciekł z Wieży Wschodniej na lotni z łupem wartym ${fmt(got)}!`, x: p.x, z: p.z });
}

// v66: czy złodziej bierze jeszcze udział w napadzie: jest w wieży, na jej dachu albo leci stamtąd z łupem
export function robbing(g, p) {
  if (!p || p.team !== TEAMS.THIEVES || p.state === 'jailed' || !p.connected || p.vehicleId) return false; // powalony w wieży też się liczy
  const JJ = J(g), onRoof = p.y > JJ.roofY - 1.5 && Math.abs(p.x - JJ.x) <= JJ.half && Math.abs(p.z - JJ.z) <= JJ.half;
  return floorOf(g, p) >= 0 || onRoof || ((p.glide || p.fall) && p.jwLoot > 0);
}
export const QUIET_SEC = 3; // tyle sekund bez złodziei w wieży = koniec napadu (stanie w drzwiach nie przełącza alarmu w kółko)
function updateAlarm(g, now) {
  const M = g.jeweler; if (!M.live) return;
  if ([...g.players.values()].some((p) => robbing(g, p))) { M.quietAt = 0; return; }
  if (!M.quietAt) M.quietAt = now;
  if (now - M.quietAt < QUIET_SEC) return;
  M.live = false;
  g.notifyTeam(TEAMS.POLICE, { kind: 'heistEnd', end: 'jeweler', text: 'Napad na jubilera zakończony – w Wieży Wschodniej nie ma już złodziei.' });
}

export function update(g, now) {
  const JJ = J(g), M = g.jeweler;
  if (!JJ) return;
  if (M.alerted && now - M.firstAt >= g.cfg.jewelerRestockSec) {
    M.hits = M.hits.map(() => 0); M.alerted = M.live = false; M.firstAt = 0; M.gliders.clear();
    g.notifyAll({ kind: 'info', end: 'jeweler', text: 'Jubiler w Wieży Wschodniej znów ma pełne gabloty.' });
  }
  updateAlarm(g, now);
  // lasery (3. i 4. piętro) – v66: na policjantów działają tak samo jak na złodziei
  for (const p of g.players.values()) {
    if (p.npc || p.state !== 'alive' || !p.connected || p.vehicleId) continue;
    const f = floorOf(g, p);
    if (!JW.LASER_FLOORS.includes(f) || (p.laserSafeUntil || 0) > now) continue;
    // v22: tolerancja na opóźnienie sieci – lasery sprawdzamy w chwili sprzed jewelerLaserGrace s
    // (pozycja i skok gracza docierają do serwera z opóźnieniem; klient rysuje lasery w czasie serwera)
    const l = JW.laserHit(JJ, f, now - g.cfg.jewelerLaserGrace, p.x, p.z, p.jh || 0, !!p.crouch);
    if (l) laserHit(g, p, f, l);
  }
}

function laserHit(g, p, f, l) {
  const JJ = J(g), lane = JW.laneAt(JJ, f, p.x, p.z);
  const back = lane ? lane.start : JW.arrivalPoint(JJ, JJ.start[f]); // v22: powrót na początek pasa (checkpoint)
  p.laserSafeUntil = g.now + 1.2;
  g.fx({ k: 'laser', x: p.x, y: p.y + 1, z: p.z });
  g._combat.applyDamage(g, p, g.cfg.jewelerLaserDamage, null, { laser: true });
  if (p.state !== 'alive') return;
  g.teleport(p, back.x, JJ.levels[f], back.z, p.yaw);
  const how = { low: 'niska wiązka – przeskocz ją [Spacja]', high: 'wysoka wiązka – przejdź pod nią na kucaka [C]', wall: 'ściana laserów – obejdź ją wolną stroną korytarza' }[l.t];
  g.notifyPlayer(p, { kind: 'downed', text: `Laser! −${g.cfg.jewelerLaserDamage} HP, wracasz na początek tego korytarza (${how}).` });
}

export function snapshotCommon(g) {
  const M = g.jeweler; if (!M) return undefined;
  return { c: M.hits.join(''), al: M.live ? 1 : 0, rs: M.alerted ? Math.max(0, Math.ceil(M.firstAt + g.cfg.jewelerRestockSec - g.now)) : 0 };
}
