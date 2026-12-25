// v45: malowanie autobusów NPC – PGZK Jasiel (biały autokar) i MKS Jasło (czerwono-żółty autobus miejski).
// Bryły i kolory pól robi generator tools/cars/buses.mjs; napisy, cienkie paski, tablice i wyświetlacz to jedno
// płótno na przewoźnika, rysowane tutaj i nakładane na siatkę „Livery” z pliku GLB.
import * as THREE from 'three';

// Pola płótna [x, y, szer., wys.] w pikselach – z tego samego układu korzysta generator przy liczeniu UV.
export const ATLAS = { w: 2048, h: 1024 };
export const RECT = { right: [0, 0, 2048, 320], left: [0, 320, 2048, 320], display: [0, 648, 1024, 160], rear: [1032, 648, 1008, 160], front: [0, 816, 768, 200], plate: [776, 816, 416, 92] };
// Pole boczne w metrach: od z0 (tył) do z1 (przód) i od y0 do y1 – 250 px na metr.
export const SIDE = { z0: -4.2, z1: 3.992, y0: 0.6, y1: 1.88 };

const NAVY = '#1d2f86', BLUE = '#1f4fae', YELLOW = '#f2b51d', RED = '#cf2a27';
const font = (px, w = 700, it = '') => `${it} ${w} ${px}px Rajdhani, system-ui, sans-serif`;
const text = (x, t, a, b, f, c, align = 'left') => { x.font = f; x.fillStyle = c; x.textAlign = align; x.textBaseline = 'middle'; x.fillText(t, a, b); return x.measureText(t).width; };

// Znak PGZK: trójkąt w lewo (niebieski z żółtym środkiem) i nazwa – gruby skrót, lekka kursywa.
function pgzkLogo(x, a, b, s) {
  const tri = (c, k, o) => { x.fillStyle = c; x.beginPath(); x.moveTo(a + o, b); x.lineTo(a + o + 0.62 * s * k, b - 0.42 * s * k); x.lineTo(a + o + 0.62 * s * k, b + 0.42 * s * k); x.closePath(); x.fill(); };
  tri(BLUE, 1, 0); tri(YELLOW, 0.62, 0.22 * s);
  let p = a + 0.85 * s; p += text(x, 'PGZK', p, b + s * 0.04, font(s * 1.12), NAVY) + s * 0.28;
  return p + text(x, 'Jasiel', p, b + s * 0.04, font(s * 1.12, 500, 'italic'), NAVY) - a;
}
const SIDE_ART = {
  // s: 1 = prawy bok (przód po prawej), -1 = lewy (rysunek odbity, napis nie)
  pgzk(x, W, s) {
    const X = (q) => (s > 0 ? q : W - q);
    [[YELLOW, 0, 1500], [RED, 13, 1690], [BLUE, 26, 1790]].forEach(([c, o, end], k) => { // z tyłu wysoko, przy logo schodzą skosem w dół
      x.strokeStyle = c; x.lineWidth = 7; x.lineJoin = 'miter'; x.beginPath(); x.moveTo(X(330), 82 + o); x.lineTo(X(700 - k * 26), 82 + o); x.lineTo(X(752 - k * 26), 158 + o); x.lineTo(X(end), 158 + o); x.stroke();
    });
    const w = pgzkLogo(document.createElement('canvas').getContext('2d'), 0, 0, 84);
    pgzkLogo(x, s > 0 ? 800 : W - 800 - w, 92, 84);
  },
  mks(x, W, s) {
    const X = (q) => (s > 0 ? q : W - q), y = 178;
    text(x, 'MKS Jasło', X(1100), y, font(74), '#17181a', 'center'); text(x, '161', X(1370), y, font(74), '#17181a', 'center');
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
  at('display', (w, h) => { x.fillStyle = '#0a0b0d'; x.fillRect(0, 0, w, h); text(x, kind === 'mks' ? '3  JASTRZĘBIE MIASTO' : 'PGZK  JASIEL', w / 2, h / 2 + 5, font(kind === 'mks' ? 96 : 118), '#ffb52e', 'center'); });
  at('rear', (w, h) => { if (kind === 'mks') text(x, 'MKS Jasło', w / 2, h / 2 + 4, font(140), '#17181a', 'center'); else { const q = pgzkLogo(document.createElement('canvas').getContext('2d'), 0, 0, 110); pgzkLogo(x, (w - q) / 2, h / 2, 110); } });
  at('front', (w, h) => {
    if (kind === 'mks') { walker(x, 60, h / 2, 34); wheelchair(x, 175, h / 2, 34); return text(x, 'MKS Jasło', w / 2 + 120, h / 2 + 4, font(104), '#17181a', 'center'); }
    const q = pgzkLogo(document.createElement('canvas').getContext('2d'), 0, 0, 92); pgzkLogo(x, (w - q) / 2, 70, 92);
    [YELLOW, RED, BLUE].forEach((c, k) => { x.fillStyle = c; x.fillRect((w - q) / 2, 136 + k * 13, q, 7); });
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
