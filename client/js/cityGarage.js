// v68: garaż miejski – hala z ceglanym cokołem i blachą, brama segmentowa w portalu, biuro z witryną, świetliki,
// rynny i lampy. Bryła trafia do wspólnych siatek budynków (buildings.js), więc nie kosztuje dodatkowych draw calli.
import * as THREE from 'three';
import { cbox, gbox, Z4 } from './geo.js';
import { boardSprite } from './signs.js';
import { canvasTexture, FONT } from './interiorTextures.js';

const C = (h) => new THREE.Color(h);
const METAL = C(0xd3d7da), BRICK = C(0xb0654c), DARK = C(0x2a2f35), GREY = C(0xb4bac0), RED = C(0xc0332b), SLAT = [C(0x8d969e), C(0xa3abb2)], YELLOW = C(0xf0b41c), BLACK = C(0x1a1c1f), GLASS = C(0x35505f), LAMP = C(0xfff3cf), RUBBER = C(0x202225), CONCRETE = C(0x9b9a94), ROOF = C(0x8f9296);
const LOW = 1.2; // wysokość ceglanego cokołu

// Układ frontu: a – wzdłuż ściany (0 = środek bramy, w prawo patrząc z ulicy), o – przed ścianę, y – nad ziemią
function frontOf(b, cg) {
  const [fx, fz] = cg.face, ux = fz, uz = -fx, hw = (fx ? b.d : b.w) / 2, deep = (fx ? b.w : b.d);
  const mx = b.x + fx * deep / 2, mz = b.z + fz * deep / 2, off = (cg.zone.x - mx) * ux + (cg.zone.z - mz) * uz;
  return { fx, fz, ux, uz, deep, a0: -hw - off, a1: hw - off, at: (a, o) => [mx + ux * (a + off) + fx * o, mz + uz * (a + off) + fz * o] };
}

