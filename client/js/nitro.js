// Nitro z tuningu: ogień z rur wydechowych (przyczepiony do nadwozia) i licznik mojego dopalenia.
import * as THREE from 'three';
import { NITRO } from '/shared/tuning.js';

// Końce rur w układzie nadwozia: [x, y, z]. Wymiary z tools/cars (cars.mjs, others.mjs, tractor.mjs); auta bez widocznej rury – pod zderzakiem.
const two = (x, y, z) => [[x, y, z], [-x, y, z]];
export const PIPES = {
  hatch: [[0.52, 0.26, -1.95]], sedan: two(0.6, 0.26, -2.38), coupe: [...two(0.6, 0.23, -2.28), ...two(0.46, 0.23, -2.29)], suv: two(0.62, 0.39, -2.4),
  van: [[0.6, 0.31, -2.68]], super: two(0.12, 0.19, -2.32), muscle: [...two(0.6, 0.27, -2.56), ...two(0.48, 0.27, -2.57)], armored: two(0.6, 0.42, -2.58),
  lancer: [[-0.5, 0.25, -2.3]], fiesta: [[0.5, 0.24, -1.95]], wicher: [...two(0.5, 0.22, -2.35), ...two(0.36, 0.22, -2.36)], astra: [[0.5, 0.25, -2.03]], taran: [[0.5, 0.58, -2.2]],
  moto_small: [[0.2, 0.29, -0.83]], moto_road: [[0.2, 0.32, -0.92]], moto_sport: [[0.2, 0.64, -0.92]], moto_tour: [[0.2, 0.34, -1.0]], moto_dirt: [[0.18, 1.27, -1.03]], moto_chopper: [[0.2, 0.35, -1.29]],
  ursus: [[0.2, 2.87, 0.88]],
};
export const pipesOf = (def) => PIPES[def.body] || (def.kind === 'moto' ? PIPES.moto_road : [[0.5, 0.28, -2.1]]);

// Płomień: język wzdłuż −z, u nasady niebieskobiały, dalej pomarańczowy i gasnący (dodawany do tła, więc czerń = nic).
let geo = null, mat = null;
function flameGeo() {
  if (geo) return geo;
  const P = [[0, 0.03], [0.12, 0.07], [0.3, 0.085], [0.55, 0.062], [0.8, 0.03], [1, 0.002]], C = [[0.16, 0.3, 0.9], [0.3, 0.32, 0.7], [0.95, 0.36, 0.06], [0.95, 0.24, 0.02], [0.5, 0.08, 0], [0, 0, 0]];
  geo = new THREE.LatheGeometry(P.map(([y, r]) => new THREE.Vector2(r, y)), 10).rotateX(-Math.PI / 2);
  const n = geo.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set(C[i % P.length], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
  return geo;
}

export function setFlames(obj, def, on) {
  const body = obj.userData.body || obj; let f = obj.userData.flames;
  if (!on) { if (f) { body.remove(f); obj.userData.flames = null; } return; }
  if (!f) {
    f = obj.userData.flames = new THREE.Group(); flameGeo();
    for (const [x, y, z] of pipesOf(def)) for (const core of [0, 1]) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.userData.core = core; m.renderOrder = 12; if (def.body === 'ursus') m.rotation.x = 1.1; f.add(m); }
    body.add(f);
  }
  for (const m of f.children) { const k = m.userData.core ? 0.55 : 1, w = k * (0.95 + Math.random() * 0.4); m.scale.set(w, w, k * (0.75 + Math.random() * 0.65)); }
}

// Moje nitro liczy przeglądarka (tak jak jazdę), serwer pilnuje przerwy i pozwala jechać szybciej.
export class Nitro {
  constructor() { this.vid = null; this.until = 0; this.readyAt = 0; }
  active(vid, now) { return this.vid === vid && now < this.until; }
  // left – ile sekund przerwy podaje serwer (auto mógł przed chwilą prowadzić ktoś inny)
  wait(vid, now, left = 0) { return Math.max(this.vid === vid ? this.readyAt - now : 0, left); }
  fire(vid, now, left = 0) {
    if (this.wait(vid, now, left) > 0) return false;
    this.vid = vid; this.until = now + NITRO.sec; this.readyAt = this.until + NITRO.cooldown; return true;
  }
}
