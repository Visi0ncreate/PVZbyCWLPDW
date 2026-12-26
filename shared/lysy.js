// v17: misja „Na kopaninach” – wspólna geometria billboardów (serwer, klient, fizyka).
// Billboard stoi na betonowym cokole. Przed tablicą (3 : 4, pionowo – jak plakaty ekip) jest pomost na wysokości PLAT_H,
// na który wchodzi się po drabinie przy prawym końcu pomostu.
// Układ lokalny billboardu: u = wzdłuż tablicy (w prawo, patrząc na plakat), v = od tablicy w stronę widza.
export const BOARD_W = 6.3;        // szerokość plakatu (m)
export const BOARD_H = 8.4;        // v82: proporcje obrazków z plakatami ekip (3 : 4; było A4)
export const SEE_R = 120;          // v82: z tylu metrów da się rozpoznać, czyj to plakat
export const BOARD_BOTTOM = 3.6;   // dolna krawędź plakatu nad ziemią
export const PLAT_H = 3.0;         // pomost nad ziemią
export const PLAT_U = 3.6;         // pomost: u od −PLAT_U do +PLAT_U
export const PLAT_V0 = 0.4, PLAT_V1 = 1.3; // pomost: v (od tablicy do barierki)
export const LADDER_U = 3.15;      // drabina: przy prawym końcu pomostu
export const LADDER_RAIL_V = 1.7;  // drabina stoi tuż przed cokołem
export const LADDER_V = 2.05;      // wspinający się gracz (przed szczeblami)
export const FOOT_V = 2.35;        // miejsce u stóp drabiny (przed cokołem)
export const TOP_V = 0.85;         // miejsce na pomoście po wejściu
export const PLINTH = { u: 3.9, v0: -0.8, v1: 1.6, h: 0.45 };

export function boardLocal(b, x, z) {
  const dx = x - b.x, dz = z - b.z;
  return { u: dx * b.tx + dz * b.tz, v: dx * b.fx + dz * b.fz };
}
export function boardWorld(b, u, v) {
  return { x: b.x + b.tx * u + b.fx * v, z: b.z + b.tz * u + b.fz * v };
}
export const footPoint = (b) => boardWorld(b, LADDER_U, FOOT_V);
export const topPoint = (b) => boardWorld(b, LADDER_U, TOP_V);
export const platY = (b) => b.y + PLAT_H;

const PR = 0.3; // margines (promień gracza przy barierce)
export function clampPerch(b, x, z) {
  const l = boardLocal(b, x, z);
  const u = Math.max(-PLAT_U + PR, Math.min(PLAT_U - PR, l.u));
  const v = Math.max(PLAT_V0 + 0.05, Math.min(PLAT_V1 - 0.05, l.v));
  return boardWorld(b, u, v);
}
