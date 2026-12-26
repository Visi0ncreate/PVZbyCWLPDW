// Proceduralne modele low-poly: postacie, bronie, pojazdy. Wszystko z prostych brył,
// przodem w +Z, środek przy ziemi. Materiały są współdzielone (cache), żeby było lekko.
import * as THREE from 'three';
import { dress, surfOf, surfaceMaterial } from './surfaces.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { personMesh, civReady, bodyTop, HAIR_STYLES, OUTFITS } from './people.js';
import { weaponMesh } from './weapons.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { glassWithout, ASSETS, carPaint } from './assets.js';
import { isFar, VIEW } from './lod.js';
import { busMaterial } from './buses.js';
import { buildRigCharacter, animateRig, setRigWeapon } from './rig.js';
import { CIVIL_BONES, makeSkeleton, newGait, solveGait, solveFall, overlayClip, fadeFrom, applyFade } from './gait.js';

const matCache = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshLambertMaterial({ color, flatShading: true, ...opts }));
  return matCache.get(key);
}
const geoCache = new Map();
function boxGeo(w, h, d) {
  const k = `b${w},${h},${d}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(k);
}
function cylGeo(rt, rb, h, seg = 8) {
  const k = `c${rt},${rb},${h},${seg}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.CylinderGeometry(rt, rb, h, seg));
  return geoCache.get(k);
}
export function box(w, h, d, color, x = 0, y = 0, z = 0, m) {
  const mesh = new THREE.Mesh(boxGeo(w, h, d), m || mat(color));
  mesh.position.set(x, y, z);
  return mesh;
}
export function cyl(rt, rb, h, color, x = 0, y = 0, z = 0, seg = 8, m) {
  const mesh = new THREE.Mesh(cylGeo(rt, rb, h, seg), m || mat(color));
  mesh.position.set(x, y, z);
  return mesh;
}

// v42: biżuteria od jubilera (ikona w ekwipunku, w ręce i na ziemi), ok. 15 cm
const shiny = (color, metalness = 0.9, roughness = 0.22) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
function jewelModel(id) {
  const g = new THREE.Group(), gold = shiny(0xf2c14e), M = (geo, m, x = 0, y = 0, z = 0, r = null) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); if (r) o.rotation.set(...r); g.add(o); return o; };
  const cut = (rad, m, x, y, z) => { M(new THREE.CylinderGeometry(rad * 0.6, rad, rad * 0.35, 8), m, x, y + rad * 0.17, z); M(new THREE.CylinderGeometry(rad, 0, rad * 0.95, 8), m, x, y - rad * 0.47, z); }; // szlif brylantowy
  if (id === 'diamonds') cut(0.07, new THREE.MeshPhysicalMaterial({ color: 0x9fdcff, metalness: 0.1, roughness: 0.05, flatShading: true, emissive: 0x3b82c4, emissiveIntensity: 0.35 }), 0, 0.02, 0);
  else if (id === 'gold') for (const [x, y] of [[-0.036, 0], [0.036, 0], [0, 0.036]]) M(new THREE.CylinderGeometry(0.036, 0.05, 0.034, 4).rotateY(Math.PI / 4).scale(1, 1, 2.6), gold, x, y, 0);
  else if (id === 'watches') { M(new THREE.TorusGeometry(0.06, 0.012, 8, 28).scale(1, 1, 1.9), gold, 0, 0, 0, [0, Math.PI / 2, 0]); M(new THREE.CylinderGeometry(0.036, 0.036, 0.016, 24), gold, 0, 0.066, 0); M(new THREE.CylinderGeometry(0.029, 0.029, 0.003, 24), shiny(0x14213d, 0.2, 0.3), 0, 0.0755, 0); M(new THREE.BoxGeometry(0.004, 0.002, 0.022), shiny(0xffffff, 0), 0, 0.078, -0.009); M(new THREE.BoxGeometry(0.016, 0.002, 0.004), shiny(0xffffff, 0), 0.007, 0.078, 0); }
  else if (id === 'rings') { M(new THREE.TorusGeometry(0.05, 0.009, 10, 32), gold, 0, 0, 0, [0, Math.PI / 2, 0]); cut(0.028, new THREE.MeshPhysicalMaterial({ color: 0xff7fb0, metalness: 0.1, roughness: 0.05, flatShading: true, emissive: 0xc02672, emissiveIntensity: 0.35 }), 0, 0.078, 0); }
  else for (let i = 0, n = id === 'pearls' ? 22 : 30; i < n; i++) { // sznur pereł / złoty naszyjnik z kamieniem
    const a = (i / n) * Math.PI * 2, x = Math.sin(a) * 0.065, z = Math.cos(a) * 0.085;
    M(new THREE.SphereGeometry(id === 'pearls' ? 0.011 : 0.0075, 10, 8), id === 'pearls' ? shiny(0xfff8ea, 0.15, 0.2) : gold, x, 0, z);
    if (i === 0 && id === 'necklaces') cut(0.026, new THREE.MeshPhysicalMaterial({ color: 0xff9a3c, metalness: 0.1, roughness: 0.05, flatShading: true, emissive: 0xc2410c, emissiveIntensity: 0.4 }), 0, 0.01, 0.105);
  }
  return g;
}

// ------------------------------------------------------------------ BRONIE
const GUN = 0x34373d;
export function buildWeapon(model) {
  const g = new THREE.Group();
  const add = (m) => (g.add(m), m);
  const mesh = weaponMesh(model); // v31: weapons.js
  if (mesh) add(mesh);
  else switch (model) {
    case 'paraglider': // v19: zwinięta paralotnia (plecak + pomarańczowa czasza)
      add(box(0.12, 0.16, 0.08, 0x1f2937, 0, 0, 0)); add(box(0.13, 0.07, 0.09, 0xf97316, 0, 0.1, 0)); add(box(0.02, 0.12, 0.02, 0x111111, 0.05, -0.02, 0.05)); break;
    case 'hangglider': // v20: złożona lotnia (rurki + zwinięte żółto-czerwone skrzydło)
      add(box(0.04, 0.04, 0.34, 0x9ca3af, 0, 0, 0)); add(box(0.09, 0.07, 0.3, 0xfacc15, 0, 0.05, 0)); add(box(0.092, 0.02, 0.3, 0xdc2626, 0, 0.09, 0)); break;
    case 'artur': { // ikona: mały Artur (w ręce się go nie trzyma – patrz setCharacterWeapon)
      const m = buildArtur(0.06); m.rotation.y = Math.PI / 2; add(m); break;
    }
    case 'jw_diamonds': case 'jw_gold': case 'jw_watches': case 'jw_rings': case 'jw_pearls': case 'jw_necklaces': add(jewelModel(model.slice(3))); break; // v42
    default: add(box(0.05, 0.05, 0.2, GUN));
  }
  // płomień wylotowy (ukryty)
  const flash = new THREE.Mesh(new THREE.OctahedronGeometry(0.09), new THREE.MeshBasicMaterial({ color: 0xffd166 }));
  const len = { taser: 0.17, pistol: 0.18, revolver: 0.22, shotgun: 0.62, sawnoff: 0.34, smg: 0.3, rifle: 0.72, sniper: 1.0 }[model] || 0;
  flash.position.set(0, 0.04, len); flash.visible = false; g.add(flash);
  g.userData.flash = flash;
  g.userData.melee = model === 'baton' || model === 'crowbar';
  return g;
}

// ------------------------------------------------------------------ POSTAĆ (model z Blendera)
// Człowiek: SkinnedMesh + AnimationMixer. Nogi/tułów grają idle/walk/run, ręce osobno:
// celowanie (broń palna), przeładowanie, cios – albo ruch rąk z lokomocji (broń biała, NPC).
const TEAM_LOOK = {
  // jak na wzorach: policjant w jasnoniebieskiej koszuli i granatowych spodniach,
  // złodziej w czarnej bluzie z kapturem i ciemnozielonych spodniach
  police: { Shirt: 0x6aa8e8, Pants: 0x1e3460, Shoes: 0x111111 },
  thieves: { Shirt: 0x1c1c20, Pants: 0x3f5a2a, Shoes: 0x16161a },
};
const SKINS = [0xe6bd9c, 0xdcae88, 0xe2b592, 0xa67a5c, 0x7a5644, 0xeec9ae];
const HAIRS = [0x1b120c, 0x3a2617, 0x6b4a2b, 0xa58050, 0x2a2a2a, 0x8a8a8a];
const GREY = new Set([0x8a8a8a, 0x9a9a98, 0x8f8d88, 0x6b7280]); // siwe włosy → starsza sylwetka i twarz
const SHIRTS = [0x9f2f2c, 0x33598f, 0x3f7a52, 0xc99a3a, 0xdcdcd6, 0x5e4a86, 0x2f706b, 0x8a3b52, 0x3b4754, 0xb9693a, 0x7d8a70, 0x20262e];
const SUITS = [0x23272f, 0x2b3650, 0x4a4742, 0x3a2f2a];
const ACCENTS = [0xb23a34, 0x2f5f9e, 0xd8b04a, 0x2c2f35, 0xe4e1d8, 0x4c7a55, 0x7a5236];
const PANTS = [0x2a3950, 0x3a3f47, 0x44597a, 0x6b6156, 0x7a5a3c, 0x1d2129, 0x8a8371];
export const HUMAN_SIT_PELVIS = 0.62; // wysokość miednicy w pozie siedzącej (dopasowanie do siodła)

