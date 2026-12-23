// v50: salon samochodowy w Jaśle – cały kwartał przy wschodnim wjeździe do miasta: oszklona hala z salonem,
// serwis z autem na podnośniku i plac z autami na sprzedaż. Tu jest układ (budynki, meble, plac, kolizje) – wspólny
// dla serwera i klienta. Wygląd: client/js/salon.js (z zewnątrz) i client/js/salonRoom.js (w środku).
//
// Układ lokalny placu: +lz w stronę ulicy (front), +lx w prawo dla kogoś, kto patrzy na salon z ulicy. Środek kwartału = (0, 0),
// działka to ±18 m, dookoła jest chodnik.
export const SALON_AT = { town: 'Jasło', x: 130, z: -78, face: [1, 0] };
export const SHOW = { x: -6, z: -9.6, w: 23, d: 14, h: 6.4, ceil: 4.7 };       // hala salonu
export const SERV = { x: 11.4, z: -11.1, w: 11.8, d: 11, h: 5, ceil: 4.6 };    // serwis obok
export const PODIUM_R = 2.75, PODIUM_H = 0.34;
export const TURNTABLES = [[-12.1, -6.5], [0.1, -6.5]];                          // Szerszeń i Iskra na obrotowych podestach
export const LIFT = { x: 8.6, z: -11.4, up: 1.95 };
export const BAYS = { open: 8.6, closed: 14.1, w: 4.4, h: 3.7 };

// Auta na placu: miejsce, model drużyny i kolor lakieru. Ceny na tablicach są prawdziwe (shared/vehicles.js).
const car = (x, z, police, thieves, paint, o = {}) => ({ x, z, yaw: 0, vid: { police, thieves }, paint, ...o });
export const LOT_CARS = [
  car(-15.7, 10.4, 'p_sedan', 't_getaway', 0x1f5fbf), car(-12.55, 10.4, 'p_coupe', 't_muscle', 0xf0b818), car(-9.4, 10.4, 'p_compact', 't_rusty', 0xeef1f3),
  car(-1.6, 10.4, 'p_gt', 't_fiesta', 0xe8691c), car(1.6, 10.4, 'p_suv', 't_armored', 0x1b1e22), car(4.8, 10.4, 'p_taran', 't_taran', 0x4d626b), car(8.0, 10.4, 'p_van', 't_heist', 0x2a6fd0),
];
export const INSIDE_CAR = car(-14.1, -14.1, 'p_coupe', 't_muscle', 0x15181c, { yaw: Math.PI / 2 });
export const LIFT_CAR = car(LIFT.x, LIFT.z, 'p_compact', 't_rusty', 0x2e9e4f);

