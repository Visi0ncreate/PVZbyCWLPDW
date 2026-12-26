// v35: napisy w świecie gry. textSprite – małe tabliczki nad postaciami i punktami [E]; placeSign – duże znaki nad
// miastami, bazami, sklepami i napadami (pinezka z mapy + tablica ze ściętymi rogami); boardSprite – szyld nad witryną.
// v72: znaki, szyldy i tabliczki miejsc (world: true) są zawsze po angielsku, podpowiedzi i podpisy postaci – w języku gracza.
import { trWorld } from './tr.js';
import * as THREE from 'three';
import { pinImage } from './mapIcons.js';
import { parts, iconImage } from './uiIcons.js';

const F = (w, px) => `${w} ${px}px Rajdhani, system-ui, sans-serif`;
const cut = (x, a, b, w, h, c) => { x.beginPath(); x.moveTo(a + c, b); x.lineTo(a + w, b); x.lineTo(a + w, b + h - c); x.lineTo(a + w - c, b + h); x.lineTo(a, b + h); x.lineTo(a, b + c); x.closePath(); };
const meter = document.createElement('canvas').getContext('2d'), uiMeter = document.createElement('canvas').getContext('2d'); uiMeter.canvas.uiText = true;
const measure = (font, t, ls = 0, m = meter) => { m.font = font; return m.measureText(t).width + ls * t.length; };
function spaced(x, t, cx, y, ls) { x.letterSpacing = `${ls}px`; x.textAlign = 'center'; x.fillText(t, cx + ls / 2, y); x.letterSpacing = '0px'; }

export const UNLIT_WHITE = 0xdcdcdc; // v91: biel napisów bez oświetlenia – tuż pod progiem poświaty (BLOOM_AT), więc litery nie mają białej mgiełki
// Sprite z płótnem rysowanym od nowa, gdy doczyta się czcionka albo obrazek ikony.
let fonts = null;
const fontsReady = () => (fonts ||= document.fonts ? Promise.all([document.fonts.load('700 40px Rajdhani', 'AąŁż'), document.fonts.load('500 40px Rajdhani', 'AąŁż')]).then(() => true, () => false) : Promise.resolve(false));
function live(render, images = []) {
  const c = document.createElement('canvas'), s = new THREE.Sprite(new THREE.SpriteMaterial({ color: UNLIT_WHITE, depthWrite: false }));
  const draw = () => {
    render(c, s); const old = s.material.map, t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; s.material.map = t; if (old) old.dispose(); s.material.needsUpdate = !old; s.userData.onSign?.(t);
  };
  draw();
  if (!document.fonts?.check('700 40px Rajdhani', 'Ł')) fontsReady().then((ok) => ok && draw());
  for (const im of images) if (im && !im.complete) im.addEventListener('load', draw, { once: true });
  return s;
}

// Tabliczka: ciemny panel ze ściętymi rogami i kolorowym paskiem (kolor napisu). bg = null → sam napis z obrysem.
export function textSprite(text, { size = 48, color = '#fff', bg = 'rgba(0,0,0,0.55)', scale = 1, world = false } = {}) {
  const M = world ? meter : uiMeter, P = parts(text), IC = 1.25, wide = (f, px) => P.reduce((a, q) => a + (q.icon ? px * IC : measure(f, q, 0, M)), 0); // {nazwa} w tekście = ikona (uiIcons.js)
  return live((c, s) => {
    const k = 1.35, px = Math.round(size * k), f = F(700, px), tw = wide(f, px), w = Math.ceil(tw + px * 1.15), h = Math.round(px * 1.5); c.width = w; c.height = h; c.uiText = !world; const x = c.getContext('2d');
    if (bg) {
      cut(x, 1, 1, w - 2, h - 2, px * 0.32); const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(24,30,40,.92)'); g.addColorStop(1, 'rgba(8,11,16,.92)'); x.fillStyle = g; x.fill();
      if (bg !== 'rgba(0,0,0,0.55)') { x.save(); x.globalAlpha = 0.55; x.fillStyle = bg; x.fill(); x.restore(); }
      x.lineWidth = Math.max(1.5, px * 0.04); x.strokeStyle = 'rgba(255,255,255,.22)'; x.stroke(); x.save(); x.clip(); x.fillStyle = color; x.fillRect(0, 0, px * 0.13, h); x.restore();
    }
    x.font = f; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillStyle = color; x.lineWidth = px * 0.14; x.lineJoin = 'round'; x.strokeStyle = 'rgba(0,0,0,.7)';
    let at = (w - tw) / 2; const y = h / 2 + px * 0.04;
    for (const q of P) {
      if (q.icon) { const im = iconImage(q.icon); if (im.complete && im.naturalWidth) x.drawImage(im, at, (h - px * IC) / 2, px * IC, px * IC); at += px * IC; continue; }
      if (!bg) x.strokeText(q, at, y);
      x.fillText(q, at, y); at += measure(f, q, 0, M);
    }
    s.scale.set((w / h) * 2 * scale, 2 * scale, 1);
  }, P.filter((q) => q.icon).map((q) => iconImage(q.icon)));
}

