// Deterministyczny generator mapy. Ten sam (seed, townCount) daje identyczną mapę
// na serwerze i u każdego klienta, więc przez sieć wysyłamy tylko te dwie liczby.
//
// Układ współrzędnych: X = wschód, -Z = północ. Baza złodziei na północy (z < 0),
// siedziba policji na południu (z > 0). Jednostka = 1 metr.

import { mulberry32, clamp, lerp, dist, pointSegDist } from './geom.js';

export const TOWN_PRESETS = [
  { name: 'Stara Kuźnia',     character: 'Przemysłowe miasteczko z cegły i kominów',    palette: [0x9c4a3c, 0x7d3b30, 0xb0624f, 0x6b5a4e], ground: 0x8a8274, hMin: 6,  hMax: 14, trees: 0.1 },
  { name: 'Zielony Gaj',      character: 'Senna wieś wśród sadów',                       palette: [0xf2e3c6, 0xe8d2a8, 0xd9c49a, 0xfaf3e0], ground: 0x7fb069, hMin: 4,  hMax: 7,  trees: 0.45 },
  { name: 'Portowo',          character: 'Kolorowe miasteczko rybackie',                 palette: [0x4f86c6, 0xe07a5f, 0xf2cc8f, 0x81b29a], ground: 0xc9b98f, hMin: 5,  hMax: 10, trees: 0.08 },
  { name: 'Wysokie Wieże',    character: 'Śródmieście z biurowcami',                     palette: [0x8d99ae, 0x5c677d, 0xadb5bd, 0x495057], ground: 0x9a9a9a, hMin: 14, hMax: 32, trees: 0.03 },
  { name: 'Piaskowa Dolina',  character: 'Pustynna osada z glinianych domów',            palette: [0xe9c46a, 0xd4a373, 0xf4a261, 0xe6ccb2], ground: 0xdcc38f, hMin: 4,  hMax: 8,  trees: 0.04 },
  { name: 'Mglisty Bór',      character: 'Drewniane chaty w gęstym lesie',               palette: [0x6f4e37, 0x8b5e3c, 0x5c4033, 0xa0785a], ground: 0x55784a, hMin: 4,  hMax: 8,  trees: 0.6 },
  { name: 'Słoneczna Przystań', character: 'Kurort z białymi willami',                   palette: [0xffffff, 0xf8f9fa, 0xffd6a5, 0xcaf0f8], ground: 0xa8c686, hMin: 5,  hMax: 9,  trees: 0.25 },
  { name: 'Kamienne Wzgórze', character: 'Górnicze miasteczko z szarego kamienia',       palette: [0x7a7a7a, 0x9e9e9e, 0x5e5e5e, 0xb5a28a], ground: 0x8f8f7a, hMin: 5,  hMax: 11, trees: 0.12 },
];

const SHOP_NAMES = ['Sklep spożywczy', 'Jubiler', 'Elektronika', 'Stacja paliw', 'Apteka', 'Kiosk', 'Butik', 'Sklep z bronią myśliwską'];

export const ROAD_WIDTH = 12;
export const STREET_WIDTH = 10;
export const TOWN_HALF = 90; // miasteczko ma 180 x 180 m

// Lokalny układ bazy (przód = +z lokalnie, w stronę środka mapy).
const BASE_LAYOUT = {
  spawn: [0, -15],
  weaponShop: { b: [-60, -48, 26, 16], zone: [-60, -33] },
  vehicleShop: { b: [60, -48, 26, 16], zone: [60, -33] },
  garage: { b: [-60, 18, 34, 16], zone: [-60, 30] },
  pads: [[-64, 42], [-52, 42], [-40, 42], [-28, 42]],
  helipad: [62, 28],
  jail: [0, -50, 26, 14], // tylko policja: cela (bez kolizji, serwer pilnuje zamkniętych)
  half: [115, 72],
  gateHalf: 30,
};

