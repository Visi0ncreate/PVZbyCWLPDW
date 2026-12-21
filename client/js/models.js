// Proceduralne modele low-poly: postacie, bronie, pojazdy. Wszystko z prostych brył,
// przodem w +Z, środek przy ziemi. Materiały są współdzielone (cache), żeby było lekko.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ASSETS, HUMAN_PARTS } from './assets.js';
import { buildRigCharacter, animateRig, setRigWeapon } from './rig.js';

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

// ------------------------------------------------------------------ BRONIE
const GUN = 0x34373d, STEEL = 0xa3aab3, WOOD = 0x8f5a2c; // płaskie kolory jak w broni low-poly
export function buildWeapon(model) {
  const g = new THREE.Group();
  const add = (m) => (g.add(m), m);
  switch (model) {
    case 'pistol':
      add(box(0.05, 0.07, 0.2, GUN, 0, 0.03, 0.06)); add(box(0.045, 0.12, 0.06, GUN, 0, -0.04, -0.01)); break;
    case 'revolver':
      add(box(0.04, 0.04, 0.22, STEEL, 0, 0.04, 0.1)); add(cyl(0.035, 0.035, 0.06, STEEL, 0, 0.03, 0.0, 8).rotateX(Math.PI / 2));
      add(box(0.045, 0.12, 0.05, WOOD, 0, -0.04, -0.04)); break;
    case 'taser':
      add(box(0.05, 0.08, 0.17, 0xfacc15, 0, 0.03, 0.05)); add(box(0.04, 0.11, 0.05, 0x111111, 0, -0.05, -0.02));
      add(box(0.045, 0.03, 0.03, 0x111111, 0, 0.03, 0.15)); break;
    case 'baton':
      add(cyl(0.018, 0.022, 0.55, 0x111111, 0, 0, 0.22).rotateX(Math.PI / 2)); add(box(0.08, 0.04, 0.04, STEEL, 0.07, -0.03, -0.02)); break;
    case 'crowbar':
      add(box(0.03, 0.03, 0.62, 0xb22222, 0, 0, 0.26)); add(box(0.03, 0.1, 0.03, 0xb22222, 0, 0.05, 0.56)); break;
    case 'shotgun':
      add(box(0.06, 0.06, 0.7, GUN, 0, 0.03, 0.25)); add(box(0.05, 0.05, 0.3, WOOD, 0, -0.01, 0.25));
      add(box(0.05, 0.12, 0.25, WOOD, 0, -0.04, -0.18)); break;
    case 'sawnoff':
      add(box(0.09, 0.05, 0.36, STEEL, 0, 0.03, 0.14)); add(box(0.06, 0.12, 0.18, WOOD, 0, -0.04, -0.08)); break;
    case 'smg':
      add(box(0.06, 0.09, 0.34, GUN, 0, 0.03, 0.1)); add(box(0.04, 0.16, 0.05, GUN, 0, -0.08, 0.12)); add(box(0.045, 0.1, 0.05, GUN, 0, -0.05, -0.02)); break;
    case 'rifle':
      add(box(0.06, 0.1, 0.55, GUN, 0, 0.03, 0.2)); add(box(0.04, 0.17, 0.07, GUN, 0, -0.08, 0.22)); add(box(0.05, 0.1, 0.22, GUN, 0, 0.0, -0.17));
      add(box(0.02, 0.02, 0.25, GUN, 0, 0.04, 0.58)); add(box(0.03, 0.04, 0.1, 0x444444, 0, 0.1, 0.18)); break;
    case 'sniper':
      add(box(0.06, 0.09, 0.7, 0x3b4a32, 0, 0.03, 0.2)); add(box(0.022, 0.022, 0.5, GUN, 0, 0.05, 0.75));
      add(cyl(0.035, 0.035, 0.3, GUN, 0, 0.13, 0.2).rotateX(Math.PI / 2)); add(box(0.06, 0.12, 0.25, 0x3b4a32, 0, -0.03, -0.22)); break;
    case 'cuffs': {
      for (const sx of [-1, 1]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.009, 6, 16), mat(0xc0c4c8)); r.position.set(sx * 0.055, 0, 0.06); r.rotation.y = Math.PI / 2; add(r); }
      add(box(0.06, 0.012, 0.012, 0x9ca3af, 0, 0, 0.06)); break;
    }
    case 'medkit':
      add(box(0.2, 0.14, 0.09, 0xf5f5f5, 0, 0, 0.06)); add(box(0.1, 0.03, 0.095, 0xdc2626, 0, 0, 0.06)); add(box(0.03, 0.1, 0.095, 0xdc2626, 0, 0, 0.06));
      add(box(0.06, 0.02, 0.02, 0x6b7280, 0, 0.08, 0.06)); break;
    case 'key': // kluczyki: pilot + grot
      add(box(0.035, 0.016, 0.06, 0x111827, 0, 0, 0.02)); add(box(0.02, 0.018, 0.012, 0xdc2626, 0, 0.009, 0.03));
      add(box(0.012, 0.006, 0.07, 0xc0c4c8, 0, 0, 0.085)); add(new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.003, 5, 10), mat(0xc0c4c8))).position.set(0, 0, -0.02); break;
    case 'lockpick':
      add(box(0.012, 0.012, 0.2, STEEL, 0, 0, 0.08)); add(box(0.012, 0.012, 0.2, STEEL, 0.02, 0.005, 0.08)); add(box(0.03, 0.05, 0.06, 0x7c2d12, 0.01, 0, -0.03));
      add(box(0.012, 0.03, 0.012, STEEL, 0, 0.015, 0.18)); break;
    case 'paraglider': // v19: zwinięta paralotnia (plecak + pomarańczowa czasza)
      add(box(0.12, 0.16, 0.08, 0x1f2937, 0, 0, 0)); add(box(0.13, 0.07, 0.09, 0xf97316, 0, 0.1, 0)); add(box(0.02, 0.12, 0.02, 0x111111, 0.05, -0.02, 0.05)); break;
    case 'hangglider': // v20: złożona lotnia (rurki + zwinięte żółto-czerwone skrzydło)
      add(box(0.04, 0.04, 0.34, 0x9ca3af, 0, 0, 0)); add(box(0.09, 0.07, 0.3, 0xfacc15, 0, 0.05, 0)); add(box(0.092, 0.02, 0.3, 0xdc2626, 0, 0.09, 0)); break;
    case 'artur': { // ikona: mały Artur (w ręce się go nie trzyma – patrz setCharacterWeapon)
      const m = buildArtur(0.06); m.rotation.y = Math.PI / 2; add(m); break;
    }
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
const SKINS = [0xe9c1a0, 0xd9a882, 0xc68b62, 0x9c6b4a, 0x70482f, 0xf0cfb4];
const HAIRS = [0x1b120c, 0x3a2617, 0x6b4a2b, 0xa58050, 0x2a2a2a, 0x8a8a8a];
const SHIRTS = [0xb91c1c, 0x2563eb, 0x16a34a, 0xf59e0b, 0xe5e7eb, 0x7c3aed, 0x0f766e, 0x9f1239, 0x334155, 0xd97706];
const PANTS = [0x1e293b, 0x374151, 0x3b4a63, 0x57534e, 0x78350f, 0x111827];
export const HUMAN_SIT_PELVIS = 0.62; // wysokość miednicy w pozie siedzącej (dopasowanie do siodła)

