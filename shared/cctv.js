// v45: monitoring miejski – po jednej kamerze w każdym mieście, wycelowanej w miejsce napadu (Jasło: jubiler, reszta: lombard).
// Każda kamera ma kilka ujęć (ulica przed wejściem i wnętrze). Obraz ogląda policja w pokoju monitoringu na piętrze komendy.
// Położenie wynika tylko z mapy, więc serwer (co wysłać oglądającemu) i klient (obraz, maszt kamery) liczą to samo.
import { sameFloor, pointSegDist } from './geom.js';
import { heightAt } from './map.js';
import { streetClearance } from './traffic.js';

export const CCTV_RANGE = 160;       // m – tak daleko od kamery widać pojazdy graczy
export const CCTV_WALL_NPC = 90;     // m – przechodnie i auta NPC na ścianie z monitorami
export const MAST_H = 6.6;           // wysokość kamery na maszcie
const cache = new WeakMap();
export function cctvOf(map) { const root = map.root || map; if (!cache.has(root)) cache.set(root, build(root)); return cache.get(root); }

// { cams: [{ i, town, place, tg | jeweler, x, z, mast: { x, y, z, yaw }, views: [{ name, x, y, z, tx, ty, tz, fov }] }], room }
function build(map) {
  const cams = [];
  for (const t of map.towns) {
    const J = map.jeweler, jw = J && J.x > t.minX && J.x < t.maxX && J.z > t.minZ && J.z < t.maxZ;
    const tg = map.targets.find((q) => q.townId === t.id && q.type === 'pawn') || map.targets.find((q) => q.townId === t.id);
    if (!jw && !tg) continue;
    const b = jw ? null : map.buildings[tg.buildingId], [fx, fz] = jw ? [0, 1] : tg.face;
    const door = jw ? { x: J.x, z: J.z + J.half } : { x: b.x + fx * b.w / 2, z: b.z + fz * b.d / 2 }, y0 = jw ? J.y0 : b.y0;
    const m = mastFor(map, t, door, fx, fz, jw ? 1.6 : 1);
    const cam = { i: cams.length, town: t.name, place: jw ? J.name : 'Lombard', tg: jw ? null : tg.id, jeweler: !!jw, x: door.x, z: door.z,
      mast: { x: m.x, y: m.y, z: m.z, yaw: Math.atan2(door.x - m.x, door.z - m.z) }, views: [] };
    const aim = { tx: door.x + fx * 3, ty: y0 + 1.6, tz: door.z + fz * 3 }, L = Math.hypot(aim.tx - m.x, aim.tz - m.z);
    cam.views.push({ name: 'ulica', x: m.x + (aim.tx - m.x) / L * 0.9, y: m.y + MAST_H - 0.1, z: m.z + (aim.tz - m.z) / L * 0.9, ...aim, fov: 66 });
    if (jw) for (const f of [1, 2]) cam.views.push({ name: `salon, ${f}. piętro`, x: J.x + 14.6, y: J.levels[f] + 4.5, z: J.z + 14.6, tx: J.x - 1, ty: J.levels[f] + 0.6, tz: J.z - 1, fov: 74, floor: f });
    else { // pod sufitem w głębi sklepu, za regałami, przodem do drzwi
      const sx = -fz, sz = fx, W = (fx ? b.d : b.w) / 2 - 0.7, D = (fx ? b.w : b.d) / 2 - 0.7, nx = Math.max(1, Math.round((W + 0.34) * 2 / 3.6)), off = nx > 1 ? (W + 0.34) * (1 - 2 / nx) : W * 0.7; // między rzędami wiszących lamp
      cam.views.push({ name: 'wnętrze', x: b.x - fx * (D - 0.7) + sx * off, y: y0 + b.enter.ceil - 0.6, z: b.z - fz * (D - 0.7) + sz * off, tx: b.x + fx * D * 0.45 - sx * (off ? W * 0.3 : 0), ty: y0 + 0.9, tz: b.z + fz * D * 0.45 - sz * (off ? W * 0.3 : 0), fov: 84 });
    }
    cams.push(cam);
  }
  const B = map.bases.police, S = map.storeys.find((q) => q.base === B), R = B.plan.upRooms.monitor, p = B.pv(R[0], R[2]), q = B.pv(R[1], R[3]);
  const room = { minX: Math.min(p.x, q.x), maxX: Math.max(p.x, q.x), minZ: Math.min(p.z, q.z), maxZ: Math.max(p.z, q.z), y: S.y };
  return { cams, room };
}