// Postacie i pojazdy rzucają prawdziwe cienie od słońca.
function castShadows(obj) { obj.traverse((o) => { if (o.isMesh && !o.material.transparent) o.castShadow = true; }); }

// Scal proste bryły akcesorium w jedną siatkę z kolorami wierzchołków (1 wywołanie rysowania).
// v81: z fakturą (surfaces.js): dobraną z koloru albo podaną w userData.surf bryły.
const accMat = surfaceMaterial({ flatShading: true }), _sc = new THREE.Vector3();
const BAKED = new Set(['position', 'normal', 'duv', 'surf']);
export function bake(group) {
  group.updateMatrixWorld(true);
  const parts = [], other = [], leaves = []; let leafMat = null;
  group.traverse((o) => {
    if (!o.isMesh || o === group) return;
    if (o.userData.leaf) { leafMat = o.material; leaves.push(o.geometry.clone().applyMatrix4(o.matrixWorld)); return; } // v64: krzewy z liśćmi (shrubs.js) – jedna siatka
    if (o.material.map) { other.push(o); return; }
    const c = o.material.color, geo = dress(o.geometry.clone(), o.userData.surf ?? surfOf(c), _sc.setFromMatrixScale(o.matrixWorld)).applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(geo.attributes)) if (!BAKED.has(k)) geo.deleteAttribute(k);
    const col = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < col.length; i += 3) { col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(geo);
  });
  const out = new THREE.Group();
  if (parts.length) out.add(new THREE.Mesh(mergeGeometries(parts, false), accMat));
  if (leaves.length) out.add(new THREE.Mesh(mergeGeometries(leaves, false), leafMat));
  for (const o of other) { o.removeFromParent(); o.matrixWorld.decompose(o.position, o.quaternion, o.scale); out.add(o); } // v46: z przesunięciem wszystkich grup po drodze (plakaty billboardów lądowały w środku mapy)
  return out;
}

export function buildCharacter(team, opts = {}) {
  // gracze i NPC drużyn: nowe modele policjanta i złodzieja (gdy wczytane)
  if (ASSETS.chars[team]) return buildRigCharacter(team, opts);
  const H = ASSETS.human;
  if (!H || !civReady()) return buildCharacterBox(team === 'police' ? 'police' : 'thieves');
  const root = new THREE.Group();
  const model = SkeletonUtils.clone(H.scene);
  root.add(model);
  let seed = opts.seed ?? Math.floor(Math.random() * 1e6);
  const pick = (arr) => arr[(seed = (seed * 16807) % 2147483647) % arr.length];
  // v31: wariant postaci (płeć, ubranie, fryzura, dodatki) i kolory z seeda; opts.spec / opts.look nadpisują wybrane cechy
  const o = opts.spec || {}, sex = o.sex || (TEAM_LOOK[team] || opts.bald || opts.look ? 'm' : pick(['m', 'f', 'm', 'f', 'm'])), outfit = o.outfit || pick(OUTFITS[sex]);
  const hairName = opts.bald ? 'bald' : o.hair || pick(HAIR_STYLES[sex]), hairColor = opts.look?.Hair ?? pick(HAIRS), grey = GREY.has(hairColor);
  const spec = { sex, body: o.body || sex + (grey ? 2 : pick([1, 2, 1, 1, 2])), outfit, hair: hairName, beard: opts.bald ? 'goatee' : o.beard ?? (sex === 'm' ? pick(['', 'full', '', '', 'goatee']) : ''), glasses: o.glasses ?? pick([0, 0, 1, 0, 0]), pack: o.pack ?? (outfit === 'suit' || outfit === 'dress' ? 0 : pick([0, 0, 0, 1])) };
  const colors = { Skin: pick(SKINS), Hair: hairColor, Accent: pick(ACCENTS), Shirt: pick(outfit === 'suit' ? SUITS : SHIRTS), Pants: pick(PANTS), Shoes: pick([0x1f1f22, 0x5b3a22, 0xd9dade, 0x7c2d2d, 0x2b4468]), ...(TEAM_LOOK[team] || {}), ...(opts.look || {}) };
  if (outfit === 'suit' && opts.look?.Pants == null) colors.Pants = colors.Shirt;
  if (opts.bald) colors.Hair = 0xc2410c; // Łysy: łysa głowa i ruda kozia bródka bez wąsów
  const old = model.getObjectByName('HumanBody'); if (old) old.removeFromParent();
  model.updateMatrixWorld(true);
  const bodies = personMesh(model, spec, colors), skel = makeSkeleton(model, CIVIL_BONES); // najpierw siatka: dopasowuje długości kości do sylwetki
  const handR = model.getObjectByName('handR'), headTopY = bodyTop(spec.body) + 0.04;
  // mocowanie broni: orientacja liczona w pozie "aim", żeby lufa patrzyła przed siebie
  const mixer = new THREE.AnimationMixer(model);
  const mount = new THREE.Group();
  if (handR) {
    const aim = H.clips['aim:arms'] || H.clips.aim;
    if (aim) { const a = mixer.clipAction(aim); a.play(); mixer.update(0.01); model.updateMatrixWorld(true); }
    const q = new THREE.Quaternion(); handR.getWorldQuaternion(q);
    mount.quaternion.copy(q.invert());
    const hp = handR.getWorldPosition(new THREE.Vector3());
    mount.position.copy(handR.worldToLocal(hp.add(new THREE.Vector3(0, -0.01, 0.03))));
    handR.add(mount);
    mixer.stopAllAction(); mixer.uncacheRoot(model);
  }
  root.userData = { glb: true, model, clips: H.clips, skel, gait: newGait(Math.random() * 100), ov: {}, mount, bodies, weapon: null, weaponModel: null, melee: true, headTopY };
  const tall = opts.tall ?? (sex === 'm' ? 1.035 : 1.01); model.scale.setScalar(tall); root.userData.headTopY *= tall; // v66: wzrost
  castShadows(root);
  return root;
}

// v52: przechodzień z daleka – uproszczona siatka na tym samym szkielecie
export function personDetail(obj, d) {
  const u = obj.userData; if (!u.bodies) return; const f = isFar(u.isFar, d, VIEW.ped); if (f === !!u.isFar) return;
  u.isFar = f; u.bodies[0].visible = !f; u.bodies[1].visible = f;
}
export function setCharacterWeapon(ch, model, buildFn = buildWeapon) {
  if (model === 'artur') model = null; // Artura niesie się na plecach (game.js), nie w ręce
  const u = ch.userData;
  if (u.rig) return setRigWeapon(ch, model, buildFn);
  if (!u.glb) return setBoxWeapon(ch, model, buildFn);
  if (u.weaponModel === model) return;
  if (u.weapon) u.mount.remove(u.weapon);
  u.weapon = model ? buildFn(model) : null;
  if (u.weapon) u.mount.add(u.weapon);
  u.weaponModel = model;
  u.melee = !model || ['baton', 'crowbar', 'cuffs', 'medkit', 'lockpick', 'key'].includes(model) || model.startsWith('jw_');
}

