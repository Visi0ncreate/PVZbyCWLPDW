// Postacie graczy: modele policjanta i złodzieja (client/models/police.glb, thief.glb – źródło w tools/characters).
// v53: chód, bieg, kucanie, skok, stanie i celowanie liczy gait.js. Z pliku używane są klipy Sit (motocykl), Downed, Reload,
// Melee, Cuffed, Salute i jedna klatka Weapon_Idle (chwyt broni); starych klipów chodu gra już nie odtwarza.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { ASSETS } from './assets.js';
import { tumblePose } from './tumble.js';
import { TEAM_BONES, makeSkeleton, newGait, gunHold, solveGait, solveClimb, overlayClip, restPose, fadeFrom, applyFade } from './gait.js';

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
  if (opts.seed != null) for (const { object } of model.getObjectByName('RigBody').levels) object.geometry = toned(object.geometry, Math.abs(Math.floor(opts.seed)) % SKINS.length);
  // broń trzymana w gnieździe Weapon_R (przód lufy = +Z, góra = +Y przy chwycie oburącz)
  const socket = model.getObjectByName('Weapon_R') || model.getObjectByName('Hand_R');
  const mount = new THREE.Group(); socket.add(mount);
  // przedmioty trzymane jedną ręką (pałka, łom, kajdanki…): w dłoni, czubkiem do przodu i lekko w dół
  const hand = model.getObjectByName('Hand_R');
  const handMount = new THREE.Group(); handMount.position.copy(socket.position); handMount.rotation.x = 0.35; hand.add(handMount);
  root.userData = {
    rig: true, glb: true, model, clips: C.clips, mount, gunMount: mount, handMount, weapon: null, weaponModel: null, melee: true,
    headTopY: C.top + 0.06, skel: makeSkeleton(model, TEAM_BONES), gait: newGait(opts.seed ?? Math.random() * 100), ov: {},
  };
  root.userData.hold = gunHold(root.userData, root.userData.skel, C.clips.Weapon_Idle);
  root.traverse((o) => { if (o.isMesh && !o.material.transparent) o.castShadow = true; });
  return root;
}

export function setRigWeapon(ch, model, buildFn) {
  const u = ch.userData;
  if (u.weaponModel === model) return;
  if (u.weapon) u.weapon.removeFromParent();
  u.melee = !model || ['baton', 'crowbar', 'cuffs', 'medkit', 'lockpick', 'key', 'paraglider', 'hangglider'].includes(model) || model.startsWith('jw_');
  u.mount = u.melee ? u.handMount : u.gunMount;
  u.weapon = model ? buildFn(model) : null;
  if (u.weapon) { u.mount.add(u.weapon); u.weapon.traverse((o) => { if (o.isMesh) o.castShadow = true; }); }
  u.weaponModel = model;
}

