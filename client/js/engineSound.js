// Dźwięk silnika: który silnik ma pojazd i jakie ma obroty przy danej prędkości (bez WebAudio, więc da się to testować).
import { ENGINES } from './engineBank.js';

const STRONG = {
  muscle: 'v8', armored: 'v8', suv: 'v8', taran: 'v8', pickup: 'v8', wywrotka: 'v8', // mocne i ciężkie: bulgoczące V8
  coupe: 'sport', super: 'sport', wicher: 'sport', // najszybsze: sześć cylindrów, wyższe obroty
  ursus: 'twin', moto_chopper: 'twin', moto_tour: 'twin', // dwa cylindry: „pyr-pyr”
  moto_small: 'single', moto_dirt: 'single', // jeden cylinder
};
const PITCH = { wywrotka: 0.75, van: 0.88, armored: 0.9, ursus: 0.8 }; // cięższy pojazd brzmi niżej
const SINGLE = { boat: [0.65, 1.35], heli: [0.92, 1.12], plane: [0.75, 1.3] }; // jedno nagranie: tempo od–do

/** layers – pętle od najniższych obrotów; rpm to obroty, przy których pętla brzmi w swoim tempie. */
export function engineProfile(def) {
  const kind = def?.kind || 'car', one = SINGLE[kind], pitch = PITCH[def?.body] || 1;
  if (one) return { kind, name: kind, layers: [{ file: kind, rpm: 1 }], from: one[0], to: one[1], pitch };
  const name = STRONG[def?.body] || (kind === 'moto' ? 'moto' : 'eng'), layers = ENGINES[name];
  return { kind, name, layers, from: layers[0].rpm, to: layers.at(-1).rpm, pitch };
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

/** Tempo i głośność każdej pętli przy obrotach r i gazie 0–1; słychać najwyżej dwie sąsiednie. */
export function engineMix(p, r, throttle) {
  const rpm = p.from + (p.to - p.from) * r, gain = (0.6 + 0.4 * throttle) * (0.8 + 0.3 * r) * (p.layers.length > 1 ? 1 : 0.7), L = p.layers;
  let i = 0; while (i < L.length - 2 && rpm > L[i + 1].rpm) i++;
  const t = L.length > 1 ? Math.min(1, Math.max(0, Math.log(rpm / L[i].rpm) / Math.log(L[i + 1].rpm / L[i].rpm))) : 0;
  return L.map((l, n) => ({ rate: Math.min(2.5, Math.max(0.4, rpm / l.rpm * p.pitch)), gain: gain * (n === i ? Math.cos(t * Math.PI / 2) : n === i + 1 ? Math.sin(t * Math.PI / 2) : 0) }));
}
