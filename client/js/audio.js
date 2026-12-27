// Dźwięki gry: nagrania z client/sfx (spis w soundBank.js, tworzy go tools/sounds/build.py), a krótkie sygnały interfejsu liczy WebAudio.
import { BANK, LOOP_START } from './soundBank.js';
import { ENGINES } from './engineBank.js';
import { engineProfile, nextGear, revsAt, engineMix } from './engineSound.js';

let ctx = null, master = null, echo = null;
// v14: osobne szyny głośności – efekty, otoczenie (wiatr) i muzyka; suwaki w Ustawieniach.
let sfxBus = null, ambBus = null, musicBus = null;
let vols = { master: 80, sfx: 80, ambient: 60, music: 50 };

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume?.(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.connect(ctx.destination);
    sfxBus = ctx.createGain();
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.002; comp.release.value = 0.18; // seria i wybuch naraz nie przesterują
    sfxBus.connect(comp).connect(master);
    echo = ctx.createConvolver(); echo.buffer = echoBuffer(); echo.connect(sfxBus);
    ambBus = ctx.createGain(); ambBus.connect(master);
    musicBus = ctx.createGain(); musicBus.connect(master);
    applyVolumes(vols); loadBank();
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

// ---- Nagrania: wczytywane raz, po pierwszym kliknięciu. Dopóki plik się nie wczyta, dany dźwięk po prostu milczy.
const bufs = {};
const LOOPS = { ...Object.fromEntries(Object.entries(BANK).filter(([, b]) => b.loop).map(([k, b]) => [k, b.loop])), ...Object.fromEntries(Object.values(ENGINES).flat().map((l) => [l.file, l.loop])) };
export const bankFiles = () => [...Object.entries(BANK).flatMap(([k, b]) => b.files || [k]), ...Object.values(ENGINES).flat().map((l) => l.file)];
function loadBank() {
  for (const f of bankFiles()) fetch(`sfx/${f}.mp3`).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
    .then((ab) => ctx.decodeAudioData(ab)).then((b) => { bufs[f] = b; }).catch((e) => console.warn('dźwięk', f, e));
}
// Echo w plenerze: kilka odbić od budynków i wzgórz, potem gasnący pogłos, w którym najpierw nikną wysokie tony.
function echoBuffer() {
  const sr = ctx.sampleRate, n = Math.round(sr * 1.5), b = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let y = 0;
    for (let i = Math.round(sr * 0.03); i < n; i++) { const t = i / sr; y += ((Math.random() * 2 - 1) - y) * (0.06 + 0.5 * Math.exp(-t * 5)); d[i] = y * Math.exp(-t * 4.5); }
    for (const [t, g] of [[0.047, 0.5], [0.083, 0.4], [0.131, 0.34], [0.212, 0.26], [0.334, 0.16]]) { const at = Math.round((t + c * 0.006) * sr); for (let i = 0; i < 60; i++) d[at + i] += (Math.random() * 2 - 1) * g * (1 - i / 60); }
  }
  return b;
}
// Skąd słychać dźwięk: gracz stoi w (x, z), a rx, rz to kierunek „w prawo” kamery.
const ear = { x: 0, z: 0, rx: 1, rz: 0 };
export function setListener(x, z, yaw) { ear.x = x; ear.z = z; ear.rx = -Math.cos(yaw); ear.rz = Math.sin(yaw); }
/** Położenie w stereo: −1 lewo, 1 prawo. Blisko gracza dźwięk zostaje na środku. */
export function panOf(pos) {
  if (!pos) return 0;
  const dx = pos.x - ear.x, dz = pos.z - ear.z, d = Math.hypot(dx, dz); return d < 0.5 ? 0 : (dx * ear.rx + dz * ear.rz) / d * 0.75 * Math.min(1, d / 6);
}
const jitter = (k) => 1 + (Math.random() * 2 - 1) * k;
const last = {};
/** Jednorazowy dźwięk. vary – losowa zmiana wysokości, far – im ciszej (dalej), tym mniej wysokich tonów, pos – miejsce na mapie {x, z}, wet – ile echa. */
function play(name, gain, { rate = 1, vary = 0.04, far = null, pos = null, wet = 0 } = {}) {
  if (!ctx || !(gain > 0.004)) return;
  const fs = BANK[name].files; let f = name;
  if (fs) { let i = Math.floor(Math.random() * fs.length); if (i === last[name]) i = (i + 1) % fs.length; last[name] = i; f = fs[i]; } // dwa razy z rzędu nie ten sam wariant
  if (!bufs[f]) return;
  const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = bufs[f]; src.playbackRate.value = rate * jitter(vary); g.gain.value = gain;
  let out = src;
  if (far != null && far < 0.95) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500 + 15000 * far * far; src.connect(lp); out = lp; }
  const pan = ctx.createStereoPanner(); pan.pan.value = panOf(pos); out.connect(g).connect(pan).connect(sfxBus);
  if (wet) { const w = ctx.createGain(); w.gain.value = wet * (far == null ? 1 : 1.6 - 0.6 * far); pan.connect(w).connect(echo); } // z daleka echo jest wyraźniejsze
  src.start(); src.onended = () => { g.disconnect(); pan.disconnect(); };
}
/** Pętla bez szwu: plik ma z obu stron zapas tej samej pętli, więc opóźnienie kodera MP3 nie przeszkadza. */
function loopSource(name) {
  if (!bufs[name]) return null;
  const src = ctx.createBufferSource(); src.buffer = bufs[name]; src.loop = true; src.loopStart = LOOP_START; src.loopEnd = LOOP_START + LOOPS[name];
  return src;
}
/** Stale grająca pętla z własną głośnością i filtrem; null, dopóki nagranie się nie wczyta. */
function startLoop(name, bus = sfxBus) {
  const src = loopSource(name); if (!src) return null;
  const lp = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner(); lp.type = 'lowpass'; lp.frequency.value = 16000; g.gain.value = 0;
  src.connect(lp).connect(g).connect(pan).connect(bus); src.start(0, LOOP_START + Math.random() * LOOPS[name]);
  return { src, lp, g, pan, stop() { src.stop(); src.onended = () => pan.disconnect(); } };
}

