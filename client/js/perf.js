// Wydajność: presety grafiki (Niska/Średnia/Wysoka/Automatyczna), podział statycznej geometrii mapy
// na kawałki siatki (ukrywanie poza kamerą, poza zasięgiem widzenia i poza obszarem cieni), LOD drzew,
// licznik FPS / czasu klatki / draw calli (F3) i automatyczny dobór jakości na podstawie FPS.
import * as THREE from 'three';
import { dress, surfOf, surfaceMaterial, SURF } from './surfaces.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { VIEW } from './lod.js';

// ------------------------------------------------------------------ presety
// Zasięgi budynków i drzew = koniec mgły, więc nic nie „wyskakuje”. treeLod – do tej odległości drzewa mają pełne korony,
// grass – ułamek kępek trawy, detail – mapy reliefu, samples – wygładzanie krawędzi (MSAA) w buforze efektów.
export const PRESETS = {
  high: {
    pixelRatio: 1.5, shadows: true, shadowSize: 2048, shadowRange: 90, ao: true, grade: true,
    fogNear: 420, fogFar: 1500, viewDist: 1500, cropDist: 900, treeLod: 120, propDist: 1500, detailDist: 330, propLod: 45, carLod: 55, pedLod: 32, grass: 1, detail: true, samples: 4, bloom: true, env: 1,
    pedDist: 170, carDist: 420, particles: 1,
  },
  medium: {
    pixelRatio: 1.25, shadows: true, shadowSize: 1024, shadowRange: 65, ao: false, grade: true,
    fogNear: 300, fogFar: 1000, viewDist: 1000, cropDist: 380, treeLod: 85, propDist: 650, detailDist: 200, propLod: 34, carLod: 42, pedLod: 25, grass: 0.4, detail: true, samples: 2, bloom: false, env: 1,
    pedDist: 130, carDist: 300, particles: 0.7,
  },
  low: {
    pixelRatio: 0.85, shadows: false, shadowSize: 512, shadowRange: 50, ao: false, grade: false,
    fogNear: 200, fogFar: 650, viewDist: 650, cropDist: 170, treeLod: 40, propDist: 320, detailDist: 110, propLod: 22, carLod: 28, pedLod: 17, grass: 0, detail: false, samples: 0, bloom: false, env: 1,
    pedDist: 90, carDist: 190, particles: 0.4,
  },
};
export const QUALITY = ['low', 'medium', 'high'];
export const QUALITY_PL = { low: 'Niska', medium: 'Średnia', high: 'Wysoka', auto: 'Automatyczna' };

// Tryb wybrany przez gracza: 'auto' (domyślnie – dobór wg FPS) albo stały poziom.
export function getQualityMode() {
  const q = localStorage.getItem('pvz_gfx');
  return QUALITY.includes(q) || q === 'auto' ? q : 'auto';
}
// Poziom faktycznie używany: w trybie auto ostatnio dobrany (pierwszy raz: Wysoka, potem korekta wg FPS).
export function getQuality() {
  const m = getQualityMode();
  if (m !== 'auto') return m;
  const a = localStorage.getItem('pvz_gfx_auto_level');
  return QUALITY.includes(a) ? a : 'high';
}
export function setQualityMode(q) { localStorage.setItem('pvz_gfx', q); }
export function setAutoLevel(q) { localStorage.setItem('pvz_gfx_auto_level', q); }

// Dodatkowe przełączniki (niezależne od presetu): efekty obrazu i cząsteczki można wyłączyć.
export function gfxFlags() {
  let f = {};
  try { f = JSON.parse(localStorage.getItem('pvz_gfx_flags') || '{}'); } catch { /* */ }
  return { postfx: f.postfx !== false, particles: f.particles !== false, fps: !!f.fps };
}
export function setGfxFlag(k, v) { const f = gfxFlags(); f[k] = v; localStorage.setItem('pvz_gfx_flags', JSON.stringify(f)); }

export function presetFor(q) { return PRESETS[q] || PRESETS.high; }

