// v84: willa Łysego – stary ceglany dwór emerytowanego bossa. Wieżyczka, łamany dach z łupka z lukarnami, portyk z kolumnami i balkonem,
// okna z kamiennymi opaskami (część świeci), garaże w tym samym stylu, mur z przęsłami, brama, fontanna z popiersiem, basen i ogród.
// Układ lokalny: środek podwórka, front na +Z. Bryły, przez które się nie przechodzi, latarnie i kostka: shared/map.js (buildLysy).
import * as THREE from 'three';
import { box, cyl, bake, mat } from './models.js';
import { Geo } from './geo.js';
import { SURF } from './surfaces.js';
import { lam, std, facadeMaterial, worldNoise, DUSK_WINDOWS } from './materials.js';
import * as TX from './textures.js';
import { shrub, blossom } from './shrubs.js';

const STONE = 0xa39d90, STONE2 = 0x857f74, IRON = 0x191c20, GOLD = 0xb08a35, OAK = 0x4a2b1a, SLATE = 0x3b3c3f, LIT = 0xfff2cf, LEAF = 0x3d5a35, YEW = 0x2c4630, IVY = 0x37512f;
const BRICK = new THREE.Color(0x9a5444), ASHLAR = new THREE.Color(0xa8a294), ROOF = new THREE.Color(0x5b5a5c), PALE = new THREE.Color(0xffffff);

