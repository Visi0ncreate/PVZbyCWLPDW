// v14: muzyka generowana na żywo (WebAudio) – bez plików, nic do pobrania.
// Mroczny, „miejski” motyw w a-moll: pad + bas + arpeggio z echem; w pościgu/napadzie
// dochodzi perkusja i szybsze arpeggio. Głośność: suwak „Muzyka” w Ustawieniach.
import { audioCtx, musicOut } from './audio.js';

const BPM = 96, STEP = 60 / BPM / 4;           // szesnastka
// a-moll – F – C – G (po 2 takty) → 8 taktów = 128 kroków
const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
const ROOTS = [45, 41, 48, 43];
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

let timer = null, step = 0, nextT = 0, mood = 0, pendingMood = 0;
let bus = null, delay = null, noise = null;

// mood: 0 – menu (spokojnie), 1 – gra, 2 – akcja (pościg / napad)
export function setMusicMood(m) { pendingMood = m; }

export function startMusic() {
  const ctx = audioCtx(); if (!ctx || timer) return;
  bus = ctx.createGain(); bus.gain.value = 0.9; bus.connect(musicOut());
  // echo (ping-pong „na biedno”: jedno opóźnienie ze sprzężeniem i filtrem)
  delay = ctx.createDelay(1); delay.delayTime.value = STEP * 3;
  const fb = ctx.createGain(); fb.gain.value = 0.32;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
  delay.connect(lp).connect(fb).connect(delay); lp.connect(bus);
  noise = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
  const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  nextT = ctx.currentTime + 0.15; step = 0;
  timer = setInterval(tick, 30);
}

function tick() {
  const ctx = audioCtx(); if (!ctx) return;
  if (ctx.state !== 'running') { nextT = ctx.currentTime + 0.1; return; }
  if (nextT < ctx.currentTime - 0.5) nextT = ctx.currentTime + 0.05; // karta była w tle
  while (nextT < ctx.currentTime + 0.15) {
    if (step % 16 === 0) mood = pendingMood; // zmiana nastroju na początku taktu
    play(step, nextT);
    nextT += STEP; step = (step + 1) % 128;
  }
}

function env(g, t, a, peak, dur, rel) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.setValueAtTime(peak, t + Math.max(a, dur - rel));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}

function tone(t, freq, type, peak, dur, { a = 0.005, rel = dur * 0.8, cutoff = 3000, toDelay = false, detune = 0 } = {}) {
  const ctx = audioCtx();
  const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = detune;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff;
  const g = ctx.createGain(); env(g, t, a, peak, dur, rel);
  o.connect(f).connect(g).connect(bus); if (toDelay) g.connect(delay);
  o.start(t); o.stop(t + dur + 0.05);
}

function hit(t, { freq = 8000, type = 'highpass', peak = 0.05, dur = 0.05 } = {}) {
  const ctx = audioCtx();
  const s = ctx.createBufferSource(); s.buffer = noise;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
  const g = ctx.createGain(); g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(bus); s.start(t); s.stop(t + dur + 0.02);
}

function kick(t, peak = 0.5) {
  const ctx = audioCtx();
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
  const g = ctx.createGain(); g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  o.connect(g).connect(bus); o.start(t); o.stop(t + 0.32);
}

function play(s, t) {
  const bar = Math.floor(s / 16), beat = s % 16, ci = Math.floor(bar / 2) % 4;
  const chord = CHORDS[ci], root = ROOTS[ci];
  // pad: akord na 2 takty, dwa rozstrojone piły przez miękki filtr
  if (s % 32 === 0) {
    const dur = STEP * 32;
    for (const n of chord) for (const dt of [-7, 7]) tone(t, hz(n), 'sawtooth', mood === 0 ? 0.018 : 0.014, dur, { a: 1.2, rel: 1.4, cutoff: mood === 2 ? 1400 : 900, detune: dt });
  }
  // bas
  const bassBeats = mood === 0 ? [0, 8] : mood === 1 ? [0, 6, 8, 14] : [0, 3, 6, 8, 11, 14];
  if (bassBeats.includes(beat)) {
    tone(t, hz(root - 12), 'triangle', 0.16, STEP * (mood === 2 ? 1.6 : 3), { cutoff: 600 });
    tone(t, hz(root - 12), 'sawtooth', 0.035, STEP * 1.5, { cutoff: 380 });
  }
  // arpeggio: dźwięki akordu w górę, z echem
  const arpEvery = mood === 2 ? 1 : 2;
  if (beat % arpEvery === 0 && !(mood === 1 && bar % 4 === 3 && beat >= 8)) {
    const seq = [0, 1, 2, 1, 0, 2, 1, 2];
    const n = chord[seq[(beat / arpEvery) % seq.length]] + 12;
    tone(t, hz(n), mood === 2 ? 'square' : 'triangle', mood === 0 ? 0.03 : 0.022, STEP * 1.6, { cutoff: mood === 2 ? 2600 : 1800, toDelay: true });
  }
  // perkusja
  if (mood >= 1) {
    if (beat % 4 === 2) hit(t, { peak: mood === 2 ? 0.05 : 0.03 });
    if (mood === 2 && beat % 2 === 1) hit(t, { peak: 0.018, dur: 0.03 });
  }
  if (mood === 2) {
    if (beat % 4 === 0) kick(t, 0.5);
    if (beat === 4 || beat === 12) hit(t, { freq: 1800, type: 'bandpass', peak: 0.14, dur: 0.16 });
  } else if (mood === 1 && (beat === 0 || beat === 10)) kick(t, 0.22);
}
