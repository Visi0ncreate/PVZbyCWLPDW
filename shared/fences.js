// v45: ogrodzenia działek i farmy – jedna lista odcinków dla serwera i klienta (kolizje i wygląd z tych samych liczb).
// Przez płot nie da się przejść, a auto rozbija go tylko z rozpędu (v66); wchodzi się furtką na wprost drzwi albo przeskakuje [Spacja]. Kule przelatują.
import { hash01 } from './map.js';
import { frameOf, toWorld, doorU } from './kombajn.js';

export const FENCE_STYLES = 4;     // sztachety, deski, panele, kute (4 = żerdzie na farmie)
export const FARM_STYLE = 4;
export const FENCE_H = 1.3;        // wysokość nad ziemią; skok sięga wyżej (physics.js: 0,5 + 1,12 m)
export const FENCE_STEP = [2.4, 2.2, 2.5, 3.2, 3.0]; // długość przęsła wg stylu (m)
export const GATE = 1.5, FENCE_T = 0.08; // pół furtki, pół grubości kolizji

export function buildFences(map) {
  const special = new Set([...map.targets, ...Object.values(map.cityShops || {}), ...(map.cityGarages || [])].map((q) => q.buildingId).filter((q) => q != null));
  const segs = [], done = new Set();
  for (const f of map.fences) {
    const b = f.b == null ? null : map.buildings[f.b];
    if (b && (b.enter || b.kind !== 'house' || special.has(b.id))) continue; // sklepy, lombardy i garaże stoją bez płotu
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
  map.fenceSegs = segs; // gate: 1 – furtka przy początku odcinka, 2 – przy końcu
  // v66: każde przęsło (między słupkami) ma własną kolizję, bo auto może je wyłamać (smash.js); panel = numer przęsła
  map.fencePanels = [];
  for (const s of segs) {
    const n = Math.max(1, Math.round(Math.hypot(s.x1 - s.x0, s.z1 - s.z0) / FENCE_STEP[s.style])), at = (k) => [s.x0 + (s.x1 - s.x0) * k / n, s.z0 + (s.z1 - s.z0) * k / n];
    s.panel0 = map.fencePanels.length;
    for (let k = 0; k < n; k++) {
      const [x0, z0] = at(k), [x1, z1] = at(k + 1);
      map.colliders.push({ minX: x0 - FENCE_T, maxX: x1 + FENCE_T, minZ: z0 - FENCE_T, maxZ: z1 + FENCE_T, y0: s.y, h: FENCE_H, id: -45, kind: 'fence', fence: true, panel: map.fencePanels.length });
      map.fencePanels.push({ x0, z0, x1, z1, y: s.y, style: s.style });
    }
  }
}
