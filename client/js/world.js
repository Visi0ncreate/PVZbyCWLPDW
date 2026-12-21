// Statyczny świat z danych mapy w stylu low-poly: teren z górami (siatka 4 m, płaskie cieniowanie),
// drogi, chodniki, budynki w jednolitych kolorach z nakładką okien, drzewa z brył (stożki, ikosaedry),
// pola, płoty, farmy, bazy, fotoradary, strefy napadów. Geometria jest scalana per materiał,
// drzewa to InstancedMesh – mało wywołań rysowania.
import * as THREE from 'three';
import { heightAt, terrainAt, signedPolyDist, WALL_T, DOOR_H } from '/shared/map.js';
import { box, cyl, mat, bake } from './models.js';
import * as TX from './textures.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { optimizeWorld } from './perf.js';

export function textSprite(text, { size = 48, color = '#fff', bg = 'rgba(0,0,0,0.55)', scale = 1 } = {}) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  ctx.font = `bold ${size}px system-ui, sans-serif`;
  const w = Math.ceil(ctx.measureText(text).width) + size;
  c.width = w; c.height = size * 1.6;
  ctx.font = `bold ${size}px system-ui, sans-serif`;
  if (bg) { ctx.fillStyle = bg; roundRect(ctx, 0, 0, c.width, c.height, size * 0.35); ctx.fill(); }
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, c.width / 2, c.height / 2 + 2);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
  s.scale.set((c.width / c.height) * 2 * scale, 2 * scale, 1);
  return s;
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// ------------------------------------------------------------------ budowniczy geometrii
class Geo {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; }
  vert(x, y, z, nx, ny, nz, u, v, col) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, v); this.c.push(col.r, col.g, col.b); }
  // czworokąt a-b-c-d (przeciwnie do wskazówek patrząc od strony normalnej)
  quad(a, b, c, d, n, uvs, col) {
    const [ua, ub, uc, ud] = uvs;
    this.vert(...a, ...n, ...ua, col); this.vert(...b, ...n, ...ub, col); this.vert(...c, ...n, ...uc, col);
    this.vert(...a, ...n, ...ua, col); this.vert(...c, ...n, ...uc, col); this.vert(...d, ...n, ...ud, col);
  }
  tri(a, b, c, n, uvs, col) { this.vert(...a, ...n, ...uvs[0], col); this.vert(...b, ...n, ...uvs[1], col); this.vert(...c, ...n, ...uvs[2], col); }
  // pionowa ściana od (x0,z0) do (x1,z1), normalna na zewnątrz po prawej stronie kierunku
  wall(x0, z0, x1, z1, yb, yt, col, { u0 = 0, tile = TX.FACADE_TILE, vBase = yb } = {}) {
    const len = Math.hypot(x1 - x0, z1 - z0); if (len < 1e-3) return;
    const nx = -(z1 - z0) / len, nz = (x1 - x0) / len;
    const ua = u0 / tile.w, ub = (u0 + len) / tile.w, va = (yb - vBase) / tile.h, vb = (yt - vBase) / tile.h;
    this.quad([x0, yb, z0], [x1, yb, z1], [x1, yt, z1], [x0, yt, z0], [nx, 0, nz], [[ua, va], [ub, va], [ub, vb], [ua, vb]], col);
  }
  get empty() { return this.p.length === 0; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    return g;
  }
}
const WHITE = new THREE.Color(1, 1, 1);
const lam = (opts) => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, ...opts });

// ------------------------------------------------------------------ świat
export function buildWorld(map, myTeam) {
  const root = new THREE.Group();
  const H = map.half;
  const hAt = (x, z) => heightAt(map, x, z);

  buildTerrain(root, map);
  const waterMat = buildWater(root, map);
  buildBridges(root, map, buildRoads(root, map, hAt));
  const enterables = buildBuildings(root, map);
  const animated = [waterMat];
  buildTrees(root, map);
  buildFarmland(root, map, hAt);
  buildProps(root, map);

  // Niebo
  const skyGeo = new THREE.SphereGeometry(1500, 24, 16);
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ map: TX.skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -10; sky.userData.dynamic = true; sky.userData.noCull = true;
  root.add(sky);
  // Słońce: jasna tarcza z poświatą na niebie, w kierunku światła kierunkowego (ok. 45° nad horyzontem)
  const sunDir = new THREE.Vector3(0.55, 0.72, 0.42).normalize();
  const sunTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const x = cv.getContext('2d');
    const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, 'rgba(255,255,240,1)'); g.addColorStop(0.2, 'rgba(255,250,215,1)'); g.addColorStop(0.24, 'rgba(255,240,190,0.55)'); g.addColorStop(0.5, 'rgba(255,235,180,0.16)'); g.addColorStop(1, 'rgba(255,235,180,0)');
    x.fillStyle = g; x.fillRect(0, 0, 256, 256); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, fog: false, depthWrite: false, toneMapped: false }));
  sunDisc.scale.setScalar(420); sunDisc.position.copy(sunDir).multiplyScalar(1350); sunDisc.renderOrder = -9;
  sky.add(sunDisc);

  // Nazwy miast i miejsc
  for (const t of map.towns) { const s = textSprite(t.name, { size: 56, scale: t.size === 'city' ? 6 : 4.5 }); s.position.set(t.x, t.plateau + (t.size === 'city' ? 75 : 45), t.z); root.add(s); }
  for (const p of Object.values(map.pois)) {
    if (!p.name) continue;
    const s = textSprite(p.name, { size: 48, scale: 2, bg: 'rgba(20,30,20,0.6)' }); s.position.set(p.x, (p.y ?? hAt(p.x, p.z)) + 26, p.z); root.add(s);
  }
  for (const [name, x, z, y] of [[map.swamp.name, map.swamp.x, map.swamp.z, 22], [map.forest.name, ...center(map.forest.area), 40], [map.mountains.name, map.mountains.peaks[1].x, map.mountains.peaks[1].z + 120, 230], ...(map.volcano ? [[map.volcano.name, map.volcano.x, map.volcano.z, 70]] : [])]) {
    const s = textSprite(name, { size: 48, scale: 3.2, bg: 'rgba(20,30,20,0.55)' }); s.position.set(x, hAt(x, z) + y, z); root.add(s);
  }

  // Cele napadów: szyld nad witryną + pierścień strefy
  const rings = new Map();
  for (const tg of map.targets) {
    const b = map.buildings[tg.buildingId];
    const [fx, fz] = tg.face || [0, 1];
    const bg = { pawn: 'rgba(160,110,0,0.9)', fuel: 'rgba(200,40,40,0.92)', store: 'rgba(30,80,160,0.92)' }[tg.type] || 'rgba(20,110,50,0.9)';
    const label = textSprite(tg.shortName, { size: 40, bg, scale: tg.townId == null ? 2 : 1.4 });
    label.position.set(b.x + fx * (b.w / 2 + 0.6), b.y0 + (tg.townId == null ? 5.6 : 4.3), b.z + fz * (b.d / 2 + 0.6)); root.add(label);
    const icon = textSprite({ pawn: '💍', fuel: '⛽', store: '🏪' }[tg.type] || '🛒', { size: 44, bg: null, scale: 1.4 }); icon.position.set(b.x, b.y0 + b.h + 3, b.z); root.add(icon);
    const ring = new THREE.Mesh(new THREE.RingGeometry((map.heistRadius || 7) - 0.6, map.heistRadius || 7, 40), new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.6, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(tg.x, (tg.y ?? 0) + 0.2, tg.z);
    root.add(ring); rings.set(tg.id, ring);
  }

  // v13: sklepy w miastach – szyld nad wejściem, ikona na dachu, krąg przy ladzie
  for (const cs of Object.values(map.cityShops || {})) {
    const b = map.buildings[cs.buildingId];
    const [fx, fz] = cs.face;
    const gun = cs.key === 'weapons', bg = gun ? 'rgba(127,29,29,0.92)' : 'rgba(30,64,175,0.92)';
    const label = textSprite(cs.short, { size: 40, bg, scale: 1.4 });
    label.position.set(b.x + fx * (b.w / 2 + 0.6), b.y0 + 4.6, b.z + fz * (b.d / 2 + 0.6)); root.add(label);
    const icon = textSprite(gun ? '🔫' : '🚗', { size: 44, bg: null, scale: 2.2 }); icon.position.set(b.x, b.y0 + b.h + 4, b.z); root.add(icon);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.95, 24), new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.7 }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(cs.zone.x, b.y0 + 0.24, cs.zone.z); root.add(ring);
  }

  // v24: darmowe garaże miejskie – brama rolowana, szyld, ikona na dachu, krąg przed bramą
  for (const cg of map.cityGarages || []) {
    const b = map.buildings[cg.buildingId];
    const [fx, fz] = cg.face, yaw = Math.atan2(fx, fz);
    const fr = { x: b.x + fx * (b.w / 2 + 0.06), z: b.z + fz * (b.d / 2 + 0.06) };
    const door = new THREE.Mesh(new THREE.BoxGeometry(cg.door.w, cg.door.h, 0.1), new THREE.MeshLambertMaterial({ color: 0x6b7280, flatShading: true }));
    door.position.set(fr.x, b.y0 + cg.door.h / 2, fr.z); door.rotation.y = yaw; root.add(door);
    for (let i = 1; i < 8; i++) { // poziome listwy bramy
      const l = new THREE.Mesh(new THREE.BoxGeometry(cg.door.w, 0.06, 0.04), new THREE.MeshLambertMaterial({ color: 0x4b5563 }));
      l.position.set(fr.x + fx * 0.06, b.y0 + (cg.door.h * i) / 8, fr.z + fz * 0.06); l.rotation.y = yaw; root.add(l);
    }
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(cg.door.w + 1.2, 0.5, 0.12), new THREE.MeshLambertMaterial({ color: 0xdc2626 }));
    stripe.position.set(fr.x, b.y0 + cg.door.h + 0.45, fr.z); stripe.rotation.y = yaw; root.add(stripe);
    const label = textSprite('GARAŻ – DARMOWE AUTO', { size: 40, bg: 'rgba(153,27,27,0.92)', scale: 0.9 });
    label.position.set(fr.x + fx * 0.6, b.y0 + cg.door.h + 1.6, fr.z + fz * 0.6); root.add(label);
    const icon = textSprite('🔧', { size: 44, bg: null, scale: 2.2 }); icon.position.set(b.x, b.y0 + b.h + 4, b.z); root.add(icon);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.95, 24), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.75 }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(cg.zone.x, b.y0 + 0.24, cg.zone.z); root.add(ring);
  }

  // Fotoradary
  const camLights = new Map();
  for (const c of map.cameras) {
    const g0 = new THREE.Group();
    g0.add(cyl(0.12, 0.12, 4, 0x9ca3af, 0, 2, 0));
    g0.add(box(0.6, 0.6, 0.9, 0xfacc15, 0, 4.2, 0));
    g0.add(box(0.5, 0.5, 0.05, 0x111111, 0, 4.2, 0.46));
    const g = bake(g0);
    const light = box(0.25, 0.25, 0.1, 0, 0, 4.6, 0.46, new THREE.MeshBasicMaterial({ color: 0x550000 }));
    g.add(light);
    g.position.set(c.x, c.y ?? hAt(c.x, c.z), c.z);
    g.rotation.y = Math.atan2(c.rx - c.x, c.rz - c.z);
    const lbl = textSprite(`📷 ${c.id + 1}`, { size: 32, scale: 0.8 }); lbl.position.y = 6; g.add(lbl);
    root.add(g); camLights.set(c.id, light);
  }

  for (const b of map.allBases) buildBase(root, map, b, myTeam);
  void H;
  const spinners = [], waters = [];
  root.traverse((o) => { if (o.userData.spin || o.userData.spinZ || o.userData.bob) { spinners.push(o); o.traverse((q) => { q.userData.dynamic = true; }); } if (o.userData.water) waters.push(o.userData.water); });
  const fires = map.props.filter((p) => p.type === 'campfire');
  let lava = null; root.traverse((o) => { if (o.userData.lava) lava = o.userData.lava; });
  // wydajność: podział scalonych siatek i instancji na kawałki (ukrywanie poza kamerą / zasięgiem), LOD drzew
  const skip = new Set(); root.traverse((o) => { if (o.userData.noCull || o.userData.dynamic) skip.add(o); });
  const zones = [...map.towns.map((t) => ({ minX: t.minX - 60, maxX: t.maxX + 60, minZ: t.minZ - 60, maxZ: t.maxZ + 60 })),
    ...map.allBases.map((b) => ({ minX: b.x - b.halfW - 40, maxX: b.x + b.halfW + 40, minZ: b.z - b.halfD - 40, maxZ: b.z + b.halfD + 40 }))];
  const culler = optimizeWorld(root, { skip, zones });
  culler.onPreset = (P) => { TREE_LOD.value = P.treeLod; };
  culler.onCamera = (cam) => { CAM_POS.value.copy(cam); };
  return { root, rings, camLights, sky, sunDir, spinners, waters, enterables, animated, fires, lava, culler };
}

// ------------------------------------------------------------------ v15: lawa w kraterze wulkanu
// Płaska tafla na poziomie lavaY: jasnopomarańczowe żyły na ciemnoczerwonym tle (tekstura z canvas),
// powoli przesuwana i pulsująca (aktualizacja w game.js przez userData.lava), do tego żar nad taflą.
let lavaTex = null;
function buildLava(p) {
  if (!lavaTex) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const x = cv.getContext('2d');
    x.fillStyle = '#7f1d07'; x.fillRect(0, 0, 256, 256);
    let sd = 7; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 70; k++) { // plamy żaru
      const cx = rnd() * 256, cy = rnd() * 256, r = 8 + rnd() * 26;
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, 'rgba(255,214,90,0.95)'); g.addColorStop(0.45, 'rgba(255,120,20,0.7)'); g.addColorStop(1, 'rgba(160,30,5,0)');
      x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    x.strokeStyle = 'rgba(40,10,5,0.75)'; x.lineWidth = 3; // zastygające pęknięcia
    for (let k = 0; k < 26; k++) { x.beginPath(); let px = rnd() * 256, py = rnd() * 256; x.moveTo(px, py); for (let q = 0; q < 5; q++) { px += (rnd() - 0.5) * 50; py += (rnd() - 0.5) * 50; x.lineTo(px, py); } x.stroke(); }
    lavaTex = new THREE.CanvasTexture(cv); lavaTex.wrapS = lavaTex.wrapT = THREE.RepeatWrapping; lavaTex.colorSpace = THREE.SRGBColorSpace; lavaTex.repeat.set(3, 3);
  }
  const g = new THREE.Group();
  const lava = new THREE.Mesh(new THREE.CircleGeometry(p.r * 0.75, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: lavaTex, color: 0xffffff, fog: true }));
  lava.position.set(p.x, p.lavaY, p.z); g.add(lava);
  // żar: półprzezroczysta poświata nad lawą
  const glow = new THREE.Mesh(new THREE.CylinderGeometry(p.r * 0.72, p.r * 0.95, 14, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  glow.position.set(p.x, p.lavaY + 7, p.z); g.add(glow);
  const light = new THREE.PointLight(0xff7a2a, 350, p.r * 2.6, 1.6); light.position.set(p.x, p.lavaY + 6, p.z); g.add(light);
  g.userData.lava = { tex: lavaTex, glow, light, mat: lava.material, x: p.x, z: p.z, y: p.lavaY, r: p.r, rimY: p.rimY };
  return g;
}

// ------------------------------------------------------------------ teren
const center = (poly) => [poly.reduce((a, p) => a + p[0], 0) / poly.length, poly.reduce((a, p) => a + p[1], 0) / poly.length];
// Paleta low-poly: kilka płaskich kolorów z wąskimi przejściami i drobną losową różnicą
// jasności na wierzchołek (daje "fasetki" zamiast szumu).
const PAL = {
  grass: [0.47, 0.71, 0.31], forest: [0.33, 0.56, 0.24], swamp: [0.42, 0.47, 0.25], dry: [0.62, 0.70, 0.36],
  sand: [0.94, 0.85, 0.60], seabed: [0.17, 0.44, 0.56], rock: [0.56, 0.54, 0.53], snow: [0.96, 0.97, 1.0],
  basalt: [0.29, 0.27, 0.26], ash: [0.42, 0.39, 0.37], scorch: [0.33, 0.17, 0.11], // v15: wulkan
};
function mix(c, t, k) { c[0] += (t[0] - c[0]) * k; c[1] += (t[1] - c[1]) * k; c[2] += (t[2] - c[2]) * k; }
const step = (e0, e1, x) => THREE.MathUtils.smoothstep(x, e0, e1);
function terrainColor(map, x, z, h, slope, out) {
  const c = [...PAL.grass];
  const sw = map.swamp, e = Math.hypot((x - sw.x) / sw.rx, (z - sw.z) / sw.rz);
  if (e < 1.1) mix(c, PAL.swamp, 1 - step(0.9, 1.1, e));
  if (x > map._fb.minX && x < map._fb.maxX && z > map._fb.minZ && z < map._fb.maxZ) mix(c, PAL.forest, step(-12, 12, signedPolyDist(x, z, map.forest.area)));
  mix(c, PAL.dry, step(70, 110, h));
  const sand = 1 - step(1.2, 2.2, h);
  if (sand > 0 && e >= 1.0) mix(c, PAL.sand, sand);
  const rock = Math.max(step(0.7, 0.9, slope), step(145, 170, h));
  mix(c, PAL.rock, rock);
  const snow = step(185, 200, h + map.noise(x / 90, z / 90, 1) * 20) * (1 - step(1.2, 1.5, slope));
  mix(c, PAL.snow, snow);
  // v15: wulkan – ciemny bazalt i popiół na stożku, przypalona czerwień w kraterze
  const V = map.volcano;
  if (V) {
    const dv = Math.hypot(x - V.x, z - V.z);
    if (dv < V.r + 190) {
      mix(c, PAL.ash, (1 - step(V.r + 90, V.r + 190, dv)) * 0.85);
      mix(c, PAL.basalt, (1 - step(V.r + 20, V.r + 110, dv)) * (0.55 + 0.45 * step(0.5, 0.9, slope)));
      if (dv < V.r) mix(c, PAL.scorch, 1 - step(V.lavaY + 2, V.lavaY + 22, h));
    }
  }
  if (h < 0) mix(c, PAL.seabed, step(0.3, 7, -h)); // głębiej = jednolite dno, jak płaskie dno morza
  // drobna różnica jasności co wierzchołek – płaskie trójkąty mają lekko różne odcienie
  const j = 1 + ((((Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1) + 1) % 1 - 0.5) * 0.07;
  out.setRGB(c[0] * j, c[1] * j, c[2] * j, THREE.SRGBColorSpace);
}

function buildTerrain(root, map) {
  const { n, data } = map.hgrid;
  const H = map.half, cell = (2 * H) / (n - 1);
  const xs = map.forest.area.map((p) => p[0]), zs = map.forest.area.map((p) => p[1]);
  map._fb = { minX: Math.min(...xs) - 40, maxX: Math.max(...xs) + 40, minZ: Math.min(...zs) - 40, maxZ: Math.max(...zs) + 40 };
  const mtl = lam({ map: TX.groundDetailTexture() });
  const CH = 100; // komórek na kawałek (większe kawałki = mniej wywołań rysowania)
  const col = new THREE.Color();
  const at = (i, j) => data[Math.min(n - 1, j) * n + Math.min(n - 1, i)];
  for (let cj = 0; cj < n - 1; cj += CH) for (let ci = 0; ci < n - 1; ci += CH) {
    const w = Math.min(CH, n - 1 - ci), d = Math.min(CH, n - 1 - cj);
    // kawałki całkiem pod głęboką wodą pomijamy (dno zasłania woda + płaskie dno morza)
    let maxH = -99; for (let j = 0; j <= d; j += 2) for (let i = 0; i <= w; i += 2) maxH = Math.max(maxH, at(ci + i, cj + j));
    if (maxH < -6) continue;
    const vw = w + 1, vd = d + 1;
    const pos = new Float32Array(vw * vd * 3), nor = new Float32Array(vw * vd * 3), uv = new Float32Array(vw * vd * 2), cols = new Float32Array(vw * vd * 3);
    for (let j = 0; j < vd; j++) for (let i = 0; i < vw; i++) {
      const gi = ci + i, gj = cj + j, k = j * vw + i;
      const x = -H + gi * cell, z = -H + gj * cell, h = at(gi, gj);
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
      const hx = at(gi + 1, gj) - at(Math.max(0, gi - 1), gj), hz = at(gi, gj + 1) - at(gi, Math.max(0, gj - 1));
      const nx = -hx / (2 * cell), nz = -hz / (2 * cell), l = Math.hypot(nx, 1, nz);
      nor[k * 3] = nx / l; nor[k * 3 + 1] = 1 / l; nor[k * 3 + 2] = nz / l;
      uv[k * 2] = x / 7; uv[k * 2 + 1] = z / 7;
      terrainColor(map, x, z, h, Math.hypot(nx, nz), col);
      cols[k * 3] = col.r; cols[k * 3 + 1] = col.g; cols[k * 3 + 2] = col.b;
    }
    const idx = new (vw * vd > 65535 ? Uint32Array : Uint16Array)(w * d * 6);
    let o = 0;
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
      const a = j * vw + i, b = a + 1, c = a + vw, e = c + 1;
      idx[o++] = a; idx[o++] = c; idx[o++] = b; idx[o++] = b; idx[o++] = c; idx[o++] = e;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere();
    const tm = new THREE.Mesh(g, mtl); tm.receiveShadow = true; tm.userData.terrain = true; root.add(tm);
  }
  // płaskie dno morza pod całą wodą
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x2b6f8f }));
  floor.position.y = -14.2; floor.userData.noCull = true; root.add(floor);
}