// a: { speed, recoil, reload (0..1 lub -1), melee (0..1), downed, seated, wave }
export function animateCharacter(ch, dt, a) {
  const u = ch.userData;
  if (u.rig) return animateRig(ch, dt, a);
  if (!u.glb) return animateBox(ch, dt, a);
  // v53: przechodnie ruszają się tym samym chodem co gracze (gait.js); klipy z pliku: machanie, celowanie, przeładowanie, cios, siedzenie
  const C = u.clips, S = u.skel, G = u.gait, down = !!a.downed, fall = down && a.fall;
  fadeFrom(u, S, down ? 'down' : a.seated ? 'sit' : 'foot', a.snap ? 0 : down ? (fall ? 0.1 : 0.4) : 0.3);
  if (fall) solveFall(S, G, dt, fall); // v70: przewraca się i podnosi; bez „fall” po prostu leży (domownik w łóżku)
  else solveGait(S, G, dt, a.seated || down ? { speed: 0 } : a, null, a.seated || down ? null : ch.rotation.y);
  if (a.seated) overlayClip(u, C.sit, G.t, 1);
  const o = u.ov, arm = (n, on, time) => { o[n] = THREE.MathUtils.lerp(o[n] || 0, on ? 1 : 0, Math.min(1, dt * 12)); if (on) o[n + 'T'] = time; overlayClip(u, C[n + ':arms'], o[n + 'T'] || 0, o[n] > 0.98 ? 1 : o[n]); };
  const rel = a.reload >= 0, mel = a.melee > 0;
  arm('aim', !u.melee && !a.noAim && !rel && !mel && !a.wave, 0); arm('reload', rel, a.reload * (C.reload?.duration || 1)); arm('melee', mel, (1 - a.melee) * (C.melee?.duration || 1) * 0.999); arm('wave', a.wave && !mel && !rel, G.t);
  // odrzut i błysk
  if (u.weapon) {
    u.weapon.position.z = -(a.recoil || 0) * 0.06;
    if (u.weapon.userData.flash) u.weapon.userData.flash.visible = (a.recoil || 0) > 0.7;
  }
  // powalony: leży na ziemi
  if (down && !fall) { u.model.rotation.x = -Math.PI / 2; u.model.position.y = 0.2; u.model.position.z = -0.9; }
  else { u.model.rotation.x = 0; u.model.position.y = 0; u.model.position.z = 0; }
  applyFade(u, S, dt);
}

// Cień-plama pod obiektem (tani zamiennik cieni).
let blobTex = null;
export function blobShadow(w, d) {
  if (!blobTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 4, 32, 32, 31);
    gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    blobTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.08; m.renderOrder = -2; // przed taflą wody (world.js)
  return m;
}

// ------------------------------------------------------------------ POJAZDY (modele z Blendera)
const THIEF_PAINT = {
  t_rat: 0x9a3412, t_alley: 0x0f766e, t_viper: 0x18181b, t_ghost: 0x65a30d, t_chopper: 0x44403c, t_phantom: 0x6d28d9,
  t_rusty: 0x8a5a33, t_getaway: 0x334155, t_muscle: 0x7f1d1d, t_armored: 0x3f4f24, t_fiesta: 0x0e1013, t_wicher: 0x5a22b8, p_wicher: 0x5a22b8, t_taran: 0x4d626b, t_heli: 0x18181b,
};
const paintCache = new Map();
function paintFor(def, base, back = false) { // back – lakier w buforze głębi trochę dalej, żeby szyby na nim nie migotały (v64: autobus z daleka)
  const key = def.id + ':' + (def.paint ?? '') + (back ? ':back' : ''); // v25: lakier z tuningu
  if (!paintCache.has(key)) {
    const m = carPaint(base.clone(), def.wreck ? 2 : def.id === 't_rusty' && def.paint == null); // clone() nie kopiuje shadera
    m.color.setHex(def.paint ?? THIEF_PAINT[def.id] ?? (def.team === 'police' ? 0xf4f6f8 : 0x666666));
    if (def.id === 't_rusty' && def.paint == null) { m.metalness = 0.15; m.roughness = 0.6; m.clearcoat = 0.35; } // po przemalowaniu błyszczy jak inne
    if (def.wreck) { m.metalness = 0.05; m.roughness = 0.8; m.clearcoat = 0.05; }
    if (back) Object.assign(m, { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: 4 });
    paintCache.set(key, m);
  }
  return paintCache.get(key);
}

// Granatowy pas z napisem POLICJA i odblaskową szachownicą (motocykle – sam pas).
const liveryCache = {};
function liveryMaterial(text) {
  if (liveryCache[text]) return liveryCache[text];
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#17479e'; x.fillRect(0, 0, 1024, 128); x.fillStyle = '#e9f0f8'; x.fillRect(0, 0, 1024, 9); x.fillRect(0, 119, 1024, 9);
  if (text) {
    for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2) for (const o of [0, 1024 - 9 * 34]) x.fillRect(o + i * 34, 13 + j * 34, 34, 34);
    x.fillStyle = '#17479e'; x.fillRect(306, 9, 412, 110); x.fillStyle = '#fff'; x.font = '700 104px Rajdhani, system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('POLICJA', 512, 68, 390);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData.shared = true;
  return (liveryCache[text] = new THREE.MeshStandardMaterial({ name: 'Livery', map: t, roughness: 0.35, metalness: 0.1 }));
}

export function buildVehicle(def) {
  if (def.body === 'ursus') return buildUrsus(def); // v17: traktor z misji Łysego – model z brył
  if (def.kind === 'boat') return buildSpeedboat(def); // v19: misja Ślusarza
  if (def.kind === 'plane') return buildPlane(def);
  const src = (def.team === 'civ' && def.id !== 'civwreck' && !def.wreck && ASSETS.vehiclesFlat[def.body]) || ASSETS.vehicles[def.body];
  if (!src) return buildVehicleBox(def);
  const g = new THREE.Group();
  const body = src.clone(true);
  g.add(body);
  const police = def.team === 'police';
  const u = { glb: true, body, wheels: [], frontWheels: [], lights: [], rotor: null, tail: null, spot: null, seatY: 0.75 };
  const hide = [];
  body.traverse((o) => {
    const n = o.name || '';
    if (/^Wheel_/.test(n)) { u.wheels.push(o); if (/^Wheel_F/.test(n)) { u.frontWheels.push(o); o.rotation.order = 'YXZ'; } } // najpierw skręt, potem toczenie – inaczej koło się chwieje
    if (n === 'Door_L') (u.doors ||= [])[0] = o; if (n === 'Door_R') (u.doors ||= [])[1] = o; // v50
    if (n === 'merged_Cabin') (u.cabin ||= []).push(o);
    if (n === 'CarGlass') (u.glass ||= []).push({ o, g: o.geometry });
    if (n === 'Rotor') u.rotor = o;
    if (n === 'TailRotor') u.tail = o;
    if (n === 'SeatPoint') { const sp = o.getWorldPosition(new THREE.Vector3()); u.seatY = sp.y; u.seatZ = sp.z; }
    if (def.tipper && TIPPER_NODES.has(n)) { u.tipper = u.tipper || {}; u.tipper[n] = o; }
    if (!police && !def.type?.bus && (/^Livery/.test(n) || /^Lightbar/.test(n))) hide.push(o);
    if (o.isMesh) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const out = mats.map((m) => {
        const k = m.name.replace(/\.\d+$/, '');
        if (k === 'Paint') return paintFor(def, m);
        if (k === 'LightRed' || k === 'LightBlue') { const c = m.clone(); u.lights.push({ m: c, red: k === 'LightRed' }); return c; }
        if (k === 'Livery' && !police) return m;
        return m;
      });
      o.material = Array.isArray(o.material) ? out : out[0];
    }
  });
  for (const o of hide) o.visible = false;
  if (police) body.traverse((o) => { if (o.isMesh && /^Livery/.test(o.name)) o.material = liveryMaterial(def.kind === 'car'); });
  if (def.type?.bus) body.traverse((o) => { if (o.isMesh && /^Livery/.test(o.name)) o.material = busMaterial(def.body); }); // v45: malowanie autobusów
  if (u.tipper?.Load) u.tipper.Load.visible = false; // zamiast żwiru na pace leży Artur
  if (def.spotlight) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
    cone.visible = false; g.add(cone); u.spot = cone;
  }
  const far = def.kind === 'car' && !def.tipper && ASSETS.vehiclesFar[def.body]; // v52: uproszczone nadwozie z daleka (koguty i napisy zostają)
  if (far) {
    u.nearParts = []; body.traverse((o) => { if (o.isMesh && /^(merged_|CarGlass)/.test(o.name) && o.name !== 'merged_Cabin') u.nearParts.push(o); });
    u.far = far.clone(); for (const o of u.far.children) if (o.name === 'merged_Paint') o.material = paintFor(def, o.material, !!def.type?.bus); u.far.visible = false; body.add(u.far);
  }
  const sz = new THREE.Box3().setFromObject(body).getSize(new THREE.Vector3());
  u.size = sz; u.lamps = src.userData.lamps || {}; u.lens = []; body.traverse((o) => { if (o.name === 'merged_Rest') u.lens.push(o); }); // gdzie są światła (moodLight.js)
  u.shadow = blobShadow(sz.x * 1.5, sz.z * 1.25); g.add(u.shadow);
  g.userData = u;
  castShadows(g);
  return g;
}

