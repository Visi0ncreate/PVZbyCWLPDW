// v45: ogrodzenia działek i farmy – jedna lista odcinków dla serwera i klienta (kolizje i wygląd z tych samych liczb).
// Przez płot nie da się przejść, a auto rozbija go tylko z rozpędu (v66); wchodzi się furtką na wprost drzwi albo przeskakuje [Spacja]. Kule przelatują.
import { hash01 } from './map.js';
import { frameOf, toWorld, doorU } from './kombajn.js';
import { toBox, fromBox } from './geom.js';

export const FENCE_STYLES = 4;     // sztachety, deski, panele, kute (4 = żerdzie na farmie)
export const FARM_STYLE = 4;
export const FENCE_H = 1.3;        // wysokość nad ziemią; skok sięga wyżej (physics.js: 0,5 + 1,12 m)
export const FENCE_STEP = [2.4, 2.2, 2.5, 3.2, 3.0]; // długość przęsła wg stylu (m)
export const GATE = 1.5, FENCE_T = 0.08; // pół furtki, pół grubości kolizji

// punkt v metrów przed drzwiami domu (0 = środek domu na wprost drzwi), także obróconego
export function doorOf(b, v = null) {
  const F = frameOf(b), p = toWorld(F, doorU(F), v == null ? 0 : F.D / 2 + v); if (!b.ry) return p;
  const [x, z] = fromBox({ x: b.x, z: b.z, c: Math.cos(b.ry), s: Math.sin(b.ry) }, p.x - b.x, p.z - b.z); return { x, z };
}

export function buildFences(map) {
  const special = new Set([...map.targets, ...Object.values(map.cityShops || {}), ...(map.cityGarages || [])].map((q) => q.buildingId).filter((q) => q != null));
  const segs = [], done = new Set();
  for (const f of map.fences) {
    const b = f.b == null ? null : map.buildings[f.b];
    if (b && (b.enter || b.kind !== 'house' || special.has(b.id))) continue; // sklepy, lombardy i garaże stoją bez płotu
    if (f.sides) { slanted(f, b); continue; }
    const x0 = f.x - f.w / 2, x1 = f.x + f.w / 2, z0 = f.z - f.d / 2, z1 = f.z + f.d / 2, [gx, gz] = f.gapSide;
    const style = f.style ?? Math.floor(hash01(Math.round(f.x), Math.round(f.z), 71) * FENCE_STYLES), G = f.gate ?? GATE;
    const door = b ? toWorld(frameOf(b), doorU(frameOf(b)), 0) : { x: f.gx ?? f.x, z: f.gz ?? f.z };
    const add = (ax, az, bx, bz, gate) => {
      if (Math.hypot(bx - ax, bz - az) < 0.3) return;
      segs.push({ x0: ax, z0: az, x1: bx, z1: bz, y: f.y, style, gate });
    };
    const side = (ax, az, bx, bz, open) => { // zawsze od mniejszej współrzędnej; wspólny płot sąsiadów stawiamy raz
      const key = [ax, az, bx, bz].map((q) => Math.round(q * 10)).join(':');
      if (done.has(key)) return; done.add(key);
      if (!open) return add(ax, az, bx, bz, 0);
      if (az === bz) { add(ax, az, door.x - G, az, 2); add(door.x + G, az, bx, bz, 1); } else { add(ax, az, ax, door.z - G, 2); add(ax, door.z + G, bx, bz, 1); }
    };
    side(x0, z0, x1, z0, gz === -1); side(x0, z1, x1, z1, gz === 1); side(x0, z0, x0, z1, gx === -1); side(x1, z0, x1, z1, gx === 1);
  }
  // v90: działka przy skośnej ulicy – prostokąt obrócony o f.ry, front w stronę ulicy; sides = długości boków liczone od ulicy (0 = stawia go sąsiad)
  function slanted(f, b) {
    const o = { x: f.x, z: f.z, c: Math.cos(f.ry), s: Math.sin(f.ry) }, hw = f.w / 2, hd = f.d / 2, G = GATE, style = Math.floor(hash01(Math.round(f.x), Math.round(f.z), 71) * FENCE_STYLES), door = doorOf(b), [u] = toBox(o, door.x, door.z);
    const add = (u0, v0, u1, v1, gate) => {
      let [ax, az] = fromBox(o, u0, v0), [bx, bz] = fromBox(o, u1, v1); if (Math.hypot(bx - ax, bz - az) < 0.3) return;
      if (Math.abs(bx - ax) < 0.01) bx = ax; if (Math.abs(bz - az) < 0.01) bz = az;
      if ((ax === bx || az === bz) && bx + bz < ax + az) { [ax, az, bx, bz] = [bx, bz, ax, az]; gate = gate && 3 - gate; }
      segs.push({ x0: ax, z0: az, x1: bx, z1: bz, y: f.y, style, gate });
    };
    add(-hw, hd, u - G, hd, 2); add(u + G, hd, hw, hd, 1); add(-hw, -hd, hw, -hd, 0);
    if (f.sides[0]) add(hw, hd, hw, hd - f.sides[0], 0); if (f.sides[1]) add(-hw, hd, -hw, hd - f.sides[1], 0);
  }
  map.fenceSegs = segs; // gate: 1 – furtka przy początku odcinka, 2 – przy końcu
  // v66: każde przęsło (między słupkami) ma własną kolizję, bo auto może je wyłamać (smash.js); panel = numer przęsła
  map.fencePanels = [];
  for (const s of segs) {
    const n = Math.max(1, Math.round(Math.hypot(s.x1 - s.x0, s.z1 - s.z0) / FENCE_STEP[s.style])), at = (k) => [s.x0 + (s.x1 - s.x0) * k / n, s.z0 + (s.z1 - s.z0) * k / n];
    s.panel0 = map.fencePanels.length;
    for (let k = 0; k < n; k++) {
      const [x0, z0] = at(k), [x1, z1] = at(k + 1);
      const L = Math.hypot(x1 - x0, z1 - z0), o = s.x0 === s.x1 || s.z0 === s.z1 ? null : { x: (x0 + x1) / 2, z: (z0 + z1) / 2, hw: L / 2 + FENCE_T, hd: FENCE_T, c: (x1 - x0) / L, s: -(z1 - z0) / L };
      map.colliders.push({ ...(o && { o }), minX: Math.min(x0, x1) - FENCE_T, maxX: Math.max(x0, x1) + FENCE_T, minZ: Math.min(z0, z1) - FENCE_T, maxZ: Math.max(z0, z1) + FENCE_T, y0: s.y, h: FENCE_H, id: -45, kind: 'fence', fence: true, panel: map.fencePanels.length });
      map.fencePanels.push({ x0, z0, x1, z1, y: s.y, style: s.style });
    }
  }
}
