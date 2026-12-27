// v71: własne klawisze. Każda czynność ma do dwóch klawiszy (albo przycisków myszy) – gracz zmienia je w Ustawieniach.
// Teksty gry zostają z domyślnymi klawiszami („[E] Napad”), a keyText() podmienia je przy pokazaniu na te wybrane przez gracza.
// W tekstach, gdzie sam klawisz nie mówi, o co chodzi: ‹brake› = klawisz czynności, ‹up*› = wszystkie jej klawisze.
import { settings, setSetting } from './settings.js';
import { tr } from './tr.js';

// Gdzie czynność działa: f – pieszo, c – w aucie i łodzi, a – w powietrzu. Ten sam klawisz może robić co innego
// pieszo i w aucie, ale w jednym miejscu tylko jedną rzecz.
export const GROUPS = [
  ['Ruch', [
    ['fwd', 'do przodu / gaz', 'fca', ['KeyW']],
    ['back', 'do tyłu / hamulec', 'fca', ['KeyS']],
    ['left', 'w lewo', 'fca', ['KeyA']],
    ['right', 'w prawo', 'fca', ['KeyD']],
    ['sprint', 'sprint i szybkie pływanie (zużywają staminę) · na motorze z gazem: jedno koło', 'fc', ['ShiftLeft', 'ShiftRight']],
    ['jump', 'skok', 'f', ['Space'], ['Spacja', 'Space']],
    ['crouch', 'kucanie (przełącznik)', 'f', ['KeyC'], ['C']],
    ['roll', 'przewrót w stronę, w którą idziesz (zużywa staminę)', 'f', ['KeyQ']],
    ['dance', 'taniec (przełącznik)', 'f', ['KeyB'], ['B']],
  ]],
  ['Walka i przedmioty', [
    ['fire', 'strzał / cios / użycie', 'fca', ['Mouse0'], ['LPM', 'LMB']],
    ['aim', 'celowanie z przybliżeniem', 'fca', ['Mouse2'], ['PPM', 'RMB']],
    ['reload', 'przeładowanie', 'fca', ['KeyR'], ['R']],
    ['interact', 'akcja: napad, kajdanki, rozmowa, drzwi, wsiadanie i wysiadanie', 'fca', ['KeyE'], ['E']],
    ['inventory', 'ekwipunek', 'fca', ['Tab'], ['Tab', 'TAB']],
    ...[1, 2, 3, 4, 5].map((n) => [`slot${n}`, `pasek: miejsce ${n}`, 'fca', [`Digit${n}`], [String(n)]]),
  ]],
  ['Pojazdy', [
    ['brake', 'hamulec ręczny (drift)', 'c', ['Space']],
    ['nitro', 'nitro z tuningu: 3 s szybszej jazdy', 'c', ['KeyQ']],
    ['vehicle', 'tylko wsiadanie i wysiadanie', 'fca', ['KeyF'], ['F']],
    ['lock', 'kluczyki: zamknij / otwórz swój pojazd (do 40 m)', 'fca', ['KeyU'], ['U']],
    ['horn', 'klakson', 'c', ['KeyG'], ['G']],
    ['siren', 'syrena (policja)', 'c', ['KeyH'], ['H']],
    ['tip', 'wywrotka: podnieś / opuść pakę (kierowca, na postoju)', 'c', ['KeyY'], ['Y']],
  ]],
  ['Helikopter i samolot', [
    ['up', 'w górę', 'a', ['Space', 'ShiftLeft']],
    ['down', 'w dół', 'a', ['KeyC', 'ControlLeft']],
    ['strafeL', 'helikopter: w lewy bok', 'a', ['KeyQ']],
    ['strafeR', 'helikopter: w prawy bok', 'a', ['KeyE']],
  ]],
  ['Mapa i rozmowy', [
    ['map', 'duża mapa', 'fca', ['KeyM'], ['M']],
    ['zoomIn', 'przybliż mapę i minimapę', 'fca', ['Equal', 'NumpadAdd']],
    ['zoomOut', 'oddal mapę i minimapę', 'fca', ['Minus', 'NumpadSubtract']],
    ['score', 'tabela graczy (przytrzymaj)', 'fca', ['KeyP'], ['P']],
    ['chatAll', 'czat do wszystkich', 'fca', ['Enter', 'NumpadEnter'], ['Enter']],
    ['chatTeam', 'czat do drużyny', 'fca', ['KeyT'], ['T']],
    ['voiceTeam', 'czat głosowy do drużyny (przytrzymaj)', 'fca', ['KeyV'], ['V']],
    ['voiceNear', 'czat głosowy do wszystkich w pobliżu (przytrzymaj)', 'fca', ['KeyZ'], ['Z']], // v74: było X, teraz tam jest laptop
    ['laptop', 'laptop złodziei: misje, napady i ekipa / tablet policji: zgłoszenia', 'fca', ['KeyX'], ['X']],
    ['bail', 'kaucja (złodzieje)', 'fca', ['KeyN'], ['N']], // było B, teraz tam jest taniec
  ]],
  ['Obraz gry', [
    ['quality', 'zmiana jakości grafiki w trakcie gry', 'fca', ['F8'], ['F8']],
    ['fps', 'licznik FPS, czasu klatki i draw calli', 'fca', ['F3'], ['F3']],
  ]],
];
export const ACTIONS = new Map(GROUPS.flatMap(([, list]) => list).map(([id, name, ctx, def, tok = []]) => [id, { id, name, ctx, def: [def[0] ?? null, def[1] ?? null], tok }]));
const TOKENS = new Map([...ACTIONS.values()].flatMap((a) => a.tok.map((t) => [t, a.id])));
// Tych klawiszy nie da się przypisać: Esc zamyka okna, resztę zabiera przeglądarka albo system.
export const RESERVED = /^(Escape|F5|F11|F12|Meta.*|OS.*|ContextMenu|PrintScreen|Fn.*|Unidentified|)$/;