// ------------------------------------------------------------------ woda (morze i rzeki na poziomie 0)
function buildWater(root, map) {
  // płaska, jednolita woda (lekko przezroczysta – płycizny prześwitują piaskiem) z odblaskiem słońca
  const mat = new THREE.MeshPhongMaterial({ color: 0x3fa9dc, transparent: true, opacity: 0.8, shininess: 90, specular: 0xd8f1ff, depthWrite: false });
  waterShader(mat);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), mat);
  water.position.y = 0.02; water.renderOrder = 1; water.receiveShadow = true; water.userData.noCull = true;
  root.add(water);
  // mgiełka nad bagnem: kilka płaskich, półprzezroczystych warstw
  const fogTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'); const gr = x.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(230,240,230,0.55)'); gr.addColorStop(1, 'rgba(230,240,230,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(cv); return t; })();
  const sw = map.swamp;
  for (let k = 0; k < 14; k++) {
    const a = k * 2.399, r = Math.sqrt((k + 0.5) / 14);
    const x = sw.x + Math.cos(a) * sw.rx * 0.75 * r, z = sw.z + Math.sin(a) * sw.rz * 0.75 * r;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: fogTex, transparent: true, depthWrite: false, opacity: 0.55 }));
    m.position.set(x, heightAt(map, x, z) + 2.5 + (k % 3), z); m.renderOrder = 2; root.add(m);
  }
  return mat;
}

// Shader wody low-poly: powierzchnia podzielona na trójkąty (5 m), każdy ma własne, falujące
// nachylenie – słońce odbija się w "fasetkach", a kolor lekko zmienia się z kątem patrzenia.
// Kołysanie na wietrze (korony drzew, zboże): przesunięcie wierzchołków rośnie z wysokością,
// faza zależy od pozycji instancji – każda roślina buja się trochę inaczej. Jeden wspólny zegar.
export const SWAY_TIME = { value: 0 };
function swayShader(mat, amp, lod = null) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSway = SWAY_TIME;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uSway;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
  vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
#else
  vec3 ip = vec3(0.0);
