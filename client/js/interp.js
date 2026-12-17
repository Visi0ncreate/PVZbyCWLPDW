// Interpolacja ruchu innych graczy i pojazdów między snapshotami serwera.
// Każdy obiekt ma krótki bufor próbek (czas serwera → stan); rysujemy go z lekkim opóźnieniem
// (INTERP_DELAY), więc ruch jest płynny nawet przy 15 snapshotach/s i nierównych odstępach.
import { wrapAngle } from '/shared/geom.js';

export const INTERP_DELAY = 0.11; // s
const MAX_EXTRAP = 0.15;           // s – dłużej bez danych: obiekt stoi w ostatnim miejscu
const SIZE = 8;

// Zegar: przesunięcie między czasem serwera a lokalnym (wygładzone, odporne na opóźnienia pakietów).
export class ServerClock {
  constructor() { this.off = null; }
  sample(tsMs, localMs) {
    const o = localMs - tsMs;
    if (this.off === null || o < this.off) this.off = o;        // szybszy pakiet = lepsza estymata
    else this.off += (o - this.off) * 0.02;                      // powolny dryf w górę
  }
  now(localMs) { return this.off === null ? null : (localMs - this.off) / 1000; }
}

// Bufor próbek jednego obiektu. Próbki to tablice [t, x, y, z, yaw] w pierścieniu (bez alokacji co klatkę).
export class Track {
  constructor() { this.buf = Array.from({ length: SIZE }, () => [0, 0, 0, 0, 0]); this.n = 0; this.head = 0; }
  push(t, x, y, z, yaw) {
    if (this.n) {
      const l = this.at(this.n - 1);
      if (t <= l[0]) return; // stara albo powtórzona próbka
      if (Math.abs(x - l[1]) + Math.abs(z - l[3]) > 40) this.reset(); // teleport – bez „przesuwania” przez mapę
    }
    const s = this.buf[(this.head + this.n) % SIZE];
    s[0] = t; s[1] = x; s[2] = y; s[3] = z; s[4] = yaw;
    if (this.n < SIZE) this.n++; else this.head = (this.head + 1) % SIZE;
  }
  at(i) { return this.buf[(this.head + i) % SIZE]; }
  // zapisuje stan w chwili t do obiektu o (x, y, z, yaw); zwraca false, gdy brak danych
  sample(t, o) {
    if (!this.n) return false;
    const last = this.at(this.n - 1);
    if (this.n === 1 || t >= last[0]) {
      if (this.n > 1 && t > last[0]) { // krótka ekstrapolacja z ostatniej prędkości
        const prev = this.at(this.n - 2), dt = last[0] - prev[0];
        const k = dt > 1e-3 ? Math.min(t - last[0], MAX_EXTRAP) / dt : 0;
        o.x = last[1] + (last[1] - prev[1]) * k; o.y = last[2] + (last[2] - prev[2]) * k; o.z = last[3] + (last[3] - prev[3]) * k;
        o.yaw = last[4] + wrapAngle(last[4] - prev[4]) * k;
      } else { o.x = last[1]; o.y = last[2]; o.z = last[3]; o.yaw = last[4]; }
      return true;
    }
    const first = this.at(0);
    if (t <= first[0]) { o.x = first[1]; o.y = first[2]; o.z = first[3]; o.yaw = first[4]; return true; }
    for (let i = this.n - 2; i >= 0; i--) {
      const a = this.at(i);
      if (a[0] <= t) {
        const b = this.at(i + 1), u = (t - a[0]) / (b[0] - a[0] || 1);
        o.x = a[1] + (b[1] - a[1]) * u; o.y = a[2] + (b[2] - a[2]) * u; o.z = a[3] + (b[3] - a[3]) * u;
        o.yaw = a[4] + wrapAngle(b[4] - a[4]) * u;
        return true;
      }
    }
    return false;
  }
  reset() { this.n = 0; this.head = 0; }
}
