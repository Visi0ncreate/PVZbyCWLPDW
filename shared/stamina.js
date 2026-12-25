// v68: wytrzymałość (stamina) i przewrót. Liczy je klient razem z ruchem; serwer pilnuje tylko czasu i odstępu przewrotów (server/game.js).
export const STAMINA = {
  max: 100,
  sprint: 8,        // na sekundę biegu z Shiftem (pełny pasek ≈ 12 s)
  swim: 7,          // na sekundę szybkiego pływania
  roll: 22,         // za jeden przewrót
  regen: 17,        // odnawianie na sekundę
  regenStill: 25,   // …gdy stoisz, kucasz albo siedzisz w pojeździe
  delay: 0.7,       // po wysiłku tyle sekund przerwy, zanim zacznie się odnawiać
  tiredTo: 25,      // po wyczerpaniu do zera sprint wraca dopiero od tylu punktów
};
export const ROLL_SEC = 0.75, ROLL_FROM = 7.4, ROLL_TO = 5; // czas przewrotu i prędkość na początku / na końcu (m/s)

export const canRoll = (s) => !(s.tumble || s.swim || s.pallet || s.haul || s.perch || s.ladder || s.glide || s.fall || (s.jh || 0) > 0 || (s.vy || 0) > 0);

// Przed stepFoot: zużywa i odnawia wytrzymałość, a gdy jej brak, wyłącza w input sprint i przewrót.
// s.sta – ile zostało, s.tired – zadyszka, s.staWait – ile jeszcze do odnawiania.
export function stepStamina(s, input, dt, riding = false) {
  const S = STAMINA; s.sta ??= S.max;
  const moving = !!(input.f || input.r), free = !riding && !(s.pallet || s.haul || s.ladder || s.glide || s.fall || s.tumble);
  if (s.tired && s.sta >= S.tiredTo) s.tired = false;
  if (input.roll && (riding || !canRoll(s) || s.sta < S.roll)) { if (!riding && canRoll(s)) s.noSta = true; input.roll = false; }
  let use = 0;
  if (input.roll) { s.sta -= S.roll; s.staWait = S.delay; }
  if (s.tired) input.sprint = false;
  if (free && input.sprint && moving) use = s.swim ? S.swim : S.sprint;
  if (use) { s.sta -= use * dt; s.staWait = S.delay; if (s.sta <= 0) s.tired = true; }
  else if ((s.staWait = Math.max(0, (s.staWait || 0) - dt)) === 0 && !s.tumble) s.sta += (riding || !moving || s.crouch ? S.regenStill : S.regen) * dt;
  s.sta = Math.min(S.max, Math.max(0, s.sta));
}

// Prędkość w przewrocie. Kierunek ustala się raz, na początku: tam gdzie idzie gracz, a z miejsca – przed siebie.
export function startRoll(s, input) {
  const f = input.f || 0, r = input.r || 0, a = f || r ? Math.atan2(-r, f) : 0;
  s.tumble = { t: 0, dir: Math.atan2(Math.sin(input.yaw + a), Math.cos(input.yaw + a)) }; s.rolled = true;
}
export function rollVelocity(s, dt) {
  const R = s.tumble; R.t += dt; if (R.t >= ROLL_SEC) { s.tumble = null; return null; }
  const v = ROLL_FROM + (ROLL_TO - ROLL_FROM) * (R.t / ROLL_SEC); return [Math.sin(R.dir) * v, Math.cos(R.dir) * v];
}