#endif
  float sw = sin(uSway * 1.6 + ip.x * 0.21 + ip.z * 0.17) + 0.45 * sin(uSway * 2.9 + ip.x * 0.5 - ip.z * 0.3);
  float hh = max(0.0, transformed.y);
  transformed.x += sw * ${amp.toFixed(4)} * hh;
  transformed.z += sw * ${(amp * 0.6).toFixed(4)} * hh;`);
    injectLod(sh, lod);
  };
  mat.customProgramCacheKey = () => 'sway' + amp + (lod || '');
  return mat;
}

function waterShader(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.time = { value: 0 };
    mat.userData.sh = sh;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWPos; uniform float time;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      {
        vec2 q = vWPos.xz / 5.0; vec2 cell = floor(q); vec2 f = fract(q);
        float tri = step(f.x, f.y); // dwa trójkąty w komórce
        float r1 = h21(cell + tri * 17.0), r2 = h21(cell + 9.1 + tri * 5.0);
        float a = r1 * 6.2831 + time * (0.6 + r2 * 0.8);
        vec3 tilt = vec3(cos(a), 0.0, sin(a)) * (0.10 + 0.08 * r2);
        normal = normalize(normal + (viewMatrix * vec4(tilt, 0.0)).xyz);
      }`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
      { float fr = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 3.0);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.80, 0.92, 1.0), fr * 0.45);
        gl_FragColor.a = mix(gl_FragColor.a, 0.95, fr); }`);
  };
}

// ------------------------------------------------------------------ mosty
// Wysokość pomostu mostu w punkcie (null = nie na moście).
function deckAt(map, x, z) {
  let best = null;
  for (const b of map.bridges) {
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
    const vx = b.bx - b.ax, vz = b.bz - b.az, t = ((x - b.ax) * vx + (z - b.az) * vz) / (b.len * b.len);
    if (t < 0 || t > 1) continue;
    if (Math.hypot(x - (b.ax + vx * t), z - (b.az + vz * t)) > b.w / 2) continue;
    const y = b.y0 + (b.y1 - b.y0) * t; if (best === null || y > best) best = y;
  }
  return best;
}
// v10: mosty budowane wzdłuż tej samej zaokrąglonej ścieżki co asfalt – jeden ciągły pomost na
// całe przejście (także na zakrętach), bez zachodzących na siebie barier i skrzynek pod wodę.
// `runs` = listy punktów {x, z, nx, nz, y, s} z buildRoads.
function buildBridges(root, map, runs) {
  const deck = new Geo(), g = new THREE.Group();
  const concrete = new THREE.Color(0x8d8d86), side = new THREE.Color(0x77736b), rail = new THREE.Color(0xb8b2a6);
  const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
  for (const run of runs) {
    if (run.length < 2) continue;
    const half = run.half, E = half + 2.3, T = 0.9;
    for (let i = 0; i < run.length - 1; i++) {
      const A = run[i], B = run[i + 1];
      const at = (P, o, dy) => [P.x + P.nx * o, P.y + dy, P.z + P.nz * o];
      // płyta pomostu (górna powierzchnia tuż pod poboczem), boki i spód
      deck.quad(at(A, -E, 0.02), at(A, E, 0.02), at(B, E, 0.02), at(B, -E, 0.02), [0, 1, 0], uvs, concrete);
      for (const sx of [-1, 1]) {
        const n = [A.nx * sx, 0, A.nz * sx];
        const q = [at(A, sx * E, -T), at(B, sx * E, -T), at(B, sx * E, 0.02), at(A, sx * E, 0.02)];
        if (sx < 0) deck.quad(q[1], q[0], q[3], q[2], n, uvs, side); else deck.quad(...q, n, uvs, side);
        // bariera: 0.35 m grubości, 1 m wysokości, na krawędzi pomostu
        const o0 = sx * (E - 0.35), o1 = sx * E, yb = 0.02, yt = 1.05;
        const inner = [at(A, o0, yb), at(B, o0, yb), at(B, o0, yt), at(A, o0, yt)];
        if (sx > 0) deck.quad(inner[1], inner[0], inner[3], inner[2], [-n[0], 0, -n[2]], uvs, rail); else deck.quad(...inner, [-n[0], 0, -n[2]], uvs, rail);
        const outer = [at(A, o1, yb + 0.02), at(B, o1, yb + 0.02), at(B, o1, yt), at(A, o1, yt)];
        if (sx < 0) deck.quad(outer[1], outer[0], outer[3], outer[2], n, uvs, rail); else deck.quad(...outer, n, uvs, rail);
        const top = sx > 0 ? [at(A, o0, yt), at(A, o1, yt), at(B, o1, yt), at(B, o0, yt)] : [at(A, o1, yt), at(A, o0, yt), at(B, o0, yt), at(B, o1, yt)];
        deck.quad(...top, [0, 1, 0], uvs, rail);
      }
      deck.quad(at(B, -E, -T), at(B, E, -T), at(A, E, -T), at(A, -E, -T), [0, -1, 0], uvs, side);
    }
    // czoła pomostu na obu końcach
    for (const [P, dir] of [[run[0], -1], [run[run.length - 1], 1]]) {
      const a = [P.x - P.nx * E, P.y - T, P.z - P.nz * E], b = [P.x + P.nx * E, P.y - T, P.z + P.nz * E];
      const n = [P.nz * dir, 0, -P.nx * dir];
      const q = [a, b, [b[0], P.y + 0.02, b[2]], [a[0], P.y + 0.02, a[2]]];
      if (dir > 0) deck.quad(q[1], q[0], q[3], q[2], n, uvs, side); else deck.quad(...q, n, uvs, side);
    }
    // filary co ~22 m (tylko tam, gdzie pod mostem jest głębiej niż 1.5 m)
    const len = run[run.length - 1].s - run[0].s, nP = Math.max(1, Math.floor(len / 22));
    for (let k = 1; k <= nP; k++) {
      const s0 = run[0].s + len * k / (nP + 1);
      let i = 0; while (i < run.length - 2 && run[i + 1].s < s0) i++;
      const P = run[i];
      for (const sx of [-1, 1]) {
        const px = P.x + P.nx * sx * (half - 1), pz = P.z + P.nz * sx * (half - 1);
        const bottom = Math.min(terrainAt(map, px, pz), -3) - 1, h = P.y - T - bottom;
        if (P.y - terrainAt(map, px, pz) < 2.5) continue;
        g.add(cyl(0.7, 0.9, h, 0x9a958c, px, bottom + h / 2, pz, 10));
      }
    }
  }
  if (!deck.empty) { const mesh = new THREE.Mesh(deck.build(), lam({ side: THREE.DoubleSide })); mesh.castShadow = mesh.receiveShadow = true; root.add(mesh); }
  if (g.children.length) root.add(bake(g));
}

// ------------------------------------------------------------------ drogi, ulice, chodniki
const ROAD_W = 12;
const segDist = (x, z, a, b) => { const vx = b[0] - a[0], vz = b[1] - a[1], l2 = vx * vx + vz * vz || 1; const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / l2)); return Math.hypot(x - a[0] - vx * t, z - a[1] - vz * t); };
// Łamana -> gęsta ścieżka z zaokrąglonymi narożnikami (krzywa Béziera w każdym wierzchołku).
// Zwraca punkty {x, z, s (droga od początku), nx, nz (normalna w prawo)} co ok. `step` m.
export function filletPath(pts, radius, step) {
  const raw = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, az] = pts[i - 1], [px, pz] = pts[i], [bx, bz] = pts[i + 1];
    const l1 = Math.hypot(px - ax, pz - az), l2 = Math.hypot(bx - px, bz - pz);
    const d1 = [(px - ax) / l1, (pz - az) / l1], d2 = [(bx - px) / l2, (bz - pz) / l2];
    const th = Math.acos(Math.max(-1, Math.min(1, d1[0] * d2[0] + d1[1] * d2[1])));
    if (th < 0.03) { raw.push(pts[i]); continue; }
    const c = Math.min(radius * Math.tan(th / 2), l1 * 0.45, l2 * 0.45);
    const A = [px - d1[0] * c, pz - d1[1] * c], B = [px + d2[0] * c, pz + d2[1] * c];
    const n = Math.max(3, Math.ceil(th * 10));
    for (let k = 0; k <= n; k++) {
      const t = k / n, u = 1 - t;
      raw.push([u * u * A[0] + 2 * u * t * px + t * t * B[0], u * u * A[1] + 2 * u * t * pz + t * t * B[1]]);
    }
  }
  raw.push(pts[pts.length - 1]);
  // zagęszczenie odcinków prostych
  const out = [];
  for (let i = 0; i < raw.length - 1; i++) {
    const [ax, az] = raw[i], [bx, bz] = raw[i + 1], len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k < n; k++) out.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
  }
  out.push(raw[raw.length - 1]);
  const res = []; let s = 0;
  for (let i = 0; i < out.length; i++) {
    if (i > 0) { const dd = Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]); if (dd < 0.05) continue; s += dd; }
    const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)];
    const tx = b[0] - a[0], tz = b[1] - a[1], tl = Math.hypot(tx, tz) || 1;
    res.push({ x: out[i][0], z: out[i][1], s, nx: -tz / tl, nz: tx / tl });
  }
  return res;
}
// ------------------------------------------------------------------ sieć dróg: skrzyżowania (v10)
// 1) koniec drogi leżący na innej drodze (np. wjazd do bazy) dostaje wspólny wierzchołek,
// 2) drogi są dzielone w każdym skrzyżowaniu na osobne odcinki,
// 3) każde skrzyżowanie ma ramiona (kierunki dróg); krawędzie sąsiednich ramion łączy łuk,
//    a odcinki dróg są ucinane dokładnie tam, gdzie zaczyna się łata – bez nakładek i schodków.
export function roadNetwork(lines) {
  const key = (x, z) => `${Math.round(x * 2) / 2}:${Math.round(z * 2) / 2}`;
  // 1) T-skrzyżowania i drobne niedopasowania końców
  for (const l of lines) for (const ei of [0, l.pts.length - 1]) {
    const [x, z] = l.pts[ei];
    let done = false;
    for (const o of lines) {
      if (o === l || done) continue;
      for (let i = 0; i < o.pts.length && !done; i++) if (Math.hypot(o.pts[i][0] - x, o.pts[i][1] - z) < 2.5) { l.pts[ei] = [...o.pts[i]]; done = true; }
      for (let i = 1; i < o.pts.length && !done; i++) {
        const a = o.pts[i - 1], b = o.pts[i], vx = b[0] - a[0], vz = b[1] - a[1], l2 = vx * vx + vz * vz;
        const t = ((x - a[0]) * vx + (z - a[1]) * vz) / l2;
        if (t <= 0 || t >= 1) continue;
        const px = a[0] + vx * t, pz = a[1] + vz * t;
        if (Math.hypot(x - px, z - pz) < o.w / 2 + 1.5) { o.pts.splice(i, 0, [px, pz]); l.pts[ei] = [px, pz]; done = true; }
      }
    }
  }
  // 2) ramiona w każdym węźle
  const nodes = new Map();
  const node = (x, z) => { const k = key(x, z); if (!nodes.has(k)) nodes.set(k, { x, z, arms: [], lines: new Set() }); return nodes.get(k); };
  lines.forEach((l, li) => l.pts.forEach(([x, z], i) => {
    const n = node(x, z); n.lines.add(li);
    for (const o of [i - 1, i + 1]) if (o >= 0 && o < l.pts.length) {
      const [ox, oz] = l.pts[o], len = Math.hypot(ox - x, oz - z);
      if (len > 0.1) n.arms.push({ dx: (ox - x) / len, dz: (oz - z) / len, h: l.w / 2, len, li, i, o });
    }
  }));
  const isJ = (n) => n.arms.length >= 3 || (n.lines.size >= 2 && n.arms.length >= 2);
  const junctions = [];
  for (const n of nodes.values()) {
    if (!isJ(n)) continue;
    const arms = n.arms.sort((a, b) => Math.atan2(a.dz, a.dx) - Math.atan2(b.dz, b.dx));
    const m = arms.length, H = Math.max(...arms.map((a) => a.h));
    for (const a of arms) a.T = H * 0.7;
    const gap = (a, b) => { let th = Math.atan2(b.dz, b.dx) - Math.atan2(a.dz, a.dx); while (th <= 0) th += Math.PI * 2; return th; };
    for (let k = 0; k < m; k++) {
      const a = arms[k], b = arms[(k + 1) % m], th = gap(a, b);
      if (th < Math.PI - 0.05) { const t = Math.max(a.h, b.h) / Math.tan(th / 2) + 2; a.T = Math.max(a.T, t); b.T = Math.max(b.T, t); }
    }
    for (const a of arms) a.T = Math.min(a.T, a.len * 0.45, H * 8);
    // obrys: prawy i lewy róg każdego ramienia + łuk do następnego ramienia
    const ring = [], arcs = [];
    const P = (a, side) => [n.x + a.dx * a.T - a.dz * a.h * side, n.z + a.dz * a.T + a.dx * a.h * side]; // side +1 = w stronę następnego (CCW)
    for (let k = 0; k < m; k++) {
      const a = arms[k], b = arms[(k + 1) % m];
      const A = P(a, 1), B = P(b, -1);
      ring.push(P(a, -1), A);
      // punkt kontrolny łuku: przecięcie krawędzi obu ramion. Dla kąta < 180° – zaokrąglony łuk
      // (wewnętrzny narożnik), dla kąta > 180° – ostry zewnętrzny narożnik (bez wcięcia w asfalcie)
      const den = a.dx * b.dz - a.dz * b.dx, th = gap(a, b);
      let I = null;
      if (Math.abs(den) > 0.05 && Math.abs(th - Math.PI) > 0.05) {
        const s = ((B[0] - A[0]) * b.dz - (B[1] - A[1]) * b.dx) / den;
        I = [A[0] + a.dx * s, A[1] + a.dz * s];
        if (Math.hypot(I[0] - n.x, I[1] - n.z) > H * (th < Math.PI ? 6 : 3)) I = null;
      }
      const C = I || [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
      const raw = [];
      if (th > Math.PI) { raw.push(A); if (I) raw.push(I); raw.push(B); }
      else for (let q = 0; q <= 6; q++) {
        const t = q / 6, u = 1 - t;
        raw.push([u * u * A[0] + 2 * u * t * C[0] + t * t * B[0], u * u * A[1] + 2 * u * t * C[1] + t * t * B[1]]);
      }
      const arc = [];
      for (let q = 0; q < raw.length; q++) {
        const [x, z] = raw[q], pa = raw[Math.max(0, q - 1)], pb = raw[Math.min(raw.length - 1, q + 1)];
        // normalna na zewnątrz łuku (od środka skrzyżowania)
        const tx = pb[0] - pa[0], tz = pb[1] - pa[1], tl = Math.hypot(tx, tz) || 1;
        let nx = tz / tl, nz = -tx / tl;
        if ((x - n.x) * nx + (z - n.z) * nz < 0) { nx = -nx; nz = -nz; }
        if (q > 0 && q < raw.length - 1) ring.push([x, z]);
        arc.push([x, z, nx, nz]);
      }
      arcs.push(arc);
    }
    junctions.push({ x: n.x, z: n.z, ring, arcs, arms });
  }
  // 3) podział dróg w węzłach-skrzyżowaniach i ucięcie końców
  const armAt = (x, z, li, i, o) => { const n = nodes.get(key(x, z)); return n && isJ(n) ? n.arms.find((a) => a.li === li && a.i === i && a.o === o) : null; };
  const pieces = [];
  lines.forEach((l, li) => {
    let startI = 0;
    for (let i = 1; i < l.pts.length; i++) {
      const n = nodes.get(key(...l.pts[i]));
      if (i === l.pts.length - 1 || (n && isJ(n))) {
        const pts = l.pts.slice(startI, i + 1);
        if (pts.length >= 2) {
          const a0 = armAt(...l.pts[startI], li, startI, startI + 1), a1 = armAt(...l.pts[i], li, i, i - 1);
          pieces.push({ ...l, pts, trimA: a0 ? a0.T : 0, trimB: a1 ? a1.T : 0 });
        }
        startI = i;
      }
    }
  });
  return { pieces, junctions };
}
function buildRoads(root, map, hAt) {
  const hw = new Geo(), shoulder = new Geo(), streets = new Geo(), paving = new Geo(), lawn = new Geo(), curb = new Geo();
  const inTown = (x, z, m = 0) => map.towns.some((t) => x > t.minX - m && x < t.maxX + m && z > t.minZ - m && z < t.maxZ + m);
  const inBaseRect = (x, z) => map.allBases.some((b) => Math.abs(x - b.x) < b.halfW && Math.abs(z - b.z) < b.halfD);
  const shoulderCol = new THREE.Color(0x9a8f7a);
  // Szosy: każda łamana z układu to JEDNA ciągła wstęga (zaokrąglone zakręty, ciągłe UV),
  // a skrzyżowania przykrywa osobna łata asfaltu – bez szczelin i migotania na łączeniach.
  const lines = map.roadLines.map((rl) => ({ pts: rl.pts.map((p) => [...p]), w: ROAD_W, hwy: true }));
  for (const r of map.roads) if (r.kind === 'base') lines.push({ pts: [[r.ax, r.az], [r.bx, r.bz]], w: r.w, hwy: false });
  const { pieces, junctions } = roadNetwork(lines);
  const bridgeRuns = [];
  for (const l of pieces) {
    const half = l.w / 2, path = filletPath(l.pts, Math.max(16, l.w * 1.4), 4);
    // końce wchodzące w skrzyżowanie są ucięte tam, gdzie zaczyna się łata skrzyżowania
    const trimA = l.trimA || 0, trimB = l.trimB || 0, total = path[path.length - 1].s;
    const lo = trimA, hi = total - trimB;
    if (hi - lo < 0.5) continue;
    // punkty ścieżki w [lo, hi] plus dokładne punkty cięcia na obu końcach
    const lerpP = (A, B, s0) => { const f = (s0 - A.s) / (B.s - A.s || 1); return { s: s0, x: A.x + (B.x - A.x) * f, z: A.z + (B.z - A.z) * f, nx: A.nx + (B.nx - A.nx) * f, nz: A.nz + (B.nz - A.nz) * f }; };
    const cutPath = [];
    for (let i = 0; i < path.length; i++) {
      const A = path[i], B = path[i + 1];
      if (A.s >= lo && A.s <= hi) cutPath.push(A);
      if (B && A.s < lo && B.s > lo) cutPath.push(lerpP(A, B, lo));
      if (B && A.s < hi && B.s > hi) cutPath.push(lerpP(A, B, hi));
    }
    let prev = null, run = null;
    for (const P of cutPath) {
      const cx = P.x, cz = P.z;
      const skip = l.hwy && (inTown(cx, cz, -2) || inBaseRect(cx, cz));
      if (skip) { prev = null; continue; }
      const nx = P.nx, nz = P.nz;
      // na moście cały przekrój drogi leży płasko na pomoście (wcześniej krawędzie poza
      // prostokątem przęsła spadały do wody i asfalt znikał pod betonem)
      const dy = l.hwy ? deckAt(map, cx, cz) : null;
      if (dy !== null) { if (!run) { run = []; run.half = half + 1.8; bridgeRuns.push(run); } run.push({ x: cx, z: cz, nx, nz, y: dy, s: P.s }); } else run = null;
      const hA = dy !== null ? () => dy : hAt;
      const L = [cx - nx * half, cz - nz * half], Rr = [cx + nx * half, cz + nz * half];
      const SL = [cx - nx * (half + 1.8), cz - nz * (half + 1.8)], SR = [cx + nx * (half + 1.8), cz + nz * (half + 1.8)];
      const cur = {
        d: P.s, L: [L[0], hA(...L) + 0.12, L[1]], R: [Rr[0], hA(...Rr) + 0.12, Rr[1]],
        SL: [SL[0], hA(...SL) + 0.06, SL[1]], SR: [SR[0], hA(...SR) + 0.06, SR[1]],
      };
      if (prev) {
        const v0 = prev.d / 12, v1 = cur.d / 12;
        hw.quad(prev.L, prev.R, cur.R, cur.L, [0, 1, 0], [[0, v0], [1, v0], [1, v1], [0, v1]], WHITE);
        shoulder.quad(prev.SL, prev.L, cur.L, cur.SL, [0, 1, 0], [[0, v0], [0.3, v0], [0.3, v1], [0, v1]], shoulderCol);
        shoulder.quad(prev.R, prev.SR, cur.SR, cur.R, [0, 1, 0], [[0, v0], [0.3, v0], [0.3, v1], [0, v1]], shoulderCol);
      }
      prev = cur;
    }
  }
  // łaty skrzyżowań: wielokąt z krawędziami dróg połączonymi łukami (jak prawdziwe skrzyżowanie),
  // gładki asfalt bez pasów, odrobinę wyżej niż wstęgi; pobocze wokół łuków
  const junc = new Geo();
  for (const j of junctions) {
    if (inTown(j.x, j.z, -2) || j.ring.length < 3) continue;
    const cy = hAt(j.x, j.z) + 0.17, ruv = [0.27, 0.3];
    const ring = j.ring.map(([x, z]) => [x, hAt(x, z) + 0.17, z]);
    // triangulacja wielokąta (earcut) – działa też dla obrysów, które nie są gwiaździste względem środka
    let tris = [];
    try { tris = THREE.ShapeUtils.triangulateShape(j.ring.map(([x, z]) => new THREE.Vector2(x, z)), []); } catch { tris = []; }
    if (!tris.length) for (let k = 0; k < ring.length; k++) junc.tri([j.x, cy, j.z], ring[(k + 1) % ring.length], ring[k], [0, 1, 0], [ruv, ruv, ruv], WHITE);
    // każdy trójkąt dzielony na 16 mniejszych, żeby łata leżała na zboczu (teren nie przebija asfaltu)
    const sub = (a, b, c, d) => {
      if (d === 0) { junc.tri(...[a, b, c].map(([x, z]) => [x, hAt(x, z) + 0.17, z]), [0, 1, 0], [ruv, ruv, ruv], WHITE); return; }
      const m = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], ab = m(a, b), bc = m(b, c), ca = m(c, a);
      sub(a, ab, ca, d - 1); sub(ab, b, bc, d - 1); sub(ca, bc, c, d - 1); sub(ab, bc, ca, d - 1);
    };
    for (const [a, b, c] of tris) sub(j.ring[a], j.ring[b], j.ring[c], 2);
    // pobocze wzdłuż łuków między ramionami
    for (const arc of j.arcs) for (let k = 0; k < arc.length - 1; k++) {
      const [ax, az, anx, anz] = arc[k], [bx, bz, bnx, bnz] = arc[k + 1];
      const A = [ax, hAt(ax, az) + 0.12, az], B = [bx, hAt(bx, bz) + 0.12, bz];
      const A2 = [ax + anx * 1.8, 0, az + anz * 1.8], B2 = [bx + bnx * 1.8, 0, bz + bnz * 1.8];
      A2[1] = hAt(A2[0], A2[2]) + 0.06; B2[1] = hAt(B2[0], B2[2]) + 0.06;
      shoulder.quad(A, A2, B2, B, [0, 1, 0], [[0.3, 0], [0, 0], [0, 1], [0.3, 1]], shoulderCol);
    }
  }
  // Miasta: asfalt pod całą dzielnicą (ulice to przerwy między kwartałami), kwartały z krawężnikiem.
  const streetCol = new THREE.Color(0xd0d0d0);
  for (const t of map.towns) {
    for (const d of t.districts) {
      const m = 6, y = t.plateau + 0.04;
      const x0 = d.cx - d.hw - m, x1 = d.cx + d.hw + m, z0 = d.cz - d.hd - m, z1 = d.cz + d.hd + m;
      streets.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [[x0 / 9, z1 / 9], [x1 / 9, z1 / 9], [x1 / 9, z0 / 9], [x0 / 9, z0 / 9]], streetCol);
    }
  }
  const highways = map.roads.filter((r) => r.kind === 'highway');
  const crossesHighway = (s) => highways.some((r) => {
    for (let k = 0; k <= 40; k++) {
      const x = r.ax + (r.bx - r.ax) * k / 40, z = r.az + (r.bz - r.az) * k / 40;
      if (x > s.x0 - r.w / 2 && x < s.x1 + r.w / 2 && z > s.z0 - r.w / 2 && z < s.z1 + r.w / 2) return true;
    }
    return false;
  });
  const districtOf = (x, z) => { for (const t of map.towns) for (const d of t.districts) if (Math.abs(x - d.cx) <= d.hw && Math.abs(z - d.cz) <= d.hd) return d.type; return 'downtown'; };
  const pave = new THREE.Color(0xffffff), curbCol = new THREE.Color(0xb8b5ae);
  const grass = new THREE.Color().setRGB(0.5, 0.74, 0.33, THREE.SRGBColorSpace), concrete = new THREE.Color(0xb4b2ac);
  for (const s of map.sidewalks) {
    if (crossesHighway(s)) continue;
    const y = s.y + 0.16, yb = s.y + 0.03;
    const { x0, x1, z0, z1 } = s;
    const uvq = (a0, a1, b0, b1, sc = 3) => [[a0 / sc, b1 / sc], [a1 / sc, b1 / sc], [a1 / sc, b0 / sc], [a0 / sc, b0 / sc]];
    paving.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], uvq(x0, x1, z0, z1), pave);
    // krawężnik
    curb.wall(x0, z1, x1, z1, yb, y, curbCol); curb.wall(x1, z1, x1, z0, yb, y, curbCol);
    curb.wall(x1, z0, x0, z0, yb, y, curbCol); curb.wall(x0, z0, x0, z1, yb, y, curbCol);
    const type = districtOf((x0 + x1) / 2, (z0 + z1) / 2);
    const m = 3.2;
    if (type !== 'downtown') {
      const a0 = x0 + m, a1 = x1 - m, b0 = z0 + m, b1 = z1 - m, yy = y + 0.02;
      (type === 'industrial' ? paving : lawn).quad([a0, yy, b1], [a1, yy, b1], [a1, yy, b0], [a0, yy, b0], [0, 1, 0], uvq(a0, a1, b0, b1, type === 'industrial' ? 6 : 7), type === 'industrial' ? concrete : grass);
    }
  }
  // utwardzone place (Orlen, Rotex)
  for (const f of map.flats) {
    if (!f.paved) continue;
    const x0 = f.x - f.hw, x1 = f.x + f.hw, z0 = f.z - f.hd, z1 = f.z + f.hd, y = f.y + 0.06;
    streets.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [[x0 / 9, z1 / 9], [x1 / 9, z1 / 9], [x1 / 9, z0 / 9], [x0 / 9, z0 / 9]], streetCol);
  }
  const add = (g, m) => { if (g.empty) return; const mesh = new THREE.Mesh(g.build(), m); mesh.receiveShadow = true; root.add(mesh); };
  const polyOff = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 };
  add(hw, lam({ map: TX.highwayTexture(), ...polyOff, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  add(junc, lam({ map: TX.highwayTexture(), side: THREE.DoubleSide, ...polyOff, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }));
  add(shoulder, lam({ map: TX.pavingTexture(), ...polyOff }));
  add(streets, lam({ map: TX.asphaltTexture() }));
  add(paving, lam({ map: TX.pavingTexture() }));
  add(lawn, lam({ map: TX.groundDetailTexture() }));
  add(curb, lam({ color: 0xffffff }));
  return bridgeRuns;
}

// ------------------------------------------------------------------ budynki
const ROOF_COLORS = { // płaskie, nasycone kolory dachów jak w modelach low-poly
  brick: [0xc0473a, 0x9f3a30, 0x6b7280], plaster: [0xf2b134, 0xe0663d, 0x4fa36b, 0xd9534f, 0x5b8fd1], wood: [0x8d5a3b, 0x4fa36b, 0xb8652a],
  stone: [0x64748b, 0x4b5563, 0x7c8a9a], adobe: [0xd97b4a], office: [0x6b7280], industrial: [0x9ca3af],
};
const TRIMS = [0xffffff, 0xd94b3d, 0x374151, 0xc8a26b, 0x2f8f83, 0xe7c35a, 0xf3f4f6, 0x1e3a8a];
const PLINTH = new THREE.Color(0x8f969e), ROOF_TOP = new THREE.Color(0xb4bac1), PROP_GREY = new THREE.Color(0xd1d5db), DARK = new THREE.Color(0x2f3237);
function facadeStyle(b) {
  if (b.kind === 'wall') return 'wall';
  if (b.kind === 'hall' || b.kind === 'garage' || b.style === 'industrial') return 'industrial';
  if (b.kind === 'barn') return 'wood';
  return b.style || 'plaster';
}
// stałe "losowe" cechy budynku z jego id (każdy klient widzi to samo)
const hb = (id, k) => { let h = Math.imul((id + 1) * 374761393 ^ (k + 7) * 668265263, 0x5bd1e995) >>> 0; h ^= h >>> 15; h = Math.imul(h, 0x27d4eb2d) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; };

// prostopadłościan do Geo (bez spodu)
function gbox(geo, x0, x1, y0, y1, z0, z1, col, bottom = false) {
  const t = { w: 1e9, h: 1e9 };
  geo.wall(x0, z1, x1, z1, y0, y1, col, { tile: t }); geo.wall(x1, z1, x1, z0, y0, y1, col, { tile: t });
  geo.wall(x1, z0, x0, z0, y0, y1, col, { tile: t }); geo.wall(x0, z0, x0, z1, y0, y1, col, { tile: t });
  const z = [[0, 0], [0, 0], [0, 0], [0, 0]];
  geo.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], z, col);
  if (bottom) geo.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], z, col);
}
const cbox = (geo, cx, cy, cz, w, h, d, col, bottom) => gbox(geo, cx - w / 2, cx + w / 2, cy, cy + h, cz - d / 2, cz + d / 2, col, bottom);

function buildBuildings(root, map) {
  const walls = new Map(); // "styl:wariant" -> Geo (ściany + nakładka okien)
  const roofTile = new Geo(), roofFlat = new Geo(), doors = new Geo(), fronts = { pawn: new Geo(), shop: new Geo() };
  const gables = new Geo(), plinth = new Geo(), deco = new Geo();
  const g = (key) => { if (!walls.has(key)) walls.set(key, new Geo()); return walls.get(key); };
  const col = new THREE.Color(), rc = new THREE.Color(), tc = new THREE.Color();
  const enterables = [];
  for (const b of map.buildings) {
    if (b.enter) { enterables.push(buildEnterable(root, map, b)); continue; }
    const style = facadeStyle(b);
    col.setHex(b.color);
    const lighten = style === 'office' ? 0.35 : style === 'brick' ? 0.08 : style === 'industrial' ? 0.3 : 0.2;
    col.lerp(WHITE, lighten);
    const house = b.kind === 'house' || b.kind === 'farmhouse';
    const variant = style === 'office' ? Math.floor(hb(b.id, 1) * 3) : house && style !== 'industrial' ? Math.floor(hb(b.id, 1) * 4) : 0;
    const balconies = house && b.facing && b.roof !== 'gable' && b.h >= 6.4 && (style === 'plaster' || style === 'brick') && hb(b.id, 4) < 0.45;
    const W = g(`${style}:${balconies ? 2 : variant}`);
    tc.setHex(TRIMS[Math.floor(hb(b.id, 2) * TRIMS.length)]);
    const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2;
    const yb = b.y0 - (b.townId == null ? 1.5 : 0.05), yt = b.y0 + b.h;
    const flat = b.roof !== 'gable';
    const para = flat && b.kind !== 'wall' ? 0.6 : 0;
    W.wall(x0, z1, x1, z1, yb, yt + para, col, { vBase: b.y0 });
    W.wall(x1, z1, x1, z0, yb, yt + para, col, { vBase: b.y0, u0: 1.3 });
    W.wall(x1, z0, x0, z0, yb, yt + para, col, { vBase: b.y0, u0: 2.1 });
    W.wall(x0, z0, x0, z1, yb, yt + para, col, { vBase: b.y0, u0: 0.7 });
    if (b.kind !== 'wall' && b.kind !== 'hall') { // szary cokół jak w modelu domku
      const o = 0.06, yp = b.y0 + 0.55;
      plinth.wall(x0 - o, z1 + o, x1 + o, z1 + o, yb, yp, PLINTH); plinth.wall(x1 + o, z1 + o, x1 + o, z0 - o, yb, yp, PLINTH);
      plinth.wall(x1 + o, z0 - o, x0 - o, z0 - o, yb, yp, PLINTH); plinth.wall(x0 - o, z0 - o, x0 - o, z1 + o, yb, yp, PLINTH);
    }
    const rcols = ROOF_COLORS[style] || ROOF_COLORS.plaster;
    rc.setHex(b.roofColor ?? rcols[b.id % rcols.length]);
    if (flat) {
      const uv = [[x0 / 6, z1 / 6], [x1 / 6, z1 / 6], [x1 / 6, z0 / 6], [x0 / 6, z0 / 6]];
      roofFlat.quad([x0, yt, z1], [x1, yt, z1], [x1, yt, z0], [x0, yt, z0], [0, 1, 0], uv, ROOF_TOP);
      if (para) parapet(roofFlat, x0, x1, z0, z1, yt, para);
      if (b.kind === 'tower') { // v19: wieżowiec z lądowiskiem – gzyms i pionowe pilastry, dach pusty (lądowisko: prop roofPad)
        const o = 0.3, yc = yt + para;
        gbox(deco, x0 - o, x1 + o, yc - 0.6, yc, z0 - o, z1 + o, tc);
        for (let y = b.y0 + 16; y < yt - 4; y += 16) gbox(deco, x0 - 0.12, x1 + 0.12, y - 0.25, y + 0.25, z0 - 0.12, z1 + 0.12, tc);
        for (const [px, pz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) gbox(deco, px - 0.6, px + 0.6, b.y0, yt, pz - 0.6, pz + 0.6, tc);
      } else if (b.kind !== 'wall') {
        // gzyms w kolorze akcentu (jak czerwone obramowania w modelu biurowca)
        const o = 0.22, yc = yt + para;
        if (b.kind !== 'hall' || hb(b.id, 3) < 0.5) gbox(deco, x0 - o, x1 + o, yc - 0.45, yc, z0 - o, z1 + o, tc);
        // pasy międzypiętrowe
        if (!house || hb(b.id, 5) < 0.4) if (b.h >= 9 && style !== 'office' && style !== 'industrial' && hb(b.id, 6) < 0.5)
          for (let y = b.y0 + 3.2; y < yt - 1; y += 3.2) gbox(deco, x0 - 0.07, x1 + 0.07, y - 0.09, y + 0.09, z0 - 0.07, z1 + 0.07, tc);
        // nadbudówka (uskok) na wyższych budynkach
        let top = yt + para, sx0 = x0, sx1 = x1, sz0 = z0, sz1 = z1;
        if (b.h >= 12 && b.kind !== 'hall' && hb(b.id, 7) < 0.45) {
          const k = 0.3 + hb(b.id, 8) * 0.12, hh = 3.2 * (1 + Math.floor(hb(b.id, 9) * 2));
          sx0 = x0 + b.w * k; sx1 = x1 - b.w * k; sz0 = z0 + b.d * k; sz1 = z1 - b.d * k;
          W.wall(sx0, sz1, sx1, sz1, yt, yt + hh, col, { vBase: b.y0 }); W.wall(sx1, sz1, sx1, sz0, yt, yt + hh, col, { vBase: b.y0, u0: 1.3 });
          W.wall(sx1, sz0, sx0, sz0, yt, yt + hh, col, { vBase: b.y0, u0: 2.1 }); W.wall(sx0, sz0, sx0, sz1, yt, yt + hh, col, { vBase: b.y0, u0: 0.7 });
          roofFlat.quad([sx0, yt + hh, sz1], [sx1, yt + hh, sz1], [sx1, yt + hh, sz0], [sx0, yt + hh, sz0], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], ROOF_TOP);
          gbox(deco, sx0 - 0.18, sx1 + 0.18, yt + hh - 0.4, yt + hh, sz0 - 0.18, sz1 + 0.18, tc);
          top = yt + hh;
        }
        // sprzęt na dachu: klimatyzatory, zbiornik wody, antena
        const n = 1 + Math.floor(hb(b.id, 10) * 3), cx = (sx0 + sx1) / 2, cz = (sz0 + sz1) / 2, rw = (sx1 - sx0) / 2 - 1.2, rd = (sz1 - sz0) / 2 - 1.2;
        if (rw > 0.8 && rd > 0.8) {
          for (let i = 0; i < n; i++) cbox(deco, cx + (hb(b.id, 11 + i) - 0.5) * 2 * rw, top, cz + (hb(b.id, 15 + i) - 0.5) * 2 * rd, 1.3, 0.9, 1.0, PROP_GREY);
          if (hb(b.id, 19) < 0.3 && b.kind !== 'hall') { const tx = cx - rw * 0.5, tz = cz + rd * 0.4; for (const [a, c] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) cbox(deco, tx + a, top, tz + c, 0.12, 1.4, 0.12, DARK); cbox(deco, tx, top + 1.4, tz, 1.8, 1.8, 1.8, new THREE.Color(0x8b6b4a)); }
          if (b.h >= 18 && hb(b.id, 20) < 0.6) { cbox(deco, cx + rw * 0.4, top, cz - rd * 0.4, 0.18, 6, 0.18, DARK); cbox(deco, cx + rw * 0.4, top + 6, cz - rd * 0.4, 0.4, 0.4, 0.4, new THREE.Color(0xef4444)); }
        }
      }
    } else if (hb(b.id, 21) < 0.4 && Math.abs(b.w - b.d) < Math.min(b.w, b.d) * 0.9) {
      hipRoof(roofTile, b, x0, x1, z0, z1, yt, rc);
    } else {
      // dach dwuspadowy z okapem; kalenica wzdłuż roofAxis
      const o = 0.45, rh = Math.min(b.w, b.d) * 0.35;
      const alongX = b.roofAxis !== 'z';
      if (alongX) {
        const zr = b.z, ry = yt + rh, ax0 = x0 - o, ax1 = x1 + o, az0 = z0 - o, az1 = z1 + o;
        const slope = Math.hypot(b.d / 2 + o, rh + o * rh / (b.d / 2)), sy = yt - o * rh / (b.d / 2);
        const n1 = new THREE.Vector3(0, b.d / 2, rh).normalize(), n2 = new THREE.Vector3(0, b.d / 2, -rh).normalize();
        roofTile.quad([ax0, sy, az1], [ax1, sy, az1], [ax1, ry, zr], [ax0, ry, zr], n1.toArray(), [[ax0 / 3, 0], [ax1 / 3, 0], [ax1 / 3, slope / 3], [ax0 / 3, slope / 3]], rc);
        roofTile.quad([ax1, sy, az0], [ax0, sy, az0], [ax0, ry, zr], [ax1, ry, zr], n2.toArray(), [[ax1 / 3, 0], [ax0 / 3, 0], [ax0 / 3, slope / 3], [ax1 / 3, slope / 3]], rc);
        gables.tri([x1, yt, z1], [x1, yt, z0], [x1, ry, zr], [1, 0, 0], [[0, 0], [0, 0], [0, 0]], col);
        gables.tri([x0, yt, z0], [x0, yt, z1], [x0, ry, zr], [-1, 0, 0], [[0, 0], [0, 0], [0, 0]], col);
      } else {
        const xr = b.x, ry = yt + rh, ax0 = x0 - o, ax1 = x1 + o, az0 = z0 - o, az1 = z1 + o;
        const slope = Math.hypot(b.w / 2 + o, rh + o * rh / (b.w / 2)), sy = yt - o * rh / (b.w / 2);
        const n1 = new THREE.Vector3(rh, b.w / 2, 0).normalize(), n2 = new THREE.Vector3(-rh, b.w / 2, 0).normalize();
        roofTile.quad([ax1, sy, az1], [ax1, sy, az0], [xr, ry, az0], [xr, ry, az1], n1.toArray(), [[az1 / 3, 0], [az0 / 3, 0], [az0 / 3, slope / 3], [az1 / 3, slope / 3]], rc);
        roofTile.quad([ax0, sy, az0], [ax0, sy, az1], [xr, ry, az1], [xr, ry, az0], n2.toArray(), [[az0 / 3, 0], [az1 / 3, 0], [az1 / 3, slope / 3], [az0 / 3, slope / 3]], rc);
        gables.tri([x0, yt, z1], [x1, yt, z1], [xr, ry, z1], [0, 0, 1], [[0, 0], [0, 0], [0, 0]], col);
        gables.tri([x1, yt, z0], [x0, yt, z0], [xr, ry, z0], [0, 0, -1], [[0, 0], [0, 0], [0, 0]], col);
      }
      if (hb(b.id, 22) < 0.5) { // komin
        const cx = b.x + (alongX ? b.w * 0.25 : b.w * 0.18), cz = b.z + (alongX ? b.d * 0.18 : b.d * 0.25);
        cbox(deco, cx, yt, cz, 0.7, rh + 0.9, 0.7, new THREE.Color(0x8a4030));
      }
    }
    // balkony na froncie domów wielorodzinnych
    if (balconies) {
      const [fx, fz] = b.facing;
      const side = fz === 1 ? [x0, z1, 1, 0, 0] : fx === 1 ? [x1, z1, 0, -1, 1.3] : fz === -1 ? [x1, z0, -1, 0, 2.1] : [x0, z0, 0, 1, 0.7];
      const [sx, sz, dx, dz, u0] = side, len = fx ? b.d : b.w, rail = hb(b.id, 23) < 0.5 ? tc : new THREE.Color(0xf3f4f6);
      for (let y = b.y0 + 3.2; y < yt - 1; y += 3.2) for (let i = 0; i < 20; i++) {
        const a = (i + 0.5) * 4 - u0; if (a < 1.4) continue; if (a > len - 1.4) break;
        const px = sx + dx * a + fx * 0.55, pz = sz + dz * a + fz * 0.55;
        const bw = Math.abs(dx) * 2.6 + Math.abs(fx) * 1.1, bd = Math.abs(dz) * 2.6 + Math.abs(fz) * 1.1;
        cbox(deco, px, y - 0.02, pz, bw, 0.16, bd, ROOF_TOP);
        const rx = sx + dx * a + fx * 1.08, rz = sz + dz * a + fz * 1.08;
        cbox(deco, rx, y, rz, Math.abs(dx) * 2.6 + Math.abs(fx) * 0.06, 1.0, Math.abs(dz) * 2.6 + Math.abs(fz) * 0.06, rail);
      }
    }
    // drzwi / witryna od strony ulicy
    if (b.facing && b.kind !== 'wall' && b.kind !== 'hall') {
      const [fx, fz] = b.facing;
      const fw = fx ? b.d : b.w; // szerokość ściany frontowej
      const cx = b.x + fx * (b.w / 2 + 0.04), cz = b.z + fz * (b.d / 2 + 0.04);
      const tx = fz, tz = -fx; // kierunek wzdłuż ściany (tak, by normalna szła na zewnątrz)
      const front = b.kind === 'pawn' ? 'pawn' : ['shop', 'store', 'fuelShop'].includes(b.kind) ? 'shop' : null;
      if (front) {
        const hw = Math.min(fw - 1, b.kind === 'store' ? 14 : 8) / 2;
        fronts[front].quad([cx - tx * hw, b.y0, cz - tz * hw], [cx + tx * hw, b.y0, cz + tz * hw], [cx + tx * hw, b.y0 + 3.3, cz + tz * hw], [cx - tx * hw, b.y0 + 3.3, cz - tz * hw], [fx, 0, fz], [[0, 0], [1, 0], [1, 1], [0, 1]], WHITE);
      } else if (fw > 3) {
        const off = fw > 7 ? fw * 0.22 : 0, hw = 0.6;
        const dx = cx + tx * off, dz = cz + tz * off;
        doors.quad([dx - tx * hw, b.y0, dz - tz * hw], [dx + tx * hw, b.y0, dz + tz * hw], [dx + tx * hw, b.y0 + 2.3, dz + tz * hw], [dx - tx * hw, b.y0 + 2.3, dz - tz * hw], [fx, 0, fz], [[0, 0], [1, 0], [1, 1], [0, 1]], WHITE);
        if (house && hb(b.id, 24) < 0.6) { // daszek nad drzwiami
          const ax = dx + fx * 0.5, az = dz + fz * 0.5;
          cbox(deco, ax, b.y0 + 2.5, az, Math.abs(tx) * 2 + Math.abs(fx) * 1.0, 0.14, Math.abs(tz) * 2 + Math.abs(fz) * 1.0, tc);
        }
      }
    }
  }
  const solid = (geo, m) => { const mesh = new THREE.Mesh(geo, m); mesh.castShadow = mesh.receiveShadow = true; root.add(mesh); return mesh; };
  const overlay = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 };
  for (const [key, geo] of walls) {
    const [style, variant] = key.split(':');
    const built = geo.build();
    solid(built, lam());
    const wt = TX.windowTexture(style, +variant); // okna: ta sama siatka, nakładka z alfą (szyby nie przyjmują koloru ściany)
    if (wt) { const w = new THREE.Mesh(built, new THREE.MeshLambertMaterial({ map: wt, alphaTest: 0.5, ...overlay })); w.receiveShadow = true; root.add(w); }
  }
  for (const geo of [gables, plinth, roofTile, roofFlat, deco]) if (!geo.empty) solid(geo.build(), lam());
  if (!doors.empty) root.add(new THREE.Mesh(doors.build(), lam({ map: TX.doorTexture(), ...overlay })));
  for (const k of ['pawn', 'shop']) if (!fronts[k].empty) root.add(new THREE.Mesh(fronts[k].build(), lam({ map: TX.shopfrontTexture(k), ...overlay })));
  return enterables;
}

function parapet(geo, x0, x1, z0, z1, yt, para) {
  const i = 0.25, pc = new THREE.Color(0x9a9a9a);
  geo.wall(x1 - i, z1 - i, x0 + i, z1 - i, yt, yt + para, pc); geo.wall(x0 + i, z1 - i, x0 + i, z0 + i, yt, yt + para, pc);
  geo.wall(x0 + i, z0 + i, x1 - i, z0 + i, yt, yt + para, pc); geo.wall(x1 - i, z0 + i, x1 - i, z1 - i, yt, yt + para, pc);
  const yp = yt + para, cap = new THREE.Color(0xc9c6bf), u = [[0, 0], [1, 0], [1, 0.1], [0, 0.1]];
  geo.quad([x0, yp, z1], [x1, yp, z1], [x1 - i, yp, z1 - i], [x0 + i, yp, z1 - i], [0, 1, 0], u, cap);
  geo.quad([x1, yp, z0], [x0, yp, z0], [x0 + i, yp, z0 + i], [x1 - i, yp, z0 + i], [0, 1, 0], u, cap);
  geo.quad([x1, yp, z1], [x1, yp, z0], [x1 - i, yp, z0 + i], [x1 - i, yp, z1 - i], [0, 1, 0], u, cap);
  geo.quad([x0, yp, z0], [x0, yp, z1], [x0 + i, yp, z1 - i], [x0 + i, yp, z0 + i], [0, 1, 0], u, cap);
}

// Dach kopertowy (cztery połacie, jak zielony dach-piramida w modelu biurowca).
function hipRoof(geo, b, x0, x1, z0, z1, yt, rc) {
  const o = 0.45, ax0 = x0 - o, ax1 = x1 + o, az0 = z0 - o, az1 = z1 + o;
  const rh = Math.min(b.w, b.d) * 0.42, ry = yt + rh;
  const inset = Math.min(b.w, b.d) / 2 + o;
  const rx0 = Math.min(b.x, ax0 + inset), rx1 = Math.max(b.x, ax1 - inset), rz0 = Math.min(b.z, az0 + inset), rz1 = Math.max(b.z, az1 - inset);
  const sy = yt - 0.2, n = (a, c, d) => { const v1 = new THREE.Vector3().subVectors(new THREE.Vector3(...c), new THREE.Vector3(...a)), v2 = new THREE.Vector3().subVectors(new THREE.Vector3(...d), new THREE.Vector3(...a)); return v1.cross(v2).normalize().toArray(); };
  const z4 = [[0, 0], [0, 0], [0, 0], [0, 0]];
  const A = [ax0, sy, az1], B = [ax1, sy, az1], C = [ax1, sy, az0], D = [ax0, sy, az0];
  const R0 = [rx0, ry, (rz0 + rz1) / 2], R1 = [rx1, ry, (rz0 + rz1) / 2];
  if (b.w >= b.d) {
    geo.quad(A, B, R1, R0, n(A, B, R1), z4, rc); geo.quad(C, D, R0, R1, n(C, D, R0), z4, rc);
    geo.tri(B, C, R1, n(B, C, R1), z4, rc); geo.tri(D, A, R0, n(D, A, R0), z4, rc);
  } else {
    const Q0 = [b.x, ry, rz0], Q1 = [b.x, ry, rz1];
    geo.quad(B, C, Q0, Q1, n(B, C, Q0), z4, rc); geo.quad(D, A, Q1, Q0, n(D, A, Q1), z4, rc);
    geo.tri(A, B, Q1, n(A, B, Q1), z4, rc); geo.tri(C, D, Q0, n(C, D, Q0), z4, rc);
  }
}

// ------------------------------------------------------------------ budynki z wnętrzem
// Ściany z otworami drzwi (z obu stron), podłoga, meble. Część nad sufitem (wyższe piętra
// i dach) jest osobną siatką, którą gra chowa, gdy gracz jest w środku – widać wtedy wnętrze.
function buildEnterable(root, map, b) {
  const T = WALL_T, E = b.enter, y0 = b.y0, yc = y0 + E.ceil, yt = y0 + b.h;
  const style = facadeStyle(b);
  const ext = new THREE.Color(b.color).lerp(WHITE, style === 'office' ? 0.15 : 0.1), inn = new THREE.Color(E.inner), cap = new THREE.Color(0xd6d3cd);
  const shell = new Geo(), win = new Geo(), up = new Geo(), upWin = new Geo(), bars = new Geo(), glass = new Geo();
  const frameC = new THREE.Color(TRIMS[Math.floor(hb(b.id, 2) * TRIMS.length)]);
  const shop = ['pawn', 'shop', 'fuelShop', 'store', 'gunShop', 'carDealer'].includes(b.kind);
  // pionowy prostokąt w płaszczyźnie ściany; n = znak normalnej (na zewnątrz płaszczyzny)
  const vrect = (geo, alongX, a0, a1, plane, ya, yb, n, c, opt) => {
    if (a1 - a0 < 1e-3 || yb - ya < 1e-3) return;
    if (alongX) n > 0 ? geo.wall(a0, plane, a1, plane, ya, yb, c, opt) : geo.wall(a1, plane, a0, plane, ya, yb, c, opt);
    else n > 0 ? geo.wall(plane, a1, plane, a0, ya, yb, c, opt) : geo.wall(plane, a0, plane, a1, ya, yb, c, opt);
  };
  // ścianka prostopadła (ościeże) w punkcie a, między płaszczyznami p0..p1, normalna wzdłuż ściany (n)
  const jamb = (geo, alongX, a, p0, p1, ya, yb, n, c) => {
    if (alongX) n > 0 ? geo.wall(a, p1, a, p0, ya, yb, c) : geo.wall(a, p0, a, p1, ya, yb, c);
    else n > 0 ? geo.wall(p0, a, p1, a, ya, yb, c) : geo.wall(p1, a, p0, a, ya, yb, c);
  };
  const hrect = (geo, alongX, a0, a1, p0, p1, y, up1, c) => {
    const [xa, xb, za, zb] = alongX ? [a0, a1, p0, p1] : [p0, p1, a0, a1];
    const z4 = [[0, 0], [0, 0], [0, 0], [0, 0]];
    if (up1) geo.quad([xa, y, zb], [xb, y, zb], [xb, y, za], [xa, y, za], [0, 1, 0], z4, c);
    else geo.quad([xa, y, za], [xb, y, za], [xb, y, zb], [xa, y, zb], [0, -1, 0], z4, c);
  };
  const pieces = (w) => { const out = []; let a = w.a0; for (const gp of w.gaps) { const g0 = gp.c - gp.w / 2, g1 = gp.c + gp.w / 2; if (g0 > a) out.push([a, g0]); a = Math.max(a, g1); } if (a < w.a1) out.push([a, w.a1]); return out; };
  for (const w of b.walls) {
    if (w.kind === 'bars') { // krata celi
      for (let a = w.a0 + 0.1; a < w.a1; a += 0.24) {
        const [x, z] = w.alongX ? [a, w.fixed] : [w.fixed, a];
        cbox(bars, x, y0, z, 0.06, w.h, 0.06, DARK);
      }
      for (const yy of [0.05, 1.1, w.h - 0.12]) {
        const [xa, xb, za, zb] = w.alongX ? [w.a0, w.a1, w.fixed - 0.06, w.fixed + 0.06] : [w.fixed - 0.06, w.fixed + 0.06, w.a0, w.a1];
        gbox(bars, xa, xb, y0 + yy, y0 + yy + 0.1, za, zb, DARK);
      }
      continue;
    }
    if (w.kind === 'inner') {
      const p0 = w.fixed - T / 2, p1 = w.fixed + T / 2, top = y0 + w.h;
      for (const [a0, a1] of pieces(w)) {
        vrect(shell, w.alongX, a0, a1, p1, y0, top, 1, inn); vrect(shell, w.alongX, a0, a1, p0, y0, top, -1, inn);
        hrect(shell, w.alongX, a0, a1, p0, p1, top, true, cap);
        jamb(shell, w.alongX, a0, p0, p1, y0, top, -1, inn); jamb(shell, w.alongX, a1, p0, p1, y0, top, 1, inn);
      }
      continue;
    }
    // ściana zewnętrzna
    const s = w.alongX ? w.out[1] : w.out[0];
    const pe = w.fixed + s * T / 2, pi = w.fixed - s * T / 2;
    const u0 = (w.alongX ? (s > 0 ? w.a0 : -w.a1) : (s > 0 ? -w.a1 : w.a0));
    const opt = { vBase: y0, u0 };
    const front = w.gaps.length > 0;
    for (const [a0, a1] of pieces(w)) {
      vrect(shell, w.alongX, a0, a1, pe, y0 - 0.3, yc, s, ext, opt);
      if (!(front && shop)) vrect(win, w.alongX, a0, a1, pe, y0 - 0.3, yc, s, ext, opt);
      else if (a1 - a0 > 1.6) vrect(glass, w.alongX, a0 + 0.3, a1 - 0.3, pe + s * 0.02, y0 + 0.7, y0 + 2.7, s, WHITE); // witryna
      vrect(shell, w.alongX, a0, a1, pi, y0, yc, -s, inn);
    }
    hrect(shell, w.alongX, w.a0, w.a1, Math.min(pe, pi), Math.max(pe, pi), yc, true, cap); // wierzch ściany (widoczny po schowaniu dachu)
    for (const gp of w.gaps) {
      const DH = gp.h || DOOR_H, g0 = gp.c - gp.w / 2, g1 = gp.c + gp.w / 2, yd = y0 + DH; // v15: brama garażu wyższa niż drzwi
      vrect(shell, w.alongX, g0, g1, pe, yd, yc, s, ext); vrect(shell, w.alongX, g0, g1, pi, yd, yc, -s, inn);
      jamb(shell, w.alongX, g0, Math.min(pe, pi), Math.max(pe, pi), y0, yd, 1, frameC); jamb(shell, w.alongX, g1, Math.min(pe, pi), Math.max(pe, pi), y0, yd, -1, frameC);
      hrect(shell, w.alongX, g0, g1, Math.min(pe, pi), Math.max(pe, pi), yd, false, frameC);
      // ramka drzwi i szyld/markiza nad wejściem
      const [cx, cz] = w.alongX ? [gp.c, pe + s * 0.06] : [pe + s * 0.06, gp.c];
      const along = (lw, lt) => (w.alongX ? [lw, lt] : [lt, lw]);
      const [fw, fd] = along(gp.w + 0.5, 0.14);
      cbox(shell, cx, yd, cz, fw, 0.22, fd, frameC);
      for (const k of [-1, 1]) { const [px, pz] = w.alongX ? [gp.c + k * (gp.w / 2 + 0.12), cz] : [cx, gp.c + k * (gp.w / 2 + 0.12)]; const [bw, bd] = along(0.22, 0.14); cbox(shell, px, y0, pz, bw, DH, bd, frameC); }
      const [mw, md] = along(gp.w + 2.4, 1.3);
      const [mx, mz] = w.alongX ? [gp.c, pe + s * 0.65] : [pe + s * 0.65, gp.c];
      cbox(shell, mx, yd + 0.45, mz, mw, 0.18, md, frameC);
    }
    // wyższe piętra (chowane razem z dachem)
    if (yt > yc + 0.05) { vrect(up, w.alongX, w.a0, w.a1, pe, yc, yt, s, ext, opt); vrect(upWin, w.alongX, w.a0, w.a1, pe, yc, yt, s, ext, opt); }
  }
  const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2;
  // podłoga (nad chodnikiem)
  shell.quad([x0 + T, y0 + 0.19, z1 - T], [x1 - T, y0 + 0.19, z1 - T], [x1 - T, y0 + 0.19, z0 + T], [x0 + T, y0 + 0.19, z0 + T], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], new THREE.Color(E.floor));
  // sufit (od spodu) + dach z attyką i gzymsem
  up.quad([x0, yc - 0.01, z0], [x1, yc - 0.01, z0], [x1, yc - 0.01, z1], [x0, yc - 0.01, z1], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], inn);
  up.quad([x0, yt, z1], [x1, yt, z1], [x1, yt, z0], [x0, yt, z0], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], ROOF_TOP);
  parapet(up, x0, x1, z0, z1, yt, 0.6);
  up.wall(x0, z1, x1, z1, yt, yt + 0.6, ext); up.wall(x1, z1, x1, z0, yt, yt + 0.6, ext); up.wall(x1, z0, x0, z0, yt, yt + 0.6, ext); up.wall(x0, z0, x0, z1, yt, yt + 0.6, ext);
  if (b.kind === 'tower') { // v20: na dach wieżowca się wchodzi – gzyms tylko wokół krawędzi, dach czysty (lądowisko)
    const o = 0.3, r = 0.5, yc = yt + 0.6;
    gbox(up, x0 - o, x1 + o, yc - 0.6, yc, z1 - r, z1 + o, frameC); gbox(up, x0 - o, x1 + o, yc - 0.6, yc, z0 - o, z0 + r, frameC);
    gbox(up, x0 - o, x0 + r, yc - 0.6, yc, z0 + r, z1 - r, frameC); gbox(up, x1 - r, x1 + o, yc - 0.6, yc, z0 + r, z1 - r, frameC);
    for (let y = b.y0 + 16; y < yt - 4; y += 16) gbox(up, x0 - 0.12, x1 + 0.12, y - 0.25, y + 0.25, z0 - 0.12, z1 + 0.12, frameC); // pasy jak na drugiej wieży
  } else {
    gbox(up, x0 - 0.22, x1 + 0.22, yt + 0.15, yt + 0.6, z0 - 0.22, z1 + 0.22, frameC);
    for (let i = 0; i < 2; i++) cbox(up, b.x + (hb(b.id, 30 + i) - 0.5) * (b.w - 3), yt, b.z + (hb(b.id, 32 + i) - 0.5) * (b.d - 3), 1.3, 0.9, 1.0, PROP_GREY);
  }
  // meble
  const furn = new THREE.Group();
  for (const f of b.furn) addFurniture(furn, f, y0 + 0.19);
  const group = new THREE.Group(), upper = new THREE.Group();
  const mk = (geo, m, parent, cast = true) => { if (geo.empty) return; const mesh = new THREE.Mesh(geo.build(), m); mesh.castShadow = cast; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
  const overlay = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 };
  mk(shell, lam({ side: THREE.DoubleSide }), group);
  const wt = TX.windowTexture(style === 'wall' ? 'plaster' : style, b.kind === 'hq' ? 1 : 0);
  if (wt) { mk(win, new THREE.MeshLambertMaterial({ map: wt, alphaTest: 0.5, ...overlay }), group, false); mk(upWin, new THREE.MeshLambertMaterial({ map: wt, alphaTest: 0.5, ...overlay }), upper, false); }
  mk(glass, new THREE.MeshLambertMaterial({ color: 0x8fd0ee, transparent: true, opacity: 0.45, depthWrite: false, ...overlay }), group, false);
  mk(bars, lam(), group);
  mk(up, lam(), upper);
  const baked = bake(furn); baked.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  group.add(baked, upper);
  root.add(group);
  return { b, upper, minX: x0, maxX: x1, minZ: z0, maxZ: z1, topY: yt };
}

// Proste meble low-poly z brył.
function addFurniture(g, f, y) {
  const add = (m) => (g.add(m), m);
  const lo = (w, h, d, c, dx = 0, dy = 0, dz = 0) => add(box(w, h, d, c, f.x + dx, y + dy + h / 2, f.z + dz));
  const lighter = new THREE.Color(f.color).lerp(WHITE, 0.35).getHex();
  switch (f.kind) {
    case 'counter': lo(f.w, f.h - 0.08, f.d, f.color); lo(f.w + 0.1, 0.08, f.d + 0.1, lighter, 0, f.h - 0.08); lo(0.4, 0.3, 0.35, 0x111827, f.w / 4, f.h); break; // lada + kasa
    case 'shelf': {
      lo(f.w, f.h, f.d, f.color);
      const cols = [0xef4444, 0x3b82f6, 0xf59e0b, 0x10b981, 0xa855f7];
      const long = f.w > f.d, L = long ? f.w : f.d;
      for (let k = 0; k < 3; k++) for (let i = 0; i < Math.floor(L / 0.7); i++) {
        const t = -L / 2 + 0.35 + i * 0.7, c = cols[(i + k * 2) % cols.length];
        lo(long ? 0.45 : f.w + 0.06, 0.3, long ? f.d + 0.06 : 0.45, c, long ? t : 0, 0.35 + k * 0.55, long ? 0 : t);
      }
      break;
    }
    case 'case': lo(f.w, 0.8, f.d, f.color); lo(f.w, f.h - 0.8, f.d, 0x9fd8f0, 0, 0.8); for (let i = 0; i < 4; i++) lo(0.18, 0.12, 0.18, 0xfacc15, 0, 0.82, (f.d > f.w ? (i - 1.5) * f.d / 4.5 : 0)); break;
    case 'desk': lo(f.w, 0.08, f.d, f.color, 0, f.h - 0.08); for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) lo(0.08, f.h - 0.08, 0.08, 0x1f2937, a * (f.w / 2 - 0.1), 0, c * (f.d / 2 - 0.1)); lo(0.5, 0.35, 0.05, 0x111827, 0, f.h, 0); break;
    case 'locker': lo(f.w, f.h, f.d, f.color); break;
    case 'gunrack': { // drewniana ściana z karabinami i pistoletami
      lo(f.w, f.h, f.d, f.color);
      const long = f.w > f.d, L = long ? f.w : f.d, sgn = 1;
      for (let i = 0; i < Math.floor(L / 0.55); i++) {
        const t = -L / 2 + 0.3 + i * 0.55, tall = i % 3 !== 2;
        const len = tall ? 1.1 : 0.35, c = i % 4 === 0 ? 0x6b4f2a : 0x1f2937;
        lo(long ? 0.09 : f.w + 0.08 * sgn, len, long ? f.d + 0.08 : 0.09, c, long ? t : 0, tall ? 0.6 : 1.5, long ? 0 : t);
      }
      lo(long ? f.w + 0.02 : f.w + 0.1, 0.06, long ? f.d + 0.1 : f.d + 0.02, 0xb45309, 0, 1.85);
      break;
    }
    case 'podium': lo(f.w, 0.4, f.d, f.color); lo(f.w + 0.2, 0.06, f.d + 0.2, 0xfacc15, 0, 0.34); break; // podest auta wystawowego
    case 'bench': lo(f.w, 0.12, f.d, f.color, 0, 0.4); lo(f.w, 0.4, 0.1, 0x374151, 0, 0, 0); break;
    case 'vault': lo(f.w, f.h, f.d, f.color); add(cyl(0.6, 0.6, 0.12, 0x9ca3af, f.x, y + f.h / 2, f.z + f.d / 2 + 0.06, 12)).rotation.x = Math.PI / 2; add(cyl(0.6, 0.6, 0.12, 0x9ca3af, f.x, y + f.h / 2, f.z - f.d / 2 - 0.06, 12)).rotation.x = Math.PI / 2; break;
    case 'sofa': lo(f.w, 0.45, f.d, f.color); lo(f.w, 0.5, 0.3, f.color, 0, 0.45, -f.d / 2 + 0.15); break;
    case 'table': lo(f.w, 0.08, f.d, f.color, 0, f.h - 0.08); lo(0.15, f.h - 0.08, 0.15, 0x1f2937); break;
    case 'crate': lo(f.w, f.h, f.d, f.color); lo(f.w + 0.04, 0.1, f.d + 0.04, 0x6b4f2a, 0, f.h * 0.5); break;
    default: lo(f.w, f.h, f.d, f.color);
  }
}

// ------------------------------------------------------------------ drzewa low-poly (bryły)
// Korona = kilka prostych brył (stożki, ikosaedry) z kolorem w wierzchołkach i płaskim cieniowaniem.
function part(geo, color, { x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0 } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)), new THREE.Vector3(sx, sy, sz)));
  const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
function crownGeo(type) {
  const parts = [];
  if (type === 'pine') {
    for (const [r, h, y, c] of [[2.7, 3.4, 2.6, 0x2f7d4a], [2.15, 2.9, 4.3, 0x358a52], [1.55, 2.5, 5.9, 0x3b955a]]) parts.push(part(new THREE.ConeGeometry(r, h, 7), c, { y }));
  } else if (type === 'oak') {
    parts.push(part(new THREE.IcosahedronGeometry(2.6, 0), 0x5daa3c, { y: 5.0, sy: 0.85 }));
    parts.push(part(new THREE.IcosahedronGeometry(1.7, 0), 0x6bb946, { x: 1.4, y: 5.9, z: 0.6 }));
    parts.push(part(new THREE.IcosahedronGeometry(1.5, 0), 0x52983a, { x: -1.3, y: 5.4, z: -0.8 }));
  } else if (type === 'birch') {
    parts.push(part(new THREE.IcosahedronGeometry(1.8, 0), 0x8cc84b, { y: 6.6, sy: 1.55 }));
    parts.push(part(new THREE.IcosahedronGeometry(1.1, 0), 0x9dd35a, { x: 0.9, y: 5.4, z: 0.3 }));
  } else if (type === 'palm') {
    for (let k = 0; k < 7; k++) { // opadające liście: spłaszczone czworościany wydłużone na zewnątrz
      const a = (k / 7) * Math.PI * 2;
      const leaf = part(new THREE.ConeGeometry(0.75, 4.6, 4), k % 2 ? 0x43a047 : 0x4caf50, { sz: 0.25 });
      leaf.applyMatrix4(new THREE.Matrix4().makeRotationZ(-Math.PI / 2 - 0.35)); // leży na zewnątrz i lekko opada
      leaf.applyMatrix4(new THREE.Matrix4().makeTranslation(2.1, 6.9, 0));
      leaf.applyMatrix4(new THREE.Matrix4().makeRotationY(a));
      parts.push(leaf);
    }
    parts.push(part(new THREE.IcosahedronGeometry(0.55, 0), 0x7a5230, { y: 7.3 }));
  } else { // suche drzewo z bagien: gołe gałęzie
    for (const [rz, rx, y, l] of [[0.7, 0, 4.2, 2.6], [-0.6, 0.3, 4.8, 2.2], [0.2, -0.8, 3.8, 2.0], [-0.1, 0.5, 5.6, 1.6]]) {
      const g = part(new THREE.CylinderGeometry(0.06, 0.13, l, 5), 0x6f6253);
      g.applyMatrix4(new THREE.Matrix4().makeTranslation(0, l / 2, 0));
      g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)));
      g.applyMatrix4(new THREE.Matrix4().makeTranslation(0, y, 0));
      parts.push(g);
    }
  }
  return mergeGeometries(parts, false);
}

const TRUNK_COLOR = { birch: 0xf1f0ea, pine: 0x6b4a32, palm: 0x9c7a52, dead: 0x6f6253 };
// LOD drzew: z bliska pełne korony (w kawałkach mapy – ukrywane poza kamerą i obszarem cieni), z daleka
// jedna uproszczona siatka na gatunek. Granica liczona w shaderze dla każdego drzewa osobno (bez „przeskoków” kawałków).
export const TREE_LOD = { value: 650 }, CAM_POS = { value: new THREE.Vector3() };
function buildTrees(root, map) {
  const byType = { oak: [], birch: [], pine: [], palm: [], dead: [] };
  for (const t of map.trees) (byType[t.type] || byType.oak).push(t);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  for (const [type, list] of Object.entries(byType)) {
    if (!list.length) continue;
    const amp = type === 'dead' ? 0.004 : 0.011, side = type === 'palm' ? THREE.DoubleSide : THREE.FrontSide;
    const leaves = swayShader(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side }), amp, 'near');
    const th = { birch: 6.5, pine: 2.2, palm: 7.6, dead: 4.6 }[type] ?? 4.2, tr = { birch: 0.17, pine: 0.28, palm: 0.2, dead: 0.2 }[type] ?? 0.3;
    // korona i pień w jednej geometrii (pień w kolorze wierzchołków) – jedno wywołanie rysowania zamiast dwóch
    const crown = new THREE.InstancedMesh(mergeGeometries([crownGeo(type), part(new THREE.CylinderGeometry(tr * 0.6, tr, th, 6, 1, true), TRUNK_COLOR[type] ?? 0x7a5236, { y: th / 2 - 0.3 })], false), leaves, list.length);
    // daleko: uproszczona korona + pień w jednej geometrii (kolory w wierzchołkach)
    const farGeo = mergeGeometries([crownLodGeo(type), part(new THREE.CylinderGeometry(tr * 0.6, tr, th, 4, 1, true), TRUNK_COLOR[type] ?? 0x7a5236, { y: th / 2 - 0.3 })], false);
    const far = new THREE.InstancedMesh(farGeo, swayShader(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side }), amp, 'far'), list.length);
    list.forEach((t, i) => {
      const h = (t.x * 12.9898 + t.z * 78.233) % 1;
      q.setFromAxisAngle(up, Math.abs(h) * 6.28);
      s.setScalar(t.s); p.set(t.x, t.y ?? 0, t.z);
      m4.compose(p, q, s); crown.setMatrixAt(i, m4); far.setMatrixAt(i, m4);
      const k = 0.9 + Math.abs((t.x * 3.1 + t.z * 1.7) % 0.18);
      crown.setColorAt(i, c.setRGB(k, k, k)); far.setColorAt(i, c);
    });
    crown.computeBoundingSphere(); far.computeBoundingSphere();
    crown.castShadow = true;
    crown.userData.cull = 'tree';
    far.userData.noCull = true; far.userData.noAO = true; // jedna siatka na całą wyspę – 1 wywołanie rysowania
    root.add(crown, far);
  }
}

// Ukrywanie instancji wg odległości od kamery (near – tylko bliżej niż TREE_LOD, far – tylko dalej).
function injectLod(sh, mode) {
  if (!mode) return;
  sh.uniforms.uLod = TREE_LOD; sh.uniforms.uCamPos = CAM_POS;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uLod; uniform vec3 uCamPos;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
  float lodD = distance(vec2(instanceMatrix[3][0], instanceMatrix[3][2]), uCamPos.xz);
  if (lodD ${mode === 'near' ? '>' : '<='} uLod) transformed = vec3(0.0);
#endif`);
}

