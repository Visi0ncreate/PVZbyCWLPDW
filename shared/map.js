// Mapa v3: JEDNA stała wyspa zbudowana z ręcznie przepisanego układu (shared/island.js).
// Serwer i każdy klient budują dokładnie ten sam świat – bez losowania i bez ziarna.
// Drobne szczegóły (np. który dom ma jaki kolor) wynikają ze stałej formuły skrótu (hash)
// pozycji, więc są zawsze identyczne.
//
// Układ: X = wschód, -Z = północ. Wysokość terenu: heightAt(map, x, z) (z mostami).
// Poziom morza i rzek: y = 0. Teren poniżej DEEP_WATER jest nieprzejezdny (woda).

import { clamp, lerp, dist, pointSegDist, boxHit, buildingBox, toBox, fromBox } from './geom.js';
import { TOWN_PLANS, planStreets, insetPoly, polyArea, polyBox, polyDist, inTown, onBlock, blockDist } from './townPlan.js';
import * as JW from './jeweler.js';
import * as L from './island.js';
import { PLINTH } from './lysy.js';
import * as RX from './rotex.js';
import { buildMarket, inHome } from './kombajn.js';
import * as BS from './bases.js';
import { buildFences, FARM_STYLE } from './fences.js';
import { buildLightYard } from './lightyard.js';
import { viewpointFlat, buildViewpoint } from './viewpoint.js';
import { buildSalon, SALON_AT } from './salon.js';
import { PARKING_AT, buildParking } from './parking.js';
import { pushFromObstacles, obstaclesAt, TREE_BOX } from './street.js';
import { buildLadders, platformHeight, TOWER_ROOF } from './ladders.js';
const { storeyHeight } = BS;

export const ROAD_WIDTH = 12;
export const STREET_WIDTH = 11;
// v45: mosty – chodnik po obu stronach jezdni i barierka na krawędzi; pomost w fizyce jest tak szeroki jak widoczny
export const BRIDGE_WALK = ROAD_WIDTH / 2 + 0.35; // stąd (od osi) zaczyna się podniesiony chodnik
export const BRIDGE_W = ROAD_WIDTH + 8.2, BRIDGE_RAIL = 0.35, WALK_LIFT = 0.17;
export const MAP_HALF = 1450;
export const WATER_LEVEL = 0;
export const DEEP_WATER = -1.0;
const BLOCK = 52; // bok kwartałów specjalnych (salon, parking, wieżowce, garaż wywrotki)

export const WALL_T = 0.35;   // grubość ścian budynków, do których można wejść
export const DOOR_H = 2.8;    // wysokość otworu drzwi

