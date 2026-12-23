// v50: salon samochodowy w Jaśle z zewnątrz: ciemny pas z napisem, dach, daszek nad wejściem, serwis i plac (tablice z cenami,
// pylon, maszty, latarnie, zieleń) oraz prawdziwe auta z gry. Układ i kolizje: shared/salon.js. Ściany i szyby: buildings.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { VEHICLE_BY_ID } from '/shared/vehicles.js';
import { SHOW, SERV, BAYS, LIFT, PODIUM_H } from '/shared/salon.js';
import { canvasTexture, FONT } from './interiorTextures.js';
import { box, cyl, mat, bake, buildVehicle, vehicleDetail } from './models.js';

const PI = Math.PI, G = 0.18; // wierzch placu nad y0 (chodnik miejski ma 0,16)
const DARK = 0x20242b, DARK2 = 0x2c323b, ROOF = 0xc4c9cd, LIGHT = 0xe3e6e8, GREY = 0x8d959d, CYAN = 0x35d6f5, YEL = 0xf5b81e, LEAF = 0x4f8a3c, LEAF2 = 0x3f7433, WOOD = 0x8a5a35, LINE = 0xe9e8e2;
const lit = (c, k = 1.2) => mat(c, { emissive: c, emissiveIntensity: k });
const money = (n) => (n ? String(n).replace(/\B(?=(\d{3})+$)/g, ' ') + ' $' : 'GRATIS');

// napis jako osobna płaszczyzna (świeci też w nocy)
function sign(key, w, h, x, y, z, draw, pw = 1024, o = {}) {
  const tex = canvasTexture('salon:' + key, pw, Math.round(pw * h / w), draw);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...o }));
  m.position.set(x, y, z); return m;
}
const letters = (t, color, glow, ls = 0.06) => (x, w, h) => { // litery kasetonowe: jasna ściana litery, cieniutki obrys i poświata
  x.textAlign = 'center'; x.textBaseline = 'middle'; let px = h * 0.86; x.font = `700 ${px}px ${FONT}`; x.letterSpacing = `${px * ls}px`;
  const k = Math.min(1, w * 0.95 / x.measureText(t).width); px *= k; x.font = `700 ${px}px ${FONT}`; x.letterSpacing = `${px * ls}px`; const cx = w / 2 + px * ls / 2, cy = h * 0.54;
  x.shadowColor = glow; x.shadowBlur = px * 0.16; x.fillStyle = color; x.fillText(t, cx, cy); x.shadowBlur = 0; x.lineWidth = px * 0.045; x.lineJoin = 'round'; x.strokeStyle = color; x.strokeText(t, cx, cy);
};

// ciemna rama dachu: pas dookoła budynku z listwą LED pod spodem i płaski dach w środku
function fascia(g, B, y0, y1, out, led = true) {
  const w = B.w + out * 2, d = B.d + out * 2, T = 0.42, h = y1 - y0, y = (y0 + y1) / 2;
  g.add(box(w, h, T, DARK, B.x, y, B.z + d / 2 - T / 2), box(w, h, T, DARK, B.x, y, B.z - d / 2 + T / 2));
  for (const s of [-1, 1]) g.add(box(T, h, d - T * 2, DARK, B.x + s * (w / 2 - T / 2), y, B.z));
  g.add(box(w - T * 2, 0.24, d - T * 2, ROOF, B.x, y1 - 0.55, B.z), box(w - 0.06, 0.05, d - 0.06, DARK2, B.x, y0 - 0.02, B.z));
  if (!led) return;
  g.add(box(w - 0.02, 0.07, 0.04, CYAN, B.x, y0 + 0.03, B.z + d / 2 + 0.01, lit(CYAN)));
  for (const s of [-1, 1]) g.add(box(0.04, 0.07, d - 0.02, CYAN, B.x + s * (w / 2 + 0.01), y0 + 0.03, B.z, lit(CYAN)));
}