// v50: zbite szyby (maska jak v.gb na serwerze) i otwarcie drzwi (0..1; 0 = lewe, 1 = prawe)
export function setGlass(obj, mask) {
  const u = obj.userData; if (!u.glass || u.glassMask === mask) return; u.glassMask = mask;
  for (const q of u.glass) q.o.geometry = glassWithout(q.g, mask);
}
// v52: przełącza auto między pełnym a uproszczonym modelem; open – wybita szyba albo otwarte drzwi, wtedy widać wnętrze
export function vehicleDetail(obj, d, open = false) {
  const u = obj.userData; if (u.cabin && u.cabinOn !== open) { u.cabinOn = open; for (const o of u.cabin) o.visible = open; }
  if (!u.far) return; const f = isFar(u.isFar, d, VIEW.car); if (f === !!u.isFar) return;
  u.isFar = f; u.far.visible = f; for (const o of u.nearParts) o.visible = !f;
}
export function setDoor(obj, k, open) { const d = obj.userData.doors?.[k]; if (d) d.rotation.y = (k ? 1 : -1) * 1.15 * open; }

const _wp = new THREE.Vector3();
export function animateVehicle(obj, def, dt, t, st) {
  const u = obj.userData;
  if (!u.glb) return animateVehicleBox(obj, def, dt, t, st);
  const spin = (st.speed || 0) * dt / (def.kind === 'moto' ? 0.33 : 0.36);
  for (const w of u.wheels) w.rotation.x += spin * (w.userData.rk || 1);
  for (const w of u.frontWheels) w.rotation.y = -THREE.MathUtils.clamp(st.steer || 0, -0.5, 0.5); // steer > 0 = w prawo, a dodatni obrót wokół osi Y skręca w lewo
  if (u.lights.length) {
    const phase = st.siren ? Math.floor(t * 7) % 2 : -1;
    for (const L of u.lights) {
      const on = st.siren && ((L.red && phase === 0) || (!L.red && phase === 1));
      L.m.emissiveIntensity = on ? 6 : 0.4;
    }
  }
  const alt = st.alt ?? st.y ?? 0;
  if (u.rotor) {
    const rpm = alt > 0.3 || st.driven ? 28 : 1.5;
    u.rotor.rotation.y += rpm * dt; if (u.tail) u.tail.rotation.x += rpm * 1.6 * dt;
  }
  if (u.spot) {
    u.spot.visible = alt > 6;
    const h = alt + 0.5;
    u.spot.scale.set(h * 0.32, h, h * 0.32); u.spot.position.set(0, -h / 2 + 0.6, 1.5);
  }
  if (u.prop) u.prop.rotation.z += (st.driven ? 30 + Math.abs(st.speed || 0) * 0.6 : 0.3) * dt;
  if (u.padlock) u.padlock.visible = !!st.locked;
  if (u.boat) u.body.position.y = 0; // v50: łódź kołyszą prawdziwe fale (game.js)
  if (u.shadow) { u.shadow.position.y = -alt + 0.08; u.shadow.material.opacity = Math.max(0.15, 1 - alt / 60); }
  u.body.rotation.z = st.lean || st.roll || 0;
  u.body.rotation.x = st.pitch || 0;
  // v50: jazda na tylnym kole – obrót wokół osi tylnego koła, żeby stało na drodze
  if (def.kind === 'moto') {
    const wl = st.wheelie || 0;
    if (u.rearZ === undefined) { const w = u.wheels.reduce((a, b) => (b.position.z < a.position.z ? b : a)); u.rearZ = w.position.z; u.rearY = w.position.y; }
    const s = Math.sin(wl), c = Math.cos(wl), pt = st.pitch || 0, k = Math.sin(obj.rotation.y) * u.rearZ, m = Math.cos(obj.rotation.y) * u.rearZ;
    const under = st.ground ? st.ground(obj.position.x + k, obj.position.z + m) - obj.position.y : -u.rearZ * Math.tan(pt); // droga pod tylnym kołem
    const dy = u.rearY + under - u.rearY * Math.cos(wl - pt) - u.rearZ * Math.sin(wl - pt); u.body.position.z = u.rearZ * (1 - c) + u.rearY * s;
    if (wl > 0.01) { u.body.rotation.x -= wl; u.body.position.y = dy; for (const w of u.wheels) if (w.userData.y0 !== undefined) w.position.y = w.userData.y0; return; }
    u.body.position.y = 0;
  }
  // v38: zawieszenie – nadwozie siada przy lądowaniu, a w locie koła opadają (koła są dziećmi nadwozia, stąd korekta w drugą stronę)
  if ((st.sus !== undefined || st.ground) && !u.boat && def.kind !== 'heli' && def.kind !== 'plane') {
    const sus = u.body.position.y = st.sus || 0;
    for (const w of u.wheels) { if (w.userData.y0 === undefined) w.userData.y0 = w.position.y; w.position.y = w.userData.y0 - sus; }
    // v46: każde koło stoi na nawierzchni pod sobą – przy hamowaniu i na garbach nie wchodzi w drogę ani nie wisi
    if (st.ground) {
      obj.updateWorldMatrix(true, false); u.body.updateMatrix(); u.body.matrixWorld.multiplyMatrices(obj.matrixWorld, u.body.matrix);
      for (const w of u.wheels) if (w.parent === u.body) { _wp.copy(w.position).applyMatrix4(u.body.matrixWorld); w.position.y += THREE.MathUtils.clamp(st.ground(_wp.x, _wp.z) + w.userData.y0 - _wp.y, -0.12, 0.3); }
    }
  }
}

// v15: wywrotka – paka, siłownik teleskopowy i klapa (geometria jak w tools/wywrotka/truck.mjs: RIG/solveRig).
const TIPPER_NODES = new Set(['Bed', 'Hoist', 'Hoist_Stage1', 'Hoist_Stage2', 'Hoist_Stage3', 'Tailgate', 'Load']);
const RIG = { hinge: new THREE.Vector3(0, 1.15, -3.2), hoistBase: new THREE.Vector3(0, 0.8, 1.6), hoistAttach: new THREE.Vector3(0, 1.2, 4.8), stageLen: 1.55, stages: 4, maxTilt: (50 * Math.PI) / 180 };
const _X = new THREE.Vector3(1, 0, 0), _UP = new THREE.Vector3(0, 1, 0), _v = new THREE.Vector3(), _q = new THREE.Quaternion();
export function setTipperPose(obj, k) {
  const T = obj.userData.tipper; if (!T || !T.Bed) return;
  if (T.k === k) return; T.k = k;
  const tilt = RIG.maxTilt * Math.max(0, Math.min(1, k));
  T.Bed.quaternion.setFromAxisAngle(_X, -tilt);
  _v.copy(RIG.hoistAttach).applyQuaternion(T.Bed.quaternion).add(RIG.hinge).sub(RIG.hoistBase);
  const L = _v.length();
  if (T.Hoist) T.Hoist.quaternion.setFromUnitVectors(_UP, _v.normalize());
  for (let i = 1; i < RIG.stages; i++) { const st = T['Hoist_Stage' + i]; if (st) st.position.y = ((L - RIG.stageLen) * i) / (RIG.stages - 1); }
  // klapa wisi pionowo (kompensuje przechył paki) i odchyla się przy końcu wywrotu
  if (T.Tailgate) T.Tailgate.quaternion.setFromAxisAngle(_X, tilt + 0.4 * THREE.MathUtils.smoothstep(k, 0.55, 0.9));
}
export const TIPPER_BED = { hinge: RIG.hinge, maxTilt: RIG.maxTilt };

// v15: Artur – 2× większy od gracza (w grze 3,6 m). v41: realistyczny model z tools/characters/real (client/models/artur.glb).
// h = docelowa wysokość w metrach. Bez szkieletu: stoi, a niesiony / leżący jest obracany w całości.
export function buildArtur(h = 3.6) {
  const src = ASSETS.props.artur;
  const g = new THREE.Group();
  if (src) {
    const m = src.clone(true);
    const bb = new THREE.Box3().setFromObject(m), H = bb.max.y - bb.min.y || 1;
    m.scale.multiplyScalar(h / H); m.position.y = -bb.min.y * (h / H);
    m.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    g.add(m);
  } else { // zapasowy, gdy model się nie wczytał
    const k = h / 1.8;
    g.add(box(0.9 * k, 0.75 * k, 0.55 * k, 0xa5c8ec, 0, 1.2 * k, 0)); g.add(box(0.7 * k, 0.75 * k, 0.45 * k, 0x1f2937, 0, 0.45 * k, 0));
    g.add(box(0.32 * k, 0.34 * k, 0.32 * k, 0xd39a74, 0, 1.75 * k, 0));
  }
  return g;
}