// ------------------------------------------------------------------ mniej pracy karty graficznej (v89, obraz bez zmian)
// Teren i siatki wielkości całej wyspy (drogi, chodniki) na końcu: to, co zasłaniają domy, auta i drzewa, odpada przed liczeniem
// świateł i mgły. Reszta jak w three.js wg materiału – układanie wszystkiego od najbliższych daje karcie tyle samo, a kosztuje
// procesor (ciągła zmiana materiału).
export const groundLast = (a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || (a.object.drawLast || 0) - (b.object.drawLast || 0) || a.material.id - b.material.id || a.z - b.z || a.id - b.id;
const markGround = (root) => root.traverse((o) => { if (!o.isMesh) return; const s = o.boundingSphere || o.geometry.boundingSphere; o.drawLast = o.userData.terrain ? 2 : s?.radius > 700 ? 1 : 0; });

// Do mapy cieni trafia tylko to, czego cień może wpaść w kadr. Kulę obiektu przesuwamy wzdłuż promieni słońca;
// jeżeli cała droga leży za którąś ścianą kadru, cienia nie widać.
const SWEEP = 400, _s = new THREE.Sphere(), _d = new THREE.Vector3(), _pv = new THREE.Matrix4(), _view = new THREE.Frustum();
export function shadowReaches(frustum, sphere, dir, len = SWEEP) {
  for (const p of frustum.planes) { const d = p.distanceToPoint(sphere.center); if (d < -sphere.radius && d + len * p.normal.dot(dir) < -sphere.radius) return false; }
  return true;
}
// Kępka stoi w swojej kopii najbliższej kamerze (jak w shaderze), więc pole przecięte przez granicę kopii ma dwa kawałki na osi.
export function tileSpans(a, size, range, cam) {
  const lo = a - cam - Math.floor((a - cam) / range + 0.5) * range, h = range / 2; // [-h, h)
  return lo + size <= h ? [[cam + lo, cam + lo + size]] : [[cam + lo, cam + h], [cam - h, cam + lo + size - range]];
}
export function cullShadowCasters(sun, camera) {
  const sh = sun.shadow, base = sh.getFrustum.bind(sh); let area = null;
  const test = {
    intersectsSphere: (q) => area.intersectsSphere(q) && shadowReaches(_view, q, _d),
    intersectsObject(o) {
      if (!area.intersectsObject(o)) return false;
      const q = o.boundingSphere !== undefined ? o.boundingSphere : o.geometry.boundingSphere; // policzone przez area.intersectsObject
      return !q || shadowReaches(_view, _s.copy(q).applyMatrix4(o.matrixWorld), _d);
    },
    intersectsSprite: (o) => area.intersectsSprite(o),
  };
  sh.getFrustum = (...a) => {
    area = base(...a); _d.setFromMatrixPosition(sun.target.matrixWorld).sub(_s.center.setFromMatrixPosition(sun.matrixWorld)).normalize();
    _view.setFromProjectionMatrix(_pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); return test;
  };
}

// ------------------------------------------------------------------ podział geometrii na kawałki
// Bok kawałka siatki: scalona geometria (budynki, drogi – dużo materiałów) w większych kawałkach,
// instancje (drzewa, rośliny – dużo trójkątów, mało materiałów) w mniejszych.
const CELL = 840, CELL_INST = 560, CELL_NEAR = 210; // CELL_NEAR – rośliny na polach (gęste, więc opłaca się dokładniej ukrywać)
const cellKey = (x, z, c = CELL) => `${Math.floor(x / c)},${Math.floor(z / c)}`;

// Obszary, które zawsze zostają w jednym kawałku (miasta, bazy) – budynek miasta nie jest dzielony między kawałki.
let ZONES = [];
const zoneKey = (x, z) => { for (let i = 0; i < ZONES.length; i++) { const b = ZONES[i]; if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) return 'z' + i; } return null; };

