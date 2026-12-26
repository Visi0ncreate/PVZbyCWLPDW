// v81: jeden atlas z nadrukami rekwizytów ulic: drzwiczki szafek i skrytek, etykiety pojemników, szyby i rozkład wiaty, plakaty,
// chorągwie, ogłoszenia. Rysowany w kodzie. Pola szare mnoży kolor bryły, kolorowe kładzie się na biało. Napisy po angielsku, jak na wszystkich modelach.
import * as THREE from 'three';

const S = 2048, FONT = 'Rajdhani, system-ui, sans-serif';
export const DECAL = {
  parcel: [0, 0, 1024, 720], parcelSide: [1024, 0, 220, 720], cabinet: [1248, 0, 448, 520], cabinetSide: [1700, 0, 160, 520],
  plastic: [0, 736, 340, 340], paper: [350, 736, 340, 340], glass: [700, 736, 340, 340], bin: [1056, 736, 512, 384], wheelie: [1580, 736, 256, 400], lid: [1846, 736, 196, 196],
  pane: [0, 1100, 480, 540], timetable: [490, 1100, 256, 352], fascia: [760, 1136, 1024, 64], hatch: [1800, 1150, 110, 260], reflector: [1920, 1150, 96, 160], plate: [1920, 1330, 96, 64],
  post0: [0, 1660, 180, 370], post1: [190, 1660, 180, 370], post2: [380, 1660, 180, 370], post3: [570, 1660, 180, 370], post4: [760, 1660, 180, 370],
  cloth: [950, 1660, 180, 370], crest: [1140, 1660, 180, 180], volt: [1140, 1850, 180, 180], note0: [760, 1220, 150, 200], note1: [920, 1220, 150, 200], note2: [1080, 1220, 150, 200], note3: [1240, 1220, 150, 200],
  shrine: [1330, 1660, 180, 266], stone: [1520, 1660, 180, 266], barrier: [760, 1440, 512, 128], tag: [1300, 1580, 146, 70], white: [2016, 2016, 32, 32],
};
// [u0, v0, u1, v1] pola; 2 piksele zapasu na brzegach
export const decalUV = (k) => { const [x, y, w, h] = DECAL[k]; return [(x + 2) / S, 1 - (y + h - 2) / S, (x + w - 2) / S, 1 - (y + 2) / S]; };
export const WHITE_UV = [(2016 + 16) / S, 1 - (2016 + 16) / S];