// Postacie i pojazdy rzucają prawdziwe cienie od słońca.
function castShadows(obj) { obj.traverse((o) => { if (o.isMesh && !o.material.transparent) o.castShadow = true; }); }

// Scal proste bryły akcesorium w jedną siatkę z kolorami wierzchołków (1 wywołanie rysowania).
const accMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
export function bake(group) {
  group.updateMatrixWorld(true);
  const parts = [], other = [];
  group.traverse((o) => {
    if (!o.isMesh || o === group) return;
    if (o.material.map) { other.push(o); return; }
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const geo = g.index ? g.toNonIndexed() : g;
    const c = o.material.color, col = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < col.length; i += 3) { col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(geo);
  });
  const out = new THREE.Group();
  if (parts.length) out.add(new THREE.Mesh(mergeGeometries(parts, false), accMat));
  for (const o of other) { o.removeFromParent(); o.applyMatrix4(group.matrixWorld); out.add(o); }
  return out;
}

function rigidAttach(bone, obj, worldPos) {
  obj = bake(obj);
  // dołącz obiekt do kości tak, by w pozie spoczynkowej miał orientację modelu (przód +Z)
  bone.updateWorldMatrix(true, false);
  const q = new THREE.Quaternion(); bone.getWorldQuaternion(q);
  obj.quaternion.copy(q.invert());
  obj.position.copy(bone.worldToLocal(worldPos.clone()));
  bone.add(obj);
}