// ------------------------------------------------------------------ stałe "losowości"
// Skrót pozycji -> liczba 0..1 (zawsze ta sama dla tych samych argumentów).
export function hash01(a, b = 0, c = 0) {
  let h = Math.imul((a * 73856093) ^ (b * 19349663) ^ (c * 83492791), 0x5bd1e995) >>> 0;
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
// Deterministyczny ciąg liczb dla danego obiektu (np. kwartału miasta).
function seq(...key) {
  let i = 0;
  const k = key.map((v) => Math.round(v * 10));
  return () => hash01(k[0] + (i++) * 7919, k[1] || 0, (k[2] || 0) + i * 31);
}

// Gładki szum wartości na stałej tablicy permutacji (bez ziarna).
const PERM = (() => {
  const p = new Uint16Array(512), g = new Float32Array(256);
  for (let i = 0; i < 256; i++) { p[i] = i; g[i] = hash01(i, 17, 3) * 2 - 1; }
  for (let i = 255; i > 0; i--) { const j = Math.floor(hash01(i, 5, 11) * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  return { p, g };
})();
function noise2(x, z) {
  const { p, g } = PERM;
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const h = (a, b) => g[p[(p[a & 255] + b) & 511]];
  const a = h(xi, zi), b = h(xi + 1, zi), c = h(xi, zi + 1), d = h(xi + 1, zi + 1);
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
export function noise(x, z, oct = 4) {
  let s = 0, a = 1, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += noise2(x * f, z * f) * a; n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ geometria wielokątów
export function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
function polyEdgeDist(x, z, poly) {
  let d = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) d = Math.min(d, pointSegDist(x, z, poly[j][0], poly[j][1], poly[i][0], poly[i][1]));
  return d;
}
// odległość ze znakiem: >0 wewnątrz wielokąta
export function signedPolyDist(x, z, poly) { const d = polyEdgeDist(x, z, poly); return pointInPoly(x, z, poly) ? d : -d; }
const W = (pts) => pts.map(([x, y]) => L.px(x, y));
const bboxOf = (pts) => ({ minX: Math.min(...pts.map((p) => p[0])), maxX: Math.max(...pts.map((p) => p[0])), minZ: Math.min(...pts.map((p) => p[1])), maxZ: Math.max(...pts.map((p) => p[1])) });

// ------------------------------------------------------------------ mapa
let CACHE = null;
// Mapa jest stała, więc budujemy ją raz i współdzielimy (serwer: wszystkie lobby; klient: wszystkie rundy).
// Mapa jest jedna i stała – wynik jest zapamiętywany. { fresh: true } buduje ją od nowa (testy determinizmu).
export function generateMap(opts) {
  if (opts && opts.fresh) return buildMap();
  if (!CACHE) CACHE = buildMap();
  return CACHE;
}

function buildMap() {
  const half = MAP_HALF;
  const map = {
    seed: 7, half, towns: [], roads: [], buildings: [], targets: [], cameras: [], trees: [], farms: [], fields: [], fences: [], props: [],
    bases: {}, thiefBases: [], colliders: [], sidewalks: [], bridges: [], flats: [], areas: [], pois: {},
    storeys: [], // v40: piętra i schody baz (shared/bases.js)
    cellars: [], // v29: piwnice (Rotex) – heightAt z podpowiedzią y zwraca ich podłogę
    decks: [], // v19: płaskie, wysokie powierzchnie, po których się chodzi i ląduje (dachy wieżowców, pas startowy na morzu)
  };
  map.noise = noise;
  map.coast = W(L.COAST);
  map.islets = L.ISLETS.map(W);
  map.rivers = L.RIVERS.map((r) => ({ name: r.name, w: r.w, pts: W(r.pts) }));
  map.lakes = L.LAKES.map((q) => { const [x, z] = L.px(...q.c); return { name: q.name, x, z, rx: q.r[0], rz: q.r[1], rot: q.rot }; });
  map.hills = L.HILLS.map(([x, y, h, r]) => { const [wx, wz] = L.px(x, y); return { x: wx, z: wz, h, r }; });
  map.mountains = { name: L.MOUNTAINS.name, area: W(L.MOUNTAINS.area), peaks: L.MOUNTAINS.peaks.map(([x, y, h, r]) => { const [wx, wz] = L.px(x, y); return { x: wx, z: wz, h, r: r * L.PX_SCALE }; }) };
  const [swx, swz] = L.px(...L.SWAMP.c);
  map.swamp = { name: L.SWAMP.name, x: swx, z: swz, rx: L.SWAMP.r[0] * L.PX_SCALE, rz: L.SWAMP.r[1] * L.PX_SCALE };
  map.forest = { name: L.FOREST.name, area: W(L.FOREST.area) };
  map.palms = { area: W(L.PALMS.area) };
  const mBox = bboxOf(map.mountains.area);
  // v15: wulkan – stożek ze ściętym szczytem (krater wycina buildHeight)
  { const V = L.VOLCANO, [vx, vz] = L.px(...V.c); map.volcano = { name: V.name, x: vx, z: vz, rimY: V.rim, lavaY: V.lava, r: V.r, R: V.R, slope: V.slope }; }

  // ---------- 1. surowy teren: niziny, góry, wzgórze pod Szerzynami, bagna ----------
  const maple = L.TOWNS.find((t) => t.hill);
  const mapleC = L.px(...maple.hill); // środek wzgórza
  map.raw = (x, z) => {
    let h = 7 + noise(x / 520 + 11, z / 520 - 7, 3) * 6 + noise(x / 160, z / 160, 2) * 2.5;
    // Tatry
    if (x > mBox.minX - 300 && x < mBox.maxX + 300 && z > mBox.minZ - 300 && z < mBox.maxZ + 300) {
      const sd = signedPolyDist(x, z, map.mountains.area);
      const mask = smoothstep(-160, 60, sd);
      if (mask > 0) {
        let m = 0;
        for (const p of map.mountains.peaks) { const d2 = (x - p.x) ** 2 + (z - p.z) ** 2; m = Math.max(m, p.h * Math.exp(-d2 / (2 * 0.62 * 0.62 * p.r * p.r))); }
        const ridge = 1 - Math.abs(noise(x / 210 + 3, z / 210 + 5, 3));
        h += mask * (12 + m * (0.7 + ridge * 0.45) + ridge * ridge * 34);
      }
      // v15: wulkan – zbocza stożka zastępują dawny szczyt (płaski wierzch = krawędź krateru)
      const V = map.volcano, dv = Math.hypot(x - V.x, z - V.z);
      if (dv < V.R) {
        const cone = V.rimY - Math.max(0, dv - V.r) * V.slope + noise(x / 45 + 7, z / 45 - 3, 2) * 4 * smoothstep(V.r, V.r + 40, dv);
        h = lerp(h, cone, 1 - smoothstep(V.R * 0.5, V.R, dv));
      }
    }
    h += hillsAt(map, x, z); // v65: góry za Rotexem
    // wzgórze pod Szerzynami
    { const d2 = (x - mapleC[0]) ** 2 + (z - mapleC[1]) ** 2; h += 30 * Math.exp(-d2 / (2 * 190 * 190)); }
    // Krosno (dawniej Park Jasło): niecka z płytkimi rozlewiskami
    { const e = Math.hypot((x - map.swamp.x) / map.swamp.rx, (z - map.swamp.z) / map.swamp.rz);
      if (e < 1.25) h = lerp(0.3 + noise(x / 38 + 2, z / 38 - 4, 2) * 1.6, h, smoothstep(0.7, 1.25, e)); }
    return h;
  };

  // ---------- 2. miasta ----------
  // v90: obrys i ulice każdego miasta są w shared/townPlan.js (dawniej prostokąty i siatka co 52 m)
  L.TOWNS.forEach((def, i) => {
    const t = { id: i, name: def.name, size: def.size, character: def.character, style: def.style, palette: def.palette, ground: def.ground, hMin: def.hMin, hMax: def.hMax,
      treeDensity: def.trees, hill: !!def.hill, targets: [], plateau: 0 };
    t.plan = planStreets(TOWN_PLANS[def.name]); t.outline = t.plan.outline;
    { const q = polyBox(t.outline); t.minX = q.x0; t.maxX = q.x1; t.minZ = q.z0; t.maxZ = q.z1; }
    t.x = (t.minX + t.maxX) / 2; t.z = (t.minZ + t.maxZ) / 2;
    t.half = Math.max(t.maxX - t.minX, t.maxZ - t.minZ) / 2;
    t.plateau = Math.round(map.raw(t.x, t.z) * 0.85 + (t.hill ? 4 : 0));
    map.towns.push(t);
    map.areas.push({ kind: 'town', name: t.name, minX: t.minX - 15, maxX: t.maxX + 15, minZ: t.minZ - 15, maxZ: t.maxZ + 15 });
  });

  // ---------- 3. bazy (komenda + 3 kryjówki złodziei) ----------
  function makeBase(team, def, index) {
    const [ox, oz] = L.px(...def.c);
    const th = (def.rot * Math.PI) / 180, c = Math.round(Math.cos(th)), s = Math.round(Math.sin(th));
    const P = BS.PLANS[team], [hx, hz] = BS.YARD.half, sh = 72 - hz, cx = ox + sh * s, cz = oz + sh * c; // brama zostaje w tym samym miejscu przy drodze
    const w = (lx, lz) => ({ x: cx + lx * c + lz * s, z: cz - lx * s + lz * c });
    const pv = (lx, v) => w(lx, v + P.back); // v – od tylnej ściany budynku
    const swap = Math.abs(s) === 1;
    const box = ([lx, v, bw, bd]) => ({ ...pv(lx, v), w: swap ? bd : bw, d: swap ? bw : bd });
    const G = P.rooms.garage;
    const base = {
      team, index, name: def.name, x: cx, z: cz, rot: th, plan: P,
      spawn: pv(...P.spawn), spots: P.spots.map((q) => pv(...q)),
      garage: { ...box([(G[0] + G[1]) / 2, (G[2] + G[3]) / 2, G[1] - G[0], G[3] - G[2]]), zone: pv(...P.garageZone) },
      npc: { ...pv(...P.npc), yaw: th },
      main: box([0, P.D / 2, P.W, P.D]),
      pads: BS.PADS.map((p) => w(...p)),
      yardRoad: BS.yardRoad(P).map((p) => { const q = w(...p); return [q.x, q.z]; }), // v91
      helipad: w(...BS.HELIPAD),
      gate: w(0, hz),
      gateOut: w(0, hz + 14),
      halfW: swap ? hz : hx, halfD: swap ? hx : hz,
      facing: th, // patrząc w stronę bramy
      local: w, pv, box,
    };
    if (team === 'police') { base.jail = box(P.jail); base.jailDoor = pv(...P.jailDoor); }
    else base.safe = { ...box(P.safe.b), h: 2.2, zone: pv(...P.safe.zone) };
    map.areas.push({ kind: 'base', team, name: def.name, minX: cx - base.halfW - 10, maxX: cx + base.halfW + 10, minZ: cz - base.halfD - 10, maxZ: cz + base.halfD + 10 });
    return base;
  }
  map.bases.police = makeBase('police', L.BASES.police, 0);
  map.thiefBases = L.BASES.thieves.map((d, i) => makeBase('thieves', d, i));
  map.bases.thieves = map.thiefBases[0];
  map.allBases = [map.bases.police, ...map.thiefBases];
  for (const b of map.allBases) b.y = Math.round(Math.max(3, map.raw(b.x, b.z) * 0.8));

  // ---------- 4. punkty specjalne (płaskie place) ----------
  const poi = (key, extra = {}) => { const d = L.POIS[key]; const [x, z] = L.px(...d.c); const p = { key, name: d.name, x, z, face: d.face, ...extra }; map.pois[key] = p; return p; };
  const fuel = poi('fuel'), store = poi('store'), farm = poi('farm'), light = poi('lighthouse'), hut = poi('swampHut'), port = poi('port');
  for (const p of [fuel, store]) p.y = Math.round(Math.max(3, map.raw(p.x, p.z)));
  farm.y = Math.round(map.raw(farm.x, farm.z));
  light.y = 4; hut.y = null;
  map.flats.push({ x: fuel.x, z: fuel.z, hw: 32, hd: 26, y: fuel.y, paved: true });
  map.flats.push({ x: store.x, z: store.z, hw: 28, hd: 22, y: store.y, paved: true });
  map.flats.push({ x: farm.x, z: farm.z, hw: 40, hd: 26, y: farm.y });
  map.flats.push({ x: light.x, z: light.z, hw: 22, hd: 22, y: light.y });
  // v11: nabrzeże portu – niski, płaski plac (morze nie obcina go przy brzegu, patrz buildHeight)
  port.y = PORT.y; port.x = PORT.cx; port.z = PORT.cz;
  map.flats.push({ x: PORT.cx, z: PORT.cz, hw: PORT.hw, hd: PORT.hd, y: PORT.y, quay: true });
  map.areas.push({ kind: 'poi', name: 'Port rybacki', minX: PORT.cx - PORT.hw - 20, maxX: PORT.cx + PORT.hw + 10, minZ: PORT.cz - PORT.hd - 10, maxZ: PORT.cz + PORT.hd + 45 });
  map.areas.push({ kind: 'poi', name: 'Stacja Paliw', minX: fuel.x - 40, maxX: fuel.x + 40, minZ: fuel.z - 34, maxZ: fuel.z + 34 });
  // v15: szopa Artura w Bieździadce (punkt 2 misji) – mały płaski placyk przy drodze.
  // v16: bez nazwy – na mapie i nad szopą nie ma napisu (w tym miejscu widać tylko „Bieździadka”)
  { const [x, z] = L.px(...L.ARTUR_SHED.c); map.pois.shed = { x, z, y: Math.round(map.raw(x, z) * 10) / 10 };
    map.flats.push({ x, z, hw: 9, hd: 7, y: map.pois.shed.y }); }
  // v17: willa Łysego w środku lasu Kopaniny – płaskie podwórko (bruk i ogrodzenie rysuje klient)
  { const [x, z] = L.px(...L.LYSY_VILLA.c); map.pois.villa = { x, z, y: Math.round(map.raw(x, z) * 10) / 10, hw: 40, hd: 38 };
    map.flats.push({ x, z, hw: 40, hd: 38, y: map.pois.villa.y, road: true, villa: true }); }
  // v15: parking przy kraterze wulkanu (koniec górskiej drogi)
  { const P = L.VOLCANO_PARK, [x, z] = L.px(...P.c), V = map.volcano;
    V.park = { x, z, hw: P.hw, hd: P.hd, y: V.rimY - 2 };
    map.flats.push({ x, z, hw: P.hw, hd: P.hd, y: V.park.y, paved: true, volcano: true });
    viewpointFlat(map); // v46: parking i taras widokowy (shared/viewpoint.js)
    map.areas.push({ kind: 'poi', name: V.name, minX: V.x - V.r - 40, maxX: V.x + V.r + 40, minZ: V.z - V.r - 40, maxZ: V.z + V.r + 40 }); }
  map.areas.push({ kind: 'poi', name: 'Cichy Sklep', minX: store.x - 36, maxX: store.x + 36, minZ: store.z - 30, maxZ: store.z + 30 });
  map.areas.push({ kind: 'poi', name: 'Latarnia morska', minX: light.x - 60, maxX: light.x + 60, minZ: light.z - 60, maxZ: light.z + 60 });

  // v46: ronda – płaski plac pod jezdnią i kolizje pomnika na wyspie (ośmiokąt z prostokątów)
  map.roundabouts = L.ROUNDABOUTS.map((q) => { const [x, z] = L.px(...q.c); return { x, z, y: q.y, deco: q.deco, ...L.ROUND }; });
  for (const q of map.roundabouts) {
    map.flats.push({ x: q.x, z: q.z, hw: q.R + 3, hd: q.R + 3, y: q.y, road: true, round: true });
    for (const [a, b] of [[1, 0.41], [0.41, 1], [0.76, 0.76]]) map.colliders.push({ minX: q.x - q.core * a, maxX: q.x + q.core * a, minZ: q.z - q.core * b, maxZ: q.z + q.core * b, y0: q.y, h: q.deco === 'cuffs' ? 7 : 4.2, id: -46 });
  }

  // ---------- 5. drogi (łamane z układu) ----------
  const nodeId = new Map();
  const nid = (x, z) => { const k = `${Math.round(x)}:${Math.round(z)}`; if (!nodeId.has(k)) nodeId.set(k, 'n' + nodeId.size); return nodeId.get(k); };
  map.roadLines = L.ROADS.map((line, li) => ({ id: li, pts: W(line), ease: line === L.SZERZYNY_TATRY || line === L.SWIECANY_ZACHOD || line === L.SLONECZNA_RONDO }));
  // v15: droga na wulkan – własny limit nachylenia i wąskie dopasowanie terenu (resztę robi mountainCorridor)
  map.roadLines.push({ id: map.roadLines.length, pts: W(L.MOUNTAIN_ROAD), mountain: true, maxGrade: 0.145, blendR: 16 });
  for (const rl of map.roadLines) {
    rl.segs = [];
    for (let i = 0; i < rl.pts.length - 1; i++) {
      const [ax, az] = rl.pts[i], [bx, bz] = rl.pts[i + 1];
      const r = { id: map.roads.length, ax, az, bx, bz, w: ROAD_WIDTH, kind: 'highway', from: nid(ax, az), to: nid(bx, bz), line: rl.id, main: true };
      map.roads.push(r); rl.segs.push(r);
    }
  }
  for (const b of map.allBases) {
    const yard = b.local(0, 1);
    map.roads.push({ id: map.roads.length, ax: yard.x, az: yard.z, bx: b.gateOut.x, bz: b.gateOut.z, w: 12, kind: 'base', from: b.name, to: b.name, main: false });
  }
  // ulice miast (v90: shared/townPlan.js)
  for (const t of map.towns) for (const [a, b] of t.plan.edges) addStreet(t, ...a, ...b);
  function addStreet(t, ax, az, bx, bz) {
    map.roads.push({ id: map.roads.length, ax, az, bx, bz, w: STREET_WIDTH, kind: 'street', from: `${Math.round(ax)}:${Math.round(az)}`, to: `${Math.round(bx)}:${Math.round(bz)}`, town: t.id, main: false });
  }
  const highways = map.roads.filter((r) => r.kind === 'highway');
  map._hw = highways;

  // ---------- 6. wysokość końcowa ----------
  buildHeight(map);

  // ---------- 7. fotoradary (5 najdłuższych odcinków poza miastami) ----------
  const inAnyTown = (x, z, m = 30) => map.towns.some((t) => inTown(t, x, z, m));
  const camCands = highways.map((r) => ({ r, len: dist(r.ax, r.az, r.bx, r.bz) }))
    .filter(({ r }) => !inAnyTown((r.ax + r.bx) / 2, (r.az + r.bz) / 2, 60) && !map.bridges.some((b) => pointSegDist((r.ax + r.bx) / 2, (r.az + r.bz) / 2, b.ax, b.az, b.bx, b.bz) < 40))
    .sort((a, b) => b.len - a.len);
  for (const { r } of camCands.slice(0, 5)) {
    const mx = (r.ax + r.bx) / 2, mz = (r.az + r.bz) / 2;
    const len = dist(r.ax, r.az, r.bx, r.bz);
    const nx = -(r.bz - r.az) / len, nz = (r.bx - r.ax) / len;
    const cx = mx + nx * (ROAD_WIDTH / 2 + 2), cz = mz + nz * (ROAD_WIDTH / 2 + 2);
    map.cameras.push({ id: map.cameras.length, x: cx, z: cz, y: heightAt(map, cx, cz), roadId: r.id, rx: mx, rz: mz, from: r.from, to: r.to });
  }

  // ---------- 8. budynki w miastach ----------
  const hitsHighway = (x, z, rad) => highways.some((r) => pointSegDist(x, z, r.ax, r.az, r.bx, r.bz) < r.w / 2 + rad + 1.5);
  const inStreet = (t, x, z, hw, hd) => map.roads.some((r) => r.town === t.id && boxHit({ x, z, yaw: 0, hw: hw + 1.2, hl: hd + 1.2 }, { x: (r.ax + r.bx) / 2, z: (r.az + r.bz) / 2, yaw: Math.atan2(r.bx - r.ax, r.bz - r.az), hw: r.w / 2, hl: dist(r.ax, r.az, r.bx, r.bz) / 2 }));
  const occupied = [];
  const overlaps = (x, z, hw, hd, ry = 0, gap = 0.2) => { const R = Math.hypot(hw, hd) + gap; return occupied.some((o) => (o.ry || ry ? Math.abs(o.x - x) < R + o.hw + o.hd && Math.abs(o.z - z) < R + o.hw + o.hd && boxHit({ x, z, yaw: ry, hw: hw + gap, hl: hd + gap }, { x: o.x, z: o.z, yaw: o.ry || 0, hw: o.hw, hl: o.hd }) : Math.abs(o.x - x) < o.hw + hw + gap && Math.abs(o.z - z) < o.hd + hd + gap)); };
  function addBuilding(t, x, z, w, d, h, color, kind, extra = {}) {
    const b = { id: map.buildings.length, x, z, w, d, h, color, kind, townId: t ? t.id : null, y0: t ? t.plateau : heightAt(map, x, z), style: t ? t.style : 'plaster', roof: 'flat', ...extra };
    if (extra.y0 != null) b.y0 = extra.y0;
    map.buildings.push(b);
    occupied.push({ x, z, hw: w / 2, hd: d / 2, ry: b.ry });
    const { hw, hd } = buildingBox(b);
    map.colliders.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd, y0: b.y0, h: h + (b.roof === 'gable' ? Math.min(w, d) * 0.35 : 0), id: b.id, ...(b.ry ? { o: { x, z, hw: w / 2, hd: d / 2, c: Math.cos(b.ry), s: Math.sin(b.ry) } } : {}) });
    return b;
  }
  // Budynek, do którego można wejść: zamiast jednej bryły kolizji – ściany z otworami drzwi,
  // ściany działowe i meble. Wszystko osi-równoległe (bazy obrócone o wielokrotność 90°).
  //   doors: [{ side: [fx, fz], off, w }]  – otwory w ścianach zewnętrznych
  //   parts: [{ a: [x, z], b: [x, z], gaps: [{ c, w }], kind: 'inner' | 'bars' }] – ściany działowe (świat)
  //   furn:  [{ x, z, w, d, h, color, kind, solid }] – meble (lady, regały, sejf…)
  //   theme – wystrój wnętrza (client/js/interiors.js); doors[].closed – drzwi zamknięte (v35: przejście pod [E])
  function makeEnterable(b, { doors = [], parts = [], furn = [], ceil = 4.2, inner = 0xf4efe6, floor = 0xcfc6b8, theme = null, windows = [] } = {}) {
    map.colliders = map.colliders.filter((c) => c.id !== b.id);
    b.enter = { ceil: Math.min(ceil, b.h), inner, floor, theme };
    b.walls = []; b.furn = [];
    b.roof = 'flat';
    const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2, T = WALL_T;
    const sides = [[0, 1, x0, x1, z1 - T / 2], [0, -1, x0, x1, z0 + T / 2], [1, 0, z0, z1, x1 - T / 2], [-1, 0, z0, z1, x0 + T / 2]];
    for (const [fx, fz, a0, a1, fixed] of sides) {
      const centre = fx ? b.z : b.x;
      const gaps = doors.filter((d) => d.side[0] === fx && d.side[1] === fz).map((d) => ({ c: centre + (d.off || 0), w: d.w || 2.6, ...(d.h ? { h: d.h } : {}), ...(d.closed ? { closed: true } : {}), ...(d.roller ? { roller: true } : {}) }));
      wallLine(b, !fx, a0, a1, fixed, gaps, b.h, 'outer', [fx, fz]);
      const win = windows.filter((q) => q.side[0] === fx && q.side[1] === fz); // v40: prawdziwe okna (kolizja ściany zostaje)
      if (win.length) b.walls[b.walls.length - 1].win = win.map((q) => ({ c: centre + q.off, w: q.w, y0: q.y0, y1: q.y1 }));
    }
    for (const p of parts) {
      const alongX = Math.abs(p.a[1] - p.b[1]) < 0.01;
      const a0 = alongX ? Math.min(p.a[0], p.b[0]) : Math.min(p.a[1], p.b[1]), a1 = alongX ? Math.max(p.a[0], p.b[0]) : Math.max(p.a[1], p.b[1]);
      wallLine(b, alongX, a0, a1, alongX ? p.a[1] : p.a[0], p.gaps || [], p.h || b.enter.ceil, p.kind || 'inner', null);
    }
    for (const f of furn) {
      b.furn.push(f);
      if (f.solid !== false) map.colliders.push({ minX: f.x - f.w / 2, maxX: f.x + f.w / 2, minZ: f.z - f.d / 2, maxZ: f.z + f.d / 2, y0: b.y0, h: f.h, id: b.id, furn: true });
    }
  }
  function wallLine(b, alongX, a0, a1, fixed, gaps, h, kind, out) {
    const T = WALL_T, gs = gaps.slice().sort((p, q) => p.c - q.c);
    let a = a0;
    const pieces = [];
    for (const g of gs) { const g0 = g.c - g.w / 2, g1 = g.c + g.w / 2; if (g0 > a) pieces.push([a, g0]); a = Math.max(a, g1); }
    if (a < a1) pieces.push([a, a1]);
    for (const [p0, p1] of pieces) {
      const r = alongX ? { minX: p0, maxX: p1, minZ: fixed - T / 2, maxZ: fixed + T / 2 } : { minX: fixed - T / 2, maxX: fixed + T / 2, minZ: p0, maxZ: p1 };
      map.colliders.push({ ...r, y0: b.y0, h, id: b.id, wall: true });
    }
    for (const g of gs) if (g.closed) { // v35: zamknięte skrzydła drzwi (zatrzymują postacie, auta i pociski)
      const r = alongX ? { minX: g.c - g.w / 2, maxX: g.c + g.w / 2, minZ: fixed - T / 2, maxZ: fixed + T / 2 } : { minX: fixed - T / 2, maxX: fixed + T / 2, minZ: g.c - g.w / 2, maxZ: g.c + g.w / 2 };
      map.colliders.push({ ...r, y0: b.y0, h, id: b.id, wall: true, door: true });
    }
    if (b.storey != null && kind !== 'rail' && kind !== 'bars') for (const g of gs) if (!g.closed) { // v40: nadproże w bazie – kamera i kule nie przelatują nad drzwiami (postaci nie dotyczy)
      const r = alongX ? { minX: g.c - g.w / 2, maxX: g.c + g.w / 2, minZ: fixed - T / 2, maxZ: fixed + T / 2 } : { minX: fixed - T / 2, maxX: fixed + T / 2, minZ: g.c - g.w / 2, maxZ: g.c + g.w / 2 }, y1 = g.h || (kind === 'inner' ? 2.6 : DOOR_H);
      map.colliders.push({ ...r, y0: b.y0 + y1, h: h - y1, id: b.id, wall: true, lintel: true });
    }
    b.walls.push({ alongX, a0, a1, fixed, gaps: gs, h, kind, out });
  }
  const candidatesT = new Map();
  let salonBlock = null, parkingBlock = null;
  const truckGarageAt = L.px(...L.TRUCK_GARAGE.c);
  let truckBlock = null;
  const lysyBoardAt = L.LYSY_BOARDS.map((d) => L.px(...d.block)), lysyBlocks = [];
  const towerAt = L.JASLO_TOWERS.map((d) => L.px(...d.block)), towerBlocks = [];
  for (const t of map.towns) {
    const cand = [];
    candidatesT.set(t.id, cand);
    for (const k of t.plan.blocks) {
      const curb = insetPoly(k.face, STREET_WIDTH / 2), q = polyBox(curb), G = STREET_WIDTH / 2, m = 2.5;
      const cell = k.rect && Math.abs(q.x1 - q.x0 + 2 * G - BLOCK) < 1 && Math.abs(q.z1 - q.z0 + 2 * G - BLOCK) < 1, bx = q.x0 - G, bz = q.z0 - G; // zwykły kwartał 52 × 52
      const x0 = q.x0 + m, x1 = q.x1 - m, z0 = q.z0 + m, z1 = q.z1 - m, holds = ([px, pz]) => polyDist(px, pz, k.face) > 0;
      if (cell && t.name === PARKING_AT.town && holds([PARKING_AT.x, PARKING_AT.z])) { parkingBlock = { t, bx, bz, size: BLOCK }; continue; } // v66
      const walk = { ...q, poly: curb, rect: k.rect, type: k.type, y: t.plateau, town: t.id }; map.sidewalks.push(walk);
      // v15: kwartał z garażem wywrotki (Święcany) zostaje pusty – plac i garaż budujemy niżej
      if (cell && holds(truckGarageAt)) { truckBlock = { t, bx, bz, x0, x1, z0, z1 }; continue; }
      const rand = seq(Math.round(bx), Math.round(bz), t.id);
      // v17: kwartał z billboardem na plakaty Łysego – plac zamiast domów; w skwerze billboard stoi pośrodku
      const lb = L.LYSY_BOARDS.findIndex((o, i) => o.town === t.name && holds(lysyBoardAt[i]));
      if (lb >= 0) {
        const [px, pz] = cell ? [(x0 + x1) / 2, (z0 + z1) / 2] : lysyBoardAt[lb], H = BLOCK / 2 - G - m;
        lysyBlocks[lb] = { t, x0: px - H, x1: px + H, z0: pz - H, z1: pz + H };
        if (k.type === 'park') parkBlock(t, walk, rand, [px, pz]);
        continue;
      }
      if (k.type === 'park') { parkBlock(t, walk, rand); continue; }
      // v19: kwartały z dwoma największymi wieżowcami Jasła (budujemy je niżej)
      const tw = cell && t.name === 'Jastrzębie Miasto' ? towerAt.findIndex(holds) : -1;
      if (tw >= 0) { towerBlocks[tw] = { t, x0, x1, z0, z1 }; continue; }
      if (cell && t.name === SALON_AT.town && holds([SALON_AT.x, SALON_AT.z])) { salonBlock = { t, bx, bz, size: BLOCK }; continue; } // v50: salon samochodowy
      if (!k.rect) { slantedBlock(t, insetPoly(curb, m), k.type, cand, rand, walk); continue; }
      if (k.type === 'downtown') perimeterBlock(t, x0, x1, z0, z1, cand, rand);
      else if (k.type === 'industrial') industrialBlock(t, x0, x1, z0, z1, rand);
      else residentialBlock(t, x0, x1, z0, z1, cand, rand);
    }
  }
  if (!parkingBlock) throw new Error('Jastrzębie Miasto: brak kwartału na parking');
  buildParking(map, parkingBlock, { addTree }); // v66: shared/parking.js
  // v27: specjalne miejsca w miastach (napady, sklepy, garaże, billboardy Łysego, wieżowce) trzymamy z dala od siebie,
  // żeby nie stały jedno na drugim i żeby ich pinezki na mapie się nie nakładały. Próbujemy po kolei coraz mniejszych odstępów.
  const SPECIAL_SEP = [110, 90, 70, 55, 45];
  const specials = [];
  lysyBlocks.forEach((B) => B && specials.push({ townId: B.t.id, x: (B.x0 + B.x1) / 2, z: (B.z0 + B.z1) / 2 }));
  if (salonBlock) specials.push({ townId: salonBlock.t.id, x: salonBlock.bx + salonBlock.size / 2, z: salonBlock.bz + salonBlock.size / 2 }); // v90: salon też liczy się od początku
  towerBlocks.forEach((B) => B && specials.push({ townId: B.t.id, x: (B.x0 + B.x1) / 2, z: (B.z0 + B.z1) / 2 }));
  const spaced = (townId, x, z, sep) => specials.every((q) => q.townId !== townId || dist(q.x, q.z, x, z) >= sep);
  // v19: dwa najwyższe wieżowce Jasła – po jednym na kwartał, płaski dach z lądowiskiem (deck)
  map.towers = L.JASLO_TOWERS.map((def, i) => {
    const B = towerBlocks[i];
    if (!B) throw new Error(`Jastrzębie Miasto: brak kwartału na wieżowiec ${def.name}`);
    const t = B.t, cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2, S = Math.min(def.size, B.x1 - B.x0, B.z1 - B.z0);
    const b = addBuilding(t, cx, cz, S, S, def.h, def.color, 'tower', { facing: [0, 1], roof: 'flat', tower: i });
    const top = b.y0 + def.h;
    const deck = { kind: 'roof', tower: i, minX: cx - S / 2, maxX: cx + S / 2, minZ: cz - S / 2, maxZ: cz + S / 2, y: top };
    map.decks.push(deck);
    map.props.push({ type: 'roofPad', x: cx, z: cz, y: top, s: S, name: def.name });
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) addTree(cx + sx * (S / 2 + 3.5), cz + sz * (S / 2 + 3.5), 'oak', 0.7);
    const tw = { i, name: def.name, x: cx, z: cz, y0: b.y0, y: top, h: def.h, s: S, buildingId: b.id };
    if (def.jeweler) buildJeweler(b, tw, deck);
    return tw;
  });
  // v20: jubiler w wieżowcu – hol z drzwiami (reszta wieży to piętra jubilera, patrz shared/jeweler.js).
  // Zamiast jednej bryły kolizji: ściany zewnętrzne (pełna wysokość), stropy pięter i ściany toru przeszkód.
  // Kolizje „wiszące” (floating) nie blokują postaci stojących pod nimi (inne piętro).
  function buildJeweler(b, tw, deck) {
    makeEnterable(b, { doors: [{ side: [0, 1], off: 0, w: 3.4 }], ceil: JW.FH, inner: 0xf5efe3, floor: 0xd9ccb4 });
    b.jeweler = true;
    const J = map.jeweler = JW.buildJewelerLayout(tw);
    deck.levels = J.levels; // heightAt(x, z, y): w obrysie wieży podłoga piętra zamiast dachu
    const T = WALL_T, h2 = tw.s / 2, x0 = tw.x - h2, x1 = tw.x + h2, z1 = tw.z + h2;
    const col = (r) => map.colliders.push({ id: b.id, floating: true, jw: true, ...r });
    col({ minX: tw.x - 1.7, maxX: tw.x + 1.7, minZ: z1 - T, maxZ: z1, y0: b.y0 + DOOR_H + 0.2, h: tw.h - DOOR_H - 0.2, wall: true }); // nadproże drzwi aż po dach
    for (let k = 1; k < JW.FLOORS; k++) col({ minX: x0, maxX: x1, minZ: tw.z - h2, maxZ: z1, y0: J.levels[k] - 0.25, h: 0.25, slab: true, wall: true }); // stropy
    col({ minX: x0, maxX: x1, minZ: tw.z - h2, maxZ: z1, y0: tw.y - 0.3, h: 0.25, slab: true, wall: true });
    for (const w of J.walls) col({ minX: w.minX, maxX: w.maxX, minZ: w.minZ, maxZ: w.maxZ, y0: J.levels[w.f], h: JW.FH - 0.3, wall: true });
    for (const c of J.crates) col({ minX: c.x - JW.CASE_L / 2, maxX: c.x + JW.CASE_L / 2, minZ: c.z - JW.CASE_D / 2, maxZ: c.z + JW.CASE_D / 2, y0: c.y, h: JW.CRATE_H, furn: true });
    // recepcja w holu i kiosk windy na dachu
    col({ minX: tw.x - 3, maxX: tw.x + 3, minZ: tw.z + 4.4, maxZ: tw.z + 5.4, y0: b.y0, h: 1.1, furn: true });
    col({ minX: J.lift.x - 3.15, maxX: J.lift.x + 0.4, minZ: J.lift.z + 1.2, maxZ: J.lift.z + 3.15, y0: tw.y, h: 3, wall: true });
  }
  function perimeterBlock(t, x0, x1, z0, z1, cand, rand) {
    const rr = (a, b) => lerp(a, b, rand());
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
        const b = addBuilding(t, x, z, w - 0.05, dd - 0.05, h, t.palette[Math.floor(rand() * t.palette.length)], 'house', { facing: [s.nx, s.nz], attached: true });
        if (len >= 9) cand.push(b);
      }
    }
    if (x1 - x0 > 2 * depth + 6 && rand() < 0.8) for (let k = 0; k < 3; k++) addTree((x0 + x1) / 2 + rr(-6, 6), (z0 + z1) / 2 + rr(-6, 6), 'oak', rr(0.7, 1.0));
  }
  function residentialBlock(t, x0, x1, z0, z1, cand, rand) {
    const rr = (a, b) => lerp(a, b, rand());
    const nx = Math.max(1, Math.round((x1 - x0) / 19)), nz = Math.max(1, Math.round((z1 - z0) / 19));
    const cw = (x1 - x0) / nx, cd = (z1 - z0) / nz;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const cx = x0 + cw * (i + 0.5), cz = z0 + cd * (j + 0.5);
      const w = Math.min(cw - 5, rr(8, 12)), d = Math.min(cd - 5, rr(8, 12));
      const edgeX = i === 0 ? -1 : i === nx - 1 ? 1 : 0, edgeZ = j === 0 ? -1 : j === nz - 1 ? 1 : 0;
      const fx = edgeX || (edgeZ ? 0 : 1), fz = edgeX ? 0 : edgeZ;
      const x = cx + fx * (cw / 2 - w / 2 - 2), z = cz + fz * (cd / 2 - d / 2 - 2);
      if (hitsHighway(x, z, Math.max(w, d) / 2 + 1) || inStreet(t, x, z, w / 2, d / 2) || overlaps(x, z, w / 2, d / 2)) continue;
      if (rand() < t.treeDensity * 0.35) { addTree(cx, cz, rand() < 0.5 ? 'oak' : 'birch', rr(0.8, 1.2)); continue; }
      const gable = t.style !== 'adobe' && t.style !== 'office';
      const b = addBuilding(t, x, z, w, d, Math.round(rr(t.hMin * 0.6, Math.min(t.hMax, 9))), t.palette[Math.floor(rand() * t.palette.length)], 'house', { facing: [fx, fz], roof: gable ? 'gable' : 'flat', roofAxis: w > d ? 'x' : 'z' });
      cand.push(b);
      const gx = cx - fx * (cw / 2 - 3), gz = cz - fz * (cd / 2 - 3);
      if (rand() < 0.7) addTree(gx, gz, rand() < 0.5 ? 'oak' : 'birch', rr(0.6, 0.9));
      // v45: od ulicy płot stoi 0,75 m od granicy kwartału, między działkami – dokładnie na wspólnej granicy
      const E = 0.75, fx0 = cx - cw / 2 + (i ? 0 : E), fx1 = cx + cw / 2 - (i < nx - 1 ? 0 : E), fz0 = cz - cd / 2 + (j ? 0 : E), fz1 = cz + cd / 2 - (j < nz - 1 ? 0 : E);
      map.fences.push({ x: (fx0 + fx1) / 2, z: (fz0 + fz1) / 2, w: fx1 - fx0, d: fz1 - fz0, y: t.plateau, gapSide: [fx, fz], b: b.id });
    }
  }
  function industrialBlock(t, x0, x1, z0, z1, rand) {
    const rr = (a, b) => lerp(a, b, rand());
    const n = rand() < 0.5 ? 1 : 2;
    for (let k = 0; k < n; k++) {
      const w = n === 1 ? x1 - x0 - 6 : (x1 - x0) / 2 - 5, d = z1 - z0 - rr(8, 14);
      const x = n === 1 ? (x0 + x1) / 2 : x0 + (k + 0.5) * (x1 - x0) / 2, z = (z0 + z1) / 2 + rr(-2, 2);
      if (hitsHighway(x, z, Math.max(w, d) / 2) || inStreet(t, x, z, w / 2, d / 2) || overlaps(x, z, w / 2, d / 2)) continue;
      addBuilding(t, x, z, w, d, Math.round(rr(7, 11)), [0x8d99a6, 0x7b8794, 0xa3a3a3, 0x9c6b4f][Math.floor(rand() * 4)], 'hall', { style: 'industrial' });
      if (rand() < 0.6) map.props.push({ type: 'chimney', x: x + w / 2 - 2, z: z - d / 2 + 2, y: t.plateau, h: rr(18, 28) });
    }
  }

  // v90: kwartał o dowolnym kształcie. Domy stoją wzdłuż krawędzi, przodem do ulicy, więc przy skośnej ulicy są obrócone (ry).
  // Budynki przy ulicach biegnących w osiach świata są zwykłe – tylko w nich mogą powstać sklepy, napady i garaże (cand).
  function slantedBlock(t, P, type, cand, rand, walk) {
    const rr = (a, b) => lerp(a, b, rand()), tall = t.style === 'office', inside = (x, z, w, d, ry) => { const o = { x, z, c: Math.cos(ry), s: Math.sin(ry) }; return [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1]].every(([u, v]) => polyDist(...fromBox(o, u * w / 2, v * d / 2), P) > -0.06); };
    // front długości w i głębokość d przy krawędzi e, środek frontu a metrów od jej początku, back metrów od linii zabudowy
    const spot = (e, a, w, d, back = 0) => { const k = back + d / 2, x = e.x + e.dx * a - e.nx * k, z = e.z + e.dz * a - e.nz * k; return { x, z, w, d, ry: Math.atan2(e.nx, e.nz) }; };
    const fits = (q, gap) => inside(q.x, q.z, q.w, q.d, q.ry) && !overlaps(q.x, q.z, q.w / 2, q.d / 2, q.ry, gap) && !hitsHighway(q.x, q.z, Math.max(q.w, q.d) / 2);
    const build = (q, h, color, kind, extra) => {
      const c = Math.cos(q.ry), s = Math.sin(q.ry), axis = Math.abs(c) < 1e-3 || Math.abs(s) < 1e-3;
      if (!axis) return addBuilding(t, q.x, q.z, q.w, q.d, h, color, kind, { facing: [0, 1], ry: q.ry, ...extra, ...(extra.roof === 'gable' ? { roofAxis: q.w > q.d ? 'x' : 'z' } : {}) });
      const f = [Math.round(s) + 0, Math.round(c) + 0], w = f[0] ? q.d : q.w, d = f[0] ? q.w : q.d;
      return addBuilding(t, q.x, q.z, w, d, h, color, kind, { facing: f, ...extra, ...(extra.roof === 'gable' ? { roofAxis: w > d ? 'x' : 'z' } : {}) });
    };
    const straight = (b) => { if (!b.ry) cand.push(b); }, E = P.map((a, i) => { const b = P[(i + 1) % P.length], len = dist(...a, ...b), dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len; return { x: a[0], z: a[1], dx, dz, nx: dz, nz: -dx, len }; });
    if (type === 'industrial') { // hale jak największe, wzdłuż najdłuższych ulic
      for (const e of E.slice().sort((a, b) => b.len - a.len)) for (let a = 3; a < e.len - 14;) {
        let done = null;
        for (const w of [58, 46, 36, 28, 20]) { for (const d of [34, 26, 19, 14]) { const q = spot(e, a + w / 2, w, d, 3); if (a + w < e.len - 1 && fits(q, 7)) { done = q; break; } } if (done) break; }
        if (!done) { a += 4; continue; }
        const b = build(done, Math.round(rr(7, 12)), [0x8d99a6, 0x7b8794, 0xa3a3a3, 0x9c6b4f][Math.floor(rand() * 4)], 'hall', { style: 'industrial' });
        if (rand() < 0.45) { const [x, z] = fromBox({ x: b.x, z: b.z, c: Math.cos(b.ry || 0), s: Math.sin(b.ry || 0) }, b.w / 2 - 2, -b.d / 2 + 2); map.props.push({ type: 'chimney', x, z, y: t.plateau, h: rr(18, 28) }); }
        a += done.w + 7;
      }
      return;
    }
    if (type === 'downtown') {
      const depth = rr(10, 13), yard = insetPoly(P, depth + 2.5); // środek kwartału: trawnik na podwórzu
      if (polyArea(yard) > 120 && yard.every(([x, z]) => polyDist(x, z, P) > depth + 2)) walk.yard = yard;
      for (const e of E) for (let a = 0; a < e.len - 6;) {
        const len = rr(8, tall ? 20 : 14); let q = null;
        for (const w of [e.len - a < len + 6 ? e.len - a : len, len, 10, 8]) { const o = spot(e, a + w / 2, w, depth); if (w >= 6 && a + w < e.len + 0.01 && fits(o, 0)) { q = o; break; } }
        if (!q) { a += 1; continue; }
        const h = Math.round(rr(t.hMin, t.hMax * (tall ? 1 : 1.25))), b = build({ ...q, w: q.w - 0.05, d: q.d - 0.05 }, h, t.palette[Math.floor(rand() * t.palette.length)], 'house', { attached: true });
        if (q.w >= 9) straight(b);
        a += q.w;
      }
    } else for (const e of E) {
      const n = Math.max(1, Math.round(e.len / 18)), lot = e.len / n; e.lots = [];
      for (let i = 0; i < n; i++) {
        const w = rr(8, 12), d = rr(8, 12), skip = rand() < t.treeDensity * 0.3; if (lot < w + 1) continue;
        const k = [0, -2, 2].find((o) => fits(spot(e, (i + 0.5) * lot + o, w, d, 2), 3)); if (k == null || skip) continue; const q = spot(e, (i + 0.5) * lot + k, w, d, 2);
        const gable = t.style !== 'adobe' && t.style !== 'office';
        const b = build(q, Math.round(rr(t.hMin * 0.6, Math.min(t.hMax, 9))), t.palette[Math.floor(rand() * t.palette.length)], 'house', { roof: gable ? 'gable' : 'flat' });
        straight(b); e.lots.push({ i, b, q, a0: Math.max(i * lot, 0.75), a1: Math.min((i + 1) * lot, e.len - 0.75), off: k });
      }
    }
    const lots = type === 'downtown' ? [] : gardens(t, P, E, spot);
    // podwórza: drzewa w wolnym środku
    greenery(polyBox(P), (x, z) => polyDist(x, z, P) > 3 && lots.every((l) => { const [u, v] = toBox(l, x, z), g = Math.max(Math.abs(u) - l.hw, Math.abs(v) - l.hd); return Math.abs(g) > 1.2; }), type === 'downtown' ? 13 : 12, 0.6, rand);
  }
  // Ogródki przy skośnych ulicach: działka przylega do ulicy i sięga w głąb, dokąd starczy miejsca. Sąsiedzi mają wspólny płot.
  function gardens(t, P, E, spot) {
    const E0 = 0.75, done = [], houses = E.flatMap((e) => e.lots).map((l) => ({ l, x: l.q.x, z: l.q.z, yaw: l.q.ry, hw: l.q.w / 2 + 1, hl: l.q.d / 2 + 1 }));
    for (const e of E) {
      let prev = null;
      for (const l of e.lots) {
        const w = l.a1 - l.a0, need = l.q.d + 3.4; let f = null; if (l.q.w / 2 + 1 > w / 2 - Math.abs(l.off)) { prev = null; continue; }
        for (const deep of [19, 17, 15, 13.5, 12]) {
          if (deep < need || f) continue;
          const o = spot(e, (l.a0 + l.a1) / 2, w, deep - E0, E0), box = { x: o.x, z: o.z, yaw: o.ry, hw: w / 2 - 0.05, hl: o.d / 2 - 0.05, c: Math.cos(o.ry), s: Math.sin(o.ry) };
          if ([[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([u, v]) => polyDist(...fromBox(box, u * w / 2, v * o.d / 2), P) > 0.3) && !done.some((q) => boxHit(q, box)) && !houses.some((h) => h.l !== l && boxHit(h, box))) f = { ...box, hd: o.d / 2, w, d: o.d, y: t.plateau, ry: o.ry, gapSide: [0, 1], b: l.b.id, i: l.i, sides: [o.d, o.d] };
        }
        if (f) {
          if (prev && prev.i === l.i - 1) { f.sides[0] = 0; prev.sides[1] = Math.max(prev.d, f.d); } // wspólny płot stawia lewy sąsiad
          done.push(f); map.fences.push(f);
        }
        prev = f;
      }
    }
    return done;
  }
  function greenery(q, ok, step, dens, rand) {
    for (let x = q.x0 + step / 2; x < q.x1; x += step) for (let z = q.z0 + step / 2; z < q.z1; z += step) {
      const px = x + (rand() - 0.5) * step * 0.6, pz = z + (rand() - 0.5) * step * 0.6, s = lerp(0.65, 1.05, rand()), kind = rand() < 0.6 ? 'oak' : 'birch';
      if (rand() < dens && ok(px, pz) && !overlaps(px, pz, 1.6, 1.6)) addTree(px, pz, kind, s);
    }
  }
  // Skwer albo plac: trawnik z drzewami, dookoła chodnik; board – miejsce na billboard, które zostaje wolne.
  function parkBlock(t, s, rand, board = null) {
    greenery(s, (x, z) => blockDist(s, x, z) > 6 && !(board && Math.abs(x - board[0]) < 21 && Math.abs(z - board[1]) < 21), 10, 0.75, rand);
  }

  // ---------- 9. cele napadów: lombard + sklepy w miastach, Orlen, Rotex ----------
  const SHOP_NAMES = ['Jubiler', 'Elektronika', 'Apteka', 'Kiosk', 'Butik', 'Sklep myśliwski', 'Monopolowy', 'Kantor', 'Sklep spożywczy', 'Zegarmistrz', 'Księgarnia', 'Salon gier'];
  const SHOP_THEMES = { Jubiler: 'jeweler', Elektronika: 'electronics', Apteka: 'pharmacy', Kiosk: 'kiosk', Butik: 'boutique', 'Sklep myśliwski': 'hunting', Monopolowy: 'liquor', Kantor: 'exchange', 'Sklep spożywczy': 'grocery', Zegarmistrz: 'watches', Księgarnia: 'books', 'Salon gier': 'electronics' }; // v35
  const heistR = (b) => Math.min(b.w, b.d) / 2 - WALL_T - 0.25; // v72: strefa napadu to największe koło, które mieści się w środku (dawniej 7 m, więc wychodziło na ulicę)
  let shopNameIdx = 0;
  for (const t of map.towns) {
    const cand = candidatesT.get(t.id).slice().sort((a, b) => hash01(a.id, 3) - hash01(b.id, 3));
    const want = t.size === 'city' ? 4 : 2;
    let placed = 0;
    const taken = new Set();
    for (const sep of SPECIAL_SEP) for (const b of cand) {
      if (placed >= want) break;
      if (taken.has(b) || !spaced(t.id, b.x, b.z, sep)) continue; // v27: z dala od innych specjalnych miejsc
      const [fx, fz] = b.facing;
      const zx = b.x + fx * (b.w / 2 + 3.2), zz = b.z + fz * (b.d / 2 + 3.2);
      if (resolveCircleRaw(map.colliders, zx, zz, 0.6) || hitsHighway(zx, zz, -4)) continue;
      const type = placed === 0 ? 'pawn' : 'shop';
      const shopName = type === 'shop' ? SHOP_NAMES[shopNameIdx++ % SHOP_NAMES.length] : null;
      b.kind = type; b.h = Math.max(b.h, 6); b.roof = 'flat';
      shopInterior(b, type, type === 'pawn' ? 'pawn' : SHOP_THEMES[shopName] || 'grocery');
      const target = { id: map.targets.length, type, name: type === 'pawn' ? `Lombard (${t.name})` : `${shopName} (${t.name})`,
        shortName: type === 'pawn' ? 'LOMBARD' : shopName.toUpperCase(), townId: t.id, area: t.name, x: b.x, z: b.z, r: heistR(b), y: t.plateau, buildingId: b.id, face: [fx, fz], inside: true };
      map.targets.push(target); t.targets.push(target.id);
      placed++;
      specials.push({ townId: t.id, x: b.x, z: b.z }); taken.add(b);
    }
    if (placed < 2) throw new Error(`Miasto ${t.name}: za mało celów napadu (${placed}).`);
  }
  // Wnętrze sklepu: drzwi od ulicy, lada przy tylnej ścianie, regały / gabloty przy bokach.
  // v35: theme = branża (inny wystrój), regał za ladą, w szerszych sklepach dwie wyspy z towarem.
  function shopInterior(b, type, theme) {
    const [fx, fz] = b.facing;
    const along = fx ? b.d : b.w, deep = fx ? b.w : b.d; // szerokość frontu / głębokość
    const tx = fz, tz = -fx; // kierunek wzdłuż frontu
    const at = (u, v) => ({ x: b.x + tx * u - fx * v, z: b.z + tz * u - fz * v }); // u: wzdłuż frontu, v: w głąb
    const box = (u, v, lu, lv, h, color, kind) => { const p = at(u, v); return { x: p.x, z: p.z, w: Math.abs(tx) * lu + Math.abs(fx) * lv, d: Math.abs(tz) * lu + Math.abs(fz) * lv, h, color, kind }; };
    const back = deep / 2 - WALL_T, side = along / 2 - WALL_T;
    const low = ['pawn', 'jeweler', 'watches', 'exchange'].includes(theme); // niskie gabloty zamiast regałów
    const furn = [box(0, back - 2.2, Math.min(along - 4, 6), 0.9, 1.05, 0x6b4f3a, 'counter'), box(0, back - 0.22, along - 2.4, 0.4, 2.5, 0x6b4f3a, 'backwall')];
    for (const s of [-1, 1]) furn.push(box(s * (side - 0.45), 0, 0.8, Math.max(2, deep - 6), low ? 1.1 : 1.9, 0x8a6a4a, low ? 'case' : 'shelf'));
    if (along >= 11 && deep >= 9.5) for (const s of [-1, 1]) furn.push(box(s * 2.15, -0.4, 1.0, 2.4, low ? 1.1 : 1.35, 0x8a6a4a, low ? 'case' : 'gondola'));
    makeEnterable(b, { doors: [{ side: [fx, fz], off: 0, w: 2.6 }], furn, ceil: 4.2, inner: type === 'pawn' ? 0xe6d3b3 : 0xf3f4f6, floor: type === 'pawn' ? 0x9a7652 : 0xd6d3cd, theme });
  }
  // Orlen: sklepik stacji + wiata z dystrybutorami
  {
    const [fx, fz] = fuel.face;
    const b = addBuilding(null, fuel.x - fx * 14, fuel.z - fz * 14, 16, 10, 5, 0xf1f1f1, 'fuelShop', { y0: fuel.y, style: 'plaster', facing: [fx, fz] });
    map.props.push({ type: 'fuelCanopy', x: fuel.x + fx * 6, z: fuel.z + fz * 6, y: fuel.y, w: 22, d: 12, rot: fx ? Math.PI / 2 : 0 });
    shopInterior(b, 'shop', 'fuel');
    const t = { id: map.targets.length, type: 'fuel', name: 'Stacja Paliw', shortName: 'STACJA PALIW', townId: null, area: 'Stacja Paliw', x: b.x, z: b.z, r: heistR(b), y: fuel.y, buildingId: b.id, face: [fx, fz], inside: true };
    map.targets.push(t); fuel.targetId = t.id;
  }
  // Rotex: duży sklep wielobranżowy. v29: już nie cel napadu – misja „Dostawa z Rotexu” (shared/rotex.js):
  // zaplecze ze schodami do piwnicy, piwnica z paletami pod sklepem, winda towarowa na rampę za sklepem.
  {
    const [fx, fz] = store.face;
    const b = addBuilding(null, store.x - fx * 6, store.z - fz * 6, 24, 14, 7, 0xc8553d, 'store', { y0: store.y, style: 'brick', facing: [fx, fz] });
    const R = RX.buildRotexLayout(b), y = b.y0;
    const BR = R.backroom, x1 = b.x + b.w / 2 - WALL_T, z1 = b.z + b.d / 2 - WALL_T;
    makeEnterable(b, {
      doors: [{ side: [fx, fz], off: 0, w: 2.6 }],
      parts: [{ a: [BR.u, BR.v], b: [x1, BR.v], gaps: [{ c: BR.door, w: BR.doorW }] }, { a: [BR.u, BR.v], b: [BR.u, z1] }],
      furn: R.storeFurn.map((f) => ({ x: (f.minX + f.maxX) / 2, z: (f.minZ + f.maxZ) / 2, w: f.maxX - f.minX, d: f.maxZ - f.minZ, h: f.h, color: f.color, kind: f.kind })),
      ceil: 4.2, inner: 0xf3f4f6, floor: 0xd6d3cd, theme: 'rotex',
    });
    b.rotex = true;
    // kolizje sklepu „wiszą” nad piwnicą – nie blokują postaci 4 m niżej
    for (const c of map.colliders) if (c.id === b.id) c.floating = true;
    const C = R.cellar, T = 0.4, cy = R.cy, H = RX.CELLAR_H;
    const col = (r) => map.colliders.push({ id: -29, rotex: true, ...r });
    // ściany piwnicy, strop (pod posadzką sklepu), regał, schody, szyb windy, skrzynki
    col({ minX: C.minX - T, maxX: C.maxX + T, minZ: C.minZ - T, maxZ: C.minZ, y0: cy, h: H, wall: true });
    col({ minX: C.minX - T, maxX: C.maxX + T, minZ: C.maxZ, maxZ: C.maxZ + T, y0: cy, h: H, wall: true });
    col({ minX: C.minX - T, maxX: C.minX, minZ: C.minZ, maxZ: C.maxZ, y0: cy, h: H, wall: true });
    col({ minX: C.maxX, maxX: C.maxX + T, minZ: C.minZ, maxZ: C.maxZ, y0: cy, h: H, wall: true });
    col({ minX: C.minX - T, maxX: C.maxX + T, minZ: C.minZ - T, maxZ: C.maxZ + T, y0: C.ceil, h: y - C.ceil - 0.02, slab: true, wall: true, floating: true });
    for (const s of R.solid) col({ minX: s.minX, maxX: s.maxX, minZ: s.minZ, maxZ: s.maxZ, y0: s.y0, h: s.h, furn: s.kind !== 'stairs' && s.kind !== 'lift', wall: s.kind === 'stairs' || s.kind === 'lift', kind: s.kind });
    // budka windy towarowej przy wschodniej ścianie (na zewnątrz)
    const L0 = R.lift;
    map.colliders.push({ minX: L0.x - L0.w / 2, maxX: L0.x + L0.w / 2, minZ: L0.z - L0.d / 2, maxZ: L0.z + L0.d / 2, y0: y, h: L0.h, id: -29, rotex: true, wall: true, kind: 'liftBox' });
    map.cellars.push({ minX: C.minX - T, maxX: C.maxX + T, minZ: C.minZ - T, maxZ: C.maxZ + T, y: cy, top: y });
    // trasa dostawczaka: rampa → parking przed sklepem → droga (island.js) → przez Święcany → Simon w Gamracie
    const pts = [[R.van.x, R.van.z], [R.van.x, R.van.z - 12], ...viaRounds(map, L.ROTEX_ROUTE.map((q) => L.px(...q)))];
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]));
    const [sx, sz] = L.px(...L.SIMON.c), [dx, dz] = L.px(...L.SIMON.drop);
    R.route = { route: pts, cum, length: cum[cum.length - 1] };
    R.via = L.ROTEX_VIA;
    R.simon = { x: sx, z: sz, yaw: Math.atan2(dx - sx, dz - sz) };
    R.drop = { x: dx, z: dz, r: 7 };
    map.rotex = R;
  }

  // ---------- 9b. sklepy w miastach (v13): sklep z bronią w Skołyszynie, salon pojazdów w Jaśle ----------
  // Wspólne dla obu drużyn (każda widzi tylko swój towar). Kupione rzeczy odbiera się w bazie:
  // broń u kwatermistrza / magazyniera, pojazdy w garażu. Miejsce = budynek najbliżej punktu z mapy Patryka.
  map.cityShops = {};
  function placeCityShop(key, townName, prefPx, minFront, build) {
    const t = map.towns.find((q) => q.name === townName);
    const [px0, pz0] = L.px(...prefPx);
    const free0 = (b) => b.kind === 'house' && !b.enter && !map.targets.some((o) => dist(o.x, o.z, b.x, b.z) < 24);
    const front = (b) => (b.facing[0] ? b.d : b.w);
    const ok = (b) => {
      const [fx, fz] = b.facing, zx = b.x + fx * (b.w / 2 + 3.2), zz = b.z + fz * (b.d / 2 + 3.2);
      return !resolveCircleRaw(map.colliders, zx, zz, 0.6) && !hitsHighway(zx, zz, -4);
    };
    const all = candidatesT.get(t.id).filter((b) => free0(b) && ok(b));
    // v27: najbliżej punktu z mapy Patryka, ale z odstępem od innych specjalnych miejsc w mieście
    let pick = null;
    for (const sep of SPECIAL_SEP) {
      const cand = all.filter((b) => spaced(t.id, b.x, b.z, sep));
      pick = cand.filter((b) => front(b) >= minFront).sort((a, b) => dist(a.x, a.z, px0, pz0) - dist(b.x, b.z, px0, pz0))[0];
      if (pick) break;
    }
    pick = pick || all.sort((a, b) => front(b) - front(a))[0];
    if (!pick) throw new Error(`${townName}: brak budynku na sklep ${key}`);
    pick.h = Math.max(pick.h, 7); pick.roof = 'flat';
    const [fx, fz] = pick.facing;
    const along = fx ? pick.d : pick.w, deep = fx ? pick.w : pick.d;
    const tx = fz, tz = -fx;
    const at = (u, v) => ({ x: pick.x + tx * u - fx * v, z: pick.z + tz * u - fz * v }); // u wzdłuż frontu, v w głąb
    const box = (u, v, lu, lv, h, color, kind, extra = {}) => { const p = at(u, v); return { x: p.x, z: p.z, w: Math.abs(tx) * lu + Math.abs(fx) * lv, d: Math.abs(tz) * lu + Math.abs(fz) * lv, h, color, kind, ...extra }; };
    const back = deep / 2 - WALL_T, side = along / 2 - WALL_T;
    const shop = build({ b: pick, at, box, back, side, along, deep });
    const npcPos = at(shop.npc[0], shop.npc[1]);
    const s = {
      key, kind: shop.kind, name: shop.name, short: shop.short, town: t.name, townId: t.id, buildingId: pick.id, y: t.plateau,
      x: pick.x, z: pick.z, face: [fx, fz],
      npc: { ...npcPos, yaw: Math.atan2(fx, fz) }, // NPC patrzy w stronę drzwi
      zone: at(shop.npc[0], shop.npc[1] - 2.4), // miejsce klienta przed ladą
      door: { x: pick.x + fx * (pick.w / 2 + 1.5), z: pick.z + fz * (pick.d / 2 + 1.5) },
      displays: (shop.displays || []).map(([u, v, vid]) => ({ ...at(u, v), vid, yaw: Math.atan2(fx, fz) + 0.16 })),
    };
    pick.kind = shop.kind;
    makeEnterable(pick, { doors: [{ side: [fx, fz], off: shop.doorOff || 0, w: shop.doorW || 2.8 }], furn: shop.furn, ceil: 4.6, inner: shop.inner, floor: shop.floor, theme: shop.kind });
    map.cityShops[key] = s;
    specials.push({ townId: t.id, x: pick.x, z: pick.z });
    return s;
  }
  // Sklep z bronią – Skołyszyn (na mapie: południowa część miasta, przy drodze krajowej)
  placeCityShop('weapons', 'Słoneczna Dolina', [560, 150], 10, ({ box, back, side, deep }) => {
    const furn = [box(0, back - 2.2, Math.min(side * 2 - 3, 7), 0.9, 1.05, 0x3f3f46, 'counter')];
    for (const s of [-1, 1]) furn.push(box(s * (side - 0.3), -0.5, 0.5, Math.max(2, deep - 7), 2.4, 0x5b4636, 'gunrack'));
    furn.push(box(0, back - 0.35, Math.min(side * 2 - 2, 8), 0.4, 2.6, 0x5b4636, 'gunrack'));
    furn.push(box(-side + 1.6, -deep / 2 + 3.2, 1.6, 1.6, 0.9, 0x9fd8f0, 'case'));
    return { kind: 'gunShop', name: 'Sklep z bronią', short: 'SKLEP Z BRONIĄ', npc: [0, back - 1.2], furn, inner: 0xe7e0d4, floor: 0x7c6a58 };
  });
  // v50: salon samochodowy – Jasło, własny kwartał przy wschodnim wjeździe (shared/salon.js)
  if (!salonBlock) throw new Error('Jastrzębie Miasto: brak kwartału na salon samochodowy');
  { const c = buildSalon(map, salonBlock, { addBuilding, makeEnterable }); specials.push({ townId: c.townId, x: map.salon.x, z: map.salon.z }, { townId: c.townId, x: 87.5, z: -37.9 }); } // drugi punkt = dawny salon: garaż miejski w Jaśle zostaje tam, gdzie był

  // ---------- 9b2. v24: darmowe garaże miejskie – po jednym w każdym mieście, dla obu drużyn ----------
  // [E] przy bramie: darmowe auto swojej drużyny (najtańsze z garażu), bez czekania. Stoi na ulicy przed bramą.
  map.cityGarages = []; const GARAGE_H = 7.2;
  for (const t of map.towns) {
    const used = (b) => map.targets.some((o) => dist(o.x, o.z, b.x, b.z) < 24) || Object.values(map.cityShops).some((c) => dist(c.x, c.z, b.x, b.z) < 30);
    const front = (b) => (b.facing[0] ? b.d : b.w);
    const spot = (b, k) => { const [fx, fz] = b.facing; return { x: b.x + fx * (b.w / 2 + k), z: b.z + fz * (b.d / 2 + k) }; };
    const clear = (b) => [3.2, 6.5].every((k) => { const q = spot(b, k); return !resolveCircleRaw(map.colliders, q.x, q.z, k > 4 ? 1.6 : 0.6) && !hitsHighway(q.x, q.z, -4); });
    const halls = map.buildings.filter((b) => b.townId === t.id && b.kind === 'hall' && !b.ry && Math.max(b.w, b.d) <= 22 && !map.props.some((p) => p.type === 'chimney' && dist(p.x, p.z, b.x, b.z) < 20)); // v90: mała hala też się nadaje
    const all = [...candidatesT.get(t.id).filter((b) => b.kind === 'house'), ...halls].filter((b) => !b.enter && !used(b) && front(b) >= 8 && clear(b));
    // jak najbliżej środka miasta, żeby łatwo trafić – ale z odstępem od innych specjalnych miejsc (v27)
    let pick = null;
    for (const sep of SPECIAL_SEP) { pick = all.filter((b) => spaced(t.id, b.x, b.z, sep)).sort((a, b) => dist(a.x, a.z, t.x, t.z) - dist(b.x, b.z, t.x, t.z))[0]; if (pick) break; }
    pick = pick || all.sort((a, b) => dist(a.x, a.z, t.x, t.z) - dist(b.x, b.z, t.x, t.z))[0];
    if (!pick) throw new Error(`${t.name}: brak budynku na garaż miejski`);
    const [fx, fz] = pick.facing;
    pick.kind = 'cityGarage'; pick.style = 'industrial'; pick.roof = 'flat'; pick.h = GARAGE_H; pick.color = 0x9aa3ad;
    const zone = spot(pick, 2.6), car = spot(pick, 6.5); // brama, krąg i auto zostają na swoim miejscu, choć budynek rośnie
    growGarage(pick, fx, fz);
    map.cityGarages.push({ id: map.cityGarages.length, town: t.name, townId: t.id, buildingId: pick.id, x: pick.x, z: pick.z, y: t.plateau, face: [fx, fz],
      zone, car: { ...car, yaw: Math.atan2(fz, -fx) }, door: { w: Math.min(front(pick) - 2, 5.8), h: 4.2 } });
    specials.push({ townId: t.id, x: pick.x, z: pick.z });
  }

  // v68: garaż jest większy od domu, z którego powstał. Front zostaje przy chodniku; budynek rośnie w bok i do tyłu, tylko w wolne miejsce kwartału.
  function growGarage(b, fx, fz) {
    const walk = map.sidewalks.find((s) => onBlock(s, b.x, b.z)), coll = map.colliders.find((c) => c.id === b.id);
    const r = { minX: b.x - b.w / 2, maxX: b.x + b.w / 2, minZ: b.z - b.d / 2, maxZ: b.z + b.d / 2 }, GAP = 1.2, EDGE = 2.4, STEP = 0.25;
    const free = (q) => [[q.minX, q.minZ], [q.maxX, q.minZ], [q.maxX, q.maxZ], [q.minX, q.maxZ]].every(([x, z]) => blockDist(walk, x, z) >= EDGE)
      && !map.colliders.some((c) => c !== coll && c.maxX > q.minX - GAP && c.minX < q.maxX + GAP && c.maxZ > q.minZ - GAP && c.minZ < q.maxZ + GAP);
    const grow = (keys, max) => { let left = max; for (const [k, s] of keys) while (left > 0) { const q = { ...r, [k]: r[k] + s * STEP }; if (!free(q)) break; r[k] = q[k]; left -= STEP; } };
    if (walk) { grow([fx ? (fx > 0 ? ['minX', -1] : ['maxX', 1]) : (fz > 0 ? ['minZ', -1] : ['maxZ', 1])], 2); grow(fx ? [['minZ', -1], ['maxZ', 1]] : [['minX', -1], ['maxX', 1]], 3.5); }
    Object.assign(b, { x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2, w: r.maxX - r.minX, d: r.maxZ - r.minZ });
    Object.assign(coll, r, { h: b.h }); occupied.push({ x: b.x, z: b.z, hw: b.w / 2, hd: b.d / 2 });
  }

  // ---------- 9c. v15: misja „Artur do wulkanu” – garaż z wywrotką (Święcany), szopa (Bieździadka) ----------
  buildVolcanoMission();
  function buildVolcanoMission() {
    const B = truckBlock;
    if (!B) throw new Error('Zielone Pola: brak kwartału na garaż wywrotki');
    const t = B.t, y = t.plateau;
    // garaż: brama od północy (od ulicy), w środku wywrotka przodem do bramy
    const G = { w: 10, d: 15, h: 7 };
    const gx = B.x0 + 1 + G.w / 2 + 2, gz = B.z0 + G.d / 2 + 0.5;
    const gb = addBuilding(t, gx, gz, G.w, G.d, G.h, 0x9aa3ad, 'truckGarage', { facing: [0, -1], roof: 'flat', style: 'industrial' });
    makeEnterable(gb, { doors: [{ side: [0, -1], off: 0, w: 5.8, h: 4.6 }], ceil: 6.4, inner: 0xd9dde2, floor: 0x8b8f94, theme: 'truckGarage',
      furn: [{ x: gx - 4.3, z: gz + 1.5, w: 0.7, d: 5, h: 2.2, color: 0x4b5563, kind: 'rack' }, { x: gx + 4.25, z: gz + 2.5, w: 0.8, d: 3.6, h: 1, color: 0x7c5a3a, kind: 'workbench' }] });
    gb.garageDoor = { w: 5.8, h: 4.6 };
    const doorZ = gz - G.d / 2;
    // plac obok: hałda żwiru i szyld firmy
    map.props.push({ type: 'gravelPile', x: B.x1 - 7, z: B.z1 - 8, y, s: 1.3 });
    map.colliders.push({ minX: B.x1 - 11, maxX: B.x1 - 3, minZ: B.z1 - 12, maxZ: B.z1 - 4, y0: y, h: 2.2, id: -8, kind: 'gravel' });
    map.props.push({ type: 'billboard', x: B.x1 - 4, z: B.z0 + 2, y, rot: 0, text: 'WYWROTKI – usługi transportowe' });
    // szopa w Bieździadce: drzwiami do drogi (na południe), Artur stoi przed nią
    const sh = map.pois.shed;
    const sb = addBuilding(null, sh.x, sh.z - 1.5, 8, 6, 3.4, 0x7a5232, 'barn', { y0: sh.y, roof: 'gable', roofAxis: 'x', style: 'wood', facing: [0, 1] });
    sb.shed = true; sb.roofColor = 0x6b4a33;
    const route = (pts) => { const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1])); return { route: pts, cum, length: cum[cum.length - 1] }; };
    const roadZ = (x, a, b) => lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]));
    const farmRoad = L.ROADS.find((r) => r.some((q) => q[0] === 1000 && q[1] === 280));
    const fi = farmRoad.findIndex((q) => q[0] === 1000 && q[1] === 280);
    const shedRoad = L.px(L.ARTUR_SHED.c[0], roadZ(L.ARTUR_SHED.c[0], farmRoad[fi - 1], farmRoad[fi]));
    const front = { x: sh.x, z: sh.z + 4.5 };
    // ulica na północnym skraju miasteczka prowadzi na wschód, do wjazdu wschodniej drogi
    const entry = L.px(...L.VOLCANO_ROUTE_A[L.VOLCANO_ROUTE_A.length - 1]);
    const ptsA = [[gx, doorZ - 3], [gx, B.bz], [entry[0], B.bz], ...viaRounds(map, [...L.VOLCANO_ROUTE_A].reverse().map((q) => L.px(...q))), L.px(1000, 280), shedRoad, [front.x, front.z]];
    const rl = map.roadLines.find((q) => q.mountain), V = map.volcano;
    const ptsB = [[front.x, front.z], shedRoad, ...viaRounds(map, L.VOLCANO_ROUTE_B.map((q) => L.px(...q))), ...rl.pts.slice(1)];
    map.volcanoMission = {
      name: 'Artur do wulkanu',
      garage: { x: gx, z: gz, w: G.w, d: G.d, y, doorZ, buildingId: gb.id },
      owner: { x: gx + G.w / 2 + 2.2, z: doorZ - 1.6, yaw: Math.PI, y },
      truck: { x: gx, z: gz + 1.2, yaw: Math.PI },
      shed: { x: sh.x, z: sh.z, y: sh.y, buildingId: sb.id },
      artur: { x: front.x + 2.5, z: front.z + 0.5, yaw: 0, y: sh.y },
      a: route(ptsA), b: route(ptsB),
      park: { ...V.park },
      crater: { x: V.x, z: V.z, r: V.r, rimY: V.rimY, lavaY: V.lavaY },
    };
  }

  // ---------- 9d. v17: misja „Na kopaninach” – willa Łysego (Kopaniny) i billboardy w 5 miastach ----------
  buildLysy();
  function buildLysy() {
    const V = map.pois.villa, y = V.y;
    const at = (lx, lz) => ({ x: V.x + lx, z: V.z + lz });
    const solid = (lx, lz, w, d, h, kind) => { const p = at(lx, lz); map.colliders.push({ minX: p.x - w / 2, maxX: p.x + w / 2, minZ: p.z - d / 2, maxZ: p.z + d / 2, y0: y, h, id: -10, kind }); return { ...p, w, d, h }; };
    // ogrodzenie (kamienny mur) z bramą od południa, na wprost błotnistej drogi
    const WX = 37, WZ = 35, T = 0.6, GATE = 12, WH = 1.9;
    const walls = [
      solid(0, -WZ, WX * 2, T, WH, 'villaWall'), solid(-WX, 0, T, WZ * 2, WH, 'villaWall'), solid(WX, 0, T, WZ * 2, WH, 'villaWall'),
      solid(-(WX + GATE / 2) / 2, WZ, WX - GATE / 2, T, WH, 'villaWall'), solid((WX + GATE / 2) / 2, WZ, WX - GATE / 2, T, WH, 'villaWall'),
    ];
    const villa = solid(0, -18, 26, 14, 10.6, 'villa');              // ceglany dwór z łamanym dachem (v84), front na południe (z = −11)
    const garage = solid(-27, 4, 10, 22, 5.4, 'villaGarage');         // 3 garaże, bramy na wschód (do podjazdu)
    const fountain = solid(6, 14, 4.6, 4.6, 2.2, 'fountain');
    // v84: wieżyczka, kolumny portyku, cyprysy i latarnie są bryłami, przez które nie da się przejść
    const turret = solid(12, -12.2, 5, 5, 12.4, 'villa');
    const columns = [-4.7, -1.9, 1.9, 4.7].map((lx) => solid(lx, -7.4, 0.8, 0.8, 6, 'villaColumn'));
    const cypresses = [[-8.6, 18.6], [-8.6, 22.6], [-8.6, 26.6], [-8.6, 30.6], [8.6, 26.6], [8.6, 30.6], [17, -5], [17, 1], [17, 7], [17, 13], [17, 19]].map(([lx, lz]) => solid(lx, lz, 0.7, 0.7, 4.4, 'villaTree'));
    // latarnie: post – słup, wall – kinkiet, gate – na słupie bramy, urn – na postumencie przy schodach; y – wysokość światła
    const lamps = [['post', -7.4, 20.6, 3.2], ['post', -7.4, 28.6, 3.2], ['post', 7.4, 28.6, 3.2], ['post', 16, 10, 3.2], ['post', 16, -2, 3.2], ['wall', -21.75, 0.5, 2.9], ['wall', -21.75, 7.5, 2.9],
      ['wall', -2.1, -10.7, 3], ['wall', 2.1, -10.7, 3], ['gate', -(GATE / 2 + 0.5), WZ, 4.5], ['gate', GATE / 2 + 0.5, WZ, 4.5]].map(([kind, lx, lz, h]) => { if (kind === 'post') solid(lx, lz, 0.3, 0.3, 3, 'villaLamp'); return { ...at(lx, lz), y: y + h, h, kind }; });
    // kostka brukowa (rozłączne prostokąty) i całe miejsca, w których nie rośnie trawa
    const rect = (x0, x1, z0, z1) => ({ x0: V.x + x0, x1: V.x + x1, z0: V.z + z0, z1: V.z + z1 });
    const paved = [rect(-22, 15, -9, 16), rect(-6.5, 15, 16, 24), rect(-6.5, 6.5, 24, WZ + 2)];
    const bare = [...paved, rect(-14, 15, -25.5, -9), rect(-33, -22, -7.5, 15.5), rect(-8.5, 8.5, -35, -25)]; // bruk, dwór z rabatami, garaże, taras z basenem
    // auta sportowe przed garażami (przodem do bram) i jedno przed wejściem
    const cars = [
      { body: 'super', paint: 0xdc2626, lx: -15.5, lz: -3.5, yaw: -Math.PI / 2 },
      { body: 'coupe', paint: 0xfacc15, lx: -15.5, lz: 3.5, yaw: -Math.PI / 2 },
      { body: 'muscle', paint: 0x111827, lx: -15.5, lz: 10.5, yaw: -Math.PI / 2 },
      { body: 'super', paint: 0xf8fafc, lx: 9, lz: -5, yaw: Math.PI / 2 + 0.25 },
    ].map((c) => { const p = at(c.lx, c.lz); const along = Math.abs(Math.sin(c.yaw)) > 0.7; solid(c.lx, c.lz, along ? 4.6 : 2.2, along ? 2.2 : 4.6, 1.4, 'car'); return { ...c, x: p.x, z: p.z, y }; });
    const gate = at(0, WZ);
    // błotnista droga: od północnej obwodnicy, kręto przez las, do bramy
    const mud = [...L.LYSY_MUD_ROAD.map((q) => L.px(...q)), [gate.x, gate.z + 6], [gate.x, gate.z - 4]];
    const mudLen = mud.reduce((a, q, i) => a + (i ? dist(mud[i - 1][0], mud[i - 1][1], q[0], q[1]) : 0), 0);
    // tabliczki Łysego (emerytowany boss, v82) wbite przy drodze (co ok. 24 m, na przemian po obu stronach)
    const SIGNS = ['DROGA PRYWATNA', 'ŁYSY – EMERYTOWANY BOSS', 'SZUKAM NASTĘPCY', 'UWAGA NA TRAKTOR', 'KIEDYŚ TO MIASTO BYŁO MOJE', 'ZWOLNIJ, SZEF ODPOCZYWA', 'TEREN ŁYSEGO', 'NIE DEPTAĆ RÓŻ!'];
    const signs = [];
    { let acc = 0, side = 1, next = 14, k = 0;
      for (let i = 0; i < mud.length - 2; i++) {
        const [ax, az] = mud[i], [bx, bz] = mud[i + 1], len = dist(ax, az, bx, bz), dx = (bx - ax) / len, dz = (bz - az) / len;
        while (next < acc + len) {
          const s0 = next - acc, cx = ax + dx * s0, cz = az + dz * s0;
          const x = cx - dz * 5.2 * side, z = cz + dx * 5.2 * side;
          signs.push({ x, z, y: heightAt(map, x, z), rot: Math.atan2(dz * side, -dx * side) + Math.PI, text: SIGNS[k++ % SIGNS.length] });
          side = -side; next += 24;
        }
        acc += len;
      }
    }
    map.lysy = {
      name: 'W Cichej Kniei',
      villa: { x: V.x, z: V.z, y, hw: V.hw, hd: V.hd, wx: WX, wz: WZ, wallT: T, wallH: WH, gateW: GATE, body: villa, garage, fountain, pool: { ...at(0, -30.5), w: 13, d: 5.5 }, turret, columns, cypresses, lamps, paved, bare },
      walls, cars, gate, mud, mudLen, signs, treePosters: [],
      npc: { ...at(-6, 1), yaw: 0, y },                                   // Łysy przed willą, twarzą do bramy
      tractor: { ...at(11, 19), yaw: Math.PI / 2 },                        // tu staje nagroda – Traktor Łysego
      boards: [],
    };
    // billboardy w miastach (place w zarezerwowanych kwartałach)
    L.LYSY_BOARDS.forEach((def, i) => {
      const B = lysyBlocks[i];
      if (!B) throw new Error(`${def.town}: brak kwartału na billboard Łysego`);
      const t = B.t, yy = t.plateau;
      const [fx, fz] = def.face || [0, 1], tx = fz, tz = -fx;
      const cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2;
      const b = { i, town: t.name, townId: t.id, x: cx - fx * 4, z: cz - fz * 4, y: yy, fx, fz, tx, tz, plaza: { x0: B.x0, x1: B.x1, z0: B.z0, z1: B.z1 } };
      // cokół pod nogami billboardu i pomostem (nie da się wejść pod pomost)
      const c0 = { x: b.x, z: b.z }, U = PLINTH.u, pts = [[-U, PLINTH.v0], [U, PLINTH.v0], [-U, PLINTH.v1], [U, PLINTH.v1]].map(([u, v]) => [c0.x + tx * u + fx * v, c0.z + tz * u + fz * v]);
      map.colliders.push({ minX: Math.min(...pts.map((q) => q[0])), maxX: Math.max(...pts.map((q) => q[0])), minZ: Math.min(...pts.map((q) => q[1])), maxZ: Math.max(...pts.map((q) => q[1])), y0: yy, h: PLINTH.h, id: -11, kind: 'plinth' });
      // drzewa w narożnikach placu i dwie latarnie
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) addTree(cx + sx * 13.5, cz + sz * 13.5, 'oak', 0.8);
      for (const s of [-1, 1]) { const lx = cx + tx * s * 9 + fx * 6, lz = cz + tz * s * 9 + fz * 6; map.props.push({ type: 'lamp', x: lx, z: lz, y: yy, rot: Math.atan2(-fx, -fz) }); }
      map.lysy.boards.push(b);
    });
    map.kombajn = buildMarket(map); // v44: rynek w Szerzynach – Kombajn, stragany, miejsce pick-upa
  }

  // ---------- 10. bazy (v40): jeden budynek z garażem, parter + piętro, taras, plac i ogrodzenie ----------
  for (const b of map.allBases) buildBase(b);
  function buildBase(b) {
    const pol = b.team === 'police', P = b.plan;
    const nb = (x, z, w, d, h, c, kind, style, extra = {}) => addBuilding(null, x, z, w, d, h, c, kind, { y0: b.y, style, team: b.team, ...extra });
    const swap = Math.abs(Math.sin(b.rot)) > 0.5, XZ = (p) => [p.x, p.z];
    const dir = (lx, lz) => { const o = b.local(0, 0), q = b.local(lx, lz); return [Math.round(q.x - o.x), Math.round(q.z - o.z)]; };
    const SIDE = { F: dir(0, 1), B: dir(0, -1), R: dir(1, 0), L: dir(-1, 0) };
    // otwór w ścianie zewnętrznej: t – pozycja wzdłuż ściany (x dla F/B, v dla L/R), C – budynek (parter albo piętro)
    const hole = (C, s, t, w, extra) => { const q = s === 'F' || s === 'B' ? b.pv(t, 0) : b.pv(0, t), side = SIDE[s]; return { side, off: side[0] ? q.z - C.z : q.x - C.x, w, ...extra }; };
    const parts = (L0) => L0.map((p) => {
      const alongX = p.a[1] === p.b[1], along = (t) => { const q = alongX ? b.pv(t, p.a[1]) : b.pv(p.a[0], t); return (alongX !== swap) ? q.x : q.z; };
      return { a: XZ(b.pv(...p.a)), b: XZ(b.pv(...p.b)), kind: p.kind || 'inner', h: p.h || (p.kind === 'rail' ? BS.RAIL_H : null), gaps: (p.gaps || []).map(([c, w]) => ({ c: along(c), w })) };
    });
    const furn = (L0) => L0.map(([kind, x, v, w, d, h, solid = true]) => ({ ...b.box([x, v, w, d]), h, kind, solid }));
    const wins = (C, L0) => L0.map(([s, t, w, y0, y1]) => hole(C, s, t, w, { y0, y1 }));
    const rect = (x0, x1, v0, v1) => { const q = b.box([(x0 + x1) / 2, (v0 + v1) / 2, x1 - x0, v1 - v0]); return { minX: q.x - q.w / 2, maxX: q.x + q.w / 2, minZ: q.z - q.d / 2, maxZ: q.z + q.d / 2 }; };
    const st = P.stairs, look = { facing: SIDE.F, baseIndex: b.index };

    // parter: wysokość bryły = wysokość kondygnacji, nad nim strop
    const M = b.main, wallC = pol ? 0xe8edf3 : [0x8a4a38, 0x6e5d54, 0x7d5a45][b.index % 3];
    const main = nb(M.x, M.z, M.w, M.d, P.F, wallC, pol ? 'hq' : 'hideout', pol ? 'plaster' : 'brick', { ...look, storey: 0 });
    b.mainId = main.id;
    makeEnterable(main, {
      doors: [hole(main, 'F', P.door.x, P.door.w, { closed: true }), ...P.gates.map((g) => hole(main, 'F', g.x, g.w, { h: P.gateH, closed: true, roller: true }))],
      parts: [...parts(P.parts), ...parts([{ a: [st.x0, st.v1 + 0.15], b: [st.x1, st.v1 + 0.15] }, { a: [st.x1, 0], b: [st.x1, st.v1 + 0.15] }])], // ścianki przy schodach
      furn: furn(P.furn), windows: wins(main, P.win), ceil: P.F, inner: pol ? 0xe9eef5 : 0x8a7360, floor: pol ? 0xb8c0cc : 0x6b5847, theme: pol ? 'hq' : 'hideout',
    });
    // piętro: osobna „bryła” postawiona na parterze
    const U0 = b.box([(P.up[0] + P.up[1]) / 2, P.D / 2, P.up[1] - P.up[0], P.D]);
    const up = nb(U0.x, U0.z, U0.w, U0.d, P.H2, wallC, main.kind, main.style, { ...look, storey: 1, y0: b.y + P.F });
    b.upId = up.id;
    makeEnterable(up, { doors: [hole(up, 'L', P.terraceDoor[0], P.terraceDoor[1])], parts: parts(P.upParts), furn: furn(P.upFurn), windows: wins(up, P.upWin), ceil: P.H2, inner: main.enter.inner, floor: main.enter.floor, theme: pol ? 'hqUp' : 'hideoutUp' });
    // środek budynku w układzie planu (klient przelicza z niego pokoje)
    main.plan = { rooms: P.rooms, cx: 0, cv: P.D / 2 }; up.plan = { rooms: P.upRooms, cx: (P.up[0] + P.up[1]) / 2, cv: P.D / 2 };
    // strop (z otworem na schody), dach i balustrady tarasu – kolizje „wiszące” (parter ich nie czuje)
    const slab = (r, y0, h) => map.colliders.push({ ...r, y0, h, id: up.id });
    const W2 = P.W / 2, yF = b.y + P.F;
    for (const r of [[-W2, st.x0, 0, P.D], [st.x1, W2, 0, P.D], [st.x0, st.x1, st.v1 + 0.15, P.D]]) slab(rect(...r), yF - 0.2, 0.2);
    slab(rect(P.up[0], P.up[1], 0, P.D), yF + P.H2 - 0.2, 0.2);
    const e = 0.2;
    for (const r of [[-W2, P.up[0], 0, e], [-W2, P.up[0], P.D - e, P.D], [-W2, -W2 + e, 0, P.D]]) slab(rect(...r), yF, BS.RAIL_H + 0.2);
    for (const c of map.colliders) if (c.id === up.id) { c.floating = true; c.upper = true; }
    { const S = rect(st.x0, st.x1, st.v0 - 0.35, st.v1 + 0.15), lo = b.pv(st.x0, 0), hi = b.pv(st.x1, 0), alongX = !swap;
      map.storeys.push({ base: b, ...rect(P.up[0], P.up[1], 0, P.D), y0: b.y, y: yF, top: yF + P.H2, terrace: rect(-W2, P.up[0], 0, P.D), stairs: { ...S, alongX, a: alongX ? lo.x : lo.z, b: alongX ? hi.x : hi.z } }); }
    // v42: rzeczy na dachu kryjówki, po którym można chodzić (wygląd: basesExterior.js, „dach”)
    if (!pol) for (const [x, v, w, d, h] of [[3, 3, 1.8, 1.3, 1.2], [-3.6, 3.4, 1, 1, 1.9], [11.5, P.D - 0.8, 9, 0.4, 3.4], [13.4, 2, 1, 1, 1.4], [15.6, 2.4, 1.4, 1.4, 1.6],
      ...[[[0, 9, 2.8, 2.8, 4.5]], [0, 1, 2, 3].map((i) => [-3 + i * 2.6, 9, 1.6, 3, 0.9]), [[0.5, 9, 4, 4, 0.8]]][b.index % 3]])
      map.colliders.push({ ...rect(x - w / 2, x + w / 2, v - d / 2, v + d / 2), y0: yF + P.H2, h, id: up.id, floating: true, upper: true });
    // v35: do bazy wchodzi się przez zamknięte drzwi klawiszem [E] (server/systems/doors.js)
    b.door = { ...b.pv(P.door.x, P.D), y: b.y, out: { ...b.pv(P.door.x, P.D + 1.3), yaw: b.rot }, in: { ...b.pv(P.door.x, P.D - 1.6), yaw: b.rot + Math.PI } };

    // plac: wyposażenie z kolizjami i ogrodzenie
    b.yard = P.yard.map(([kind, lx, lz, w, d, h]) => ({ kind, ...b.local(lx, lz), w: swap ? d : w, d: swap ? w : d, lx, lz, lw: w, ld: d, h }));
    for (const q of b.yard) map.colliders.push({ minX: q.x - q.w / 2, maxX: q.x + q.w / 2, minZ: q.z - q.d / 2, maxZ: q.z + q.d / 2, y0: b.y, h: q.kind === 'tower' ? q.h - TOWER_ROOF : q.h, id: -5 }); // v42: na wieżyczkę można wejść
    const [hw, hd] = BS.YARD.half, W = 0.8, g = BS.YARD.gateHalf;
    const wall = (lx, lz, w, d) => { const p = b.local(lx, lz); nb(p.x, p.z, swap ? d : w, swap ? w : d, 2.4, pol ? 0xced4da : 0x6c584c, 'wall', 'stone'); };
    wall(0, -hd, hw * 2, W); wall(-hw, 0, W, hd * 2); wall(hw, 0, W, hd * 2);
    wall(-(hw + g) / 2, hd, hw - g, W); wall((hw + g) / 2, hd, hw - g, W);
  }

  // ---------- 11. Bieździadka ----------
  // v45: pole, które wchodziło na szosę, przycinamy z tej strony, z której ubywa najmniej ziemi (4 m od jezdni = pobocze i miedza)
  const clearOfRoads = (q) => {
    const gap = (r) => { let m = 1e9; for (let i = 0; i <= 80; i++) { const x = lerp(r.ax, r.bx, i / 80), z = lerp(r.az, r.bz, i / 80); m = Math.min(m, Math.hypot(Math.max(q.x0 - x, 0, x - q.x1), Math.max(q.z0 - z, 0, z - q.z1))); } return m - r.w / 2; };
    for (const r of highways) while (gap(r) < 4) {
      const cut = [['x0', 1], ['x1', -1], ['z0', 1], ['z1', -1]].map(([k, s]) => { const o = q[k], g0 = gap(r); q[k] += s; const gain = gap(r) - g0; q[k] = o; return [gain / (k[0] === 'x' ? q.z1 - q.z0 : q.x1 - q.x0), k, s]; }).sort((a, b) => b[0] - a[0])[0];
      if (cut[0] <= 0) break;
      q[cut[1]] += cut[2];
    }
    return { x: (q.x0 + q.x1) / 2, z: (q.z0 + q.z1) / 2, w: q.x1 - q.x0, d: q.z1 - q.z0 };
  };
  {
    const y = farm.y;
    map.farms.push({ x: farm.x, z: farm.z, y, name: farm.name });
    addBuilding(null, farm.x - 14, farm.z, 10, 8, 5, 0xf1e3c8, 'farmhouse', { y0: y, roof: 'gable', roofAxis: 'x', style: 'plaster' });
    addBuilding(null, farm.x + 6, farm.z + 2, 12, 16, 7, 0xa4342a, 'barn', { y0: y, roof: 'gable', roofAxis: 'z', style: 'wood' });
    map.props.push({ type: 'silo', x: farm.x + 18, z: farm.z - 6, y, h: 14 });
    map.props.push({ type: 'windmill', x: farm.x + 30, z: farm.z + 10, y, h: 16 });
    map.colliders.push({ minX: farm.x + 15, maxX: farm.x + 21, minZ: farm.z - 9, maxZ: farm.z - 3, y0: y, h: 14, id: -1 });
    map.fences.push({ x: farm.x + 4, z: farm.z, w: 64, d: 40, y, gapSide: [0, 1], style: FARM_STYLE, gx: farm.x - 14, gate: 3.2 });
    const crops = ['wheat', 'green', 'plowed', 'corn', 'rapeseed', 'wheat'];
    [[822, 208, 880, 254], [890, 206, 958, 238], [966, 210, 1034, 262], [832, 294, 900, 340], [912, 296, 986, 340], [994, 294, 1040, 332]].forEach((r, k) => {
      const [ax, az] = L.px(r[0], r[1]), [bx, bz] = L.px(r[2], r[3]);
      map.fields.push({ ...clearOfRoads({ x0: ax, x1: bx, z0: az, z1: bz }), crop: crops[k], rot: 0 });
    });
    // żniwa: wschodnia część pierwszego pola pszenicy jest już skoszona (ściernisko z belami siana),
    // na granicy pracuje kombajn, przy stodole stoi ciągnik z przyczepą i sterta kostek
    {
      const f = map.fields[map.fields.length - 6], cut = 0.36, x0 = f.x - f.w / 2, x1 = f.x + f.w / 2;
      const xs = x1 - f.w * cut;
      map.fields.push({ x: (xs + x1) / 2, z: f.z, w: x1 - xs, d: f.d, crop: 'stubble', rot: 0 });
      f.w = xs - x0; f.x = (x0 + xs) / 2;
      const solid = (x, z, hw, hd, h, kind) => map.colliders.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd, y0: heightAt(map, x, z), h, id: -4, kind });
      const cx = xs + 6, cz = f.z - f.d * 0.12;
      map.props.push({ type: 'combine', x: cx, z: cz, y: heightAt(map, cx, cz), rot: Math.PI });
      solid(cx, cz, 3.4, 4.6, 4, 'combine');
      for (let k = 0; k < 14; k++) {
        const bx = xs + 10 + hash01(k, 7, 11) * (x1 - xs - 16), bz = f.z - f.d / 2 + 6 + hash01(k, 7, 12) * (f.d - 12);
        map.props.push({ type: 'bale', x: bx, z: bz, y: heightAt(map, bx, bz), rot: hash01(k, 7, 13) * Math.PI });
        solid(bx, bz, 0.75, 0.75, 1.5, 'bale');
      }
      const tx = farm.x + 6, tz = farm.z + 17;
      map.props.push({ type: 'tractor', x: tx, z: tz, y, rot: Math.PI / 2 });
      solid(tx + 1.5, tz, 5.6, 1.3, 3, 'tractor');
      map.props.push({ type: 'baleStack', x: farm.x - 4, z: farm.z + 12, y, rot: 0 });
      solid(farm.x - 4, farm.z + 12, 2.6, 1.6, 2.4, 'bales');
    }
    map.areas.push({ kind: 'poi', name: farm.name, minX: L.px(820, 0)[0], maxX: L.px(1042, 0)[0], minZ: L.px(0, 204)[1], maxZ: L.px(0, 342)[1] });
  }

  // ---------- 12. latarnia morska, chata na bagnach ----------
  map.props.push({ type: 'lighthouse', x: light.x, z: light.z, y: light.y, h: 30 });
  map.colliders.push({ minX: light.x - 3.5, maxX: light.x + 3.5, minZ: light.z - 3.5, maxZ: light.z + 3.5, y0: light.y, h: 30, id: -3 });
  addBuilding(null, light.x - 11, light.z + 7, 8, 6, 4, 0xf4f1ea, 'house', { y0: light.y, roof: 'gable', roofAxis: 'x', style: 'plaster', facing: [0, 1] });
  {
    const hy = heightAt(map, hut.x, hut.z);
    addBuilding(null, hut.x, hut.z, 8, 7, 4, 0x5c4033, 'house', { y0: Math.max(0.5, hy), roof: 'gable', roofAxis: 'x', style: 'wood', facing: [1, 0] });
    map.props.push({ type: 'boardwalk', x: hut.x + 22, z: hut.z, y: 0.8, w: 32, d: 3 });
  }
  buildLightYard(map, light);
  buildPort(map, addBuilding, light);
  map.areas.push({ kind: 'swamp', name: map.swamp.name, ellipse: map.swamp });
  map.areas.push({ kind: 'forest', name: map.forest.name, poly: map.forest.area });
  map.areas.push({ kind: 'mountains', name: map.mountains.name, poly: map.mountains.area });

  const flatsHit0 = (x, z, m) => map.flats.some((f) => Math.abs(x - f.x) < f.hw + m && Math.abs(z - f.z) < f.hd + m);
  const nearRiverW = (x, z, m) => nearLake(map, x, z, m) || map.rivers.some((r) => { for (let i = 0; i < r.pts.length - 1; i++) if (pointSegDist(x, z, r.pts[i][0], r.pts[i][1], r.pts[i + 1][0], r.pts[i + 1][1]) < r.w / 2 + m) return true; return false; });
  const forbiddenEarly = (x, z) => inAnyTown(x, z, 24) || map.allBases.some((b) => Math.abs(x - b.x) < b.halfW + 20 && Math.abs(z - b.z) < b.halfD + 20) || flatsHit0(x, z, 8) || hitsHighway(x, z, 5) ||
    map.fields.some((f) => Math.abs(x - f.x) < f.w / 2 + 6 && Math.abs(z - f.z) < f.d / 2 + 6);
  const isl0 = bboxOf(map.coast);
  // ---------- 12b. urozmaicenie mapy: latarnie, słupy energetyczne, billboardy, skały, łodzie, biwak ----------
  {
    const onLand = (x, z, m = 2) => heightAt(map, x, z) > 0.8 && !nearRiverW(x, z, m);
    // latarnie wzdłuż szos przy miastach (co 32 m, naprzemiennie po obu stronach)
    for (const rl of map.roadLines) {
      let s0 = 0, side = 1;
      for (const r of rl.segs) {
        const len = dist(r.ax, r.az, r.bx, r.bz), dx = (r.bx - r.ax) / len, dz = (r.bz - r.az) / len;
        for (let s = (32 - (s0 % 32)) % 32; s < len; s += 32) {
          const cx = r.ax + dx * s, cz = r.az + dz * s;
          if (!inAnyTown(cx, cz, 190) || inAnyTown(cx, cz, 6)) continue;
          side = -side;
          const x = cx - dz * (r.w / 2 + 2.6) * side, z = cz + dx * (r.w / 2 + 2.6) * side;
          if (map.allBases.some((b) => Math.abs(x - b.x) < b.halfW + 8 && Math.abs(z - b.z) < b.halfD + 8)) continue;
          if (hitsHighway(x, z, 0.5) || flatsHit0(x, z, 2) || inAnyTown(x, z, 8)) continue; // v65: nie na łuku wjazdu do miasta
          map.props.push({ type: 'lamp', x, z, y: heightAt(map, x, z), rot: Math.atan2(dz * side, -dx * side) });
        }
        s0 += len;
      }
    }
    // linia energetyczna wzdłuż południowej obwodnicy
    {
      const rl = map.roadLines[1], pts = [];
      let acc = 0;
      for (const r of rl.segs) {
        const len = dist(r.ax, r.az, r.bx, r.bz), dx = (r.bx - r.ax) / len, dz = (r.bz - r.az) / len;
        for (let s = (48 - (acc % 48)) % 48; s < len; s += 48) {
          const x = r.ax + dx * s + dz * 16, z = r.az + dz * s - dx * 16;
          const ok = onLand(x, z, 4) && !inAnyTown(x, z, 10) && !hitsHighway(x, z, 2) && !flatsHit0(x, z, 4) &&
            !map.allBases.some((b) => Math.abs(x - b.x) < b.halfW + 10 && Math.abs(z - b.z) < b.halfD + 10);
          pts.push(ok ? [x, heightAt(map, x, z), z] : null);
        }
        acc += len;
      }
      map.props.push({ type: 'powerline', pts });
    }
    // billboardy przy drogach
    const boards = [['PVZ – Policja vs Złodzieje', 0, 0.35], ['Witamy w Jastrzębim Mieście!', 6, 0.5], ['Stacja Paliw – tankuj taniej', 10, 0.5], ['Spokojna Farma – świeże mleko', 11, 0.55], ['Zielone Pola – wieś nad rzeką', 1, 0.75]];
    for (const [text, li, t] of boards) {
      const rl = map.roadLines[li]; if (!rl) continue;
      const r = rl.segs[Math.min(rl.segs.length - 1, Math.floor(t * rl.segs.length))];
      const len = dist(r.ax, r.az, r.bx, r.bz), dx = (r.bx - r.ax) / len, dz = (r.bz - r.az) / len;
      for (const side of [1, -1]) {
        const x = (r.ax + r.bx) / 2 - dz * 14 * side, z = (r.az + r.bz) / 2 + dx * 14 * side;
        if (!onLand(x, z, 6) || inAnyTown(x, z, 4) || hitsHighway(x, z, 3)) continue;
        map.props.push({ type: 'billboard', x, z, y: heightAt(map, x, z), rot: Math.atan2(-dz * side, dx * side) + Math.PI / 2, text });
        break;
      }
    }
    // skały: góry i wybrzeże
    for (let gx = isl0.minX; gx < isl0.maxX; gx += 36) for (let gz = isl0.minZ; gz < isl0.maxZ; gz += 36) {
      const i = Math.round(gx), j = Math.round(gz);
      const x = gx + (hash01(i, j, 21) - 0.5) * 30, z = gz + (hash01(i, j, 22) - 0.5) * 30;
      const h = heightAt(map, x, z); if (h < 0.7) continue;
      const mount = signedPolyDist(x, z, map.mountains.area) > -40, coast = signedPolyDist(x, z, map.coast) < 26;
      if (hash01(i, j, 23) > (mount ? 0.55 : coast ? 0.35 : 0.03)) continue;
      if (forbiddenEarly(x, z) || nearRiverW(x, z, 3)) continue;
      if (dist(x, z, map.volcano.x, map.volcano.z) < map.volcano.r + 10) continue; // v15: nie w kraterze ani na jego krawędzi
      const sc = 0.6 + hash01(i, j, 24) * (mount ? 2.4 : 1.2);
      map.props.push({ type: 'rock', x, z, y: h, s: sc, rot: hash01(i, j, 25) * 6.28 });
      if (sc > 1.4) map.colliders.push({ minX: x - sc * 0.8, maxX: x + sc * 0.8, minZ: z - sc * 0.8, maxZ: z + sc * 0.8, y0: h, h: sc * 1.2, id: -5, kind: 'rock' });
    }
    // v15: wulkan – pierścień skał na krawędzi krateru (nie da się wjechać ani wejść do lawy);
    // lawę, żar i dym rysuje klient (prop 'volcano')
    {
      const V = map.volcano, N = 76, R = V.r + 1.7;
      for (let k = 0; k < N; k++) {
        const a = (k / N) * Math.PI * 2, x = V.x + Math.cos(a) * R, z = V.z + Math.sin(a) * R, h = heightAt(map, x, z);
        const sc = 1.05 + hash01(k, 7, 31) * 0.5;
        map.props.push({ type: 'rimRock', x, z, y: h, s: sc, rot: hash01(k, 7, 32) * 6.28 });
        map.colliders.push({ minX: x - 1.35, maxX: x + 1.35, minZ: z - 1.35, maxZ: z + 1.35, y0: h, h: 2.4, id: -9, kind: 'rimRock' });
      }
      map.props.push({ type: 'volcano', x: V.x, z: V.z, r: V.r, rimY: V.rimY, lavaY: V.lavaY });
      buildViewpoint(map);
    }
    // łodzie na rzece
    // v55: to prawdziwe łodzie, do których można wsiąść (systems/boats.js)
    map.freeBoats ||= [];
    const boatAt = (x, z, yaw) => { if (heightAt(map, x, z) < DEEP_WATER) map.freeBoats.push({ x, z, yaw }); };
    { const rv = map.rivers[0]; for (const k of [5, 11]) { const [ax, az] = rv.pts[k], [bx, bz] = rv.pts[k + 1]; boatAt((ax + bx) / 2, (az + bz) / 2, Math.atan2(bx - ax, bz - az)); } }
    // biwak w lesie: namiot i ognisko (ogień rysuje klient)
    {
      const [cx, cz] = L.px(905, 120);
      const y = heightAt(map, cx, cz);
      map.pois.camp = { x: cx, z: cz, y };
      map.props.push({ type: 'tent', x: cx - 4, z: cz - 3, y: heightAt(map, cx - 4, cz - 3), rot: 0.4 });
      map.props.push({ type: 'campfire', x: cx, z: cz, y });
      map.colliders.push({ minX: cx - 6.2, maxX: cx - 1.8, minZ: cz - 5.2, maxZ: cz - 0.8, y0: y, h: 2, id: -6, kind: 'tent' });
    }
  }

  // ---------- 13. drzewa (stała formuła rozmieszczenia) ----------
  const flatsHit = (x, z, m) => map.flats.some((f) => Math.abs(x - f.x) < f.hw + m && Math.abs(z - f.z) < f.hd + m);
  const inField = (x, z) => map.fields.some((f) => Math.abs(x - f.x) < f.w / 2 + 5 && Math.abs(z - f.z) < f.d / 2 + 5) || dist(x, z, farm.x, farm.z) < 45;
  const nearRiver = (x, z, m) => nearLake(map, x, z, m) || map.rivers.some((r) => { for (let i = 0; i < r.pts.length - 1; i++) if (pointSegDist(x, z, r.pts[i][0], r.pts[i][1], r.pts[i + 1][0], r.pts[i + 1][1]) < r.w / 2 + m) return true; return false; });
  const forbidden = (x, z, m = 0) => {
    if (inAnyTown(x, z, 22 + m)) return true;
    for (const b of map.allBases) if (Math.abs(x - b.x) < b.halfW + 18 + m && Math.abs(z - b.z) < b.halfD + 18 + m) return true;
    if (flatsHit(x, z, 6 + m)) return true;
    if (dist(x, z, map.volcano.x, map.volcano.z) < map.volcano.r + 110) return true; // v15: nagi stożek wulkanu
    if (nearMud(x, z, 6 + m)) return true; // v17: błotnista droga do willi Łysego
    return hitsHighway(x, z, 4 + m);
  };
  const LY = map.lysy, mudSegs = LY.mud.slice(1).map((q, i) => [LY.mud[i][0], LY.mud[i][1], q[0], q[1]]);
  function nearMud(x, z, m) { if (Math.abs(z - LY.villa.z) > 260 || Math.abs(x - LY.villa.x) > 200) return false; return mudSegs.some(([ax, az, bx, bz]) => pointSegDist(x, z, ax, az, bx, bz) < m); }
  // v17: las wokół willi Łysego jest gęstszy (gąszcz), żeby z obwodnicy nie było jej widać
  // (także pas łąki między lasem a obwodnicą – od drogi widać tylko ścianę lasu)
  const ringZ = LY.mud[0][1];
  const thicket = (x, z) => dist(x, z, LY.villa.x, LY.villa.z) < 230 && z < ringZ - 14 && (pointInPoly(x, z, map.forest.area) || Math.abs(x - LY.villa.x) < 200);
  const SP = 13;
  const isl = bboxOf(map.coast);
  for (let gx = isl.minX; gx < isl.maxX; gx += SP) for (let gz = isl.minZ; gz < isl.maxZ; gz += SP) {
    const i = Math.round(gx), j = Math.round(gz);
    const x = gx + (hash01(i, j, 1) - 0.5) * SP * 0.9, z = gz + (hash01(i, j, 2) - 0.5) * SP * 0.9;
    const r = hash01(i, j, 3);
    const h = heightAt(map, x, z);
    if (h < 0.6) continue;
    let dens, type;
    const inMount = signedPolyDist(x, z, map.mountains.area) > -60, hill = hillsAt(map, x, z) > 14; // v65: na górach za Rotexem świerki, rzadsze ku szczytom
    const e = Math.hypot((x - map.swamp.x) / map.swamp.rx, (z - map.swamp.z) / map.swamp.rz);
    if (thicket(x, z)) { dens = 1; type = hash01(i, j, 4) < 0.8 ? 'pine' : 'birch'; }
    else if (pointInPoly(x, z, map.forest.area)) { dens = 0.8; type = r < 0.85 * dens ? (hash01(i, j, 4) < 0.85 ? 'pine' : 'birch') : null; }
    else if (e < 1) { dens = 0.22; type = hash01(i, j, 4) < 0.55 ? 'dead' : 'oak'; }
    else if (inMount) { dens = h > 175 ? 0 : h > 120 ? 0.12 : 0.4; type = 'pine'; }
    else if (hill) { dens = h > 75 ? 0.15 : 0.42; type = hash01(i, j, 4) < 0.85 ? 'pine' : 'birch'; }
    else if (pointInPoly(x, z, map.palms.area)) { dens = 0.2; type = hash01(i, j, 4) < 0.7 ? 'palm' : 'oak'; }
    else {
      const grove = smoothstep(0.0, 0.32, noise(x / 230 + 40, z / 230 - 12, 3));
      dens = 0.04 + grove * 0.8;
      const q = hash01(i, j, 4);
      type = q < 0.45 ? 'pine' : q < 0.82 ? 'oak' : 'birch';
    }
    if (r >= dens || !type) continue;
    if (forbidden(x, z) || inField(x, z) || nearRiver(x, z, 4)) continue;
    if (map.pois.camp && dist(x, z, map.pois.camp.x, map.pois.camp.z) < 16) continue;
    if (signedPolyDist(x, z, map.coast) < 18 && type !== 'palm') continue;
    addTree(x, z, type, 0.8 + hash01(i, j, 5) * 0.7);
  }
  // v17: podszyt w gąszczu przy willi – drugie, przesunięte o pół oczka sito młodych świerków
  for (const [ox, oz, kk] of [[0.5, 0.5, 0], [0.5, 0, 1], [0, 0.5, 2], [0.25, 0.75, 3], [0.75, 0.25, 4]]) for (let gx = LY.villa.x - 230; gx < LY.villa.x + 230; gx += SP) for (let gz = LY.villa.z - 230; gz < LY.villa.z + 230; gz += SP) {
    const i = Math.round(gx), j = Math.round(gz);
    const x = gx + SP * ox + (hash01(i, j, 41 + kk) - 0.5) * SP * 0.35, z = gz + SP * oz + (hash01(i, j, 46 + kk) - 0.5) * SP * 0.35;
    if (!thicket(x, z) || hash01(i, j, 51 + kk) > 0.9 || heightAt(map, x, z) < 0.6) continue;
    if (forbidden(x, z, -1) || inField(x, z) || nearRiver(x, z, 4)) continue;
    if (map.pois.camp && dist(x, z, map.pois.camp.x, map.pois.camp.z) < 16) continue;
    const r = hash01(i, j, 56 + kk);
    addTree(x, z, r < 0.7 ? 'pine' : 'birch', kk < 3 ? 0.75 + r * 0.6 : 0.5 + r * 0.3);
  }
  // v17: plakaty Łysego przybite do drzew wzdłuż błotnistej drogi (strona plakatu do drogi)
  {
    let last = null;
    const cands = map.trees.filter((t) => thicket(t.x, t.z) && t.s > 0.7 && nearMud(t.x, t.z, 12)).map((t) => {
      let best = null;
      for (const [ax, az, bx, bz] of mudSegs) { const d = pointSegDist(t.x, t.z, ax, az, bx, bz); if (!best || d < best.d) best = { d, ax, az, bx, bz }; }
      const len = dist(best.ax, best.az, best.bx, best.bz), k = clamp(((t.x - best.ax) * (best.bx - best.ax) + (t.z - best.az) * (best.bz - best.az)) / (len * len), 0, 1);
      const px = best.ax + (best.bx - best.ax) * k, pz = best.az + (best.bz - best.az) * k;
      return { t, rot: Math.atan2(px - t.x, pz - t.z), along: px * 0.37 + pz }; // rot: plakat patrzy w stronę drogi
    }).sort((a, b) => a.along - b.along);
    for (const c of cands) {
      if (last && dist(c.t.x, c.t.z, last.x, last.z) < 5.5) continue;
      last = c.t;
      LY.treePosters.push({ x: c.t.x, z: c.t.z, y: c.t.y, s: c.t.s, rot: c.rot, kind: hash01(Math.round(c.t.x), Math.round(c.t.z), 45) < 0.55 ? 'boss' : 'heir' });
    }
  }
  function addTree(x, z, type, s) {
    const y = heightAt(map, x, z);
    map.trees.push({ x, z, y, s, type });
    map.colliders.push({ minX: x - 0.4 * s, maxX: x + 0.4 * s, minZ: z - 0.4 * s, maxZ: z + 0.4 * s, y0: y, h: 6 * s, id: -2, tree: map.trees[map.trees.length - 1] });
  }

  pavedTrees(map); // v72

  // v50: duże rekwizyty, przez które dotąd się przechodziło (komin, wiatrak, Orlen: filary, dystrybutory i pylon) – zatrzymują też auta i kule
  for (const p of map.props) {
    const solid = (x, z, w, d, h, kind = p.type) => map.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, y0: p.y, h, id: -32, kind });
    if (p.type === 'chimney') solid(p.x, p.z, 2, 2, p.h); else if (p.type === 'windmill') solid(p.x, p.z, 0.95, 0.95, p.h);
    else if (p.type === 'fuelCanopy') {
      const c = Math.cos(p.rot || 0), s = Math.sin(p.rot || 0), at = (a, b, w, d, h) => solid(p.x + c * a + s * b, p.z - s * a + c * b, Math.abs(c) * w + Math.abs(s) * d, Math.abs(s) * w + Math.abs(c) * d, h, 'fuel');
      for (const a of [-1, 1]) for (const b of [-1, 1]) at(a * (p.w / 2 - 1.5), b * (p.d / 2 - 1.5), 0.5, 0.5, 5.3);
      for (const a of [-1, 0, 1]) at(a * 6, 0, 2.4, 0.6, 2.25);
      solid(p.x + 16, p.z + 10, 2.3, 2.3, 9.4, 'fuel');
    }
  }
  map.props = map.props.filter((p) => p.type !== 'lamp' || !map.roundabouts.some((q) => dist(p.x, p.z, q.x, q.z) < q.R + 2)); // v46: latarnie nie stoją na jezdni ronda
  buildFences(map);
  buildLadders(map);
  buildGrid(map);
  buildStands(map);
  return map;
}

