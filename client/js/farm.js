// v64: maszyny na farmie (Bieździadka) – kombajn w zbożu i ciągnik z przyczepą bel. Przód = +Z, spód kół = 0.
// Wszystko z brył scalanych przez bake() w jedną siatkę na maszynę.
import * as THREE from 'three';
import { box, cyl, mat, bake } from './models.js';

const PI = Math.PI, BLACK = 0x1b1e22, TYRE = 0x24272b, DARK = 0x2f343a, STEEL = 0x9aa3ab, GLASS = 0x26343d, YEL = 0xe9b01e, ORANGE = 0xf08a1c, RED = 0xc4281e, LAMP = 0xfff3cf;
const rot = (m, x = 0, y = 0, z = 0) => { m.rotation.set(x, y, z); return m; };
const add = (g, ...l) => { for (const o of l.flat(3)) if (o) g.add(o); return g; };
// bryła z obrysu bocznego: punkty [z, y], szerokość wzdłuż X, ścięte krawędzie
function prof(pts, w, c, x = 0, bev = 0.05) {
  const sh = new THREE.Shape(); pts.forEach(([z, y], i) => sh[i ? 'lineTo' : 'moveTo'](z, y));
  const geo = new THREE.ExtrudeGeometry(sh, { depth: w - bev * 2, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: 1, curveSegments: 1 });
  geo.translate(0, 0, -(w - bev * 2) / 2).rotateY(-PI / 2); const m = new THREE.Mesh(geo, mat(c)); m.position.x = x; return m;
}
// belka o przekroju kwadratowym albo okrągłym między dwoma punktami
function beam(a, b, t, c, round = false) {
  const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p), L = d.length(), m = round ? cyl(t, t, L, c, 0, 0, 0, 10) : box(t, L, t, c);
  m.position.copy(p).add(q).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return m;
}
// koło rolnicze: opona ze ściętymi barkami, jodełka z klocków, felga z miską i śrubami; s – strona (zewnętrzna = s)
function wheel(x, y, z, r, w, rim, s) {
  const g = new THREE.Group(), n = Math.round(r * 18), R = r - 0.05, ax = (m) => rot(m, 0, 0, PI / 2);
  add(g, ax(cyl(R, R, w * 0.72, TYRE, 0, 0, 0, 28)), [-1, 1].map((k) => { const c = ax(cyl(k > 0 ? R * 0.86 : R, k > 0 ? R : R * 0.86, w * 0.14, TYRE, -k * w * 0.43, 0, 0, 28)); return c; }));
  for (let i = 0; i < n; i++) for (const k of [-1, 1]) { const a = (i + (k > 0 ? 0.5 : 0)) / n * PI * 2, q = new THREE.Group(), b = box(w * 0.52, 0.09, r * 0.13, BLACK, k * w * 0.23, R + 0.015, 0); b.rotation.y = k * 0.55; q.add(b); q.rotation.x = a; g.add(q); }
  const f = s * w * 0.5; add(g, ax(cyl(r * 0.6, r * 0.6, 0.05, rim, f, 0, 0, 24)), ax(cyl(r * 0.5, r * 0.5, 0.06, BLACK, f, 0, 0, 24)), ax(cyl(r * 0.46, r * 0.46, 0.08, rim, f, 0, 0, 24)), ax(cyl(r * 0.17, r * 0.2, 0.14, STEEL, f + s * 0.04, 0, 0, 12)));
  for (let i = 0; i < 8; i++) { const a = i * PI / 4; g.add(ax(cyl(0.03, 0.03, 0.05, DARK, f + s * 0.05, Math.cos(a) * r * 0.32, Math.sin(a) * r * 0.32, 6))); }
  g.position.set(x, y, z); return g;
}
const lamp = (x, y, z, r = 0.1, c = LAMP) => [rot(cyl(r * 1.2, r * 1.2, 0.1, BLACK, x, y, z - 0.03, 12), PI / 2), rot(cyl(r, r, 0.1, c, x, y, z, 12), PI / 2)];
function place(g, p, root) { const b = bake(g); b.rotation.y = p.rot || 0; b.position.set(p.x, p.y, p.z); b.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.cull = 'prop'; } }); root.add(b); }

