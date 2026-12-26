// v43: lotnia (delta) i paralotnia w locie. Prawdziwy kształt skrzydła (profil, wybrzuszenie żagla, komory),
// tekstury rysowane na <canvas>: bryty tkaniny ze szwami, siatka ripstop, listwy, wzmocnienia i nadruk.
// Początek układu = stopy pilota, przód w +Z. Poza pilota: rig.js (fly: 'hang' | 'para').
import * as THREE from 'three';
import { canvasTexture, FONT } from './interiorTextures.js';
import { bake, mat } from './models.js';

export const GLIDER_PIVOT = 1.9; // m – wokół tego punktu przechyla się całość (pilot wisi pod środkiem skrzydła)
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
function rod(g, a, b, r, color, seg = 6) {
  const d = b.clone().sub(a), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), seg), mat(color, { flatShading: false }));
  m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(UP, d.normalize()); g.add(m);
}
const lines = (pts, color, opacity = 0.85) => new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
// tkanina: słońce lekko prześwieca, więc spód nie jest czarny
const cloth = (map, glow = 0.22) => new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: glow, roughness: 0.62, metalness: 0 });

// powierzchnia z siatki punktów P(i, j) (nu × nv); flip – strona widoczna od spodu
function surface(nu, nv, P, uv, flip) {
  const pos = [], tx = [], idx = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { pos.push(...P(i / nu, j / nv)); tx.push(...uv(i / nu, j / nv, pos.slice(-3))); }
  const at = (i, j) => i * (nv + 1) + j;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1); idx.push(...(flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d])); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(tx, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function ripstop(x, w, h, step = 9) {
  x.strokeStyle = 'rgba(255,255,255,.07)'; x.lineWidth = 1; x.beginPath();
  for (let i = 0; i < w; i += step) { x.moveTo(i, 0); x.lineTo(i, h); } for (let j = 0; j < h; j += step) { x.moveTo(0, j); x.lineTo(w, j); } x.stroke();
}
const seam = (x, x0, y0, x1, y1) => { x.lineWidth = 3; x.strokeStyle = 'rgba(20,16,12,.34)'; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); x.lineWidth = 1.2; x.strokeStyle = 'rgba(255,255,255,.42)'; x.setLineDash([5, 4]); x.beginPath(); x.moveTo(x0 + 3.5, y0); x.lineTo(x1 + 3.5, y1); x.stroke(); x.setLineDash([]); };

