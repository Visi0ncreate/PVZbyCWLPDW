// v51: statyczna warstwa mapy (duża mapa pod M i minimapa). Wszystko powstaje z danych świata gry (shared/map.js):
// teren i linia brzegowa z siatki wysokości, drogi, mosty, bloki, budynki i drzewa – więc gdy coś zmieni miejsce, mapa zmieni się sama.
// Obraz jest dzielony na kafelki w kilku skalach (rysowane przy pierwszym użyciu), dzięki czemu przybliżenie pozostaje ostre.

import { insetPoly } from '../../shared/townPlan.js';
import { buildingCorners } from '../../shared/geom.js';
import { LOT, BAY, ROWS, DRIVES, ISLAND } from '../../shared/parking.js'; // względna, żeby test wczytał ten plik w Node

const TILE = 512;                    // bok kafelka w pikselach
const LEVELS = 4;                    // skale: poziom 0 = cała wyspa w 2048 px, każdy następny 2× dokładniejszy
const CACHE = 72;                    // ile kafelków dokładniejszych poziomów trzymać w pamięci
const TAU = Math.PI * 2;
export const SEA_COLOR = '#1c5f93';  // głębokie morze – także tło poza mapą

const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rgb = (c, k = 1) => `rgb(${c.map((v) => Math.max(0, Math.min(255, Math.round(v * k)))).join(',')})`;
const hex = (n) => [(n >> 16) & 255, (n >> 8) & 255, n & 255];
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// Kolor z przedziałów [wartość, kolor], płynnie między nimi.
function ramp(stops, v) {
  if (v <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) if (v <= stops[i][0]) return mix(stops[i - 1][1], stops[i][1], (v - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]));
  return stops[stops.length - 1][1];
}
const LAND = [[2, [132, 168, 86]], [12, [116, 158, 76]], [45, [104, 146, 72]], [80, [122, 142, 88]], [115, [140, 134, 112]], [160, [146, 140, 132]], [178, [196, 198, 200]], [205, [244, 247, 250]]];
const SEA = [[-145, [28, 95, 147]], [-90, [34, 114, 167]], [-50, [54, 150, 190]], [-16, [98, 192, 206]], [0, [150, 220, 216]]]; // odległość od brzegu w metrach

// Warstwica (linia stałej wysokości) z siatki terenu jako gładkie, zamknięte pętle – w metrach świata.
export function contourLoops(grid, half, level) {
  const { n, data } = grid, cell = (half * 2) / (n - 1), next = new Map(), pt = new Map();
  const at = (i, j) => (i <= 0 || j <= 0 || i >= n - 1 || j >= n - 1 ? -1e3 : data[j * n + i] - level); // brzeg mapy = woda, więc każda pętla się domyka
  // punkt na krawędzi siatki: d = 0 pozioma (i,j)–(i+1,j), d = 1 pionowa (i,j)–(i,j+1)
  const edge = (i, j, d) => {
    const key = (j * n + i) * 2 + d;
    if (!pt.has(key)) { const a = at(i, j), b = d ? at(i, j + 1) : at(i + 1, j), t = a / (a - b); pt.set(key, [(i + (d ? 0 : t)) * cell - half, (j + (d ? t : 0)) * cell - half]); }
    return key;
  };
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = at(i, j) > 0, b = at(i + 1, j) > 0, c = at(i + 1, j + 1) > 0, d = at(i, j + 1) > 0;
    if (a === b && b === c && c === d) continue;
    // krawędzie komórki po kolei; wejście na ląd → wyjście (ląd zawsze po tej samej stronie)
    const e = [[a, b, i, j, 0], [b, c, i + 1, j, 1], [c, d, i, j + 1, 0], [d, a, i, j, 1]];
    for (let k = 0; k < 4; k++) {
      if (e[k][0] || !e[k][1]) continue; // woda → ląd
      for (let q = 1; q < 4; q++) { const f = e[(k + q) % 4]; if (f[0] && !f[1]) { next.set(edge(e[k][2], e[k][3], e[k][4]), edge(f[2], f[3], f[4])); break; } }
    }
  }
  const loops = [];
  for (const start of [...next.keys()]) {
    if (!next.has(start)) continue;
    const loop = []; let k = start;
    while (next.has(k)) { loop.push(pt.get(k)); const q = next.get(k); next.delete(k); k = q; }
    if (loop.length > 5) loops.push(loop);
  }
  return loops;
}
function smoothPath(loops) {
  const p = new Path2D();
  for (const l of loops) {
    const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], q = m(l[l.length - 1], l[0]);
    p.moveTo(q[0], q[1]);
    for (let i = 0; i < l.length; i++) { const e = m(l[i], l[(i + 1) % l.length]); p.quadraticCurveTo(l[i][0], l[i][1], e[0], e[1]); }
    p.closePath();
  }
  return p;
}
// Łamana z zaokrąglonymi zakrętami (tak jak wstęga drogi w świecie 3D).
function roadPath(pts, radius = 17) {
  const p = new Path2D(); p.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]], la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const cos = ((a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1])) / (la * lc), half = Math.acos(Math.max(-1, Math.min(1, cos))) / 2;
    p.arcTo(b[0], b[1], c[0], c[1], Math.min(radius, Math.min(la, lc) * 0.45 * Math.tan(half)));
  }
  const e = pts[pts.length - 1]; p.lineTo(e[0], e[1]);
  return p;
}
const polyPath = (pts) => { const p = new Path2D(); pts.forEach(([x, z], i) => (i ? p.lineTo(x, z) : p.moveTo(x, z))); p.closePath(); return p; };