// Znak miejsca: pinezka z mapy, nazwa wielkimi literami, podpis i strzałka w dół. scale = wysokość tablicy (m).
export function placeSign(name, { icon = null, sub = '', accent = '#f2b632', scale = 4 } = {}) {
  sub = trWorld(sub); const im = icon ? pinImage(icon) : null, T = trWorld(name).toLocaleUpperCase('pl');
  return live((c, s) => {
    const f1 = F(700, 92), f2 = F(700, 36), top = im ? 150 : 8, H = sub ? 176 : 132, w = Math.ceil(Math.max(measure(f1, T, 5), measure(f2, sub, 8) + 130, 200) + 110), h = top + H + 46; c.width = w; c.height = h; const x = c.getContext('2d'), m = w / 2;
    cut(x, 6, top, w - 12, H, 30); const g = x.createLinearGradient(0, top, 0, top + H); g.addColorStop(0, 'rgba(27,34,46,.94)'); g.addColorStop(1, 'rgba(9,12,18,.94)'); x.fillStyle = g; x.fill();
    x.save(); x.clip(); x.globalAlpha = 0.3; const q = x.createLinearGradient(0, 0, w, 0); q.addColorStop(0, accent); q.addColorStop(0.45, 'rgba(0,0,0,0)'); x.fillStyle = q; x.fillRect(0, top, w, H); x.globalAlpha = 1; x.fillStyle = accent; x.fillRect(0, top, w, 9); x.restore();
    cut(x, 6, top, w - 12, H, 30); x.lineWidth = 3; x.strokeStyle = 'rgba(255,255,255,.3)'; x.stroke();
    x.fillStyle = accent; x.beginPath(); x.moveTo(m - 28, top + H + 5); x.lineTo(m + 28, top + H + 5); x.lineTo(m, top + H + 38); x.closePath(); x.fill();
    x.textBaseline = 'middle'; x.font = f1; x.shadowColor = 'rgba(0,0,0,.8)'; x.shadowBlur = 10; x.shadowOffsetY = 4; x.fillStyle = '#fff'; spaced(x, T, m, top + 72, 5); x.shadowColor = 'transparent';
    if (sub) { x.font = f2; x.fillStyle = accent; spaced(x, sub, m, top + 141, 8); const sw = measure(f2, sub, 8) / 2 + 16; for (const k of [-1, 1]) x.fillRect(k < 0 ? m - sw - 44 : m + sw, top + 138, 44, 3); }
    if (im && im.complete && im.naturalWidth) x.drawImage(im, m - 74, 0, 148, 148);
    const u = scale / H; s.scale.set(w * u, h * u, 1); s.center.set(0.5, 0);
  }, im ? [im] : []);
}

// Szyld (kaseton) nad wejściem – tekst na kolorowym tle; w świecie wisi na ścianie (world.js → signBoard).
export function boardSprite(text, { color = '#1f6b3a', scale = 1 } = {}) {
  const T = trWorld(text).toLocaleUpperCase('pl');
  return live((c, s) => {
    const f = F(700, 92), w = Math.ceil(measure(f, T, 6)) + 120, h = 150; c.width = w; c.height = h; const x = c.getContext('2d');
    x.fillStyle = color; x.fillRect(0, 0, w, h); const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,255,.24)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.35)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.strokeStyle = 'rgba(0,0,0,.45)'; x.lineWidth = 12; x.strokeRect(0, 0, w, h); x.strokeStyle = 'rgba(255,240,200,.85)'; x.lineWidth = 3; x.strokeRect(13, 13, w - 26, h - 26);
    x.font = f; x.textBaseline = 'middle'; x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowOffsetY = 5; x.shadowBlur = 5; x.fillStyle = '#fffdf5'; spaced(x, T, w / 2, h / 2 + 5, 6); s.scale.set((w / h) * 2 * scale, 2 * scale, 1);
  });
}
