// v46: o ile rysowana nawierzchnia (asfalt, chodnik) leży wyżej niż teren z fizyki – wartości jak w client/js/world.js.
// Bez tego koła aut wchodziły w drogę na kilkanaście centymetrów.
import { pointSegDist } from './geom.js';
import { inTown, onBlock } from './townPlan.js';

export function roadLift(map, x, z) {
  if (map.towns.some((t) => inTown(t, x, z))) {
    for (const s of map.sidewalks) if (onBlock(s, x, z)) return 0.18;
    return 0.05;
  }
  for (const q of map.roundabouts || []) { const d = Math.hypot(x - q.x, z - q.z); if (d < q.R + 1) return d < q.r - 0.2 ? 0.02 : 0.135; } // wyspa ronda ma już wysokość w fizyce
  const list = map.grid.roads.get(map._cellKey(x, z));
  if (list) for (const r of list) if (pointSegDist(x, z, r.ax, r.az, r.bx, r.bz) <= r.w / 2 + 1) return 0.135;
  if (map.allBases.some((b) => Math.abs(x - b.x) < b.halfW && Math.abs(z - b.z) < b.halfD)) return 0.08;
  if (map.flats.some((f) => f.paved && Math.abs(x - f.x) < f.hw && Math.abs(z - f.z) < f.hd)) return 0.07;
  return 0.02;
}
