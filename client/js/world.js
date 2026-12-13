// Statyczny świat v2 z danych mapy: teren z górami (siatka 4 m w kawałkach), drogi dopasowane
// do terenu, chodniki, budynki z teksturami fasad i dachami dwuspadowymi, drzewa z kart liści,
// pola, płoty, farmy, bazy, fotoradary, strefy napadów. Geometria jest scalana per materiał,
// drzewa to InstancedMesh – mało wywołań rysowania.
import * as THREE from 'three';
import { heightAt } from '/shared/map.js';
import { box, cyl, mat, bake } from './models.js';
import * as TX from './textures.js';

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
const lam = (opts) => new THREE.MeshLambertMaterial({ vertexColors: true, ...opts });

// ------------------------------------------------------------------ świat
export function buildWorld(map, myTeam) {
  const root = new THREE.Group();
  const H = map.half;
  const hAt = (x, z) => heightAt(map, x, z);

  buildTerrain(root, map);
  buildRoads(root, map, hAt);
  buildBuildings(root, map);
  buildTrees(root, map);
  buildFarmland(root, map, hAt);
  buildProps(root, map);

  // Niebo
  const skyGeo = new THREE.SphereGeometry(1500, 24, 16);
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ map: TX.skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -10;
  root.add(sky);

  // Nazwy miasteczek
  for (const t of map.towns) { const s = textSprite(t.name, { size: 56, scale: 5 }); s.position.set(t.x, t.plateau + 52, t.z); root.add(s); }

  // Cele napadów: szyld nad witryną + pierścień strefy
  const rings = new Map();
  for (const tg of map.targets) {
    const b = map.buildings[tg.buildingId];
    const [fx, fz] = tg.face || [0, 1];
    const label = textSprite(tg.shortName, { size: 40, bg: tg.type === 'pawn' ? 'rgba(160,110,0,0.9)' : 'rgba(20,110,50,0.9)', scale: 1.4 });
    label.position.set(b.x + fx * (b.w / 2 + 0.6), b.y0 + 4.3, b.z + fz * (b.d / 2 + 0.6)); root.add(label);
    const icon = textSprite(tg.type === 'pawn' ? '💍' : '🛒', { size: 44, bg: null, scale: 1.4 }); icon.position.set(b.x, b.y0 + b.h + 3, b.z); root.add(icon);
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

  for (const team of ['thieves', 'police']) buildBase(root, map, team, myTeam);
  void H;
  return { root, rings, camLights, sky };
}

// ------------------------------------------------------------------ teren
function terrainColor(map, x, z, h, slope, out) {
  const n = map.noise(x / 90, z / 90, 2), n2 = map.noise(x / 23 + 7, z / 23, 1);
  // trawa: dwie zielenie mieszane szumem
  let r = 0.30 + n * 0.05 + n2 * 0.03, g = 0.47 + n * 0.06 + n2 * 0.03, b = 0.20 + n * 0.02;
  // suchsza trawa wyżej
  const dry = THREE.MathUtils.smoothstep(h, 60, 130);
  r += dry * 0.1; g -= dry * 0.04; b += dry * 0.02;
  // skała na stromiznach i w górach
  const rock = Math.max(THREE.MathUtils.smoothstep(slope, 0.55, 0.95), THREE.MathUtils.smoothstep(h, 150, 200) * 0.85);
  r = r + (0.46 + n2 * 0.05 - r) * rock; g = g + (0.44 + n2 * 0.05 - g) * rock; b = b + (0.41 + n2 * 0.04 - b) * rock;
  // śnieg na szczytach
  const snow = THREE.MathUtils.smoothstep(h + n * 25, 225, 255) * (1 - THREE.MathUtils.smoothstep(slope, 1.1, 1.6));
  r += (0.93 - r) * snow; g += (0.95 - g) * snow; b += (0.98 - b) * snow;
  out.setRGB(r, g, b, THREE.SRGBColorSpace);
}

function buildTerrain(root, map) {
  const { n, data } = map.hgrid;
  const H = map.half, cell = (2 * H) / (n - 1);
  const mtl = lam({ map: TX.groundDetailTexture() });
  const CH = 50; // komórek na kawałek
  const col = new THREE.Color();
  const at = (i, j) => data[Math.min(n - 1, j) * n + Math.min(n - 1, i)];
  for (let cj = 0; cj < n - 1; cj += CH) for (let ci = 0; ci < n - 1; ci += CH) {
    const w = Math.min(CH, n - 1 - ci), d = Math.min(CH, n - 1 - cj);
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
    root.add(new THREE.Mesh(g, mtl));
  }
  // Pierścień gór poza mapą (rzadka siatka) – świat jest zamknięty grzbietami.
  const R = H + 1400, step = 50, N = Math.round((2 * R) / step);
  const geo = new THREE.PlaneGeometry(2 * R, 2 * R, N, N); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, cc = new Float32Array(p.count * 3);
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k), z = p.getZ(k);
    const out = Math.max(Math.abs(x) - H, Math.abs(z) - H);
    let h;
    if (out <= 0.01) h = out > -1 ? heightAt(map, Math.max(-H, Math.min(H, x)), Math.max(-H, Math.min(H, z))) : heightAt(map, x, z) - 25;
    else {
      const ridge = 1 - Math.abs(map.noise(x / 300 + 3, z / 300 + 5, 3));
      h = heightAt(map, Math.max(-H, Math.min(H, x)), Math.max(-H, Math.min(H, z))) + Math.min(1, out / 500) * (120 + ridge * ridge * 260) + map.noise(x / 120, z / 120, 2) * 30;
    }
    p.setY(k, h);
    terrainColor(map, x, z, h, out > 0 ? 0.6 : 0.2, col);
    cc[k * 3] = col.r; cc[k * 3 + 1] = col.g; cc[k * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cc, 3));
  geo.computeVertexNormals();
  const uvs = geo.attributes.uv; for (let k = 0; k < uvs.count; k++) uvs.setXY(k, p.getX(k) / 7, p.getZ(k) / 7);
  root.add(new THREE.Mesh(geo, mtl));
}