function facade(g, glow) {
  const front = SHOW.z + SHOW.d / 2, sf = SERV.z + SERV.d / 2;
  fascia(g, SHOW, SHOW.ceil, SHOW.h, 0.34); fascia(g, SERV, SERV.ceil - 0.05, SERV.h + 0.42, 0.16, false);
  // cokół pod szybami
  for (const [x, w] of [[SHOW.x - 6.72, 9.56], [SHOW.x + 6.72, 9.56]]) g.add(box(w, 0.3, 0.16, 0xa9afb4, x, G + 0.13, front + 0.04));
  g.add(box(0.16, 0.3, SHOW.d, 0xa9afb4, SHOW.x - SHOW.w / 2 - 0.04, G + 0.13, SHOW.z));
  // wejście: ciemny portal, daszek z listwą LED, rozsunięte szklane drzwi, wycieraczka
  g.add(box(4.5, 0.24, 1.7, DARK, SHOW.x, 3.12, front + 0.8), box(4.52, 0.06, 0.05, CYAN, SHOW.x, 3.05, front + 1.64, lit(CYAN)), box(4.1, 0.03, 1.3, 0xf4f8ff, SHOW.x, 2.985, front + 0.85, lit(0xf4f8ff, 0.8)));
  for (const s of [-1, 1]) g.add(box(0.2, 2.85, 0.3, DARK, SHOW.x + s * 1.86, G + 1.42, front + 0.1));
  g.add(box(3.2, 0.03, 1.5, 0x2a2d31, SHOW.x, G + 0.02, front + 1.0), box(2.9, 0.035, 1.2, 0x3b3f45, SHOW.x, G + 0.02, front + 1.0));
  // dach: klimatyzatory i panele słoneczne
  const ry = SHOW.h - 0.43;
  for (const [x, z] of [[-1.5, -11.5], [2.2, -11.5]]) { g.add(box(1.9, 0.95, 1.5, 0xd6dadd, x, ry + 0.55, z), box(1.94, 0.1, 1.54, GREY, x, ry + 0.12, z), cyl(0.55, 0.55, 0.08, 0x3a4047, x, ry + 1.05, z, 18)); for (let i = 0; i < 3; i++) g.add(box(1.5, 0.06, 0.03, GREY, x, ry + 0.38 + i * 0.2, z + 0.77)); }
  for (const x of [-14.2, -10.6, -7]) for (const z of [-12.4, -8.6]) { const p = new THREE.Group(); p.position.set(x, ry + 0.55, z); p.rotation.x = 0.32; p.add(box(3, 0.08, 1.9, 0x17325f), box(3.1, 0.05, 2, 0xb9c1c8, 0, -0.03, 0)); for (let i = 1; i < 6; i++) p.add(box(0.03, 0.02, 1.9, 0x8fa6c8, -1.5 + i * 0.5, 0.045, 0)); p.add(box(3, 0.02, 0.03, 0x8fa6c8, 0, 0.045, 0)); g.add(p); for (const s of [-1, 1]) g.add(box(0.07, 0.9, 0.07, GREY, x + s * 1.2, ry + 0.4, z - 0.7)); }
  g.add(cyl(0.28, 0.28, 0.7, GREY, SERV.x + 3, SERV.h + 0.2, SERV.z - 2, 12), cyl(0.4, 0.4, 0.12, GREY, SERV.x + 3, SERV.h + 0.6, SERV.z - 2, 12), box(1.6, 0.8, 1.2, 0xd6dadd, SERV.x - 2.5, SERV.h + 0.35, SERV.z - 1.5));
  // serwis: ramy bram i żółto-czarne odbojniki
  for (const x of [BAYS.open, BAYS.closed]) { g.add(box(BAYS.w + 0.5, 0.26, 0.16, DARK2, x, BAYS.h + 0.13, sf + 0.08)); for (const s of [-1, 1]) { g.add(box(0.24, BAYS.h, 0.16, DARK2, x + s * (BAYS.w / 2 + 0.12), BAYS.h / 2, sf + 0.08)); for (let i = 0; i < 4; i++) g.add(box(0.26, 0.24, 0.2, i % 2 ? 0x1b1d21 : YEL, x + s * (BAYS.w / 2 + 0.12), G + 0.12 + i * 0.24, sf + 0.1)); } }
  g.add(cyl(0.13, 0.13, 0.2, 0xf29b1d, BAYS.open, BAYS.h + 0.42, sf + 0.2, 12, lit(0xf29b1d)));
  for (const x of [BAYS.open, BAYS.closed]) g.add(box(0.5, 0.1, 0.24, 0xf4f8ff, x + 1.6, BAYS.h + 0.42, sf + 0.14, lit(0xf4f8ff, 0.8)));
  // napisy
  glow.push(sign('name', 17.5, 1.5, SHOW.x, (SHOW.ceil + SHOW.h) / 2 + 0.04, front + 0.36, letters('SALON SAMOCHODOWY', '#ffffff', 'rgba(120,225,255,.85)', 0.1), 2048));
  const side = sign('side', 7.6, 1.2, SHOW.x - SHOW.w / 2 - 0.36, (SHOW.ceil + SHOW.h) / 2 + 0.04, SHOW.z, letters('AUTO SALON', '#ffffff', 'rgba(120,225,255,.85)', 0.1)); side.rotation.y = -PI / 2; glow.push(side);
  glow.push(sign('serwis', 4, 0.72, SERV.x, (SERV.ceil + SERV.h + 0.38) / 2, sf + 0.18, letters('SERWIS', '#ffb52e', 'rgba(255,160,30,.8)', 0.14), 512));
}

