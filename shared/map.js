// Deterministyczny generator mapy v2: teren z górami i wzgórzami, miasta z dzielnicami,
// farmy, lasy, drogi dopasowane do terenu. Ten sam (seed, townCount) = ta sama mapa
// na serwerze i u każdego klienta.
//
// Układ: X = wschód, -Z = północ. Baza złodziei na północy (z < 0), policja na południu.
// Wysokość terenu: heightAt(map, x, z). Każdy obiekt ma y0 = wysokość podstawy.

import { mulberry32, clamp, lerp, dist, pointSegDist } from './geom.js';

export const TOWN_PRESETS = [
  { name: 'Stara Kuźnia',      character: 'Przemysłowe miasto z cegły i kominów', style: 'brick',   palette: [0x9c4a3c, 0x8a4030, 0xb0624f, 0x7d5a4e], ground: 0x8a8274, hMin: 8,  hMax: 16, districts: ['downtown', 'industrial', 'residential'], trees: 0.15 },
  { name: 'Zielony Gaj',       character: 'Wieś wśród sadów',                     style: 'plaster', palette: [0xf2e3c6, 0xe8d2a8, 0xd9c49a, 0xfaf3e0], ground: 0x7fa060, hMin: 5,  hMax: 8,  districts: ['residential', 'residential', 'downtown'], trees: 0.5 },
  { name: 'Portowo',           character: 'Kolorowe miasteczko rybackie',         style: 'plaster', palette: [0x4f86c6, 0xe07a5f, 0xf2cc8f, 0x81b29a], ground: 0xb7a98a, hMin: 6,  hMax: 12, districts: ['downtown', 'residential', 'industrial'], trees: 0.12 },
  { name: 'Wysokie Wieże',     character: 'Śródmieście z biurowcami',             style: 'office',  palette: [0x8d99ae, 0x6c7a90, 0xadb5bd, 0x5b6575], ground: 0x8e8e8e, hMin: 16, hMax: 40, districts: ['downtown', 'downtown', 'residential'], trees: 0.05 },
  { name: 'Piaskowa Dolina',   character: 'Osada z glinianych domów',             style: 'adobe',   palette: [0xe9c46a, 0xd4a373, 0xf4a261, 0xe6ccb2], ground: 0xcdb486, hMin: 5,  hMax: 9,  districts: ['residential', 'downtown'], trees: 0.05 },
  { name: 'Mglisty Bór',       character: 'Drewniane chaty w lesie',              style: 'wood',    palette: [0x6f4e37, 0x8b5e3c, 0x5c4033, 0xa0785a], ground: 0x5d7a4a, hMin: 5,  hMax: 9,  districts: ['residential', 'residential', 'downtown'], trees: 0.6 },
  { name: 'Słoneczna Przystań', character: 'Kurort z białymi willami',            style: 'plaster', palette: [0xffffff, 0xf8f9fa, 0xffd6a5, 0xcaf0f8], ground: 0x9fbf7f, hMin: 6,  hMax: 11, districts: ['residential', 'downtown', 'residential'], trees: 0.3 },
  { name: 'Kamienne Wzgórze',  character: 'Górnicze miasto na wzgórzu',           style: 'stone',   palette: [0x8a8a8a, 0x9e9e9e, 0x6e6e6e, 0xb5a28a], ground: 0x8f8f7a, hMin: 6,  hMax: 13, districts: ['downtown', 'residential', 'industrial'], trees: 0.15, hill: true },
];

const SHOP_NAMES = ['Sklep spożywczy', 'Jubiler', 'Elektronika', 'Stacja paliw', 'Apteka', 'Kiosk', 'Butik', 'Sklep myśliwski', 'Monopolowy', 'Kantor'];
export const ROAD_WIDTH = 12;
export const STREET_WIDTH = 11;
const BLOCK = 52; // rozstaw ulic w mieście

const BASE_LAYOUT = {
  spawn: [0, -15],
  weaponShop: { b: [-60, -48, 26, 16], zone: [-60, -33] },
  vehicleShop: { b: [60, -48, 26, 16], zone: [60, -33] },
  garage: { b: [-60, 18, 34, 16], zone: [-60, 30] },
  pads: [[-64, 42], [-52, 42], [-40, 42], [-28, 42]],
  helipad: [62, 28],
  jail: [0, -50, 26, 14],
  half: [115, 72],
  gateHalf: 30,
};

