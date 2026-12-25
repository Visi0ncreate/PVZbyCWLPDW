// Syntetyczne dźwięki (WebAudio) – zero plików audio, zero pobierania.
let ctx = null, master = null, sirenNode = null;
// v14: osobne szyny głośności – efekty, otoczenie (wiatr) i muzyka; suwaki w Ustawieniach.
let sfxBus = null, ambBus = null, musicBus = null;
let vols = { master: 80, sfx: 80, ambient: 60, music: 50 };

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume?.(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.connect(master);
    ambBus = ctx.createGain(); ambBus.connect(master);
    musicBus = ctx.createGain(); musicBus.connect(master);
    applyVolumes(vols);
  } catch { ctx = null; }
}

// Głośności 0–100 (krzywa kwadratowa – suwak brzmi „liniowo” dla ucha).
const curve = (v) => Math.max(0, Math.min(1, v / 100)) ** 2;
export function applyVolumes(v) {
  vols = { ...vols, ...v };
  if (!ctx) return;
  const t = ctx.currentTime;
  master.gain.setTargetAtTime(0.55 * curve(vols.master), t, 0.03);
  sfxBus.gain.setTargetAtTime(curve(vols.sfx) * 1.56, t, 0.03);
  ambBus.gain.setTargetAtTime(curve(vols.ambient) * 2.8, t, 0.03);
  musicBus.gain.setTargetAtTime(curve(vols.music) * 4, t, 0.03);
}
export const audioCtx = () => ctx;
export const musicOut = () => musicBus;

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
  src.connect(f).connect(g).connect(sfxBus); src.start();
}

export function playClick() { beep(900, 0.04, 'square', 0.15); }
export function playReload() { beep(500, 0.05, 'square', 0.15); setTimeout(() => beep(700, 0.05, 'square', 0.15), 180); }
export function playHit(head = false) { beep(head ? 2300 : 1400, head ? 0.09 : 0.05, 'triangle', head ? 0.32 : 0.25); }
export function playAlert() { beep(880, 0.12, 'sawtooth', 0.25); setTimeout(() => beep(660, 0.12, 'sawtooth', 0.25), 150); setTimeout(() => beep(880, 0.12, 'sawtooth', 0.25), 300); }
export function playCash() { beep(1200, 0.06, 'sine', 0.3); setTimeout(() => beep(1600, 0.1, 'sine', 0.3), 80); }
export function playFlash() { beep(2000, 0.05, 'square', 0.2); }

function beep(freq, dur, type = 'sine', vol = 0.2) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq; g.gain.value = vol;
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  o.connect(g).connect(sfxBus); o.start(); o.stop(ctx.currentTime + dur + 0.02);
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
    o.connect(f).connect(g).connect(sfxBus); o.start(); lfo.start();
    sirenNode = { o, lfo, g };
  }
  if (sirenNode) sirenNode.g.gain.setTargetAtTime(Math.min(0.12, vol * 0.12), ctx.currentTime, 0.1);
}

// Silnik: dwa oscylatory (podstawa + chropowatość) z "biegami" – obroty rosną z prędkością
// i spadają przy zmianie biegu; ciężkie auta brzmią niżej, motocykle wyżej.
let engine = null;
export function setEngine(speed, on, kind = 'car') {
  if (!ctx) return;
  if (!engine) {
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    const o2 = ctx.createOscillator(); o2.type = 'square';
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520; f.Q.value = 2;
    const g = ctx.createGain(); g.gain.value = 0;
    const g2 = ctx.createGain(); g2.gain.value = 0.35;
    o.connect(f); o2.connect(g2).connect(f); f.connect(g).connect(sfxBus); o.start(); o2.start(); engine = { o, o2, f, g };
  }
  const v = Math.abs(speed), gearW = kind === 'moto' ? 11 : 9;
  const gear = Math.min(5, Math.floor(v / gearW)), inGear = (v - gear * gearW) / gearW;
  const base = kind === 'moto' ? 70 : kind === 'heli' ? 28 : kind === 'plane' ? 55 : kind === 'boat' ? 38 : 42;
  const rpm = base + (kind === 'heli' ? v * 0.6 : kind === 'plane' ? v * 0.9 : kind === 'boat' ? v * 2.2 : 25 + inGear * 70 - gear * 4);
  engine.o.frequency.setTargetAtTime(rpm, ctx.currentTime, 0.06);
  engine.o2.frequency.setTargetAtTime(rpm * 0.5, ctx.currentTime, 0.06);
  engine.f.frequency.setTargetAtTime(380 + inGear * 500, ctx.currentTime, 0.1);
  engine.g.gain.setTargetAtTime(on ? 0.055 : 0, ctx.currentTime, 0.15);
}