// ------------------------------------------------------------------ szyby
// Cztery okna w jednej teksturze: ciemne, zasłony, roleta do połowy i zaciągnięte zasłony z cieniem gospodarza.
const DARK = 0, CURTAIN = 1, BLIND = 2, BOSS = 3;
function paneTextures() {
  const W = 1024, H = 512, C = W / 4, mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d')]; }, [cc, x] = mk(), [ec, e] = mk();
  e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
  for (let k = 0; k < 4; k++) {
    const g = x.createLinearGradient(k * C, 0, k * C, H); g.addColorStop(0, '#5a6670'); g.addColorStop(0.55, '#2a3138'); g.addColorStop(1, '#171b20'); x.fillStyle = g; x.fillRect(k * C, 0, C, H);
    if (k === DARK) { x.fillStyle = 'rgba(190,205,215,.16)'; x.beginPath(); x.moveTo(20, H); x.lineTo(110, H); x.lineTo(236, 0); x.lineTo(150, 0); x.fill(); continue; }
    e.save(); e.beginPath(); e.rect(k * C, 0, C, H); e.clip(); e.translate(k * C, 0);
    const l = e.createRadialGradient(C / 2, H * 0.32, 10, C / 2, H * 0.4, H * 0.62); l.addColorStop(0, '#ffc077'); l.addColorStop(0.45, '#d07f34'); l.addColorStop(1, '#6a3411'); e.fillStyle = l; e.fillRect(0, 0, C, H);
    const drape = (x0, x1) => { for (let q = x0; q < x1; q += 2) { const v = 0.5 + 0.5 * Math.sin(q * 0.23 + 2 * Math.sin(q * 0.05)); e.fillStyle = `rgba(48,10,6,${0.35 + 0.35 * v})`; e.fillRect(q, 0, 2, H); } };
    if (k === CURTAIN) { drape(0, 74); drape(C - 74, C); }
    else if (k === BLIND) { e.fillStyle = 'rgba(60,28,8,.55)'; e.fillRect(0, 0, C, H * 0.46); for (let q = 0; q < H * 0.46; q += 15) { e.fillStyle = 'rgba(20,8,2,.35)'; e.fillRect(0, q, C, 3); } }
    else { // Łysy patrzy na podwórko: sam cień na zasłonie
      e.fillStyle = '#1d0c05'; const el = (px, py, rx, ry) => { e.beginPath(); e.ellipse(px, py, rx, ry, 0, 0, 7); e.fill(); };
      el(C / 2, 205, 37, 66); for (const s of [-1, 1]) el(C / 2 + s * 38, 210, 6, 15); e.fillRect(C / 2 - 20, 250, 40, 80); el(C / 2, 500, 94, 182);
      for (let q = 0; q < C; q += 2) { e.fillStyle = `rgba(48,10,6,${0.13 + 0.13 * Math.sin(q * 0.2)})`; e.fillRect(q, 0, 2, H); }
    }
    e.restore();
  }
  return [cc, ec].map((c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; });
}
function paneMaterial() {
  const [map, emissiveMap] = paneTextures(), m = std({ map, emissiveMap, emissive: 0xffffff, roughness: 0.16, metalness: 0.5 });
  m.onBeforeCompile = (sh) => { sh.uniforms.uDusk = DUSK_WINDOWS; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uDusk;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= uDusk * 1.05;'); };
  m.customProgramCacheKey = () => 'villaPane'; return m;
}
// Tafla wody w fontannie i basenie: ciemna, z drobną zmarszczką i odbiciem nieba z ukosa
function waterMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0x0f2b30, roughness: 0.12, metalness: 0.35, transparent: true, opacity: 0.93, normalMap: rippleNormal(), normalScale: new THREE.Vector2(0.35, 0.35) });
}
function rippleNormal() {
  const n = 128, d = new Uint8Array(n * n * 4), T = Math.PI * 2 / n, h = (i, j) => Math.sin(i * T * 3 + Math.sin(j * T * 2) * 1.4) + Math.sin(j * T * 5 + Math.sin(i * T * 3) * 1.1) * 0.7 + Math.sin((i + j) * T * 7) * 0.35;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = (j * n + i) * 4; d[o] = 128 + (h(i - 1, j) - h(i + 1, j)) * 90; d[o + 1] = 128 + (h(i, j - 1) - h(i, j + 1)) * 90; d[o + 2] = 235; d[o + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

export function buildVilla(LY, { bossTex, signTex, put }) {
  const V = LY.villa, root = new THREE.Group(), detail = new THREE.Group(); root.position.set(V.x, V.y, V.z); root.add(detail); root.userData.detail = detail;
  const L = (q) => [q.x - V.x, q.z - V.z];
  const solid = new THREE.Group(), fine = new THREE.Group(); // bryły i drobiazg: po jednej scalonej siatce
  const brick = new Geo(), ashlar = new Geo(), roof = new Geo(), pane = new Geo(), pave = new Geo(), lawn = new Geo();
  const add = (m, surf, to = solid) => { if (surf != null) m.userData.surf = surf; to.add(m); return m; };
  const S = (w, h, d, x, y, z, c = STONE, to = solid) => add(box(w, h, d, c, x, y, z), SURF.concrete, to);
  const I = (w, h, d, x, y, z, c = IRON, to = fine) => add(box(w, h, d, c, x, y, z), SURF.metal, to);
  const turn = (pts, c, x, y, z, seg = 16, surf = SURF.concrete, to = solid) => { const m = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), seg), mat(c)); m.position.set(x, y, z); return add(m, surf, to); }; // bryła toczona (kolumny, urny)

  // --- ściany i dachy
  const face = (G, a, b, c, d, col, tile = 3) => { // czworokąt nachylony; słoje i dachówki poziomo
    const A = new THREE.Vector3(...a), u = new THREE.Vector3(...b).sub(A), n = u.clone().cross(new THREE.Vector3(...d).sub(A)).normalize(), U = u.clone().normalize(), W = n.clone().cross(U), uv = (p) => { const q = new THREE.Vector3(...p); return [q.dot(U) / tile, q.dot(W) / tile]; };
    G.quad(a, b, c, d, n.toArray(), [a, b, c, d].map(uv), col);
  };
  const ring = (G, x0, x1, z0, z1, y0, y1, col) => { let u = 0; for (const [ax, az, bx, bz] of [[x0, z1, x1, z1], [x1, z1, x1, z0], [x1, z0, x0, z0], [x0, z0, x0, z1]]) { G.wall(ax, az, bx, bz, y0, y1, col, { u0: u, vBase: 0 }); u += Math.hypot(bx - ax, bz - az); } };
  const band = (x0, x1, z0, z1, y, h, out, c = STONE) => { const w = x1 - x0 + out * 2, d = z1 - z0 + out * 2, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, t = out + 0.1; S(w, h, t, cx, y, z1 + out - t / 2, c); S(w, h, t, cx, y, z0 - out + t / 2, c); S(t, h, d - t * 2, x0 - out + t / 2, y, cz, c); S(t, h, d - t * 2, x1 + out - t / 2, y, cz, c); };
  // dach łamany: strome połacie i płaski środek
  const mansard = (x0, x1, z0, z1, y0, y1, out, inset) => {
    const a = [x0 - out, y0, z1 + out], b = [x1 + out, y0, z1 + out], c = [x1 + out, y0, z0 - out], d = [x0 - out, y0, z0 - out], A = [x0 + inset, y1, z1 - inset], B = [x1 - inset, y1, z1 - inset], C = [x1 - inset, y1, z0 + inset], D = [x0 + inset, y1, z0 + inset];
    face(roof, a, b, B, A, ROOF); face(roof, b, c, C, B, ROOF); face(roof, c, d, D, C, ROOF); face(roof, d, a, A, D, ROOF); face(roof, A, B, C, D, new THREE.Color(0x3a3b3d));
    S(x1 - x0 + out * 2, 0.06, z1 - z0 + out * 2, (x0 + x1) / 2, y0 - 0.04, (z0 + z1) / 2, STONE2);
  };
  // cegła narożna: na przemian dłuższe i krótsze kamienie
  const quoins = (x, z, sx, sz, y0, y1) => { for (let y = y0, k = 0; y + 0.42 <= y1; y += 0.46, k++) { const a = k % 2 ? 0.95 : 0.6, b = k % 2 ? 0.6 : 0.95; S(a, 0.42, b, x + sx * (0.06 - a / 2), y + 0.21, z + sz * (0.06 - b / 2), k % 3 ? STONE : 0x969083); } };

  // --- okno: szyba na ścianie, opaska, parapet, klucz, ramy i szprosy. (x, y, z) – środek dołu otworu, rot – obrót ściany
  const N = new THREE.Vector3(), glass = (x, y, z, rot, w, h, k, o = 0.03) => {
    const c = Math.cos(rot), s = Math.sin(rot), P = (u, v) => [x + u * c + o * s, y + v, z - u * s + o * c]; N.set(s, 0, c);
    pane.quad(P(-w / 2, 0), P(w / 2, 0), P(w / 2, h), P(-w / 2, h), N.toArray(), [[k / 4 + 0.004, 0], [(k + 1) / 4 - 0.004, 0], [(k + 1) / 4 - 0.004, 1], [k / 4 + 0.004, 1]], PALE);
  };
  const win = (x, y, z, rot, w, h, k = DARK, { cap = false, rail = false } = {}) => {
    glass(x, y, z, rot, w, h, k);
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot; solid.add(g); const f = new THREE.Group(); f.position.copy(g.position); f.rotation.y = rot; fine.add(f);
    for (const s of [-1, 1]) S(0.24, h + 0.1, 0.16, s * (w / 2 + 0.12), h / 2, 0.08, STONE, g);
    S(w + 0.62, 0.3, 0.2, 0, h + 0.15, 0.1, STONE, g); S(0.3, 0.42, 0.28, 0, h + 0.18, 0.14, 0xb5ae9f, g); S(w + 0.7, 0.14, 0.32, 0, -0.07, 0.16, 0xb5ae9f, g);
    if (cap) S(w + 0.9, 0.12, 0.34, 0, h + 0.4, 0.17, 0xb5ae9f, g);
    const F = (a, b, u, v) => add(box(a, b, 0.07, 0xd9d2c2, u, v, 0.055), SURF.none, f), n = w > 1.3 ? 3 : 2;
    F(w, 0.08, 0, 0.04); F(w, 0.08, 0, h - 0.04); F(w, 0.07, 0, h * 0.7); for (const s of [-1, 1]) F(0.08, h, s * (w / 2 - 0.04), h / 2); for (let i = 1; i < n; i++) F(0.05, h, -w / 2 + w * i / n, h / 2);
    if (rail) { I(w + 0.5, 0.05, 0.05, 0, 0.75, 0.42, IRON, f); for (let i = 0; i <= 7; i++) I(0.025, 0.75, 0.025, (i / 7 - 0.5) * (w + 0.46), 0.375, 0.42, IRON, f); for (const s of [-1, 1]) I(0.04, 0.05, 0.4, s * (w / 2 + 0.23), 0.75, 0.22, IRON, f); }
  };
  const lantern = (x, y, z, to = fine) => { // sześciokątna latarnia, y – środek światła
    add(cyl(0.15, 0.1, 0.34, LIT, x, y, z, 6), SURF.none, to); add(cyl(0.02, 0.24, 0.17, IRON, x, y + 0.255, z, 6), SURF.metal, to); add(cyl(0.12, 0.09, 0.05, IRON, x, y - 0.19, z, 6), SURF.metal, to);
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + Math.PI / 6, r = 0.145; I(0.022, 0.36, 0.022, x + Math.sin(a) * r, y, z + Math.cos(a) * r, IRON, to); }
  };

  // ================================================================ dwór: 26 × 14, dwie kondygnacje i łamany dach
  const X0 = -13, X1 = 13, Z0 = -25, Z1 = -11, EAVE = 7.2, TOP = 10.6;
  ring(brick, X0, X1, Z0, Z1, 0, EAVE, BRICK);
  band(X0, X1, Z0, Z1, 0.35, 0.7, 0.14, STONE2); band(X0, X1, Z0, Z1, 0.74, 0.1, 0.2); band(X0, X1, Z0, Z1, 3.85, 0.26, 0.12); band(X0, X1, Z0, Z1, 6.72, 0.16, 0.1); band(X0, X1, Z0, Z1, EAVE - 0.06, 0.3, 0.42);
  for (let k = 0; k <= 40; k++) { const x = X0 + 0.2 + k * 0.64; for (const [z, s] of [[Z1, 1], [Z0, -1]]) S(0.26, 0.2, 0.26, x, EAVE - 0.31, z + s * 0.13, STONE, fine); } // ząbki gzymsu
  for (const [x, z, sx, sz] of [[X0, Z1, -1, 1], [X0, Z0, -1, -1], [X1, Z0, 1, -1]]) quoins(x, z, sx, sz, 0.82, 6.6);
  mansard(X0, X1, Z0, Z1, EAVE + 0.1, TOP, 0.4, 1.9);
  band(X0 + 1.9, X1 - 1.9, Z0 + 1.9, Z1 - 1.9, TOP + 0.03, 0.14, 0.06, SLATE);
  for (let x = X0 + 2.1; x < X1 - 1.9; x += 0.55) for (const z of [Z1 - 1.9, Z0 + 1.9]) { I(0.035, 0.42, 0.035, x, TOP + 0.3, z); } // kuty grzebień na dachu
  for (const z of [Z1 - 1.9, Z0 + 1.9]) I(X1 - X0 - 4, 0.04, 0.04, 0, TOP + 0.36, z);
  // kominy
  for (const [x, z] of [[-9, -21], [6.5, -21.5]]) { ring(brick, x - 0.9, x + 0.9, z - 0.6, z + 0.6, TOP - 1.2, TOP + 2, BRICK); S(2.1, 0.22, 1.5, x, TOP + 2.05, z); S(1.9, 0.16, 1.3, x, TOP + 1.6, z); for (const s of [-0.45, 0.45]) add(cyl(0.2, 0.26, 0.6, 0x8a4b35, x + s, TOP + 2.45, z, 10), SURF.concrete); }
  // okna: front, boki, tył
  const G0 = 1.05, U0 = 4.5, GH = 2.15, UH = 1.75;
  for (const [x, k, u] of [[-10.8, CURTAIN, DARK], [-7.5, CURTAIN, BOSS], [7.5, BLIND, DARK]]) { win(x, G0, Z1, 0, 1.5, GH, k, { cap: true }); win(x, U0, Z1, 0, 1.4, UH, u, { rail: u !== BOSS }); }
  for (const x of [-3.5, 3.5]) { win(x, G0, Z1, 0, 1.15, GH, CURTAIN); win(x, U0, Z1, 0, 1.15, UH, x < 0 ? DARK : CURTAIN); }
  [-22.4, -18, -13.6].forEach((z, i) => { win(X0, G0, z, -Math.PI / 2, 1.4, GH, i === 1 ? BLIND : DARK, { cap: true }); win(X0, U0, z, -Math.PI / 2, 1.3, UH, i === 2 ? CURTAIN : DARK); });
  [-22.4, -18].forEach((z, i) => { win(X1, G0, z, Math.PI / 2, 1.4, GH, i ? CURTAIN : DARK, { cap: true }); win(X1, U0, z, Math.PI / 2, 1.3, UH, i ? DARK : BLIND); });
  [-10.5, -6.3, 6.3, 10.5].forEach((x, i) => { win(x, G0, Z0, Math.PI, 1.5, GH, i === 1 ? CURTAIN : DARK, { cap: true }); win(x, U0, Z0, Math.PI, 1.4, UH, i === 2 ? BLIND : DARK); });
  for (const x of [-2.6, 0, 2.6]) { win(x, 0.9, Z0, Math.PI, 1.7, 2.3, CURTAIN); win(x, U0, Z0, Math.PI, 1.4, UH, x ? DARK : CURTAIN, { rail: true }); } // wysokie okna salonu nad tarasem z basenem
  // lukarny
  const dormer = (x, z, s, k) => { const g = s > 0 ? 0 : Math.PI, y = 7.95; S(1.9, 1.75, 1.9, x, y + 0.85, z - s * 0.95, 0x6f6a60); win(x, y + 0.12, z, g, 0.95, 1.15, k);
    for (const q of [-1, 1]) { const r = add(box(1.32, 0.1, 2.3, SLATE, x + q * 0.55, y + 2.02, z - s * 0.85), SURF.concrete); r.rotation.z = -q * 0.62; } const t = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 1.02, 0.72, 4, 1).rotateY(Math.PI / 4).scale(1.18, 1, 0.12), mat(STONE)); t.position.set(x, y + 2, z + s * 0.02); add(t, SURF.concrete); };
  dormer(-9.2, Z1 - 0.35, 1, CURTAIN); dormer(8, Z1 - 0.35, 1, DARK); for (const x of [-8, 0, 8]) dormer(x, Z0 + 0.35, -1, x ? DARK : BLIND);

  // --- portyk: taras ze schodkiem, cztery kolumny na dwie kondygnacje, belka z napisem, fronton z herbem, balkon nad drzwiami
  S(11.4, 0.24, 4.7, 0, 0.12, -8.65, 0x8d877b); S(12, 0.12, 0.5, 0, 0.06, -6.05, STONE2); for (const s of [-1, 1]) S(0.3, 0.12, 4.9, s * 5.85, 0.06, -8.5, STONE2);
  for (const c of V.columns) { const [x, z] = L(c); S(0.95, 0.22, 0.95, x, 0.35, z, 0xb5ae9f); turn([[0.44, 0], [0.46, 0.08], [0.38, 0.2], [0.36, 0.26], [0.37, 1.8], [0.31, 5.25], [0.36, 5.32], [0.31, 5.4], [0.42, 5.62]], 0xb5ae9f, x, 0.46, z, 20); S(0.95, 0.2, 0.95, x, 6.18, z, 0xb5ae9f); }
  for (const s of [-1, 1]) S(0.7, 6.04, 0.2, s * 4.7, 3.26, Z1 + 0.1, 0xb5ae9f); // pilastry
  S(11.2, 0.75, 4.3, 0, 6.65, -8.9, 0xb0a99a); S(11.8, 0.18, 4.7, 0, 7.1, -8.8, 0xb5ae9f);
  { const a = 5.75, y0 = 7.18, y1 = 9.35, zf = -6.7, zb = -13, sh = new THREE.Shape([[-a, 0], [a, 0], [0, y1 - y0]].map((p) => new THREE.Vector2(...p)));
    const tym = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 4.2, bevelEnabled: false }), mat(0x9b9486)); tym.position.set(0, y0, zf - 4.35); add(tym, SURF.concrete);
    face(roof, [a + 0.35, y0, zf + 0.15], [a + 0.35, y0, zb], [0, y1 + 0.12, zb], [0, y1 + 0.12, zf + 0.15], ROOF); face(roof, [-a - 0.35, y0, zb], [-a - 0.35, y0, zf + 0.15], [0, y1 + 0.12, zf + 0.15], [0, y1 + 0.12, zb], ROOF);
    const len = Math.hypot(a + 0.3, y1 - y0 + 0.1), an = Math.atan2(y1 - y0 + 0.1, a + 0.3); for (const s of [-1, 1]) { const m = S(len, 0.22, 0.42, s * (a + 0.3) / 2, (y0 + y1) / 2 + 0.02, zf - 0.02, 0xb5ae9f); m.rotation.z = -s * an; }
    const crest = new THREE.Mesh(new THREE.CircleGeometry(0.68, 32), new THREE.MeshLambertMaterial({ map: crestTexture() })); crest.position.set(0, y0 + 0.88, zf - 0.13); root.add(crest);
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.07, 8, 32), mat(GOLD)); r.position.set(0, y0 + 0.88, zf - 0.13); add(r, SURF.metal);
    const fr = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 0.62), new THREE.MeshLambertMaterial({ map: friezeTexture(put), polygonOffset: true, polygonOffsetFactor: -2 })); fr.position.set(0, 6.65, -6.735); root.add(fr); }
  // drzwi: dwa dębowe skrzydła z płycinami, kołatki, półokrągłe naświetle, kamienny łuk
  { const z = Z1 + 0.1, W = 2.4, H = 2.75, y = 0.24; S(W + 1.1, 0.02, 0.6, 0, y + 0.01, z + 0.4, 0x5b1d1d); // wycieraczka
    for (const s of [-1, 1]) { add(box(W / 2 - 0.02, H, 0.12, OAK, s * W / 4, y + H / 2, z + 0.06), SURF.wood); for (const [v, h] of [[0.6, 0.8], [1.45, 0.6], [2.2, 0.6]]) { add(box(0.82, h, 0.06, 0x5c3823, s * W / 4, y + v, z + 0.14), SURF.wood); add(box(0.6, h - 0.22, 0.05, OAK, s * W / 4, y + v, z + 0.18), SURF.wood); }
      const k = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.018, 6, 16), mat(GOLD)); k.position.set(s * 0.3, y + 1.42, z + 0.23); add(k, SURF.metal, fine); S(0.34, H + 0.1, 0.3, s * (W / 2 + 0.17), y + H / 2, z + 0.15, 0xb5ae9f); }
    I(W, 0.2, 0.03, 0, y + 0.14, z + 0.13, 0x6e5a2c, fine);
    const n = 14, R0 = W / 2, uv = (a) => [0.375 + Math.cos(a) * 0.11, 0.6 + Math.sin(a) * 0.3]; for (let k = 0; k < n; k++) { const a = Math.PI * k / n, b = Math.PI * (k + 1) / n, P = (t) => [Math.cos(t) * R0, y + H + 0.08 + Math.sin(t) * 0.95, z + 0.05]; pane.tri([0, y + H + 0.08, z + 0.05], P(a), P(b), [0, 0, 1], [[0.375, 0.6], uv(a), uv(b)], PALE); }
    for (let k = 1; k < 5; k++) { const a = Math.PI * k / 5, l = 0.95 / Math.hypot(Math.cos(a) * 0.95 / R0, Math.sin(a)), m = I(l, 0.04, 0.05, Math.cos(a) * l / 2, y + H + 0.08 + Math.sin(a) * l / 2, z + 0.08); m.rotation.z = a; }
    const arc = new THREE.Shape(); arc.absellipse(0, 0, R0 + 0.36, 1.31, 0, Math.PI, false); arc.lineTo(-R0, 0); arc.absellipse(0, 0, R0, 0.95, Math.PI, 0, true); const m = new THREE.Mesh(new THREE.ExtrudeGeometry(arc, { depth: 0.3, bevelEnabled: false, curveSegments: 18 }), mat(0xb5ae9f)); m.position.set(0, y + H + 0.05, z); add(m, SURF.concrete); S(0.36, 0.62, 0.42, 0, y + H + 1.22, z + 0.21, 0xc0b9aa); }
  // balkon
  S(4.6, 0.2, 1.6, 0, 4.4, Z1 + 0.8, 0xb5ae9f); for (const s of [-1.8, 1.8]) S(0.28, 0.5, 1, s, 4.06, Z1 + 0.5); win(0, 4.5, Z1, 0, 1.7, 1.95, CURTAIN);
  I(4.5, 0.07, 0.07, 0, 5.45, Z1 + 1.52); I(4.5, 0.05, 0.05, 0, 4.6, Z1 + 1.52); for (const s of [-1, 1]) I(0.07, 0.07, 1.5, s * 2.22, 5.45, Z1 + 0.77);
  for (let k = 0; k <= 22; k++) { const m = I(0.03, 0.86, 0.03, -2.2 + k * 0.2, 5.02, Z1 + 1.52); if (k % 2) add(new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.014, 5, 10), mat(GOLD)), SURF.metal, fine).position.set(m.position.x, 5.2, Z1 + 1.52); }
  for (const s of [-1, 1]) for (let k = 1; k < 7; k++) I(0.03, 0.86, 0.03, s * 2.22, 5.02, Z1 + k * 0.22);

  // --- wieżyczka: ośmiobok z ciosanego kamienia, dach stożkowy ze szpicem
  { const [cx, cz] = L(V.turret), R = 2.95, H = 8.7, P = (k, r) => { const a = Math.PI / 8 + k * Math.PI / 4; return [cx + Math.sin(a) * r, cz + Math.cos(a) * r]; };
    let u = 0; const side = 2 * R * Math.sin(Math.PI / 8);
    for (let k = -1; k < 7; k++) { const [ax, az] = P(k, R), [bx, bz] = P(k + 1, R); ashlar.wall(ax, az, bx, bz, 0, H, ASHLAR, { u0: u, vBase: 0 }); u += side;
      const [ex, ez] = P(k, R + 0.5), [fx, fz] = P(k + 1, R + 0.5), base = [ex, H + 0.1, ez], tip = [cx, H + 4.3, cz]; const A = new THREE.Vector3(...base), B = new THREE.Vector3(fx, H + 0.1, fz), T = new THREE.Vector3(...tip), n = B.clone().sub(A).cross(T.clone().sub(A)).normalize(), l = A.distanceTo(B), h = 4.9; roof.tri(base, [fx, H + 0.1, fz], tip, n.toArray(), [[0, 0], [l / 3, 0], [l / 6, h / 3]], ROOF); }
    const oct = (r0, r1, h, y, c = STONE) => { const m = cyl(r0, r1, h, c, cx, y, cz, 8); m.rotation.y = Math.PI / 8; return add(m, SURF.concrete); };
    oct(R + 0.16, R + 0.2, 0.75, 0.37, STONE2); oct(R + 0.1, R + 0.1, 0.24, 3.85, 0xb5ae9f); oct(R + 0.1, R + 0.1, 0.18, 7.35, 0xb5ae9f); oct(R + 0.5, R + 0.12, 0.42, H - 0.1, 0xb5ae9f);
    const ap = R * Math.cos(Math.PI / 8); for (let k = -1; k < 3; k++) { const a = k * Math.PI / 4, x = cx + Math.sin(a) * ap, z = cz + Math.cos(a) * ap; if (k < 0) { win(x, 4.6, z, a, 1, 2.2, DARK); continue; } win(x, 1.1, z, a, 1.15, 2.2, k === 1 ? CURTAIN : BLIND); win(x, 4.6, z, a, 1.15, 2.3, k === 1 ? DARK : CURTAIN); }
    turn([[0.16, 0], [0.05, 0.3], [0.2, 0.5], [0.05, 0.75], [0.02, 1.7]], GOLD, cx, H + 4.2, cz, 10, SURF.metal, fine); }

  // ================================================================ garaże
  { const G = V.garage, [gx, gz] = L(G), x0 = gx - G.w / 2, x1 = gx + G.w / 2, z0 = gz - G.d / 2, z1 = gz + G.d / 2, e = 3.95;
    ring(brick, x0, x1, z0, z1, 0, e, BRICK); band(x0, x1, z0, z1, 0.2, 0.4, 0.1, STONE2); band(x0, x1, z0, z1, e - 0.05, 0.26, 0.3); mansard(x0, x1, z0, z1, e + 0.08, G.h, 0.3, 2);
    for (const [z, s] of [[z1, 1], [z0, -1]]) quoins(x1, z, 1, s, 0.42, 3.7);
    for (const dz of [-7, 0, 7]) { const z = gz + dz, W = 3.5, H = 2.75, X = x1;
      for (const s of [-1, 1]) S(0.24, H, 0.36, X + 0.12, H / 2, z + s * (W / 2 + 0.18), STONE); S(0.26, 0.42, W + 1, X + 0.13, H + 0.21, z, STONE); S(0.36, 0.56, 0.42, X + 0.18, H + 0.26, z, 0xb5ae9f);
      add(box(0.15, H, W, 0x2f241d, X + 0.075, H / 2, z), SURF.wood);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) add(box(0.05, 0.58, 0.72, 0x4a3324, X + 0.16, 0.42 + r * 0.68, z + (c - 1.5) * 0.85), SURF.wood);
      for (let c = 0; c < 4; c++) { glass(X, 2.18, z + (c - 1.5) * 0.85, Math.PI / 2, 0.7, 0.42, dz ? DARK : CURTAIN, 0.17); }
      I(0.05, 0.05, 0.3, X + 0.21, 0.9, z, GOLD);
    }
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.7), new THREE.MeshLambertMaterial({ map: bossTex })); pl.position.set(x1 + 0.12, 1.75, z0 + 1.1); pl.rotation.y = Math.PI / 2; root.add(pl); add(box(0.08, 1.86, 1.36, 0x3a2a1c, x1 + 0.06, 1.75, z0 + 1.1), SURF.wood); }

  // ================================================================ mur, przęsła i brama
  for (const w of LY.walls) {
    const [x, z] = L(w), alongX = w.w > w.d, len = Math.max(w.w, w.d), n = Math.max(1, Math.round(len / 7.4)); ring(ashlar, x - w.w / 2, x + w.w / 2, z - w.d / 2, z + w.d / 2, 0, w.h, ASHLAR);
    S(alongX ? len : w.w + 0.24, 0.16, alongX ? w.d + 0.24 : len, x, w.h + 0.08, z, STONE2);
    const at = (t, y, a, h, b, c) => (alongX ? I(a, h, b, x + t, y, z, c) : I(b, h, a, x, y, z + t, c));
    for (let k = 0; k <= n; k++) { const t = -len / 2 + len * k / n, px = alongX ? x + t : x, pz = alongX ? z : z + t; if (Math.abs(pz - V.wz) < 1 && Math.abs(px) < V.gateW / 2 + 1) continue; if (!alongX && (k === 0 || k === n)) continue; S(0.95, w.h + 0.45, 0.95, px, (w.h + 0.45) / 2, pz, STONE); S(1.15, 0.16, 1.15, px, w.h + 0.53, pz, 0xb5ae9f); turn([[0.12, 0], [0.24, 0.14], [0.2, 0.32], [0, 0.42]], 0xb5ae9f, px, w.h + 0.6, pz, 10, SURF.concrete, fine); }
    at(0, w.h + 0.62, len, 0.045, 0.045); for (let t = -len / 2 + 0.35; t < len / 2; t += 0.42) at(t, w.h + 0.46, 0.035, 0.66, 0.035); // kute groty na murze
  }
  const zg = V.wz, gp = V.gateW / 2 + 0.5;
  for (const s of [-1, 1]) {
    S(1.5, 0.5, 1.5, s * gp, 0.25, zg, STONE2); S(1.25, 3.7, 1.25, s * gp, 1.95, zg, STONE); S(1.6, 0.2, 1.6, s * gp, 3.85, zg, 0xb5ae9f); S(1.3, 0.16, 1.3, s * gp, 4.03, zg, STONE2);
    for (let y = 0.9; y < 3.6; y += 0.62) S(1.32, 0.05, 1.32, s * gp, y, zg, STONE2, fine); // spoiny boniowania
    // otwarte skrzydło bramy: ramy, pręty z grotami, łuk rosnący ku środkowi
    const leaf = new THREE.Group(); leaf.position.set(s * V.gateW / 2, 0, zg); leaf.rotation.y = s * -1.35; fine.add(leaf); const at = (k) => -s * k * 0.36, hg = (k) => 2.15 + 0.75 * Math.sin(k / 15 * Math.PI / 2);
    for (let k = 0; k <= 15; k++) { I(0.045, hg(k), 0.045, at(k), 0.15 + hg(k) / 2, 0, IRON, leaf); add(cyl(0, 0.05, 0.2, GOLD, at(k), 0.25 + hg(k), 0, 6), SURF.metal, leaf); if (k) { const m = I(0.39, 0.06, 0.06, (at(k) + at(k - 1)) / 2, 0.12 + (hg(k) + hg(k - 1)) / 2, 0, IRON, leaf); m.rotation.z = -s * Math.atan2(hg(k) - hg(k - 1), 0.36); } }
    for (const y of [0.2, 1.1]) I(5.4, 0.07, 0.07, -s * 2.7, y, 0, IRON, leaf); I(5.4, 0.42, 0.02, -s * 2.7, 0.62, 0, IRON, leaf);
  }
  { // kuty łuk nad wjazdem z szyldem
    const n = 20, P = (k, r) => { const a = Math.PI * k / n; return [Math.cos(a) * gp, 4.1 + Math.sin(a) * r]; }; for (const r of [1.35, 2.35]) for (let k = 0; k < n; k++) { const [ax, ay] = P(k, r), [bx, by] = P(k + 1, r), m = I(Math.hypot(bx - ax, by - ay) + 0.03, 0.08, 0.08, (ax + bx) / 2, (ay + by) / 2, zg); m.rotation.z = Math.atan2(by - ay, bx - ax); }
    for (let k = 2; k < n - 1; k++) { const [ax, ay] = P(k, 1.35), [, by] = P(k, 2.35); I(0.04, by - ay, 0.04, ax, (ay + by) / 2, zg); }
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 0.94), new THREE.MeshLambertMaterial({ map: signTex })); sg.position.set(0, 5.75, zg + 0.1); root.add(sg); const b = sg.clone(); b.rotation.y = Math.PI; b.position.z = zg - 0.1; root.add(b); I(7.36, 1.1, 0.14, 0, 5.75, zg, IRON, solid); }

  // ================================================================ latarnie
  for (const l of V.lamps) { const [x, z] = L(l);
    if (l.kind === 'post') { add(cyl(0.16, 0.2, 0.4, IRON, x, 0.2, z, 8), SURF.metal, solid); add(cyl(0.045, 0.075, l.h - 0.5, IRON, x, (l.h - 0.5) / 2 + 0.3, z, 8), SURF.metal, solid); I(0.6, 0.04, 0.04, x, l.h - 0.55, z); add(cyl(0.1, 0.1, 0.06, IRON, x, 1.1, z, 8), SURF.metal); }
    else if (l.kind === 'wall') { const side = x < -10; I(side ? 0.3 : 0.04, 0.05, side ? 0.04 : 0.3, x - (side ? 0.12 : 0), l.h + 0.36, z - (side ? 0 : 0.12)); I(side ? 0.04 : 0.16, 0.36, side ? 0.16 : 0.04, x - (side ? 0.22 : 0), l.h + 0.25, z - (side ? 0 : 0.26)); }
    else add(cyl(0.12, 0.2, 0.2, IRON, x, 4.18, z, 6), SURF.metal);
    lantern(x, l.h, z); }

  // ================================================================ fontanna z popiersiem gospodarza i basen
  const water = waterMaterial(), pool = (geo, x, y, z) => { const m = new THREE.Mesh(geo, water); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; m.userData.dynamic = true; root.add(m); };
  { const [x, z] = L(V.fountain); turn([[2.35, 0], [2.42, 0.12], [2.2, 0.2], [2.2, 0.55], [2.42, 0.62], [2.42, 0.74], [2, 0.74], [2, 0.3], [0, 0.3]], STONE, x, 0, z, 24);
    turn([[0.5, 0], [0.34, 0.2], [0.26, 0.6], [0.4, 0.85], [1.15, 1.15], [1.2, 1.24], [1.05, 1.24], [0.4, 1.02], [0, 1.02]], 0xb5ae9f, x, 0.3, z, 20); turn([[0.34, 0], [0.24, 0.12], [0.24, 0.3], [0.34, 0.4], [0, 0.4]], STONE2, x, 1.32, z, 12);
    pool(new THREE.CircleGeometry(2.02, 24), x, 0.62, z); pool(new THREE.CircleGeometry(1.08, 20), x, 1.47, z);
    const B = new THREE.Group(); B.position.set(x, 1.7, z); solid.add(B); const M = (geo, c, px, py, pz) => { const m = new THREE.Mesh(geo, mat(c)); m.position.set(px, py, pz); return add(m, SURF.metal, B); }, BR = 0x4a4335;
    M(new THREE.SphereGeometry(0.4, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 0.55), BR, 0, 0.17, 0); M(new THREE.CylinderGeometry(0.4, 0.2, 0.3, 18).scale(1, 1, 0.55), BR, 0, 0.03, 0); M(new THREE.CylinderGeometry(0.12, 0.15, 0.22, 12), BR, 0, 0.42, 0); M(new THREE.SphereGeometry(0.21, 18, 14).scale(0.88, 1.12, 1), BR, 0, 0.68, 0.01);
    M(new THREE.ConeGeometry(0.07, 0.2, 8).rotateX(Math.PI), BR, 0, 0.46, 0.17); for (const s of [-1, 1]) { M(new THREE.SphereGeometry(0.075, 10, 8).scale(1, 0.72, 0.35), IRON, s * 0.082, 0.71, 0.2); M(new THREE.SphereGeometry(0.05, 8, 6).scale(0.4, 1, 0.7), BR, s * 0.19, 0.68, 0); } M(new THREE.BoxGeometry(0.34, 0.025, 0.02), IRON, 0, 0.74, 0.19);
    M(new THREE.TorusGeometry(0.24, 0.03, 6, 20).rotateX(1.15), GOLD, 0, 0.27, 0.1); }
  { const P = V.pool, [x, z] = L(P), w = P.w, d = P.d, c = 0.75; for (const s of [-1, 1]) { S(w + c * 2, 0.24, c, x, 0.12, z + s * (d + c) / 2, 0xb0a99a); S(c, 0.24, d, x + s * (w + c) / 2, 0.12, z, 0xb0a99a); }
    add(box(w, 0.02, d, 0x1c4a4c, x, 0.05, z), SURF.none); pool(new THREE.PlaneGeometry(w, d), x, 0.17, z);
    for (const s of [-1, 1]) { const q = add(cyl(0.025, 0.025, 1, 0xb9c0c4, x + w / 2 - 0.4, 0.55, z + s * 0.28, 8), SURF.metal, fine); void q; I(0.6, 0.05, 0.05, x + w / 2 - 0.1, 1.05, z + s * 0.28, 0xb9c0c4); I(0.05, 0.8, 0.05, x + w / 2 + 0.2, 0.65, z + s * 0.28, 0xb9c0c4); }
    // liście, których nikt już nie wyławia
    for (let k = 0; k < 46; k++) { const h = (i) => { const v = Math.sin(k * 91.7 + i * 37.1) * 9731.3; return v - Math.floor(v); }, m = new THREE.Mesh(LEAF_GEO, mat([0x7a4a1c, 0x8f6a24, 0x5d3a1a][k % 3])); m.position.set(x + (h(1) - 0.5) * (w - 0.4), 0.185, z - d / 2 + 0.2 + h(2) * h(2) * (d - 0.4)); m.rotation.y = h(3) * 6; add(m, SURF.none, fine); }
    for (const s of [-1, 1]) for (const q of [0, 1]) { const bx = x + s * (9.1 + q * 1.5), bz = z + 0.2; for (let k = 0; k < 6; k++) add(box(0.1, 0.05, 1.35, 0x6b4a2d, bx - 0.3 + k * 0.12, 0.36, bz + 0.35), SURF.wood, fine); const bk = new THREE.Group(); bk.position.set(bx, 0.36, bz - 0.32); bk.rotation.x = 0.75; fine.add(bk); for (let k = 0; k < 6; k++) add(box(0.1, 0.05, 0.8, 0x6b4a2d, -0.3 + k * 0.12, 0, -0.4), SURF.wood, bk); for (const u of [-0.3, 0.3]) for (const v of [-0.2, 0.9]) add(box(0.06, 0.34, 0.06, 0x6b4a2d, bx + u, 0.17, bz + v), SURF.wood, fine); } }

  // ================================================================ kostka brukowa, krawężniki, trawnik
  const flat = (G, r, y, t, col) => { const x0 = r.x0 - V.x, x1 = r.x1 - V.x, z0 = r.z0 - V.z, z1 = r.z1 - V.z; G.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [[x0 / t, -z1 / t], [x1 / t, -z1 / t], [x1 / t, -z0 / t], [x0 / t, -z0 / t]], col); };
  for (const r of V.paved) flat(pave, r, 0.06, 1.9, new THREE.Color(0x8f8a82));
  flat(pave, { x0: V.x - 8.4, x1: V.x + 8.4, z0: V.z - 34.6, z1: V.z - 25 }, 0.06, 1.9, new THREE.Color(0x9a948a)); // taras przy basenie
  flat(lawn, { x0: V.x - V.wx, x1: V.x + V.wx, z0: V.z - V.wz, z1: V.z + V.wz }, 0.03, 7, new THREE.Color().setRGB(0.36, 0.43, 0.25, THREE.SRGBColorSpace));
  for (const [ax, az, bx, bz] of [[-22, 16, -6.5, 16], [-6.5, 16, -6.5, 34.6], [15, -9, 15, 24], [6.5, 24, 15, 24], [6.5, 24, 6.5, 34.6], [-22, -9, -5.9, -9], [5.9, -9, 9.4, -9], [-22, -9, -22, -7.2], [-22, 15.2, -22, 16], [-8.4, -34.6, -8.4, -25], [8.4, -34.6, 8.4, -25]]) S(Math.abs(bx - ax) + 0.2, 0.15, Math.abs(bz - az) + 0.2, (ax + bx) / 2, 0.075, (az + bz) / 2, STONE);

  // ================================================================ ogród
  const leafy = (r, c, x, y, z, o) => shrub(r, c, x, y, z, o).forEach((m) => fine.add(m));
  V.cypresses.forEach((c, i) => { const [x, z] = L(c); add(cyl(0.1, 0.13, 0.7, 0x4a3524, x, 0.35, z, 7), SURF.wood); [[0.5, 0.85], [0.6, 1.6], [0.58, 2.5], [0.48, 3.4], [0.35, 4.2], [0.2, 4.85]].forEach(([r, y], k) => leafy(r, YEW, x, y, z, { sy: 1.45, seed: i * 7 + k })); });
  for (const s of [-1, 1]) for (let k = 0; k < 10; k++) leafy(0.75, LEAF, s * (9.4 + k * 2.75), 0.62, V.wz - 1.5, { sy: 0.95, long: 2.1, seed: 40 + k + s * 20 }); // żywopłot pod murem
  // rabaty z różami pod oknami (tabliczka przy drodze: „Nie deptać róż!”)
  for (const [x0, x1] of [[-13, -6.1], [6.1, 9.2]]) { add(box(x1 - x0, 0.1, 1.7, 0x35271c, (x0 + x1) / 2, 0.08, -10), SURF.concrete);
    for (let x = x0 + 0.5, k = 0; x < x1 - 0.2; x += 0.85, k++) { const z = -10.2 + (k % 2) * 0.55, seed = 90 + k + x0; leafy(0.44, 0x3b5233, x, 0.42, z, { seed }); for (let q = 0; q < 4; q++) { const a = seed + q * 1.7; blossom(0.085, q % 3 ? 0x8d1522 : 0xb3202c, x + Math.cos(a) * 0.3, 0.78 + 0.1 * Math.sin(a * 3), z + Math.sin(a) * 0.3, { seed: a, stem: 0.2 }).forEach((m) => fine.add(m)); } } }
  // bluszcz: płaskie kępy na zachodnim narożniku i na wieżyczce
  const ivy = (x, y, z, rot, r, seed) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot; g.scale.set(1, 1, 0.3); shrub(r, IVY, 0, 0, 0, { sy: 1, seed }).forEach((m) => g.add(m)); fine.add(g); };
  const h01 = (a) => { const v = Math.sin(a * 127.1) * 43758.5; return v - Math.floor(v); };
  for (let k = 0; k < 34; k++) { const v = h01(k + 1), y = 0.4 + v * v * 6.2, sp = 3.2 * (1 - y / 8); if (k % 2) ivy(X0 + 0.1 + h01(k + 60) * sp * 0.55, y, Z1 + 0.08, 0, 0.45 + 0.3 * h01(k + 9), k); else ivy(X0 - 0.08, y, Z1 - h01(k + 60) * sp * 0.5, Math.PI / 2, 0.45 + 0.3 * h01(k + 9), k); }
  { const [cx, cz] = L(V.turret); for (let k = 0; k < 22; k++) { const a = Math.PI / 4 + (h01(k + 200) > 0.5 ? 1 : -1) * Math.PI / 8 + (h01(k + 90) - 0.5) * 0.3, y = 0.4 + h01(k + 120) ** 2 * 3.4; ivy(cx + Math.sin(a) * 2.85, y, cz + Math.cos(a) * 2.85, a, 0.4 + 0.25 * h01(k + 30), 300 + k); } }

  // ================================================================ siatki
  const mesh = (G, m, cast = true) => { const o = new THREE.Mesh(G.build(), m); o.castShadow = cast; o.receiveShadow = true; root.add(o); return o; };
  mesh(brick, facadeMaterial(TX.facadeMaps('gable-brick'), { glass: false })); mesh(ashlar, facadeMaterial(TX.facadeMaps('gable-stone'), { glass: false }));
  { const t = TX.roofTileMaps(); mesh(roof, std({ map: t.map, normalMap: t.normal, roughness: 0.7 })); }
  mesh(pane, paneMaterial(), false); mesh(pave, worldNoise(lam({ map: TX.pavingTexture() }), { amp: 0.4, scale: 21, wet: true }), false); mesh(lawn, worldNoise(lam({ map: TX.grassTexture() }), { amp: 0.6, scale: 19 }), false);
  for (const [g, to] of [[solid, root], [fine, detail]]) { const b = bake(g); b.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } }); to.add(b); }
  return root;
}
const LEAF_GEO = new THREE.CircleGeometry(0.09, 5).rotateX(-Math.PI / 2);