// ---------------- aktualne przypisania
let src = null, binds = null, byCode = null, changed = null;
function load() {
  const s = settings().binds; if (binds && s === src) return;
  src = s; binds = new Map(); byCode = new Map(); changed = new Set();
  // Klawisz wybrany przez gracza ma pierwszeństwo przed domyślnym: gdy nowa wersja gry zajmie go inną czynnością, nie robi dwóch rzeczy naraz.
  const mine = [...ACTIONS.keys()].flatMap((id) => (Array.isArray(s?.[id]) ? s[id].filter((c) => typeof c === 'string').map((c) => [c, id]) : []));
  const free = (a) => (mine.length ? a.def.map((c) => (c && mine.some(([k, o]) => k === c && clash(a.id, o)) ? null : c)) : a.def);
  for (const a of ACTIONS.values()) {
    const own = s?.[a.id], b = Array.isArray(own) ? [0, 1].map((i) => (typeof own[i] === 'string' && !RESERVED.test(own[i]) ? own[i] : null)) : free(a);
    binds.set(a.id, b); if (b[0] !== a.def[0] || b[1] !== a.def[1]) changed.add(a.id);
    for (const c of b) if (c) { const l = byCode.get(c); if (!l) byCode.set(c, [a.id]); else if (!l.includes(a.id)) l.push(a.id); }
  }
}
const NONE = [];
export const bindsOf = (id) => { load(); return binds.get(id); };
export const actionsOf = (code) => { load(); return byCode.get(code) || NONE; };
export const isHeld = (keys, id) => { const b = bindsOf(id); return (b[0] != null && keys.has(b[0])) || (b[1] != null && keys.has(b[1])); };

// W helikopterze E to ruch w bok, a po wylądowaniu wysiadanie – ta para może mieć wspólny klawisz.
const PAIR = (a, b) => a === 'interact' && /^strafe/.test(b);
const clash = (a, b) => a !== b && !PAIR(a, b) && !PAIR(b, a) && [...ACTIONS.get(a).ctx].some((c) => ACTIONS.get(b).ctx.includes(c));

function save(map) {
  const out = {};
  for (const [id, b] of map) { const d = ACTIONS.get(id).def; if (b[0] !== d[0] || b[1] !== d[1]) out[id] = b; }
  setSetting('binds', out);
}
// Przypisuje klawisz. Czynność, która miała go do tej pory, dostaje w zamian stary klawisz, a gdy to niemożliwe – zostaje bez.
// Zwraca listę takich czynności: [{ id, code }], code = null oznacza puste pole.
export function assign(id, i, code) {
  load();
  const map = new Map([...binds].map(([k, b]) => [k, [...b]])), mine = map.get(id), old = mine[i], moved = [];
  if (code === old) return moved;
  mine[i] = code; if (code && mine[1 - i] === code) mine[1 - i] = null;
  if (code) for (const [o, b] of map) {
    if (!clash(id, o)) continue;
    for (let j = 0; j < 2; j++) {
      if (b[j] !== code) continue;
      b[j] = null;
      if (old && !b.includes(old) && ![...map].some(([q, qb]) => clash(o, q) && qb.includes(old))) b[j] = old;
      moved.push({ id: o, code: b[j] });
    }
  }
  save(map); return moved;
}
export const resetBinds = () => setSetting('binds', {});

