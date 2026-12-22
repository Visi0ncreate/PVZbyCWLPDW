// Wydajność: presety grafiki (Niska/Średnia/Wysoka/Automatyczna), podział statycznej geometrii mapy
// na kawałki siatki (ukrywanie poza kamerą, poza zasięgiem widzenia i poza obszarem cieni), LOD drzew,
// licznik FPS / czasu klatki / draw calli (F3) i automatyczny dobór jakości na podstawie FPS.
import * as THREE from 'three';

// ------------------------------------------------------------------ presety
// Zasięgi budynków i drzew = koniec mgły, więc nic nie „wyskakuje”. treeLod – do tej odległości drzewa mają pełne korony,
// grass – ułamek kępek trawy, detail – mapy reliefu, samples – wygładzanie krawędzi (MSAA) w buforze efektów.
export const PRESETS = {
  high: {
    pixelRatio: 1.5, shadows: true, shadowSize: 2048, shadowRange: 90, ao: true, grade: true,
    fogNear: 420, fogFar: 1500, viewDist: 1500, cropDist: 900, treeLod: 120, propDist: 1500, detailDist: 330, grass: 1, detail: true, samples: 4, bloom: true, env: 1,
    pedDist: 170, carDist: 420, particles: 1,
  },
  medium: {
    pixelRatio: 1.25, shadows: true, shadowSize: 1024, shadowRange: 65, ao: false, grade: true,
    fogNear: 300, fogFar: 1000, viewDist: 1000, cropDist: 380, treeLod: 85, propDist: 650, detailDist: 200, grass: 0.4, detail: true, samples: 2, bloom: false, env: 1,
    pedDist: 130, carDist: 300, particles: 0.7,
  },
  low: {
    pixelRatio: 0.85, shadows: false, shadowSize: 512, shadowRange: 50, ao: false, grade: false,
    fogNear: 200, fogFar: 650, viewDist: 650, cropDist: 170, treeLod: 40, propDist: 320, detailDist: 110, grass: 0, detail: false, samples: 0, bloom: false, env: 1,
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

// ------------------------------------------------------------------ podział geometrii na kawałki
// Bok kawałka siatki: scalona geometria (budynki, drogi – dużo materiałów) w większych kawałkach,
// instancje (drzewa, rośliny – dużo trójkątów, mało materiałów) w mniejszych.
const CELL = 840, CELL_INST = 560, CELL_NEAR = 140; // CELL_NEAR – pełne korony drzew (widoczne tylko z bliska)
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
    const key = cellKey(p.x, p.z, im.userData.cull === 'tree' ? CELL_NEAR : CELL_INST);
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

const identity = (o, root) => { for (let q = o; q && q !== root; q = q.parent) if (!q.matrix.equals(_I) || q.matrixAutoUpdate && (q.position.lengthSq() || q.rotation.x || q.rotation.y || q.rotation.z || q.scale.x !== 1 || q.scale.y !== 1 || q.scale.z !== 1)) return false; return true; };
const _I = new THREE.Matrix4();

// Kolejka obiektów ukrywanych wg odległości od kamery.
//  kind: 'static' (budynki, drogi, rekwizyty), 'tree' / 'treeFar' (LOD drzew), 'crop' (rośliny na polach), 'sprite' (napisy)
export class Culler {
  constructor() { this.items = []; this.p = presetFor('high'); this.lastX = 1e9; this.lastZ = 1e9; this.lastY = 1e9; this.frame = 0; this.dirty = true; }
  add(obj, kind, extra = {}) {
    // InstancedMesh ma własną sferę obejmującą wszystkie instancje (sfera geometrii to tylko jedno drzewo)
    let s;
    if (obj.isInstancedMesh) { if (!obj.boundingSphere) obj.computeBoundingSphere(); s = obj.boundingSphere; }
    else { obj.geometry?.boundingSphere || obj.geometry?.computeBoundingSphere?.(); s = obj.geometry?.boundingSphere; }
    const c = new THREE.Vector3(), r = s ? s.radius : 1;
    if (s) c.copy(s.center).applyMatrix4(obj.matrixWorld); else obj.getWorldPosition(c);
    this.items.push({ obj, kind, x: c.x, z: c.z, r, ...extra });
  }
  setPreset(p) { this.p = p; this.dirty = true; this.onPreset?.(p); }
  // Wywoływane co klatkę; przelicza widoczność co kilka klatek albo po przesunięciu kamery.
  update(cam) {
    this.frame++;
    this.onCamera?.(cam);
    const moved = Math.abs(cam.x - this.lastX) + Math.abs(cam.z - this.lastZ) + Math.abs(cam.y - this.lastY) > 6;
    if (!this.dirty && !moved && this.frame % 15) return;
    this.lastX = cam.x; this.lastZ = cam.z; this.lastY = cam.y; this.dirty = false;
    const P = this.p;
    for (const it of this.items) {
      const d = Math.hypot(it.x - cam.x, it.z - cam.z) - it.r;
      let vis;
      switch (it.kind) {
        case 'tree': vis = d < P.treeLod; break;
        case 'crop': vis = d < P.cropDist; break;
        case 'detail': vis = d < P.detailDist; break; // drobne wyposażenie ulic
        case 'prop': vis = d < P.propDist; break;
        case 'sprite': vis = d < Math.min(P.viewDist * 2.5, it.maxD); break; // napis mniejszy niż ~1,5 px – niewidoczny
        default: vis = d < P.viewDist;
      }
      if (it.obj.visible !== vis) it.obj.visible = vis;
    }
  }
}

// Przetwarza zbudowany świat: dzieli duże scalone siatki i InstancedMesh na kawałki, dodaje LOD drzew,
// rejestruje napisy i wyłącza automatyczne przeliczanie macierzy obiektów statycznych.
export function optimizeWorld(root, { skip = new Set(), zones = [] } = {}) {
  ZONES = zones;
  const culler = new Culler();
  root.updateMatrixWorld(true);
  const meshes = [];
  root.traverse((o) => { if ((o.isMesh || o.isSprite) && !skip.has(o)) meshes.push(o); });
  const splitCache = new Map(); // ta sama geometria (ściana + nakładka okien) dzielona raz
  for (const o of meshes) {
    if (o.isSprite) {
      if (o.parent !== root) continue;
      culler.add(o, 'sprite', { maxD: 343 * o.scale.y * 1.2 });
      continue;
    }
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
