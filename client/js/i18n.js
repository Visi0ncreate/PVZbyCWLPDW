// Wybór języka i podmiana tekstów na stronie. Wczytywane przed resztą gry (index.html).
// Teksty w HTML pilnuje MutationObserver (działa przed odrysowaniem, więc polski tekst nie miga), a napisy rysowane na
// płótnach – nakładka na fillText: płótno na stronie (mapa, liczniki) i tabliczki z podpowiedziami (canvas.uiText, signs.js)
// w języku gracza, a tekstury świata gry (szyldy, znaki, pojazdy) zawsze po angielsku. translate="no" = tekst gracza: nicki, czat, kody.
import { tr, trWorld, setTrLang, getLang } from './tr.js';
import { keyText } from './keys.js';
import { onSettings } from './settings.js';

const KEY = 'pvz_lang', ATTRS = ['title', 'placeholder', 'aria-label'], SKIP = '[translate="no"], script, style, textarea';
export const LANGS = [['en', 'English'], ['pl', 'Polski']];

// Pierwsze uruchomienie = angielski. Kto grał już wcześniej (ma zapisany nick albo ustawienia), zostaje przy polskim.
export function pickLang(store) {
  const saved = store.getItem(KEY); if (LANGS.some(([l]) => l === saved)) return saved;
  const played = ['pvz_name', 'pvz_settings', 'pvz_gfx', 'pvz_gfx_flags', 'pvz_gfx_auto_level'].some((k) => store.getItem(k) != null);
  return played ? 'pl' : 'en';
}

// tekst dla gracza: najpierw język, potem jego klawisze (v71)
const show = (s, kbd) => (s?.[0] === '\u2063' ? tr(s) : keyText(tr(s), kbd));
const texts = new WeakMap(), attrs = new WeakMap(); // węzeł → { s: po polsku, o: pokazany }
function doText(n) {
  const cur = n.data, rec = texts.get(n); if (rec?.o === cur || !n.parentElement || n.parentElement.closest(SKIP)) return;
  const el = n.parentElement, o = el.dataset[getLang()] ?? show(cur, el.tagName === 'KBD'); // data-en = tłumaczenie tylko dla tego miejsca
  if (o === cur) { texts.delete(n); return; }
  texts.set(n, { s: cur, o }); n.data = o;
}
function doAttr(el, a) {
  const cur = el.getAttribute(a), rec = attrs.get(el)?.[a]; if (!cur || rec?.o === cur || el.closest(SKIP)) return;
  const o = show(cur); if (o === cur) return;
  attrs.set(el, { ...attrs.get(el), [a]: { s: cur, o } }); el.setAttribute(a, o);
}
function each(root, onText, onAttr) {
  if (root.nodeType === 3) { onText(root); return; }
  if (root.nodeType !== 1) return;
  const el = (e) => { for (const a of ATTRS) if (e.hasAttribute(a)) onAttr(e, a); };
  el(root); const w = document.createTreeWalker(root, 5);
  for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeType === 3) onText(n); else el(n);
}
const translate = (root) => each(root, doText, doAttr);
const restore = (root) => each(root,
  (n) => { const r = texts.get(n); if (r && r.o === n.data) n.data = r.s; texts.delete(n); },
  (e, a) => { const r = attrs.get(e)?.[a]; if (r && r.o === e.getAttribute(a)) e.setAttribute(a, r.s); });

const TITLE = 'PVZ – Policja vs Złodzieje', subs = new Set();
let watcher = null;
export const lang = getLang;
export function onLang(f) { subs.add(f); return () => subs.delete(f); }
function apply(l) {
  watcher.disconnect(); restore(document.body);
  setTrLang(l); document.documentElement.lang = l; document.title = tr(TITLE);
  translate(document.body);
  watcher.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
export function setLang(l) {
  try { localStorage.setItem(KEY, l); } catch { /* tryb prywatny */ }
  if (l === getLang()) return;
  apply(l); for (const f of subs) f(l);
}

if (typeof document !== 'undefined') {
  watcher = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'childList') for (const n of m.addedNodes) translate(n);
      else if (m.type === 'characterData') doText(m.target);
      else doAttr(m.target, m.attributeName);
    }
  });
  const C = CanvasRenderingContext2D.prototype;
  for (const f of ['fillText', 'strokeText', 'measureText']) { const orig = C[f]; C[f] = function (t, ...rest) { const c = this.canvas; return orig.call(this, c.uiText || c.isConnected ? show(t) : trWorld(t), ...rest); }; }
  let l = 'en'; try { l = pickLang(localStorage); localStorage.setItem(KEY, l); } catch { /* tryb prywatny */ }
  apply(l); onSettings((s, k) => { if (k === 'binds') apply(getLang()); }); document.documentElement.classList.remove('lang-wait');
}