export function generateMap(opts = {}) {
  const seed = opts.seed ?? 1337;
  const townCount = clamp(Math.round(opts.townCount ?? 6), 5, 8);
  const half = opts.half ?? 1250;
  const rand = mulberry32(seed);
  const rr = (a, b) => lerp(a, b, rand());
  const ri = (a, b) => Math.floor(rr(a, b + 1));

  const map = { seed, townCount, half, towns: [], roads: [], buildings: [], targets: [], cameras: [], trees: [], bases: {}, links: [], colliders: [] };

  // ---------- 1. Rozmieszczenie miasteczek w rzędach ----------
  const rows = Math.ceil(townCount / 2);
  const perRow = new Array(rows).fill(2);
  if (townCount % 2 === 1) perRow[Math.floor(rows / 2)] = 1;
  const presetOrder = shuffle([...TOWN_PRESETS.keys()], rand);
  let tIdx = 0;
  const rowTowns = [];
  for (let r = 0; r < rows; r++) {
    const z = lerp(-720, 720, rows === 1 ? 0.5 : r / (rows - 1)) + rr(-30, 30);
    const list = [];
    if (perRow[r] === 1) list.push(makeTown(tIdx++, rr(-80, 80), z));
    else {
      const off = (r % 2 === 0 ? 1 : -1) * rr(40, 110);
      list.push(makeTown(tIdx++, -430 + off + rr(-40, 40), z));
      list.push(makeTown(tIdx++, 430 + off + rr(-40, 40), z));
    }
    rowTowns.push(list);
  }
  function makeTown(i, x, z) {
    const p = TOWN_PRESETS[presetOrder[i]];
    const t = { id: i, name: p.name, character: p.character, palette: p.palette, ground: p.ground, hMin: p.hMin, hMax: p.hMax, treeDensity: p.trees, x: Math.round(x), z: Math.round(z), half: TOWN_HALF, targets: [] };
    map.towns.push(t);
    return t;
  }

  // ---------- 2. Bazy ----------
  map.bases.thieves = makeBase('thieves', 0, -half + 190, 1);
  map.bases.police = makeBase('police', 0, half - 190, -1);
  function makeBase(team, bx, bz, s) {
    // s = +1: przód bazy w +z (złodzieje); s = -1: obrót o 180° (policja)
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
      facing: s > 0 ? 0 : Math.PI, // yaw dla pojazdów na stanowiskach (przodem do wyjazdu)
    };
    if (team === 'police') base.jail = box(L.jail);
    return base;
  }

  // ---------- 3. Sieć dróg ----------
  const linkSet = new Set();
  const addLink = (a, b, main) => {
    const k = a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`;
    if (linkSet.has(k)) return;
    linkSet.add(k);
    map.links.push({ a: a.id, b: b.id, main });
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
  function nearest(t, list) {
    let best = list[0], bd = Infinity;
    for (const o of list) { const d = dist(t.x, t.z, o.x, o.z); if (d < bd) { bd = d; best = o; } }
    return best;
  }
  const townById = (id) => map.towns[id];
  for (const l of map.links) {
    const a = townById(l.a), b = townById(l.b);
    map.roads.push({ id: map.roads.length, ax: a.x, az: a.z, bx: b.x, bz: b.z, w: ROAD_WIDTH, kind: 'highway', from: a.id, to: b.id, main: l.main });
  }
  // Drogi z baz do miasteczek z pierwszego/ostatniego rzędu (każda baza ma ≥2 wyjazdy).
  for (const t of rowTowns[0]) {
    const g = map.bases.thieves.gate;
    map.roads.push({ id: map.roads.length, ax: g.x, az: g.z, bx: t.x, bz: t.z, w: ROAD_WIDTH, kind: 'highway', from: 'thieves', to: t.id, main: true });
  }
  for (const t of rowTowns[rows - 1]) {
    const g = map.bases.police.gate;
    map.roads.push({ id: map.roads.length, ax: g.x, az: g.z, bx: t.x, bz: t.z, w: ROAD_WIDTH, kind: 'highway', from: 'police', to: t.id, main: true });
  }
  // Jeśli w rzędzie skrajnym jest tylko jedno miasteczko – druga droga z bazy do rzędu obok.
  for (const [team, rowIdx, nextIdx] of [['thieves', 0, 1], ['police', rows - 1, rows - 2]]) {
    if (rowTowns[rowIdx].length === 1 && rowTowns[nextIdx]) {
      const g = map.bases[team].gate; const t = rowTowns[nextIdx][0];
      map.roads.push({ id: map.roads.length, ax: g.x, az: g.z, bx: t.x, bz: t.z, w: ROAD_WIDTH, kind: 'highway', from: team, to: t.id, main: true });
    }
  }
  // Wjazd do bazy: krótki odcinek od środka do bramy.
  for (const team of ['thieves', 'police']) {
    const b = map.bases[team];
    map.roads.push({ id: map.roads.length, ax: b.spawn.x, az: b.spawn.z, bx: b.gate.x, bz: b.gate.z, w: 14, kind: 'base', from: team, to: team, main: false });
  }

  // Ulice w miasteczkach: siatka 3 x 3.
  const STREET_OFF = [-55, 0, 55];
  for (const t of map.towns) {
    for (const o of STREET_OFF) {
      map.roads.push({ id: map.roads.length, ax: t.x - TOWN_HALF, az: t.z + o, bx: t.x + TOWN_HALF, bz: t.z + o, w: STREET_WIDTH, kind: 'street', town: t.id });
      map.roads.push({ id: map.roads.length, ax: t.x + o, az: t.z - TOWN_HALF, bx: t.x + o, bz: t.z + TOWN_HALF, w: STREET_WIDTH, kind: 'street', town: t.id });
    }
  }

  // ---------- 4. Fotoradary (max 5) na głównych trasach międzymiastowych ----------
  const maxCams = clamp(opts.maxSpeedCameras ?? 5, 0, 5);
  const candidates = map.roads
    .filter((r) => r.kind === 'highway' && typeof r.from === 'number' && typeof r.to === 'number')
    .map((r) => ({ r, len: dist(r.ax, r.az, r.bx, r.bz) }))
    .sort((a, b) => (b.r.main - a.r.main) || (b.len - a.len));
  for (const { r } of candidates.slice(0, maxCams)) {
    const mx = (r.ax + r.bx) / 2, mz = (r.az + r.bz) / 2;
    const len = dist(r.ax, r.az, r.bx, r.bz);
    const nx = -(r.bz - r.az) / len, nz = (r.bx - r.ax) / len; // normalna – słupek na poboczu
    map.cameras.push({ id: map.cameras.length, x: mx + nx * (ROAD_WIDTH / 2 + 2), z: mz + nz * (ROAD_WIDTH / 2 + 2), roadId: r.id, rx: mx, rz: mz, from: r.from, to: r.to });
  }

  // ---------- 5. Budynki w miasteczkach + cele napadów ----------
  const highways = map.roads.filter((r) => r.kind === 'highway');
  const hitsHighway = (x, z, rad) => highways.some((r) => pointSegDist(x, z, r.ax, r.az, r.bx, r.bz) < r.w / 2 + rad + 1);
  // Działki: przedziały między ulicami.
  const bands = [[-TOWN_HALF, -55], [-55, 0], [0, 55], [55, TOWN_HALF]];
  for (const t of map.towns) {
    const lots = [];
    for (const [x0, x1] of bands) for (const [z0, z1] of bands) {
      const lx0 = x0 + STREET_WIDTH / 2 + 2, lx1 = x1 - STREET_WIDTH / 2 - 2;
      const lz0 = z0 + STREET_WIDTH / 2 + 2, lz1 = z1 - STREET_WIDTH / 2 - 2;
      const nx = Math.max(1, Math.round((lx1 - lx0) / 22)), nz = Math.max(1, Math.round((lz1 - lz0) / 22));
      const cw = (lx1 - lx0) / nx, cd = (lz1 - lz0) / nz;
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const cx = lx0 + cw * (i + 0.5), cz = lz0 + cd * (j + 0.5);
        lots.push({ lx: cx, lz: cz, cw, cd, inner: Math.abs(cx) < 55 && Math.abs(cz) < 55 });
      }
    }
    shuffle(lots, rand);
    const targetCount = ri(1, 3) + 1; // 1 lombard + 1..3 sklepy
    const shopNames = shuffle([...SHOP_NAMES], rand);
    let placedTargets = 0;
    for (const lot of lots) {
      const wx = t.x + lot.lx, wz = t.z + lot.lz;
      const bw = Math.min(lot.cw - 4, rr(10, 17)), bd = Math.min(lot.cd - 4, rr(10, 17));
      if (hitsHighway(wx, wz, Math.max(bw, bd) / 2)) {
        if (rand() < t.treeDensity + 0.2) map.trees.push({ x: wx + rr(-3, 3), z: wz + rr(-3, 3), s: rr(0.8, 1.3) });
        continue;
      }
      const isTarget = placedTargets < targetCount && lot.inner;
      if (!isTarget && rand() < t.treeDensity * 0.5) { // park / sad
        for (let k = 0; k < 3; k++) map.trees.push({ x: wx + rr(-lot.cw / 3, lot.cw / 3), z: wz + rr(-lot.cd / 3, lot.cd / 3), s: rr(0.8, 1.4) });
        continue;
      }
      const h = isTarget ? 7 : rr(t.hMin, t.hMax);
      const color = t.palette[ri(0, t.palette.length - 1)];
      const b = addBuilding(wx, wz, bw, bd, h, color, isTarget ? (placedTargets === 0 ? 'pawn' : 'shop') : 'house', t.id);
      if (isTarget) {
        // Strefa napadu przed wejściem: po stronie najbliższej ulicy.
        const sx = nearestStreet(lot.lx), sz = nearestStreet(lot.lz);
        let zx = wx, zz = wz, face;
        if (Math.abs(sx - lot.lx) < Math.abs(sz - lot.lz)) { const dir = Math.sign(sx - lot.lx) || 1; zx = wx + dir * (bw / 2 + 3); face = dir > 0 ? 'E' : 'W'; }
        else { const dir = Math.sign(sz - lot.lz) || 1; zz = wz + dir * (bd / 2 + 3); face = dir > 0 ? 'S' : 'N'; }
        const type = placedTargets === 0 ? 'pawn' : 'shop';
        const target = { id: map.targets.length, type, name: type === 'pawn' ? `Lombard „${t.name}”` : `${shopNames[placedTargets - 1]} (${t.name})`, shortName: type === 'pawn' ? 'LOMBARD' : shopNames[placedTargets - 1].toUpperCase(), townId: t.id, x: zx, z: zz, buildingId: b.id, face };
        map.targets.push(target);
        t.targets.push(target.id);
        placedTargets++;
      }
    }
    if (placedTargets < 2) throw new Error(`Miasteczko ${t.name}: za mało celów napadu (${placedTargets}). Zmień seed.`);
  }
  function nearestStreet(v) {
    let best = 0, bd = Infinity;
    for (const o of STREET_OFF) { const d = Math.abs(o - v); if (d < bd) { bd = d; best = o; } }
    return best;
  }
  function addBuilding(x, z, w, d, h, color, kind, townId) {
    const b = { id: map.buildings.length, x, z, w, d, h, color, kind, townId };
    map.buildings.push(b);
    map.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, h, id: b.id });
    return b;
  }

  // Budynki w bazach + ogrodzenie (z bramą od frontu).
  for (const team of ['thieves', 'police']) {
    const b = map.bases[team];
    const col = team === 'police' ? 0x2b4c7e : 0x3d3d3d;
    addBuilding(b.weaponShop.x, b.weaponShop.z, b.weaponShop.w, b.weaponShop.d, 7, col, 'weaponShop', team);
    addBuilding(b.vehicleShop.x, b.vehicleShop.z, b.vehicleShop.w, b.vehicleShop.d, 7, col, 'vehicleShop', team);
    addBuilding(b.garage.x, b.garage.z, b.garage.w, b.garage.d, 8, team === 'police' ? 0x8d99ae : 0x5a4a3a, 'garage', team);
    const hw = b.halfW, hd = b.halfD, T = 1.2, g = BASE_LAYOUT.gateHalf;
    const wall = (lx, lz, w, d) => addBuilding(b.x + lx * b.s, b.z + lz * b.s, w, d, 3, team === 'police' ? 0xced4da : 0x6c584c, 'wall', team);
    wall(0, -hd, hw * 2, T);                // tył
    wall(-hw, 0, T, hd * 2);                // bok
    wall(hw, 0, T, hd * 2);                 // bok
    wall(-(hw + g) / 2, hd, hw - g, T);     // front lewy
    wall((hw + g) / 2, hd, hw - g, T);      // front prawy
  }

  // ---------- 6. Drzewa poza miastami ----------
  const forbidden = (x, z) => {
    for (const t of map.towns) if (Math.abs(x - t.x) < TOWN_HALF + 8 && Math.abs(z - t.z) < TOWN_HALF + 8) return true;
    for (const team of ['thieves', 'police']) { const b = map.bases[team]; if (Math.abs(x - b.x) < b.halfW + 15 && Math.abs(z - b.z) < b.halfD + 15) return true; }
    return hitsHighway(x, z, 3);
  };
  for (let i = 0; i < 650; i++) {
    const x = rr(-half + 20, half - 20), z = rr(-half + 20, half - 20);
    if (!forbidden(x, z)) map.trees.push({ x, z, s: rr(0.8, 1.6) });
  }

  buildGrid(map);
  return map;
}

function shuffle(arr, rand) {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}

// ---------- Siatka przestrzenna: szybkie kolizje i test "czy na drodze" ----------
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
}

export function collidersNear(map, x, z) {
  return map.grid.cols.get(map._cellKey(x, z)) || [];
}

export function isOnRoad(map, x, z) {
  const list = map.grid.roads.get(map._cellKey(x, z));
  if (!list) return false;
  for (const r of list) if (pointSegDist(x, z, r.ax, r.az, r.bx, r.bz) <= r.w / 2 + 0.5) return true;
  // Wnętrze baz liczymy jako utwardzone.
  for (const team of ['thieves', 'police']) { const b = map.bases[team]; if (Math.abs(x - b.x) < b.halfW && Math.abs(z - b.z) < b.halfD) return true; }
  return false;
}

// Rozpycha okrąg (x,z,r) z budynków niższych niż y+wysokość. Zwraca {x,z,hit,nx,nz}.
export function resolveCircle(map, x, z, r, y = 0) {
  let hit = false, nx = 0, nz = 0;
  for (let iter = 0; iter < 2; iter++) {
    const list = collidersNear(map, x, z);
    for (const c of list) {
      if (y > c.h) continue;
      const px = clamp(x, c.minX, c.maxX), pz = clamp(z, c.minZ, c.maxZ);
      const dx = x - px, dz = z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      hit = true;
      if (d2 > 1e-6) {
        const d = Math.sqrt(d2); const push = r - d;
        x += (dx / d) * push; z += (dz / d) * push; nx = dx / d; nz = dz / d;
      } else {
        // środek wewnątrz – wypchnij najkrótszą drogą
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
  for (const t of map.towns) if (Math.abs(x - t.x) <= TOWN_HALF + 10 && Math.abs(z - t.z) <= TOWN_HALF + 10) return t;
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

// Graf połączeń (miasteczka + bazy) – używany w testach spójności.
export function adjacency(map) {
  const adj = new Map();
  const add = (a, b) => { if (!adj.has(a)) adj.set(a, new Set()); if (!adj.has(b)) adj.set(b, new Set()); adj.get(a).add(b); adj.get(b).add(a); };
  for (const r of map.roads) if (r.kind === 'highway') add(r.from, r.to);
  return adj;
}