// v72: drzewa nie rosną prosto z chodnika. Na bruku zostaje najwyżej jedno na kwartał, w co trzecim kwartale, i stoi w kamiennej
// skrzyni (model i hitbox: treeBox w street.js). Trawniki dzielnic mieszkaniowych i wysepka parkingu bez zmian.
const LAWN_EDGE = 3.2, WALK_Y = 0.16; // szerokość chodnika wokół trawnika i jego wysokość (jak w client/js/world.js)
export function pavedBlock(map, x, z) { // kwartał, na którego bruku leży punkt
  const s = map.sidewalks.find((q) => onBlock(q, x, z, -1)); if (!s || s.parking) return null;
  const lawn = s.yard ? polyDist(x, z, s.yard) > 1 : (s.type === 'residential' || s.type === 'park') && blockDist(s, x, z) > LAWN_EDGE;
  return lawn ? null : s;
}
function pavedTrees(map) {
  const blocks = new Map(), gone = new Set(), solid = map.colliders.filter((c) => !c.tree);
  for (const t of map.trees) { const s = pavedBlock(map, t.x, t.z); if (s) { gone.add(t); if (!blocks.has(s)) blocks.set(s, []); blocks.get(s).push(t); } }
  for (const [s, list] of blocks) {
    if (hash01(Math.round(s.x0), Math.round(s.z0), 72) > 0.4) continue;
    const t = list.find((q) => blockDist(s, q.x, q.z) > 3 && !resolveCircleRaw(solid, q.x, q.z, 2.6)); // z miejscem na przejście obok
    if (t) { gone.delete(t); t.box = true; t.y = s.y + WALK_Y + TREE_BOX.soil; }
  }
  map.trees = map.trees.filter((t) => !gone.has(t));
  map.colliders = map.colliders.filter((c) => !gone.has(c.tree));
}

