// Postacie graczy: modele policjanta i złodzieja (client/models/police.glb, thief.glb – źródło w tools/characters).
// Animacje z pliku: Idle/Walk/Run, Crouch_Idle/Crouch_Walk, Jump i ich wersje z bronią (Weapon_*), Salute;
// dorobione: Sit (motocykl), Downed (powalony), Reload, Melee, Cuffed (areszt).
// Nogi/tułów i ręce są mieszane osobno, więc przeładowanie albo cios grają w trakcie biegu czy kucania.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { ASSETS } from './assets.js';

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
const LOCO = ['Idle', 'Walk', 'Run', 'Crouch_Idle', 'Crouch_Walk'];
const FULL = ['Jump', 'Sit', 'Downed'];
const ARMS_ONLY = ['Reload', 'Melee', 'Cuffed', 'Salute'];
const _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const approach = (v, to, k) => v + (to - v) * Math.min(1, k);

export function buildRigCharacter(team, opts = {}) {
  const C = ASSETS.chars[team];
  const root = new THREE.Group();
  const model = SkeletonUtils.clone(C.scene);
  root.add(model);
  // odcień skóry zależny od gracza (stały dla danego id): mnożnik koloru na wierzchołkach skóry (_skin = 1)
  if (opts.seed != null) for (const { object } of model.getObjectByName('RigBody').levels) object.geometry = toned(object.geometry, Math.abs(Math.floor(opts.seed)) % SKINS.length);
  const mixer = new THREE.AnimationMixer(model);
  const act = {};
  const add = (key, clip, manual = false) => {
    if (!clip) return;
    const a = mixer.clipAction(clip); a.play(); a.setEffectiveWeight(0);
    if (manual) a.timeScale = 0; // czas ustawiany ręcznie (skok, przeładowanie, cios)
    act[key] = a;
  };
  for (const n of LOCO) for (const pre of ['', 'Weapon_']) for (const part of ['lower', 'arms']) add(`${pre}${n}:${part}`, C.clips[`${pre}${n}:${part}`]);
  for (const n of FULL) for (const part of ['lower', 'arms']) add(`${n}:${part}`, C.clips[`${n}:${part}`], n === 'Jump');
  for (const n of ARMS_ONLY) add(n, C.clips[`${n}:arms`], n === 'Reload' || n === 'Melee');
  // broń trzymana w gnieździe Weapon_R (przód lufy = +Z, góra = +Y przy chwycie oburącz)
  const socket = model.getObjectByName('Weapon_R') || model.getObjectByName('Hand_R');
  const mount = new THREE.Group(); socket.add(mount);
  // przedmioty trzymane jedną ręką (pałka, łom, kajdanki…): w dłoni, czubkiem do przodu i lekko w dół
  const hand = model.getObjectByName('Hand_R');
  const handMount = new THREE.Group(); handMount.position.copy(socket.position); handMount.rotation.x = 0.35; hand.add(handMount);
  root.userData = {
    rig: true, glb: true, model, mixer, act, mount, gunMount: mount, handMount, weapon: null, weaponModel: null, melee: true,
    headTopY: C.top + 0.06, gun: 0, cr: 0, jt: -1,
    chest: model.getObjectByName('Chest'), spine: model.getObjectByName('Spine'), hips: model.getObjectByName('Hips'), legs: ['UpperLeg_L', 'UpperLeg_R'].map((n) => model.getObjectByName(n)).filter(Boolean),
  };
  root.userData.posed = [root.userData.spine, root.userData.chest, ...root.userData.legs].filter(Boolean).map((b) => ({ b, q: b.quaternion.clone() }));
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
//      crouch, air (w powietrzu), jailed (skute ręce), salute, pitch (pochylenie kamery – celowanie w górę/dół) }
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

export function animateRig(ch, dt, a) {
  if (a.fly) a = { ...a, air: false, crouch: false, seated: a.fly === 'para', swimSpeed: a.speed, speed: 0, noAim: true, reload: -1, melee: 0 };
  const u = ch.userData, A = u.act;
  const set = (k, w) => { if (A[k]) A[k].setEffectiveWeight(w); };
  const seat = a.seated ? 1 : 0, dn = a.downed && !a.seated ? 1 : 0;
  const sp = seat || dn ? 0 : Math.max(0, a.speed || 0);
  const gunTarget = !u.melee && !a.noAim && !a.driver && !dn && !a.jailed ? 1 : 0;
  u.gun = approach(u.gun, gunTarget, dt * 10);
  u.cr = approach(u.cr, a.crouch && !seat && !dn ? 1 : 0, dt * 10);

  // --- skok: start od wybicia, w powietrzu do 0.9 s klipu, po wylądowaniu amortyzacja (do 1.3 s)
  let jw = 0;
  if (a.air && !seat && !dn) {
    if (u.jt < 0 || u.jt > 0.94) u.jt = 0.26;
    u.jt = Math.min(0.9, u.jt + dt * 0.85); jw = 1;
  } else if (u.jt >= 0) {
    u.jt = Math.max(u.jt, 0.94) + dt * 1.5;
    jw = u.jt < 1.05 ? 1 : clamp01(1 - (u.jt - 1.05) / 0.25);
    if (u.jt >= 1.3) u.jt = -1;
    if (sp > 3) jw *= 0.5; // lądowanie w biegu – krótsza amortyzacja
  }
  if (A['Jump:lower'] && u.jt >= 0) { A['Jump:lower'].time = u.jt; A['Jump:arms'].time = u.jt; }

  // --- lokomocja: postój / chód / bieg (oraz kucanie), prędkość animacji dopasowana do ruchu
  const wRun = clamp01((sp - 2.6) / 1.6);
  const wWalk = clamp01(sp / 1.2) * (1 - wRun);
  const wIdle = 1 - wWalk - wRun;
  const stand = 1 - u.cr;
  const loco = { Idle: wIdle * stand, Walk: wWalk * stand, Run: wRun * stand, Crouch_Idle: wIdle * u.cr, Crouch_Walk: (wWalk + wRun) * u.cr };
  const ov = Math.max(seat, dn, jw); // pełne nadpisanie (siedzenie, leżenie, skok)
  const base = 1 - ov;
  const rel = a.reload >= 0 && u.gun > 0.5 && !dn ? 1 : 0;
  const mel = a.melee > 0 && !dn ? 1 : 0;
  const cuf = a.jailed && !dn ? 1 : 0;
  const sal = a.salute && !rel && !mel ? 1 : 0;
  const over = Math.min(1, rel + mel + cuf + sal);
  for (const n of LOCO) {
    const w = loco[n] * base;
    set(`${n}:lower`, w * (1 - u.gun)); set(`Weapon_${n}:lower`, w * u.gun);
    set(`${n}:arms`, w * (1 - u.gun) * (1 - over)); set(`Weapon_${n}:arms`, w * u.gun * (1 - over));
  }
  // w powietrzu / na siodle z bronią ręce trzymają broń (Weapon_Idle)
  const holdArms = (jw + seat) * u.gun * (1 - over);
  if (A['Weapon_Idle:arms']) A['Weapon_Idle:arms'].setEffectiveWeight(A['Weapon_Idle:arms'].getEffectiveWeight() + holdArms);
  set('Jump:lower', jw); set('Jump:arms', jw * (1 - u.gun) * (1 - over));
  set('Sit:lower', seat * (1 - dn)); set('Sit:arms', seat * (1 - u.gun) * (1 - over));
  set('Downed:lower', dn); set('Downed:arms', dn);
  set('Reload', rel); set('Melee', mel); set('Cuffed', cuf); set('Salute', sal);
  if (sal && !u.salOn && A.Salute) A.Salute.time = 0;
  u.salOn = !!sal;
  if (rel && A.Reload) A.Reload.time = clamp01(a.reload) * A.Reload.getClip().duration;
  if (mel && A.Melee) A.Melee.time = (1 - clamp01(a.melee)) * A.Melee.getClip().duration;
  // tempo kroków
  // ruch w bok / do tyłu: nogi skręcają w stronę ruchu (maks. 70°), tułów zostaje przodem do celownika;
  // przy cofaniu kroki grają wstecz – postać nie odwraca się plecami do kamery
  let legTarget = 0, dir = 1;
  if (sp > 0.6 && Number.isFinite(a.turn) && !ov) {
    let r = a.turn;
    // próg z zapasem (v42) – nogi nie przeskakują tam i z powrotem przy ruchu w bok-w tył
    if (Math.abs(r) > Math.PI * (u.dir < 0 ? 0.55 : 0.65)) { dir = -1; r = r > 0 ? r - Math.PI : r + Math.PI; }
    legTarget = Math.max(-1.2, Math.min(1.2, r));
  }
  u.legYaw = approach(u.legYaw || 0, legTarget, dt * 8);
  u.dir = dir;
  const ts = (k, v) => { for (const pre of ['', 'Weapon_']) for (const part of [':lower', ':arms']) if (A[pre + k + part]) A[pre + k + part].timeScale = v; };
  ts('Walk', dir * Math.max(0.6, Math.min(2.2, sp / 1.3)));
  ts('Run', dir * Math.max(0.8, Math.min(2.1, sp / 3.4)));
  ts('Crouch_Walk', dir * Math.max(0.6, Math.min(2.4, sp / 0.9)));
  // v42: mikser zapisuje kość tylko wtedy, gdy jej klatka się zmieniła. Tułów w klipach stoi nieruchomo, więc nasz
  // obrót (celowanie, skręt nóg) zostawał i sumował się co klatkę – postać kręciła się w kółko. Najpierw go cofamy.
  for (const o of u.posed) o.b.quaternion.copy(o.q);
  u.mixer.update(dt);
  for (const o of u.posed) o.q.copy(o.b.quaternion);
  // tułów zostaje nieruchomy – skręcają tylko nogi (obrót ud wokół pionu w stawie biodrowym)
  if (Math.abs(u.legYaw) > 0.01 && u.legs) { _q.setFromAxisAngle(_up, u.legYaw); for (const b of u.legs) b.quaternion.premultiply(_q); }

  // celowanie w górę / w dół: pochylenie tułowia za kamerą (tylko przy celowaniu PPM)
  if (a.pitch && u.gun > 0.01 && !seat && !dn && u.chest) {
    const p = Math.max(-0.9, Math.min(0.9, a.pitch)) * u.gun;
    u.spine.rotateX(p * 0.3); u.chest.rotateX(p * 0.45);
  }
  // odrzut i błysk
  if (u.weapon) {
    u.weapon.position.z = -(a.recoil || 0) * 0.06;
    if (u.weapon.userData.flash) u.weapon.userData.flash.visible = (a.recoil || 0) > 0.7;
  }
  u.model.rotation.x = 0; u.model.position.set(0, 0, 0);
  if (a.fly === 'swim') swimPose(u, dt, a.swimSpeed || 0); else if (a.fly) flyPose(u, a.fly);
  else if (a.car) carPose(u, a.car, a.steer, a.recline, a.low);
}
