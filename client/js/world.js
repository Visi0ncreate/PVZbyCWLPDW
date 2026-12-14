// Statyczny świat z danych mapy w stylu low-poly: teren z górami (siatka 4 m, płaskie cieniowanie),
// drogi, chodniki, budynki w jednolitych kolorach z nakładką okien, drzewa z brył (stożki, ikosaedry),
// pola, płoty, farmy, bazy, fotoradary, strefy napadów. Geometria jest scalana per materiał,
// drzewa to InstancedMesh – mało wywołań rysowania.
import * as THREE from 'three';
import { heightAt, signedPolyDist } from '/shared/map.js';
import { box, cyl, mat, bake } from './models.js';
import * as TX from './textures.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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
  buildWater(root, map);
  buildRoads(root, map, hAt);
  buildBridges(root, map);
  buildBuildings(root, map);
  buildTrees(root, map);
  buildFarmland(root, map, hAt);
  buildProps(root, map);

  // Niebo
  const skyGeo = new THREE.SphereGeometry(1500, 24, 16);
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ map: TX.skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -10;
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
  for (const [name, x, z, y] of [[map.swamp.name, map.swamp.x, map.swamp.z, 22], [map.forest.name, ...center(map.forest.area), 40], [map.mountains.name, map.mountains.peaks[1].x, map.mountains.peaks[1].z + 120, 230]]) {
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
  root.traverse((o) => { if (o.userData.spin || o.userData.spinZ) spinners.push(o); if (o.userData.water) waters.push(o.userData.water); });
  return { root, rings, camLights, sky, sunDir, spinners, waters };
}

// ------------------------------------------------------------------ teren
const center = (poly) => [poly.reduce((a, p) => a + p[0], 0) / poly.length, poly.reduce((a, p) => a + p[1], 0) / poly.length];
// Paleta low-poly: kilka płaskich kolorów z wąskimi przejściami i drobną losową różnicą
// jasności na wierzchołek (daje "fasetki" zamiast szumu).
const PAL = {
  grass: [0.47, 0.71, 0.31], forest: [0.33, 0.56, 0.24], swamp: [0.42, 0.47, 0.25], dry: [0.62, 0.70, 0.36],
  sand: [0.94, 0.85, 0.60], seabed: [0.17, 0.44, 0.56], rock: [0.56, 0.54, 0.53], snow: [0.96, 0.97, 1.0],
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
  const CH = 50; // komórek na kawałek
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
  floor.position.y = -14.2; root.add(floor);
}

// ------------------------------------------------------------------ woda (morze i rzeki na poziomie 0)
function buildWater(root, map) {
  // płaska, jednolita woda (lekko przezroczysta – płycizny prześwitują piaskiem) z odblaskiem słońca
  const water = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2),
    new THREE.MeshPhongMaterial({ color: 0x3fa9dc, transparent: true, opacity: 0.8, shininess: 70, specular: 0x9fd8f5, depthWrite: false }));
  water.position.y = 0.02; water.renderOrder = 1; water.receiveShadow = true;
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
}