// Strzał: każda broń ma własne nagranie; vol maleje z odległością, z daleka zostaje głuchy huk.
export const SHOTS = { glock: ['glock', 0.7], taser: ['taser', 0.4], revolver: ['revolver', 0.9], shotgun: ['shotgun', 1], sawnoff: ['shotgun', 1, 0.88], carbine: ['rifle', 0.75, 1.05], rifle: ['rifle', 0.8, 0.95], sniper: ['sniper', 1], smg: ['smg', 0.6] };
export function playShot(weaponId, vol = 1, pos = null) {
  if (!ctx || vol < 0.02) return;
  if (weaponId === 'crowbar' || weaponId === 'baton') { playSwing(vol); return; }
  const [name, gain, rate = 1] = SHOTS[weaponId] || SHOTS.glock;
  play(name, gain * vol ** 1.4, { rate, far: vol, pos, wet: weaponId === 'taser' ? 0.05 : 0.3 });
}
// Nitro: krótki syk gazu, a pod nim niski, drgający ryk ognia z wydechu (3 s).
export function playNitro(vol = 1, pos = null) {
  if (!ctx || vol < 0.02) return;
  const t = ctx.currentTime, end = t + 3, pan = ctx.createStereoPanner(); pan.pan.value = panOf(pos); pan.connect(sfxBus);
  const layer = (type, f0, f1, q, peak, tail) => {
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); src.buffer = loopNoise(); src.loop = true;
    f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + tail);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak * vol, t + 0.06); g.gain.setTargetAtTime(0.0001, t + tail * 0.6, tail * 0.2);
    src.connect(f).connect(g).connect(pan); src.start(t, Math.random() * 0.6); src.stop(end + 0.4); return { src, g };
  };
  layer('highpass', 5200, 2600, 0.7, 0.16, 0.7);
  const low = layer('lowpass', 320, 210, 2.5, 0.75, 3), wob = ctx.createOscillator(), depth = ctx.createGain(); // drganie ognia
  wob.type = 'sawtooth'; wob.frequency.value = 27; depth.gain.value = 0.28 * vol; wob.connect(depth).connect(low.g.gain); depth.gain.setTargetAtTime(0, t + 2.2, 0.25); wob.start(t); wob.stop(end + 0.4);
  low.src.onended = () => pan.disconnect();
}
// Zamach łomem albo pałką: świst powietrza (szum przez przesuwany filtr).
function playSwing(vol) {
  const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); src.buffer = loopNoise();
  f.type = 'bandpass'; f.Q.value = 1.6; f.frequency.setValueAtTime(350, t); f.frequency.exponentialRampToValueAtTime(1500, t + 0.12); f.frequency.exponentialRampToValueAtTime(450, t + 0.26);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4 * vol, t + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.27);
  src.connect(f).connect(g).connect(sfxBus); src.start(t, Math.random() * 0.6); src.stop(t + 0.3); src.onended = () => g.disconnect();
}

export function playClick() { beep(900, 0.04, 'square', 0.15); }
export function playReload() { play('reload', 0.55, { vary: 0.06 }); }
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