// v46: trasa GPS omija wyspę ronda – wierzchołek w środku ronda zastępuje łuk po prawej stronie wyspy (ruch okrężny)
function viaRounds(map, pts) {
  return pts.flatMap((p, i) => {
    const q = i && i < pts.length - 1 && map.roundabouts.find((o) => dist(o.x, o.z, p[0], p[1]) < 3); if (!q) return [p];
    const ang = (o) => Math.atan2(o[1] - q.z, o[0] - q.x), a = ang(pts[i - 1]) - 0.4, T = Math.PI * 2, sweep = (((a - ang(pts[i + 1]) - 0.4) % T) + T) % T, n = Math.max(2, Math.ceil(sweep / 0.4));
    return Array.from({ length: n + 1 }, (_, k) => [q.x + Math.cos(a - sweep * k / n) * q.lane, q.z + Math.sin(a - sweep * k / n) * q.lane]);
  });
}

function resolveCircleRaw(cols, x, z, r) {
  for (const c of cols) {
    const px = clamp(x, c.minX, c.maxX), pz = clamp(z, c.minZ, c.maxZ);
    if ((x - px) ** 2 + (z - pz) ** 2 >= r * r) continue;
    if (!c.o) return true;
    const [u, v] = toBox(c.o, x, z); if (Math.hypot(Math.max(0, Math.abs(u) - c.o.hw), Math.max(0, Math.abs(v) - c.o.hd)) < r) return true;
  }
  return false;
}

