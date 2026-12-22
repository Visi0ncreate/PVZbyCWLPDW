// v36: pogoda – co 10 minut rundy przez 2 minuty pada deszcz (10:00–12:00, 20:00–22:00…), wspólny dla wszystkich.
// Deszcz wynika z samego czasu rundy, więc serwer i klienci liczą go tak samo, bez dodatkowych wiadomości.
const RAMP = 6; // s – tyle deszcz się rozkręca i tyle cichnie na końcu

// elapsed – sekundy od startu rundy. Zwraca { k: 0..1 siła deszczu, left: sekundy do końca (0 = nie pada) }.
export function rainAt(elapsed, every = 600, duration = 120) {
  if (!(every > 0) || !(duration > 0) || !(elapsed >= every)) return { k: 0, left: 0 };
  const t = elapsed % every;
  if (t >= duration) return { k: 0, left: 0 };
  const ramp = Math.min(RAMP, duration / 4);
  return { k: Math.max(0.01, Math.min(1, t / ramp, (duration - t) / ramp)), left: duration - t };
}

// Mokra nawierzchnia (przy pełnym deszczu) – używa jej fizyka aut i motocykli (physics.js, stepGround).
export const WET = {
  grip: 0.45,    // −45% przyczepności bocznej
  slideCar: 0.5, slideMoto: 0.35, // jaka część pędu „jedzie prosto” przy skręcie (auto wynosi z zakrętu)
  steer: 0.18,   // −18% skrętu przy prędkości maksymalnej (podsterowność), wolno – bez zmian
  brake: 0.4,    // −40% siły hamowania
  accel: 0.2,    // −20% przyspieszenia (koła buksują)
  recover: 0.45, // poślizg po ręcznym trwa dłużej
};
