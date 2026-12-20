// node tools/lancer/export.mjs  ->  client/models/car_lancer.glb (Lancer X od Patryka dla t_shadow)
// Model Patryka (lancer.js) jest budowany w układzie +X = przód, Z = szerokość. Gra oczekuje
// +Z = przód, X = szerokość, kół w węzłach Wheel_FL/FR/RL/RR z osią obrotu X i nazw materiałów
// jak w modelach z Blendera (Paint, Glass, HeadLight…), więc tu tylko obracamy i nazywamy.
import { mkdirSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { buildLancer } from './lancer.js';

globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then((buf) => { this.result = buf; this.onloadend?.(); }); }
};

const MAT_NAMES = {
  paint: 'Paint', glass: 'Glass', headlight: 'HeadLight', taillight: 'TailLight', tire: 'Tire', rim: 'Rim',
  chrome: 'Chrome', trim: 'Dark', grille: 'Grille', amber: 'Amber', plate: 'Plate', plate_eu: 'PlateEU',
};
const { car, materials } = buildLancer(THREE);
for (const m of Object.values(materials)) m.name = MAT_NAMES[m.name] || m.name;

const R = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2); // +X -> +Z
const root = new THREE.Group(); root.name = 'Lancer';
const body = new THREE.Group(); body.name = 'Body'; body.quaternion.copy(R); root.add(body);
for (const o of [...car.children]) {
  if (o.name !== 'wheel') { body.add(o); continue; }
  const p = o.position.clone().applyQuaternion(R);
  const pivot = new THREE.Group();
  pivot.name = `Wheel_${p.z > 0 ? 'F' : 'R'}${p.x < 0 ? 'L' : 'R'}`;
  pivot.position.copy(p);
  o.position.set(0, 0, 0); o.quaternion.premultiply(R);
  pivot.add(o); root.add(pivot);
}

const glb = await new GLTFExporter().parseAsync(root, { binary: true, trs: true });
const OUT = new URL('../../client/models/', import.meta.url);
mkdirSync(OUT, { recursive: true });
writeFileSync(new URL('car_lancer.glb', OUT), Buffer.from(glb));
root.updateMatrixWorld(true);
const bb = new THREE.Box3().setFromObject(root);
let tris = 0; root.traverse((o) => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
console.log(`models/car_lancer.glb  ${(glb.byteLength / 1024).toFixed(1)} KB  ${tris | 0} tris`);
console.log('  wheels:', root.children.filter((c) => c.name.startsWith('Wheel_')).map((c) => `${c.name}@${c.position.toArray().map((v) => v.toFixed(2))}`).join(' '));
console.log('  bbox:', bb.min.toArray().map((v) => v.toFixed(2)), bb.max.toArray().map((v) => v.toFixed(2)));
