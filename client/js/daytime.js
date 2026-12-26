// v85: dzień i noc – 10 minut dnia, 10 minut nocy, od nowa. Tylko wygląd: serwer o porze dnia nic nie wie, a klient liczy ją
// z czasu rundy, więc wszyscy gracze widzą to samo. Trzy zestawy kolorów: ponury dzień, zmierzch (klimat z v83) i noc;
// pośrednie chwile to ich mieszanka. Wartości niżej są wspólnymi uniformami – czytają je mgła, niebo, woda, mokry asfalt, liście i dym.
import * as THREE from 'three';

export const DAY_SEC = 600, NIGHT_SEC = 600, TWILIGHT_SEC = 80; // zmierzch i świt trwają po 80 s, ich środek wypada na granicy dnia i nocy
export const SUN_DIR = new THREE.Vector3(0.64, 0.54, 0.49).normalize(), MOON_DIR = new THREE.Vector3(-0.56, 0.50, -0.66).normalize();

// Pora dnia w danej sekundzie rundy: 0 – dzień, 0,5 – zmierzch albo świt, 1 – noc. Runda zaczyna się o świcie.
export function nightAt(sec) {
  const T = DAY_SEC + NIGHT_SEC, p = ((sec % T) + T) % T, h = TWILIGHT_SEC / 2, up = (d) => Math.max(0, Math.min(1, 0.5 + d / (2 * h)));
  return p < h ? up(-p) : p < DAY_SEC + h ? up(p - DAY_SEC) : up(T - p);
}

const C = (r, g, b) => new THREE.Color(r, g, b), H = (h) => new THREE.Color(h); // C – wartości liniowe
// [dzień, zmierzch, noc]
const KEYS = {
  fog: [H(0x9ba5aa), H(0x76838a), H(0x33414f)], fogRain: [H(0x6d787e), H(0x4d575d), H(0x242e39)], // kolor mgły = kolor nieba na horyzoncie
  hemiSky: [H(0xb4c2cd), H(0x9fb3c4), H(0x7f9cc8)], hemiGround: [H(0x6c665b), H(0x5a5348), H(0x343a46)], sun: [H(0xe2dfd6), H(0xc3cbd6), H(0x8fb0e6)],
  glow: [C(0.60, 0.55, 0.47), C(0.62, 0.335, 0.165), C(0.05, 0.06, 0.08)],   // łuna przy horyzoncie od strony słońca
  zenith: [C(0.230, 0.265, 0.295), C(0.105, 0.128, 0.150), C(0.0130, 0.0195, 0.0320)],
  thin: [C(0.480, 0.515, 0.535), C(0.290, 0.325, 0.350), C(0.0480, 0.0640, 0.0900)], thick: [C(0.150, 0.170, 0.188), C(0.050, 0.060, 0.074), C(0.0120, 0.0165, 0.0250)], // chmury rzadkie i grube
  belly: [C(0.22, 0.20, 0.17), C(0.60, 0.235, 0.090), C(0, 0, 0)],          // podświetlone brzuchy chmur
  mirror: [C(1.75, 1.70, 1.62), C(1, 1, 1), C(0.17, 0.215, 0.29)],          // niebo odbite w wodzie i kałużach, względem zmierzchu
  ambient: [C(1.6, 1.55, 1.5), C(1, 1, 1), C(0.24, 0.28, 0.36)],            // rzeczy bez cieniowania: deszcz, liście, dym, opary
  rays: [C(0.75, 0.70, 0.60), C(1.0, 0.56, 0.30), C(0, 0, 0)],
};
const NUMS = {
  glowK: [0.55, 1, 0], hemi: [2.9, 1.62, 1.8], indoor: [1.2, 1.75, 1.5], env: [1.35, 0.85, 0.26],
  lamps: [0, 1, 1], lampGlow: [0, 1, 0.9], cars: [0.35, 1, 1], windows: [0.12, 1, 1.25], moon: [0, 0, 1], disc: [1, 0, 0],
};

// Bieżąca pora dnia (na start: zmierzch – tak wyglądają też mapy odbić i podglądy, które pory dnia nie znają)
const vec = (c, w = 1) => { const v = new THREE.Vector4(c.r, c.g, c.b, w); v.clone = () => v; return v; }; // clone() oddaje ten sam obiekt – jeden uniform dla wszystkich materiałów
export const DAY = { night: 0.5, dir: SUN_DIR.clone(), sunK: 1.3 };
for (const k in KEYS) DAY[k] = KEYS[k][1].clone();
for (const k in NUMS) DAY[k] = NUMS[k][1];
export const AIR = { value: vec(DAY.glow, 1) };                         // kolor i siła łuny (atmosphere.js)
export const MIRROR = { value: DAY.mirror }, AMBIENT = { value: DAY.ambient };
const SUN = [2.6, 1.3], MOON = 1.15, ss = THREE.MathUtils.smoothstep;

// night – z nightAt(), rain – siła deszczu 0..1. Światło z cieniami jest jedno: słońce gaśnie w połowie zmierzchu, potem wschodzi księżyc.
export function setDaytime(night, rain = 0) {
  const a = night < 0.5 ? 0 : 1, k = night < 0.5 ? night * 2 : night * 2 - 1;
  DAY.night = night;
  for (const q in KEYS) DAY[q].lerpColors(KEYS[q][a], KEYS[q][a + 1], k);
  for (const q in NUMS) DAY[q] = NUMS[q][a] + (NUMS[q][a + 1] - NUMS[q][a]) * k;
  DAY.dir.copy(a && k >= 0.5 ? MOON_DIR : SUN_DIR);
  DAY.sunK = a ? (k < 0.5 ? SUN[1] * (1 - ss(k, 0, 0.5)) : MOON * ss(k, 0.5, 1)) : SUN[0] + (SUN[1] - SUN[0]) * k;
  AIR.value.set(DAY.glow.r, DAY.glow.g, DAY.glow.b, DAY.glowK * (1 - rain));
  return DAY;
}