// ------------------------------------------------------------------ mosty
function buildBridges(root, map) {
  const g = new THREE.Group();
  for (const b of map.bridges) {
    const len = b.len, dx = (b.bx - b.ax) / len, dz = (b.bz - b.az) / len, yaw = Math.atan2(dx, dz);
    const mid = new THREE.Group();
    const y0 = b.y0, y1 = b.y1, ym = (y0 + y1) / 2;
    mid.position.set((b.ax + b.bx) / 2, ym, (b.az + b.bz) / 2); mid.rotation.y = yaw;
    mid.rotation.x = -Math.atan2(y1 - y0, len);
    mid.add(box(b.w, 0.9, len, 0x8d8d86, 0, -0.35, 0)); // pomost
    for (const sx of [-1, 1]) {
      mid.add(box(0.35, 1.1, len, 0xb8b2a6, sx * (b.w / 2 - 0.1), 0.65, 0)); // bariera
      mid.add(box(0.12, 0.12, len, 0x5f6b73, sx * (b.w / 2 - 0.1), 1.25, 0));
    }
    g.add(mid);
    // filary do dna
    const nP = Math.max(1, Math.floor(len / 22));
    for (let k = 1; k <= nP; k++) {
      const t = k / (nP + 1), x = b.ax + (b.bx - b.ax) * t, z = b.az + (b.bz - b.az) * t, y = y0 + (y1 - y0) * t;
      const bottom = Math.min(-3, heightAt(map, x, z) - 1);
      const h = y - 0.8 - bottom;
      for (const sx of [-1, 1]) {
        const px = x + Math.cos(yaw) * sx * (b.w / 2 - 1.5), pz = z - Math.sin(yaw) * sx * (b.w / 2 - 1.5);
        g.add(cyl(0.7, 0.9, h, 0x9a958c, px, bottom + h / 2, pz, 10));
      }
    }
  }
  root.add(bake(g));
}

// ------------------------------------------------------------------ drogi, ulice, chodniki
function buildRoads(root, map, hAt) {
  const hw = new Geo(), shoulder = new Geo(), streets = new Geo(), paving = new Geo(), lawn = new Geo(), curb = new Geo();
  const inTown = (x, z, m = 0) => map.towns.some((t) => x > t.minX - m && x < t.maxX + m && z > t.minZ - m && z < t.maxZ + m);
  const inBaseRect = (x, z) => map.allBases.some((b) => Math.abs(x - b.x) < b.halfW && Math.abs(z - b.z) < b.halfD);
  const shoulderCol = new THREE.Color(0x9a8f7a);
  // Szosy: pas próbkowany co 4 m wzdłuż, wysokość z terenu, przerwany w miastach/bazach.
  for (const r of map.roads) {
    if (r.kind !== 'highway' && r.kind !== 'base') continue;
    const len = Math.hypot(r.bx - r.ax, r.bz - r.az);
    const dx = (r.bx - r.ax) / len, dz = (r.bz - r.az) / len, nx = -dz, nz = dx;
    const half = r.w / 2, steps = Math.max(1, Math.ceil(len / 4));
    let prev = null;
    for (let s = 0; s <= steps; s++) {
      const d = (s / steps) * len, cx = r.ax + dx * d, cz = r.az + dz * d;
      const skip = r.kind === 'highway' && (inTown(cx, cz, -2) || inBaseRect(cx, cz));
      if (skip) { prev = null; continue; }
      const L = [cx - nx * half, cz - nz * half], Rr = [cx + nx * half, cz + nz * half];
      const SL = [cx - nx * (half + 1.8), cz - nz * (half + 1.8)], SR = [cx + nx * (half + 1.8), cz + nz * (half + 1.8)];
      const cur = {
        d, L: [L[0], hAt(...L) + 0.12, L[1]], R: [Rr[0], hAt(...Rr) + 0.12, Rr[1]],
        SL: [SL[0], hAt(...SL) + 0.06, SL[1]], SR: [SR[0], hAt(...SR) + 0.06, SR[1]],
      };
      if (prev) {
        const v0 = prev.d / 12, v1 = cur.d / 12;
        // normalna przybliżona – drogi są prawie poziome w poprzek
        hw.quad(prev.L, prev.R, cur.R, cur.L, [0, 1, 0], [[0, v0], [1, v0], [1, v1], [0, v1]], WHITE);
        shoulder.quad(prev.SL, prev.L, cur.L, cur.SL, [0, 1, 0], [[0, v0], [0.3, v0], [0.3, v1], [0, v1]], shoulderCol);
        shoulder.quad(prev.R, prev.SR, cur.SR, cur.R, [0, 1, 0], [[0, v0], [0.3, v0], [0.3, v1], [0, v1]], shoulderCol);
      }
      prev = cur;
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
  // utwardzone place (Fuel Stop, General Store)
  for (const f of map.flats) {
    if (!f.paved) continue;
    const x0 = f.x - f.hw, x1 = f.x + f.hw, z0 = f.z - f.hd, z1 = f.z + f.hd, y = f.y + 0.06;
    streets.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [[x0 / 9, z1 / 9], [x1 / 9, z1 / 9], [x1 / 9, z0 / 9], [x0 / 9, z0 / 9]], streetCol);
  }
  const add = (g, m) => { if (g.empty) return; const mesh = new THREE.Mesh(g.build(), m); mesh.receiveShadow = true; root.add(mesh); };
  const polyOff = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 };
  add(hw, lam({ map: TX.highwayTexture(), ...polyOff }));
  add(shoulder, lam({ map: TX.pavingTexture(), ...polyOff }));
  add(streets, lam({ map: TX.asphaltTexture() }));
  add(paving, lam({ map: TX.pavingTexture() }));
  add(lawn, lam({ map: TX.groundDetailTexture() }));
  add(curb, lam({ color: 0xffffff }));
}