// ------------------------------------------------------------------ wysokość terenu
// Siatka 4 m. Kolejność: surowy teren → płaskie miasta/bazy/place → drogi (wygładzony profil)
// → koryta rzek → morze → mosty (osobna nakładka w heightAt).
const HCELL = 4;
function buildHeight(map) {
  const H = map.half, n = Math.ceil((H * 2) / HCELL) + 1;
  const data = new Float32Array(n * n);
  const X = (i) => -H + i * HCELL;
  const idx = (v) => clamp(Math.round((v + H) / HCELL), 0, n - 1);
  const isl = bboxOf(map.coast);
  const mBox = bboxOf(map.mountains.area);
  // 1. surowy teren (poza wyspą: płytkie dno, potem nadpisane przez morze)
  for (let j = 0; j < n; j++) {
    const z = X(j);
    for (let i = 0; i < n; i++) {
      const x = X(i);
      data[j * n + i] = (x > isl.minX - 80 && x < isl.maxX + 80 && z > isl.minZ - 80 && z < isl.maxZ + 80) ? map.raw(x, z) : -14;
    }
  }
  const forRect = (minX, maxX, minZ, maxZ, fn) => {
    for (let j = idx(minZ); j <= idx(maxZ); j++) for (let i = idx(minX); i <= idx(maxX); i++) fn(i, j, X(i), X(j));
  };
  // 2. płaskie obszary (z łagodnym przejściem)
  const flats = [
    ...map.towns.map((t) => ({ minX: t.minX - 12, maxX: t.maxX + 12, minZ: t.minZ - 12, maxZ: t.maxZ + 12, y: t.plateau, blend: 90 })),
    ...map.allBases.map((b) => ({ minX: b.x - b.halfW - 10, maxX: b.x + b.halfW + 10, minZ: b.z - b.halfD - 10, maxZ: b.z + b.halfD + 10, y: b.y, blend: 80 })),
    ...map.flats.map((f) => ({ minX: f.x - f.hw, maxX: f.x + f.hw, minZ: f.z - f.hd, maxZ: f.z + f.hd, y: f.y, blend: 40 })),
  ];
  const applyFlats = (exact) => {
    for (const f of flats) {
      const m = exact ? 0 : f.blend;
      forRect(f.minX - m, f.maxX + m, f.minZ - m, f.maxZ + m, (i, j, x, z) => {
        const dx = Math.max(0, f.minX - x, x - f.maxX), dz = Math.max(0, f.minZ - z, z - f.maxZ);
        const d = Math.hypot(dx, dz);
        const k = j * n + i;
        if (exact) { if (d === 0) data[k] = f.y; }
        else data[k] = lerp(f.y, data[k], smoothstep(0, f.blend, d));
      });
    }
  };
  mountainCorridor(map, data, n, X, idx);
  applyFlats(false);
  const sample = (x, z) => {
    const fx = clamp((x + H) / HCELL, 0, n - 1.001), fz = clamp((z + H) / HCELL, 0, n - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    return lerp(lerp(data[j * n + i], data[j * n + i + 1], u), lerp(data[(j + 1) * n + i], data[(j + 1) * n + i + 1], u), v);
  };
  // 3. profile dróg: próbki co 6 m, wygładzone, z ograniczeniem nachylenia
  // Dwa przebiegi: najpierw każda droga osobno, potem wspólna wysokość we wszystkich skrzyżowaniach
  // (wcześniej drogi schodziły się na różnych wysokościach i na skrzyżowaniach powstawały progi).
  const STEP = 6, nodeKey = (p) => `${Math.round(p[0] * 2)}:${Math.round(p[1] * 2)}`;
  let nodeY = null;
  for (let round = 0; round < 2; round++) {
  if (round) {
    const at = new Map();
    for (const rl of map.roadLines) rl.pts.forEach((p, i) => { const k = nodeKey(p); if (!at.has(k)) at.set(k, []); at.get(k).push(rl.profileAt(rl.cum[i])); });
    nodeY = new Map([...at].filter(([, v]) => v.length > 1).map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length]));
  }
  for (const rl of map.roadLines) {
    const cum = [0];
    for (let i = 1; i < rl.pts.length; i++) cum.push(cum[i - 1] + dist(rl.pts[i - 1][0], rl.pts[i - 1][1], rl.pts[i][0], rl.pts[i][1]));
    const total = cum[cum.length - 1];
    const ns = Math.max(2, Math.ceil(total / STEP) + 1);
    const pos = (s) => { let k = 0; while (k < cum.length - 2 && cum[k + 1] < s) k++; const t = (s - cum[k]) / Math.max(1e-6, cum[k + 1] - cum[k]); return [lerp(rl.pts[k][0], rl.pts[k + 1][0], t), lerp(rl.pts[k][1], rl.pts[k + 1][1], t)]; };
    let prof = Array.from({ length: ns }, (_, k) => { const [x, z] = pos(Math.min(total, k * STEP)); return Math.max(1.2, sample(x, z)); });
    // próbki w miastach / bazach / placach są przypięte do ich wysokości
    const pin = prof.map((_, k) => { const [x, z] = pos(Math.min(total, k * STEP)); const f = flats.find((q) => x >= q.minX && x <= q.maxX && z >= q.minZ && z <= q.maxZ); return f ? f.y : null; });
    // v15: droga górska zaczyna się na obwodnicy – pierwszy punkt na wysokości obwodnicy (bez progu na skrzyżowaniu)
    if (rl.mountain) {
      const [jx, jz] = rl.pts[0];
      for (const o of map.roadLines) {
        if (o === rl || !o.profileAt) continue;
        const vi = o.pts.findIndex((q) => Math.abs(q[0] - jx) < 0.5 && Math.abs(q[1] - jz) < 0.5);
        if (vi >= 0) { pin[0] = o.profileAt(o.cum[vi]); break; }
      }
    }
    if (nodeY) rl.pts.forEach((p, i) => {
      const y = nodeY.get(nodeKey(p)), k = Math.min(ns - 2, Math.floor(cum[i] / STEP));
      if (y != null) for (const q of [k, k + 1]) if (pin[q] == null || (rl.mountain && q === 0)) pin[q] = y;
    });
    for (let pass = 0; pass < 4; pass++) prof = prof.map((v, k) => { if (pin[k] != null) return pin[k]; let s = 0, c = 0; for (let q = -4; q <= 4; q++) { const kk = k + q; if (kk >= 0 && kk < ns) { s += prof[kk]; c++; } } return s / c; });
    const GR = rl.maxGrade || 0.12; // v15: droga górska ma własny limit
    for (let pass = 0; pass < 6; pass++) { // nachylenie max ~12%
      for (let k = 1; k < ns; k++) if (pin[k] == null) prof[k] = clamp(prof[k], prof[k - 1] - STEP * GR, prof[k - 1] + STEP * GR);
      for (let k = ns - 2; k >= 0; k--) if (pin[k] == null) prof[k] = clamp(prof[k], prof[k + 1] - STEP * GR, prof[k + 1] + STEP * GR);
    }
    // v42: podjazd do miasta jednym łagodnym łukiem – bez progu na krawędzi płaskiego placu (auto na nim podskakiwało)
    if (rl.ease) { const e = pin.findIndex((y, k) => k > 1 && y != null), a = prof[1]; for (let k = 2; k < e; k++) prof[k] = lerp(a, prof[e], smoothstep(1, e, k)); }
    rl.cum = cum; rl.total = total;
    rl.profileAt = (s) => { const f = clamp(s / STEP, 0, ns - 1.001); const k = Math.floor(f); return lerp(prof[k], prof[k + 1], f - k); };
  }
  }
  // 4. rasteryzacja dróg: najbliższa droga dla każdej komórki
  const dBest = new Float32Array(n * n).fill(1e9), hBest = new Float32Array(n * n), rBest = new Float32Array(n * n);
  const R = 40;
  for (const rl of map.roadLines) {
    const rr = rl.blendR || R; // v15: droga górska – teren wokół już dopasowany (mountainCorridor), tu tylko jezdnia
    rl.segs.forEach((r, si) => {
      const s0 = rl.cum[si], vx = r.bx - r.ax, vz = r.bz - r.az, len2 = vx * vx + vz * vz, len = Math.sqrt(len2);
      forRect(Math.min(r.ax, r.bx) - R, Math.max(r.ax, r.bx) + R, Math.min(r.az, r.bz) - R, Math.max(r.az, r.bz) + R, (i, j, x, z) => {
        const t = clamp(((x - r.ax) * vx + (z - r.az) * vz) / len2, 0, 1);
        const d = Math.hypot(x - (r.ax + vx * t), z - (r.az + vz * t));
        const k = j * n + i;
        if (d < dBest[k]) { dBest[k] = d; hBest[k] = rl.profileAt(s0 + t * len); rBest[k] = rr; }
      });
    });
  }
  for (let k = 0; k < n * n; k++) if (dBest[k] < rBest[k]) data[k] = lerp(hBest[k], data[k], smoothstep(ROAD_WIDTH / 2 + 2, rBest[k], dBest[k]));
  applyFlats(true);
  // 5. v65: jeziora – misa z plażą; nisko położony brzeg jest podsypany, żeby woda się nie rozlewała
  // v66: misa nie wchodzi pod miasta, bazy i place (asfalt z tyłu Jasła wisiał do 1,2 m nad gruntem); poza nimi grunt opada najwyżej 0,45 m na metr
  const yardFloor = (x, z, list = flats) => { let y = -1e9; for (const f of list) y = Math.max(y, f.y - 0.45 * Math.hypot(Math.max(0, f.minX - x, x - f.maxX), Math.max(0, f.minZ - z, z - f.maxZ))); return y; };
  for (const q of map.lakes) {
    const B = 75, M = Math.max(q.rx, q.rz) * 1.17 * (1 + B / Math.min(q.rx, q.rz)); // B – jak daleko od wody misa przechodzi w naturalny teren
    forRect(q.x - M, q.x + M, q.z - M, q.z + M, (i, j, x, z) => {
      const d = lakeDist(q, x, z), k = j * n + i; if (d >= B) return;
      const y = d < 0 ? Math.max(-4.5, d * 0.24) : lerp(d * 0.13, data[k], smoothstep(6, B, d));
      if (y < data[k]) data[k] = Math.min(data[k], Math.max(y, yardFloor(x, z))); else if (d > 0 && d < 14) data[k] = Math.max(data[k], Math.min(d * 0.13, 1.6));
    });
  }
  // 5a. koryta rzek
  for (const rv of map.rivers) {
    for (let s = 0; s < rv.pts.length - 1; s++) {
      const [ax, az] = rv.pts[s], [bx, bz] = rv.pts[s + 1];
      const vx = bx - ax, vz = bz - az, len2 = vx * vx + vz * vz;
      forRect(Math.min(ax, bx) - R, Math.max(ax, bx) + R, Math.min(az, bz) - R, Math.max(az, bz) + R, (i, j, x, z) => {
        const t = clamp(((x - ax) * vx + (z - az) * vz) / len2, 0, 1);
        const d = Math.hypot(x - (ax + vx * t), z - (az + vz * t));
        const k = j * n + i;
        const carve = -2.6 + Math.max(0, d - rv.w / 2) * 0.42;
        if (carve < data[k]) data[k] = carve;
      });
    }
  }
  // 5a. v15: krater wulkanu – lej o stromych ścianach z jeziorem lawy na dnie
  const V = map.volcano;
  if (V) forRect(V.x - V.r, V.x + V.r, V.z - V.r, V.z + V.r, (i, j, x, z) => {
    const d = Math.hypot(x - V.x, z - V.z);
    if (d >= V.r) return;
    const f = smoothstep(V.r * 0.42, V.r, d);
    const bowl = V.lavaY - 5 + (V.rimY + 0.5 - (V.lavaY - 5)) * Math.pow(f, 0.75);
    const k = j * n + i;
    if (bowl < data[k]) data[k] = bowl;
  });
  // 5b. skarpy wokół miast i baz: teren przy krawędzi płaskiego placu nie może tworzyć pionowej ściany
  // (np. koryto rzeki tuż przy Szerzynach) – najwyżej ok. 30° spadku od krawędzi
  for (const f of flats.slice(0, map.towns.length + map.allBases.length)) {
    const M = 70, SL = 0.58;
    forRect(f.minX - M, f.maxX + M, f.minZ - M, f.maxZ + M, (i, j, x, z) => {
      const d = Math.hypot(Math.max(0, f.minX - x, x - f.maxX), Math.max(0, f.minZ - z, z - f.maxZ));
      if (d === 0) return;
      const k = j * n + i;
      data[k] = clamp(data[k], f.y - SL * d, f.y + SL * d);
    });
  }
  // 6. morze: plaże i dno
  const polys = [map.coast, ...map.islets], townFlats = flats.slice(0, map.towns.length);
  const quays = map.flats.filter((f) => f.quay);
  for (let j = 0; j < n; j++) {
    const z = X(j);
    for (let i = 0; i < n; i++) {
      const x = X(i);
      const k = j * n + i;
      if (quays.some((q) => x >= q.x - q.hw && x <= q.x + q.hw && z >= q.z - q.hd && z <= q.z + q.hd)) continue; // nabrzeże portu
      let sd = -1e9;
      if (x > isl.minX - 150 && x < isl.maxX + 150 && z > isl.minZ - 150 && z < isl.maxZ + 150) for (const p of polys) sd = Math.max(sd, signedPolyDist(x, z, p));
      else sd = -200;
      const mk = (x > mBox.minX - 200 && x < mBox.maxX + 200 && z > mBox.minZ - 200 && z < mBox.maxZ + 200) ? smoothstep(-120, 40, signedPolyDist(x, z, map.mountains.area)) : 0;
      const mh = hillsAt(map, x, z) > 0 ? smoothstep(4, 22, hillsAt(map, x, z)) : 0; // v65: góry za Rotexem stoją blisko morza
      const cap = -0.8 + sd * lerp(lerp(0.11, 0.75, mh), 2.4, mk);
      if (cap < data[k]) data[k] = sd > 0 ? Math.min(data[k], Math.max(cap, yardFloor(x, z, townFlats))) : cap; // v66: plaża nie podcina ulic miasta (północny brzeg Skołyszyna)
      if (data[k] < -14) data[k] = -14;
    }
  }
  map.hgrid = { n, data };
  // 7. mosty: tam, gdzie droga biegnie wysoko nad terenem (rzeka, morze)
  for (const rl of map.roadLines) {
    rl.segs.forEach((r, si) => {
      const len = dist(r.ax, r.az, r.bx, r.bz);
      let run = null;
      const flush = () => {
        if (!run) return;
        // v10: płytkie, krótkie zagłębienia pod drogą (np. w górach) to nie rzeka – bez mostu
        if (run.e - run.s > 3 && (run.depth > 2 || run.e - run.s > 20)) {
          // v10: przęsło dochodzące do wierzchołka łamanej wychodzi kilka metrów poza niego, żeby
          // na zakręcie mostu (wstęga drogi jest tam zaokrąglona) nie było szczeliny między przęsłami
          const t0 = (run.s < 1 ? -6 : Math.max(0, run.s - 2)) / len, t1 = (run.e > len - 2 ? len + 6 : Math.min(len, run.e + 2)) / len;
          map.bridges.push({ ax: lerp(r.ax, r.bx, t0), az: lerp(r.az, r.bz, t0), bx: lerp(r.ax, r.bx, t1), bz: lerp(r.az, r.bz, t1), w: BRIDGE_W, walk: true,
            y0: rl.profileAt(rl.cum[si] + t0 * len), y1: rl.profileAt(rl.cum[si] + t1 * len), roadId: r.id });
        }
        run = null;
      };
      for (let s = 0; s <= len; s += 1.5) {
        const x = lerp(r.ax, r.bx, s / len), z = lerp(r.az, r.bz, s / len);
        const low = sample(x, z) < rl.profileAt(rl.cum[si] + s) - 0.35 && !flats.some((q) => x >= q.minX && x <= q.maxX && z >= q.minZ && z <= q.maxZ);
        if (low) { if (!run) run = { s, e: s, depth: 0 }; else run.e = s; run.depth = Math.max(run.depth, rl.profileAt(rl.cum[si] + s) - sample(x, z)); } else flush();
      }
      flush();
    });
  }
  for (const b of map.bridges) {
    const m = ROAD_WIDTH + 4; // obrys jak przed v45 – od niego zależą odstępy znaków i przystanków
    b.minX = Math.min(b.ax, b.bx) - m; b.maxX = Math.max(b.ax, b.bx) + m;
    b.minZ = Math.min(b.az, b.bz) - m; b.maxZ = Math.max(b.az, b.bz) + m;
    b.len = dist(b.ax, b.az, b.bx, b.bz);
  }
  // 8. v65: przyczółki – grunt przed mostem i pod jego początkiem sięga wysokości jezdni. Wcześniej opadający brzeg zostawiał
  // próg na wjeździe (i pęknięcie w asfalcie, bo brzeg biegnie skosem do drogi).
  for (const b of map.bridges) {
    const r = map.roads[b.roadId], rl = map.roadLines[r.line], L0 = dist(r.ax, r.az, r.bx, r.bz), ux = (r.bx - r.ax) / L0, uz = (r.bz - r.az) / L0, base = rl.cum[rl.segs.indexOf(r)];
    for (const [ex, ez, dir] of [[b.ax, b.az, -1], [b.bx, b.bz, 1]]) {
      if (map.bridges.some((o) => { if (o === b) return false; const p = onDeck(o, ex, ez); return p && Math.abs(p.o) < o.w / 2; })) continue; // środek dłuższego mostu
      const sE = base + (ex - r.ax) * ux + (ez - r.az) * uz;
      for (const [si, q] of rl.segs.entries()) {
        const len = dist(q.ax, q.az, q.bx, q.bz), vx = (q.bx - q.ax) / len, vz = (q.bz - q.az) / len, M = 34;
        if (rl.cum[si] > sE + 50 || rl.cum[si] + len < sE - 50) continue;
        forRect(ex - 50, ex + 50, ez - 50, ez + 50, (i, j, x, z) => {
          const a = (x - q.ax) * vx + (z - q.az) * vz; if (a < -2 || a > len + 2) return;
          const s = rl.cum[si] + clamp(a, 0, len), out = (s - sE) * dir; // out > 0 – przed mostem, < 0 – pod pomostem
          if (out > M || out < -14) return;
          const d = Math.abs((x - q.ax) * vz - (z - q.az) * vx), y = rl.profileAt(s) - (out < 0 ? 0.06 : 0) - Math.max(0, -out - 6) * 0.9 - Math.max(0, d - b.w / 2 - 1.5) * 0.55, k = j * n + i;
          if (y > data[k]) data[k] = y;
        });
      }
    }
  }
}

