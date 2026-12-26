// v40: plany baz – komenda i kryjówki złodziei jako JEDEN budynek (garaż w środku), parter + piętro, pokoje.
// Układ lokalny: x w prawo (patrząc od bramy), v od tylnej ściany (0) do frontu (D); brama bazy jest po stronie frontu.
// map.js obraca plan i robi z niego ściany, kolizje i schody, a klient (basesExterior.js, baseRooms.js) wygląd.
//   rooms: [x0, x1, v0, v1]            – pokoje (nazwa → prostokąt)
//   parts: { a: [x, v], b: [x, v], gaps: [[środek, szer.]], kind, h } – ściany działowe
//   furn:  [rodzaj, x, v, szer., głęb., wys., solid = true]
//   win:   [strona 'F' front | 'B' tył | 'L' lewa | 'R' prawa, środek, szer., y0, y1] – prawdziwe okna
export const YARD = { half: [32, 27], gateHalf: 9 };
export const GARAGE_R = 6;      // m – tak blisko kręgu garażu działa [E]; nie sięga drzwi bazy (v42: było 13)
export const RAIL_H = 1.1;      // balustrady schodów i tarasu
export const FLOOR_LIFT = 0.2;  // podłogi wnętrz są 20 cm nad poziomem, po którym liczy się ruch

