// v46: parking i punkt widokowy przy kraterze wulkanu. Plac misji z Arturem (map.volcano.park) zostaje bez zmian;
// na wschód od niego dochodzi parking na 8 aut i taras widokowy. Współrzędne względem środka placu misji
// (x – wschód, z – południe). Rozmieszczenie i kolizje są tu, wygląd w client/js/viewpoint.js.
export const VIEW_FLAT = { dx: 22, dz: -2, hw: 11, hd: 13 };             // dodatkowy płaski teren
export const BAYS = { x0: 16.2, x1: 21.4, z0: -13.4, w: 2.9, n: 8 };     // miejsca parkingowe (przodem do widoku)
export const TERRACE = { x0: 22, x1: 32.6, z0: -14.7, z1: 10.7 };        // taras (kostka)
export const DUMP = { R: 1.7, half: 3.9 };                               // betonowy próg zrzutu na krawędzi krateru
const T = TERRACE;
// [rodzaj, dx, dz, obrót, pół szer. X, pół szer. Z, wysokość kolizji]
export const VIEW_PROPS = [
  ['rail', T.x1, -2, Math.PI / 2, 0.12, 12.7, 1.15, 25.4], ['rail', 27.3, T.z0, 0, 5.3, 0.12, 1.15, 10.6], ['rail', 27.3, T.z1, 0, 5.3, 0.12, 1.15, 10.6],
  ['guard', 16.6, T.z0, 0, 5.2, 0.15, 0.8, 10.4], ['guard', 16.6, T.z1, 0, 5.2, 0.15, 0.8, 10.4],
  ['kiosk', 28.4, -11.8, 0, 2.0, 1.5, 3], ['shelter', 26.6, 7.2, 0, 0, 0, 0], ['table', 26.6, 7.2, 0, 1.0, 0.85, 0.8],
  ['bench', 29.6, -6.2, Math.PI / 2, 0.3, 0.95, 0.8], ['bench', 29.6, -1.2, Math.PI / 2, 0.3, 0.95, 0.8], ['bench', 29.6, 3.2, Math.PI / 2, 0.3, 0.95, 0.8],
  ['scope', 31.7, -3.7, Math.PI / 2, 0.25, 0.25, 1.5], ['scope', 31.7, 1.0, Math.PI / 2, 0.25, 0.25, 1.5],
  ['board', 24.2, -8.2, -Math.PI / 2, 0.15, 1.35, 2.3], ['flag', 24, -13.2, 0, 0.2, 0.2, 8], ['bin', 25.6, -9.8, 0, 0.3, 0.3, 1], ['bin', 29.6, 5.2, 0, 0.3, 0.3, 1],
  ['planter', 23.4, -3.6, 0, 0.55, 1.1, 0.7], ['planter', 23.4, 2.4, 0, 0.55, 1.1, 0.7],
  ['lamp', 22.7, -14.2, 0, 0.15, 0.15, 5], ['lamp', 22.7, 10.2, 0, 0.15, 0.15, 5], ['lamp', 31.9, -8.4, 0, 0.15, 0.15, 5],
  ...Array.from({ length: 11 }, (_, i) => ['bollard', 22, -12.2 + i * 2.1, 0, 0.12, 0.12, 0.9]), // auta nie wjadą na taras, pieszy przejdzie
];
for (const s of [-1, 1]) VIEW_PROPS.push(['roofPost', 26.6 + s * 1.9, 5.7, 0, 0.1, 0.1, 2.6], ['roofPost', 26.6 + s * 1.9, 8.7, 0, 0.1, 0.1, 2.6]);

// środek progu zrzutu i kierunek od krateru do placu
export function dumpSpot(V) { const dx = V.park.x - V.x, dz = V.park.z - V.z, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, d = V.r + DUMP.R; return { x: V.x + ux * d, z: V.z + uz * d, ux, uz, y: V.park.y }; }

export function viewpointFlat(map) { const P = map.volcano.park, F = VIEW_FLAT; map.flats.push({ x: P.x + F.dx, z: P.z + F.dz, hw: F.hw, hd: F.hd, y: P.y, paved: true, viewpoint: true }); }
export function buildViewpoint(map) {
  const P = map.volcano.park, D = dumpSpot(map.volcano);
  for (const [kind, dx, dz, , hw, hd, h] of VIEW_PROPS) if (h) map.colliders.push({ minX: P.x + dx - hw, maxX: P.x + dx + hw, minZ: P.z + dz - hd, maxZ: P.z + dz + hd, y0: P.y, h, id: -47, kind: 'viewpoint', prop: kind });
  // głazy na krawędzi krateru w miejscu zrzutu zastępuje betonowy próg (kolizje głazów zostają)
  for (const p of map.props) if (p.type === 'rimRock' && (p.x - D.x) * D.ux + (p.z - D.z) * D.uz > -4 && Math.abs(-(p.x - D.x) * D.uz + (p.z - D.z) * D.ux) < DUMP.half) p.dump = true;
}
