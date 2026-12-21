// Ładowanie modeli 3D wygenerowanych w Blenderze (tools/blender/*.py → client/models/*.glb).
// Gra działa też bez nich (zapasowe modele z brył w models.js), ale z nimi wygląda dużo lepiej.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const ASSETS = { human: null, chars: {}, vehicles: {}, vehiclesFlat: {}, props: {}, ready: false };
// v15: modele pojedynczych postaci/obiektów (bez szkieletu) – Artur od Patryka (chlopak_gruby.glb).
const PROP_FILES = { artur: 'artur' };
// Postacie graczy (modele od Patryka, tools/characters → client/models/police.glb, thief.glb).
const CHAR_FILES = { police: 'police', thieves: 'thief' };
const VEHICLE_FILES = {
  hatch: 'car_hatch', sedan: 'car_sedan', coupe: 'car_coupe', suv: 'car_suv', van: 'car_van', super: 'car_super', lancer: 'car_lancer', fiesta: 'car_fiesta', muscle: 'car_muscle', armored: 'car_armored',
  moto_small: 'moto_small', moto_road: 'moto_road', moto_sport: 'moto_sport', moto_tour: 'moto_tour', moto_dirt: 'moto_dirt', moto_chopper: 'moto_chopper',
  heli: 'heli', wywrotka: 'wywrotka',
};
export const ARM_BONES = new Set(['clavL', 'clavR', 'upperarmL', 'upperarmR', 'forearmL', 'forearmR', 'handL', 'handR']);
const boneOf = (track) => track.name.split('.')[0];

let promise = null;
export function loadAssets(onProgress = () => {}) {
  if (promise) return promise;
  const loader = new GLTFLoader();
  const jobs = [['human', '/models/human.glb'], ...Object.entries(CHAR_FILES).map(([team, f]) => ['c:' + team, `/models/${f}.glb`]), ...Object.entries(VEHICLE_FILES).map(([body, f]) => ['v:' + body, `/models/${f}.glb`]), ...Object.entries(PROP_FILES).map(([k, f]) => ['p:' + k, `/models/${f}.glb`])];
  let done = 0;
  promise = Promise.all(jobs.map(([key, url]) => loader.loadAsync(url).then((g) => {
    if (key === 'human') ASSETS.human = prepareHuman(g);
    else if (key.startsWith('c:')) ASSETS.chars[key.slice(2)] = prepareRig(g);
    else if (key.startsWith('p:')) ASSETS.props[key.slice(2)] = g.scene;
    else { flatVehicle(g.scene); ASSETS.vehiclesFlat[key.slice(2)] = optimizeVehicle(g.scene.clone(true), false); ASSETS.vehicles[key.slice(2)] = optimizeVehicle(g.scene); }
  }).catch((e) => console.warn('Nie wczytano modelu', url, e)).finally(() => onProgress(++done / jobs.length)))).then(() => { ASSETS.ready = true; return ASSETS; });
  return promise;
}

// Styl low-poly: materiały PBR z Blendera zamieniamy na matowe, płasko cieniowane kolory
// (jasnoniebieskie szyby, szare zderzaki, żółte światła – jak na wzorach).
const FLAT_COLORS = { Glass: 0x8fd0ee, Chrome: 0xb8bec6, Rim: 0xc4c8ce, Tire: 0x26272b, Dark: 0x30333a, Interior: 0x3a3d44, HeadLight: 0xfde68a, TailLight: 0xdc2626 };
const flatCache = new Map();
function flatVehicle(scene) {
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const conv = (m) => {
      if (!flatCache.has(m)) {
        const k = (m.name || '').replace(/\.\d+$/, '');
        const f = new THREE.MeshLambertMaterial({ name: m.name, color: FLAT_COLORS[k] ?? m.color, flatShading: true, transparent: m.transparent, opacity: m.opacity, side: m.side });
        if (k === 'HeadLight') f.emissive.setHex(0x6b5a1e);
        if (k === 'LightRed' || k === 'LightBlue') { f.emissive.copy(m.emissive.getHex() ? m.emissive : m.color); f.emissiveIntensity = m.emissiveIntensity ?? 1; }
        flatCache.set(m, f);
      }
      return flatCache.get(m);
    };
    o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
  });
}

// Mniej wywołań rysowania: części pojazdu scalone per materiał względem "kotwic"
// (nadwozie, każde koło, wirniki). Koguty i pasy policyjne zostają osobno (ukrywane u złodziei).
const ANCHOR = /^(Wheel_|Rotor$|TailRotor$|Bed$|Tailgate$|Load$|Hoist$|Hoist_Stage\d$)/, KEEP = /^(Lightbar|Livery)/;
function optimizeVehicle(scene, movingParts = true) {
  scene.updateMatrixWorld(true);
  const anchors = [scene];
  if (movingParts) scene.traverse((o) => { if (o !== scene && ANCHOR.test(o.name)) anchors.push(o); });
  const anchorOf = (o) => { let p = o; while (p) { if (anchors.includes(p)) return p; if (KEEP.test(p.name)) return null; p = p.parent; } return scene; };
  const groups = new Map(); // anchor -> Map(material -> geoms)
  const remove = [];
  scene.traverse((o) => {
    if (!o.isMesh || anchors.includes(o)) return;
    const a = anchorOf(o); if (!a) return;
    const inv = new THREE.Matrix4().copy(a.matrixWorld).invert();
    const g = o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    if (!groups.has(a)) groups.set(a, new Map());
    const byMat = groups.get(a);
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(g);
    remove.push(o);
  });
  for (const o of remove) o.parent.remove(o);
  for (const [a, byMat] of groups) for (const [m, geoms] of byMat) {
    const merged = mergeGeometries(geoms, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, m); mesh.name = 'merged_' + m.name;
    a.add(mesh);
  }
  return scene;
}