const police = {
  W: 44, D: 18, back: -25, F: 4.4, H2: 4,
  up: [-9, 22], // piętro (reszta dachu parteru – nad garażem – to taras)
  door: { x: 0, w: 3.2 },
  gates: [{ x: -18.7, w: 5 }, { x: -12.3, w: 5 }], gateH: 3.4,
  stairs: { x0: -2.4, x1: 5.4, v0: 0.35, v1: 2.55 }, // wchodzi się od x0 do x1
  spawn: [0, 13.6], spots: [[-6, 12.4], [-3, 12.4], [0, 12.4], [3, 12.4], [6, 12.4], [-6, 14.8], [-3, 14.8], [3, 14.8], [6, 14.8], [0, 14.6]],
  npc: [-15.5, 1.7], jail: [15.5, 2.65, 12.4, 4.3], jailDoor: [15.5, 6.9],
  garageZone: [-15.5, 21.6],
  rooms: { armory: [-22, -9, 0, 7], garage: [-22, -9, 7, 18], lobby: [-9, 9, 8.5, 18], stairs: [-9, 9, 0, 8.5], jail: [9, 22, 0, 5], cells: [9, 22, 5, 9], dispatch: [9, 15, 9, 18], interro: [15, 22, 9, 18] },
  parts: [
    { a: [-9, 0], b: [-9, 18], gaps: [[5, 1.8], [11, 1.8]] }, { a: [-22, 7], b: [-9, 7] },
    { a: [-9, 8.5], b: [9, 8.5], gaps: [[-5.8, 3], [5.8, 3]] },
    { a: [9, 0], b: [9, 18], gaps: [[7, 1.8], [12, 1.8]] }, { a: [9.18, 5], b: [21.65, 5], kind: 'bars', h: 3.2 },
    { a: [9, 9], b: [22, 9], gaps: [[18.6, 1.6]] }, { a: [15, 9], b: [15, 18] },
  ],
  furn: [
    ['gunrack', -15.5, 0.62, 10, 0.5, 2.4], ['counter', -15.5, 3.3, 8, 0.9, 1.1], ['locker', -21.25, 5, 0.6, 2.8, 2], ['ammo', -11, 0.95, 1.4, 1, 1.1],
    ['car', -18.7, 12.6, 2.1, 4.7, 1.4], ['rack', -15.5, 7.6, 7, 0.6, 2.3], ['workbench', -9.65, 15, 0.8, 3.2, 0.95], ['tires', -21, 8, 0.8, 0.8, 1.1], ['moto', -12.6, 13, 0.9, 2.2, 1.1],
    ['reception', 0, 10.1, 5.4, 1, 1.1], ['bench', -8.35, 15, 0.7, 3, 0.5], ['plantBox', 8.35, 16.8, 0.8, 0.8, 1], ['plantBox', -8.35, 17.1, 0.8, 0.8, 1], ['infostand', 8.45, 15, 0.5, 1.4, 1.9],
    ['trophy', 0, 7.95, 4.4, 0.5, 2.2], ['vending', 7.4, 0.95, 1.6, 1.1, 2], ['bench', -8.35, 1.9, 0.7, 2.4, 0.5],
    ['bunk', 11, 0.95, 2.1, 0.95, 0.5, false], ['bunk', 20, 0.95, 2.1, 0.95, 0.5, false], ['cellToilet', 15.5, 0.75, 2, 0.6, 0.5, false],
    ['guardDesk', 20.6, 8.1, 1.8, 0.9, 0.8],
    ['radioDesk', 12, 16.6, 4.4, 1, 0.8], ['fileCab', 14.45, 12.4, 0.6, 2.4, 1.4],
    ['interTable', 18.5, 13.6, 2, 1.1, 0.78], ['fileCab', 21.35, 16.4, 0.6, 1.8, 1.4],
  ],
  win: [['F', -6, 3, 0.7, 3], ['F', 6, 3, 0.7, 3], ['F', 12, 3.4, 1, 2.9], ['F', 18.5, 3.4, 1.7, 2.9], ['L', 12.5, 6, 2, 3.1], ['L', 3.5, 2.4, 2, 3], ['R', 13.5, 3.4, 1.7, 2.9], ['B', -7, 2, 1.2, 2.9]],
  upRooms: { uhall: [-9, 9, 0, 8], chief: [-9, 0, 8, 18], monitor: [0, 9, 8, 18], detect: [9, 22, 0, 8], brief: [9, 22, 8, 18] },
  upParts: [
    { a: [-9, 8], b: [22, 8], gaps: [[-5, 1.6], [6.4, 1.6], [12, 1.8]] }, { a: [0, 8], b: [0, 18] }, { a: [9, 0], b: [9, 18], gaps: [[5.4, 1.8], [12.5, 1.6]] },
    { a: [-2.4, 2.7], b: [5.4, 2.7], kind: 'rail' }, { a: [-2.4, 0.35], b: [-2.4, 2.7], kind: 'rail' },
  ],
  upFurn: [
    ['coffee', -5.6, 0.75, 4.4, 0.7, 1], ['sofa', -1.4, 7.25, 3.2, 1, 0.8], ['plantBox', 8.35, 7.2, 0.8, 0.8, 1], ['table', -7.2, 3.2, 1.2, 1.2, 0.75],
    ['chiefDesk', -4.5, 14.8, 3, 1.3, 0.8], ['books', -8.4, 11.6, 0.5, 4.4, 2.3], ['sofa', -0.75, 11.4, 1, 2.6, 0.8], ['plantBox', -8.3, 17.2, 0.8, 0.8, 1],
    ['monDesk', 4.5, 14.8, 6, 1, 0.8], ['servers', 1, 9.1, 1.4, 0.9, 2.2],
    ['desk', 13, 2.6, 2.4, 1.2, 0.8], ['desk', 17.5, 2.6, 2.4, 1.2, 0.8], ['desk', 17.5, 6, 2.4, 1.2, 0.8], ['fileCab', 21.35, 4, 0.6, 3.6, 1.4],
    ['lectern', 20.6, 9.4, 0.8, 0.8, 1.15],
    ...[11.8, 13.2, 14.6].flatMap((v) => [13.8, 15.3, 16.8, 18.3, 19.8].map((x) => ['chair', x, v, 0.55, 0.55, 0.9])),
  ],
  upWin: [['F', -4.5, 6, 0.8, 2.9], ['F', 4.5, 6, 0.8, 2.9], ['F', 12, 3.6, 0.8, 2.9], ['F', 18.5, 3.6, 0.8, 2.9], ['B', 1.5, 6, 1.2, 2.9], ['B', 13, 3.4, 1.2, 2.9], ['B', 18, 3.4, 1.2, 2.9], ['R', 4, 4, 0.9, 2.9], ['R', 13, 5, 0.9, 2.9], ['L', 13, 4, 0.9, 2.9]],
  terraceDoor: [5, 2.2],
  yard: [['booth', 13.4, 21.6, 3, 3, 3], ['planter', -4.6, -5.6, 3.4, 1.1, 0.8], ['planter', 4.6, -5.6, 3.4, 1.1, 0.8], ['flagpole', 9, -4.4, 0.3, 0.3, 10], ['flagpole', 11, -4.4, 0.3, 0.3, 10], ['flagpole', 13, -4.4, 0.3, 0.3, 10],
    ['monument', 17, -2.6, 2.6, 2.6, 1.6], ['dumpster', 29.6, -9, 1.6, 3.4, 1.5], ['generator', 26, -22, 3.4, 2, 1.9], ['yardBench', 9.9, 1.4, 2.4, 0.7, 0.5], ['yardBench', 13.8, 1.4, 2.4, 0.7, 0.5],
    ['barrier', 10.6, 24.6, 0.6, 0.6, 1.1], ['lampPost', -31, 5, 0.3, 0.3, 6], ['lampPost', 31, 20, 0.3, 0.3, 6], ['lampPost', -31, 22, 0.3, 0.3, 6], ['lampPost', 12, 5, 0.3, 0.3, 6]],
};