// ------------------------------------------------------------------ zapasowe modele z brył (gdy .glb nie wczytane)

function buildCharacterBox(team) {
  const police = team === 'police';
  const shirt = police ? 0x1e3a8a : 0x3f3f46, pants = police ? 0x0f172a : 0x27272a, skin = 0xe0b48a;
  const root = new THREE.Group();
  const hips = new THREE.Group(); hips.position.y = 0.9; root.add(hips);
  const legL = new THREE.Group(), legR = new THREE.Group();
  legL.position.set(-0.13, 0, 0); legR.position.set(0.13, 0, 0);
  legL.add(box(0.17, 0.85, 0.2, pants, 0, -0.43, 0)); legR.add(box(0.17, 0.85, 0.2, pants, 0, -0.43, 0));
  legL.add(box(0.18, 0.1, 0.28, 0x111111, 0, -0.85, 0.04)); legR.add(box(0.18, 0.1, 0.28, 0x111111, 0, -0.85, 0.04));
  hips.add(legL, legR);
  const torso = box(0.5, 0.62, 0.28, shirt, 0, 0.32, 0); hips.add(torso);
  if (police) { hips.add(box(0.51, 0.08, 0.29, 0x111111, 0, 0.02, 0)); hips.add(box(0.12, 0.1, 0.02, 0xfacc15, -0.12, 0.48, 0.15)); }
  else { hips.add(box(0.36, 0.3, 0.14, 0x5b4636, 0, 0.36, -0.2)); } // plecak na łup
  const head = new THREE.Group(); head.position.y = 0.82; hips.add(head);
  head.add(box(0.28, 0.3, 0.28, skin, 0, 0, 0));
  if (police) { head.add(box(0.32, 0.08, 0.32, 0x111827, 0, 0.17, 0)); head.add(box(0.3, 0.03, 0.14, 0x111827, 0, 0.13, 0.17)); head.add(box(0.06, 0.05, 0.02, 0xfacc15, 0, 0.18, 0.165)); }
  else { head.add(box(0.3, 0.14, 0.3, 0x18181b, 0, 0.12, 0)); head.add(box(0.29, 0.1, 0.02, 0x991b1b, 0, -0.06, 0.145)); }
  const armL = new THREE.Group(), armR = new THREE.Group();
  armL.position.set(-0.32, 0.58, 0); armR.position.set(0.32, 0.58, 0);
  armL.add(box(0.13, 0.6, 0.15, shirt, 0, -0.28, 0)); armL.add(box(0.11, 0.1, 0.11, skin, 0, -0.6, 0));
  armR.add(box(0.13, 0.6, 0.15, shirt, 0, -0.28, 0)); armR.add(box(0.11, 0.1, 0.11, skin, 0, -0.6, 0));
  hips.add(armL, armR);
  const hand = new THREE.Group(); hand.position.set(0, -0.62, 0.02); armR.add(hand);
  root.userData = { hips, legL, legR, armL, armR, hand, head, weapon: null, weaponModel: null, walk: 0 };
  castShadows(root);
  return root;
}

function setBoxWeapon(ch, model, buildFn = buildWeapon) {
  const u = ch.userData;
  if (u.weaponModel === model) return;
  if (u.weapon) u.hand.remove(u.weapon);
  u.weapon = buildFn(model);
  u.weapon.rotation.x = Math.PI / 2; // ręka w dół -> broń przed siebie gdy ręka uniesiona
  u.hand.add(u.weapon);
  u.weaponModel = model;
}

// anim: { speed, aiming, recoil (0..1), reload (0..1 lub -1), melee (0..1), downed, seated }
function animateBox(ch, dt, a) {
  const u = ch.userData;
  if (a.downed) { u.hips.rotation.x = -Math.PI / 2; u.hips.position.y = 0.25; return; }
  u.hips.rotation.x = 0; u.hips.position.y = a.seated ? 0.55 : 0.9;
  u.walk += dt * Math.min(a.speed, 9) * 1.6;
  const sw = a.seated ? 0 : Math.sin(u.walk) * Math.min(1, a.speed / 4) * 0.7;
  u.legL.rotation.x = a.seated ? -1.4 : sw; u.legR.rotation.x = a.seated ? -1.4 : -sw;
  u.armL.rotation.x = -sw * 0.6;
  // prawa ręka trzyma broń poziomo
  let ax = -Math.PI / 2 + 0.05;
  if (a.reload >= 0) ax = -0.6 - Math.sin(a.reload * Math.PI) * 0.5;          // opuszczona do przeładowania
  if (a.melee > 0) ax = -Math.PI / 2 - 1.0 + Math.sin(a.melee * Math.PI) * 1.8; // zamach
  ax -= a.recoil * 0.35;
  u.armR.rotation.x = ax;
  u.armL.rotation.x = a.reload >= 0 ? -1.0 + Math.sin(a.reload * Math.PI * 2) * 0.4 : u.armL.rotation.x;
  if (u.weapon) {
    u.weapon.position.z = -a.recoil * 0.08;
    u.weapon.rotation.z = a.reload >= 0 ? Math.sin(a.reload * Math.PI) * 1.2 : 0; // obrót broni przy wymianie magazynka
    if (u.weapon.userData.flash) u.weapon.userData.flash.visible = a.recoil > 0.7;
  }
}


const THIEF_COLORS = {
  t_rat: 0x9a3412, t_alley: 0x0f766e, t_viper: 0x111111, t_ghost: 0x65a30d, t_chopper: 0x44403c, t_phantom: 0x6d28d9,
  t_rusty: 0x9c6b3f, t_getaway: 0x334155, t_muscle: 0x1c1917, t_armored: 0x3f6212, t_fiesta: 0x0e1013, t_wicher: 0x5a22b8, p_wicher: 0x5a22b8, t_taran: 0x4d626b, t_heli: 0x111111,
};
const POLICE_WHITE = 0xf1f5f9, POLICE_BLUE = 0x1d4ed8, GLASS = 0x7dd3fc, TIRE = 0x18181b;

const CAR_SHAPES = {
  hatch:   { L: 3.8, W: 1.75, H: 0.75, cabL: 2.0, cabH: 0.65, cabZ: -0.3, wr: 0.34 },
  sedan:   { L: 4.6, W: 1.85, H: 0.75, cabL: 2.3, cabH: 0.62, cabZ: -0.1, wr: 0.36 },
  coupe:   { L: 4.4, W: 1.85, H: 0.62, cabL: 1.9, cabH: 0.52, cabZ: -0.3, wr: 0.36 },
  suv:     { L: 4.8, W: 2.0,  H: 1.0,  cabL: 2.9, cabH: 0.75, cabZ: -0.3, wr: 0.45 },
  van:     { L: 5.4, W: 2.1,  H: 1.6,  cabL: 1.2, cabH: 0.5,  cabZ: 1.6,  wr: 0.42, boxy: true },
  super:   { L: 4.5, W: 1.95, H: 0.5,  cabL: 1.7, cabH: 0.45, cabZ: -0.2, wr: 0.36 },
  muscle:  { L: 4.9, W: 1.95, H: 0.7,  cabL: 1.9, cabH: 0.55, cabZ: -0.6, wr: 0.4 },
  armored: { L: 5.0, W: 2.2,  H: 1.4,  cabL: 1.4, cabH: 0.5,  cabZ: 1.3,  wr: 0.48, boxy: true },
};

function buildVehicleBox(def) {
  const g = new THREE.Group();
  const police = def.team === 'police';
  const color = police ? POLICE_WHITE : THIEF_COLORS[def.id] || 0x666666;
  const u = { wheels: [], lights: [], rotor: null, tail: null, spot: null, body: new THREE.Group() };
  g.add(u.body);
  if (def.kind === 'car') buildCar(u, def, color, police);
  else if (def.kind === 'moto') buildMoto(u, def, color, police);
  else buildHeli(u, def, color, police);
  g.userData = u;
  castShadows(g);
  return g;
}