// Człowiek: wszystkie części (skóra, włosy, koszula…) w jednej siatce z atrybutem "part",
// kolory nadawane przez kolor wierzchołków – 1 wywołanie rysowania na postać.
export const HUMAN_PARTS = ['Skin', 'Hair', 'Shirt', 'Pants', 'Shoes'];
function mergeHuman(scene) {
  const skinned = []; scene.traverse((o) => { if (o.isSkinnedMesh) skinned.push(o); });
  if (skinned.length < 2) return null;
  const geoms = skinned.map((o) => {
    const g = o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'skinIndex', 'skinWeight'].includes(k)) g.deleteAttribute(k);
    const part = HUMAN_PARTS.indexOf((o.material.name || '').replace(/\.\d+$/, ''));
    g.setAttribute('part', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(Math.max(0, part)), 1));
    return g;
  });
  const merged = mergeGeometries(geoms, false);
  const first = skinned[0];
  const mesh = new THREE.SkinnedMesh(merged, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  mesh.name = 'HumanBody';
  mesh.position.copy(first.position); mesh.quaternion.copy(first.quaternion); mesh.scale.copy(first.scale);
  first.parent.add(mesh);
  mesh.bind(first.skeleton, first.bindMatrix);
  for (const o of skinned) o.parent.remove(o);
  return mesh;
}

// Klipy: lokomocja rozdzielona na nogi/tułów i ręce, żeby ręce mogły celować podczas biegu.
function prepareHuman(g) {
  const clips = {};
  for (const c of g.animations) {
    const lower = c.tracks.filter((t) => !ARM_BONES.has(boneOf(t)));
    const arms = c.tracks.filter((t) => ARM_BONES.has(boneOf(t)));
    clips[c.name] = c;
    clips[c.name + ':lower'] = new THREE.AnimationClip(c.name + ':lower', c.duration, lower);
    clips[c.name + ':arms'] = new THREE.AnimationClip(c.name + ':arms', c.duration, arms);
  }
  mergeHuman(g.scene);
  g.scene.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; } });
  return { scene: g.scene, clips };
}

// Postać z nowym szkieletem (Hips/Spine/Chest/…/Weapon_R): wszystkie części w jednej siatce
// z kolorami wierzchołków (1 wywołanie rysowania), płaskie cieniowanie jak reszta gry.
// Klipy dzielimy na nogi+tułów (":lower") i ręce (":arms"), żeby ręce mogły przeładowywać / bić
// niezależnie od chodu.
export const RIG_ARM_BONES = new Set(['UpperArm_L', 'LowerArm_L', 'Hand_L', 'UpperArm_R', 'LowerArm_R', 'Hand_R', 'Weapon_R']);
function prepareRig(g) {
  const skinned = []; g.scene.traverse((o) => { if (o.isSkinnedMesh) skinned.push(o); });
  let doubleSide = false;
  const geoms = skinned.map((o) => {
    const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(src.attributes)) if (!['position', 'normal', 'skinIndex', 'skinWeight'].includes(k)) src.deleteAttribute(k);
    const n = src.attributes.position.count, col = new Float32Array(n * 3), c = o.material.color;
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    src.setAttribute('color', new THREE.BufferAttribute(col, 3));
    // "part" = indeks materiału (np. Skin), żeby móc zmieniać odcień skóry per gracz
    src.setAttribute('part', new THREE.Float32BufferAttribute(new Float32Array(n).fill(o.material.name === 'Skin' ? 1 : 0), 1));
    if (o.material.side === THREE.DoubleSide) doubleSide = true;
    return src;
  });
  const merged = mergeGeometries(geoms, false);
  const first = skinned[0];
  const mesh = new THREE.SkinnedMesh(merged, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: doubleSide ? THREE.DoubleSide : THREE.FrontSide }));
  mesh.name = 'RigBody';
  first.parent.add(mesh);
  mesh.bind(first.skeleton, first.bindMatrix);
  for (const o of skinned) o.parent.remove(o);
  mesh.frustumCulled = false;
  const box = new THREE.Box3().setFromBufferAttribute(merged.attributes.position);
  const clips = {};
  for (const c of g.animations) {
    clips[c.name] = c;
    clips[c.name + ':lower'] = new THREE.AnimationClip(c.name + ':lower', c.duration, c.tracks.filter((t) => !RIG_ARM_BONES.has(boneOf(t))));
    clips[c.name + ':arms'] = new THREE.AnimationClip(c.name + ':arms', c.duration, c.tracks.filter((t) => RIG_ARM_BONES.has(boneOf(t))));
  }
  return { scene: g.scene, clips, top: box.max.y };
}
