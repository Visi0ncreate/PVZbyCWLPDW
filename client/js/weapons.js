// v31: modele broni i przedmiotów trzymanych w ręce. Sylwetki wycięte z profilu (ścięte krawędzie), lufy i chwyty z brył
// obrotowych; stal, polimer i drewno mają własną chropowatość i odbicia. Lufa = +Z, góra = +Y, początek układu = chwyt
// (te same osie, wymiary i punkty wylotu co wcześniej, więc celowanie i animacje się nie zmieniają). Jedna siatka na broń.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { paintGeometry, pbrVertexMaterial } from './assets.js';

// [kolor, chropowatość, metal, świecenie]
const M = {
  steel: [0x4a4f56, 0.32, 0.85], black: [0x1d1f22, 0.42, 0.55], poly: [0x232528, 0.72, 0.05], bright: [0xb9bfc6, 0.2, 0.95], wood: [0x7a4826, 0.5, 0.02], darkwood: [0x55301a, 0.5, 0.02], brass: [0xc79a3a, 0.28, 0.9],
  yellow: [0xe8b90f, 0.45, 0.05], red: [0xa81f1c, 0.4, 0.15], glass: [0x20364a, 0.05, 0.6], od: [0x4d5139, 0.7, 0.05], rubber: [0x141416, 0.9, 0], white: [0xeeeeea, 0.55, 0], dot: [0xff3b30, 0.4, 0, 1.2],
};
let mat = null;
const cache = new Map(), HP = Math.PI / 2;
class Kit {
  constructor() { this.g = []; }
  put(g, m) { for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k); this.g.push(paintGeometry(toCreasedNormals(g, 0.6), ...M[m])); return this; }
  // profil w płaszczyźnie Z-Y wyciągnięty na szerokość w; b – ścięcie krawędzi
  prof(m, pts, w, { b = 0.005, x = 0, holes = [] } = {}) {
    const s = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1]))); for (const h of holes) s.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p[0], p[1]))));
    return this.put(new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, w - 2 * b), bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, steps: 1 }).translate(0, 0, -(w - 2 * b) / 2).applyMatrix4(new THREE.Matrix4().set(0, 0, -1, x, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1)), m);
  }
  tube(m, r, z0, z1, y = 0, x = 0, r2 = r, seg = 12) { return this.put(new THREE.CylinderGeometry(r2, r, z1 - z0, seg).rotateX(HP).translate(x, y, (z0 + z1) / 2), m); }
  box(m, w, h, d, x, y, z, rx = 0, rz = 0) { return this.put(new THREE.BoxGeometry(w, h, d).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)).setPosition(x, y, z)), m); }
  side(m, r, w, y, z, seg = 14) { return this.put(new THREE.CylinderGeometry(r, r, w, seg).rotateZ(HP).translate(0, y, z), m); } // walec w poprzek
  curve(m, r, pts, n = 12, seg = 6) { return this.put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n, r, seg, false), m); }
  ring(m, R, r, x, y, z, ry = 0, rx = 0, arc = 6.2832) { return this.put(new THREE.TorusGeometry(R, r, 6, 18, arc).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, 0)).setPosition(x, y, z)), m); }
  guard(z, y, r = 0.032) { return this.ring('black', r, 0.0045, 0, y, z, HP, 0, 6.2832).box('black', 0.008, 0.026, 0.006, 0, y + 0.004, z - 0.004, -0.25); }
}
const grip = (k, m, z, y, h, l = 0.045, w = 0.036, rake = 0.3) => k.prof(m, [[z - l * 0.5, y], [z + l * 0.55, y], [z + l * 0.45 - h * rake * 0.75, y - h * 0.55], [z + l * 0.55 - h * rake, y - h], [z - l * 0.62 - h * rake, y - h], [z - l * 0.72 - h * rake * 0.4, y - h * 0.4]], w, { b: 0.008 });
const slots = (k, m, n, z0, dz, y, h, w, d) => { for (let i = 0; i < n; i++) for (const s of [-1, 1]) k.box(m, 0.003, h, d, s * w, y, z0 + i * dz); };
const rail = (k, z0, z1, y, w = 0.022) => { k.box('black', w, 0.008, z1 - z0, 0, y, (z0 + z1) / 2); for (let z = z0 + 0.008; z < z1; z += 0.018) k.box('black', w, 0.006, 0.009, 0, y + 0.006, z); };
const redDot = (k, y, z) => { k.box('black', 0.034, 0.012, 0.055, 0, y, z).ring('black', 0.021, 0.004, 0, y + 0.03, z + 0.01).put(new THREE.CircleGeometry(0.019, 16).translate(0, y + 0.03, z + 0.008).rotateY(0), 'glass'); k.put(new THREE.CircleGeometry(0.019, 16).rotateY(Math.PI).translate(0, y + 0.03, z + 0.009), 'glass').box('dot', 0.004, 0.004, 0.002, 0, y + 0.03, z + 0.0065); };

