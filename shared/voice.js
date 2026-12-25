// Czat głosowy – zasady wspólne dla serwera i przeglądarki: kto kogo słyszy i jak głośno.
export const VOICE_RANGE = 50; // m – dalej kanału „W pobliżu” nie słychać
export const VOICE_FULL = 5;   // m – do tej odległości pełna głośność

// Strona gracza: ekipa w trybie z ekipami, w pozostałych drużyna; null = jeszcze nieprzypisany
export const voiceSide = (p, mode) => (mode === 'crews' ? p?.crew : p?.team) ?? null;

// Kanał drużyny: tylko swoi. Kto w lobby nie ma jeszcze drużyny, mówi do wszystkich.
export function teamHears(speaker, listener, mode) {
  const s = voiceSide(speaker, mode);
  return s === null || s === voiceSide(listener, mode);
}

// Głośność 0–1 kanału „W pobliżu” w odległości d (m)
export function nearGain(d) {
  if (!(d < VOICE_RANGE)) return 0; // także NaN
  return d <= VOICE_FULL ? 1 : (1 - (d - VOICE_FULL) / (VOICE_RANGE - VOICE_FULL)) ** 1.6;
}
