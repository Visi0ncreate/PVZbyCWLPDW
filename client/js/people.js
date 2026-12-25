// v66: przechodnie i postacie z misji. Części (twarze, fryzury, ubrania, dodatki) z client/models/civ.glb – generator: tools/characters/real/civ.py.
// Z części składamy jedną siatkę na osobę (1 wywołanie rysowania), wspólny atlas i materiał dla wszystkich; kolory ma każda postać własne.
// Szkielet jest nadal z human.glb, tylko stawy przesuwamy do sylwetki – chód (gait.js) i klipy (machanie, siedzenie…) działają bez zmian.
import * as THREE from 'three';

// klasa barwienia wierzchołka (kolejność jak w civ.py)
export const PARTS = ['Skin', 'Hair', 'Shirt', 'Pants', 'Shoes', 'Accent', 'Plain', 'Scalp'];
export const HAIR_STYLES = { m: ['short', 'side', 'crop', 'cap', 'curly', 'short', 'beanie', 'bald', 'side', 'crop'], f: ['long', 'pony', 'bun', 'bob', 'long', 'pony', 'bob', 'beanie'] };
export const OUTFITS = { m: ['tee', 'shirt', 'jacket', 'hoodie', 'suit', 'tee', 'jacket', 'work'], f: ['tee', 'dress', 'jacket', 'shirt', 'hoodie', 'tee', 'suit'] };
const HATS = new Set(['cap', 'beanie']);
const SKIN_REF = new THREE.Color(0xe2b592); // średni kolor skóry w atlasie – odcień postaci to mnożnik względem niego

let LIB = null, material = null;
export const civReady = () => !!LIB;
// Wczytany civ.glb → słownik części (tablice gotowe do sklejania) i stawy czterech sylwetek.
export function prepareCiv(gltf) {
  const { bones, bodies } = gltf.scene.userData, parts = {};
  gltf.scene.updateMatrixWorld(true);
  for (const node of gltf.scene.children) {
    const name = node.userData.part, meshes = node.isMesh ? [node] : node.children, [near, far] = meshes.map((m) => m.geometry), A = near.attributes;
    material ||= civMaterial(meshes[0].material);
    (parts[name] ||= []).push({ n: A.position.count, pos: flat(A.position, 3), nor: flat(A.normal, 3), uv: flat(A.uv, 2), ap: flat(A._ap, 2), si: flat(A.skinIndex, 4), sw: flat(A.skinWeight, 4), near: near.index.array, far: far.index.array });
  }
  LIB = { bones, bodies, parts }; return LIB;
}
// surowe wartości atrybutu, także gdy bufor ma wyrównanie do 4 bajtów
function flat(a, k) {
  const src = a.isInterleavedBufferAttribute ? a.data.array : a.array, st = a.isInterleavedBufferAttribute ? a.data.stride : a.itemSize, off = a.isInterleavedBufferAttribute ? a.offset : 0, out = new src.constructor(a.count * k);
  for (let i = 0; i < a.count; i++) for (let j = 0; j < k; j++) out[i * k + j] = src[i * st + off + j];
  return out;
}
function civMaterial(m) {
  const o = new THREE.MeshStandardMaterial({ name: 'Civ', map: m.map, normalMap: m.normalMap, roughness: 0.82, metalness: 0, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.4 });
  o.alphaToCoverage = true; if (o.map) o.map.anisotropy = 4; return o;
}

export function partList(spec) {
  const b = spec.body, hat = HATS.has(spec.hair), l = ['head', 'outfit.' + spec.outfit, 'skin.' + spec.outfit];
  if (hat) l.push('hair.under', 'hat.' + spec.hair); else if (spec.hair !== 'bald') l.push('hair.' + spec.hair);
  if (spec.beard && b[0] === 'm') l.push('beard.' + spec.beard);
  if (spec.glasses) l.push('glasses');
  if (spec.pack) l.push('pack');
  return l.map((k) => `${b}.${k}`);
}