// Syrena: vol 0..1 (odległość od najbliższej), fast – szybka modulacja w pościgu, inaczej wolne zawodzenie.
let sirens = null;
export function setSiren(vol, fast = false, pos = null) {
  if (!ctx) return;
  if (!sirens) { if (vol <= 0.01 || !bufs.siren_wail || !bufs.siren_yelp) return; sirens = { wail: startLoop('siren_wail'), yelp: startLoop('siren_yelp') }; }
  const t = ctx.currentTime;
  for (const [k, on] of [['wail', !fast], ['yelp', fast]]) {
    sirens[k].g.gain.setTargetAtTime(on ? 0.5 * Math.min(1, vol) ** 1.5 : 0, t, 0.12); sirens[k].pan.pan.setTargetAtTime(panOf(pos), t, 0.1); sirens[k].lp.frequency.setTargetAtTime(900 + 9000 * vol * vol, t, 0.2);
  }
  if (vol <= 0.01) { const s = sirens; sirens = null; setTimeout(() => { s.wail.stop(); s.yelp.stop(); }, 900); }
}

// Silnik: kilka pętli z różnych obrotów, których tempo i udział zależą od obrotów, biegu i gazu.
class Engine {
  constructor(level) { this.level = level; this.gear = 0; this.thr = 0; this.r = 0; }
  drop(tail = 0.6) { const L = this.loops; this.loops = null; this.id = null; this.gear = 0; this.r = 0; if (!L) return; for (const l of L) l.g.gain.setTargetAtTime(0, ctx.currentTime, tail / 5); setTimeout(() => L.forEach((l) => l.stop()), tail * 1000 + 200); }
  set(def, speed, throttle, vol, pos = null) {
    if (!def || vol <= 0.01) { this.drop(); return; }
    if (this.id !== def.id) { this.drop(0.25); this.p = engineProfile(def); }
    if (!this.loops) {
      const names = this.p.layers.map((l) => l.file); if (names.some((n) => !bufs[n])) return;
      this.loops = names.map((n) => startLoop(n)); this.id = def.id; this.t = ctx.currentTime;
    }
    const t = ctx.currentTime, dt = Math.min(0.1, t - this.t), k = Math.abs(speed) * 3.6 / (def.maxSpeed || 120); this.t = t;
    const gears = this.p.kind === 'car' || this.p.kind === 'moto', gear = gears ? nextGear(this.gear, k) : 0;
    if (gear > this.gear) this.shift = t; this.gear = gear; // zmiana biegu w górę: na chwilę odpuszczony gaz
    this.thr += ((t - (this.shift ?? -9) < 0.14 ? 0 : throttle) - this.thr) * Math.min(1, dt * 9);
    this.r += ((gears ? revsAt(gear, k) : Math.min(1, k)) - this.r) * Math.min(1, dt * 12);
    const m = engineMix(this.p, this.r, this.thr), set = (a, v) => a.setTargetAtTime(v, t, 0.04);
    this.loops.forEach((l, i) => { set(l.src.playbackRate, m[i].rate); set(l.g.gain, m[i].gain * this.level * vol); });
    const cut = (this.p.kind === 'car' || this.p.kind === 'moto' ? 1500 + 5000 * this.thr + 3500 * this.r : 1100 + 5000 * this.thr + 6000 * this.r) * (0.25 + 0.75 * vol * vol); for (const l of this.loops) { set(l.lp.frequency, cut); set(l.pan.pan, panOf(pos)); }
  }
}
let mine = null, other = null;
/** Silnik mojego pojazdu. def = null, gdy nie prowadzę; speed w m/s, throttle 0..1. */
export function setEngine(def, speed = 0, throttle = 0) { if (ctx) (mine ||= new Engine(0.6)).set(def, speed, throttle, 1); }
/** Silnik najbliższego pojazdu innego gracza; vol 0..1 z odległości. */
export function setOtherEngine(def, speed = 0, vol = 0, pos = null) { if (ctx) (other ||= new Engine(0.56)).set(def, speed, 0.8, vol, pos); }

// Pisk opon (poślizg, hamulec ręczny), głośność 0..1.
let skid = null;
export function setSkid(vol) {
  if (!ctx) return;
  if (!skid) { if (vol <= 0.01) return; skid = startLoop('skid'); if (!skid) return; }
  skid.g.gain.setTargetAtTime(Math.min(1, vol) * 0.5, ctx.currentTime, 0.05);
  skid.src.playbackRate.setTargetAtTime(0.9 + 0.2 * Math.min(1, vol), ctx.currentTime, 0.1);
}
let _loop = null;
function loopNoise() {
  if (_loop) return _loop;
  _loop = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = _loop.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return _loop;
}

