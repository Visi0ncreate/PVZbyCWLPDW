// v45: otoczenie latarni morskiej: co gdzie stoi (przesunięcie od środka latarni). Wolne zostają dojazd od zachodu
// z punktem dostawy misji i przejście na północ do pomostu. Wygląd: client/js/lightyard.js.
// [rodzaj, dx, dz, obrót, pół szer., pół głęb., wysokość kolizji] – obroty co 90°, bo kolizje są prostokątami w osiach mapy
export const LIGHT_YARD = [
  ['anchor', 8.5, 11, 0, 1.3, 1.3, 1.6], ['rowboat', 15, 4, 0, 1.1, 2.5, 1.0], ['nets', 12.2, -4.5, 0, 1.5, 0.9, 1.3], ['barrels', 9.2, -7.5, 0, 0.95, 0.9, 1.1],
  ['buoys', 16.8, -3.6, 0, 1.1, 0.9, 1.4], ['picnic', 2.5, 17, 0, 1.1, 0.95, 0.8], ['flag', 6, 6.2, 0, 0.2, 0.2, 9], ['board', -4.5, 14.6, 0, 1.0, 0.12, 2.1],
  ['bench', 19.6, 9, Math.PI / 2, 0.35, 0.95, 0.8], ['bench', 19.6, 13, Math.PI / 2, 0.35, 0.95, 0.8], ['scope', 20.4, 11, Math.PI / 2, 0.3, 0.3, 1.4],
  ['flowers', 3.6, 8.6, 0, 0, 0, 0], ['flowers', -3.6, 6.4, 0, 0, 0, 0], ['lantern', 11.5, 16.5, 0, 0.15, 0.15, 3.4], ['lantern', 17.5, 0.4, 0, 0.15, 0.15, 3.4],
  ['rocks', 18.5, 17.5, 0, 1.2, 1.1, 1.0], ['rocks', 14.5, -14, 0.4, 1.2, 1.1, 1.0],
];
// ścieżki z płyt: od drogi obok domku do ławek nad morzem i odnoga do drzwi latarni
export const LIGHT_PATHS = [[[-18, 12.2], [-7, 12], [0, 10.8], [6, 14], [12, 14], [18, 11.5]], [[0, 10.8], [0, 4.6]]];
export function buildLightYard(map, light) {
  for (const [kind, dx, dz, rot, hw, hd, h] of LIGHT_YARD) {
    const x = light.x + dx, z = light.z + dz;
    map.props.push({ type: 'lightYard', kind, x, z, y: light.y, rot });
    if (h) map.colliders.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd, y0: light.y, h, id: -46, kind: 'lightYard' });
  }
}
