// Ramię kamery: jak daleko za postacią może stanąć kamera, żeby nie wejść w ścianę. Same obliczenia, bez DOM – da się je testować.
// Wcześniej długość ramienia zmieniała się w jednej klatce nawet o 4 m (słupek, róg budynku, framuga), co wyglądało jak mignięcie obrazu.
import { toBox } from '../../shared/geom.js';
export const NEAR_WALL = 0.8;          // z tylu metrów od narożnika kamera zaczyna się już przysuwać
const HARD = 0.25, POST = 0.7, IN = 14, OUT = 5; // zapas od ściany; cieńsze rzeczy (latarnia, znak) nie zatrzymują kamery; tempo przysuwania / oddalania na sekundę

// Odległość od o wzdłuż d (jednostkowy) do pudełka powiększonego o m; Infinity – nie trafia albo o już jest w środku.
export function rayBox(o, d, c, m) {
  if (c.o) { // v90: budynek obrócony – promień w jego układzie
    const q = c.o, [u, v] = toBox(q, o[0], o[2]);
    return rayBox([u, o[1], v], [d[0] * q.c - d[2] * q.s, d[1], d[0] * q.s + d[2] * q.c], { minX: -q.hw, maxX: q.hw, minZ: -q.hd, maxZ: q.hd, y0: c.y0, h: c.h }, m);
  }
  const mn = [c.minX - m, c.y0, c.minZ - m], mx = [c.maxX + m, c.y0 + c.h, c.maxZ + m];
  let t0 = 0, t1 = Infinity;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]) < 1e-6) { if (o[k] < mn[k] || o[k] > mx[k]) return Infinity; continue; }
    let a = (mn[k] - o[k]) / d[k], b = (mx[k] - o[k]) / d[k]; if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return Infinity;
  }
  return t0 > 0.05 ? t0 : Infinity;
}
export const blocksCamera = (c) => !(c.tree || c.furn || c.fence || (c.maxX - c.minX < POST && c.maxZ - c.minZ < POST));

// hard – najdalej, jak wolno; soft – dokąd kamera chce dojść (bliżej, gdy tuż obok promienia jest narożnik).
export function armLimits(boxes, o, d, len) {
  let hard = len, near = len;
  for (const c of boxes) if (blocksCamera(c)) { hard = Math.min(hard, rayBox(o, d, c, HARD)); near = Math.min(near, rayBox(o, d, c, NEAR_WALL)); }
  hard = Math.max(0.8, hard < len ? hard - 0.15 : len); near = Math.max(0.8, near < len ? near - 0.15 : len);
  return { hard, soft: near < hard ? (near + hard) / 2 : hard };
}
// cut – o ile ramię jest teraz skrócone (null po teleporcie). W ścianę nie wchodzi nigdy, a reszta zmian jest płynna.
export function stepCut(cut, len, { hard, soft }, dt) {
  const to = len - soft; if (cut == null) return to;
  return Math.max(len - hard, cut + (to - cut) * (1 - Math.exp(-(to > cut ? IN : OUT) * dt)));
}
// Kamera stoi nad prawym ramieniem: przy ścianie z prawej ramię się chowa, żeby punkt obrotu nie trafił w ścianę.
export function shoulderRoom(boxes, o, d, len) {
  let t = len; for (const c of boxes) if (blocksCamera(c)) t = Math.min(t, rayBox(o, d, c, HARD) - 0.05);
  return Math.max(0, t);
}
// Cienie: środek mapy cieni przesuwa się tylko o całe jej piksele (w układzie słońca), więc krawędzie cieni nie drgają,
// gdy kamera jedzie, obraca się albo opada przy przewrocie. d – kierunek do słońca, size – bok piksela w metrach.
export function snapToTexels(p, d, size) {
  const l = Math.hypot(d.x, d.z) || 1, X = [d.z / l, 0, -d.x / l], Y = [d.y * X[2], d.z * X[0] - d.x * X[2], -d.y * X[0]];
  for (const A of [X, Y]) { const a = p.x * A[0] + p.y * A[1] + p.z * A[2], q = Math.round(a / size) * size - a; p.x += A[0] * q; p.y += A[1] * q; p.z += A[2] * q; }
  return p;
}
