// v88: ochrona serwera przed zalewaniem i śmieciami w wiadomościach. Limity są kilka razy wyższe niż to, co wysyła
// uczciwy gracz (także po kilkunastu sekundach zerwanego łącza, gdy zaległe wiadomości przychodzą naraz).

const num = (v, d) => (Number.isFinite(+v) && +v > 0 ? +v : d);
export const LIMITS = {
  conns: num(process.env.MAX_CONNECTIONS, 1000),          // połączeń na cały serwer
  connsPerIp: num(process.env.MAX_CONNECTIONS_PER_IP, 48), // …i z jednego adresu (szkoła, akademik, operator komórkowy)
  lobbies: num(process.env.MAX_LOBBIES, 200),
  lobbiesPerIp: num(process.env.MAX_LOBBIES_PER_IP, 10),
  skipBytes: 256 * 1024,      // tyle zaległych danych do gracza = pomijamy snapshot, aż łącze odetchnie
  voiceBytes: 32 * 1024,      // tyle = głos i tak przyszedłby spóźniony, pomijamy go
  dropBytes: 8 * 1024 * 1024, // tyle = połączenie nie żyje
  floodDrops: 3000,           // tyle odrzuconych wiadomości w kilka sekund = to nie jest gra
};

// Wiadro z żetonami: rate na sekundę, zapas do burst.
export class Bucket {
  constructor(rate, burst, now = Date.now()) { this.rate = rate; this.burst = burst; this.n = burst; this.at = now; }
  take(now = Date.now()) {
    this.n = Math.min(this.burst, this.n + (Math.max(0, now - this.at) / 1000) * this.rate); this.at = now;
    if (this.n < 1) return false;
    this.n--; return true;
  }
}

// Limity cięższych wiadomości na jedno połączenie: [na sekundę, zapas]. Reszta ma tylko limit ogólny.
const TYPE = {
  list: [1, 10], create: [1, 10], join: [1, 10], resume: [1, 10], start: [2, 10],
  settings: [20, 60], assign: [20, 60], voice: [2, 20], vt: [20, 60],
  rtc: [60, 900], // wejście do pełnego lobby to kilkaset opisów połączeń naraz
  _audio: [60, 150], // paczki głosu: 17 na sekundę, w niektórych przeglądarkach 50
  resync: [2, 10], interact: [15, 40], enter: [15, 40], spawnVehicle: [5, 20], cityCar: [5, 20], sq: [10, 40], dp: [10, 40],
};
export class ConnLimiter {
  constructor(now = Date.now()) { this.all = new Bucket(200, 800, now); this.by = new Map(); this.drops = 0; this.at = now; }
  // true = wiadomość przechodzi
  allow(now = Date.now()) {
    this.drops = Math.max(0, this.drops - (Math.max(0, now - this.at) / 1000) * 300); this.at = now;
    if (this.all.take(now)) return true;
    this.drops++; return false;
  }
  allowType(t, now = Date.now()) {
    if (!Object.hasOwn(TYPE, t)) return true;
    let b = this.by.get(t); if (!b) this.by.set(t, b = new Bucket(...TYPE[t], now));
    return b.take(now);
  }
  get flooding() { return this.drops > LIMITS.floodDrops; }
}

// Nieudane próby wejścia po kodzie z jednego adresu: zgadywanie kodów cudzych lobby się nie opłaca.
export class Tries {
  constructor(rate = 0.5, burst = 30) { this.rate = rate; this.burst = burst; this.m = new Map(); }
  blocked(key, now = Date.now()) { const b = key && this.m.get(key); return !!b && b.n + (now - b.at) / 1000 * this.rate < 1; }
  fail(key, now = Date.now()) {
    if (!key) return;
    if (this.m.size > 5000) for (const [k, b] of this.m) if ((now - b.at) / 1000 * this.rate >= this.burst) this.m.delete(k);
    let b = this.m.get(key); if (!b) this.m.set(key, b = new Bucket(this.rate, this.burst, now));
    b.take(now);
  }
}

// Adres gracza. Za pośrednikiem (Render, nginx) połączenie przychodzi z adresu wewnętrznego, a prawdziwy jest w nagłówku.
// null = nie wiadomo, kto to (wtedy działają tylko limity ogólne, żeby nie wrzucić wszystkich graczy do jednego worka).
const INNER = /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1$|f[cd]|fe80:)/i;
export function clientIp(req) {
  const peer = String(req.socket?.remoteAddress || '').replace(/^::ffff:/i, '');
  if (peer && !INNER.test(peer)) return peer;
  const fwd = String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  if (fwd) return /^[0-9a-f.:]{3,45}$/i.test(fwd) ? fwd : null;
  return null;
}

// Liczby z wiadomości trafiają prosto do wzorów. JSON przepuszcza 1e999 (= nieskończoność) i 1e300, na którym
// pętla zawijająca kąt (wrapAngle) nigdy by się nie skończyła, a z nią cały serwer i gry innych graczy.
const MAX_NUM = 1e9, ANGLES = ['yaw', 'dir', 'ro', 'tw'], TILT = ['lean', 'pitch', 'roll'];
export function cleanMsg(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.t !== 'string') return null;
  for (const k of Object.keys(msg)) if (typeof msg[k] === 'number' && !(Math.abs(msg[k]) <= MAX_NUM)) return null;
  for (const k of ANGLES) if (Math.abs(msg[k]) > 1000) msg[k] = Math.atan2(Math.sin(msg[k]), Math.cos(msg[k]));
  for (const k of TILT) if (k in msg) msg[k] = typeof msg[k] === 'number' ? Math.max(-Math.PI, Math.min(Math.PI, msg[k])) : 0;
  return msg;
}

// Znaki sterujące, niewidoczne i odwracające kierunek pisma: nimi podszywa się pod cudzy nick albo rozwala listę graczy.
export const cleanText = (s) => String(s ?? '').replace(/[\p{Cc}\p{Zl}\p{Zp}\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff]/gu, '');

// Najwyżej kilka wpisów w dzienniku na minutę, żeby celowo wywoływane błędy go nie zapchały.
const logs = new Bucket(0.2, 20);
export const logError = (...a) => { if (logs.take()) console.error(...a); };
// Wyjątek w zegarze albo przy zamykaniu połączenia wyłączyłby cały serwer razem z grami innych.
export const safely = (what, fn) => (...a) => { try { return fn(...a); } catch (e) { logError(`Błąd: ${what}`, e); } };