function buildCar(u, def, color, police) {
  const s = CAR_SHAPES[def.body] || CAR_SHAPES.sedan;
  const b = u.body, y0 = s.wr + 0.1;
  b.add(box(s.W, s.H, s.L, color, 0, y0 + s.H / 2, 0));
  if (s.boxy) {
    b.add(box(s.W * 0.98, s.cabH, s.cabL, GLASS, 0, y0 + s.H - s.cabH / 2 - 0.1, s.cabZ + 0.05)); // szyba przednia w bryle
  } else {
    b.add(box(s.W * 0.86, s.cabH, s.cabL, color, 0, y0 + s.H + s.cabH / 2, s.cabZ));
    b.add(box(s.W * 0.8, s.cabH * 0.75, 0.05, GLASS, 0, y0 + s.H + s.cabH / 2, s.cabZ + s.cabL / 2 + 0.01));
    b.add(box(s.W * 0.88, s.cabH * 0.7, s.cabL * 0.8, GLASS, 0, y0 + s.H + s.cabH / 2, s.cabZ));
  }
  // światła
  b.add(box(0.35, 0.12, 0.05, 0xfff7cc, -s.W / 2 + 0.3, y0 + s.H * 0.65, s.L / 2 + 0.01, mat(0xfff7cc, { emissive: 0x666633 })));
  b.add(box(0.35, 0.12, 0.05, 0xfff7cc, s.W / 2 - 0.3, y0 + s.H * 0.65, s.L / 2 + 0.01, mat(0xfff7cc, { emissive: 0x666633 })));
  b.add(box(0.3, 0.1, 0.05, 0xdc2626, -s.W / 2 + 0.3, y0 + s.H * 0.65, -s.L / 2 - 0.01));
  b.add(box(0.3, 0.1, 0.05, 0xdc2626, s.W / 2 - 0.3, y0 + s.H * 0.65, -s.L / 2 - 0.01));
  if (police) {
    b.add(box(s.W + 0.02, 0.22, s.L * 0.5, POLICE_BLUE, 0, y0 + s.H * 0.5, 0));       // pas na drzwiach
    b.add(box(s.W * 0.7, 0.04, s.L * 0.22, 0x0f172a, 0, y0 + s.H + 0.01, s.L / 2 - s.L * 0.14)); // czarna maska
    const top = y0 + s.H + (s.boxy ? 0 : s.cabH);
    b.add(box(s.W * 0.7, 0.1, 0.3, 0x222222, 0, top + 0.05, s.boxy ? s.L * 0.3 : s.cabZ));
    const red = box(s.W * 0.33, 0.14, 0.28, 0, -s.W * 0.18, top + 0.15, s.boxy ? s.L * 0.3 : s.cabZ, new THREE.MeshBasicMaterial({ color: 0x7f1d1d }));
    const blue = box(s.W * 0.33, 0.14, 0.28, 0, s.W * 0.18, top + 0.15, s.boxy ? s.L * 0.3 : s.cabZ, new THREE.MeshBasicMaterial({ color: 0x1e3a8a }));
    b.add(red, blue); u.lights.push(red, blue);
  } else if (def.body === 'muscle') {
    b.add(box(0.35, 0.02, s.L + 0.01, 0xf97316, 0, y0 + s.H + 0.01, 0)); // pas wyścigowy
    b.add(box(0.6, 0.18, 0.6, 0x52525b, 0, y0 + s.H + 0.1, s.L * 0.25)); // wlot
  } else if (def.body === 'super') {
    b.add(box(s.W * 0.9, 0.06, 0.4, 0x111111, 0, y0 + s.H + 0.35, -s.L / 2 + 0.25)); // spoiler
    b.add(box(0.06, 0.3, 0.06, 0x111111, -0.6, y0 + s.H + 0.18, -s.L / 2 + 0.25)); b.add(box(0.06, 0.3, 0.06, 0x111111, 0.6, y0 + s.H + 0.18, -s.L / 2 + 0.25));
  } else if (def.body === 'armored') {
    for (const sx of [-1, 1]) b.add(box(0.06, 0.25, s.L * 0.6, 0x1f2937, sx * (s.W / 2 + 0.02), y0 + s.H * 0.6, -0.2));
  } else if (def.id === 't_rusty') {
    b.add(box(0.7, 0.02, 0.6, 0x7c2d12, 0.3, y0 + s.H + 0.005, 1.2)); // rdza
  }
  const wx = s.W / 2 - 0.08, wz = s.L / 2 - s.wr - 0.35;
  for (const [x, z] of [[-wx, wz], [wx, wz], [-wx, -wz], [wx, -wz]]) {
    const w = cyl(s.wr, s.wr, 0.28, TIRE, x, s.wr, z, 10); w.rotation.z = Math.PI / 2;
    const p = new THREE.Group(); p.position.copy(w.position); w.position.set(0, 0, 0); p.add(w);
    u.body.add(p); u.wheels.push(w);
  }
}

function buildMoto(u, def, color, police) {
  const b = u.body;
  const cfg = {
    moto_small: { L: 1.7, wr: 0.3, tank: 0.3 }, moto_road: { L: 2.0, wr: 0.33, tank: 0.35 }, moto_sport: { L: 2.05, wr: 0.33, tank: 0.4, fair: true },
    moto_tour: { L: 2.3, wr: 0.35, tank: 0.45, fair: true, bags: true }, moto_dirt: { L: 2.0, wr: 0.4, tank: 0.3, high: true }, moto_chopper: { L: 2.5, wr: 0.36, tank: 0.35, chop: true, bags: true },
  }[def.body] || { L: 2, wr: 0.33, tank: 0.35 };
  const fz = cfg.L / 2 - cfg.wr, rz = -cfg.L / 2 + cfg.wr;
  for (const z of [fz, rz]) {
    const w = cyl(cfg.wr, cfg.wr, 0.14, TIRE, 0, cfg.wr, z, 10); w.rotation.z = Math.PI / 2;
    const p = new THREE.Group(); p.position.copy(w.position); w.position.set(0, 0, 0); p.add(w); b.add(p); u.wheels.push(w);
  }
  const y = cfg.wr + (cfg.high ? 0.35 : 0.25);
  b.add(box(0.22, 0.22, cfg.L * 0.6, 0x27272a, 0, y, 0));                       // rama/silnik
  b.add(box(0.3, cfg.tank, 0.5, color, 0, y + 0.25, 0.15));                      // bak
  b.add(box(0.28, 0.1, 0.6, 0x111111, 0, y + 0.22, -0.35));                      // siodło
  b.add(box(0.05, 0.05, 0.6, 0x9ca3af, 0, y + (cfg.chop ? 0.5 : 0.35), fz - 0.1).rotateX(cfg.chop ? 0.9 : 0.4)); // widelec
  b.add(box(0.7, 0.04, 0.04, 0x9ca3af, 0, y + (cfg.chop ? 0.75 : 0.55), fz - 0.25)); // kierownica
  if (cfg.fair) b.add(box(0.4, 0.4, 0.3, color, 0, y + 0.35, fz - 0.15));
  if (cfg.bags) { b.add(box(0.18, 0.3, 0.45, police ? POLICE_WHITE : 0x3f2a1e, -0.25, y + 0.05, rz + 0.25)); b.add(box(0.18, 0.3, 0.45, police ? POLICE_WHITE : 0x3f2a1e, 0.25, y + 0.05, rz + 0.25)); }
  if (police) {
    b.add(box(0.31, 0.1, 0.51, POLICE_BLUE, 0, y + 0.25, 0.15));
    const red = box(0.08, 0.08, 0.08, 0, -0.12, y + 0.75, rz + 0.1, new THREE.MeshBasicMaterial({ color: 0x7f1d1d }));
    const blue = box(0.08, 0.08, 0.08, 0, 0.12, y + 0.75, rz + 0.1, new THREE.MeshBasicMaterial({ color: 0x1e3a8a }));
    b.add(box(0.03, 0.5, 0.03, 0x9ca3af, 0, y + 0.5, rz + 0.1)); b.add(red, blue); u.lights.push(red, blue);
  }
  b.add(box(0.12, 0.08, 0.05, 0xfff7cc, 0, y + 0.45, fz + 0.05, mat(0xfff7cc, { emissive: 0x666633 })));
  u.seatY = y + 0.25;
}