const MODELS = {
  pistol(k) {
    k.prof('steel', [[-0.055, 0.022], [-0.055, 0.058], [-0.045, 0.066], [0.15, 0.066], [0.158, 0.056], [0.158, 0.03], [0.15, 0.022]], 0.032); slots(k, 'black', 5, -0.045, 0.009, 0.045, 0.028, 0.0165, 0.004);
    k.prof('poly', [[-0.05, 0.024], [0.145, 0.024], [0.145, 0.006], [0.06, 0.002], [-0.045, 0.004]], 0.03); grip(k, 'poly', -0.012, 0.008, 0.115, 0.05, 0.034, 0.22); k.guard(0.045, -0.016, 0.026);
    k.tube('black', 0.0085, 0.15, 0.166, 0.046).box('black', 0.004, 0.01, 0.01, 0, 0.071, 0.142).box('black', 0.018, 0.009, 0.01, 0, 0.07, -0.045).box('black', 0.0335, 0.016, 0.034, 0, 0.055, 0.055);
  },
  revolver(k) {
    k.prof('bright', [[-0.045, 0.0], [-0.05, 0.05], [-0.03, 0.066], [0.05, 0.066], [0.05, 0.0]], 0.03); k.tube('bright', 0.0125, 0.045, 0.205, 0.05).prof('bright', [[0.045, 0.02], [0.175, 0.026], [0.2, 0.038], [0.2, 0.046], [0.045, 0.046]], 0.018).box('bright', 0.008, 0.01, 0.16, 0, 0.066, 0.125).box('dot', 0.004, 0.012, 0.012, 0, 0.075, 0.195);
    k.tube('steel', 0.029, -0.018, 0.04, 0.034, 0, 0.029, 6); for (let i = 0; i < 6; i++) k.tube('black', 0.0055, 0.04, 0.0415, 0.034 + Math.cos(i * 1.047) * 0.018, Math.sin(i * 1.047) * 0.018, 0.0055, 8);
    grip(k, 'wood', -0.035, 0.008, 0.115, 0.045, 0.034, 0.35); k.guard(0.02, -0.016, 0.024).prof('steel', [[-0.05, 0.05], [-0.068, 0.078], [-0.058, 0.082], [-0.036, 0.055]], 0.009, { b: 0.001 }).tube('black', 0.007, 0.2, 0.207, 0.05);
  },
  taser(k) {
    k.prof('yellow', [[-0.05, 0.01], [-0.05, 0.055], [-0.03, 0.068], [0.09, 0.068], [0.115, 0.05], [0.115, 0.004], [0.03, 0.0]], 0.042, { b: 0.008 }); grip(k, 'yellow', -0.015, 0.01, 0.105, 0.05, 0.036, 0.25); k.box('poly', 0.037, 0.055, 0.04, 0, -0.048, -0.036, 0.25);
    k.guard(0.045, -0.016, 0.025).box('black', 0.044, 0.044, 0.045, 0, 0.032, 0.13).box('black', 0.026, 0.02, 0.05, 0, 0.076, 0.03); for (const x of [-0.012, 0.012]) k.tube('brass', 0.004, 0.15, 0.158, 0.032, x); k.tube('dot', 0.004, 0.15, 0.154, 0.012);
  },
  baton(k) { k.tube('rubber', 0.017, -0.06, 0.1, 0).tube('black', 0.0135, 0.1, 0.5, 0, 0, 0.012).tube('rubber', 0.02, -0.066, -0.054, 0).tube('black', 0.0165, 0.49, 0.505, 0, 0, 0.0145); for (let i = 0; i < 6; i++) k.ring('black', 0.0168, 0.0022, 0, 0, -0.04 + i * 0.022); k.put(new THREE.CylinderGeometry(0.0145, 0.016, 0.12, 12).rotateZ(-HP).translate(0.05, 0, 0.1), 'rubber'); },
  crowbar(k) { k.curve('red', 0.0125, [[0, 0, -0.06], [0, 0, 0.2], [0, 0, 0.46], [0, 0.015, 0.53], [0, 0.055, 0.555], [0, 0.085, 0.52]], 26, 6).prof('steel', [[0.525, 0.078], [0.507, 0.082], [0.472, 0.052], [0.48, 0.046]], 0.03, { b: 0.002 }).prof('steel', [[-0.055, -0.012], [-0.055, 0.012], [-0.115, -0.004], [-0.115, -0.012]], 0.03, { b: 0.002 }).tube('rubber', 0.0155, -0.03, 0.1, 0); },
  shotgun(k) {
    k.tube('black', 0.0135, 0.1, 0.61, 0.046).tube('black', 0.0125, 0.1, 0.5, 0.016).box('black', 0.03, 0.04, 0.014, 0, 0.032, 0.5).tube('bright', 0.004, 0.605, 0.611, 0.063);
    k.prof('steel', [[-0.1, -0.005], [-0.1, 0.05], [-0.08, 0.064], [0.11, 0.064], [0.12, 0.05], [0.12, 0.0], [0.05, -0.012]], 0.04).box('black', 0.0415, 0.022, 0.07, 0, 0.042, 0.03);
    k.prof('wood', [[0.19, 0.0], [0.18, 0.03], [0.4, 0.03], [0.41, 0.0], [0.38, -0.012], [0.22, -0.012]], 0.048, { b: 0.01 }); slots(k, 'darkwood', 9, 0.21, 0.02, 0.008, 0.026, 0.0245, 0.006);
    k.prof('wood', [[-0.09, 0.05], [-0.09, 0.0], [-0.13, -0.045], [-0.31, -0.095], [-0.31, 0.02], [-0.16, 0.035]], 0.04, { b: 0.01 }).prof('rubber', [[-0.31, 0.022], [-0.31, -0.097], [-0.326, -0.098], [-0.326, 0.02]], 0.04, { b: 0.003 }).guard(-0.02, -0.022, 0.028);
  },
  sawnoff(k) {
    for (const x of [-0.0145, 0.0145]) k.tube('steel', 0.0145, 0.0, 0.33, 0.042, x).tube('rubber', 0.0095, 0.329, 0.3315, 0.042, x); k.box('steel', 0.008, 0.006, 0.3, 0, 0.056, 0.18).tube('brass', 0.004, 0.315, 0.322, 0.062);
    k.prof('bright', [[-0.07, 0.0], [-0.075, 0.045], [-0.05, 0.062], [0.02, 0.06], [0.03, 0.0]], 0.05).prof('wood', [[0.05, 0.022], [0.05, 0.036], [0.21, 0.036], [0.2, 0.012], [0.08, 0.006]], 0.056, { b: 0.01 });
    k.prof('wood', [[-0.065, 0.05], [-0.055, -0.002], [-0.1, -0.06], [-0.14, -0.115], [-0.18, -0.1], [-0.15, -0.03], [-0.11, 0.035]], 0.038, { b: 0.01 }).guard(-0.015, -0.022, 0.026); for (const x of [-0.012, 0.012]) k.box('steel', 0.008, 0.024, 0.01, x, 0.07, -0.06, -0.5);
  },
  smg(k) {
    k.prof('black', [[-0.1, 0.012], [-0.1, 0.07], [0.17, 0.07], [0.18, 0.06], [0.18, 0.022], [0.15, 0.01]], 0.044).prof('poly', [[-0.05, 0.014], [0.17, 0.014], [0.16, -0.006], [-0.04, -0.01]], 0.038).tube('steel', 0.011, 0.17, 0.29, 0.046).tube('black', 0.016, 0.2, 0.27, 0.046);
    slots(k, 'steel', 4, 0.07, 0.022, 0.05, 0.012, 0.0225, 0.013); k.prof('poly', [[0.085, 0.0], [0.13, 0.0], [0.145, -0.17], [0.105, -0.175]], 0.03).prof('steel', [[0.104, -0.17], [0.146, -0.166], [0.147, -0.18], [0.104, -0.184]], 0.034, { b: 0.002 });
    grip(k, 'poly', -0.02, 0.0, 0.11, 0.046, 0.034, 0.25); k.guard(0.035, -0.024, 0.026); rail(k, -0.08, 0.16, 0.075); redDot(k, 0.088, 0.02);
    k.curve('black', 0.006, [[0.014, 0.05, -0.1], [0.014, 0.05, -0.2], [0.014, 0.035, -0.28]], 6).curve('black', 0.006, [[-0.014, 0.05, -0.1], [-0.014, 0.05, -0.2], [-0.014, 0.035, -0.28]], 6).prof('rubber', [[-0.28, 0.065], [-0.28, -0.045], [-0.295, -0.045], [-0.295, 0.065]], 0.04, { b: 0.004 });
  },
  rifle(k) {
    k.prof('black', [[-0.1, 0.02], [-0.1, 0.075], [0.14, 0.08], [0.14, 0.015], [0.1, 0.005], [-0.08, 0.008]], 0.042).prof('steel', [[-0.09, 0.012], [0.13, 0.012], [0.12, -0.01], [0.06, -0.016], [-0.08, -0.004]], 0.038).box('steel', 0.044, 0.02, 0.06, 0, 0.055, 0.05);
    k.prof('poly', [[0.14, 0.018], [0.14, 0.072], [0.4, 0.068], [0.41, 0.03], [0.39, 0.02]], 0.046, { b: 0.008 }); slots(k, 'black', 7, 0.175, 0.032, 0.046, 0.012, 0.0235, 0.018); k.tube('steel', 0.0095, 0.4, 0.66, 0.048).tube('black', 0.0135, 0.645, 0.71, 0.048).prof('black', [[0.45, 0.05], [0.47, 0.05], [0.47, 0.1], [0.455, 0.1]], 0.008, { b: 0.001 }).box('black', 0.024, 0.03, 0.03, 0, 0.052, 0.46);
    k.prof('steel', [[0.085, 0.0], [0.145, 0.0], [0.17, -0.09], [0.205, -0.17], [0.15, -0.195], [0.11, -0.1]], 0.026); for (let i = 0; i < 4; i++) k.box('black', 0.0275, 0.004, 0.045, 0, -0.045 - i * 0.034, 0.128 + i * 0.012, -0.32);
    grip(k, 'poly', -0.02, 0.0, 0.115, 0.048, 0.034, 0.35); k.guard(0.038, -0.024, 0.028); rail(k, -0.09, 0.38, 0.082); redDot(k, 0.094, 0.05); k.tube('black', 0.014, -0.2, -0.1, 0.05).prof('poly', [[-0.15, 0.072], [-0.16, 0.02], [-0.3, -0.055], [-0.3, 0.075]], 0.04, { b: 0.008 }).prof('rubber', [[-0.3, 0.077], [-0.3, -0.057], [-0.315, -0.057], [-0.315, 0.077]], 0.04, { b: 0.003 }); k.tube('poly', 0.014, 0.28, 0.281, -0.02).prof('poly', [[0.27, 0.02], [0.305, 0.02], [0.3, -0.07], [0.275, -0.07]], 0.03, { b: 0.008 });
  },
  sniper(k) {
    k.tube('steel', 0.0125, 0.1, 0.92, 0.045, 0, 0.0095).tube('black', 0.018, 0.9, 0.99, 0.045); for (const z of [0.925, 0.95]) k.box('rubber', 0.038, 0.008, 0.01, 0, 0.045, z);
    k.prof('steel', [[-0.12, 0.028], [-0.12, 0.062], [0.12, 0.062], [0.12, 0.028]], 0.034).prof('od', [[-0.1, 0.034], [0.5, 0.034], [0.5, 0.012], [0.42, 0.0], [0.05, -0.012], [-0.06, -0.012], [-0.14, -0.075], [-0.18, -0.075], [-0.17, -0.02], [-0.2, -0.03], [-0.38, -0.08], [-0.38, 0.045], [-0.2, 0.045]], 0.042, { b: 0.01 }).prof('rubber', [[-0.38, 0.047], [-0.38, -0.082], [-0.398, -0.082], [-0.398, 0.047]], 0.042, { b: 0.004 }).box('od', 0.034, 0.025, 0.12, 0, 0.055, -0.27);
    k.prof('black', [[0.03, -0.005], [0.1, -0.005], [0.1, -0.075], [0.035, -0.07]], 0.03).guard(-0.02, -0.03, 0.026).curve('bright', 0.006, [[0.018, 0.05, -0.08], [0.045, 0.045, -0.085], [0.062, 0.02, -0.095]], 5).put(new THREE.SphereGeometry(0.012, 10, 7).translate(0.064, 0.015, -0.096), 'black');
    k.tube('black', 0.0155, -0.09, 0.2, 0.105).tube('black', 0.0165, 0.19, 0.27, 0.105, 0, 0.027).tube('black', 0.022, -0.15, -0.08, 0.105, 0, 0.0165).tube('glass', 0.0245, 0.27, 0.2715, 0.105).tube('glass', 0.019, -0.1515, -0.15, 0.105).tube('black', 0.011, 0.045, 0.075, 0.128); for (const z of [-0.03, 0.12]) k.box('steel', 0.024, 0.036, 0.022, 0, 0.078, z); k.side('black', 0.011, 0.05, 0.105, 0.06);
    for (const s of [-1, 1]) k.curve('black', 0.006, [[s * 0.014, 0.0, 0.46], [s * 0.05, -0.1, 0.5], [s * 0.075, -0.19, 0.51]], 4); k.box('black', 0.045, 0.018, 0.03, 0, 0.004, 0.46);
  },
  cuffs(k) { for (const [x, a] of [[-0.052, 0.3], [0.052, -0.3]]) k.ring('bright', 0.036, 0.0065, x, 0, 0.03, 0, a).box('bright', 0.022, 0.034, 0.012, x * 0.72, -0.034, 0.03 + a * 0.02).box('black', 0.006, 0.008, 0.0135, x * 0.72, -0.036, 0.03 + a * 0.02); for (let i = 0; i < 3; i++) k.ring('bright', 0.0095, 0.003, -0.014 + i * 0.014, -0.034, 0.03, 0, i % 2 ? HP : 0); },
  medkit(k) { k.prof('red', [[-0.06, -0.09], [-0.06, 0.07], [0.06, 0.07], [0.06, -0.09]], 0.26, { b: 0.014 }).box('white', 0.09, 0.028, 0.004, 0, -0.01, 0.061).box('white', 0.028, 0.09, 0.004, 0, -0.01, 0.061).box('white', 0.262, 0.006, 0.122, 0, 0.022, 0).curve('black', 0.008, [[-0.05, 0.066, 0], [-0.045, 0.1, 0], [0.045, 0.1, 0], [0.05, 0.066, 0]], 12); for (const x of [-0.08, 0.08]) k.box('bright', 0.024, 0.03, 0.006, x, 0.02, 0.062); },
  key(k) { k.prof('rubber', [[-0.012, -0.008], [-0.012, 0.008], [0.05, 0.008], [0.05, -0.008]], 0.036, { b: 0.004 }).box('red', 0.012, 0.003, 0.009, 0, 0.0085, 0.032).box('white', 0.012, 0.003, 0.009, 0, 0.0085, 0.014).box('bright', 0.01, 0.0035, 0.066, 0, 0, 0.083).box('bright', 0.004, 0.004, 0.04, 0.0065, 0, 0.09); k.put(new THREE.TorusGeometry(0.014, 0.0022, 6, 16).rotateX(HP).translate(0, 0, -0.024), 'bright'); },
  // v67: kamizelka kuloodporna (tylko ikona i podgląd w sklepie)
  vest(k) {
    const body = [[-0.17, -0.2], [-0.18, 0.02], [-0.13, 0.08], [-0.125, 0.2], [-0.07, 0.2], [-0.05, 0.12], [0.05, 0.12], [0.07, 0.2], [0.125, 0.2], [0.13, 0.08], [0.18, 0.02], [0.17, -0.2]];
    for (const s of [-1, 1]) { const g = new THREE.Shape(body.map((p) => new THREE.Vector2(...p))); k.put(new THREE.ExtrudeGeometry(g, { depth: 0.03, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, steps: 1 }).translate(0, 0, s * 0.075 - 0.015), 'od'); }
    for (const s of [-1, 1]) k.box('black', 0.055, 0.02, 0.17, s * 0.098, 0.205, 0).box('black', 0.02, 0.15, 0.14, s * 0.172, -0.1, 0);
    k.box('poly', 0.2, 0.09, 0.02, 0, 0.03, 0.11); for (const x of [-0.1, 0, 0.1]) k.box('poly', 0.075, 0.1, 0.035, x, -0.11, 0.115).box('black', 0.075, 0.025, 0.04, x, -0.07, 0.116);
  },
  lockpick(k) { k.prof('wood', [[-0.06, -0.022], [-0.06, 0.022], [0.0, 0.014], [0.0, -0.014]], 0.026, { b: 0.006 }).tube('bright', 0.0035, 0, 0.18, 0.004).tube('bright', 0.0035, 0, 0.165, -0.004, 0.012).prof('bright', [[0.165, 0.002], [0.185, 0.002], [0.188, 0.018], [0.18, 0.02]], 0.004, { b: 0.0005 }).prof('bright', [[0.16, -0.006], [0.17, -0.006], [0.17, -0.022], [0.163, -0.022]], 0.004, { b: 0.0005, x: 0.012 }); },
};
// v70: gdzie trzyma się broń (układ broni: przód lufy = +Z, góra = +Y). at – środek dłoni na rękojeści, tilt – pochylenie rękojeści,
// left – środek lewej dłoni pod łożem, a przy pistoletach na palcach prawej (cup: [obrót palców do środka, pochylenie w dół]), mag – dokąd sięga lewa ręka przy przeładowaniu.
export const WEAPON_GRIPS = {
  pistol: { at: [0, -0.035, -0.04], tilt: 0.3, left: [0.009, -0.054, 0.004], cup: [0.85, 0.25], mag: [0, -0.1, -0.05] }, revolver: { at: [0, -0.035, -0.05], tilt: 0.35, left: [0.009, -0.054, -0.006], cup: [0.85, 0.25], mag: [0, 0.02, 0.02] }, taser: { at: [0, -0.035, -0.027], tilt: 0.25, left: [0.009, -0.054, 0.017], cup: [0.85, 0.25], mag: [0, 0.03, 0.14] },
  smg: { at: [0, -0.045, -0.03], tilt: 0.25, left: [0, -0.005, 0.05], mag: [0, -0.13, 0.12] }, rifle: { at: [0, -0.045, -0.035], tilt: 0.35, left: [0, 0.03, 0.2], mag: [0, -0.12, 0.13] },
  shotgun: { at: [0, 0.0, -0.13], tilt: 0.85, left: [0, 0.008, 0.195], mag: [0, -0.01, 0.06] }, sawnoff: { at: [0, -0.035, -0.095], tilt: 0.6, left: [0, 0.018, 0.12], mag: [0, 0.04, -0.02] },
  sniper: { at: [0, -0.025, -0.11], tilt: 0.7, left: [0, 0.01, 0.19], mag: [0, -0.06, 0.06] },
};
// Narzędzia: trzonek przez środek pięści, czubkiem w stronę kciuka; turn – obrót przedmiotu w dłoni.
export const TOOL_GRIPS = {
  baton: { at: [0, 0, 0.02] }, crowbar: { at: [0, 0, 0.03] }, lockpick: { at: [0, 0, -0.03] }, key: { at: [0, 0, 0.0] }, cuffs: { at: [0.052, 0, -0.005] }, medkit: { at: [0, 0.1, 0], turn: [0, Math.PI / 2, Math.PI] },
  paraglider: { at: [0, 0.13, 0], turn: [0, 0, Math.PI] }, hangglider: { at: [0, 0, 0] }, other: { at: [0, 0, -0.06] },
};
export const WEAPON_MODELS = Object.keys(MODELS);
// Zwraca siatkę broni (geometria wspólna dla wszystkich egzemplarzy) albo null, gdy to nie jest model z tego pliku.
export function weaponMesh(model) {
  if (!MODELS[model]) return null;
  if (!cache.has(model)) { const k = new Kit(); MODELS[model](k); const g = mergeGeometries(k.g.map((q) => (q.index ? q.toNonIndexed() : q)), false); g.userData.shared = true; cache.set(model, g); }
  mat ||= pbrVertexMaterial();
  const m = new THREE.Mesh(cache.get(model), mat); m.castShadow = true; return m;
}