export function cityGarageShell(b, cg, { G, deco, gloss, flatG }) {
  const F = frontOf(b, cg), { a0, a1, deep } = F, H = b.h, y0 = b.y0, D = cg.door;
  // klocek: środek a, spód y, środek o, szerokość × wysokość × grubość
  const put = (geo, a, y, o, w, h, t, c) => { const [x, z] = F.at(a, o), along = Math.abs(F.ux) > 0.5; cbox(geo, x, y0 + y, z, along ? w : t, h, along ? t : w, c, true); };
  const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2, yt = y0 + H;

  // ---------- ściany: cegła na dole, blacha trapezowa wyżej, listwa pomiędzy
  const brick = G('gable-brick:0'), sheet = G('industrial:1');
  for (const [ax, az, bx, bz] of [[x0, z1, x1, z1], [x1, z1, x1, z0], [x1, z0, x0, z0], [x0, z0, x0, z1]]) {
    brick.wall(ax, az, bx, bz, y0 - 0.05, y0 + LOW, BRICK, { vBase: y0 }); sheet.wall(ax, az, bx, bz, y0 + LOW, yt, METAL, { vBase: y0 });
  }
  const ring = (o, ya, yb, c, i = 0.02) => { gbox(deco, x0 - o, x1 + o, ya, yb, z1 - i, z1 + o, c, true); gbox(deco, x0 - o, x1 + o, ya, yb, z0 - o, z0 + i, c, true); gbox(deco, x0 - o, x0 + i, ya, yb, z0, z1, c, true); gbox(deco, x1 - i, x1 + o, ya, yb, z0, z1, c, true); };
  ring(0.08, y0 - 0.05, y0 + 0.28, CONCRETE); ring(0.06, y0 + LOW - 0.05, y0 + LOW + 0.07, DARK);
  ring(0.05, yt - 0.62, yt - 0.3, RED); // czerwony pas pod dachem
  for (const x of [x0, x1]) for (const z of [z0, z1]) cbox(deco, x, y0, z, 0.34, H, 0.34, DARK);

  // ---------- dach: attyka z obróbką, świetliki, wentylacja, klimatyzator
  flatG.quad([x0, yt, z1], [x1, yt, z1], [x1, yt, z0], [x0, yt, z0], [0, 1, 0], [[x0 / 6, z1 / 6], [x1 / 6, z1 / 6], [x1 / 6, z0 / 6], [x0 / 6, z0 / 6]], ROOF);
  ring(0.04, yt - 0.05, yt + 0.5, METAL, 0.22); ring(0.16, yt + 0.44, yt + 0.58, DARK, 0.3);
  const mid = (a0 + a1) / 2, span = a1 - a0;
  for (let k = -1; k <= 1; k++) { const a = mid + k * span * 0.29; put(deco, a, H, -deep / 2, 1.5, 0.45, deep * 0.55, GREY); put(gloss, a, H + 0.45, -deep / 2, 1.3, 0.07, deep * 0.55 - 0.2, GLASS); }
  put(deco, a0 + 1.6, H, -deep + 1.3, 1.5, 0.95, 1.1, GREY); put(deco, a0 + 1.6, H + 0.95, -deep + 1.3, 0.9, 0.07, 0.9, DARK);
  for (const a of [a1 - 1.2, a1 - 2.1]) { put(deco, a, H, -deep + 1.2, 0.36, 1.25, 0.36, GREY); put(deco, a, H + 1.25, -deep + 1.2, 0.6, 0.12, 0.6, DARK); }

  // ---------- brama segmentowa w portalu
  const hw = D.w / 2, n = 6, sh = D.h / n;
  put(deco, 0, 0, 0.02, D.w, D.h, 0.06, BLACK);
  for (let i = 0; i < n; i++) {
    put(deco, 0, i * sh + 0.03, 0.06, D.w - 0.04, sh - 0.05, 0.08, SLAT[i % 2]);
    if (i === 3) for (let k = 0; k < 4; k++) { const a = (k - 1.5) * D.w / 4.25; put(deco, a, i * sh + 0.11, 0.09, D.w / 5.2, sh - 0.21, 0.06, DARK); put(gloss, a, i * sh + 0.16, 0.1, D.w / 5.2 - 0.1, sh - 0.31, 0.07, GLASS); } // rząd okienek
    else put(deco, 0, i * sh + sh / 2 - 0.02, 0.09, D.w - 0.3, 0.05, 0.05, GREY); // przetłoczenie
  }
  put(deco, 0, 0, 0.08, D.w - 0.04, 0.1, 0.12, RUBBER); put(deco, 0, 0.42, 0.14, 0.5, 0.07, 0.08, BLACK); // uszczelka i uchwyt
  for (const s of [-1, 1]) {
    put(deco, s * (hw + 0.17), 0, 0.12, 0.34, D.h + 0.1, 0.3, DARK);
    for (let i = 0; i < 6; i++) put(deco, s * (hw + 0.17), 0.05 + i * 0.22, 0.135, 0.36, 0.22, 0.3, i % 2 ? BLACK : YELLOW); // pasy ostrzegawcze
    put(deco, s * (hw + 0.62), 0, 0.42, 0.18, 0.95, 0.18, YELLOW); put(deco, s * (hw + 0.62), 0.6, 0.42, 0.2, 0.14, 0.2, BLACK); // odboje
    lamp(s * (hw - 0.75), D.h + 0.62);
  }
  put(deco, 0, D.h + 0.02, 0.2, D.w + 0.68, 0.42, 0.46, RED); put(deco, 0, D.h + 0.44, 0.24, D.w + 0.84, 0.07, 0.56, DARK); // skrzynka rolety z daszkiem
  function lamp(a, y) { put(deco, a, y, 0.2, 0.06, 0.06, 0.4, DARK); put(deco, a, y - 0.08, 0.46, 0.42, 0.12, 0.26, DARK); put(deco, a, y - 0.11, 0.46, 0.34, 0.03, 0.2, LAMP); }

  // ---------- obok bramy: szersza strona = biuro (drzwi i witryna), węższa = opony na ścianie i skrzynka elektryczna
  const wide = a1 - hw > -a0 - hw ? 1 : -1, room = (s) => (s > 0 ? a1 : -a0) - hw - 1.0, W = room(wide), N = room(-wide), A = (s, q) => s * (hw + 0.85 + q);
  if (W > 1.3) {
    const door = A(wide, 0.6);
    put(deco, door, 0, 0.08, 1.24, 2.45, 0.16, DARK); put(deco, door, 0.16, 0.14, 1.0, 2.12, 0.1, RED); put(gloss, door, 1.3, 0.17, 0.62, 0.75, 0.08, GLASS); put(deco, door + 0.36, 1.05, 0.22, 0.06, 0.24, 0.08, GREY);
    put(deco, door, 2.62, 0.5, 1.6, 0.1, 1.0, DARK); put(deco, door, 0, 0.45, 1.4, 0.16, 0.8, CONCRETE);
    const w = Math.min(W - 1.5, 3.6);
    if (w > 0.9) {
      const a = A(wide, 1.4 + w / 2), m = Math.max(1, Math.round(w / 1.2)); put(deco, a, 1.0, 0.07, w, 1.75, 0.14, DARK);
      for (let i = 0; i < m; i++) put(gloss, a + (i - (m - 1) / 2) * (w - 0.1) / m, 1.12, 0.1, (w - 0.1) / m - 0.09, 1.51, 0.12, GLASS);
      put(deco, a, 0.9, 0.16, w + 0.2, 0.1, 0.32, GREY);
    }
  }
  if (N > 0.9) {
    const a = A(-wide, Math.min(N / 2, 1.1));
    for (let k = 0; k < Math.min(2, Math.floor(N / 0.9)); k++) for (const y of [1.55, 2.45]) tire(A(-wide, 0.45 + k * 0.95), y);
    put(deco, a, 1.02, 0.12, Math.min(N, 2), 0.06, 0.24, GREY);
  }
  function tire(a, y) { // opona na haku: ośmiokątny pierścień i felga
    const R = 0.4, r = 0.21, k = 12, p = (q, rr, o) => { const [x, z] = F.at(a + Math.cos(q) * rr, o); return [x, y0 + y + Math.sin(q) * rr, z]; }, nrm = [F.fx, 0, F.fz];
    for (let i = 0; i < k; i++) {
      const q0 = i / k * 6.2832, q1 = (i + 1) / k * 6.2832, qm = (q0 + q1) / 2, out = [F.ux * Math.cos(qm), Math.sin(qm), F.uz * Math.cos(qm)];
      deco.quad(p(q0, r, 0.3), p(q0, R, 0.3), p(q1, R, 0.3), p(q1, r, 0.3), nrm, Z4, RUBBER); deco.quad(p(q0, R, 0.3), p(q0, R, 0.02), p(q1, R, 0.02), p(q1, R, 0.3), out, Z4, BLACK);
      deco.tri(p(q0, r, 0.22), p(q1, r, 0.22), p(0, 0, 0.22), nrm, Z4, i % 2 ? GREY : SLAT[0]);
    }
  }

  // ---------- boki i tył: pas okien, rynny, kratka wentylacyjna
  const box = (geo, x, y, z, along, w, h, t, c) => cbox(geo, x, y0 + y, z, along ? w : t, h, along ? t : w, c, true);
  for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (sx === F.fx && sz === F.fz) continue;
    const along = !!sz, L = along ? b.w : b.d, wx = b.x + sx * b.w / 2, wz = b.z + sz * b.d / 2, m = Math.max(2, Math.floor((L - 2) / 2.6)), P = (u, o) => (along ? [wx + u, wz + sz * o] : [wx + sx * o, wz + u]);
    for (let i = 0; i < m; i++) { const u = (i - (m - 1) / 2) * (L - 1.6) / m, w = (L - 1.6) / m - 0.5, [x, z] = P(u, 0.04), [gx, gz] = P(u, 0.07); box(deco, x, H - 2.6, z, along, w, 1.2, 0.12, DARK); for (const s of [-1, 1]) { const [qx, qz] = P(u + s * w / 4, 0.07); box(gloss, qx, H - 2.5, qz, along, w / 2 - 0.1, 1.0, 0.12, GLASS); } box(deco, gx, H - 2.68, gz, along, w + 0.16, 0.08, 0.26, GREY); }
    for (const s of [-1, 1]) { const [x, z] = P(s * (L / 2 - 0.5), 0.12); box(deco, x, 0.1, z, along, 0.13, H - 0.8, 0.13, GREY); box(deco, x, H - 0.8, z, along, 0.32, 0.22, 0.22, GREY); for (const y of [1.8, 4]) box(deco, x, y, z, along, 0.2, 0.06, 0.2, DARK); }
    const [vx, vz] = P(L * 0.18, 0.06); box(deco, vx, 2.1, vz, along, 1, 0.8, 0.12, GREY); for (let k = 0; k < 5; k++) { const [x, z] = P(L * 0.18, 0.1); box(deco, x, 2.17 + k * 0.14, z, along, 0.88, 0.07, 0.12, DARK); }
  }
}

