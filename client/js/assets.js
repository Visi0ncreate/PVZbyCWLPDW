// Ładowanie modeli 3D (generatory w tools/* → client/models/*.glb).
// Gra działa też bez nich (zapasowe modele z brył w models.js), ale z nimi wygląda dużo lepiej.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CABINS, PANE } from '../../shared/vehicles.js';

export const ASSETS = { human: null, chars: {}, vehicles: {}, vehiclesFlat: {}, props: {}, ready: false };
// v15: modele pojedynczych postaci/obiektów (bez szkieletu) – Artur (tools/characters/real).
const PROP_FILES = { artur: 'artur' };
// Postacie graczy (szkielet i animacje od Patryka, wygląd z tools/characters/real → client/models/police.glb, thief.glb).
const CHAR_FILES = { police: 'police', thieves: 'thief', skory: 'thief_skory', dresy: 'thief_dresy' }; // v48: skory, dresy – ekipy złodziei
const VEHICLE_FILES = {
  hatch: 'car_hatch', sedan: 'car_sedan', coupe: 'car_coupe', suv: 'car_suv', van: 'car_van', super: 'car_super', lancer: 'car_lancer', fiesta: 'car_fiesta', muscle: 'car_muscle', armored: 'car_armored',
  kombi: 'car_kombi', mikro: 'car_mikro', pickup: 'car_pickup', kontener: 'car_kontener', mks: 'car_mks', pgzk: 'car_pgzk', // auta cywilne (NPC)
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
    else if (key.startsWith('p:')) { splitLods(g.scene, 2 * LOD_DIST); ASSETS.props[key.slice(2)] = g.scene; }
    else { const k = key.slice(2), flat = PATRYK.has(k); ASSETS.vehiclesFlat[k] = optimizeVehicle(g.scene.clone(true), false, flat, k); ASSETS.vehicles[k] = optimizeVehicle(g.scene, true, flat, k); }
  }).catch((e) => console.warn('Nie wczytano modelu', url, e)).finally(() => onProgress(++done / jobs.length)))).then(() => { ASSETS.ready = true; return ASSETS; });
  return promise;
}

// v31: pojazd = dwa materiały PBR: lakier (kolor zależny od auta) i „reszta” – szyby, chrom, opony, światła w jednej
// siatce, z kolorem i właściwościami (chropowatość, metal, świecenie) zapisanymi w wierzchołkach. Dzięki temu nowe,
// dokładniejsze modele mają mniej wywołań rysowania niż stare.
const LOOK = { LightBar: [0x1f3f8f, 0.35, 0.2, 0], // nazwa materiału -> [kolor (null = z modelu), chropowatość, metal, świecenie]
  Glass: [0x141b21, 0.06, 0.55, 0], Chrome: [0xd4d9de, 0.16, 1, 0], Rim: [0xaab0b7, 0.3, 0.85, 0], DarkRim: [0x2b2e32, 0.5, 0.5, 0], Lens: [0x8f9aa3, 0.05, 0.4, 0], Steel: [0x777d84, 0.42, 0.8, 0], Tire: [0x1a1b1d, 0.95, 0, 0], Dark: [0x191b1e, 0.62, 0.1, 0],
  Interior: [0x26282d, 0.85, 0, 0], Seat: [0x1d1e21, 0.7, 0, 0], HeadLight: [0xdfe6ee, 0.08, 0.35, 0.25], TailLight: [0xb5121a, 0.2, 0.1, 0.4], Amber: [0xe58617, 0.25, 0.1, 0.25], Plate: [0xf0f0ec, 0.6, 0, 0], Grille: [0x15171a, 0.5, 0.3, 0],
};
const baseName = (m) => (m.name || '').replace(/\.\d+$/, '');
export const restMaterial = pbrVertexMaterial();
const restFlat = pbrVertexMaterial(true);
// v50: przez szyby widać wnętrze, więc nadwozie z kabiną rysujemy z obu stron (słupki i dach od środka)
const twoSided = (m) => { m.side = THREE.DoubleSide; m.shadowSide = THREE.BackSide; return m; };
const restCabin = twoSided(pbrVertexMaterial()), restCabinFlat = twoSided(pbrVertexMaterial(true));
// Szkło: z przodu prawie przezroczyste, pod kątem odbija niebo.
export const glassMaterial = new THREE.MeshStandardMaterial({ name: 'CarGlass', color: 0x10181c, roughness: 0.04, metalness: 0.1, envMapIntensity: 1.6, transparent: true, opacity: 0.3, depthWrite: false });
glassMaterial.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a = mix(0.24, 0.85, pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0));\n#include <opaque_fragment>'); };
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