// Złote litery na ciemnym brązie nad kolumnami
function friezeTexture(put) {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 132; const x = c.getContext('2d'), w = c.width, h = c.height;
  x.fillStyle = '#1d1a17'; x.fillRect(0, 0, w, h); for (let k = 0; k < 900; k++) { x.fillStyle = `rgba(${k % 2 ? 90 : 0},${k % 2 ? 78 : 0},${k % 2 ? 60 : 0},.12)`; x.fillRect((k * 379) % w, (k * 97) % h, 3 + k % 9, 2); }
  x.strokeStyle = '#8a6c2c'; x.lineWidth = 5; x.strokeRect(9, 9, w - 18, h - 18); x.textAlign = 'center'; x.textBaseline = 'middle';
  x.letterSpacing = '26px'; x.fillStyle = 'rgba(0,0,0,.8)'; put(x, 'BOSS NA EMERYTURZE', w / 2 + 4, h / 2 + 8, w - 200, 88, '800'); x.fillStyle = '#c99c42'; put(x, 'BOSS NA EMERYTURZE', w / 2, h / 2 + 4, w - 200, 88, '800');
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function crestTexture() { // herb: Ł w wieńcu
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#221c18'; x.fillRect(0, 0, 256, 256);
  x.fillStyle = '#a87f34'; for (let k = 0; k < 26; k++) { const a = k / 26 * Math.PI * 2; x.save(); x.translate(128 + Math.cos(a) * 98, 128 + Math.sin(a) * 98); x.rotate(a + 0.6); x.beginPath(); x.ellipse(0, 0, 17, 6, 0, 0, 7); x.fill(); x.restore(); }
  x.fillStyle = '#d0a448'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 138px Georgia, serif'; x.fillText('Ł', 128, 136);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
