// Budowniczy scalonej geometrii świata (pozycje, normalne, UV, kolor w wierzchołkach).
import * as THREE from 'three';

export const WHITE = new THREE.Color(1, 1, 1);
export const TILE = { w: 4, h: 3.2 };
export class Geo {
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
  wall(x0, z0, x1, z1, yb, yt, col, { u0 = 0, tile = TILE, vBase = yb } = {}) {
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
export const Z4 = [[0, 0], [0, 0], [0, 0], [0, 0]];
// prostopadłościan (bez spodu, chyba że bottom)
export function gbox(geo, x0, x1, y0, y1, z0, z1, col, bottom = false) {
  const t = { w: 1e9, h: 1e9 };
  geo.wall(x0, z1, x1, z1, y0, y1, col, { tile: t }); geo.wall(x1, z1, x1, z0, y0, y1, col, { tile: t });
  geo.wall(x1, z0, x0, z0, y0, y1, col, { tile: t }); geo.wall(x0, z0, x0, z1, y0, y1, col, { tile: t });
  geo.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], Z4, col);
  if (bottom) geo.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], Z4, col);
}
export const cbox = (geo, cx, cy, cz, w, h, d, col, bottom) => gbox(geo, cx - w / 2, cx + w / 2, cy, cy + h, cz - d / 2, cz + d / 2, col, bottom);
// Płyta: górna powierzchnia (a-b-c-d) do `top`, spód i krawędzie o grubości t do `trim` (okapy dachów, markizy).
export function slab(top, trim, pts, uvs, col, trimCol, t = 0.18) {
  const v = pts.map((p) => new THREE.Vector3(...p)), n = v[1].clone().sub(v[0]).cross(v[pts.length - 1].clone().sub(v[0])).normalize(), N = n.toArray();
  const lo = v.map((p) => p.clone().addScaledVector(n, -t).toArray()), M = [-n.x, -n.y, -n.z];
  if (pts.length === 3) { top.tri(...pts, N, uvs, col); trim.tri(lo[0], lo[2], lo[1], M, Z4, trimCol); }
  else { top.quad(...pts, N, uvs, col); trim.quad(lo[0], lo[3], lo[2], lo[1], M, Z4, trimCol); }
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length, e = v[j].clone().sub(v[i]).cross(n).normalize().toArray();
    trim.quad(lo[i], lo[j], pts[j], pts[i], e, Z4, trimCol);
  }
}
// stałe "losowe" cechy obiektu z jego id (każdy klient widzi to samo)
export const hb = (id, k) => { let h = Math.imul((id + 1) * 374761393 ^ (k + 7) * 668265263, 0x5bd1e995) >>> 0; h ^= h >>> 15; h = Math.imul(h, 0x27d4eb2d) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; };