const thieves = {
  W: 36, D: 17, back: -24, F: 4.2, H2: 3.8,
  up: [-6, 18],
  door: { x: 1, w: 3.2 },
  gates: [{ x: -12, w: 5.6 }], gateH: 3.4,
  stairs: { x0: -1.5, x1: 5.5, v0: 0.35, v1: 2.35 },
  spawn: [1, 12.4], spots: [[-3.8, 10.2], [-0.8, 10.2], [2.2, 10.2], [5.2, 10.2], [-3.8, 12.4], [-0.8, 12.4], [2.2, 12.4], [5.2, 12.4], [-3.4, 14.4], [5.2, 14.4]],
  npc: [-12, 1.65],
  safe: { b: [13, 1.5, 3, 2.2], zone: [13, 4.9] },
  garageZone: [-12, 20.6],
  rooms: { store: [-18, -6, 0, 6.5], garage: [-18, -6, 6.5, 17], hall: [-6, 8, 7.5, 17], stairs: [-6, 8, 0, 7.5], vault: [8, 18, 0, 7.5], kitchen: [8, 18, 7.5, 17] },
  parts: [
    { a: [-6, 0], b: [-6, 17], gaps: [[4.6, 1.8], [11.4, 1.8]] }, { a: [-18, 6.5], b: [-6, 6.5] }, { a: [-6, 7.5], b: [8, 7.5], gaps: [[1, 4.6]] },
    { a: [8, 0], b: [8, 17], gaps: [[5, 1.8], [12, 2.4]] }, { a: [8, 7.5], b: [18, 7.5] },
  ],
  furn: [
    ['gunrack', -12, 0.62, 8, 0.45, 2.4], ['counter', -12, 3.1, 6, 0.9, 1.1], ['rack', -17.3, 3.4, 0.6, 4.4, 2.2], ['crate', -7.2, 1, 1.4, 1.2, 1.2],
    ['car', -12, 11.6, 2.1, 4.7, 1.4], ['workbench', -17.3, 11.5, 0.8, 4.4, 0.95], ['tires', -17, 7.4, 0.8, 0.8, 1.1], ['toolCart', -7.2, 14.6, 0.8, 1.2, 1], ['barrel', -7, 7.4, 1.2, 0.7, 0.9],
    ['crate', -5, 16, 1.4, 1.2, 1.3], ['bench', 7.4, 15.4, 0.7, 2.2, 0.5], ['lootPile', -5.1, 8.4, 1.2, 1.2, 1],
    ['crate', 6.8, 1.1, 1.6, 1.3, 1.5], ['locker', -5.35, 1.8, 0.6, 2.4, 2],
    ['vault', 13, 1.5, 3, 2.2, 2.2], ['moneyTable', 17, 5.2, 1.1, 3, 0.85], ['deposit', 9.4, 0.75, 1.8, 0.7, 2.2], ['goldPile', 16.6, 1, 1.4, 1, 0.8],
    ['bar', 13.4, 10.2, 5, 0.9, 1.1], ['kitchenRow', 13, 7.98, 6, 0.65, 0.95], ['fridge', 17.3, 8.3, 0.9, 0.9, 2], ['diner', 12.4, 14.6, 2.2, 1.2, 0.78], ['arcade', 17.3, 13.4, 0.9, 0.9, 1.8], ['arcade', 17.3, 15, 0.9, 0.9, 1.8],
  ],
  win: [['F', -3.4, 2.6, 0.9, 3], ['F', 5.4, 2.6, 0.9, 3], ['F', 13, 5.4, 0.9, 3], ['L', 12, 5, 2, 3.2], ['L', 3.4, 2, 2.1, 3], ['R', 12.4, 4.4, 1, 3], ['B', -4.6, 1.6, 1.4, 2.9]],
  upRooms: { uhall: [-6, 8, 0, 6.5], salon: [-6, 8, 6.5, 17], plan: [8, 18, 0, 7], bunks: [8, 18, 7, 17] },
  upParts: [
    { a: [-6, 6.5], b: [8, 6.5], gaps: [[1, 4.6]] }, { a: [8, 0], b: [8, 17], gaps: [[4.6, 1.8], [12, 1.8]] }, { a: [8, 7], b: [18, 7] },
    { a: [-1.5, 2.5], b: [5.5, 2.5], kind: 'rail' }, { a: [-1.5, 0.35], b: [-1.5, 2.5], kind: 'rail' },
  ],
  upFurn: [
    ['locker', -4.4, 0.7, 2.4, 0.6, 2], ['crate', 7.2, 0.9, 1.1, 1, 1],
    ['sofa', -3.4, 15.7, 3.6, 1.2, 0.8], ['sofa', -5.3, 12.4, 1.1, 2.6, 0.8], ['table', -2.8, 12.6, 1.7, 1.4, 0.5], ['pool', 4.6, 13.4, 1.6, 2.9, 0.85], ['speakers', 7.3, 16.2, 0.9, 0.9, 1.7], ['bookcase', 5.6, 6.95, 2.6, 0.5, 2],
    ['planTable', 13.4, 3.6, 3.4, 1.7, 0.85], ['pcDesk', 16.8, 1.1, 2, 0.9, 0.8], ['fileCab', 17.3, 5.4, 0.6, 1.8, 1.4],
    ['bunkbed', 17, 9.2, 1.1, 2.2, 1.9], ['bunkbed', 17, 12.4, 1.1, 2.2, 1.9], ['bunkbed', 17, 15.5, 1.1, 2.2, 1.9], ['locker', 11, 7.55, 3, 0.6, 2], ['punchbag', 10.4, 14.8, 0.6, 0.6, 2],
  ],
  upWin: [['F', -3, 4.4, 0.8, 2.8], ['F', 4.6, 4.4, 0.8, 2.8], ['F', 13, 6, 0.8, 2.8], ['B', -4, 2, 1.2, 2.8], ['B', 2, 5, 1.2, 2.8], ['B', 13, 5, 1.6, 2.8], ['R', 3.5, 3.4, 0.9, 2.8], ['R', 12.4, 4.4, 0.9, 2.8], ['L', 12, 5, 0.9, 2.8]],
  terraceDoor: [4.2, 2.2],
  yard: [['container', 27, -6, 2.6, 6.2, 2.7], ['container', 24, -18, 6.2, 2.6, 2.7], ['tower', 27.6, 22.4, 3, 3, 6.5], ['wreck', -27.5, 1.5, 2.1, 4.6, 1.2], ['fireBarrel', 12.4, 4, 0.8, 0.8, 1.1], ['yardSofa', 12.4, 6.4, 2.4, 1, 0.8],
    ['tireStack', -29.6, -3, 1.6, 1.6, 1.4], ['pallets', -26.6, -8.6, 2.6, 1.4, 1.5], ['pallets', 11.5, 23.4, 2, 1.4, 1.2], ['sandbags', 13.6, 20.6, 4, 1, 1.1], ['dumpster', 15, -5, 3.2, 1.5, 1.5], ['generator', -26, -20, 3.4, 2, 1.9],
    ['lampPost', -31, 6, 0.3, 0.3, 6], ['lampPost', 31, 12, 0.3, 0.3, 6], ['lampPost', -31, 22, 0.3, 0.3, 6]],
};