// Wybuch: z bliska huk z odłamkami, z daleka przeciągły grzmot.
export function playExplosion(vol = 1, pos = null) {
  if (vol < 0.02) return;
  if (vol > 0.55) play('boom', vol, { far: Math.min(1, vol * 1.2), pos, wet: 0.35 });
  if (vol < 0.8) play('boom_far', 0.9 * Math.sqrt(vol) * Math.min(1, (0.8 - vol) * 4), { vary: 0.1, pos, wet: 0.25 });
}

// Zderzenie: mocniejsze jest głośniejsze, niższe i ma więcej wysokich tonów.
export function playCrash(strength = 0.5, vol = 1) {
  if (vol < 0.02) return;
  const s = Math.min(1, strength); play('crash', (0.2 + 0.8 * s) * vol, { rate: 1.2 - 0.3 * s, vary: 0.08, far: Math.min(vol, 0.45 + s), wet: 0.12 });
}
// Łom o kłódkę albo zamek.
export function playClang(vol = 1, pos = null) { play('clang', 0.55 * vol, { vary: 0.08, far: vol, pos, wet: 0.15 }); }

// v42: szkło. Uderzenie, po którym szyba tylko pęka: krótki, wyższy trzask; pełne rozbicie: brzęk i sypiące się odłamki.
export function playGlass(vol = 1, shatter = false, pos = null) { if (vol >= 0.02) play('glass', (shatter ? 0.8 : 0.3) * vol, { rate: shatter ? 1 : 1.5, vary: 0.1, far: vol, pos, wet: 0.1 }); }

// Potrącenie przechodnia / upadek: głuche uderzenie.
export function playThud(vol = 1) { if (vol >= 0.02) play('thud', 0.8 * vol, { vary: 0.1 }); }
// Cios łomem albo pałką, który trafił.
export function playPunch(vol = 1) { play('punch', 0.7 * vol, { vary: 0.1 }); }

// v46: plusk
export function playSplash(vol = 1) { if (vol >= 0.02) play('splash', 0.75 * vol, { rate: 1.15 - 0.2 * vol, vary: 0.08 }); }

// Drzwi pojazdu (wsiadanie / wysiadanie).
export function playLock(on, vol = 1) { if (vol < 0.02) return; beep(1250, 0.07, 'square', 0.12 * vol); if (on) setTimeout(() => beep(1250, 0.07, 'square', 0.12 * vol), 130); }
export function playDoor(vol = 1, pos = null) { play('door', 0.5 * vol, { vary: 0.06, pos }); }

// Klakson.
export function playHorn(vol = 1, pos = null) { if (vol >= 0.02) play('horn', 0.45 * vol, { vary: 0.02, far: vol, pos, wet: 0.12 }); }

// Ból (trafienie mnie).
export function playHurt() { play('punch', 0.8, { rate: 0.85, vary: 0.08 }); }

// Kroki: twardy grunt (asfalt, chodnik) albo trawa i ziemia; za każdym razem inny z nagranych kroków.
export function playStep(hard = true, vol = 1) { if (vol >= 0.02) play(hard ? 'step_hard' : 'step_soft', (hard ? 0.34 : 0.26) * vol, { vary: 0.07 }); }

// v36: deszcz; pod dachem ciszej i głucho.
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
    const src = loopSource('rain'); if (!src) return;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 120;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 12000;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(hp).connect(lp).connect(g).connect(ambBus); src.start(0, LOOP_START); src.onended = () => g.disconnect();
    rainN = { src, g, lp, key: '', end: t + left };
  }
  const key = `${Math.round(Math.min(1, vol) * 50)}|${sheltered}`;
  if (key === rainN.key && Math.abs(rainN.end - t - left) < 0.5) return; // bez zmian – nie dokładamy zdarzeń co klatkę
  rainN.key = key; rainN.end = t + left;
  rainN.g.gain.cancelScheduledValues(t);
  rainN.g.gain.setTargetAtTime(Math.min(1, vol) * (sheltered ? 0.14 : 0.28), t, 0.4);
  rainN.lp.frequency.setTargetAtTime(sheltered ? 900 : 12000, t, 0.2);
  fadeRain(rainN);
}
function fadeRain(r) { r.g.gain.setTargetAtTime(0, r.end, RAIN_FADE / 5); r.src.stop(r.end + RAIN_FADE); }

// Tło: wiatr; na szybowcu i na wysokości mocniejszy i jaśniejszy.
let wind = null;
export function setAmbient(vol) {
  if (!ctx) return;
  if (!wind) { if (vol <= 0.01) return; wind = startLoop('wind', ambBus); if (!wind) return; }
  wind.g.gain.setTargetAtTime(Math.min(0.5, vol * 0.15), ctx.currentTime, vol > 1 ? 0.3 : 0.8); wind.lp.frequency.setTargetAtTime(700 + 1500 * Math.min(2, vol), ctx.currentTime, 0.5);
}
