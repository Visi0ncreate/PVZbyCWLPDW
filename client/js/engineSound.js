// Dźwięk silnika: który silnik ma pojazd i jakie ma obroty przy danej prędkości (bez WebAudio, więc da się to testować).
import { BANK } from './soundBank.js';

// idle / load – nagrania wolnych obrotów i silnika pod obciążeniem, pitch – cięższy pojazd brzmi niżej.
const STRONG = {
  muscle: 'v8', armored: 'v8', suv: 'v8', taran: 'v8', pickup: 'v8', wywrotka: 'v8', // mocne i ciężkie: gardłowe V8
  coupe: 'sport', super: 'sport', wicher: 'sport', // najszybsze: wysoki, sportowy silnik z turbo
};
const PITCH = { wywrotka: 0.72, van: 0.88, ursus: 0.62, armored: 0.9, moto_chopper: 0.72, moto_tour: 0.85, moto_small: 1.15, moto_dirt: 1.1 };
const SINGLE = { moto: ['moto', 0.7, 2.1], boat: ['boat', 0.65, 1.35], heli: ['heli', 0.92, 1.12], plane: ['plane', 0.75, 1.3] }; // jedno nagranie: tempo od–do

export function engineProfile(def) {
  const kind = def?.kind || 'car', pitch = PITCH[def?.body] || 1, one = SINGLE[kind];
  if (one) return { kind, name: one[0], idle: one[0], load: null, from: one[1] * pitch, to: one[2] * pitch };
  const name = STRONG[def?.body] || 'eng';
  return { kind, name, idle: `${name}_idle`, load: `${name}_load`, pitch, hzIdle: BANK[`${name}_idle`].hz, hzLoad: BANK[`${name}_load`].hz };
}

// Górne granice biegów jako część prędkości maksymalnej.
export const GEARS = [0.14, 0.27, 0.43, 0.62, 0.82, 1.1];
/** Bieg z zapasem w dół, żeby na granicy dwóch biegów silnik nie skakał tam i z powrotem. */
export function nextGear(gear, k) {
  while (gear < GEARS.length - 1 && k > GEARS[gear]) gear++;
  while (gear > 0 && k < GEARS[gear - 1] * 0.86) gear--;
  return gear;
}
/** Obroty 0 (wolne) – 1 (czerwone pole). k = prędkość / prędkość maksymalna. */
export const revsAt = (gear, k) => Math.min(1, Math.max(0, k / GEARS[gear]));

/** Tempo i udział obu nagrań przy obrotach r i gazie 0–1. */
export function engineMix(p, r, throttle) {
  const gain = 0.6 + 0.4 * throttle;
  if (!p.load) return { idleRate: p.from + (p.to - p.from) * r, idleGain: gain * (0.75 + 0.25 * r), loadRate: 1, loadGain: 0 };
  const hz = p.hzIdle + (p.hzLoad * 1.4 - p.hzIdle) * r; // wysokość dźwięku rośnie równo z obrotami
  const a = p.hzIdle * 1.25, b = p.hzLoad * 0.85, t = Math.min(1, Math.max(0, (hz - a) / (b - a))), w = t * t * (3 - 2 * t);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v)) * p.pitch;
  return { idleRate: clamp(hz / p.hzIdle, 0.8, 1.9), loadRate: clamp(hz / p.hzLoad, 0.55, 1.45), idleGain: gain * Math.cos(w * Math.PI / 2), loadGain: gain * Math.sin(w * Math.PI / 2) * (0.85 + 0.35 * r) };
}