function buildHeli(u, def, color, police) {
  const b = u.body;
  const main = police ? POLICE_WHITE : 0x111111;
  b.add(box(2.0, 1.7, 3.6, main, 0, 1.55, 0.4));                        // kabina
  b.add(box(1.8, 1.1, 1.2, GLASS, 0, 1.75, 2.0));                        // szyba
  b.add(box(0.5, 0.5, 4.5, main, 0, 1.9, -3.3));                         // belka ogonowa
  b.add(box(0.12, 1.2, 0.8, police ? POLICE_BLUE : 0x7f1d1d, 0, 2.5, -5.4)); // statecznik
  if (police) { b.add(box(2.02, 0.35, 3.0, POLICE_BLUE, 0, 1.2, 0.4)); }
  else { b.add(box(2.02, 0.12, 3.6, 0x7f1d1d, 0, 1.0, 0.4)); }
  for (const sx of [-0.9, 0.9]) { b.add(box(0.1, 0.1, 3.2, 0x333333, sx, 0.1, 0.4)); b.add(box(0.08, 0.6, 0.08, 0x333333, sx, 0.4, 1.2)); b.add(box(0.08, 0.6, 0.08, 0x333333, sx, 0.4, -0.4)); }
  const rotor = new THREE.Group(); rotor.position.set(0, 2.55, 0.4);
  rotor.add(box(9.5, 0.05, 0.3, 0x222222)); rotor.add(box(0.3, 0.05, 9.5, 0x222222)); rotor.add(cyl(0.2, 0.2, 0.3, 0x222222));
  b.add(rotor); u.rotor = rotor;
  const tail = new THREE.Group(); tail.position.set(0.3, 2.3, -5.5);
  tail.add(box(0.05, 1.6, 0.2, 0x222222)); b.add(tail); u.tail = tail;
  if (police) {
    const red = box(0.25, 0.15, 0.25, 0, -0.5, 2.45, -0.8, new THREE.MeshBasicMaterial({ color: 0x7f1d1d }));
    const blue = box(0.25, 0.15, 0.25, 0, 0.5, 2.45, -0.8, new THREE.MeshBasicMaterial({ color: 0x1e3a8a }));
    b.add(red, blue); u.lights.push(red, blue);
  }
  if (def.spotlight) {
    // stożek reflektora (przezroczysty), widoczny gdy helikopter leci
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }));
    cone.visible = false; b.add(cone); u.spot = cone;
    b.add(cyl(0.25, 0.3, 0.3, 0xfde68a, 0, 0.6, 2.1));
  }
}

// Animacja pojazdu: koła, koguty, wirniki, reflektor.
function animateVehicleBox(obj, def, dt, t, st) {
  const u = obj.userData;
  const spin = (st.speed || 0) * dt;
  for (const w of u.wheels) w.rotation.x += spin / 0.35;
  if (u.lights.length) {
    const on = st.siren ? Math.floor(t * 6) % 2 : -1;
    u.lights[0].material.color.setHex(on === 0 ? 0xff2020 : 0x7f1d1d);
    u.lights[1].material.color.setHex(on === 1 ? 0x2060ff : 0x1e3a8a);
  }
  if (u.rotor) {
    const rpm = st.y > 0.2 || st.driven ? 25 : 2;
    u.rotor.rotation.y += rpm * dt; u.tail.rotation.x += rpm * 1.5 * dt;
  }
  if (u.spot) {
    u.spot.visible = st.y > 6;
    const h = st.y + 0.5;
    u.spot.scale.set(h * 0.32, h, h * 0.32); u.spot.position.set(0, -h / 2 + 0.6, 1.5);
  }
  u.body.rotation.z = st.lean || st.roll || 0;
  u.body.rotation.x = st.pitch || 0;
}

// ------------------------------------------------------------------ v17: Traktor Łysego (nagroda)
// Klasyczny ciągnik bez kabiny: czerwona maska i błotniki, kremowe felgi, duże tylne koła, pionowy wydech,
// otwarte siedzisko (kierowca jest widoczny – def.open). Przód w +Z.
export function buildUrsus(def) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const RED = def.paint || 0xc62828, DARK = 0x2b2b2b, CREAM = 0xe9dfc4, STEEL = 0x9ca3af, T = TIRE;
  const u = { glb: true, body, wheels: [], frontWheels: [], lights: [], rotor: null, tail: null, spot: null, seatY: 1.72, seatZ: -0.95 };
  // podwozie: blok silnika + skrzynia biegów
  body.add(box(0.62, 0.55, 2.3, DARK, 0, 0.95, 0.35));
  body.add(box(0.95, 0.65, 0.9, DARK, 0, 1.0, -0.85));
  // maska (czerwona, zwężająca się do przodu) i atrapa chłodnicy
  body.add(box(0.74, 0.62, 1.75, RED, 0, 1.48, 0.6));
  body.add(box(0.7, 0.07, 1.7, RED, 0, 1.82, 0.6));
  body.add(box(0.72, 0.9, 0.14, RED, 0, 1.35, 1.5));
  for (let i = 0; i < 6; i++) body.add(box(0.56, 0.05, 0.02, 0x3f3f46, 0, 1.08 + i * 0.12, 1.58)); // kratka
  body.add(box(0.2, 0.08, 0.02, CREAM, 0, 1.73, 1.58));                // znaczek
  for (const sx of [-1, 1]) {
    const lamp = cyl(0.1, 0.1, 0.12, CREAM, sx * 0.43, 1.55, 1.38, 10); lamp.rotation.x = Math.PI / 2; body.add(lamp);
    body.add(box(0.15, 0.15, 0.02, 0xfff7cc, sx * 0.43, 1.55, 1.45, mat(0xfff7cc, { emissive: 0x777744 })));
    body.add(box(0.02, 0.18, 1.2, CREAM, sx * 0.375, 1.5, 0.55));          // kremowy pasek na boku maski
  }
  // wydech (pionowy, przed szybą) i filtr powietrza
  body.add(cyl(0.055, 0.055, 1.0, 0x1f2937, 0.22, 2.25, 1.05, 8));
  body.add(cyl(0.07, 0.055, 0.12, 0x111827, 0.22, 2.78, 1.05, 8));
  body.add(cyl(0.09, 0.09, 0.4, STEEL, -0.22, 2.0, 1.12, 8));
  // kierownica, deska, siedzisko na sprężynie, błotniki tylnych kół
  body.add(box(0.5, 0.35, 0.12, RED, 0, 1.95, -0.25));
  const col = cyl(0.03, 0.03, 0.75, DARK, 0, 2.1, -0.45, 6); col.rotation.x = -0.75; body.add(col);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.025, 6, 14), mat(0x111111)); wheel.position.set(0, 2.36, -0.66); wheel.rotation.x = -0.8; body.add(wheel);
  body.add(box(0.1, 0.5, 0.1, DARK, 0, 1.45, -1.05));
  body.add(box(0.5, 0.1, 0.45, 0x111111, 0, 1.68, -1.05));
  body.add(box(0.5, 0.42, 0.08, 0x111111, 0, 1.9, -1.3));
  for (const sx of [-1, 1]) {
    body.add(box(0.5, 0.06, 1.25, RED, sx * 0.78, 2.02, -0.95));
    body.add(box(0.06, 0.5, 1.25, RED, sx * 0.55, 1.78, -0.95));
    body.add(box(0.5, 0.06, 0.4, RED, sx * 0.78, 1.82, -0.25)); // przód błotnika (stopień)
  }
  // zaczep i TUZ z tyłu
  body.add(box(0.7, 0.12, 0.25, DARK, 0, 0.85, -1.45));
  for (const sx of [-1, 1]) { const a = box(0.06, 0.06, 0.55, DARK, sx * 0.3, 0.7, -1.55); a.rotation.x = 0.3; body.add(a); }
  body.add(box(0.36, 0.1, 0.05, 0xdc2626, 0, 1.25, -1.33));            // światło tylne
  // napis na masce (napisy w świecie gry są po angielsku)
  { const c = document.createElement('canvas'); c.width = 256; c.height = 48; const x = c.getContext('2d');
    x.fillStyle = '#' + new THREE.Color(RED).getHexString(); x.fillRect(0, 0, 256, 48); x.fillStyle = '#f5efdc'; x.font = 'bold 32px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText("BALDY'S TRACTOR", 128, 26, 246);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    for (const sx of [-1, 1]) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.19), new THREE.MeshLambertMaterial({ map: tex })); pl.position.set(sx * 0.372, 1.66, 0.75); pl.rotation.y = sx * Math.PI / 2; body.add(pl); } }
  // koła: duże tylne (1,4 m), małe przednie (0,7 m), kremowe felgi
  const addWheel = (x, y, z, r, w, front) => {
    const p = new THREE.Group(); p.position.set(x, y, z);
    const spin = new THREE.Group(); p.add(spin);
    const tire = cyl(r, r, w, T, 0, 0, 0, 16); tire.rotation.z = Math.PI / 2; spin.add(tire);
    const rim = cyl(r * 0.55, r * 0.55, w + 0.02, CREAM, 0, 0, 0, 12); rim.rotation.z = Math.PI / 2; spin.add(rim);
    const hub = cyl(r * 0.18, r * 0.18, w + 0.06, RED, 0, 0, 0, 8); hub.rotation.z = Math.PI / 2; spin.add(hub);
    for (let k = 0; k < 8; k++) { const lug = box(w + 0.04, 0.07, r * 0.25, 0x1a1a1a, 0, 0, 0); const a = (k / 8) * Math.PI * 2; lug.position.set(0, Math.cos(a) * r * 0.98, Math.sin(a) * r * 0.98); lug.rotation.x = a; spin.add(lug); } // bieżnik
    body.add(p);
    if (front) { u.frontWheels.push(p); u.wheels.push(spin); } else { p.userData.rk = 0.36 / r; u.wheels.push(p); }
  };
  for (const sx of [-1, 1]) { addWheel(sx * 0.78, 0.7, -0.95, 0.7, 0.4, false); addWheel(sx * 0.6, 0.36, 1.2, 0.36, 0.2, true); }
  body.add(box(1.25, 0.1, 0.1, DARK, 0, 0.36, 1.2)); // przednia oś
  u.shadow = blobShadow(2.6, 3.8); g.add(u.shadow);
  g.userData = u;
  castShadows(g);
  return g;
}