// Odległość od linii brzegowej w metrach (na lądzie dodatnia, na wodzie ujemna) – dwa przejścia po siatce.
export function waterDistance({ n, data }, cell) {
  const run = (from) => {
    const d = new Float32Array(n * n), D = Math.SQRT2;
    for (let k = 0; k < d.length; k++) d[k] = from(data[k]) ? 0 : 1e6;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; let v = d[k]; if (i) v = Math.min(v, d[k - 1] + 1); if (j) { v = Math.min(v, d[k - n] + 1); if (i) v = Math.min(v, d[k - n - 1] + D); if (i < n - 1) v = Math.min(v, d[k - n + 1] + D); } d[k] = v; }
    for (let j = n - 1; j >= 0; j--) for (let i = n - 1; i >= 0; i--) { const k = j * n + i; let v = d[k]; if (i < n - 1) v = Math.min(v, d[k + 1] + 1); if (j < n - 1) { v = Math.min(v, d[k + n] + 1); if (i < n - 1) v = Math.min(v, d[k + n + 1] + D); if (i) v = Math.min(v, d[k + n - 1] + D); } d[k] = v; }
    return d;
  };
  const land = run((h) => h < 0), sea = run((h) => h >= 0);
  return land.map((v, k) => (v - sea[k]) * cell);
}

