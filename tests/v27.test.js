// v27: policyjny traktor od Łysego, odstępy między specjalnymi miejscami w miastach, strzelanie pasażera przez okno.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGame } from './helpers.js';
import { generateMap, heightAt } from '../shared/map.js';
import { VEHICLE_BY_ID, vehiclesForTeam, LIMITED_VEHICLES, windowPos, windowSeat, canWindowShoot } from '../shared/vehicles.js';
import { footPoint, platY, boardWorld, CLIMB_SEC } from '../shared/lysy.js';
import { tunable } from '../shared/tuning.js';

const map = generateMap();
const LY = map.lysy;

function climbUp(ctx, pid, b) {
  const { game, place, advance, P } = ctx;
  const f = footPoint(b); place(pid, f.x, f.z);
  game.handle(pid, { t: 'lysy', a: 'climb' });
  advance(CLIMB_SEC + 0.1);
  assert.equal(P(pid).perch, b.i, 'stoi na pomoście');
  const p = P(pid), c = boardWorld(b, 0, 0.9);
  for (let k = 0; k < 20; k++) { game.clock.t += 0.05; game.handle(pid, { t: 'st', seq: p.tpSeq, x: p.x + (c.x - p.x) * 0.3, y: platY(b), z: p.z + (c.z - p.z) * 0.3, yaw: 0 }); }
}

test('traktor policyjny: limitowany, tylko dla policji, da się go tuningować', () => {
  const t = VEHICLE_BY_ID.l_ursus_p;
  assert.ok(t && t.team === 'police' && t.limited && t.price == null);
  assert.equal(t.maxSpeed, VEHICLE_BY_ID.l_ursus.maxSpeed);
  assert.ok(LIMITED_VEHICLES.includes(t));
  assert.ok(!vehiclesForTeam('police').some((v) => v.id === 'l_ursus_p'), 'nie ma go w salonie');
  assert.ok(tunable(t));
});

test('misja Łysego: policjant, który zerwał plakat, odbiera u Łysego traktor (raz); bez zasług – nic', () => {
  const ctx = makeGame();
  const { game, P, place, advance, evs } = ctx;
  // bez zasług Łysy nic nie daje
  place('c1', LY.npc.x, LY.npc.z + 1); game.handle('c1', { t: 'lysy', a: 'accept' });
  assert.ok(!P('c1').garage.has('l_ursus_p'));
  // złodziej bierze zlecenie i wiesza plakat
  place('t0', LY.npc.x, LY.npc.z + 1); game.handle('t0', { t: 'lysy', a: 'accept' });
  const b = LY.boards[0];
  climbUp(ctx, 't0', b);
  game.handle('t0', { t: 'lysy', a: 'hang' });
  advance(game.cfg.lysyHangSec + 0.2);
  assert.ok(game.lysy.posted[b.i]);
  game.handle('t0', { t: 'lysy', a: 'climb' }); advance(CLIMB_SEC + 0.2);
  place('t0', LY.npc.x + 40, LY.npc.z);
  // policjant zrywa plakat
  climbUp(ctx, 'c0', b);
  game.handle('c0', { t: 'lysy', a: 'hang' });
  advance(game.cfg.lysyTearSec + 0.2);
  assert.ok(!game.lysy.posted[b.i], 'plakat zerwany');
  assert.ok(game.lysy.stoppers.has('c0'));
  assert.ok(evs('c0', 'missionDone').some((e) => /willi/.test(e.text)), 'dostał wskazówkę: jedź do Łysego');
  game.handle('c0', { t: 'lysy', a: 'climb' }); advance(CLIMB_SEC + 0.2);
  // snapshot mówi klientowi, że może odebrać
  // u Łysego: traktor do garażu i przed willą
  place('c0', LY.npc.x, LY.npc.z + 1);
  game.handle('c0', { t: 'lysy', a: 'accept' });
  const cop = P('c0');
  assert.ok(cop.garage.has('l_ursus_p'), 'traktor w garażu');
  const v = game.vehicles.get(cop.activeVehicle);
  assert.equal(v.def, 'l_ursus_p'); assert.equal(v.team, 'police');
  assert.ok(Math.hypot(v.x - LY.tractor.x, v.z - LY.tractor.z) < 30, 'stoi przed willą');
  // drugi raz – nie
  const n = game.vehicles.size;
  game.handle('c0', { t: 'lysy', a: 'accept' });
  assert.equal(game.vehicles.size, n);
  // misja złodziei trwa dalej (zlecenie nie przepadło)
  assert.equal(game.lysy.state, 'active');
});

