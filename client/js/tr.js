// Tłumaczenie tekstów gry. Kod, serwer i dane zostają po polsku (nazwy miast są też kluczami), a tekst zamienia się
// dopiero przy pokazaniu go graczowi – dlatego w jednym lobby każdy może mieć inny język.
// Kolejność: cały tekst → kawałki rozdzielone przez „ · ”, [klawisz] i ikony → wzorce z {0} → części zdania.
import EN from './en.js';

const DICTS = { en: EN }, ready = {};
const LETTER = /\p{L}/u;
const CUT = /(\[[^\]]+\]|\{[a-z-]+\}|\n| ?· ?)/;
const PIECE = /( – |: |, |(?<=[.!?…”]) | ?\(|\) ?| ×\d+|(?<=\p{L}) (?=\d))/u;
const RAW = '\u2063'; // niewidoczny znacznik: tekst gracza (nick), nie ruszać
const MAX_CACHE = 4000;

let lang = 'pl', dict = null, cache = new Map();
export const getLang = () => lang;
// tekst na płótnie, którego nie wolno tłumaczyć
export const raw = (s) => RAW + s;

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function compile(src) {
  const exact = new Map(Object.entries(src)), upper = new Map(), patterns = [];
  for (const [k, v] of exact) {
    upper.set(k.toUpperCase(), v.toUpperCase());
    if (!/\{\d\}/.test(k)) continue;
    const lit = k.split(/\{\d\}/), ids = [...k.matchAll(/\{(\d)\}/g)].map((m) => +m[1]);
    // {0}{1} obok siebie: całość trafia do pierwszego, drugi jest pusty
    const re = lit.map((l, i) => escRe(l) + (i < ids.length ? (i > 0 && !l ? '()' : '(.*?)') : '')).join('');
    patterns.push({ re: new RegExp(`^${re}$`, 's'), key: lit.reduce((a, l) => (l.length > a.length ? l : a), ''), size: lit.join('').length, ids, out: v });
  }
  patterns.sort((a, b) => b.size - a.size); // najdokładniejszy wzorzec pierwszy
  return { exact, upper, patterns };
}
export function setTrLang(l) { lang = DICTS[l] ? l : 'pl'; dict = DICTS[l] ? (ready[l] ||= compile(DICTS[l])) : null; cache = new Map(); }

// 1 000 000 $ → $1,000,000; 1,5 km → 1.5 km
const numbers = (t) => (/\d/.test(t) ? t
  .replace(/(\d),(\d{1,2})(?!\d)/g, '$1.$2')
  .replace(/(\d)[\u00a0\u202f](?=\d{3}(?!\d))/g, '$1,')
  .replace(/(\d{1,3}(?: \d{3})+) \$/g, (_, n) => `${n.replace(/ /g, ',')} $`)
  .replace(/(\d[\d,]*) \$/g, '$$$1')
  .replace(/\$(\d)(\d{3})(?![\d,])/g, '$$$1,$2') : t);

function whole(b) {
  const e = dict.exact.get(b); if (e != null) return e;
  return b === b.toUpperCase() ? dict.upper.get(b) : undefined;
}
// „3 napady”: liczba osobno, słowo ze słownika
function counted(b) { const n = /^(\d+) (\D+)$/.exec(b), w = n && whole(n[2]); return w ? `${n[1]} ${w}` : undefined; }
function pattern(b) {
  for (const p of dict.patterns) {
    if (b.length < p.size || !b.includes(p.key)) continue;
    const m = p.re.exec(b); if (!m) continue;
    return p.out.replace(/\{(!?)(\d)\}/g, (_, keep, n) => { const c = m[1 + p.ids.indexOf(+n)] ?? ''; return keep ? c : text(c); });
  }
}
function text(t) {
  if (!LETTER.test(t)) return t;
  const [, pre, mid, post] = /^(\s*)([\s\S]*?)(\s*)$/.exec(t), b = mid.replace(/[^\S\n]+/g, (w) => (w === '\u00a0' || w === '\u202f' ? w : ' '));
  let r = whole(b);
  if (r == null) { const q = b.split(CUT); if (q.length > 1) return pre + q.map((s, i) => (i % 2 ? whole(s) ?? s : text(s))).join('') + post; }
  r ??= counted(b) ?? pattern(b);
  if (r == null) { const q = b.split(PIECE); if (q.length > 1) r = q.map((s, i) => (i % 2 || !LETTER.test(s) ? s : whole(s) ?? counted(s) ?? pattern(s) ?? s)).join(''); }
  return pre + (r ?? b) + post;
}
// Napisy na modelach i w świecie gry są po angielsku zawsze, niezależnie od języka gracza (v72).
let worldCache = new Map();
export function trWorld(s) {
  if (lang === 'en') return tr(s);
  const keep = [lang, dict, cache]; lang = 'en'; dict = ready.en ||= compile(EN); cache = worldCache;
  try { return tr(s); } finally { worldCache = cache; [lang, dict, cache] = keep; }
}
export function tr(s) {
  if (typeof s !== 'string') return s;
  if (s[0] === RAW) return s.slice(1);
  if (!dict || !s) return s;
  let r = cache.get(s);
  if (r === undefined) { r = numbers(text(s)); if (cache.size >= MAX_CACHE) cache.clear(); cache.set(s, r); }
  return r;
}