// Dzieli BufferGeometry na kawałki wg środka trójkąta. Zachowuje wszystkie atrybuty i indeks.
function splitGeometry(geo) {
  const pos = geo.attributes.position, idx = geo.index;
  const triCount = idx ? idx.count / 3 : pos.count / 3;
  const groups = new Map();
  const vi = (t, k) => (idx ? idx.getX(t * 3 + k) : t * 3 + k);
  for (let t = 0; t < triCount; t++) {
    const a = vi(t, 0), b = vi(t, 1), c = vi(t, 2);
    const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3, cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
    const key = zoneKey(cx, cz) || cellKey(cx, cz);
    let g = groups.get(key); if (!g) groups.set(key, (g = []));
    g.push(a, b, c);
  }
  if (groups.size <= 1) return null;
  const out = [];
  for (const verts of groups.values()) {
    const remap = new Map(); const order = [];
    const index = new Array(verts.length);
    for (let i = 0; i < verts.length; i++) {
      let r = remap.get(verts[i]);
      if (r === undefined) { r = order.length; remap.set(verts[i], r); order.push(verts[i]); }
      index[i] = r;
    }
    const g = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(geo.attributes)) {
      const n = attr.itemSize, src = attr.array, dst = new src.constructor(order.length * n);
      for (let i = 0; i < order.length; i++) for (let k = 0; k < n; k++) dst[i * n + k] = src[order[i] * n + k];
      g.setAttribute(name, new THREE.BufferAttribute(dst, n, attr.normalized));
    }
    // bez indeksu, gdy każdy wierzchołek jest użyty raz (geometria niezindeksowana – płaskie cieniowanie)
    if (idx || order.length !== verts.length) g.setIndex(index);
    g.computeBoundingSphere(); g.computeBoundingBox();
    out.push(g);
  }
  return out;
}

// Dzieli InstancedMesh na kilka mniejszych wg pozycji instancji (każdy ma własną sferę do ukrywania).
function splitInstanced(im) {
  const groups = new Map(), m = new THREE.Matrix4(), p = new THREE.Vector3();
  for (let i = 0; i < im.count; i++) {
    im.getMatrixAt(i, m); p.setFromMatrixPosition(m);
    const key = cellKey(p.x, p.z, im.userData.cull === 'crop' ? CELL_NEAR : CELL_INST);
    let g = groups.get(key); if (!g) groups.set(key, (g = []));
    g.push(i);
  }
  if (groups.size <= 1) return null;
  const out = [], c = new THREE.Color();
  for (const list of groups.values()) {
    const n = new THREE.InstancedMesh(im.geometry, im.material, list.length);
    list.forEach((src, k) => {
      im.getMatrixAt(src, m); n.setMatrixAt(k, m);
      if (im.instanceColor) { im.getColorAt(src, c); n.setColorAt(k, c); }
    });
    n.castShadow = im.castShadow; n.receiveShadow = im.receiveShadow; n.userData = { ...im.userData }; if (im.userData.ids) n.userData.ids = list.map((q) => im.userData.ids[q]);
    n.computeBoundingSphere();
    out.push({ mesh: n, list });
  }
  return out;
}

// v52: rekwizyty ulic. Zamiast rysować całe miasto pełnych modeli, przy ruchu kamery wybieramy instancje: do propLod m pełny
// model z cieniem, dalej uproszczony (bez drobiazgów, cień tylko wysokich słupów), za detailDist nic. src zostaje niewidoczne
// i trzyma wszystkie macierze (breakables.js chowa w nim przewrócone słupy).
const _c = new THREE.Vector3();
class PropField {
  constructor(src, range) {
    const n = src.count, U = src.userData; this.src = src; this.range = range; this.ver = -1; src.visible = false; src.updateMatrixWorld(true);
    this.pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const a = src.instanceMatrix.array, k = i * 16; this.pos.set([a[k + 12], a[k + 13], a[k + 14]], i * 3); }
    const r = src.geometry.boundingSphere || (src.geometry.computeBoundingSphere(), src.geometry.boundingSphere); this.r = r.center.length() + r.radius; this.max = Math.max(90, r.radius * 200); // mały przedmiot dalej ma już tylko 2–3 piksele
    const mk = (geo, cast) => { const m = new THREE.InstancedMesh(geo, src.material, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = cast; m.receiveShadow = src.receiveShadow; m.userData = { noAO: U.noAO }; m.count = 0; m.visible = false; m.boundingSphere = new THREE.Sphere(); src.parent.add(m); return { m, sig: '' }; };
    this.near = mk(src.geometry, src.castShadow); this.far = mk(U.far, !!U.farShadow);
  }
  update(cam, P) {
    const near = P.propLod, far = Math.min(P[this.range], this.max), a = this.src.instanceMatrix.array, dirty = this.ver !== this.src.instanceMatrix.version; this.ver = this.src.instanceMatrix.version;
    const A = PropField.a, B = PropField.b; A.length = B.length = 0;
    for (let i = 0, k = 0; k < this.pos.length; i++, k += 3) { const x = this.pos[k] - cam.x, z = this.pos[k + 2] - cam.z, d = Math.sqrt(x * x + z * z) - this.r; if (d < near) A.push(i); else if (d < far) B.push(i); }
    for (const [q, L] of [[this.near, A], [this.far, B]]) {
      let h = L.length; for (const i of L) h = (h * 31 + i) | 0; if (h === q.sig && !dirty) continue; q.sig = h;
      const m = q.m, out = m.instanceMatrix, s = m.boundingSphere; m.count = L.length; m.visible = L.length > 0; if (!L.length) continue;
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
      L.forEach((i, j) => { for (let k = 0; k < 16; k++) out.array[j * 16 + k] = a[i * 16 + k]; const x = this.pos[i * 3], y = this.pos[i * 3 + 1], z = this.pos[i * 3 + 2]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z); });
      s.center.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); s.radius = _c.set(x1 - x0, y1 - y0, z1 - z0).length() / 2 + this.r;
      out.clearUpdateRanges(); out.addUpdateRange(0, L.length * 16); out.needsUpdate = true;
    }
  }
}
PropField.a = []; PropField.b = [];

