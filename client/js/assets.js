// Ładowanie modeli 3D (generatory w tools/* → client/models/*.glb).
// Gra działa też bez nich (zapasowe modele z brył w models.js), ale z nimi wygląda dużo lepiej.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CABINS, PANE } from '../../shared/vehicles.js';
import { simplify, lodReady } from './lod.js';
import { prepareCiv } from './people.js';

export const ASSETS = { human: null, chars: {}, vehicles: {}, vehiclesFlat: {}, vehiclesFar: {}, props: {}, ready: false };
// v15: modele pojedynczych postaci/obiektów (bez szkieletu) – Artur (tools/characters/real).
const PROP_FILES = { artur: 'artur' };
// Postacie graczy (szkielet i animacje od Patryka, wygląd z tools/characters/real → client/models/police.glb, thief.glb).
const CHAR_FILES = { police: 'police', thieves: 'thief', skory: 'thief_skory', dresy: 'thief_dresy' }; // v48: skory, dresy – ekipy złodziei
const VEHICLE_FILES = {
  hatch: 'car_hatch', sedan: 'car_sedan', coupe: 'car_coupe', suv: 'car_suv', van: 'car_van', super: 'car_super', lancer: 'car_lancer', fiesta: 'car_fiesta', taran: 'car_taran', wicher: 'car_wicher', astra: 'car_astra', ursus: 'car_traktor', muscle: 'car_muscle', armored: 'car_armored',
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
  const jobs = [['human', '/models/human.glb'], ['civ', '/models/civ.glb'], ...Object.entries(CHAR_FILES).map(([team, f]) => ['c:' + team, `/models/${f}.glb`]), ...Object.entries(VEHICLE_FILES).map(([body, f]) => ['v:' + body, `/models/${f}.glb`]), ...Object.entries(PROP_FILES).map(([k, f]) => ['p:' + k, `/models/${f}.glb`])];
  let done = 0;
  promise = Promise.all(jobs.map(([key, url]) => loader.loadAsync(url).then(async (g) => {
    if (key === 'human') ASSETS.human = prepareHuman(g);
    else if (key === 'civ') prepareCiv(g);
    else if (key.startsWith('c:')) ASSETS.chars[key.slice(2)] = prepareRig(g);
    else if (key.startsWith('p:')) { splitLods(g.scene, 2 * LOD_DIST); ASSETS.props[key.slice(2)] = g.scene; }
    else { const k = key.slice(2), flat = PATRYK.has(k); ASSETS.vehiclesFlat[k] = optimizeVehicle(g.scene.clone(true), false, flat, k); ASSETS.vehicles[k] = optimizeVehicle(g.scene, true, flat, k); if (/^car_/.test(VEHICLE_FILES[k])) await farVehicle(k); }
  }).catch((e) => console.warn('Nie wczytano modelu', url, e)).finally(() => onProgress(++done / jobs.length)))).then(() => { ASSETS.ready = true; return ASSETS; });
  return promise;
}

