// Postacie graczy: modele policjanta i złodzieja (client/models/police.glb, thief.glb – źródło w tools/characters).
// v53: chód, bieg, kucanie, skok, stanie i celowanie liczy gait.js. Z pliku używane są klipy Sit (motocykl), Downed, Reload,
// Melee, Cuffed, Salute i jedna klatka Weapon_Idle (chwyt broni); starych klipów chodu gra już nie odtwarza.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { ASSETS } from './assets.js';
import { tumblePose } from './tumble.js';
import { WEAPON_GRIPS, TOOL_GRIPS } from './weapons.js';
import { TEAM_BONES, makeSkeleton, newGait, gunHold, solveGait, solveClimb, solveSwim, solveRoll, solveDance, solveFall, overlayClip, restPose, fadeFrom, applyFade } from './gait.js';

const SKINS = [0xffffff, 0xf0e2d6, 0xdcc0aa, 0xae917c, 0x7c6355, 0xfff6ee].map((c) => new THREE.Color(c)); // mnożniki tekstury skóry
const tonedCache = new WeakMap(); // geometria → wersje z odcieniem (wspólne dla wszystkich graczy o tym odcieniu)
function toned(g, k) {
  if (!k || !g.attributes._skin) return g;
  if (!tonedCache.has(g)) tonedCache.set(g, []);
  const list = tonedCache.get(g);
  if (!list[k]) {
    const out = new THREE.BufferGeometry(), src = g.attributes.color, n = src.count, col = new Float32Array(n * 3), t = SKINS[k];
    for (const [name, a] of Object.entries(g.attributes)) out.setAttribute(name, a);
    out.setIndex(g.index);
    for (let i = 0; i < n; i++) { const s = g.attributes._skin.getX(i) > 0.5, a = src.getX(i); col.set(s ? [a * t.r, a * t.g, a * t.b] : [a, a, a], i * 3); }
    out.setAttribute('color', new THREE.BufferAttribute(col, 3)); list[k] = out;
  }
  return list[k];
}
const approach = (v, to, k) => v + (to - v) * Math.min(1, k);
const clamp01 = (x) => Math.min(1, Math.max(0, x));

export function buildRigCharacter(team, opts = {}) {
  const C = ASSETS.chars[team];
  const root = new THREE.Group();
  const model = SkeletonUtils.clone(C.scene);
  root.add(model);
  // odcień skóry zależny od gracza (stały dla danego id): mnożnik koloru na wierzchołkach skóry (_skin = 1)
  const tone = opts.seed != null ? Math.abs(Math.floor(opts.seed)) % SKINS.length : 0;
  if (opts.seed != null) for (const { object } of model.getObjectByName('RigBody').levels) object.geometry = toned(object.geometry, tone);
  // v70: wszystko trzyma się w zaciśniętej dłoni. Grip_* (z pliku): oś chwytu – Z wzdłuż trzonka w stronę kciuka, Y do kostek palców.
  const hand = model.getObjectByName('Hand_R'), gunMount = new THREE.Group(), handMount = new THREE.Group(); hand.add(gunMount, handMount);
  root.userData = {
    rig: true, glb: true, model, clips: C.clips, mount: handMount, gunMount, handMount, weapon: null, weaponModel: null, melee: true,
    headTopY: C.top + 0.06, skel: makeSkeleton(model, TEAM_BONES), gait: newGait(opts.seed ?? Math.random() * 100), ov: {},
  };
  const u = root.userData; u.hold = gunHold(u, u.skel, C.clips.Weapon_Idle);
  u.bodies = (model.getObjectByName('RigBody')?.levels || []).map(({ object: o }) => ({ o, open: o.geometry, held: Object.fromEntries(Object.entries(C.held?.get(o.name) || {}).map(([n, g]) => [n, opts.seed != null ? toned(g, tone) : g])) }));
  root.traverse((o) => { if (o.isMesh && !o.material.transparent) o.castShadow = true; });
  return root;
}