// ------------------------------------------------------------------ drogi, ulice, chodniki
function buildRoads(root, map, hAt) {
  const hw = new Geo(), shoulder = new Geo(), streets = new Geo(), paving = new Geo(), lawn = new Geo(), curb = new Geo();
  const inTown = (x, z, m = 0) => map.towns.some((t) => x > t.minX - m && x < t.maxX + m && z > t.minZ - m && z < t.maxZ + m);
  const inBaseRect = (x, z) => ['thieves', 'police'].some((k) => { const b = map.bases[k]; return Math.abs(x - b.x) < b.halfW && Math.abs(z - b.z) < b.halfD; });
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
  const grass = new THREE.Color().setRGB(0.36, 0.55, 0.25, THREE.SRGBColorSpace), concrete = new THREE.Color(0xa8a6a0);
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
  const add = (g, m) => { if (!g.empty) root.add(new THREE.Mesh(g.build(), m)); };
  const polyOff = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 };
  add(hw, lam({ map: TX.highwayTexture(), ...polyOff }));
  add(shoulder, lam({ map: TX.pavingTexture(), ...polyOff }));
  add(streets, lam({ map: TX.asphaltTexture() }));
  add(paving, lam({ map: TX.pavingTexture() }));
  add(lawn, lam({ map: TX.groundDetailTexture() }));
  add(curb, lam({ color: 0xffffff }));
}