// v89: pełne korony drzew. Dawniej karta dostawała całe kawałki lasu (140 m), także drzewa za plecami; teraz przed każdym
// rysowaniem wybieramy drzewa z kadru (od najbliższych) i osobno te, których cień w niego wpada.
class TreeField {
  constructor(src, lod, cam) {
    const n = src.count, g = src.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); src.updateMatrixWorld(true);
    this.src = src; this.lod = lod; this.cam = cam; this.n = n; this.at = new Float32Array(n * 4); this.d = new Float32Array(n); this.list = []; this.nearest = (p, q) => this.d[p] - this.d[q]; const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) { src.getMatrixAt(i, m); _s.copy(g.boundingSphere).applyMatrix4(m); this.at.set([_s.center.x, _s.center.y, _s.center.z, _s.radius + 0.8], i * 4); } // zapas na kołysanie
    const mk = (shadow) => {
      const q = new THREE.InstancedMesh(g, src.material, n); q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); q.count = 0; q.castShadow = shadow; q.receiveShadow = !shadow; q.userData = { noAO: true, noCull: true };
      if (!shadow && src.instanceColor) { q.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); q.instanceColor.setUsage(THREE.DynamicDrawUsage); }
      q.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1); q.intersectsFrustum = (f) => { if (!shadow) this.view = f; return (f !== this.view) === shadow && this.fill(q, f, shadow); }; // najpierw kadr kamery, potem obszary cieni
      src.parent.add(q); return q;
    };
    this.meshes = [mk(false), mk(true)]; src.removeFromParent();
  }
  fill(q, f, shadow) {
    const L = this.list, a = this.at, c = this.cam.value, lod = this.lod.value, M = this.src.instanceMatrix.array, C = q.instanceColor && this.src.instanceColor.array; L.length = 0;
    for (let i = 0; i < this.n; i++) {
      const x = M[i * 16 + 12] - c.x, z = M[i * 16 + 14] - c.z, d = x * x + z * z; if (d > (shadow ? 90000 : lod * lod)) continue; // granica jak w shaderze (swayShader)
      _s.center.set(a[i * 4], a[i * 4 + 1], a[i * 4 + 2]); _s.radius = a[i * 4 + 3]; if (f.intersectsSphere(_s)) { this.d[i] = d; L.push(i); }
    }
    q.count = L.length; if (!L.length) return false; L.sort(this.nearest);
    const O = q.instanceMatrix, col = q.instanceColor;
    L.forEach((i, j) => { for (let k = 0; k < 16; k++) O.array[j * 16 + k] = M[i * 16 + k]; if (C) for (let k = 0; k < 3; k++) col.array[j * 3 + k] = C[i * 3 + k]; });
    for (const [t, w] of [[O, 16], [col, 3]]) if (t) { t.clearUpdateRanges(); t.addUpdateRange(0, L.length * w); t.needsUpdate = true; }
    const near = L[0] * 4; q.boundingSphere.center.set(a[near], a[near + 1], a[near + 2]); return true;
  }
}