function shrub(g, x, y, z, r, i = 0) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mat(i % 2 ? LEAF : LEAF2)); m.position.set(x, y, z); m.rotation.set(i, i * 1.7, 0); m.scale.y = 0.95; g.add(m); }

function yard(g, map, glow) {
  const S = map.salon;
  for (const [x, z, w, d, h, kind] of S.yard) {
    if (kind === 'bollard') g.add(cyl(0.12, 0.13, h, 0x747c85, x, G + h / 2, z, 12), cyl(0.125, 0.125, 0.12, CYAN, x, G + h - 0.12, z, 12, lit(CYAN)), cyl(0.05, 0.12, 0.06, 0x4b5159, x, G + h + 0.02, z, 12));
    else if (kind === 'pot') { g.add(box(w, 0.6, d, DARK2, x, G + 0.3, z), box(w - 0.1, 0.04, d - 0.1, 0x3a2a1c, x, G + 0.6, z)); shrub(g, x, G + 1.0, z, 0.5, Math.round(x)); shrub(g, x + 0.14, G + 1.35, z, 0.3, 1); }
    else if (kind === 'bin') g.add(cyl(0.27, 0.24, 0.9, 0x2f7d4a, x, G + 0.45, z, 14), cyl(0.3, 0.3, 0.1, DARK, x, G + 0.94, z, 14), box(0.3, 0.12, 0.02, 0x15181c, x, G + 0.76, z + 0.27));
    else if (kind === 'planter') { g.add(box(w, 0.5, d, 0x9aa0a6, x, G + 0.25, z), box(w - 0.18, 0.04, d - 0.18, 0x3a2a1c, x, G + 0.5, z)); for (let i = 0; i < 9; i++) shrub(g, x + (i % 2 ? 0.08 : -0.08), G + 0.86, z - d / 2 + 0.65 + i * (d - 1.3) / 8, i % 3 ? 0.46 : 0.55, i); }
    else if (kind === 'hedge') { g.add(box(w, h - 0.05, d, LEAF2, x, G + h / 2 - 0.03, z)); for (let i = 0, n = Math.round(w / 0.62); i < n; i++) shrub(g, x - w / 2 + (i + 0.5) * w / n, G + h - 0.12 + (i % 3) * 0.05, z, 0.36, i); for (let i = 0, n = Math.round(w / 3.2); i < n; i++) { const X = x - w / 2 + (i + 0.5) * w / n, H = 7.2 + (i % 3) * 1.1; g.add(cyl(0.09, 0.11, 1, 0x5b4330, X, G + 0.6, z, 6)); for (let k = 0; k < 3; k++) g.add(cyl(0.02, 0.62 - k * 0.14, H * 0.48, k % 2 ? LEAF2 : 0x35642d, X, G + H * (0.34 + k * 0.22), z, 8)); } }
    else if (kind === 'pylon') { g.add(box(w + 0.5, 0.3, d + 0.5, 0x9aa0a6, x, G + 0.15, z), box(w, h, d, DARK, x, G + h / 2, z), box(w + 0.04, 0.34, d + 0.04, CYAN, x, G + h - 0.35, z, lit(CYAN))); for (const s of [-1, 1]) g.add(box(0.07, h - 0.6, d + 0.04, CYAN, x + s * (w / 2 - 0.02), G + (h - 0.6) / 2, z, lit(CYAN, 0.8)));
      for (const s of [-1, 1]) { const p = sign('pylon', w - 0.3, 3.3, x, G + h - 2.45, z + s * (d / 2 + 0.015), (c, W, H) => { c.save(); c.scale(1, 1); letters('AUTO', '#ffffff', 'rgba(255,255,255,.7)', 0.02)(c, W, H * 0.42); c.translate(0, H * 0.34); letters('SALON', '#4fe0ff', 'rgba(79,224,255,.8)', 0.02)(c, W, H * 0.42); c.translate(0, H * 0.34); letters('OTWARTE 24 H', '#ffd257', 'rgba(255,190,40,.6)', 0.02)(c, W, H * 0.24); c.restore(); }, 512); if (s < 0) p.rotation.y = PI; glow.push(p); } }
    else if (kind === 'flag') { const c = [0xd01f2e, 0xf4f5f6, 0x1f58b8][Math.round((x + 17.2) / 1.5)]; g.add(cyl(0.05, 0.075, h, 0xcfd5da, x, G + h / 2, z, 10), cyl(0.18, 0.2, 0.12, GREY, x, G + 0.06, z, 12)); const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 1), mat(0xe0a81c)); b.position.set(x, G + h + 0.08, z); g.add(b);
      const f = new THREE.PlaneGeometry(1.25, 2.6, 8, 4), P = f.attributes.position; for (let i = 0; i < P.count; i++) { const u = (P.getX(i) + 0.625) / 1.25; P.setZ(i, Math.sin(u * 5 + P.getY(i) * 0.8 + x) * 0.12 * u); } f.computeVertexNormals(); for (const s of [1, -1]) { const q = s > 0 ? f : f.clone(); if (s < 0) { const I = q.index.array; for (let i = 0; i < I.length; i += 3) { const t = I[i]; I[i] = I[i + 1]; I[i + 1] = t; } q.computeVertexNormals(); } const m = new THREE.Mesh(q, mat(c)); m.position.set(x + 0.68, G + h - 1.5, z); g.add(m); } }
    else if (kind === 'lamp') { const s = Math.abs(x) > 14 ? -Math.sign(x) : 0, k = s ? [s, 0] : [0, -1]; g.add(cyl(0.06, 0.09, h, DARK2, x, G + h / 2, z, 10), cyl(0.17, 0.2, 0.25, DARK, x, G + 0.12, z, 10), box(k[0] ? 1.5 : 0.09, 0.09, k[1] ? 1.5 : 0.09, DARK2, x + k[0] * 0.65, G + h, z + k[1] * 0.65), box(k[0] ? 0.75 : 0.34, 0.11, k[1] ? 0.75 : 0.34, DARK, x + k[0] * 1.3, G + h - 0.02, z + k[1] * 1.3), box(k[0] ? 0.62 : 0.24, 0.03, k[1] ? 0.62 : 0.24, 0xfff3d4, x + k[0] * 1.3, G + h - 0.09, z + k[1] * 1.3, lit(0xfff3d4))); }
    else if (kind === 'price') g.add(cyl(0.035, 0.035, 1.2, 0x5b636c, x, G + 0.6, z, 8), box(0.5, 0.05, 0.36, 0x3a4047, x, G + 0.03, z), box(w, 0.66, 0.07, YEL, x, G + 1.42, z), box(w + 0.06, 0.72, 0.04, DARK, x, G + 1.42, z - 0.03));
  }
}