// ------------------------------------------------------------------ v19: łódź motorowa i samolot (misja Ślusarza)
// Przód w +Z, środek przy linii wody / ziemi.
const LOCK = (x, y, z, ry = 0) => { const l = box(0.25, 0.3, 0.1, 0xfacc15, x, y, z, mat(0xfacc15, { emissive: 0x332200 })); l.rotation.y = ry; return l; }; // kłódka
// v50: niewidoczna pokrywa na wysokości burt – fala nie jest rysowana wewnątrz łodzi (zapisuje tylko głębię, tuż przed wodą)
const DRY = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true });
const dryDeck = () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 5).rotateX(-Math.PI / 2), DRY); m.position.set(0, 0.95, -0.4); m.renderOrder = -2; m.name = 'DryDeck'; return m; };
function buildFromGlb(def, extra, paint, lock, deck) { // łódź i samolot z plików GLB (v31)
  const g = new THREE.Group(), body = ASSETS.vehicles[def.body].clone(true); g.add(body);
  const u = { glb: true, body, wheels: [], frontWheels: [], lights: [], rotor: null, tail: null, spot: null, ...extra };
  body.traverse((o) => { if (o.name === 'Prop') u.prop = o; if (o.isMesh && o.material.name === 'Paint') o.material = paintFor({ ...def, paint: def.paint ?? paint }, o.material); });
  if (deck) body.add(deck());
  body.add(lock); u.padlock = lock; if (def.kind === 'plane') { u.shadow = blobShadow(11, 9); g.add(u.shadow); } else u.shadow = null;
  g.userData = u; castShadows(g); return g;
}
export function buildSpeedboat(def) {
  if (ASSETS.vehicles.speedboat) return buildFromGlb(def, { seatY: 1.0, seatZ: -0.6, boat: true }, 0xf4f6f8, LOCK(0, 1.05, 3.6), dryDeck);
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const WHITE = def.paint || 0xf8fafc, NAVY = 0x1e3a5f, RED = 0xb91c1c, WOOD = 0x9a6b3c;
  const u = { glb: true, body, wheels: [], frontWheels: [], lights: [], rotor: null, tail: null, spot: null, seatY: 1.0, seatZ: -0.6, boat: true };
  body.add(box(2.3, 0.55, 5.4, NAVY, 0, -0.05, -0.2));                       // dno (pod wodą)
  body.add(box(2.5, 0.7, 5.6, WHITE, 0, 0.55, -0.2));                        // burty
  body.add(box(2.55, 0.16, 5.65, RED, 0, 0.82, -0.2));                       // pasek
  const bow = new THREE.Mesh(new THREE.ConeGeometry(1.27, 2.4, 4).rotateX(Math.PI / 2).rotateZ(Math.PI / 4).scale(1, 0.45, 1).translate(0, 0.5, 3.75), mat(WHITE));
  body.add(bow);
  body.add(box(2.1, 0.08, 4.4, WOOD, 0, 0.88, -0.6));                       // pokład
  body.add(box(1.9, 0.6, 0.08, 0x7dd3fc, 0, 1.25, 1.05)); body.children.at(-1).rotation.x = -0.45; // szyba
  body.add(box(0.9, 0.6, 0.5, 0xe5e7eb, 0.45, 1.15, 0.6));                   // konsola sterowa
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 6, 14), mat(0x111111)); wheel.position.set(0.45, 1.5, 0.35); wheel.rotation.x = -0.6; body.add(wheel);
  for (const sx of [-1, 1]) body.add(box(0.8, 0.35, 0.8, 0x334155, sx * 0.55, 1.08, -0.6)); // fotele
  body.add(box(2.0, 0.35, 0.9, 0x334155, 0, 1.08, -2.0));                    // kanapa z tyłu
  body.add(box(0.6, 0.9, 0.5, 0x111827, 0, 0.8, -3.15));                     // silnik za rufą
  body.add(box(0.15, 0.7, 0.15, 0x111827, 0, 0.2, -3.25));
  const lock = box(0.25, 0.3, 0.1, 0xfacc15, 0, 0.95, 2.9, mat(0xfacc15, { emissive: 0x332200 })); body.add(lock); u.padlock = lock; // kłódka na łańcuchu przy dziobie
  u.shadow = null;
  g.userData = u;
  castShadows(g);
  return g;
}

export function buildPlane(def) {
  if (ASSETS.vehicles.plane) return buildFromGlb(def, { seatY: 1.2, seatZ: 0.6, plane: true }, 0xf4f6f8, LOCK(0.7, 1.15, 1.2, Math.PI / 2));
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const WHITE = def.paint || 0xf1f5f9, BLUE = 0x1d4ed8, RED = 0xdc2626, DARK = 0x1f2937;
  const u = { glb: true, body, wheels: [], frontWheels: [], lights: [], rotor: null, tail: null, spot: null, seatY: 1.2, seatZ: 0.6, plane: true };
  const Y = 1.45; // oś kadłuba
  body.add(box(1.25, 1.3, 4.2, WHITE, 0, Y, 0.5));                           // kabina / kadłub
  const tailCone = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.18, 4.2, 8).rotateX(Math.PI / 2).translate(0, Y + 0.15, -3.6), mat(WHITE));
  body.add(tailCone);
  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.62, 1.2, 8).rotateX(Math.PI / 2).translate(0, Y - 0.05, 3.2), mat(WHITE));
  body.add(nose);
  body.add(box(1.27, 0.2, 7.5, BLUE, 0, Y - 0.15, -1.2));                    // pasek
  body.add(box(1.1, 0.5, 1.6, 0x7dd3fc, 0, Y + 0.45, 1.3));                  // okna kabiny
  body.add(box(1.0, 0.45, 0.06, 0x7dd3fc, 0, Y + 0.4, 2.62));                // szyba przednia
  // skrzydła (górnopłat) z zastrzałami
  body.add(box(11, 0.16, 1.7, WHITE, 0, Y + 0.72, 0.8));
  for (const sx of [-1, 1]) {
    body.add(box(0.9, 0.17, 1.72, RED, sx * 5.1, Y + 0.72, 0.8));            // końcówki skrzydeł
    const strut = box(0.07, 1.6, 0.07, DARK, sx * 1.6, Y - 0.05, 0.9); strut.rotation.z = sx * 1.05; body.add(strut);
  }
  // usterzenie
  body.add(box(3.6, 0.1, 1.0, WHITE, 0, Y + 0.25, -5.3));
  body.add(box(0.1, 1.4, 1.1, WHITE, 0, Y + 0.95, -5.4));
  body.add(box(0.12, 0.5, 0.6, RED, 0, Y + 1.45, -5.55));
  // śmigło i kołpak
  const prop = new THREE.Group(); prop.position.set(0, Y - 0.05, 3.85);
  prop.add(new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.4, 8).rotateX(Math.PI / 2), mat(RED)));
  prop.add(box(0.14, 2.1, 0.05, DARK, 0, 0, -0.1));
  body.add(prop); u.prop = prop;
  // podwozie: dwa koła główne + przednie
  const wheelAt = (x, z, r) => { const w = cyl(r, r, 0.18, TIRE, x, r, z, 12); w.rotation.z = Math.PI / 2; body.add(w); };
  for (const sx of [-1, 1]) { wheelAt(sx * 1.2, 0.2, 0.33); const leg = box(0.08, 0.75, 0.08, DARK, sx * 0.9, 0.6, 0.2); leg.rotation.z = sx * 0.8; body.add(leg); }
  wheelAt(0, 2.8, 0.25); body.add(box(0.08, 0.7, 0.08, DARK, 0, 0.6, 2.8));
  const lock = box(0.25, 0.3, 0.1, 0xfacc15, 0.65, Y - 0.3, 1.2, mat(0xfacc15, { emissive: 0x332200 })); lock.rotation.y = Math.PI / 2; body.add(lock); u.padlock = lock;
  u.shadow = blobShadow(11, 9); g.add(u.shadow);
  g.userData = u;
  castShadows(g);
  return g;
}