export function buildCharacter(team, opts = {}) {
  // gracze i NPC drużyn: nowe modele policjanta i złodzieja (gdy wczytane)
  if (ASSETS.chars[team]) return buildRigCharacter(team, opts);
  const H = ASSETS.human;
  if (!H) return buildCharacterBox(team === 'police' ? 'police' : 'thieves');
  const root = new THREE.Group();
  const model = SkeletonUtils.clone(H.scene);
  root.add(model);
  let seed = opts.seed ?? Math.floor(Math.random() * 1e6);
  const pick = (arr) => arr[(seed = (seed * 16807) % 2147483647) % arr.length];
  const look = opts.look || TEAM_LOOK[team] || { Shirt: pick(SHIRTS), Pants: pick(PANTS), Shoes: pick([0x1b1b1b, 0x5b3a22, 0xe5e7eb]) };
  const colors = { Skin: pick(SKINS), Hair: pick(HAIRS), ...look };
  model.traverse((o) => {
    if (!o.isMesh) return;
    if (o.name === 'HumanBody' && o.geometry.attributes.part) {
      // własna kopia kolorów (geometria pozycji/kości współdzielona)
      const part = o.geometry.attributes.part, n = part.count, col = new Float32Array(n * 3), c = new THREE.Color();
      const pc = HUMAN_PARTS.map((k) => new THREE.Color(colors[k] ?? 0x888888));
      for (let i = 0; i < n; i++) { c.copy(pc[part.getX(i)]); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
      const g = o.geometry.clone(); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); o.geometry = g;
      return;
    }
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const cloned = mats.map((m) => { const c = m.clone(); const k = m.name.replace(/\.\d+$/, ''); if (colors[k] != null) c.color.setHex(colors[k]); c.roughness = 0.85; c.metalness = 0; return c; });
    o.material = Array.isArray(o.material) ? cloned : cloned[0];
  });
  model.updateMatrixWorld(true);
  const bone = (n) => model.getObjectByName(n);
  const head = bone('head'), chest = bone('chest'), handR = bone('handR'), top = bone('headtop');
  const headTopW = top ? top.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 1.78, 0);
  const headTopY = Math.max(1.78, headTopW.y + 0.1); // kość 'headtop' leży ~10 cm pod czubkiem włosów
  // akcesoria drużyn
  const hips = bone('spine') || bone('Bone');
  if (team === 'police' && head && chest) {
    // czapka: niebieska z czarnym otokiem, daszkiem i żółtą odznaką
    const cap = new THREE.Group();
    cap.add(cyl(0.122, 0.112, 0.09, 0x2f5fb8, 0, 0.005, 0, 10));
    cap.add(cyl(0.118, 0.118, 0.03, 0x111827, 0, -0.04, 0, 10));
    const brim = box(0.2, 0.016, 0.1, 0x111827, 0, -0.05, 0.11); brim.rotation.x = 0.15; cap.add(brim);
    cap.add(box(0.045, 0.045, 0.012, 0xfacc15, 0, 0.005, 0.12));
    rigidAttach(head, cap, new THREE.Vector3(0, headTopY - 0.015, 0.005));
    // okulary przeciwsłoneczne i wąsy
    const face = new THREE.Group();
    face.add(box(0.068, 0.036, 0.02, 0x111111, -0.038, 0, 0)); face.add(box(0.068, 0.036, 0.02, 0x111111, 0.038, 0, 0));
    face.add(box(0.17, 0.012, 0.012, 0x111111, 0, 0.012, -0.004));
    face.add(box(0.075, 0.018, 0.018, 0x3a2617, 0, -0.058, -0.012));
    rigidAttach(head, face, new THREE.Vector3(0, headTopY - 0.105, 0.092));
    // krawat i odznaka na piersi
    const tie = new THREE.Group();
    tie.add(box(0.04, 0.035, 0.02, 0x111111, 0, 0.12, 0));
    tie.add(box(0.034, 0.22, 0.014, 0x111111, 0, -0.01, 0));
    tie.add(box(0.05, 0.055, 0.014, 0xfacc15, -0.065, 0.06, -0.006));
    rigidAttach(chest, tie, new THREE.Vector3(0, 1.235, 0.088));
    if (hips) { // czarny pas z mosiężną klamrą
      const belt = new THREE.Group();
      const ring = cyl(1, 1, 0.045, 0x111111, 0, 0, 0, 8); ring.scale.set(0.168, 1, 0.093); belt.add(ring);
      belt.add(box(0.05, 0.04, 0.012, 0xd4a017, 0, 0, 0.095));
      rigidAttach(hips, belt, new THREE.Vector3(0, 0.95, 0));
    }
  } else if (team === 'thieves' && head && chest && opts.balaclava) {
    // paser w kryjówce: czarna kominiarka zakrywająca całą głowę, tylko szpara na oczy
    const bal = new THREE.Group();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.128, 16, 12), mat(0x0a0a0c)); dome.scale.set(1, 1.18, 1.05); bal.add(dome);
    bal.add(box(0.15, 0.03, 0.02, colors.Skin, 0, 0.035, 0.125));
    bal.add(box(0.025, 0.012, 0.012, 0x111111, -0.035, 0.035, 0.137)); bal.add(box(0.025, 0.012, 0.012, 0x111111, 0.035, 0.035, 0.137));
    bal.add(box(0.06, 0.012, 0.012, 0x27272a, 0, -0.07, 0.13));
    rigidAttach(head, bal, new THREE.Vector3(0, headTopY - 0.13, 0.01));
    const vest = new THREE.Group();
    vest.add(box(0.34, 0.36, 0.23, 0x1f2937, 0, 0, 0));
    vest.add(box(0.1, 0.08, 0.02, 0x374151, -0.08, -0.08, 0.12)); vest.add(box(0.1, 0.08, 0.02, 0x374151, 0.08, -0.08, 0.12));
    rigidAttach(chest, vest, new THREE.Vector3(0, 1.3, 0.0));
  } else if (team === 'thieves' && head && chest) {
    // kaptur (otwarty z przodu), czarna maska na dolnej części twarzy, suwak bluzy, rękawiczki
    const hood = new THREE.Group();
    hood.add(new THREE.Mesh(new THREE.SphereGeometry(0.14, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.38), mat(0x1c1c20))); // wierzch kaptura
    hood.add(new THREE.Mesh(new THREE.SphereGeometry(0.14, 9, 6, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, Math.PI * 0.38, Math.PI * 0.34), mat(0x1c1c20))); // boki, otwarte z przodu
    hood.scale.set(1.08, 1.12, 1.1);
    rigidAttach(head, hood, new THREE.Vector3(0, headTopY - 0.13, -0.012));
    const mask = new THREE.Group();
    mask.add(box(0.17, 0.11, 0.06, 0x0c0c0e, 0, 0, 0)); mask.add(box(0.1, 0.05, 0.06, 0x0c0c0e, 0, -0.07, -0.01));
    rigidAttach(head, mask, new THREE.Vector3(0, headTopY - 0.195, 0.06));
    const zip = new THREE.Group();
    zip.add(box(0.014, 0.4, 0.02, 0x9ca3af, 0, 0, 0)); zip.add(box(0.11, 0.07, 0.02, 0x2a2a2f, 0, -0.17, 0.004)); // suwak + kieszeń
    rigidAttach(chest, zip, new THREE.Vector3(0, 1.17, 0.08));
    for (const hb of [handR, bone('handL')]) {
      if (!hb) continue;
      const glove = new THREE.Group(); glove.add(box(0.075, 0.07, 0.085, 0x111111, 0, 0, 0));
      rigidAttach(hb, glove, hb.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, -0.035, 0)));
    }
    const pack = new THREE.Group();
    pack.add(box(0.28, 0.34, 0.14, 0x2f3a24, 0, 0, 0)); pack.add(box(0.24, 0.11, 0.03, 0x26301d, 0, -0.08, 0.08));
    pack.add(box(0.08, 0.06, 0.02, 0xd4a017, 0, 0.12, 0.08)); // $
    rigidAttach(chest, pack, new THREE.Vector3(0, 1.28, -0.19));
  }
  // v17: Łysy – łysa głowa (włosy w kolorze skóry + błyszcząca kopuła), ruda kozia bródka bez wąsów
  if (opts.bald && head) {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.118, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), new THREE.MeshLambertMaterial({ color: colors.Skin, emissive: 0x1a0f08 }));
    dome.scale.set(1, 0.78, 1.06);
    rigidAttach(head, dome, new THREE.Vector3(0, headTopY - 0.115, -0.004));
    const shine = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff1e0, transparent: true, opacity: 0.55 }));
    shine.scale.set(1.4, 0.35, 1); rigidAttach(head, shine, new THREE.Vector3(0.03, headTopY - 0.035, 0.03));
    const beard = new THREE.Group(), RED = 0xc2410c;
    beard.add(box(0.062, 0.05, 0.035, RED, 0, 0, 0));                    // bródka na brodzie
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.075, 6), mat(RED)); tip.rotation.x = Math.PI; tip.position.set(0, -0.055, 0.004); beard.add(tip); // kozi szpic
    beard.add(box(0.024, 0.03, 0.02, 0xb45309, 0, 0.036, 0.008));         // paseczek pod dolną wargą (bez wąsów)
    rigidAttach(head, beard, new THREE.Vector3(0, headTopY - 0.225, 0.088));
  }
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
    mixer.stopAllAction();
  }
  const act = {};
  for (const name of ['idle', 'walk', 'run']) {
    for (const part of ['lower', 'arms']) {
      const c = H.clips[`${name}:${part}`]; if (!c) continue;
      const a = mixer.clipAction(c); a.play(); a.setEffectiveWeight(name === 'idle' ? 1 : 0); act[`${name}:${part}`] = a;
    }
  }
  for (const name of ['aim', 'reload', 'melee', 'wave']) {
    const c = H.clips[`${name}:arms`]; if (!c) continue;
    const a = mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); act[name] = a;
  }
  if (H.clips.sit) { const a = mixer.clipAction(H.clips.sit); a.play(); a.setEffectiveWeight(0); act.sit = a; }
  root.userData = { glb: true, model, mixer, act, mount, weapon: null, weaponModel: null, melee: true, phase: Math.random() * 10, headTopY };
  castShadows(root);
  return root;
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
  u.melee = !model || ['baton', 'crowbar', 'cuffs', 'medkit', 'lockpick', 'key'].includes(model);
}