// v31: pojazd = dwa materiały PBR: lakier (kolor zależny od auta) i „reszta” – szyby, chrom, opony, światła w jednej
// siatce, z kolorem i właściwościami (chropowatość, metal, świecenie) zapisanymi w wierzchołkach. Dzięki temu nowe,
// dokładniejsze modele mają mniej wywołań rysowania niż stare.
const LOOK = { LightBar: [0x1f3f8f, 0.35, 0.2, 0], // nazwa materiału -> [kolor (null = z modelu), chropowatość, metal, świecenie]
  Glass: [0x141b21, 0.06, 0.55, 0], Chrome: [0xe2e6ea, 0.08, 1, 0], Rim: [0xb6bcc3, 0.22, 0.95, 0], DarkRim: [0x2b2e32, 0.5, 0.5, 0], Lens: [0x8f9aa3, 0.05, 0.4, 0], Steel: [0x777d84, 0.42, 0.8, 0], Tire: [0x1a1b1d, 0.95, 0, 0], Dark: [0x191b1e, 0.62, 0.1, 0],
  Interior: [0x26282d, 0.85, 0, 0], Seat: [0x1d1e21, 0.7, 0, 0], HeadLight: [0xdfe6ee, 0.08, 0.35, 0.30], Headlight: [0xdfe6ee, 0.08, 0.35, 0.30], Taillight: [0xb5121a, 0.2, 0.1, 0.4], TailLight: [0xb5121a, 0.2, 0.1, 0.4], Amber: [0xe58617, 0.25, 0.1, 0.25], Plate: [0xf0f0ec, 0.6, 0, 0], Grille: [0x15171a, 0.5, 0.3, 0],
};
const baseName = (m) => (m.name || '').replace(/\.\d+$/, '');
export const restMaterial = pbrVertexMaterial();
const restFlat = pbrVertexMaterial(true);
// v50: przez wybitą szybę widać wnętrze, więc nadwozie z kabiną rysujemy z obu stron (słupki i dach od środka)
const twoSided = (m) => { m.side = THREE.DoubleSide; m.shadowSide = THREE.BackSide; return m; };
const restCabin = twoSided(pbrVertexMaterial()), restCabinFlat = twoSided(pbrVertexMaterial(true));
// Szkło aut: czarne, odbija niebo i nie widać przez nie środka (v52). Wnętrze i ludzie pokazują się dopiero przy wybitej szybie albo otwartych drzwiach.
export const glassMaterial = new THREE.MeshStandardMaterial({ name: 'CarGlass', color: 0x141b21, roughness: 0.06, metalness: 0.55, envMapIntensity: 1.5, side: THREE.DoubleSide }); // v56: widoczne też od środka (otwarte drzwi)
// v56: struktura materiałów liczona w shaderze (bez tekstur): drobinki metaliku i kurz na dole lakieru, ziarno plastiku, guma, tkanina.
// aa gasi wzór, gdy jest drobniejszy niż piksel – z daleka nic nie migocze.
const GRAIN = `varying vec3 vCp;
float cHash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float cNoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(cHash(i), cHash(i + vec3(1, 0, 0)), f.x), mix(cHash(i + vec3(0, 1, 0)), cHash(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(cHash(i + vec3(0, 0, 1)), cHash(i + vec3(1, 0, 1)), f.x), mix(cHash(i + vec3(0, 1, 1)), cHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float cFade(float k) { return clamp(1.4 - k * length(fwidth(vCp)), 0.0, 1.0); }`;
const cPos = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCp = position;'); };
// Lakier: rust = zardzewiały grat (Rusty Hatch w fabrycznym kolorze)
export function carPaint(m, rust = false) { // rust: true – trochę rdzy (Rusty Hatch), 2 – wrak
  m.onBeforeCompile = (sh) => {
    cPos(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GRAIN).replace('#include <color_fragment>', `#include <color_fragment>
      float cFl = cHash(floor(vCp * 260.0)) * cFade(260.0), cDust = smoothstep(0.62, 0.2, vCp.y) * (0.25 + 0.75 * cNoise(vCp * 7.0)), cRust = 0.0;
      diffuseColor.rgb *= 0.95 + 0.22 * cFl * cFl;
      ${rust ? `float rn = cNoise(vCp * 3.1) * 0.55 + cNoise(vCp * 9.0) * 0.3 + cNoise(vCp * 31.0) * 0.15; cRust = smoothstep(${rust === 2 ? '0.47, 0.57' : '0.60, 0.68'}, rn + smoothstep(0.55, 0.2, vCp.y) * 0.13);
      diffuseColor.rgb = mix(diffuseColor.rgb * (0.86 + 0.2 * cNoise(vCp * 5.0)), mix(vec3(0.10, 0.035, 0.015), vec3(0.30, 0.11, 0.035), cNoise(vCp * 45.0)), cRust);` : ''}
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.135, 0.105), cDust * 0.3);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor - 0.1 * cFl, 0.9, max(cDust * 0.45, cRust));')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - max(cDust * 0.5, cRust);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1.0 - max(cDust * 0.6, cRust);');
  };
  m.customProgramCacheKey = () => 'carPaint' + rust; return m;
}
export function pbrVertexMaterial(flat = false) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, flatShading: flat, envMapIntensity: 1.5 }), lamp = m.userData.lamp = { value: 0 };
  m.onBeforeCompile = (sh) => {
    cPos(sh); sh.uniforms.uLamp = lamp;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rme; varying vec3 vRme;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRme = rme;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRme; uniform float uLamp;\n' + GRAIN).replace('#include <color_fragment>', `#include <color_fragment>
      if (vRme.x > 0.58 && vRme.z < 0.01) { // matowe: guma, plastik, tapicerka
        float k = vRme.x > 0.9 ? 70.0 : vRme.x > 0.8 ? 190.0 : 240.0, a = cFade(k), g = cHash(floor(vCp * k));
        diffuseColor.rgb *= 1.0 + a * (g - 0.5) * 0.5; if (vRme.x > 0.9) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.045, 0.038), 0.45 * cNoise(vCp * 11.0));
      }`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRme.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRme.y;')
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += diffuseColor.rgb * vRme.z;
      if (uLamp > 0.5) totalEmissiveRadiance += vRme.z > 0.35 ? vec3(0.95, 0.03, 0.02) * uLamp : vRme.z > 0.275 ? vec3(2.1, 1.85, 1.4) : vec3(0.0); // klosze: tył 0.4, przód 0.3 (LOOK)`);
  };
  m.customProgramCacheKey = () => 'rme' + flat;
  return m;
}
// Światła auta: 0 zgaszone, 1 włączone, 2 hamuje. Każdy stan to ten sam program z inną wartością uniformu uLamp, więc nic się nie kompiluje w trakcie gry.
const lampMats = new Map(), lampOff = new WeakMap();
export function lampMaterial(m, k) {
  const base = lampOff.get(m) || m; if (!base.userData.lamp) return m; if (!k) return base;
  if (!lampMats.has(base)) lampMats.set(base, []); const L = lampMats.get(base);
  if (!L[k]) { const flat = base.flatShading, q = L[k] = pbrVertexMaterial(flat); q.side = base.side; q.shadowSide = base.shadowSide; q.userData.lamp.value = k; lampOff.set(q, base); }
  return L[k];
}
// Klosze lamp: k 0 zgaszone, 1 włączone, 2 hamuje
export function setLamps(obj, k) {
  const u = obj.userData; if (!u.lens || (u.lampOn || 0) === k) return; u.lampOn = k; for (const o of u.lens) o.material = lampMaterial(o.material, k);
}
// Środek przedniego i tylnego klosza po jednej stronie auta: [x, y, z] w układzie nadwozia (null, gdy model ich nie ma)
export function lampSpot(geoms, front) {
  let n = 0, x = 0, y = 0, z = -Infinity; for (const g of geoms) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { n++; x += Math.abs(p.getX(i)); y += p.getY(i); z = Math.max(z, p.getZ(i) * (front ? 1 : -1)); } }
  return n ? [x / n, y / n, front ? z : -z] : null;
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
// v64: szyby, pasy i lampy autobusu leżą 1–2 cm nad lakierem, a uproszczony lakier odkształca się bardziej i z daleka przebijał
// przez przednią szybę. Dlatego w modelu z daleka lakier boków, przodu i tyłu jest cofnięty do środka o tyle metrów (dach zostaje).
const FAR_INSET = { mks: 0.11, pgzk: 0.11 };
export function inset(geo, d) {
  const g = geo.clone(), p = g.attributes.position.clone(), n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) { const k = d * (1 - Math.max(0, n.getY(i))); p.setXYZ(i, p.getX(i) - n.getX(i) * k, p.getY(i), p.getZ(i) - n.getZ(i) * k); }
  g.setAttribute('position', p); return g;
}
// v52: auto z daleka – dwie siatki (lakier i reszta) ok. 2400 trójkątów razem, dla każdego modelu tyle samo (autobus ok. 7000 – szyba leży 8 mm nad ramą, więc ramy i szyby upraszczamy ostrożniej).
async function farVehicle(k) {
  await lodReady; const g = new THREE.Group(); g.name = 'FarBody';
  ASSETS.vehiclesFlat[k].traverse((o) => { if (o.isMesh && /^merged_/.test(o.name)) { const m = new THREE.Mesh(o.name !== 'merged_Paint' && FAR_INSET[k] ? simplify(o.geometry, 3600, 0.0012) : simplify(o.geometry, (o.name === 'merged_Paint' ? 900 : 1500) * (FAR_INSET[k] ? 1.6 : 1), 0.03), o.material); m.name = o.name; if (o.name === 'merged_Paint' && FAR_INSET[k]) m.geometry = inset(m.geometry, FAR_INSET[k]); g.add(m); } });
  if (g.children.length) ASSETS.vehiclesFar[k] = g;
}