// Pisk opon (poślizg, hamulec ręczny): szum przez filtr pasmowy, głośność 0..1.
let skid = null;
export function setSkid(vol) {
  if (!ctx) return;
  if (!skid && vol > 0.01) {
    const src = ctx.createBufferSource(); src.buffer = loopNoise(); src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1600; f.Q.value = 6;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 9; const lg = ctx.createGain(); lg.gain.value = 180; lfo.connect(lg).connect(f.frequency); lfo.start();
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(f).connect(g).connect(sfxBus); src.start(); skid = { g };
  }
  if (skid) skid.g.gain.setTargetAtTime(Math.min(0.35, vol * 0.35), ctx.currentTime, 0.05);
}
let _loop = null;
function loopNoise() {
  if (_loop) return _loop;
  _loop = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = _loop.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return _loop;
}

// Wybuch: długi, niski szum + uderzenie basu.
export function playExplosion(vol = 1) {
  if (!ctx || vol < 0.02) return;
  const src = ctx.createBufferSource(); src.buffer = noiseBuffer(1.8);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
  f.frequency.setTargetAtTime(160, ctx.currentTime + 0.05, 0.4);
  const g = ctx.createGain(); g.gain.value = 1.4 * vol;
  src.connect(f).connect(g).connect(sfxBus); src.start();
  const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'sine'; o.frequency.value = 75; o.frequency.exponentialRampToValueAtTime(30, ctx.currentTime + 0.6);
  og.gain.value = 0.9 * vol; og.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
  o.connect(og).connect(sfxBus); o.start(); o.stop(ctx.currentTime + 0.85);
}

// Zderzenie: głuche uderzenie + metaliczny brzęk (mocniejszy przy większej sile).
export function playCrash(strength = 0.5, vol = 1) {
  if (!ctx || vol < 0.02) return;
  const s = Math.min(1, strength);
  const src = ctx.createBufferSource(); src.buffer = noiseBuffer(0.25 + s * 0.35);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700 + s * 900;
  const g = ctx.createGain(); g.gain.value = (0.5 + s) * vol;
  src.connect(f).connect(g).connect(sfxBus); src.start();
  for (const fr of [420, 610, 890]) beep(fr * (0.9 + Math.random() * 0.2), 0.12 + s * 0.2, 'square', 0.05 * s * vol);
}

// v42: szkło. crack – uderzenie, po którym szyba tylko pęka; pełne rozbicie: trzask, brzęk i sypiące się odłamki.
export function playGlass(vol = 1, shatter = false) {
  if (!ctx || vol < 0.02) return;
  const t0 = ctx.currentTime, noise = (dur, hz, gain, at = 0) => {
    const src = ctx.createBufferSource(); src.buffer = noiseBuffer(dur);
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hz;
    const g = ctx.createGain(); g.gain.value = gain * vol; src.connect(f).connect(g).connect(sfxBus); src.start(t0 + at);
  };
  const ting = (hz, at, dur, gain) => { // pojedynczy odłamek: czysty, szybko gasnący ton i nieharmoniczna nadwyżka
    for (const [k, a] of [[1, 1], [2.76, 0.4]]) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = Math.min(15000, hz * k);
      g.gain.setValueAtTime(0.0001, t0 + at); g.gain.linearRampToValueAtTime(gain * a * vol, t0 + at + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur / k);
      o.connect(g).connect(sfxBus); o.start(t0 + at); o.stop(t0 + at + dur + 0.02);
    }
  };
  const R = (a, b) => a + Math.random() * (b - a);
  if (!shatter) { noise(0.07, 2600, 0.55); noise(0.05, 5000, 0.3, 0.03); for (let i = 0; i < 4; i++) ting(R(2200, 5200), R(0, 0.05), R(0.06, 0.16), 0.09); return; }
  noise(0.16, 1800, 0.9); noise(0.55, 4200, 0.55, 0.02); noise(0.3, 6000, 0.25, 0.22);
  for (let i = 0; i < 9; i++) ting(R(1800, 5200), R(0, 0.09), R(0.18, 0.5), 0.1);
  for (let i = 0; i < 20; i++) { const at = 0.12 + Math.random() ** 1.6 * 0.95; ting(R(3000, 7800), at, R(0.05, 0.2), 0.07 * (1.2 - at)); }
}

// Potrącenie przechodnia / upadek: krótki, głuchy dźwięk.
export function playThud(vol = 1) {
  if (!ctx || vol < 0.02) return;
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = 140; o.frequency.exponentialRampToValueAtTime(55, ctx.currentTime + 0.15);
  g.gain.value = 0.5 * vol; g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
  o.connect(g).connect(sfxBus); o.start(); o.stop(ctx.currentTime + 0.22);
}