const V = { counter: [-2.4, -13.3], npc: [-2.4, -14.55] };
// Meble w środku (x, z, szerokość, głębokość, wysokość, rodzaj) – układ placu
const ROOM = [
  [...V.counter, 4.4, 0.9, 1.05, 'counter'],
  [3.3, -11.3, 1.7, 0.8, 0.76, 'desk'], [3.3, -14.3, 1.7, 0.8, 0.76, 'desk'],
  [-9.0, -15.75, 2.2, 0.85, 0.75, 'sofa'], [-9.0, -14.1, 0.95, 0.95, 0.74, 'roundtable'], [-6.4, -15.95, 1.5, 0.55, 0.95, 'coffee'],
  [INSIDE_CAR.x, INSIDE_CAR.z, 4.7, 1.95, 1.3, 'autoInside'],
  ...[[-16.6, -3.5], [-8.5, -3.5], [-3.5, -3.5], [4.6, -3.5], [4.6, -9.4], [-16.6, -10.6]].map(([x, z]) => [x, z, 0.5, 0.5, 1.5, 'plant']),
];
const SERVICE = [
  [LIFT.x - 1.62, LIFT.z, 0.34, 0.5, 3.4, 'liftPost'], [LIFT.x + 1.62, LIFT.z, 0.34, 0.5, 3.4, 'liftPost'],
  [16.5, -12.6, 0.85, 4.2, 0.95, 'workbench'], [13.2, -15.85, 3.4, 0.7, 2.1, 'toolshelf'],
  [6.4, -15.6, 0.8, 0.8, 1.05, 'tires'], [7.4, -15.6, 0.8, 0.8, 0.85, 'tires'], [11.5, -9, 0.7, 0.5, 0.95, 'toolcart'],
];
// Przedmioty na placu z kolizjami: [x, z, w, d, h, rodzaj]
const YARD = [
  ...[-9.3, -7.8, -4.2, -2.7].map((x) => [x, -0.9, 0.3, 0.3, 0.95, 'bollard']),
  ...[-16.4, -13.2, 1.2, 4.2].map((x) => [x, -1.8, 0.8, 0.8, 0.75, 'pot']),
  [-10.6, -1.7, 0.6, 0.6, 1.05, 'bin'],
  [17.35, 1.6, 1.0, 9.6, 0.55, 'planter'],
  [-4.6, -17.45, 26.4, 0.7, 1.15, 'hedge'], [13.3, -17.45, 8.8, 0.7, 1.15, 'hedge'],
  [16.4, 15.6, 2.3, 0.6, 7.6, 'pylon'],
  ...[-17.2, -15.7, -14.2].map((x) => [x, 16.6, 0.24, 0.24, 8, 'flag']),
  ...[[-17.4, 3.2], [17.35, 8.2], [-5.9, 16.9], [10.2, 16.9]].map(([x, z]) => [x, z, 0.26, 0.26, 5.6, 'lamp']),
  ...LOT_CARS.map((c) => [c.x, 13.75, 0.95, 0.14, 1.75, 'price']),
];

