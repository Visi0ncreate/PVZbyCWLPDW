// Syntetyczne dźwięki (WebAudio) – zero plików audio, zero pobierania.
let ctx = null, master = null, sirenNode = null;

export function initAudio() {
  if (ctx) return;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.35; master.connect(ctx.destination);
  } catch { ctx = null; }
}

function noiseBuffer(sec) {
  const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  return b;
}

// Strzał: krótki szum + "kopnięcie"; vol maleje z odległością.
export function playShot(weaponId, vol = 1) {
  if (!ctx || vol < 0.02) return;
  const heavy = ['shotgun', 'sawnoff', 'sniper', 'revolver'].includes(weaponId);
  const melee = weaponId === 'crowbar' || weaponId === 'baton';
  const src = ctx.createBufferSource(); src.buffer = noiseBuffer(melee ? 0.08 : heavy ? 0.35 : 0.15);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = melee ? 2500 : heavy ? 1200 : 2200;
  const g = ctx.createGain(); g.gain.value = vol * (melee ? 0.3 : heavy ? 1 : 0.6);
  src.connect(f).connect(g).connect(master); src.start();
}

export function playClick() { beep(900, 0.04, 'square', 0.15); }
export function playReload() { beep(500, 0.05, 'square', 0.15); setTimeout(() => beep(700, 0.05, 'square', 0.15), 180); }
export function playHit() { beep(1400, 0.05, 'triangle', 0.25); }
export function playAlert() { beep(880, 0.12, 'sawtooth', 0.25); setTimeout(() => beep(660, 0.12, 'sawtooth', 0.25), 150); setTimeout(() => beep(880, 0.12, 'sawtooth', 0.25), 300); }
export function playCash() { beep(1200, 0.06, 'sine', 0.3); setTimeout(() => beep(1600, 0.1, 'sine', 0.3), 80); }
export function playFlash() { beep(2000, 0.05, 'square', 0.2); }

function beep(freq, dur, type = 'sine', vol = 0.2) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq; g.gain.value = vol;
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  o.connect(g).connect(master); o.start(); o.stop(ctx.currentTime + dur + 0.02);
}

// Syrena: oscylator modulowany wolnym LFO. vol 0..1 (odległość od najbliższej syreny).
export function setSiren(vol) {
  if (!ctx) return;
  if (!sirenNode && vol > 0.01) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 700;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.7;
    const lg = ctx.createGain(); lg.gain.value = 250; lfo.connect(lg).connect(o.frequency);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800;
    const g = ctx.createGain(); g.gain.value = 0;
    o.connect(f).connect(g).connect(master); o.start(); lfo.start();
    sirenNode = { o, lfo, g };
  }
  if (sirenNode) sirenNode.g.gain.setTargetAtTime(Math.min(0.12, vol * 0.12), ctx.currentTime, 0.1);
}

// Silnik: jeden oscylator, którego wysokość zależy od prędkości.
let engine = null;
export function setEngine(speed, on) {
  if (!ctx) return;
  if (!engine) {
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400;
    const g = ctx.createGain(); g.gain.value = 0;
    o.connect(f).connect(g).connect(master); o.start(); engine = { o, g };
  }
  engine.o.frequency.setTargetAtTime(40 + Math.abs(speed) * 3, ctx.currentTime, 0.1);
  engine.g.gain.setTargetAtTime(on ? 0.05 : 0, ctx.currentTime, 0.15);
}
