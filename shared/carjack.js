// Kradzież auta NPC: gracz staje przed maską i uderza 3 razy łomem albo pałką. Kierowca wysiada, idzie na pobocze i po minucie znika,
// a auto zostaje zwykłym pojazdem na mapie (shared/vehicles.js: CIV_VEHICLES). Wspólne dla serwera (uderzenia) i klienta (podpowiedź).
import { toCar } from './bail.js';

export const JACK_HITS = 3;
export const JACK_MEMORY = 10;  // s – po takiej przerwie uderzenia liczą się od nowa
export const JACK_HOLD = 6;     // s – uderzone auto tyle stoi, żeby zdążyć z następnym ciosem
export const JACK_OPEN = 1.5;   // s – tyle kierowca wysiada; dopiero potem można wsiąść
export const DRIVER_SEC = 60;   // s – po tylu sekundach od wyjścia z auta kierowca znika
export const JACK_SPEED = 2;    // m/s – szybciej jadącego auta nie da się uderzyć
const REACH = 3.2;              // m od zderzaka
export const JACK_WEAPONS = ['crowbar', 'baton'];

// Czy ktoś w (x, z) stoi przed maską auta car = { x, z, yaw }? type – z shared/traffic.js. Zwraca odległość od zderzaka albo −1.
export function atFront(car, type, x, z) {
  const q = toCar(car, x, z), d = q.f - type.len / 2;
  return d > -0.3 && d < REACH && Math.abs(q.l) < type.wid / 2 + 0.6 ? Math.max(0, d) : -1;
}
// …i czy patrzy (bije) w jego stronę?
export const facing = (car, x, z, dx, dz) => { const ax = car.x - x, az = car.z - z; return (ax * dx + az * dz) / ((Math.hypot(ax, az) * Math.hypot(dx, dz)) || 1) > 0.5; };