// ------------------------------------------------------------------ budynki
const ROOF_COLORS = { // płaskie, nasycone kolory dachów jak w modelach low-poly
  brick: [0xc0473a, 0x9f3a30, 0x6b7280], plaster: [0xf2b134, 0xe0663d, 0x4fa36b, 0xd9534f, 0x5b8fd1], wood: [0x8d5a3b, 0x4fa36b, 0xb8652a],
  stone: [0x64748b, 0x4b5563, 0x7c8a9a], adobe: [0xd97b4a], office: [0x6b7280], industrial: [0x9ca3af],
};
const PLINTH = new THREE.Color(0x8f969e), ROOF_TOP = new THREE.Color(0xb4bac1);
function facadeStyle(b) {
  if (b.kind === 'wall') return 'wall';
  if (b.kind === 'hall' || b.kind === 'garage' || b.style === 'industrial') return 'industrial';
  if (b.kind === 'barn') return 'wood';
  return b.style || 'plaster';
}
function buildBuildings(root, map) {
  const walls = new Map(); // styl -> Geo
  const roofTile = new Geo(), roofFlat = new Geo(), doors = new Geo(), fronts = { pawn: new Geo(), shop: new Geo() };
  const gables = new Geo(), plinth = new Geo();
  const g = (style) => { if (!walls.has(style)) walls.set(style, new Geo()); return walls.get(style); };
  const col = new THREE.Color(), rc = new THREE.Color();
  for (const b of map.buildings) {
    const style = facadeStyle(b);
    col.setHex(b.color);
    const lighten = style === 'office' ? 0.35 : style === 'brick' ? 0.08 : style === 'industrial' ? 0.3 : 0.2;
    col.lerp(WHITE, lighten);
    const W = g(style);
    const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2;
    const yb = b.y0 - (b.townId == null ? 1.5 : 0.05), yt = b.y0 + b.h;
    const flat = b.roof !== 'gable';
    const para = flat && b.kind !== 'wall' ? 0.6 : 0;
    // ściany (CCW patrząc z zewnątrz): południe(+z), wschód(+x), północ(-z), zachód(-x)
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
    rc.setHex(rcols[b.id % rcols.length]);
    if (flat) {
      const uv = [[x0 / 6, z1 / 6], [x1 / 6, z1 / 6], [x1 / 6, z0 / 6], [x0 / 6, z0 / 6]];
      roofFlat.quad([x0, yt, z1], [x1, yt, z1], [x1, yt, z0], [x0, yt, z0], [0, 1, 0], uv, ROOF_TOP);
      if (para) { // wewnętrzna strona attyki + jej wierzch
        const i = 0.25, pc = new THREE.Color(0x9a9a9a);
        roofFlat.wall(x1 - i, z1 - i, x0 + i, z1 - i, yt, yt + para, pc); roofFlat.wall(x0 + i, z1 - i, x0 + i, z0 + i, yt, yt + para, pc);
        roofFlat.wall(x0 + i, z0 + i, x1 - i, z0 + i, yt, yt + para, pc); roofFlat.wall(x1 - i, z0 + i, x1 - i, z1 - i, yt, yt + para, pc);
        const yp = yt + para, cap = new THREE.Color(0xc9c6bf);
        roofFlat.quad([x0, yp, z1], [x1, yp, z1], [x1 - i, yp, z1 - i], [x0 + i, yp, z1 - i], [0, 1, 0], [[0, 0], [1, 0], [1, 0.1], [0, 0.1]], cap);
        roofFlat.quad([x1, yp, z0], [x0, yp, z0], [x0 + i, yp, z0 + i], [x1 - i, yp, z0 + i], [0, 1, 0], [[0, 0], [1, 0], [1, 0.1], [0, 0.1]], cap);
        roofFlat.quad([x1, yp, z1], [x1, yp, z0], [x1 - i, yp, z0 + i], [x1 - i, yp, z1 - i], [0, 1, 0], [[0, 0], [1, 0], [1, 0.1], [0, 0.1]], cap);
        roofFlat.quad([x0, yp, z0], [x0, yp, z1], [x0 + i, yp, z1 - i], [x0 + i, yp, z0 + i], [0, 1, 0], [[0, 0], [1, 0], [1, 0.1], [0, 0.1]], cap);
      }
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
        // szczyty (trójkąty ścian)
        gables.tri([x1, yt, z1], [x1, yt, z0], [x1, ry, zr], [1, 0, 0], [[0, b.h / 3.2], [b.d / 4, b.h / 3.2], [b.d / 8, (b.h + rh) / 3.2]], col);
        gables.tri([x0, yt, z0], [x0, yt, z1], [x0, ry, zr], [-1, 0, 0], [[0, b.h / 3.2], [b.d / 4, b.h / 3.2], [b.d / 8, (b.h + rh) / 3.2]], col);
      } else {
        const xr = b.x, ry = yt + rh, ax0 = x0 - o, ax1 = x1 + o, az0 = z0 - o, az1 = z1 + o;
        const slope = Math.hypot(b.w / 2 + o, rh + o * rh / (b.w / 2)), sy = yt - o * rh / (b.w / 2);
        const n1 = new THREE.Vector3(rh, b.w / 2, 0).normalize(), n2 = new THREE.Vector3(-rh, b.w / 2, 0).normalize();
        roofTile.quad([ax1, sy, az1], [ax1, sy, az0], [xr, ry, az0], [xr, ry, az1], n1.toArray(), [[az1 / 3, 0], [az0 / 3, 0], [az0 / 3, slope / 3], [az1 / 3, slope / 3]], rc);
        roofTile.quad([ax0, sy, az0], [ax0, sy, az1], [xr, ry, az1], [xr, ry, az0], n2.toArray(), [[az0 / 3, 0], [az1 / 3, 0], [az1 / 3, slope / 3], [az0 / 3, slope / 3]], rc);
        gables.tri([x0, yt, z1], [x1, yt, z1], [xr, ry, z1], [0, 0, 1], [[0, b.h / 3.2], [b.w / 4, b.h / 3.2], [b.w / 8, (b.h + rh) / 3.2]], col);
        gables.tri([x1, yt, z0], [x0, yt, z0], [xr, ry, z0], [0, 0, -1], [[0, b.h / 3.2], [b.w / 4, b.h / 3.2], [b.w / 8, (b.h + rh) / 3.2]], col);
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
      }
    }
  }
  const solid = (geo, m) => { const mesh = new THREE.Mesh(geo, m); mesh.castShadow = mesh.receiveShadow = true; root.add(mesh); return mesh; };
  const overlay = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 };
  for (const [style, geo] of walls) {
    const built = geo.build();
    solid(built, lam());
    const wt = TX.windowTexture(style); // okna: ta sama siatka, nakładka z alfą (szyby nie przyjmują koloru ściany)
    if (wt) { const w = new THREE.Mesh(built, new THREE.MeshLambertMaterial({ map: wt, alphaTest: 0.5, ...overlay })); w.receiveShadow = true; root.add(w); }
  }
  if (!gables.empty) solid(gables.build(), lam());
  if (!plinth.empty) solid(plinth.build(), lam());
  if (!roofTile.empty) solid(roofTile.build(), lam());
  if (!roofFlat.empty) solid(roofFlat.build(), lam());
  if (!doors.empty) root.add(new THREE.Mesh(doors.build(), lam({ map: TX.doorTexture(), ...overlay })));
  for (const k of ['pawn', 'shop']) if (!fronts[k].empty) root.add(new THREE.Mesh(fronts[k].build(), lam({ map: TX.shopfrontTexture(k), ...overlay })));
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
function buildTrees(root, map) {
  const byType = { oak: [], birch: [], pine: [], palm: [], dead: [] };
  for (const t of map.trees) (byType[t.type] || byType.oak).push(t);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  for (const [type, list] of Object.entries(byType)) {
    if (!list.length) continue;
    const leaves = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: type === 'palm' ? THREE.DoubleSide : THREE.FrontSide });
    const crown = new THREE.InstancedMesh(crownGeo(type), leaves, list.length);
    const th = { birch: 6.5, pine: 2.2, palm: 7.6, dead: 4.6 }[type] ?? 4.2, tr = { birch: 0.17, pine: 0.28, palm: 0.2, dead: 0.2 }[type] ?? 0.3;
    const tg = new THREE.CylinderGeometry(tr * 0.6, tr, th, 6, 1, true).translate(0, th / 2 - 0.3, 0);
    const trunk = new THREE.InstancedMesh(tg, new THREE.MeshLambertMaterial({ color: TRUNK_COLOR[type] ?? 0x7a5236, flatShading: true }), list.length);
    list.forEach((t, i) => {
      const h = (t.x * 12.9898 + t.z * 78.233) % 1;
      q.setFromAxisAngle(up, Math.abs(h) * 6.28);
      s.setScalar(t.s); p.set(t.x, t.y ?? 0, t.z);
      m4.compose(p, q, s); crown.setMatrixAt(i, m4); trunk.setMatrixAt(i, m4);
      const k = 0.9 + Math.abs((t.x * 3.1 + t.z * 1.7) % 0.18);
      crown.setColorAt(i, c.setRGB(k, k, k));
    });
    crown.computeBoundingSphere(); trunk.computeBoundingSphere();
    crown.castShadow = trunk.castShadow = true;
    root.add(crown, trunk);
  }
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