export const PLANS = { police, thieves };
export const PADS = [[-27.9, 15.5], [-21.9, 15.5], [-15.9, 15.5], [-9.9, 15.5]]; // v91: ostatnie miejsce nie wchodzi już na drogę
// v91: jezdnia na placu bazy jako jeden kształt (droga od bramy, dojazd do garażu, parking) z zaokrąglonymi narożnikami.
// Zwraca łamaną w układzie bazy, od prawej krawędzi drogi w bramie, wokół placu, do lewej krawędzi; ROAD_CUT – tu zaczyna się droga za bramą.
export const ROAD_CUT = 26.6;
export function yardRoad(P) {
  const gx = P.gates.map((q) => q.x), g0 = Math.min(...gx) - 3.4, g1 = Math.max(...gx) + 3.4, zF = P.back + P.D, top = 11.6, front = 24.4;
  const V = [[6, ROAD_CUT], [6, 1, 5], [-6, 1, 5], [-6, top, (-6 - g1) / 2], [g1, top, (-6 - g1) / 2], [g1, zF], [g0, zF], [g0, top, 4], [-31.2, top, 1.8], [-31.2, front, 4], [-6, front, 2.2], [-6, ROAD_CUT]];
  const out = [];
  V.forEach(([x, z, r], i) => {
    if (!r) { out.push([x, z]); return; }
    const t = (q) => { const L = Math.hypot(q[0] - x, q[1] - z); return [(q[0] - x) / L, (q[1] - z) / L]; }, [ux, uz] = t(V[i - 1]), [vx, vz] = t(V[i + 1]);
    for (let k = 0; k <= 8; k++) { const a = Math.PI / 2 * k / 8, s = r * (1 - Math.sin(a)), q = r * (1 - Math.cos(a)); out.push([x + ux * s + vx * q, z + uz * s + vz * q]); } // ćwiartka koła
  });
  return out.filter((p, i) => !i || Math.hypot(p[0] - out[i - 1][0], p[1] - out[i - 1][1]) > 0.01);
}
export const HELIPAD = [22, 8.5];