// Mniej wywołań rysowania: części pojazdu scalone względem "kotwic" (nadwozie, każde koło, wirniki).
// Koguty i pasy policyjne zostają osobno (ukrywane u złodziei).
const ANCHOR = /^(Wheel_(F|R|FL|FR|RL|RR)$|Rotor$|Prop$|TailRotor$|Bed$|Tailgate$|Load$|Hoist$|Hoist_Stage\d$|Door_[LR]$)/, KEEP = /^(Lightbar|Livery)/;
function optimizeVehicle(scene, movingParts = true, flat = false, bodyId = '') {
  scene.updateMatrixWorld(true);
  const cabin = scene.getObjectByName('Cabin'), C = CABINS[bodyId] || { split: -9 }, clear = cabin && movingParts ? (o) => /Glass/.test(o.material.name) : () => false; // auto gracza: szyby osobno, bo dają się wybić
  const anchors = [scene];
  if (movingParts) scene.traverse((o) => { if (o !== scene && ANCHOR.test(o.name)) anchors.push(o); });
  const anchorOf = (o) => { let p = o; while (p) { if (anchors.includes(p)) return p; if (KEEP.test(p.name)) return null; p = p.parent; } return scene; };
  const groups = new Map(); // anchor -> { paint, rest }
  const remove = [], lamps = { head: [], tail: [] }; let paintMat = null;
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const a = anchorOf(o), k = baseName(o.material), L = LOOK[k];
    if (!a) { if (L && !/^Light(Red|Blue)$/.test(k)) o.material = new THREE.MeshStandardMaterial({ name: k, color: L[0], roughness: L[1], metalness: L[2] }); return; }
    const g = o.geometry.clone();
    for (const q of Object.keys(g.attributes)) if (q !== 'position' && q !== 'normal') g.deleteAttribute(q);
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().copy(a.matrixWorld).invert(), o.matrixWorld));
    if (a === scene && /^(Head|Tail)light$/i.test(k)) lamps[/^H/.test(k) ? 'head' : 'tail'].push(g);
    if (!groups.has(a)) groups.set(a, { paint: [], rest: [], glass: [], cabin: [] });
    if (cabin && /^(Interior|Seat)$/.test(k)) { if (movingParts) groups.get(a).cabin.push(paintGeometry(g, L[0], L[1], L[2])); }
    else if (clear(o)) groups.get(a).glass.push(glassPanes(g, C, a.matrixWorld));
    else if (k === 'Paint') { paintMat ||= carPaint(new THREE.MeshPhysicalMaterial({ name: 'Paint', color: o.material.color, roughness: 0.36, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.04, flatShading: flat, envMapIntensity: 1.6 })); if (cabin && movingParts) twoSided(paintMat); groups.get(a).paint.push(g); }
    else groups.get(a).rest.push(paintGeometry(g, L ? L[0] : o.material.color, L ? L[1] : Math.max(0.35, o.material.roughness ?? 0.7), L ? L[2] : Math.min(0.6, o.material.metalness ?? 0), L ? L[3] : 0));
    remove.push(o);
  });
  scene.userData.lamps = { head: lampSpot(lamps.head, true), tail: lampSpot(lamps.tail, false) };
  for (const o of remove) if (!anchors.includes(o)) o.parent.remove(o); else o.geometry = new THREE.BufferGeometry();
  const shell = (a) => cabin && movingParts && (a === scene || /^Door_/.test(a.name)); // koła zostają jednostronne
  for (const [a, { paint, rest, glass, cabin: inner }] of groups) for (const [list, m, n] of [[paint, paintMat, 'merged_Paint'], [rest, shell(a) ? (flat ? restCabinFlat : restCabin) : flat ? restFlat : restMaterial, 'merged_Rest'], [glass, glassMaterial, 'CarGlass'], [inner, restMaterial, 'merged_Cabin']]) {
    if (!list.length) continue;
    const geo = m === glassMaterial && list.length === 1 ? list[0] : mergeGeometries(list, false);
    const mesh = new THREE.Mesh(geo, m); mesh.name = n; if (n === 'merged_Cabin') mesh.visible = false; a.add(mesh);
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
    c.tracks = c.tracks.filter((t) => boneOf(t) === 'Bone' || !/\.(position|scale)$/.test(t.name)); // v66: długości kości zależą od sylwetki, klip ich nie zmienia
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
  // v70: dłonie zaciśnięte na broni – osobne wersje siatki (morph z pliku), podmieniane razem z bronią; w trakcie gry nic nie kosztują
  const held = new Map(); // nazwa siatki (LOD0 / LOD1) → { melee, pistol, long }
  for (const { object: o } of lod.levels) {
    const all = held.set(o.name, {}).get(o.name), g0 = o.geometry, names = Object.keys(o.morphTargetDictionary || {}), M = g0.morphAttributes; g0.morphAttributes = {}; o.morphTargetInfluences = o.morphTargetDictionary = undefined;
    names.forEach((n, i) => {
      const v = all[n] = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g0.attributes)) v.setAttribute(k, a); v.setIndex(g0.index);
      for (const k of ['position', 'normal']) { const a = g0.attributes[k], d = M[k][i], q = new Float32Array(a.count * 3); for (let j = 0; j < a.count; j++) { q[j * 3] = a.getX(j) + d.getX(j); q[j * 3 + 1] = a.getY(j) + d.getY(j); q[j * 3 + 2] = a.getZ(j) + d.getZ(j); } v.setAttribute(k, new THREE.BufferAttribute(q, 3)); }
      v.boundingSphere = g0.boundingSphere; v.boundingBox = g0.boundingBox;
    });
  }
  const clips = {};
  for (const c of g.animations) {
    clips[c.name] = c;
    clips[c.name + ':lower'] = new THREE.AnimationClip(c.name + ':lower', c.duration, c.tracks.filter((t) => !RIG_ARM_BONES.has(boneOf(t))));
    clips[c.name + ':arms'] = new THREE.AnimationClip(c.name + ':arms', c.duration, c.tracks.filter((t) => RIG_ARM_BONES.has(boneOf(t))));
  }
  return { scene: g.scene, clips, held, top: box.max.y };
}