// v50: szyby kabiny w jednej siatce, trójkąty posortowane wg numeru szyby (PANE) – zbita szyba to ta sama siatka bez jej trójkątów.
function glassPanes(g, C, inv) {
  const p = g.attributes.position, ix = g.index.array, lists = [[], [], [], [], [], []], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < ix.length; i += 3) {
    a.fromBufferAttribute(p, ix[i]).applyMatrix4(inv); b.fromBufferAttribute(p, ix[i + 1]).applyMatrix4(inv); c.fromBufferAttribute(p, ix[i + 2]).applyMatrix4(inv);
    const z = (a.z + b.z + c.z) / 3, x = (a.x + b.x + c.x) / 3; n.copy(b).sub(a).cross(c.sub(a)).normalize();
    const k = Math.abs(n.x) > 0.62 ? (z > C.split ? (x > 0 ? PANE.FL : PANE.FR) : x > 0 ? PANE.RL : PANE.RR) : n.z > 0 ? PANE.FRONT : PANE.REAR;
    lists[k].push(ix[i], ix[i + 1], ix[i + 2]);
  }
  g.setIndex(lists.flat()); g.userData.panes = lists.map((l) => l.length); return g;
}
const paneCache = new WeakMap();
export function glassWithout(g, mask) { // wspólne dla wszystkich aut tego modelu
  if (!mask || !g.userData.panes) return g;
  if (!paneCache.has(g)) paneCache.set(g, new Map());
  const m = paneCache.get(g);
  if (!m.has(mask)) {
    const o = new THREE.BufferGeometry(), idx = []; let k = 0; g.userData.panes.forEach((n, i) => { if (!(mask & (1 << i))) idx.push(...g.index.array.slice(k, k + n)); k += n; });
    for (const [n, a] of Object.entries(g.attributes)) o.setAttribute(n, a); o.setIndex(idx); o.boundingSphere = g.boundingSphere || (g.computeBoundingSphere(), g.boundingSphere); m.set(mask, o);
  }
  return m.get(mask);
}
// Kierowca auta NPC: prosta postać w tej samej siatce co nadwozie (bez dodatkowych wywołań rysowania).
function civDriver(at) {
  const out = [], put = (g, col, x, y, z, rx = 0, rz = 0) => { const q = g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)).setPosition(at.x + x, at.y + y, at.z + z)); q.deleteAttribute('uv'); out.push(paintGeometry(q, col, 0.9, 0)); };
  put(new THREE.CapsuleGeometry(0.17, 0.3, 4, 10).scale(1.15, 1, 0.78), 0x39465a, 0, 0.27, -0.06, -0.12); put(new THREE.CylinderGeometry(0.05, 0.06, 0.12, 8), 0xc99a7c, 0, 0.58, -0.1);
  put(new THREE.SphereGeometry(0.105, 12, 9).scale(0.92, 1.2, 1.05), 0xc99a7c, 0, 0.72, -0.08); put(new THREE.SphereGeometry(0.114, 12, 6, 0, 6.29, 0, 1.45).scale(0.96, 1.2, 1.08), 0x2c2119, 0, 0.735, -0.1, -0.3);
  for (const s of [1, -1]) { put(new THREE.CapsuleGeometry(0.052, 0.24, 3, 7), 0x39465a, s * 0.21, 0.32, 0.02, -0.75); put(new THREE.CapsuleGeometry(0.042, 0.22, 3, 7), 0x39465a, s * 0.17, 0.27, 0.22, -1.75); put(new THREE.SphereGeometry(0.048, 7, 5), 0xc99a7c, s * 0.13, 0.31, 0.38); put(new THREE.CapsuleGeometry(0.075, 0.34, 3, 7), 0x23272e, s * 0.1, -0.02, 0.2, 1.5); }
  return out;
}

