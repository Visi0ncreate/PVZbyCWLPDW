// node tools/fiesta/export.mjs  ->  client/models/car_fiesta.glb (Ford Fiesta od Patryka, v28: p_fiesta / t_fiesta)
// Jak tools/lancer/export.mjs: model Patryka ma +X = przód, gra oczekuje +Z = przód, kół w węzłach
// Wheel_FL/FR/RL/RR i nazw materiałów jak w modelach z Blendera (Paint, Glass, HeadLight…).
import { mkdirSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { buildFiesta } from './fiesta.js';

globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then((buf) => { this.result = buf; this.onloadend?.(); }); }
};

const MAT_NAMES = {
  paint: 'Paint', glass: 'Glass', headlight: 'HeadLight', taillight: 'TailLight', tire: 'Tire', rim: 'Rim',
  chrome: 'Chrome', trim: 'Dark', grille: 'Grille', amber: 'Amber', plate: 'Plate', plate_eu: 'PlateEU', hub: 'Hub',
};
const { car, materials } = buildFiesta(THREE);
for (const m of Object.values(materials)) m.name = MAT_NAMES[m.name] || m.name;

const R = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2); // +X -> +Z
const root = new THREE.Group(); root.name = 'Fiesta';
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
writeFileSync(new URL('car_fiesta.glb', OUT), Buffer.from(glb));
root.updateMatrixWorld(true);
const bb = new THREE.Box3().setFromObject(root);
let tris = 0; root.traverse((o) => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
console.log(`models/car_fiesta.glb  ${(glb.byteLength / 1024).toFixed(1)} KB  ${tris | 0} tris`);
console.log('  wheels:', root.children.filter((c) => c.name.startsWith('Wheel_')).map((c) => `${c.name}@${c.position.toArray().map((v) => v.toFixed(2))}`).join(' '));
console.log('  bbox:', bb.min.toArray().map((v) => v.toFixed(2)), bb.max.toArray().map((v) => v.toFixed(2)));
