// v66: parking przy południowym wjeździe do Jasła. Cały kwartał, przez który przechodziła końcówka szosy, był pustym placem asfaltu.
// Tu jest układ (miejsca, zaparkowane auta, kolizje) – wspólny dla serwera i klienta. Wygląd: client/js/parking.js.
//
// Układ lokalny: +x na wschód, +z na południe (do szosy), środek kwartału = (0, 0). Plac to ±17,3 m, dookoła jest chodnik.
export const PARKING_AT = { town: 'Jastrzębie Miasto', x: 26, z: 182 };
export const LOT = 17.3, WALK_EDGE = 20.5, BAY = 2.7;
// Rzędy miejsc: x0 – lewy brzeg, n – ile miejsc, z – środek, dep – długość, back – strona, po której kończy się miejsce.
export const ROWS = [
  { x0: -7.2, n: 9, z: -14.6, dep: 5.2, back: -1 },
  { x0: -10.8, n: 8, z: -3.1, dep: 5, back: 1 }, { x0: -10.8, n: 8, z: 3.1, dep: 5, back: -1 },
  { x0: -17.1, n: 9, z: 14.6, dep: 5.2, back: 1 },
];
export const DRIVES = [{ x: 11, w: 6, side: 1 }, { x: -11, w: 6, side: -1 }];  // wjazd od szosy i wyjazd na północ
export const ISLAND = { w: 24.4, d: 1.2, h: 0.14 };                            // zielona wysepka między środkowymi rzędami
export const METER = { x: 11.5, z: 0 };                                        // parkomat na końcu wysepki
export const CORNERS = [[-15.85, -14.6], [15.85, 14.6]];                       // trawniki w rogach, 2,3 × 5,2 m

// Zaparkowane auta: rząd, miejsce, model, lakier, 1 = tyłem do przejazdu
const CARS = [
  [0, 1, 't_rusty', 0x9fb3c8], [0, 4, 'p_suv', 0x1b1e22], [0, 7, 't_getaway', 0x7d1f24],
  [1, 0, 'p_fiesta', 0xeef1f3], [1, 5, 't_muscle', 0x2f5f3f],
  [2, 3, 'p_compact', 0xc9a227], [2, 6, 't_taran', 0x4d626b],
  [3, 0, 't_getaway', 0xb8bcc0], [3, 3, 't_wicher', 0x1f5fbf], [3, 6, 't_rusty', 0xa33a2a],
];
const TALL = { p_suv: 1.75, t_taran: 1.9 };

export function buildParking(map, block, { addTree }) {
  const { t, bx, bz, size } = block, x = bx + size / 2, z = bz + size / 2, y = t.plateau;
  map.sidewalks.push({ x0: x - WALK_EDGE, x1: x + WALK_EDGE, z0: z - WALK_EDGE, z1: z + WALK_EDGE, poly: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + i * WALK_EDGE, z + j * WALK_EDGE]), rect: true, type: 'residential', y, town: t.id, parking: true });
  const col = (lx, lz, w, d, h, kind) => map.colliders.push({ minX: x + lx - w / 2, maxX: x + lx + w / 2, minZ: z + lz - d / 2, maxZ: z + lz + d / 2, y0: y, h: h + 0.18, id: -33, kind }); // plac leży 0,18 m nad terenem
  const cars = CARS.map(([r, i, vid, paint], k) => {
    const R = ROWS[r], back = k % 3 === 1 ? -1 : 1, lx = R.x0 + (i + 0.5) * BAY, H = TALL[vid] || 1.38, s = R.back * back; // s: kierunek przodu auta
    col(lx, R.z, 1.9, 4.6, H > 1.5 ? 1.15 : 0.92, 'autoLot'); col(lx, R.z - s * 0.35, 1.6, H > 1.5 ? 3.7 : 2, H, 'autoLot');
    return { x: x + lx, z: z + R.z, y, yaw: s > 0 ? 0 : Math.PI, vid, paint };
  });
  col(METER.x, METER.z, 0.5, 0.4, 1.6, 'parkomat');
  for (const lx of [-8.1, 0, 8.1]) addTree(x + lx, z, 'oak', 0.6);
  for (const [lx, rot] of [[-4, 0], [4, Math.PI]]) map.props.push({ type: 'lamp', x: x + lx, z, y: y + 0.18, rot });
  map.parking = { x, z, y, cars,
    keep: DRIVES.map((d) => [x + d.x, z + d.side * 19, d.w / 2 + 0.6, 2.5]),                  // wjazdy: bez latarni i ławek na chodniku
    signs: DRIVES.map((d) => [x + d.x + d.side * (d.w / 2 + 1), z + d.side * 19.9, d.side > 0 ? 0 : Math.PI]) }; // znak „P” po prawej stronie wjazdu
}