// ------------------------------------------------------------------ bazy
function buildBase(root, map, b, myTeam) {
  const team = b.team;
  const police = team === 'police';
  const Y = b.y ?? 0;
  const lbl = (text, x, y, z, bg, scale = 1.5) => { const s = textSprite(text, { size: 40, bg, scale }); s.position.set(x, Y + y, z); root.add(s); };
  const accent = police ? 'rgba(29,78,216,0.9)' : 'rgba(127,29,29,0.9)';
  // plac bazy
  const geo = new Geo(), c = new THREE.Color(police ? 0xc4c8cf : 0xb3a99a);
  const x0 = b.x - b.halfW, x1 = b.x + b.halfW, z0 = b.z - b.halfD, z1 = b.z + b.halfD, y = Y + 0.05;
  geo.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [[x0 / 4, z1 / 4], [x1 / 4, z1 / 4], [x1 / 4, z0 / 4], [x0 / 4, z0 / 4]], c);
  root.add(new THREE.Mesh(geo.build(), lam({ map: TX.pavingTexture() })));
  lbl(police ? '🚓 ' + b.name.toUpperCase() : '🎭 ' + b.name.toUpperCase(), b.x, 24, b.z, accent, 2.4);
  lbl(police ? '🛡 ZBROJOWNIA' : '🎭 PASER', b.weaponShop.x, 10, b.weaponShop.z, accent);
  lbl('🚗 POJAZDY', b.vehicleShop.x, 10, b.vehicleShop.z, accent);
  lbl('🔧 GARAŻ', b.garage.x, 11, b.garage.z, accent);
  const zones = [b.npc, b.vehicleShop.zone, b.garage.zone];
  if (b.safe) { zones.push(b.safe.zone); lbl('💰 SEJF DRUŻYNY', b.safe.x, 7, b.safe.z, 'rgba(120,90,0,0.92)'); }
  if (b.jailDoor) zones.push(b.jailDoor);
  for (const z of zones) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.2, 3.8, 24), new THREE.MeshBasicMaterial({ color: team === myTeam ? 0x22d3ee : 0x777777, transparent: true, opacity: 0.7 }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(z.x, Y + 0.12, z.z); root.add(ring);
  }
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#3f3f46'; ctx.beginPath(); ctx.arc(64, 64, 62, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#facc15'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(64, 64, 52, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 70px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('H', 64, 68);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const pad = new THREE.Mesh(new THREE.CircleGeometry(12, 32), new THREE.MeshLambertMaterial({ map: tex }));
  pad.rotation.x = -Math.PI / 2; pad.position.set(b.helipad.x, Y + 0.11, b.helipad.z); root.add(pad);
  const flag = new THREE.Group();
  flag.add(cyl(0.15, 0.15, 12, 0xd4d4d8, b.spawn.x + 8, Y + 6, b.spawn.z));
  flag.add(box(3, 1.8, 0.05, police ? 0x1d4ed8 : 0x111111, b.spawn.x + 9.5, Y + 11, b.spawn.z));
  for (const p of b.pads) flag.add(box(5, 0.04, 7, 0x52525b, p.x, Y + 0.08, p.z));
  if (b.safe) { // drzwi sejfu
    const sz = b.safe.zone, dx = sz.x - b.safe.x, dz = sz.z - b.safe.z, l = Math.hypot(dx, dz);
    const fx = b.safe.x + (dx / l) * ((Math.abs(dx) > Math.abs(dz) ? b.safe.w : b.safe.d) / 2 + 0.05), fz = b.safe.z + (dz / l) * ((Math.abs(dx) > Math.abs(dz) ? b.safe.w : b.safe.d) / 2 + 0.05);
    const door = cyl(1.3, 1.3, 0.2, 0x9ca3af, 0, 0, 0, 20); door.rotation.x = Math.PI / 2; door.rotation.y = Math.atan2(dx, dz);
    const dg = new THREE.Group(); dg.add(door); dg.position.set(fx, Y + 1.8, fz); flag.add(dg);
  }
  root.add(bake(flag));
  if (police && b.jail) {
    const j = b.jail;
    const g = new THREE.Group();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(j.w, j.d), mat(0x52525b)); floor.rotation.x = -Math.PI / 2; floor.position.y = 0.12; g.add(floor);
    for (let x = -j.w / 2; x <= j.w / 2 + 0.01; x += 1) { g.add(box(0.08, 3, 0.08, 0x27272a, x, 1.5, -j.d / 2)); g.add(box(0.08, 3, 0.08, 0x27272a, x, 1.5, j.d / 2)); }
    for (let z = -j.d / 2; z <= j.d / 2 + 0.01; z += 1) { g.add(box(0.08, 3, 0.08, 0x27272a, -j.w / 2, 1.5, z)); g.add(box(0.08, 3, 0.08, 0x27272a, j.w / 2, 1.5, z)); }
    g.add(box(j.w + 0.4, 0.2, j.d + 0.4, 0x3f3f46, 0, 3.1, 0));
    g.position.set(j.x, Y, j.z); root.add(bake(g));
    lbl('⛓ ARESZT', j.x, 6, j.z, 'rgba(60,60,60,0.9)');
    lbl('🔓 DRZWI ARESZTU', b.jailDoor.x, 3.4, b.jailDoor.z, 'rgba(60,60,60,0.85)', 0.45);
  }
}