// ------------------------------------------------------------------ budynki
const ROOF_COLORS = {
  brick: [0x6b2a20, 0x5a2a22, 0x4a4a4a], plaster: [0xa4432c, 0xb5562f, 0x8f3a26, 0x6b6b6b], wood: [0x4a3a2c, 0x3f4a35, 0x5a4636],
  stone: [0x4d545c, 0x5b6169, 0x3e444a], adobe: [0xb5794d], office: [0x555555], industrial: [0x6f767d],
};
function facadeStyle(b) {
  if (b.kind === 'wall') return 'wall';
  if (b.kind === 'hall' || b.kind === 'garage' || b.style === 'industrial') return 'industrial';
  if (b.kind === 'barn') return 'wood';
  return b.style || 'plaster';
}
function buildBuildings(root, map) {
  const walls = new Map(); // styl -> Geo
  const roofTile = new Geo(), roofFlat = new Geo(), doors = new Geo(), fronts = { pawn: new Geo(), shop: new Geo() };
  const g = (style) => { if (!walls.has(style)) walls.set(style, new Geo()); return walls.get(style); };
  const col = new THREE.Color(), rc = new THREE.Color();
  for (const b of map.buildings) {
    const style = facadeStyle(b);
    col.setHex(b.color);
    const lighten = style === 'office' ? 0.45 : style === 'brick' ? 0.05 : style === 'industrial' ? 0.35 : 0.12;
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
    const rcols = ROOF_COLORS[style] || ROOF_COLORS.plaster;
    rc.setHex(rcols[b.id % rcols.length]);
    if (flat) {
      const uv = [[x0 / 6, z1 / 6], [x1 / 6, z1 / 6], [x1 / 6, z0 / 6], [x0 / 6, z0 / 6]];
      roofFlat.quad([x0, yt, z1], [x1, yt, z1], [x1, yt, z0], [x0, yt, z0], [0, 1, 0], uv, WHITE);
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
        W.tri([x1, yt, z1], [x1, yt, z0], [x1, ry, zr], [1, 0, 0], [[0, b.h / 3.2], [b.d / 4, b.h / 3.2], [b.d / 8, (b.h + rh) / 3.2]], col);
        W.tri([x0, yt, z0], [x0, yt, z1], [x0, ry, zr], [-1, 0, 0], [[0, b.h / 3.2], [b.d / 4, b.h / 3.2], [b.d / 8, (b.h + rh) / 3.2]], col);
      } else {
        const xr = b.x, ry = yt + rh, ax0 = x0 - o, ax1 = x1 + o, az0 = z0 - o, az1 = z1 + o;
        const slope = Math.hypot(b.w / 2 + o, rh + o * rh / (b.w / 2)), sy = yt - o * rh / (b.w / 2);
        const n1 = new THREE.Vector3(rh, b.w / 2, 0).normalize(), n2 = new THREE.Vector3(-rh, b.w / 2, 0).normalize();
        roofTile.quad([ax1, sy, az1], [ax1, sy, az0], [xr, ry, az0], [xr, ry, az1], n1.toArray(), [[az1 / 3, 0], [az0 / 3, 0], [az0 / 3, slope / 3], [az1 / 3, slope / 3]], rc);
        roofTile.quad([ax0, sy, az0], [ax0, sy, az1], [xr, ry, az1], [xr, ry, az0], n2.toArray(), [[az0 / 3, 0], [az1 / 3, 0], [az1 / 3, slope / 3], [az0 / 3, slope / 3]], rc);
        W.tri([x0, yt, z1], [x1, yt, z1], [xr, ry, z1], [0, 0, 1], [[0, b.h / 3.2], [b.w / 4, b.h / 3.2], [b.w / 8, (b.h + rh) / 3.2]], col);
        W.tri([x1, yt, z0], [x0, yt, z0], [xr, ry, z0], [0, 0, -1], [[0, b.h / 3.2], [b.w / 4, b.h / 3.2], [b.w / 8, (b.h + rh) / 3.2]], col);
      }
    }
    // drzwi / witryna od strony ulicy
    if (b.facing && b.kind !== 'wall' && b.kind !== 'hall') {
      const [fx, fz] = b.facing;
      const fw = fx ? b.d : b.w; // szerokość ściany frontowej
      const cx = b.x + fx * (b.w / 2 + 0.04), cz = b.z + fz * (b.d / 2 + 0.04);
      const tx = fz, tz = -fx; // kierunek wzdłuż ściany (tak, by normalna szła na zewnątrz)
      if (b.kind === 'pawn' || b.kind === 'shop') {
        const hw = Math.min(fw - 1, 8) / 2;
        fronts[b.kind].quad([cx - tx * hw, b.y0, cz - tz * hw], [cx + tx * hw, b.y0, cz + tz * hw], [cx + tx * hw, b.y0 + 3.3, cz + tz * hw], [cx - tx * hw, b.y0 + 3.3, cz - tz * hw], [fx, 0, fz], [[0, 0], [1, 0], [1, 1], [0, 1]], WHITE);
      } else if (fw > 3) {
        const off = fw > 7 ? fw * 0.22 : 0, hw = 0.6;
        const dx = cx + tx * off, dz = cz + tz * off;
        doors.quad([dx - tx * hw, b.y0, dz - tz * hw], [dx + tx * hw, b.y0, dz + tz * hw], [dx + tx * hw, b.y0 + 2.3, dz + tz * hw], [dx - tx * hw, b.y0 + 2.3, dz - tz * hw], [fx, 0, fz], [[0, 0], [1, 0], [1, 1], [0, 1]], WHITE);
      }
    }
  }
  for (const [style, geo] of walls) root.add(new THREE.Mesh(geo.build(), lam({ map: TX.facadeTexture(style) })));
  if (!roofTile.empty) root.add(new THREE.Mesh(roofTile.build(), lam({ map: TX.roofTileTexture() })));
  if (!roofFlat.empty) root.add(new THREE.Mesh(roofFlat.build(), lam({ map: TX.roofFlatTexture() })));
  if (!doors.empty) root.add(new THREE.Mesh(doors.build(), lam({ map: TX.doorTexture() })));
  for (const k of ['pawn', 'shop']) if (!fronts[k].empty) root.add(new THREE.Mesh(fronts[k].build(), lam({ map: TX.shopfrontTexture(k) })));
}