test('misja Łysego: powalenie / skucie złodzieja z misji też liczy się jako powstrzymanie', () => {
  const ctx = makeGame();
  const { game, P, place } = ctx;
  place('t0', LY.npc.x, LY.npc.z + 1); game.handle('t0', { t: 'lysy', a: 'accept' });
  // złodziej spoza misji – nie liczy się
  game._mission.noteThiefDowned(game, P('t1'), P('c1'));
  assert.ok(!game.lysy.stoppers.has('c1'));
  game._mission.noteThiefDowned(game, P('t0'), P('c1'));
  assert.ok(game.lysy.stoppers.has('c1'));
  // skucie
  game._arrests.arrest(game, P('t0'), P('c0'));
  assert.ok(game.lysy.stoppers.has('c0'));
});

test('policyjny traktor: wyjazd z garażu komendy i tuning', () => {
  const ctx = makeGame({ thieves: 1, police: 1 });
  const { game, P, place } = ctx;
  const cop = P('c0'); cop.garage.add('l_ursus_p'); cop.money = 100000;
  const z = game.map.bases.police.garage.zone;
  place('c0', z.x, z.z);
  game.handle('c0', { t: 'tune', id: 'l_ursus_p', part: 'e' });
  assert.equal(cop.tuning.l_ursus_p.e, 1);
  game.handle('c0', { t: 'spawnVehicle', id: 'l_ursus_p' });
  const v = game.vehicles.get(cop.activeVehicle);
  assert.equal(v.def, 'l_ursus_p');
  assert.equal(v.tune.e, 1);
});

test('mapa: specjalne miejsca w miastach są od siebie odsunięte', () => {
  const pts = [];
  for (const t of map.targets) if (t.townId != null) pts.push({ n: t.name, town: t.area, x: t.x, z: t.z });
  for (const c of Object.values(map.cityShops)) pts.push({ n: c.name, town: c.town, x: c.x, z: c.z });
  for (const c of map.cityGarages) pts.push({ n: 'garaż', town: c.town, x: c.x, z: c.z });
  for (const b of LY.boards) pts.push({ n: 'billboard', town: b.town, x: b.x, z: b.z });
  for (const w of map.towers) pts.push({ n: w.name, town: 'Jasło', x: w.x, z: w.z, tower: true });
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
    const a = pts[i], b = pts[j];
    if (a.town !== b.town || (a.tower && b.tower)) continue;
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    assert.ok(d >= 70, `${a.n} i ${b.n} (${a.town}) za blisko: ${d.toFixed(0)} m`);
  }
});

// --- strzelanie przez okno ---
function carWith(ctx, defId, x, z, yaw = 0) {
  const { game } = ctx;
  const def = VEHICLE_BY_ID[defId];
  const v = { id: game.nextVehicleId++, def: defId, team: def.team, owner: 'c0', x, y: heightAt(game.map, x, z), z, yaw, speed: 0, lean: 0, pitch: 0, roll: 0,
    hp: def.hp, driver: null, occupants: new Array(def.seats).fill(null), siren: false, locked: false };
  game.vehicles.set(v.id, v);
  return v;
}
function findOpen(game) {
  // pusty kawałek pola: 60 m bez budynków
  for (let x = -1200; x < 1200; x += 37) for (let z = -1200; z < 1200; z += 41) {
    const y = heightAt(game.map, x, z);
    if (y < 2 || !game.map.buildings.every((b) => Math.hypot(b.x - x, b.z - z) > 70)) continue;
    if ([[-30, 0], [30, 0], [0, 30], [0, -30]].every(([a, c]) => Math.abs(heightAt(game.map, x + a, z + c) - y) < 2)) return { x, z };
  }
  throw new Error('brak pustego pola');
}

