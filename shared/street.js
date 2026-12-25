// v50: rozmieszczenie wyposażenia ulic i szos (latarnie, ławki, kosze, donice, wiaty, szafki, billboardy…) – wspólne dla
// klienta (wygląd: client/js/street.js) i serwera – oraz przeszkody dla pieszych: hitboxy tych rekwizytów. Na niskie
// (ławka, kosz, kontener, szafka) da się wskoczyć, w wysokie nie da się wejść. Pociski je mijają. Auta (v66) większość z nich rozbijają: SMASH i smash.js.
import { pierSolids } from './pier.js';
import { heightAt } from './map.js';
import { streetClearance, trafficOf } from './traffic.js';
import { roadsideOf } from './roadside.js';
import { cctvOf } from './cctv.js';
import { hb } from './geom.js';

const cache = new WeakMap(), obst = new WeakMap();
export function streetPropsOf(map) { map = map.root || map; if (!cache.has(map)) cache.set(map, layout(map)); return cache.get(map); }

const ROADSIDE = ['roadBench', 'roadBushes', 'roadStone', 'roadBushes', 'roadCabinet', 'roadBike', 'roadWorks', 'roadShrine', 'roadBushes', 'roadStone', 'roadBench'];

// { put: { model: [x, y, z, yaw, …] }, ads: gabloty na chodnikach [x, z, y, yaw] }
function layout(map) {
  const put = {}, ads = []; const add = (k, x, y, z, yaw = 0) => { (put[k] ||= []).push(x, y, z, yaw); };
  const hwy = map.roadLines.map((l) => l.pts), { nearHwy, busy } = streetClearance(map); // nie zastawiamy wejść, witryn ani szos
  const taken = trafficOf(map).stops.map((q) => [q.x, q.z, 3.4]); // rekwizyty nie stoją jeden w drugim; wiaty mają pierwszeństwo
  for (const t of map.trees) if (t.box) { add('treeBox', t.x, t.y - TREE_BOX.soil, t.z); taken.push([t.x, t.z, 1.6]); } // v72: drzewa na bruku stoją w skrzyniach
  map.sidewalks.forEach((s, id) => {
    const t = map.towns[s.town], type = t.districts.find((d) => Math.abs((s.x0 + s.x1) / 2 - d.cx) <= d.hw && Math.abs((s.z0 + s.z1) / 2 - d.cz) <= d.hd)?.type || 'downtown', top = s.y + 0.16;
    const m = 0.7, E = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // krawędzie kwartału, przód rekwizytu do ulicy
    E.forEach(([ex, ez], k) => {
      const spot = (f, inset = m) => { const u = s.x0 + (s.x1 - s.x0) * f, v = s.z0 + (s.z1 - s.z0) * f; return ex ? [ex > 0 ? s.x1 - inset : s.x0 + inset, v] : [u, ez > 0 ? s.z1 - inset : s.z0 + inset]; }, yaw = Math.atan2(ex, ez), h = (q) => hb(id * 4 + k, q);
      const place = (key, f, inset, r, yw = yaw) => { const [x, z] = spot(f, inset); if (nearHwy(x, z, 9.5) || (r && (busy(x, z, r) || taken.some(([a, b, q]) => Math.abs(a - x) < q + r && Math.hypot(a - x, b - z) < q + r)))) return; if (r) taken.push([x, z, r]); add(key, x, top, z, yw); return [x, z]; };
      for (const f of type === 'downtown' ? [0.3, 0.78] : [0.3]) { // v45: słup z ozdobami: kosze kwiatów, chorągiew miasta, ogłoszenia, kosz albo donica
        const p = place('lamp', f, 0.6, 0.5); if (!p) continue; const u = h(f * 100 | 0), v = h(50 + (f * 10 | 0)), on = (key) => add(key, p[0], top, p[1], yaw);
        if (type === 'downtown' ? u < 0.4 : u < 0.2) on('poleBaskets'); else if (type === 'downtown' ? u < 0.8 : u < 0.4) on(['poleBannerR', 'poleBannerB', 'poleBannerG'][s.town % 3]);
        if (v < 0.35) on('poleNotices'); else if (v < 0.6) on('poleFlowers'); else if (v < 0.8) on('poleBin');
      }
      if (type === 'downtown') {
        if (h(1) < 0.6) place('bench', 0.42, 1.0, 1); if (h(2) < 0.75) place('bin', 0.47, 0.8, 0.4); if (h(9) < 0.5) place('bin', 0.86, 0.8, 0.4); if (h(3) < 0.5) place('planter', 0.6, 0.9, 1);
        if (h(4) < 0.3) place('hydrant', 0.2, 0.7, 0.4); if (h(5) < 0.3) { const p = place('citylight', 0.7, 0.9, 0.8, yaw + Math.PI / 2); if (p) ads.push([...p, top, yaw + Math.PI / 2]); }
        if (h(8) < 0.16) place('bikes', 0.52, 1.1, 1.3); if (h(10) < 0.12) place('column', 0.24, 1.1, 0.8); if (h(11) < 0.1) place('parcel', 0.66, 1.9, 1.7); if (h(12) < 0.2) place('cabinet', 0.9, 1.0, 0.6);
        for (const f of [0.03, 0.97]) place('bollard', f, 0.55, 0);
      } else { if (h(1) < 0.16) place('bench', 0.42, 1.0, 1); if (h(2) < 0.35) place('bin', 0.5, 0.8, 0.4); if (h(8) < 0.2) place('recycle', 0.6, 1.3, 1.9); if (h(9) < 0.4) place('wheelie', 0.36, 1.0, 0.7); if (h(10) < 0.4) place('wheelie', 0.8, 1.0, 0.7); if (h(12) < 0.18) place('cabinet', 0.9, 1.0, 0.6); if (h(11) < 0.05) place('parcel', 0.72, 1.6, 1.7); if (h(4) < 0.14) place('hydrant', 0.2, 0.7, 0.4); }
    });
  });
  // szosy: słupki prowadzące co 50 m, znaki stawia roadside.js
  const inTown = (x, z) => map.towns.some((t) => x > t.minX - 12 && x < t.maxX + 12 && z > t.minZ - 12 && z < t.maxZ + 12), inBase = (x, z) => map.allBases.some((b) => Math.abs(x - b.x) < b.halfW + 10 && Math.abs(z - b.z) < b.halfD + 10);
  const onBridge = (x, z) => map.bridges.some((b) => x > b.minX - 6 && x < b.maxX + 6 && z > b.minZ - 6 && z < b.maxZ + 6), H = (x, z) => heightAt(map, x, z);
  hwy.forEach((pts, li) => {
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L;
      const side = (d, o, key, yaw) => { const x = ax + dx * d - dz * o, z = az + dz * d + dx * o; if (inTown(x, z) || inBase(x, z) || onBridge(x, z) || map.roundabouts.some((q) => Math.hypot(q.x - x, q.z - z) < q.R + 4) || hwy.some((q, qi) => qi !== li && nearLine(q, x, z) < 9)) return; add(key, x, H(x, z), z, yaw); };
      for (let d = 25; d < L - 20; d += 50) for (const o of [-7.3, 7.3]) side(d, o, 'delineator', Math.atan2(dx, dz));
    }
  });
  const lampList = map.props.filter((p) => p.type === 'lamp');
  let turn = 0;
  for (const p of lampList) {
    add('roadLamp', p.x, p.y, p.z, p.rot || 0);
    if (Math.min(...hwy.map((q) => nearLine(q, p.x, p.z))) > 12) { add('poleBaskets', p.x, p.y, p.z, p.rot || 0); continue; } // place w miastach
    add('roadFoot', p.x, p.y, p.z, p.rot || 0); if (hb(turn, 3) < 0.3) add('poleNotices', p.x, p.y, p.z, p.rot || 0);
    // rekwizyty z boku słupa: po kolei różne, tylko na równym i wolnym miejscu
    const c = Math.cos(p.rot || 0), s = Math.sin(p.rot || 0), key = ROADSIDE[turn++ % ROADSIDE.length], pts = [[-1, -0.6], [1, -0.6], [2.2, -1], [3.2, -0.6]].map(([a, b]) => [p.x + c * a + s * b, p.z - s * a + c * b]);
    if (map.bridges.some((b) => b.walk && nearLine([[b.ax, b.az], [b.bx, b.bz]], p.x, p.z) < b.w / 2 + 1)) continue; // na moście tylko sama latarnia
    if (pts.some(([x, z]) => Math.abs(H(x, z) - p.y) > 0.22 || hwy.some((q) => nearLine(q, x, z) < 7.4) || map.trees.some((t) => Math.hypot(t.x - x, t.z - z) < 1.6) || roadsideOf(map).items.some((q) => Math.hypot(q.x - x, q.z - z) < 1.6) || trafficOf(map).stops.some((q) => Math.hypot(q.x - x, q.z - z) < 4) || map.buildings.some((b) => Math.abs(b.x - x) < b.w / 2 + 1.5 && Math.abs(b.z - z) < b.d / 2 + 1.5))) continue;
    add(key, p.x, p.y, p.z, p.rot || 0);
  }
  // przystanki: wiata i kosz
  const walk = (x, z) => map.sidewalks.find((s) => x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1);
  for (const s of trafficOf(map).stops) { const w = walk(s.x, s.z), y = w ? w.y + 0.16 : H(s.x, s.z), c = Math.cos(s.yaw), n = Math.sin(s.yaw); add('stop', s.x, y, s.z, s.yaw); add('bin', s.x + c * 2.05 - n * 0.3, y, s.z - n * 2.05 - c * 0.3, s.yaw); }
  thinOut(put, inTown);
  highwayBoards(map, add, nearHwy, H);
  // v66: numery rzeczy, które auto może rozbić (dalej niż numery znaków). Ozdoby na latarni mają numer swojej latarni.
  const base = roadsideOf(map).items.length, ids = {}, lampAt = new Map(); let n = base;
  for (const k of Object.keys(SMASH)) { const a = put[k] || []; ids[k] = []; for (let i = 0; i < a.length; i += 4) { if (/lamp/i.test(k)) lampAt.set(a[i] + ':' + a[i + 2], n); ids[k].push(n++); } }
  for (const k of Object.keys(put)) if (k.startsWith('pole')) { const a = put[k]; ids[k] = []; for (let i = 0; i < a.length; i += 4) ids[k].push(lampAt.get(a[i] + ':' + a[i + 2]) ?? -1); }
  return { put, ads, ids, base };
}
// v66: min – prędkość uderzenia (m/s), od której auto o masie 1,1 to rozbija, w – masa (auto ≈ 1), h – wysokość,
// fly – odlatuje na tyle metrów na każdy m/s (bez fly: przewraca się), water – tryska woda. Czego tu nie ma, to zatrzymuje auto.
export const SMASH = {
  lamp: { min: 9, w: 0.3, h: 6.4 }, roadLamp: { min: 9, w: 0.32, h: 7.6 }, bollard: { min: 7, w: 0.12, h: 0.95 }, hydrant: { min: 5, w: 0.12, h: 0.7, fly: 0.3, water: true }, delineator: { min: 0, w: 0.01, h: 0.95 },
  bench: { min: 4, w: 0.09, h: 0.85, fly: 0.28 }, bin: { min: 2, w: 0.04, h: 0.9, fly: 0.5 }, planter: { min: 6, w: 0.25, h: 0.6, fly: 0.12 }, wheelie: { min: 2, w: 0.05, h: 1.05, fly: 0.4 }, recycle: { min: 6, w: 0.3, h: 1.25, fly: 0.12 },
  cabinet: { min: 5, w: 0.12, h: 1.2 }, bikes: { min: 3, w: 0.06, h: 0.95, fly: 0.3 }, roadBench: { min: 4, w: 0.09, h: 0.85 }, roadCabinet: { min: 5, w: 0.12, h: 1.3 }, roadBike: { min: 2, w: 0.03, h: 0.95, fly: 0.4 },
};
const CAR_SOLID = new Set(['treeBox', 'stop', 'citylight', 'column', 'parcel', 'roadShrine', 'billboard']);
// v52: o ok. 20% mniej drobiazgów w miastach (wydajność). Ułamek = ile sztuk zostaje, równo rozłożone; ławki, donice, skrzynki,
// kontenery na surowce i wiaty (na nich się staje i za nimi chowa) oraz latarnie i światła zostają wszystkie.
export const KEEP = { poleNotices: 0.25, poleBaskets: 0.5, poleBin: 0.5, bollard: 0.67, wheelie: 0.67, bin: 0.8 };
function thinOut(put, inTown) {
  for (const [k, f] of Object.entries(KEEP)) { let n = 0; const a = put[k] || [], out = []; for (let i = 0; i < a.length; i += 4) if (!inTown(a[i], a[i + 2]) || Math.floor(++n * f) > Math.floor((n - 1) * f)) out.push(a[i], a[i + 1], a[i + 2], a[i + 3]); put[k] = out; }
}
// billboardy przy szosach, co ok. 300 m
function highwayBoards(map, add, nearHwy, H) {
  const inBuilding = (x, z, m) => map.buildings.some((b) => Math.abs(x - b.x) < b.w / 2 + m && Math.abs(z - b.z) < b.d / 2 + m), R = (x, z, q) => hb(Math.round(x * 3 + z * 7) & 0xffff, q);
  const inTown = (x, z, m = 12) => map.towns.some((t) => x > t.minX - m && x < t.maxX + m && z > t.minZ - m && z < t.maxZ + m), inBase = (x, z, m = 10) => map.allBases.some((b) => Math.abs(x - b.x) < b.halfW + m && Math.abs(z - b.z) < b.halfD + m);
  const onBridge = (x, z, m = 6) => map.bridges.some((b) => x > b.minX - m && x < b.maxX + m && z > b.minZ - m && z < b.maxZ + m);
  const used = map.props.filter((p) => p.type === 'billboard').map((p) => [p.x, p.z]);
  const flat = (x, z) => map.flats.some((f) => Math.abs(x - f.x) < f.hw + 6 && Math.abs(z - f.z) < f.hd + 6), farm = (x, z) => map.fields.some((f) => Math.abs(x - f.x) < f.w / 2 + 5 && Math.abs(z - f.z) < f.d / 2 + 5);
  for (const rl of map.roadLines) if (!rl.mountain) for (const sg of rl.segs) {
    const L = Math.hypot(sg.bx - sg.ax, sg.bz - sg.az), dx = (sg.bx - sg.ax) / L, dz = (sg.bz - sg.az) / L;
    for (let d = 45; d < L - 40; d += 24) {
      const side = R(d, sg.ax, 21) < 0.5 ? 1 : -1, x = sg.ax + dx * d - dz * 14 * side, z = sg.az + dz * d + dx * 14 * side, y = H(x, z);
      if (y < 1 || used.some(([a, b]) => Math.hypot(a - x, b - z) < 270) || inTown(x, z, 14) || inBase(x, z, 25) || onBridge(x, z, 14) || flat(x, z) || farm(x, z) || nearHwy(x, z, 12) || inBuilding(x, z, 8) || map.trees.some((t) => Math.hypot(t.x - x, t.z - z) < 6.5) || Math.abs(H(x + dz * 3, z - dx * 3) - y) > 1.2) continue;
      const yaw = Math.atan2(-dx * side, -dz * side) + 0.3; used.push([x, z]); add('billboard', x, y - 0.3, z, yaw); break;
    }
  }
}
function nearLine(pts, x, z) { let m = 1e9; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], vx = b[0] - a[0], vz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / (vx * vx + vz * vz || 1))); m = Math.min(m, Math.hypot(x - a[0] - vx * t, z - a[1] - vz * t)); } return m; }