const cache = new Map(), BOUNDS = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.7); // człowiek w każdej pozie – poza kadrem nie jest rysowany
function assemble(spec) {
  const names = partList(spec), key = names.join('|'); if (cache.has(key)) return cache.get(key);
  const list = names.flatMap((n) => { if (!LIB.parts[n]) throw new Error('brak części ' + n); return LIB.parts[n]; }), n = list.reduce((s, p) => s + p.n, 0);
  const pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), uv = new Uint16Array(n * 2), ap = new Uint8Array(n * 2), si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4), idx = [[], []]; let o = 0;
  for (const p of list) {
    for (let i = 0; i < p.n; i++) for (let k = 0; k < 3; k++) { pos[(o + i) * 3 + k] = p.pos[i * 3 + k] * 1e-4; nor[(o + i) * 4 + k] = p.nor[i * 3 + k]; }
    uv.set(p.uv, o * 2); ap.set(p.ap, o * 2); si.set(p.si, o * 4); sw.set(p.sw, o * 4);
    for (const [k, src] of [p.near, p.far].entries()) for (const i of src) idx[k].push(i + o);
    o += p.n;
  }
  const normal = new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(nor, 4), 3, 0, true);
  const out = { n, ap, attrs: { position: new THREE.BufferAttribute(pos, 3), normal, uv: new THREE.BufferAttribute(uv, 2, true), skinIndex: new THREE.BufferAttribute(si, 4), skinWeight: new THREE.BufferAttribute(sw, 4, true) }, index: idx.map((a) => new THREE.BufferAttribute(new Uint16Array(a), 1)) };
  cache.set(key, out); return out;
}

const _v = new THREE.Vector3();
// stawy szkieletu human.glb → sylwetka (kierunki kości zostają, zmieniają się tylko długości)
function fitSkeleton(model, joints) {
  model.updateMatrixWorld(true);
  model.traverse((b) => { const j = joints[b.name]; if (b.isBone && j) { b.position.copy(b.parent.worldToLocal(model.localToWorld(_v.fromArray(j)))); b.updateMatrixWorld(true); } });
}

// Dodaje osobę do sklonowanego szkieletu (model = klon sceny human.glb w pozie spoczynkowej) → [siatka z bliska, siatka z daleka].
export function personMesh(model, spec, colors) {
  const base = assemble(spec), n = base.n, col = new Uint16Array(n * 4), c = new THREE.Color();
  fitSkeleton(model, LIB.bodies[spec.body].joints);
  const onSkin = () => { c.r /= SKIN_REF.r; c.g /= SKIN_REF.g; c.b /= SKIN_REF.b; return c.multiplyScalar(Math.min(1, 1.12 / Math.max(c.r, c.g, c.b))); };
  const pal = PARTS.map((k) => {
    c.set(k === 'Plain' ? 0xffffff : colors[k] ?? 0x888888); if (k === 'Skin') onSkin();
    if (k === 'Scalp') { c.set(colors.Skin ?? 0xe2b592); const skin = onSkin().clone(); if (spec.hair !== 'bald') c.set(colors.Hair ?? 0x3a2617).lerp(skin, 0.12); } // skóra głowy pod włosami: bez jasnych prześwitów
    return c.toArray();
  });
  for (let i = 0; i < n; i++) { const p = pal[base.ap[i * 2 + 1]], a = base.ap[i * 2] / 255 * 65535; for (let k = 0; k < 3; k++) col[i * 4 + k] = Math.min(65535, p[k] * a); col[i * 4 + 3] = 65535; } // skóra jaśniejsza niż w atlasie: obcięta do 1
  const color = new THREE.BufferAttribute(col, 4, true), bones = LIB.bones.map((k) => model.getObjectByName(k)), skeleton = new THREE.Skeleton(bones), I = new THREE.Matrix4();
  return base.index.map((index, k) => {
    const g = new THREE.BufferGeometry(); for (const [name, a] of Object.entries(base.attrs)) g.setAttribute(name, a); g.setAttribute('color', color); g.setIndex(index);
    const m = new THREE.SkinnedMesh(g, material); m.name = k ? 'PersonFar' : 'Person'; m.visible = !k; m.boundingSphere = BOUNDS.clone(); model.add(m); m.bind(skeleton, I); return m;
  });
}
export const bodyTop = (body) => LIB.bodies[body].top;

// Kąt głowy w stronę gracza do 7 m; część ludzi nie zwraca uwagi, a nikt nie patrzy za siebie.
export function glance(p, me) {
  if (!me || p.i % 4 === 3) return 0;
  const dx = me.x - p.x, dz = me.z - p.z, d = Math.hypot(dx, dz); if (d > 7 || d < 0.3) return 0;
  const q = Math.atan2(dx, dz) - p.yaw, a = Math.atan2(Math.sin(q), Math.cos(q)); return Math.abs(a) > 1.9 ? 0 : a;
}