// Maszt na chodniku po drugiej stronie ulicy albo obok wejścia, z niezasłoniętym widokiem na drzwi.
function mastFor(map, t, door, fx, fz, k) {
  const { nearHwy } = streetClearance(map), sx = -fz, sz = fx; let best = null, bs = Infinity;
  // v89: sprawdzane punkty leżą najwyżej ok. 50 m od drzwi, więc reszta wyspy odpada od razu (przeglądanie całej trwało ponad sekundę)
  const R = 70, near = (x0, x1, z0, z1) => x1 > door.x - R && x0 < door.x + R && z1 > door.z - R && z0 < door.z + R;
  const M = {
    sidewalks: map.sidewalks.filter((s) => near(s.x0, s.x1, s.z0, s.z1)), buildings: map.buildings.filter((b) => near(b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2)), trees: map.trees.filter((q) => near(q.x, q.x, q.z, q.z)),
    roads: map.roads.filter((r) => near(Math.min(r.ax, r.bx) - r.w, Math.max(r.ax, r.bx) + r.w, Math.min(r.az, r.bz) - r.w, Math.max(r.az, r.bz) + r.w)),
  };
  // pas 0: chodnik; pas 1 (miejsce bez chodnika naprzeciwko): dowolny grunt poza jezdnią
  for (let pass = 0; pass < 2 && !best; pass++) for (let o = 5; o <= 26; o += 0.5) for (let a = -20; a <= 20; a += 1) {
    const x = door.x + fx * o + sx * a, z = door.z + fz * o + sz * a, s = M.sidewalks.find((q) => q.town === t.id && x > q.x0 + 0.5 && x < q.x1 - 0.5 && z > q.z0 + 0.5 && z < q.z1 - 0.5);
    if ((pass ? M.roads.some((r) => pointSegDist(x, z, r.ax, r.az, r.bx, r.bz) < r.w / 2 + 1) : !s) || Math.abs(a) < 4 || nearHwy(x, z, 7.5) || M.buildings.some((b) => Math.abs(x - b.x) < b.w / 2 + 0.7 && Math.abs(z - b.z) < b.d / 2 + 0.7) || M.trees.some((q) => Math.hypot(q.x - x, q.z - z) < 3)) continue;
    const edge = s ? Math.min(x - s.x0, s.x1 - x, z - s.z0, s.z1 - z) : 1.2, sc = Math.abs(o - 14 * k) + Math.abs(Math.abs(a) - 8 * k) * 0.7 + Math.abs(edge - 1.2) * 1.5;
    if (sc >= bs || blocked(M, x, z, door.x + fx * 1.5, door.z + fz * 1.5) || [-6, 6].some((q) => blocked(M, x, z, door.x + fx * 3 + sx * q * k, door.z + fz * 3 + sz * q * k))) continue; // w kadrze ma być wejście i chodnik po obu stronach
    const dx = door.x + fx * 3 - x, dz = door.z + fz * 3 - z, L = Math.hypot(dx, dz), side = (q, d) => blocked(M, x, z, x + (dx * Math.cos(q) - dz * Math.sin(q)) / L * d, z + (dx * Math.sin(q) + dz * Math.cos(q)) / L * d);
    if ([-0.7, -0.4, 0.4, 0.7].some((q) => side(q, 9))) continue; // żadna ściana tuż przy maszcie nie zasłania brzegu kadru
    bs = sc; best = { x, y: s ? s.y + 0.16 : heightAt(map, x, z), z };
  }
  return best || { x: door.x + fx * 9 + sx * 5, y: t.plateau, z: door.z + fz * 9 + sz * 5 };
}
function blocked(map, x0, z0, x1, z1) {
  const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.6);
  for (let i = 0; i <= n; i++) {
    const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n;
    if (map.buildings.some((b) => Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2)) return true;
    if (map.trees.some((q) => Math.hypot(q.x - x, q.z - z) < 2.2)) return true;
  }
  return false;
}

// Czy postać stoi w pokoju monitoringu (na piętrze komendy).
export function inCctvRoom(map, p) { const { room: R } = cctvOf(map); return p.x > R.minX && p.x < R.maxX && p.z > R.minZ && p.z < R.maxZ && sameFloor(p, R); }