// a: { speed, recoil, reload (0..1 lub -1), melee (0..1), downed, seated, wave }
export function animateCharacter(ch, dt, a) {
  const u = ch.userData;
  if (u.rig) return animateRig(ch, dt, a);
  if (!u.glb) return animateBox(ch, dt, a);
  const A = u.act, sp = a.seated || a.downed ? 0 : Math.max(0, a.speed || 0);
  // wagi lokomocji
  const wWalk = THREE.MathUtils.clamp(sp / 1.6, 0, 1) * (1 - THREE.MathUtils.clamp((sp - 3.2) / 2.2, 0, 1));
  const wRun = THREE.MathUtils.clamp((sp - 3.2) / 2.2, 0, 1);
  const wIdle = Math.max(0, 1 - wWalk - wRun);
  const seat = a.seated ? 1 : 0;
  const set = (k, w) => { if (A[k]) A[k].setEffectiveWeight(w); };
  set('idle:lower', wIdle * (1 - seat)); set('walk:lower', wWalk * (1 - seat)); set('run:lower', wRun * (1 - seat));
  if (A['walk:lower']) A['walk:lower'].timeScale = Math.max(0.6, sp / 1.5);
  if (A['run:lower']) A['run:lower'].timeScale = Math.max(0.7, sp / 5.6);
  // ręce
  let aim = u.melee || a.noAim ? 0 : 1, rel = 0, mel = 0, wave = a.wave ? 1 : 0;
  if (a.reload >= 0) { rel = 1; aim = 0; A.reload && (A.reload.time = a.reload * A.reload.getClip().duration); }
  if (a.melee > 0) { mel = 1; aim = 0; A.melee && (A.melee.time = (1 - a.melee) * A.melee.getClip().duration); }
  if (wave) aim = 0;
  const over = Math.min(1, aim + rel + mel + wave);
  const loco = (1 - over) * (1 - seat);
  set('idle:arms', wIdle * loco); set('walk:arms', wWalk * loco); set('run:arms', wRun * loco);
  if (A['walk:arms']) A['walk:arms'].timeScale = A['walk:lower']?.timeScale || 1;
  if (A['run:arms']) A['run:arms'].timeScale = A['run:lower']?.timeScale || 1;
  set('aim', aim); set('reload', rel); set('melee', mel); set('wave', wave);
  if (A.reload) A.reload.timeScale = 0; if (A.melee) A.melee.timeScale = 0;
  set('sit', seat * (1 - over * 0.0));
  if (seat && over > 0) set('sit', 1); // przy siedzeniu ręce i tak celują (nogi z sit)
  u.mixer.update(dt);
  // odrzut i błysk
  if (u.weapon) {
    u.weapon.position.z = -(a.recoil || 0) * 0.06;
    if (u.weapon.userData.flash) u.weapon.userData.flash.visible = (a.recoil || 0) > 0.7;
  }
  // powalony: leży na ziemi
  if (a.downed) { u.model.rotation.x = -Math.PI / 2; u.model.position.y = 0.2; u.model.position.z = -0.9; }
  else { u.model.rotation.x = 0; u.model.position.y = 0; u.model.position.z = 0; }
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
  m.rotation.x = -Math.PI / 2; m.position.y = 0.08; m.renderOrder = 1;
  return m;
}