// Napisy: szyld nad bramą i tabliczki (osobne siatki z teksturą, z daleka znikają małe)
export function cityGarageSigns(root, b, cg, signBoard) {
  const F = frontOf(b, cg), { fx, fz } = F, D = cg.door, [lx, lz] = F.at(0, 0.5), half = Math.min(F.a1, -F.a0);
  const label = boardSprite('Garaż · twoje auta', { color: '#991b1b', scale: 0.62 }); label.position.set(lx, b.y0 + D.h + 1.42, lz); root.add(signBoard(label, fx, fz, half * 1.9));
  const plate = (tex, w, h, a, y, o) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex })), [x, z] = F.at(a, o); m.position.set(x, b.y0 + y, z); m.rotation.y = Math.atan2(fx, fz); m.userData.cull = 'detail'; root.add(m); };
  const text = (t, bg, fg) => canvasTexture(`garaz:${t}`, 512, 128, (x, w, h) => { x.fillStyle = bg; x.fillRect(0, 0, w, h); x.strokeStyle = fg; x.lineWidth = 5; x.strokeRect(8, 8, w - 16, h - 16); x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; let s = 74; do x.font = `700 ${s}px ${FONT}`; while (x.measureText(t).width > w - 50 && (s -= 3) > 12); x.fillText(t, w / 2, h * 0.54); });
  plate(text('NIE ZASTAWIAĆ BRAMY', '#f0b41c', '#1a1c1f'), 1.9, 0.42, 0, D.h * 0.42, 0.19);
}
