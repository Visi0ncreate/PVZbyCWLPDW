// v66: parking w Jaśle: asfalt z miejscami, wjazdy przez chodnik, wysepka z zielenią, parkomat i zaparkowane auta z gry.
// Układ i kolizje: shared/parking.js. Drzewa, latarnie i znaki „P” stoją w zwykłych listach mapy.
import * as THREE from 'three';
import { VEHICLE_BY_ID } from '/shared/vehicles.js';
import { LOT, WALK_EDGE, BAY, ROWS, DRIVES, ISLAND, METER, CORNERS } from '/shared/parking.js';
import { Geo, Z4, WHITE, gbox } from './geo.js';
import { lam, worldNoise } from './materials.js';
import * as TX from './textures.js';
import { box, bake, buildVehicle, vehicleDetail } from './models.js';
import { shrub } from './shrubs.js';

const G = 0.18, C = (h) => new THREE.Color(h);

export function buildParkingLot(root, map) {
  const P = map.parking; if (!P) return;
  const asphalt = new Geo(), lines = new Geo(), curb = new Geo(), lawn = new Geo(), paint = C(0xe6e4dc), stone = C(0xb8b5ae), green = new THREE.Color().setRGB(0.48, 0.56, 0.32, THREE.SRGBColorSpace);
  const flat = (geo, x0, x1, z0, z1, y, col, k = 0) => { const v = [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]].map(([x, h, z]) => [P.x + x, P.y + h, P.z + z]); geo.quad(...v, [0, 1, 0], k ? v.map((q) => [q[0] / k, q[2] / k]) : Z4, col); };
  const line = (x, z, w, d) => flat(lines, x - w / 2, x + w / 2, z - d / 2, z + d / 2, G + 0.012, paint);
  flat(asphalt, -LOT, LOT, -LOT, LOT, G, WHITE, 9);
  for (const D of DRIVES) { // wjazd przez chodnik i krótki zjazd z krawężnika
    const a = D.x - D.w / 2, b = D.x + D.w / 2, s = D.side, z0 = LOT * s, z1 = WALK_EDGE * s, z2 = (WALK_EDGE + 0.7) * s;
    flat(asphalt, a, b, Math.min(z0, z1), Math.max(z0, z1), G, WHITE, 9);
    const v = [[a, G, z1], [b, G, z1], [b, 0.05, z2], [a, 0.05, z2]].map(([x, y, z]) => [P.x + x, P.y + y, P.z + z]), q = s > 0 ? [v[3], v[2], v[1], v[0]] : v;
    asphalt.quad(...q, [0, 1, 0], q.map((p) => [p[0] / 9, p[2] / 9]), WHITE);
    for (let i = 0; i < 4; i++) line(D.x, s * (LOT + 2.4 - i * 2.2), 0.1, 1.2);
  }
  // krawężnik wokół placu (przerwy na wjazdach)
  const rim = (x0, x1, z0, z1) => gbox(curb, P.x + x0, P.x + x1, P.y + 0.1, P.y + G + 0.035, P.z + z0, P.z + z1, stone), e = LOT + 0.2;
  for (const s of [-1, 1]) {
    const D = DRIVES.find((d) => d.side === s), z = s > 0 ? [LOT, e] : [-e, -LOT];
    rim(-e, D.x - D.w / 2, ...z); rim(D.x + D.w / 2, e, ...z); rim(...(s > 0 ? [LOT, e] : [-e, -LOT]), -LOT, LOT);
  }
  for (const r of ROWS) { for (let i = 0; i <= r.n; i++) line(r.x0 + i * BAY, r.z, 0.1, r.dep); line(r.x0 + r.n * BAY / 2, r.z + r.back * r.dep / 2, r.n * BAY + 0.1, 0.1); }
  // strzałki wjazdu i wyjazdu
  for (const D of DRIVES) { const z = D.side * 10, s = D.side; line(D.x, z, 0.14, 2); const t = [[D.x - 0.4, z - s], [D.x + 0.4, z - s], [D.x, z - s * 2]].map(([x, q]) => [P.x + x, P.y + G + 0.012, P.z + q]); lines.tri(...(s > 0 ? t : [t[1], t[0], t[2]]), [0, 1, 0], Z4, paint); }
  // wysepka i trawniki w rogach
  const bed = (x, z, w, d) => { const x0 = P.x + x - w / 2, x1 = P.x + x + w / 2, z0 = P.z + z - d / 2, z1 = P.z + z + d / 2, y = P.y + G + ISLAND.h; gbox(curb, x0, x1, P.y + 0.1, y, z0, z1, stone); lawn.quad([x0 + 0.16, y + 0.015, z1 - 0.16], [x1 - 0.16, y + 0.015, z1 - 0.16], [x1 - 0.16, y + 0.015, z0 + 0.16], [x0 + 0.16, y + 0.015, z0 + 0.16], [0, 1, 0], [[x0 / 7, z1 / 7], [x1 / 7, z1 / 7], [x1 / 7, z0 / 7], [x0 / 7, z0 / 7]], green); };
  bed(0, 0, ISLAND.w, ISLAND.d); for (const [x, z] of CORNERS) bed(x, z, 2.3, 5.2);
  const off = (k) => ({ polygonOffset: true, polygonOffsetFactor: -k, polygonOffsetUnits: -2 * k }), add = (g, m) => { const o = new THREE.Mesh(g.build(), m); o.receiveShadow = true; root.add(o); return o; };
  add(asphalt, worldNoise(lam({ map: TX.asphaltTexture(), ...off(1) }), { amp: 0.25, wet: true }));
  add(lines, lam(off(2))).userData.noAO = true;
  add(curb, lam()); add(lawn, worldNoise(lam({ map: TX.grassTexture() }), { amp: 0.5, scale: 23 }));
  // krzewy i parkomat
  const g = new THREE.Group(), top = G + ISLAND.h;
  [[-10.6, 0], [-6, 0], [-2, 0], [2, 0], [6, 0], ...CORNERS.flatMap(([x, z]) => [[x, z - 1.5], [x, z], [x, z + 1.5]])].forEach(([x, z], i) => g.add(...shrub(i > 4 ? 0.55 : 0.38, i % 2 ? 0x4f8a3c : 0x3f7433, x, top + 0.3, z, { seed: i + 1 })));
  const m = METER, y = top;
  g.add(box(0.42, 1.45, 0.32, 0x2c323b, m.x, y + 0.72, m.z), box(0.46, 0.08, 0.38, 0x1f5fa8, m.x, y + 1.48, m.z), box(0.02, 0.3, 0.2, 0x9fd4ea, m.x + 0.215, y + 1.12, m.z), box(0.02, 0.1, 0.16, 0xf2c230, m.x + 0.215, y + 0.8, m.z));
  const solid = bake(g); solid.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); solid.position.set(P.x, P.y, P.z); root.add(solid);
}

// Zaparkowane auta – prawdziwe modele, powstają dopiero w pobliżu (jedno na klatkę) i znikają z daleka, jak w salonie (salon.js).
export class ParkedCars {
  constructor(g) { this.g = g; this.P = g.map.parking; this.list = (this.P?.cars || []).map((c) => ({ ...c })); }
  update(cam) {
    if (!this.P) return;
    const d = Math.hypot(cam.x - this.P.x, cam.z - this.P.z), far = 130 * Math.min(1, (this.g.world.culler?.p.detailDist || 140) / 140) + 20;
    if (d > far && !this.any) return; this.any = d <= far; let made = false;
    for (const c of this.list) {
      if (!c.obj && this.any && !made) { made = true; c.obj = buildVehicle({ ...VEHICLE_BY_ID[c.vid], team: 'thieves', paint: c.paint }); c.obj.position.set(c.x, c.y + G, c.z); c.obj.rotation.y = c.yaw; this.g.scene.add(c.obj); }
      if (c.obj) { c.obj.visible = this.any; vehicleDetail(c.obj, Math.hypot(c.x - cam.x, c.z - cam.z)); }
    }
  }
}
