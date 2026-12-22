// v45: urządzenia przy drogach i ulicach: fotoradar jak na polskich drogach (żółty słup i żółta obudowa z dwoma okienkami,
// bez podpisów – uprzedzają o nim znaki D-51, shared/roadside.js) i maszt kamery monitoringu miejskiego.
import * as THREE from 'three';
import { box, cyl, bake } from './models.js';

const YELLOW = 0xf6c60a, DARK_Y = 0xd0a206, BLACK = 0x14171b, GLASS = 0x27323d, STEEL = 0x9aa3ab, WHITE = 0xeef1f3;

// Przód = +Z. flash – lampa błyskowa w dolnym okienku (kolor zmienia game.js przy błysku).
export function buildSpeedCamera() {
  const q = new THREE.Group(), add = (...m) => q.add(...m);
  add(box(0.95, 0.24, 0.95, 0x9b9a94, 0, 0.06, 0), box(0.52, 0.05, 0.52, STEEL, 0, 0.2, 0)); // fundament i kołnierz
  for (const x of [-0.2, 0.2]) for (const z of [-0.2, 0.2]) add(cyl(0.022, 0.022, 0.07, 0x5b6268, x, 0.25, z, 6));
  add(box(0.32, 2.05, 0.34, YELLOW, 0, 1.22, 0), box(0.012, 0.62, 0.22, DARK_Y, 0.163, 0.8, 0), box(0.02, 0.06, 0.03, BLACK, 0.17, 0.85, 0.07)); // słup z drzwiczkami
  for (const y of [0.55, 1.75]) add(box(0.328, 0.09, 0.348, WHITE, 0, y, 0)); // pasy odblaskowe
  add(box(0.44, 0.07, 0.5, DARK_Y, 0, 2.27, 0));
  // obudowa: korpus, daszek z okapem, boczne drzwi serwisowe
  add(box(0.66, 1.12, 0.78, YELLOW, 0, 2.86, 0), box(0.74, 0.05, 0.96, DARK_Y, 0, 3.445, 0.05), box(0.6, 0.04, 0.7, YELLOW, 0, 3.49, 0));
  for (const s of [-1, 1]) add(box(0.012, 0.98, 0.64, DARK_Y, s * 0.333, 2.86, -0.02), box(0.014, 0.92, 0.58, YELLOW, s * 0.336, 2.86, -0.02), box(0.03, 0.12, 0.035, BLACK, s * 0.345, 2.84, -0.24));
  add(box(0.5, 0.86, 0.02, DARK_Y, 0, 2.86, -0.395)); for (let i = 0; i < 5; i++) add(box(0.34, 0.025, 0.02, BLACK, 0, 2.62 + i * 0.06, -0.405)); // kratka z tyłu
  // okienka: u góry aparat z obiektywem, u dołu lampa błyskowa
  for (const [y, h] of [[3.12, 0.42], [2.62, 0.36]]) add(box(0.52, h, 0.03, BLACK, 0, y, 0.395), box(0.6, 0.03, 0.12, DARK_Y, 0, y + h / 2 + 0.015, 0.43));
  const glass = new THREE.MeshStandardMaterial({ color: GLASS, metalness: 0.6, roughness: 0.12 }), g = bake(q);
  g.add(box(0.44, 0.34, 0.012, 0, 0, 3.12, 0.412, glass));
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.11, 0.05, 20).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0a0d12, metalness: 0.7, roughness: 0.15 })); lens.position.set(-0.07, 3.12, 0.43); g.add(lens);
  const eye = new THREE.Mesh(new THREE.CircleGeometry(0.06, 18), new THREE.MeshStandardMaterial({ color: 0x3b4f86, metalness: 0.9, roughness: 0.08 })); eye.position.set(-0.07, 3.12, 0.458); g.add(eye);
  const flash = box(0.44, 0.28, 0.012, 0, 0, 2.62, 0.412, new THREE.MeshBasicMaterial({ color: FLASH_OFF })); g.add(flash);
  g.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); flash.castShadow = flash.receiveShadow = false;
  return { group: g, flash };
}
export const FLASH_OFF = 0x5b6470;

// Maszt kamery miejskiej (cam z shared/cctv.js): stalowy słup, szafka, wysięgnik z białą kamerą w stronę wejścia i kopułka 360°.
export function buildCctvMast(cam) {
  const q = new THREE.Group(), H = 6.6, add = (...m) => q.add(...m), { mast: M, views } = cam, v = views[0];
  add(cyl(0.2, 0.24, 0.3, 0x5b6268, 0, 0.15, 0, 10), cyl(0.07, 0.11, H + 0.3, STEEL, 0, (H + 0.3) / 2, 0, 10), box(0.34, 0.5, 0.22, 0xc7ccd0, 0, 1.9, -0.16), box(0.26, 0.05, 0.02, 0x0b57a4, 0, 2.02, -0.275));
  add(box(0.06, 0.06, 0.6, STEEL, 0, H + 0.12, 0.3), cyl(0.13, 0.13, 0.1, WHITE, 0, H + 0.42, 0, 14));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI), box(1, 1, 1, BLACK).material); dome.position.set(0, H - 0.02, -0.28); add(dome, box(0.05, 0.05, 0.34, STEEL, 0, H + 0.12, -0.17), cyl(0.12, 0.12, 0.1, WHITE, 0, H + 0.04, -0.28, 14));
  const head = new THREE.Group(); head.position.set(0, H, 0.52); head.rotation.x = Math.atan2(v.y - v.ty, Math.hypot(v.tx - v.x, v.tz - v.z));
  head.add(box(0.2, 0.18, 0.5, WHITE, 0, 0, 0), box(0.25, 0.025, 0.62, WHITE, 0, 0.105, 0.05), box(0.16, 0.14, 0.02, BLACK, 0, 0, 0.255)); add(head);
  const led = box(0.03, 0.03, 0.01, 0xff2a2a, 0.06, -0.05, 0.27, new THREE.MeshBasicMaterial({ color: 0xff2a2a })); head.add(led);
  const g = bake(q); g.position.set(M.x, M.y, M.z); g.rotation.y = M.yaw; g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}