let TEX = null;
export function decalTexture() {
  if (TEX) return TEX;
  const cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d'); let seed = 97;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, R = (a, b) => a + (b - a) * rnd(), g = (v, a = 1) => `rgba(${v},${v},${v},${a})`;
  const cell = (k, fn) => { const [cx, cy, w, h] = DECAL[k]; x.save(); x.beginPath(); x.rect(cx, cy, w, h); x.clip(); x.translate(cx, cy); fn(w, h); x.restore(); };
  const rect = (a, b, w, h, c) => { x.fillStyle = c; x.fillRect(a, b, w, h); }, rr = (a, b, w, h, r, c, st, lw = 2) => { x.beginPath(); x.roundRect(a, b, w, h, r); if (c) { x.fillStyle = c; x.fill(); } if (st) { x.strokeStyle = st; x.lineWidth = lw; x.stroke(); } };
  const disc = (a, b, r, c) => { x.beginPath(); x.arc(a, b, r, 0, 7); x.fillStyle = c; x.fill(); }, line = (a, b, c, d, st, lw = 2) => { x.strokeStyle = st; x.lineWidth = lw; x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke(); };
  const poly = (p, c) => { x.beginPath(); p.forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](...q)); x.closePath(); x.fillStyle = c; x.fill(); };
  const text = (s, a, b, px, c, max, al = 'center', wt = 700) => { x.font = `${wt} ${px}px ${FONT}`; x.textAlign = al; x.textBaseline = 'middle'; x.fillStyle = c; x.fillText(s, a, b, max); };
  const fade = (a, b, w, h, c0, c1, side = false) => { const q = side ? x.createLinearGradient(a, 0, a + w, 0) : x.createLinearGradient(0, b, 0, b + h); q.addColorStop(0, c0); q.addColorStop(1, c1); x.fillStyle = q; x.fillRect(a, b, w, h); };
  const dirt = (w, h, n = 24, a = 0.1) => { for (let i = 0; i < n; i++) { const px = R(0, w), py = R(0, h * 0.7), l = R(30, h * 0.45); fade(px, py, R(2, 8), l, `rgba(50,42,32,${a})`, 'rgba(50,42,32,0)'); } for (let i = 0; i < n * 12; i++) rect(R(0, w), R(0, h), R(1, 3), R(1, 3), g(rnd() < 0.5 ? 0 : 255, 0.07)); };
  // tłoczony panel: jasna krawędź z góry i lewej, ciemna z dołu i prawej
  const panel = (a, b, w, h, r, c) => { rr(a - 2, b - 2, w + 4, h + 4, r + 2, 'rgba(0,0,0,.6)'); rr(a, b, w, h, r, c); x.save(); x.beginPath(); x.roundRect(a, b, w, h, r); x.clip(); fade(a, b, w, h, 'rgba(255,255,255,.2)', 'rgba(0,0,0,.14)'); line(a, b + 1.5, a + w, b + 1.5, 'rgba(255,255,255,.75)', 3); line(a + 1.5, b, a + 1.5, b + h, 'rgba(255,255,255,.4)', 3); line(a, b + h - 1.5, a + w, b + h - 1.5, 'rgba(0,0,0,.35)', 3); line(a + w - 1.5, b, a + w - 1.5, b + h, 'rgba(0,0,0,.25)', 3); x.restore(); };
  const louvre = (a, b, w, n, p = 15) => { for (let i = 0; i < n; i++) { rr(a, b + i * p, w, p * 0.55, 3, 'rgba(18,20,20,.85)'); line(a + 2, b + i * p + p * 0.62, a + w - 2, b + i * p + p * 0.62, 'rgba(255,255,255,.55)', 2); } };
  const screw = (a, b, r = 5) => { disc(a + 1, b + 1.5, r, 'rgba(0,0,0,.45)'); disc(a, b, r, '#a9adad'); line(a - r * 0.6, b - r * 0.4, a + r * 0.6, b + r * 0.4, 'rgba(0,0,0,.6)', 1.6); };
  const bars = (a, b, w, h) => { rect(a, b, w, h, '#fff'); for (let q = a + 4; q < a + w - 5;) { const l = R(1, 4); rect(q, b + 3, l, h - 6, '#111'); q += l + R(1.5, 4); } };
  const recycleMark = (cx, cy, r, c) => { for (let k = 0; k < 3; k++) { x.save(); x.translate(cx, cy); x.rotate(k * Math.PI * 2 / 3); x.strokeStyle = c; x.lineWidth = r * 0.3; x.beginPath(); x.moveTo(-r * 0.42, -r * 0.62); x.lineTo(r * 0.3, -r * 0.62); x.stroke(); poly([[r * 0.24, -r * 0.98], [r * 0.24, -r * 0.26], [r * 0.72, -r * 0.62]], c); x.restore(); } };

  x.clearRect(0, 0, S, S); rect(DECAL.white[0], DECAL.white[1], 32, 32, '#fff');
  // ---------------- paczkomat: skrytki po bokach, pośrodku ekran, klawiatura i czytnik
  cell('parcel', (w, h) => {
    rect(0, 0, w, h, '#f2b61f'); fade(0, 0, w, h, 'rgba(255,255,255,.12)', 'rgba(90,50,0,.2)'); rect(0, h - 26, w, 26, '#3a3d40');
    const col = [18, 208, 640, 830]; let no = 1;
    for (const [i, a] of col.entries()) { let b = 16; for (const q of [[150, 92, 92, 150, 92, 92], [92, 92, 208, 92, 92, 92], [92, 150, 92, 92, 150, 92], [208, 92, 92, 92, 92, 92]][i]) {
      const hh = Math.min(q, h - 42 - b) - 7; if (hh < 40) break; panel(a, b, 176, hh, 5, (no * 7) % 3 ? '#e8e6de' : '#dcd9cf');
      rr(a + 150, b + hh / 2 - 15, 13, 30, 4, '#2b2f33'); rect(a + 154, b + hh / 2 - 8, 4, 8, '#cfd4d8'); text(String(no).padStart(2, '0'), a + 26, b + 22, 22, '#6c6a62', 40); disc(a + 14, b + hh - 13, 4, no % 4 ? '#4b8f4b' : '#b9402f'); b += hh + 7; no++;
    } }
    rect(398, 0, 228, h - 26, '#262b31'); fade(398, 0, 228, h - 26, 'rgba(255,255,255,.1)', 'rgba(0,0,0,.2)', true); line(399, 0, 399, h, 'rgba(255,255,255,.25)', 2);
    rr(414, 22, 196, 62, 8, '#f2b61f'); text('PARCEL', 512, 44, 38, '#1c1f23', 180); text('24 / 7', 512, 71, 21, '#1c1f23', 180);
    rr(420, 106, 184, 166, 8, '#0c1013', '#59616a', 5); fade(430, 116, 164, 146, '#1f6f9d', '#0f3b5c'); text('WELCOME', 512, 144, 26, '#fff', 150); rr(446, 166, 132, 32, 6, '#f2b61f'); text('COLLECT', 512, 183, 21, '#1c1f23', 120); rr(446, 206, 132, 32, 6, '#e8eef2'); text('SEND', 512, 223, 21, '#1c1f23', 120); poly([[430, 116], [500, 116], [440, 262], [430, 262]], 'rgba(255,255,255,.09)');
    rr(430, 292, 98, 124, 6, '#3b4249', '#14171a', 3); for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) { rr(439 + c * 28, 301 + r * 28, 23, 23, 4, '#b9c0c6', '#22262a', 1.5); text('123456789*0#'[r * 3 + c], 450.5 + c * 28, 313.5 + r * 28, 17, '#1c1f23', 20); }
    rr(544, 292, 56, 58, 6, '#111', '#59616a', 3); rect(552, 316, 40, 6, '#d8281e'); rr(544, 364, 56, 52, 6, '#59616a'); rect(551, 386, 42, 7, '#0a0c0e');
    rr(430, 440, 168, 20, 4, '#0a0c0e', '#59616a', 3); for (const [i, s] of ['SCAN CODE', 'OPEN DOOR', 'TAKE PARCEL'].entries()) { disc(444, 500 + i * 36, 13, '#f2b61f'); text(String(i + 1), 444, 501 + i * 36, 20, '#1c1f23', 20); text(s, 466, 501 + i * 36, 20, '#e8eef2', 136, 'left'); }
    louvre(440, 622, 148, 4, 14); dirt(w, h, 30, 0.09);
  });
  cell('parcelSide', (w, h) => { rect(0, 0, w, h, '#f2b61f'); fade(0, 0, w, h, 'rgba(255,255,255,.12)', 'rgba(90,50,0,.2)'); rect(0, h - 26, w, 26, '#3a3d40'); panel(16, 16, w - 32, h - 62, 8, '#f0b21a'); x.save(); x.translate(w / 2, h * 0.52); x.rotate(-Math.PI / 2); text('PARCEL 24/7', 0, 0, 74, '#1c1f23', 460); x.restore(); louvre(50, 36, 120, 5, 15); for (const a of [28, w - 28]) for (const b of [28, h - 58]) screw(a, b); dirt(w, h, 16, 0.1); });
  // ---------------- szafka elektryczna: dwoje drzwi, zawiasy, kratki, zamek, naklejki
  cell('cabinet', (w, h) => {
    rect(0, 0, w, h, '#b7bbb5'); for (const [i, a] of [10, w / 2 + 3].entries()) {
      const pw = w / 2 - 13; panel(a, 10, pw, h - 20, 5, '#c3c7c1'); rr(a + 16, 88, pw - 32, h - 190, 6, null, 'rgba(0,0,0,.2)', 4); rr(a + 18, 91, pw - 34, h - 192, 6, null, 'rgba(255,255,255,.4)', 2); louvre(a + 34, 30, pw - 68, 3); louvre(a + 34, h - 78, pw - 68, 3);
      for (const b of [54, h / 2, h - 60]) { rr(i ? a + pw - 6 : a - 4, b, 10, 34, 3, '#8d918c', 'rgba(0,0,0,.5)', 1.5); }
    }
    rr(w / 2 + 20, h / 2 - 34, 22, 74, 5, '#4a4f50', 'rgba(0,0,0,.6)', 2); rr(w / 2 + 26, h / 2 - 26, 10, 38, 4, '#c9cdcd'); disc(w / 2 + 31, h / 2 + 26, 5, '#111');
    rr(w / 2 + 70, 120, 100, 56, 4, '#f4f4ee', 'rgba(0,0,0,.4)', 2); text('POWER GRID', w / 2 + 120, 137, 18, '#22303a', 92); text('No. 4-017', w / 2 + 120, 159, 17, '#22303a', 92, 'center', 500);
    x.save(); x.translate(w * 0.66, h * 0.66); x.rotate(-0.12); x.lineCap = x.lineJoin = 'round'; x.strokeStyle = 'rgba(35,75,130,.75)'; x.lineWidth = 8; x.beginPath(); x.moveTo(-52, 22); x.lineTo(-34, -26); x.lineTo(-14, 20); x.lineTo(6, -28); x.bezierCurveTo(50, -40, 40, 8, 8, 2); x.lineTo(46, 26); x.stroke(); x.restore(); // bazgroł sprayem
    rr(40, h * 0.62, 74, 52, 2, 'rgba(235,232,220,.9)'); poly([[82, h * 0.62], [114, h * 0.62], [114, h * 0.62 + 30]], '#b7bbb5'); for (let i = 0; i < 4; i++) rect(47, h * 0.62 + 10 + i * 10, R(26, 46), 3, '#8c8c86'); // naddarte ogłoszenie
    dirt(w, h, 34, 0.13); fade(0, h - 70, w, 70, 'rgba(80,62,40,0)', 'rgba(80,62,40,.3)');
  });
  cell('cabinetSide', (w, h) => { rect(0, 0, w, h, '#b7bbb5'); panel(10, 10, w - 20, h - 20, 5, '#bfc3bd'); louvre(34, 40, w - 68, 7); for (const a of [22, w - 22]) for (const b of [24, h - 24]) screw(a, b, 4); dirt(w, h, 14, 0.14); });
  cell('volt', (w) => { x.lineJoin = 'round'; rr(0, 0, w, w, 0, '#f2c01c'); x.beginPath(); x.moveTo(w / 2, 14); x.lineTo(w - 14, w - 42); x.lineTo(14, w - 42); x.closePath(); x.lineWidth = 11; x.strokeStyle = '#15181b'; x.stroke(); poly([[98, 42], [70, 92], [90, 92], [80, 130], [112, 80], [92, 80], [106, 42]], '#15181b'); rect(0, w - 32, w, 32, '#15181b'); text('HIGH VOLTAGE', w / 2, w - 15, 24, '#f2c01c', w - 16); });
  // ---------------- pojemniki na surowce (kolor z bryły bierze tło; tu pełne barwy)
  for (const [k, c, s, sub] of [['plastic', '#eab91f', 'PLASTIC', 'bottles · cans · packaging'], ['paper', '#1f6fb5', 'PAPER', 'newspapers · cardboard'], ['glass', '#2f8f4e', 'GLASS', 'bottles · jars']]) cell(k, (w, h) => {
    rect(0, 0, w, h, c); fade(0, 0, w, h, 'rgba(255,255,255,.12)', 'rgba(0,0,0,.24)'); for (const a of [14, 40, w - 52, w - 26]) { rr(a, 24, 12, h - 48, 6, 'rgba(255,255,255,.16)'); line(a + 13, 28, a + 13, h - 28, 'rgba(0,0,0,.3)', 3); } rr(4, 4, w - 8, h - 8, 10, null, 'rgba(255,255,255,.18)', 3);
    rr(74, 26, w - 148, 58, 10, 'rgba(0,0,0,.55)'); rr(82, 34, w - 164, 42, 8, '#0b0d0f'); for (let i = 0; i < 9; i++) line(94 + i * 19, 36, 94 + i * 19, 76, 'rgba(70,74,78,.9)', 5); // wrzut z gumową kurtyną
    rr(74, 104, w - 148, 172, 8, '#f6f5ef', 'rgba(0,0,0,.35)', 2); recycleMark(w / 2, 158, 40, c); text(s, w / 2, 222, 46, '#1c2226', w - 170); text(sub, w / 2, 254, 17, '#4c555b', w - 168, 'center', 600); rr(w / 2 - 34, h - 48, 68, 16, 6, 'rgba(0,0,0,.45)'); dirt(w, h, 24, 0.16); fade(0, h - 60, w, 60, 'rgba(60,46,30,0)', 'rgba(60,46,30,.35)');
  });
  cell('bin', (w, h) => { // owija się dookoła: pionowe listwy, obręcze, tabliczki
    rect(0, 0, w, h, g(150)); const n = 24; for (let i = 0; i < n; i++) { const a = i * w / n, v = 218 + ((i * 37) % 5) * 7; rect(a + 2, 0, w / n - 5, h, g(v)); fade(a + 2, 0, w / n - 5, h, 'rgba(255,255,255,.3)', 'rgba(0,0,0,.3)', true); rect(a - 2, 0, 4, h, g(24, 0.9)); }
    for (const b of [22, h - 46]) { rect(0, b, w, 24, g(120)); line(0, b + 2, w, b + 2, g(250, 0.8), 3); line(0, b + 24, w, b + 24, g(0, 0.6), 4); for (let i = 0; i < n; i += 2) disc((i + 0.5) * w / n, b + 12, 4, g(225)); }
    for (const a of [w * 0.25, w * 0.75]) { rr(a - 48, 120, 96, 110, 8, '#f3f2ec', g(20, 0.7), 4); x.save(); disc(a, 150, 9, '#1f2a24'); poly([[a - 11, 162], [a + 7, 162], [a + 10, 190], [a - 12, 190]], '#1f2a24'); line(a + 6, 166, a + 28, 180, '#1f2a24', 6); rect(a + 20, 188, 22, 26, '#1f2a24'); line(a - 7, 188, a - 9, 218, '#1f2a24', 7); line(a + 4, 188, a + 7, 218, '#1f2a24', 7); x.restore(); } dirt(w, h, 40, 0.14);
  });
  cell('wheelie', (w, h) => { rect(0, 0, w, h, g(222)); fade(0, 0, w, h, g(255, 0.3), g(0, 0.25)); for (const a of [24, w - 40]) { rr(a, 60, 16, h - 110, 8, g(250, 0.55)); line(a + 17, 66, a + 17, h - 56, g(0, 0.4), 4); } rr(56, 74, w - 112, 78, 10, null, g(0, 0.4), 5); rr(58, 77, w - 114, 76, 10, null, g(255, 0.5), 2); recycleMark(w / 2, 112, 26, g(255, 0.9)); rr(20, 8, w - 40, 20, 8, g(120, 0.8)); dirt(w, h, 26, 0.2); fade(0, h - 80, w, 80, 'rgba(60,46,30,0)', 'rgba(60,46,30,.4)'); });
  cell('tag', (w, h) => { rr(0, 0, w, h, 0, '#f4f3ec', g(0, 0.5), 5); text('No. 27', w / 2, 27, 42, '#22282c', 130); text('WASTE SERVICE', w / 2, 55, 19, '#22282c', 134); dirt(w, h, 8, 0.2); });
  cell('lid', (w, h) => { rect(0, 0, w, h, g(215)); for (let i = 0; i < 6; i++) { rr(20 + i * 27, 22, 15, h - 44, 7, g(250)); line(36 + i * 27, 26, 36 + i * 27, h - 24, g(60, 0.7), 4); } rr(6, 6, w - 12, h - 12, 12, null, g(255, 0.7), 4); dirt(w, h, 8, 0.2); for (let i = 0; i < 16; i++) disc(R(8, w), R(8, h), R(2, 7), 'rgba(170,150,110,.28)'); });
  // ---------------- wiata: szyba z odbiciami i paskiem ostrzegawczym (przezroczysta), rozkład, daszek
  cell('pane', (w, h) => {
    x.clearRect(0, 0, w, h); rect(0, 0, w, h, 'rgba(176,205,214,.26)'); for (const [a, l] of [[40, 70], [150, 26], [300, 100], [430, 18]]) poly([[a + 150, 0], [a + 150 + l, 0], [a + l - 90, h], [a - 90, h]], 'rgba(255,255,255,.17)');
    for (const b of [h * 0.42, h * 0.49]) for (let a = 12; a < w; a += 24) disc(a, b, 6.5, 'rgba(246,250,252,.88)'); fade(0, h - 90, w, 90, 'rgba(120,112,96,0)', 'rgba(120,112,96,.5)'); for (let i = 0; i < 60; i++) { const a = R(0, w), b = R(0, h * 0.7); fade(a, b, 2, R(20, 120), 'rgba(235,240,240,.3)', 'rgba(235,240,240,0)'); }
    rr(0, 0, w, h, 0, null, 'rgba(70,86,92,.95)', 14); for (const a of [26, w - 26]) for (const b of [30, h - 30]) { disc(a, b, 13, '#7d868c'); disc(a, b, 5, '#30363a'); }
  });
  cell('timetable', (w, h) => { rect(0, 0, w, h, '#30363c'); rr(10, 10, w - 20, h - 20, 4, '#f7f6f0'); rect(10, 10, w - 20, 48, '#0b57a4'); text('BUS TIMETABLE', w / 2, 35, 30, '#fff', w - 40); for (const [i, n] of ['4', '12', 'N1'].entries()) { const b = 70 + i * 88; rr(20, b, 46, 30, 4, ['#c0392b', '#2f8f4e', '#33383d'][i]); text(n, 43, b + 16, 25, '#fff', 42); rect(74, b + 12, 150, 5, '#9aa3ab'); for (let r = 0; r < 4; r++) for (let c = 0; c < 8; c++) text(`${6 + c * 2}:${String((r * 15 + i * 7 + c) % 60).padStart(2, '0')}`, 32 + c * 27.5, b + 44 + r * 11, 11, '#30363c', 25, 'center', 600); } fade(10, 10, w - 20, h - 20, 'rgba(255,255,255,.3)', 'rgba(255,255,255,0)'); });
  cell('fascia', (w, h) => { rect(0, 0, w, h, '#0b57a4'); fade(0, 0, w, h, 'rgba(255,255,255,.22)', 'rgba(0,0,0,.28)'); rect(0, h - 11, w, 6, '#f2c230'); text('BUS STOP', 90, 29, 46, '#fff', 300, 'left'); for (let i = 0; i < 9; i++) line(330 + i * 30, 12, 344 + i * 30, 29, 'rgba(255,255,255,.75)', 7), line(344 + i * 30, 29, 330 + i * 30, 46, 'rgba(255,255,255,.75)', 7); text('CITY TRANSPORT', w - 40, 29, 34, '#dcebf8', 320, 'right'); dirt(w, h, 60, 0.12); });
  // ---------------- drobiazgi
  cell('hatch', (w, h) => { rect(0, 0, w, h, g(205)); rr(8, 8, w - 16, h - 16, 10, g(238), g(10, 0.9), 6); disc(w / 2, 36, 9, g(110)); disc(w / 2, h - 36, 9, g(110)); poly([[62, 78], [38, 130], [54, 130], [44, 172], [74, 116], [57, 116], [68, 78]], '#f2c01c'); });
  cell('reflector', (w, h) => { rect(0, 0, w, h, '#e2381c'); for (let j = 0; j < 14; j++) for (let i = -1; i < 9; i++) { x.beginPath(); for (let k = 0; k < 6; k++) x[k ? 'lineTo' : 'moveTo'](i * 13 + (j % 2) * 6.5 + Math.cos(k * 1.0472 + 0.5236) * 6, j * 11.5 + Math.sin(k * 1.0472 + 0.5236) * 6); x.closePath(); x.fillStyle = (i + j) % 3 ? '#ff5a35' : '#ff8a5c'; x.fill(); } });
  cell('plate', (w, h) => { rr(0, 0, w, h, 0, '#f4f3ec', '#b3261e', 8); text('H 100', w / 2, 24, 28, '#b3261e', 80); text('5.0   2.4', w / 2, 47, 18, '#22282c', 80); });
  const POST = [
    (w, h) => { rect(0, 0, w, h, '#c0392b'); disc(w / 2, 130, 70, '#f4d35e'); poly([[60, 190], [90, 80], [120, 190]], '#1d1f22'); text('LIVE', w / 2, 240, 74, '#fff', w - 20); text('CITY FESTIVAL', w / 2, 290, 28, '#f4d35e', w - 20); text('SATURDAY 20:00', w / 2, 330, 22, '#fff', w - 20); },
    (w, h) => { fade(0, 0, w, h, '#0f2350', '#f08a3c'); disc(w / 2, 210, 48, '#ffd88a'); for (let i = 0; i < 9; i++) rect(i * 21, 250 - ((i * 53) % 90), 17, 200, '#0b1226'); text('NIGHT', w / 2, 50, 58, '#fff', w - 20); text('CHASE', w / 2, 98, 58, '#ffd88a', w - 20); text('IN CINEMAS', w / 2, 342, 26, '#fff', w - 20); },
    (w, h) => { rect(0, 0, w, h, '#1f6fb5'); for (let i = 0; i < 5; i++) { x.beginPath(); x.ellipse(w / 2, 170, 20 + i * 14, 78, i * 0.6, 0, 7); x.strokeStyle = '#fff'; x.lineWidth = 5; x.stroke(); } text('SCIENCE', w / 2, 290, 46, '#fff', w - 16); text('MUSEUM · FREE ENTRY', w / 2, 330, 21, '#d8ecfb', w - 16); },
    (w, h) => { rect(0, 0, w, h, '#f4efe2'); text('CIRCUS', w / 2, 46, 56, '#b3261e', w - 16); for (let i = 0; i < 8; i++) poly([[w / 2, 80], [10 + i * 20, 230], [30 + i * 20, 230]], i % 2 ? '#f2c230' : '#b3261e'); rect(16, 230, w - 32, 50, '#b3261e'); poly([[w / 2 - 18, 280], [w / 2, 236], [w / 2 + 18, 280]], '#2a1612'); text('ONE WEEK ONLY', w / 2, 326, 26, '#2a1612', w - 16); },
    (w, h) => { rect(0, 0, w, h, '#2f8f4e'); disc(w / 2, 150, 66, '#fff'); for (let k = 0; k < 5; k++) { const a = k * 1.2566 - 1.5708; line(w / 2, 150, w / 2 + Math.cos(a) * 64, 150 + Math.sin(a) * 64, '#1d1f22', 5); disc(w / 2 + Math.cos(a) * 60, 150 + Math.sin(a) * 60, 12, '#1d1f22'); } disc(w / 2, 150, 20, '#1d1f22'); text('CITY CUP', w / 2, 270, 46, '#fff', w - 16); text('FINAL · STADIUM', w / 2, 316, 26, '#f4d35e', w - 16); },
  ];
  POST.forEach((fn, k) => cell('post' + k, (w, h) => { fn(w, h); for (let i = 0; i < 14; i++) { const a = R(0, w), b = R(0, h); line(a, b, a + R(-40, 40), b + R(20, 90), g(rnd() < 0.5 ? 255 : 0, 0.13), 2); } rr(0, 0, w, h, 0, null, 'rgba(240,238,228,.8)', 8); poly([[w, h], [w - R(16, 34), h], [w, h - R(16, 34)]], '#cfc8b6'); }));
  cell('cloth', (w, h) => { rect(0, 0, w, h, g(222)); for (let a = 0; a < w; a++) rect(a, 0, 1.5, h, a % 46 < 23 ? g(255, 0.02 * (a % 23)) : g(0, 0.016 * (a % 23))); for (let b = 0; b < h; b += 3) rect(0, b, w, 1, g(0, 0.07)); for (const b of [8, h - 14]) line(0, b, w, b, g(255, 0.8), 3); rect(0, h * 0.36, w, 4, '#ffe9a8'); rect(0, h * 0.66, w, 4, '#ffe9a8'); });
  cell('crest', (w, h) => { x.clearRect(0, 0, w, h); rect(0, 0, w, h, '#f4efe0'); x.beginPath(); x.moveTo(34, 22); x.lineTo(w - 34, 22); x.lineTo(w - 34, 96); x.quadraticCurveTo(w - 36, 146, w / 2, 166); x.quadraticCurveTo(36, 146, 34, 96); x.closePath(); x.fillStyle = '#e9b41c'; x.fill(); x.lineWidth = 7; x.strokeStyle = '#3a2f14'; x.stroke(); for (const a of [56, 80, 104]) rect(a, 54, 20, 64, '#3a2f14'); poly([[50, 54], [66, 34], [82, 54]], '#3a2f14'); poly([[98, 54], [114, 34], [130, 54]], '#3a2f14'); rect(56, 94, 68, 34, '#3a2f14'); rect(82, 104, 16, 24, '#e9b41c'); });
  [['LOST CAT', '#c0392b', 1], ['FOR RENT', '#1f6fb5', 0], ['GUITAR LESSONS', '#2f8f4e', 0], ['MOVING? CALL!', '#d98a1c', 0]].forEach(([s, c, cat], k) => cell('note' + k, (w, h) => { rect(0, 0, w, h, '#f5f2e6'); rect(0, 0, w, 42, c); text(s, w / 2, 23, 28, '#fff', w - 12); if (cat) { disc(w / 2, 92, 28, '#6b4a2b'); poly([[w / 2 - 27, 84], [w / 2 - 22, 54], [w / 2 - 6, 68]], '#6b4a2b'); poly([[w / 2 + 27, 84], [w / 2 + 22, 54], [w / 2 + 6, 68]], '#6b4a2b'); disc(w / 2 - 10, 90, 4, '#f2d24a'); disc(w / 2 + 10, 90, 4, '#f2d24a'); } else for (let i = 0; i < 6; i++) rect(14, 56 + i * 13, R(70, w - 28), 5, '#7c8288'); for (let i = 0; i < 6; i++) { line(i * w / 6, 146, i * w / 6, h, '#8a8678', 2); if (i !== k + 1) { x.save(); x.translate((i + 0.5) * w / 6, 172); x.rotate(-Math.PI / 2); text('555-01' + (20 + k), 0, 0, 14, '#30363c', 48); x.restore(); } else rect(i * w / 6 + 1, 148, w / 6 - 2, h, '#8f8a7c'); } dirt(w, h, 6, 0.12); }));
  cell('shrine', (w, h) => { fade(0, 0, w, h, '#1b3557', '#43719a'); for (let i = 0; i < 26; i++) disc(R(0, w), R(0, h * 0.7), R(1, 2.6), 'rgba(255,240,190,.8)'); for (let r = 74; r > 30; r -= 9) { x.strokeStyle = `rgba(255,214,110,${(90 - r) / 90})`; x.lineWidth = 5; x.beginPath(); x.arc(w / 2, 92, r, 0, 7); x.stroke(); } rr(0, 0, w, h, 0, null, '#c79a3a', 16); });
  cell('stone', (w, h) => { rect(0, 0, w, h, '#e8e5db'); rect(0, 0, w, 58, '#c8281e'); text('KM', w / 2, 100, 42, '#22282c', w); text('12', w / 2, 168, 104, '#22282c', w); dirt(w, h, 16, 0.16); });
  cell('barrier', (w, h) => { rect(0, 0, w, h, '#f4f3ee'); for (let a = -160; a < w; a += 128) poly([[a, h], [a + 64, h], [a + 192, 0], [a + 128, 0]], '#cc2a1e'); for (let a = 0; a < w; a += 8) line(a, 0, a, h, 'rgba(255,255,255,.12)', 1); dirt(w, h, 26, 0.16); });
  TEX = new THREE.CanvasTexture(cv); TEX.colorSpace = THREE.SRGBColorSpace; TEX.anisotropy = 8; TEX.userData.shared = true; return TEX;
}