export const SMALL = new Set(['pistol', 'revolver', 'taser']); // lekka broń: obie ręce wyciągnięte do przodu, lewa obejmuje prawą na chwycie
// Przykłada chwyt przedmiotu do osi zaciśniętej dłoni. at – punkt na przedmiocie w środku dłoni; tilt – pochylenie rękojeści do tyłu
// (broń palna) albo turn – obrót przedmiotu [x, y, z] (narzędzia, trzonek wzdłuż Z).
const _w = new THREE.Matrix4(), _g = new THREE.Matrix4();
export const gripPose = (g, out = new THREE.Matrix4()) => { const s = Math.sin(g.tilt), c = Math.cos(g.tilt); return out.set(-1, 0, 0, g.at[0], 0, -s, c, g.at[1], 0, c, s, g.at[2], 0, 0, 0, 1); };
function placeInHand(u, g, tool) {
  const n = u.model.getObjectByName(tool ? 'Grip_R' : 'Grip_Gun'); if (!n || !g) return;
  if (tool) _w.makeRotationFromEuler(_e.set(...(g.turn || [0, 0, 0]))).multiply(_g.makeTranslation(-g.at[0], -g.at[1], -g.at[2])); else gripPose(g, _w).invert();
  _w.premultiply(_g.compose(n.position, n.quaternion, n.scale)).decompose(u.mount.position, u.mount.quaternion, u.mount.scale);
  u.gun = tool ? null : u.hold && gunGrip(u, g);
}
// Dla gait.js: gdzie względem broni są nadgarstki, żeby dłonie obejmowały chwyt i łoże.
function gunGrip(u, g) {
  const S = u.skel, out = { mag: new THREE.Vector3(...g.mag), at: g.left || [0, 0, 0.2] }, L = u.model.getObjectByName('Grip_L');
  const set = (s, i, m) => { m.multiply(_g.makeRotationFromQuaternion(S.rq[i].clone().invert())); const q = new THREE.Quaternion(), p = new THREE.Vector3(); m.decompose(p, q, new THREE.Vector3()); out[s] = { p, q }; };
  set('R', 10, _w.compose(u.mount.position, u.mount.quaternion, u.mount.scale).invert().clone());
  if (L && g.cup) { // pistolet: lewa dłoń z lewej strony chwytu, palce zachodzą na palce prawej (obrót wokół rękojeści do środka)
    const m = gripPose({ at: g.left, tilt: g.tilt - g.cup[1] }, new THREE.Matrix4()).multiply(_g.makeRotationZ(-g.cup[0]));
    set('L', 7, m.multiply(_g.compose(L.position, L.quaternion, L.scale).invert()).clone());
  } else if (L) { // lewa dłoń od spodu: Z = kierunek lufy, kostki w prawo i w górę
    const [x, y, z] = g.left || [0, 0.0, 0.2], f = 0.55, c = Math.cos(f), s = Math.sin(f);
    set('L', 7, new THREE.Matrix4().set(s, -c, 0, x, c, s, 0, y, 0, 0, 1, z, 0, 0, 0, 1).multiply(_g.compose(L.position, L.quaternion, L.scale).invert()));
  }
  return out;
}

export function setRigWeapon(ch, model, buildFn) {
  const u = ch.userData;
  if (u.weaponModel === model) return;
  if (u.weapon) u.weapon.removeFromParent();
  u.melee = !model || ['baton', 'crowbar', 'cuffs', 'medkit', 'lockpick', 'key', 'paraglider', 'hangglider'].includes(model) || model.startsWith('jw_') || model.startsWith('hl_');
  u.mount = u.melee ? u.handMount : u.gunMount;
  u.weapon = model ? buildFn(model) : null;
  const fist = !model ? null : u.melee ? 'melee' : 'long'; // palce: osobna siatka na każdy chwyt (long – obie dłonie zaciśnięte)
  for (const b of u.bodies) b.o.geometry = b.held[fist] || b.open;
  if (model) placeInHand(u, u.melee ? TOOL_GRIPS[model] || TOOL_GRIPS.other : WEAPON_GRIPS[model], u.melee);
  if (u.weapon) { u.mount.add(u.weapon); u.weapon.traverse((o) => { if (o.isMesh) o.castShadow = true; }); }
  u.weaponModel = model;
}

