// v14: ustawienia gracza (zapisywane w przeglądarce): głośności, sterowanie, obraz.
const KEY = 'pvz_settings';
export const DEFAULTS = {
  view: 'third', // widok pieszo: 'third' = zza pleców, 'first' = oczami postaci (pojazdy zawsze zza pleców)
  bob: true,     // pierwsza osoba: kamera lekko kołysze się w rytm kroków
  master: 80,   // głośność ogólna 0–100
  music: 50,    // muzyka
  sfx: 80,      // efekty (strzały, silniki, syreny…)
  ambient: 60,  // otoczenie (wiatr)
  sens: 1,      // czułość myszy ×
  invertY: false,
  fov: 70,      // pole widzenia (stopnie)
  voiceOn: true,      // czat głosowy
  voiceMode: 'ptt',   // 'ptt' = mówienie po przytrzymaniu klawisza, 'open' = mikrofon stale włączony
  voiceCh: 'team',    // kanał stale włączonego mikrofonu: 'team' / 'near'
  voiceMic: '',       // deviceId mikrofonu ('' = domyślny)
  voiceVol: 100,      // głośność innych graczy
  binds: {},     // v71: własne klawisze, tylko zmienione czynności: { jump: ['KeyJ', null] } (keys.js)
  miniView: 520, // v51: średnica minimapy w metrach (klawisze + i -)
};

let cur = { ...DEFAULTS };
try { Object.assign(cur, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* uszkodzony zapis – domyślne */ }
const subs = new Set();

export const settings = () => cur;
export function setSetting(key, value) {
  cur = { ...cur, [key]: value };
  try { localStorage.setItem(KEY, JSON.stringify(cur)); } catch { /* tryb prywatny */ }
  for (const f of subs) f(cur, key);
}
export function resetSettings() { // klawisze zostają – mają własny powrót do domyślnych (keys.js)
  cur = { ...DEFAULTS, binds: cur.binds };
  try { localStorage.setItem(KEY, JSON.stringify(cur)); } catch { /* */ }
  for (const f of subs) f(cur, null);
}
export function onSettings(f) { subs.add(f); return () => subs.delete(f); }
