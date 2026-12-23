// v62: jak wysoko nad gruntem z fizyki leży nawierzchnia, którą widać. Chodnik, asfalt, place i krawężniki są rysowane 2–25 cm nad
// terenem, więc bez tego stopy postaci w nich toną. Wysokości bierzemy z samych narysowanych siatek (raz, po zbudowaniu świata) –
// nowa nawierzchnia działa od razu, bez dopisywania jej wartości gdziekolwiek.
import { groundAt, heightAt } from '../../shared/map.js'; // ścieżka względna, żeby test mógł wczytać ten plik w Node

export const MAX_LIFT = 0.26;
const CELL = 4, MIN_AREA2 = 0.1; // podwojone pole trójkąta: mniejsze to ozdoby (kwiatki, śrubki), a nie nawierzchnia
const key = (i, j) => (i + 4096) * 8192 + (j + 4096);

export class DrawnGround {
  constructor(map, root) {
    this.map = map; this.cells = new Map();
    const pts = [], a = new Float64Array(9);
    root.updateMatrixWorld();
    root.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.material.transparent || o.userData.terrain || o.userData.dynamic) return;
      const P = o.geometry.attributes.position, I = o.geometry.index?.array, n = I ? I.length : P.count, e = o.matrixWorld.elements;
      for (let i = 0; i + 2 < n; i += 3) {
        for (let k = 0; k < 3; k++) {
          const j = I ? I[i + k] : i + k, x = P.getX(j), y = P.getY(j), z = P.getZ(j);
          a[k * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; a[k * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; a[k * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        }
        const ny = (a[5] - a[2]) * (a[6] - a[0]) - (a[3] - a[0]) * (a[8] - a[2]);
        if (ny < MIN_AREA2) continue; // tyłem do góry, pionowe albo za małe
        const nx = (a[4] - a[1]) * (a[8] - a[2]) - (a[5] - a[2]) * (a[7] - a[1]), nz = (a[3] - a[0]) * (a[7] - a[1]) - (a[4] - a[1]) * (a[6] - a[0]);
        if (ny < 0.8 * Math.hypot(nx, ny, nz)) continue;
        const d = (a[1] + a[4] + a[7]) / 3 - groundAt(map, (a[0] + a[3] + a[6]) / 3, (a[2] + a[5] + a[8]) / 3);
        if (d < 0.005 || d > MAX_LIFT) continue;
        const at = pts.length; for (let k = 0; k < 9; k++) pts.push(a[k]);
        const i1 = Math.floor(Math.max(a[0], a[3], a[6]) / CELL), j0 = Math.floor(Math.min(a[2], a[5], a[8]) / CELL), j1 = Math.floor(Math.max(a[2], a[5], a[8]) / CELL);
        for (let ci = Math.floor(Math.min(a[0], a[3], a[6]) / CELL); ci <= i1; ci++) for (let cj = j0; cj <= j1; cj++) {
          const q = key(ci, cj), l = this.cells.get(q); if (l) l.push(at); else this.cells.set(q, [at]);
        }
      }
    });
    this.pts = new Float32Array(pts);
  }

  // O ile podnieść postać o stopach (z fizyki) na wysokości y. Na aucie, skrzyni, piętrze czy schodach – 0, bo tam fizyka
  // zna już dokładną wysokość.
  lift(x, y, z) {
    const list = this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!list) return 0;
    const g = groundAt(this.map, x, z);
    if (y - g > 4 || Math.abs(heightAt(this.map, x, z, y) - g) > 0.03) return 0;
    const P = this.pts; let best = 0;
    for (const k of list) {
      const ax = P[k], az = P[k + 2], ux = P[k + 3] - ax, uz = P[k + 5] - az, vx = P[k + 6] - ax, vz = P[k + 8] - az, D = ux * vz - vx * uz, px = x - ax, pz = z - az;
      const s = (px * vz - vx * pz) / D, t = (ux * pz - px * uz) / D;
      if (s < -1e-4 || t < -1e-4 || s + t > 1.0001) continue;
      const d = P[k + 1] + s * (P[k + 4] - P[k + 1]) + t * (P[k + 7] - P[k + 1]) - g;
      if (d > best && d <= MAX_LIFT) best = d;
    }
    return best;
  }
}

// Płynne wejście na krawężnik i zejście z niego: o – obiekt pamiętający ostatnią wartość, want – nowa.
export function easeLift(o, want, dt) {
  o.footLift = o.footLift == null || Math.abs(want - o.footLift) < 0.002 ? want : o.footLift + (want - o.footLift) * (1 - Math.exp(-dt * 22));
  return o.footLift;
}