// LOD: uproszczona korona dla dalekich drzew (te same kolory i obrys, kilka razy mniej trójkątów).
function crownLodGeo(type) {
  if (type === 'pine') return part(new THREE.ConeGeometry(2.5, 6.2, 5), 0x358a52, { y: 4.1 });
  if (type === 'oak') return part(new THREE.IcosahedronGeometry(2.9, 0), 0x5daa3c, { y: 5.3, sy: 0.9 });
  if (type === 'birch') return part(new THREE.IcosahedronGeometry(1.9, 0), 0x8cc84b, { y: 6.3, sy: 1.6 });
  if (type === 'palm') return part(new THREE.ConeGeometry(4, 1.6, 6), 0x43a047, { y: 6.6 });
  return crownGeo(type);
}

// ------------------------------------------------------------------ pola, płoty
function buildFarmland(root, map, hAt) {
  const byCrop = new Map();
  for (const f of map.fields) {
    if (!byCrop.has(f.crop)) byCrop.set(f.crop, new Geo());
    const geo = byCrop.get(f.crop);
    const cs = Math.cos(f.rot), sn = Math.sin(f.rot);
    const nx = Math.ceil(f.w / 6), nz = Math.ceil(f.d / 6);
    const P = (i, j) => {
      const lx = -f.w / 2 + (f.w * i) / nx, lz = -f.d / 2 + (f.d * j) / nz;
      const x = f.x + lx * cs - lz * sn, z = f.z + lx * sn + lz * cs;
      return { p: [x, hAt(x, z) + 0.1, z], uv: [lx / 12, lz / 12] };
    };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = P(i, j + 1), b = P(i + 1, j + 1), c = P(i + 1, j), d = P(i, j);
      geo.quad(a.p, b.p, c.p, d.p, [0, 1, 0], [a.uv, b.uv, c.uv, d.uv], WHITE);
    }
  }
  for (const [crop, geo] of byCrop) root.add(new THREE.Mesh(geo.build(), lam({ map: TX.cropTexture(crop), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })));
  // rośliny na polach (instancje): kłosy pszenicy, wysoka kukurydza, kwitnący rzepak, młode zboże
  const PLANT = {
    wheat: { geo: new THREE.ConeGeometry(0.34, 1.05, 4).translate(0, 0.52, 0), col: 0xe2b94c, step: 1.5, jit: 0.25 },
    corn: { geo: new THREE.ConeGeometry(0.38, 2.3, 4).translate(0, 1.15, 0), col: 0x5f9a30, step: 1.8, jit: 0.2 },
    rapeseed: { geo: new THREE.IcosahedronGeometry(0.45, 0).translate(0, 0.75, 0), col: 0xf2d20c, step: 1.6, jit: 0.3 },
    green: { geo: new THREE.ConeGeometry(0.3, 0.55, 4).translate(0, 0.27, 0), col: 0x7cb342, step: 1.7, jit: 0.25 },
  };
  for (const [crop, P] of Object.entries(PLANT)) {
    const list = map.fields.filter((f) => f.crop === crop);
    if (!list.length) continue;
    const pos = [];
    for (const f of list) for (let x = f.x - f.w / 2 + 1.2; x < f.x + f.w / 2 - 1; x += P.step) for (let z = f.z - f.d / 2 + 1.2; z < f.z + f.d / 2 - 1; z += P.step) {
      const h1 = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453, r1 = h1 - Math.floor(h1), h2 = Math.sin(x * 39.34 + z * 11.13) * 24634.63, r2 = h2 - Math.floor(h2);
      pos.push(x + (r1 - 0.5) * P.step * P.jit * 2, z + (r2 - 0.5) * P.step * P.jit * 2, r1, r2);
    }
    const im = new THREE.InstancedMesh(P.geo, swayShader(new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), crop === 'corn' ? 0.05 : 0.09), pos.length / 4);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color(), base = new THREE.Color(P.col);
    for (let k = 0; k < pos.length / 4; k++) {
      const x = pos[k * 4], z = pos[k * 4 + 1], r1 = pos[k * 4 + 2], r2 = pos[k * 4 + 3];
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, r1 * 6.28);
      const s = 0.8 + r2 * 0.4; sc.set(s, 0.85 + r1 * 0.3, s);
      m4.compose(v.set(x, hAt(x, z) + 0.05, z), q, sc); im.setMatrixAt(k, m4);
      im.setColorAt(k, c.copy(base).multiplyScalar(0.85 + r2 * 0.25));
    }
    im.computeBoundingSphere(); im.receiveShadow = true; im.userData.cull = 'crop';
    root.add(im);
  }

  // Płoty: przezroczyste sztachety (karta dwustronna), z furtką od strony ulicy.
  const fence = new Geo();
  const seg = (x0, z0, x1, z1, yFixed) => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(len / 4));
    for (let k = 0; k < n; k++) {
      const ax = x0 + (x1 - x0) * k / n, az = z0 + (z1 - z0) * k / n, bx = x0 + (x1 - x0) * (k + 1) / n, bz = z0 + (z1 - z0) * (k + 1) / n;
      const ya = yFixed ?? hAt(ax, az), yb = yFixed ?? hAt(bx, bz);
      const u0 = (len * k) / n / 2, u1 = (len * (k + 1)) / n / 2;
      const nx = (bz - az), nz = -(bx - ax), l = Math.hypot(nx, nz) || 1;
      fence.quad([ax, ya, az], [bx, yb, bz], [bx, yb + 1.1, bz], [ax, ya + 1.1, az], [nx / l, 0, nz / l], [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], WHITE);
    }
  };
  for (const f of map.fences) {
    const x0 = f.x - f.w / 2, x1 = f.x + f.w / 2, z0 = f.z - f.d / 2, z1 = f.z + f.d / 2;
    const y = f.y != null && map.towns.some((t) => Math.abs(t.plateau - f.y) < 0.01) ? f.y + 0.16 : null;
    const [gx, gz] = f.gapSide || [0, 0], G = 1.6;
    const side = (ax, az, bx, bz, isGap) => {
      if (!isGap) return seg(ax, az, bx, bz, y);
      const mx = (ax + bx) / 2, mz = (az + bz) / 2, len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
      seg(ax, az, mx - ux * G, mz - uz * G, y); seg(mx + ux * G, mz + uz * G, bx, bz, y);
    };
    side(x0, z1, x1, z1, gz === 1); side(x1, z1, x1, z0, gx === 1); side(x1, z0, x0, z0, gz === -1); side(x0, z0, x0, z1, gx === -1);
  }
  if (!fence.empty) {
    const tex = TX.fenceTexture();
    root.add(new THREE.Mesh(fence.build(), lam({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide })));
  }
}