// asfalt placu z liniami miejsc parkingowych (malowany w kodzie, 2048 px na 36 × 36 m)
function ground(S) {
  const X = 18, N = 2048, k = N / (2 * X), tex = canvasTexture('salon:plac', N, N, (c) => {
    c.fillStyle = '#4a4d52'; c.fillRect(0, 0, N, N); let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 26000; i++) { const v = rnd() < 0.5 ? 25 : 170; c.fillStyle = `rgba(${v},${v},${v + 4},${0.04 + rnd() * 0.12})`; c.fillRect(rnd() * N, rnd() * N, 1 + rnd() * 3, 1 + rnd() * 3); }
    for (let i = 0; i < 30; i++) { c.fillStyle = `rgba(15,16,20,${0.03 + rnd() * 0.06})`; c.beginPath(); c.ellipse(rnd() * N, rnd() * N, 20 + rnd() * 120, 14 + rnd() * 60, rnd() * 3, 0, 7); c.fill(); }
    const R = (x, z, w, d, f = '#e9e8e2') => { c.fillStyle = f; c.fillRect((x - w / 2 + X) * k, (z - d / 2 + X) * k, w * k, d * k); };
    const P = (x0, n, z, dep) => { for (let i = 0; i <= n; i++) R(x0 + i * 3.15, z, 0.1, dep); R(x0 + n * 1.575, z - dep / 2, n * 3.15 + 0.1, 0.1); };
    R(-6, 7.6, 2.9, 20.4, '#8f9398'); for (let i = 0; i < 14; i++) R(-6, -2.1 + i * 1.5, 2.9, 0.04, '#6d7176'); for (const s of [-1, 1]) R(-6 + s * 1.5, 7.6, 0.12, 20.4, '#c5c9cc'); // chodnik do wejścia
    P(-17.25, 3, 10.4, 5.8); P(-3.15, 4, 10.4, 5.8);
    c.save(); c.translate((12.6 + X) * k, (11 + X) * k); for (const [s, dz] of [[1, 3], [-1, -3]]) { c.save(); c.translate(s * 1.35 * k, dz * k); c.scale(1, s); c.fillStyle = '#e9e8e2'; c.fillRect(-0.07 * k, -1 * k, 0.14 * k, 2 * k); c.beginPath(); c.moveTo(-0.35 * k, -0.9 * k); c.lineTo(0.35 * k, -0.9 * k); c.lineTo(0, -1.9 * k); c.fill(); c.restore(); } c.restore();
    for (let i = 0; i < 6; i++) R(12.6, 1.2 + i * 2.9, 0.1, 1.5); // oś wjazdu
    for (let i = 0; i < 11; i++) { c.save(); c.translate((BAYS.open - 2.1 + i * 0.42 + X) * k, (-4.7 + X) * k); c.transform(1, 0, -0.5, 1, 0, 0); c.fillStyle = '#f0b51d'; c.fillRect(0, 0, 0.2 * k, 0.9 * k); c.restore(); } // strefa przed podnośnikiem
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * X, 2 * X).rotateX(-PI / 2), new THREE.MeshLambertMaterial({ map: tex })); m.position.set(0, G, 0); m.receiveShadow = true; return m;
}

