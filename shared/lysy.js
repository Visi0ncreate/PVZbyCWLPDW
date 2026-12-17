// v17: misja „Na kopaninach” – wspólna geometria billboardów (serwer, klient, fizyka).
// Billboard stoi na betonowym cokole. Przed tablicą (format A4, pionowo) jest pomost na wysokości PLAT_H,
// na który wchodzi się po drabinie przy prawym końcu pomostu.
// Układ lokalny billboardu: u = wzdłuż tablicy (w prawo, patrząc na plakat), v = od tablicy w stronę widza.
export const BOARD_W = 6.2;        // szerokość plakatu (m)
export const BOARD_H = 8.77;       // wysokość: proporcje A4 (1 : 1,414)
export const BOARD_BOTTOM = 3.6;   // dolna krawędź plakatu nad ziemią
export const PLAT_H = 3.0;         // pomost nad ziemią
export const PLAT_U = 3.6;         // pomost: u od −PLAT_U do +PLAT_U
export const PLAT_V0 = 0.4, PLAT_V1 = 1.3; // pomost: v (od tablicy do barierki)
export const LADDER_U = 3.15;      // drabina: przy prawym końcu pomostu
export const LADDER_RAIL_V = 1.7;  // drabina stoi tuż przed cokołem
export const LADDER_V = 2.05;      // wspinający się gracz (przed szczeblami)
export const FOOT_V = 2.35;        // miejsce u stóp drabiny (przed cokołem)
export const TOP_V = 0.85;         // miejsce na pomoście po wejściu
export const CLIMB_SEC = 1.6;      // wejście / zejście po drabinie
export const FOOT_R = 1.8;         // jak blisko stóp drabiny trzeba stać, żeby wejść
export const LADDER_ZONE = 2.3;    // na pomoście: u > tyle = przy drabinie (zejście), mniej = przy plakacie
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
export function nearLadder(b, x, z) { return boardLocal(b, x, z).u > LADDER_ZONE; }

// Pozycja na drabinie w trakcie wchodzenia (k: 0 = dół, 1 = góra)
export function ladderPos(b, k) {
  const f = footPoint(b), t = topPoint(b);
  const lw = { x: b.x + b.tx * LADDER_U + b.fx * LADDER_V, z: b.z + b.tz * LADDER_U + b.fz * LADDER_V }; // przed szczeblami
  const e = Math.min(1, Math.max(0, k));
  if (e < 0.15) { const q = e / 0.15; return { x: f.x + (lw.x - f.x) * q, z: f.z + (lw.z - f.z) * q, y: b.y }; }
  if (e < 0.85) { const q = (e - 0.15) / 0.7; return { x: lw.x, z: lw.z, y: b.y + q * (platY(b) - b.y) }; }
  const q = (e - 0.85) / 0.15; return { x: lw.x + (t.x - lw.x) * q, z: lw.z + (t.z - lw.z) * q, y: platY(b) };
}

