// v45: malowanie autobusów NPC – biały autokar (pgzk) i czerwono-żółty autobus miejski (mks). v72: bez nazw przewoźników.
// Bryły i kolory pól robi generator tools/cars/buses.mjs; numery, cienkie paski, tablice i wyświetlacz to jedno
// płótno na przewoźnika, rysowane tutaj i nakładane na siatkę „Livery” z pliku GLB.
import * as THREE from 'three';

// Pola płótna [x, y, szer., wys.] w pikselach – z tego samego układu korzysta generator przy liczeniu UV.
export const ATLAS = { w: 2048, h: 1024 };
export const RECT = { right: [0, 0, 2048, 320], left: [0, 320, 2048, 320], display: [0, 648, 1024, 160], rear: [1032, 648, 1008, 160], front: [0, 816, 768, 200], plate: [776, 816, 416, 92] };
// Pole boczne w metrach: od z0 (tył) do z1 (przód) i od y0 do y1 – 250 px na metr.
export const SIDE = { z0: -4.2, z1: 3.992, y0: 0.6, y1: 1.88 };

const BLUE = '#1f4fae', YELLOW = '#f2b51d', RED = '#cf2a27';
const font = (px, w = 700, it = '') => `${it} ${w} ${px}px Rajdhani, system-ui, sans-serif`;
const text = (x, t, a, b, f, c, align = 'left') => { x.font = f; x.fillStyle = c; x.textAlign = align; x.textBaseline = 'middle'; x.fillText(t, a, b); return x.measureText(t).width; };

const SIDE_ART = {
  // s: 1 = prawy bok (przód po prawej), -1 = lewy (rysunek odbity, napis nie)
  pgzk(x, W, s) {
    const X = (q) => (s > 0 ? q : W - q);
    [[YELLOW, 0, 1500], [RED, 13, 1690], [BLUE, 26, 1790]].forEach(([c, o, end], k) => { // z tyłu wysoko, przy logo schodzą skosem w dół
      x.strokeStyle = c; x.lineWidth = 7; x.lineJoin = 'miter'; x.beginPath(); x.moveTo(X(330), 82 + o); x.lineTo(X(700 - k * 26), 82 + o); x.lineTo(X(752 - k * 26), 158 + o); x.lineTo(X(end), 158 + o); x.stroke();
    });
  },
  mks(x, W, s) {
    const X = (q) => (s > 0 ? q : W - q), y = 178;
    text(x, '161', X(1370), y, font(74), '#17181a', 'center');
  },
};
const disc = (x, a, b, r) => { x.fillStyle = '#1c55a8'; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); };
function walker(x, a, b, r) { // piktogram pieszego
  disc(x, a, b, r * 1.5); x.save(); x.strokeStyle = x.fillStyle = '#fff'; x.lineWidth = r * 0.26; x.lineCap = x.lineJoin = 'round'; x.beginPath(); x.arc(a, b - r * 0.86, r * 0.2, 0, 7); x.fill();
  for (const q of [[[0, -0.45], [0, 0.2], [-0.36, 1]], [[0, 0.2], [0.36, 1]], [[-0.42, 0.15], [0, -0.42], [0.42, 0.15]]]) { x.beginPath(); q.forEach(([u, v], i) => (i ? x.lineTo(a + u * r, b + v * r) : x.moveTo(a + u * r, b + v * r))); x.stroke(); } x.restore();
}
function wheelchair(x, a, b, r) { // piktogram wózka
  disc(x, a, b, r * 1.5);
  x.save(); x.strokeStyle = x.fillStyle = '#fff'; x.lineWidth = r * 0.24; x.lineCap = x.lineJoin = 'round';
  x.beginPath(); x.arc(a - r * 0.1, b - r * 0.86, r * 0.17, 0, 7); x.fill();
  x.beginPath(); x.moveTo(a - r * 0.1, b - r * 0.5); x.lineTo(a - r * 0.05, b + r * 0.12); x.lineTo(a + r * 0.45, b + r * 0.12); x.lineTo(a + r * 0.68, b + r * 0.72); x.stroke();
  x.beginPath(); x.arc(a - r * 0.12, b + r * 0.3, r * 0.52, -0.1, 4.2); x.stroke(); x.restore();
}
function draw(x, kind) {
  x.clearRect(0, 0, ATLAS.w, ATLAS.h);
  const at = (k, f) => { const [a, b, w, h] = RECT[k]; x.save(); x.translate(a, b); x.beginPath(); x.rect(0, 0, w, h); x.clip(); f(w, h); x.restore(); };
  at('right', (w) => SIDE_ART[kind](x, w, 1)); at('left', (w) => SIDE_ART[kind](x, w, -1));
  at('display', (w, h) => { x.fillStyle = '#0a0b0d'; x.fillRect(0, 0, w, h); text(x, kind === 'mks' ? '3  HAWK CITY' : '7  SUNNY VALLEY', w / 2, h / 2 + 5, font(110), '#ffb52e', 'center'); });
  at('rear', (w, h) => { if (kind === 'mks') text(x, '161', w / 2, h / 2 + 4, font(110), '#17181a', 'center'); });
  at('front', (w, h) => {
    if (kind === 'mks') { walker(x, 60, h / 2, 34); wheelchair(x, 175, h / 2, 34); return text(x, '161', w - 110, h / 2 + 4, font(84), '#17181a', 'center'); }
    [YELLOW, RED, BLUE].forEach((c, k) => { x.fillStyle = c; x.fillRect(w * 0.2, 80 + k * 14, w * 0.6, 8); });
  });
  at('plate', (w, h) => { // numery zmyślone (jak przy innych autach w grze)
    x.fillStyle = '#111'; x.fillRect(0, 0, w, h); x.fillStyle = '#f4f4f0'; x.fillRect(4, 4, w - 8, h - 8); x.fillStyle = '#1d4aa8'; x.fillRect(4, 4, 38, h - 8);
    text(x, 'PL', 23, h - 24, font(24), '#fff', 'center'); text(x, kind === 'mks' ? 'PVZ 45M' : 'PVZ 45J', w / 2 + 19, h / 2 + 4, font(84), '#111', 'center');
  });
}
const mats = {};
export function busMaterial(kind) {
  if (mats[kind]) return mats[kind];
  const c = document.createElement('canvas'); c.width = ATLAS.w; c.height = ATLAS.h; const x = c.getContext('2d'); draw(x, kind);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.premultiplyAlpha = true; t.flipY = false; t.userData.shared = true;
  if (!document.fonts?.check(font(40), 'Ł')) document.fonts?.load(font(40), 'Łł').then(() => { draw(x, kind); t.needsUpdate = true; }, () => {});
  return (mats[kind] = new THREE.MeshStandardMaterial({ name: 'Livery', map: t, transparent: true, premultipliedAlpha: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4, roughness: 0.5, metalness: 0, envMapIntensity: 0.4 })); // słabsze odbicie nieba, żeby napisy nie bladły pod kątem
}