// v65: góry za Rotexem – łagodne stożki połączone grzbietami
function hillsAt(map, x, z) {
  let m = 0;
  for (const p of map.hills) { const d2 = (x - p.x) ** 2 + (z - p.z) ** 2; if (d2 < 9 * p.r * p.r) m = Math.max(m, p.h * Math.exp(-d2 / (0.72 * p.r * p.r))); }
  if (m < 0.05) return 0;
  const ridge = 1 - Math.abs(noise(x / 150 + 9, z / 150 - 2, 3));
  return m * (0.62 + ridge * 0.45);
}
// v65: odległość od brzegu jeziora (m, ujemna = w wodzie); linia brzegowa lekko pofalowana
export function lakeDist(q, x, z) {
  const c = Math.cos(q.rot), s = Math.sin(q.rot), dx = x - q.x, dz = z - q.z, u = (dx * c + dz * s) / q.rx, v = (dz * c - dx * s) / q.rz, a = Math.atan2(v, u), e = Math.hypot(u, v);
  return (e / (1 + 0.10 * Math.sin(a * 2 + 1) + 0.06 * Math.sin(a * 5)) - 1) * Math.min(q.rx, q.rz);
}
const nearLake = (map, x, z, m) => (map.lakes || []).some((q) => lakeDist(q, x, z) < m);