// ------------------------------------------------------------------ przeszkody dla pieszych
// Bryły modeli: [x, z, szerokość, głębokość, wysokość, 1 = da się na tym stanąć] w układzie rekwizytu (przód = +Z).
export const TREE_BOX = { w: 2, h: 0.55, soil: 0.45 }; // v72: skrzynia pod drzewem na bruku: bok, wysokość ścian, poziom ziemi
const BOXES = {
  lamp: [[0, 0, 0.34, 0.34, 6.4]], roadLamp: [[0, 0, 0.36, 0.36, 7.6]], signal: [[0, 0, 0.36, 0.36, 5.8]], signalHw: [[0, 0, 0.36, 0.36, 5.8]], post: [[0, 0, 0.12, 0.12, 3]], boardPosts: [[-1.2, 0, 0.14, 0.14, 3.4], [1.2, 0, 0.14, 0.14, 3.4]],
  bench: [[0, 0.02, 1.7, 0.54, 0.48, 1], [0, -0.31, 1.7, 0.1, 0.88]], bin: [[0, 0, 0.5, 0.5, 0.9, 1]], hydrant: [[0, 0, 0.32, 0.32, 0.72, 1]], bollard: [[0, 0, 0.16, 0.16, 0.98]], planter: [[0, 0, 1.5, 0.6, 0.53, 1]], treeBox: [[0, 0, TREE_BOX.w, TREE_BOX.w, TREE_BOX.h, 1]],
  stop: [[0, -0.6, 3.4, 0.1, 2.45], [-1.65, -0.1, 0.1, 1.05, 2.45], [-0.3, -0.32, 2.3, 0.4, 0.5, 1], [1.68, 0, 0.16, 1.2, 2.3]], citylight: [[0, 0, 1.34, 0.24, 2.53]], column: [[0, 0, 1.15, 1.15, 3]],
  recycle: [[0, 0, 3.6, 0.92, 1.27, 1]], wheelie: [[0, 0, 1.32, 0.7, 1.08, 1]], parcel: [[0, 0.05, 3.05, 0.75, 2.28]], bikes: [[0, 0, 2, 1.3, 0.9]], cabinet: [[0, 0, 1.04, 0.4, 1.24, 1]], delineator: [[0, 0, 0.12, 0.1, 0.95]],
  poleFlowers: [[0, 0, 1, 1, 0.36, 1]], roadBench: [[1.7, -0.5, 1.7, 0.5, 0.48, 1], [1.7, -0.77, 1.7, 0.1, 0.88], [3.05, -0.5, 0.45, 0.45, 0.76, 1]], roadCabinet: [[1.3, -0.5, 1.06, 0.46, 1.3, 1]], roadShrine: [[2, -1, 0.92, 0.92, 2.3]],
  roadWorks: [[1.6, -0.7, 1.75, 0.2, 1], [1.6, -1.7, 1.1, 1.1, 0.6, 1]], roadStone: [[1, -0.2, 0.36, 0.24, 0.75], [1.9, -0.9, 0.7, 0.7, 0.5, 1]], roadBike: [[0, -0.2, 1.7, 0.24, 0.95]], billboard: [[-2.6, 0, 0.32, 0.32, 4.3], [2.6, 0, 0.32, 0.32, 4.3]],
};
const CELL = 12, key = (i, j) => i * 4096 + j, cell = (v) => Math.floor(v / CELL) + 512;
// Przeszkoda: { x, z – środek, c, s – obrót, hw, hd – połowa boków, y0 – spód, top – wierzch, stand, sign – numer rzeczy do rozbicia (smash.js), car – zatrzymuje też auta }
export function footObstacles(map) {
  map = map.root || map; if (obst.has(map)) return obst.get(map);
  const grid = new Map(), list = [], G = { grid, list }; obst.set(map, G);
  const put = (x, y, z, yaw, [lx, lz, w, d, h, stand], sign = -1, car = false) => {
    const c = Math.cos(yaw), s = Math.sin(yaw), o = { x: x + c * lx + s * lz, z: z - s * lx + c * lz, c, s, hw: w / 2, hd: d / 2, y0: y, top: y + h, stand: !!stand, sign, car }, r = Math.hypot(w, d) / 2 + 0.6; list.push(o);
    for (let i = cell(o.x - r); i <= cell(o.x + r); i++) for (let j = cell(o.z - r); j <= cell(o.z + r); j++) { const k = key(i, j); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(o); }
  };
  const S = streetPropsOf(map);
  for (const [k, a] of Object.entries(S.put)) for (const b of BOXES[k] || []) for (let i = 0; i < a.length; i += 4) put(a[i], a[i + 1], a[i + 2], a[i + 3], b, S.ids[k]?.[i / 4] ?? -1, CAR_SOLID.has(k));
  // znak na wprost furtki domu nie zagradza drogi do drzwi
  const gates = (map.fenceSegs || []).filter((s) => s.gate).map((s) => s.gate === 1 ? [s.x0, s.z0] : [s.x1, s.z1]), byGate = (q) => gates.some(([x, z]) => Math.hypot(x - q.x, z - q.z) < 3.3);
  for (const q of roadsideOf(map).items) if (q.kind !== 'post' || !byGate(q)) for (const b of BOXES[q.kind] || []) put(q.x, q.y, q.z, q.yaw, b, q.i);
  for (const c of map.cameras) put(c.x, c.y, c.z, 0, [0, 0, 0.5, 0.5, 3.5], -1, true);
  for (const { mast: m } of cctvOf(map).cams) put(m.x, m.y, m.z, m.yaw, [0, 0, 0.36, 0.36, 6.6], -1, true);
  for (const p of map.props) {
    if (p.type === 'billboard') for (const x of [-2.6, 2.6]) put(p.x, p.y, p.z, p.rot || 0, [x, 0, 0.36, 0.36, 7], -1, true);
    else if (p.type === 'portLamp') put(p.x, p.y, p.z, 0, [0, 0, 0.24, 0.24, 3.4], -1, true);
    else if (p.type === 'portFence') for (let k = 1; k < p.pts.length; k++) { const [ax, az] = p.pts[k - 1], [bx, bz] = p.pts[k]; put((ax + bx) / 2, p.y, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax), [0, 0, Math.hypot(bx - ax, bz - az) + 0.16, 0.18, 1.1], -1, true); }
    else if (p.type === 'powerline') { for (const q of p.pts) if (q) put(q[0], q[1], q[2], 0, [0, 0, 0.42, 0.42, 10], -1, true); }
    else if (p.type === 'campfire') put(p.x, p.y, p.z, 0, [0, 0, 1, 1, 0.4]);
    else if (p.type === 'pier') for (const [x, y, z, w, d, h] of pierSolids(p)) put(x, y, z, 0, [0, 0, w, d, h]);
    else if (p.type === 'boardwalk') { put(p.x, p.y, p.z, 0, [0, 0, p.w, p.d, 0.73, 1]); put(p.x, p.y, p.z, 0, [-p.w / 2 - 0.35, 0, 0.7, 1.8, 0.26, 1]); } // stopień od strony chaty
    else if (p.type === 'rock' && p.s <= 1.4 && p.s > 0.7) put(p.x, p.y, p.z, p.rot, [0, 0, p.s * 1.4, p.s * 1.4, p.s * 0.75, 1]);
  }
  return G;
}
export const obstaclesAt = (map, x, z) => footObstacles(map).grid.get(key(cell(x), cell(z)));