// ---------------- nazwy klawiszy
const NAMES = {
  Space: 'Spacja', ShiftLeft: 'Shift', ShiftRight: 'Prawy Shift', ControlLeft: 'Ctrl', ControlRight: 'Prawy Ctrl', AltLeft: 'Alt', AltRight: 'Prawy Alt',
  CapsLock: 'Caps Lock', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', PageUp: 'Page Up', PageDown: 'Page Down',
  Equal: '+', Minus: '−', Comma: ',', Period: '.', Slash: '/', Backslash: '\\', IntlBackslash: '\\', Semicolon: ';', Quote: '\'', Backquote: '`', BracketLeft: '[', BracketRight: ']',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num −', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .', NumpadEnter: 'Num Enter',
  Mouse0: 'LPM', Mouse1: 'ŚPM', Mouse2: 'PPM', Mouse3: 'Mysz 4', Mouse4: 'Mysz 5',
};
export const keyName = (code) => (code ? tr(NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ')) : '—');
const first = (id) => { const b = bindsOf(id); return keyName(b[0] ?? b[1]); };
function slots() { // pasek: „1–5”, a po zmianie lista klawiszy
  const l = [1, 2, 3, 4, 5].map((n) => first(`slot${n}`)); return l.join('') === '12345' ? '1–5' : l.join(', ');
}
// Podmienia klawisze w gotowym (już przetłumaczonym) tekście. kbd = tekst jest w całości nazwą klawisza.
export function keyText(s, kbd = false) {
  if (typeof s !== 'string') return s;
  if (s.includes('‹')) s = s.replace(/‹(\w+)(\*?)›/g, (m, id, all) => (id === 'slots' ? slots() : !ACTIONS.has(id) ? m : all ? bindsOf(id).filter(Boolean).map(keyName).join('/') || '—' : first(id)));
  load(); if (!changed.size) return s;
  const own = (t) => { const id = TOKENS.get(t); return id && changed.has(id) ? first(id) : null; };
  if (kbd) return own(s.trim()) ?? s;
  return s.includes('[') ? s.replace(/\[([^[\]]{1,6})\]/g, (m, t) => { const k = own(t); return k == null ? m : `[${k}]`; }) : s;
}

// ---------------- mysz: przycisk udaje klawisz „Mouse0”–„Mouse4”
export const mouseKey = (e) => ({ code: `Mouse${e.button}`, target: e.target, repeat: false, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey, preventDefault: () => e.preventDefault() });

// ---------------- czekanie na klawisz w Ustawieniach
let stopCapture = null;
export const capturing = () => !!stopCapture;
export function cancelCapture() { stopCapture?.(); }
// done(code) – wybrany klawisz, done(null) – Delete (usuń), done(undefined) – anulowane, bad() – klawisz niedozwolony
export function capture(btn, done, bad) {
  cancelCapture();
  const ac = new AbortController(), on = (t, f) => window.addEventListener(t, f, { capture: true, signal: ac.signal });
  const eat = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
  const end = (code) => { stopCapture = null; ac.abort(); done(code); };
  stopCapture = () => end(undefined);
  on('keydown', (e) => { eat(e); if (e.repeat) return; if (e.code === 'Escape') end(undefined); else if (e.code === 'Delete') end(null); else if (RESERVED.test(e.code)) bad(); else end(e.code); });
  on('mousedown', (e) => {
    if (e.button === 0 && !btn.contains(e.target)) { end(undefined); return; } // kliknięcie obok = rezygnacja
    eat(e); const swallow = (ev) => { ev.preventDefault(); ev.stopImmediatePropagation(); }, late = new AbortController();
    for (const t of ['mouseup', 'click', 'auxclick', 'contextmenu']) window.addEventListener(t, swallow, { capture: true, signal: late.signal }); // bez menu, „wstecz” i ponownego kliknięcia
    window.addEventListener('mouseup', () => setTimeout(() => late.abort(), 60), { capture: true, once: true });
    end(`Mouse${e.button}`);
  });
  on('blur', (e) => { if (e.target === window) end(undefined); });
}
