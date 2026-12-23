// v42: drabiny. Wystarczy w drabinę wejść: idąc na nią z dołu gracz się wspina, idąc od niej z góry – schodzi.
// Gracz trzyma się jej w stałym punkcie (x, z) i zmienia tylko wysokość: fizyka w physics.js (stepFoot),
// sprawdzanie na serwerze w server/systems/ladders.js. Nowa drabina = wpis w map.ladders (i podest w map.platforms).
// v55: szczeble do animacji wspinania: d – odległość od gracza, r0 / rs – pierwszy szczebel nad y0 i odstęp, rail – dokąd (nad y0) sięgają poręcze.
//   { id, name, x, z, fx, fz, y0, y1, foot, top, board? }  – f: kierunek od ściany do gracza, foot / top: gdzie się z niej schodzi
import { boardWorld, footPoint, topPoint, platY, clampPerch, LADDER_U, LADDER_V, LADDER_RAIL_V, PLAT_H } from './lysy.js';

export const CLIMB_SPEED = 2.2; // m/s
const HOLD = 0.45;              // m – odległość gracza od szczebli

export function buildLadders(map) {
  map.ladders = []; map.platforms = [];
  const add = (q) => map.ladders.push({ id: map.ladders.length, ...q });
  // billboardy (id drabiny = numer billboardu)
  for (const b of map.lysy.boards) add({ name: `na billboard (${b.town})`, ...boardWorld(b, LADDER_U, LADDER_V), fx: b.fx, fz: b.fz, y0: b.y, y1: platY(b), foot: footPoint(b), top: topPoint(b), board: b, d: LADDER_V - LADDER_RAIL_V, r0: 0.3, rs: 0.3, rail: PLAT_H + 1.1 });
  // kryjówki złodziei: schody pożarowe (ziemia → podest → dach) i wieżyczka; wygląd: basesExterior.js
  for (const b of map.thiefBases) {
    const P = b.plan, W = P.W / 2, F = b.y + P.F, top = F + P.H2, deck = F + 0.35, o = b.local(0, 0);
    const dir = (x, z) => { const q = b.local(x, z); return { fx: Math.round(q.x - o.x), fz: Math.round(q.z - o.z) }; };
    const flat = (x0, x1, z0, z1, y) => { const p = b.local(x0, z0), q = b.local(x1, z1); map.platforms.push({ minX: Math.min(p.x, q.x), maxX: Math.max(p.x, q.x), minZ: Math.min(p.z, q.z), maxZ: Math.max(p.z, q.z), y }); };
    const side = (x, v, y0, y1, footX, topX, name, r0, rail) => add({ d: HOLD, r0, rs: 0.32, rail: y1 - y0 + rail, name, ...b.pv(x, v), ...dir(1, 0), y0, y1, foot: b.pv(footX, v), top: b.pv(topX, v) });
    side(W + 1 + HOLD, 14.3, b.y, deck, W + 1.9, W + 0.7, 'na schody pożarowe', 0.32, 0);
    side(W + 0.22 + HOLD, 10.9, deck, top, W + 0.67, W - 0.9, 'na dach', 0.27, 0.95);
    flat(W, W + 1.15, P.back + 10.3, P.back + 14.9, deck);
    flat(P.up[0] + 0.5, W - 0.5, P.back + 0.5, P.back + P.D - 0.5, top);
    const t = b.yard.find((q) => q.kind === 'tower'), ty = b.y + t.h - TOWER_ROOF + 0.14, tz = t.lz + t.ld / 2 + 0.12 + HOLD;
    add({ d: HOLD, r0: 0.43, rs: 0.4, rail: ty - b.y, name: 'na wieżyczkę', ...b.local(t.lx, tz), ...dir(0, 1), y0: b.y, y1: ty, foot: b.local(t.lx, tz + 0.4), top: b.local(t.lx, t.lz + 0.8) });
    flat(t.lx - 1.2, t.lx + 1.2, t.lz - 1.2, t.lz + 1.2, ty);
  }
}
export const TOWER_ROOF = 2.2; // wieżyczka: od podestu do szczytu daszku

// Podest, na którym stoi (albo nad którym jest tuż) postać na wysokości yHint – albo null
export function platformHeight(map, x, z, yHint) {
  for (const q of map.platforms) if (yHint > q.y - 1.2 && yHint < q.y + 3 && x >= q.minX && x <= q.maxX && z >= q.minZ && z <= q.maxZ) return q.y;
  return null;
}

export const ladderYaw = (L) => Math.atan2(-L.fx, -L.fz); // przodem do szczebli
const rel = (L, x, z) => ({ n: (x - L.x) * L.fx + (z - L.z) * L.fz, u: Math.abs((x - L.x) * L.fz - (z - L.z) * L.fx) });

// Drabina, którą gracz ma tuż przed sobą (stoi u jej stóp albo do niej doskoczył) – albo null
export function ladderAt(map, x, z, y) {
  for (const L of map.ladders) {
    const q = rel(L, x, z);
    if (q.u < 0.7 && q.n > -0.6 && q.n < 0.35 && y >= L.y0 - 0.6 && y < L.y1 - 0.05) return L;
  }
  return null;
}
// Drabina, na której szczycie gracz stoi przy krawędzi (krok dalej = schodzenie) – albo null
export function ladderBelow(map, x, z, y) {
  for (const L of map.ladders) {
    const q = rel(L, x, z);
    if (q.u < 0.6 && q.n < 0.35 && q.n > rel(L, L.top.x, L.top.z).n + 0.3 && Math.abs(y - L.y1) < 0.3) return L;
  }
  return null;
}
// v55: drabina, której trzyma się postać w tym punkcie (do animacji innych graczy) – albo null
export const holdsLadder = (map, x, y, z) => map.ladders.find((L) => Math.abs(x - L.x) < 0.3 && Math.abs(z - L.z) < 0.3 && y > L.y0 + 0.03 && y < L.y1 - 0.01) || null;
// Stan po teleporcie serwera: na pomoście billboardu, na drabinie albo zwykłe stanie
export function attachAt(map, x, y, z) {
  for (const L of map.ladders) {
    if (Math.abs(x - L.x) > 8 || Math.abs(z - L.z) > 8) continue;
    if (Math.hypot(x - L.x, z - L.z) < 0.3 && y > L.y0 + 0.1 && y < L.y1) return { ladder: L, perch: null };
    if (L.board && Math.abs(y - L.board.y - PLAT_H) < 0.3) { const c = clampPerch(L.board, x, z); if (Math.hypot(c.x - x, c.z - z) < 0.3) return { ladder: null, perch: L.board }; }
  }
  return { ladder: null, perch: null };
}