export function buildCombine(root, p) {
  const g = new THREE.Group(), G = 0x2f7d36, G2 = 0x276a2e, W = 2.7;
  // kadłub: boczny obrys z podciętym tyłem i nadkolem, panele, kratki, żółty pas
  add(g, prof([[1.5, 1.45], [1.5, 3.3], [-2.9, 3.3], [-3.9, 2.75], [-4.15, 1.75], [-3.5, 1.35], [-1.6, 1.15], [0.2, 1.15]], W, G), box(1.5, 0.5, 5.2, DARK, 0, 1.1, -0.9));
  for (const s of [-1, 1]) {
    const X = s * (W / 2 + 0.012);
    add(g, prof([[0.35, 1.75], [0.35, 3.0], [-1.35, 3.0], [-1.35, 1.75]], 0.05, G2, X, 0.015), prof([[-1.5, 1.6], [-1.5, 3.0], [-2.8, 3.0], [-3.6, 2.6], [-3.75, 1.85], [-3.2, 1.6]], 0.05, G2, X, 0.015));
    add(g, box(0.03, 0.13, 4.9, YEL, X + s * 0.03, 3.12, -0.9), box(0.05, 0.06, 0.5, STEEL, X + s * 0.03, 2.3, 0.05), box(0.05, 0.06, 0.5, STEEL, X + s * 0.03, 2.3, -1.85));
    for (let i = 0; i < 6; i++) add(g, box(0.04, 0.05, 1.2, BLACK, X + s * 0.03, 2.05 + i * 0.12, -2.75));
    add(g, box(0.05, 0.3, 0.16, RED, s * 1.2, 2.2, -4.02), box(0.05, 0.12, 0.16, ORANGE, s * 1.2, 2.42, -3.97));
  }
  // zbiornik na ziarno z rozchylonymi burtami, kopiec ziarna, silnik z kratką i wydechem
  add(g, box(2.4, 0.55, 2.5, G, 0, 3.55, -0.1), box(2.2, 0.12, 2.3, 0xd8a93f, 0, 3.95, -0.1), rot(cyl(0.1, 1.05, 0.4, 0xe0b449, 0, 4.15, -0.1, 9), 0, 0.4));
  for (const s of [-1, 1]) add(g, rot(box(0.05, 0.62, 2.75, G2, s * 1.33, 4.05, -0.1), 0, 0, -s * 0.35), rot(box(2.75, 0.62, 0.05, G2, 0, 4.05, -0.1 + s * 1.38), s * 0.35));
  add(g, prof([[-1.5, 3.25], [-1.5, 3.95], [-2.6, 3.9], [-3.2, 3.2]], 2.2, G2), box(1.5, 0.05, 0.8, BLACK, 0, 3.95, -2.05), rot(cyl(0.42, 0.42, 0.05, DARK, 0.45, 3.98, -2.05, 18), 0), cyl(0.07, 0.07, 1.1, DARK, -0.8, 4.35, -2.3, 10), cyl(0.1, 0.1, 0.45, STEEL, -0.8, 4.2, -2.3, 10), rot(cyl(0.075, 0.075, 0.25, DARK, -0.8, 4.92, -2.38, 10), -0.8));
  // rozdrabniacz słomy z tyłu
  add(g, prof([[-3.5, 1.35], [-4.1, 1.75], [-4.75, 1.15], [-4.65, 0.85], [-3.6, 1.0]], 1.9, DARK), [-0.7, -0.35, 0, 0.35, 0.7].map((x) => rot(box(0.04, 0.3, 0.5, STEEL, x, 0.88, -4.45), 0.3, x * 0.5)));
  // kabina: przyciemnione szyby, słupki, biały dach z lampami i kogutem, lusterka, fotel kierowcy zasłaniają szyby
  add(g, prof([[1.35, 2.3], [1.35, 4.35], [2.75, 4.35], [2.95, 3.0], [2.7, 2.3]], 1.8, GLASS), prof([[1.3, 2.05], [1.3, 2.5], [2.85, 2.5], [2.6, 2.05]], 1.95, G), prof([[1.15, 4.33], [1.2, 4.55], [2.7, 4.6], [3.15, 4.42], [3.1, 4.33]], 2.15, 0xeef0ee));
  for (const s of [-1, 1]) {
    add(g, beam([s * 0.9, 2.45, 2.8], [s * 0.9, 3.0, 2.95], 0.08, BLACK), beam([s * 0.9, 3.0, 2.95], [s * 0.9, 4.35, 2.74], 0.08, BLACK), beam([s * 0.91, 2.45, 1.38], [s * 0.91, 4.35, 1.38], 0.09, BLACK), beam([s * 0.92, 2.5, 2.15], [s * 0.92, 4.35, 2.15], 0.05, BLACK), box(0.04, 0.05, 0.25, STEEL, s * 0.94, 3.1, 1.9));
    add(g, beam([s * 0.95, 4.25, 2.85], [s * 1.55, 4.1, 3.2], 0.04, BLACK), rot(box(0.28, 0.55, 0.06, BLACK, s * 1.6, 3.8, 3.2), 0, -s * 0.2), rot(box(0.22, 0.47, 0.02, 0xb9cdd8, s * 1.595, 3.8, 3.165), 0, -s * 0.2), lamp(s * 0.8, 4.45, 3.1, 0.085), lamp(s * 0.5, 4.45, 3.13, 0.085), lamp(s * 0.85, 2.28, 2.72, 0.1));
  }
  add(g, cyl(0.09, 0.1, 0.16, ORANGE, -0.75, 4.68, 1.6, 12), beam([-0.35, 3.0, 2.99], [0.25, 3.75, 2.88], 0.025, BLACK));
  // podest i drabinka po lewej stronie
  add(g, box(0.85, 0.06, 1.4, STEEL, 1.35, 2.05, 2.0), [1.4, 2.6].map((z) => beam([1.75, 2.05, z], [1.75, 2.95, z], 0.04, YEL, true)), beam([1.75, 2.95, 1.4], [1.75, 2.95, 2.6], 0.04, YEL, true), [2.35, 2.75].map((z) => beam([1.75, 2.05, z], [2.05, 0.55, z], 0.05, YEL)), [0.7, 1.0, 1.3, 1.6, 1.9].map((y) => box(0.16, 0.04, 0.42, STEEL, 1.75 + (2.05 - y) * 0.2, y, 2.55)));
  // rura wyładowcza złożona wzdłuż boku
  add(g, cyl(0.24, 0.26, 0.9, G2, -1.42, 3.55, 1.0, 14), beam([-1.42, 3.95, 1.1], [-1.55, 3.85, -4.3], 0.18, G, true), beam([-1.55, 3.86, -3.9], [-1.55, 3.6, -4.65], 0.2, ORANGE, true), beam([-1.5, 3.1, -3.0], [-1.52, 3.75, -3.0], 0.07, DARK));
  // przenośnik pochyły i heder: ślimak, listwa tnąca, nagarniacz z palcami, rozdzielacze
  add(g, rot(box(1.35, 0.75, 2.3, G2, 0, 1.55, 2.75), 0.42), [-1, 1].map((s) => beam([s * 0.55, 1.0, 1.3], [s * 0.55, 0.85, 3.4], 0.07, STEEL, true)));
  const H = 6.8; add(g, prof([[3.55, 0.35], [3.55, 1.5], [3.7, 1.5], [3.85, 0.55], [4.95, 0.33], [4.95, 0.27]], H, YEL, 0, 0.02), box(H, 0.12, 0.14, 0xc8921a, 0, 1.53, 3.62));
  add(g, rot(cyl(0.2, 0.2, H - 0.2, STEEL, 0, 0.78, 4.1, 12), 0, 0, PI / 2)); for (let i = 0; i < 26; i++) { const x = -H / 2 + 0.3 + i * (H - 0.6) / 25; if (Math.abs(x) > 0.5) add(g, rot(cyl(0.31, 0.31, 0.025, 0xc8921a, x, 0.78, 4.1, 14), 0, Math.sign(x) * 0.25, PI / 2)); }
  add(g, box(H, 0.04, 0.12, STEEL, 0, 0.3, 4.98)); for (let i = 0; i < 44; i++) add(g, rot(cyl(0.005, 0.045, 0.2, DARK, -H / 2 + 0.08 + i * (H - 0.16) / 43, 0.3, 5.1, 4), PI / 2));
  for (const s of [-1, 1]) add(g, prof([[3.5, 0.3], [3.5, 1.65], [4.3, 1.35], [5.0, 0.75], [5.55, 0.28]], 0.14, G, s * (H / 2 + 0.06), 0.03), beam([s * (H / 2 - 0.08), 1.6, 3.6], [s * (H / 2 - 0.08), 1.5, 4.75], 0.1, G2), box(0.02, 0.18, 0.18, RED, s * (H / 2 + 0.14), 1.15, 3.8));
  const cy = 1.42, cz = 4.72, RR = 0.62; add(g, rot(cyl(0.07, 0.07, H - 0.3, DARK, 0, cy, cz, 8), 0, 0, PI / 2));
  for (let k = 0; k < 6; k++) { const a = k * PI / 3 + 0.25, y = cy + Math.cos(a) * RR, z = cz + Math.sin(a) * RR; add(g, box(H - 0.35, 0.05, 0.05, YEL, 0, y, z)); for (let i = 0; i < 20; i++) add(g, box(0.018, 0.24, 0.018, BLACK, -H / 2 + 0.35 + i * (H - 0.7) / 19, y - 0.13, z)); for (const x of [-H / 2 + 0.25, -H / 6, H / 6, H / 2 - 0.25]) add(g, beam([x, cy, cz], [x, y, z], 0.04, YEL)); }
  // osie i koła
  add(g, box(2.6, 0.3, 0.35, DARK, 0, 1.05, 1.25), box(2.3, 0.22, 0.25, DARK, 0, 0.72, -2.75));
  for (const s of [-1, 1]) add(g, wheel(s * 1.72, 1.02, 1.25, 1.02, 0.72, YEL, s), wheel(s * 1.42, 0.68, -2.75, 0.68, 0.46, YEL, s));
  place(g, p, root);
}