export class MapBase {
  constructor(map) {
    this.m = map; this.H = map.half;
    this.s0 = (TILE * 4) / (this.H * 2); // px na metr na poziomie 0
    this.tiles = new Map(); this.frame = 0;
    this.prepare();
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) this.make(0, i, j); // cała wyspa od razu; reszta w miarę potrzeby
  }

  // ---------- dane przygotowane raz ----------
  prepare() {
    const m = this.m, H = this.H, g = m.hgrid;
    this.water = waterDistance(g, (H * 2) / (g.n - 1));
    this.coast = smoothPath(contourLoops(g, H, 0));
    // plaża tylko przy wodzie: niskie miejsca w głębi wyspy to też trawa
    this.grass = smoothPath(contourLoops({ n: g.n, data: g.data.map((h, i) => h + Math.max(0, this.water[i] - 24) * 0.15) }, H, 2.2));
    this.contours = [60, 80, 100, 120, 140, 160, 180, 200, 220].map((h) => smoothPath(contourLoops(g, H, h)));
    this.reliefImages();
    // drzewa w koszykach, żeby kafelek nie przeglądał wszystkich ośmiu tysięcy
    this.cell = 100; this.trees = new Map();
    for (const t of m.trees) { const k = Math.floor((t.x + H) / this.cell) * 1000 + Math.floor((t.z + H) / this.cell); if (!this.trees.has(k)) this.trees.set(k, []); this.trees.get(k).push(t); }
    this.sprites = {};
    this.roads = m.roadLines.map((l) => ({ path: roadPath(l.pts), w: l.segs[0]?.w || 12 }));
    for (const r of m.roads) if (r.kind === 'base') this.roads.push({ path: roadPath([[r.ax, r.az], [r.bx, r.bz]]), w: r.w });
    this.mud = m.lysy ? roadPath(m.lysy.mud) : null;
    this.builds = m.buildings.slice().sort((a, b) => a.h - b.h);
    this.special = new Map(); this.inner = new Map(); // inner: obrysy chodników i wnętrz kwartałów
    for (const s of Object.values(m.cityShops || {})) this.special.set(s.buildingId, '#e9b949');
    for (const s of m.cityGarages || []) this.special.set(s.buildingId, '#5fa8d3');
    for (const s of m.targets) if (s.buildingId != null) this.special.set(s.buildingId, s.type === 'shop' ? '#58b368' : '#e58e3a');
    // drobne ziarno, żeby duże powierzchnie nie były plastikowe
    const nc = this.grain = canvas(256, 256), nx = nc.getContext('2d'), im = nx.createImageData(256, 256);
    for (let i = 0; i < 65536; i++) { const v = hash(i * 1.37) < 0.5 ? 0 : 255; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 2 + hash(i * 3.11) * 9; }
    nx.putImageData(im, 0, 0);
  }

  // Dwa obrazy z siatki wysokości: ląd (kolor wysokości i cień zboczy) i morze (kolor od odległości do brzegu).
  reliefImages() {
    const { n, data } = this.m.hgrid, H = this.H, cell = (H * 2) / (n - 1), V = this.m.volcano, noise = this.m.noise;
    this.landImg = canvas(n, n); this.seaImg = canvas(n, n);
    const lc = this.landImg.getContext('2d'), sc = this.seaImg.getContext('2d'), L = lc.createImageData(n, n), S = sc.createImageData(n, n);
    const at = (i, j) => data[Math.max(0, Math.min(n - 1, j)) * n + Math.max(0, Math.min(n - 1, i))];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = (j * n + i) * 4, h = data[j * n + i], x = i * cell - H, z = j * cell - H;
      const s = ramp(SEA, this.water[j * n + i]); S.data[k] = s[0]; S.data[k + 1] = s[1]; S.data[k + 2] = s[2]; S.data[k + 3] = 255;
      if (h < -3) continue; // daleko od brzegu ląd i tak jest niewidoczny
      let c = ramp(LAND, h);
      const v = noise(x / 90, z / 90, 2);
      c = mix(c, v > 0 ? [150, 172, 90] : [84, 132, 66], Math.min(0.32, Math.abs(v) * 0.6) * clamp01((110 - h) / 50));
      const dv = Math.hypot(x - V.x, z - V.z);
      if (dv < V.R) c = mix(c, [104, 84, 76], 0.75 * clamp01((V.R - dv) / (V.R * 0.45))); // stożek wulkanu
      // światło z północnego zachodu: szeroka i drobna rzeźba razem
      const dx = (at(i + 1, j) - at(i - 1, j)) / (2 * cell), dz = (at(i, j + 1) - at(i, j - 1)) / (2 * cell);
      const wx = (at(i + 5, j) - at(i - 5, j)) / (10 * cell), wz = (at(i, j + 5) - at(i, j - 5)) / (10 * cell);
      const f = Math.max(0.6, Math.min(1.3, 1 + (dx + dz) * 0.36 + (wx + wz) * 0.36));
      L.data[k] = c[0] * f; L.data[k + 1] = c[1] * f; L.data[k + 2] = c[2] * (f < 1 ? 1 - (1 - f) * 0.8 : f); L.data[k + 3] = 255;
    }
    // przezroczyste piksele przy brzegu przyciemniłyby skraj lądu, więc pod spód idzie jednolita trawa
    lc.putImageData(L, 0, 0); lc.globalCompositeOperation = 'destination-over'; lc.fillStyle = rgb(LAND[0][1]); lc.fillRect(0, 0, n, n);
    sc.putImageData(S, 0, 0);
  }

  treeSprite(type, lvl) {
    const key = type + lvl; if (this.sprites[key]) return this.sprites[key];
    const R = { oak: 4.2, birch: 3.4, pine: 3.5, dead: 2.4, palm: 3.8 }[type] || 3.5, s = this.s0 * 2 ** lvl, r = Math.max(1.8, R * s), pad = r * 0.6 + 1;
    const c = canvas(Math.ceil(r * 2 + pad * 2), Math.ceil(r * 2 + pad * 2)), x = c.getContext('2d'), o = r + pad;
    const [lit, dark] = { oak: ['#8dbb55', '#4e8436'], birch: ['#a9c765', '#6a9a42'], pine: ['#4f8f58', '#25573a'], dead: ['#9a8a74', '#6d5f4e'], palm: ['#a3cc5c', '#55923c'] }[type] || ['#7fae4a', '#4e8436'];
    x.fillStyle = 'rgba(16,30,20,.32)'; x.beginPath(); x.arc(o + r * 0.32, o + r * 0.32, r, 0, TAU); x.fill();
    const g = x.createRadialGradient(o - r * 0.35, o - r * 0.35, r * 0.1, o, o, r); g.addColorStop(0, lit); g.addColorStop(1, dark);
    x.fillStyle = g; x.beginPath();
    if (r < 5) x.arc(o, o, r, 0, TAU);
    else { // z bliska korona ma kształt: iglaste i palmy w gwiazdę, liściaste w obłok
      const star = type === 'pine' || type === 'palm', N = type === 'palm' ? 7 : star ? 9 : 8;
      for (let i = 0; i <= N * 2; i++) { const a = (i / (N * 2)) * TAU, q = r * (i % 2 ? (star ? (type === 'palm' ? 0.42 : 0.74) : 0.88) : 1); x[i ? 'lineTo' : 'moveTo'](o + Math.cos(a) * q, o + Math.sin(a) * q); }
      x.lineJoin = 'round'; x.lineWidth = r * 0.12; x.strokeStyle = dark; x.stroke();
    }
    x.fill();
    return (this.sprites[key] = { c, o });
  }

  // ---------- kafelki ----------
  make(lvl, i, j) {
    const c = canvas(TILE, TILE), s = this.s0 * 2 ** lvl, size = TILE / s;
    this.paint(c.getContext('2d'), lvl, s, -this.H + i * size, -this.H + j * size, size);
    const t = { c, used: this.frame }; this.tiles.set(`${lvl}/${i}/${j}`, t);
    if (this.tiles.size > CACHE + 16) {
      let old = null, key = null;
      for (const [k, q] of this.tiles) if (k[0] !== '0' && q !== t && (!old || q.used < old.used)) { old = q; key = k; }
      if (old && old.used < this.frame) this.tiles.delete(key);
    }
    return t;
  }

  // Rysuje fragment świata [x0..x1] × [z0..z1]; ctx ma już przekształcenie, P(x, z) daje piksele, s = px na metr.
  // Brakujące kafelki powstają po kilka milisekund na klatkę, do tego czasu widać mniej dokładny poziom.
  // Zwraca false, gdy czegoś jeszcze brakuje.
  draw(ctx, P, s, x0, z0, x1, z1, budget = 7) {
    this.frame++;
    const H = this.H, want = Math.max(0, Math.min(LEVELS - 1, Math.ceil(Math.log2(s / this.s0) - 0.25))), t0 = performance.now();
    const cells = (lvl) => { const size = TILE / (this.s0 * 2 ** lvl), max = 4 * 2 ** lvl - 1, q = (v) => Math.max(0, Math.min(max, Math.floor((v + H) / size))); return { size, i0: q(x0), i1: q(x1), j0: q(z0), j1: q(z1) }; };
    const put = (t, size, i, j) => { t.used = this.frame; const [px, py] = P(-H + i * size, -H + j * size), d = size * s; ctx.drawImage(t.c, px, py, d + 0.6, d + 0.6); };
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    const N = cells(want), missing = [];
    for (let j = N.j0; j <= N.j1; j++) for (let i = N.i0; i <= N.i1; i++) if (!this.tiles.has(`${want}/${i}/${j}`)) missing.push([i, j]);
    const ci = (N.i0 + N.i1) / 2, cj = (N.j0 + N.j1) / 2; missing.sort((a, b) => Math.hypot(a[0] - ci, a[1] - cj) - Math.hypot(b[0] - ci, b[1] - cj)); // od środka
    while (missing.length && performance.now() - t0 < budget) this.make(want, ...missing.shift());
    if (missing.length) for (let lvl = 0; lvl < want; lvl++) { const C = cells(lvl); for (let j = C.j0; j <= C.j1; j++) for (let i = C.i0; i <= C.i1; i++) { const t = this.tiles.get(`${lvl}/${i}/${j}`); if (t) put(t, C.size, i, j); } }
    for (let j = N.j0; j <= N.j1; j++) for (let i = N.i0; i <= N.i1; i++) { const t = this.tiles.get(`${want}/${i}/${j}`); if (t) put(t, N.size, i, j); }
    return !missing.length;
  }

  // ---------- rysunek jednego kafelka (współrzędne w metrach świata) ----------
  paint(ctx, lvl, s, x0, z0, size) {
    const m = this.m, H = this.H, x1 = x0 + size, z1 = z0 + size, n = m.hgrid.n, cell = (H * 2) / (n - 1);
    const sees = (x, z, r) => x + r > x0 && x - r < x1 && z + r > z0 && z - r < z1;
    const seesBox = (a, b, c, d, r = 0) => b + r > x0 && a - r < x1 && d + r > z0 && c - r < z1;
    const px = (w) => w / s, line = (path, color, w) => { ctx.strokeStyle = color; ctx.lineWidth = w; if (path) ctx.stroke(path); else ctx.stroke(); };
    const rect = (x, z, w, d, r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x - w / 2, z - d / 2, w, d, r); ctx.fill(); };
    // wycinek obrazu rzeźby, większy o margines, żeby kafelki się nie odcinały
    const relief = (img) => { const a = Math.max(0, Math.floor((x0 + H) / cell) - 2), b = Math.max(0, Math.floor((z0 + H) / cell) - 2), w = Math.min(n - a, Math.ceil(size / cell) + 5), h = Math.min(n - b, Math.ceil(size / cell) + 5); ctx.drawImage(img, a, b, w, h, a * cell - H - cell / 2, b * cell - H - cell / 2, w * cell, h * cell); };
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.setTransform(s, 0, 0, s, -x0 * s, -z0 * s);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    // morze: głębokość, piana przy brzegu
    ctx.fillStyle = SEA_COLOR; ctx.fillRect(x0, z0, size, size); relief(this.seaImg);
    line(this.coast, 'rgba(214,246,240,.16)', 26); line(this.coast, 'rgba(226,250,244,.3)', 11); line(this.coast, 'rgba(255,255,255,.75)', Math.max(3.4, px(2.4)));
    // rozlewiska na bagnach
    const sw = m.swamp, inSwamp = sees(sw.x, sw.z, sw.rx + 20);
    if (inSwamp) { ctx.fillStyle = '#5b7f70'; ctx.beginPath(); ctx.ellipse(sw.x, sw.z, sw.rx, sw.rz, 0, 0, TAU); ctx.fill(); }
    // ląd: najpierw plaża, wyżej trawa i góry
    ctx.fillStyle = '#ecd9a0'; ctx.fill(this.coast, 'evenodd');
    ctx.save(); ctx.clip(this.coast, 'evenodd');
    const swamp = (a) => {
      ctx.save(); ctx.translate(sw.x, sw.z); ctx.scale(sw.rx, sw.rz);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1.12); g.addColorStop(0, `rgba(96,116,66,${a})`); g.addColorStop(0.8, `rgba(104,126,68,${a * 0.9})`); g.addColorStop(1, 'rgba(110,140,72,0)');
      ctx.fillStyle = g; ctx.fillRect(-1.2, -1.2, 2.4, 2.4); ctx.restore();
    };
    if (inSwamp) swamp(1);
    ctx.save(); ctx.clip(this.grass, 'evenodd'); relief(this.landImg); if (inSwamp) swamp(0.6); ctx.restore();
    line(this.grass, 'rgba(120,140,70,.35)', Math.max(1, px(0.8)));
    for (const c of this.contours) line(c, 'rgba(70,52,34,.16)', px(1));
    ctx.fillStyle = 'rgba(38,84,44,.34)'; ctx.fill(polyPath(m.forest.area)); // ściółka lasu
    ctx.restore();

    // wulkan
    const V = m.volcano;
    if (sees(V.x, V.z, V.r + 12)) {
      ctx.fillStyle = '#4b3a36'; ctx.beginPath(); ctx.arc(V.x, V.z, V.r, 0, TAU); ctx.fill(); line(null, '#7d655b', 3);
      const g = ctx.createRadialGradient(V.x, V.z, 1, V.x, V.z, V.r * 0.72); g.addColorStop(0, '#fff0a0'); g.addColorStop(0.35, '#ffb02e'); g.addColorStop(0.8, '#e8481c'); g.addColorStop(1, '#8c2412');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(V.x, V.z, V.r * 0.72, 0, TAU); ctx.fill();
    }

    // pola uprawne w zagonach
    const CROP = { wheat: ['#e3bf56', '#cfa540'], green: ['#8abf52', '#75a944'], plowed: ['#8a6847', '#755639'], corn: ['#6e9c3c', '#5b8630'], rapeseed: ['#f1dc3a', '#dcc423'], stubble: ['#d8c07e', '#c4aa68'] };
    for (const f of m.fields) {
      if (!sees(f.x, f.z, Math.hypot(f.w, f.d) / 2 + 2)) continue;
      const [a, b] = CROP[f.crop] || CROP.green;
      ctx.save(); ctx.translate(f.x, f.z); ctx.rotate(f.rot);
      ctx.fillStyle = a; ctx.fillRect(-f.w / 2, -f.d / 2, f.w, f.d); ctx.fillStyle = b;
      const step = lvl < 2 ? 10 : 5; for (let q = -f.w / 2 + step / 2; q < f.w / 2; q += step) ctx.fillRect(q, -f.d / 2, Math.min(step / 2, f.w / 2 - q), f.d);
      ctx.strokeStyle = 'rgba(70,86,34,.55)'; ctx.lineWidth = 1.6; ctx.strokeRect(-f.w / 2, -f.d / 2, f.w, f.d); ctx.restore();
    }

    const ASPH = '#565c68', EDGE = '#e6dfcd', PAVE = '#d3cdbf';
    // jasne krawędzie dróg idą pod miasta i place, dzięki temu wjazdy łączą się bez kreski w poprzek
    for (const r of this.roads) line(r.path, 'rgba(30,34,30,.25)', r.w + 6);
    for (const r of this.roads) line(r.path, EDGE, r.w + 2.6);
    // miasta: asfalt ulic pod spodem, na nim chodniki i wnętrza kwartałów
    const area = (P, c, r = 0) => { ctx.fillStyle = c; ctx.beginPath(); for (const [x, z] of P) ctx.lineTo(x, z); ctx.closePath(); ctx.fill(); if (r) { ctx.strokeStyle = c; ctx.lineWidth = r * 2; ctx.lineJoin = 'round'; ctx.stroke(); } }; // r – zaokrąglenie na zewnątrz
    const towns = m.towns.filter((t) => seesBox(t.minX, t.maxX, t.minZ, t.maxZ, 12));
    for (const t of towns) area(t.outline, EDGE, 7);
    for (const t of towns) area(t.outline, ASPH, 5.5);
    for (const w of m.sidewalks) {
      if (!seesBox(w.x0, w.x1, w.z0, w.z1)) continue;
      const x = (w.x0 + w.x1) / 2, z = (w.z0 + w.z1) / 2; let I = this.inner.get(w); if (!I) this.inner.set(w, I = [insetPoly(w.poly, 1), insetPoly(w.poly, 5)]);
      area(I[0], PAVE, 1);
      if (w.parking) { // v66: parking – asfalt z miejscami i wysepką
        rect(x, z, LOT * 2, LOT * 2, 1, '#686e79'); for (const D of DRIVES) rect(x + D.x, z + D.side * 19, D.w, 3.6, 0, '#686e79'); rect(x, z, ISLAND.w, ISLAND.d + 0.6, 0.6, '#92b765');
        if (lvl) for (const r of ROWS) for (let i = 0; i <= r.n; i++) rect(x + r.x0 + i * BAY, z + r.z, 0.3, r.dep, 0, 'rgba(255,255,255,.7)');
      } else area(I[1], w.type === 'park' ? '#7fae5c' : w.type === 'residential' ? '#92b765' : w.type === 'industrial' ? '#b1aea6' : '#c3bcac', 2);
      if (w.yard) area(w.yard, '#a3b983', 1);
    }
    if (lvl) { ctx.setLineDash([3, 4.5]); ctx.lineCap = 'butt'; ctx.beginPath(); for (const r of m.roads) if (r.kind === 'street' && seesBox(Math.min(r.ax, r.bx), Math.max(r.ax, r.bx), Math.min(r.az, r.bz), Math.max(r.az, r.bz))) { const l = Math.hypot(r.bx - r.ax, r.bz - r.az), ux = ((r.bx - r.ax) / l) * 7, uz = ((r.bz - r.az) / l) * 7; ctx.moveTo(r.ax + ux, r.az + uz); ctx.lineTo(r.bx - ux, r.bz - uz); } line(null, 'rgba(255,255,255,.6)', Math.max(0.35, px(0.7))); ctx.setLineDash([]); ctx.lineCap = 'round'; }

    // place: nabrzeże, stacja, podwórka, podjazdy
    for (const f of m.flats) {
      if (f.round || !sees(f.x, f.z, Math.max(f.hw, f.hd) + 3)) continue;
      const w = f.hw * 2, d = f.hd * 2;
      if (f.villa) { rect(f.x, f.z, w + 2, d + 2, 3, '#efe7d6'); rect(f.x, f.z, w - 1, d - 1, 2, '#86b45c'); const Y = m.lysy?.villa; if (Y) { rect(Y.body.x, Y.gate?.z ?? f.z + f.hd / 2, 12, f.hd, 0, '#d8cfbd'); rect(Y.pool.x, Y.pool.z, Y.pool.w + 1.6, Y.pool.d + 1.6, 1.5, '#fff'); rect(Y.pool.x, Y.pool.z, Y.pool.w, Y.pool.d, 1, '#4cc4e0'); } }
      else if (f.quay) { rect(f.x, f.z, w + 2, d + 2, 2, '#8f8a80'); rect(f.x, f.z, w, d, 1, '#c9c3b5'); }
      else if (f.paved) { rect(f.x, f.z, w + 3, d + 3, 3, EDGE); rect(f.x, f.z, w, d, 2, '#686e79'); }
      else rect(f.x, f.z, w, d, 6, 'rgba(203,180,128,.85)');
    }
    if (this.mud) { line(this.mud, 'rgba(70,48,28,.5)', 7.5); line(this.mud, '#a07b52', 5.5); }

    // pas startowy na morzu
    for (const q of m.decks) {
      if (q.kind !== 'runway' || !seesBox(q.minX, q.maxX, q.minZ, q.maxZ, 8)) continue;
      const x = (q.minX + q.maxX) / 2, z = (q.minZ + q.maxZ) / 2, w = q.maxX - q.minX, d = q.maxZ - q.minZ;
      ctx.fillStyle = 'rgba(8,40,70,.35)'; ctx.fillRect(q.minX + 4, q.minZ + 4, w, d);
      rect(x, z, w, d, 0, '#d9d6cd'); rect(x, z, w - 3, d - 3, 0, q.apron ? '#8b909a' : '#59606c');
      if (!q.apron) {
        ctx.lineCap = 'butt'; ctx.setLineDash([14, 10]); ctx.beginPath(); ctx.moveTo(q.minX + 34, z); ctx.lineTo(q.maxX - 34, z); line(null, '#fff', Math.max(1, px(0.9))); ctx.setLineDash([]); ctx.lineCap = 'round';
        ctx.fillStyle = '#fff'; for (const e of [q.minX + 8, q.maxX - 24]) for (let k = -3; k <= 3; k++) if (k) ctx.fillRect(e, z + k * 3.4 - 1, 16, 1.8);
      }
    }

    // mosty i pomosty
    for (const b of m.bridges) {
      if (!seesBox(b.minX, b.maxX, b.minZ, b.maxZ, 8)) continue;
      const seg = (o, color, w) => { ctx.beginPath(); ctx.moveTo(b.ax + o, b.az + o); ctx.lineTo(b.bx + o, b.bz + o); line(null, color, w); };
      ctx.lineCap = 'butt'; seg(5, 'rgba(10,34,56,.3)', b.w);
      if (b.pier) { seg(0, '#7c5a3a', b.w); seg(0, '#b48a5c', b.w - 1); if (lvl > 1) { ctx.setLineDash([0.25, 1.2]); seg(0, 'rgba(70,46,26,.55)', b.w - 1); ctx.setLineDash([]); } }
      else { seg(0, '#8d8778', b.w); seg(0, '#dfd8c8', b.w - 1.6); }
      ctx.lineCap = 'round';
    }

    // drogi: asfalt i linia środkowa
    for (const r of this.roads) line(r.path, ASPH, r.w);
    ctx.lineCap = 'butt'; ctx.setLineDash(lvl ? [6, 6] : [9, 9]); for (const r of this.roads) line(r.path, '#ffe08a', Math.max(0.45, px(0.9))); ctx.setLineDash([]); ctx.lineCap = 'round';
    for (const q of m.roundabouts || []) {
      if (!sees(q.x, q.z, q.R + 4)) continue;
      const disc = (r, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(q.x, q.z, r, 0, TAU); ctx.fill(); };
      disc(q.R + 1.3, EDGE); ctx.save(); ctx.beginPath(); ctx.arc(q.x, q.z, q.R + 2.2, 0, TAU); ctx.clip(); for (const r of this.roads) line(r.path, ASPH, r.w); ctx.restore(); disc(q.R, ASPH); ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.arc(q.x, q.z, q.lane, 0, TAU); line(null, 'rgba(255,255,255,.55)', Math.max(0.35, px(0.7))); ctx.setLineDash([]);
      disc(q.r + 1, EDGE); disc(q.r, '#7fb352'); disc(q.core * 0.8, '#e9c46a');
    }

    // bazy: utwardzony plac (kolor drużyny nakłada hud.js, bo zależy od trybu gry)
    for (const b of m.allBases) if (sees(b.x, b.z, Math.max(b.halfW, b.halfD) + 4)) rect(b.x, b.z, b.halfW * 2, b.halfD * 2, 2, b.team === 'police' ? '#aab4c2' : '#b7a48c');
    { const h = m.bases.police.helipad; if (h && sees(h.x, h.z, 9)) { ctx.fillStyle = '#5d6675'; ctx.beginPath(); ctx.arc(h.x, h.z, 7, 0, TAU); ctx.fill(); line(null, '#fff', 0.8); ctx.lineCap = 'butt'; ctx.beginPath(); for (const o of [-2.2, 2.2]) { ctx.moveTo(h.x + o, h.z - 3.4); ctx.lineTo(h.x + o, h.z + 3.4); } ctx.moveTo(h.x - 2.2, h.z); ctx.lineTo(h.x + 2.2, h.z); line(null, '#fff', 1.2); ctx.lineCap = 'round'; } }

    // skały i drzewa
    if (lvl) for (const p of m.props) if ((p.type === 'rock' || p.type === 'rimRock') && sees(p.x, p.z, 8)) { const r = 1.7 * (p.s || 1); ctx.fillStyle = 'rgba(30,30,30,.25)'; ctx.beginPath(); ctx.arc(p.x + r * 0.4, p.z + r * 0.4, r, 0, TAU); ctx.fill(); ctx.fillStyle = p.type === 'rock' ? '#a7a39a' : '#6d5a53'; ctx.beginPath(); ctx.ellipse(p.x, p.z, r, r * 0.8, p.rot || 0, 0, TAU); ctx.fill(); }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const pad = 9, C = this.cell;
    for (let i = Math.floor((x0 - pad + H) / C); i <= Math.floor((x1 + pad + H) / C); i++) for (let j = Math.floor((z0 - pad + H) / C); j <= Math.floor((z1 + pad + H) / C); j++) {
      for (const t of this.trees.get(i * 1000 + j) || []) { if (!sees(t.x, t.z, pad)) continue; const q = this.treeSprite(t.type, lvl), k = t.s || 1; ctx.drawImage(q.c, (t.x - x0) * s - q.o * k, (t.z - z0) * s - q.o * k, q.c.width * k, q.c.height * k); }
    }
    ctx.setTransform(s, 0, 0, s, -x0 * s, -z0 * s);

    // budynki: wspólny cień (długość od wysokości), potem dachy
    const vis = this.builds.filter((b) => seesBox(b.x - Math.hypot(b.w, b.d) / 2, b.x + Math.hypot(b.w, b.d) / 2, b.z - Math.hypot(b.w, b.d) / 2, b.z + Math.hypot(b.w, b.d) / 2, 20));
    ctx.fillStyle = 'rgba(18,24,38,.3)'; ctx.beginPath();
    for (const b of vis) { const o = Math.min(16, 0.6 + b.h * 0.24), C = buildingCorners(b); hull([...C, ...C.map(([x, z]) => [x + o, z + o])]).forEach(([x, z], i) => (i ? ctx.lineTo(x, z) : ctx.moveTo(x, z))); ctx.closePath(); }
    ctx.fill();
    for (const b of vis) this.roof(ctx, b, lvl, px);
    const L = m.pois.lighthouse;
    if (L && sees(L.x, L.z, 12)) for (const [r, c] of [[5, '#fff'], [3.6, '#d8372f'], [2.2, '#fff'], [1.2, '#ffd34d']]) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(L.x, L.z, r, 0, TAU); ctx.fill(); }

    ctx.clip(this.coast, 'evenodd'); ctx.setTransform(1, 0, 0, 1, 0, 0); // ziarno tylko na lądzie
    ctx.fillStyle = ctx.createPattern(this.grain, 'repeat'); ctx.fillRect(0, 0, TILE, TILE);
  }

  roof(ctx, b, lvl, px) {
    if (b.ry) { ctx.save(); ctx.translate(b.x, b.z); ctx.rotate(-b.ry); this.roof(ctx, { ...b, x: 0, z: 0, ry: 0 }, lvl, px); ctx.restore(); return; } // v90
    const x = b.x - b.w / 2, z = b.z - b.d / 2, tag = this.special.get(b.id), base = hex(b.color), h = hash(b.id + 3);
    if (b.kind === 'wall') { ctx.fillStyle = rgb(base, 0.8); ctx.fillRect(x, z, b.w, b.d); return; }
    if (b.roof === 'gable') { // dwie połacie, jaśniejsza od strony światła
      const c = [[178, 88, 66], [150, 78, 62], [122, 126, 138], [168, 112, 74], [138, 92, 72]][Math.floor(h * 5)], along = b.w >= b.d;
      ctx.fillStyle = tag || rgb(c, 1.12); ctx.fillRect(x, z, b.w, b.d);
      ctx.fillStyle = 'rgba(30,14,10,.24)'; if (along) ctx.fillRect(x, b.z, b.w, b.d / 2); else ctx.fillRect(b.x, z, b.w / 2, b.d);
    } else {
      ctx.fillStyle = tag || rgb(mix(base, [226, 220, 208], 0.52), 0.94 + h * 0.12); ctx.fillRect(x, z, b.w, b.d);
      if (lvl > 1 && b.w > 5 && b.d > 5) { // attyka i klimatyzatory
        ctx.fillStyle = 'rgba(30,34,46,.13)'; ctx.fillRect(x + 0.8, z + 0.8, b.w - 1.6, b.d - 1.6);
        for (let i = 0; i < 1 + h * 3; i++) { const q = hash(b.id * 7 + i), v = hash(b.id * 13 + i), a = x + 1.6 + q * (b.w - 5), c = z + 1.6 + v * (b.d - 5); ctx.fillStyle = 'rgba(20,24,34,.3)'; ctx.fillRect(a + 0.4, c + 0.4, 1.9, 1.6); ctx.fillStyle = '#e9ebee'; ctx.fillRect(a, c, 1.9, 1.6); }
      }
    }
    ctx.strokeStyle = 'rgba(28,30,40,.55)'; ctx.lineWidth = Math.max(0.22, px(0.8)); ctx.strokeRect(x, z, b.w, b.d);
  }
}

// Otoczka wypukła (cień budynku o dowolnym kącie)
function hull(P) {
  P.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const half = (L) => { const h = []; for (const p of L) { while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (p[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (p[0] - h[h.length - 2][0]) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  return [...half(P), ...half(P.slice().reverse())];
}

// Mapa świata jest wspólna dla wszystkich rund, więc gotowe kafelki też.
let cached = null;
export function mapBase(map) { const root = map.root || map; if (cached?.m !== root) cached = new MapBase(root); return cached; }

// Zasięg wyspy z pasem startowym – kadr „cała wyspa”.
export function islandBounds(map) {
  const xs = [], zs = [];
  for (const p of [map.coast, ...map.islets]) for (const [x, z] of p) { xs.push(x); zs.push(z); }
  for (const d of map.decks) { xs.push(d.minX, d.maxX); zs.push(d.minZ, d.maxZ); }
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
}