// Koło pieszego (x, z, r) o stopach na wysokości y (z zapasem na krok) wypchnięte z przeszkód; out = { x, z, hit, nx, nz }.
export function pushFromObstacles(map, out, r, y) {
  const l = obstaclesAt(map, out.x, out.z); if (!l) return out;
  for (const o of l) {
    if (y > o.top || y + 1.4 < o.y0 || (o.sign >= 0 && map.signDown?.(o.sign))) continue;
    const dx = out.x - o.x, dz = out.z - o.z, u = dx * o.c - dz * o.s, v = dx * o.s + dz * o.c; // układ przeszkody
    const pu = Math.max(-o.hw, Math.min(o.hw, u)), pv = Math.max(-o.hd, Math.min(o.hd, v)); let eu = u - pu, ev = v - pv, d = Math.hypot(eu, ev), m;
    if (d >= r) continue;
    if (d > 1e-4) { m = r - d; eu /= d; ev /= d; }
    else if (o.hw - Math.abs(u) < o.hd - Math.abs(v)) { eu = u < 0 ? -1 : 1; ev = 0; m = o.hw - Math.abs(u) + r; } else { eu = 0; ev = v < 0 ? -1 : 1; m = o.hd - Math.abs(v) + r; }
    out.nx = eu * o.c + ev * o.s; out.nz = -eu * o.s + ev * o.c; out.x += out.nx * m; out.z += out.nz * m; out.hit = true;
  }
  return out;
}