export function buildSalonExterior(root, map) {
  const S = map.salon; if (!S) return;
  const g = new THREE.Group(), shine = new THREE.Group(), flat = [];
  facade(g, flat); yard(g, map, flat);
  g.traverse((o) => { if (o.isMesh && o.material.emissiveIntensity > 0 && o.material.emissive.getHex()) flat.push(o); });
  const glowing = flat.filter((o) => !o.material.map); for (const o of glowing) { o.removeFromParent(); shine.add(o); }
  const place = (o) => { o.position.set(S.x, S.y, S.z); o.rotation.y = S.yaw; root.add(o); return o; };
  const solid = bake(g); solid.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); place(solid);
  shine.updateMatrixWorld(true); // wszystkie listwy LED i lampy = jedna siatka, która świeci bez prawdziwych świateł
  const parts = glowing.map((o) => { const q = o.geometry.clone().applyMatrix4(o.matrixWorld), n = q.index ? q.toNonIndexed() : q, c = o.material.color, a = new Float32Array(n.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; } n.deleteAttribute('uv'); n.setAttribute('color', new THREE.BufferAttribute(a, 3)); return n; });
  place(new THREE.Mesh(mergeGeometries(parts, false), new THREE.MeshBasicMaterial({ vertexColors: true })));
  const signs = new THREE.Group(); signs.add(ground(S), ...flat.filter((o) => o.material.map)); place(signs);
}

