// v25: tuning pojazdów w garażach baz (policja – komenda, złodzieje – każda z 3 kryjówek).
// Trzy części: silnik (szybciej + lepsze przyspieszenie), pancerz (więcej HP + mniej obrażeń od kul) i lakier.
// Tuning należy do gracza i modelu z jego garażu – zostaje do końca rundy, także po wybuchu auta.
// Stan tuningu jednego modelu: { e: poziom silnika 0..3, a: poziom pancerza 0..3, c: lakier 0..PAINTS.length-1, n: 1 = ma nitro (pole tylko wtedy) }.

// v38: ceny o połowę niższe (silnik było 6000/12000/22000, pancerz 5000/10000/18000, lakier 1500).
// v63: silnik daje najwyżej +15% prędkości (było +22%).
// Poziomy kupuje się po kolei. Mnożniki są łączne (poziom 2 = wartości z poziomu 2, nie suma).
export const ENGINE_LEVELS = [
  { price: 3000,  speed: 1.05, accel: 1.12 },
  { price: 6000,  speed: 1.10, accel: 1.25 },
  { price: 11000, speed: 1.15, accel: 1.40 },
];
export const ARMOR_LEVELS = [
  { price: 2500,  hp: 1.20, bullet: 0.85 },
  { price: 5000,  hp: 1.45, bullet: 0.70 },
  { price: 9000,  hp: 1.75, bullet: 0.55 },
];
// 0 = lakier fabryczny (darmowy powrót). Reszta kosztuje PAINT_PRICE.
export const PAINT_PRICE = 500;
export const PAINTS = [
  { name: 'Fabryczny', hex: null },
  { name: 'Czarny mat', hex: 0x1b1b1f },
  { name: 'Biel perłowa', hex: 0xf1f5f9 },
  { name: 'Czerwień wyścigowa', hex: 0xc1121f },
  { name: 'Pomarańcz', hex: 0xf97316 },
  { name: 'Żółty', hex: 0xfacc15 },
  { name: 'Zieleń wojskowa', hex: 0x4d5b2a },
  { name: 'Limonka', hex: 0x84cc16 },
  { name: 'Błękit', hex: 0x38bdf8 },
  { name: 'Granat', hex: 0x1e3a8a },
  { name: 'Fiolet', hex: 0x7c3aed },
  { name: 'Róż', hex: 0xec4899 },
  { name: 'Złoty', hex: 0xb8902c },
  { name: 'Grafit', hex: 0x4b5563 },
];

// Nitro: kupowane raz. Przez sec sekund auto jedzie do boost × prędkość maksymalna, potem wraca najwyżej do maksymalnej; cooldown – przerwa po dopaleniu.
export const NITRO = { price: 4000, sec: 3, boost: 1.2, cooldown: 20 };
export const canNitro = (def) => tunable(def) && (def.kind === 'car' || def.kind === 'moto');

export const MAX_LEVEL = 3;
export const EMPTY_TUNE = Object.freeze({ e: 0, a: 0, c: 0 });

// Czy dany pojazd w ogóle da się tuningować (pojazdy z misji – nie).
export const tunable = (def) => !!def && !def.mission;

export function normTune(t) {
  if (!t) return EMPTY_TUNE;
  const lv = (x) => Math.max(0, Math.min(MAX_LEVEL, x | 0));
  return { e: lv(t.e), a: lv(t.a), c: Math.max(0, Math.min(PAINTS.length - 1, t.c | 0)), ...(t.n ? { n: 1 } : {}) };
}
export const isTuned = (t) => !!t && (t.e > 0 || t.a > 0 || t.c > 0 || !!t.n);
// Zwięzła postać do snapshotu: [e, a, c], z nitrem [e, a, c, 1], albo undefined.
export const packTune = (t) => (isTuned(t) ? [t.e, t.a, t.c, ...(t.n ? [1] : [])] : undefined);
export const unpackTune = (a) => (Array.isArray(a) ? normTune({ e: a[0], a: a[1], c: a[2], n: a[3] }) : EMPTY_TUNE);
export const tuneKey = (t) => (isTuned(t) ? `${t.e}${t.a}.${t.c}${t.n ? 'n' : ''}` : '');

// Mnożnik obrażeń od kul dla pancerza.
export function bulletFactor(t) { return t && t.a > 0 ? ARMOR_LEVELS[t.a - 1].bullet : 1; }

// Definicja pojazdu po tuningu (to samo id – ikony, modele i sieć dalej używają id modelu).
const cache = new Map();
export function tunedDef(def, t) {
  if (!def || !isTuned(t)) return def;
  const key = def.id + ':' + tuneKey(t);
  let d = cache.get(key);
  if (!d) {
    const e = t.e ? ENGINE_LEVELS[t.e - 1] : null, a = t.a ? ARMOR_LEVELS[t.a - 1] : null, paint = PAINTS[t.c]?.hex;
    d = Object.freeze({
      ...def, base: def, tune: t, tuned: true,
      maxSpeed: e ? Math.round(def.maxSpeed * e.speed) : def.maxSpeed,
      accel: e ? Math.round(def.accel * e.accel * 100) / 100 : def.accel,
      hp: a ? Math.round(def.hp * a.hp) : def.hp,
      ...(paint != null ? { paint } : {}),
    });
    cache.set(key, d);
  }
  return d;
}

// Cena kolejnego kroku tuningu (bez zniżek). part: 'e' | 'a' | 'c' | 'n'. null = nie da się (max / ten sam lakier / nitro już jest).
export function tunePrice(t, part, value) {
  t = normTune(t);
  if (part === 'e') return t.e < MAX_LEVEL ? ENGINE_LEVELS[t.e].price : null;
  if (part === 'a') return t.a < MAX_LEVEL ? ARMOR_LEVELS[t.a].price : null;
  if (part === 'n') return t.n ? null : NITRO.price;
  if (part === 'c') {
    const c = value | 0;
    if (c < 0 || c >= PAINTS.length || c === t.c) return null;
    return c === 0 ? 0 : PAINT_PRICE;
  }
  return null;
}