// v52: drobne, jednokolorowe elementy świata (listwy bram, skrzynki, słupki) scalone w wspólne siatki – jedno wywołanie
// rysowania zamiast kilkudziesięciu. Tylko nieruchome, bez nazw, tekstur i przezroczystości; keep – obiekty, które gra chowa.
const BATCH_TRIS = 400;
function batchStatic(root, skip, keep) {
  const groups = new Map(), kept = (o) => { for (let q = o; q && q !== root; q = q.parent) if (keep.has(q) || !q.visible || q.isLOD) return true; return false; };
  root.traverse((o) => {
    const m = o.material, g = o.geometry, U = o.userData;
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.name || skip.has(o) || o.children.length || Array.isArray(m) || m.type !== 'MeshLambertMaterial' || m.map || m.alphaMap || m.emissiveMap || m.transparent || m.polygonOffset || o.renderOrder || U.quadIds || U.ids || U.terrain) return;
    if ((Object.hasOwn(m, 'onBeforeCompile') && !m.userData.surf) || m.emissive.getHex() || !g?.attributes?.position || !g.attributes.normal || Object.keys(g.morphAttributes).length) return;
    const n = (g.index ? g.index.count : g.attributes.position.count) / 3; if (n > BATCH_TRIS || g.drawRange.count !== Infinity || kept(o)) return;
    _c.setFromMatrixPosition(o.matrixWorld); if (!g.boundingSphere) g.computeBoundingSphere(); _c.copy(g.boundingSphere.center).applyMatrix4(o.matrixWorld); if (g.boundingSphere.radius > 60) return;
    const key = [Math.floor(_c.x / 280), Math.floor(_c.z / 280), U.cull || '', U.noAO ? 1 : 0, o.castShadow ? 1 : 0, o.receiveShadow ? 1 : 0, m.flatShading ? 1 : 0, m.side, m.fog ? 1 : 0].join();
    let L = groups.get(key); if (!L) groups.set(key, L = []); L.push(o);
  });
  for (const L of groups.values()) {
    if (L.length < 2) continue;
    const parts = L.map((o) => { let g = o.geometry.clone(); if (!g.attributes.surf) g = dress(g, g.attributes.color ? SURF.none : surfOf(o.material.color), _c.setFromMatrixScale(o.matrixWorld)); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'duv', 'surf'].includes(k)) g.deleteAttribute(k); if (g.index) g = g.toNonIndexed(); g.applyMatrix4(o.matrixWorld); if (o.matrixWorld.determinant() < 0) return null;
      const n = g.attributes.position.count, src = o.material.vertexColors ? g.attributes.color : null, col = new Float32Array(n * 3), c = o.material.color; for (let i = 0; i < n; i++) { col[i * 3] = c.r * (src ? src.getX(i) : 1); col[i * 3 + 1] = c.g * (src ? src.getY(i) : 1); col[i * 3 + 2] = c.b * (src ? src.getZ(i) : 1); }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g; });
    if (parts.includes(null)) continue;
    const geo = mergeGeometries(parts, false); if (!geo) continue;
    const a = L[0], q = a.material, m = new THREE.Mesh(geo, surfaceMaterial({ flatShading: q.flatShading, side: q.side, fog: q.fog })); m.castShadow = a.castShadow; m.receiveShadow = a.receiveShadow; m.userData = { ...a.userData }; root.add(m); m.updateMatrixWorld(true);
    for (const o of L) o.removeFromParent();
  }
}

const identity = (o, root) => { for (let q = o; q && q !== root; q = q.parent) if (!q.matrix.equals(_I) || q.matrixAutoUpdate && (q.position.lengthSq() || q.rotation.x || q.rotation.y || q.rotation.z || q.scale.x !== 1 || q.scale.y !== 1 || q.scale.z !== 1)) return false; return true; };
const _I = new THREE.Matrix4();

