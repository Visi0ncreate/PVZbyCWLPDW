// v88: wiarygodność ruchu. Ruch liczy przeglądarka gracza, a tu sprawdzamy, czy tak szybko i tędy da się przejść.
//  • prędkość: zapas metrów rośnie z czasem serwera, a każdy ruch go zużywa, więc wysyłanie częściej nic nie daje.
//    Po zacięciu łącza zaległe pozycje przychodzą naraz: zapas uzbierany w tym czasie wystarcza na wszystkie.
//  • ściany: odcinek między dwiema pozycjami nie może przecinać muru.
import { SPRINT_SPEED } from '../../shared/physics.js';
import { throughWall } from '../../shared/walls.js';

export const FOOT_RATE = SPRINT_SPEED * 1.1 + 0.3;
const STALL = 15;       // s – z tak długiej przerwy w łączności liczy się cały zapas
const base = (rate) => 3 + rate * 0.5;
const refill = (n, rate, dt) => { const b = base(rate); return (n > b ? b + (n - b) * Math.exp(-dt / 4) : n) + rate * Math.min(STALL, dt); };

// Czy przesunięcie o d metrów mieści się w zapasie gracza?
export function spend(p, d, rate, now) {
  const left = refill(p.moveBank ?? base(rate), rate, Math.max(0, now - (p.moveAt ?? now)));
  p.moveAt = now; p.moveBank = left;
  if (d > left + 0.01 || d > rate * 0.35 + 3) return false; // drugi warunek: klient wysyła pozycję co 50 ms, a krok fizyki ma najwyżej 50 ms
  p.moveBank = left - d;
  return true;
}
// Po przeniesieniu przez serwer (drzwi, wysiadanie, korekta): czas do tej chwili nie zbiera się na jeden długi skok.
export function moved(p, now) {
  if (p.moveAt != null) p.moveBank = Math.min(base(FOOT_RATE), (p.moveBank ?? 0) + FOOT_RATE * Math.max(0, now - p.moveAt));
  p.moveAt = now;
}

// Wysokość podaje gracz, więc do sprawdzania ścian bierzemy ją tylko w pobliżu ostatniej znanej (inaczej „lecę 100 m nad ziemią” omijałoby mury).
export const nearY = (y0, y, k) => (Number.isFinite(y) ? Math.max(y0 - k, Math.min(y0 + k, y)) : y0);

export { throughWall }; // v90: ta sama reguła działa w kroku fizyki (shared/walls.js)

// Prędkość pojazdu, w którą można wierzyć: podana przez kierowcę, ale nie dużo większa od tej, z jaką auto naprawdę jechało
// w ostatnich 1,5 s (kto stoi, nie rozjedzie nikogo „na 200 km/h”).
export function noteSpeed(p, d, dt, now) {
  const T = p.speeds || (p.speeds = []); T.push({ at: now, v: d / Math.max(0.05, dt) });
  while (T.length > 40 || T[0].at < now - 1.5) T.shift();
}
export function trueSpeed(p, claimed, now) {
  const T = p.speeds, s = Math.abs(claimed || 0); if (!T?.length || p.npc) return s;
  let top = 0; for (const q of T) if (q.at >= now - 1.5 && q.v > top) top = q.v;
  return Math.min(s, top * 1.4 + 0.5);
}
// Wysokość w spadaniu i w locie: tylko w dół od miejsca startu. Lotnia może oddać prędkość w wysokość, najwyżej kilkanaście metrów.
export const fallMax = (y0, t) => y0 + 1.6 - 2.5 * Math.max(0, t - 2) ** 2;
export const glideMax = (y0, t) => y0 + 16 - Math.max(0, t - 2) * 0.8;