// ------------------------------------------------------------------ lotnia
const SPAN = 5.1, NOSE = 2.05, WY = 2.72; // półrozpiętość, nos (z), wysokość kila
const leZ = (u) => NOSE - u * 3.05 - u * u * 0.12, teZ = (u) => -1.0 - u * 0.62 + Math.sin(u * Math.PI) * 0.16 + u ** 8 * 0.12;
// żagiel: krawędź natarcia sztywna, za nią wybrzuszenie; końcówki lekko skręcone w górę (zwichrzenie)
function sail(s, t, side) {
  const u = Math.abs(s), z = leZ(u) + (teZ(u) - leZ(u)) * t;
  const bill = Math.sin(Math.PI * Math.min(1, t ** 0.62)) * (0.14 + 0.3 * Math.sin(Math.PI * Math.min(1, u * 1.05)) ** 0.8) * (1 - 0.35 * u);
  return [s * SPAN, WY + 0.04 + u * 0.1 + bill + u * u * t * 0.3 + (side > 0 ? 0.03 : 0), z];
}
const Z0 = 2.15, ZL = 4.1; // tekstura: x −5,2…5,2 m, z od 2,15 (góra) do −1,95 m
const sailTex = (bottom) => canvasTexture('hang:' + bottom, 2048, 1024, (x, W, H) => {
  const X = (m) => (m / 10.4 + 0.5) * W, Y = (z) => (Z0 - z) / ZL * H;
  const band = (o0, o1, c) => { for (const s of [-1, 1]) { x.fillStyle = c; x.beginPath(); for (let k = 0; k <= 20; k++) x.lineTo(X(s * k / 20 * SPAN * 1.03), Y(leZ(k / 20 * 1.03) - o0)); for (let k = 20; k >= 0; k--) x.lineTo(X(s * k / 20 * SPAN * 1.03), Y(leZ(k / 20 * 1.03) - o1)); x.closePath(); x.fill(); } };
  x.fillStyle = bottom ? '#f4ead2' : '#f6b81c'; x.fillRect(0, 0, W, H);
  if (bottom) { band(0, 0.34, '#1d2733'); band(0.34, 0.95, '#f6b81c'); band(0.95, 1.3, '#d9261c'); }
  else { band(0, 0.3, '#1d2733'); band(0.3, 0.85, '#d9261c'); band(0.85, 1.0, '#fff6e0'); band(1.7, 2.2, '#f08a12'); band(2.2, 4, '#d9261c'); }
  // cieniowanie brytów: każdy pas tkaniny ma trochę inny odcień i naprężenie
  const n = 22; for (let i = 0; i < n; i++) { const a = i / n * W, g = x.createLinearGradient(a, 0, a + W / n, 0), k = i % 3 * 0.02; g.addColorStop(0, `rgba(0,0,0,${0.13 + k})`); g.addColorStop(0.35, 'rgba(255,255,255,.07)'); g.addColorStop(1, `rgba(0,0,0,${0.03 + k})`); x.fillStyle = g; x.fillRect(a, 0, W / n, H); }
  ripstop(x, W, H);
  for (let i = 1; i < n; i++) seam(x, i / n * W, 0, i / n * W + (i - n / 2) * 2.4, H);
  for (const s of [-1, 1]) for (const o of [0.3, 0.86]) { x.beginPath(); for (let k = 0; k <= 20; k++) x.lineTo(X(s * k / 20 * SPAN), Y(leZ(k / 20) - o)); x.lineWidth = 3; x.strokeStyle = 'rgba(20,16,12,.35)'; x.stroke(); }
  // listwy profilowe, wzmocnienia końcówek, kieszeń kila
  x.fillStyle = 'rgba(20,24,30,.55)'; for (const m of [0.9, 1.8, 2.7, 3.5, 4.2]) for (const s of [-1, 1]) x.fillRect(X(s * m) - 3, Y(leZ(m / SPAN) - 0.3), 6, H);
  x.fillStyle = '#1d2733'; x.fillRect(X(0) - 16, 0, 32, H); for (const s of [-1, 1]) { x.beginPath(); x.moveTo(X(s * 5.2), Y(-0.6)); x.lineTo(X(s * 4.55), Y(-0.75)); x.lineTo(X(s * 4.6), Y(-1.9)); x.lineTo(X(s * 5.2), Y(-1.9)); x.fill(); }
  // nadruk
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `700 ${bottom ? 250 : 150}px ${FONT}`;
  for (const s of bottom ? [-1, 1] : [1]) { x.save(); x.translate(X(s * 2.15), Y(bottom ? -0.62 : -0.35)); if (!bottom) x.rotate(0.12); x.fillStyle = bottom ? '#d9261c' : '#1d2733'; x.fillText(bottom ? 'CB' : 'CB 01', 0, 0, W * 0.26); x.restore(); }
  // przetarcia i kurz przy krawędzi spływu
  for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(60,45,30,${(i % 7) * 0.008})`; x.beginPath(); x.ellipse((i * 397) % W, H * 0.45 + (i * 211) % (H * 0.55), 20 + i % 40, 4 + i % 9, 0, 0, 7); x.fill(); }
});

export function buildHangGlider() {
  const raw = new THREE.Group(), ALU = 0xb9c0c8, DARK = 0x20262e;
  const uv = (flip) => (i, j, p) => [(flip ? -p[0] : p[0]) / 10.4 + 0.5, 1 - (Z0 - p[2]) / ZL];
  const P = (side) => (i, j) => sail((i * 2 - 1), j, side);
  const top = new THREE.Mesh(surface(40, 9, P(1), uv(true), false), cloth(sailTex(false), 0.1)), bot = new THREE.Mesh(surface(40, 9, P(-1), uv(false), true), cloth(sailTex(true), 0.3));
  raw.add(top, bot);
  // rury: krawędzie natarcia, poprzeczka, kil, maszt górny
  const nose = V(0, WY, NOSE + 0.03), kp = V(0, WY + 0.95, 0.25), xb = 0.2;
  for (const s of [-1, 1]) {
    for (let k = 0; k < 6; k++) { const a = sail(s * k / 6, 0, 0), b = sail(s * (k + 1) / 6, 0, 0); rod(raw, V(...a), V(...b), 0.045, 0x1d2733, 8); }
    rod(raw, V(0, WY - 0.03, xb), V(s * 0.63 * SPAN, WY + 0.06, leZ(0.63) - 0.03), 0.032, ALU);
    raw.add(new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6).translate(...sail(s, 0, 0)), mat(0xd9261c)));
  }
  rod(raw, nose, V(0, WY, -1.75), 0.034, ALU); rod(raw, V(0, WY, 0.25), kp, 0.022, ALU);
  raw.add(new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8).scale(1.2, 0.8, 1).translate(0, WY + 0.01, NOSE), mat(0xd9261c, { flatShading: false })));
  // sterownica (trapez): słupki, drążek z gumą, kółka
  const bar = [V(-0.72, 1.08, 0.82), V(0.72, 1.08, 0.82)], apex = V(0, WY - 0.03, 0.3);
  for (const [i, q] of bar.entries()) { rod(raw, apex.clone().add(V((i ? 1 : -1) * 0.08, 0, 0)), q, 0.024, DARK, 8); const w = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 6, 14).rotateY(Math.PI / 2), mat(0x15181d)); w.position.copy(q); raw.add(w); }
  rod(raw, bar[0], bar[1], 0.02, ALU, 8); rod(raw, V(-0.42, 1.08, 0.82), V(0.42, 1.08, 0.82), 0.028, 0x15181d, 8);
  // uprząż: kokon pilota, taśma do kila
  const cocoon = new THREE.Mesh(new THREE.CapsuleGeometry(0.235, 1.15, 5, 14).rotateX(Math.PI / 2).scale(1.05, 0.86, 1), mat(0x243447, { flatShading: false })); cocoon.position.set(0, 1.44, -0.62); raw.add(cocoon);
  for (const z of [-0.95, -0.5, -0.1]) { const b = new THREE.Mesh(new THREE.TorusGeometry(0.236, 0.016, 5, 18).scale(1.05, 0.88, 1), mat(0xf6b81c)); b.position.set(0, 1.44, z); raw.add(b); }
  for (const z of [-0.75, 0.12]) rod(raw, V(0, 1.6, z), V(0, WY - 0.05, 0.02), 0.012, 0xd9261c, 4);
  const g = bake(raw), W = [];
  for (const s of [-1, 1]) { const m = V(s * 0.63 * SPAN, WY + 0.06, leZ(0.63)); W.push(bar[s > 0 ? 1 : 0], m, kp, m); W.push(bar[s > 0 ? 1 : 0], V(0, WY, NOSE - 0.1), bar[s > 0 ? 1 : 0], V(0, WY, -1.6)); }
  W.push(kp, V(0, WY, NOSE - 0.1), kp, V(0, WY, -1.6)); for (const m of [1.8, 3.5]) for (const s of [-1, 1]) W.push(kp, V(...sail(s * m / SPAN, 1, 1)));
  g.add(lines(W, 0x30363e)); g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// ------------------------------------------------------------------ paralotnia
const CELLS = 26, ARC = 1.12, RAD = 5.3, CY = 2.05; // komory, pół kąta łuku, promień, środek łuku
function canopy(s, t, side) { // s −1…1 wzdłuż rozpiętości, t 0…1 cięciwa
  const a = s * ARC, u = Math.abs(s), chord = 2.65 * Math.sqrt(Math.max(0.05, 1 - (u * 0.94) ** 2.4)), z = 1.05 - u * u * 0.35 - t * chord;
  const cell = Math.abs(Math.sin((s + 1) / 2 * CELLS * Math.PI)); // wybrzuszenie komory między żebrami
  const th = 0.62 * chord / 2.65 * (1.48 * Math.sqrt(t) - 0.63 * t - 1.76 * t * t + 1.42 * t ** 3 - 0.51 * t ** 4) + 0.055 * Math.sqrt(cell) * (1 - t);
  const r = RAD + (side > 0 ? th : -0.05 * Math.sqrt(cell) * (1 - t) - 0.03 * Math.sin(t * Math.PI));
  return [Math.sin(a) * r, CY + Math.cos(a) * r * 0.9, z];
}
const canopyTex = (bottom) => canvasTexture('para:' + bottom, 2048, 512, (x, W, H) => {
  const c = W / CELLS;
  for (let i = 0; i < CELLS; i++) {
    const m = Math.abs(i - (CELLS - 1) / 2) / (CELLS / 2); // 0 środek, 1 końcówka
    x.fillStyle = m > 0.86 ? '#1b2a41' : m > 0.74 ? '#ffffff' : m > 0.2 || bottom ? '#f26a12' : '#ffb020'; x.fillRect(i * c, 0, c + 1, H);
    x.fillStyle = m > 0.74 ? 'rgba(0,0,0,0)' : '#1b2a41'; x.beginPath(); x.moveTo(i * c, H); x.lineTo(i * c, H * (0.72 + 0.2 * m)); x.lineTo((i + 1) * c, H * (0.72 + 0.2 * m)); x.lineTo((i + 1) * c, H); x.fill();
    const g = x.createLinearGradient(i * c, 0, (i + 1) * c, 0); g.addColorStop(0, 'rgba(0,0,0,.3)'); g.addColorStop(0.3, 'rgba(255,255,255,.1)'); g.addColorStop(0.7, 'rgba(255,255,255,.05)'); g.addColorStop(1, 'rgba(0,0,0,.3)'); x.fillStyle = g; x.fillRect(i * c, 0, c, H);
  }
  if (!bottom) { x.fillStyle = '#fff'; x.fillRect(0, H * 0.16, W, H * 0.05); }
  ripstop(x, W, H, 7); for (let i = 1; i < CELLS; i++) seam(x, i * c, 0, i * c, H);
  x.font = `700 230px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = bottom ? '#fff' : '#1b2a41'; if (bottom) { x.translate(W / 2, H * 0.4); x.rotate(Math.PI); x.fillText('CROWBARONS', 0, 0, W * 0.62); x.rotate(-Math.PI); x.translate(-W / 2, -H * 0.4); } // czytelne dla pilota i kamery za nim
});
export function buildParaglider() {
  const raw = new THREE.Group(), nu = CELLS * 4;
  const mk = (side) => new THREE.Mesh(surface(nu, 10, (i, j) => canopy(i * 2 - 1, j, side), (i, j) => [side > 0 ? 1 - i : i, 1 - j], side < 0), cloth(canopyTex(side < 0), side < 0 ? 0.3 : 0.1));
  raw.add(mk(1), mk(-1));
  const g0 = new THREE.Group(), DARK = 0x1c222b;
  // wloty powietrza w krawędzi natarcia – ciemny pasek między powierzchniami
  for (const flip of [true, false]) raw.add(new THREE.Mesh(surface(nu, 1, (i, j) => canopy(i * 2 - 1, 0, j ? 1 : -1), () => [0, 0], flip), mat(0x15181d))); // z obu stron
  // uprząż: siedzisko z protektorem, taśmy nośne
  const seat = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.34, 4, 12).rotateX(-0.35).scale(1, 1, 0.8), mat(0x243447, { flatShading: false })); seat.position.set(0, 0.92, -0.24); g0.add(seat);
  const under = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.46), mat(DARK)); under.position.set(0, 0.5, 0.02); under.rotation.x = -0.12; g0.add(under);
  const riser = [V(-0.25, 1.72, -0.12), V(0.25, 1.72, -0.12)];
  for (const [i, r] of riser.entries()) { rod(g0, V((i ? 1 : -1) * 0.19, 1.05, -0.14), r, 0.018, 0xf26a12, 5); const c = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.01, 5, 10), mat(0xb9c0c8)); c.position.copy(r); g0.add(c); }
  raw.add(...g0.children.slice());
  const g = bake(raw), L = [];
  for (let k = 1; k < CELLS; k += 2) { const s = k / CELLS * 2 - 1, r = riser[s > 0 ? 1 : 0]; for (const t of [0.06, 0.34, 0.66]) { const p = V(...canopy(s, t, -1)), j = r.clone().lerp(V(...canopy(Math.round(s * 4) / 4 * 0.96, 0.34, -1)), 0.62); L.push(j, p); if (t < 0.1) L.push(r, j); } }
  for (const s of [-1, 1]) for (const e of [0.55, 0.72, 0.88]) L.push(V(s * 0.34, 1.95, 0.02), V(...canopy(s * e, 0.99, -1))); // linki sterujące
  g.add(lines(L, 0x3a3f47, 0.7)); g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// Złożona lotnia w pokrowcu (stojak na dachu jubilera): długa rolka w barwach skrzydła, spięta paskami. Oś wzdłuż X.
export function buildFoldedGlider(k = 0) {
  const g = new THREE.Group(), L = 4.4, tube = (r0, r1, l, x, c) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, l, 12).rotateZ(Math.PI / 2), mat(c, { flatShading: false })); m.position.x = x; g.add(m); };
  tube(0.2, 0.17, L * 0.5, -L * 0.1, k % 2 ? 0xd9261c : 0xf6b81c); tube(0.17, 0.09, L * 0.26, L * 0.28, 0x1d2733); tube(0.09, 0.19, L * 0.16, -L * 0.43, 0x1d2733);
  for (const x of [-1.35, -0.45, 0.45]) tube(0.212, 0.212, 0.07, x, 0x15181d);
  return g;
}