// Kolejka obiektów ukrywanych wg odległości od kamery.
//  kind: 'static' (budynki, drogi, rekwizyty), 'crop' (rośliny na polach), 'sprite' (napisy)
// v89: przedmiot dalej niż TINY swoich promieni ma na ekranie 2–3 piksele i ginie we mgle, a każdy kosztuje osobne rysowanie. Luneta przybliża, więc i granicę odsuwa.
const TINY = 450, dull = (m) => !Array.isArray(m) && !m.isMeshBasicMaterial && !m.isShaderMaterial && !m.emissive?.getHex(); // światełka widać z daleka
export class Culler {
  constructor() { this.items = []; this.fields = []; this.p = presetFor('high'); this.lastX = 1e9; this.lastZ = 1e9; this.lastY = 1e9; this.frame = 0; this.dirty = true; }
  add(obj, kind, extra = {}) {
    // InstancedMesh ma własną sferę obejmującą wszystkie instancje (sfera geometrii to tylko jedno drzewo)
    let s;
    if (obj.isInstancedMesh) { if (!obj.boundingSphere) obj.computeBoundingSphere(); s = obj.boundingSphere; }
    else { obj.geometry?.boundingSphere || obj.geometry?.computeBoundingSphere?.(); s = obj.geometry?.boundingSphere; }
    const c = new THREE.Vector3(), r = s ? s.radius : 1;
    if (s) c.copy(s.center).applyMatrix4(obj.matrixWorld); else obj.getWorldPosition(c);
    this.items.push({ obj, kind, x: c.x, z: c.z, r, tiny: s && obj.isMesh && !obj.isInstancedMesh && dull(obj.material) ? r * TINY : Infinity, ...extra });
  }
  setPreset(p) { this.p = p; this.dirty = true; this.onPreset?.(p); }
  // Wywoływane co klatkę; przelicza widoczność co kilka klatek albo po przesunięciu kamery.
  update(cam) {
    this.frame++;
    this.onCamera?.(cam);
    const moved = Math.abs(cam.x - this.lastX) + Math.abs(cam.z - this.lastZ) + Math.abs(cam.y - this.lastY) > 6;
    if (!this.dirty && !moved && this.frame % 15) return;
    this.lastX = cam.x; this.lastZ = cam.z; this.lastY = cam.y; this.dirty = false;
    const P = this.p, zoom = VIEW.k;
    for (const f of this.fields) f.update(cam, P);
    for (const it of this.items) {
      const d = Math.hypot(it.x - cam.x, it.z - cam.z) - it.r;
      let vis;
      switch (it.kind) {
        case 'crop': vis = d < P.cropDist; break;
        case 'detail': vis = d < P.detailDist; break; // drobne wyposażenie ulic
        case 'prop': vis = d < P.propDist; break;
        case 'sprite': vis = d < Math.min(P.viewDist * 2.5, it.maxD); break; // napis mniejszy niż ~1,5 px – niewidoczny
        default: vis = d < P.viewDist;
      }
      if (vis && d > it.tiny * zoom) vis = false;
      if (it.obj.visible !== vis) it.obj.visible = vis;
    }
  }
}