// v46: plusk – krótki szum z opadającym filtrem
export function playSplash(vol = 1) {
  if (!ctx || vol < 0.02) return;
  const n = Math.floor(ctx.sampleRate * 0.7), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = b; f.type = 'lowpass'; g.gain.value = 0.5 * vol;
  f.frequency.value = 2600; f.frequency.exponentialRampToValueAtTime(350, ctx.currentTime + 0.6); s.connect(f).connect(g).connect(sfxBus); s.start();
}

// Drzwi pojazdu (wsiadanie / wysiadanie).
export function playLock(on, vol = 1) { if (vol < 0.02) return; beep(1250, 0.07, 'square', 0.12 * vol); if (on) setTimeout(() => beep(1250, 0.07, 'square', 0.12 * vol), 130); }
export function playDoor() { beep(220, 0.06, 'square', 0.12); setTimeout(() => beep(160, 0.08, 'square', 0.14), 90); }

// Klakson.
export function playHorn(vol = 1) { if (vol < 0.02) return; beep(392, 0.35, 'square', 0.08 * vol); beep(494, 0.35, 'square', 0.06 * vol); }

// Ból (trafienie mnie): krótki, niski "puk" z szumem.
export function playHurt() {
  if (!ctx) return;
  const src = ctx.createBufferSource(); src.buffer = noiseBuffer(0.12);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
  const g = ctx.createGain(); g.gain.value = 0.7; src.connect(f).connect(g).connect(sfxBus); src.start();
  beep(110, 0.12, 'sine', 0.35);
}

// Kroki: cichy, krótki szum (twardy grunt jaśniej, trawa głucho).
export function playStep(hard = true, vol = 1) {
  if (!ctx || vol < 0.02) return;
  const src = ctx.createBufferSource(); src.buffer = noiseBuffer(0.05);
  const f = ctx.createBiquadFilter(); f.type = hard ? 'bandpass' : 'lowpass'; f.frequency.value = hard ? 1500 + Math.random() * 400 : 600; f.Q.value = 1.2;
  const g = ctx.createGain(); g.gain.value = 0.16 * vol; src.connect(f).connect(g).connect(sfxBus); src.start();
}

// v36: deszcz – jasny szum (krople) + niski pomruk; pod dachem ciszej i głucho.
// left – sekundy do końca deszczu. Wyciszenie i zatrzymanie szumu są zaplanowane z góry w zegarze audio, więc deszcz
// milknie o czasie także wtedy, gdy karta jest w tle i pętla gry stoi (v42: wcześniej szumiał dalej).
let rainN = null;
const RAIN_FADE = 1.5; // s
export function setRain(vol, sheltered = false, left = 0) {
  if (!ctx) return;
  const t = ctx.currentTime;
  if (rainN && t >= rainN.end + RAIN_FADE) rainN = null; // zaplanowany koniec już minął
  if (vol <= 0.001 || left <= 0) {
    if (rainN && !rainN.off) { rainN.off = true; rainN.end = Math.min(rainN.end, t); fadeRain(rainN); }
    return;
  }
  if (!rainN || rainN.off) {
    const src = ctx.createBufferSource(); src.buffer = loopNoise(); src.loop = true; src.playbackRate.value = 0.83;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 350;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(hp).connect(lp).connect(g).connect(ambBus); src.start(); src.onended = () => g.disconnect();
    rainN = { src, g, lp, key: '', end: t + left };
  }
  const key = `${Math.round(Math.min(1, vol) * 50)}|${sheltered}`;
  if (key === rainN.key && Math.abs(rainN.end - t - left) < 0.5) return; // bez zmian – nie dokładamy zdarzeń co klatkę
  rainN.key = key; rainN.end = t + left;
  rainN.g.gain.cancelScheduledValues(t);
  rainN.g.gain.setTargetAtTime(Math.min(1, vol) * (sheltered ? 0.045 : 0.09), t, 0.4);
  rainN.lp.frequency.setTargetAtTime(sheltered ? 900 : 5200, t, 0.2);
  fadeRain(rainN);
}
function fadeRain(r) { r.g.gain.setTargetAtTime(0, r.end, RAIN_FADE / 5); r.src.stop(r.end + RAIN_FADE); }

// Tło: delikatny wiatr (filtrowany szum, którego głośność powoli faluje).
let wind = null;
export function setAmbient(vol) {
  if (!ctx) return;
  if (!wind && vol > 0.01) {
    const src = ctx.createBufferSource(); src.buffer = loopNoise(); src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.08; const lg = ctx.createGain(); lg.gain.value = 160; lfo.connect(lg).connect(f.frequency); lfo.start();
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(f).connect(g).connect(ambBus); src.start(); wind = { g };
  }
  if (wind) wind.g.gain.setTargetAtTime(Math.min(0.32, vol * 0.12), ctx.currentTime, vol > 1 ? 0.3 : 0.8);
}