// ------------------------------------------------------------------ drzewa (karty liści)
function crownGeo(type) {
  const geo = new Geo();
  const rnd = mulberry(type === 'oak' ? 11 : type === 'birch' ? 22 : 33);
  if (type === 'pine') {
    // warstwy krzyżujących się kart z gałęziami świerka
    const layers = [[1.4, 3.2, 3.4], [3.0, 2.7, 3.0], [4.4, 2.1, 2.6], [5.7, 1.5, 2.2], [6.8, 0.9, 1.8]];
    layers.forEach(([y, r, h], li) => {
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI + li * 0.5;
        const dx = Math.cos(a) * r, dz = Math.sin(a) * r;
        const n0 = [-dx / r * 0.7, 0.7, -dz / r * 0.7], n1 = [dx / r * 0.7, 0.7, dz / r * 0.7];
        geo.vert(-dx, y, -dz, ...n0, 0, 0, WHITE); geo.vert(dx, y, dz, ...n1, 1, 0, WHITE); geo.vert(dx * 0.1, y + h, dz * 0.1, 0, 1, 0, 0.6, 1, WHITE);
        geo.vert(-dx, y, -dz, ...n0, 0, 0, WHITE); geo.vert(dx * 0.1, y + h, dz * 0.1, 0, 1, 0, 0.6, 1, WHITE); geo.vert(-dx * 0.1, y + h, -dz * 0.1, 0, 1, 0, 0.4, 1, WHITE);
      }
      // poziomy "talerz" gałęzi, żeby z góry drzewo nie było puste
      const s = r * 0.9;
      geo.vert(-s, y + 0.4, -s, 0, 1, 0, 0, 0, WHITE); geo.vert(s, y + 0.4, s, 0, 1, 0, 1, 1, WHITE); geo.vert(s, y + 0.4, -s, 0, 1, 0, 1, 0, WHITE);
      geo.vert(-s, y + 0.4, -s, 0, 1, 0, 0, 0, WHITE); geo.vert(-s, y + 0.4, s, 0, 1, 0, 0, 1, WHITE); geo.vert(s, y + 0.4, s, 0, 1, 0, 1, 1, WHITE);
    });
    return geo.build();
  }
  const cy = type === 'birch' ? 6.2 : 5.0, rx = type === 'birch' ? 1.9 : 2.8, ry = type === 'birch' ? 2.6 : 2.3, size = type === 'birch' ? 3.2 : 4.0;
  const cards = type === 'birch' ? 9 : 10;
  const v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let k = 0; k < cards; k++) {
    const c = new THREE.Vector3((rnd() - 0.5) * 2 * rx * 0.55, cy + (rnd() - 0.5) * 2 * ry * 0.5, (rnd() - 0.5) * 2 * rx * 0.55);
    e.set((rnd() - 0.5) * 1.2, rnd() * Math.PI, (rnd() - 0.5) * 0.6); q.setFromEuler(e);
    const corners = [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]].map(([a, b, u, w]) => {
      v.set(a * size / 2, b * size / 2, 0).applyQuaternion(q).add(c);
      const n = v.clone().sub(new THREE.Vector3(0, cy - 0.6, 0)).normalize(); // normalne "kuliste" – miękkie światło
      return { p: v.toArray(), n: n.toArray(), uv: [u, w] };
    });
    for (const i of [0, 1, 2, 0, 2, 3]) geo.vert(...corners[i].p, ...corners[i].n, ...corners[i].uv, WHITE);
  }
  return geo.build();
}
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function buildTrees(root, map) {
  const byType = { oak: [], birch: [], pine: [] };
  for (const t of map.trees) (byType[t.type] || byType.oak).push(t);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  for (const [type, list] of Object.entries(byType)) {
    if (!list.length) continue;
    const leaves = new THREE.MeshLambertMaterial({ map: TX.foliageTexture(type), alphaTest: 0.45, side: THREE.DoubleSide });
    const crown = new THREE.InstancedMesh(crownGeo(type), leaves, list.length);
    const th = type === 'birch' ? 6.5 : type === 'pine' ? 2.2 : 4.2, tr = type === 'birch' ? 0.17 : type === 'pine' ? 0.28 : 0.3;
    const tg = new THREE.CylinderGeometry(tr * 0.6, tr, th, 7, 1, true).translate(0, th / 2 - 0.3, 0);
    const trunk = new THREE.InstancedMesh(tg, new THREE.MeshLambertMaterial({ map: TX.barkTexture(type) }), list.length);
    list.forEach((t, i) => {
      const h = (t.x * 12.9898 + t.z * 78.233) % 1;
      q.setFromAxisAngle(up, Math.abs(h) * 6.28);
      s.setScalar(t.s); p.set(t.x, t.y ?? 0, t.z);
      m4.compose(p, q, s); crown.setMatrixAt(i, m4); trunk.setMatrixAt(i, m4);
      const k = 0.82 + Math.abs((t.x * 3.1 + t.z * 1.7) % 0.3);
      crown.setColorAt(i, c.setRGB(k, k * (0.95 + Math.abs(h) * 0.1), k * 0.9));
    });
    crown.computeBoundingSphere(); trunk.computeBoundingSphere();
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
}

// ------------------------------------------------------------------ bazy
function buildBase(root, map, team, myTeam) {
  const b = map.bases[team];
  const police = team === 'police';
  const Y = b.y ?? 0;
  const lbl = (text, x, y, z, bg) => { const s = textSprite(text, { size: 40, bg, scale: 1.5 }); s.position.set(x, Y + y, z); root.add(s); };
  const accent = police ? 'rgba(29,78,216,0.9)' : 'rgba(127,29,29,0.9)';
  // plac bazy
  const geo = new Geo(), c = new THREE.Color(police ? 0xc4c8cf : 0xb3a99a);
  const x0 = b.x - b.halfW, x1 = b.x + b.halfW, z0 = b.z - b.halfD, z1 = b.z + b.halfD, y = Y + 0.05;
  geo.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [[x0 / 4, z1 / 4], [x1 / 4, z1 / 4], [x1 / 4, z0 / 4], [x0 / 4, z0 / 4]], c);
  root.add(new THREE.Mesh(geo.build(), lam({ map: TX.pavingTexture() })));
  lbl(police ? 'SIEDZIBA POLICJI' : 'KRYJÓWKA ZŁODZIEI', b.x, 22, b.z, accent);
  lbl('🔫 BROŃ', b.weaponShop.x, 10, b.weaponShop.z, accent);
  lbl('🚗 POJAZDY', b.vehicleShop.x, 10, b.vehicleShop.z, accent);
  lbl('🔧 GARAŻ', b.garage.x, 11, b.garage.z, accent);
  for (const z of [b.weaponShop.zone, b.vehicleShop.zone, b.garage.zone]) {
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
  }
}