// Miejsce startu / odrodzenia nr i w bazie (wolne od mebli, rozrzucone po holu).
export function spawnSpot(b, i) { return b.spots[((Math.floor(i) % b.spots.length) + b.spots.length) % b.spots.length]; }

// Wysokość podłogi w budynku bazy dla postaci na wysokości yHint albo null (parter / na zewnątrz).
export function storeyHeight(q, x, z, yHint) {
  const S = q.stairs;
  if (x >= S.minX && x <= S.maxX && z >= S.minZ && z <= S.maxZ && yHint < q.top) {
    const t = ((S.alongX ? x : z) - S.a) / (S.b - S.a);
    return q.y0 + (q.y - q.y0) * Math.min(1, Math.max(0, t));
  }
  if (yHint < q.y - 1.2 || yHint >= q.top) return null;
  if (x >= q.minX && x <= q.maxX && z >= q.minZ && z <= q.maxZ) return q.y;
  const T = q.terrace;
  return x >= T.minX && x <= T.maxX && z >= T.minZ && z <= T.maxZ ? q.y + FLOOR_LIFT : null;
}
// Czy ruch a → b mógł prowadzić po schodach bazy (serwer przyjmuje wtedy piętro podane przez klienta).
export function nearStairs(map, x, z, m = 9) {
  return map.storeys.some(({ stairs: S }) => x > S.minX - m && x < S.maxX + m && z > S.minZ - m && z < S.maxZ + m);
}