// a: { speed, recoil, reload (0..1 lub -1), melee (0..1), downed, seated, driver, noAim,
//      crouch, air (w powietrzu), jailed (skute ręce), salute, pitch (pochylenie kamery – celowanie w górę/dół), aim (celuje PPM),
//      climb (drabina albo burta łodzi – patrz solveClimb w gait.js),
//      fall ({ t, dir, shot, seed } – v70: jak pada powalony, patrz solveFall), hurt (1..0 – drgnięcie po trafieniu),
//      roll ({ u: 0..1, turn } – v68: przewrót), dance ({ t } – taniec, t w sekundach),
//      turn (kierunek ruchu względem przodu), carry (niesie / pcha coś przed sobą), snap (bez płynnego przejścia) }
// v43: poza w locie (a.fly) – 'hang': leży pod lotnią, ręce na drążku; 'para': siedzi w uprzęży, ręce na sterówkach.
// Kości: obrót ramienia wokół X od „ręka w dół” (0) przez „do przodu” (−90°) do „w górę” (−180°).
const _e = new THREE.Euler();
const FLY = {
  hang: { arm: -2.17, out: 0.2, fore: -0.35, neck: -0.6, head: -0.55, pos: [0, 1.42, -1.12], tilt: 1.5 },
  para: { arm: -2.75, out: 0.2, fore: -0.4, neck: 0.05, head: 0, pos: [0, 0, 0], tilt: -0.16 },
};
// v50: pozycja w fotelu auta / łodzi: 'drive' – ręce na kierownicy (steer skręca), 'ride' – dłonie na udach
function carPose(u, kind, steer = 0, lean = 0, low = 0) { // low 0..1 – niski fotel: nogi wyciągnięte do przodu
  const bone = (n) => (u.bones ||= {})[n] ||= u.model.getObjectByName(n), set = (n, x, y = 0, z = 0) => bone(n)?.quaternion.setFromEuler(_e.set(x, y, z)), drive = kind === 'drive';
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    set('UpperLeg_' + s, -1.42 - low * 0.12, 0, k * 0.1); set('LowerLeg_' + s, (drive ? 0.95 : 1.15) * (1 - low * 0.7)); set('Foot_' + s, 0.15 - low * 0.5);
    if (drive) { set('UpperArm_' + s, -0.88 - k * steer * 0.35, 0, k * 0.1); set('LowerArm_' + s, -0.62 + k * steer * 0.3, 0, -k * 0.18); } else { set('UpperArm_' + s, -0.42, 0, k * 0.12); set('LowerArm_' + s, -0.75, 0, -k * 0.25); }
    set('Hand_' + s, 0);
  }
  set('Spine', -0.06 - lean); set('Chest', 0); set('Neck', 0.04 + lean * 0.5); set('Head', 0.04 + lean * 0.5);
}
function flyPose(u, kind) {
  const F = FLY[kind], bone = (n) => (u.bones ||= {})[n] ||= u.model.getObjectByName(n);
  const set = (n, x, y = 0, z = 0) => bone(n)?.quaternion.setFromEuler(_e.set(x, y, z));
  for (const [s, k] of [['L', 1], ['R', -1]]) { set('UpperArm_' + s, F.arm, 0, k * F.out); set('LowerArm_' + s, F.fore); set('Hand_' + s, 0); }
  set('Neck', F.neck); set('Head', F.head); set('Spine', 0); set('Chest', 0);
  if (kind === 'hang') for (const s of ['L', 'R']) { set('UpperLeg_' + s, 0.04); set('LowerLeg_' + s, 0.06); set('Foot_' + s, 0.9); }
  u.model.rotation.x = F.tilt; u.model.position.set(...F.pos);
}