// ------------------------------------------------------------------ POJAZDY (modele z Blendera)
const THIEF_PAINT = {
  t_rat: 0x9a3412, t_alley: 0x0f766e, t_viper: 0x18181b, t_ghost: 0x65a30d, t_chopper: 0x44403c, t_phantom: 0x6d28d9,
  t_rusty: 0x8a5a33, t_getaway: 0x334155, t_muscle: 0x7f1d1d, t_heist: 0xd6d3d1, t_armored: 0x3f4f24, t_shadow: 0xb5121b, t_fiesta: 0x0e1013, t_heli: 0x18181b,
};
const paintCache = new Map();
function paintFor(def, base) {
  const key = def.id + ':' + (def.paint ?? ''); // v25: lakier z tuningu
  if (!paintCache.has(key)) {
    const m = base.clone();
    m.color.setHex(def.paint ?? (def.team === 'police' ? 0xf4f6f8 : THIEF_PAINT[def.id] || 0x666666));
    m.metalness = def.id === 't_rusty' ? 0.05 : 0.45; m.roughness = def.id === 't_rusty' ? 0.85 : 0.32;
    paintCache.set(key, m);
  }
  return paintCache.get(key);
}

// v28: wysokość i położenie (do przodu) dachu modeli bez własnej belki świetlnej
const POLICE_ROOF = { lancer: [1.48, -0.25], fiesta: [1.46, -0.4] };
function policeLightbar(u, y, z) {
  const bar = new THREE.Group(); bar.name = 'Lightbar';
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.06, 0.22), new THREE.MeshStandardMaterial({ color: 0x1f2937, flatShading: true }));
  base.position.y = 0.03; bar.add(base);
  for (const red of [true, false]) {
    const m = new THREE.MeshStandardMaterial({ color: red ? 0xdc2626 : 0x2563eb, emissive: red ? 0xff2020 : 0x2060ff, emissiveIntensity: 0.4, flatShading: true });
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.09, 0.18), m);
    l.position.set(red ? -0.24 : 0.24, 0.1, 0); bar.add(l);
    u.lights.push({ m, red });
  }
  bar.position.set(0, y, z);
  return bar;
}