// ------------------------------------------------------------------ droga na wulkan (v15)
// Góry są strome (30–60%), więc sama droga z wygładzonym profilem przecinałaby zbocza głębokimi
// rowami albo wisiała nad nimi (mosty w powietrzu). Dlatego najpierw projektujemy profil drogi
// (wygładzony teren, nachylenie do maxGrade, koniec przypięty do parkingu przy kraterze), a potem
// dopasowujemy teren w korytarzu wokół drogi: tuż przy jezdni = profil, dalej łagodne przejście
// w naturalne zbocze. Wysokość docelowa to średnia ważona (gaussowsko) z pobliskich punktów drogi,
// więc między dwiema nitkami serpentyny teren przechodzi płynnie – bez uskoku na „granicy” nitek.
const CORRIDOR_STEP = 4;
function mountainCorridor(map, data, n, X, idx) {
  const rl = map.roadLines.find((q) => q.mountain);
  if (!rl || !map.volcano) return;
  const H = map.half;
  const at = (x, z) => {
    const fx = clamp((x + H) / HCELL, 0, n - 1.001), fz = clamp((z + H) / HCELL, 0, n - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    return lerp(lerp(data[j * n + i], data[j * n + i + 1], u), lerp(data[(j + 1) * n + i], data[(j + 1) * n + i + 1], u), v);
  };
  // gęste próbki osi drogi
  const S = [];
  let s = 0;
  for (let i = 0; i < rl.pts.length - 1; i++) {
    const [ax, az] = rl.pts[i], [bx, bz] = rl.pts[i + 1], l = dist(ax, az, bx, bz);
    const m = Math.max(1, Math.round(l / CORRIDOR_STEP));
    for (let k = 0; k < m; k++) S.push({ x: lerp(ax, bx, k / m), z: lerp(az, bz, k / m), s: s + (l * k) / m });
    s += l;
  }
  S.push({ x: rl.pts[rl.pts.length - 1][0], z: rl.pts[rl.pts.length - 1][1], s });
  const N = S.length, step = s / (N - 1), G = rl.maxGrade - 0.01;
  // profil projektowy
  const raw = S.map((p) => at(p.x, p.z));
  let prof = raw.slice();
  for (let pass = 0; pass < 6; pass++) prof = prof.map((_, k) => { let a = 0, c = 0; for (let q = -8; q <= 8; q++) { const kk = k + q; if (kk >= 0 && kk < N) { a += prof[kk]; c++; } } return a / c; });
  prof[0] = raw[0]; prof[N - 1] = map.volcano.park.y;
  for (let pass = 0; pass < 8; pass++) {
    for (let k = 1; k < N - 1; k++) prof[k] = clamp(prof[k], prof[k - 1] - step * G, prof[k - 1] + step * G);
    for (let k = N - 2; k > 0; k--) prof[k] = clamp(prof[k], prof[k + 1] - step * G, prof[k + 1] + step * G);
  }
  S.forEach((p, k) => { p.y = prof[k]; });
  rl.design = S;
  // dopasowanie terenu w korytarzu (do 110 m od osi)
  const M = 110, SIG2 = 14 * 14;
  const minX = Math.min(...S.map((p) => p.x)) - M, maxX = Math.max(...S.map((p) => p.x)) + M;
  const minZ = Math.min(...S.map((p) => p.z)) - M, maxZ = Math.max(...S.map((p) => p.z)) + M;
  const d2 = new Float64Array(N);
  for (let j = idx(minZ); j <= idx(maxZ); j++) for (let i = idx(minX); i <= idx(maxX); i++) {
    const x = X(i), z = X(j);
    let dmin2 = Infinity;
    for (let k = 0; k < N; k++) { const dx = x - S[k].x, dz = z - S[k].z; d2[k] = dx * dx + dz * dz; if (d2[k] < dmin2) dmin2 = d2[k]; }
    if (dmin2 > M * M) continue;
    let sw = 0, sy = 0;
    for (let k = 0; k < N; k++) { const e = d2[k] - dmin2; if (e > 9 * SIG2) continue; const w = Math.exp(-e / SIG2); sw += w; sy += w * S[k].y; }
    const T = sy / sw, dmin = Math.sqrt(dmin2), kk = j * n + i;
    const B = clamp(Math.abs(T - data[kk]) * 1.6, 24, 90);
    data[kk] = lerp(T, data[kk], smoothstep(ROAD_WIDTH / 2 + 4, ROAD_WIDTH / 2 + 4 + B, dmin));
  }
}

// ------------------------------------------------------------------ port rybacki (v11)
// Opuszczony port na południowo-zachodnim wybrzeżu: nabrzeże, drewniana kładka z pomostem,
// kuter przy kładce, domek rybaka, stary hangar z powybijanymi deskami i NPC zleceniodawca.
// Wszystko w osiach świata (kolizje są prostokątami). Wjazd od północy, morze na południe i zachód.
export const PORT = {
  cx: -702, cz: 540, hw: 26, hd: 22, y: 2,
  hangar: { x: -686, z: 548, w: 12, d: 16, h: 6.5 },      // otwarty od północy (od placu)
  house: { x: -720, z: 528, w: 8, d: 7 },
  npc: { x: -714, z: 535.5, yaw: Math.PI / 2 },
  pier: { x: -712, z0: 558, z1: 597, w: 4, y: 1.75 },     // kładka na południe, w morze
  head: { x0: -723, x1: -701, z: 594.5, d: 5 },            // poprzeczny pomost na końcu kładki
  boat: { x: -719.5, z: 582, rot: 0 },
  freeBoat: { x: -698, z: 597, yaw: 0 },                   // v55: łódka przy końcu pomostu
};
// v19: misja Ślusarza – drewniany pomost na północnym brzegu wysepki z latarnią (tu cumuje łódź motorowa)
// i pas startowy na palach na morzu na północ od wyspy (samolot stoi na wschodnim końcu, przodem na zachód).
export const LIGHT_JETTY = { x: 1210, z0: -658, z1: -620, w: 4, y: 1.6, head: { x0: 1202, x1: 1218, z: -656, d: 4 } };
export const SEA_RUNWAY = { x0: -170, x1: 270, z: -1100, w: 30, y: 2.6 };
// v30: stanowisko cumowania łodzi przy południowej krawędzi pasa, obok samolotu; [E] w kręgu = wyjście od razu na pas (out)
export const RUNWAY_DOCK = { x: 240, z: -1078, r: 11, yaw: Math.PI / 2, out: { x: 240, z: -1088 } };
// v43: płyta postojowa po północnej stronie pasa (wschodni koniec): hangar, paliwo, wieża kontroli, terminal, lądowisko.
// Wszystko dalej niż 30 m od osi pasa – start i lądowanie są wolne od przeszkód.
export const AIRPORT = {
  apron: { x0: 118, x1: 264, z0: -1158, z1: -1115 },
  hangar: { x: 138, z: -1144, w: 24, d: 22, h: 9 },
  fuel: { x: 166, z: -1151.5, w: 11, d: 6 },
  tower: { x: 186, z: -1150, w: 8 },
  terminal: { x: 212, z: -1149, w: 26, d: 10 },
  pad: { x: 248, z: -1142, r: 8 },
  masts: [153, 178, 232],
  boxes: [{ x: 156.5, z: -1155, w: 6, h: 2.6, d: 2.4, c: 0x1d4f86 }, { x: 234, z: -1154.5, w: 6, h: 2.6, d: 2.4, c: 0xb4441f }],
};
function buildLocksmith(map) {
  const J = LIGHT_JETTY, hd = J.head;
  map.bridges.push({ ax: J.x, az: J.z1, bx: J.x, bz: J.z0, w: J.w, y0: Math.max(terrainAt(map, J.x, J.z1), J.y - 0.3), y1: J.y, pier: true });
  map.bridges.push({ ax: hd.x0, az: hd.z, bx: hd.x1, bz: hd.z, w: hd.d, y0: J.y, y1: J.y, pier: true });
  for (const b of map.bridges.slice(-2)) {
    b.minX = Math.min(b.ax, b.bx) - b.w; b.maxX = Math.max(b.ax, b.bx) + b.w; b.minZ = Math.min(b.az, b.bz) - b.w; b.maxZ = Math.max(b.az, b.bz) + b.w;
    b.len = dist(b.ax, b.az, b.bx, b.bz);
  }
  map.props.push({ type: 'pier', x: J.x, z0: J.z0, z1: J.z1, w: J.w, y: J.y, y0: J.y, head: { ...hd } });
  const R = SEA_RUNWAY;
  map.decks.push({ kind: 'runway', minX: R.x0, maxX: R.x1, minZ: R.z - R.w / 2, maxZ: R.z + R.w / 2, y: R.y });
  const A = AIRPORT, ap = A.apron, H = A.hangar, S = (x0, x1, z0, z1, h) => map.colliders.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0: R.y, h, id: -7, kind: 'airport' });
  map.decks.push({ kind: 'runway', apron: true, minX: ap.x0, maxX: ap.x1, minZ: ap.z0, maxZ: ap.z1, y: R.y });
  for (const s of [-1, 1]) { const a = H.x + s * H.w / 2, b = H.x + s * (H.w / 2 - 0.6); S(Math.min(a, b), Math.max(a, b), H.z - H.d / 2, H.z + H.d / 2, 5); } // łuk: niżej ściana, wyżej dach
  S(H.x - H.w / 2, H.x + H.w / 2, H.z - H.d / 2, H.z - H.d / 2 + 0.5, H.h);
  const mid = (o, w, d, h) => S(o.x - w / 2, o.x + w / 2, o.z - d / 2, o.z + d / 2, h);
  mid(A.fuel, A.fuel.w, A.fuel.d, 3); mid(A.tower, A.tower.w, A.tower.w, 19); mid(A.terminal, A.terminal.w, A.terminal.d, 5.5);
  for (const b of A.boxes) mid(b, b.w, b.d, b.h);
  for (const x of A.masts) S(x - 0.25, x + 0.25, ap.z0 + 0.95, ap.z0 + 1.45, 9);
  map.props.push({ type: 'seaRunway', ...R, dock: RUNWAY_DOCK, ...A });
  map.areas.unshift({ kind: 'poi', name: 'Pas startowy', minX: R.x0 - 20, maxX: R.x1 + 20, minZ: ap.z0 - 15, maxZ: R.z + 40 });
}

