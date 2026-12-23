// v50: fale na morzu i rzekach. Ta sama funkcja liczy wysokość tafli w shaderze wody (client/js/water.js), pod łódką
// (fizyka kierowcy), pod pływakami i w hitboxach na serwerze – t to czas rundy w sekundach, wspólny dla wszystkich.
import { terrainAt } from './map.js';

// [kierunek (rad), długość fali (m), amplituda (m)]; długie – rozkołys na otwartym morzu, krótkie – także na rzekach
const L = [[0.62, 48, 0.46], [1.35, 29, 0.24]], S = [[0.2, 16.5, 0.115], [2.05, 10.5, 0.065]];
const comp = ([a, len, amp], long) => { const k = 2 * Math.PI / len; return { kx: Math.sin(a) * k, kz: Math.cos(a) * k, w: Math.sqrt(9.81 * k), amp, len, long }; };
export const WAVES = [...L.map((q) => comp(q, true)), ...S.map((q) => comp(q, false))];
export const MAX_WAVE = WAVES.reduce((s, q) => s + q.amp, 0);
export const WAVE_CELL = 16; // m – siatka mocy fal

const ramp = (x, a, b) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const cache = new WeakMap();
// Moc fal na siatce: [rozkołys, krótkie fale] 0..1. Zanika przy brzegu, w rzekach zostają same krótkie fale.
export function waveGrid(map) {
  const key = map.root || map; if (cache.has(key)) return cache.get(key);
  const n = Math.ceil(map.half * 2 / WAVE_CELL) + 1, g = new Float32Array(n * n * 2), sea = new Uint8Array(n * n), at = (i) => i * WAVE_CELL - map.half;
  const depth = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) depth[j * n + i] = -terrainAt(map, Math.min(at(i), map.half - 0.1), Math.min(at(j), map.half - 0.1));
  const inRiver = (x, z) => (map.rivers || []).some((r) => r.pts.some((p, i) => { const q = r.pts[i + 1]; if (!q) return false; const vx = q[0] - p[0], vz = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * vx + (z - p[1]) * vz) / (vx * vx + vz * vz || 1))); return Math.hypot(x - p[0] - vx * t, z - p[1] - vz * t) < r.w / 2 + 14; }));
  // morze = woda połączona z krawędzią mapy bez wchodzenia w koryta rzek
  const st = []; const push = (i, j) => { const k = j * n + i; if (i < 0 || j < 0 || i >= n || j >= n || sea[k] || depth[k] < 1 || inRiver(at(i), at(j))) return; sea[k] = 1; st.push(k); };
  for (let i = 0; i < n; i++) { push(i, 0); push(i, n - 1); push(0, i); push(n - 1, i); }
  while (st.length) { const k = st.pop(), i = k % n, j = (k - i) / n; push(i + 1, j); push(i - 1, j); push(i, j + 1); push(i, j - 1); }
  for (let k = 0; k < n * n; k++) { const d = depth[k]; g[k * 2] = sea[k] * ramp(d, 1.5, 9); g[k * 2 + 1] = sea[k] ? ramp(d, 0.4, 4) : 0.75 * ramp(d, 0.3, 2.2); }
  const out = new Float32Array(g.length); // rozmycie: ujście rzeki i brzeg bez skoku
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) {
    let s = 0, w = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const x = Math.max(0, Math.min(n - 1, i + a)), y = Math.max(0, Math.min(n - 1, j + b)), q = a || b ? 1 : 3; s += g[(y * n + x) * 2 + c] * q; w += q; }
    out[(j * n + i) * 2 + c] = s / w;
  }
  const G = { n, data: out }; cache.set(key, G); return G;
}
// Moc fal w punkcie (dwuliniowo, jak tekstura w shaderze); poza mapą pełne morze.
export function waveAmp(map, x, z) {
  const { n, data } = waveGrid(map), u = Math.max(0, Math.min(n - 1.001, (x + map.half) / WAVE_CELL)), v = Math.max(0, Math.min(n - 1.001, (z + map.half) / WAVE_CELL));
  const i = u | 0, j = v | 0, a = u - i, b = v - j, k = (j * n + i) * 2, f = (c) => (data[k + c] * (1 - a) + data[k + 2 + c] * a) * (1 - b) + (data[k + n * 2 + c] * (1 - a) + data[k + n * 2 + 2 + c] * a) * b;
  return [f(0), f(1)];
}
// Wysokość tafli nad WATER_LEVEL (m).
export function waveHeight(map, x, z, t) {
  const [l, s] = waveAmp(map, x, z); let h = 0;
  for (const q of WAVES) h += q.amp * (q.long ? l : s) * Math.sin(q.kx * x + q.kz * z - q.w * t);
  return h;
}
// Jak układa się na fali kadłub: wysokość, przegłębienie (dodatnie = dziób w dół, jak pitch pojazdu) i przechył.
export function hullOnWave(map, x, z, yaw, t, len = 2.6, wid = 1.1) {
  const s = Math.sin(yaw), c = Math.cos(yaw), h = (f, l) => waveHeight(map, x + s * f + c * l, z + c * f - s * l, t); // l > 0 – lewa burta (+X modelu)
  const bow = h(len, 0), stern = h(-len, 0), left = h(0, wid), right = h(0, -wid);
  return { y: (bow + stern + left + right) / 4, pitch: -Math.atan2(bow - stern, 2 * len), roll: Math.atan2(left - right, 2 * wid) * 0.7, slopeF: (bow - stern) / (2 * len), slopeR: (right - left) / (2 * wid) };
}