export function buildVehicle(def) {
  if (def.body === 'ursus') return buildUrsus(def); // v17: traktor z misji Łysego – model z brył
  if (def.kind === 'boat') return buildSpeedboat(def); // v19: misja Ślusarza
  if (def.kind === 'plane') return buildPlane(def);
  const src = (def.team === 'civ' && ASSETS.vehiclesFlat[def.body]) || ASSETS.vehicles[def.body];
  if (!src) return buildVehicleBox(def);
  const g = new THREE.Group();
  const body = src.clone(true);
  g.add(body);
  const police = def.team === 'police';
  const u = { glb: true, body, wheels: [], frontWheels: [], lights: [], rotor: null, tail: null, spot: null, seatY: 0.75 };
  const hide = [];
  body.traverse((o) => {
    const n = o.name || '';
    if (/^Wheel_/.test(n)) { u.wheels.push(o); if (/^Wheel_F/.test(n)) u.frontWheels.push(o); }
    if (n === 'Rotor') u.rotor = o;
    if (n === 'TailRotor') u.tail = o;
    if (n === 'SeatPoint') { const sp = o.getWorldPosition(new THREE.Vector3()); u.seatY = sp.y; u.seatZ = sp.z; }
    if (def.tipper && TIPPER_NODES.has(n)) { u.tipper = u.tipper || {}; u.tipper[n] = o; }
    if (!police && (/^Livery/.test(n) || /^Lightbar/.test(n))) hide.push(o);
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
  // v28: Lancer i Fiesta od Patryka nie mają koguta – w policji dokładamy belkę świetlną na dachu.
  const roof = police && !u.lights.length && POLICE_ROOF[def.body];
  if (roof) body.add(policeLightbar(u, roof[0], roof[1]));
  if (u.tipper?.Load) u.tipper.Load.visible = false; // zamiast żwiru na pace leży Artur
  if (def.spotlight) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
    cone.visible = false; g.add(cone); u.spot = cone;
  }
  const sz = new THREE.Box3().setFromObject(body).getSize(new THREE.Vector3());
  u.shadow = blobShadow(sz.x * 1.5, sz.z * 1.25); g.add(u.shadow);
  g.userData = u;
  castShadows(g);
  return g;
}

export function animateVehicle(obj, def, dt, t, st) {
  const u = obj.userData;
  if (!u.glb) return animateVehicleBox(obj, def, dt, t, st);
  const spin = (st.speed || 0) * dt / (def.kind === 'moto' ? 0.33 : 0.36);
  for (const w of u.wheels) w.rotation.x += spin * (w.userData.rk || 1);
  for (const w of u.frontWheels) w.rotation.y = THREE.MathUtils.clamp(st.steer || 0, -0.5, 0.5);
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
  if (u.boat) u.body.position.y = Math.sin(t * 1.7 + (st.ph || 0)) * 0.06;
  if (u.shadow) { u.shadow.position.y = -alt + 0.08; u.shadow.material.opacity = Math.max(0.15, 1 - alt / 60); }
  u.body.rotation.z = st.lean || st.roll || 0;
  u.body.rotation.x = st.pitch || 0;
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

// v15: Artur – model od Patryka (chlopak_gruby.glb, 5,67 m wysokości w pliku). h = docelowa wysokość w metrach.
// v16: postać z misji to Artur; napis z koszulki usunięty z pliku (client/models/artur.glb).
// (w grze 3,6 m – 2× gracz). Bez szkieletu: stoi, a niesiony / leżący jest obracany w całości.
export function buildArtur(h = 3.6) {
  const src = ASSETS.props.artur;
  const g = new THREE.Group();
  if (src) {
    const m = src.clone(true);
    const bb = new THREE.Box3().setFromObject(m), H = bb.max.y - bb.min.y || 1;
    m.scale.multiplyScalar(h / H); m.position.y = -bb.min.y * (h / H);
    m.traverse((o) => { if (o.isMesh) { o.castShadow = true; if (o.material) { o.material = o.material.clone(); o.material.roughness = 0.85; o.material.metalness = 0; } } });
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
  t_rusty: 0x9c6b3f, t_getaway: 0x334155, t_muscle: 0x1c1917, t_heist: 0xd6d3d1, t_armored: 0x3f6212, t_shadow: 0x2e1065, t_fiesta: 0x0e1013, t_heli: 0x111111,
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
  b.add(box(0.05, 0.05, 0.6, STEEL, 0, y + (cfg.chop ? 0.5 : 0.35), fz - 0.1).rotateX(cfg.chop ? 0.9 : 0.4)); // widelec
  b.add(box(0.7, 0.04, 0.04, STEEL, 0, y + (cfg.chop ? 0.75 : 0.55), fz - 0.25)); // kierownica
  if (cfg.fair) b.add(box(0.4, 0.4, 0.3, color, 0, y + 0.35, fz - 0.15));
  if (cfg.bags) { b.add(box(0.18, 0.3, 0.45, police ? POLICE_WHITE : 0x3f2a1e, -0.25, y + 0.05, rz + 0.25)); b.add(box(0.18, 0.3, 0.45, police ? POLICE_WHITE : 0x3f2a1e, 0.25, y + 0.05, rz + 0.25)); }
  if (police) {
    b.add(box(0.31, 0.1, 0.51, POLICE_BLUE, 0, y + 0.25, 0.15));
    const red = box(0.08, 0.08, 0.08, 0, -0.12, y + 0.75, rz + 0.1, new THREE.MeshBasicMaterial({ color: 0x7f1d1d }));
    const blue = box(0.08, 0.08, 0.08, 0, 0.12, y + 0.75, rz + 0.1, new THREE.MeshBasicMaterial({ color: 0x1e3a8a }));
    b.add(box(0.03, 0.5, 0.03, STEEL, 0, y + 0.5, rz + 0.1)); b.add(red, blue); u.lights.push(red, blue);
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

// ------------------------------------------------------------------ v17: traktor Ursus C-330 (nagroda od Łysego)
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
  // napis URSUS na masce
  { const c = document.createElement('canvas'); c.width = 256; c.height = 48; const x = c.getContext('2d');
    x.fillStyle = '#c62828'; x.fillRect(0, 0, 256, 48); x.fillStyle = '#f5efdc'; x.font = 'bold 40px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('URSUS C-330', 128, 26);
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
export function buildSpeedboat(def) {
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

// v19: paralotnia nad głową gracza (czasza + linki). Dołączana do modelu postaci.
export function buildParaglider() {
  const g = new THREE.Group();
  const canopy = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 1.6, 14, 1, true, -Math.PI / 2.6, Math.PI / 1.3).rotateZ(Math.PI / 2).scale(1, 0.55, 1),
    new THREE.MeshLambertMaterial({ color: 0xf97316, side: THREE.DoubleSide, flatShading: true }));
  canopy.position.y = 5.6; g.add(canopy);
  for (let k = 0; k < 7; k++) {
    const a = -1 + k / 3, x = Math.sin(a) * 3.6, y = 5.6 + Math.cos(a) * 3.6 * 0.55 - 2.0;
    const len = Math.hypot(x, y - 1.6);
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, len, 3), mat(0x222222));
    line.position.set(x / 2, (y + 1.6) / 2, 0); line.rotation.z = -Math.atan2(x, y - 1.6); g.add(line);
  }
  g.add(box(0.6, 0.06, 0.06, 0x222222, 0, 1.6, 0));
  return g;
}

// v20: jednorazowa lotnia z dachu jubilera – trójkątne skrzydło (delta) nad głową, rama i trapez.
export function buildHangGlider() {
  const g = new THREE.Group();
  const shape = new THREE.Shape(); shape.moveTo(0, 2.1); shape.lineTo(-5.2, -1.1); shape.lineTo(-4.6, -1.5); shape.lineTo(0, -0.8); shape.lineTo(4.6, -1.5); shape.lineTo(5.2, -1.1); shape.closePath();
  const wingGeo = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2); // nos w +Z (kierunek lotu)
  const wing = new THREE.Mesh(wingGeo, new THREE.MeshLambertMaterial({ color: 0xfacc15, side: THREE.DoubleSide, flatShading: true }));
  wing.position.y = 2.75; wing.rotation.x = -0.12; g.add(wing);
  const stripe = new THREE.Mesh(new THREE.ShapeGeometry((() => { const s2 = new THREE.Shape(); s2.moveTo(0, 2.1); s2.lineTo(-1.2, -0.2); s2.lineTo(0, -0.8); s2.lineTo(1.2, -0.2); s2.closePath(); return s2; })()).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: 0xdc2626, side: THREE.DoubleSide, flatShading: true, polygonOffset: true, polygonOffsetFactor: -1 }));
  stripe.position.y = 2.77; stripe.rotation.x = -0.12; g.add(stripe);
  const tube = (len, x, y, z, rx = 0, rz = 0) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, len, 5), mat(0x6b7280)); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); g.add(m); };
  tube(3.6, 0, 2.7, 0.2, Math.PI / 2); // kil
  tube(1.4, 0, 2.05, 0.15);            // maszt do trapezu
  tube(1.3, -0.45, 1.75, 0.35, 0, -0.45); tube(1.3, 0.45, 1.75, 0.35, 0, 0.45); // trapez
  g.add(box(1.0, 0.05, 0.05, 0x374151, 0, 1.2, 0.35));
  return g;
}