// Mniej wywołań rysowania: części pojazdu scalone względem "kotwic" (nadwozie, każde koło, wirniki).
// Koguty i pasy policyjne zostają osobno (ukrywane u złodziei).
const ANCHOR = /^(Wheel_(F|R|FL|FR|RL|RR)$|Rotor$|Prop$|TailRotor$|Bed$|Tailgate$|Load$|Hoist$|Hoist_Stage\d$|Door_[LR]$)/, KEEP = /^(Lightbar|Livery)/;
function optimizeVehicle(scene, movingParts = true, flat = false, bodyId = '') {
  scene.updateMatrixWorld(true);
  const cabin = scene.getObjectByName('Cabin'), C = CABINS[bodyId] || { split: -9 }, clear = cabin ? (o) => /Glass/.test(o.material.name) : () => false; // v50: jest wnętrze – szyby przezroczyste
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
    if (!groups.has(a)) groups.set(a, { paint: [], rest: [], glass: [] });
    if (clear(o)) groups.get(a).glass.push(glassPanes(g, C, a.matrixWorld));
    else if (k === 'Paint') { paintMat ||= new THREE.MeshPhysicalMaterial({ name: 'Paint', color: o.material.color, roughness: 0.34, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08, flatShading: flat, envMapIntensity: 1.35 }); if (cabin) twoSided(paintMat); groups.get(a).paint.push(g); }
    else groups.get(a).rest.push(paintGeometry(g, L ? L[0] : o.material.color, L ? L[1] : Math.max(0.35, o.material.roughness ?? 0.7), L ? L[2] : Math.min(0.6, o.material.metalness ?? 0), L ? L[3] : 0));
    remove.push(o);
  });
  for (const o of remove) if (!anchors.includes(o)) o.parent.remove(o); else o.geometry = new THREE.BufferGeometry();
  if (cabin && !movingParts) groups.get(scene).rest.push(...civDriver(cabin.position));
  const shell = (a) => cabin && (a === scene || /^Door_/.test(a.name)); // koła zostają jednostronne
  for (const [a, { paint, rest, glass }] of groups) for (const [list, m, n] of [[paint, paintMat, 'merged_Paint'], [rest, shell(a) ? (flat ? restCabinFlat : restCabin) : flat ? restFlat : restMaterial, 'merged_Rest'], [glass, glassMaterial, 'CarGlass']]) {
    if (!list.length) continue;
    const geo = m === glassMaterial && list.length === 1 ? list[0] : mergeGeometries(list, false);
    const mesh = new THREE.Mesh(geo, m); mesh.name = n; if (m === glassMaterial) mesh.renderOrder = 2; a.add(mesh); // po wodzie (renderOrder 1)
  }
  return scene;
}
// Wywrotka od Patryka: geometria bez zmian, płaskie cieniowanie jak dotąd – tylko lakier i szyby odbijają niebo.
const PATRYK = new Set(['wywrotka']);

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

// v41: siatki LOD0/LOD1 z pliku → THREE.LOD (renderer sam wybiera poziom wg odległości od kamery)
const LOD_DIST = 15; // m: dalej rysowana jest prostsza siatka (LOD1)
export function splitLods(scene, dist = LOD_DIST) {
  const meshes = []; scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const near = meshes.find((o) => /LOD0/.test(o.name)) || meshes[0], far = meshes.find((o) => /LOD1/.test(o.name)), parent = near.parent, lod = new THREE.LOD();
  for (const o of meshes) { o.frustumCulled = false; if (o.material.alphaTest > 0) o.material.alphaToCoverage = true; } // gładsze końcówki włosów
  lod.addLevel(near, 0); if (far) lod.addLevel(far, dist, 0.1);
  parent.add(lod); return lod;
}
// Postać z nowym szkieletem (Hips/Spine/Chest/…/Weapon_R): jedna siatka i jeden
// materiał z teksturami (1 wywołanie rysowania) – generator: tools/characters/real.
// Klipy dzielimy na nogi+tułów (":lower") i ręce (":arms"), żeby ręce mogły przeładowywać / bić
// niezależnie od chodu.
export const RIG_ARM_BONES = new Set(['UpperArm_L', 'LowerArm_L', 'Hand_L', 'UpperArm_R', 'LowerArm_R', 'Hand_R', 'Weapon_R']);
function prepareRig(g) {
  const lod = splitLods(g.scene), box = new THREE.Box3().setFromBufferAttribute(lod.levels[0].object.geometry.attributes.position);
  lod.name = 'RigBody';
  const clips = {};
  for (const c of g.animations) {
    clips[c.name] = c;
    clips[c.name + ':lower'] = new THREE.AnimationClip(c.name + ':lower', c.duration, c.tracks.filter((t) => !RIG_ARM_BONES.has(boneOf(t))));
    clips[c.name + ':arms'] = new THREE.AnimationClip(c.name + ':arms', c.duration, c.tracks.filter((t) => RIG_ARM_BONES.has(boneOf(t))));
  }
  return { scene: g.scene, clips, top: box.max.y };
}