function buildPort(map, addBuilding, light) {
  const P = PORT, y = P.y;
  const solid = (minX, maxX, minZ, maxZ, h, kind, y0 = y) => map.colliders.push({ minX, maxX, minZ, maxZ, y0, h, id: -7, kind });
  // domek rybaka (czerwony dach, dwuspadowy) – drzwiami na plac
  addBuilding(null, P.house.x, P.house.z, P.house.w, P.house.d, 3.6, 0xf1e3c8, 'house', { y0: y, roof: 'gable', roofAxis: 'x', style: 'plaster', facing: [1, 0], roofColor: 0xb3342b });
  map.props.push({ type: 'portChimney', x: P.house.x - 2.2, z: P.house.z - 1.4, y: y + 3.6 });
  // hangar: ściany boczne i tylna jako kolizje (przód otwarty – tędy wyjeżdża bus)
  const H = P.hangar, x0 = H.x - H.w / 2, x1 = H.x + H.w / 2, z0 = H.z - H.d / 2, z1 = H.z + H.d / 2, T = 0.35;
  solid(x0, x0 + T, z0, z1, H.h, 'hangar'); solid(x1 - T, x1, z0, z1, H.h, 'hangar'); solid(x0, x1, z1 - T, z1, H.h, 'hangar');
  map.props.push({ type: 'hangar', x: H.x, z: H.z, y, w: H.w, d: H.d, h: H.h });
  // kładka i pomost (drewno na palach) – chodzi się po nich jak po moście
  const pr = P.pier, hd = P.head;
  map.bridges.push({ ax: pr.x, az: pr.z0, bx: pr.x, bz: pr.z1, w: pr.w, y0: y - 0.02, y1: pr.y, pier: true });
  map.bridges.push({ ax: hd.x0, az: hd.z, bx: hd.x1, bz: hd.z, w: hd.d, y0: pr.y, y1: pr.y, pier: true });
  for (const b of map.bridges.slice(-2)) {
    b.minX = Math.min(b.ax, b.bx) - b.w; b.maxX = Math.max(b.ax, b.bx) + b.w; b.minZ = Math.min(b.az, b.bz) - b.w; b.maxZ = Math.max(b.az, b.bz) + b.w;
    b.len = dist(b.ax, b.az, b.bx, b.bz);
  }
  map.props.push({ type: 'pier', x: pr.x, z0: pr.z0, z1: pr.z1, w: pr.w, y: pr.y, y0: y, head: hd });
  (map.freeBoats ||= []).push({ ...P.freeBoat });
  map.props.push({ type: 'fishingBoat', x: P.boat.x, z: P.boat.z, y: 0.05, rot: P.boat.rot });
  // rekwizyty: skrzynie, beczki, sieć na stojaku, latarnie na słupach, płot przy domku
  const crate = (x, z, s = 1.1) => { map.props.push({ type: 'crate', x, z, y, s }); solid(x - s / 2, x + s / 2, z - s / 2, z + s / 2, s, 'crate'); };
  const barrel = (x, z) => { map.props.push({ type: 'barrel', x, z, y }); solid(x - 0.4, x + 0.4, z - 0.4, z + 0.4, 1, 'barrel'); };
  crate(-678.5, 543); crate(-678.5, 544.3, 0.9); crate(-677.6, 546.2); barrel(-716.5, 532.6); barrel(-715.6, 533.4); barrel(-704, 557.5);
  crate(-707, 556.8, 0.8); crate(-688.5, 554, 1.2); crate(-690, 554.2, 0.9);
  map.props.push({ type: 'netRack', x: -701.5, z: 552, y, rot: 0 });
  solid(-703.6, -699.4, 551.7, 552.3, 2.4, 'net');
  for (const [x, z, yy] of [[-714.4, 559, y], [-709.6, 559, y], [-722, 592.4, pr.y], [-702, 592.4, pr.y]]) map.props.push({ type: 'portLamp', x, z, y: yy });
  map.props.push({ type: 'portFence', pts: [[-724.6, 523.5], [-724.6, 534], [-718, 534]], y });
  // misja: zleceniodawca, bus w hangarze, trasa do latarni i punkt oddania przy latarni
  const route = viaRounds(map, L.MISSION_ROUTE.map((q) => L.px(...q)));
  const [ex, ez] = route[route.length - 1], [px0, pz0] = route[route.length - 2];
  const l = dist(ex, ez, px0, pz0), dx = (px0 - ex) / l, dz = (pz0 - ez) / l;
  const drop = { x: ex + dx * 6, z: ez + dz * 6, r: 6 };
  route[route.length - 1] = [drop.x, drop.z];
  const cum = [0];
  for (let i = 1; i < route.length; i++) cum.push(cum[i - 1] + dist(route[i - 1][0], route[i - 1][1], route[i][0], route[i][1]));
  map.mission = {
    name: 'Przewóz tajnego towaru',
    npc: { ...P.npc, y },
    van: { x: H.x, z: H.z + 0.5, yaw: Math.PI }, // przodem do wyjazdu z hangaru (na północ)
    route, cum, length: cum[cum.length - 1],
    drop: { ...drop, y: heightAt(map, drop.x, drop.z), name: light.name },
  };
  // v19: dalszy ciąg zlecenia Ślusarza – łódź przy pomoście latarni, samolot na pasie na morzu, lądowanie na wieżowcu
  buildLocksmith(map);
  const J = LIGHT_JETTY, R = SEA_RUNWAY;
  Object.assign(map.mission, {
    name: 'Robota dla Rybaka',
    boat: { x: J.x, z: J.head.z - J.head.d / 2 - 2.6, yaw: Math.PI / 2 },  // burtą przy poprzecznym pomoście, dziobem na wschód
    plane: { x: R.x1 - 18, z: R.z, yaw: -Math.PI / 2, y: R.y },            // wschodni koniec pasa, przodem na zachód
    runway: { ...R },
    apron: AIRPORT.apron,
    dock: RUNWAY_DOCK,
    jetty: { ...J },
    towers: map.towers,
    // v19b: nagroda tylko za lądowanie na WYŻSZYM wieżowcu (Patryk)
    target: map.towers.reduce((b, t) => (t.y > map.towers[b].y ? t.i : b), 0),
  });
}

export function terrainAt(map, x, z) {
  const g = map.hgrid; if (!g) return 0;
  const H = map.half;
  const fx = clamp((x + H) / HCELL, 0, g.n - 1.001), fz = clamp((z + H) / HCELL, 0, g.n - 1.001);
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const d = g.data, n = g.n;
  // ta sama triangulacja co siatka terenu w kliencie (przekątna b–c), więc postać stoi dokładnie
  // na widocznej powierzchni także na stromych zboczach (wcześniej mogła się w nią zapadać)
  const a = d[j * n + i], b = d[j * n + i + 1], c = d[(j + 1) * n + i], e = d[(j + 1) * n + i + 1];
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : e + (c - e) * (1 - u) + (b - e) * (1 - v);
}

// Wysokość podłoża (teren lub pomost mostu).
// yHint (v20): wysokość postaci – w obrysie wieżowca z piętrami (deck.levels) zwraca podłogę jej piętra, nie dach.
export function heightAt(map, x, z, yHint) {
  const h = groundAt(map, x, z, yHint);
  return yHint == null || !map.stands ? h : standAt(map, x, z, yHint, h);
}
// Sam teren, mosty, piętra i podesty – bez rzeczy, na które się wskakuje.
export function groundAt(map, x, z, yHint) {
  let h = terrainAt(map, x, z);
  const low = yHint != null && yHint < -0.5 && h < DEEP_WATER; // v46: w wodzie – pod wysokim mostem i pomostem się przepływa
  const br = map.bridges; let walkY = -99, onLane = false;
  if (br) for (let k = 0; k < br.length; k++) {
    const b = br[k];
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
    const vx = b.bx - b.ax, vz = b.bz - b.az;
    const t = ((x - b.ax) * vx + (z - b.az) * vz) / (b.len * b.len);
    if (t < 0 || t > 1 || (low && lerp(b.y0, b.y1, t) > 2.8)) continue;
    const d = Math.hypot(x - (b.ax + vx * t), z - (b.az + vz * t));
    if (d > b.w / 2) continue;
    const y = lerp(b.y0, b.y1, t);
    if (b.walk && d > BRIDGE_WALK) { if (y + WALK_LIFT > walkY) walkY = y + WALK_LIFT; } else { if (d <= ROAD_WIDTH / 2) onLane = true; if (y > h) h = y; }
  }
  if (!onLane && walkY > h) h = walkY; // v65: na zakręcie mostu chodnik jednego przęsła nie robi progu na jezdni drugiego
  const ro = map.roundabouts; // v46: podniesiona wyspa ronda
  if (ro) for (let k = 0; k < ro.length; k++) { const q = ro[k], dx = x - q.x, dz = z - q.z, d2 = dx * dx + dz * dz; if (d2 < q.r * q.r) h += q.lift * Math.min(1, (q.r - Math.sqrt(d2)) / 0.5); }
  const dk = map.decks;
  if (dk) for (let k = 0; k < dk.length; k++) {
    const q = dk[k];
    if (!(x >= q.minX && x <= q.maxX && z >= q.minZ && z <= q.maxZ) || (low && q.y > 2.8)) continue;
    if (yHint != null && q.levels && yHint < q.y - 1.5) {
      const L = q.levels;
      for (let i = L.length - 1; i >= 0; i--) if (L[i] <= yHint + 0.8) { if (L[i] > h) h = L[i]; break; }
    } else if (q.y > h) h = q.y;
  }
  // v40: bazy – schody, piętro i taras (bez yHint zawsze parter)
  // v42: podesty, na które wchodzi się po drabinie (schody pożarowe, dach kryjówki, wieżyczka)
  if (map.platforms && yHint != null) { const y = platformHeight(map, x, z, yHint); if (y != null) return y; }
  const sy = map.storeys;
  if (sy && yHint != null) for (let k = 0; k < sy.length; k++) { const y = storeyHeight(sy[k], x, z, yHint); if (y != null) return y; }
  // v29: piwnica pod Rotexem – postać poniżej posadzki sklepu stoi na podłodze piwnicy (pod terenem)
  const cl = map.cellars;
  if (cl && yHint != null) for (let k = 0; k < cl.length; k++) {
    const q = cl[k];
    if (x >= q.minX && x <= q.maxX && z >= q.minZ && z <= q.maxZ && yHint < q.top - 1.5) return q.y;
  }
  return h;
}

// v50: rzeczy, na które da się wskoczyć (auta na placu, skrzynie, bele, lady, ławki, kontenery…). Zwraca najwyższy wierzch, na jaki
// postać o stopach na wysokości yHint może wejść (krok do STEP_UP), albo podłoże h.
export const STEP_UP = 0.5, STAND_MAX = 2.6, STAND_EDGE = 0.15; // STAND_EDGE: tyle stopy może wystawać za krawędź
const STAND_CELL = 12, standKey = (i, j) => i * 4096 + j, standCell = (v) => Math.floor(v / STAND_CELL) + 512;
export function standAt(map, x, z, yHint, h) {
  const lim = yHint + STEP_UP; let best = h;
  const l = map.stands.get(standKey(standCell(x), standCell(z)));
  if (l) for (const c of l) if (c.top > best && c.top <= lim && x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ) best = c.top;
  const f = obstaclesAt(map, x, z);
  if (f) for (const o of f) if (o.stand && !(o.sign >= 0 && map.signDown?.(o.sign)) && o.top > best && o.top <= lim) { const dx = x - o.x, dz = z - o.z; if (Math.abs(dx * o.c - dz * o.s) <= o.hw + STAND_EDGE && Math.abs(dx * o.s + dz * o.c) <= o.hd + STAND_EDGE) best = o.top; }
  return best;
}
const NO_STAND = new Set(['rimRock', 'tent', 'gravel', 'combine', 'pylon', 'flag', 'lamp', 'price', 'bollard', 'plant', 'liftPost']);
function buildStands(map) {
  map.stands = new Map();
  for (const c of map.colliders) {
    if (c.tree || c.fence || c.wall || c.door || c.slab || c.lintel || c.jw || c.rotex || c.floating || c.noStand || c.h > STAND_MAX || c.id === -11 || NO_STAND.has(c.kind)) continue;
    if (c.id >= 0 && (!c.furn || c.h > 1.5) || Math.min(c.maxX - c.minX, c.maxZ - c.minZ) < 0.35) continue; // domy; wysokie regały (głowa w suficie); słupki
    const q = { minX: c.minX - STAND_EDGE, maxX: c.maxX + STAND_EDGE, minZ: c.minZ - STAND_EDGE, maxZ: c.maxZ + STAND_EDGE, top: c.y0 + c.h + (c.id >= 0 ? 0.2 : 0) }; // podłoga wnętrz leży 0,2 m wyżej
    for (let i = standCell(q.minX); i <= standCell(q.maxX); i++) for (let j = standCell(q.minZ); j <= standCell(q.maxZ); j++) { const k = standKey(i, j); if (!map.stands.has(k)) map.stands.set(k, []); map.stands.get(k).push(q); }
  }
}

// v19: płaska powierzchnia (dach wieżowca, pas startowy), na której stoi punkt – albo null.
export function deckAt(map, x, z, margin = 0) {
  for (const q of map.decks || []) if (x >= q.minX - margin && x <= q.maxX + margin && z >= q.minZ - margin && z <= q.maxZ + margin) return q;
  return null;
}

// v20: morze – głęboka woda, która nie jest korytem rzeki (helikopter bez pilota w morzu wybucha). v46: pieszy pływa i w morzu, i w rzece.
export function isSea(map, x, z) {
  if (heightAt(map, x, z) >= DEEP_WATER || nearLake(map, x, z, 10)) return false;
  for (const r of map.rivers || []) {
    const P = r.pts;
    for (let i = 0; i < P.length - 1; i++) if (pointSegDist(x, z, P[i][0], P[i][1], P[i + 1][0], P[i + 1][1]) < r.w / 2 + 10) return !pointInPoly(x, z, map.coast);
  }
  return true;
}

// Głęboka woda (morze, rzeka) – pieszy płynie, auto ma zalany silnik.
export function isDeepWater(map, x, z) { return heightAt(map, x, z) < DEEP_WATER; }

export function slopeAt(map, x, z, s = 1.5, yHint) {
  const hx = groundAt(map, x + s, z, yHint) - groundAt(map, x - s, z, yHint);
  const hz = groundAt(map, x, z + s, yHint) - groundAt(map, x, z - s, yHint);
  return { dx: hx / (2 * s), dz: hz / (2 * s) };
}

// ------------------------------------------------------------------ siatka przestrzenna
const CELL = 50;
function buildGrid(map) {
  const n = Math.ceil((map.half * 2) / CELL);
  map.grid = { n, cols: new Map(), roads: new Map() };
  const key = (i, j) => i * 1000 + j;
  const cellOf = (v) => clamp(Math.floor((v + map.half) / CELL), 0, n - 1);
  const PAD = 1; // v90: ściana tuż za granicą kratki też jest na liście, inaczej postać podchodziła do niej bliżej, niż powinna
  for (const c of map.colliders) {
    for (let i = cellOf(c.minX - PAD); i <= cellOf(c.maxX + PAD); i++) for (let j = cellOf(c.minZ - PAD); j <= cellOf(c.maxZ + PAD); j++) {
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

// v44: mapa jednej gry – wszystko z mapy wspólnej + własne pole home (okradany domek, shared/kombajn.js)
export function gameMap() { const root = generateMap(), m = { ...root, root, home: null }; return m; }

export function collidersNear(map, x, z) {
  return map.grid.cols.get(map._cellKey(x, z)) || [];
}

export function collidersInBox(map, minX, minZ, maxX, maxZ) {
  const out = new Set();
  for (let i = map._cellOf(minX); i <= map._cellOf(maxX); i++) for (let j = map._cellOf(minZ); j <= map._cellOf(maxZ); j++) {
    const l = map.grid.cols.get(map._key(i, j)); if (l) for (const c of l) out.add(c);
  }
  const H = map.home; // v44: okradany domek jest w środku pusty
  if (H && maxX > H.minX && minX < H.maxX && maxZ > H.minZ && minZ < H.maxZ) {
    for (const c of out) if (c.id === H.id) out.delete(c);
    for (const c of H.cols) if (!(c.item != null && H.gone.has(c.item))) out.add(c);
  }
  return out;
}

export function isOnRoad(map, x, z) {
  const list = map.grid.roads.get(map._cellKey(x, z));
  if (list) for (const r of list) if (pointSegDist(x, z, r.ax, r.az, r.bx, r.bz) <= r.w / 2 + 0.5) return true;
  for (const t of map.towns) if (inTown(t, x, z)) return true;
  for (const b of map.allBases) if (Math.abs(x - b.x) < b.halfW && Math.abs(z - b.z) < b.halfD) return true;
  for (const f of map.flats) if ((f.paved || f.road) && Math.abs(x - f.x) < f.hw && Math.abs(z - f.z) < f.hd) return true;
  return false;
}

// Punkt nad przęsłem: o – odległość od osi (ze znakiem), (nx, nz) – kierunek w poprzek, y – wysokość jezdni; null = poza przęsłem.
function onDeck(b, x, z) {
  const ux = (b.bx - b.ax) / b.len, uz = (b.bz - b.az) / b.len, s = (x - b.ax) * ux + (z - b.az) * uz;
  return s < 0 || s > b.len ? null : { o: (z - b.az) * ux - (x - b.ax) * uz, nx: -uz, nz: ux, y: lerp(b.y0, b.y1, s / b.len) };
}

// Barierki mostów i krawędź mapy dla koła o promieniu r (piesi, auta). Zwraca { x, z, hit, nx, nz }.
export function railPush(map, x, z, r, y) {
  let hit = false, nx = 0, nz = 0;
  if (y != null) for (const b of map.bridges || []) { // v45: barierki mostów
    if (!b.walk || x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
    const q = onDeck(b, x, z), inner = b.w / 2 - BRIDGE_RAIL - r, outer = b.w / 2 + r;
    if (!q || Math.abs(q.o) <= inner || Math.abs(q.o) >= outer || y < q.y - 0.6 || y > q.y + 2.4) continue;
    if (map.bridges.some((o) => { if (o === b || !o.walk) return false; const p = onDeck(o, x, z); return p && Math.abs(p.o) <= o.w / 2 - BRIDGE_RAIL - r; })) continue; // zakręt: przęsła zachodzą na siebie
    const s = Math.sign(q.o), out = Math.abs(q.o) > b.w / 2 - BRIDGE_RAIL / 2, move = (out ? outer : inner) - Math.abs(q.o);
    x += q.nx * s * move; z += q.nz * s * move; hit = true; nx = q.nx * s * Math.sign(move); nz = q.nz * s * Math.sign(move);
  }
  const lim = map.half - 5;
  if (x < -lim || x > lim || z < -lim || z > lim) { hit = true; x = clamp(x, -lim, lim); z = clamp(z, -lim, lim); }
  return { x, z, hit, nx, nz };
}

export function resolveCircle(map, x, z, r, y = null) {
  let hit = false, nx = 0, nz = 0;
  const H = r <= 0.5 && map.home && inHome(map.home, x, z) ? map.home : null; // v44: pieszy w okradanym domku – ściany i meble zamiast pełnej bryły
  for (let iter = 0; iter < 2; iter++) {
    const list = H ? H.cols : collidersNear(map, x, z);
    for (const c of list) {
      if (H && c.item != null && H.gone.has(c.item)) continue; // wyniesiona rzecz już nie stoi
      if (c.panel != null && map.panelDown?.(c.panel)) continue; // v66: wyłamane przęsło płotu
      if (c.lintel || (y == null ? c.upper : (y > c.y0 + c.h || (c.floating && y + 1.4 < c.y0)))) continue; // v20: „wiszące” (piętro wyżej) nie blokują
      const px = clamp(x, c.minX, c.maxX), pz = clamp(z, c.minZ, c.maxZ);
      const dx = x - px, dz = z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (c.o) { // v90: budynek obrócony – to samo w jego układzie
        const o = c.o, [u, v] = toBox(o, x, z), eu = u - clamp(u, -o.hw, o.hw), ev = v - clamp(v, -o.hd, o.hd), d = Math.hypot(eu, ev); if (d >= r) continue;
        let lu, lv, m;
        if (d > 1e-3) { lu = eu / d; lv = ev / d; m = r - d; }
        else if (o.hw - Math.abs(u) < o.hd - Math.abs(v)) { lu = u < 0 ? -1 : 1; lv = 0; m = o.hw - Math.abs(u) + r; } else { lu = 0; lv = v < 0 ? -1 : 1; m = o.hd - Math.abs(v) + r; }
        nx = lu * o.c + lv * o.s; nz = lv * o.c - lu * o.s; x += nx * m; z += nz * m; hit = true; continue;
      }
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
  if (r <= 0.5 && y != null && map.stands) { const q = pushFromObstacles(map, { x, z, hit: false, nx, nz }, r, y); if (q.hit) ({ x, z, nx, nz } = q), hit = true; } // v50: latarnie, ławki, wiaty… (tylko piesi)
  const q = railPush(map, x, z, r, y); if (q.hit) ({ x, z } = q), nx = q.nx || nx, nz = q.nz || nz, hit = true;
  return { x, z, hit, nx, nz };
}

export function townAt(map, x, z) {
  for (const t of map.towns) if (inTown(t, x, z, 10)) return t;
  return null;
}

export function nearestTown(map, x, z) {
  let best = null, bd = Infinity;
  for (const t of map.towns) { const d = dist(x, z, t.x, t.z); if (d < bd) { bd = d; best = t; } }
  return best;
}

// Nazwa okolicy (miasto, baza, bagna, góry…) – do HUD i komunikatów.
export function areaAt(map, x, z) {
  for (const a of map.areas) {
    if (a.minX != null && x > a.minX && x < a.maxX && z > a.minZ && z < a.maxZ) return a.name;
  }
  for (const a of map.areas) {
    if (a.ellipse && Math.hypot((x - a.ellipse.x) / a.ellipse.rx, (z - a.ellipse.z) / a.ellipse.rz) < 1) return a.name;
    if (a.poly && pointInPoly(x, z, a.poly)) return a.name;
  }
  return null;
}

// v35: drzwi budynku bazy, przy których stoi punkt: { b, inside } albo null. inside = po wewnętrznej stronie.
export const DOOR_R = 2.4;
export function baseDoorNear(map, x, z, y = null) {
  for (const b of map.allBases) {
    const D = b.door; if (!D || (y != null && Math.abs(y - D.y) > 2)) continue;
    const di = dist(x, z, D.in.x, D.in.z), dn = dist(x, z, D.out.x, D.out.z);
    if (Math.min(di, dn) <= DOOR_R) return { b, inside: di < dn };
  }
  return null;
}

export function basesOf(map, team) { return team === 'police' ? [map.bases.police] : map.thiefBases; }

// Baza drużyny, w której stoi punkt (albo null).
export function baseAt(map, team, x, z, margin = 0) {
  for (const b of basesOf(map, team)) if (Math.abs(x - b.x) < b.halfW + margin && Math.abs(z - b.z) < b.halfD + margin) return b;
  return null;
}

export function inBase(map, team, x, z, margin = 0) { return !!baseAt(map, team, x, z, margin); }

export function nearestBase(map, team, x, z) {
  let best = null, bd = Infinity;
  for (const b of basesOf(map, team)) { const d = dist(x, z, b.x, b.z); if (d < bd) { bd = d; best = b; } }
  return best;
}

export function adjacency(map) {
  const adj = new Map();
  const add = (a, b) => { if (!adj.has(a)) adj.set(a, new Set()); if (!adj.has(b)) adj.set(b, new Set()); adj.get(a).add(b); adj.get(b).add(a); };
  for (const r of map.roads) if (r.kind === 'highway') add(r.from, r.to);
  return adj;
}

export function terrainBlocks(map, ax, ay, az, bx, by, bz, step = 6) {
  const len = Math.hypot(bx - ax, by - ay, bz - az);
  const n = Math.floor(len / step);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const x = ax + (bx - ax) * t, y = ay + (by - ay) * t, z = az + (bz - az) * t;
    if (y < terrainAt(map, x, z) - 0.3) return true;
  }
  return false;
}