// Przetwarza zbudowany świat: dzieli duże scalone siatki i InstancedMesh na kawałki, dodaje LOD drzew,
// rejestruje napisy i wyłącza automatyczne przeliczanie macierzy obiektów statycznych.
export function optimizeWorld(root, { skip = new Set(), zones = [], keep = new Set(), trees } = {}) {
  ZONES = zones;
  const culler = new Culler();
  root.updateMatrixWorld(true);
  batchStatic(root, skip, keep);
  const meshes = [];
  root.traverse((o) => { if ((o.isMesh || o.isSprite) && !skip.has(o)) meshes.push(o); });
  const splitCache = new Map(); // ta sama geometria (ściana + nakładka okien) dzielona raz
  for (const o of meshes) {
    if (o.isSprite) {
      if (o.parent !== root) continue;
      culler.add(o, 'sprite', { maxD: 343 * o.scale.y * 1.2 });
      continue;
    }
    if (o.isInstancedMesh && o.userData.far) { culler.fields.push(new PropField(o, o.userData.cull === 'prop' ? 'propDist' : 'detailDist')); continue; }
    if (o.isInstancedMesh && o.userData.cull === 'tree') { new TreeField(o, ...trees); continue; }
    if (o.isInstancedMesh) {
      const parts = splitInstanced(o);
      const kind = o.userData.cull || 'static';
      if (!parts) { culler.add(o, kind); continue; }
      const parent = o.parent; parent.remove(o);
      for (const { mesh } of parts) {
        parent.add(mesh); mesh.updateMatrixWorld(true);
        culler.add(mesh, kind);
      }
      o.dispose?.();
      continue;
    }
    if (o.isSkinnedMesh || !o.geometry?.attributes?.position) continue;
    const geo = o.geometry; if (!geo.boundingSphere) geo.computeBoundingSphere();
    const kind = o.userData.cull || (o.userData.terrain ? 'static' : 'static');
    // dzielimy tylko to, co się opłaca: rzuca cień (obszar cieni jest mały) albo ma dużo trójkątów;
    // płaskie drogi i chodniki zostają w całości (mniej wywołań rysowania)
    const tris = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
    if (geo.boundingSphere.radius > CELL * 0.75 && (o.castShadow || tris > 30000) && identity(o, root) && !Array.isArray(o.material)) {
      let parts = splitCache.get(geo.uuid);
      if (parts === undefined) { parts = splitGeometry(geo); splitCache.set(geo.uuid, parts); }
      if (parts) {
        const parent = o.parent; parent.remove(o);
        for (const g of parts) {
          const m = new THREE.Mesh(g, o.material);
          m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; m.renderOrder = o.renderOrder; m.userData = { ...o.userData };
          parent.add(m); m.updateMatrixWorld(true);
          culler.add(m, kind);
        }
        continue;
      }
    }
    if (geo.boundingSphere.radius < 2000) culler.add(o, kind);
  }
  for (const g of splitCache.keys()) void g;
  // pierwotne geometrie podzielonych siatek nie są już potrzebne
  for (const o of meshes) if (!o.parent && o.geometry && splitCache.get(o.geometry.uuid)) o.geometry.dispose();
  markGround(root);
  // obiekty statyczne: macierze liczone raz
  root.traverse((o) => { if (!o.userData.dynamic) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
  return culler;
}

// ------------------------------------------------------------------ licznik FPS (F3)
export class PerfMeter {
  constructor(renderer) {
    this.r = renderer; this.frames = 0; this.t0 = performance.now(); this.worst = 0; this.last = this.t0;
    this.cpu = 0; this.gpuSubmit = 0; this.fps = 0; this.ms = 0;
    this.calls = 0; this.tris = 0; this.shown = gfxFlags().fps;
    this.el = document.getElementById('perfHud');
    if (!this.el) { this.el = document.createElement('div'); this.el.id = 'perfHud'; document.body.appendChild(this.el); }
    this.el.classList.toggle('hidden', !this.shown);
    this.history = []; // FPS z ostatnich sekund (dla automatycznej jakości)
  }
  toggle(v = !this.shown) { this.shown = v; setGfxFlag('fps', v); this.el.classList.toggle('hidden', !v); }
  // wywołać raz na klatkę po renderze; cpuMs – czas logiki, renderMs – czas wysłania klatki do GPU
  frame(cpuMs, renderMs) {
    const now = performance.now(), info = this.r.info.render;
    this.frames++; this.worst = Math.max(this.worst, now - this.last); this.last = now;
    this.cpu += cpuMs; this.gpuSubmit += renderMs;
    this.calls += info.calls; this.tris += info.triangles;
    const el = now - this.t0;
    if (el < 500) return;
    const n = this.frames;
    this.fps = (n / el) * 1000; this.ms = el / n;
    this.history.push(this.fps); if (this.history.length > 40) this.history.shift();
    if (this.shown) {
      const mem = this.r.info.memory;
      this.el.innerHTML = `<b>${this.fps.toFixed(0)}</b> FPS · ${this.ms.toFixed(1)} ms <span>(maks. ${this.worst.toFixed(0)})</span><br>` +
        `logika ${(this.cpu / n).toFixed(1)} ms · render ${(this.gpuSubmit / n).toFixed(1)} ms<br>` +
        `draw calle ${Math.round(this.calls / n)} · trójkąty ${(this.tris / n / 1000).toFixed(0)} tys.<br>` +
        `geometrie ${mem.geometries} · tekstury ${mem.textures}`;
    }
    this.frames = 0; this.t0 = now; this.worst = 0; this.cpu = 0; this.gpuSubmit = 0; this.calls = 0; this.tris = 0;
  }
  // średni FPS z ostatnich `sec` sekund (pomiary co 0,5 s)
  avgFps(sec) { const n = Math.min(this.history.length, Math.round(sec * 2)); if (!n) return 0; let s = 0; for (let i = this.history.length - n; i < this.history.length; i++) s += this.history[i]; return s / n; }
}