test('pasażer strzela przez okno swojej burty; kierowca nie; wychylony pasażer jest do trafienia', () => {
  const ctx = makeGame({ thieves: 1, police: 2 });
  const { game, P, place, advance } = ctx;
  const o = findOpen(game);
  const v = carWith(ctx, 'p_sedan', o.x, o.z, 0); // przodem na +z, prawa burta = −x
  place('c0', o.x + 1, o.z); game.handle('c0', { t: 'enter', id: v.id });
  place('c1', o.x + 1, o.z); game.handle('c1', { t: 'enter', id: v.id });
  assert.equal(v.driver, 'c0'); assert.equal(v.occupants.indexOf('c1'), 1);
  const def = VEHICLE_BY_ID.p_sedan;
  assert.ok(canWindowShoot(def, 1) && !canWindowShoot(def, 0));
  assert.equal(windowSeat(def, 1).side, 1);
  const th = place('t0', o.x - 15, o.z); th.hp = 100; // po prawej stronie auta
  const cop = P('c1'); cop.weapons.glock = { mag: 17, reserve: 48 }; cop.cur = 'glock';
  const wp = windowPos(v, def, 1, 0.45);
  const shot = (pid, target) => { const p = P(pid); p.lastShot = 0; game.handle(pid, { t: 'shoot', ox: wp.x, oy: wp.y + 0.15, oz: wp.z, dx: target.x - wp.x, dy: target.y + 1.0 - wp.y - 0.15, dz: target.z - wp.z }); };
  shot('c1', th);
  assert.ok(th.hp < 100, 'trafiony przez okno');
  assert.ok(cop.windowUntil > game.now, 'pasażer wychylony');
  // przez lewą burtę (przez kierowcę) – nie
  const hp1 = th.hp; place('t0', o.x + 15, o.z); advance(0.6);
  shot('c1', th);
  assert.equal(th.hp, hp1, 'nie strzela przez drugą stronę auta');
  // kierowca nie strzela
  P('c0').weapons.glock = { mag: 17, reserve: 48 }; P('c0').cur = 'glock';
  place('t0', o.x - 15, o.z); advance(0.6);
  shot('c0', th);
  assert.equal(th.hp, hp1);
  // złodziej trafia wychylonego pasażera; schowanego – nie
  th.weapons.revolver = { mag: 6, reserve: 24 }; th.cur = 'revolver'; th.hp = 100;
  const aimAtWindow = () => { const w2 = windowPos(v, def, 1, 0.2); th.lastShot = 0; game.handle('t0', { t: 'shoot', ox: th.x, oy: th.y + 1.4, oz: th.z, dx: w2.x - th.x, dy: w2.y - th.y - 1.4, dz: w2.z - th.z }); };
  cop.windowUntil = game.now + 1;
  const c0hp = cop.hp; aimAtWindow();
  assert.ok(cop.hp < c0hp, 'wychylony pasażer dostał');
  cop.windowUntil = 0; const c1hp = cop.hp; advance(0.6); aimAtWindow();
  assert.equal(cop.hp, c1hp, 'schowany w aucie – chroni karoseria');
  // snapshot: flaga wychylenia dla innych graczy
  cop.windowUntil = game.now + 1;
  const snap = game.snapshotFor(th, game.snapshotCommon());
  assert.equal(snap.p.find((q) => q.id === 'c1').wo, 1);
});