// Cała postać: ruch pieszy liczy gait.js, a klipy z pliku (siedzenie, leżenie, przeładowanie, cios, kajdanki, salut) nakładamy na wierzch.
export function animateRig(ch, dt, a) {
  const u = ch.userData, small = SMALL.has(u.weaponModel), S = u.skel, C = u.clips, G = u.gait, down = a.downed && !a.seated && !a.fly, seat = !!a.seated || a.fly === 'para';
  const roll = !a.climb && !a.fly && !down && !seat ? a.roll : null, dance = !a.climb && !a.fly && !down && !seat && !roll && !a.jailed && !a.air ? a.dance : null, key = a.climb ? 'climb' : roll ? 'roll' : dance ? 'dance' : a.fly || (seat ? 'sit' + (a.car || '') : down ? 'down' : 'foot');
  fadeFrom(u, S, key, a.snap ? 0 : down ? 0.1 : roll || key === 'tumble' ? 0.12 : key === 'swim' ? 0.45 : key === 'foot' ? 0.3 : 0.22);
  const armed = !u.melee && !a.noAim && !a.driver && !down && !a.jailed && !a.fly && !a.climb && !roll && !dance, rel = a.reload >= 0 && armed;
  if (a.climb) solveClimb(S, G, dt, a.climb); // v55: drabina, burta łodzi
  else if (roll) solveRoll(S, G, dt, roll.u, roll.turn || 0);
  else if (dance) solveDance(S, G, dt, dance.t);
  else if (a.fly === 'swim') solveSwim(S, G, dt, a.speed || 0); // v68: kraul, żabka albo utrzymywanie się w miejscu
  else if (a.fly && !seat) restPose(S); // lotnia: dalej ustawia flyPose
  else {
    const yaw = Math.abs(ch.rotation.x) + Math.abs(ch.rotation.z) < 1e-3 && key === 'foot' ? ch.rotation.y : null; // w aucie i na motorze stopy nie „zostają” na ziemi
    if (key === 'foot' || seat && armed) solveGait(S, G, dt, seat ? { gun: true, aim: a.aim, recoil: a.recoil, pitch: 0, reload: rel ? a.reload : -1, small, sit: true } : { ...a, tool: u.melee && !!u.weaponModel, gun: armed, reload: rel ? a.reload : -1, small }, u.gun && { W: u.hold, ...u.gun }, yaw);
    if (seat) overlayClip(u, C[armed ? 'Sit:lower' : 'Sit'], G.t, 1); // pasażer z bronią: nogi siedzą, ręce trzymają broń
    if (seat && !armed) G.t += dt;
    if (down) solveFall(S, G, dt, a.fall || { t: 9, dir: Math.PI }); // v70: upadek liczony na bieżąco, w stronę, z której przyszedł cios
  }
  if (key !== 'foot') { G.vx = G.vz = 0; G.airT = 0; G.air = 0; G.step = -1; G.lag.L = G.lag.R = 0; }
  // ręce: cios, kajdanki, salut – wchodzą i schodzą płynnie
  const o = u.ov, arm = (n, on, time, rate = 14, out = rate) => { o[n] = approach(o[n] || 0, on ? 1 : 0, dt * (on ? rate : out)); if (on) o[n + 'T'] = time; if (!down) overlayClip(u, C[n + ':arms'], o[n + 'T'] || 0, o[n] > 0.98 ? 1 : o[n]); };
  arm('Melee', a.melee > 0 && !(a.eyes && u.weaponModel), (1 - clamp01(a.melee)) * (C.Melee?.duration || 1) * 0.999, 30, 9);
  arm('Cuffed', a.jailed, G.t); arm('Salute', a.salute && !rel && !(a.melee > 0), o.sal = a.salute ? Math.min((o.sal || 0) + dt, C.Salute?.duration || 0) : 0);
  // odrzut i błysk
  if (u.weapon) {
    if (u.weapon.userData.flash) u.weapon.userData.flash.visible = (a.recoil || 0) > 0.7;
  }
  u.model.rotation.x = 0; u.model.position.set(0, 0, 0);
  if (a.fly === 'tumble') tumblePose(u, a.tumble, a.tumbleDur); // v68: koziołkowanie po wyskoku z auta
  else if (a.fly && a.fly !== 'swim') flyPose(u, a.fly);
  else if (a.car) carPose(u, a.car, a.steer, a.recline, a.low);
  applyFade(u, S, dt);
}