// ------------------------------------------------------------------ rekwizyty
function buildProps(root0, map) {
  const root = new THREE.Group();
  for (const p of map.props) {
    if (p.type === 'chimney') {
      const g = new THREE.Group();
      g.add(cyl(0.9, 1.3, p.h, 0x8a4030, 0, p.h / 2, 0, 10));
      g.add(cyl(0.93, 0.95, 1.2, 0xf1f1f1, 0, p.h - 1.5, 0, 10));
      g.add(cyl(0.93, 0.93, 0.6, 0xb91c1c, 0, p.h - 0.4, 0, 10));
      g.position.set(p.x, p.y, p.z); root.add(g);
    } else if (p.type === 'fuelCanopy') {
      const g = new THREE.Group();
      const w = p.w, d = p.d;
      g.add(box(w, 0.8, d, 0xf5f5f5, 0, 5.6, 0));
      g.add(box(w + 0.1, 0.35, d + 0.1, 0xdc2626, 0, 5.2, 0));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(0.4, 5.2, 0.4, 0xd4d4d8, sx * (w / 2 - 1.5), 2.6, sz * (d / 2 - 1.5)));
      for (const sx of [-1, 0, 1]) { g.add(box(0.9, 1.6, 0.6, 0x374151, sx * 6, 0.8, 0)); g.add(box(0.7, 0.3, 0.62, 0x22c55e, sx * 6, 1.4, 0)); }
      g.add(box(w - 2, 0.25, 1.2, 0x9ca3af, 0, 0.12, 0));
      g.rotation.y = p.rot || 0; g.position.set(p.x, p.y, p.z); root.add(g);
      const sign = new THREE.Group(); sign.add(cyl(0.2, 0.2, 8, 0x9ca3af, 0, 4, 0)); sign.add(box(3, 2.2, 0.3, 0xdc2626, 0, 8.4, 0));
      sign.position.set(p.x + 16, p.y, p.z + 10); root.add(sign);
    } else if (p.type === 'windmill') {
      const g = new THREE.Group();
      g.add(cyl(0.35, 0.6, p.h, 0xd4d4d8, 0, p.h / 2, 0, 8));
      g.add(box(1.4, 1.2, 2.2, 0x9ca3af, 0, p.h, 0.2));
      g.position.set(p.x, p.y, p.z); root.add(g);
    } else if (p.type === 'lighthouse') {
      const g = new THREE.Group();
      const n = 6;
      for (let k = 0; k < n; k++) g.add(cyl(3.2 - k * 0.25, 3.2 - (k + 1) * 0.25, p.h / n, k % 2 ? 0xdc2626 : 0xf8fafc, 0, (k + 0.5) * p.h / n, 0, 16));
      g.add(cyl(2.3, 2.3, 0.4, 0x1f2937, 0, p.h + 0.2, 0, 16));
      g.add(cyl(1.6, 1.6, 2.2, 0xfef3c7, 0, p.h + 1.5, 0, 12));
      g.add(new THREE.Mesh(new THREE.ConeGeometry(2.1, 1.8, 12).translate(0, p.h + 3.5, 0), mat(0xdc2626)));
      g.position.set(p.x, p.y, p.z); root.add(g);
    } else if (p.type === 'boardwalk') {
      const g = new THREE.Group();
      g.add(box(p.w, 0.25, p.d, 0x8b6b4a, 0, 0.6, 0));
      for (let x = -p.w / 2 + 1; x < p.w / 2; x += 4) for (const sz of [-1, 1]) g.add(box(0.25, 2.4, 0.25, 0x5c4033, x, -0.5, sz * (p.d / 2 - 0.2)));
      g.position.set(p.x, p.y, p.z); root.add(g);
    } else if (p.type === 'combine') { // kombajn zbożowy
      const g = new THREE.Group(), G = 0x2f8f3a, Y = 0xe0a91b;
      g.add(box(3, 2.2, 6.4, G, 0, 2.3, -0.4)); g.add(box(2.7, 1.3, 2.8, 0x267a30, 0, 4.05, -1.1));
      g.add(box(2.1, 1.7, 2, 0xbfe3f2, 0, 4.1, 1.9)); g.add(box(2.4, 0.18, 2.3, 0xf1f1f1, 0, 5.05, 1.9));
      g.add(box(7, 0.7, 1.6, Y, 0, 0.9, 4.4)); g.add(box(7, 0.15, 0.4, 0x9ca3af, 0, 0.55, 5.2));
      const reel = cyl(0.55, 0.55, 6.6, Y, 0, 1.7, 4.7, 8); reel.rotation.z = Math.PI / 2; g.add(reel);
      for (const sx of [-1, 1]) {
        const wf = cyl(1.05, 1.05, 0.7, 0x1f2937, sx * 1.65, 1.05, 1.3, 10); wf.rotation.z = Math.PI / 2; g.add(wf);
        const wr = cyl(0.65, 0.65, 0.5, 0x1f2937, sx * 1.45, 0.65, -2.8, 10); wr.rotation.z = Math.PI / 2; g.add(wr);
      }
      const aug = cyl(0.18, 0.18, 4.4, G, 2.6, 4.4, -1.2, 6); aug.rotation.z = Math.PI / 2 - 0.25; g.add(aug);
      g.add(cyl(0.1, 0.12, 1.4, 0x374151, -0.9, 5.2, -2.2, 6));
      g.rotation.y = p.rot || 0; g.position.set(p.x, p.y, p.z); root.add(g);
    } else if (p.type === 'bale') { // okrągła bela siana
      const g = new THREE.Group();
      const b = cyl(0.78, 0.78, 1.25, 0xe2c26a, 0, 0.78, 0, 10); b.rotation.z = Math.PI / 2; g.add(b);
      const e = cyl(0.62, 0.62, 1.27, 0xc9a54c, 0, 0.78, 0, 10); e.rotation.z = Math.PI / 2; g.add(e);
      g.rotation.y = p.rot || 0; g.position.set(p.x, p.y, p.z); root.add(g);
    } else if (p.type === 'baleStack') { // sterta kostek słomy
      const g = new THREE.Group();
      for (let l = 0; l < 3; l++) for (let k = 0; k < 4 - l; k++) for (const zz of [-0.7, 0.7]) g.add(box(1.15, 0.55, 1.3, l % 2 ? 0xd9b45a : 0xe3c26e, (k - (3 - l) / 2) * 1.22, 0.28 + l * 0.56, zz));
      g.rotation.y = p.rot || 0; g.position.set(p.x, p.y, p.z); root.add(g);
    } else if (p.type === 'tractor') { // ciągnik z przyczepą bel
      const g = new THREE.Group(), RD = 0xc0392b;
      g.add(box(1.2, 1.1, 2.2, RD, 0, 1.35, 1.3)); g.add(box(1.5, 0.5, 1.6, RD, 0, 1.0, -0.4));
      g.add(box(1.4, 1.5, 1.3, 0xbfe3f2, 0, 2.0, -0.5)); g.add(box(1.6, 0.14, 1.5, 0x1f2937, 0, 2.8, -0.5));
      g.add(cyl(0.07, 0.07, 1, 0x374151, 0.35, 2.3, 1.9, 6));
      for (const sx of [-1, 1]) {
        const wr = cyl(0.9, 0.9, 0.55, 0x1f2937, sx * 0.95, 0.9, -0.6, 10); wr.rotation.z = Math.PI / 2; g.add(wr);
        const wf = cyl(0.5, 0.5, 0.35, 0x1f2937, sx * 0.75, 0.5, 1.7, 10); wf.rotation.z = Math.PI / 2; g.add(wf);
        const tw = cyl(0.45, 0.45, 0.3, 0x1f2937, sx * 1.05, 0.45, -4.6, 10); tw.rotation.z = Math.PI / 2; g.add(tw);
      }
      g.add(box(2.3, 0.25, 4.2, 0x8d6e4f, 0, 0.95, -4.6)); g.add(box(0.15, 0.2, 1.4, 0x374151, 0, 0.8, -2.1));
      for (const zz of [-3.5, -4.9]) { const b = cyl(0.62, 0.62, 1.0, 0xe2c26a, 0, 1.7, zz, 10); b.rotation.z = Math.PI / 2; g.add(b); }
      g.rotation.y = p.rot || 0; g.position.set(p.x, p.y, p.z); root.add(g);
    } else if (p.type === 'lamp') { // latarnia uliczna
      const g = new THREE.Group();
      g.add(cyl(0.09, 0.13, 6.6, 0x6b7280, 0, 3.3, 0, 6));
      g.add(box(0.1, 0.1, 1.7, 0x6b7280, 0, 6.55, 0.8)); g.add(box(0.32, 0.16, 0.6, 0xfef3c7, 0, 6.45, 1.6));
      g.rotation.y = p.rot || 0; g.position.set(p.x, p.y, p.z); root.add(g);
    } else if (p.type === 'rimRock') { // v15: skały na krawędzi krateru (ciemny bazalt)
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), mat(0x3b3734));
      m.scale.set(p.s * 1.45, p.s * 1.2, p.s * 1.3); m.rotation.set(0.25, p.rot, 0.15); m.position.set(p.x, p.y + p.s * 0.55, p.z); root.add(m);
    } else if (p.type === 'gravelPile') { // v15: hałda żwiru przy garażu wywrotki
      const m = new THREE.Mesh(new THREE.ConeGeometry(4.2 * p.s, 2.4 * p.s, 9, 1), mat(0x8a7b66));
      m.position.set(p.x, p.y + 1.2 * p.s, p.z); m.rotation.y = 0.4; root.add(m);
    } else if (p.type === 'volcano') { // v15: jezioro lawy w kraterze (świecące, pulsuje – patrz animated)
      root0.add(buildLava(p));
    } else if (p.type === 'rock') {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), mat(0x8a8f96));
      m.scale.set(p.s * 1.15, p.s * 0.7, p.s); m.rotation.set(0.3, p.rot, 0.2); m.position.set(p.x, p.y + p.s * 0.25, p.z); root.add(m);
    } else if (p.type === 'boat' || p.type === 'fishingBoat') { // łodzie na wodzie (kołyszą się – osobno niżej)
      continue;
    } else if (p.type === 'hangar') { root.add(portHangar(p));
    } else if (p.type === 'pier') { root.add(portPier(p));
    } else if (p.type === 'seaRunway') { root.add(seaRunway(p));
    } else if (p.type === 'roofPad') { root.add(roofPad(p));
    } else if (p.type === 'crate') {
      const g = new THREE.Group(); g.add(box(p.s, p.s, p.s, 0x9a6b3c, 0, p.s / 2, 0));
      for (const sy of [0.08, p.s - 0.08]) g.add(box(p.s + 0.04, 0.12, p.s + 0.04, 0x6b4423, 0, sy, 0));
      const x1 = box(0.1, p.s * 1.3, p.s + 0.03, 0x6b4423, 0, p.s / 2, 0); x1.rotation.x = 0.78; g.add(x1);
      g.rotation.y = (p.x * 7.3) % 0.6; g.position.set(p.x, p.y, p.z); root.add(g);
    } else if (p.type === 'barrel') {
      const g = new THREE.Group(); g.add(cyl(0.38, 0.34, 1, 0x7c4a26, 0, 0.5, 0, 10));
      for (const yy of [0.18, 0.82]) g.add(cyl(0.4, 0.4, 0.07, 0x3f3f46, 0, yy, 0, 10));
      g.position.set(p.x, p.y, p.z); root.add(g);
    } else if (p.type === 'netRack') { // stojak z siecią rybacką
      const g = new THREE.Group();
      for (const sx of [-2, 2]) g.add(box(0.22, 2.6, 0.22, 0x6b4423, sx, 1.3, 0));
      g.add(box(4.4, 0.2, 0.2, 0x6b4423, 0, 2.5, 0));
      const net = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 2), new THREE.MeshLambertMaterial({ map: netTexture(), transparent: true, alphaTest: 0.3, side: THREE.DoubleSide }));
      net.position.set(0, 1.35, 0); g.add(net);
      g.rotation.y = p.rot || 0; g.position.set(p.x, p.y, p.z); root.add(g);
    } else if (p.type === 'portLamp') { // drewniany słup z latarnią
      const g = new THREE.Group();
      g.add(box(0.22, 3.4, 0.22, 0x5c3b1e, 0, 1.7, 0)); g.add(box(0.9, 0.15, 0.15, 0x5c3b1e, 0.35, 3.3, 0));
      g.add(box(0.32, 0.42, 0.32, 0x1f2937, 0.72, 2.95, 0)); g.add(box(0.24, 0.3, 0.24, 0xfcd34d, 0.72, 2.95, 0, mat(0xfcd34d, { emissive: 0xf59e0b, emissiveIntensity: 0.8 })));
      g.position.set(p.x, p.y, p.z); root.add(g);
    } else if (p.type === 'portFence') {
      const g = new THREE.Group();
      for (let k = 0; k < p.pts.length - 1; k++) {
        const [ax, az] = p.pts[k], [bx, bz] = p.pts[k + 1], l = Math.hypot(bx - ax, bz - az), n = Math.ceil(l / 1.8);
        for (let q = 0; q <= n; q++) g.add(box(0.16, 1.1, 0.16, 0x6b4423, ax + (bx - ax) * q / n, p.y + 0.55, az + (bz - az) * q / n));
        for (const yy of [0.45, 0.9]) { const r = box(l, 0.1, 0.07, 0x8b5a2b, (ax + bx) / 2, p.y + yy, (az + bz) / 2); r.rotation.y = Math.atan2(-(bz - az), bx - ax); g.add(r); }
      }
      root.add(g);
    } else if (p.type === 'portChimney') {
      const g = new THREE.Group(); g.add(box(0.8, 1.8, 0.8, 0x78716c, 0, 0.9, 0)); g.add(box(0.95, 0.2, 0.95, 0x57534e, 0, 1.85, 0));
      g.position.set(p.x, p.y, p.z); root.add(g);
    } else if (p.type === 'tent') {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.ConeGeometry(2.4, 2.2, 4).translate(0, 1.1, 0).rotateY(Math.PI / 4), mat(0xf97316)));
      g.add(box(0.9, 1.2, 0.1, 0x7c2d12, 0, 0.6, 1.72));
      g.rotation.y = p.rot || 0; g.position.set(p.x, p.y, p.z); root.add(g);
    } else if (p.type === 'campfire') {
      const g = new THREE.Group();
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; g.add(new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0).translate(Math.cos(a) * 1.1, 0.12, Math.sin(a) * 1.1), mat(0x6b7280))); }
      for (let k = 0; k < 3; k++) { const l = cyl(0.12, 0.12, 1.4, 0x5c4033, 0, 0.25, 0, 6); l.rotation.set(Math.PI / 2 - 0.4, (k / 3) * Math.PI * 2, 0); g.add(l); }
      for (const [lx, lz, r] of [[2.6, 0.5, 0.2], [-1.2, 2.5, 1.2]]) { const l = cyl(0.25, 0.25, 2, 0x8d6e4f, lx, 0.25, lz, 8); l.rotation.set(Math.PI / 2, r, 0); g.add(l); }
      g.position.set(p.x, p.y, p.z); root.add(g);
    } else if (p.type === 'billboard') {
      const g = new THREE.Group();
      for (const sx of [-2.6, 2.6]) g.add(cyl(0.16, 0.18, 7, 0x6b7280, sx, 3.5, 0, 6));
      g.add(box(8.4, 3.6, 0.3, 0x1f2937, 0, 6.6, 0));
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 220; const x = cv.getContext('2d');
      const grd = x.createLinearGradient(0, 0, 512, 220); grd.addColorStop(0, '#1d4ed8'); grd.addColorStop(1, '#b91c1c'); x.fillStyle = grd; x.fillRect(0, 0, 512, 220);
      x.fillStyle = '#fff'; x.font = 'bold 44px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      const words = p.text.split(' '), lines = []; let ln = '';
      for (const w of words) { if (x.measureText(ln + ' ' + w).width > 470 && ln) { lines.push(ln); ln = w; } else ln = ln ? ln + ' ' + w : w; }
      lines.push(ln); lines.forEach((t, k) => x.fillText(t, 256, 110 + (k - (lines.length - 1) / 2) * 52));
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      for (const side of [1, -1]) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(8, 3.3), new THREE.MeshLambertMaterial({ map: tex })); pl.position.set(0, 6.6, side * 0.17); if (side < 0) pl.rotation.y = Math.PI; g.add(pl); }
      g.rotation.y = p.rot || 0; g.position.set(p.x, p.y, p.z); root.add(g);
    } else if (p.type === 'silo') {
      const g = new THREE.Group();
      g.add(cyl(3, 3, p.h, 0xb8bec4, 0, p.h / 2 - 1, 0, 14));
      const dome = new THREE.Mesh(new THREE.SphereGeometry(3, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x9aa3ab));
      dome.position.y = p.h - 1; g.add(dome);
      for (let k = 1; k < 5; k++) g.add(cyl(3.05, 3.05, 0.15, 0x7b838b, 0, k * p.h / 5 - 1, 0, 14));
      g.position.set(p.x, p.y, p.z); root.add(g);
    }
  }
  root0.add(bake(root));
  // linia energetyczna: słupy + zwisające przewody
  for (const p of map.props) {
    if (p.type !== 'powerline') continue;
    const poles = new THREE.Group(), wire = [];
    for (let k = 0; k < p.pts.length; k++) {
      const a = p.pts[k]; if (!a) continue;
      poles.add(cyl(0.16, 0.22, 10, 0x7c5a3c, a[0], a[1] + 5, a[2], 6));
      const b = p.pts[k + 1];
      const dirx = b ? b[0] - a[0] : 1, dirz = b ? b[2] - a[2] : 0, l = Math.hypot(dirx, dirz) || 1;
      const cb = box(3.2, 0.18, 0.18, 0x7c5a3c, a[0], a[1] + 9.4, a[2]); cb.rotation.y = Math.atan2(dirx, dirz) + Math.PI / 2; poles.add(cb);
      if (!b) continue;
      const nx = -dirz / l, nz = dirx / l;
      for (const off of [-1.4, 0, 1.4]) for (let s = 0; s < 8; s++) {
        const t0 = s / 8, t1 = (s + 1) / 8, sag = (t) => -2.2 * 4 * t * (1 - t);
        const P = (t) => [a[0] + (b[0] - a[0]) * t + nx * off, a[1] + 9.55 + (b[1] - a[1]) * t + sag(t), a[2] + (b[2] - a[2]) * t + nz * off];
        wire.push(...P(t0), ...P(t1));
      }
    }
    root0.add(bake(poles));
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
    root0.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x27272a })));
  }
  // łódki (kołyszą się na wodzie) i ogniska (ogień i dym rysuje system efektów)
  for (const p of map.props) {
    if (p.type === 'boat') {
      const g = new THREE.Group();
      g.add(box(2, 0.7, 4.4, 0xf8fafc, 0, 0.35, 0)); g.add(box(2.05, 0.18, 4.45, 0x1d4ed8, 0, 0.62, 0));
      g.add(new THREE.Mesh(new THREE.ConeGeometry(1.02, 1.6, 4).rotateX(Math.PI / 2).rotateZ(Math.PI / 4).scale(1, 0.5, 1).translate(0, 0.42, 3), mat(0xf8fafc)));
      g.add(box(1.3, 0.8, 1.3, 0xe5e7eb, 0, 1.1, -0.6)); g.add(box(1.0, 0.35, 0.05, 0x7dd3fc, 0, 1.25, 0.06));
      const b = bake(g); b.rotation.y = p.rot || 0; b.position.set(p.x, p.y, p.z);
      b.userData.bob = { y: p.y, ph: p.x * 0.13 }; root0.add(b);
    }
  }
  for (const p of map.props) if (p.type === 'fishingBoat') { const b = bake(fishingBoat()); b.rotation.y = p.rot || 0; b.position.set(p.x, p.y, p.z); b.userData.bob = { y: p.y, ph: 2.1 }; root0.add(b); }
  // obracające się / świecące elementy osobno
  for (const p of map.props) {
    if (p.type === 'lighthouse') {
      const lamp = new THREE.Mesh(new THREE.ConeGeometry(14, 160, 16, 1, true).translate(0, -80, 0).rotateZ(Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      lamp.position.set(p.x, p.y + p.h + 1.6, p.z); lamp.userData.spin = 0.6; root0.add(lamp);
    } else if (p.type === 'windmill') {
      const rotor = new THREE.Group();
      for (let k = 0; k < 4; k++) { const bl = box(0.5, 6, 0.1, 0xe5e5e5, 0, 3, 0); const arm = new THREE.Group(); arm.add(bl); arm.rotation.z = (k * Math.PI) / 2; rotor.add(arm); }
      rotor.position.set(p.x, p.y + p.h, p.z + 1.2); rotor.userData.spinZ = 1.2; root0.add(rotor);
    }
  }
}

// ------------------------------------------------------------------ port rybacki (v11)
const hp = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
const WOOD = [0x8b5a2b, 0x7a4b22, 0x9a6b3c, 0x6e4520, 0x83562e];
let netTex = null;
function netTexture() {
  if (netTex) return netTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.strokeStyle = '#c8a46a'; x.lineWidth = 2;
  for (let k = -128; k < 256; k += 14) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k + 128, 128); x.stroke(); x.beginPath(); x.moveTo(k + 128, 0); x.lineTo(k, 128); x.stroke(); }
  netTex = new THREE.CanvasTexture(c); netTex.colorSpace = THREE.SRGBColorSpace; return netTex;
}
// Stary hangar: drewniana rama, ściany z desek (część wybita, część krzywa), dwuspadowy dach z dziurami.
// Otwarty od północy (-z), czyli od placu – tędy wyjeżdża bus.
function portHangar(p) {
  const g = new THREE.Group(), { w, d, h } = p, x0 = -w / 2, z1 = d / 2;
  const post = (x, z) => g.add(box(0.35, h, 0.35, 0x5c3b1e, x, h / 2, z));
  for (const x of [x0, 0, -x0]) for (let z = -d / 2; z <= d / 2 + 0.01; z += d / 4) if (x !== 0 || Math.abs(z) > d / 2 - 0.01) post(x, z);
  // deski pionowe na ścianach: lewa, prawa, tylna; deski w otwartym froncie tylko nad wjazdem
  const plank = (cx, cz, alongX, k, top = h) => {
    const r = hp(cx + k, cz - k);
    if (r < 0.14) return; // wybita deska
    const len = r < 0.3 ? top * (0.35 + r) : top; // odłamana
    const m = box(alongX ? 0.48 : 0.09, len, alongX ? 0.09 : 0.48, WOOD[Math.floor(hp(k, cz) * WOOD.length)], cx, len / 2, cz);
    if (r > 0.9) m.rotation[alongX ? 'z' : 'x'] = (r - 0.9) * 2.2; // krzywa
    g.add(m);
  };
  let k = 0;
  for (let z = -d / 2 + 0.25; z < d / 2; z += 0.5) { plank(x0, z, false, k++); plank(-x0, z, false, k++); }
  for (let x = x0 + 0.25; x < -x0; x += 0.5) plank(x, z1, true, k++);
  for (let x = x0 + 0.25; x < -x0; x += 0.5) { const r = hp(x, 9); if (r > 0.25) g.add(box(0.48, 1.4 * r, 0.09, WOOD[k++ % WOOD.length], x, h - 0.7 * r, -d / 2)); }
  g.add(box(w + 0.3, 0.3, 0.3, 0x5c3b1e, 0, h, -d / 2)); g.add(box(w + 0.3, 0.3, 0.3, 0x5c3b1e, 0, h, d / 2));
  // dach dwuspadowy (płyty łupkowe, kilka brakujących)
  const pitch = 0.5, half = w / 2 + 0.6, sl = half / Math.cos(pitch);
  for (const sx of [-1, 1]) for (let z = -d / 2 - 0.4; z < d / 2 + 0.4; z += 1.2) {
    if (hp(sx * 3 + z, 4) < 0.1) continue;
    const t = box(sl, 0.14, 1.22, hp(z, sx) < 0.5 ? 0x3f4656 : 0x4a5263, sx * half / 2, h + Math.tan(pitch) * half / 2 + 0.1, z + 0.6);
    t.rotation.z = -sx * pitch; g.add(t);
  }
  g.add(box(0.3, 0.3, d + 0.8, 0x5c3b1e, 0, h + Math.tan(pitch) * half + 0.15, 0));
  // szczyty (trójkąty z desek) z przodu i z tyłu
  for (const zz of [-d / 2, d / 2]) for (let x = x0 + 0.25; x < -x0; x += 0.5) {
    const top = Math.tan(pitch) * (w / 2 - Math.abs(x)); if (top < 0.2 || hp(x, zz) < 0.12) continue;
    g.add(box(0.48, top, 0.09, WOOD[Math.floor(hp(x, zz + 1) * WOOD.length)], x, h + top / 2, zz));
  }
  // w środku: skrzynie i stara łódź na kozłach
  g.add(box(1.2, 1.2, 1.2, 0x9a6b3c, x0 + 1.2, 0.6, d / 2 - 1.4)); g.add(box(1, 1, 1, 0x7a4b22, x0 + 1.3, 1.7, d / 2 - 1.4));
  g.position.set(p.x, p.y, p.z); return g;
}
// Kładka na palach: deski w poprzek, pale co 3 m, poprzeczny pomost na końcu, niskie barierki z belek.
function portPier(p) {
  const g = new THREE.Group(), W = p.w, hd = p.head;
  const deckY = (z) => p.y0 + (p.y - p.y0) * Math.min(1, Math.max(0, (z - p.z0) / (p.z1 - p.z0)));
  for (let z = p.z0; z < p.z1; z += 0.55) {
    const r = hp(z, 3); if (r < 0.04 && z > p.z0 + 4) continue; // pojedyncze brakujące deski
    g.add(box(W + (r > 0.85 ? 0.3 : 0), 0.12, 0.5, WOOD[Math.floor(r * WOOD.length)], p.x + (r - 0.5) * 0.1, deckY(z) - 0.06, z + 0.25));
  }
  for (const sx of [-1, 1]) g.add(box(0.25, 0.25, p.z1 - p.z0, 0x5c3b1e, p.x + sx * (W / 2 - 0.15), deckY((p.z0 + p.z1) / 2) - 0.25, (p.z0 + p.z1) / 2));
  for (let z = p.z0 + 3; z <= p.z1 - 1; z += 3) for (const sx of [-1, 1]) {
    const yt = deckY(z) + 0.9;
    g.add(box(0.3, yt + 4, 0.3, 0x5c3b1e, p.x + sx * (W / 2 + 0.1), yt - (yt + 4) / 2, z));
  }
  // pomost poprzeczny
  for (let x = hd.x0; x < hd.x1; x += 0.55) { const r = hp(x, 5); g.add(box(0.5, 0.12, hd.d, WOOD[Math.floor(r * WOOD.length)], x + 0.25, p.y - 0.06, hd.z)); }
  for (let x = hd.x0 + 1; x <= hd.x1 - 0.5; x += 3) for (const sz of [-1, 1]) g.add(box(0.3, 4.9, 0.3, 0x5c3b1e, x, p.y + 0.9 - 2.45, hd.z + sz * (hd.d / 2 + 0.1)));
  g.add(box(hd.x1 - hd.x0, 0.18, 0.18, 0x6b4423, (hd.x0 + hd.x1) / 2, p.y + 0.85, hd.z + hd.d / 2 + 0.1));
  // pachołki cumownicze
  for (const x of [hd.x0 + 2, hd.x1 - 2]) g.add(cyl(0.22, 0.26, 0.6, 0x3f3f46, x, p.y + 0.3, hd.z - hd.d / 2 + 0.4, 8));
  return g;
}
// v19: pas startowy na palach na morzu (misja Ślusarza): płyta betonowa, oznakowanie, światła krawędziowe, pale.
function seaRunway(p) {
  const g = new THREE.Group(), L = p.x1 - p.x0, cx = (p.x0 + p.x1) / 2, W = p.w, y = p.y;
  g.add(box(L, 1.2, W, 0x52525b, cx, y - 0.6, p.z));                      // płyta
  g.add(box(L, 0.04, W - 2, 0x3f3f46, cx, y + 0.01, p.z));                 // asfalt
  for (let x = p.x0 + 30; x < p.x1 - 30; x += 18) g.add(box(9, 0.03, 0.6, 0xf8fafc, x, y + 0.04, p.z)); // linia środkowa
  for (const sz of [-1, 1]) g.add(box(L - 4, 0.03, 0.5, 0xf8fafc, cx, y + 0.04, p.z + sz * (W / 2 - 2)));
  for (const ex of [p.x0 + 8, p.x1 - 8]) for (let k = -5; k <= 5; k++) if (k) g.add(box(10, 0.03, 1, 0xf8fafc, ex, y + 0.04, p.z + k * 2.3)); // progi
  for (let x = p.x0 + 4; x <= p.x1; x += 24) for (const sz of [-1, 1]) {
    g.add(cyl(0.7, 0.9, 18, 0x6b7280, x, y - 10, p.z + sz * (W / 2 - 3), 8));  // pale w morzu
    g.add(box(0.3, 0.3, 0.3, sz > 0 ? 0x22c55e : 0xfacc15, x, y + 0.2, p.z + sz * (W / 2 - 0.4), mat(sz > 0 ? 0x22c55e : 0xfacc15, { emissive: 0x333300 })));
  }
  // mała wieża kontroli przy wschodnim końcu i rękaw wiatrowy
  g.add(box(4, 6, 4, 0xe5e7eb, p.x1 - 40, y + 3, p.z - W / 2 + 3)); g.add(box(4.6, 1.6, 4.6, 0x7dd3fc, p.x1 - 40, y + 6.8, p.z - W / 2 + 3)); g.add(box(5, 0.3, 5, 0x374151, p.x1 - 40, y + 7.75, p.z - W / 2 + 3));
  g.add(cyl(0.08, 0.08, 6, 0x9ca3af, p.x1 - 60, y + 3, p.z + W / 2 - 1.5, 6));
  const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.18, 2, 8).rotateZ(Math.PI / 2).translate(1, 0, 0), mat(0xf97316)); sock.position.set(p.x1 - 60, y + 5.8, p.z + W / 2 - 1.5); g.add(sock);
  const sign = textSprite('✈ PAS STARTOWY', { size: 40, color: '#f8fafc', bg: 'rgba(30,41,59,0.85)', scale: 1.4 }); sign.position.set(p.x1 - 40, y + 11, p.z - W / 2 + 3); g.add(sign);
  // v30: stanowisko cumowania łodzi – zielony krąg na wodzie, drabinka, odbijacze i pachołki przy krawędzi pasa
  const D = p.dock, edge = p.z + W / 2, green = mat(0x22c55e, { emissive: 0x0f5a2a });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(D.r - 4.5, 0.25, 6, 40).rotateX(Math.PI / 2), green); ring.position.set(D.x, 0.35, D.z); g.add(ring);
  for (const dx of [-0.4, 0.4]) g.add(box(0.1, 3.4, 0.1, 0xfacc15, D.x + dx, y - 1.3, edge + 0.15));
  for (let i = 0; i < 6; i++) g.add(box(0.8, 0.08, 0.1, 0xfacc15, D.x, y - 2.6 + i * 0.5, edge + 0.15));
  for (const dx of [-4, 4]) { g.add(cyl(0.22, 0.26, 0.6, 0x3f3f46, D.x + dx, y + 0.3, edge - 0.7, 8)); g.add(box(0.8, 1.4, 0.35, 0x1f2937, D.x + dx, y - 1.2, edge + 0.18)); }
  const dockSign = textSprite('⚓ CUMOWANIE ŁODZI', { size: 40, color: '#bbf7d0', bg: 'rgba(6,78,59,0.85)', scale: 1.4 }); dockSign.position.set(D.x, y + 5, edge); g.add(dockSign);
  return g;
}
// v19: lądowisko na dachu wieżowca: żółta obwódka, białe koło i litera H.
function roofPad(p) {
  const g = new THREE.Group(), s = p.s, y = p.y + 0.03;
  const ring = new THREE.Mesh(new THREE.RingGeometry(s * 0.3, s * 0.34, 40).rotateX(-Math.PI / 2), mat(0xf8fafc)); ring.position.set(p.x, y + 0.01, p.z); g.add(ring);
  for (const [w, d, dx, dz] of [[s - 1, 0.6, 0, -(s / 2 - 0.8)], [s - 1, 0.6, 0, s / 2 - 0.8], [0.6, s - 1, -(s / 2 - 0.8), 0], [0.6, s - 1, s / 2 - 0.8, 0]]) g.add(box(w, 0.03, d, 0xfacc15, p.x + dx, y, p.z + dz));
  g.add(box(1.2, 0.03, 7, 0xf8fafc, p.x - 2.4, y + 0.01, p.z)); g.add(box(1.2, 0.03, 7, 0xf8fafc, p.x + 2.4, y + 0.01, p.z)); g.add(box(4.8, 0.03, 1.2, 0xf8fafc, p.x, y + 0.01, p.z));
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(box(0.35, 0.35, 0.35, 0xef4444, p.x + sx * (s / 2 - 0.4), y + 0.6, p.z + sz * (s / 2 - 0.4), mat(0xef4444, { emissive: 0x550000 })));
  return g;
}
// Kuter rybacki (biało-czerwony kadłub, granatowe dno, sterówka, maszt) – jak w projekcie portu.
function fishingBoat() {
  const g = new THREE.Group();
  g.add(box(2.8, 0.7, 7, 0x1e3a5f, 0, -0.1, 0));
  g.add(box(3, 0.8, 7.2, 0xf8fafc, 0, 0.6, 0)); g.add(box(3.05, 0.22, 7.25, 0xb91c1c, 0, 0.95, 0));
  g.add(new THREE.Mesh(new THREE.ConeGeometry(1.52, 2.6, 4).rotateX(Math.PI / 2).rotateZ(Math.PI / 4).scale(1, 0.55, 1).translate(0, 0.62, 4.85), mat(0xf8fafc)));
  g.add(box(2.4, 0.1, 6.6, 0x9a6b3c, 0, 1.0, 0));
  g.add(box(1.9, 1.5, 1.9, 0xf8fafc, 0, 1.8, -0.9)); g.add(box(2.1, 0.18, 2.1, 0xb91c1c, 0, 2.62, -0.9));
  g.add(box(1.5, 0.5, 0.06, 0x7dd3fc, 0, 2.0, 0.07)); for (const sx of [-1, 1]) g.add(box(0.06, 0.5, 1.2, 0x7dd3fc, sx * 0.96, 2.0, -0.9));
  g.add(cyl(0.07, 0.09, 4.2, 0x6b4423, 0, 3.1, 1.6, 6)); g.add(box(1.6, 0.08, 0.08, 0x6b4423, 0, 4.3, 1.6));
  g.add(cyl(0.05, 0.06, 2.4, 0x6b4423, 0, 2.2, -2.9, 6));
  for (const z of [-3, 2.6]) g.add(box(0.6, 0.6, 0.6, 0x9a6b3c, 0.6, 1.35, z));
  return g;
}

