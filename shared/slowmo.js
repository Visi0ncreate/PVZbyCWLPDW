// v66: zwolnione tempo pod koniec gry – przez ostatnie endSlowSec sekund świat zwalnia od pełnej prędkości prawie do zera.
// Ten sam wzór liczy serwer (NPC) i przeglądarki (gracze, auta, animacje), więc wszystko zwalnia razem.
export const SLOW_MIN = 0.08; // tempo w ostatniej chwili

// left – sekundy do końca gry (null = koniec jeszcze daleko), sec – od ilu sekund przed końcem zwalniamy
export function slowK(left, sec) {
  if (left == null || !(sec > 0) || left >= sec) return 1;
  return Math.max(SLOW_MIN, left / sec);
}
// Hamowanie auta: przez jaki ułamek pomnożyć prędkość w tej klatce, żeby malała równo i na końcu gry wyniosła 0.
export function brakeK(left, dt) { return left > dt ? 1 - dt / left : 0; }