const SHELL = { inner: 0xeef1f3, floor: 0xd9dde0 };
export function buildSalon(map, block, { addBuilding, makeEnterable }) {
  const { t, bx, bz, size } = block, cx = bx + size / 2, cz = bz + size / 2, [fx, fz] = SALON_AT.face, side = fx !== 0;
  const at = (x, z) => ({ x: cx + fz * x + fx * z, z: cz - fx * x + fz * z }); // układ placu → świat
  const rect = (x, z, w, d) => ({ ...at(x, z), w: side ? d : w, d: side ? w : d });
  const dir = (x, z) => [fz * x + fx * z, -fx * x + fz * z], yaw = Math.atan2(fx, fz), y = t.plateau;
  const furn = (l) => l.map(([x, z, w, d, h, kind]) => ({ ...rect(x, z, w, d), h, kind, color: 0x2b2f35 }));
  const off = (B, lx, lz) => { const p = at(B.x + lx, B.z + lz), q = at(B.x, B.z); return (l) => (dir(...l)[0] ? p.z - q.z : p.x - q.x); };
  const hole = (B, s, k, w, o = {}) => ({ side: dir(...s), off: off(B, s[0] ? 0 : k, s[0] ? k : 0)(s), w, ...o }); // otwór w ścianie s (lokalnie), k – przesunięcie wzdłuż ściany

  const mk = (B, kind) => { const r = rect(B.x, B.z, B.w, B.d); return addBuilding(t, r.x, r.z, r.w, r.d, B.h, 0xe3e6e8, kind, { facing: [fx, fz], roof: 'flat', style: 'plaster', salon: true }); };
  const show = mk(SHOW, 'carDealer'), serv = mk(SERV, 'carService'), Y = { y0: 0.3, y1: 4.35 };
  const half = SHOW.w / 2;
  makeEnterable(show, {
    doors: [hole(SHOW, [0, 1], 0, 3.4)], ceil: SHOW.ceil, theme: 'carDealer', ...SHELL,
    windows: [...[-1, 1].map((s) => hole(SHOW, [0, 1], s * (1.95 + half - 0.4) / 2, half - 0.4 - 1.95, Y)), hole(SHOW, [-1, 0], 0, SHOW.d - 0.9, Y), hole(SHOW, [1, 0], 5.4, 2.4, Y)],
    furn: [...furn(ROOM), ...TURNTABLES.flatMap(([x, z]) => [[2.62, 1.1], [2.05, 1.85], [1.1, 2.62]].map(([a, b], i) => ({ ...rect(x, z, a * 2, b * 2), h: 2, color: 0x2a3038, kind: i ? 'podiumPart' : 'podium', noStand: true })))],
  });
  makeEnterable(serv, {
    doors: [hole(SERV, [0, 1], BAYS.open - SERV.x, BAYS.w, { h: BAYS.h }), hole(SERV, [0, 1], BAYS.closed - SERV.x, BAYS.w, { h: BAYS.h, closed: true, roller: true })],
    windows: [hole(SERV, [1, 0], 0, 7, { y0: 2.2, y1: 3.7 })], ceil: SERV.ceil, theme: 'carService', furn: furn(SERVICE), inner: 0xd5dade, floor: 0x9aa0a6,
  });
  const col = (x, z, w, d, h, o = {}) => { const r = rect(x, z, w, d); map.colliders.push({ minX: r.x - r.w / 2, maxX: r.x + r.w / 2, minZ: r.z - r.d / 2, maxZ: r.z + r.d / 2, y0: y, h: h + 0.18, id: -31, ...o }); }; // plac leży 0,18 m nad terenem
  for (const [x, z, w, d, h, kind] of YARD) col(x, z, w, d, h, { kind });
  // auta na placu: niższa bryła maski i bagażnika, wyższa kabina – da się na nie wskoczyć
  const tall = { p_van: 1.95, t_heist: 1.95, p_suv: 1.75, p_taran: 1.9, t_armored: 1.75 };
  for (const c of LOT_CARS) { const H = tall[c.vid.police] || 1.38; col(c.x, c.z, 1.9, 4.6, H > 1.5 ? 1.15 : 0.92, { kind: 'autoLot' }); col(c.x, c.z - 0.35, 1.6, H > 1.5 ? 3.7 : 2, H, { kind: 'autoLot' }); }
  { const r = rect(LIFT.x, LIFT.z, 1.8, 4.1); map.colliders.push({ minX: r.x - r.w / 2, maxX: r.x + r.w / 2, minZ: r.z - r.d / 2, maxZ: r.z + r.d / 2, y0: y + 0.2 + LIFT.up, h: 1.35, id: -31, kind: 'autoLift', floating: true, noStand: true }); }

  const place = (c) => ({ ...c, ...at(c.x, c.z), yaw: yaw + c.yaw });
  map.salon = { x: cx, z: cz, y, face: [fx, fz], yaw, buildingId: show.id, serviceId: serv.id, at,
    cars: LOT_CARS.map((c) => ({ ...place(c), board: at(c.x, 13.75) })), inside: place(INSIDE_CAR), lift: place(LIFT_CAR), yard: YARD,
    keep: [[12.6, 19.5, 3.6, 2.5], [-5.5, 19.5, 2.6, 2.5]].map(([x, z, w, d]) => { const r = rect(x, z, w * 2, d * 2); return [r.x, r.z, r.w / 2, r.d / 2]; }) }; // wjazd i dojście: bez latarni i ławek na chodniku
  const door = at(SHOW.x, SHOW.z + SHOW.d / 2 + 1.5);
  return map.cityShops.vehicles = {
    key: 'vehicles', kind: 'carDealer', name: 'Salon samochodowy', short: 'SALON SAMOCHODOWY', town: t.name, townId: t.id, buildingId: show.id, y,
    x: show.x, z: show.z, face: [fx, fz], npc: { ...at(...V.npc), yaw }, zone: at(V.counter[0], V.counter[1] + 1.35), door,
    displays: [['p_lancer', 't_shadow'], ['p_fiesta', 't_fiesta']].map(([police, thieves], i) => ({ ...at(...TURNTABLES[i]), vid: { police, thieves }, yaw: yaw + (i ? -0.6 : 0.6), turn: true })),
  };
}