// ------------------------------------------------------------------ bazy
function buildBase(root, map, b, myTeam) {
  const team = b.team;
  const police = team === 'police';
  const Y = b.y ?? 0;
  const lbl = (text, x, y, z, bg, scale = 1.5) => { const s = textSprite(text, { size: 40, bg, scale }); s.position.set(x, Y + y, z); root.add(s); return s; };
  const accent = police ? 'rgba(29,78,216,0.9)' : 'rgba(127,29,29,0.9)';
  // plac bazy (kostka)
  const geo = new Geo(), c = new THREE.Color(police ? 0xc4c8cf : 0xb3a99a);
  const x0 = b.x - b.halfW, x1 = b.x + b.halfW, z0 = b.z - b.halfD, z1 = b.z + b.halfD, y = Y + 0.05;
  geo.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [[x0 / 4, z1 / 4], [x1 / 4, z1 / 4], [x1 / 4, z0 / 4], [x0 / 4, z0 / 4]], c);
  const plaza = new THREE.Mesh(geo.build(), lam({ map: TX.pavingTexture() })); plaza.receiveShadow = true; root.add(plaza);
  const M = map.buildings[b.mainId];
  lbl(police ? '🚓 ' + b.name.toUpperCase() : '🎭 ' + b.name.toUpperCase(), M.x, M.h + 4, M.z, accent, 1.6);
  // napisy w środku – widoczne po wejściu (dach się chowa)
  lbl(police ? '🛡 KWATERMISTRZ' : '🎭 MAGAZYNIER', b.npc.x, 3.1, b.npc.z, accent, 0.5);
  lbl('🔧 GARAŻ', b.garage.x, 8.5, b.garage.z, accent, 1.1);
  const zones = [b.npc, b.garage.zone];
  if (b.safe) { zones.push(b.safe.zone); lbl('💰 SEJF', b.safe.x, 3.4, b.safe.z, 'rgba(120,90,0,0.92)', 0.5); }
  if (b.jailDoor) zones.push(b.jailDoor);
  for (const z of zones) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.95, 24), new THREE.MeshBasicMaterial({ color: team === myTeam ? 0x22d3ee : 0x777777, transparent: true, opacity: 0.7 }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(z.x, Y + 0.24, z.z); root.add(ring);
  }
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#3f3f46'; ctx.beginPath(); ctx.arc(64, 64, 62, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#facc15'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(64, 64, 52, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 70px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('H', 64, 68);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const pad = new THREE.Mesh(new THREE.CircleGeometry(7, 24), new THREE.MeshLambertMaterial({ map: tex }));
  pad.rotation.x = -Math.PI / 2; pad.position.set(b.helipad.x, Y + 0.11, b.helipad.z); pad.receiveShadow = true; root.add(pad);
  const flag = new THREE.Group();
  const fp = b.local(16, 4);
  flag.add(cyl(0.15, 0.15, 12, 0xd4d4d8, fp.x, Y + 6, fp.z));
  flag.add(box(3, 1.8, 0.05, police ? 0x1d4ed8 : 0x111111, fp.x + 1.5, Y + 11, fp.z));
  for (const p of b.pads) flag.add(box(5, 0.04, 7, 0x52525b, p.x, Y + 0.08, p.z));
  for (const k of [-1, 1]) { const q = b.local(k * 9.5, map.bases.police === b ? 36 : 36); flag.add(box(1.2, 3.2, 1.2, police ? 0x1e3a8a : 0x3f2d22, q.x, Y + 1.6, q.z)); } // słupki bramy
  root.add(bake(flag));
  if (police && b.jail) lbl('⛓ ARESZT', b.jail.x, 3.6, b.jail.z, 'rgba(60,60,60,0.9)', 0.55);
  if (police && b.jailDoor) lbl('🔓 DRZWI ARESZTU', b.jailDoor.x, 2.6, b.jailDoor.z, 'rgba(60,60,60,0.85)', 0.4);
}
