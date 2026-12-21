// Ładowanie modeli 3D (generatory w tools/* → client/models/*.glb).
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
  heli: 'heli', speedboat: 'speedboat', plane: 'plane', wywrotka: 'wywrotka',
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
    else { const k = key.slice(2), flat = PATRYK.has(k); ASSETS.vehiclesFlat[k] = optimizeVehicle(g.scene.clone(true), false, flat); ASSETS.vehicles[k] = optimizeVehicle(g.scene, true, flat); }
  }).catch((e) => console.warn('Nie wczytano modelu', url, e)).finally(() => onProgress(++done / jobs.length)))).then(() => { ASSETS.ready = true; return ASSETS; });
  return promise;
}

// v31: pojazd = dwa materiały PBR: lakier (kolor zależny od auta) i „reszta” – szyby, chrom, opony, światła w jednej
// siatce, z kolorem i właściwościami (chropowatość, metal, świecenie) zapisanymi w wierzchołkach. Dzięki temu nowe,
// dokładniejsze modele mają mniej wywołań rysowania niż stare.
const LOOK = { LightBar: [0x1f3f8f, 0.35, 0.2, 0], // nazwa materiału -> [kolor (null = z modelu), chropowatość, metal, świecenie]
  Glass: [0x141b21, 0.06, 0.55, 0], Chrome: [0xd4d9de, 0.16, 1, 0], Rim: [0xaab0b7, 0.3, 0.85, 0], Steel: [0x777d84, 0.42, 0.8, 0], Tire: [0x1a1b1d, 0.95, 0, 0], Dark: [0x191b1e, 0.62, 0.1, 0],
  Interior: [0x26282d, 0.85, 0, 0], Seat: [0x1d1e21, 0.7, 0, 0], HeadLight: [0xdfe6ee, 0.08, 0.35, 0.25], TailLight: [0xb5121a, 0.2, 0.1, 0.4], Amber: [0xe58617, 0.25, 0.1, 0.25], Plate: [0xf0f0ec, 0.6, 0, 0], Grille: [0x15171a, 0.5, 0.3, 0],
};
const baseName = (m) => (m.name || '').replace(/\.\d+$/, '');
export const restMaterial = pbrVertexMaterial();
const restFlat = pbrVertexMaterial(true);
export function pbrVertexMaterial(flat = false) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, flatShading: flat, envMapIntensity: 1.5 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rme; varying vec3 vRme;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRme = rme;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRme;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRme.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRme.y;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vRme.z;');
  };
  m.customProgramCacheKey = () => 'rme' + flat;
  return m;
}
export function paintGeometry(g, color, rough, metal, emi = 0) { // kolor + właściwości na wszystkie wierzchołki
  const n = g.attributes.position.count, c = new THREE.Color(color), col = new Float32Array(n * 3), rme = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col.set([c.r, c.g, c.b], i * 3); rme.set([rough, metal, emi], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('rme', new THREE.BufferAttribute(rme, 3)); return g;
}

// Mniej wywołań rysowania: części pojazdu scalone względem "kotwic" (nadwozie, każde koło, wirniki).
// Koguty i pasy policyjne zostają osobno (ukrywane u złodziei).
const ANCHOR = /^(Wheel_(F|R|FL|FR|RL|RR)$|Rotor$|Prop$|TailRotor$|Bed$|Tailgate$|Load$|Hoist$|Hoist_Stage\d$)/, KEEP = /^(Lightbar|Livery)/;
function optimizeVehicle(scene, movingParts = true, flat = false) {
  scene.updateMatrixWorld(true);
  const anchors = [scene];
  if (movingParts) scene.traverse((o) => { if (o !== scene && ANCHOR.test(o.name)) anchors.push(o); });
  const anchorOf = (o) => { let p = o; while (p) { if (anchors.includes(p)) return p; if (KEEP.test(p.name)) return null; p = p.parent; } return scene; };
  const groups = new Map(); // anchor -> { paint, rest }
  const remove = []; let paintMat = null;
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const a = anchorOf(o), k = baseName(o.material), L = LOOK[k];
    if (!a) { if (L && !/^Light(Red|Blue)$/.test(k)) o.material = new THREE.MeshStandardMaterial({ name: k, color: L[0], roughness: L[1], metalness: L[2] }); return; }
    const g = o.geometry.clone();
    for (const q of Object.keys(g.attributes)) if (q !== 'position' && q !== 'normal') g.deleteAttribute(q);
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().copy(a.matrixWorld).invert(), o.matrixWorld));
    if (!groups.has(a)) groups.set(a, { paint: [], rest: [] });
    if (k === 'Paint') { paintMat ||= new THREE.MeshPhysicalMaterial({ name: 'Paint', color: o.material.color, roughness: 0.34, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08, flatShading: flat, envMapIntensity: 1.35 }); groups.get(a).paint.push(g); }
    else groups.get(a).rest.push(paintGeometry(g, L ? L[0] : o.material.color, L ? L[1] : Math.max(0.35, o.material.roughness ?? 0.7), L ? L[2] : Math.min(0.6, o.material.metalness ?? 0), L ? L[3] : 0));
    remove.push(o);
  });
  for (const o of remove) if (!anchors.includes(o)) o.parent.remove(o); else o.geometry = new THREE.BufferGeometry();
  for (const [a, { paint, rest }] of groups) for (const [list, m, n] of [[paint, paintMat, 'merged_Paint'], [rest, flat ? restFlat : restMaterial, 'merged_Rest']]) {
    if (!list.length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(list, false), m); mesh.name = n; a.add(mesh);
  }
  return scene;
}
// Modele od Patryka (Lancer, Fiesta, wywrotka): geometria bez zmian, płaskie cieniowanie jak dotąd – tylko lakier i szyby odbijają niebo.
const PATRYK = new Set(['lancer', 'fiesta', 'wywrotka']);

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
