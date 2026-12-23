// v51: kadr dużej mapy – środek (metry świata) i skala (piksele CSS na metr). Same obliczenia, bez DOM, więc da się je testować.
export const MAX_ZOOM = 6;                 // px na metr przy największym przybliżeniu
export const ZOOM_STEP = 1.3;

const clamp = (v, a, b) => (a > b ? (a + b) / 2 : Math.max(a, Math.min(b, v)));

export class MapView {
  constructor(bounds, w = 100, h = 100) { this.b = bounds; this.resize(w, h); this.reset(); }

  // Skala, przy której widać całą wyspę z marginesem na podpisy.
  get fit() { return Math.min(this.w / (this.b.x1 - this.b.x0 + 120), this.h / (this.b.z1 - this.b.z0 + 120)); }
  get zoom() { return this.s / this.fit; }
  reset() { this.x = (this.b.x0 + this.b.x1) / 2; this.z = (this.b.z0 + this.b.z1) / 2; this.s = this.fit; }
  resize(w, h) { const full = this.s == null || this.s <= this.fit * 1.001; this.w = w; this.h = h; if (full) this.reset(); else this.limit(); }

  // Skala w dozwolonym zakresie, a środek tak, żeby nie wyjechać poza wyspę.
  limit() {
    this.s = clamp(this.s, this.fit, Math.max(this.fit, MAX_ZOOM));
    const mx = this.w / 2 / this.s - 60, mz = this.h / 2 / this.s - 60;
    this.x = clamp(this.x, this.b.x0 + mx, this.b.x1 - mx); this.z = clamp(this.z, this.b.z0 + mz, this.b.z1 - mz);
  }
  pan(dx, dy) { this.x -= dx / this.s; this.z -= dy / this.s; this.limit(); }
  toWorld(px, py) { return [this.x + (px - this.w / 2) / this.s, this.z + (py - this.h / 2) / this.s]; }
  toScreen(x, z) { return [(x - this.x) * this.s + this.w / 2, (z - this.z) * this.s + this.h / 2]; }
  // Przybliżenie, przy którym punkt pod kursorem zostaje w miejscu.
  zoomAt(k, px = this.w / 2, py = this.h / 2) {
    const [wx, wz] = this.toWorld(px, py);
    this.s = clamp(this.s * k, this.fit, Math.max(this.fit, MAX_ZOOM));
    this.x = wx - (px - this.w / 2) / this.s; this.z = wz - (py - this.h / 2) / this.s; this.limit();
  }
  centre(x, z, s = this.s) { this.s = s; this.x = x; this.z = z; this.limit(); }
}

// Okrągła wartość podziałki, która mieści się w max metrach (1, 2 albo 5 × 10ⁿ).
export function niceScale(max) { const p = 10 ** Math.floor(Math.log10(max)); return (max >= 5 * p ? 5 : max >= 2 * p ? 2 : 1) * p; }