// ------------------------------------------------------------------ szum
function makeNoise(seed) {
  const r = mulberry32(seed ^ 0x9e3779b9);
  const perm = new Uint16Array(512), grad = new Float32Array(256);
  for (let i = 0; i < 256; i++) { perm[i] = i; grad[i] = r() * 2 - 1; }
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];
  const h = (x, z) => grad[perm[(perm[x & 255] + z) & 511]];
  const sm = (t) => t * t * (3 - 2 * t);
  const n2 = (x, z) => {
    const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
    const a = h(xi, zi), b = h(xi + 1, zi), c = h(xi, zi + 1), d = h(xi + 1, zi + 1);
    const u = sm(xf), v = sm(zf);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  };
  return (x, z, oct = 4) => { let s = 0, a = 1, f = 1, n = 0; for (let i = 0; i < oct; i++) { s += n2(x * f, z * f) * a; n += a; a *= 0.5; f *= 2.03; } return s / n; };
}
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function generateMap(opts = {}) {
  const seed = opts.seed ?? 1337;
  const townCount = clamp(Math.round(opts.townCount ?? 6), 5, 8);
  const half = opts.half ?? 1100;
  const rand = mulberry32(seed);
  const rr = (a, b) => lerp(a, b, rand());
  const ri = (a, b) => Math.floor(rr(a, b + 1));
  const noise = makeNoise(seed);

  const map = { seed, townCount, half, towns: [], roads: [], buildings: [], targets: [], cameras: [], trees: [], farms: [], fields: [], fences: [], props: [], bases: {}, links: [], colliders: [], sidewalks: [] };
  map.noise = noise;

  // ---------- 1. miasta w rzędach (bliżej siebie niż w v1) ----------
  const rows = Math.ceil(townCount / 2);
  const perRow = new Array(rows).fill(2);
  if (townCount % 2 === 1) perRow[Math.floor(rows / 2)] = 1;
  const presetOrder = shuffle([...TOWN_PRESETS.keys()], rand);
  // miasto na wzgórzu zawsze w grze (Kamienne Wzgórze)
  const hillIdx = presetOrder.indexOf(7);
  if (hillIdx >= townCount) { const k = ri(0, townCount - 1); [presetOrder[k], presetOrder[hillIdx]] = [presetOrder[hillIdx], presetOrder[k]]; }
  let tIdx = 0;
  const rowTowns = [];
  const zSpan = Math.min(620, half - 420);
  for (let r = 0; r < rows; r++) {
    const z = lerp(-zSpan, zSpan, rows === 1 ? 0.5 : r / (rows - 1)) + rr(-20, 20);
    const list = [];
    if (perRow[r] === 1) list.push(makeTown(tIdx++, rr(-60, 60), z));
    else {
      const off = (r % 2 === 0 ? 1 : -1) * rr(20, 70);
      list.push(makeTown(tIdx++, -320 + off + rr(-25, 25), z));
      list.push(makeTown(tIdx++, 320 + off + rr(-25, 25), z));
    }
    rowTowns.push(list);
  }
  function makeTown(i, x, z) {
    const p = TOWN_PRESETS[presetOrder[i]];
    const t = { id: i, name: p.name, character: p.character, style: p.style, palette: p.palette, ground: p.ground, hMin: p.hMin, hMax: p.hMax,
      treeDensity: p.trees, hill: !!p.hill, x: Math.round(x), z: Math.round(z), targets: [], districts: [], plateau: 0 };
    // dzielnice: rdzeń + 1..2 przyległe prostokąty (miasto nie jest kwadratem)
    const types = p.districts;
    const core = { type: types[0], cx: t.x, cz: t.z, hw: BLOCK * 1.5, hd: BLOCK * (rand() < 0.5 ? 1 : 1.5) };
    t.districts.push(core);
    const sides = shuffle([[1, 0], [-1, 0], [0, 1], [0, -1]], rand);
    const extra = Math.min(types.length - 1, 2);
    for (let k = 0; k < extra; k++) {
      const [sx, sz] = sides[k];
      const hw = sx ? BLOCK * (rand() < 0.5 ? 1 : 1.5) : BLOCK * (rand() < 0.5 ? 1 : 1.5);
      const hd = sz ? BLOCK * (rand() < 0.5 ? 1 : 1.5) : BLOCK;
      const cx = core.cx + sx * (core.hw + hw);
      const cz = core.cz + sz * (core.hd + hd) + (sx ? Math.round(rr(-1, 1)) * BLOCK * 0.5 : 0);
      t.districts.push({ type: types[k + 1], cx, cz, hw, hd });
    }
    t.minX = Math.min(...t.districts.map((d) => d.cx - d.hw)); t.maxX = Math.max(...t.districts.map((d) => d.cx + d.hw));
    t.minZ = Math.min(...t.districts.map((d) => d.cz - d.hd)); t.maxZ = Math.max(...t.districts.map((d) => d.cz + d.hd));
    t.half = Math.max(t.maxX - t.minX, t.maxZ - t.minZ) / 2;
    map.towns.push(t);
    return t;
  }

  // ---------- 2. bazy ----------
  map.bases.thieves = makeBase('thieves', 0, -half + 160, 1);
  map.bases.police = makeBase('police', 0, half - 160, -1);
  function makeBase(team, bx, bz, s) {
    const w = (lx, lz) => ({ x: bx + lx * s, z: bz + lz * s });
    const box = ([lx, lz, bw, bd]) => ({ ...w(lx, lz), w: bw, d: bd });
    const L = BASE_LAYOUT;
    const base = {
      team, x: bx, z: bz, s,
      spawn: w(...L.spawn),
      weaponShop: { ...box(L.weaponShop.b), zone: w(...L.weaponShop.zone) },
      vehicleShop: { ...box(L.vehicleShop.b), zone: w(...L.vehicleShop.zone) },
      garage: { ...box(L.garage.b), zone: w(...L.garage.zone) },
      pads: L.pads.map((p) => w(...p)),
      helipad: w(...L.helipad),
      gate: w(0, L.half[1]),
      halfW: L.half[0], halfD: L.half[1],
      facing: s > 0 ? 0 : Math.PI,
    };
    if (team === 'police') base.jail = box(L.jail);
    return base;
  }

  // ---------- 3. teren: wysokość "surowa" ----------
  const hillTown = map.towns.find((t) => t.hill);
  map.raw = (x, z) => {
    let h = noise(x / 420 + 11, z / 420 - 7, 4) * 26 + noise(x / 140, z / 140, 2) * 4;
    // góry na wschodnim i zachodnim skraju
    const edge = smoothstep(half * 0.5, half * 0.98, Math.abs(x)) + 0.6 * smoothstep(half * 0.75, half, Math.abs(z)) * smoothstep(250, 600, Math.abs(x));
    if (edge > 0) {
      const ridge = 1 - Math.abs(noise(x / 260 + 3, z / 260 + 5, 3));
      h += edge * (60 + ridge * ridge * 140);
    }
    if (hillTown) { // wzgórze pod miastem
      const d2 = (x - hillTown.x) ** 2 + (z - hillTown.z) ** 2;
      h += 58 * Math.exp(-d2 / (2 * 175 * 175));
    }
    return h;
  };
  for (const t of map.towns) {
    t.plateau = Math.round(map.raw(t.x, t.z) * 0.85 + (t.hill ? 4 : 0));
  }
  for (const team of ['thieves', 'police']) { const b = map.bases[team]; b.y = Math.round(map.raw(b.x, b.z) * 0.6); }

  // ---------- 4. sieć dróg ----------
  const linkSet = new Set();
  const addLink = (a, b, main) => {
    const k = a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`;
    if (linkSet.has(k)) return;
    linkSet.add(k); map.links.push({ a: a.id, b: b.id, main });
  };
  for (let r = 0; r < rows; r++) {
    const row = rowTowns[r];
    if (row.length === 2) addLink(row[0], row[1], false);
    if (r < rows - 1) {
      const next = rowTowns[r + 1];
      for (const t of row) addLink(t, nearest(t, next), true);
      for (const t of next) addLink(t, nearest(t, row), true);
    }
  }
  function nearest(t, list) { let best = list[0], bd = Infinity; for (const o of list) { const d = dist(t.x, t.z, o.x, o.z); if (d < bd) { bd = d; best = o; } } return best; }
  const addRoad = (ax, az, bx, bz, w, kind, from, to, main, ha, hb) => {
    const r = { id: map.roads.length, ax, az, bx, bz, w, kind, from, to, main, ha, hb };
    map.roads.push(r); return r;
  };
  for (const l of map.links) {
    const a = map.towns[l.a], b = map.towns[l.b];
    addRoad(a.x, a.z, b.x, b.z, ROAD_WIDTH, 'highway', a.id, b.id, l.main, a.plateau, b.plateau);
  }
  const baseLinks = [['thieves', rowTowns[0]], ['police', rowTowns[rows - 1]]];
  for (const [team, list] of baseLinks) {
    const g = map.bases[team].gate, by = map.bases[team].y;
    for (const t of list) addRoad(g.x, g.z, t.x, t.z, ROAD_WIDTH, 'highway', team, t.id, true, by, t.plateau);
  }
  for (const [team, rowIdx, nextIdx] of [['thieves', 0, 1], ['police', rows - 1, rows - 2]]) {
    if (rowTowns[rowIdx].length === 1 && rowTowns[nextIdx]) {
      const g = map.bases[team].gate, t = rowTowns[nextIdx][0];
      addRoad(g.x, g.z, t.x, t.z, ROAD_WIDTH, 'highway', team, t.id, true, map.bases[team].y, t.plateau);
    }
  }
  for (const team of ['thieves', 'police']) {
    const b = map.bases[team];
    addRoad(b.spawn.x, b.spawn.z, b.gate.x, b.gate.z, 14, 'base', team, team, false, b.y, b.y);
  }
  // ulice w dzielnicach (siatka co BLOCK)
  const streetKeys = new Set();
  for (const t of map.towns) {
    for (const d of t.districts) {
      for (let x = d.cx - d.hw; x <= d.cx + d.hw + 0.1; x += BLOCK) {
        const k = `v${t.id}:${Math.round(x)}:${Math.round(d.cz - d.hd)}`;
        if (!streetKeys.has(k)) { streetKeys.add(k); addRoad(x, d.cz - d.hd, x, d.cz + d.hd, STREET_WIDTH, 'street', t.id, t.id, false, t.plateau, t.plateau).town = t.id; }
      }
      for (let z = d.cz - d.hd; z <= d.cz + d.hd + 0.1; z += BLOCK) {
        const k = `h${t.id}:${Math.round(z)}:${Math.round(d.cx - d.hw)}`;
        if (!streetKeys.has(k)) { streetKeys.add(k); addRoad(d.cx - d.hw, z, d.cx + d.hw, z, STREET_WIDTH, 'street', t.id, t.id, false, t.plateau, t.plateau).town = t.id; }
      }
    }
  }

  // ---------- 5. wysokość końcowa (spłaszczenia pod miasta, bazy i drogi) ----------
  const highways = map.roads.filter((r) => r.kind === 'highway');
  map._hw = highways;
  buildHeight(map);

  // ---------- 6. fotoradary (max 5) ----------
  const maxCams = clamp(opts.maxSpeedCameras ?? 5, 0, 5);
  const candidates = highways.filter((r) => typeof r.from === 'number' && typeof r.to === 'number')
    .map((r) => ({ r, len: dist(r.ax, r.az, r.bx, r.bz) })).sort((a, b) => (b.r.main - a.r.main) || (b.len - a.len));
  for (const { r } of candidates.slice(0, maxCams)) {
    const mx = (r.ax + r.bx) / 2, mz = (r.az + r.bz) / 2;
    const len = dist(r.ax, r.az, r.bx, r.bz);
    const nx = -(r.bz - r.az) / len, nz = (r.bx - r.ax) / len;
    const cx = mx + nx * (ROAD_WIDTH / 2 + 2), cz = mz + nz * (ROAD_WIDTH / 2 + 2);
    map.cameras.push({ id: map.cameras.length, x: cx, z: cz, y: heightAt(map, cx, cz), roadId: r.id, rx: mx, rz: mz, from: r.from, to: r.to });
  }

  // ---------- 7. budynki ----------
  const hitsHighway = (x, z, rad) => highways.some((r) => pointSegDist(x, z, r.ax, r.az, r.bx, r.bz) < r.w / 2 + rad + 1.5);
  const inStreet = (t, x, z, hw, hd) => map.roads.some((r) => r.town === t.id && segRectGap(r, x, z, hw, hd) < r.w / 2 + 1.2);
  const occupied = []; // AABB budynków (dla kolizji między sobą)
  const overlaps = (x, z, hw, hd) => occupied.some((o) => Math.abs(o.x - x) < o.hw + hw + 0.2 && Math.abs(o.z - z) < o.hd + hd + 0.2);
  function addBuilding(t, x, z, w, d, h, color, kind, extra = {}) {
    const b = { id: map.buildings.length, x, z, w, d, h, color, kind, townId: t ? t.id : null, y0: t ? t.plateau : heightAt(map, x, z), style: t ? t.style : 'plaster', roof: 'flat', ...extra };
    if (extra.y0 != null) b.y0 = extra.y0;
    map.buildings.push(b);
    occupied.push({ x, z, hw: w / 2, hd: d / 2 });
    map.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, y0: b.y0, h: h + (b.roof === 'gable' ? Math.min(w, d) * 0.35 : 0), id: b.id });
    return b;
  }
  const candidatesT = new Map(); // townId -> budynki przy ulicy (kandydaci na cele)
  for (const t of map.towns) {
    const cand = [];
    candidatesT.set(t.id, cand);
    for (const d of t.districts) {
      for (let bx = d.cx - d.hw; bx < d.cx + d.hw - 1; bx += BLOCK) for (let bz = d.cz - d.hd; bz < d.cz + d.hd - 1; bz += BLOCK) {
        // kwartał [bx, bx+BLOCK] x [bz, bz+BLOCK] pomniejszony o ulicę + chodnik
        const m = STREET_WIDTH / 2 + 2.5;
        const x0 = bx + m, x1 = bx + BLOCK - m, z0 = bz + m, z1 = bz + BLOCK - m;
        map.sidewalks.push({ x0: bx + STREET_WIDTH / 2, x1: bx + BLOCK - STREET_WIDTH / 2, z0: bz + STREET_WIDTH / 2, z1: bz + BLOCK - STREET_WIDTH / 2, y: t.plateau, town: t.id });
        if (d.type === 'downtown') perimeterBlock(t, x0, x1, z0, z1, cand);
        else if (d.type === 'industrial') industrialBlock(t, x0, x1, z0, z1);
        else residentialBlock(t, x0, x1, z0, z1, cand);
      }
    }
  }
  // Kwartał śródmiejski: zwarta zabudowa obrzeżna (połączone kamienice), dziedziniec w środku.
  function perimeterBlock(t, x0, x1, z0, z1, cand) {
    const depth = rr(10, 13);
    const sides = [
      { along: 'x', a0: x0, a1: x1, fixed: z0 + depth / 2, nx: 0, nz: -1 },
      { along: 'x', a0: x0, a1: x1, fixed: z1 - depth / 2, nx: 0, nz: 1 },
      { along: 'z', a0: z0 + depth, a1: z1 - depth, fixed: x0 + depth / 2, nx: -1, nz: 0 },
      { along: 'z', a0: z0 + depth, a1: z1 - depth, fixed: x1 - depth / 2, nx: 1, nz: 0 },
    ];
    const tall = t.style === 'office';
    for (const s of sides) {
      let a = s.a0;
      while (a < s.a1 - 4) {
        let len = Math.min(rr(8, tall ? 20 : 14), s.a1 - a);
        if (s.a1 - (a + len) < 6) len = s.a1 - a;
        const c = a + len / 2;
        const x = s.along === 'x' ? c : s.fixed, z = s.along === 'x' ? s.fixed : c;
        const w = s.along === 'x' ? len : depth, dd = s.along === 'x' ? depth : len;
        a += len;
        if (hitsHighway(x, z, Math.max(w, dd) / 2) || inStreet(t, x, z, w / 2, dd / 2) || overlaps(x, z, w / 2 - 0.05, dd / 2 - 0.05)) continue;
        const h = Math.round(rr(t.hMin, t.hMax * (tall ? 1 : 1.25)));
        const b = addBuilding(t, x, z, w - 0.05, dd - 0.05, h, t.palette[ri(0, t.palette.length - 1)], 'house', { facing: [s.nx, s.nz], attached: true });
        if (len >= 9) cand.push(b);
      }
    }
    // dziedziniec: drzewa
    if (x1 - x0 > 2 * depth + 6 && rand() < 0.8) for (let k = 0; k < 3; k++) addTree((x0 + x1) / 2 + rr(-6, 6), (z0 + z1) / 2 + rr(-6, 6), 'oak', rr(0.7, 1.0));
  }
  function residentialBlock(t, x0, x1, z0, z1, cand) {
    const nx = Math.max(1, Math.round((x1 - x0) / 19)), nz = Math.max(1, Math.round((z1 - z0) / 19));
    const cw = (x1 - x0) / nx, cd = (z1 - z0) / nz;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const cx = x0 + cw * (i + 0.5), cz = z0 + cd * (j + 0.5);
      const w = Math.min(cw - 5, rr(8, 12)), d = Math.min(cd - 5, rr(8, 12));
      // dom przesunięty w stronę ulicy, z tyłu ogród
      const edgeX = i === 0 ? -1 : i === nx - 1 ? 1 : 0, edgeZ = j === 0 ? -1 : j === nz - 1 ? 1 : 0;
      const fx = edgeX || (edgeZ ? 0 : 1), fz = edgeX ? 0 : edgeZ;
      const x = cx + fx * (cw / 2 - w / 2 - 2), z = cz + fz * (cd / 2 - d / 2 - 2);
      if (hitsHighway(x, z, Math.max(w, d) / 2 + 1) || inStreet(t, x, z, w / 2, d / 2) || overlaps(x, z, w / 2, d / 2)) continue;
      if (rand() < t.treeDensity * 0.35) { addTree(cx, cz, rand() < 0.5 ? 'oak' : 'birch', rr(0.8, 1.2)); continue; }
      const gable = t.style !== 'adobe' && t.style !== 'office';
      const b = addBuilding(t, x, z, w, d, Math.round(rr(t.hMin * 0.6, Math.min(t.hMax, 9))), t.palette[ri(0, t.palette.length - 1)], 'house', { facing: [fx, fz], roof: gable ? 'gable' : 'flat', roofAxis: w > d ? 'x' : 'z' });
      cand.push(b);
      // ogród: drzewko i płot
      const gx = cx - fx * (cw / 2 - 3), gz = cz - fz * (cd / 2 - 3);
      if (rand() < 0.7) addTree(gx, gz, rand() < 0.5 ? 'oak' : 'birch', rr(0.6, 0.9));
      map.fences.push({ x: cx, z: cz, w: cw - 1.5, d: cd - 1.5, y: t.plateau, gapSide: [fx, fz] });
    }
  }
  function industrialBlock(t, x0, x1, z0, z1) {
    const n = rand() < 0.5 ? 1 : 2;
    for (let k = 0; k < n; k++) {
      const w = n === 1 ? x1 - x0 - 6 : (x1 - x0) / 2 - 5, d = z1 - z0 - rr(8, 14);
      const x = n === 1 ? (x0 + x1) / 2 : x0 + (k + 0.5) * (x1 - x0) / 2, z = (z0 + z1) / 2 + rr(-2, 2);
      if (hitsHighway(x, z, Math.max(w, d) / 2) || inStreet(t, x, z, w / 2, d / 2) || overlaps(x, z, w / 2, d / 2)) continue;
      addBuilding(t, x, z, w, d, Math.round(rr(7, 11)), [0x8d99a6, 0x7b8794, 0xa3a3a3, 0x9c6b4f][ri(0, 3)], 'hall', { style: 'industrial' });
      if (rand() < 0.6) map.props.push({ type: 'chimney', x: x + w / 2 - 2, z: z - d / 2 + 2, y: t.plateau, h: rr(18, 28) });
    }
  }

  // ---------- 8. cele napadów: lombard + 1..3 sklepy przy ulicach ----------
  for (const t of map.towns) {
    const cand = shuffle(candidatesT.get(t.id), rand);
    const want = ri(1, 3) + 1;
    const shopNames = shuffle([...SHOP_NAMES], rand);
    let placed = 0;
    for (const b of cand) {
      if (placed >= want) break;
      if (map.targets.some((o) => o.townId === t.id && dist(o.x, o.z, b.x, b.z) < 30)) continue;
      const [fx, fz] = b.facing;
      const zx = b.x + fx * (b.w / 2 + 3.2), zz = b.z + fz * (b.d / 2 + 3.2);
      if (resolveCircleRaw(map.colliders, zx, zz, 0.6) || hitsHighway(zx, zz, -4)) continue;
      const type = placed === 0 ? 'pawn' : 'shop';
      b.kind = type; b.h = Math.max(b.h, 6); b.roof = 'flat';
      const target = { id: map.targets.length, type, name: type === 'pawn' ? `Lombard „${t.name}”` : `${shopNames[placed - 1]} (${t.name})`,
        shortName: type === 'pawn' ? 'LOMBARD' : shopNames[placed - 1].toUpperCase(), townId: t.id, x: zx, z: zz, y: t.plateau, buildingId: b.id, face: [fx, fz] };
      map.targets.push(target); t.targets.push(target.id);
      placed++;
    }
    if (placed < 2) throw new Error(`Miasto ${t.name}: za mało celów napadu (${placed}). Zmień seed.`);
  }

  // ---------- 9. bazy: budynki i ogrodzenie ----------
  for (const team of ['thieves', 'police']) {
    const b = map.bases[team];
    const col = team === 'police' ? 0x2b4c7e : 0x3d3d3d;
    const nb = (x, z, w, d, h, c, kind, style) => addBuilding(null, x, z, w, d, h, c, kind, { y0: b.y, style, team });
    nb(b.weaponShop.x, b.weaponShop.z, b.weaponShop.w, b.weaponShop.d, 7, col, 'weaponShop', 'office');
    nb(b.vehicleShop.x, b.vehicleShop.z, b.vehicleShop.w, b.vehicleShop.d, 7, col, 'vehicleShop', 'office');
    nb(b.garage.x, b.garage.z, b.garage.w, b.garage.d, 8, team === 'police' ? 0x8d99ae : 0x5a4a3a, 'garage', 'industrial');
    const hw = b.halfW, hd = b.halfD, T = 1.2, g = BASE_LAYOUT.gateHalf;
    const wall = (lx, lz, w, d) => nb(b.x + lx * b.s, b.z + lz * b.s, w, d, 3, team === 'police' ? 0xced4da : 0x6c584c, 'wall', 'stone');
    wall(0, -hd, hw * 2, T); wall(-hw, 0, T, hd * 2); wall(hw, 0, T, hd * 2);
    wall(-(hw + g) / 2, hd, hw - g, T); wall((hw + g) / 2, hd, hw - g, T);
  }

  // ---------- 10. farmy, pola, lasy, drzewa ----------
  const forbidden = (x, z, m = 0) => {
    for (const t of map.towns) if (x > t.minX - 25 - m && x < t.maxX + 25 + m && z > t.minZ - 25 - m && z < t.maxZ + 25 + m) return true;
    for (const team of ['thieves', 'police']) { const b = map.bases[team]; if (Math.abs(x - b.x) < b.halfW + 20 + m && Math.abs(z - b.z) < b.halfD + 20 + m) return true; }
    if (Math.abs(x) > half - 15 || Math.abs(z) > half - 15) return true;
    return hitsHighway(x, z, 4 + m);
  };
  // farmy: zagroda (dom, stodoła, silos) + pola uprawne
  let farmTries = 0;
  while (map.farms.length < 8 && farmTries++ < 400) {
    const x = rr(-half * 0.6, half * 0.6), z = rr(-half * 0.75, half * 0.75);
    if (forbidden(x, z, 70)) continue;
    const slope = Math.abs(heightAt(map, x + 40, z) - heightAt(map, x - 40, z)) + Math.abs(heightAt(map, x, z + 40) - heightAt(map, x, z - 40));
    if (slope > 14) continue;
    if (map.farms.some((f) => dist(f.x, f.z, x, z) < 230)) continue;
    const y = heightAt(map, x, z);
    const farm = { x, z, y };
    map.farms.push(farm);
    addBuilding(null, x, z, 10, 8, 5, 0xf1e3c8, 'farmhouse', { y0: y, roof: 'gable', roofAxis: 'x', style: 'plaster' });
    addBuilding(null, x + 18, z + 2, 12, 16, 7, 0xa4342a, 'barn', { y0: y, roof: 'gable', roofAxis: 'z', style: 'wood' });
    map.props.push({ type: 'silo', x: x + 28, z: z - 6, y, h: 14 });
    map.colliders.push({ minX: x + 25, maxX: x + 31, minZ: z - 9, maxZ: z - 3, y0: y, h: 14, id: -1 });
    map.fences.push({ x: x + 8, z, w: 52, d: 36, y, gapSide: [0, 1] });
    const crops = ['wheat', 'green', 'plowed', 'corn', 'rapeseed'];
    for (let k = 0; k < 4; k++) {
      const ang = (k / 4) * Math.PI * 2 + rr(-0.3, 0.3);
      const fx = x + 8 + Math.cos(ang) * 75, fz = z + Math.sin(ang) * 65;
      const fw = rr(45, 70), fd = rr(35, 55);
      if (forbidden(fx, fz, Math.max(fw, fd) / 2)) continue;
      map.fields.push({ x: fx, z: fz, w: fw, d: fd, crop: crops[ri(0, crops.length - 1)], rot: rand() < 0.5 ? 0 : Math.PI / 2 });
    }
  }
  const inField = (x, z) => map.fields.some((f) => Math.abs(x - f.x) < f.w / 2 + 4 && Math.abs(z - f.z) < f.d / 2 + 4) || map.farms.some((f) => dist(x, z, f.x + 8, f.z) < 45);
  // lasy: skupiska
  for (let k = 0; k < 16; k++) {
    const cx = rr(-half * 0.9, half * 0.9), cz = rr(-half * 0.9, half * 0.9);
    if (forbidden(cx, cz, 10)) continue;
    const R = rr(50, 120), n = Math.round(R * 1.1);
    const mountain = Math.abs(cx) > half * 0.55;
    for (let i = 0; i < n; i++) {
      const a = rr(0, Math.PI * 2), d = Math.sqrt(rand()) * R;
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (forbidden(x, z) || inField(x, z)) continue;
      addTree(x, z, mountain || rand() < 0.35 ? 'pine' : rand() < 0.75 ? 'oak' : 'birch', rr(0.8, 1.5));
    }
  }
  // pojedyncze drzewa i aleje przy drogach
  for (let i = 0; i < 500; i++) {
    const x = rr(-half + 20, half - 20), z = rr(-half + 20, half - 20);
    if (forbidden(x, z) || inField(x, z)) continue;
    const h = heightAt(map, x, z);
    addTree(x, z, h > 70 ? 'pine' : rand() < 0.6 ? 'oak' : rand() < 0.5 ? 'pine' : 'birch', rr(0.8, 1.5));
  }
  for (const r of highways) {
    const len = dist(r.ax, r.az, r.bx, r.bz);
    if (rand() < 0.5) continue;
    const nx = -(r.bz - r.az) / len, nz = (r.bx - r.ax) / len;
    for (let s = 40; s < len - 40; s += 16) {
      const t = s / len;
      for (const side of [-1, 1]) {
        const x = lerp(r.ax, r.bx, t) + nx * side * (r.w / 2 + 6), z = lerp(r.az, r.bz, t) + nz * side * (r.w / 2 + 6);
        if (!forbidden(x, z, -10 + 6 - 4) && !inField(x, z) && !hitsHighway(x, z, 1)) addTree(x, z, 'birch', rr(0.9, 1.1));
      }
    }
  }
  function addTree(x, z, type, s) {
    const y = heightAt(map, x, z);
    map.trees.push({ x, z, y, s, type });
    map.colliders.push({ minX: x - 0.4 * s, maxX: x + 0.4 * s, minZ: z - 0.4 * s, maxZ: z + 0.4 * s, y0: y, h: 6 * s, id: -2, tree: true });
  }

  buildGrid(map);
  return map;
}

function segRectGap(r, x, z, hw, hd) {
  // odległość odcinka ulicy (osiowego) od prostokąta
  const minX = Math.min(r.ax, r.bx), maxX = Math.max(r.ax, r.bx), minZ = Math.min(r.az, r.bz), maxZ = Math.max(r.az, r.bz);
  const dx = Math.max(0, Math.max(minX - (x + hw), (x - hw) - maxX));
  const dz = Math.max(0, Math.max(minZ - (z + hd), (z - hd) - maxZ));
  return Math.hypot(dx, dz);
}

function resolveCircleRaw(cols, x, z, r) {
  for (const c of cols) {
    const px = clamp(x, c.minX, c.maxX), pz = clamp(z, c.minZ, c.maxZ);
    if ((x - px) ** 2 + (z - pz) ** 2 < r * r) return true;
  }
  return false;
}

function shuffle(arr, rand) {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}

// ------------------------------------------------------------------ wysokość terenu
// Siatka wysokości 4 m (szybka interpolacja). Spłaszczenia: miasta, bazy, drogi.
const HCELL = 4;
function buildHeight(map) {
  const H = map.half, n = Math.ceil((H * 2) / HCELL) + 1;
  const data = new Float32Array(n * n);
  const towns = map.towns, hw = map._hw;
  for (let j = 0; j < n; j++) {
    const z = -H + j * HCELL;
    for (let i = 0; i < n; i++) {
      const x = -H + i * HCELL;
      let h = map.raw(x, z);
      for (const t of towns) {
        const dx = Math.max(0, t.minX - 12 - x, x - t.maxX - 12), dz = Math.max(0, t.minZ - 12 - z, z - t.maxZ - 12);
        const d = Math.hypot(dx, dz);
        if (d < 90) h = lerp(t.plateau, h, smoothstep(0, 90, d));
      }
      for (const team of ['thieves', 'police']) {
        const b = map.bases[team];
        const dx = Math.max(0, Math.abs(x - b.x) - b.halfW - 10), dz = Math.max(0, Math.abs(z - b.z) - b.halfD - 10);
        const d = Math.hypot(dx, dz);
        if (d < 80) h = lerp(b.y, h, smoothstep(0, 80, d));
      }
      for (const r of hw) {
        const vx = r.bx - r.ax, vz = r.bz - r.az, len2 = vx * vx + vz * vz;
        let t = ((x - r.ax) * vx + (z - r.az) * vz) / len2; t = clamp(t, 0, 1);
        const d = Math.hypot(x - (r.ax + vx * t), z - (r.az + vz * t));
        if (d > 40) continue;
        // profil drogi: łagodne przejście + lekkie podążanie za terenem w środku odcinka
        const lin = lerp(r.ha, r.hb, t);
        const mid = Math.sin(t * Math.PI);
        const follow = lerp(lin, map.raw(r.ax + vx * t, r.az + vz * t), 0.35 * mid);
        h = lerp(follow, h, smoothstep(r.w / 2 + 2, 40, d));
      }
      // wnętrze miast i baz idealnie płaskie (drogi nie mogą go podnieść)
      for (const t of towns) if (x > t.minX - 12 && x < t.maxX + 12 && z > t.minZ - 12 && z < t.maxZ + 12) h = t.plateau;
      for (const team of ['thieves', 'police']) { const b = map.bases[team]; if (Math.abs(x - b.x) < b.halfW + 10 && Math.abs(z - b.z) < b.halfD + 10) h = b.y; }
      data[j * n + i] = h;
    }
  }
  map.hgrid = { n, data };
}

export function heightAt(map, x, z) {
  const g = map.hgrid; if (!g) return 0;
  const H = map.half;
  const fx = clamp((x + H) / HCELL, 0, g.n - 1.001), fz = clamp((z + H) / HCELL, 0, g.n - 1.001);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const d = g.data, n = g.n;
  return lerp(lerp(d[j * n + i], d[j * n + i + 1], u), lerp(d[(j + 1) * n + i], d[(j + 1) * n + i + 1], u), v);
}

// Normalna terenu (do przechylania pojazdów).
export function slopeAt(map, x, z, s = 1.5) {
  const hx = heightAt(map, x + s, z) - heightAt(map, x - s, z);
  const hz = heightAt(map, x, z + s) - heightAt(map, x, z - s);
  return { dx: hx / (2 * s), dz: hz / (2 * s) };
}

// ------------------------------------------------------------------ siatka przestrzenna
const CELL = 50;
function buildGrid(map) {
  const n = Math.ceil((map.half * 2) / CELL);
  map.grid = { n, cols: new Map(), roads: new Map() };
  const key = (i, j) => i * 1000 + j;
  const cellOf = (v) => clamp(Math.floor((v + map.half) / CELL), 0, n - 1);
  for (const c of map.colliders) {
    for (let i = cellOf(c.minX); i <= cellOf(c.maxX); i++) for (let j = cellOf(c.minZ); j <= cellOf(c.maxZ); j++) {
      const k = key(i, j); if (!map.grid.cols.has(k)) map.grid.cols.set(k, []); map.grid.cols.get(k).push(c);
    }
  }
  for (const r of map.roads) {
    const minX = Math.min(r.ax, r.bx) - r.w, maxX = Math.max(r.ax, r.bx) + r.w;
    const minZ = Math.min(r.az, r.bz) - r.w, maxZ = Math.max(r.az, r.bz) + r.w;
    for (let i = cellOf(minX); i <= cellOf(maxX); i++) for (let j = cellOf(minZ); j <= cellOf(maxZ); j++) {
      const cx = (i + 0.5) * CELL - map.half, cz = (j + 0.5) * CELL - map.half;
      if (pointSegDist(cx, cz, r.ax, r.az, r.bx, r.bz) > CELL * 0.75 + r.w) continue;
      const k = key(i, j); if (!map.grid.roads.has(k)) map.grid.roads.set(k, []); map.grid.roads.get(k).push(r);
    }
  }
  map._cellKey = (x, z) => key(cellOf(x), cellOf(z));
  map._cellOf = cellOf; map._key = key;
}

export function collidersNear(map, x, z) {
  return map.grid.cols.get(map._cellKey(x, z)) || [];
}

// Kolidery w prostokącie (do raycastów).
export function collidersInBox(map, minX, minZ, maxX, maxZ) {
  const out = new Set();
  for (let i = map._cellOf(minX); i <= map._cellOf(maxX); i++) for (let j = map._cellOf(minZ); j <= map._cellOf(maxZ); j++) {
    const l = map.grid.cols.get(map._key(i, j)); if (l) for (const c of l) out.add(c);
  }
  return out;
}

export function isOnRoad(map, x, z) {
  const list = map.grid.roads.get(map._cellKey(x, z));
  if (list) for (const r of list) if (pointSegDist(x, z, r.ax, r.az, r.bx, r.bz) <= r.w / 2 + 0.5) return true;
  for (const t of map.towns) if (x > t.minX && x < t.maxX && z > t.minZ && z < t.maxZ) return true; // miasto: utwardzone
  for (const team of ['thieves', 'police']) { const b = map.bases[team]; if (Math.abs(x - b.x) < b.halfW && Math.abs(z - b.z) < b.halfD) return true; }
  return false;
}

// Rozpycha okrąg (x,z,r) z przeszkód, których wierzch jest wyżej niż y (y = wysokość bezwzględna; null = przy ziemi).
export function resolveCircle(map, x, z, r, y = null) {
  let hit = false, nx = 0, nz = 0;
  for (let iter = 0; iter < 2; iter++) {
    const list = collidersNear(map, x, z);
    for (const c of list) {
      if (y != null && y > c.y0 + c.h) continue;
      const px = clamp(x, c.minX, c.maxX), pz = clamp(z, c.minZ, c.maxZ);
      const dx = x - px, dz = z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      hit = true;
      if (d2 > 1e-6) {
        const d = Math.sqrt(d2), push = r - d;
        x += (dx / d) * push; z += (dz / d) * push; nx = dx / d; nz = dz / d;
      } else {
        const opts = [[x - c.minX, -1, 0], [c.maxX - x, 1, 0], [z - c.minZ, 0, -1], [c.maxZ - z, 0, 1]].sort((a, b) => a[0] - b[0]);
        const [pen, ox, oz] = opts[0];
        x += ox * (pen + r); z += oz * (pen + r); nx = ox; nz = oz;
      }
    }
  }
  const lim = map.half - 5;
  if (x < -lim || x > lim || z < -lim || z > lim) { hit = true; x = clamp(x, -lim, lim); z = clamp(z, -lim, lim); }
  return { x, z, hit, nx, nz };
}

export function townAt(map, x, z) {
  for (const t of map.towns) if (x > t.minX - 10 && x < t.maxX + 10 && z > t.minZ - 10 && z < t.maxZ + 10) return t;
  return null;
}

export function nearestTown(map, x, z) {
  let best = null, bd = Infinity;
  for (const t of map.towns) { const d = dist(x, z, t.x, t.z); if (d < bd) { bd = d; best = t; } }
  return best;
}

export function inBase(map, team, x, z, margin = 0) {
  const b = map.bases[team];
  return Math.abs(x - b.x) < b.halfW + margin && Math.abs(z - b.z) < b.halfD + margin;
}

export function adjacency(map) {
  const adj = new Map();
  const add = (a, b) => { if (!adj.has(a)) adj.set(a, new Set()); if (!adj.has(b)) adj.set(b, new Set()); adj.get(a).add(b); adj.get(b).add(a); };
  for (const r of map.roads) if (r.kind === 'highway') add(r.from, r.to);
  return adj;
}

// Czy odcinek A→B (3D) przecina teren? (do blokowania strzałów przez wzgórza)
export function terrainBlocks(map, ax, ay, az, bx, by, bz, step = 6) {
  const len = Math.hypot(bx - ax, by - ay, bz - az);
  const n = Math.floor(len / step);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const x = ax + (bx - ax) * t, y = ay + (by - ay) * t, z = az + (bz - az) * t;
    if (y < heightAt(map, x, z) - 0.3) return true;
  }
  return false;
}