// a: { speed, recoil, reload (0..1 lub -1), melee (0..1), downed, seated, driver, noAim,
//      crouch, air (w powietrzu), jailed (skute ręce), salute, pitch (pochylenie kamery – celowanie w górę/dół), aim (celuje PPM),
//      climb (drabina albo burta łodzi – patrz solveClimb w gait.js),
//      turn (kierunek ruchu względem przodu), carry (niesie / pcha coś przed sobą), snap (bez płynnego przejścia) }
// v43: poza w locie (a.fly) – 'hang': leży pod lotnią, ręce na drążku; 'para': siedzi w uprzęży, ręce na sterówkach.
// Kości: obrót ramienia wokół X od „ręka w dół” (0) przez „do przodu” (−90°) do „w górę” (−180°).
const _e = new THREE.Euler();
const FLY = {
  hang: { arm: -2.17, out: 0.2, fore: -0.35, neck: -0.6, head: -0.55, pos: [0, 1.42, -1.12], tilt: 1.5 },
  para: { arm: -2.75, out: 0.2, fore: -0.4, neck: 0.05, head: 0, pos: [0, 0, 0], tilt: -0.16 },
};
// v46: pływanie – kraul (ręce na zmianę, nogi biją), a w miejscu pionowe utrzymywanie się na wodzie
function swimPose(u, dt, sp) {
  const bone = (n) => (u.bones ||= {})[n] ||= u.model.getObjectByName(n), set = (n, x, y = 0, z = 0) => bone(n)?.quaternion.setFromEuler(_e.set(x, y, z));
  const k = u.swimK = approach(u.swimK || 0, clamp01((sp - 0.4) / 1.2), dt * 4), t = u.swimT = (u.swimT || 0) + dt * (2.6 + sp * 1.1), mix = (a, b) => a + (b - a) * k;
  for (const [s, q] of [['L', 1], ['R', -1]]) {
    const p = t + (q > 0 ? 0 : Math.PI), kick = Math.sin(t * 2.2 + (q > 0 ? 0 : Math.PI));
    set('UpperArm_' + s, k > 0.5 ? -(p % (Math.PI * 2)) : -1.0 + Math.sin(t) * 0.25, 0, q * mix(0.75, 0.12)); set('LowerArm_' + s, mix(-0.5, -0.25 - 0.35 * Math.max(0, Math.sin(p)))); set('Hand_' + s, 0);
    set('UpperLeg_' + s, mix(-0.35 + kick * 0.3, kick * 0.28)); set('LowerLeg_' + s, mix(0.6 - kick * 0.25, 0.22 - kick * 0.15)); set('Foot_' + s, mix(0.3, 0.8));
  }
  set('Spine', 0); set('Chest', 0, Math.sin(t) * 0.12 * k); set('Neck', -0.45 * k); set('Head', -0.45 * k);
  u.model.rotation.x = mix(0.12, 1.42); u.model.position.set(0, mix(-0.28, 1.0) + Math.sin(t * 0.8) * 0.04, mix(0, -0.9));
}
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
  const u = ch.userData, small = ['pistol', 'revolver', 'taser'].includes(u.weaponModel), S = u.skel, C = u.clips, G = u.gait, down = a.downed && !a.seated && !a.fly, seat = !!a.seated || a.fly === 'para';
  const key = a.climb ? 'climb' : a.fly || (seat ? 'sit' + (a.car || '') : down ? 'down' : 'foot');
  fadeFrom(u, S, key, a.snap ? 0 : down ? 0.42 : key === 'foot' ? 0.3 : key === 'tumble' ? 0.12 : 0.22);
  const armed = !u.melee && !a.noAim && !a.driver && !down && !a.jailed && !a.fly && !a.climb, rel = a.reload >= 0 && armed;
  if (a.climb) solveClimb(S, G, dt, a.climb); // v55: drabina, burta łodzi
  else if (a.fly && !seat) restPose(S); // pływanie i lotnia: dalej ustawia swimPose / flyPose
  else {
    const yaw = Math.abs(ch.rotation.x) + Math.abs(ch.rotation.z) < 1e-3 && key === 'foot' ? ch.rotation.y : null; // w aucie i na motorze stopy nie „zostają” na ziemi
    if (key === 'foot' || seat && armed) solveGait(S, G, dt, seat ? { gun: true, aim: a.aim, recoil: a.recoil, pitch: 0, busy: rel, small } : { ...a, gun: armed, busy: rel, small }, u.hold, yaw);
    if (seat) overlayClip(u, C[armed ? 'Sit:lower' : 'Sit'], G.t, 1); // pasażer z bronią: nogi siedzą, ręce trzymają broń
    if (seat && !armed) G.t += dt;
    if (down) { G.t += dt; overlayClip(u, C.Downed, G.t, 1); }
  }
  if (key !== 'foot') { G.vx = G.vz = 0; G.airT = 0; G.air = 0; G.step = -1; G.lag.L = G.lag.R = 0; }
  // ręce: przeładowanie, cios, kajdanki, salut – wchodzą i schodzą płynnie
  const o = u.ov, arm = (n, on, time, rate = 14, out = rate) => { o[n] = approach(o[n] || 0, on ? 1 : 0, dt * (on ? rate : out)); if (on) o[n + 'T'] = time; if (!down) overlayClip(u, C[n + ':arms'], o[n + 'T'] || 0, o[n] > 0.98 ? 1 : o[n]); };
  arm('Reload', rel, clamp01(a.reload) * (C.Reload?.duration || 1)); arm('Melee', a.melee > 0, (1 - clamp01(a.melee)) * (C.Melee?.duration || 1) * 0.999, 30, 9);
  arm('Cuffed', a.jailed, G.t); arm('Salute', a.salute && !rel && !(a.melee > 0), o.sal = a.salute ? Math.min((o.sal || 0) + dt, C.Salute?.duration || 0) : 0);
  // odrzut i błysk
  if (u.weapon) {
    u.weapon.position.z = -(a.recoil || 0) * 0.03;
    if (u.weapon.userData.flash) u.weapon.userData.flash.visible = (a.recoil || 0) > 0.7;
  }
  u.model.rotation.x = 0; u.model.position.set(0, 0, 0);
  if (a.fly === 'swim') { swimPose(u, dt, a.speed || 0); if (a.melee > 0) overlayClip(u, C['Melee:arms'], o.MeleeT || 0, 1); } // v55: cios łomem w wodzie
  else if (a.fly === 'tumble') tumblePose(u, a.tumble, a.tumbleDur); // v68
  else if (a.fly) flyPose(u, a.fly);
  else if (a.car) carPose(u, a.car, a.steer, a.recline, a.low);
  applyFade(u, S, dt);
}