export function buildTractor(root, p) {
  const g = new THREE.Group(), R = 0xb8302a, R2 = 0x96231f;
  // maska, atrapa, blok silnika, obciążniki, wydech
  add(g, prof([[0.35, 1.2], [0.35, 1.98], [1.7, 1.86], [2.3, 1.7], [2.42, 1.2]], 0.86, R, 0, 0.07), box(0.6, 0.55, 2.4, DARK, 0, 0.95, 1.0), box(0.66, 0.42, 0.04, BLACK, 0, 1.45, 2.4), [0, 1, 2, 3].map((i) => box(0.6, 0.03, 0.03, STEEL, 0, 1.3 + i * 0.1, 2.425)), [-0.3, -0.1, 0.1, 0.3].map((x) => prof([[2.35, 0.65], [2.35, 1.05], [2.7, 1.05], [2.72, 0.75]], 0.17, DARK, x, 0.03)));
  for (const s of [-1, 1]) { add(g, box(0.03, 0.07, 1.7, 0xf1efe8, s * 0.445, 1.7, 1.2), box(0.03, 0.34, 0.9, BLACK, s * 0.44, 1.4, 1.2), lamp(s * 0.25, 1.58, 2.4, 0.085)); for (let i = 0; i < 5; i++) add(g, box(0.02, 0.03, 0.85, STEEL, s * 0.455, 1.27 + i * 0.065, 1.2)); }
  add(g, cyl(0.05, 0.05, 1.25, DARK, 0.52, 2.2, 0.95, 10), cyl(0.085, 0.085, 0.6, STEEL, 0.52, 2.05, 0.95, 10), rot(cyl(0.055, 0.055, 0.2, DARK, 0.52, 2.86, 0.88, 10), -0.7));
  // kabina z przyciemnionymi szybami, słupki, dach, lusterka
  add(g, prof([[0.35, 1.35], [0.3, 2.75], [-0.95, 2.75], [-1.2, 1.7], [-1.0, 1.35]], 1.3, GLASS), prof([[0.42, 0.95], [0.42, 1.45], [-1.15, 1.45], [-1.15, 0.95]], 1.1, R), prof([[0.55, 2.74], [0.5, 2.9], [-1.0, 2.93], [-1.15, 2.74]], 1.55, 0xf1efe8, 0, 0.04));
  for (const s of [-1, 1]) add(g, beam([s * 0.65, 1.4, 0.37], [s * 0.65, 2.75, 0.32], 0.07, R2), beam([s * 0.65, 1.6, -0.45], [s * 0.65, 2.75, -0.4], 0.06, R2), beam([s * 0.65, 1.7, -1.19], [s * 0.65, 2.75, -0.95], 0.07, R2), beam([s * 0.68, 2.55, 0.36], [s * 1.0, 2.5, 0.5], 0.03, BLACK), box(0.2, 0.32, 0.04, BLACK, s * 1.05, 2.4, 0.5), lamp(s * 0.55, 2.83, 0.55, 0.07), box(0.3, 0.05, 0.3, STEEL, s * 0.72, 0.7, 0.25), box(0.3, 0.05, 0.25, STEEL, s * 0.72, 1.0, 0.25));
  add(g, cyl(0.07, 0.08, 0.14, ORANGE, -0.5, 2.98, -0.7, 10));
  // błotniki, osie, koła
  for (const s of [-1, 1]) { for (let i = 0; i < 7; i++) { const a = -0.35 + i * 0.36; add(g, rot(box(0.52, 0.05, 0.42, R, s * 0.95, 0.92 + Math.cos(a - 0.7) * 1.03, -0.6 + Math.sin(a - 0.7) * 1.03), a - 0.7)); } add(g, wheel(s * 0.98, 0.92, -0.6, 0.92, 0.5, 0xf1efe8, s), wheel(s * 0.78, 0.55, 1.75, 0.55, 0.32, 0xf1efe8, s), box(0.06, 0.14, 0.14, RED, s * 1.0, 1.75, -1.42)); }
  add(g, box(1.9, 0.22, 0.25, DARK, 0, 0.92, -0.6), box(1.5, 0.16, 0.2, DARK, 0, 0.55, 1.75));
  // przyczepa: rama, dyszel, burty z desek, bele słomy
  add(g, beam([0, 0.75, -1.2], [0, 0.8, -2.6], 0.14, DARK), box(2.2, 0.14, 4.3, 0x7a5a3a, 0, 1.0, -4.6), [-0.7, 0.7].map((x) => box(0.12, 0.16, 4.3, DARK, x, 0.85, -4.6)), rot(cyl(0.06, 0.06, 2, DARK, 0, 0.45, -4.6, 8), 0, 0, PI / 2), box(0.5, 0.35, 0.3, DARK, 0, 0.65, -4.6));
  for (const s of [-1, 1]) { for (const y of [1.18, 1.42]) add(g, box(0.05, 0.2, 4.3, y > 1.3 ? 0x8f6b45 : 0x7f5d3b, s * 1.09, y, -4.6)); for (const z of [-2.55, -3.9, -5.3, -6.65]) add(g, box(0.09, 0.62, 0.09, DARK, s * 1.13, 1.28, z)); for (const y of [1.18, 1.42]) add(g, box(2.2, 0.2, 0.05, y > 1.3 ? 0x8f6b45 : 0x7f5d3b, 0, y, -4.6 + s * 2.13)); add(g, wheel(s * 1.02, 0.46, -4.6, 0.46, 0.28, RED, s), box(0.22, 0.1, 0.04, RED, s * 0.85, 0.92, -6.78)); }
  for (const z of [-3.6, -5.0]) add(g, rot(cyl(0.68, 0.68, 1.5, 0xdcb95f, 0, 1.76, z, 20), 0, 0, PI / 2), [-0.45, 0, 0.45].map((x) => rot(cyl(0.69, 0.69, 0.03, 0xf0ead8, x, 1.76, z, 20), 0, 0, PI / 2)), [0.56, 0.38, 0.2].map((r, i) => rot(cyl(r, r, 1.52 + i * 0.02, i % 2 ? 0xd2ad54 : 0xb98f3f, 0, 1.76, z, 16), 0, 0, PI / 2)));
  place(g, p, root);
}