// ------------------------------------------------------------------ auta
// Prawdziwe modele z gry, powstają dopiero przy salonie (po jednym na klatkę) i znikają z daleka. Te na placu mają cywilny lakier.
export class SalonCars {
  constructor(g) {
    this.g = g; const S = g.map.salon, shop = g.map.cityShops.vehicles; this.S = S; this.list = [];
    if (!S) return;
    const id = (v) => v[g.team] || v.police, FL = 0.2;
    shop.displays.forEach((d) => this.list.push({ ...d, id: id(d.vid), y: S.y + FL + PODIUM_H + 0.03, far: 75 }));
    this.list.push({ ...S.inside, id: id(S.inside.vid), y: S.y + FL, far: 75 }, { ...S.lift, id: id(S.lift.vid), y: S.y + FL + LIFT.up, far: 75 });
    for (const c of S.cars) this.list.push({ ...c, id: id(c.vid), y: S.y + G, far: 120 });
    this.boards = this.priceBoards(S.cars.map((c) => ({ ...c, def: VEHICLE_BY_ID[id(c.vid)] }))); this.g.scene.add(this.boards);
  }
  priceBoards(cars) { // wszystkie ceny na jednej teksturze
    const n = cars.length, tex = canvasTexture('salon:ceny:' + this.g.team, 256 * 4, 180 * 2, (x) => cars.forEach((c, i) => {
      const a = (i % 4) * 256, b = Math.floor(i / 4) * 180; x.fillStyle = '#f5b81e'; x.fillRect(a, b, 256, 180); x.strokeStyle = '#20242b'; x.lineWidth = 5; x.strokeRect(a + 8, b + 8, 240, 164); x.fillStyle = '#16181c'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = `700 40px ${FONT}`; x.fillText(c.def.name, a + 128, b + 46, 220); x.font = `700 62px ${FONT}`; x.fillText(money(c.def.price), a + 128, b + 98, 220); x.font = `700 30px ${FONT}`; x.fillText(`${c.def.maxSpeed} km/h · ${c.def.seats} os.`, a + 128, b + 146, 220);
    }));
    const geo = cars.map((c, i) => { const p = new THREE.PlaneGeometry(0.93, 0.65), u = p.attributes.uv, a = i % 4, b = Math.floor(i / 4); for (let k = 0; k < 4; k++) u.setXY(k, (a + u.getX(k)) / 4, 1 - (b + 1 - u.getY(k)) / 2); return p.rotateY(this.S.yaw).translate(c.board.x + this.S.face[0] * 0.045, this.S.y + G + 1.42, c.board.z + this.S.face[1] * 0.045); });
    void n; return new THREE.Mesh(mergeGeometries(geo), new THREE.MeshLambertMaterial({ map: tex }));
  }
  update(cam, dt) {
    if (!this.S) return;
    const d = Math.hypot(cam.x - this.S.x, cam.z - this.S.z), k = Math.min(1, (this.g.world.culler?.p.detailDist || 140) / 140); let made = false;
    if (d > 180 && !this.any) return; this.any = d <= 180; this.boards.visible = d < 130 * k + 20;
    for (const c of this.list) {
      const vis = d < c.far * k + 20;
      if (!c.obj && vis && !made) {
        made = true; const def = VEHICLE_BY_ID[c.id]; // lakier z salonu: bez malowania drużyny (radiowozy oklejamy po zakupie)
        c.obj = buildVehicle(c.paint == null ? def : { ...def, team: 'thieves', paint: c.paint }); c.obj.position.set(c.x, c.y, c.z); c.obj.rotation.y = c.yaw; this.g.scene.add(c.obj);
      }
      if (c.obj) { c.obj.visible = vis; vehicleDetail(c.obj, Math.hypot(c.x - cam.x, c.z - cam.z)); if (c.turn && vis) c.obj.rotation.y = c.yaw = (c.yaw + dt * 0.22) % (2 * PI); }
    }
  }
}
