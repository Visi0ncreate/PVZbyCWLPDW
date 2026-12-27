// v21: ikony mapy (pinezki) z obrazka Patryka – client/img/map/*.png (128×128, czubek pinezki na środku dolnej krawędzi).
// pin() rysuje ikonę tak, że czubek wskazuje punkt (0, 0) bieżącej transformacji.
const NAMES = ['baza', 'policja', 'misja', 'jubiler', 'maly-napad', 'sredni-napad', 'salon', 'sklep-bron', 'garaz']; // v24: + salon, sklep z bronią, garaż miejski
// v28: ikona misji ma tę samą wielkość co ikona jubilera (obie ×1.2 względem zwykłej pinezki).
export const JEWELER_PIN = 1.2;
export const MISSION_PIN = JEWELER_PIN;
const IMG = {};
for (const n of NAMES) { const im = new Image(); im.src = `img/map/${n}.png`; IMG[n] = im; }

export const pinImage = (name) => IMG[name]; // obrazek pinezki (znaki w świecie gry – signs.js)

let track = null;
export const trackPins = (list) => { track = list; }; // lista [x, y, wysokość] pinezek narysowanych od tej chwili (piksele płótna)

export function pin(ctx, name, size, { alpha = 1, grey = false, up = 0 } = {}) { // up – o ile pinezka stoi nad swoim miejscem
  if (track) { const t = ctx.getTransform(); track.push([t.e, t.f, size, up]); }
  const im = IMG[name]; if (!im || !im.complete || !im.naturalWidth) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  if (grey) ctx.filter = 'grayscale(1) brightness(0.8)';
  ctx.drawImage(im, -size / 2, -size, size, size);
  ctx.restore();
}

// Zwykły punkt trasy misji (bez emotek): pulsujący pierścień z kropką.
export function waypoint(ctx, k, col, now, alpha = 1) {
  ctx.save(); ctx.globalAlpha *= alpha;
  ctx.fillStyle = col; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5 * k;
  ctx.beginPath(); ctx.arc(0, 0, 3.5 * k, 0, 7); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = col; ctx.lineWidth = 2 * k;
  ctx.beginPath(); ctx.arc(0, 0, (7 + 2 * Math.sin(now * 4)) * k, 0, 7); ctx.stroke();
  ctx.restore();
}
